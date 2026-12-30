// Propiedad intelectual de PRISMAL MESH. Todos los derechos reservados.
// PRISMAL MESH (25/dic/2026): IA · PREPARAR CLASES (FullStatus Admin, Windows y APK, pestaña «Clases»).
// Versión 2 (25/dic/2026, «Revisa y critica» de la primera clase real): «verificar» solo para datos técnicos, no inventar
// personas ni recursos, objetivo observable, momentos breves, palabras sencillas y campo «material» (evaluaciones completas
// con respuestas, reglamento, hojas de trabajo).
// Versión 3 (25/dic/2026): la clase con material tardó ~97 s y el intermediario de Supabase cortó la conexión («Failed to
// fetch», apagado «EarlyDrop»). Ahora: Gemini piensa en nivel bajo (thinkingLevel LOW; si el modelo no lo acepta, sin él),
// tiempo máximo de 135 s con un aviso claro, y si la app lo pide ({latido:true}) la respuesta sale de inmediato y manda un
// espacio cada 8 s hasta que llega la clase (JSON con espacios al inicio; los errores van en {error, mensaje}).
// Versión 4 (29/dic/2026): «sé muy minucioso con los detalles de las clases… quiero ver teoría pero para el profesor con
// instrucciones claras de cómo debe fluir la clase». Cada momento trae ahora su guion paso a paso (qué hacer, qué decir,
// qué escribir en el pizarrón, qué preguntar y qué respuesta esperar), cómo saber si ya se puede avanzar y la frase para
// pasar al siguiente; además «preparacion» (antes de la clase) y «dudas_alumnos» (preguntas típicas con su respuesta).
// Versión 5 (29/dic/2026, crítica de la clase 1 generada): margen para imprevistos, objetivo desde el alumno («Al terminar,
// cada alumno…»), señales para avanzar que muestren aprendizaje, no inventar cantidad de alumnos ni el modelo exacto del
// LOGO!, «materiales» sin repetir «preparacion», arranque con una pregunta que enganche y el plan de la clase 1 completo.
// Versión 6 (29/dic/2026): «¿no opinas nada de que da por hecho que los alumnos saben qué es un PLC?». Ningún concepto nuevo
// se da por sabido (se explica la primera vez, antes de usarlo); en PLC es su primer contacto con la materia, y la clase 1
// explica qué es un PLC y para qué sirve, con el LOGO! en la mano, antes del diagnóstico y del reglamento.
// Versión 7 (29/dic/2026): «sé muy estricto en las reglas para Gemini y oblígalo a aprender de sus errores y no perder el
// hilo». Gemini no recuerda nada entre pedidos, así que:
//   1) REVISIÓN AUTOMÁTICA: cada clase se revisa con reglas en código (revisar()); si falla algo, Gemini la corrige en una
//      segunda vuelta (solo los campos con error) antes de devolverla; lo que siga mal va en «revision.pendientes».
//   2) LECCIONES (tabla ia_lecciones): cada error que encuentra la revisión se registra (ia_leccion_registrar, «veces») y,
//      junto con las correcciones que el profesor pidió recordar, se le manda a Gemini en CADA pedido.
//   3) EL HILO: se le manda el resumen de las clases que el profesor ya guardó de esta unidad y la anterior, con reglas para
//      continuar sin repetir, sin adelantar y retomando lo pendiente.
// Versión 8 (29/dic/2026): con el HORARIO del profesor (supabase-horario.js), la app manda la sesión real: fecha, hora, aula,
// grupo y «clase N de M» de la unidad. Va en el pedido y ordena el hilo por fecha; las clases guardadas con fecha posterior
// se marcan como «todavía no se da» para que Gemini no las dé por vistas.
// «Me voy a crear una API en Gemini para implementarla, vamos a crear un apartado para teoría y prácticas para generar
// las clases.» Antes eligió usar Gemini para «Crear actividades y exámenes, Preparar mis clases, Asesoramiento para mí
// (no para alumnos)», y para PLC pidió ayuda sobre todo con «Ladder y FBD en LOGO!Soft» y «Cableado y pase al LOGO!».
//
// Usa SOLO la IA gratuita de Google (Gemini, plan gratis de Google AI Studio). La clave se busca en este orden:
//   1) el secreto GEMINI_API_KEY de Supabase (Edge Functions → Secrets);
//   2) la clave que el profesor pegó en la app (Supabase Vault, RPC ia_clave_gemini_leer, solo con la llave de servicio).
// La clave nunca llega a la app. A Gemini solo se le manda la materia, la unidad, el tema y las indicaciones del
// profesor: NUNCA nombres, matrículas ni calificaciones de alumnos.
//
// Acciones (POST, JSON):
//   {accion:"estado"}  → {configurada, origen}
//   {accion:"generar", materia, unidad, unidad_titulo, tipo:"teoria"|"practica", tema, duracion_min, notas}
//   {accion:"ajustar", ...lo mismo, clase:{…la clase actual…}, instruccion:"hazla más corta", clase_id (si ya está guardada)}
//   (+ latido:true para la respuesta con espacios de mantenimiento; versión 3)
//   → {ok, clase:{…}, modelo, uso, revision:{corregidas, pendientes, lecciones, hilo}}. No guarda la clase: la app la
//   muestra y el profesor decide si la guarda (tabla clases_ia). Sí registra en ia_lecciones los errores que encontró.

const MODELOS_GEMINI = (Deno.env.get("GEMINI_MODELO") || "gemini-3.8-flash,gemini-3.6-flash,gemini-3.1-flash-lite,gemini-3.5-flash-lite")
  .split(",").map((m) => m.trim()).filter(Boolean);
const LIMITE_MS = Number(Deno.env.get("IA_LIMITE_MS") || 140000);   // antes del límite de 150 s de las funciones de Supabase
const LATIDO_MS = Number(Deno.env.get("IA_LATIDO_MS") || 8000);

const CORS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
function json(cuerpo: unknown, status = 200): Response {
  return new Response(JSON.stringify(cuerpo), { status, headers: { ...CORS, "Content-Type": "application/json" } });
}

