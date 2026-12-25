// Propiedad intelectual de PRISMAL MESH. Todos los derechos reservados.
// PRISMAL MESH (21/dic/2026): IA · LEER LISTAS DE ALUMNOS (FullStatus Admin, Windows y APK).
// «Necesitas empezar a implementar IA…» → primera tarea elegida por el profesor: «Importar listas».
// PRISMAL MESH (22/dic/2026): «no voy a estar pagando una IA, quiero todo gratis» → ahora usa la IA GRATUITA de Google
// (Gemini, plan gratis de Google AI Studio, sin tarjeta; secreto GEMINI_API_KEY o la clave pegada en la pestaña «Clases»). Si algún día se pone ANTHROPIC_API_KEY
// y no hay clave de Gemini, usa Claude. La app ya lee sola (sin IA) el Excel y el PDF con texto: aquí solo llegan fotos,
// PDF escaneados o listas que no se entendieron.
// Devuelve {es_lista, grupo, materia, alumnos:[{matricula, nombre}], avisos}. No guarda nada: el profesor revisa en la app y
// después la app crea el grupo y registra a los alumnos (RPC importar_alumnos).
// Seguridad: solo el administrador (RPC soy_admin con su propia sesión). Las claves viven en los secretos de Supabase;
// nunca llegan a la app ni al navegador.

// Modelos gratuitos de Gemini, en orden: si uno no existe o se acabó su cupo del día, se prueba el siguiente.
const MODELOS_GEMINI = (Deno.env.get("GEMINI_MODELO") || "gemini-3.8-flash,gemini-3.6-flash,gemini-3.1-flash-lite,gemini-3.5-flash-lite")
  .split(",").map((m) => m.trim()).filter(Boolean);
const MODELO = "claude-sonnet-5-5";   // solo si hay ANTHROPIC_API_KEY y no GEMINI_API_KEY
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

function mensajeErrorClaude(status: number, cuerpo: any): string {
  const m = String(cuerpo?.error?.message || "");
  if (status === 401 || status === 403) return "La clave de la API de Claude no es válida o no tiene permiso. Revísala en los secretos de Supabase (ANTHROPIC_API_KEY).";
  if (/credit|balance|billing/i.test(m)) return "La cuenta de la API de Claude no tiene saldo. Agrega crédito en la consola de Claude.";
  if (status === 429) return "Se hicieron demasiadas solicitudes a la IA. Espera un minuto y vuelve a intentar.";
  if (status === 529 || status >= 500) return "La IA está saturada en este momento. Vuelve a intentar en un minuto.";
  if (status === 413 || /too large|size/i.test(m)) return "El archivo es demasiado grande. Prueba con un PDF más ligero o una foto más pequeña.";
  return "La IA no pudo leer el archivo" + (m ? ": " + m : ".");
}

function mensajeErrorGemini(status: number, cuerpo: any): string {
  const m = String(cuerpo?.error?.message || "");
  const st = String(cuerpo?.error?.status || "");
  if (/api key|API_KEY/i.test(m) || status === 401 || status === 403) return "La clave de la IA gratuita (Gemini) no es válida. Crea otra en aistudio.google.com y vuelve a pegarla en la pestaña «Clases» → «Conecta Gemini».";
  if (status === 429 || st === "RESOURCE_EXHAUSTED") return "Se acabó por ahora el cupo gratuito de la IA. Espera un minuto (o hasta mañana si fueron muchas) y vuelve a intentar; mientras, usa la lista en Excel o en PDF.";
  if (/location|region|not supported/i.test(m)) return "La IA gratuita de Google no está disponible en la región del servidor.";
  if (status >= 500) return "La IA está saturada en este momento. Vuelve a intentar en un minuto.";
  if (status === 413 || /too large|size/i.test(m)) return "El archivo es demasiado grande. Prueba con un PDF más ligero o una foto más pequeña.";
  return "La IA no pudo leer el archivo" + (m ? ": " + m : ".");
}

// El JSON que devuelve la IA, aunque venga entre ``` o con texto alrededor.
function leerJson(texto: string): any {
  const t = String(texto || "").replace(/^\s*```(?:json)?\s*/i, "").replace(/\s*```\s*$/, "").trim();
  try { return JSON.parse(t); } catch (_e) { /* sigue */ }
  const i = t.indexOf("{"), j = t.lastIndexOf("}");
  if (i >= 0 && j > i) { try { return JSON.parse(t.slice(i, j + 1)); } catch (_e) { /* nada */ } }
  return null;
}

const FORMATO_JSON = `

Responde SOLO con un objeto JSON (sin texto antes ni después, sin \`\`\`) con esta forma exacta:
{"es_lista": true, "grupo": "5A", "materia": "", "alumnos": [{"matricula": "25324101", "nombre": "APELLIDO APELLIDO NOMBRE"}], "avisos": []}`;

type Parte = Record<string, unknown>;

