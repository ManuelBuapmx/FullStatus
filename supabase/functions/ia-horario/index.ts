// Propiedad intelectual de PRISMAL MESH. Todos los derechos reservados.
// PRISMAL MESH (29/dic/2026): IA · LEER EL HORARIO DEL PROFESOR (FullStatus Admin, Windows y APK, Grupos → «Mi horario»).
// «Quiero que se vean los horarios de cada materia y que en las apps de admin haya opción para cargar horario, la IA los
// analice y los acomode automáticamente.» El profesor carga una foto, captura o PDF de SU horario; Gemini (plan gratis de
// Google AI Studio, la misma clave que «Clases») lo lee y esta función lo ACOMODA:
//   - días y horas en un solo formato (1 = lunes … 7 = domingo; «7:00», «7 am», «13.00» → «07:00», «13:00»);
//   - materias con el nombre de su catálogo («PLC», «Contr. Lóg. Prog.» → «CONTROLADORES LÓGICOS DE PROGRAMACIÓN»); las que
//     no están en el catálogo quedan marcadas como «nueva»;
//   - grupos como «5A» («5° A», «IMT-5A», «5to A»);
//   - bloques seguidos de la misma clase (7:00–8:00 y 8:00–9:00) se unen en una sola (7:00–9:00);
//   - clases repetidas se quitan; las que se enciman se avisan en «choques».
// No guarda nada: el Admin muestra lo que entendió, el profesor lo corrige y lo guarda (RPC horario_guardar).
// Versión 2 (30/dic/2026, crítica del profesor a la primera lectura real): Estadías, Proyectos, Asesorías y Tutorías ya no
// van a «dudas» como texto libre (salían sin unir y parecía que la lectura dudaba). Vienen en «actividades», estructuradas
// igual que las clases (bloques seguidos unidos) y con un «motivo» breve; el Admin las muestra aparte y el profesor decide si
// las agrega (tipo «actividad»: salen en su semana, pero no en Pasar lista, Clases ni la app del alumno). «dudas» queda solo
// para lo que de verdad no se pudo leer o está incompleto. Los mensajes al profesor ya no nombran a Gemini, salvo los de la clave y
// el cupo gratuito (ahí sí tiene que saber que es Gemini); el aviso de privacidad del Admin sigue diciendo que va a Google Gemini.
// Versión 3 (30/dic/2026, «agrega cargar calendario escolar para leerlo con IA»): accion «calendario». Lee el calendario
// escolar (foto o PDF) y devuelve sus fechas ordenadas y revisadas: días sin clase (festivos, vacaciones, suspensiones),
// evaluaciones y otras fechas (inscripciones, entregas), más el periodo y el primer y último día de clases. Tampoco guarda
// nada: el Admin las muestra y el profesor elige cuáles guarda en «Días sin clase» (tabla dias_sin_clase).
// Versión 4 (30/dic/2026, primera lectura real del calendario: «La lectura tardó demasiado» a los 140 s): el calendario se
// lee pensando lo mínimo (thinkingLevel MINIMAL; si el modelo no lo acepta, LOW y luego sin ajuste), cada modelo tiene un tope
// (80 s el calendario, 100 s el horario) y si se pasa se prueba el siguiente modelo con el tiempo que queda, en lugar de rendirse.
// Cada intento deja en los registros de la función qué modelo, cuánto tardó, el estado y los tokens (nunca el archivo ni el texto).
// A Gemini solo va la imagen o el PDF del horario (o del calendario), la lista de materias y grupos del profesor y sus
// indicaciones: nunca datos de alumnos. En el plan gratis Google puede usar lo que se le manda para mejorar sus modelos.
//
// POST (JSON) con la sesión del administrador:
//   {accion:"estado"} → {ok, configurada}
//   {accion:"leer", archivo:{tipo:"image/jpeg"|"image/png"|"image/webp"|"application/pdf", datos:"<base64>"},
//    materias:["CONTROLADORES LÓGICOS DE PROGRAMACIÓN", …], grupos:["5A", …], notas:"", latido:true}
//   → {ok, sesiones:[{dia, inicio, fin, materia, grupo, aula, materia_texto, nueva}],
//      actividades:[{dia, inicio, fin, nombre, grupo, aula, motivo}], dudas:[…], choques:[…], unidos, profesor, periodo, modelo}.
//   Con latido:true la respuesta sale de inmediato y manda un espacio cada 8 s (como ia-clases).
//   {accion:"calendario", archivo:{…igual…}, notas:"", latido:true}
//   → {ok, periodo, inicio_clases, fin_clases, hoy, fechas:[{desde, hasta, nombre, tipo:"sin_clase"|"evaluacion"|"otro", dias, pasada}],
//      dudas:[…], modelo}

const MODELOS_GEMINI = (Deno.env.get("GEMINI_MODELO") || "gemini-3.8-flash,gemini-3.6-flash,gemini-3.1-flash-lite,gemini-3.5-flash-lite")
  .split(",").map((m) => m.trim()).filter(Boolean);