// ---------------------------------------------------------------------------------------------------------------
// Forma de la clase (la misma para teoría y práctica; lo que no aplique va vacío).
const S = (descripcion: string) => ({ type: "STRING", description: descripcion });
const LISTA = (descripcion: string) => ({ type: "ARRAY", description: descripcion, items: { type: "STRING" } });
const ESQUEMA = {
  type: "OBJECT",
  properties: {
    titulo: S("Título corto de la clase"),
    tipo: { type: "STRING", enum: ["teoria", "practica"] },
    objetivo: S("Objetivo en una línea: qué podrá hacer el alumno al terminar"),
    duracion_min: { type: "INTEGER" },
    resumen: S("De qué trata la clase, en 1 o 2 líneas"),
    preparacion: LISTA("Antes de la clase (el día anterior y 10 minutos antes): qué imprimir y cuántas copias, qué abrir o probar, qué dejar listo"),
    materiales: LISTA("Lo que hay que llevar o tener listo"),
    momentos: {
      type: "ARRAY", description: "El guion de la clase para el profesor, en orden. Los minutos suman la duración.",
      items: { type: "OBJECT", properties: {
        nombre: S("Nombre del momento: Inicio, Explicación de…, Ejercicio guiado, Cierre…"), minutos: { type: "INTEGER" },
        proposito: S("Para qué sirve este momento, en una línea"),
        docente: S("Resumen de lo que hace el profesor, en una línea"),
        pasos: {
          type: "ARRAY", description: "De 3 a 7 acciones del profesor, en orden, con detalle suficiente para seguirlas sin preparar nada más",
          items: { type: "OBJECT", properties: {
            hacer: S("La acción, en imperativo y concreta: «Dibuja en el pizarrón…», «Reparte…», «Pide que…»"),
            decir: S("La frase que el profesor puede decir tal cual (vacío si no hace falta)"),
            pizarron: S("Lo que escribe o dibuja en el pizarrón, con sus datos y etiquetas (vacío si nada)"),
            preguntar: S("La pregunta que lanza al grupo (vacío si ninguna)"),
            respuesta: S("La respuesta que espera a esa pregunta (vacío si no hay pregunta)"),
          }, required: ["hacer"] },
        },
        alumnos: S("Qué hacen los alumnos en este momento"),
        revisa: S("Cómo sabe el profesor que ya puede avanzar (señal observable)"),
        transicion: S("La frase para pasar al siguiente momento (vacío en el último)"),
      }, required: ["nombre", "minutos", "proposito", "docente", "pasos", "alumnos", "revisa"] },
    },
    explicacion: {
      type: "ARRAY", description: "Guion de lo que el profesor explica, por partes",
      items: { type: "OBJECT", properties: { subtitulo: S("Tema"), texto: S("Explicación clara, con analogías si ayudan") }, required: ["subtitulo", "texto"] },
    },
    ejemplos: LISTA("Ejemplos resueltos o casos reales"),
    seguridad: LISTA("Reglas de seguridad de la práctica (vacío en teoría)"),
    tabla_es: {
      type: "ARRAY", description: "Tabla de entradas y salidas del PLC (vacío si no aplica)",
      items: { type: "OBJECT", properties: { direccion: S("I1, Q1, AI1…"), tipo: S("Entrada digital NA/NC, salida de relé…"), dispositivo: S("Botón de paro NC…") }, required: ["direccion", "tipo", "dispositivo"] },
    },
    pasos: {
      type: "ARRAY", description: "Pasos que siguen los alumnos (sobre todo en práctica)",
      items: { type: "OBJECT", properties: { titulo: S("Paso"), detalle: S("Qué hacer exactamente") }, required: ["titulo", "detalle"] },
    },
    solucion: {
      type: "ARRAY", description: "Solución para el profesor: en PLC una en LAD y otra en FBD descritas con texto; en matemáticas el procedimiento",
      items: { type: "OBJECT", properties: { lenguaje: S("LAD, FBD, Procedimiento…"), texto: S("La solución paso a paso") }, required: ["lenguaje", "texto"] },
    },
    pase_hardware: LISTA("Lo que se revisa en el simulador antes de pasar al LOGO! físico (vacío si no aplica)"),
    errores_comunes: LISTA("Errores típicos de los alumnos y cómo detectarlos"),
    preguntas_cierre: LISTA("Preguntas para cerrar o comprobar lo aprendido"),
    dudas_alumnos: {
      type: "ARRAY", description: "De 3 a 6 preguntas que suelen hacer los alumnos en este tema, con la respuesta que les da el profesor",
      items: { type: "OBJECT", properties: { pregunta: S("La duda tal como la diría un alumno"), respuesta: S("Respuesta corta y correcta") }, required: ["pregunta", "respuesta"] },
    },
    actividad: { type: "OBJECT", properties: { instrucciones: S("Qué entregan o hacen los alumnos"), entregable: S("Evidencia concreta") }, required: ["instrucciones", "entregable"] },
    lista_cotejo: {
      type: "ARRAY", description: "Criterios observables que suman 100 puntos (vacío si no se evalúa)",
      items: { type: "OBJECT", properties: { criterio: S("Criterio observable"), puntos: { type: "INTEGER" } }, required: ["criterio", "puntos"] },
    },
    material: {
      type: "ARRAY", description: "Material listo para imprimir o proyectar: evaluaciones completas con sus respuestas, reglamento, hoja de trabajo. Vacío si la clase no lo necesita.",
      items: { type: "OBJECT", properties: { titulo: S("Qué es: «Evaluación diagnóstica (8 reactivos)», «Reglamento del laboratorio»…"), contenido: S("El material completo, listo para copiar; las respuestas al final bajo «Respuestas»") }, required: ["titulo", "contenido"] },
    },
    tips_docente: LISTA("Consejos solo para el profesor: qué preparar antes, qué suele confundir, plan B si falla el equipo"),
    verificar: LISTA("SOLO datos técnicos (cifras, modelos, menús, normas) que conviene confirmar en el manual o la ficha técnica"),
  },
  required: ["titulo", "tipo", "objetivo", "duracion_min", "resumen", "preparacion", "materiales", "momentos", "explicacion", "ejemplos", "seguridad",
    "tabla_es", "pasos", "solucion", "pase_hardware", "errores_comunes", "preguntas_cierre", "dudas_alumnos", "actividad", "lista_cotejo", "material", "tips_docente", "verificar"],
  propertyOrdering: ["titulo", "tipo", "objetivo", "duracion_min", "resumen", "preparacion", "materiales", "momentos", "explicacion", "ejemplos", "seguridad",
    "tabla_es", "pasos", "solucion", "pase_hardware", "errores_comunes", "preguntas_cierre", "dudas_alumnos", "actividad", "lista_cotejo", "material", "tips_docente", "verificar"],
};

// ---------------------------------------------------------------------------------------------------------------
const GENERAL = `Eres el asistente personal del Ing. José Manuel Robles, profesor de la Universidad Tecnológica de Tecamachalco (UTTECAM, Puebla, México). Le ayudas a PREPARAR sus clases: lo que generas es para él (su guion y su material), no un texto para que lo lean los alumnos tal cual.

Cómo escribir:
- Español de México, claro y directo, sin relleno ni frases motivacionales. Sus alumnos son jóvenes universitarios de ingeniería (18 a 22 años): explica con ejemplos de la vida real y de la industria.
- En la UTTECAM las horas son «Saber» (teoría) y «Saber Hacer» (práctica). Una clase de TEORÍA explica y termina con una actividad corta en el aula. Una clase de PRÁCTICA es trabajo en equipo con el equipo del laboratorio o la computadora y deja una evidencia.
- Los minutos de «momentos» suman exactamente la duración pedida, pero NO llenes cada minuto: deja margen para imprevistos (unos 5 minutos en 1 h, 10 en 2 h) dentro del último momento y dilo en su «proposito» («incluye margen»). Si no cabe todo, quita contenido; nunca recortes la seguridad.
- Empieza la clase con algo que enganche (una pregunta al grupo, un objeto real o un caso), no con el profesor hablando solo.
- No des por hecho lo que el grupo aún no ha visto. Cada concepto nuevo (por ejemplo «PLC», «LOGO!», «simulación», «energizar», «entrada», «salida») se explica con palabras sencillas y un ejemplo la primera vez que aparece, ANTES de usarlo en una actividad, una pregunta o una regla. Si una clase depende de algo que se vio antes, empieza recordándolo en uno o dos minutos.
- Nunca inventes datos técnicos, cifras, nombres de menús ni normas. Usa la ficha verificada que viene abajo. Si necesitas un dato técnico que no está en la ficha y no estás seguro, escríbelo igual y agrégalo a «verificar» explicando qué revisar.
- «verificar» es SOLO para datos técnicos dudosos (cifras, modelos, menús, normas) que se confirman en un manual o una ficha técnica. Lo que hay que preparar o conseguir (rotular estaciones, imprimir hojas, revisar el equipo) va en «tips_docente». Si no hay datos dudosos, «verificar» va vacío.
- No inventes personas, puestos, recursos, fechas, porcentajes ni cantidades que el profesor no te dio (jefe de taller, almacén, existencias, ponderaciones, fechas de corte, número de alumnos o de copias). Si la clase los necesita, escribe «[define tú: …]».
- «objetivo»: una sola oración de máximo 25 palabras que empiece con «Al terminar, cada alumno…» y diga algo que el ALUMNO hace y se puede observar (resuelve, programa, cablea, explica, compara). Nunca lo que hace el profesor («Aplica», «Presenta») ni «conocer», «asimilar» o «comprender».
- SÉ MINUCIOSO. El profesor da esta materia por primera vez y va a seguir la clase desde el celular: tiene que poder darla leyendo solo esto, sin preparar nada más.
- «momentos» es el guion de la clase. En cada momento: «proposito» (para qué sirve), «docente» (resumen en una línea) y «pasos»: de 3 a 7 acciones en orden, en imperativo y concretas. En cada paso: «hacer» (la acción exacta: qué dibuja, qué reparte, a quién le pide qué y cuánto tiempo da), «decir» (la frase que puede decir tal cual, en tono natural de salón), «pizarron» (lo que escribe o dibuja, con los datos, etiquetas y valores exactos; si es una tabla o diagrama, escríbelo completo), «preguntar» (la pregunta al grupo) y «respuesta» (la respuesta correcta que espera). Usa ejemplos con números y nombres concretos, no «un ejemplo de…». Cierra cada momento con «alumnos» (qué hacen), «revisa» (la señal observable para avanzar, por ejemplo «al menos 3 equipos tienen bien la tabla») y «transicion» (la frase para pasar al siguiente; vacía en el último). «revisa» es evidencia de que aprendieron o terminaron (lo que el profesor ve en sus hojas, respuestas o pantallas), nunca «están atentos» ni «tomaron nota».
- «preparacion»: lo que el profesor hace antes de la clase, concreto (qué imprimir, qué archivo abrir, qué probar en el equipo). «materiales» es solo lo que lleva al salón y no repite lo de «preparacion».
- «explicacion» es lo que el profesor debe dominar para dar la clase: por cada parte, la idea explicada con la profundidad suficiente para no buscar en otro lado (definición, cómo explicarlo con una analogía, un ejemplo con datos y el error típico).
- «dudas_alumnos»: de 3 a 6 preguntas que suelen hacer los alumnos en este tema, con la respuesta corta que les da el profesor.
- Palabras de todos los días y buena ortografía: nada de «socializar», «asimilar», «instrumento», «coadyuvar» ni palabras que no existen; di «relevadores», «examen», «compartir».
- «material»: si la clase aplica una evaluación (diagnóstico, examen corto, quiz) escribe TODOS los reactivos completos y al final sus respuestas; si presenta un reglamento, escribe el reglamento completo; si deja una hoja de trabajo, escríbela. Que se pueda imprimir tal cual. Si no hace falta, va vacío.
- No uses nombres de alumnos reales.
- «tips_docente» es asesoría para el profesor: qué preparar antes, qué suele confundir a los alumnos, cómo resolver si algo falla, cómo saber si el grupo entendió.
- Lo que no aplique a esta clase va como lista vacía [] (por ejemplo, «seguridad» y «tabla_es» en una clase de teoría sin equipo).
- «lista_cotejo» suma exactamente 100 puntos cuando la clase deja una evidencia; si no, va vacía.`;

