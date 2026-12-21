// Propiedad intelectual de PRISMAL MESH. Todos los derechos reservados.
// PRISMAL MESH (21/dic/2026): IA · LEER LISTAS DE ALUMNOS (FullStatus Admin, Windows y APK).
// «Necesitas empezar a implementar IA…» → primera tarea elegida por el profesor: «Importar listas».
// Recibe la lista de la escuela (PDF, foto o el texto de un Excel), se la manda a Claude (API de Anthropic) y devuelve
// {es_lista, grupo, materia, alumnos:[{matricula, nombre}], avisos}. No guarda nada: el profesor revisa en la app y
// después la app crea el grupo y registra a los alumnos (RPC importar_alumnos).
// Seguridad: solo el administrador (RPC soy_admin con su propia sesión). La clave de Claude vive en los secretos de
// Supabase (ANTHROPIC_API_KEY); nunca llega a la app ni al navegador.

const MODELO = "claude-sonnet-5-5";
const VERSION_API = "2026-10-21";
const MAX_BASE64 = 14_000_000;   // ≈ 10 MB de archivo
const MAX_TEXTO = 200_000;

const CORS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(cuerpo: unknown, status = 200): Response {
  return new Response(JSON.stringify(cuerpo), { status, headers: { ...CORS, "Content-Type": "application/json" } });
}

const ESQUEMA = {
  type: "object",
  properties: {
    es_lista: { type: "boolean" },
    grupo: { type: "string" },
    materia: { type: "string" },
    alumnos: {
      type: "array",
      items: {
        type: "object",
        properties: { matricula: { type: "string" }, nombre: { type: "string" } },
        required: ["matricula", "nombre"],
        additionalProperties: false,
      },
    },
    avisos: { type: "array", items: { type: "string" } },
  },
  required: ["es_lista", "grupo", "materia", "alumnos", "avisos"],
  additionalProperties: false,
};

const INSTRUCCIONES = `Eres el asistente de FullStatus, la app con la que un profesor de la Universidad Tecnológica de Tecamachalco (México) pasa lista y lleva calificaciones. Te llega una lista oficial de alumnos de un grupo (PDF, foto de una hoja impresa o el contenido de una hoja de cálculo). Extrae a los alumnos.

Reglas:
- Un elemento por alumno, en el mismo orden del documento. Nunca inventes alumnos, nombres ni matrículas.
- nombre: en MAYÚSCULAS y tal como aparece (normalmente apellido paterno, apellido materno y nombres), conservando acentos y Ñ. Sin número de lista, sin títulos y sin texto de otras columnas.
- matricula: tal como aparece, sin espacios. Si no aparece o no se lee con seguridad, deja "" y dilo en avisos.
- grupo: el grupo como lo indica el documento, compacto (por ejemplo «5° A» → «5A»). "" si no aparece.
- materia: la asignatura si el documento la indica; "" si no.
- Ignora encabezados, firmas, totales, fechas y datos del docente. Si alguna fila dice baja o no inscrito, no la incluyas y menciónala en avisos.
- avisos: frases cortas en español sobre lo que el profesor debe revisar (nombres o matrículas borrosos o cortados, filas omitidas y por qué, matrículas repetidas). Si todo se leyó bien, deja la lista vacía.
- Si el documento no es una lista de alumnos: es_lista=false, alumnos=[] y explica en avisos qué es.`;