const LIMITE_MS = Number(Deno.env.get("IA_LIMITE_MS") || 140000);
const LATIDO_MS = Number(Deno.env.get("IA_LATIDO_MS") || 8000);
// Márgenes del tiempo total (con 140 s: 10 s mínimo para un intento, 30 s de holgura para el siguiente modelo, 25 s para seguir).
const MIN_INTENTO_MS = Math.min(10000, LIMITE_MS / 14), HOLGURA_MS = Math.min(30000, LIMITE_MS / 4.6), SEGUIR_MS = Math.min(25000, LIMITE_MS / 5.6);
const MAX_BASE64 = 12_000_000;   // unos 9 MB de archivo
const TIPOS = ["image/jpeg", "image/png", "image/webp", "application/pdf"];
const PROFESOR = Deno.env.get("PROFESOR_NOMBRE") || "José Manuel Robles González";

const CORS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
function json(cuerpo: unknown, status = 200): Response {
  return new Response(JSON.stringify(cuerpo), { status, headers: { ...CORS, "Content-Type": "application/json" } });
}

// ---------------------------------------------------------------------------------------------------------------
const S = (d: string) => ({ type: "STRING", description: d });
const ESQUEMA = {
  type: "OBJECT",
  properties: {
    profesor: S("Nombre del profesor si aparece, o vacío"),
    periodo: S("Cuatrimestre o periodo si aparece (por ejemplo «Enero–Abril 2027»), o vacío"),
    sesiones: {
      type: "ARRAY", description: "Cada bloque de clase del profesor, tal como aparece en el horario",
      items: { type: "OBJECT", properties: {
        dia: { type: "STRING", enum: ["lunes", "martes", "miercoles", "jueves", "viernes", "sabado", "domingo"] },
        inicio: S("Hora de inicio en 24 h, HH:MM"),
        fin: S("Hora de fin en 24 h, HH:MM"),
        materia_texto: S("La materia tal como está escrita en el horario"),
        materia: S("El nombre EXACTO de la lista de materias del profesor que corresponde, o vacío si ninguna"),
        grupo: S("Grado y letra del grupo, por ejemplo 5A"),
        aula: S("Salón o laboratorio tal como viene, o vacío"),
      }, required: ["dia", "inicio", "fin", "materia_texto", "materia", "grupo", "aula"] },
    },
    actividades: {
      type: "ARRAY", description: "Bloques del profesor que NO son clase de una materia: estadías, proyectos, asesorías, tutorías, academia, juntas",
      items: { type: "OBJECT", properties: {
        dia: { type: "STRING", enum: ["lunes", "martes", "miercoles", "jueves", "viernes", "sabado", "domingo"] },
        inicio: S("Hora de inicio en 24 h, HH:MM"),
        fin: S("Hora de fin en 24 h, HH:MM"),
        nombre: S("La actividad tal como viene: Estadías, Proyectos, Asesorías, Tutoría…"),
        grupo: S("Grupo si lo dice, o vacío"),
        aula: S("Lugar si lo dice, o vacío"),
        motivo: S("Por qué no es una clase, en pocas palabras (por ejemplo «actividad complementaria, sin pase de lista»)"),
      }, required: ["dia", "inicio", "fin", "nombre", "grupo", "aula", "motivo"] },
    },
    dudas: { type: "ARRAY", description: "SOLO lo que no se pudo leer o está incompleto (texto ilegible, hora o día que falta). Vacío si todo se leyó.", items: { type: "STRING" } },
  },
  required: ["profesor", "periodo", "sesiones", "actividades", "dudas"],
  propertyOrdering: ["profesor", "periodo", "sesiones", "actividades", "dudas"],
};

function sistema(materias: string[], grupos: string[], notas: string): string {
  return `Lees horarios escolares de la Universidad Tecnológica de Tecamachalco (UTTECAM, Puebla, México). Te mandan una foto, captura o PDF con el horario del profesor ${PROFESOR}.

Separa el horario en dos listas:
- «sesiones»: las clases de una materia (con grupo), cada bloque con su día, hora de inicio, hora de fin, materia, grupo y aula.
- «actividades»: los bloques del profesor que no son clase de una materia (Estadías, Proyectos, Asesorías, Tutorías, Academia, juntas), con su día, horas, nombre, grupo si lo dice, aula si la dice y un «motivo» breve. Las horas libres o de comida no se incluyen en ninguna lista.
- Si el horario viene por bloques de una hora (7:00–8:00, 8:00–9:00), devuelve cada bloque tal cual en su lista; el programa los une.
- Horas en formato de 24 horas HH:MM: «7:00» → «07:00»; «1:00 pm» → «13:00». Si solo viene la hora de inicio de cada renglón, la hora de fin es la del renglón siguiente.
- «materia»: copia EXACTO el nombre de esta lista que corresponde (aunque en el horario venga abreviado, sin acentos o con siglas, como «PLC» o «Contr. Lóg. Prog.»): ${materias.length ? materias.map((m) => "«" + m + "»").join(", ") : "(el profesor todavía no tiene materias registradas)"}. Si ninguna corresponde, déjalo vacío. En «materia_texto» copia lo que dice el horario.
- «grupo»: solo grado y letra, por ejemplo «5A» (de «5° A», «IMT-5A», «5to A»).${grupos.length ? " Grupos que tiene el profesor: " + grupos.join(", ") + "." : ""}
- «aula»: salón, laboratorio o edificio tal como viene; vacío si no dice.
- Si el horario es de un grupo y trae clases de varios profesores, incluye SOLO las del profesor ${PROFESOR}.
- No inventes clases ni horas. «dudas» es SOLO para lo que no se pudo leer o está incompleto (una celda ilegible, un día o una hora que falta); no pongas ahí las actividades: van en «actividades».${notas ? "\n\nIndicaciones del profesor: " + notas : ""}`;
}

