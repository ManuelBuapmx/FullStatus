/* ============================================================================
   Propiedad intelectual de PRISMAL MESH. Todos los derechos reservados.

   supabase-examenes.js  (FullStatus)

   Pestaña "Exámenes": sube a Supabase los exámenes que los alumnos contestan en la app
   FullStatus Student. El profesor pega un script de Apps Script para Forms (el que genera
   Gemini); la app lo ANALIZA, muestra una vista previa (secciones, preguntas, respuesta
   correcta, videos) y, al confirmar, lo guarda en las tablas `materias` y `preguntas`. Es la
   misma lógica de la pestaña "Importar" de admin.html (repo CMKAdmin), portada aquí.

   DECISIONES (el porqué)
   - Reutiliza la sesión de administrador de supabase-asistencias.js (window.FullStatusSupabase),
     igual que supabase-calificaciones.js: no hay un segundo inicio de sesión ni otra copia de
     la clave. Hay que cargar ESE script antes que este, ambos después de app.js.
   - Offline primero: analizar el script NO necesita internet; solo cargar materias y subir.
     El script pegado se guarda como borrador en este equipo (localStorage). Sin internet o sin
     sesión no pasa nada malo y el resto de FullStatus sigue igual.
   - El script pegado se EJECUTA para analizarlo (new Function), por eso corre aislado: en un
     iframe con sandbox="allow-scripts" SIN allow-same-origin, que no puede leer el localStorage
     ni el IndexedDB de FullStatus (asistencias, token de Drive, copia del Excel).
   - Subida segura: al reemplazar un examen primero se insertan las preguntas nuevas
     DESACTIVADAS, luego se desactivan las anteriores y al final se activan las nuevas. Si algo
     falla a la mitad, el alumno nunca se queda sin examen (admin.html desactivaba primero).
   - La respuesta correcta solo se lee en «Mis exámenes → Preguntas» (6/dic/2026), con sesión de administrador, para ver y
     corregir preguntas. Editar no recalcula resultados ya guardados; las preguntas se desactivan, nunca se borran desde aquí.
   - Una materia nueva se crea ACTIVA (Supabase la activa sola con un trigger) y aparece de inmediato en
     FullStatus Student; fijar su horario o asignaciones se sigue haciendo en el panel de administración (admin.html).
   - No usa alert()/confirm()/prompt() (Electron): la confirmación va dentro de la pestaña.
   - DESTINO DEL EXAMEN = Materia + Unidad + Tipo (10/nov/2026). La materia sale de la tabla
     `materias` de Supabase (las materias base, la misma lista que ve FullStatus Student; sin las
     «Materia · Tipo»). Solo si esa tabla viene vacía se usan de respaldo las materias de inglés y
     Ética de los grupos (window.FullStatusMateriasGrupos, definida en app.js). La unidad se guarda en preguntas.seccion como «Unidad N» (así
     arma FullStatus Student su menú). CADA UNIDAD tiene su propio Ordinario, Remedial y Extraordinarios (11/nov/2026): cada combinación es su propia
     fila de `materias`, nombrada «<Materia> · Unidad N» (Ordinario) o «<Materia> · Unidad N · <Tipo>» (Remedial,
     Extraordinario 1, 2 o 3), y se crea activa. El tipo NO es una columna nueva: el servidor lo reconoce por el nombre
     y arma la cadena por unidad (mis_examenes / _elegible_siguiente_examen). FullStatus Student, el horario/asignación de
     admin.html y la pestaña Resultados (que muestra el nombre como «Tipo de examen») funcionan sin migraciones.
   - Reemplazar solo desactiva las preguntas ACTIVAS DE LA MISMA UNIDAD; las otras unidades no se tocan.
   - Cada examen (unidad de una materia/tipo) es independiente y su numeración empieza en 1. Si la
     unidad todavía no tiene preguntas activas no se pregunta nada (no hay qué reemplazar); la opción
     Reemplazar/Agregar solo aparece cuando ya hay un examen activo en esa unidad.
   ============================================================================ */