function mensajeError(status: number, cuerpo: any): string {
  const m = String(cuerpo?.error?.message || "");
  if (status === 401 || status === 403) return "La clave de la API de Claude no es válida o no tiene permiso. Revísala en los secretos de Supabase (ANTHROPIC_API_KEY).";
  if (/credit|balance|billing/i.test(m)) return "La cuenta de la API de Claude no tiene saldo. Agrega crédito en la consola de Claude.";
  if (status === 429) return "Se hicieron demasiadas solicitudes a la IA. Espera un minuto y vuelve a intentar.";
  if (status === 529 || status >= 500) return "La IA está saturada en este momento. Vuelve a intentar en un minuto.";
  if (status === 413 || /too large|size/i.test(m)) return "El archivo es demasiado grande. Prueba con un PDF más ligero o una foto más pequeña.";
  return "La IA no pudo leer el archivo" + (m ? ": " + m : ".");
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "metodo", mensaje: "Usa POST." }, 405);

  // 1) Solo el administrador, con su propia sesión.
  const url = Deno.env.get("SUPABASE_URL") ?? "";
  const anon = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
  const auth = req.headers.get("Authorization") ?? "";
  try {
    const r = await fetch(url + "/rest/v1/rpc/soy_admin", {
      method: "POST",
      headers: { apikey: req.headers.get("apikey") || anon, Authorization: auth, "Content-Type": "application/json" },
      body: "{}",
    });
    if (!r.ok || (await r.json()) !== true) return json({ error: "no_autorizado", mensaje: "Solo el administrador puede usar la IA. Inicia sesión en «☁ Alumnos»." }, 403);
  } catch (_e) {
    return json({ error: "no_autorizado", mensaje: "No se pudo comprobar la sesión de administrador." }, 403);
  }

  // 2) La clave de Claude.
  const clave = Deno.env.get("ANTHROPIC_API_KEY") ?? "";
  if (!clave) {
    return json({ error: "falta_clave", mensaje: "Falta la clave de la API de Claude. Guárdala en Supabase → Edge Functions → Secrets con el nombre ANTHROPIC_API_KEY." }, 503);
  }

  // 3) El archivo.
  let cuerpo: any;
  try { cuerpo = await req.json(); } catch (_e) { return json({ error: "entrada", mensaje: "No llegó el archivo." }, 400); }
  const tipo = String(cuerpo?.tipo || "");
  const nombreArchivo = String(cuerpo?.nombre_archivo || "lista").slice(0, 120);
  const contenido: unknown[] = [];
  if (tipo === "pdf" || tipo === "imagen") {
    const datos = String(cuerpo?.datos || "");
    if (!datos) return json({ error: "entrada", mensaje: "El archivo llegó vacío." }, 400);
    if (datos.length > MAX_BASE64) return json({ error: "entrada", mensaje: "El archivo es demasiado grande (máximo unos 10 MB)." }, 413);
    if (tipo === "pdf") {
      contenido.push({ type: "document", source: { type: "base64", media_type: "application/pdf", data: datos } });
    } else {
      const mt = String(cuerpo?.media_type || "image/jpeg");
      if (!/^image\/(jpeg|png|webp|gif)$/.test(mt)) return json({ error: "entrada", mensaje: "Esa imagen no se puede leer; usa JPG o PNG." }, 400);
      contenido.push({ type: "image", source: { type: "base64", media_type: mt, data: datos } });
    }
  } else if (tipo === "texto") {
    const texto = String(cuerpo?.texto || "").slice(0, MAX_TEXTO);
    if (!texto.trim()) return json({ error: "entrada", mensaje: "La hoja de cálculo está vacía." }, 400);
    contenido.push({ type: "text", text: "Contenido de la hoja de cálculo «" + nombreArchivo + "» (una fila por línea, columnas separadas por tabulador):\n\n" + texto });
  } else {
    return json({ error: "entrada", mensaje: "Tipo de archivo no reconocido." }, 400);
  }
  contenido.push({ type: "text", text: "Extrae la lista de alumnos de este documento (" + nombreArchivo + ")." });

  // 4) Claude.
  let resp: Response;
  try {
    resp = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "x-api-key": clave, "anthropic-version": VERSION_API, "content-type": "application/json" },
      body: JSON.stringify({
        model: MODELO,
        max_tokens: 16000,
        system: INSTRUCCIONES,
        messages: [{ role: "user", content: contenido }],
        output_config: { format: { type: "json_schema", schema: ESQUEMA } },
      }),
    });
  } catch (_e) {
    return json({ error: "red", mensaje: "No se pudo conectar con la IA. Revisa la conexión y vuelve a intentar." }, 502);
  }
  const datosIA: any = await resp.json().catch(() => ({}));
  if (!resp.ok) return json({ error: "ia", mensaje: mensajeError(resp.status, datosIA) }, 502);
  if (datosIA.stop_reason === "max_tokens") return json({ error: "ia", mensaje: "La lista es demasiado larga para leerla de una vez; divídela en partes." }, 502);
  if (datosIA.stop_reason === "refusal") return json({ error: "ia", mensaje: "La IA no quiso procesar este archivo." }, 502);
  const texto = (datosIA.content || []).filter((b: any) => b && b.type === "text").map((b: any) => b.text).join("");
  let lista: any;
  try { lista = JSON.parse(texto); } catch (_e) { return json({ error: "ia", mensaje: "La respuesta de la IA no se pudo leer. Vuelve a intentar." }, 502); }
  return json({
    ok: true,
    es_lista: !!lista.es_lista,
    grupo: String(lista.grupo || ""),
    materia: String(lista.materia || ""),
    alumnos: Array.isArray(lista.alumnos) ? lista.alumnos : [],
    avisos: Array.isArray(lista.avisos) ? lista.avisos : [],
    modelo: MODELO,
    uso: { entrada: datosIA.usage?.input_tokens ?? null, salida: datosIA.usage?.output_tokens ?? null },
  });
});