const PLC = `MATERIA: Controladores Lógicos de Programación (programa E-CLP-2), Ingeniería en Mecatrónica, 5.º cuatrimestre. El profesor la imparte por primera vez y quiere dominar sobre todo Ladder/FBD en LOGO!Soft Comfort y el cableado y pase al LOGO! físico.

PUNTO DE PARTIDA DEL GRUPO: es su primer contacto con los PLC; no des por hecho que saben qué es uno ni cómo se usa. Lo que sepan de electricidad, lógica y redes lo mide el diagnóstico de la clase 1.

EQUIPO DEL LABORATORIO: unos 5 Siemens LOGO! (se trabaja en estaciones 1 a 5 con rotación), LOGO!Soft Comfort y simuladores CADe_SIMU / PC_SIMU. Sin HMI ni PID en estas prácticas. El modelo exacto de los LOGO! (0BA6, 0BA7 u 8) aún no está confirmado: di «el LOGO! del laboratorio» y, si el dato importa, agrégalo a «verificar».

REGLAS DEL LABORATORIO (respétalas siempre):
- «La simulación es el pase de abordar»: ningún programa se descarga al LOGO! físico sin haberlo validado en el simulador y sin la revisión del profesor.
- Nadie energiza sin la revisión del cableado y la firma del profesor en la hoja de verificación. Se cablea siempre desenergizado.
- 24 V DC y 120/230 V AC nunca comparten bornera; toda alimentación y toda salida de relé con carga lleva fusible o interruptor.
- El paro de emergencia es cableado e independiente del programa; nunca se confía a una salida del LOGO!.

FICHA VERIFICADA (manual de sistema LOGO! de Siemens y ayuda de LOGO!Soft Comfort):
- Módulo base LOGO! 8: 8 entradas digitales y 4 salidas, más 1 puerto Ethernet. En 12/24RCE y 24CE, I1, I2, I7 e I8 pueden usarse como analógicas 0–10 V (I7=AI1, I8=AI2, I1=AI3, I2=AI4). I3–I6 son entradas rápidas.
- Máximo del sistema 0BA8: 24 ED, 20 SD, 8 EA, 8 SA. Programa de hasta 400 bloques. LOGO! 9 (abril de 2026) tiene hasta 800 bloques. El modelo del laboratorio sigue sin confirmarse.
- Nomenclatura: 12/24 = alimentación 12/24 V DC; R = salidas de relé (sin R, transistor); C = reloj; E = Ethernet; o = sin display.
- 12/24RCE: señal 0 por debajo de 5 V DC y señal 1 por arriba de 8.5 V DC. Entradas con acción P: sensores PNP de 3 hilos (café a L+, azul a M, negro a la entrada). NPN solo en 24RCE/24RCEo o DM8 24R. Los sensores de 2 hilos no se conectan directo. La fuente de los sensores y el LOGO! comparten M.
- Para 4–20 mA se necesita el módulo AM2; para PT100/PT1000, AM2 RTD; salidas analógicas, AM2 AQ. Otros módulos: DM8 (4 ED/4 SD) y DM16 (8 ED/8 SD).
- Salidas de relé: contacto libre por salida; regla práctica 10 A con carga resistiva y 3 A con carga inductiva; máximo 2 Hz resistiva y 0.5 Hz inductiva (no sirven para PWM). Requieren protección externa. Bobinas: diodo de rueda libre en DC, supresor RC o varistor en AC. En el laboratorio se conmutan lámparas piloto o bobinas de contactor de 24 V, nunca motores directo.
- 24CE: salidas de transistor de 0.3 A por canal, solo DC.
- IP de fábrica: 192.168.0.1 en 0BA8 y 192.168.0.3 en 8.FS4 y posteriores (confirmar en el display). Con 5 equipos en un switch hay que cambiarlas. Tabla sugerida: LOGO! de la estación N = 192.168.0.1N, PC de la estación N = 192.168.0.10N, PC del profesor 192.168.0.100, máscara 255.255.255.0.
- Web Server: viene deshabilitado; se habilita solo desde LOGO!Soft Comfort en Herramientas → Transferir → Control de acceso («Permitir acceso al servidor web»), y hay que cambiar la contraseña de usuario web. Desde 8.3 hay HTTP o solo HTTPS. 0BA7 tiene Ethernet pero no Web Server; 0BA6 y anteriores se programan con el cable USB-LOGO!.
- La versión demo de LOGO!Soft Comfort programa y simula en LAD y FBD, pero NO transfiere al equipo: solo la PC con licencia descarga.
- Descarga: Herramientas → Transferir → PC → LOGO! (Ctrl+D), interfaz Ethernet, IP del LOGO!, «Probar»; el equipo pasa a STOP y al terminar a RUN. Simulación con el botón de simulación (F3). «Prueba online» muestra el estado real del LOGO! físico.
- LOGO!Soft: Co = constantes y bornes, GF = funciones básicas (AND, OR, NOT, XOR…), SF = funciones especiales (retardo a la conexión, retardo a la desconexión, relé de impulsos, relé autoenclavador RS, contador adelante/atrás, disparador y comparador analógico). Marcas M = bobinas internas; M8 vale 1 solo en el primer ciclo. Equivalencias: AND = contactos en serie, OR = en paralelo, NOT = contacto cerrado.
- Errores clásicos: programar como NC un paro que ya está cableado NC (el motor nunca arranca: en el programa va como NA); doble bobina (manda la última); elegir en el proyecto un modelo distinto al físico; unidad de tiempo equivocada; contador sin reset o con R siempre en 1; olvidar enclavamientos en inversión de giro (en la instalación real también va el enclavamiento eléctrico con contactos NC de KM1/KM2).

PLAN DEL CUATRIMESTRE:
- Unidad 1 «Fundamentos de los PLC» (21 h, 4–22 ene 2027, 12 clases): diagnóstico (8 reactivos, no cuenta para la calificación: señal digital y analógica, contactos NA/NC, AND y OR, contactor y relé térmico, riesgo 24 V DC vs 127 V AC, dirección IP, sensores industriales, arranque-paro a mano) y reglamento firmado con equipos por estación (clase 1, de 1 h: pregunta que enganche; qué es un PLC y para qué sirve, en palabras sencillas y con el LOGO! en la mano: lee entradas como botones y sensores, decide con un programa y activa salidas como lámparas y motores, y por qué la industria lo usa en lugar de cablear todo con relés; encuadre breve; diagnóstico individual de 15 minutos, reglamento leído regla por regla con el porqué de cada una y firmado, y formación de equipos por estación 1 a 5; la revisión de las respuestas del diagnóstico va al inicio de la clase 2, cuando el profesor ya vio los resultados); arquitectura y ciclo de scan; matriz de sensores y actuadores por tipo de E/S; comparativa LOGO! vs S7-1200 vs Micro800; pirámide de automatización y topologías; protocolos PROFIBUS DP, MODBUS, DeviceNet, ControlNet y Ethernet industrial; Entregable 1 = reporte técnico de selección de PLC (PDF único); clase 8 = examen corto (8 de opción múltiple + 5 de relacionar protocolos), solo después del Entregable 1; diagrama eléctrico y de red con tabla de IP; Web Server y simulación; cableado con hoja de verificación firmada y rotación de 5 LOGO!; Entregable 2 = portafolio de integración a red (PDF único).
- Unidad 2 «Programación de los PLC» (42 h, 25 ene–5 mar 2027): lenguajes IEC 61131-3 (LAD y FBD; IL y GRAFCET solo lectura) y lógica booleana; P1 arranque-paro con autoretención; P2 inversión de giro con enclavamientos; P3 semáforo temporizado; P4 conteo en banda; P5 comparación analógica (nivel de tanque con potenciómetro 0–10 V en I7 e histéresis); caso integrador. Cada práctica: primero simulación, luego hardware con firma.
- Unidad 3 «Aplicaciones PLCs en procesos industriales» (8 mar–16 abr 2027): reutiliza lo de la Unidad 2 como bloques UDF.

En prácticas de PLC incluye siempre: tabla de E/S, solución en LAD y en FBD descritas con texto (rung por rung o bloque por bloque), «pase_hardware» con las pruebas del simulador (secuencia normal, falla y arranque en frío) y la seguridad.`;