async function leerConGemini(clave: string, partes: Parte[]): Promise<{ ok: true; lista: any; modelo: string; uso: any } | { ok: false; status: number; mensaje: string }> {
  let ultimo: { status: number; mensaje: string } = { status: 502, mensaje: "La IA no respondió." };
  for (const modelo of MODELOS_GEMINI) {
    let resp: Response;
    try {
      resp = await fetch("https://generativelanguage.googleapis.com/v1beta/models/" + encodeURIComponent(modelo) + ":generateContent", {
        method: "POST",
        headers: { "x-goog-api-key": clave, "content-type": "application/json" },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: INSTRUCCIONES + FORMATO_JSON }] },
          contents: [{ role: "user", parts: partes }],
          generationConfig: { responseMimeType: "application/json", maxOutputTokens: 16000 },
        }),
      });
    } catch (_e) {
      return { ok: false, status: 502, mensaje: "No se pudo conectar con la IA. Revisa la conexión y vuelve a intentar." };
    }
    const datos: any = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      ultimo = { status: resp.status, mensaje: mensajeErrorGemini(resp.status, datos) };
      // Modelo que ya no existe o sin cupo: probar el siguiente. Clave mala u otro error: no tiene caso seguir.
      if (resp.status === 404 || resp.status === 429 || resp.status >= 500) continue;
      return { ok: false, ...ultimo };
    }
    if (datos?.promptFeedback?.blockReason) return { ok: false, status: 502, mensaje: "La IA no quiso procesar este archivo." };
    const cand = (datos?.candidates || [])[0] || {};
    const texto = ((cand.content || {}).parts || []).filter((p: any) => p && typeof p.text === "string" && !p.thought).map((p: any) => p.text).join("");
    if (cand.finishReason === "MAX_TOKENS" && !leerJson(texto)) return { ok: false, status: 502, mensaje: "La lista es demasiado larga para leerla de una vez; divídela en partes." };
    const lista = leerJson(texto);
    if (!lista) { ultimo = { status: 502, mensaje: "La respuesta de la IA no se pudo leer. Vuelve a intentar." }; continue; }
    const u = datos?.usageMetadata || {};
    return { ok: true, lista, modelo, uso: { entrada: u.promptTokenCount ?? null, salida: u.candidatesTokenCount ?? null } };
  }
  return { ok: false, ...ultimo };
}

// PRISMAL MESH (25/dic/2026): la clave que el profesor pegó en la app (pestaña «Clases», Supabase Vault). Solo el servidor
// la puede leer (RPC ia_clave_gemini_leer, permitida únicamente a la llave de servicio).
async function claveDeVault(url: string): Promise<string> {
  let servicio = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  if (!servicio) { try { const s = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}"); servicio = s.default || Object.values(s)[0] || ""; } catch (_e) { /* nada */ } }
  if (!servicio || !url) return "";
  try {
    const h: Record<string, string> = { apikey: servicio, "Content-Type": "application/json" };
    if (servicio.startsWith("eyJ")) h.Authorization = "Bearer " + servicio;
    const r = await fetch(url + "/rest/v1/rpc/ia_clave_gemini_leer", { method: "POST", headers: h, body: "{}" });
    if (!r.ok) return "";
    const v = await r.json();
    return typeof v === "string" ? v.trim() : "";
  } catch (_e) {
    return "";
  }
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

  // 2) La clave: primero la IA gratuita (Gemini): el secreto GEMINI_API_KEY o, desde el 25/dic/2026, la que el profesor
  //    pegó en la pestaña «Clases» (Supabase Vault). Claude solo si no hay clave de Gemini y sí de Claude.
  const claveGemini = (Deno.env.get("GEMINI_API_KEY") ?? "").trim() || await claveDeVault(url);
  const clave = claveGemini ? "" : (Deno.env.get("ANTHROPIC_API_KEY") ?? "");
  if (!claveGemini && !clave) {
    return json({ error: "falta_clave", mensaje: "Falta la clave de la IA gratuita. Créala gratis en aistudio.google.com («Get API key») y pégala en la pestaña «Clases» → «Conecta Gemini»." }, 503);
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

  // 4a) Gemini (gratis). Mismo contenido, en el formato de Google.
  if (claveGemini) {
    const partes: Parte[] = contenido.map((b: any) =>
      b.type === "text" ? { text: b.text } : { inline_data: { mime_type: b.source.media_type, data: b.source.data } });
    const r = await leerConGemini(claveGemini, partes);
    if (!r.ok) return json({ error: "ia", mensaje: r.mensaje }, 502);
    const lista = r.lista;
    return json({
      ok: true,
      es_lista: !!lista.es_lista,
      grupo: String(lista.grupo || ""),
      materia: String(lista.materia || ""),
      alumnos: Array.isArray(lista.alumnos) ? lista.alumnos.map((a: any) => ({ matricula: String(a?.matricula || "").replace(/\s/g, ""), nombre: String(a?.nombre || "").trim().toUpperCase() })).filter((a: any) => a.nombre) : [],
      avisos: Array.isArray(lista.avisos) ? lista.avisos.map(String) : [],
      modelo: r.modelo,
      uso: r.uso,
    });
  }

  // 4b) Claude (de pago; solo si así se configuró).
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
  if (!resp.ok) return json({ error: "ia", mensaje: mensajeErrorClaude(resp.status, datosIA) }, 502);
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