const ESQUEMA_CAL = {
  type: "OBJECT",
  properties: {
    periodo: S("Periodo o cuatrimestre que cubre el calendario (por ejemplo «Enero–Abril 2027»), o vacío"),
    inicio_clases: S("Primer día de clases del periodo en AAAA-MM-DD, o vacío si no lo dice"),
    fin_clases: S("Último día de clases del periodo en AAAA-MM-DD, o vacío si no lo dice"),
    fechas: {
      type: "ARRAY", description: "Cada día o periodo marcado en el calendario",
      items: { type: "OBJECT", properties: {
        desde: S("Primer día en AAAA-MM-DD"),
        hasta: S("Último día en AAAA-MM-DD (igual a «desde» si es un solo día)"),
        nombre: S("Lo que dice el calendario, por ejemplo «Natalicio de Benito Juárez» o «Vacaciones de Semana Santa»"),
        tipo: { type: "STRING", enum: ["sin_clase", "evaluacion", "otro"] },
      }, required: ["desde", "hasta", "nombre", "tipo"] },
    },
    dudas: { type: "ARRAY", description: "SOLO lo que no se pudo leer o está incompleto. Vacío si todo se leyó.", items: { type: "STRING" } },
  },
  required: ["periodo", "inicio_clases", "fin_clases", "fechas", "dudas"],
  propertyOrdering: ["periodo", "inicio_clases", "fin_clases", "fechas", "dudas"],
};
function sistemaCal(hoy: string, notas: string): string {
  return `Lees calendarios escolares de la Universidad Tecnológica de Tecamachalco (UTTECAM, Puebla, México). Te mandan una foto, captura o PDF del calendario escolar. Hoy es ${hoy}.

Devuelve cada día o periodo marcado en el calendario, con su primer día («desde»), su último día («hasta»; igual a «desde» si es un solo día), su nombre tal como viene y su tipo:
- «sin_clase»: ese día no hay clases (día festivo o inhábil, vacaciones, suspensión de labores, puente, periodo entre cuatrimestres).
- «evaluacion»: evaluaciones, exámenes, ordinarios, remediales o extraordinarios.
- «otro»: lo demás (inscripciones, reinscripciones, entrega de calificaciones, juntas, eventos, ceremonias), cuando sí hay clases.
- Si el calendario usa colores o símbolos, sigue su leyenda: lo que la leyenda dice que no tiene clases es «sin_clase».
- Fechas en AAAA-MM-DD. Si una fecha no trae año, usa el del periodo del calendario (fíjate que enero a abril de un cuatrimestre que empieza en enero son del mismo año).
- «inicio_clases» y «fin_clases»: el primer y el último día de clases del periodo, si el calendario los dice.
- No inventes fechas. «dudas» es SOLO para lo que no se pudo leer (una fecha borrosa, un mes que no se ve).${notas ? "\n\nIndicaciones del profesor: " + notas : ""}`;
}