(function () {
  'use strict';

  const CLAVE_BORRADOR = 'fullstatusExamenesBorrador_v1'; // { texto, materiaNombre, unidad, tipo, modo }
  const ESPERA_ANALISIS_MS = 10000;                       // tope para el análisis aislado del script
  const TIPOS_EXAMEN = ['Ordinario', 'Remedial', 'Extraordinario 1', 'Extraordinario 2', 'Extraordinario 3', 'Prueba'];
  const MAX_UNIDADES = 5;                                 // unidades que ofrece la lista (1 a 5)
  // Versiones de un mismo examen (misma unidad y tipo). La «A» es la de siempre y no agrega nada al nombre;
  // las demás van al final: «INGLÉS VI · Unidad 1 · Remedial · Versión B». Cada versión es su propia fila en `materias`.
  const VERSIONES = ['A', 'B', 'C', 'D', 'E', 'F'];

  // =========================================================================
  // 1) LIMPIEZA Y CORRECCIÓN DEL SCRIPT PEGADO (portado de admin.html)
  // =========================================================================
  // Arregla lo que suele romperse al copiar de un chat: marcas ```, caracteres invisibles, comillas
  // curvas, saltos de línea que parten un texto y comillas interiores sin escapar. Regla de oro: un
  // script que ya compila NUNCA se modifica (ver prepararScript).

  // Quita las marcas ``` (con o sin lenguaje) que rodean el código al copiarlo de un chat.
  function quitarMarcasBloque(c) {
    return c.replace(/^\s*```[a-zA-Z]*[ \t]*\n?/, "").replace(/\n?[ \t]*```\s*$/, "");
  }
  function limpiarScript(c) {
    var avisos = [], o = c;
    c = quitarMarcasBloque(c);
    if (c !== o) avisos.push("Se quitaron las marcas de bloque de código (```).");
    o = c;
    // Invisibles que JavaScript NO acepta como espacio y espacios "especiales" -> espacio normal.
    c = c.replace(/[\u00AD\u180E\u200B-\u200F\u202A-\u202E\u2060-\u2064\u2066-\u206F\uFEFF\uFFFC]/g, "")
         .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
         .replace(/[\u00A0\u1680\u2000-\u200A\u202F\u205F\u3000]/g, " ");
    if (c !== o) avisos.push("Se quitaron espacios o caracteres invisibles copiados del chat o documento.");
    return { codigo: c.trim(), avisos: avisos };
  }
  // Comillas tipográficas -> rectas. Solo se prueba como alternativa si el script no compila.
  function comillasRectas(c) { return c.replace(/[\u201C\u201D]/g, '"').replace(/[\u2018\u2019]/g, "'"); }

  // Devuelve el error de sintaxis del código (o null si compila). Solo COMPILA, no ejecuta nada.
  function errorDeSintaxis(c) {
    try { new Function("FormApp", "Logger", "Utilities", "DriveApp", "SpreadsheetApp", "PropertiesService", c); return null; }
    catch (e) { return e; }
  }

  // Recorre el código sabiendo si está dentro de un texto, comentario o plantilla y arregla:
  // saltos de línea reales dentro de un texto (-> \n), comillas interiores sin escapar y comillas
  // curvas fuera de textos. Solo se llama cuando el código NO compila.
  function repararScript(c) {
    var out = "", n = c.length, i = 0, q = null;
    var saltos = 0, escapadas = 0, curvas = 0;
    // ¿Lo que sigue a la comilla en la posición j puede venir tras CERRAR un texto?
    function cierraTexto(j) {
      var k = j + 1;
      while (k < n && (c.charAt(k) === " " || c.charAt(k) === "\t")) k++;
      if (k >= n) return true;
      var s = c.charAt(k);
      if (s === "\n" || s === "\r" || ",;)]}+:".indexOf(s) >= 0) return true;
      return s === "." && /[A-Za-z_$]/.test(c.charAt(k + 1));
    }
    while (i < n) {
      var ch = c.charAt(i);
      if (q === null) {
        if (ch === "/" && c.charAt(i + 1) === "/") {
          var fl = c.indexOf("\n", i); if (fl < 0) fl = n;
          out += c.slice(i, fl); i = fl; continue;
        }
        if (ch === "/" && c.charAt(i + 1) === "*") {
          var fb = c.indexOf("*/", i + 2); fb = fb < 0 ? n : fb + 2;
          out += c.slice(i, fb); i = fb; continue;
        }
        if (ch === "`") {
          var j = i + 1;
          while (j < n && c.charAt(j) !== "`") { if (c.charAt(j) === "\\") j++; j++; }
          out += c.slice(i, j + 1); i = j + 1; continue;
        }
        if (ch === '"' || ch === "'") { q = ch; out += ch; i++; continue; }
        if (ch === "\u201C" || ch === "\u201D") { q = '"'; out += '"'; curvas++; i++; continue; }
        if (ch === "\u2018" || ch === "\u2019") { q = "'"; out += "'"; curvas++; i++; continue; }
        out += ch; i++; continue;
      }
      // --- dentro de un texto ---
      if (ch === "\\") { out += ch + c.charAt(i + 1); i += 2; continue; }
      if (ch === "\r" && c.charAt(i + 1) === "\n") { out += "\\n"; saltos++; i += 2; continue; }
      if (ch === "\n" || ch === "\r") { out += "\\n"; saltos++; i++; continue; }
      var cierre = ch === q
        || (q === '"' && (ch === "\u201C" || ch === "\u201D"))
        || (q === "'" && (ch === "\u2018" || ch === "\u2019"));
      if (cierre) {
        if (cierraTexto(i)) { out += q; q = null; i++; continue; }
        if (ch === q) { out += "\\" + q; escapadas++; i++; continue; }
      }
      out += ch; i++;
    }
    var avisos = [];
    if (saltos) avisos.push("Se unieron " + saltos + " salto(s) de línea que estaban partiendo un texto en dos (ahora son \\n).");
    if (escapadas) avisos.push("Se escaparon " + escapadas + " comilla(s) que estaban dentro de un texto y lo cortaban.");
    if (curvas) avisos.push("Se cambiaron comillas tipográficas por comillas normales.");
    return { codigo: out, avisos: avisos };
  }

  // Limpieza + reparación. Devuelve { codigo, avisos, error }; "error" es null si ya compila. Se
  // prueban varias versiones y gana la primera que compila.
  function prepararScript(texto) {
    var tal = quitarMarcasBloque(texto).trim();
    if (!errorDeSintaxis(tal)) return { codigo: tal, avisos: [], error: null };
    var limp = limpiarScript(texto), base = limp.codigo, previos = limp.avisos.slice();
    var err = errorDeSintaxis(base);
    if (!err) return { codigo: base, avisos: previos, error: null };
    var rect = comillasRectas(base);
    var candidatos = [];
    var rep = repararScript(base);
    if (rep.codigo !== base) candidatos.push({ c: rep.codigo, av: rep.avisos });
    if (rect !== base) {
      candidatos.push({ c: rect, av: ["Se cambiaron las comillas tipográficas por comillas normales."] });
      var rep2 = repararScript(rect);
      if (rep2.codigo !== rect) candidatos.push({ c: rep2.codigo, av: ["Se cambiaron las comillas tipográficas por comillas normales."].concat(rep2.avisos) });
    }
    for (var k = 0; k < candidatos.length; k++) {
      if (!errorDeSintaxis(candidatos[k].c)) return { codigo: candidatos[k].c, avisos: previos.concat(candidatos[k].av), error: null };
    }
    return { codigo: base, avisos: previos, error: err };
  }

  // Dice en qué línea está el error de sintaxis (compila el código línea por línea cerrando lo que
  // falte). Un error de sintaxis nunca "se cura" al agregar más líneas, por eso se descartan los falsos.
  function localizarError(c) {
    var lineas = c.split("\n"), pila = [], enBloque = false, candidato = null;
    var cierre = { "(": ")", "[": "]", "{": "}" };
    for (var k = 0; k < lineas.length; k++) {
      var L = lineas[k], q = null;
      for (var i = 0; i < L.length; i++) {
        var ch = L.charAt(i);
        if (enBloque) { if (ch === "*" && L.charAt(i + 1) === "/") { enBloque = false; i++; } continue; }
        if (q) { if (ch === "\\") i++; else if (ch === q) q = null; continue; }
        if (ch === "/" && L.charAt(i + 1) === "/") break;
        if (ch === "/" && L.charAt(i + 1) === "*") { enBloque = true; i++; continue; }
        if (ch === '"' || ch === "'") q = ch;
        else if (cierre[ch]) pila.push(ch);
        else if (ch === ")" || ch === "]" || ch === "}") pila.pop();
      }
      var cierres = pila.slice().reverse().map(function (x) { return cierre[x]; }).join("");
      var e = errorDeSintaxis(lineas.slice(0, k + 1).join("\n") + "\n" + cierres);
      if (e) { if (!candidato) candidato = { linea: k + 1, texto: L, mensaje: e.message }; }
      else candidato = null;
    }
    return candidato;
  }
  // Lista los caracteres raros de una línea (código Unicode) para ver qué se coló.
  function caracteresRaros(t) {
    var hallados = [], vistos = {};
    var re = /[\u00A0\u00AD\u1680\u180E\u2000-\u200F\u2028-\u202F\u205F-\u206F\u3000\uFEFF\uFFFC\u201C\u201D\u2018\u2019]/g, m;
    while ((m = re.exec(t))) {
      var cod = "U+" + ("0000" + m[0].charCodeAt(0).toString(16).toUpperCase()).slice(-4);
      if (!vistos[cod]) { vistos[cod] = true; hallados.push(cod); }
    }
    return hallados;
  }
  // Traduce los errores típicos de JavaScript a algo que el profesor pueda corregir.
  function explicarError(e, codigo) {
    var m = String((e && e.message) || e), d, f;
    if (e instanceof SyntaxError) {
      var donde = "", loc = codigo ? localizarError(codigo) : null;
      if (loc) {
        var corto = loc.texto.length > 110 ? loc.texto.slice(0, 110) + "…" : loc.texto;
        var raros = caracteresRaros(loc.texto);
        donde = " Línea " + loc.linea + ": «" + corto.trim() + "»." + (raros.length ? " Contiene caracteres raros (" + raros.join(", ") + ")." : "");
      }
      return "error de sintaxis (" + m + ")." + donde + " Revisa comillas, paréntesis, llaves y comas de esa línea (o de la anterior). Si no ves el problema, pídele a la IA que te regenere el script.";
    }
    if ((d = /^(\S+) is not defined/.exec(m))) return "el script usa «" + d[1] + "», que la app no conoce. Quita esa línea o define la variable.";
    if ((f = /^(\S+) is not a function/.exec(m))) return "el script llama a «" + f[1] + "», que la app no soporta. Quita esa línea.";
    return m;
  }

  // =========================================================================
  // 2) EJECUCIÓN DEL SCRIPT (simula FormApp). IMPORTANTE: esta función debe ser AUTOCONTENIDA (no usar
  //    nada de fuera): su código fuente se copia dentro del iframe aislado con Function.toString().
  // =========================================================================
  // El script se pega casi tal cual como Apps Script de Forms: FormApp.create(título),
  // exam.addMultipleChoiceItem(), item.setTitle(...), item.createChoice(valor, esCorrecta),
  // addSectionHeaderItem / addPageBreakItem (título = sección, helpText = contexto) y addVideoItem
  // (URL = contexto). Lo que la app no usa se ignora y se avisa. Devuelve { preguntas, avisos }.
  function ejecutarScript(codigo) {
    var examenesGenerados = [];
    var ignorados = {};
    // Comodín para APIs de Google que no se simulan (Utilities, DriveApp...): acepta todo.
    var NOOP = typeof Proxy === "function"
      ? new Proxy(function () {}, { get: function (t, k) { return k === Symbol.toPrimitive ? function () { return ""; } : NOOP; }, apply: function () { return NOOP; } })
      : {};
    // Envuelve un objeto simulado: lo que no define se ignora (y permite seguir encadenando).
    function tolerante(obj) {
      if (typeof Proxy !== "function") return obj;
      var envuelto = new Proxy(obj, { get: function (t, k) {
        if (typeof k !== "string" || k in t) return t[k];
        ignorados[k] = true;
        return function () { return envuelto; };
      } });
      return envuelto;
    }
    // Campo de texto del formulario original: se ignora por completo.
    function itemTexto() {
      var item = {};
      item.setTitle = function () { return item; };
      item.setRequired = function () { return item; };
      item.setHelpText = function () { return item; };
      item = tolerante(item);
      return item;
    }
    // Lista desplegable (datos del alumno): se ignora por completo.
    function itemLista() {
      var item = {};
      item.setTitle = function () { return item; };
      item.setRequired = function () { return item; };
      item.createChoice = function (valor) { return { valor: valor }; };
      item.setChoices = function () { return item; };
      item = tolerante(item);
      return item;
    }
    // Pregunta de opción múltiple: la única que se convierte en pregunta real.
    function itemOpcionMultiple(lista, seccion, contexto) {
      var p = { texto: "", opciones: [], correcta: -1, orden: lista.length + 1, activa: true, seccion: seccion || null, contexto: contexto || null };
      lista.push(p);
      var item = {};
      item.setTitle = function (t) { p.texto = String(t); return item; };
      item.setRequired = function () { return item; };
      item.setPoints = function () { return item; };
      item.setHelpText = function () { return item; };
      // createChoice registra la opción en el orden en que se crea y guarda la posición de la correcta.
      item.createChoice = function (valor, esCorrecta) {
        var idx = p.opciones.length;
        p.opciones.push(String(valor));
        if (esCorrecta) p.correcta = idx;
        return { valor: valor, idx: idx };
      };
      item.setChoiceValues = function (arr) { p.opciones = arr.map(String); return item; };
      item.setChoices = function () { return item; };
      item.setCorrectAnswer = function (letraOIndice) {
        p.correcta = typeof letraOIndice === "number" ? letraOIndice : String(letraOIndice).toUpperCase().charCodeAt(0) - 65;
        return item;
      };
      item = tolerante(item);
      return item;
    }
    // Simula el objeto "formulario" que devuelve FormApp.create(título).
    function crearExam(titulo) {
      var lista = [];
      var seccion = titulo ? String(titulo) : null;
      var contextoVigente = null;
      examenesGenerados.push({ titulo: seccion, preguntas: lista });
      var exam = {};
      exam.setTitle = function (t) { seccion = String(t); examenesGenerados[examenesGenerados.length - 1].titulo = seccion; return exam; };
      exam.setDescription = function () { return exam; };
      exam.setIsQuiz = function () { return exam; };
      exam.setConfirmationMessage = function () { return exam; };
      exam.setShuffleQuestions = function () { return exam; };
      exam.addTextItem = function () { return itemTexto(); };
      exam.addParagraphTextItem = function () { return itemTexto(); };
      exam.addListItem = function () { return itemLista(); };
      exam.addMultipleChoiceItem = function () { return itemOpcionMultiple(lista, seccion, contextoVigente); };
      exam.addCheckboxItem = function () { return itemOpcionMultiple(lista, seccion, contextoVigente); };
      // Encabezado de sección / salto de página: su título pasa a ser la sección de las preguntas que
      // le siguen (y el video anterior deja de aplicar). Su texto de ayuda es el CONTEXTO de esas preguntas.
      exam.addSectionHeaderItem = exam.addPageBreakItem = function () {
        contextoVigente = null;
        var it = {};
        it.setTitle = function (t) { seccion = String(t); examenesGenerados[examenesGenerados.length - 1].titulo = seccion; return it; };
        it.setHelpText = function (t) { contextoVigente = String(t).trim() || null; return it; };
        it = tolerante(it);
        return it;
      };
      // Video de Forms: su URL pasa a ser el contexto (video) de las preguntas siguientes.
      exam.addVideoItem = function () {
        var it = {};
        it.setVideoUrl = function (u) { contextoVigente = String(u); return it; };
        it = tolerante(it);
        return it;
      };
      exam = tolerante(exam);
      return exam;
    }
    var FormApp = { create: crearExam, getActiveForm: function () { return crearExam(null); }, openById: function () { return crearExam(null); }, openByUrl: function () { return crearExam(null); } };
    if (typeof Proxy === "function") FormApp = new Proxy(FormApp, { get: function (t, k) { return k in t ? t[k] : NOOP; } });

    // Si el script define funciones las ejecuta como "Ejecutar", pero SOLO las que no reciben
    // parámetros y que nadie más llama (si no, se ejecutarían dos veces y duplicarían preguntas).
    var nombresFunciones = [];
    var re = /function\s+([A-Za-z_$][\w$]*)\s*\(\s*\)/g, m;
    while ((m = re.exec(codigo))) {
      var usos = codigo.match(new RegExp("\\b" + m[1].replace(/\$/g, "\\$") + "\\s*\\(", "g")) || [];
      if (usos.length <= 1) nombresFunciones.push(m[1]);
    }
    var llamadas = nombresFunciones.map(function (n) {
      return "if (typeof " + n + " === 'function') { " + n + "(); }";
    }).join("\n");

    var Logger = { log: function () {} };
    var correr = new Function("FormApp", "Logger", "Utilities", "DriveApp", "SpreadsheetApp", "PropertiesService", codigo + "\n" + llamadas);
    correr(FormApp, Logger, NOOP, NOOP, NOOP, NOOP);

    if (!examenesGenerados.length) {
      throw new Error("El script no llegó a llamar FormApp.create(...). Si tu examen está adentro de una función, revisa que el nombre esté bien escrito.");
    }
    // Une las preguntas de todos los exámenes generados, en orden, y las numera de corrido.
    var todas = [];
    examenesGenerados.forEach(function (ex) { ex.preguntas.forEach(function (p) { todas.push(p); }); });
    if (!todas.length) {
      throw new Error("El script creó el examen pero no agregó ninguna pregunta. Revisa que llames a addMultipleChoiceItem().");
    }
    todas.forEach(function (p, i) {
      p.orden = i + 1;
      // La app del alumno numera sola: se quita la numeración del título ("1. ", "2) ").
      p.texto = p.texto.trim().replace(/^\d+\s*[.)]\s+/, "");
      if (!p.texto) p._error = "Falta el título de la pregunta (setTitle).";
      else if (p.opciones.length < 2) p._error = "Necesita al menos 2 opciones.";
      else if (p.opciones.some(function (o) { return !o.trim(); })) p._error = "Hay una opción vacía.";
      else if (p.correcta < 0 || p.correcta >= p.opciones.length) p._error = "No se marcó cuál opción es la correcta (createChoice(valor, true)).";
      else p._error = null;
    });
    var nIg = Object.keys(ignorados);
    return { preguntas: todas, avisos: nIg.length ? ["Se ignoraron llamadas de Forms que la app no usa: " + nIg.join(", ") + "."] : [] };
  }

  // Id de video de un link de YouTube (watch, youtu.be, embed, shorts, live) dentro de un texto, o null.
  function extraerIdYoutube(texto) {
    var m = /(?:youtube\.com\/(?:watch\?(?:[^\s"'&]*&)?v=|embed\/|shorts\/|live\/)|youtu\.be\/)([A-Za-z0-9_-]{6,})/.exec(texto || "");
    return m ? m[1] : null;
  }
  // Revisión posterior al análisis (en la app, fuera del aislamiento). Reglas de FullStatus Student:
  //  - Un link de YouTube se guarda SIEMPRE como https://www.youtube.com/watch?v=ID (el formato que
  //    reconoce su index.html); si el contexto traía además texto, la app del alumno solo muestra el video.
  //  - Un link que NO sea de YouTube es error: abrir otra app le quita el foco y anula el examen.
  function revisarPreguntas(lista) {
    lista.forEach(function (p) {
      if (p._error || !p.contexto) return;
      var id = extraerIdYoutube(p.contexto);
      if (id) p.contexto = "https://www.youtube.com/watch?v=" + id;
      else if (/https?:\/\//i.test(p.contexto)) p._error = "El contexto trae un link que no es de YouTube. Los links externos rompen el examen: usa un video de YouTube o solo texto.";
    });
    return lista;
  }

  // Ejecuta el script en un iframe con sandbox="allow-scripts" (sin allow-same-origin): origen opaco, sin
  // acceso al almacenamiento de FullStatus. El código se mete en el propio srcdoc, así no hay
  // "apretón de manos": el iframe corre, responde con postMessage y se destruye.
  function ejecutarAislado(codigo) {
    return new Promise(function (resolver, rechazar) {
      var id = "fsx" + Date.now() + "_" + Math.random().toString(36).slice(2);
      var iframe = document.createElement("iframe");
      iframe.setAttribute("sandbox", "allow-scripts");
      iframe.style.display = "none";
      var tempo;
      function limpiar() {
        window.removeEventListener("message", alRecibir);
        clearTimeout(tempo);
        if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
      }
      function alRecibir(ev) {
        if (ev.source !== iframe.contentWindow) return; // solo este iframe
        var d = ev.data || {};
        if (d.id !== id) return;
        limpiar();
        if (d.ok) resolver(d);
        else rechazar(d.esSintaxis ? new SyntaxError(d.mensaje) : new Error(d.mensaje));
      }
      window.addEventListener("message", alRecibir);
      tempo = setTimeout(function () { limpiar(); rechazar(new Error("El análisis tardó demasiado y se canceló. Revisa que el script no tenga ciclos infinitos.")); }, ESPERA_ANALISIS_MS);
      // "<" se escapa para que nada del script cierre la etiqueta <script> del srcdoc.
      function seguro(s) { return s.replace(/</g, "\\u003c"); }
      var js = "var ejecutarScript = " + ejecutarScript.toString() + ";\n"
        + "var CODIGO = " + seguro(JSON.stringify(codigo)) + ", ID = " + seguro(JSON.stringify(id)) + ";\n"
        + "try { var r = ejecutarScript(CODIGO); parent.postMessage({ id: ID, ok: true, preguntas: r.preguntas, avisos: r.avisos }, '*'); }\n"
        + "catch (err) { parent.postMessage({ id: ID, ok: false, mensaje: String(err && err.message || err), esSintaxis: err instanceof SyntaxError }, '*'); }";
      iframe.srcdoc = "<!doctype html><html><body><scr" + "ipt>" + js + "</scr" + "ipt></body></html>";
      document.body.appendChild(iframe);
    });
  }

  // Limpia, repara, ejecuta aislado y revisa. Rechaza con un mensaje en español si algo falla.
  function analizarScript(texto) {
    var p = prepararScript(texto);
    if (p.error) return Promise.reject(new Error(explicarError(p.error, p.codigo)));
    return ejecutarAislado(p.codigo).then(function (r) {
      return { preguntas: revisarPreguntas(r.preguntas), avisos: p.avisos.concat(r.avisos || []) };
    }, function (e) { throw new Error(explicarError(e, p.codigo)); });
  }

  // =========================================================================
  // 3) SUBIDA A SUPABASE
  // =========================================================================
  function normalizarTexto(s) { return String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim(); }

  // PRISMAL MESH (11/nov/2026): cada sección del examen es una pantalla distinta en FullStatus Student, que
  // agrupa las preguntas por el texto de `preguntas.seccion`. Para conservar la unidad (que leen
  // `unidades_materia` y la pestaña Calificaciones con /unidad\s*(\d+)/) y a la vez separar las secciones del script,
  // se guarda «Unidad N · <título de la sección>». Si el script no trae secciones queda solo «Unidad N» (una pantalla).
  function seccionGuardada(unidad, tituloScript) {
    var t = String(tituloScript || '').replace(/\s+/g, ' ').trim();
    if (!t || normalizarTexto(t) === normalizarTexto(unidad)) return unidad;
    return unidad + ' · ' + t.slice(0, 80);
  }
  // ¿Esta pregunta (por su sección guardada) pertenece a esa unidad? «Unidad 1» o «Unidad 1 · algo».
  function mismaUnidad(seccionPregunta, unidad) {
    return seccionPregunta === unidad || (typeof seccionPregunta === 'string' && seccionPregunta.indexOf(unidad + ' · ') === 0);
  }

  // Cuántas preguntas nuevas ya existen (mismo texto) entre las ACTIVAS de la materia: sirve para
  // avisar de duplicados cuando se elige "Agregar al final".
  // "seccion" (opcional) limita la comparación a las preguntas de esa unidad.
  function contarDuplicados(nuevas, existentes, seccion) {
    var vistos = {};
    (existentes || []).forEach(function (q) { if (q.activa && (seccion === undefined || mismaUnidad(q.seccion, seccion))) vistos[normalizarTexto(q.texto)] = true; });
    return nuevas.filter(function (p) { return vistos[normalizarTexto(p.texto)]; }).length;
  }

  // PATCH/POST con verificación de filas afectadas: con RLS, un cambio sin permiso no da error,
  // solo afecta 0 filas; sin esta revisión se fingiría éxito. "api(ruta, opciones)" devuelve la
  // respuesta ya interpretada (ver rest() más abajo).
  function escribirConfirmado(api, ruta, metodo, cuerpo, esperadas) {
    return api(ruta, { method: metodo, headers: { Prefer: 'return=representation' }, body: cuerpo }).then(function (filas) {
      if (!Array.isArray(filas) || filas.length < esperadas) {
        throw new Error('La base solo aplicó ' + (Array.isArray(filas) ? filas.length : 0) + ' de ' + esperadas + ' cambio(s) (revisa los permisos RLS).');
      }
      return filas;
    });
  }

  // Sube el examen.
  //  - Agregar: se insertan ACTIVAS al final del orden.
  //  - Reemplazar: se insertan DESACTIVADAS -> se desactivan las anteriores -> se activan las nuevas.
  // Todas las filas llevan exactamente las mismas claves (requisito de la inserción masiva de PostgREST).
  // "seccion" (opcional, p. ej. "Unidad 2"): todas las preguntas nuevas se guardan en esa sección y
  // "reemplazar" solo desactiva las activas de ESA sección (las demás unidades quedan intactas).
  function subirExamen(api, mid, preguntas, modo, existentes, seccion) {
    var etapa = 'insertar';
    var activasViejas = (existentes || []).filter(function (q) { return q.activa && (seccion === undefined || mismaUnidad(q.seccion, seccion)); }).map(function (q) { return q.id; });
    // Orden de las preguntas nuevas: cada examen (unidad de una materia/tipo) es independiente y su
    // numeración empieza en 1.
    //  - Reemplazar (o primera subida): empieza en 1; las anteriores de la unidad se desactivan.
    //  - Agregar: continúa después del orden más alto de ESA unidad (sin \"seccion\": de la materia).
    var offset = 0;
    if (modo === 'agregar') (existentes || []).forEach(function (q) {
      if ((seccion === undefined || mismaUnidad(q.seccion, seccion)) && q.orden > offset) offset = q.orden;
    });
    var reemplaza = modo === 'reemplazar';
    var filas = preguntas.map(function (p) {
      return {
        texto: p.texto, opciones: p.opciones, correcta: p.correcta, orden: p.orden + offset,
        activa: !reemplaza, materia_id: mid, seccion: seccion !== undefined ? seccionGuardada(seccion, p.seccion) : (p.seccion || null), contexto: p.contexto || null
      };
    });
    var nuevosIds = [];
    // select=id: solo se pide de vuelta el id (nunca la respuesta correcta).
    return escribirConfirmado(api, 'preguntas?select=id', 'POST', filas, filas.length)
      .then(function (creadas) {
        nuevosIds = creadas.map(function (f) { return f.id; });
        if (!reemplaza) return null;
        etapa = 'desactivar';
        if (!activasViejas.length) return null;
        return escribirConfirmado(api, 'preguntas?select=id&id=in.(' + activasViejas.join(',') + ')', 'PATCH', { activa: false }, activasViejas.length);
      })
      .then(function () {
        if (!reemplaza) return null;
        etapa = 'activar';
        return escribirConfirmado(api, 'preguntas?select=id&id=in.(' + nuevosIds.join(',') + ')', 'PATCH', { activa: true }, nuevosIds.length);
      })
      .then(function () { return { subidas: nuevosIds.length, desactivadas: reemplaza ? activasViejas.length : 0 }; })
      .catch(function (e) {
        if (e && e.sinSesion) throw e;
        var guia = etapa === 'insertar' ? 'No se subió nada; el examen actual sigue igual.'
          : etapa === 'desactivar' ? 'Las ' + nuevosIds.length + ' preguntas nuevas quedaron subidas pero DESACTIVADAS y el examen anterior sigue activo. Actívalas desde el panel de administración o vuelve a intentar (quedarían duplicadas desactivadas).'
          : 'Las anteriores ya se desactivaron pero las ' + nuevosIds.length + ' nuevas siguen DESACTIVADAS: actívalas desde el panel de administración o vuelve a intentar.';
        var x = new Error(guia + ' Detalle: ' + e.message);
        x.sinConexion = e instanceof TypeError; // fetch rechaza con TypeError cuando no hay red
        throw x;
      });
  }

  // =========================================================================
  // 4) ESTADO E INTERFAZ (se dibuja dentro de la pestaña "Exámenes" de app.js)
  // =========================================================================
  function leerBorrador() {
    try { return JSON.parse(localStorage.getItem(CLAVE_BORRADOR) || 'null') || {}; } catch (e) { return {}; }
  }
  var borrador = leerBorrador();
  var est = {
    materias: [],                             // filas de la tabla `materias` (id, nombre, activa, orden)
    materiaUnidades: [],                      // filas de `materia_unidades` (materia, nombre, unidades): las materias que existen y cuántas unidades tiene cada una
    materiaNombre: borrador.materiaNombre || '',   // materia elegida en la lista (inglés de los grupos o Ética)
    unidad: (Number(borrador.unidad) >= 1 && Number(borrador.unidad) <= MAX_UNIDADES) ? String(Number(borrador.unidad)) : '1',
    tipo: TIPOS_EXAMEN.indexOf(borrador.tipo) >= 0 ? borrador.tipo : 'Ordinario',
    version: VERSIONES.indexOf(borrador.version) >= 0 ? borrador.version : 'A',
    sub: (function () { try { return localStorage.getItem('fsExamenesSub') === 'subir' ? 'subir' : 'admin'; } catch (e) { return 'admin'; } })(), // sub-pestaña: 'admin' (Mis exámenes) o 'subir'
    filtro: { texto: '', materia: '', estado: 'Todos' },   // filtros de «Mis exámenes»
    resumen: null,                            // conteos por examen: { [id]: { activas, total, asignados, resultados } }
    preg: null,                               // visor/editor de preguntas abierto: { materia, filas, editando, borrador, ... }
    admEditando: {},                          // ids de materias con sus controles desplegados en «Administrar»
    materiaId: '',                            // id de la materia DESTINO en Supabase ('' si todavía no existe)
    existentes: null,                         // preguntas de la materia destino (id, orden, activa, texto, seccion)
    texto: borrador.texto || '', modo: borrador.modo === 'agregar' ? 'agregar' : 'reemplazar',
    preview: null, avisos: [], hoja: 0,       // hoja = sección de la vista previa que se está viendo (0 = la primera)
    ocupado: '', msg: '', err: '', confirmando: false,
    adminAbierto: false, eliminando: null,    // sección «Administrar exámenes»: ¿desplegada? y id de la materia por eliminar
    admAviso: null,                           // mensaje junto a los botones de un examen de «Administrar exámenes»: { id, texto, error }
    admBorrador: {},                          // cambios SIN guardar de «Administrar exámenes» por id de materia: { abre, cierra, solo } (sobreviven a repintar la pestaña)
    asig: null,                               // panel «Alumnos asignados» abierto: { materiaId, cargando, alumnos, elegidos, originales, grupo, buscar, guardando }
    vivo: null,                               // vista «En vivo» abierta: { materia, datos, cargando, error, filtro, nodo }
    altaRoster: null                          // aviso tras asignar: alumnos que no están en la lista local del grupo { materia, alumnos: [{ nombre, grupoId, grupo }] }
  };
  var raiz = null; // contenedor de esta pestaña; si ya no está en pantalla (cambió de pestaña) no se dibuja nada
  function guardarBorrador() {
    try { localStorage.setItem(CLAVE_BORRADOR, JSON.stringify({ texto: est.texto, materiaNombre: est.materiaNombre, unidad: est.unidad, tipo: est.tipo, version: est.version, modo: est.modo })); } catch (e) { /* sin espacio: no es grave */ }
  }

  function sesionApi() { return window.FullStatusSupabase; }
  function listoSupabase() { var s = sesionApi(); return !!(s && typeof s.rest === 'function'); }
  function haySesion() { return listoSupabase() && sesionApi().haySesion(); }
  // Llamada REST con la sesión de administrador. Si no hay sesión, falla con e.sinSesion.
  function rest(ruta, opciones) {
    return sesionApi().rest(ruta, opciones).then(function (r) {
      if (r && r.sinSesion) { var e = new Error('Inicia sesión de administrador para continuar.'); e.sinSesion = true; throw e; }
      return r;
    });
  }

  function cargarMaterias() {
    // PRISMAL MESH (25/nov/2026): además de `materias` se lee `materia_unidades` (materia + número de unidades). Antes la lista de
    // materias salía solo de `materias`, donde hoy solo hay filas de exámenes («INGLÉS VI · Unidad 2»), y por eso no ofrecía
    // materias como Pedagogía. Si esa tabla no se puede leer, se sigue como antes.
    // PRISMAL MESH (29/dic/2026): las materias archivadas (archivada_en) no se ofrecen para subir exámenes.
    var pedirUnidades = rest('materia_unidades?select=materia,nombre,unidades,archivada_en&order=nombre.asc').then(function (f) {
      return (Array.isArray(f) ? f : []).filter(function (m) { return !m.archivada_en; });
    }, function (e) { if (e && e.sinSesion) throw e; return []; });
    // PRISMAL MESH (25/dic/2026): los exámenes de ciclos cerrados vienen con archivada_en (los archiva cerrar_ciclo). No se
    // mezclan con los del ciclo actual: van aparte en est.archivados (chip «Archivados» de Mis exámenes) y se pueden restaurar.
    return Promise.all([rest('materias?select=id,nombre,activa,orden,abre_en,cierra_en,solo_asignados,archivada_en,ciclo_archivo&order=orden.asc'), pedirUnidades]).then(function (r) {
      var todas = r[0] || [];
      est.materias = todas.filter(function (m) { return !m.archivada_en; });
      est.archivados = todas.filter(function (m) { return !!m.archivada_en; });
      est.materiaUnidades = r[1] || [];
    });
  }
  // Solo se leen id, orden, activa, texto y seccion: NUNCA la respuesta correcta.
  function cargarExistentes(mid) {
    if (mid === '' || mid === null || mid === undefined) { est.existentes = null; return Promise.resolve(); }
    return rest('preguntas?select=id,orden,activa,texto,seccion&materia_id=eq.' + Number(mid) + '&order=orden.asc')
      .then(function (filas) { est.existentes = filas || []; });
  }

  // --- Destino del examen: materia (lista) + unidad + tipo -------------------------------------
  // Clave para comparar nombres: sin acentos ni mayúsculas, y «english» = «ingles» (en Supabase la
  // materia puede llamarse ENGLISH XI y en el grupo Inglés XI).
  function clave(s) { return normalizarTexto(s).replace(/english/g, 'ingles'); }
  // ¿Es una materia creada por esta pestaña para un tipo distinto de Ordinario («Materia · Remedial»...)?
  function esMateriaDeTipo(nombre) {
    var n = clave(nombre);
    if (/ unidad [0-9]+/.test(n)) return true;   // «Materia · Unidad N» y «Materia · Unidad N · Tipo» son exámenes, no materias base
    return TIPOS_EXAMEN.some(function (t) { return t !== 'Ordinario' && n.slice(-(clave(t).length + 3)) === ' \u00b7 ' + clave(t); });
  }
  // Materias que ofrece la lista: las MATERIAS BASE de Supabase que no están archivadas (hoy CONTROLADORES LÓGICOS DE
  // PROGRAMACIÓN y CÁLCULO DIFERENCIAL), sin las «Materia · Tipo». Solo si la tabla
  // está vacía o no se pudo leer se usan, de respaldo, las materias de inglés/Ética de los grupos.
  // Materia base de un examen: «INGLÉS VI · Unidad 2 · Remedial» → «INGLÉS VI».
  function baseDeExamen(nombre) { return String(nombre || '').replace(/\s*[\u00b7-]\s*unidad\s*[0-9]+.*$/i, '').trim(); }
  function materiasDisponibles() {
    var base = [], vistos = {};
    function agregar(n) { var k = clave(n); if (n && k && !vistos[k]) { vistos[k] = true; base.push(n); } }
    est.materiaUnidades.forEach(function (m) { agregar(m.nombre); });                                        // las materias dadas de alta (con sus unidades)
    est.materias.forEach(function (m) { if (!esMateriaDeTipo(m.nombre)) agregar(m.nombre); });                // materias base sueltas en `materias`
    est.materias.forEach(function (m) { if (esMateriaDeTipo(m.nombre)) agregar(baseDeExamen(m.nombre)); });  // las que ya tienen examen por unidad
    if (base.length) return base;
    var lista = [], vistos = {}, grupos = [];
    try { if (typeof window.FullStatusMateriasGrupos === 'function') grupos = window.FullStatusMateriasGrupos() || []; } catch (e) { grupos = []; }
    grupos.forEach(function (m) {
      var k = clave(m);
      if ((/ingles/.test(k) || /etica/.test(k)) && !vistos[k]) { vistos[k] = true; lista.push(m); }
    });
    if (!lista.length) lista.push('\u00c9tica profesional');
    return lista;
  }
  // Cuántas unidades ofrece la lista: las de `materia_unidades` para la materia elegida; si no está dada de alta, MAX_UNIDADES.
  function unidadesDeLaMateria() {
    var k = clave(est.materiaNombre);
    var fila = est.materiaUnidades.find(function (m) { return clave(m.nombre) === k; });
    var n = fila ? Number(fila.unidades) : 0;
    return n >= 1 ? n : MAX_UNIDADES;
  }
  function asegurarMateria() {
    var op = materiasDisponibles();
    if (op.indexOf(est.materiaNombre) < 0) est.materiaNombre = op[0] || '';
    if (Number(est.unidad) > unidadesDeLaMateria()) est.unidad = '1';   // p. ej. venías de «Unidad 3» y la materia nueva solo tiene 2
  }
  // Ordinario usa la materia tal cual; los demás tipos van a «<Materia> · <Tipo>».
  // PRISMAL MESH (11/nov/2026): cada unidad tiene su propio Ordinario, Remedial y Extraordinarios, así que
  // cada uno es su propia fila en `materias`: «INGLÉS VI · Unidad 1» (Ordinario), «INGLÉS VI · Unidad 1 · Remedial»,
  // «INGLÉS VI · Unidad 1 · Extraordinario 2»... Con ese nombre el servidor arma la cadena Ordinario → Remedial →
  // Extraordinarios por unidad (solo aparece el siguiente si el alumno reprueba la unidad).
  function nombreSinVersion() { return est.materiaNombre + ' \u00b7 Unidad ' + est.unidad + (est.tipo === 'Ordinario' ? '' : ' \u00b7 ' + est.tipo); }
  function nombreDestino() { return nombreSinVersion() + (est.version === 'A' ? '' : ' \u00b7 Versi\u00f3n ' + est.version); }
  // Versiones que ya existen en Supabase para esta materia, unidad y tipo (la «A» es el nombre sin sufijo).
  function versionesExistentes() {
    var base = clave(nombreSinVersion()), vs = [];
    est.materias.forEach(function (m) {
      var k = clave(m.nombre);
      if (k === base) vs.push('A');
      else if (k.indexOf(base + ' \u00b7 version ') === 0) vs.push(k.slice((base + ' \u00b7 version ').length).toUpperCase());
    });
    return vs.sort();
  }
  function seccionDestino() { return 'Unidad ' + est.unidad; }
  function buscarDestino() {
    var k = clave(nombreDestino());
    return est.materias.find(function (m) { return clave(m.nombre) === k; }) || null;
  }
  // Localiza (si ya existe) la materia destino y carga sus preguntas.
  function actualizarDestino() {
    var m = buscarDestino();
    est.materiaId = m ? String(m.id) : '';
    est.existentes = null;
    return cargarExistentes(est.materiaId);
  }
  // Crea la materia destino ACTIVA (el trigger de Supabase también la activa sola; el horario se fija en admin.html). Devuelve su id.
  function crearMateriaDestino(nombre) {
    var orden = est.materias.reduce(function (mx, m) { return Math.max(mx, m.orden || 0); }, 0) + 1;
    return escribirConfirmado(rest, 'materias?select=id', 'POST', { nombre: nombre, orden: orden, activa: true }, 1)
      .then(function (filas) { return Number(filas[0].id); });
  }
  function refrescar() {
    if (!haySesion()) { pintar(); return Promise.resolve(); }
    est.ocupado = 'Cargando materias...'; pintar();
    return cargarMaterias().then(function () { asegurarMateria(); return Promise.all([actualizarDestino(), cargarResumen()]); })
      .then(function () { est.ocupado = ''; if (est.preg) { var mm = est.materias.find(function (x) { return String(x.id) === String(est.preg.materia.id); }); if (mm) est.preg.materia = mm; } pintar(); }).catch(function (e) { fallo(e, ''); });
  }

  // Muestra el error (o el aviso de falta de conexión) y repinta.
  function fallo(e, prefijo) {
    est.ocupado = '';
    var sinRed = (e instanceof TypeError) || (e && e.sinConexion);
    est.err = (prefijo || '') + (sinRed ? 'No hay conexión. Tu borrador sigue guardado en este equipo; inténtalo cuando tengas internet. ' : '') + (e && e.message && !(e instanceof TypeError) ? e.message : '');
    pintar();
  }

  function h(tag, props, hijos) {
    var e = document.createElement(tag);
    if (props) for (var k in props) {
      if (k === 'text') e.textContent = props[k]; // textContent: lo pegado nunca se interpreta como HTML
      else if (k.indexOf('on') === 0) e.addEventListener(k.slice(2), props[k]);
      else e.setAttribute(k, props[k]);
    }
    (hijos || []).forEach(function (x) { if (x) e.appendChild(x); });
    return e;
  }
  function boton(texto, clase, alClic) { var b = h('button', { 'class': clase ? 'btn ' + clase : 'btn', type: 'button', text: texto }); b.addEventListener('click', alClic); return b; }

  function vistaSesion() {
    var tarjeta = h('div', { 'class': 'card' }, [
      h('h2', { text: 'Exámenes para FullStatus Student' }),
      h('p', { 'class': 'helptext', style: 'margin-top:0', text: 'Para ver, programar, editar y subir exámenes inicia sesión con la cuenta de administrador (la misma de «☁ Alumnos»).' })
    ]);
    if (!listoSupabase()) {
      tarjeta.appendChild(h('p', { style: 'color:var(--falta)', text: 'Falta cargar supabase-asistencias.js antes que supabase-examenes.js (revisa index.html).' }));
    } else if (!haySesion()) {
      tarjeta.appendChild(h('p', { text: 'Inicia sesión como administrador para cargar tus materias y subir exámenes.' }));
      tarjeta.appendChild(h('div', { 'class': 'row' }, [
        boton('Iniciar sesión', '', function () { sesionApi().abrir(); }),
        boton('Ya inicié sesión', 'secondary', function () { refrescar(); })
      ]));
    }
    return tarjeta;
  }

  // Un <select> con etiqueta. opciones = [{ valor, texto }]; alCambiar recibe el valor elegido.
  function campoSelect(id, etiqueta, opciones, actual, alCambiar) {
    var sel = h('select', { id: id });
    opciones.forEach(function (o) { sel.appendChild(h('option', { value: o.valor, text: o.texto })); });
    sel.value = actual;
    sel.addEventListener('change', function () { alCambiar(sel.value); });
    return h('div', { 'class': 'field' }, [h('label', { 'for': id, text: etiqueta }), sel]);
  }

  function vistaMateria() {
    asegurarMateria();
    // Cualquier cambio del destino: se guarda el borrador y se vuelve a ubicar la materia destino.
    function cambio(campo, valor) {
      est[campo] = valor; est.confirmando = false;
      if (campo === 'materiaNombre' && Number(est.unidad) > unidadesDeLaMateria()) est.unidad = '1';
      guardarBorrador();
      actualizarDestino().then(pintar).catch(function (e) { fallo(e, ''); });
      pintar();
    }
    var unidades = [];
    for (var u = 1; u <= unidadesDeLaMateria(); u++) unidades.push({ valor: String(u), texto: 'Unidad ' + u });
    var info = '', aviso = '';
    // Si Supabase no devolvió ninguna materia, la lista es el respaldo (grupos): se avisa en rojo.
    if (!est.materias.length) {
      aviso = '⚠ Supabase devolvió 0 materias, así que esta lista es solo un respaldo con las materias de tus grupos y puede no coincidir con FullStatus Student. Revisa que la sesión de «☁ Alumnos» sea de administrador (usa «Ya inicié sesión» o vuelve a entrar) y que la tabla materias tenga filas.';
    }
    if (est.materiaNombre) {
      if (!est.materiaId) {
        info = '«' + nombreDestino() + '» todavía no existe en Supabase: se creará activa al subir el examen. Si todavía no tienes las preguntas, usa «Crear examen vacío» para asignar alumnos y fijar el horario desde ya.';
      } else if (est.existentes) {
        var sec = seccionDestino();
        var deUnidad = est.existentes.filter(function (q) { return mismaUnidad(q.seccion, sec); });
        var act = deUnidad.filter(function (q) { return q.activa; }).length;
        info = '«' + nombreDestino() + '» tiene ' + est.existentes.length + ' pregunta(s); en la ' + sec + ': ' + deUnidad.length + ' (' + act + ' activa(s)).';
      }
    }
    var vers = versionesExistentes();
    var infoVers = vers.length ? 'Versiones que ya existen de este examen: ' + vers.join(', ') + '.' : '';
    return h('div', { 'class': 'card' }, [
      h('h2', { text: '1 · Destino del examen' }),
      h('p', { 'class': 'helptext', style: 'margin-top:0', text: 'La materia sale de la misma lista que ve FullStatus Student. Las preguntas se guardan en la unidad elegida. El tipo Ordinario usa la materia tal cual; Remedial y Extraordinario 1, 2 o 3 se guardan en una materia aparte «Materia · Tipo». Si necesitas varias versiones del mismo examen (A, B, C…), elige la versión: cada una se guarda aparte («… · Versión B») con su propio horario y resultados, y se reparte a los alumnos con «Solo alumnos asignados» en la pestaña Administrar. La versión A es el examen normal. El tipo Prueba es un examen de práctica («… · Prueba»): el alumno ve su puntaje al final, pero no se guarda ningún resultado y solo puede hacerla una vez (esto lo aplica la app del alumno / Supabase).' }),
      h('div', { 'class': 'row', style: 'align-items:flex-end' }, [
        campoSelect('exaMateria', 'Materia', materiasDisponibles().map(function (m) {
          var fila = est.materias.find(function (x) { return x.nombre === m; });
          return { valor: m, texto: m + (fila && !fila.activa ? ' (desactivada)' : '') };
        }), est.materiaNombre, function (v) { cambio('materiaNombre', v); }),
        campoSelect('exaUnidad', 'Unidad', unidades, est.unidad, function (v) { cambio('unidad', v); }),
        campoSelect('exaTipo', 'Tipo de examen', TIPOS_EXAMEN.map(function (t) { return { valor: t, texto: t }; }), est.tipo, function (v) { cambio('tipo', v); }),
        campoSelect('exaVersion', 'Versión', VERSIONES.map(function (v) { return { valor: v, texto: 'Versión ' + v + (v === 'A' ? ' (normal)' : '') }; }), est.version, function (v) { cambio('version', v); })
      ]),
      est.materiaNombre ? h('p', { style: 'margin:6px 0 0;font-weight:600', text: 'Se subirá a: «' + nombreDestino() + '»' }) : null,
      infoVers ? h('p', { 'class': 'helptext', text: infoVers }) : null,
      aviso ? h('p', { style: 'color:var(--falta);font-weight:600', text: aviso }) : null,
      info ? h('p', { 'class': 'helptext', text: info }) : null,
      (est.materiaNombre && !est.materiaId && est.materias.length) ? h('div', { 'class': 'row', style: 'margin-top:8px' }, [botonCrearVacio()]) : null
    ]);
  }
  // PRISMAL MESH (14/dic/2026): «Crear examen vacío». Crea el examen sin preguntas para poder asignar alumnos y fijar el
  // horario antes de tener el examen listo. Los alumnos asignados ven su botón como «Aún no abre» hasta que se suban las
  // preguntas (después se suben aquí mismo con el mismo destino y caen en ese examen, sin perder las asignaciones).
  function botonCrearVacio() {
    var b = boton(est.ocupado === 'Creando examen...' ? 'Creando…' : 'Crear examen vacío', 'secondary', function () {
      if (navigator.onLine === false) { est.err = 'No hay conexión. Inténtalo cuando tengas internet.'; pintar(); return; }
      var destino = nombreDestino();
      est.err = ''; est.msg = ''; est.ocupado = 'Creando examen...'; pintar();
      cargarMaterias().then(function () {
        if (buscarDestino()) return null;   // alguien ya lo creó (otro equipo): no se duplica
        return crearMateriaDestino(destino);
      }).then(function (id) {
        est.ocupado = '';
        est.msg = (id ? 'Se creó «' + destino + '» vacío.' : '«' + destino + '» ya existía.') + ' Asigna a los alumnos y fija el horario en «Mis exámenes» → Ajustes; les aparecerá el botón como «Aún no abre» hasta que subas las preguntas aquí con este mismo destino.';
        return cargarMaterias().then(function () { return Promise.all([actualizarDestino(), cargarResumen()]); });
      }).then(pintar).catch(function (e) { fallo(e, 'No se pudo crear el examen. '); });
    });
    b.disabled = !!est.ocupado || !haySesion();
    return b;
  }

  function vistaScript() {
    var area = h('textarea', { id: 'exaScript', spellcheck: 'false', style: 'min-height:260px;font-family:ui-monospace,Consolas,monospace;font-size:0.85rem', placeholder: 'Pega aquí el script de Apps Script (FormApp.create(...), addMultipleChoiceItem(), createChoice(valor, true)...)' });
    area.value = est.texto;
    area.addEventListener('input', function () { est.texto = area.value; est.preview = null; est.confirmando = false; guardarBorrador(); });
    var analizar = boton(est.ocupado === 'Analizando...' ? 'Analizando...' : 'Analizar', '', function () {
      est.texto = area.value; guardarBorrador();
      est.err = ''; est.msg = ''; est.preview = null; est.confirmando = false;
      if (!est.texto.trim()) { est.err = 'Pega el script primero.'; pintar(); return; }
      est.ocupado = 'Analizando...'; pintar();
      analizarScript(est.texto).then(function (r) { est.preview = r.preguntas; est.avisos = r.avisos; est.hoja = 0; est.ocupado = ''; pintar(); })
        .catch(function (e) { est.ocupado = ''; est.err = 'No se pudo analizar el script: ' + e.message; pintar(); });
    });
    analizar.disabled = !!est.ocupado;
    return h('div', { 'class': 'card' }, [
      h('h2', { text: '2 · Script del examen' }),
      h('p', { 'class': 'helptext', style: 'margin-top:0', text: 'Pega el script casi tal cual lo genera la IA. El título de cada FormApp.create(...) o encabezado de sección pasa a ser la sección de sus preguntas; el texto de ayuda del encabezado y los videos de YouTube son el contexto. Si algo no se puede leer, el análisis dice en qué línea.' }),
      area,
      h('div', { 'class': 'row', style: 'margin-top:10px' }, [analizar, boton('Vaciar', 'secondary', function () {
        est.texto = ''; est.preview = null; est.avisos = []; est.err = ''; est.confirmando = false; guardarBorrador(); pintar();
      })])
    ]);
  }

  // ---- Reproductor de YouTube de la vista previa (misma API y mismos mensajes que FullStatus Student) ----
  var ytListo = !!(window.YT && window.YT.Player), ytCola = [];
  function mensajeErrorVideo(c) {
    if (c === 101 || c === 150) return 'El dueño del video no permite verlo dentro de otras apps (código ' + c + ').';
    if (c === 100) return 'El video no existe o es privado (código 100).';
    if (c === 153) return 'YouTube rechazó la configuración del reproductor (código 153).';
    if (c === 2) return 'El enlace del video no es válido (código 2).';
    return 'No se pudo reproducir el video (código ' + c + ').';
  }
  function cargarApiYoutube() {
    if (document.getElementById('yt-api-previa') || document.getElementById('yt-api')) return;
    var previo = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = function () {
      ytListo = true;
      if (typeof previo === 'function') { try { previo(); } catch (e) { /* no estorbar */ } }
      ytCola.splice(0).forEach(function (f) { f(); });
    };
    var sc = document.createElement('script');
    sc.id = 'yt-api-previa'; sc.src = 'https://www.youtube.com/iframe_api';
    document.head.appendChild(sc);
  }
  // Crea el reproductor dentro de "destino" (ya puesto en pantalla). "aviso" recibe el mensaje si algo falla.
  function montarVideo(destino, idVideo, aviso) {
    function crear() {
      if (!document.body.contains(destino)) return; // la pantalla ya cambió
      var vars = { playsinline: 1, rel: 0 };
      if (window.location.origin && window.location.origin !== 'null') vars.origin = window.location.origin;
      new window.YT.Player(destino, { videoId: idVideo, width: '100%', height: '100%', playerVars: vars,
        events: { onError: function (e) { aviso.textContent = mensajeErrorVideo(e.data); } } });
    }
    if (ytListo) { setTimeout(crear, 0); return; }
    ytCola.push(function () { setTimeout(crear, 0); });
    cargarApiYoutube();
    setTimeout(function () { if (!ytListo && document.body.contains(destino)) aviso.textContent = 'No se pudo cargar el reproductor de YouTube. Revisa tu conexión a internet.'; }, 8000);
  }

  // Agrupa las preguntas en secciones igual que FullStatus Student: cada cambio de sección empieza una hoja.
  function hojasDePrevia(lista) {
    var hojas = [];
    lista.forEach(function (p) {
      var nombre = p.seccion || null, u = hojas[hojas.length - 1];
      if (u && u.nombre === nombre) u.preguntas.push(p); else hojas.push({ nombre: nombre, preguntas: [p] });
    });
    return hojas;
  }

  // Vista previa: una HOJA por sección (con Anterior / Siguiente), el video se reproduce y el texto de la
  // etiqueta es el que verá el alumno. Las respuestas correctas (✓) solo se muestran aquí, al administrador.
  function vistaPrevia() {
    var lista = est.preview;
    var errores = lista.filter(function (p) { return p._error; }).length;
    var hojas = hojasDePrevia(lista);
    if (!(est.hoja >= 0 && est.hoja < hojas.length)) est.hoja = 0;
    var hoja = hojas[est.hoja];
    var cuerpo = h('div');
    var unidad = seccionDestino();
    var etiqueta = seccionGuardada(unidad, hoja.nombre);
    var ctxPrev = null;
    hoja.preguntas.forEach(function (p) {
      if (p.contexto && p.contexto !== ctxPrev) {
        var idVideo = extraerIdYoutube(p.contexto);
        if (idVideo) {
          var destino = h('div'), aviso = h('p', { style: 'color:var(--falta);font-size:0.85rem;margin:4px 0 0' });
          var envoltorio = h('div', { style: 'position:relative;width:100%;max-width:640px;aspect-ratio:16/9;background:#000;border-radius:8px;overflow:hidden;margin:12px 0 4px' }, [destino]);
          cuerpo.appendChild(h('div', {}, [envoltorio, aviso]));
          montarVideo(destino, idVideo, aviso);
        } else {
          cuerpo.appendChild(h('div', { 'class': 'helptext', style: 'border-left:3px solid var(--brand-accent);padding-left:10px;white-space:pre-wrap', text: p.contexto }));
        }
      }
      ctxPrev = p.contexto;
      var opciones = p._error ? [h('div', { style: 'color:var(--falta)', text: p._error })] : p.opciones.map(function (o, i) {
        return h('div', { 'class': 'helptext', style: 'margin-top:2px' + (i === p.correcta ? ';color:var(--presente);font-weight:600' : ''), text: String.fromCharCode(65 + i) + ') ' + o + (i === p.correcta ? '  ✓' : '') });
      });
      cuerpo.appendChild(h('div', { style: 'padding:8px 0;border-bottom:1px solid var(--line)' }, [h('strong', { text: p.orden + '. ' + (p.texto || '(sin texto)') })].concat(opciones)));
    });
    function ir(n) { est.hoja = Math.max(0, Math.min(hojas.length - 1, n)); pintar(); }
    var nav = h('div', { 'class': 'row', style: 'align-items:center;margin:8px 0' });
    var ant = boton('‹ Anterior', 'secondary', function () { ir(est.hoja - 1); }); ant.disabled = est.hoja === 0;
    var sig = boton('Siguiente ›', 'secondary', function () { ir(est.hoja + 1); }); sig.disabled = est.hoja === hojas.length - 1;
    nav.appendChild(ant);
    hojas.forEach(function (_, i) {
      var b = boton(String(i + 1), i === est.hoja ? '' : 'secondary', function () { ir(i); });
      b.title = 'Sección ' + (i + 1) + (hojas[i].nombre ? ': ' + hojas[i].nombre : '');
      b.style.minWidth = '44px';
      nav.appendChild(b);
    });
    nav.appendChild(sig);
    return h('div', { 'class': 'card' }, [
      h('h2', { text: '3 · Vista previa: ' + lista.length + ' pregunta(s) leída(s) · ' + hojas.length + ' sección(es)' + (errores ? ' · ' + errores + ' con error' : '') }),
      est.avisos.length ? h('p', { 'class': 'helptext', style: 'margin-top:0', text: 'Correcciones automáticas: ' + est.avisos.join(' ') }) : null,
      nav,
      h('div', { style: 'font-weight:700;color:var(--brand-accent);margin:10px 0 0', text: 'Hoja ' + (est.hoja + 1) + ' de ' + hojas.length + (hoja.nombre ? ' · ' + etiqueta : ' · ' + unidad) + '  (' + hoja.preguntas.length + ' pregunta(s))' }),
      cuerpo
    ]);
  }

  // ¿Esa unidad ya tiene un examen activo? Solo entonces tiene sentido elegir Reemplazar o Agregar.
  function activasDeLaUnidad() {
    var sec = seccionDestino();
    return (est.existentes || []).filter(function (q) { return q.activa && mismaUnidad(q.seccion, sec); }).length;
  }
  // Sin examen activo en la unidad no hay qué reemplazar: se sube directo (equivale a Reemplazar).
  function modoEfectivo() { return activasDeLaUnidad() > 0 ? est.modo : 'reemplazar'; }

  function vistaSubida() {
    var lista = est.preview, errores = lista.filter(function (p) { return p._error; }).length;
    var puede = !errores && lista.length > 0 && !!est.materiaNombre && !est.ocupado;
    function opcion(valor, texto) {
      var r = h('input', { type: 'radio', name: 'exaModo', style: 'width:auto;min-height:0;margin-top:4px' });
      r.checked = est.modo === valor;
      r.addEventListener('change', function () { est.modo = valor; est.confirmando = false; guardarBorrador(); pintar(); });
      return h('label', { style: 'display:flex;gap:8px;align-items:flex-start;margin-top:8px;font-size:0.94rem;color:var(--ink)' }, [r, h('span', { text: texto })]);
    }
    var subir = boton('Subir examen', '', function () {
      if (navigator.onLine === false) { est.err = 'No hay conexión. Tu borrador sigue guardado; sube el examen cuando tengas internet.'; pintar(); return; }
      est.err = ''; est.msg = ''; est.ocupado = 'Revisando la materia...'; pintar();
      // Se vuelve a leer la materia justo antes de confirmar: el resumen y los duplicados quedan al día.
      cargarExistentes(est.materiaId).then(function () { est.ocupado = ''; est.confirmando = true; pintar(); }).catch(function (e) { fallo(e, ''); });
    });
    subir.disabled = !puede;
    var partes = [
      h('h2', { text: '4 · Subir a «' + nombreDestino() + '» · ' + seccionDestino() }),
      h('p', { 'class': 'helptext', style: 'margin-top:0', text: 'Todas las preguntas se guardarán en la ' + seccionDestino() + ' (las secciones del script se conservan como pantallas separadas: «' + seccionDestino() + ' · título»).' }),
      activasDeLaUnidad() > 0 ? h('p', { 'class': 'helptext', style: 'margin-top:0', text: 'Esta unidad ya tiene ' + activasDeLaUnidad() + ' pregunta(s) activa(s). Elige qué hacer:' }) : null,
      activasDeLaUnidad() > 0 ? opcion('reemplazar', 'Reemplazar el examen de esta unidad (sus preguntas activas actuales se desactivan, no se borran; la numeración empieza en 1; las otras unidades no se tocan)') : null,
      activasDeLaUnidad() > 0 ? opcion('agregar', 'Agregar al final de esta unidad') : null,
      h('div', { 'class': 'row', style: 'margin-top:12px' }, [subir]),
      errores ? h('p', { 'class': 'helptext', text: 'Corrige el script y vuelve a analizar: no se puede subir con preguntas con error.' }) : null
    ];
    if (est.confirmando) {
      var sec = seccionDestino(), existentes = est.existentes || [];
      var act = existentes.filter(function (q) { return q.activa && mismaUnidad(q.seccion, sec); }).length;
      var modo = modoEfectivo();
      var dup = modo === 'agregar' ? contarDuplicados(lista, existentes, sec) : 0;
      var resumen = 'Vas a subir ' + lista.length + ' pregunta(s) a «' + nombreDestino() + '» (' + sec + '). '
        + (est.materiaId ? '' : 'El examen todavía no existe: se creará activo. ')
        + (modo === 'reemplazar' ? (act ? 'Se desactivarán ' + act + ' pregunta(s) activa(s) de esta unidad. ' : '') + 'La numeración empieza en 1. ' : 'Se agregarán al final de esta unidad. ')
        + (dup ? '⚠ ' + dup + ' ya existen activas con el mismo texto en esta unidad (quedarían duplicadas). ' : '')
        + 'No lo hagas mientras haya alumnos contestando: se calificaría mal.';
      partes.push(h('div', { style: 'border:1px solid var(--brand-accent);border-radius:8px;padding:12px;margin-top:14px;background:var(--accent-soft)' }, [
        h('p', { style: 'margin:0 0 10px', text: resumen }),
        h('div', { 'class': 'row' }, [
          boton('Sí, subir ahora', '', function () {
            est.confirmando = false; est.err = ''; est.ocupado = 'Subiendo...'; pintar();
            var destino = nombreDestino(), creada = !est.materiaId, modo = modoEfectivo();
            // Si la materia destino no existe se crea primero (activa); luego se suben las preguntas.
            var preparar = creada ? crearMateriaDestino(destino) : Promise.resolve(Number(est.materiaId));
            preparar.then(function (mid) { return subirExamen(rest, mid, lista, modo, creada ? [] : existentes, sec); })
              .then(function (r) {
                est.ocupado = ''; est.preview = null; est.avisos = []; est.texto = ''; guardarBorrador();
                est.msg = 'Listo: ' + r.subidas + ' pregunta(s) subidas a «' + destino + '» (' + sec + ')' + (r.desactivadas ? ' (se desactivaron ' + r.desactivadas + ' anteriores)' : '') + '.'
                  + (creada ? ' La materia se creó activa y ya aparece en FullStatus Student: fija su horario en el panel de administración si lo necesitas.' : '');
                return cargarMaterias().then(actualizarDestino);
              }).then(pintar).catch(function (e) { fallo(e, 'No se pudo subir. '); });
          }),
          boton('Cancelar', 'secondary', function () { est.confirmando = false; pintar(); })
        ])
      ]));
    }
    return h('div', { 'class': 'card' }, partes);
  }

  // --- Administrar exámenes: fechas de apertura y cierre, activar/desactivar y eliminar -----------
  // PRISMAL MESH. Cada fila es una materia de Supabase («INGLÉS VI», «INGLÉS VI · Remedial»...). Las
  // fechas se editan en hora LOCAL de esta computadora y se guardan en UTC (abre_en / cierra_en). Con
  // asignación manual de un alumno (asignaciones) sus propias fechas mandan sobre estas.
  function dosDig(n) { return String(n).length < 2 ? '0' + n : String(n); }
  function aLocal(iso) {
    if (!iso) return '';
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    return d.getFullYear() + '-' + dosDig(d.getMonth() + 1) + '-' + dosDig(d.getDate()) + 'T' + dosDig(d.getHours()) + ':' + dosDig(d.getMinutes());
  }
  function deLocal(v) { if (!v) return null; var d = new Date(v); return isNaN(d.getTime()) ? null : d.toISOString(); }
  function textoFecha(iso) { return iso ? new Date(iso).toLocaleString('es-MX') : 'sin límite'; }
  function estadoDeMateria(m) {
    if (!m.activa) return 'Desactivado';
    var ahora = Date.now();
    if (m.abre_en && ahora < new Date(m.abre_en).getTime()) return 'Programado';
    if (m.cierra_en && ahora >= new Date(m.cierra_en).getTime()) return 'Cerrado';
    return 'Abierto';
  }
  // Mensaje junto a los botones del examen (el mensaje general sale hasta arriba de la pestaña y, con la
  // lista larga, no se ve). Se quita solo a los 8 segundos.
  var tAviso = null;
  function avisoFila(m, texto, error) {
    est.admAviso = { id: m.id, texto: texto, error: !!error };
    clearTimeout(tAviso);
    tAviso = setTimeout(function () { est.admAviso = null; pintar(); }, 8000);
  }
  // Guarda cambios de UNA materia y repinta. "cambios" son columnas de la tabla materias.
  function guardarMateria(m, cambios, aviso) {
    est.ocupado = 'Guardando...'; est.err = ''; est.msg = ''; pintar();
    return escribirConfirmado(rest, 'materias?select=id&id=eq.' + Number(m.id), 'PATCH', cambios, 1)
      .then(function () {
        for (var k in cambios) m[k] = cambios[k];
        // Lo guardado ya no es un borrador.
        var b = est.admBorrador[m.id];
        if (b) { if ('abre_en' in cambios) delete b.abre; if ('cierra_en' in cambios) delete b.cierra; if ('solo_asignados' in cambios) delete b.solo; }
        est.ocupado = ''; est.msg = aviso; avisoFila(m, aviso, false); pintar();
      })
      .catch(function (e) { avisoFila(m, 'No se pudo guardar: ' + ((e && e.message) || e), true); fallo(e, 'No se pudo guardar: '); });
  }
  // Restaura un examen archivado (25/dic/2026): vuelve a la lista del ciclo actual, DESACTIVADO, para revisarlo y activarlo.
  function restaurarExamen(m) {
    est.ocupado = 'Restaurando...'; est.err = ''; est.msg = ''; pintar();
    return escribirConfirmado(rest, 'materias?select=id&id=eq.' + Number(m.id), 'PATCH', { archivada_en: null, ciclo_archivo: null }, 1)
      .then(function () {
        est.filtro.estado = 'Desactivado';
        return refrescar().then(function () { avisoFila(m, '«' + m.nombre + '» restaurado. Está desactivado: revísalo y actívalo en «Ajustes».', false); pintar(); });
      })
      .catch(function (e) { fallo(e, 'No se pudo restaurar: '); });
  }
  // Renglón de un examen archivado: solo ver preguntas o restaurarlo.
  function filaArchivada(m) {
    var tipo = tipoDeExamen(m), ver = versionDe(m), un = numUnidad(m);
    var titulo = (un ? 'Unidad ' + un : m.nombre) + (tipo !== 'Otros' ? ' · ' + tipo : '');
    var fecha = m.archivada_en ? new Date(m.archivada_en).toLocaleDateString('es-MX', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
    var item = h('div', { 'class': 'exa-item apagado' }, [
      h('div', { 'class': 'exa-item-principal' }, [
        h('div', { 'class': 'exa-item-titulo' }, [
          h('b', { text: titulo }),
          ver !== 'A' ? h('span', { 'class': 'exa-badge', text: 'Versión ' + ver }) : null
        ]),
        h('div', { 'class': 'exa-item-meta', text: 'Se archivó al cerrar el ciclo' + (fecha ? ' (' + fecha + ')' : '') })
      ]),
      h('span', { 'class': 'exa-estado exa-estado-desactivado', text: 'Archivado' }),
      h('div', { 'class': 'exa-item-acciones' }, [
        boton('Preguntas', 'secondary', function () { abrirPreguntas(m); }),
        boton('Restaurar', 'secondary', function () { restaurarExamen(m); })
      ])
    ]);
    return h('div', { 'class': 'exa-fila' }, [item]);
  }
  // Elimina una materia SIN resultados: antes se borran sus intentos y preguntas. Si ya tiene resultados
  // de alumnos NO se elimina (se perdería el vínculo del resultado con su examen): se pide desactivarla.
  function eliminarMateria(m) {
    var id = Number(m.id);
    est.ocupado = 'Eliminando...'; est.err = ''; est.msg = ''; est.eliminando = null; pintar();
    return rest('resultados?select=id&materia_id=eq.' + id + '&limit=1').then(function (r) {
      if (Array.isArray(r) && r.length) throw new Error('«' + m.nombre + '» ya tiene resultados de alumnos y no se elimina para no perderlos. Desactívala en su lugar.');
      return rest('intentos?select=id&materia_id=eq.' + id, { method: 'DELETE' });
    }).then(function () {
      return rest('preguntas?select=id&materia_id=eq.' + id, { method: 'DELETE' });
    }).then(function () {
      return escribirConfirmado(rest, 'materias?select=id&id=eq.' + id, 'DELETE', undefined, 1);
    }).then(function () {
      est.materias = est.materias.filter(function (x) { return x.id !== m.id; });
      if (String(est.materiaId) === String(id)) { est.materiaId = ''; est.existentes = null; }
      est.msg = '«' + m.nombre + '» se eliminó junto con sus preguntas.';
      return refrescar();
    }).catch(function (e) { fallo(e, 'No se pudo eliminar: '); });
  }
  // ---- Alumnos asignados a un examen (tabla `asignaciones`: matricula + materia_id) ----
  // Solo tiene efecto cuando la materia tiene marcado «Solo alumnos asignados». Las asignaciones que ya
  // existen se conservan tal cual (incluidas las fechas propias de cada alumno); solo se agregan o quitan
  // las que cambian. Los alumnos dados de baja no se listan y sus asignaciones no se tocan.
  var alumnosCache = null;
  function sinAcentos(t) { return String(t == null ? '' : t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(); }
  function cargarAlumnos() {
    if (alumnosCache) return Promise.resolve(alumnosCache);
    return rest('alumnos?select=matricula,nombre,grupo,activo&activo=eq.true&order=grupo.asc,nombre.asc&limit=5000').then(function (f) { alumnosCache = f || []; return alumnosCache; });
  }
  // Otras versiones del MISMO examen (misma materia, unidad y tipo). Regla (6/dic/2026): cada alumno tiene una sola versión;
  // Supabase rechaza una segunda asignación (trigger trg_una_version_por_alumno).
  function claveGrupoExamen(m) { return clave(baseDeExamen(m.nombre)) + '|' + numUnidad(m) + '|' + tipoDeExamen(m); }
  function otrasVersiones(m) {
    var k = claveGrupoExamen(m);
    return est.materias.filter(function (x) { return String(x.id) !== String(m.id) && claveGrupoExamen(x) === k; });
  }
  function abrirAsignacion(m) {
    est.asig = { materiaId: m.id, cargando: true, alumnos: [], elegidos: {}, originales: {}, otra: {}, resOtra: {}, hermanas: [], grupo: '', buscar: '', guardando: false, confirmarBorrado: null, borradoConfirmado: false };
    est.err = ''; est.msg = ''; pintar();
    var hermanas = otrasVersiones(m), ids = hermanas.map(function (x) { return Number(x.id); });
    var pedirOtras = ids.length
      ? Promise.all([rest('asignaciones?select=matricula,materia_id&materia_id=in.(' + ids.join(',') + ')&limit=5000'),
                     rest('resultados?select=matricula,materia_id,correctas,total&materia_id=in.(' + ids.join(',') + ')&limit=5000')])
      : Promise.resolve([[], []]);
    Promise.all([cargarAlumnos(), rest('asignaciones?select=matricula&materia_id=eq.' + Number(m.id) + '&limit=5000'), pedirOtras]).then(function (r) {
      var a = est.asig; if (!a || String(a.materiaId) !== String(m.id)) return;
      a.alumnos = r[0] || [];
      a.hermanas = hermanas;
      (r[1] || []).forEach(function (x) { a.elegidos[x.matricula] = true; a.originales[x.matricula] = true; });
      var verDe = {}; hermanas.forEach(function (x) { verDe[x.id] = versionDe(x); });
      (r[2][0] || []).forEach(function (x) { a.otra[x.matricula] = { version: verDe[x.materia_id] || '?', presento: false }; });
      (r[2][1] || []).forEach(function (x) {
        if (a.otra[x.matricula] && verDe[x.materia_id] === a.otra[x.matricula].version) a.otra[x.matricula].presento = true;
        // Resultado en OTRA versión (tenga o no asignación ahí): al asignarlo a esta se borra y solo cuenta el último.
        a.resOtra[x.matricula] = { version: verDe[x.materia_id] || '?', correctas: x.correctas, total: x.total };
      });
      a.cargando = false; pintar();
    }).catch(function (e) { est.asig = null; fallo(e, 'No se pudieron cargar los alumnos: '); });
  }
  function listaIn(matriculas) {
    return '(' + matriculas.map(function (x) { return encodeURIComponent('"' + String(x).replace(/"/g, '') + '"'); }).join(',') + ')';
  }
  function guardarAsignacion(m) {
    var a = est.asig; if (!a || a.guardando) return;
    var agregar = Object.keys(a.elegidos).filter(function (x) { return !a.originales[x]; });
    var quitar = Object.keys(a.originales).filter(function (x) { return !a.elegidos[x]; });
    if (!agregar.length && !quitar.length) { est.msg = 'No hay cambios en las asignaciones de «' + m.nombre + '».'; est.err = ''; est.asig = null; avisoFila(m, est.msg, false); pintar(); return; }
    // Regla (9/dic/2026): si un alumno ya presentó OTRA versión, el válido es el último resultado; el anterior se borra.
    // Antes de guardar se pide confirmación una vez.
    var conResultado = agregar.filter(function (x) { return a.resOtra[x]; });
    if (conResultado.length && !a.borradoConfirmado) { a.confirmarBorrado = conResultado; pintar(); return; }
    a.confirmarBorrado = null;
    a.guardando = true; est.ocupado = 'Guardando asignaciones...'; est.err = ''; est.msg = ''; pintar();
    var id = Number(m.id), nombre = m.nombre, borrados = 0;
    var fueraDeLista = alumnosFueraDeLista(m, agregar.map(function (x) { return a.alumnos.find(function (y) { return y.matricula === x; }); }).filter(Boolean));
    var paso1 = quitar.length
      ? escribirConfirmado(rest, 'asignaciones?select=matricula&materia_id=eq.' + id + '&matricula=in.' + listaIn(quitar), 'DELETE', undefined, quitar.length)
      : Promise.resolve();
    // Quien ya tenía OTRA versión de este examen se mueve: primero se quita de esa versión y luego se asigna a esta.
    var mover = agregar.filter(function (x) { return a.otra[x]; });
    var idsHermanas = (a.hermanas || []).map(function (x) { return Number(x.id); });
    paso1.then(function () {
      return mover.length && idsHermanas.length
        ? escribirConfirmado(rest, 'asignaciones?select=matricula&materia_id=in.(' + idsHermanas.join(',') + ')&matricula=in.' + listaIn(mover), 'DELETE', undefined, mover.length)
        : null;
    }).then(function () {
      return agregar.length
        ? escribirConfirmado(rest, 'asignaciones?select=matricula', 'POST', agregar.map(function (x) { return { matricula: x, materia_id: id }; }), agregar.length)
        : null;
    }).then(function () {
      // Borra los resultados de las otras versiones de quienes ya las habían presentado (uno por uno, en orden).
      return conResultado.reduce(function (p, mat) {
        return p.then(function () {
          return sesionApi().rpc('borrar_resultados_otras_versiones', { p_matricula: mat, p_materia_id: id }).then(function (r) {
            if (r && r.sinSesion) throw new Error('Inicia sesión en «☁ Alumnos» para borrar resultados.');
            borrados += (r && Array.isArray(r.borrados)) ? r.borrados.length : 0;
          });
        });
      }, Promise.resolve());
    }).then(function () {
      est.ocupado = ''; est.asig = null;
      est.msg = 'Asignaciones de «' + nombre + '» guardadas: ' + agregar.length + ' agregada(s), ' + quitar.length + ' quitada(s)' + (mover.length ? ', ' + mover.length + ' movida(s) desde otra versión' : '') + (borrados ? '; se borró ' + borrados + ' resultado(s) de la versión anterior (solo cuenta el último)' : '') + '.';
      if (fueraDeLista.length) est.altaRoster = { materia: m, alumnos: fueraDeLista };
      avisoFila(m, est.msg, false);
      pintar();
    }).catch(function (e) { a.guardando = false; avisoFila(m, 'No se pudieron guardar las asignaciones: ' + ((e && e.message) || e), true); fallo(e, 'No se pudieron guardar las asignaciones: '); });
  }
  function vistaAsignacion(m) {
    var a = est.asig;
    var caja = h('div', { style: 'margin:8px 0;padding:10px;border:1px solid var(--line, #cbd5e1);border-radius:8px' });
    caja.appendChild(h('b', { text: 'Alumnos asignados a «' + m.nombre + '»' }));
    if (a.hermanas && a.hermanas.length) caja.appendChild(h('p', { 'class': 'helptext', text: 'Este examen tiene ' + (a.hermanas.length + 1) + ' versiones (' + [versionDe(m)].concat(a.hermanas.map(versionDe)).sort().join(', ') + '). Cada alumno solo puede tener una: si marcas a alguien que ya tiene otra versión, se mueve a esta al guardar. El alumno ve y presenta solo su versión, y esa es la calificación que se captura.' }));
    if (a.cargando) { caja.appendChild(h('p', { 'class': 'helptext', text: 'Cargando alumnos...' })); return caja; }
    if (!a.alumnos.length) { caja.appendChild(h('p', { 'class': 'empty', text: 'No hay alumnos activos en Supabase (tabla «alumnos»).' })); return caja; }
    var grupos = [];
    a.alumnos.forEach(function (x) { var g = x.grupo || '(sin grupo)'; if (grupos.indexOf(g) < 0) grupos.push(g); });
    var selG = h('select', { id: 'asigGrupo' + m.id });
    selG.appendChild(h('option', { value: '', text: 'Todos los grupos' }));
    grupos.forEach(function (g) { selG.appendChild(h('option', { value: g, text: g })); });
    selG.value = a.grupo; if (selG.selectedIndex < 0) selG.value = '';
    selG.addEventListener('change', function () { a.grupo = selG.value; a.avisoSellos = ''; pintar(); });
    var buscar = h('input', { type: 'text', id: 'asigBuscar' + m.id, placeholder: 'Buscar por nombre o matrícula', value: a.buscar });
    buscar.addEventListener('change', function () { a.buscar = buscar.value; pintar(); });
    // Búsqueda por palabras en cualquier orden: «brandon bravo» encuentra a «PEREZ BRAVO BRANDON URIEL».
    var palabras = sinAcentos(a.buscar).split(/\s+/).filter(Boolean);
    var visibles = a.alumnos.filter(function (x) {
      if (a.grupo && (x.grupo || '(sin grupo)') !== a.grupo) return false;
      var txt = sinAcentos(x.nombre + ' ' + x.matricula);
      return palabras.every(function (w) { return txt.indexOf(w) >= 0; });
    });
    var contador = h('span', { 'class': 'helptext', style: 'margin:0' });
    function actualizaContador() { contador.textContent = 'Asignados: ' + Object.keys(a.elegidos).length + ' · Mostrando ' + visibles.length + ' de ' + a.alumnos.length; }
    actualizaContador();
    caja.appendChild(h('div', { 'class': 'row', style: 'align-items:flex-end;margin-top:8px' }, [
      h('div', { 'class': 'field', style: 'margin-bottom:0;min-width:150px' }, [h('label', { 'for': 'asigGrupo' + m.id, text: 'Grupo' }), selG]),
      h('div', { 'class': 'field', style: 'margin-bottom:0;flex:1;min-width:200px' }, [h('label', { 'for': 'asigBuscar' + m.id, text: 'Buscar' }), buscar]),
      boton('Marcar los que se ven', 'secondary', function () { visibles.forEach(function (x) { a.elegidos[x.matricula] = true; }); pintar(); }),
      boton('Quitar los que se ven', 'secondary', function () { visibles.forEach(function (x) { delete a.elegidos[x.matricula]; }); pintar(); })
    ]));
    // PRISMAL MESH (21/dic/2026): CANDADO POR SELLOS (PLC). Si el grupo elegido registra sellos por clase en Pasar lista
    // (window.FullStatusSellos, app.js), se puede asignar el examen solo a quienes tienen ✓ en una clase (p. ej. el examen
    // corto, solo tras entregar el E1 de la clase 7). El nombre se compara sin acentos y sin importar el orden.
    var clasesSellos = [];
    try { if (a.grupo && window.FullStatusSellos) clasesSellos = window.FullStatusSellos.clases(a.grupo) || []; } catch (e) { clasesSellos = []; }
    if (clasesSellos.length) {
      var claveOrden = function (t) { return sinAcentos(t).split(/\s+/).filter(Boolean).sort().join(' '); };
      var selClase = h('select', { id: 'asigClase' + m.id });
      clasesSellos.forEach(function (c) { var f = String(c.fecha).split('-'); selClase.appendChild(h('option', { value: c.fecha, text: 'Clase ' + c.n + ' (' + f[2] + '/' + f[1] + ')' })); });
      selClase.value = a.claseSellos || clasesSellos[clasesSellos.length - 1].fecha;   // por omisión, la clase más reciente
      if (selClase.selectedIndex < 0) selClase.selectedIndex = clasesSellos.length - 1;
      selClase.addEventListener('change', function () { a.claseSellos = selClase.value; });
      caja.appendChild(h('div', { 'class': 'row', style: 'align-items:flex-end;margin-top:8px' }, [
        h('div', { 'class': 'field', style: 'margin-bottom:0;min-width:170px' }, [h('label', { 'for': 'asigClase' + m.id, text: 'Con ✓ (sello) en' }), selClase]),
        boton('Asignar solo a quienes tienen ✓', 'secondary', function () {
          a.claseSellos = selClase.value;
          var cumplen = {}, sinCuenta = [];
          (window.FullStatusSellos.cumplen(a.grupo, selClase.value) || []).forEach(function (n) { cumplen[claveOrden(n)] = n; });
          var delGrupo = a.alumnos.filter(function (x) { return (x.grupo || '(sin grupo)') === a.grupo; }), vistos = {};
          delGrupo.forEach(function (x) {
            var k = claveOrden(x.nombre);
            if (cumplen[k]) { a.elegidos[x.matricula] = true; vistos[k] = true; } else delete a.elegidos[x.matricula];
          });
          Object.keys(cumplen).forEach(function (k) { if (!vistos[k]) sinCuenta.push(cumplen[k]); });
          a.avisoSellos = 'Quedan asignados ' + Object.keys(vistos).length + ' alumno(s) de ' + a.grupo + ' con ✓ en esa clase; al resto del grupo se le quitó.' +
            (sinCuenta.length ? ' Sin cuenta en Supabase (no se pudieron asignar): ' + sinCuenta.join(', ') + '.' : '') + ' Falta pulsar «Guardar asignaciones».';
          pintar();
        })
      ]));
      if (a.avisoSellos) caja.appendChild(h('p', { 'class': 'helptext', text: a.avisoSellos }));
    }
    var lista = h('div', { style: 'max-height:300px;overflow:auto;margin:10px 0;border:1px solid var(--line, #cbd5e1);border-radius:6px' });
    visibles.forEach(function (x) {
      var otra = a.otra[x.matricula];
      var cb = h('input', { type: 'checkbox' }); cb.checked = !!a.elegidos[x.matricula];
      var res = a.resOtra[x.matricula];
      var nota = otra ? h('span', { 'class': 'exa-badge', text: 'Tiene Versión ' + otra.version + (otra.presento ? ' · ya la presentó' : '') })
        : (res ? h('span', { 'class': 'exa-badge', text: 'Presentó Versión ' + res.version + ' (' + res.correctas + '/' + res.total + ')' }) : null);
      var fuera = fueraDeListaUno(m, x);
      var notaLista = fuera ? h('span', { 'class': 'exa-badge aviso', title: 'Al guardar te ofrezco agregarlo a la lista de FullStatus', text: 'No está en tu lista de ' + fuera.grupo }) : null;
      cb.addEventListener('change', function () { if (cb.checked) a.elegidos[x.matricula] = true; else delete a.elegidos[x.matricula]; actualizaContador(); pintar(); });
      lista.appendChild(h('label', { style: 'display:flex;gap:8px;align-items:center;flex-wrap:wrap;padding:6px 10px;border-bottom:1px solid var(--line, #e2e8f0);cursor:pointer' }, [
        cb, h('span', { text: x.nombre + ' · ' + x.matricula + (x.grupo ? ' · ' + x.grupo : '') }), nota, notaLista,
        otra && a.elegidos[x.matricula] && !a.originales[x.matricula] ? h('span', { 'class': 'helptext', style: 'margin:0', text: '→ se moverá a esta versión al guardar' }) : null,
        res && a.elegidos[x.matricula] && !a.originales[x.matricula] ? h('span', { 'class': 'helptext', style: 'margin:0;color:var(--falta)', text: '→ al guardar se borra su resultado de la Versión ' + res.version + '; solo contará el de esta' }) : null
      ]));
    });
    if (!visibles.length) lista.appendChild(h('p', { 'class': 'empty', text: 'Ningún alumno coincide con el filtro.' }));
    caja.appendChild(lista);
    if (a.confirmarBorrado && a.confirmarBorrado.length) {
      var nombresConf = a.confirmarBorrado.map(function (mat) {
        var al = a.alumnos.find(function (y) { return y.matricula === mat; }), r0 = a.resOtra[mat] || {};
        return (al ? al.nombre : mat) + ' (Versión ' + r0.version + ': ' + r0.correctas + '/' + r0.total + ')';
      });
      caja.appendChild(h('div', { 'class': 'exa-aviso error', style: 'white-space:pre-wrap' }, [
        h('div', { text: 'Estos alumnos ya presentaron otra versión. Al guardar se BORRA ese resultado y solo contará el de «' + m.nombre + '»:\n• ' + nombresConf.join('\n• ') }),
        h('div', { 'class': 'row', style: 'margin-top:8px' }, [
          boton('Sí, guardar y borrar sus resultados anteriores', 'danger', function () { a.borradoConfirmado = true; guardarAsignacion(m); }),
          boton('Cancelar', 'secondary', function () { a.confirmarBorrado = null; pintar(); })
        ])
      ]));
    }
    caja.appendChild(h('div', { 'class': 'row', style: 'align-items:center' }, [
      boton('Guardar asignaciones', '', function () { guardarAsignacion(m); }),
      boton('Cerrar sin guardar', 'secondary', function () { est.asig = null; pintar(); }),
      contador
    ]));
    return caja;
  }
  // --- Alumno que no está en la lista local del grupo (9/dic/2026) -------------------------------
  // FullStatus (app.js) expone window.FullStatusRoster con los grupos locales de una materia. Si al asignar un examen
  // el alumno es de un grupo que el profesor tiene en FullStatus (mismo grupo y materia) pero no está en esa lista,
  // se marca y, al guardar, se ofrece agregarlo para que tenga la materia y sus calificaciones como los demás.
  function normGrupo(t) { return sinAcentos(t).replace(/\s+/g, '').toUpperCase(); }
  function normNombre(t) { return sinAcentos(t).replace(/\s+/g, ' ').trim(); }
  function gruposLocales(m) {
    try {
      if (!window.FullStatusRoster || typeof window.FullStatusRoster.gruposDeMateria !== 'function') return [];
      return window.FullStatusRoster.gruposDeMateria(baseDeExamen(m.nombre) || m.nombre) || [];
    } catch (e) { return []; }
  }
  function fueraDeListaUno(m, alumno, grupos) {
    if (!alumno || !alumno.grupo) return null;
    grupos = grupos || gruposLocales(m);
    var g = grupos.find(function (x) { return normGrupo(x.grupo) === normGrupo(alumno.grupo); });
    if (!g) return null;   // el profesor no tiene ese grupo en FullStatus: no hay lista que completar
    var n = normNombre(alumno.nombre);
    if ((g.nombres || []).some(function (y) { return normNombre(y) === n; })) return null;
    return { nombre: alumno.nombre, grupoId: g.id, grupo: g.grupo + (g.materia ? ' · ' + g.materia : '') };
  }
  function alumnosFueraDeLista(m, alumnos) {
    var grupos = gruposLocales(m);
    return alumnos.map(function (x) { return fueraDeListaUno(m, x, grupos); }).filter(Boolean);
  }
  function vistaAltaRoster() {
    var ar = est.altaRoster;
    var caja = h('div', { 'class': 'exa-aviso', style: 'background:#fffbeb;color:#92400e' });
    caja.appendChild(h('div', { text: 'Asignaste «' + ar.materia.nombre + '» a alumnos que no están en tu lista de FullStatus:' }));
    caja.appendChild(h('ul', { style: 'margin:6px 0 6px 18px' }, ar.alumnos.map(function (x) { return h('li', { text: x.nombre + ' → ' + x.grupo }); })));
    caja.appendChild(h('div', { text: 'Si los agregas, aparecen en Pasar lista, Calificaciones y Excel, y sus resultados se capturan solos.' , style: 'font-weight:500' }));
    caja.appendChild(h('div', { 'class': 'row', style: 'margin-top:8px' }, [
      boton('Agregar a la lista de FullStatus', '', function () {
        var ok = 0;
        ar.alumnos.forEach(function (x) { try { if (window.FullStatusRoster.agregar(x.grupoId, x.nombre)) ok++; } catch (e) {} });
        est.altaRoster = null;
        est.msg = ok ? ok + ' alumno(s) agregado(s) a tu lista de FullStatus.' : 'Ya estaban en la lista.';
        pintar();
      }),
      boton('Ahora no', 'secondary', function () { est.altaRoster = null; pintar(); })
    ]));
    return caja;
  }

  // --- Vista «En vivo» de un examen (9/dic/2026) ---------------------------------------------------
  // Quién tiene acceso y en qué va cada alumno (RPC examen_en_vivo, solo administradores). Se actualiza sola cada
  // 10 segundos mientras está abierta y la ventana está visible. «Salidas» = veces que el alumno salió de la app y
  // volvió a entrar (a la tercera se anula el examen).
  var VIVO_ORDEN = { contestando: 1, cerrando: 2, sin_entrar: 3, sin_asignar: 4, programado: 5, terminado: 6, expulsado: 7, anulado: 8, no_presento: 9, bloqueado: 10, otra_version: 11 };
  var VIVO_TEXTO = { contestando: 'Contestando', cerrando: 'Cerrando', sin_entrar: 'Sin entrar', sin_asignar: 'Sin asignar', programado: 'Programado',
    terminado: 'Terminado', expulsado: 'Expulsado', anulado: 'Anulado', no_presento: 'No presentó', bloqueado: 'Bloqueado', otra_version: 'Otra versión', desactivado: 'Desactivado' };
  var VIVO_FILTROS = [['todos', 'Todos'], ['contestando', 'Contestando'], ['sin_entrar', 'Sin entrar'], ['sin_asignar', 'Sin asignar'], ['terminado', 'Terminados'], ['otros', 'Otros']];
  var vivoTimer = null;
  function pararVivo() { if (vivoTimer) { clearInterval(vivoTimer); vivoTimer = null; } }
  function abrirEnVivo(m) {
    pararVivo();
    est.vivo = { materia: m, datos: null, cargando: true, error: '', filtro: 'todos', nodo: null };
    est.preg = null; est.err = ''; est.msg = '';
    pintar();
    cargarEnVivo();
    vivoTimer = setInterval(function () {
      if (!est.vivo || !raiz || !raiz.isConnected) { pararVivo(); return; }
      if (document.hidden || navigator.onLine === false) return;
      cargarEnVivo();
    }, 10000);
  }
  function cerrarEnVivo() { pararVivo(); est.vivo = null; pintar(); }
  function cargarEnVivo() {
    var v = est.vivo; if (!v || v.pidiendo) return;
    v.pidiendo = true;
    sesionApi().rpc('examen_en_vivo', { p_materia_id: Number(v.materia.id) }).then(function (d) {
      if (est.vivo !== v) return;
      if (d && d.sinSesion) { v.error = 'Inicia sesión en «☁ Alumnos» para ver el examen en vivo.'; }
      else { v.datos = d; v.error = ''; v.recibido = Date.now(); }
    }).catch(function (e) {
      if (est.vivo === v) v.error = 'No se pudo consultar: ' + ((e && e.message) || e);
    }).then(function () {
      v.pidiendo = false; v.cargando = false;
      if (est.vivo !== v) return;
      if (v.nodo && v.nodo.isConnected) pintarContenidoVivo(v.nodo); else pintar();
    });
  }
  function grupoVivo(estado) {
    if (estado === 'contestando' || estado === 'cerrando') return 'contestando';
    if (estado === 'sin_entrar' || estado === 'sin_asignar' || estado === 'terminado') return estado;
    return 'otros';
  }
  function minutosRestantes(fila, d, recibido) {
    if (!fila.limite) return null;
    var ahoraServidor = new Date(d.ahora).getTime() + (Date.now() - recibido);
    return Math.max(0, Math.ceil((new Date(fila.limite).getTime() - ahoraServidor) / 60000));
  }
  function detalleVivo(f, d, recibido) {
    var tp = d.total_preguntas || f.total || 0;
    switch (f.estado) {
      case 'contestando':
        var min = minutosRestantes(f, d, recibido);
        return 'Desde ' + horaCorta(f.inicio) + ' · ' + f.contestadas + '/' + tp + ' contestadas' + (min != null ? ' · quedan ' + min + ' min' : '');
      case 'cerrando': return 'Se le acabó el tiempo; se califica en menos de un minuto con lo que contestó (' + f.contestadas + '/' + tp + ').';
      case 'terminado':
        var cal = f.total ? Math.round(f.correctas / f.total * 1000) / 100 : 0;
        return f.correctas + '/' + f.total + ' (' + cal + ')' + (f.motivo_resultado === 'agotado' ? ' · se cerró por tiempo' : '') + ' · entregó ' + horaCorta(f.entregado);
      case 'expulsado': return 'Expulsado del examen (0)';
      case 'anulado': return 'Anulado: salió de la app más veces de las permitidas';
      case 'sin_entrar': return 'Tiene acceso y todavía no entra';
      case 'sin_asignar': return 'Lo necesita (reprobó la etapa anterior) pero no está asignado';
      case 'programado': return 'Tiene acceso cuando abra el examen';
      case 'no_presento': return f.resultado_id ? 'Registrado como «No presentó» (0)' : 'El horario cerró y no lo presentó';
      case 'bloqueado': return 'Sin acceso (se le quitó o se le cerró el intento)';
      case 'otra_version': return 'Presenta ' + (/(versi[oó]n\s*[a-z])/i.exec(f.otra_version || '') || [, 'otra versión'])[1];
      default: return '';
    }
  }
  // --- Acciones por alumno desde «En vivo» (14/dic/2026) ------------------------------------------
  // PRISMAL MESH. Lo que antes había que pedir a mano en Supabase ahora se hace desde aquí (Windows y APK):
  // expulsar a quien está contestando, borrar un resultado para que lo vuelva a presentar, quitar o devolver el
  // acceso y registrar «No presentó» (0). Cada acción pide confirmación dentro de la pestaña (sin confirm()).
  // En remedial y Extraordinario 1 y 2, si el resultado (o el 0) queda reprobado, el servidor asigna solo el
  // siguiente extraordinario de esa unidad (y lo crea vacío si todavía no existe).
  var VIVO_ACCIONES = {
    expulsar: { texto: 'Expulsar', clase: 'danger', rpc: 'expulsar_de_examen',
      pregunta: function (f, rk) { return 'Expulsar a ' + f.nombre + ' de este examen. Se le cierra en este momento con calificación 0 (lo que llevaba contestado queda guardado).' + (rk >= 2 && rk <= 4 ? ' Se le asignará solo el siguiente extraordinario.' : ''); },
      listo: function (f) { return f.nombre + ' quedó expulsado (0).'; } },
    borrar: { texto: 'Borrar resultado', clase: 'danger', rpc: 'reactivar_examen',
      pregunta: function (f, rk, d) {
        // PRISMAL MESH (15/dic/2026): si el horario ya cerró, el alumno no podrá entrar aunque se le borre el resultado.
        var ex = d && d.examen, cerrado = ex && ex.cierra_en && new Date(ex.cierra_en) <= new Date(d.ahora || Date.now());
        return 'Borrar el resultado de ' + f.nombre + (f.total ? ' (' + f.correctas + '/' + f.total + ')' : '') + '. Podrá presentarlo de nuevo desde cero mientras el examen esté abierto; el resultado anterior queda guardado en el servidor.' + (rk >= 2 && rk <= 4 ? ' Si por ese resultado se le había asignado el siguiente extraordinario y todavía no entra, también se le quita.' : '')
          + (cerrado ? ' OJO: el horario de este examen ya cerró; para que lo pueda presentar, cambia el horario en «Ajustes» (si no, no podrá entrar).' : ''); },
      listo: function (f) { return 'Se borró el resultado de ' + f.nombre + '. Ya puede volver a presentarlo.'; } },
    quitar: { texto: 'Quitar acceso', clase: 'secondary', rpc: 'quitar_acceso_examen',
      pregunta: function (f) { return 'Quitar el acceso de ' + f.nombre + ' a este examen. Ya no le aparecerá el botón; se lo puedes devolver después.'; },
      listo: function (f) { return 'Se quitó el acceso a ' + f.nombre + '.'; } },
    devolver: { texto: 'Dar acceso', clase: 'secondary', rpc: 'devolver_acceso_examen',
      pregunta: function (f) { return 'Dar acceso a ' + f.nombre + ' a este examen. Le aparecerá el botón con el horario del examen.'; },
      listo: function (f) { return f.nombre + ' ya tiene acceso.'; } },
    registro: { texto: 'Habilitar registro', clase: '', rpc: 'habilitar_registro',
      cuerpo: function (f) { return { p_matriculas: [String(f.matricula)], p_habilitar: true }; },
      pregunta: function (f) { return f.nombre + ' no tiene contraseña ni registro habilitado, así que no puede entrar a la app del alumno. ¿Le habilitas el registro? Entra con su matrícula ' + f.matricula + ' y crea su contraseña.'; },
      listo: function (f) { return f.nombre + ' ya puede registrarse con su matrícula ' + f.matricula + '.'; } },
    no_presento: { texto: 'No presentó', clase: 'secondary', rpc: 'marcar_no_presento',
      pregunta: function (f, rk) { return 'Registrar a ' + f.nombre + ' como «No presentó», con calificación 0.' + (rk >= 2 && rk <= 4 ? ' Se le asignará solo el siguiente extraordinario.' : ''); },
      listo: function (f) { return f.nombre + ' quedó como «No presentó» (0).'; } }
  };
  function accionesDeFila(f) {
    var base = accionesDeFilaPorEstado(f);
    // PRISMAL MESH (15/dic/2026): quien todavía tiene que presentar y no puede entrar a la app (sin contraseña ni registro).
    if (f.cuenta === 'sin_registro' && ['sin_entrar', 'programado', 'sin_asignar', 'bloqueado'].indexOf(f.estado) >= 0) base = ['registro'].concat(base);
    return base;
  }
  function accionesDeFilaPorEstado(f) {
    switch (f.estado) {
      case 'contestando': case 'cerrando': return ['expulsar'];
      case 'terminado': case 'expulsado': case 'anulado': return f.resultado_id ? ['borrar'] : [];
      case 'no_presento': return f.resultado_id ? ['borrar'] : ['no_presento', 'devolver'];
      case 'sin_entrar': case 'programado': return ['no_presento', 'quitar'];
      case 'sin_asignar': return ['devolver', 'no_presento'];
      case 'bloqueado': return ['devolver'];
      default: return [];
    }
  }
  function pedirAccionVivo(clave, f) {
    var v = est.vivo; if (!v) return;
    v.confirmar = { clave: clave, fila: f }; v.aviso = ''; v.errorAccion = '';
    if (v.nodo && v.nodo.isConnected) { pintarContenidoVivo(v.nodo); v.nodo.scrollIntoView({ block: 'start', behavior: 'smooth' }); }
  }
  function ejecutarAccionVivo() {
    var v = est.vivo; if (!v || !v.confirmar || v.ejecutando) return;
    var c = v.confirmar, a = VIVO_ACCIONES[c.clave], f = c.fila;
    if (navigator.onLine === false) { v.errorAccion = 'No hay conexión. Inténtalo cuando tengas internet.'; pintarContenidoVivo(v.nodo); return; }
    var cuerpo = a.cuerpo ? a.cuerpo(f) : c.clave === 'borrar' ? { p_resultado_id: Number(f.resultado_id) } : { p_materia_id: Number(v.materia.id), p_matricula: String(f.matricula) };
    v.ejecutando = true; v.errorAccion = ''; pintarContenidoVivo(v.nodo);
    sesionApi().rpc(a.rpc, cuerpo).then(function (r) {
      if (r && r.sinSesion) throw new Error('Inicia sesión en «☁ Alumnos» (administrador) para hacer esto.');
      if (est.vivo !== v) return;
      v.confirmar = null; v.aviso = a.listo(f);
      cargarEnVivo();
    }).catch(function (e) {
      if (est.vivo === v) v.errorAccion = (e && e.message) || String(e);
    }).then(function () {
      v.ejecutando = false;
      if (est.vivo === v && v.nodo && v.nodo.isConnected) pintarContenidoVivo(v.nodo);
    });
  }
  function cajaConfirmarVivo(v, rk) {
    var c = v.confirmar, a = VIVO_ACCIONES[c.clave];
    var si = boton(v.ejecutando ? 'Un momento…' : 'Sí, ' + a.texto.toLowerCase(), '', function () { ejecutarAccionVivo(); });
    si.disabled = !!v.ejecutando;
    var no = boton('Cancelar', 'secondary', function () { v.confirmar = null; v.errorAccion = ''; pintarContenidoVivo(v.nodo); });
    no.disabled = !!v.ejecutando;
    return h('div', { 'class': 'viv-confirmar' }, [
      h('p', { style: 'margin:0 0 10px', text: a.pregunta(c.fila, rk, v.datos) }),
      v.errorAccion ? h('p', { 'class': 'exa-aviso error', text: v.errorAccion }) : null,
      h('div', { 'class': 'row', style: 'margin:0' }, [si, no])
    ]);
  }
  function pintarContenidoVivo(nodo) {
    var v = est.vivo; nodo.textContent = '';
    if (!v) return;
    if (v.error) nodo.appendChild(h('p', { 'class': 'exa-aviso error', text: v.error }));
    if (v.aviso) nodo.appendChild(h('p', { 'class': 'exa-aviso', text: v.aviso }));
    if (v.confirmar && v.datos) nodo.appendChild(cajaConfirmarVivo(v, Number((v.datos.examen && v.datos.examen.rango) || 1)));
    if (!v.datos) { if (v.cargando) nodo.appendChild(h('p', { 'class': 'helptext', text: 'Consultando…' })); return; }
    var d = v.datos, filas = (d.alumnos || []).slice();
    var cuenta = { todos: filas.length, contestando: 0, sin_entrar: 0, sin_asignar: 0, terminado: 0, otros: 0 };
    filas.forEach(function (f) { cuenta[grupoVivo(f.estado)]++; });
    var chips = h('div', { 'class': 'exa-chips', role: 'group', 'aria-label': 'Filtrar alumnos' });
    VIVO_FILTROS.forEach(function (fx) {
      if (fx[0] !== 'todos' && !cuenta[fx[0]]) return;
      var b = h('button', { type: 'button', 'class': 'exa-chip' + (v.filtro === fx[0] ? ' on' : ''), 'aria-pressed': v.filtro === fx[0] ? 'true' : 'false', text: fx[1] + ' ' + cuenta[fx[0]] });
      b.addEventListener('click', function () { v.filtro = fx[0]; pintarContenidoVivo(nodo); });
      chips.appendChild(b);
    });
    nodo.appendChild(chips);
    var hora = new Date(v.recibido || Date.now()).toLocaleTimeString('es-MX', { hour: 'numeric', minute: '2-digit', second: '2-digit' });
    nodo.appendChild(h('p', { 'class': 'helptext', text: 'Actualizado a las ' + hora + ' · se actualiza solo cada 10 segundos · ' + d.total_preguntas + ' preguntas · máximo ' + d.max_salidas + ' salidas de la app (a la siguiente se anula)' }));
    var vis = filas.filter(function (f) { return v.filtro === 'todos' || grupoVivo(f.estado) === v.filtro; });
    vis.sort(function (x, y) {
      return (VIVO_ORDEN[x.estado] || 99) - (VIVO_ORDEN[y.estado] || 99) || String(x.grupo).localeCompare(String(y.grupo)) || String(x.nombre).localeCompare(String(y.nombre), 'es');
    });
    if (!vis.length) { nodo.appendChild(h('p', { 'class': 'empty', text: filas.length ? 'Nadie en este filtro.' : 'Nadie tiene acceso a este examen todavía. Asigna alumnos en «Ajustes».' })); return; }
    var tabla = h('table', { 'class': 'viv-tabla tarjetas' });
    tabla.appendChild(h('thead', {}, [h('tr', {}, [h('th', { text: 'Alumno' }), h('th', { text: 'Grupo' }), h('th', { text: 'Estado' }), h('th', { text: 'Avance / resultado' }), h('th', { text: 'Salidas' }), h('th', { text: 'Acciones' })])]));
    var tb = h('tbody');
    vis.forEach(function (f) {
      var sal = Number(f.salidas || 0);
      // Las clases tj-* solo cambian algo en la vista de celular (cada alumno se dibuja como tarjeta; ver styles.css).
      tb.appendChild(h('tr', {}, [
        h('td', { 'class': 'tj-titulo' }, [h('div', { text: f.nombre, style: 'font-weight:600' }), h('div', { 'class': 'viv-sub', text: f.matricula + (f.asignado ? ' · asignado' : '') }),
          f.cuenta && f.cuenta !== 'ok' ? h('div', { 'class': 'viv-cuenta viv-cuenta-' + f.cuenta, text: ({ sin_registro: 'No puede entrar a la app: sin contraseña ni registro', puede_registrarse: 'Aún no crea su contraseña', bloqueada: 'Cuenta bloqueada por intentos', no_existe: 'Sin cuenta en Supabase' })[f.cuenta] || f.cuenta }) : null]),
        h('td', { 'class': 'tj-meta', 'data-l': 'Grupo', text: f.grupo || '' }),
        h('td', { 'class': 'tj-lado' }, [h('span', { 'class': 'viv-estado viv-' + f.estado, text: VIVO_TEXTO[f.estado] || f.estado })]),
        h('td', { 'class': 'tj-ancho', text: detalleVivo(f, d, v.recibido || Date.now()) }),
        h('td', { 'class': 'tj-meta', 'data-l': 'Salidas' }, [h('span', { 'class': 'viv-salidas' + (sal > 0 ? ' alerta' : '') + (sal >= d.max_salidas ? ' max' : ''), text: sal + ' / ' + d.max_salidas })]),
        h('td', { 'class': 'tj-ancho tj-botones' }, [h('div', { 'class': 'viv-acciones' }, accionesDeFila(f).map(function (k) {
          var a = VIVO_ACCIONES[k];
          var b = boton(k === 'devolver' && f.estado === 'bloqueado' ? 'Devolver acceso' : a.texto, (a.clase ? a.clase + ' ' : '') + 'exa-mini', function () { pedirAccionVivo(k, f); });
          b.disabled = !!v.ejecutando;
          return b;
        }))])
      ]));
    });
    tabla.appendChild(tb);
    nodo.appendChild(h('div', { 'class': 'table-scroll' }, [tabla]));
  }
  function vistaEnVivo() {
    var v = est.vivo, m = v.materia;
    var card = h('div', { 'class': 'card' });
    card.appendChild(h('div', { 'class': 'exa-cabecera' }, [
      h('div', {}, [h('h2', { style: 'margin:0', text: 'En vivo · ' + m.nombre }), h('div', { 'class': 'exa-item-meta', text: textoHorario(m) })]),
      h('div', { 'class': 'row', style: 'margin:0' }, [
        boton('Actualizar', 'secondary', function () { cargarEnVivo(); }),
        boton('Volver a mis exámenes', 'secondary', function () { cerrarEnVivo(); })
      ])
    ]));
    var nodo = h('div');
    v.nodo = nodo;
    pintarContenidoVivo(nodo);
    card.appendChild(nodo);
    return card;
  }

  // --- Lista de exámenes (rediseño 6/dic/2026) ---------------------------------------------------
  // PRISMAL MESH. Los exámenes se agrupan por MATERIA (INGLÉS I, INGLÉS VI...) y dentro de cada materia por
  // unidad, tipo y versión. Arriba hay buscador y filtros por estado. Cada fila muestra estado, horario y
  // cuántas preguntas, asignados y resultados tiene; «Preguntas» abre el visor/editor y «Ajustes» las fechas,
  // asignaciones, activar/desactivar y eliminar (los mismos controles de antes).
  var ORDEN_TIPO = { 'Ordinario': 1, 'Remedial': 2, 'Extraordinario 1': 3, 'Extraordinario 2': 4, 'Extraordinario 3': 5, 'Prueba': 6, 'Otros': 7 };
  function tipoDeExamen(m) {
    var n = clave(m.nombre);
    for (var i = 1; i < TIPOS_EXAMEN.length; i++) if (n.indexOf(' · ' + clave(TIPOS_EXAMEN[i])) >= 0) return TIPOS_EXAMEN[i];
    return / unidad [0-9]+/.test(n) ? 'Ordinario' : 'Otros';
  }
  function numUnidad(m) { var r = /unidad\s*([0-9]+)/i.exec(m.nombre || ''); return r ? +r[1] : 0; }
  function versionDe(m) { var r = /versi[oó]n\s*([a-z])\b/i.exec(m.nombre || ''); return r ? r[1].toUpperCase() : 'A'; }
  function fechaCorta(iso) {
    if (!iso) return '';
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    return d.toLocaleString('es-MX', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
  }
  function horaCorta(iso) { var d = new Date(iso); return d.toLocaleTimeString('es-MX', { hour: 'numeric', minute: '2-digit' }); }
  function textoHorario(m) {
    if (!m.abre_en && !m.cierra_en) return 'Sin horario (abierto mientras esté activo)';
    if (m.abre_en && m.cierra_en) {
      var a = new Date(m.abre_en), c = new Date(m.cierra_en);
      var mismoDia = a.toDateString() === c.toDateString();
      return fechaCorta(m.abre_en) + ' → ' + (mismoDia ? horaCorta(m.cierra_en) : fechaCorta(m.cierra_en));
    }
    return m.abre_en ? 'Desde ' + fechaCorta(m.abre_en) : 'Hasta ' + fechaCorta(m.cierra_en);
  }

  // Conteos por examen: preguntas activas/total, alumnos asignados y resultados. Si algo falla no estorba:
  // la lista se dibuja igual, solo sin esos números.
  function cargarResumen() {
    function contar(ruta) {
      return rest(ruta).then(function (f) { return Array.isArray(f) ? f : []; }, function (e) { if (e && e.sinSesion) throw e; return []; });
    }
    return Promise.all([
      contar('preguntas?select=materia_id,activa&limit=20000'),
      contar('asignaciones?select=materia_id&limit=50000'),
      contar('resultados?select=materia_id&limit=50000')
    ]).then(function (r) {
      var c = {};
      function de(id) { return c[id] || (c[id] = { activas: 0, total: 0, asignados: 0, resultados: 0 }); }
      r[0].forEach(function (p) { if (p.materia_id == null) return; var x = de(p.materia_id); x.total++; if (p.activa) x.activas++; });
      r[1].forEach(function (a) { if (a.materia_id != null) de(a.materia_id).asignados++; });
      r[2].forEach(function (a) { if (a.materia_id != null) de(a.materia_id).resultados++; });
      est.resumen = c;
    });
  }

  function chipEstado(estado) {
    return h('span', { 'class': 'exa-estado exa-estado-' + sinAcentos(estado), text: estado });
  }

  function filaAdministrar(m) {
    var editando = !!est.admEditando[m.id] || (est.asig && String(est.asig.materiaId) === String(m.id)) || est.eliminando === m.id;
    var estado = estadoDeMateria(m);
    var tipo = tipoDeExamen(m), ver = versionDe(m), un = numUnidad(m);
    var r = est.resumen ? (est.resumen[m.id] || { activas: 0, total: 0, asignados: 0, resultados: 0 }) : null;
    var titulo = (un ? 'Unidad ' + un : m.nombre) + (tipo !== 'Otros' ? ' · ' + tipo : '');
    var meta = [];
    if (r) {
      meta.push(r.activas + ' pregunta' + (r.activas === 1 ? '' : 's') + (r.total > r.activas ? ' (+' + (r.total - r.activas) + ' inactivas)' : ''));
      if (m.solo_asignados) meta.push(r.asignados + ' asignado' + (r.asignados === 1 ? '' : 's'));
      meta.push(r.resultados + ' resultado' + (r.resultados === 1 ? '' : 's'));
    } else if (m.solo_asignados) meta.push('Solo asignados');
    if (!m.solo_asignados) meta.push('Visible para todos');

    var item = h('div', { 'class': 'exa-item' + (editando ? ' abierto' : '') + (estado === 'Desactivado' ? ' apagado' : '') }, [
      h('div', { 'class': 'exa-item-principal' }, [
        h('div', { 'class': 'exa-item-titulo' }, [
          h('b', { text: titulo }),
          ver !== 'A' ? h('span', { 'class': 'exa-badge', text: 'Versión ' + ver }) : null,
          tipo === 'Otros' && un ? h('span', { 'class': 'exa-badge', text: m.nombre }) : null
        ]),
        h('div', { 'class': 'exa-item-meta', text: textoHorario(m) }),
        meta.length ? h('div', { 'class': 'exa-item-meta', text: meta.join(' · ') }) : null
      ]),
      chipEstado(estado),
      h('div', { 'class': 'exa-item-acciones' }, [
        boton('Preguntas', '', function () { abrirPreguntas(m); }),
        boton('En vivo', 'secondary', function () { abrirEnVivo(m); }),
        boton(editando ? 'Cerrar' : 'Ajustes', 'secondary', function () {
          if (editando) { delete est.admEditando[m.id]; if (est.asig && String(est.asig.materiaId) === String(m.id)) est.asig = null; est.eliminando = null; }
          else est.admEditando[m.id] = true;
          pintar();
        })
      ])
    ]);
    var aviso = (est.admAviso && String(est.admAviso.id) === String(m.id) && !editando)
      ? h('p', { 'class': 'exa-aviso' + (est.admAviso.error ? ' error' : ''), text: (est.admAviso.error ? '' : '✓ ') + est.admAviso.texto }) : null;
    return h('div', { 'class': 'exa-fila' }, [item, aviso, editando ? h('div', { 'class': 'exa-detalle' }, [filaAdministrarDetalle(m)]) : null]);
  }

  function vistaAdministrar() {
    var f = est.filtro;
    var det = h('div', { 'class': 'card' });
    det.appendChild(h('div', { 'class': 'exa-cabecera' }, [
      h('h2', { style: 'margin:0', text: 'Mis exámenes' }),
      boton('Recargar', 'secondary', function () { est.msg = ''; refrescar(); })
    ]));
    var archivados = est.archivados || [];
    if (!est.materias.length && !archivados.length) { det.appendChild(h('p', { 'class': 'empty', text: 'Todavía no hay exámenes en Supabase. Usa «Subir examen» para crear el primero.' })); return det; }
    if (f.estado === 'Archivado' && !archivados.length) f.estado = 'Todos';

    // Barra de filtros: texto, materia y estado (con cuántos hay de cada uno).
    var bases = [];
    est.materias.concat(archivados).forEach(function (m) { var b = baseDeExamen(m.nombre) || m.nombre; if (bases.indexOf(b) < 0) bases.push(b); });
    bases.sort(function (a, b) { return clave(a) < clave(b) ? -1 : 1; });
    var buscar = h('input', { type: 'text', id: 'exaBuscar', placeholder: 'Buscar examen…', value: f.texto });
    buscar.addEventListener('input', function () { f.texto = buscar.value; pintarLista(); });
    var selMat = h('select', { id: 'exaFiltroMateria' });
    selMat.appendChild(h('option', { value: '', text: 'Todas las materias' }));
    bases.forEach(function (b) { selMat.appendChild(h('option', { value: b, text: b })); });
    selMat.value = f.materia;
    selMat.addEventListener('change', function () { f.materia = selMat.value; pintarLista(); });
    det.appendChild(h('div', { 'class': 'exa-filtros' }, [
      h('div', { 'class': 'field' }, [h('label', { 'for': 'exaBuscar', text: 'Buscar' }), buscar]),
      h('div', { 'class': 'field' }, [h('label', { 'for': 'exaFiltroMateria', text: 'Materia' }), selMat])
    ]));
    var chips = h('div', { 'class': 'exa-chips', role: 'group', 'aria-label': 'Filtrar por estado' });
    det.appendChild(chips);
    var lista = h('div');
    det.appendChild(lista);
    det.appendChild(h('p', { 'class': 'helptext', text: 'Las fechas se muestran en la hora de esta computadora. Si un alumno tiene su propia asignación con fechas, esas fechas mandan sobre las del examen.' }));

    function pasaTexto(m) {
      var t = sinAcentos(f.texto).trim();
      return !t || t.split(/\s+/).every(function (p) { return sinAcentos(m.nombre).indexOf(p) >= 0; });
    }
    function pintarLista() {
      // Conteo por estado con los filtros de texto y materia ya aplicados.
      function pasaFiltros(m) { return pasaTexto(m) && (!f.materia || (baseDeExamen(m.nombre) || m.nombre) === f.materia); }
      var base = est.materias.filter(pasaFiltros);
      var arch = archivados.filter(pasaFiltros);
      var cuenta = { Todos: base.length, Abierto: 0, Programado: 0, Cerrado: 0, Desactivado: 0, Archivado: arch.length };
      base.forEach(function (m) { cuenta[estadoDeMateria(m)]++; });
      chips.textContent = '';
      var tiposChip = [['Todos', 'Todos'], ['Abierto', 'Abiertos'], ['Programado', 'Programados'], ['Cerrado', 'Cerrados'], ['Desactivado', 'Desactivados']];
      if (archivados.length) tiposChip.push(['Archivado', 'Archivados']);   // exámenes de ciclos cerrados (25/dic/2026)
      tiposChip.forEach(function (e) {
        var b = h('button', { type: 'button', 'class': 'exa-chip' + (f.estado === e[0] ? ' on' : '') + (e[0] === 'Archivado' ? ' exa-chip-archivo' : ''), 'aria-pressed': f.estado === e[0] ? 'true' : 'false', text: e[1] + ' ' + cuenta[e[0]] });
        b.addEventListener('click', function () { f.estado = e[0]; pintarLista(); });
        chips.appendChild(b);
      });
      lista.textContent = '';
      var esArchivo = f.estado === 'Archivado';
      var vis = esArchivo ? arch : base.filter(function (m) { return f.estado === 'Todos' || estadoDeMateria(m) === f.estado; });
      if (esArchivo) lista.appendChild(h('p', { 'class': 'helptext', text: 'Exámenes de ciclos cerrados. Los alumnos no los ven. «Restaurar» lo regresa a tu lista, desactivado, para reusarlo.' }));
      if (!vis.length) {
        lista.appendChild(h('p', { 'class': 'empty', text: !est.materias.length && !esArchivo ? 'Todavía no hay exámenes de este ciclo. Usa «Subir examen» para crear el primero.' : 'Ningún examen coincide con los filtros.' }));
        return;
      }
      var porBase = {};
      vis.forEach(function (m) { var b = baseDeExamen(m.nombre) || m.nombre; (porBase[b] = porBase[b] || []).push(m); });
      Object.keys(porBase).sort(function (a, b) { return clave(a) < clave(b) ? -1 : 1; }).forEach(function (b) {
        var ex = porBase[b];
        ex.sort(function (x, y) {
          return numUnidad(x) - numUnidad(y) || ORDEN_TIPO[tipoDeExamen(x)] - ORDEN_TIPO[tipoDeExamen(y)] || (versionDe(x) < versionDe(y) ? -1 : versionDe(x) > versionDe(y) ? 1 : 0);
        });
        var abiertos = ex.filter(function (m) { return estadoDeMateria(m) === 'Abierto'; }).length;
        lista.appendChild(h('div', { 'class': 'exa-grupo' }, [
          h('h3', { text: b }),
          h('span', { 'class': 'exa-grupo-cuenta', text: ex.length + (ex.length === 1 ? ' examen' : ' exámenes') + (abiertos ? ' · ' + abiertos + ' abierto' + (abiertos === 1 ? '' : 's') + ' ahora' : '') })
        ]));
        ex.forEach(function (m) { lista.appendChild(esArchivo ? filaArchivada(m) : filaAdministrar(m)); });
      });
    }
    pintarLista();
    return det;
  }

  function filaAdministrarDetalle(m) {
    // Lo que el profesor cambió y todavía no guardó se conserva en est.admBorrador: cada repintado de la
    // pestaña (abrir la lista de alumnos, filtrar, etc.) vuelve a dibujar estos campos y, sin esto, se perdían.
    var bor = est.admBorrador[m.id] || (est.admBorrador[m.id] = {});
    var abre = h('input', { type: 'datetime-local', id: 'admAbre' + m.id, value: bor.abre !== undefined ? bor.abre : aLocal(m.abre_en) });
    var cierra = h('input', { type: 'datetime-local', id: 'admCierra' + m.id, value: bor.cierra !== undefined ? bor.cierra : aLocal(m.cierra_en) });
    var solo = h('input', { type: 'checkbox', id: 'admSolo' + m.id }); solo.checked = bor.solo !== undefined ? bor.solo : !!m.solo_asignados;
    abre.addEventListener('input', function () { bor.abre = abre.value; });
    abre.addEventListener('change', function () { bor.abre = abre.value; });
    cierra.addEventListener('input', function () { bor.cierra = cierra.value; });
    cierra.addEventListener('change', function () { bor.cierra = cierra.value; });
    solo.addEventListener('change', function () { bor.solo = solo.checked; });
    var estado = estadoDeMateria(m);
    var acciones = [
      boton('Guardar fechas', '', function () {
        var a = deLocal(abre.value), c = deLocal(cierra.value);
        if (a && c && new Date(c) <= new Date(a)) { est.err = 'El cierre de «' + m.nombre + '» debe ser posterior a la apertura.'; est.msg = ''; avisoFila(m, 'El cierre debe ser posterior a la apertura.', true); pintar(); return; }
        guardarMateria(m, { abre_en: a, cierra_en: c, solo_asignados: solo.checked }, 'Fechas de «' + m.nombre + '» guardadas.');
      }),
      boton('Quitar fechas', 'secondary', function () { guardarMateria(m, { abre_en: null, cierra_en: null }, '«' + m.nombre + '» quedó sin fechas de apertura ni cierre.'); }),
      boton(m.activa ? 'Desactivar' : 'Activar', 'secondary', function () { guardarMateria(m, { activa: !m.activa }, '«' + m.nombre + '» ' + (m.activa ? 'desactivada' : 'activada') + '.'); }),
      boton('Eliminar', 'danger', function () { est.eliminando = m.id; pintar(); })
    ];
    var partes = [
      h('div', { 'class': 'row' }, [
        h('div', { 'class': 'field' }, [h('label', { 'for': 'admAbre' + m.id, text: 'Apertura' }), abre]),
        h('div', { 'class': 'field' }, [h('label', { 'for': 'admCierra' + m.id, text: 'Cierre' }), cierra]),
        h('div', { 'class': 'field' }, [h('label', { 'for': 'admSolo' + m.id, text: 'Solo alumnos asignados' }), solo])
      ]),
      h('div', { 'class': 'row', style: 'align-items:center' }, [
        boton(est.asig && String(est.asig.materiaId) === String(m.id) ? 'Cerrar alumnos asignados' : 'Elegir alumnos asignados', 'secondary', function () {
          if (est.asig && String(est.asig.materiaId) === String(m.id)) { est.asig = null; pintar(); } else abrirAsignacion(m);
        }),
        h('span', { 'class': 'helptext', style: 'margin:0', text: m.solo_asignados ? 'Solo los alumnos asignados ven este examen.' : 'Para que la asignación tenga efecto, marca «Solo alumnos asignados» y pulsa «Guardar fechas».' })
      ]),
      h('div', { 'class': 'row' }, acciones)
    ];
    if (est.asig && String(est.asig.materiaId) === String(m.id)) partes.splice(3, 0, vistaAsignacion(m));
    if (est.admAviso && String(est.admAviso.id) === String(m.id)) {
      partes.push(h('p', { style: 'margin:8px 0 0;font-weight:600;color:' + (est.admAviso.error ? 'var(--falta)' : 'var(--presente)'), text: (est.admAviso.error ? '' : '✓ ') + est.admAviso.texto }));
    }
    if (est.eliminando === m.id) {
      partes.push(h('p', { style: 'color:var(--falta);margin:8px 0 4px', text: '¿Eliminar «' + m.nombre + '»? Se borran sus preguntas. Si ya tiene resultados de alumnos no se elimina.' }));
      partes.push(h('div', { 'class': 'row' }, [
        boton('Sí, eliminar', '', function () { eliminarMateria(m); }),
        boton('Cancelar', 'secondary', function () { est.eliminando = null; pintar(); })
      ]));
    }
    return h('div', {}, partes);
  }
  // --- Ver y editar preguntas de un examen ---------------------------------------------------------
  // Se leen TODAS las columnas (también la respuesta correcta): solo lo ve el administrador. Editar no
  // recalcula resultados ya guardados; por eso, si el examen ya tiene resultados, se avisa antes.
  // Las preguntas nunca se borran desde aquí: se desactivan (el alumno deja de verlas) y se pueden reactivar.
  function abrirPreguntas(m) {
    est.preg = { materia: m, cargando: true, filas: [], editando: null, borrador: null, guardando: false, verInactivas: false, aviso: null, abiertas: {} };
    est.err = ''; est.msg = '';
    pintar();
    window.scrollTo && window.scrollTo(0, 0);
    return cargarPreguntas();
  }
  function cargarPreguntas() {
    var p = est.preg;
    return rest('preguntas?select=id,orden,activa,texto,opciones,correcta,contexto,seccion&materia_id=eq.' + Number(p.materia.id) + '&order=orden.asc,id.asc')
      .then(function (filas) { if (est.preg !== p) return; p.filas = filas || []; p.cargando = false; pintar(); })
      .catch(function (e) { if (est.preg === p) p.cargando = false; fallo(e, 'No se pudieron cargar las preguntas: '); });
  }
  function nombreParte(seccion) {
    var s = String(seccion || '').replace(/^\s*unidad\s*[0-9]+\s*[·:-]?\s*/i, '').trim();
    return s || 'Sin sección';
  }
  function idVideo(ctx) { return ctx ? extraerIdYoutube(ctx) : null; }
  var LETRAS = 'ABCDEFGH';

  function vistaPreguntas() {
    var p = est.preg, m = p.materia;
    var r = (est.resumen || {})[m.id];
    var caja = h('div', { 'class': 'card' });
    caja.appendChild(h('div', { 'class': 'exa-cabecera' }, [
      boton('‹ Volver a mis exámenes', 'secondary', function () { est.preg = null; est.msg = ''; est.err = ''; cargarResumen().then(pintar, pintar); pintar(); }),
      chipEstado(estadoDeMateria(m))
    ]));
    caja.appendChild(h('h2', { style: 'margin:12px 0 2px', text: m.nombre }));
    caja.appendChild(h('p', { 'class': 'helptext', style: 'margin-top:0', text: textoHorario(m) }));
    if (p.cargando) { caja.appendChild(h('p', { 'class': 'empty', text: 'Cargando preguntas…' })); return caja; }

    var activas = p.filas.filter(function (q) { return q.activa; }).length, inactivas = p.filas.length - activas;
    var res = r ? r.resultados : 0;
    if (res) caja.appendChild(h('p', { 'class': 'exa-aviso error', text: '⚠ Este examen ya tiene ' + res + ' resultado(s). Corregir una pregunta no recalcula las calificaciones ya guardadas; afecta solo a quien lo presente después. No cambies el orden de las opciones si alguien ya lo contestó.' }));

    var verIn = h('input', { type: 'checkbox', id: 'exaVerInactivas' }); verIn.checked = p.verInactivas;
    verIn.addEventListener('change', function () { p.verInactivas = verIn.checked; pintar(); });
    caja.appendChild(h('div', { 'class': 'exa-barra' }, [
      h('span', { 'class': 'exa-resumen', text: activas + ' pregunta' + (activas === 1 ? '' : 's') + ' activa' + (activas === 1 ? '' : 's') + (inactivas ? ' · ' + inactivas + ' inactiva' + (inactivas === 1 ? '' : 's') : '') }),
      inactivas ? h('label', { 'class': 'exa-check', 'for': 'exaVerInactivas' }, [verIn, h('span', { text: 'Mostrar inactivas' })]) : null,
      boton('+ Agregar pregunta', '', function () { empezarEdicion(null); })
    ]));
    if (p.aviso) caja.appendChild(h('p', { 'class': 'exa-aviso' + (p.aviso.error ? ' error' : ''), text: (p.aviso.error ? '' : '✓ ') + p.aviso.texto }));
    if (p.editando === 'nueva') caja.appendChild(editorPregunta(null));

    var visibles = p.filas.filter(function (q) { return q.activa || p.verInactivas; });
    if (!visibles.length && p.editando !== 'nueva') { caja.appendChild(h('p', { 'class': 'empty', text: p.filas.length ? 'Todas las preguntas están inactivas. Marca «Mostrar inactivas» para verlas.' : 'Este examen todavía no tiene preguntas. Agrega una o sube el examen desde «Subir examen».' })); return caja; }

    // Agrupado por sección (parte del examen); el número de cada pregunta es el que ve el alumno.
    var num = 0, numDe = {};
    p.filas.forEach(function (q) { if (q.activa) numDe[q.id] = ++num; });
    var secciones = [], porSec = {};
    visibles.forEach(function (q) { var s = nombreParte(q.seccion); if (!porSec[s]) { porSec[s] = []; secciones.push(s); } porSec[s].push(q); });
    secciones.forEach(function (s) {
      caja.appendChild(h('h3', { 'class': 'exa-seccion', text: s + ' · ' + porSec[s].length }));
      porSec[s].forEach(function (q) { caja.appendChild(p.editando === q.id ? editorPregunta(q) : tarjetaPregunta(q, numDe[q.id])); });
    });
    return caja;
  }

  function tarjetaPregunta(q, numero) {
    var p = est.preg;
    var opciones = Array.isArray(q.opciones) ? q.opciones : [];
    var vid = idVideo(q.contexto);
    var ctx = null;
    if (q.contexto) {
      var abierto = !!p.abiertas[q.id];
      ctx = h('div', { 'class': 'exa-ctx' }, [
        h('button', { type: 'button', 'class': 'exa-ctx-btn', 'aria-expanded': abierto ? 'true' : 'false', text: (abierto ? '▾ ' : '▸ ') + (vid ? 'Video de YouTube' : 'Lectura / contexto') }),
        abierto ? (vid ? h('a', { href: 'https://www.youtube.com/watch?v=' + vid, target: '_blank', rel: 'noopener', text: 'https://www.youtube.com/watch?v=' + vid }) : h('div', { 'class': 'exa-ctx-texto', text: q.contexto })) : null
      ]);
      ctx.firstChild.addEventListener('click', function () { p.abiertas[q.id] = !abierto; pintar(); });
    }
    return h('div', { 'class': 'exa-preg' + (q.activa ? '' : ' inactiva') }, [
      h('div', { 'class': 'exa-preg-cab' }, [
        h('span', { 'class': 'exa-num', text: q.activa ? String(numero) : '—' }),
        !q.activa ? h('span', { 'class': 'exa-badge', text: 'Inactiva' }) : null,
        h('span', { style: 'flex:1' }),
        boton('Editar', 'secondary exa-mini', function () { empezarEdicion(q); }),
        boton(q.activa ? 'Desactivar' : 'Activar', 'secondary exa-mini', function () { guardarPregunta(q, { activa: !q.activa }, q.activa ? 'Pregunta desactivada: los alumnos ya no la verán.' : 'Pregunta activada.'); })
      ]),
      ctx,
      h('p', { 'class': 'exa-preg-texto', text: q.texto }),
      h('ol', { 'class': 'exa-ops' }, opciones.map(function (o, i) {
        var ok = i === q.correcta;
        return h('li', { 'class': 'exa-op' + (ok ? ' ok' : '') }, [
          h('span', { 'class': 'exa-letra', text: LETRAS.charAt(i) }),
          h('span', { text: String(o) }),
          ok ? h('span', { 'class': 'exa-ok', text: '✓ Correcta' }) : null
        ]);
      }))
    ]);
  }

  function empezarEdicion(q) {
    var p = est.preg;
    var ultimaSec = p.filas.length ? p.filas[p.filas.length - 1].seccion : ('Unidad ' + (numUnidad(p.materia) || 1));
    p.editando = q ? q.id : 'nueva';
    p.aviso = null;
    p.borrador = q
      ? { texto: q.texto, opciones: (q.opciones || []).map(String), correcta: q.correcta, contexto: q.contexto || '', seccion: q.seccion || '', activa: q.activa }
      : { texto: '', opciones: ['', '', '', ''], correcta: 0, contexto: '', seccion: ultimaSec || '', activa: true };
    pintar();
  }

  function editorPregunta(q) {
    var p = est.preg, b = p.borrador;
    var idBase = 'exaEd' + (q ? q.id : 'N');
    var texto = h('textarea', { id: idBase + 'T', rows: '3' }); texto.value = b.texto;
    texto.addEventListener('input', function () { b.texto = texto.value; });
    var seccion = h('input', { type: 'text', id: idBase + 'S' }); seccion.value = b.seccion;
    seccion.addEventListener('input', function () { b.seccion = seccion.value; });
    var ctx = h('textarea', { id: idBase + 'C', rows: '2', placeholder: 'Opcional: lectura o enlace de YouTube que se muestra antes de la pregunta' }); ctx.value = b.contexto;
    ctx.addEventListener('input', function () { b.contexto = ctx.value; });

    var filasOp = b.opciones.map(function (o, i) {
      var radio = h('input', { type: 'radio', name: idBase + 'R', id: idBase + 'R' + i, 'aria-label': 'Marcar ' + LETRAS.charAt(i) + ' como correcta' });
      radio.checked = b.correcta === i;
      radio.addEventListener('change', function () { b.correcta = i; pintar(); });
      var inp = h('input', { type: 'text', id: idBase + 'O' + i, 'aria-label': 'Opción ' + LETRAS.charAt(i) }); inp.value = o;
      inp.addEventListener('input', function () { b.opciones[i] = inp.value; });
      var quitar = boton('Quitar', 'secondary exa-mini', function () {
        b.opciones.splice(i, 1);
        if (b.correcta === i) b.correcta = 0; else if (b.correcta > i) b.correcta--;
        pintar();
      });
      quitar.disabled = b.opciones.length <= 2;
      return h('div', { 'class': 'exa-ed-op' + (b.correcta === i ? ' ok' : '') }, [radio, h('span', { 'class': 'exa-letra', text: LETRAS.charAt(i) }), inp, quitar]);
    });
    var agregarOp = boton('+ Opción', 'secondary exa-mini', function () { b.opciones.push(''); pintar(); });
    agregarOp.disabled = b.opciones.length >= 6;

    var guardar = boton(p.guardando ? 'Guardando…' : (q ? 'Guardar cambios' : 'Agregar pregunta'), '', function () {
      var limpias = b.opciones.map(function (o) { return String(o).trim(); });
      if (!b.texto.trim()) { p.aviso = { texto: 'Escribe el texto de la pregunta.', error: true }; pintar(); return; }
      if (limpias.length < 2 || limpias.some(function (o) { return !o; })) { p.aviso = { texto: 'Todas las opciones deben tener texto (mínimo 2).', error: true }; pintar(); return; }
      if (!(b.correcta >= 0 && b.correcta < limpias.length)) { p.aviso = { texto: 'Marca cuál opción es la correcta.', error: true }; pintar(); return; }
      var datos = { texto: b.texto.trim(), opciones: limpias, correcta: b.correcta, contexto: b.contexto.trim() || null, seccion: b.seccion.trim() || null };
      if (q) guardarPregunta(q, datos, 'Pregunta guardada.');
      else agregarPregunta(datos);
    });
    guardar.disabled = p.guardando;
    return h('div', { 'class': 'exa-preg exa-editor' }, [
      h('h3', { style: 'margin:0 0 10px;font-size:1rem', text: q ? 'Editar pregunta' : 'Nueva pregunta' }),
      h('div', { 'class': 'field' }, [h('label', { 'for': idBase + 'T', text: 'Pregunta' }), texto]),
      h('div', { 'class': 'field' }, [h('label', { text: 'Opciones · marca la correcta' })].concat(filasOp).concat([h('div', {}, [agregarOp])])),
      h('div', { 'class': 'exa-ed-dos' }, [
        h('div', { 'class': 'field' }, [h('label', { 'for': idBase + 'S', text: 'Sección (parte del examen)' }), seccion]),
        h('div', { 'class': 'field' }, [h('label', { 'for': idBase + 'C', text: 'Lectura o video (opcional)' }), ctx])
      ]),
      h('div', { 'class': 'row' }, [guardar, boton('Cancelar', 'secondary', function () { p.editando = null; p.borrador = null; p.aviso = null; pintar(); })])
    ]);
  }

  function guardarPregunta(q, cambios, aviso) {
    var p = est.preg;
    p.guardando = true; p.aviso = null; pintar();
    return escribirConfirmado(rest, 'preguntas?select=id&id=eq.' + Number(q.id), 'PATCH', cambios, 1).then(function () {
      for (var k in cambios) q[k] = cambios[k];
      p.guardando = false; p.editando = null; p.borrador = null; p.aviso = { texto: aviso, error: false };
      if (est.resumen && est.resumen[p.materia.id] && 'activa' in cambios) est.resumen[p.materia.id].activas += cambios.activa ? 1 : -1;
      pintar();
    }).catch(function (e) { p.guardando = false; p.aviso = { texto: 'No se pudo guardar: ' + ((e && e.message) || e), error: true }; pintar(); });
  }
  function agregarPregunta(datos) {
    var p = est.preg;
    var orden = p.filas.reduce(function (mx, q) { return Math.max(mx, q.orden || 0); }, 0) + 1;
    var fila = { texto: datos.texto, opciones: datos.opciones, correcta: datos.correcta, contexto: datos.contexto, seccion: datos.seccion, orden: orden, activa: true, materia_id: Number(p.materia.id) };
    p.guardando = true; p.aviso = null; pintar();
    return escribirConfirmado(rest, 'preguntas?select=id', 'POST', [fila], 1).then(function (creadas) {
      fila.id = creadas[0].id;
      p.filas.push(fila);
      p.guardando = false; p.editando = null; p.borrador = null; p.aviso = { texto: 'Pregunta agregada al final del examen.', error: false };
      if (est.resumen) { var r = est.resumen[p.materia.id] || (est.resumen[p.materia.id] = { activas: 0, total: 0, asignados: 0, resultados: 0 }); r.activas++; r.total++; }
      pintar();
    }).catch(function (e) { p.guardando = false; p.aviso = { texto: 'No se pudo agregar: ' + ((e && e.message) || e), error: true }; pintar(); });
  }

  // Repinta TODA la pestaña. El texto del script se conserva porque cada tecla lo guarda en est.texto.
  // Si el profesor ya cambió de pestaña, una respuesta tardía de la red NO debe pintar encima.
  function pintar() {
    if (!raiz || !raiz.isConnected) return;
    // Se conserva el foco y el cursor del campo que se está escribiendo (el repintado recrea los elementos).
    var foco = document.activeElement && document.activeElement.id && raiz.contains(document.activeElement) ? document.activeElement : null;
    var focoId = foco ? foco.id : null, sel = null;
    try { if (foco && foco.selectionStart != null) sel = [foco.selectionStart, foco.selectionEnd]; } catch (e) { sel = null; }
    raiz.textContent = '';
    var sinSesion = !haySesion();
    if (sinSesion || !listoSupabase()) raiz.appendChild(vistaSesion());
    if (est.ocupado && est.ocupado !== 'Analizando...') raiz.appendChild(h('p', { 'class': 'helptext', text: est.ocupado }));
    if (est.msg) raiz.appendChild(h('p', { 'class': 'exa-aviso', text: '✓ ' + est.msg }));
    if (est.err) raiz.appendChild(h('p', { 'class': 'exa-aviso error', style: 'white-space:pre-wrap', text: est.err }));
    if (est.altaRoster && est.altaRoster.alumnos && est.altaRoster.alumnos.length) raiz.appendChild(vistaAltaRoster());
    if (!sinSesion) {
      if (navigator.onLine === false) raiz.appendChild(h('p', { 'class': 'helptext', text: 'Sin conexión: puedes pegar y analizar el script; subirlo o editar requiere internet.' }));
      var tabs = h('div', { 'class': 'exa-tabs', role: 'tablist' });
      [['admin', 'Mis exámenes'], ['subir', 'Subir examen']].forEach(function (t) {
        var b = h('button', { type: 'button', role: 'tab', 'class': 'exa-tab' + (est.sub === t[0] ? ' on' : ''), 'aria-selected': est.sub === t[0] ? 'true' : 'false', text: t[1] });
        b.addEventListener('click', function () { est.sub = t[0]; est.preg = null; pararVivo(); est.vivo = null; try { localStorage.setItem('fsExamenesSub', t[0]); } catch (e) {} pintar(); });
        tabs.appendChild(b);
      });
      raiz.appendChild(tabs);
      if (est.sub === 'admin') raiz.appendChild(est.preg ? vistaPreguntas() : (est.vivo ? vistaEnVivo() : vistaAdministrar()));
      else {
        raiz.appendChild(vistaMateria());
        raiz.appendChild(vistaScript());
        if (est.preview) { raiz.appendChild(vistaPrevia()); raiz.appendChild(vistaSubida()); }
      }
    }
    if (focoId) {
      var nuevo = document.getElementById(focoId);
      if (nuevo) { nuevo.focus(); try { if (sel && nuevo.setSelectionRange) nuevo.setSelectionRange(sel[0], sel[1]); } catch (e) {} }
    }
  }

  // Lo llama app.js (render) cada vez que se muestra la pestaña.
  function montar(panel) {
    var nueva = !raiz || !raiz.isConnected;
    if (nueva) { est.err = ''; est.msg = ''; }
    raiz = h('div');
    panel.textContent = '';
    panel.appendChild(raiz);
    pintar();
    // Con sesión se refrescan materias y preguntas (si hay internet; si no, queda el borrador).
    if (nueva && haySesion() && navigator.onLine !== false) refrescar();
  }

  if (typeof window !== 'undefined') window.FullStatusExamenes = { montar: montar };
  // Exportación solo para pruebas en Node (en Electron "module" no existe).
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
      prepararScript: prepararScript, explicarError: explicarError, ejecutarScript: ejecutarScript, revisarPreguntas: revisarPreguntas,
      extraerIdYoutube: extraerIdYoutube, subirExamen: subirExamen, contarDuplicados: contarDuplicados, analizarScript: analizarScript, _est: est
    };
  }
})();