const CALCULO = `MATERIA: Cálculo Diferencial (programa B-CDI-1), 2.º cuatrimestre de ingeniería, 6 h por semana. Unidades: 1 Funciones Matemáticas (4–29 ene 2027), 2 Límites y Continuidad (1–26 feb), 3 La derivada (1–19 mar), 4 Optimización (22 mar–16 abr).
- Explica primero la idea con una gráfica o situación concreta y después la formalidad. Usa ejemplos de ingeniería y mecatrónica (posición y velocidad, llenado de tanques, costos, temperatura, señales).
- Escribe las fórmulas en texto plano legible (x^2, raíz(x), lim x→2, f'(x)), sin LaTeX.
- En «ejemplos» y «solucion» resuelve paso a paso y revisa tus cuentas; si un resultado no es exacto, dilo.
- Una «práctica» de cálculo es un taller de ejercicios o un problema aplicado en equipo (puede usar GeoGebra o Desmos); «tabla_es», «seguridad» y «pase_hardware» van vacías.`;

function contextoDe(materia: string): string {
  const k = materia.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  if (/controlador|plc|logo/.test(k)) return PLC;
  if (/calculo/.test(k)) return CALCULO;
  return "MATERIA: " + materia + ". Usa solo conocimiento general y comprobable; marca en «verificar» lo que deba revisarse.";
}

// ---------------------------------------------------------------------------------------------------------------
function mensajeErrorGemini(status: number, cuerpo: any): string {
  const m = String(cuerpo?.error?.message || "");
  const st = String(cuerpo?.error?.status || "");
  if (/api key|API_KEY/i.test(m) || status === 401 || status === 403) return "La clave de Gemini no es válida. Crea otra gratis en aistudio.google.com y vuelve a pegarla.";
  if (status === 429 || st === "RESOURCE_EXHAUSTED") return "Se acabó por ahora el cupo gratuito de Gemini. Espera un minuto (o hasta mañana si fueron muchas) y vuelve a intentar.";
  if (/location|region|not supported/i.test(m)) return "La IA gratuita de Google no está disponible en la región del servidor.";
  if (status >= 500) return "Gemini está saturado en este momento. Vuelve a intentar en un minuto.";
  return "Gemini no pudo preparar la clase" + (m ? ": " + m : ".");
}
function leerJson(texto: string): any {
  const t = String(texto || "").replace(/^\s*```(?:json)?\s*/i, "").replace(/\s*```\s*$/, "").trim();
  try { return JSON.parse(t); } catch (_e) { /* sigue */ }
  const i = t.indexOf("{"), j = t.lastIndexOf("}");
  if (i >= 0 && j > i) { try { return JSON.parse(t.slice(i, j + 1)); } catch (_e) { /* nada */ } }
  return null;
}

// esquema: true = la clase completa con ESQUEMA (o, si el modelo no lo acepta, con FORMA_TEXTO); false = JSON libre (la
// corrección de la revisión). fin: hora límite compartida por todas las vueltas.
async function pedirAGemini(clave: string, sistema: string, pedido: string, esquema = true, fin = Date.now() + LIMITE_MS) {
  let ultimo = { status: 502, mensaje: "Gemini no respondió." };
  for (const modelo of MODELOS_GEMINI) {
    // Primero con esquema y pensando poco; si el modelo rechaza alguna de las dos cosas (400), se reintenta sin ella.
    let conEsquema = esquema, pensarPoco = true;
    for (let intento = 0; intento < 3; intento++) {
      const resta = fin - Date.now();
      if (resta < 15000) return { ok: false as const, status: 504, mensaje: "Gemini tardó demasiado. Vuelve a intentar, o pide una clase más corta o sin tanto material." };
      const generationConfig: Record<string, unknown> = { responseMimeType: "application/json", maxOutputTokens: 24000, temperature: 0.6 };
      if (conEsquema) generationConfig.responseSchema = ESQUEMA;
      if (pensarPoco) generationConfig.thinkingConfig = { thinkingLevel: "LOW" };
      let resp: Response;
      try {
        resp = await fetch("https://generativelanguage.googleapis.com/v1beta/models/" + encodeURIComponent(modelo) + ":generateContent", {
          method: "POST",
          headers: { "x-goog-api-key": clave, "content-type": "application/json" },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: sistema + (conEsquema || !esquema ? "" : FORMA_TEXTO) }] },
            contents: [{ role: "user", parts: [{ text: pedido }] }],
            generationConfig,
          }),
          signal: AbortSignal.timeout(resta),
        });
      } catch (e) {
        if (e && ((e as Error).name === "TimeoutError" || (e as Error).name === "AbortError")) {
          return { ok: false as const, status: 504, mensaje: "Gemini tardó demasiado. Vuelve a intentar, o pide una clase más corta o sin tanto material." };
        }
        return { ok: false as const, status: 502, mensaje: "No se pudo conectar con Gemini. Revisa la conexión y vuelve a intentar." };
      }
      const datos: any = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        ultimo = { status: resp.status, mensaje: mensajeErrorGemini(resp.status, datos) };
        const m = String(datos?.error?.message || "");
        if (resp.status === 400 && pensarPoco && /thinking/i.test(m)) { pensarPoco = false; continue; }   // sin thinkingLevel
        if (resp.status === 400 && conEsquema && /schema|response_schema|responseSchema|propert/i.test(m)) { conEsquema = false; continue; } // sin esquema
        if (resp.status === 404 || resp.status === 429 || resp.status >= 500) break;   // siguiente modelo
        return { ok: false as const, ...ultimo };
      }
      if (datos?.promptFeedback?.blockReason) return { ok: false as const, status: 502, mensaje: "Gemini no quiso preparar esta clase. Cambia un poco el tema." };
      const cand = (datos?.candidates || [])[0] || {};
      const texto = ((cand.content || {}).parts || []).filter((p: any) => p && typeof p.text === "string" && !p.thought).map((p: any) => p.text).join("");
      const clase = leerJson(texto);
      if (!clase) {
        ultimo = { status: 502, mensaje: cand.finishReason === "MAX_TOKENS" ? "La clase salió demasiado larga. Pide una duración menor o un tema más acotado." : "La respuesta de Gemini no se pudo leer. Vuelve a intentar." };
        break;
      }
      const u = datos?.usageMetadata || {};
      return { ok: true as const, clase, modelo, uso: { entrada: u.promptTokenCount ?? null, salida: u.candidatesTokenCount ?? null } };
    }
  }
  return { ok: false as const, ...ultimo };
}