// ---------------------------------------------------------------------------------------------------------------
// Acomodo
const sinAcentos = (t: unknown) => String(t ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const claveN = (t: unknown) => sinAcentos(t).replace(/[^a-z0-9]+/g, " ").replace(/\s+/g, " ").trim();
const VACIAS = new Set(["de", "la", "el", "del", "y", "en", "los", "las", "a", "e", "para", "con"]);
const DIAS: Record<string, number> = { lunes: 1, martes: 2, miercoles: 3, jueves: 4, viernes: 5, sabado: 6, domingo: 7 };

export function diaNum(v: unknown): number {
  const n = Number(v);
  if (Number.isInteger(n) && n >= 1 && n <= 7) return n;
  const k = sinAcentos(v).replace(/[^a-z]/g, "");
  if (!k) return 0;
  if (DIAS[k]) return DIAS[k];
  for (const [nombre, num] of Object.entries(DIAS)) if (k.length >= 2 && nombre.startsWith(k)) return num;
  return 0;
}
export function hora(v: unknown): string {
  const t = sinAcentos(v).replace(/\s+/g, " ").trim();
  const m = /^(\d{1,2})(?:\s*[:.h]\s*(\d{2}))?\s*(a\.?\s?m\.?|p\.?\s?m\.?|hrs?\.?)?$/.exec(t);
  if (!m) return "";
  let h = Number(m[1]);
  const mi = m[2] ? Number(m[2]) : 0;
  const suf = (m[3] || "").replace(/[^ap]/g, "");
  if (suf === "p" && h < 12) h += 12;
  if (suf === "a" && h === 12) h = 0;
  if (h > 23 || mi > 59) return "";
  return String(h).padStart(2, "0") + ":" + String(mi).padStart(2, "0");
}
const minutos = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
export function claveGrupo(t: unknown): string {
  const x = String(t ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/[\s°º\-_.]+/g, "");
  const m = /(\d{1,2}[A-Z])$/.exec(x);
  return m ? m[1] : x;
}
function siglas(k: string): string {
  return k.split(" ").filter((p) => p && !VACIAS.has(p)).map((p) => p[0]).join("");
}
// Busca en el catálogo la materia que corresponde a lo que dijo Gemini (y a lo que dice el horario).
export function mapearMateria(elegida: string, texto: string, catalogo: string[]): { materia: string; nueva: boolean } {
  const cats = catalogo.map((c) => ({ c, k: claveN(c) })).filter((x) => x.k);
  const ke = claveN(elegida), kt = claveN(texto);
  for (const x of cats) if (ke && x.k === ke) return { materia: x.c, nueva: false };
  for (const x of cats) if (kt && x.k === kt) return { materia: x.c, nueva: false };
  if (kt) {
    // «PLC» y sus variantes son Controladores Lógicos.
    if (/\bplcs?\b/.test(kt)) { const x = cats.find((y) => /controlador(es)? logic/.test(y.k)); if (x) return { materia: x.c, nueva: false }; }
    const compacto = kt.replace(/ /g, "");
    for (const x of cats) if (compacto.length >= 2 && siglas(x.k) === compacto) return { materia: x.c, nueva: false };
    for (const x of cats) if (kt.length >= 5 && (x.k.includes(kt) || kt.includes(x.k))) return { materia: x.c, nueva: false };
    // Palabras que coinciden por sus primeras 4 letras («Contr. Lóg. Prog.» ↔ «Controladores Lógicos de Programación»).
    const pal = (k: string) => k.split(" ").filter((p) => p.length >= 3 && !VACIAS.has(p));
    const pt = pal(kt);
    let mejor: { c: string; s: number } | null = null;
    for (const x of cats) {
      const pc = pal(x.k);
      if (!pc.length || !pt.length) continue;
      const iguales = pt.filter((p) => pc.some((q) => q.slice(0, 4) === p.slice(0, 4))).length;
      const s = iguales / Math.max(pc.length, pt.length);
      if (s >= 0.6 && (!mejor || s > mejor.s)) mejor = { c: x.c, s };
    }
    if (mejor) return { materia: mejor.c, nueva: false };
  }
  const nombre = String(texto || elegida || "").replace(/\s+/g, " ").trim().toUpperCase();
  return { materia: nombre, nueva: true };
}

export type Sesion = { dia: number; inicio: string; fin: string; materia: string; grupo: string; aula: string; materia_texto: string; nueva: boolean };
export type Actividad = { dia: number; inicio: string; fin: string; nombre: string; grupo: string; aula: string; motivo: string };
// Red de seguridad: si una «clase» que no está en el catálogo se llama como actividad complementaria, va a actividades.
const RX_ACTIVIDAD = /estadia|proyecto|asesori|tutori|academia|junta|guardia|planeacion|reunion|consejo/;
// Une bloques seguidos (hasta 10 min de descanso) de lo mismo, el mismo día. «misma» compara dos bloques.
function unirSeguidos<T extends { dia: number; inicio: string; fin: string; aula: string }>(lista: T[], misma: (a: T, b: T) => boolean) {
  const unidas: T[] = [];
  let unidos = 0;
  for (const s of lista) {
    const previa = [...unidas].reverse().find((u) => u.dia === s.dia);
    const gap = previa ? minutos(s.inicio) - minutos(previa.fin) : -1;
    if (previa && misma(previa, s) && gap >= 0 && gap <= 10 && (!previa.aula || !s.aula || claveN(previa.aula) === claveN(s.aula))) {
      previa.fin = s.fin;
      previa.aula = previa.aula || s.aula;
      unidos++;
    } else unidas.push({ ...s });
  }
  return { unidas, unidos };
}
const NOMBRE_DIA = ["", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"];

export function acomodar(crudas: any[], catalogo: string[], actividadesCrudas: any[] = []) {
  const dudas: string[] = [];
  const sesiones: Sesion[] = [];
  const actividades: Actividad[] = [];
  const motivoTexto = (t: unknown) => String(t || "").replace(/\s+/g, " ").trim().slice(0, 160);
  for (const a of Array.isArray(actividadesCrudas) ? actividadesCrudas.slice(0, 100) : []) {
    if (!a || typeof a !== "object") continue;
    const dia = diaNum(a.dia), inicio = hora(a.inicio), fin = hora(a.fin);
    const nombre = String(a.nombre || "").replace(/\s+/g, " ").trim().slice(0, 120);
    if (!dia || !inicio || !fin || minutos(fin) <= minutos(inicio) || !nombre) {
      dudas.push("No se pudo leer bien una actividad" + (nombre ? " («" + nombre + "»)" : "") + ": falta el día o la hora.");
      continue;
    }
    actividades.push({ dia, inicio, fin, nombre: nombre.toUpperCase(), grupo: a.grupo ? claveGrupo(a.grupo).slice(0, 20) : "", aula: String(a.aula || "").replace(/\s+/g, " ").trim().slice(0, 80), motivo: motivoTexto(a.motivo) });
  }
  for (const s of Array.isArray(crudas) ? crudas.slice(0, 300) : []) {
    if (!s || typeof s !== "object") continue;
    const dia = diaNum(s.dia), inicio = hora(s.inicio), fin = hora(s.fin);
    const texto = String(s.materia_texto || s.materia || "").trim().slice(0, 120);
    if (!dia || !inicio || !fin || minutos(fin) <= minutos(inicio)) {
      dudas.push("No se pudo leer el día o la hora de una clase" + (texto ? " de «" + texto + "»" : "") + " (" + [s.dia, s.inicio, s.fin].filter(Boolean).join(" ") + ").");
      continue;
    }
    if (!texto) { dudas.push("Una clase del " + NOMBRE_DIA[dia] + " a las " + inicio + " no dice la materia."); continue; }
    const m = mapearMateria(String(s.materia || ""), texto, catalogo);
    if (m.nueva && RX_ACTIVIDAD.test(claveN(texto))) {
      actividades.push({ dia, inicio, fin, nombre: texto.toUpperCase(), grupo: s.grupo ? claveGrupo(s.grupo).slice(0, 20) : "", aula: String(s.aula || "").replace(/\s+/g, " ").trim().slice(0, 80), motivo: "Actividad complementaria, no es una de tus materias." });
      continue;
    }
    sesiones.push({ dia, inicio, fin, materia: m.materia, nueva: m.nueva, materia_texto: texto, grupo: claveGrupo(s.grupo).slice(0, 20), aula: String(s.aula || "").replace(/\s+/g, " ").trim().slice(0, 80) });
  }
  sesiones.sort((a, b) => a.dia - b.dia || minutos(a.inicio) - minutos(b.inicio) || a.materia.localeCompare(b.materia));
  // Repetidas fuera.
  const unicas: Sesion[] = [];
  for (const s of sesiones) {
    if (!unicas.some((u) => u.dia === s.dia && u.inicio === s.inicio && u.fin === s.fin && claveN(u.materia) === claveN(s.materia) && u.grupo === s.grupo)) unicas.push(s);
  }
  // Bloques seguidos de la misma clase (hasta 10 min de descanso entre ellos) se unen.
  const { unidas, unidos } = unirSeguidos(unicas, (a, b) => claveN(a.materia) === claveN(b.materia) && a.grupo === b.grupo);
  // Las actividades igual: ordenadas, sin repetidas y con sus bloques seguidos unidos (Martes 10:00–12:00, no 10–11 y 11–12).
  actividades.sort((a, b) => a.dia - b.dia || minutos(a.inicio) - minutos(b.inicio));
  const actUnicas = actividades.filter((a, i) => !actividades.slice(0, i).some((b) => b.dia === a.dia && b.inicio === a.inicio && b.fin === a.fin && claveN(b.nombre) === claveN(a.nombre)));
  const act = unirSeguidos(actUnicas, (a, b) => claveN(a.nombre) === claveN(b.nombre) && a.grupo === b.grupo).unidas;
  // Clases que se enciman (el profesor no puede estar en dos lugares).
  const choques: string[] = [];
  for (let i = 0; i < unidas.length; i++) for (let j = i + 1; j < unidas.length; j++) {
    const a = unidas[i], b = unidas[j];
    if (a.dia === b.dia && minutos(a.inicio) < minutos(b.fin) && minutos(b.inicio) < minutos(a.fin)) {
      choques.push("El " + NOMBRE_DIA[a.dia] + " se enciman " + a.materia + " " + a.grupo + " (" + a.inicio + "–" + a.fin + ") y " + b.materia + " " + b.grupo + " (" + b.inicio + "–" + b.fin + ").");
    }
  }
  return { sesiones: unidas, actividades: act, dudas, choques, unidos };
}

// Calendario: fechas en un solo formato, rangos al derecho, sin repetidas y ordenadas.
export function fechaISO(v: unknown): string {
  const t = String(v ?? "").trim();
  let a = 0, m = 0, d = 0, x: RegExpExecArray | null;
  if ((x = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(t))) { a = +x[1]; m = +x[2]; d = +x[3]; }
  else if ((x = /^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})$/.exec(t))) { d = +x[1]; m = +x[2]; a = +x[3]; }
  else return "";
  const f = new Date(Date.UTC(a, m - 1, d));
  if (f.getUTCFullYear() !== a || f.getUTCMonth() !== m - 1 || f.getUTCDate() !== d || a < 2000 || a > 2100) return "";
  return f.toISOString().slice(0, 10);
}
const diasEntre = (a: string, b: string) => Math.round((Date.parse(b + "T00:00:00Z") - Date.parse(a + "T00:00:00Z")) / 86400000);
export type FechaCal = { desde: string; hasta: string; nombre: string; tipo: "sin_clase" | "evaluacion" | "otro"; dias: number; pasada: boolean };
export function acomodarCalendario(r: any, hoy: string) {
  const dudas: string[] = [];
  const fechas: FechaCal[] = [];
  for (const f of Array.isArray(r?.fechas) ? r.fechas.slice(0, 200) : []) {
    if (!f || typeof f !== "object") continue;
    const nombre = String(f.nombre || "").replace(/\s+/g, " ").trim().slice(0, 120);
    let desde = fechaISO(f.desde), hasta = fechaISO(f.hasta) || desde;
    if (!desde && hasta) desde = hasta;
    if (!desde) { dudas.push("No se pudo leer la fecha" + (nombre ? " de «" + nombre + "»" : "") + "."); continue; }
    if (hasta < desde) { const t = desde; desde = hasta; hasta = t; }
    const dias = diasEntre(desde, hasta) + 1;
    if (dias > 120) { dudas.push("«" + (nombre || "Una fecha") + "» abarca " + dias + " días (" + desde + " a " + hasta + "): revísalo en el calendario."); continue; }
    const tipo = f.tipo === "sin_clase" || f.tipo === "evaluacion" ? f.tipo : "otro";
    if (fechas.some((x) => x.desde === desde && x.hasta === hasta && claveN(x.nombre) === claveN(nombre))) continue;
    fechas.push({ desde, hasta, nombre: nombre || (tipo === "sin_clase" ? "Día sin clase" : "Fecha del calendario"), tipo, dias, pasada: hasta < hoy });
  }
  fechas.sort((a, b) => a.desde.localeCompare(b.desde) || a.hasta.localeCompare(b.hasta));
  return {
    fechas, dudas,
    periodo: String(r?.periodo || "").replace(/\s+/g, " ").trim().slice(0, 120),
    inicio_clases: fechaISO(r?.inicio_clases), fin_clases: fechaISO(r?.fin_clases),
  };
}
// Hoy en México (el calendario marca como «pasadas» las fechas que ya terminaron).
export function hoyMexico(ahora = new Date()): string {
  try { return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Mexico_City", year: "numeric", month: "2-digit", day: "2-digit" }).format(ahora); }
  catch (_e) { return new Date(ahora.getTime() - 6 * 3600000).toISOString().slice(0, 10); }
}

// ---------------------------------------------------------------------------------------------------------------
function mensajeErrorGemini(status: number, cuerpo: any, objeto = "horario"): string {
  const m = String(cuerpo?.error?.message || "");
  const st = String(cuerpo?.error?.status || "");
  if (/api key|API_KEY/i.test(m) || status === 401 || status === 403) return "La clave de Gemini no es válida. Crea otra gratis en aistudio.google.com y vuelve a pegarla en «Clases».";
  if (status === 429 || st === "RESOURCE_EXHAUSTED") return "Se acabó por ahora el cupo gratuito de Gemini. Espera un minuto (o hasta mañana si fueron muchas) y vuelve a intentar.";
  if (status === 413 || /too large|payload/i.test(m)) return "El archivo es demasiado grande. Usa una foto más pequeña o un PDF de una sola página.";
  if (/mime|unsupported|inline/i.test(m)) return "No se pudo abrir ese archivo. Usa una foto (JPG o PNG) o un PDF.";
  if (status >= 500) return "El servicio de lectura está saturado en este momento. Vuelve a intentar en un minuto.";
  return "No se pudo leer el " + objeto + (m ? ": " + m : ".");
}
function leerJson(texto: string): any {
  const t = String(texto || "").replace(/^\s*```(?:json)?\s*/i, "").replace(/\s*```\s*$/, "").trim();
  try { return JSON.parse(t); } catch (_e) { /* sigue */ }
  const i = t.indexOf("{"), j = t.lastIndexOf("}");
  if (i >= 0 && j > i) { try { return JSON.parse(t.slice(i, j + 1)); } catch (_e) { /* nada */ } }
  return null;
}
const FORMA_TEXTO_CAL = `\n\nResponde SOLO con un objeto JSON: {"periodo":"","inicio_clases":"","fin_clases":"","fechas":[{"desde":"2027-02-01","hasta":"2027-02-01","nombre":"","tipo":"sin_clase"}],"dudas":[]}`;
const FORMA_TEXTO = `\n\nResponde SOLO con un objeto JSON: {"profesor":"","periodo":"","sesiones":[{"dia":"lunes","inicio":"07:00","fin":"08:00","materia_texto":"","materia":"","grupo":"5A","aula":""}],"actividades":[{"dia":"martes","inicio":"10:00","fin":"11:00","nombre":"Estadías","grupo":"","aula":"","motivo":""}],"dudas":[]}`;

type Pedido = { esquema: unknown; forma: string; texto: string; objeto: string; pensar: string; topeMs: number };
const PEDIDO_HORARIO: Pedido = { esquema: ESQUEMA, forma: FORMA_TEXTO, texto: "Lee este horario y devuelve sus clases.", objeto: "horario", pensar: "LOW", topeMs: Number(Deno.env.get("IA_TOPE_MS_HORARIO") || 100000) };
const PEDIDO_CALENDARIO: Pedido = { esquema: ESQUEMA_CAL, forma: FORMA_TEXTO_CAL, texto: "Lee este calendario escolar y devuelve sus fechas.", objeto: "calendario", pensar: "MINIMAL", topeMs: Number(Deno.env.get("IA_TOPE_MS_CALENDARIO") || 80000) };
// Registro de cada intento (solo datos técnicos; nada del archivo ni de lo que dice).
function registrar(datos: Record<string, unknown>) { try { console.log(JSON.stringify({ ia: "ia-horario", ...datos })); } catch (_e) { /* nada */ } }

async function pedirAGemini(clave: string, sis: string, archivo: { tipo: string; datos: string }, pedido: Pedido = PEDIDO_HORARIO) {
  let ultimo = { status: 502, mensaje: "No hubo respuesta al leer el " + pedido.objeto + ". Vuelve a intentar." };
  const fin = Date.now() + LIMITE_MS;
  const tarde = { ok: false as const, status: 504, mensaje: "La lectura tardó demasiado. Vuelve a intentar con una foto más clara o más pequeña." };
  for (let im = 0; im < MODELOS_GEMINI.length; im++) {
    const modelo = MODELOS_GEMINI[im];
    let conEsquema = true, nivel = pedido.pensar;
    for (let intento = 0; intento < 3; intento++) {
      const resta = fin - Date.now();
      if (resta < MIN_INTENTO_MS) return tarde;
      // Tope por modelo: si no es el último y queda tiempo, no se le deja todo el tiempo a uno solo.
      const tope = im < MODELOS_GEMINI.length - 1 && resta > pedido.topeMs + HOLGURA_MS ? pedido.topeMs : resta;
      const generationConfig: Record<string, unknown> = { responseMimeType: "application/json", maxOutputTokens: 12000, temperature: 0.1 };
      if (conEsquema) generationConfig.responseSchema = pedido.esquema;
      if (nivel) generationConfig.thinkingConfig = { thinkingLevel: nivel };
      const t0 = Date.now();
      let resp: Response;
      try {
        resp = await fetch("https://generativelanguage.googleapis.com/v1beta/models/" + encodeURIComponent(modelo) + ":generateContent", {
          method: "POST",
          headers: { "x-goog-api-key": clave, "content-type": "application/json" },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: sis + (conEsquema ? "" : pedido.forma) }] },
            contents: [{ role: "user", parts: [{ inlineData: { mimeType: archivo.tipo, data: archivo.datos } }, { text: pedido.texto }] }],
            generationConfig,
          }),
          signal: AbortSignal.timeout(tope),
        });
      } catch (e) {
        const seAcabo = e && ((e as Error).name === "TimeoutError" || (e as Error).name === "AbortError");
        registrar({ objeto: pedido.objeto, modelo, intento, nivel, esquema: conEsquema, ms: Date.now() - t0, error: seAcabo ? "tope" : "conexion" });
        if (seAcabo) {
          if (tope < resta && fin - Date.now() > SEGUIR_MS) { ultimo = tarde; break; }   // pasa al siguiente modelo
          return tarde;
        }
        return { ok: false as const, status: 502, mensaje: "No se pudo conectar con el servicio de lectura. Revisa la conexión y vuelve a intentar." };
      }
      const datos: any = await resp.json().catch(() => ({}));
      const uso = datos?.usageMetadata || {};
      registrar({ objeto: pedido.objeto, modelo, intento, nivel, esquema: conEsquema, ms: Date.now() - t0, status: resp.status,
        fin: (datos?.candidates || [])[0]?.finishReason || "", entrada: uso.promptTokenCount, salida: uso.candidatesTokenCount, pensamiento: uso.thoughtsTokenCount });
      if (!resp.ok) {
        ultimo = { status: resp.status, mensaje: mensajeErrorGemini(resp.status, datos, pedido.objeto) };
        const m = String(datos?.error?.message || "");
        if (resp.status === 400 && nivel && /thinking/i.test(m)) { nivel = nivel === "MINIMAL" ? "LOW" : ""; continue; }
        if (resp.status === 400 && conEsquema && /schema|response_schema|responseSchema|propert/i.test(m)) { conEsquema = false; continue; }
        if (resp.status === 404 || resp.status === 429 || resp.status >= 500) break;
        return { ok: false as const, ...ultimo };
      }
      if (datos?.promptFeedback?.blockReason) return { ok: false as const, status: 502, mensaje: "No se pudo leer ese archivo. Prueba con otra foto del " + pedido.objeto + "." };
      const cand = (datos?.candidates || [])[0] || {};
      const texto = ((cand.content || {}).parts || []).filter((p: any) => p && typeof p.text === "string" && !p.thought).map((p: any) => p.text).join("");
      const r = leerJson(texto);
      if (!r || typeof r !== "object") {
        ultimo = { status: 502, mensaje: "La lectura llegó incompleta. Vuelve a intentar." };
        break;
      }
      return { ok: true as const, r, modelo };
    }
  }
  return { ok: false as const, ...ultimo };
}

function conLatido(trabajo: Promise<unknown>): Response {
  const cod = new TextEncoder();
  let reloj: number | undefined;
  const cuerpo = new ReadableStream({
    start(ctrl) {
      ctrl.enqueue(cod.encode(" "));
      reloj = setInterval(() => { try { ctrl.enqueue(cod.encode(" ")); } catch (_e) { /* ya se cerró */ } }, LATIDO_MS);
      trabajo.then((r) => r, () => ({ error: "ia", mensaje: "No se pudo leer el horario. Vuelve a intentar." })).then((r) => {
        clearInterval(reloj);
        try { ctrl.enqueue(cod.encode(JSON.stringify(r))); ctrl.close(); } catch (_e) { /* la app ya no escucha */ }
      });
    },
    cancel() { clearInterval(reloj); },
  });
  return new Response(cuerpo, { status: 200, headers: { ...CORS, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Accel-Buffering": "no" } });
}

async function buscarClave(url: string): Promise<string> {
  const env = (Deno.env.get("GEMINI_API_KEY") ?? "").trim();
  if (env) return env;
  let servicio = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  if (!servicio) { try { const s = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}"); servicio = s.default || Object.values(s)[0] || ""; } catch (_e) { /* nada */ } }
  if (!servicio) return "";
  try {
    const h: Record<string, string> = { apikey: servicio, "Content-Type": "application/json" };
    if (servicio.startsWith("eyJ")) h.Authorization = "Bearer " + servicio;
    const r = await fetch(url + "/rest/v1/rpc/ia_clave_gemini_leer", { method: "POST", headers: h, body: "{}" });
    if (!r.ok) return "";
    const v = await r.json();
    return typeof v === "string" ? v.trim() : "";
  } catch (_e) { return ""; }
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "metodo", mensaje: "Usa POST." }, 405);

  const url = Deno.env.get("SUPABASE_URL") ?? "";
  const anon = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
  try {
    const r = await fetch(url + "/rest/v1/rpc/soy_admin", {
      method: "POST",
      headers: { apikey: req.headers.get("apikey") || anon, Authorization: req.headers.get("Authorization") ?? "", "Content-Type": "application/json" },
      body: "{}",
    });
    if (!r.ok || (await r.json()) !== true) return json({ error: "no_autorizado", mensaje: "Solo el administrador puede cargar el horario. Inicia sesión en «☁ Alumnos»." }, 403);
  } catch (_e) {
    return json({ error: "no_autorizado", mensaje: "No se pudo comprobar la sesión de administrador." }, 403);
  }

  let cuerpo: any;
  try { cuerpo = await req.json(); } catch (_e) { return json({ error: "entrada", mensaje: "No llegó el archivo (¿es demasiado grande?)." }, 400); }
  const accion = String(cuerpo?.accion || "leer");
  const clave = await buscarClave(url);
  if (accion === "estado") return json({ ok: true, configurada: !!clave });
  if (accion !== "leer" && accion !== "calendario") return json({ error: "entrada", mensaje: "Acción no reconocida." }, 400);
  const esCal = accion === "calendario";
  if (!clave) return json({ error: "falta_clave", mensaje: "Falta conectar Gemini: pega tu clave gratuita en la pestaña «Clases»." }, 503);

  const tipo = String(cuerpo?.archivo?.tipo || "").toLowerCase();
  const datos = String(cuerpo?.archivo?.datos || "").replace(/^data:[^,]*,/, "").replace(/\s+/g, "");
  if (!TIPOS.includes(tipo)) return json({ error: "entrada", mensaje: "Carga una foto (JPG, PNG o WEBP) o un PDF del " + (esCal ? "calendario" : "horario") + "." }, 400);
  if (!datos || !/^[A-Za-z0-9+/]+=*$/.test(datos)) return json({ error: "entrada", mensaje: "El archivo llegó vacío o dañado. Vuelve a elegirlo." }, 400);
  if (datos.length > MAX_BASE64) return json({ error: "entrada", mensaje: "El archivo es demasiado grande (máximo unos 9 MB). Usa una foto más pequeña o solo la página del " + (esCal ? "calendario" : "horario") + "." }, 400);
  const lista = (v: unknown, max: number, largo: number) => (Array.isArray(v) ? v : []).map((x) => String(x ?? "").replace(/\s+/g, " ").trim().slice(0, largo)).filter(Boolean).slice(0, max);
  const materias = Array.from(new Set(lista(cuerpo?.materias, 30, 120)));
  const grupos = Array.from(new Set(lista(cuerpo?.grupos, 40, 20).map(claveGrupo)));
  const notas = String(cuerpo?.notas || "").trim().slice(0, 600);

  const trabajoCal = async () => {
    const hoy = hoyMexico();
    const r = await pedirAGemini(clave, sistemaCal(hoy, notas), { tipo, datos }, PEDIDO_CALENDARIO);
    if (!r.ok) return { error: "ia", mensaje: r.mensaje, status: r.status };
    const a = acomodarCalendario(r.r, hoy);
    const dudas = a.dudas.concat(lista(r.r.dudas, 20, 300));
    if (!a.fechas.length) return { error: "vacio", mensaje: "No se encontraron fechas en ese archivo. Prueba con una foto más clara del calendario completo.", dudas, status: 422 };
    return { ok: true, periodo: a.periodo, inicio_clases: a.inicio_clases, fin_clases: a.fin_clases, hoy, fechas: a.fechas, dudas, modelo: r.modelo };
  };
  const trabajo = (esCal ? trabajoCal() : (async () => {
    const r = await pedirAGemini(clave, sistema(materias, grupos, notas), { tipo, datos });
    if (!r.ok) return { error: "ia", mensaje: r.mensaje, status: r.status };
    const a = acomodar(r.r.sesiones, materias, r.r.actividades);
    const dudas = a.dudas.concat(lista(r.r.dudas, 20, 300));
    if (!a.sesiones.length && !a.actividades.length) {
      return { error: "vacio", mensaje: "No se encontraron clases en ese archivo. Prueba con una foto más clara del horario completo.", dudas, status: 422 };
    }
    return {
      ok: true, sesiones: a.sesiones, actividades: a.actividades, dudas, choques: a.choques, unidos: a.unidos,
      profesor: String(r.r.profesor || "").slice(0, 120), periodo: String(r.r.periodo || "").slice(0, 120), modelo: r.modelo,
    };
  })()).catch(() => ({ error: "ia", mensaje: "No se pudo leer el " + (esCal ? "calendario" : "horario") + ". Vuelve a intentar.", status: 502 }));
  if (cuerpo?.latido === true) return conLatido(trabajo);
  const res = await trabajo as any;
  return res.ok ? json(res) : json({ error: res.error, mensaje: res.mensaje, dudas: res.dudas || [] }, res.status || 502);
});