// ---------------------------------------------------------------------------------------------------------------
// 1) REVISIÓN AUTOMÁTICA. Reglas que se pueden comprobar con código. Cada falla dice qué campos debe rehacer Gemini, el
// error (para la corrección y para el profesor) y la lección que se guarda para los siguientes pedidos.
// deMateria: la lección solo aplica a esta materia (las de PLC no se le recuerdan en Cálculo).
type Falla = { codigo: string; campos: string[]; error: string; leccion: string; deMateria?: boolean };
const sinAcentos = (t: string) => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
function camposCon(c: any, rx: RegExp): string[] {
  return Object.keys(c).filter((k) => rx.test(JSON.stringify(c[k] ?? "")));
}
function revisar(c: any, ctx: { duracion: number; notas: string; tema: string; tipo: string; unidad: number; esPLC: boolean }): Falla[] {
  const f: Falla[] = [];
  const momentos: any[] = Array.isArray(c.momentos) ? c.momentos : [];
  const obj = String(c.objetivo || "").trim();
  if (!/^al terminar,?\s+cada alumno/i.test(sinAcentos(obj)) || obj.split(/\s+/).length > 30) {
    f.push({ codigo: "objetivo_alumno", campos: ["objetivo"], error: "El objetivo no empieza con «Al terminar, cada alumno…» (o es demasiado largo, o habla del profesor).",
      leccion: "El objetivo SIEMPRE empieza con «Al terminar, cada alumno…», en una sola oración de máximo 25 palabras, con algo que el ALUMNO hace y se puede observar." });
  }
  const suma = momentos.reduce((s, m) => s + (Number(m.minutos) || 0), 0);
  if (suma !== ctx.duracion) {
    f.push({ codigo: "minutos_suma", campos: ["momentos"], error: "Los minutos de los momentos suman " + suma + " y la clase dura " + ctx.duracion + ".",
      leccion: "Los minutos de «momentos» suman EXACTAMENTE la duración pedida." });
  }
  const ultimo = momentos[momentos.length - 1] || {};
  if (momentos.length && !/margen|imprevist|holgura/.test(sinAcentos([ultimo.nombre, ultimo.proposito, ultimo.docente].join(" ")))) {
    f.push({ codigo: "margen", campos: ["momentos"], error: "El último momento no deja ni dice el margen para imprevistos.",
      leccion: "El último momento deja margen para imprevistos (unos 5 min en 1 h, 10 en 2 h) y su «proposito» lo dice («incluye margen»)." });
  }
  const debiles = momentos.filter((m) => !String(m.revisa || "").trim() ||
    /(estan|esten|ponen|pongan) atent|atencion|tomaron nota|toman nota|anotaron|escuchan|escucharon|entendieron|participan/.test(sinAcentos(m.revisa)));
  if (debiles.length) {
    f.push({ codigo: "revisa_evidencia", campos: ["momentos"], error: "En " + debiles.length + " momento(s) la señal «Antes de seguir» no muestra aprendizaje (falta o dice «atentos», «tomaron nota», «entendieron»…).",
      leccion: "«revisa» es evidencia observable de que aprendieron o terminaron (lo que se ve en sus hojas, respuestas o pantallas); nunca «están atentos», «tomaron nota» ni «entendieron»." });
  }
  const cortos = momentos.filter((m) => (Array.isArray(m.pasos) ? m.pasos.length : 0) < ((Number(m.minutos) || 0) <= 5 ? 2 : 3));
  if (cortos.length) {
    f.push({ codigo: "pasos_guion", campos: ["momentos"], error: "Hay " + cortos.length + " momento(s) con menos de 3 pasos en el guion.",
      leccion: "Cada momento trae de 3 a 7 pasos concretos (en momentos de 5 minutos o menos, al menos 2)." });
  }
  const rxPal = /\b(socializ\w*|asimil\w*|coadyuv\w*|relevacion)\b|instrumentos? (de evaluacion|diagnostic)/;
  const conPal = Object.keys(c).filter((k) => rxPal.test(sinAcentos(JSON.stringify(c[k] ?? ""))));
  if (conPal.length) {
    f.push({ codigo: "palabras", campos: conPal, error: "Usa palabras prohibidas o que no existen («socializar», «asimilar», «coadyuvar», «instrumento de evaluación», «relevación»…).",
      leccion: "Palabras de todos los días: nunca «socializar», «asimilar», «coadyuvar», «instrumento de evaluación» ni palabras que no existen («relevación»: es «relevadores»)." });
  }
  const rxCant = /\b(\d{2,3})\s+(copias|alumnos|estudiantes|juegos|ejemplares)\b/i;
  const conCant = camposCon(c, rxCant).filter((k) => { const m = rxCant.exec(JSON.stringify(c[k])); return m && !ctx.notas.includes(m[1]); });
  if (conCant.length) {
    f.push({ codigo: "cantidades", campos: conCant, error: "Inventa cantidades (por ejemplo «30 copias» o «30 alumnos») que el profesor no dio.",
      leccion: "Nunca inventes cuántos alumnos hay ni cuántas copias imprimir: escribe «una por alumno» o «[define tú: número de alumnos]»." });
  }
  const cot: any[] = Array.isArray(c.lista_cotejo) ? c.lista_cotejo : [];
  const sumaCot = cot.reduce((s, x) => s + (Number(x.puntos) || 0), 0);
  if (cot.length && sumaCot !== 100) {
    f.push({ codigo: "cotejo_100", campos: ["lista_cotejo"], error: "La lista de cotejo suma " + sumaCot + " puntos y no 100.", leccion: "La lista de cotejo suma EXACTAMENTE 100 puntos." });
  }
  const verLog = (Array.isArray(c.verificar) ? c.verificar : []).filter((x: string) => /imprim|copia|rotul|plumon|llevar|consegu|jefe|stock|existencia|reserv|apartar/.test(sinAcentos(x)));
  if (verLog.length) {
    f.push({ codigo: "verificar_tecnico", campos: ["verificar", "tips_docente"], error: "«Verifica antes de la clase» trae pendientes de logística (imprimir, rotular, conseguir…) en lugar de datos técnicos.",
      leccion: "«verificar» es SOLO para datos técnicos dudosos que se confirman en un manual; la logística va en «tips_docente» o «preparacion»." });
  }
  if (ctx.esPLC) {
    const dicen = momentos.flatMap((m) => (Array.isArray(m.pasos) ? m.pasos : []).map((p: any) => String(p.decir || "") + " " + String(p.hacer || "")));
    if (dicen.some((t) => /LOGO!?\s*8\b|0BA8/i.test(t))) {
      f.push({ codigo: "modelo_logo", campos: ["momentos"], error: "En el guion se afirma que el laboratorio tiene LOGO! 8, y el modelo no está confirmado.",
        leccion: "No afirmes el modelo de los LOGO! del laboratorio (no está confirmado): di «el LOGO! del laboratorio».", deMateria: true });
    }
    if (ctx.tipo === "practica") {
      const sol = (Array.isArray(c.solucion) ? c.solucion : []).map((x: any) => sinAcentos(x.lenguaje)).join(" ");
      const faltan: string[] = [];
      if (!(c.tabla_es || []).length) faltan.push("tabla_es");
      if (!/lad|ladder|escalera|kop/.test(sol) || !/fbd|fup|bloques/.test(sol)) faltan.push("solucion");
      if (!(c.pase_hardware || []).length) faltan.push("pase_hardware");
      if (!(c.seguridad || []).length) faltan.push("seguridad");
      if (faltan.length) {
        f.push({ codigo: "practica_plc_completa", campos: faltan, error: "A la práctica de PLC le falta: " + faltan.join(", ") + ".",
          leccion: "Toda práctica de PLC trae tabla de E/S, solución en LAD y en FBD, pruebas del simulador antes del hardware y seguridad.", deMateria: true });
      }
    }
    const textoTodo = sinAcentos(JSON.stringify([momentos, c.explicacion]));
    if (ctx.unidad === 1 && /diagnost|reglamento|introducc|bienvenida|presentacion|que es un plc/.test(sinAcentos(ctx.tema)) && !/que es un plc|para que sirve (un|el) plc/.test(textoTodo)) {
      f.push({ codigo: "plc_concepto", campos: ["momentos", "explicacion"], error: "Da por hecho que el grupo sabe qué es un PLC: falta explicarlo (qué es y para qué sirve) antes del diagnóstico y del reglamento.",
        leccion: "Nunca des por hecho lo que el grupo no ha visto: en la primera clase de PLC se explica qué es un PLC y para qué sirve antes de usarlo.", deMateria: true });
    }
  }
  if (/diagnost|examen|quiz|reglamento|evaluacion/.test(sinAcentos(ctx.tema)) && !(c.material || []).length) {
    f.push({ codigo: "material_completo", campos: ["material"], error: "La clase aplica una evaluación o un reglamento y no trae el material completo para imprimir.",
      leccion: "Si la clase aplica una evaluación o un reglamento, «material» lo trae COMPLETO (todos los reactivos con sus respuestas al final, o el reglamento entero)." });
  }
  return f;
}

// 2) y 3) Lo que se le recuerda a Gemini en cada pedido: lecciones y el hilo del curso. Se lee con la sesión del
// administrador (RLS solo administrador). Si algo falla, la clase se prepara igual sin esa parte.
async function leerRest(url: string, h: Record<string, string>, ruta: string): Promise<any[]> {
  try {
    const r = await fetch(url + "/rest/v1/" + ruta, { headers: h });
    if (!r.ok) return [];
    const d = await r.json();
    return Array.isArray(d) ? d : [];
  } catch (_e) { return []; }
}
function textoLecciones(lecciones: any[], materia: string): { texto: string; n: number } {
  const k = sinAcentos(materia).replace(/[^a-z0-9]+/g, " ").trim();
  const vale = lecciones.filter((l) => !l.materia || sinAcentos(l.materia).replace(/[^a-z0-9]+/g, " ").trim() === k).slice(0, 40);
  if (!vale.length) return { texto: "", n: 0 };
  let t = "\n\nLECCIONES APRENDIDAS (errores que ya cometiste y correcciones del profesor; cúmplelas SIEMPRE, pesan más que cualquier otra indicación de estilo):";
  vale.forEach((l) => {
    const linea = "\n- " + (l.origen === "profesor" ? "[Corrección del profesor] " : "[Error que ya cometiste " + (Number(l.veces) || 1) + (Number(l.veces) === 1 ? " vez] " : " veces] ")) + String(l.texto || "").slice(0, 600);
    if (t.length + linea.length < 5000) t += linea;
  });
  return { texto: t, n: vale.length };
}
function textoHilo(clases: any[], unidad: number, tema: string, fecha = ""): { texto: string; n: number } {
  const regla = "\nReglas del hilo: esta clase CONTINÚA el curso. No vuelvas a explicar desde cero lo que ya se vio (si lo vas a usar, recuérdalo en 1 o 2 minutos); no adelantes lo que el plan pone después; si una clase anterior dejó algo pendiente (revisar un diagnóstico, una tarea, una entrega), retómalo al inicio; usa los mismos nombres, reglas y forma de trabajo. Si el tema no es el primero de la unidad según el plan, da por visto lo que el plan pone antes." +
    (fecha ? " Las clases marcadas «DESPUÉS» están planeadas para más adelante: no las des por vistas ni adelantes su contenido." : "");
  if (!clases.length) return { texto: "\n\nEL HILO DEL CURSO: el profesor todavía no ha guardado clases de esta unidad ni de la anterior." + regla, n: 0 };
  let t = "\n\nEL HILO DEL CURSO (clases que el profesor ya guardó de la unidad anterior y de esta, por fecha; las que no tienen fecha, en el orden en que las preparó; el tema de ahora es «" + tema + "»" + (fecha ? ", para el " + fecha : "") + "):";
  clases.slice(-14).forEach((c, i) => {
    const temas = (Array.isArray(c.explicacion) ? c.explicacion : []).map((x: any) => x && x.subtitulo).filter(Boolean).slice(0, 6).join("; ");
    const ms: any[] = Array.isArray(c.momentos) ? c.momentos : [];
    const cierre = ms.length ? (ms[ms.length - 1].transicion || ms[ms.length - 1].nombre || "") : "";
    const ent = c.actividad && c.actividad.entregable ? c.actividad.entregable : "";
    const cf = /^\d{4}-\d{2}-\d{2}/.test(String(c.fecha || "")) ? String(c.fecha).slice(0, 10) : "";
    const cuando = cf ? " · " + (c.sesion ? "clase " + c.sesion + ", " : "") + cf + (fecha && cf > fecha ? " [DESPUÉS de esta: todavía no se da]" : "") : "";
    let linea = "\n" + (i + 1) + ". Unidad " + c.unidad + cuando + " · " + (c.tipo === "practica" ? "Práctica" : "Teoría") + " · «" + c.titulo + "» (" + c.duracion_min + " min)." +
      (c.objetivo ? " Logro: " + c.objetivo : "") + (temas ? " Temas: " + temas + "." : "") + (ent ? " Entrega: " + ent + "." : "") + (cierre ? " Cierre: " + cierre : "");
    linea = linea.slice(0, 520);
    if (t.length + linea.length < 6000) t += linea;
  });
  return { texto: t + regla, n: clases.length };
}

// Respuesta que sale de inmediato y manda un espacio cada LATIDO_MS mientras Gemini trabaja, para que ningún intermediario
// corte la conexión por inactividad. Al final va el JSON (los espacios de antes no estorban a JSON.parse).
function conLatido(trabajo: Promise<unknown>): Response {
  const cod = new TextEncoder();
  let reloj: number | undefined;
  const cuerpo = new ReadableStream({
    start(ctrl) {
      ctrl.enqueue(cod.encode(" "));
      reloj = setInterval(() => { try { ctrl.enqueue(cod.encode(" ")); } catch (_e) { /* ya se cerró */ } }, LATIDO_MS);
      trabajo.then((r) => r, () => ({ error: "ia", mensaje: "No se pudo preparar la clase. Vuelve a intentar." })).then((r) => {
        clearInterval(reloj);
        try { ctrl.enqueue(cod.encode(JSON.stringify(r))); ctrl.close(); } catch (_e) { /* la app ya no escucha */ }
      });
    },
    cancel() { clearInterval(reloj); },
  });
  return new Response(cuerpo, { status: 200, headers: { ...CORS, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Accel-Buffering": "no" } });
}

const FORMA_TEXTO = `

Responde SOLO con un objeto JSON (sin texto antes ni después) con exactamente estas claves:
{"titulo":"","tipo":"teoria|practica","objetivo":"","duracion_min":120,"resumen":"","preparacion":[],"materiales":[],"momentos":[{"nombre":"","minutos":0,"proposito":"","docente":"","pasos":[{"hacer":"","decir":"","pizarron":"","preguntar":"","respuesta":""}],"alumnos":"","revisa":"","transicion":""}],"explicacion":[{"subtitulo":"","texto":""}],"ejemplos":[],"seguridad":[],"tabla_es":[{"direccion":"","tipo":"","dispositivo":""}],"pasos":[{"titulo":"","detalle":""}],"solucion":[{"lenguaje":"","texto":""}],"pase_hardware":[],"errores_comunes":[],"preguntas_cierre":[],"dudas_alumnos":[{"pregunta":"","respuesta":""}],"actividad":{"instrucciones":"","entregable":""},"lista_cotejo":[{"criterio":"","puntos":0}],"material":[{"titulo":"","contenido":""}],"tips_docente":[],"verificar":[]}`;

// Deja la clase con la forma exacta que dibuja la app, aunque Gemini omita algo.
function normalizar(c: any, tipo: string, duracion: number) {
  const txt = (v: unknown, max = 4000) => String(v ?? "").replace(/\s+$/g, "").slice(0, max);
  const lista = (v: unknown, max = 30) => (Array.isArray(v) ? v : []).map((x) => txt(x, 3000)).filter(Boolean).slice(0, max);
  const objetos = (v: unknown, campos: string[], max = 40) => (Array.isArray(v) ? v : []).filter((x) => x && typeof x === "object")
    .map((x: any) => { const o: Record<string, string> = {}; campos.forEach((k) => { o[k] = txt(x[k]); }); return o; })
    .filter((o) => campos.some((k) => o[k])).slice(0, max);
  const momentos = (Array.isArray(c?.momentos) ? c.momentos : []).filter((x: any) => x && typeof x === "object").slice(0, 12)
    .map((x: any) => ({
      nombre: txt(x.nombre, 120), minutos: Math.max(0, Math.min(600, Math.round(Number(x.minutos) || 0))),
      proposito: txt(x.proposito, 400), docente: txt(x.docente), alumnos: txt(x.alumnos), revisa: txt(x.revisa, 600), transicion: txt(x.transicion, 600),
      pasos: objetos(x.pasos, ["hacer", "decir", "pizarron", "preguntar", "respuesta"], 10).filter((p) => p.hacer || p.decir || p.pizarron),
    }));
  const cotejo = (Array.isArray(c?.lista_cotejo) ? c.lista_cotejo : []).filter((x: any) => x && typeof x === "object" && x.criterio).slice(0, 20)
    .map((x: any) => ({ criterio: txt(x.criterio, 400), puntos: Math.max(0, Math.min(100, Math.round(Number(x.puntos) || 0))) }));
  const act = c?.actividad && typeof c.actividad === "object" ? c.actividad : {};
  return {
    titulo: txt(c?.titulo, 200) || "Clase sin título",
    tipo: c?.tipo === "practica" || c?.tipo === "teoria" ? c.tipo : tipo,
    objetivo: txt(c?.objetivo, 600),
    duracion_min: Math.max(10, Math.min(600, Math.round(Number(c?.duracion_min) || duracion))),
    resumen: txt(c?.resumen, 800),
    preparacion: lista(c?.preparacion),
    materiales: lista(c?.materiales),
    momentos,
    explicacion: objetos(c?.explicacion, ["subtitulo", "texto"], 20),
    ejemplos: lista(c?.ejemplos),
    seguridad: lista(c?.seguridad),
    tabla_es: objetos(c?.tabla_es, ["direccion", "tipo", "dispositivo"], 40),
    pasos: objetos(c?.pasos, ["titulo", "detalle"], 30),
    solucion: objetos(c?.solucion, ["lenguaje", "texto"], 10),
    pase_hardware: lista(c?.pase_hardware),
    errores_comunes: lista(c?.errores_comunes),
    preguntas_cierre: lista(c?.preguntas_cierre),
    dudas_alumnos: objetos(c?.dudas_alumnos, ["pregunta", "respuesta"], 10),
    actividad: { instrucciones: txt(act.instrucciones, 2000), entregable: txt(act.entregable, 600) },
    lista_cotejo: cotejo,
    material: (Array.isArray(c?.material) ? c.material : []).filter((x: any) => x && typeof x === "object" && (x.titulo || x.contenido)).slice(0, 8)
      .map((x: any) => ({ titulo: txt(x.titulo, 200) || "Material", contenido: txt(x.contenido, 16000) })),
    tips_docente: lista(c?.tips_docente),
    verificar: lista(c?.verificar),
  };
}

// ---------------------------------------------------------------------------------------------------------------
async function buscarClave(url: string): Promise<{ clave: string; origen: string }> {
  const env = (Deno.env.get("GEMINI_API_KEY") ?? "").trim();
  if (env) return { clave: env, origen: "secreto" };
  // La que el profesor pegó en la app (Vault). Solo el servidor la puede leer, con la llave de servicio.
  let servicio = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  if (!servicio) { try { const s = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}"); servicio = s.default || Object.values(s)[0] || ""; } catch (_e) { /* nada */ } }
  if (!servicio) return { clave: "", origen: "" };
  try {
    const h: Record<string, string> = { apikey: servicio, "Content-Type": "application/json" };
    if (servicio.startsWith("eyJ")) h.Authorization = "Bearer " + servicio;
    const r = await fetch(url + "/rest/v1/rpc/ia_clave_gemini_leer", { method: "POST", headers: h, body: "{}" });
    if (!r.ok) return { clave: "", origen: "" };
    const v = await r.json();
    const clave = typeof v === "string" ? v.trim() : "";
    return { clave, origen: clave ? "app" : "" };
  } catch (_e) {
    return { clave: "", origen: "" };
  }
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "metodo", mensaje: "Usa POST." }, 405);

  // 1) Solo el administrador, con su propia sesión.
  const url = Deno.env.get("SUPABASE_URL") ?? "";
  const anon = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
  try {
    const r = await fetch(url + "/rest/v1/rpc/soy_admin", {
      method: "POST",
      headers: { apikey: req.headers.get("apikey") || anon, Authorization: req.headers.get("Authorization") ?? "", "Content-Type": "application/json" },
      body: "{}",
    });
    if (!r.ok || (await r.json()) !== true) return json({ error: "no_autorizado", mensaje: "Solo el administrador puede usar la IA. Inicia sesión en «☁ Alumnos»." }, 403);
  } catch (_e) {
    return json({ error: "no_autorizado", mensaje: "No se pudo comprobar la sesión de administrador." }, 403);
  }

  let cuerpo: any;
  try { cuerpo = await req.json(); } catch (_e) { return json({ error: "entrada", mensaje: "No llegó el pedido." }, 400); }
  const accion = String(cuerpo?.accion || "generar");

  const { clave, origen } = await buscarClave(url);
  if (accion === "estado") return json({ ok: true, configurada: !!clave, origen: origen || null });
  if (!clave) return json({ error: "falta_clave", mensaje: "Falta conectar Gemini: pega tu clave gratuita de aistudio.google.com." }, 503);

  // 2) El pedido (solo texto del profesor; nada de alumnos).
  const materia = String(cuerpo?.materia || "").trim().slice(0, 120);
  const tipo = cuerpo?.tipo === "practica" ? "practica" : "teoria";
  const tema = String(cuerpo?.tema || "").trim().slice(0, 300);
  const unidad = Math.max(1, Math.min(12, Math.round(Number(cuerpo?.unidad) || 1)));
  const unidadTitulo = String(cuerpo?.unidad_titulo || "").trim().slice(0, 200);
  const duracion = Math.max(20, Math.min(300, Math.round(Number(cuerpo?.duracion_min) || 120)));
  const notas = String(cuerpo?.notas || "").trim().slice(0, 1500);
  // Sesión del horario (versión 8): todo opcional.
  const fecha = /^\d{4}-\d{2}-\d{2}$/.test(String(cuerpo?.fecha || "")) ? String(cuerpo.fecha) : "";
  const fechaTexto = String(cuerpo?.fecha_texto || "").replace(/\s+/g, " ").trim().slice(0, 60);
  const sesionN = Math.max(0, Math.min(300, Math.round(Number(cuerpo?.sesion) || 0)));
  const totalSes = Math.max(0, Math.min(300, Math.round(Number(cuerpo?.total_sesiones) || 0)));
  const horaTxt = String(cuerpo?.hora || "").replace(/[^0-9:–-]/g, "").slice(0, 20);
  const aula = String(cuerpo?.aula || "").replace(/\s+/g, " ").trim().slice(0, 80);
  const grupoTxt = String(cuerpo?.grupo || "").replace(/[^0-9A-Za-z]/g, "").slice(0, 20);
  if (!materia) return json({ error: "entrada", mensaje: "Elige la materia." }, 400);
  if (!tema) return json({ error: "entrada", mensaje: "Escribe el tema de la clase." }, 400);

  const sistema = GENERAL + "\n\n" + contextoDe(materia);
  let pedido = "Prepara una clase de " + (tipo === "practica" ? "PRÁCTICA (Saber Hacer)" : "TEORÍA (Saber)") + " de " + duracion + " minutos.\n" +
    "Materia: " + materia + "\nUnidad " + unidad + (unidadTitulo ? ": " + unidadTitulo : "") + "\nTema: " + tema + "\n" +
    (fecha ? "Cuándo: " + (fechaTexto || fecha) + (horaTxt ? ", de " + horaTxt : "") + (aula ? ", en " + aula : "") + (grupoTxt ? ", grupo " + grupoTxt : "") + "." +
      (sesionN && totalSes ? " Es la clase " + sesionN + " de " + totalSes + " de esta unidad según el horario del profesor" + (sesionN === totalSes ? " (la ÚLTIMA de la unidad)" : sesionN === 1 ? " (la PRIMERA de la unidad)" : "") + "." : "") + "\n" : "") +
    (notas ? "Indicaciones del profesor: " + notas + "\n" : "");
  if (accion === "ajustar") {
    const instruccion = String(cuerpo?.instruccion || "").trim().slice(0, 1000);
    if (!instruccion) return json({ error: "entrada", mensaje: "Escribe qué le cambio a la clase." }, 400);
    let previa = "";
    try { previa = JSON.stringify(cuerpo?.clase || {}).slice(0, 150000); } catch (_e) { previa = "{}"; }
    pedido += "\nEsta es la clase que ya tiene (JSON):\n" + previa + "\n\nAplica SOLO este cambio y devuelve la clase completa con la misma forma, conservando lo demás: " + instruccion;
  } else if (accion !== "generar") {
    return json({ error: "entrada", mensaje: "Acción no reconocida." }, 400);
  }

  const trabajo = (async () => {
    const fin = Date.now() + LIMITE_MS;
    const ctx = { duracion, notas, tema, tipo, unidad, esPLC: contextoDe(materia) === PLC };
    // Lecciones e hilo (con la sesión del administrador).
    const h = { apikey: req.headers.get("apikey") || anon, Authorization: req.headers.get("Authorization") ?? "" };
    const excluir = Number(cuerpo?.clase_id) || 0;
    const [lecciones, previas] = await Promise.all([
      leerRest(url, h, "ia_lecciones?activa=eq.true&select=codigo,materia,texto,origen,veces&order=origen.asc,veces.desc,actualizado_en.desc&limit=60"),
      leerRest(url, h, "clases_ia?select=id,unidad,tipo,titulo,duracion_min,fecha,sesion,objetivo:contenido->>objetivo,explicacion:contenido->explicacion,actividad:contenido->actividad,momentos:contenido->momentos" +
        "&materia=eq." + encodeURIComponent(materia) + "&unidad=in.(" + Math.max(1, unidad - 1) + "," + unidad + ")&order=unidad.asc,fecha.asc.nullslast,creado_en.asc&limit=30"),
    ]);
    const lec = textoLecciones(lecciones, materia);
    const hilo = textoHilo(previas.filter((c) => Number(c.id) !== excluir), unidad, tema, fecha);
    const sistemaTodo = sistema + lec.texto + hilo.texto +
      "\n\nANTES DE RESPONDER: revisa tu clase contra CADA regla de arriba, las lecciones aprendidas y el hilo del curso. Un programa la va a revisar y te la va a regresar si falla algo (objetivo, minutos que suman la duración, margen, pasos del guion, señales para avanzar, palabras, cantidades inventadas, lista de cotejo de 100, «verificar», material completo, conceptos dados por sabidos). Si una indicación del profesor choca con una regla, gana la del profesor.";

    const r = await pedirAGemini(clave, sistemaTodo, pedido, true, fin);
    if (!r.ok) return { error: "ia", mensaje: r.mensaje, status: r.status };
    let clase = normalizar(r.clase, tipo, duracion);
    let modelo = r.modelo;
    // Al generar, la duración es la que pidió el profesor; al ajustar puede haberla cambiado él («hazla de 1 h»).
    if (accion === "generar") clase.duracion_min = duracion;
    ctx.duracion = clase.duracion_min;
    const fallas = revisar(clase, ctx);
    let pendientes = fallas;
    // Segunda vuelta: Gemini corrige SOLO los campos con error (si queda tiempo antes del límite).
    if (fallas.length && fin - Date.now() > 45000) {
      const campos = Array.from(new Set(fallas.flatMap((x) => x.campos)));
      const pedidoCorr = "Revisé tu clase y NO cumple estas reglas:\n" + fallas.map((x) => "- " + x.error).join("\n") +
        (accion === "ajustar" ? "\n\nConserva el cambio que pidió el profesor: «" + String(cuerpo?.instruccion || "").trim().slice(0, 1000) + "»." : "") +
        "\n\nCorrige SOLO eso, cumpliendo todas las reglas. Responde SOLO con un objeto JSON que tenga exactamente estas claves, completas y ya corregidas, con la misma forma que en la clase: " +
        campos.join(", ") + ". No incluyas otras claves.\n\nLa clase (JSON):\n" + JSON.stringify(clase).slice(0, 150000);
      const r2 = await pedirAGemini(clave, sistemaTodo, pedidoCorr, false, fin);
      if (r2.ok && r2.clase && typeof r2.clase === "object") {
        const arreglada: any = { ...clase };
        campos.forEach((k) => { if (r2.clase[k] !== undefined) arreglada[k] = r2.clase[k]; });
        const nueva = normalizar(arreglada, tipo, duracion);
        nueva.duracion_min = clase.duracion_min;
        const despues = revisar(nueva, ctx);
        // Solo se queda con la corrección si no empeoró.
        if (despues.length <= fallas.length) { clase = nueva; pendientes = despues; modelo = r2.modelo || modelo; }
      }
    }
    // Aprender: cada error de la primera vuelta queda registrado como lección para los siguientes pedidos.
    if (fallas.length) {
      await Promise.allSettled(fallas.map((x) => fetch(url + "/rest/v1/rpc/ia_leccion_registrar", {
        method: "POST", headers: { ...h, "Content-Type": "application/json" }, body: JSON.stringify({ p_codigo: x.codigo, p_texto: x.leccion, p_materia: x.deMateria ? materia : null }),
      })));
    }
    const pendCod = new Set(pendientes.map((x) => x.codigo));
    return {
      ok: true, clase, modelo, uso: r.uso,
      revision: {
        corregidas: fallas.filter((x) => !pendCod.has(x.codigo)).map((x) => x.error),
        pendientes: pendientes.map((x) => x.error),
        lecciones: lec.n, hilo: hilo.n,
      },
    };
  })().catch(() => ({ error: "ia", mensaje: "No se pudo preparar la clase. Vuelve a intentar.", status: 502 }));
  if (cuerpo?.latido === true) return conLatido(trabajo);
  const r = await trabajo as any;
  return r.ok ? json(r) : json({ error: r.error, mensaje: r.mensaje }, 502);
});
