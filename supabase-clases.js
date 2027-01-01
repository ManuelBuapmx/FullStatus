/* Propiedad intelectual de PRISMAL MESH. Todos los derechos reservados.
   PRISMAL MESH (25/dic/2026): PESTAÑA «CLASES» (FullStatus Admin, Windows y APK).
   «Me voy a crear una API en Gemini para implementarla, vamos a crear un apartado para teoría y prácticas para generar
   las clases.» (29/dic/2026: «sé muy minucioso… instrucciones claras de cómo debe fluir la clase»: guion paso a paso.)
   El profesor elige materia, unidad, Teoría o Práctica y el tema (o toca una sugerencia del plan de la
   unidad); Gemini (gratis) le prepara la clase completa: objetivo, tiempos, guion, ejemplos, tabla de E/S, pasos,
   solución en LAD y FBD, pase a hardware, errores comunes, actividad, lista de cotejo, consejos solo para él y lo que
   debe verificar en el manual. La puede ajustar («hazla más corta»…), copiar y guardar.
   - Es SOLO para el profesor: ningún alumno la ve. Las clases guardadas van a la tabla clases_ia (solo administrador),
     así que están en Windows y en el celular.
   - A Gemini solo se le manda el tema y las indicaciones. Nunca nombres, matrículas ni calificaciones.
   - La generación la hace la función de Supabase «ia-clases» (la clave de Gemini nunca llega a la app). La clave se
     pega una vez aquí mismo (queda cifrada en Supabase Vault, RPC ia_clave_gemini_guardar) o en los secretos de
     Supabase como GEMINI_API_KEY.
   - Material visual (31/dic/2026): el JSON que Gemini le da al profesor (comparador, glosario, diagrama y bornes del
     equipo) se pega en «Material visual» de cada clase; lo lee, limpia y dibuja window.FullStatusVisual (visual-clase.js).
   - Usa window.FullStatusSupabase (supabase-asistencias.js) y, de app.js, window.FullStatusProgramasMateria y
     window.FullStatusUI (confirmar / aviso). Debe cargarse después de los dos. */
(function () {
  'use strict';

  var FUNCION = 'ia-clases';
  var CLAVE_BORRADOR = 'fullstatusClasesBorrador_v1';

  // Sugerencias de tema por unidad (del plan de la unidad que se armó con el profesor). Se pueden editar al tocarlas.
  // PRISMAL MESH (31/dic/2026): PLAN DE SESIONES. «¿Y los temas que me dio Gemini?»: el profesor armó con Gemini el tema de
  // cada una de las 9 sesiones de la Unidad 1 de PLC (21 h: vie 8, mar 12, mié 13, vie 15, mar 19, mié 20, vie 22, mar 26 y
  // mié 27 de enero, con el calendario escolar y su horario real). Va por número de clase, no por fecha: si un día se cae,
  // la Clase 4 sigue siendo la de señales digitales y analógicas. Al elegir la sesión, el tema y el tipo se llenan solos
  // (solo si el tema está vacío o es el que puso el plan: lo que el profesor escribe a mano no se toca).
  var PLAN_SESIONES = [
    { patron: /controladores logicos|plc/, unidades: {
      1: [
        { t: 'Encuadre, diagnóstico y lógica cableada vs. PLC', tipo: 'teoria' },
        { t: 'Arquitectura interna del PLC: CPU, fuente, bus, memoria y E/S', tipo: 'teoria' },
        { t: 'Ciclo de escaneo (scan cycle) y primer contacto con el equipo físico', tipo: 'practica' },
        { t: 'Señales digitales (0/1) vs. analógicas (0–10 V y 4–20 mA)', tipo: 'teoria' },
        { t: 'Sensores (NPN/PNP, inductivo, capacitivo) y actuadores', tipo: 'teoria' },
        { t: 'Taller: pinout real del equipo y criterios de selección de PLC', tipo: 'practica' },
        { t: 'Cierre de la selección de PLC y entrega del Entregable 1 (reporte técnico)', tipo: 'practica', entregable: 'Entregable 1: reporte técnico' },
        { t: 'Redes industriales y protocolos (Modbus, PROFINET, EtherNet/IP)', tipo: 'teoria' },
        { t: 'Acceso web básico, entrega del Entregable 2 (diagrama) y cierre de la Unidad 1', tipo: 'practica', entregable: 'Entregable 2: diagrama' }
      ]
    } }
  ];
  var SUGERENCIAS = [
    { patron: /controladores logicos|plc/, unidades: {
      1: [
        { t: 'Evaluación diagnóstica y reglamento del laboratorio', tipo: 'teoria', min: 60 },
        { t: 'Arquitectura del PLC y ciclo de scan en el LOGO!', tipo: 'teoria', min: 120 },
        { t: 'Matriz de sensores y actuadores según el tipo de E/S', tipo: 'teoria', min: 120 },
        { t: 'Comparativa LOGO! vs S7-1200 vs Micro800', tipo: 'teoria', min: 120 },
        { t: 'Pirámide de automatización y topologías de red', tipo: 'teoria', min: 120 },
        { t: 'Los 5 protocolos industriales y cómo elegir uno', tipo: 'teoria', min: 120 },
        { t: 'Introducción a redes: IP, máscara y switch (después del examen corto)', tipo: 'teoria', min: 60 },
        { t: 'Entregable 1: reporte técnico de selección de PLC', tipo: 'practica', min: 120 },
        { t: 'Diagrama eléctrico y de red con tabla de IP por estación', tipo: 'practica', min: 120 },
        { t: 'Web Server del LOGO! y simulación (pase a hardware)', tipo: 'practica', min: 120 },
        { t: 'Cableado, hoja de verificación firmada y rotación de 5 LOGO!', tipo: 'practica', min: 120 },
        { t: 'Entregable 2: portafolio de integración a red', tipo: 'practica', min: 60 }
      ],
      2: [
        { t: 'Lenguajes IEC 61131-3 y lógica booleana en LAD y FBD', tipo: 'teoria', min: 120 },
        { t: 'Autoretención, relé RS y relé de impulsos', tipo: 'teoria', min: 120 },
        { t: 'Cableado de entradas PNP/NPN, salidas de relé y protecciones', tipo: 'teoria', min: 120 },
        { t: 'Enclavamientos y temporizadores (retardo a la conexión y a la desconexión)', tipo: 'teoria', min: 120 },
        { t: 'Contadores y marcas', tipo: 'teoria', min: 120 },
        { t: 'Señales analógicas, normalización y comparadores', tipo: 'teoria', min: 120 },
        { t: 'Prueba, diagnóstico y lectura de GRAFCET', tipo: 'teoria', min: 120 },
        { t: 'P1 Arranque-paro con autoretención', tipo: 'practica', min: 120 },
        { t: 'P2 Inversión de giro con enclavamientos', tipo: 'practica', min: 120 },
        { t: 'P3 Semáforo temporizado', tipo: 'practica', min: 120 },
        { t: 'P4 Conteo de piezas en banda', tipo: 'practica', min: 120 },
        { t: 'P5 Nivel de tanque con entrada analógica e histéresis', tipo: 'practica', min: 120 },
        { t: 'Caso integrador: arranque-paro + semáforo + contador', tipo: 'practica', min: 180 }
      ],
      3: [
        { t: 'Bloques UDF: reutilizar arranque-paro, semáforo y contador', tipo: 'teoria', min: 120 },
        { t: 'Cómo pasar de la descripción de un proceso a la tabla de E/S', tipo: 'teoria', min: 120 },
        { t: 'Llenado de tanque con alarma de nivel alto', tipo: 'practica', min: 120 },
        { t: 'Banda transportadora con clasificación de piezas', tipo: 'practica', min: 120 },
        { t: 'Estación de bombeo con alternancia de bombas', tipo: 'practica', min: 120 },
        { t: 'Proyecto integrador de un proceso industrial', tipo: 'practica', min: 180 }
      ]
    } },
    { patron: /calculo diferencial/, unidades: {
      1: [
        { t: 'Concepto de función, dominio y rango', tipo: 'teoria', min: 120 },
        { t: 'Funciones lineales, cuadráticas y polinomiales', tipo: 'teoria', min: 120 },
        { t: 'Funciones exponenciales, logarítmicas y trigonométricas', tipo: 'teoria', min: 120 },
        { t: 'Operaciones y composición de funciones', tipo: 'teoria', min: 120 },
        { t: 'Taller: modelar un fenómeno real con funciones', tipo: 'practica', min: 120 },
        { t: 'Taller: graficar y comparar funciones con GeoGebra', tipo: 'practica', min: 120 }
      ],
      2: [
        { t: 'Idea intuitiva de límite con tablas y gráficas', tipo: 'teoria', min: 120 },
        { t: 'Límites algebraicos e indeterminaciones 0/0', tipo: 'teoria', min: 120 },
        { t: 'Límites al infinito y asíntotas', tipo: 'teoria', min: 120 },
        { t: 'Continuidad y tipos de discontinuidad', tipo: 'teoria', min: 120 },
        { t: 'Taller de ejercicios de límites', tipo: 'practica', min: 120 }
      ],
      3: [
        { t: 'La derivada como razón de cambio y pendiente', tipo: 'teoria', min: 120 },
        { t: 'Reglas de derivación', tipo: 'teoria', min: 120 },
        { t: 'Regla de la cadena', tipo: 'teoria', min: 120 },
        { t: 'Derivadas de funciones trascendentes', tipo: 'teoria', min: 120 },
        { t: 'Taller: velocidad y aceleración a partir de la posición', tipo: 'practica', min: 120 }
      ],
      4: [
        { t: 'Máximos y mínimos con la primera derivada', tipo: 'teoria', min: 120 },
        { t: 'Criterio de la segunda derivada y concavidad', tipo: 'teoria', min: 120 },
        { t: 'Problemas de optimización en ingeniería', tipo: 'teoria', min: 120 },
        { t: 'Razones de cambio relacionadas', tipo: 'teoria', min: 120 },
        { t: 'Taller: optimizar el diseño de un tanque o una caja', tipo: 'practica', min: 120 }
      ]
    } }
  ];

  var est = {
    materia: '', unidad: 1, tipo: 'teoria', tema: '', temaPlan: '', notas: '', verNotas: false, sesionSel: '', grupoH: '',
    generando: false, inicio: 0, error: '',
    clase: null, meta: null, id: null, guardada: false, modelo: '', ajustes: [],
    verAjuste: false, ajuste: '', guardando: false, verTodas: false,
    pub: null, publicadaEn: null, publicadaGrupos: [], alumnoGuardado: null,
    visual: null, vis: null,
    revision: null, recordar: 'no', lecciones: null, errorLecciones: '', nuevaLeccion: '', nuevaAlcance: 'materia', verLecciones: false,
    lista: null, cargandoLista: false, errorLista: '',
    ia: { estado: '?', origen: null, verCampo: false, guardando: false, error: '', sinRpc: false },
    iniciado: false
  };
  var raiz = null, reloj = null;

  // ------------------------------------------------------------------------------------------------- utilidades
  function esc(t) { return String(t == null ? '' : t).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function clave(t) { return String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim(); }
  function parrafos(t) { return esc(t).split(/\n{2,}/).map(function (p) { return '<p>' + p.replace(/\n/g, '<br>') + '</p>'; }).join(''); }
  function bonito(t) {
    var chicas = { de: 1, del: 1, la: 1, las: 1, los: 1, y: 1, en: 1, e: 1, a: 1, para: 1 };
    return String(t || '').toLowerCase().split(/\s+/).map(function (p, i) {
      if (i > 0 && chicas[p]) return p;
      if (p === 'plc') return 'PLC';
      if (p === 'plcs') return 'PLCs';
      if (/^logo!?$/.test(p)) return 'LOGO!';
      return p.charAt(0).toUpperCase() + p.slice(1);
    }).join(' ');
  }
  function duracionTxt(min) {
    min = Number(min) || 0;
    var h = Math.floor(min / 60), m = min % 60;
    return h ? (h + ' h' + (m ? ' ' + m + ' min' : '')) : (m + ' min');
  }
  function sesion() { return window.FullStatusSupabase; }
  function listo() { var s = sesion(); return !!(s && typeof s.rest === 'function' && typeof s.funcion === 'function'); }
  function haySesion() { return listo() && sesion().haySesion(); }
  function aviso(msg) { if (window.FullStatusUI && window.FullStatusUI.aviso) window.FullStatusUI.aviso(msg); }
  function confirmar(msg, si, op) { if (window.FullStatusUI && window.FullStatusUI.confirmar) window.FullStatusUI.confirmar(msg, si, null, op); else if (window.confirm(msg)) si(); }
  function sinSesionErr() { var e = new Error('Inicia sesión de administrador en «☁ Alumnos» para continuar.'); e.sinSesion = true; return e; }
  function rest(ruta, op) { return sesion().rest(ruta, op).then(function (r) { if (r && r.sinSesion) throw sinSesionErr(); return r; }); }
  function rpc(nombre, cuerpo) { return sesion().rpc(nombre, cuerpo).then(function (r) { if (r && r.sinSesion) throw sinSesionErr(); return r; }); }
  // Con «latido» la función contesta de inmediato y manda espacios mientras Gemini trabaja (así no se corta la conexión a
  // los ~100 s); los errores llegan como {error, mensaje} con estado 200, y si la respuesta llega incompleta se avisa.
  function funcion(cuerpo) {
    var largo = cuerpo && (cuerpo.accion === 'generar' || cuerpo.accion === 'ajustar');
    if (largo) cuerpo = Object.assign({ latido: true }, cuerpo);
    return sesion().funcion(FUNCION, cuerpo).then(function (r) {
      if (r && r.sinSesion) throw sinSesionErr();
      if (r && r.error && !r.ok) { var e = new Error(r.mensaje || 'No se pudo preparar la clase.'); e.codigo = r.error; throw e; }
      if (largo && !(r && r.clase)) throw new Error('La clase no llegó completa (se cortó la conexión). Vuelve a intentar.');
      return r;
    });
  }

  function programas() {
    var lista = [];
    try { if (typeof window.FullStatusProgramasMateria === 'function') lista = window.FullStatusProgramasMateria() || []; } catch (e) { lista = []; }
    return lista.filter(function (p) { return p && p.materia; });
  }
  function programaActual() {
    var ps = programas(), k = clave(est.materia);
    return ps.find(function (p) { return clave(p.materia) === k; }) || null;
  }
  function unidadesActuales() {
    var p = programaActual();
    if (p && p.unidades && p.unidades.length) return p.unidades;
    return [1, 2, 3].map(function (n) { return { nombre: 'Unidad ' + n, titulo: '' }; });
  }
  // ------------------------------------------------------------------------- horario (29/dic/2026, supabase-horario.js)
  // Con el horario cargado, cada clase se prepara para una SESIÓN real de la unidad: su fecha, su duración y su número
  // («Clase 3 de 9»). Las fechas salen de los días y horas del horario dentro del periodo de la unidad, sin los días sin
  // clase.
  // 30/dic/2026: «necesito que el generador de clases se sincronice con el horario ya que tienen que generarse las clases de
  // acuerdo al horario y no estarme preguntando cuánto dura». Ya no hay botones de duración ni opción «Sin fecha»: sin
  // horario (o si la materia no está en él) la app explica qué falta, lleva a Grupos → «Mi horario» y no deja generar.
  var DIAS_L = ['', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];
  var MESES_L = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  function hor() { return window.FullStatusHorario || null; }
  function hoyISO() { var d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function fechaC(iso) { var h = hor(); return iso && h ? h.fechaCorta(iso) : (iso || ''); }
  function fechaLarga(iso) {
    var p = String(iso || '').split('-'); if (p.length < 3) return '';
    var d = new Date(Date.UTC(+p[0], +p[1] - 1, +p[2]));
    return DIAS_L[((d.getUTCDay() + 6) % 7) + 1] + ' ' + Number(p[2]) + ' de ' + MESES_L[Number(p[1]) - 1] + ' de ' + p[0];
  }
  function gruposHorario() { var h = hor(); return h && est.materia ? h.grupos(est.materia) : []; }
  function grupoHorario() { var g = gruposHorario(); return g.length ? (g.indexOf(est.grupoH) >= 0 ? est.grupoH : g[0]) : ''; }
  function sesionesUnidad() {
    var h = hor(), u = unidadesActuales()[est.unidad - 1] || {}, g = grupoHorario();
    if (!h || !g || !u.desde || !u.hasta) return [];
    return h.fechas(est.materia, g, u.desde, u.hasta).map(function (s, i) { s.n = i + 1; s.clave = s.fecha + '|' + s.inicio; return s; });
  }
  function claseEnFecha(fecha) {
    return (est.lista || []).find(function (f) { return f.fecha === fecha && clave(f.materia) === clave(est.materia); }) || null;
  }
  // La sesión elegida; si no se ha elegido, la próxima (desde hoy) que todavía no tiene clase preparada.
  function sesionElegida() {
    var ses = sesionesUnidad();
    if (!ses.length) return null;
    var s = ses.find(function (x) { return x.clave === est.sesionSel; });
    if (s) return s;
    var hoy = hoyISO();
    return ses.find(function (x) { return x.fecha >= hoy && !claseEnFecha(x.fecha); }) || ses.find(function (x) { return !claseEnFecha(x.fecha); }) || ses[0];
  }
  function duracionElegida() { var s = sesionElegida(); return s ? s.minutos : 0; }
  // Por qué no se puede preparar la clase con el horario (o 'ok'). texto: lo que se le explica al profesor.
  function estadoHorario() {
    var h = hor(), u = unidadesActuales()[est.unidad - 1] || {}, nom = u.nombre || ('Unidad ' + est.unidad);
    var ir = 'Carga tu horario en Grupos → «Mi horario» y vuelve aquí.';
    if (!h) return { motivo: 'sin_horario', texto: 'Cada clase se prepara para una sesión de tu horario: de ahí salen la fecha, la hora y cuánto dura. ' + ir };
    if (!h.sesiones().length) {
      var eh = h._estado || {};
      if (!eh.cargadoUnaVez && !eh.error && !eh.sinTabla && haySesion()) return { motivo: 'cargando', texto: 'Leyendo tu horario…' };
      if (eh.error && !eh.cargadoUnaVez) return { motivo: 'error', texto: 'No se pudo leer tu horario (' + eh.error + '). Sin él no se sabe la fecha ni cuánto dura la clase.' };
      return { motivo: 'sin_horario', texto: 'Cada clase se prepara para una sesión de tu horario: de ahí salen la fecha, la hora y cuánto dura. ' + ir };
    }
    if (!gruposHorario().length) return { motivo: 'sin_materia', texto: bonito(est.materia) + ' no está en tu horario. Agrégala en Grupos → «Mi horario» para preparar sus clases.' };
    if (!u.desde || !u.hasta) return { motivo: 'sin_fechas', texto: nom + ' no tiene fechas. Ponle sus fechas en Grupos para saber qué clases de tu horario le tocan.' };
    if (!sesionesUnidad().length) return { motivo: 'sin_sesiones', texto: 'Tu horario no tiene clases de esta materia entre el ' + fechaC(u.desde) + ' y el ' + fechaC(u.hasta) + ' (' + nom + '). Revisa tu horario o las fechas de la unidad.' };
    return { motivo: 'ok', texto: '' };
  }

  function planUnidad() {
    var k = clave(est.materia), p = PLAN_SESIONES.find(function (x) { return x.patron.test(k); });
    return (p && p.unidades[est.unidad]) || null;
  }
  function planDeSesion(s) { var p = planUnidad(); return s && p ? p[s.n - 1] || null : null; }
  // Llena tema y tipo con el plan de la sesión elegida (si el tema está vacío o es el que había puesto el plan).
  function aplicarPlan() {
    var p = planDeSesion(sesionElegida());
    var auto = !est.tema.trim() || (est.temaPlan && est.tema === est.temaPlan);
    if (!p) { if (est.temaPlan && est.tema === est.temaPlan) est.tema = ''; est.temaPlan = ''; return; }
    if (auto && (est.tema !== p.t || est.tipo !== p.tipo)) { est.tema = p.t; est.tipo = p.tipo; est.temaPlan = p.t; guardarBorrador(); }
    else if (auto) est.temaPlan = p.t;
  }
  // Con plan de sesiones, las sugerencias son las clases del plan (todas, con su número); sin plan, las del programa por tipo.
  function sugerencias() {
    var plan = planUnidad();
    if (plan) return plan.map(function (x, i) { return { t: x.t, tipo: x.tipo, n: i + 1 }; });
    var k = clave(est.materia), s = SUGERENCIAS.find(function (x) { return x.patron.test(k); });
    var lista = (s && s.unidades[est.unidad]) || [];
    return lista.filter(function (x) { return x.tipo === est.tipo; });
  }

  // Lo que está en pantalla se guarda en el equipo: si se cambia de pestaña o se cierra la app no se pierde una clase
  // que costó cupo de Gemini.
  function guardarBorrador() {
    try {
      localStorage.setItem(CLAVE_BORRADOR, JSON.stringify({
        materia: est.materia, unidad: est.unidad, tipo: est.tipo, tema: est.tema, temaPlan: est.temaPlan, notas: est.notas,
        clase: est.clase, meta: est.meta, id: est.id, guardada: est.guardada, modelo: est.modelo, ajustes: est.ajustes,
        publicadaEn: est.publicadaEn, publicadaGrupos: est.publicadaGrupos, alumnoGuardado: est.alumnoGuardado, revision: est.revision,
        visual: est.visual
      }));
    } catch (e) { /* sin espacio: no es grave */ }
  }
  function leerBorrador() {
    try {
      var b = JSON.parse(localStorage.getItem(CLAVE_BORRADOR) || 'null');
      if (!b) return;
      ['materia', 'tema', 'temaPlan', 'notas', 'modelo'].forEach(function (k) { if (typeof b[k] === 'string') est[k] = b[k]; });
      if (b.tipo === 'practica' || b.tipo === 'teoria') est.tipo = b.tipo;
      if (Number(b.unidad) > 0) est.unidad = Number(b.unidad);
      if (b.clase && typeof b.clase === 'object') {
        est.clase = b.clase; est.meta = b.meta || null; est.id = b.id || null; est.guardada = !!b.guardada; est.ajustes = Array.isArray(b.ajustes) ? b.ajustes : [];
        est.publicadaEn = b.publicadaEn || null; est.publicadaGrupos = Array.isArray(b.publicadaGrupos) ? b.publicadaGrupos : []; est.alumnoGuardado = b.alumnoGuardado || null;
        est.revision = b.revision && typeof b.revision === 'object' ? b.revision : null;
        est.visual = b.visual && typeof b.visual === 'object' ? b.visual : null;
      }
    } catch (e) { /* borrador dañado: se ignora */ }
  }

  // ------------------------------------------------------------------------------------------------- servidor
  function revisarIA() {
    if (!haySesion()) return Promise.resolve();
    return funcion({ accion: 'estado' }).then(function (r) {
      est.ia.estado = r && r.configurada ? 'si' : 'no'; est.ia.origen = (r && r.origen) || null; pintar();
    }, function (e) {
      // Si la función aún no existe o falla, no se bloquea el formulario: al generar se verá el error real.
      if (e && e.sinSesion) return;
      est.ia.estado = '?'; pintar();
    });
  }
  function cargarLista() {
    if (!haySesion()) return Promise.resolve();
    est.cargandoLista = true; est.errorLista = ''; pintar();
    return rest('clases_ia?select=id,materia,unidad,tipo,titulo,tema,duracion_min,modelo,creado_en,actualizado_en,alumno_publicada_en,fecha,sesion&order=materia.asc,unidad.asc,fecha.asc.nullslast,creado_en.asc')
      .then(function (filas) { est.lista = Array.isArray(filas) ? filas : []; }, function (e) { est.errorLista = (e && e.message) || 'No se pudieron leer tus clases.'; })
      .then(function () { est.cargandoLista = false; pintar(); });
  }

  function generar() {
    if (est.generando) return;
    if (!est.materia) { est.error = 'Elige la materia.'; pintar(); return; }
    if (!est.tema.trim()) { est.error = 'Escribe el tema de la clase o toca una sugerencia.'; pintar(); var t = document.getElementById('clsTema'); if (t) t.focus(); return; }
    // La fecha y la duración salen del horario: sin una sesión no se genera (antes se preguntaba cuánto dura).
    var eh = estadoHorario();
    if (eh.motivo !== 'ok' || !sesionElegida()) {
      // El aviso de lo que falta ya está en el formulario: se lleva la vista ahí en lugar de repetirlo en rojo.
      est.error = eh.motivo === 'ok' ? 'Elige la sesión de tu horario.' : ''; pintar();
      var av = raiz && raiz.querySelector('.cls-hor-falta');
      if (av && av.scrollIntoView) av.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    var siga = function () {
      var u = unidadesActuales()[est.unidad - 1] || {};
      var s = sesionElegida(), ses = s ? sesionesUnidad() : [];
      var meta = { materia: est.materia, unidad: est.unidad, unidad_titulo: u.titulo || '', tipo: est.tipo, tema: est.tema.trim(), duracion_min: duracionElegida(), notas: est.notas.trim() };
      if (s) { meta.fecha = s.fecha; meta.sesion = s.n; meta.total_sesiones = ses.length; meta.hora = s.inicio + '–' + s.fin; meta.aula = s.aula || ''; meta.grupo = s.grupo; meta.fecha_texto = fechaLarga(s.fecha); }
      est.generando = true; est.inicio = Date.now(); est.error = ''; pintar(); empezarReloj();
      funcion(Object.assign({ accion: 'generar' }, meta)).then(function (r) {
        est.clase = r.clase; est.meta = meta; est.id = null; est.guardada = false; est.modelo = r.modelo || ''; est.ajustes = [];
        est.pub = null; est.publicadaEn = null; est.publicadaGrupos = []; est.alumnoGuardado = null; est.visual = null; est.vis = null;
        est.verAjuste = false; est.ajuste = '';
        est.revision = r.revision || null;
        guardarBorrador();
        if (r.revision && (r.revision.corregidas || []).concat(r.revision.pendientes || []).length) cargarLecciones();
      }, function (e) { manejarError(e); }).then(function () {
        est.generando = false; pararReloj(); pintar();
        var res = document.getElementById('clsResultado');
        if (est.clase && res && document.documentElement.classList.contains('vista-celular')) res.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    };
    if (est.clase && !est.guardada) confirmar('La clase que tienes en pantalla no está guardada. ¿Preparar otra de todos modos?', siga);
    else siga();
  }
  // opciones.recordar: 'no' | 'materia' | 'todas'. Con 'materia' o 'todas' la corrección se guarda como regla
  // (ia_lecciones) y Gemini la recibe en todas las clases que prepare después.
  function ajustar(instruccion, opciones) {
    instruccion = String(instruccion || '').trim();
    if (!instruccion || !est.clase || est.generando) return;
    var recordar = opciones && opciones.recordar ? opciones.recordar : 'no';
    var meta = Object.assign({}, est.meta || {});
    est.generando = true; est.inicio = Date.now(); est.error = ''; pintar(); empezarReloj();
    funcion(Object.assign({ accion: 'ajustar', clase: est.clase, instruccion: instruccion, clase_id: est.id || null }, meta)).then(function (r) {
      est.clase = r.clase; est.modelo = r.modelo || est.modelo; est.guardada = false; est.ajustes = (est.ajustes || []).concat([instruccion]).slice(-20);
      est.verAjuste = false; est.ajuste = ''; est.recordar = 'no';
      est.revision = r.revision || null;
      guardarBorrador();
      if (recordar !== 'no') {
        return agregarLeccion(instruccion, recordar === 'materia' ? (meta.materia || est.materia) : null, true).then(function (ok) {
          aviso(ok ? 'Listo: cambio aplicado. Gemini lo recordará en tus próximas clases.' : 'Cambio aplicado, pero no se pudo guardar como regla.');
        });
      }
      aviso('Listo: cambio aplicado. Guárdala si te gusta.');
    }, function (e) { manejarError(e); }).then(function () { est.generando = false; pararReloj(); pintar(); });
  }

  // ------------------------------------------------------------------- lo que Gemini ya aprendió (29/dic/2026)
  // Tabla ia_lecciones: errores que la revisión automática le encontró a Gemini (origen «revision») y reglas que el
  // profesor le puso (origen «profesor»). La función ia-clases se las manda a Gemini en cada pedido.
  function cargarLecciones() {
    if (!haySesion()) return Promise.resolve();
    return rest('ia_lecciones?select=id,codigo,materia,texto,origen,veces,actualizado_en&activa=eq.true&order=origen.asc,veces.desc,actualizado_en.desc')
      .then(function (filas) { est.lecciones = Array.isArray(filas) ? filas : []; est.errorLecciones = ''; },
        function (e) { est.lecciones = null; est.errorLecciones = (e && e.message) || 'No se pudo leer.'; })
      .then(function () { pintar(); });
  }
  function agregarLeccion(texto, materia, callado) {
    texto = String(texto || '').trim();
    if (texto.length < 3) { aviso('Escribe la regla que Gemini debe recordar.'); return Promise.resolve(false); }
    return rest('ia_lecciones', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: { texto: texto.slice(0, 600), materia: materia || null, origen: 'profesor' } })
      .then(function () { if (!callado) aviso('Listo: Gemini lo recordará en tus próximas clases.'); return cargarLecciones().then(function () { return true; }); },
        function (e) { if (!callado) aviso('No se pudo guardar la regla: ' + ((e && e.message) || 'error')); return false; });
  }
  function quitarLeccion(id) {
    var l = (est.lecciones || []).find(function (x) { return String(x.id) === String(id); });
    if (!l) return;
    var corto = String(l.texto).slice(0, 90) + (String(l.texto).length > 90 ? '…' : '');
    confirmar('¿Que Gemini deje de tomar en cuenta «' + corto + '»?', function () {
      // Las de la revisión solo se apagan (si vuelve a cometer el error, se encienden solas); las tuyas se borran.
      var op = l.origen === 'revision' ? { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: { activa: false } } : { method: 'DELETE' };
      rest('ia_lecciones?id=eq.' + encodeURIComponent(l.id), op).then(function () { aviso('Listo.'); return cargarLecciones(); },
        function (e) { aviso((e && e.message) || 'No se pudo quitar.'); });
    });
  }
  function manejarError(e) {
    if (e && e.sinSesion) { est.error = e.message; return; }
    if (e && e.codigo === 'falta_clave') { est.ia.estado = 'no'; est.error = ''; return; }
    est.error = (e && e.message) || 'No se pudo preparar la clase. Vuelve a intentar.';
    if (/failed to fetch|networkerror|load failed|network request failed/i.test(est.error)) est.error = 'Se cortó la conexión con el servidor mientras Gemini preparaba la clase. Revisa tu internet y vuelve a intentar; lo que tenías en pantalla no se perdió.';
    if (/no es válida/.test(est.error)) { est.ia.estado = 'no'; est.ia.verCampo = true; }
  }
  function guardar() {
    if (!est.clase || est.guardando) return Promise.resolve(false);
    var m = est.meta || {};
    var fila = {
      materia: m.materia || est.materia, unidad: Number(m.unidad) || est.unidad, tipo: est.clase.tipo === 'practica' ? 'practica' : 'teoria',
      titulo: String(est.clase.titulo || m.tema || 'Clase').slice(0, 200), tema: m.tema || null,
      duracion_min: Math.max(10, Math.min(600, Number(est.clase.duracion_min) || Number(m.duracion_min) || 60)),
      contenido: est.clase, ajustes: est.ajustes || [], modelo: est.modelo || null,
      fecha: m.fecha || null, sesion: Number(m.sesion) || null
    };
    est.guardando = true; pintar();
    var listo = false;
    var p = est.id
      ? rest('clases_ia?id=eq.' + encodeURIComponent(est.id), { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: fila })
      : rest('clases_ia', { method: 'POST', headers: { Prefer: 'return=representation' }, body: fila });
    return p.then(function (filas) {
      var f = Array.isArray(filas) ? filas[0] : filas;
      if (f && f.id) est.id = f.id;
      est.guardada = true; listo = true; guardarBorrador();
      aviso('Clase guardada en «Mis clases».');
      return cargarLista();
    }, function (e) { aviso((e && e.message) || 'No se pudo guardar la clase.'); })
      .then(function () { est.guardando = false; pintar(); return listo; });
  }

  // ------------------------------------------------------------------------------------- versión para el alumno
  // PRISMAL MESH (29/dic/2026): el profesor publica una versión de la clase para sus alumnos. Se arma aquí SOLO con lo
  // que le sirve al alumno (de qué trata, qué va a lograr, actividad y entrega, hojas de trabajo sin respuestas, lista de
  // cotejo, preguntas para repasar y un mensaje opcional). El guion, la explicación, las soluciones, «Para ti» y
  // «Verifica» nunca se mandan. Se guarda en clases_ia.alumno y la app del alumno la lee con mis_clases().
  var RX_EVALUACION = /examen|evaluaci|diagn|quiz|respuest|clave|soluci/i;
  function claveNombre(t) { return String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').replace(/\s+/g, ' ').trim(); }
  // Quita las respuestas de una hoja: desde un renglón «Respuestas», «Clave de respuestas» o «Solución» hasta el final, y
  // las respuestas entre paréntesis («(Respuesta: b)»).
  function quitarRespuestas(texto) {
    var t = String(texto || ''), lineas = t.split('\n'), cortado = false;
    var i = lineas.findIndex(function (l) {
      return /^\s*[#*_>\-\s]*(clave de respuestas|clave|respuestas?( esperadas| correctas)?|soluci[oó]n(es)?)\s*[:.*_]*\s*$/i.test(l) || /^\s*[#*_\s]*(clave de )?respuestas?\s*:/i.test(l);
    });
    if (i >= 0) { lineas = lineas.slice(0, i); cortado = true; }
    var limpio = lineas.join('\n').replace(/\s*[(\[]\s*(respuesta( correcta)?|resp\.|correcta)\s*:?[^)\]\n]*[)\]]/gi, function () { cortado = true; return ''; });
    return { texto: limpio.trim(), cortado: cortado };
  }
  function gruposMateria() {
    var m = (est.meta && est.meta.materia) || est.materia;
    try { return typeof window.FullStatusGruposDeMateria === 'function' ? (window.FullStatusGruposDeMateria(m) || []) : []; } catch (e) { return []; }
  }
  function abrirPublicar() {
    var c = est.clase || {}, g = est.alumnoGuardado, mats = c.material || [];
    var p = { grupos: {}, actividad: true, cotejo: true, repaso: true, mat: {}, mensaje: '', publicando: false };
    if (g) {
      p.mensaje = g.mensaje || ''; p.actividad = !!g.actividad; p.cotejo = !!(g.cotejo && g.cotejo.length); p.repaso = !!(g.repaso && g.repaso.length);
      var titulos = (g.hojas || []).map(function (x) { return x.titulo; });
      mats.forEach(function (x, i) { p.mat[i] = titulos.indexOf(x.titulo || 'Hoja') >= 0; });
      (est.publicadaGrupos || []).forEach(function (n) { p.grupos[n] = true; });
    } else {
      mats.forEach(function (x, i) { p.mat[i] = !RX_EVALUACION.test(x.titulo || ''); });
    }
    if (!(est.publicadaGrupos || []).length) gruposMateria().forEach(function (x) { p.grupos[x.nombre] = true; });
    est.pub = p; pintar();
    var panel = document.getElementById('clsPub');
    if (panel) panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  function versionAlumno() {
    var c = est.clase || {}, m = est.meta || {}, p = est.pub || {};
    var hojas = (c.material || []).map(function (x, i) {
      if (!p.mat || !p.mat[i]) return null;
      var q = quitarRespuestas(x.contenido);
      return q.texto ? { titulo: x.titulo || 'Hoja', contenido: q.texto } : null;
    }).filter(Boolean);
    var act = c.actividad && (c.actividad.instrucciones || c.actividad.entregable) ? c.actividad : null;
    var v = {
      v: 1, titulo: c.titulo || '', tipo: c.tipo === 'practica' ? 'practica' : 'teoria', unidad: Number(m.unidad) || 1, duracion_min: Number(c.duracion_min) || null,
      resumen: c.resumen || '', lograras: c.objetivo || '', mensaje: String(p.mensaje || '').trim(),
      actividad: p.actividad && act ? { instrucciones: act.instrucciones || '', entregable: act.entregable || '' } : null,
      hojas: hojas,
      cotejo: p.cotejo ? (c.lista_cotejo || []).map(function (x) { return { criterio: x.criterio, puntos: Number(x.puntos) || 0 }; }) : [],
      repaso: p.repaso ? (c.preguntas_cierre || []).slice(0, 12) : []
    };
    // El material visual siempre va (es para ellos); se quita en «Material visual».
    if (tieneVisual()) v.visual = est.visual;
    return v;
  }
  // ------------------------------------------------------------------------------------- material visual
  // PRISMAL MESH (31/dic/2026): «¿Y el JSON dónde lo cargo o cómo?». El profesor pega el JSON que le dio Gemini
  // (comparador, glosario, diagrama y bornes del equipo); visual-clase.js lo revisa, lo limpia y lo dibuja. Se guarda en
  // clases_ia.visual y, si la clase ya está publicada, también en alumno.visual para que sus alumnos lo vean en ese
  // momento. La foto del equipo (bornes) va a Supabase Storage (bucket «clases-visual»: solo el admin sube).
  function FV() { return window.FullStatusVisual || null; }
  function tieneVisual() { return !!(est.visual && Array.isArray(est.visual.bloques) && est.visual.bloques.length); }
  function visNuevo(editando) { return { editando: !!editando, texto: '', r: null, guardando: false, subiendo: '' }; }
  function abrirVisual() {
    est.vis = visNuevo(!tieneVisual()); pintar();
    var panel = document.getElementById('clsVis');
    if (panel) panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  function textoVisual() { var t = document.getElementById('clsVisTxt'); if (t && est.vis) est.vis.texto = t.value; return est.vis ? est.vis.texto : ''; }
  function revisarVisual() {
    if (!est.vis || !FV()) return;
    est.vis.r = FV().leer(textoVisual()); pintar();
    var ir = raiz && raiz.querySelector('#clsVis .cls-vis-res');
    if (ir && ir.scrollIntoView) ir.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  // El material y, si la clase está publicada, la versión del alumno con el mismo material (así lo ven sin volver a publicar).
  function patchVisual(doc) {
    var cuerpo = { visual: doc };
    if (est.publicadaEn && est.alumnoGuardado) {
      var a = Object.assign({}, est.alumnoGuardado);
      if (doc) a.visual = doc; else delete a.visual;
      cuerpo.alumno = a;
    }
    return rest('clases_ia?id=eq.' + encodeURIComponent(est.id), { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: cuerpo }).then(function (filas) {
      var f = Array.isArray(filas) ? filas[0] : null;
      if (!f) throw new Error('No se encontró la clase. Ábrela otra vez desde «Mis clases».');
      est.visual = doc; if (cuerpo.alumno) est.alumnoGuardado = cuerpo.alumno;
      guardarBorrador();
      return !!cuerpo.alumno;
    });
  }
  function guardarVisual() {
    var v = est.vis;
    if (!v || v.guardando || !est.clase || !FV()) return;
    var r = FV().leer(textoVisual());
    v.r = r;
    if (!r.doc) { pintar(); return; }
    var siga = function () {
      v.guardando = true; pintar();
      patchVisual(r.doc).then(function (publicada) {
        est.vis = visNuevo(false);
        aviso(publicada ? 'Material guardado: tus alumnos ya lo ven en esta clase.' : 'Material guardado. Tus alumnos lo verán cuando publiques la clase en «Para alumnos».');
      }).catch(function (e) { v.guardando = false; aviso((e && e.message) || 'No se pudo guardar el material.'); }).then(pintar);
    };
    if (!est.id || !est.guardada) guardar().then(function (ok) { if (ok) siga(); });
    else siga();
  }
  function quitarVisual() {
    if (!est.id || !tieneVisual()) return;
    confirmar('¿Quitar el material visual de esta clase?' + (est.publicadaEn ? ' Tus alumnos dejan de verlo.' : ''), function () {
      patchVisual(null).then(function () { est.vis = null; aviso('Material quitado de la clase.'); }, function (e) { aviso((e && e.message) || 'No se pudo quitar el material.'); }).then(pintar);
    });
  }
  function bloqueVisual(id) { return tieneVisual() ? est.visual.bloques.filter(function (b) { return b.id === id; })[0] || null : null; }
  // Acomodar puntos de los bornes: cada toque mueve el punto en pantalla y se guarda solo al dejar de mover (1.2 s).
  var relojPuntos = null;
  function alMoverPunto(idBloque, numero, x, y) {
    var b = bloqueVisual(idBloque), p = b && (b.puntos || []).filter(function (k) { return k.numero === numero; })[0];
    if (!p) return;
    p.x = x; p.y = y; guardarBorrador();
    estadoPuntos('Sin guardar…');
    clearTimeout(relojPuntos);
    relojPuntos = setTimeout(function () {
      estadoPuntos('Guardando…');
      patchVisual(est.visual).then(function (pub) { estadoPuntos(pub ? 'Guardado: tus alumnos ya lo ven así.' : 'Guardado.'); },
        function (e) { estadoPuntos('No se guardó. Toca otra vez el punto para reintentar.'); aviso((e && e.message) || 'No se pudo guardar el lugar de los puntos.'); });
    }, 1200);
  }
  function estadoPuntos(t) { Array.prototype.forEach.call(raiz ? raiz.querySelectorAll('.cls-vis-estado') : [], function (e) { e.textContent = t; }); }
  // La foto se achica en el equipo (lado mayor de 1600 px, JPG) antes de subirla: pesa poco para los celulares de los alumnos.
  function reducirFoto(archivo) {
    return new Promise(function (ok, mal) {
      if (!/^image\/(jpeg|png|webp|heic|heif)$/i.test(archivo.type || '') && !/\.(jpe?g|png|webp)$/i.test(archivo.name || '')) { mal(new Error('Elige una foto (JPG o PNG).')); return; }
      var u = URL.createObjectURL(archivo), im = new Image();
      im.onload = function () {
        var k = Math.min(1, 1600 / Math.max(im.naturalWidth, im.naturalHeight)), w = Math.max(1, Math.round(im.naturalWidth * k)), h = Math.max(1, Math.round(im.naturalHeight * k));
        var c = document.createElement('canvas');
        c.width = w; c.height = h; c.getContext('2d').drawImage(im, 0, 0, w, h);
        URL.revokeObjectURL(u);
        c.toBlob(function (b) { if (b) ok({ blob: b, aspecto: w / h }); else mal(new Error('No se pudo preparar la foto.')); }, 'image/jpeg', 0.82);
      };
      im.onerror = function () { URL.revokeObjectURL(u); mal(new Error('No se pudo abrir esa foto. Prueba con otra (JPG o PNG).')); };
      im.src = u;
    });
  }
  function subirFoto(idBloque, archivo) {
    if (!est.id || !bloqueVisual(idBloque) || !est.vis || est.vis.subiendo) return;
    est.vis.subiendo = idBloque; pintar();
    reducirFoto(archivo).then(function (f) {
      var ruta = 'clases/' + est.id + '/' + idBloque.replace(/[^\w-]/g, '-') + '-' + Date.now() + '.jpg';
      return sesion().subirImagen('clases-visual', ruta, f.blob).then(function (r) {
        if (r && r.sinSesion) throw sinSesionErr();
        var doc = JSON.parse(JSON.stringify(est.visual)), b = doc.bloques.filter(function (k) { return k.id === idBloque; })[0];
        b.imagen_url = r.url; b.aspect_ratio = Math.round(f.aspecto * 1000) / 1000;
        return patchVisual(doc);
      });
    }).then(function () { aviso('Foto guardada. Ahora acomoda los puntos: elige uno y toca su lugar en la foto.'); },
      function (e) { aviso((e && e.message) || 'No se pudo subir la foto.'); })
      .then(function () { if (est.vis) est.vis.subiendo = ''; pintar(); });
  }
  function copiarFormatoVisual() {
    if (!FV()) return;
    var m = est.meta || {};
    copiar(FV().formatoGemini(m.tema || (est.clase && est.clase.titulo) || '', bonito(m.materia || est.materia)), 'Formato copiado. Pégalo en Gemini: así el JSON sale como la app lo lee.');
  }

  function publicar() {
    if (!est.clase || !est.pub || est.pub.publicando) return;
    var siga = function () {
      var todos = gruposMateria(), elegidos = todos.filter(function (g) { return est.pub.grupos[g.nombre]; }).map(function (g) { return g.nombre; });
      if (todos.length && !elegidos.length) { aviso('Elige al menos un grupo.'); return; }
      // Todos los grupos = sin filtro (también los que agregues después).
      var grupos = elegidos.length === todos.length ? [] : elegidos;
      var m = (est.meta && est.meta.materia) || est.materia;
      var materias = [claveNombre(m)].concat(todos.map(function (g) { return claveNombre(g.materia); })).filter(function (x, i, a) { return x && a.indexOf(x) === i; });
      var cuerpo = { alumno: versionAlumno(), alumno_grupos: grupos, alumno_materias: materias, alumno_publicada_en: new Date().toISOString() };
      var antes = !!est.publicadaEn;
      est.pub.publicando = true; pintar();
      rest('clases_ia?id=eq.' + encodeURIComponent(est.id), { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: cuerpo }).then(function (filas) {
        var f = Array.isArray(filas) ? filas[0] : null;
        if (!f) throw new Error('No se encontró la clase para publicarla.');
        est.publicadaEn = f.alumno_publicada_en || cuerpo.alumno_publicada_en; est.publicadaGrupos = grupos; est.alumnoGuardado = cuerpo.alumno;
        est.pub = null; guardarBorrador();
        aviso((antes ? 'Publicación actualizada' : 'Publicada') + (grupos.length ? ' para ' + grupos.join(', ') : ' para tus alumnos de la materia') + '.');
        return cargarLista();
      }).catch(function (e) { aviso((e && e.message) || 'No se pudo publicar.'); if (est.pub) est.pub.publicando = false; }).then(pintar);
    };
    if (!est.id || !est.guardada) guardar().then(function (ok) { if (ok) siga(); });
    else siga();
  }
  function despublicar() {
    if (!est.id || !est.publicadaEn) return;
    confirmar('¿Dejar de mostrar «' + ((est.clase && est.clase.titulo) || 'esta clase') + '» a tus alumnos? La clase sigue en tu biblioteca.', function () {
      rest('clases_ia?id=eq.' + encodeURIComponent(est.id), { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: { alumno_publicada_en: null } }).then(function () {
        est.publicadaEn = null; est.pub = null; guardarBorrador(); aviso('Ya no la ven tus alumnos.');
        return cargarLista();
      }, function (e) { aviso((e && e.message) || 'No se pudo quitar la publicación.'); }).then(pintar);
    });
  }
  function abrir(id) {
    var siga = function () {
      rest('clases_ia?id=eq.' + encodeURIComponent(id) + '&select=*').then(function (filas) {
        var f = Array.isArray(filas) ? filas[0] : null;
        if (!f) { aviso('Esa clase ya no existe.'); return cargarLista(); }
        est.clase = f.contenido; est.id = f.id; est.guardada = true; est.modelo = f.modelo || ''; est.ajustes = Array.isArray(f.ajustes) ? f.ajustes : [];
        est.meta = { materia: f.materia, unidad: f.unidad, unidad_titulo: (unidadDe(f.materia, f.unidad) || {}).titulo || '', tipo: f.tipo, tema: f.tema || f.titulo, duracion_min: f.duracion_min, notas: '' };
        if (f.fecha) { est.meta.fecha = String(f.fecha).slice(0, 10); est.meta.sesion = f.sesion || null; est.meta.fecha_texto = fechaLarga(est.meta.fecha); }
        est.verAjuste = false; est.error = ''; est.revision = null;
        est.pub = null; est.publicadaEn = f.alumno_publicada_en || null; est.publicadaGrupos = Array.isArray(f.alumno_grupos) ? f.alumno_grupos : []; est.alumnoGuardado = f.alumno || null;
        est.visual = f.visual && typeof f.visual === 'object' ? f.visual : null; est.vis = null;
        guardarBorrador(); pintar();
        var res = document.getElementById('clsResultado');
        if (res && document.documentElement.classList.contains('vista-celular')) res.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, function (e) { aviso((e && e.message) || 'No se pudo abrir la clase.'); });
    };
    if (est.clase && !est.guardada && String(est.id) !== String(id)) confirmar('La clase que tienes en pantalla no está guardada. ¿Abrir otra de todos modos?', siga);
    else siga();
  }
  function unidadDe(materia, n) {
    var p = programas().find(function (x) { return clave(x.materia) === clave(materia); });
    return p && p.unidades ? p.unidades[n - 1] : null;
  }
  function eliminar() {
    if (!est.id) return;
    var titulo = (est.clase && est.clase.titulo) || 'esta clase';
    confirmar('¿Eliminar «' + titulo + '» de tus clases? No se puede deshacer.', function () {
      rest('clases_ia?id=eq.' + encodeURIComponent(est.id), { method: 'DELETE' }).then(function () {
        est.clase = null; est.id = null; est.guardada = false; est.meta = null; est.ajustes = []; est.revision = null;
        est.pub = null; est.publicadaEn = null; est.publicadaGrupos = []; est.alumnoGuardado = null; est.visual = null; est.vis = null;
        guardarBorrador(); aviso('Clase eliminada.');
        return cargarLista();
      }, function (e) { aviso((e && e.message) || 'No se pudo eliminar.'); }).then(pintar);
    }, { seguro: true });
  }
  function nueva() {
    var siga = function () { est.clase = null; est.id = null; est.guardada = false; est.meta = null; est.ajustes = []; est.error = ''; est.pub = null; est.publicadaEn = null; est.publicadaGrupos = []; est.alumnoGuardado = null; est.revision = null; est.visual = null; est.vis = null; guardarBorrador(); pintar(); var t = document.getElementById('clsTema'); if (t) t.focus(); };
    if (est.clase && !est.guardada) confirmar('La clase en pantalla no está guardada. ¿Empezar otra?', siga);
    else siga();
  }
  function guardarClaveIA() {
    var input = document.getElementById('clsClave');
    var valor = input ? input.value.trim() : '';
    if (!valor) { est.ia.error = 'Pega la clave que copiaste de Google AI Studio.'; pintar(); return; }
    est.ia.guardando = true; est.ia.error = ''; pintar();
    rpc('ia_clave_gemini_guardar', { p_clave: valor }).then(function () {
      est.ia.verCampo = false; est.ia.sinRpc = false;
      aviso('Gemini conectado.');
      return revisarIA();
    }, function (e) {
      var m = (e && e.message) || '';
      if (/ia_clave_gemini_guardar|function|schema cache|404/i.test(m)) { est.ia.sinRpc = true; est.ia.error = ''; }
      else est.ia.error = m || 'No se pudo guardar la clave.';
    }).then(function () { est.ia.guardando = false; pintar(); });
  }

  function empezarReloj() {
    pararReloj();
    reloj = setInterval(function () {
      var el = document.getElementById('clsSeg');
      if (!el) return;
      el.textContent = Math.round((Date.now() - est.inicio) / 1000) + ' s';
    }, 1000);
  }
  function pararReloj() { if (reloj) { clearInterval(reloj); reloj = null; } }

  // ------------------------------------------------------------------------------------------------- texto para copiar
  function textoPlano(c, m) {
    var L = [];
    function lista(t, arr) { if (arr && arr.length) { L.push('', t.toUpperCase()); arr.forEach(function (x) { L.push('- ' + x); }); } }
    L.push(c.titulo || '');
    L.push((c.tipo === 'practica' ? 'Práctica' : 'Teoría') + ' · ' + (m && m.materia ? bonito(m.materia) + ' · ' : '') + 'Unidad ' + ((m && m.unidad) || '') + ' · ' + duracionTxt(c.duracion_min));
    if (c.objetivo) L.push('', 'Objetivo: ' + c.objetivo);
    if (c.resumen) L.push(c.resumen);
    lista('Verifica antes de la clase', c.verificar);
    lista('Antes de la clase: prepara', c.preparacion);
    lista('Lleva', c.materiales);
    if (c.momentos && c.momentos.length) {
      L.push('', 'CÓMO VA LA CLASE');
      var ini = 0;
      c.momentos.forEach(function (x) {
        var fin = ini + (Number(x.minutos) || 0);
        L.push('', ini + '–' + fin + ' min · ' + x.nombre + (x.proposito ? ' — ' + x.proposito : ''));
        ini = fin;
        var pasos = Array.isArray(x.pasos) ? x.pasos : [];
        if (pasos.length) pasos.forEach(function (p, i) {
          L.push('  ' + (i + 1) + '. ' + (p.hacer || ''));
          if (p.decir) L.push('     Di: «' + p.decir + '»');
          if (p.pizarron) L.push('     Pizarrón:\n' + String(p.pizarron).split('\n').map(function (r) { return '       ' + r; }).join('\n'));
          if (p.preguntar) L.push('     Pregunta: ' + p.preguntar + (p.respuesta ? '  (Esperas: ' + p.respuesta + ')' : ''));
        });
        else if (x.docente) L.push('  Tú: ' + x.docente);
        if (x.alumnos) L.push('  Alumnos: ' + x.alumnos);
        if (x.revisa) L.push('  Antes de seguir: ' + x.revisa);
        if (x.transicion) L.push('  Para pasar: «' + x.transicion + '»');
      });
    }
    lista('Seguridad', c.seguridad);
    if (c.explicacion && c.explicacion.length) { L.push('', 'LO QUE DEBES DOMINAR'); c.explicacion.forEach(function (x) { L.push('', x.subtitulo, x.texto); }); }
    lista('Ejemplos', c.ejemplos);
    if (c.tabla_es && c.tabla_es.length) { L.push('', 'TABLA DE E/S'); c.tabla_es.forEach(function (x) { L.push('- ' + x.direccion + ' | ' + x.tipo + ' | ' + x.dispositivo); }); }
    if (c.pasos && c.pasos.length) { L.push('', 'PASOS PARA LOS ALUMNOS'); c.pasos.forEach(function (x, i) { L.push((i + 1) + '. ' + x.titulo + ': ' + x.detalle); }); }
    if (c.solucion && c.solucion.length) { L.push('', 'SOLUCIÓN'); c.solucion.forEach(function (x) { L.push('', x.lenguaje, x.texto); }); }
    lista('Pase a hardware (revisar en el simulador)', c.pase_hardware);
    lista('Errores comunes', c.errores_comunes);
    if (c.actividad && (c.actividad.instrucciones || c.actividad.entregable)) { L.push('', 'ACTIVIDAD', c.actividad.instrucciones || ''); if (c.actividad.entregable) L.push('Entregable: ' + c.actividad.entregable); }
    if (c.material && c.material.length) { c.material.forEach(function (x) { L.push('', (x.titulo || 'Material').toUpperCase(), x.contenido || ''); }); }
    if (c.lista_cotejo && c.lista_cotejo.length) { L.push('', 'LISTA DE COTEJO'); c.lista_cotejo.forEach(function (x) { L.push('- ' + x.criterio + ' (' + x.puntos + ' pts)'); }); }
    lista('Preguntas de cierre', c.preguntas_cierre);
    if (c.dudas_alumnos && c.dudas_alumnos.length) { L.push('', 'DUDAS QUE SUELEN TENER'); c.dudas_alumnos.forEach(function (x) { L.push('- ' + x.pregunta, '  ' + x.respuesta); }); }
    lista('Para ti', c.tips_docente);
    return L.join('\n');
  }
  function copiar(texto, msg) {
    if (!texto) return;
    var hecho = function () { aviso(msg || 'Copiado. Pégalo en Word, Docs o donde lo necesites.'); };
    var respaldo = function () {
      var ta = document.createElement('textarea'); ta.value = texto; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      var ok = false; try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
      document.body.removeChild(ta);
      if (ok) hecho(); else aviso('No se pudo copiar en este equipo.');
    };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(texto).then(hecho, respaldo); else respaldo();
  }

  // ------------------------------------------------------------------------------------------------- dibujo
  var ICONO = {
    chispa: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l1.9 5.8L20 10l-6.1 1.2L12 17l-1.9-5.8L4 10l6.1-1.2z"/><path d="M19 17v4M17 19h4"/></svg>',
    alerta: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4M12 17h.01"/></svg>',
    escudo: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>',
    foco: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 18h6M10 22h4"/><path d="M12 2a7 7 0 0 0-4 12.7c.6.5 1 1.2 1 2V17h6v-.3c0-.8.4-1.5 1-2A7 7 0 0 0 12 2z"/></svg>',
    palomita: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>'
  };

  function chipTipo(tipo) { return tipo === 'practica' ? '<span class="cls-tipo t-practica">Práctica</span>' : '<span class="cls-tipo t-teoria">Teoría</span>'; }
  function ul(arr, clase) { return '<ul' + (clase ? ' class="' + clase + '"' : '') + '>' + arr.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>'; }
  function seccion(titulo, cuerpo, clase, icono) {
    return '<section class="cls-sec' + (clase ? ' ' + clase : '') + '"><h3>' + (icono || '') + esc(titulo) + '</h3>' + cuerpo + '</section>';
  }

  function htmlSesion() {
    if (!listo()) return '<div class="card"><p class="cls-error">Falta cargar supabase-asistencias.js antes que supabase-clases.js (revisa index.html).</p></div>';
    return '<div class="card cls-sesion"><h2>Prepara tus clases con Gemini</h2>' +
      '<p>Inicia sesión con tu cuenta de administrador (la misma de «☁ Alumnos») para generar y guardar clases.</p>' +
      '<div class="row"><button class="btn" data-acc="sesion">Iniciar sesión</button><button class="btn secondary" data-acc="refrescar">Ya inicié sesión</button></div></div>';
  }

  function htmlClaveIA() {
    var ia = est.ia;
    var h = '<div class="cls-clave">' +
      '<h3>Conecta Gemini (gratis)</h3>' +
      '<ol><li>Entra a <a href="https://aistudio.google.com/" target="_blank" rel="noopener">aistudio.google.com</a> con tu cuenta de Google.</li>' +
      '<li>Toca «Get API key» y después «Create API key». Copia la clave.</li>' +
      '<li>Pégala aquí:</li></ol>' +
      '<div class="cls-clave-fila"><input type="password" id="clsClave" placeholder="Pega tu clave de Gemini" autocomplete="off" spellcheck="false">' +
      '<button class="btn" data-acc="guardarClave"' + (ia.guardando ? ' disabled' : '') + '>' + (ia.guardando ? 'Guardando…' : 'Guardar') + '</button></div>' +
      (ia.error ? '<p class="cls-error">' + esc(ia.error) + '</p>' : '') +
      (ia.sinRpc ? '<p class="cls-error">Todavía no se puede guardar desde aquí. Por ahora guárdala en Supabase → Edge Functions → Secrets con el nombre GEMINI_API_KEY.</p>' : '') +
      '<p class="cls-nota">Queda guardada en tu Supabase y sirve en Windows y en el celular. No la pegues en ningún chat.</p>';
    if (ia.estado === 'si') h += '<button class="link-sutil cls-link" data-acc="cancelarClave">Cancelar</button>';
    return h + '</div>';
  }

  function htmlFormulario() {
    var ps = programas();
    var opMat = (est.materia ? '' : '<option value="">Elige la materia</option>') + ps.map(function (p) {
      return '<option value="' + esc(p.materia) + '"' + (clave(p.materia) === clave(est.materia) ? ' selected' : '') + '>' + esc(bonito(p.materia)) + '</option>';
    }).join('');
    var opUni = unidadesActuales().map(function (u, i) {
      var n = i + 1;
      return '<option value="' + n + '"' + (n === est.unidad ? ' selected' : '') + '>' + esc(u.nombre || ('Unidad ' + n)) + (u.titulo ? ' · ' + esc(u.titulo) : '') + '</option>';
    }).join('');
    var sug = sugerencias();
    var h = '<div class="card cls-form"><h2>Preparar una clase</h2>';
    h += '<div class="cls-seg" role="group" aria-label="Tipo de clase">' +
      '<button type="button" data-tipo="teoria" aria-pressed="' + (est.tipo === 'teoria') + '"' + (est.tipo === 'teoria' ? ' class="act"' : '') + '>Teoría</button>' +
      '<button type="button" data-tipo="practica" aria-pressed="' + (est.tipo === 'practica') + '"' + (est.tipo === 'practica' ? ' class="act"' : '') + '>Práctica</button></div>';
    h += '<div class="field"><label for="clsMateria">Materia</label><select id="clsMateria">' + opMat + '</select></div>';
    h += '<div class="field"><label for="clsUnidad">Unidad</label><select id="clsUnidad">' + opUni + '</select></div>';
    h += htmlSesionHorario();
    h += '<div class="field"><label for="clsTema">Tema</label><input type="text" id="clsTema" maxlength="300" value="' + esc(est.tema) + '" placeholder="' + (est.tipo === 'practica' ? 'Ej. P1 Arranque-paro con autoretención' : 'Ej. Ciclo de scan del PLC') + '"></div>';
    if (sug.length) {
      // Se ven 4; las demás con «+ N más» (en el celular 12 sugerencias empujaban el botón hasta abajo).
      var elegida = sug.findIndex(function (s) { return clave(s.t) === clave(est.tema); });
      var verTodas = est.verTodas || elegida >= 4 || sug.length <= 5;
      h += '<div class="cls-sug" aria-label="' + (planUnidad() ? 'Plan de sesiones de la unidad' : 'Sugerencias del plan de la unidad') + '">' + sug.map(function (s, i) {
        if (!verTodas && i >= 4) return '';
        return '<button type="button" class="cls-sug-b' + (i === elegida ? ' act' : '') + '" data-sug="' + i + '">' + (s.n ? '<span class="cls-sug-n">' + s.n + '</span> ' : '') + esc(s.t) + '</button>';
      }).join('') + (verTodas ? '' : '<button type="button" class="cls-sug-mas" data-acc="verTodas">+ ' + (sug.length - 4) + ' más</button>') + '</div>';
    }
    var sElegida = sesionElegida(), horOk = estadoHorario().motivo === 'ok' && !!sElegida;
    if (horOk) {
      h += '<p class="cls-dur-hor"><span class="cls-etq">Duración</span><b>' + esc(duracionTxt(sElegida.minutos)) + '</b> según tu horario</p>';
    }
    if (est.verNotas || est.notas) {
      h += '<div class="field"><label for="clsNotas">Indicaciones para Gemini (opcional)</label><textarea id="clsNotas" rows="3" maxlength="1500" placeholder="Ej. Mis alumnos ya vieron el arranque-paro; incluye un reto extra para los que terminen antes.">' + esc(est.notas) + '</textarea></div>';
    } else {
      h += '<button type="button" class="link-sutil cls-link" data-acc="notas">+ Agregar indicaciones para Gemini</button>';
    }
    if (est.ia.estado === 'no' || est.ia.verCampo) {
      h += htmlClaveIA();
    } else {
      h += '<button class="btn cls-generar' + (horOk ? '' : ' sin-horario') + '" id="clsGenerar" data-acc="generar"' + (est.generando || !horOk ? ' disabled' : '') + '>' + ICONO.chispa +
        (est.generando ? '<span>Preparando… <span id="clsSeg">' + Math.round((Date.now() - est.inicio) / 1000) + ' s</span></span>' : '<span>Generar con Gemini</span>') + '</button>';
      if (est.error && !est.clase) h += '<p class="cls-error">' + esc(est.error) + '</p>';
      h += '<p class="cls-nota">A Gemini solo se envía el tema. Nunca datos de alumnos.' +
        (est.ia.estado === 'si' && est.ia.origen === 'app' ? ' <button class="link-sutil cls-link" data-acc="cambiarClave">Cambiar clave</button>' : '') + '</p>';
    }
    return h + '</div>';
  }

  function htmlSesionHorario() {
    var h = hor(), eh = estadoHorario();
    var grupos = gruposHorario(), u = unidadesActuales()[est.unidad - 1] || {};
    if (eh.motivo !== 'ok' && eh.motivo !== 'sin_sesiones' && eh.motivo !== 'sin_fechas') return htmlFaltaHorario(eh);
    var out = '';
    if (grupos.length > 1) {
      out += '<div class="field"><label for="clsGrupoH">Grupo</label><select id="clsGrupoH">' + grupos.map(function (g) {
        return '<option value="' + esc(g) + '"' + (g === grupoHorario() ? ' selected' : '') + '>' + esc(g) + '</option>';
      }).join('') + '</select></div>';
    }
    var ses = sesionesUnidad();
    if (!ses.length) return out + htmlFaltaHorario(eh);
    var elegida = sesionElegida(), total = ses.reduce(function (t, s) { return t + s.minutos; }, 0);
    var preparadas = ses.filter(function (s) { return claseEnFecha(s.fecha); }).length;
    out += '<div class="field"><label for="clsSesion">Sesión</label><select id="clsSesion">' + ses.map(function (s) {
      var ya = claseEnFecha(s.fecha);
      return '<option value="' + esc(s.clave) + '"' + (elegida && elegida.clave === s.clave ? ' selected' : '') + '>Clase ' + s.n + ' · ' + esc(fechaC(s.fecha)) + ' · ' + esc(h.horaBonita(s.inicio)) + '–' + esc(h.horaBonita(s.fin)) + ' (' + esc(duracionTxt(s.minutos)) + ')' + (ya ? ' · ya preparada' : '') + '</option>';
    }).join('') + '</select></div>';
    out += '<p class="cls-nota cls-ses-res">' + esc(u.nombre || ('Unidad ' + est.unidad)) + ': ' + ses.length + (ses.length === 1 ? ' clase' : ' clases') + ' en tu horario (' + esc(duracionTxt(total)) + '), del ' + esc(fechaC(ses[0].fecha)) + ' al ' + esc(fechaC(ses[ses.length - 1].fecha)) + '.' + (elegida && elegida.aula ? ' Lugar: ' + esc(elegida.aula) + '.' : '') +
      (preparadas ? ' Preparadas: ' + preparadas + ' de ' + ses.length + '.' : '') +
      (preparadas === ses.length ? ' Ya están todas: si generas otra, queda como otra versión de la clase que elijas.' : '') + '</p>';
    var pe = planDeSesion(elegida);
    if (pe) out += '<p class="cls-plan"><span>Plan · Clase ' + elegida.n + '</span> ' + esc(pe.t) + '</p>';
    // 30/dic/2026: sin el calendario escolar, las vacaciones y festivos cuentan como sesiones.
    if (h && h.calendarioCargado && !h.calendarioCargado()) out += '<p class="cls-hor-cal">Todavía no cargas el calendario escolar: si hay vacaciones o festivos en esta unidad, aquí cuentan como clases. <button type="button" class="link-sutil" data-acc="irHorario">Cargar calendario</button></p>';
    return out;
  }
  // Lo que falta para preparar clases con el horario, con el botón que lleva a resolverlo.
  function htmlFaltaHorario(eh) {
    if (eh.motivo === 'cargando') return '<div class="cls-hor-falta cargando" role="status"><p>' + esc(eh.texto) + '</p></div>';
    var boton = eh.motivo === 'error' ? '<button type="button" class="btn secondary" data-acc="reintentarHorario">Reintentar</button>'
      : '<button type="button" class="btn secondary" data-acc="irHorario">' + (eh.motivo === 'sin_fechas' ? 'Ir a Grupos' : 'Ir a Mi horario') + '</button>';
    return '<div class="cls-hor-falta" role="status"><b>' + (eh.motivo === 'sin_horario' ? 'Primero guarda tu horario' : eh.motivo === 'error' ? 'Falta tu horario' : 'Esta clase no está en tu horario') + '</b><p>' + esc(eh.texto) + '</p>' + boton + '</div>';
  }
  function irAMiHorario() {
    var t = document.getElementById('tabBtnGrupos');
    if (t) t.click();
    setTimeout(function () { var c = document.getElementById('cardHorario'); if (c && c.scrollIntoView) c.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 150);
  }

  function htmlMias() {
    var h = '<div class="card cls-mias"><h2>Mis clases' + (est.lista && est.lista.length ? ' <span class="cls-cuenta">' + est.lista.length + '</span>' : '') + '</h2>';
    if (est.cargandoLista && !est.lista) return h + '<p class="cls-nota">Cargando…</p></div>';
    if (est.errorLista) return h + '<p class="cls-error">' + esc(est.errorLista) + '</p><button class="btn secondary" data-acc="recargar">Reintentar</button></div>';
    if (!est.lista || !est.lista.length) return h + '<p class="cls-vacio">Las clases que guardes aparecen aquí, en Windows y en el celular.</p></div>';
    var grupos = {}, orden = [];
    est.lista.forEach(function (f) {
      var k = clave(f.materia) + '|' + f.unidad;
      if (!grupos[k]) { grupos[k] = { materia: f.materia, unidad: f.unidad, filas: [] }; orden.push(k); }
      grupos[k].filas.push(f);
    });
    orden.forEach(function (k) {
      var g = grupos[k], u = unidadDe(g.materia, g.unidad);
      h += '<h3 class="cls-grupo">' + esc(bonito(g.materia)) + ' · Unidad ' + esc(g.unidad) + (u && u.titulo ? '<span>' + esc(u.titulo) + '</span>' : '') + '</h3>';
      h += '<div class="cls-items">' + g.filas.map(function (f) {
        var act = est.id && String(est.id) === String(f.id);
        return '<button type="button" class="cls-item' + (act ? ' act' : '') + '" data-abrir="' + esc(f.id) + '">' + chipTipo(f.tipo) +
          '<span class="cls-it-tit">' + esc(f.titulo) + (f.alumno_publicada_en ? '<span class="cls-it-pub">Publicada</span>' : '') + '</span>' +
          '<span class="cls-it-dur">' + (f.fecha ? '<span class="cls-it-fecha">' + (f.sesion ? 'Clase ' + esc(f.sesion) + ' · ' : '') + esc(fechaC(String(f.fecha).slice(0, 10))) + '</span>' : '') + esc(duracionTxt(f.duracion_min)) + '</span></button>';
      }).join('') + '</div>';
    });
    return h + '</div>';
  }

  // Resultado de la revisión automática del servidor (reglas estrictas + segunda vuelta de Gemini).
  function htmlRevision(r) {
    var corr = r.corregidas || [], pend = r.pendientes || [], h = '';
    if (pend.length) {
      h += '<div class="cls-rev cls-rev-pend"><b>Revisión automática: esto no quedó bien</b><ul>' + pend.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') +
        '</ul><p>Pídeselo en «Ajustar» o vuelve a generarla. Ya quedó anotado para que Gemini no lo repita.</p></div>';
    }
    if (corr.length) {
      h += '<details class="cls-rev cls-rev-ok"><summary>' + ICONO.palomita + '<span>Revisión automática: Gemini corrigió ' + corr.length + (corr.length === 1 ? ' error' : ' errores') + ' antes de entregártela</span></summary><ul>' +
        corr.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul></details>';
    } else if (!pend.length) {
      h += '<p class="cls-rev-limpia">' + ICONO.palomita + '<span>Pasó la revisión automática sin errores.</span></p>';
    }
    var datos = [];
    if (r.lecciones) datos.push('tomó en cuenta ' + r.lecciones + (r.lecciones === 1 ? ' lección' : ' lecciones'));
    if (r.hilo) datos.push('siguió el hilo de ' + r.hilo + (r.hilo === 1 ? ' clase que ya guardaste' : ' clases que ya guardaste'));
    if (datos.length) h += '<p class="cls-nota cls-rev-datos">Gemini ' + datos.join(' y ') + '.</p>';
    return h;
  }
  function htmlLecciones() {
    var n = est.lecciones ? est.lecciones.length : 0;
    var h = '<div class="card cls-lec"><h2>Lo que Gemini ya aprendió' + (n ? ' <span class="cls-cuenta">' + n + '</span>' : '') + '</h2>';
    if (est.errorLecciones) return h + '<p class="cls-nota">La memoria de Gemini todavía no está lista en Supabase.</p></div>';
    if (!est.lecciones) return h + '<p class="cls-nota">Cargando…</p></div>';
    h += '<p class="cls-nota cls-lec-intro">Se lo recuerda en cada clase que prepara: los errores que la revisión le encontró y las reglas que tú le pongas.</p>';
    var visibles = est.verLecciones ? est.lecciones : est.lecciones.slice(0, 5);
    if (n) {
      h += '<ul class="cls-lec-lista">' + visibles.map(function (l) {
        var et = l.origen === 'profesor' ? '<span class="cls-lec-tag t-prof">Tu regla</span>'
          : '<span class="cls-lec-tag t-rev">Error que cometió' + (Number(l.veces) > 1 ? ' ' + l.veces + ' veces' : '') + '</span>';
        var mat = '<span class="cls-lec-mat">' + (l.materia ? esc(bonito(l.materia)) : 'Todas las materias') + '</span>';
        return '<li>' + et + '<p>' + esc(l.texto) + '</p><div class="cls-lec-pie">' + mat + '<button type="button" class="link-sutil cls-link cls-lec-quitar" data-quitar-leccion="' + esc(l.id) + '">Quitar</button></div></li>';
      }).join('') + '</ul>';
      if (n > 5 && !est.verLecciones) h += '<button type="button" class="cls-sug-mas" data-acc="verLecciones">Ver las ' + n + '</button>';
    } else {
      h += '<p class="cls-vacio">Todavía no hay lecciones. Cuando la revisión le encuentre un error, aparece aquí.</p>';
    }
    h += '<div class="field cls-lec-nueva"><label for="clsLeccion">Agregar una regla</label><textarea id="clsLeccion" rows="2" maxlength="600" placeholder="Ej. Usa ejemplos de plantas reales de Puebla.">' + esc(est.nuevaLeccion) + '</textarea>' +
      '<div class="cls-lec-fila"><select id="clsLeccionAlcance" aria-label="Para qué materias">' +
      '<option value="materia"' + (est.nuevaAlcance === 'materia' ? ' selected' : '') + '>Solo ' + esc(bonito(est.materia) || 'esta materia') + '</option>' +
      '<option value="todas"' + (est.nuevaAlcance === 'todas' ? ' selected' : '') + '>Todas mis materias</option></select>' +
      '<button type="button" class="btn secondary" data-acc="agregarLeccion">Agregar</button></div></div>';
    return h + '</div>';
  }

  // Vista previa de lo que verá el alumno (la app del alumno la dibuja con su propio diseño).
  function htmlVistaAlumno(v) {
    var h = '<div class="cls-alu"><p class="cls-alu-uni">Unidad ' + esc(v.unidad) + ' · ' + (v.tipo === 'practica' ? 'Práctica' : 'Teoría') + '</p><h4>' + esc(v.titulo) + '</h4>';
    if (v.mensaje) h += '<p class="cls-alu-msg"><b>Mensaje del profe:</b> ' + esc(v.mensaje) + '</p>';
    if (v.lograras) h += '<p class="cls-alu-et">Lo que vas a lograr</p><p>' + esc(v.lograras) + '</p>';
    if (v.resumen) h += '<p class="cls-alu-et">De qué trata</p><p>' + esc(v.resumen) + '</p>';
    if (v.actividad) h += '<p class="cls-alu-et">Actividad</p>' + parrafos(v.actividad.instrucciones) + (v.actividad.entregable ? '<p><b>Entregas:</b> ' + esc(v.actividad.entregable) + '</p>' : '');
    (v.hojas || []).forEach(function (x) { h += '<p class="cls-alu-et">' + esc(x.titulo) + '</p><div class="cls-mat-txt">' + esc(x.contenido) + '</div>'; });
    if (v.cotejo && v.cotejo.length) h += '<p class="cls-alu-et">Cómo te van a evaluar</p>' + ul(v.cotejo.map(function (x) { return x.criterio + ' · ' + x.puntos + ' pts'; }));
    if (v.repaso && v.repaso.length) h += '<p class="cls-alu-et">Para repasar</p>' + ul(v.repaso);
    if (v.visual) h += '<p class="cls-alu-et">Material visual</p><div class="cls-vis-prev" data-vis-prev="publicar"></div>';
    return h + '</div>';
  }
  function htmlPublicar() {
    var c = est.clase || {}, p = est.pub, grupos = gruposMateria(), mats = c.material || [];
    var marca = function (clave, texto) { return '<label><input type="checkbox" data-pub-inc="' + clave + '"' + (p[clave] ? ' checked' : '') + '><span class="cls-pub-txt">' + texto + '</span></label>'; };
    var h = '<div class="cls-pub" id="clsPub"><h3>Versión para tus alumnos</h3>' +
      '<p class="cls-nota">Solo ven lo que marques. Tu guion, la explicación, las soluciones, las respuestas y «Para ti» nunca salen de aquí.</p>';
    h += '<p class="cls-etq">Quién la ve</p>';
    if (grupos.length) h += '<div class="cls-pub-op">' + grupos.map(function (g) {
      return '<label><input type="checkbox" data-pub-grupo="' + esc(g.nombre) + '"' + (p.grupos[g.nombre] ? ' checked' : '') + '><span class="cls-pub-txt">' + esc(g.nombre) + '</span></label>'; }).join('') + '</div>';
    else h += '<p class="cls-nota">Aún no tienes grupos de esta materia: la verán todos los alumnos que la lleven.</p>';
    h += '<p class="cls-etq">Qué incluye</p><div class="cls-pub-op cls-pub-col"><label class="fijo"><input type="checkbox" checked disabled><span class="cls-pub-txt">De qué trata y qué van a lograr</span></label>';
    if (c.actividad && (c.actividad.instrucciones || c.actividad.entregable)) h += marca('actividad', 'Actividad y qué entregan');
    mats.forEach(function (x, i) {
      var q = quitarRespuestas(x.contenido);
      h += '<label><input type="checkbox" data-pub-mat="' + i + '"' + (p.mat[i] ? ' checked' : '') + '><span class="cls-pub-txt"><span>' + esc(x.titulo || 'Hoja') + '</span>' +
        (RX_EVALUACION.test(x.titulo || '') ? '<span class="cls-pub-ojo">Es evaluación: verían las preguntas</span>' : '') +
        (q.cortado ? '<span class="cls-pub-sin">Se quitan las respuestas</span>' : '') + '</span></label>';
    });
    if ((c.lista_cotejo || []).length) h += marca('cotejo', 'Lista de cotejo (cómo los vas a evaluar)');
    if ((c.preguntas_cierre || []).length) h += marca('repaso', 'Preguntas para repasar');
    if (tieneVisual()) h += '<label class="fijo"><input type="checkbox" checked disabled><span class="cls-pub-txt"><span>Material visual</span><span class="cls-pub-sin">' + esc(FV() ? FV().resumen(est.visual) : '') + '</span></span></label>';
    h += '</div><div class="field"><label for="clsPubMsg">Mensaje para el grupo (opcional)</label><textarea id="clsPubMsg" rows="2" maxlength="500" placeholder="Ej. Traigan su laptop con LOGO!Soft instalado.">' + esc(p.mensaje) + '</textarea></div>';
    h += '<p class="cls-etq">Así la van a ver</p>' + htmlVistaAlumno(versionAlumno());
    h += '<div class="cls-pub-bot"><button class="btn cls-guardar" data-acc="publicar"' + (p.publicando ? ' disabled' : '') + '>' +
      (p.publicando ? 'Publicando…' : (est.publicadaEn ? 'Actualizar publicación' : (est.id && est.guardada ? 'Publicar' : 'Guardar y publicar'))) + '</button>' +
      (est.publicadaEn ? '<button class="btn secondary" data-acc="despublicar">Dejar de publicar</button>' : '') +
      '<button class="btn secondary" data-acc="cerrarPub">Cerrar</button></div></div>';
    return h;
  }

  // Panel «Material visual»: pegar el JSON de Gemini, revisarlo, verlo como el alumno y guardarlo; ya guardado, la foto
  // del equipo y el acomodo de los puntos de los bornes.
  function htmlVisual() {
    var v = est.vis, h = '<div class="cls-vis" id="clsVis"><h3>Material visual para tus alumnos</h3>';
    if (!FV()) return h + '<p class="cls-error">Falta cargar visual-clase.js. Actualiza FullStatus.</p><div class="cls-pub-bot"><button class="btn secondary" data-acc="visCerrar">Cerrar</button></div></div>';
    if (tieneVisual() && !v.editando) {
      h += '<p class="cls-nota">' + esc(FV().resumen(est.visual)) + '. ' + (est.publicadaEn ? 'Tus alumnos ya lo ven en esta clase.' : 'Tus alumnos lo verán cuando publiques la clase en «Para alumnos».') + '</p>';
      est.visual.bloques.filter(function (b) { return b.tipo === 'hotspot_hardware'; }).forEach(function (b) {
        var sube = v.subiendo === b.id;
        h += '<div class="cls-vis-foto"><div><b>' + esc(b.titulo) + '</b><span>' + (b.imagen_url ? 'Elige un punto y toca su lugar en la foto. Se guarda solo.' : 'Falta la foto del equipo. Mientras, tus alumnos ven la lista de puntos.') + '</span>' +
          (b.imagen_url ? '<span class="cls-vis-estado" aria-live="polite"></span>' : '') + '</div>' +
          '<label class="btn hor-subir' + (b.imagen_url ? ' hor-subir-sec' : '') + (sube ? ' deshabilitado' : '') + '"><span>' + (sube ? 'Subiendo foto…' : (b.imagen_url ? 'Cambiar foto' : 'Subir foto del equipo')) + '</span>' +
          '<input type="file" accept="image/*" data-vis-foto="' + esc(b.id) + '"' + (sube ? ' disabled' : '') + '></label></div>';
      });
      h += '<p class="cls-etq">Así lo van a ver</p><div class="cls-vis-prev" data-vis-prev="guardado"></div>';
      h += '<div class="cls-pub-bot"><button class="btn secondary" data-acc="visCambiar">Cambiar JSON</button><button class="btn secondary" data-acc="visQuitar">Quitar de la clase</button><button class="btn secondary" data-acc="visCerrar">Cerrar</button></div>';
      return h + '</div>';
    }
    h += '<p class="cls-nota">Pega el JSON que te dio Gemini (comparador, glosario, diagrama o bornes del equipo). Tus alumnos lo ven dentro de esta clase en su app.</p>' +
      '<div class="field"><label for="clsVisTxt">JSON de Gemini</label><textarea id="clsVisTxt" class="cls-vis-txt" rows="7" spellcheck="false" autocapitalize="off" autocomplete="off" placeholder="' + esc('{ "version": 1, "bloques": [ … ] }') + '">' + esc(v.texto) + '</textarea></div>' +
      '<div class="cls-pub-bot"><button class="btn" data-acc="visRevisar">Revisar</button><button class="btn secondary" data-acc="visFormato">Copiar formato para Gemini</button>' +
      '<button class="btn secondary" data-acc="' + (tieneVisual() ? 'visCancelar">Cancelar' : 'visCerrar">Cerrar') + '</button></div>';
    var r = v.r;
    if (r) {
      h += '<div class="cls-vis-res">';
      if (r.error) h += '<p class="cls-error">' + esc(r.error) + '</p>';
      if (r.avisos && r.avisos.length) h += '<ul class="cls-vis-avisos">' + r.avisos.map(function (a) { return '<li>' + esc(a) + '</li>'; }).join('') + '</ul>';
      if (r.doc) {
        h += '<p class="cls-etq">Así lo van a ver · ' + esc(FV().resumen(r.doc)) + '</p><div class="cls-vis-prev" data-vis-prev="revisado"></div>' +
          '<div class="cls-pub-bot"><button class="btn cls-guardar" data-acc="visGuardar"' + (v.guardando || est.guardando ? ' disabled' : '') + '>' +
          (v.guardando || est.guardando ? 'Guardando…' : (est.id && est.guardada ? 'Guardar material' : 'Guardar clase y material')) + '</button></div>';
      }
      h += '</div>';
    }
    return h + '</div>';
  }
  function montarVistas() {
    if (!FV() || !raiz) return;
    Array.prototype.forEach.call(raiz.querySelectorAll('[data-vis-prev]'), function (c) {
      var cual = c.getAttribute('data-vis-prev'), doc = cual === 'revisado' ? (est.vis && est.vis.r && est.vis.r.doc) : est.visual;
      if (!doc) return;
      try { c.appendChild(FV().dibujar(doc, cual === 'publicar' ? {} : { plantilla: true, editar: cual === 'guardado', alMover: alMoverPunto })); } catch (e) { c.textContent = 'No se pudo mostrar la vista previa.'; }
    });
  }

  // Guion de la clase: la ruta (minuto de inicio y fin de cada momento) y cada momento con sus pasos.
  function htmlGuion(c) {
    var inicio = 0, total = c.momentos.reduce(function (s, x) { return s + (Number(x.minutos) || 0); }, 0);
    var rangos = c.momentos.map(function (x) { var a = inicio; inicio += Number(x.minutos) || 0; return [a, inicio]; });
    var ruta = '<ol class="cls-ruta" aria-label="Ruta de la clase">' + c.momentos.map(function (x, i) {
      return '<li><span>' + rangos[i][0] + '–' + rangos[i][1] + '</span>' + esc(x.nombre) + '</li>'; }).join('') + '</ol>';
    var tarjetas = c.momentos.map(function (x, i) {
      var pasos = Array.isArray(x.pasos) ? x.pasos : [];
      var h = '<li class="cls-mom"><div class="cls-mom-cab"><span class="cls-min">' + rangos[i][0] + '–' + rangos[i][1] + ' min</span><strong>' + esc(x.nombre) + '</strong></div>';
      if (x.proposito) h += '<p class="cls-prop">' + esc(x.proposito) + '</p>';
      if (pasos.length) {
        h += '<ol class="cls-guion">' + pasos.map(function (p) {
          // Tablas con columnas (varios espacios seguidos) y diagramas con caracteres no se parten; el texto normal sí.
          var arte = /--|\||\S {2,}\S|[─│┌┐└┘├┤]/.test(p.pizarron || '');
          return '<li>' + (p.hacer ? '<p class="cls-hacer">' + esc(p.hacer) + '</p>' : '') +
            (p.decir ? '<blockquote class="cls-decir"><span>Di</span>' + esc(p.decir) + '</blockquote>' : '') +
            (p.pizarron ? '<div class="cls-piz"><span>Pizarrón</span><pre' + (arte ? ' class="cls-arte"' : '') + '>' + esc(p.pizarron) + '</pre></div>' : '') +
            (p.preguntar ? '<div class="cls-preg"><span>Pregunta</span><p>' + esc(p.preguntar) + '</p>' + (p.respuesta ? '<p class="cls-resp"><b>Esperas:</b> ' + esc(p.respuesta) + '</p>' : '') + '</div>' : '') +
            '</li>';
        }).join('') + '</ol>';
      } else if (x.docente) h += '<p><b>Tú:</b> ' + esc(x.docente) + '</p>';
      if (x.alumnos) h += '<p class="cls-alum"><b>Alumnos:</b> ' + esc(x.alumnos) + '</p>';
      if (x.revisa) h += '<p class="cls-revisa">' + ICONO.palomita + '<span><b>Antes de seguir:</b> ' + esc(x.revisa) + '</span></p>';
      if (x.transicion) h += '<p class="cls-trans"><b>Para pasar:</b> «' + esc(x.transicion.replace(/^[«"]|[»"]$/g, '')) + '»</p>';
      return h + '</li>';
    }).join('');
    return seccion('Cómo va la clase', ruta + '<ol class="cls-tiempos">' + tarjetas + '</ol>' +
      (total && total !== Number(c.duracion_min) ? '<p class="cls-nota">Los tiempos suman ' + total + ' min.</p>' : ''), 'cls-flujo');
  }

  function htmlClase() {
    var c = est.clase, m = est.meta || {};
    if (est.generando && !c) {
      return '<div class="card cls-espera"><div class="cls-pulso">' + ICONO.chispa + '</div><h2>Gemini está preparando tu clase</h2><p>Tarda entre 20 segundos y un minuto. Puedes seguir en otra pestaña: aquí la encuentras.</p></div>';
    }
    if (!c) {
      return '<div class="card cls-vacia"><h2>Tu clase aparece aquí</h2>' +
        '<p>Elige la unidad, el tipo y el tema, y toca «Generar con Gemini». Te prepara los tiempos, la explicación, la actividad, la evaluación y consejos solo para ti.</p>' +
        '<p class="cls-nota">Revísala siempre antes de usarla: Gemini puede equivocarse con datos técnicos. Lo dudoso lo marca en «Verifica antes de la clase».</p></div>';
    }
    var h = '<article class="card cls-clase">';
    h += '<header class="cls-cab"><div class="cls-cab-l">' + chipTipo(c.tipo) + (est.publicadaEn ? '<span class="cls-tipo t-pub">Publicada para alumnos</span>' : '') + '<span class="cls-meta">' + (m.materia ? esc(bonito(m.materia)) + ' · ' : '') + 'Unidad ' + esc(m.unidad || '') + (m.sesion ? ' · Clase ' + esc(m.sesion) : '') + (m.fecha ? ' · ' + esc(fechaC(m.fecha)) : '') + ' · ' + esc(duracionTxt(c.duracion_min)) + '</span></div>' +
      '<h2>' + esc(c.titulo) + '</h2>' + (c.objetivo ? '<p class="cls-obj"><span>Objetivo</span>' + esc(c.objetivo) + '</p>' : '') + (c.resumen ? '<p class="cls-res">' + esc(c.resumen) + '</p>' : '') + '</header>';
    h += '<div class="cls-acciones">' +
      (est.guardada ? '<span class="cls-guardada">' + ICONO.palomita + 'Guardada</span>' : '<button class="btn cls-guardar" data-acc="guardar"' + (est.guardando || est.generando ? ' disabled' : '') + '>' + (est.guardando ? 'Guardando…' : (est.id ? 'Guardar cambios' : 'Guardar')) + '</button>') +
      '<button class="btn secondary" data-acc="verAjuste"' + (est.generando ? ' disabled' : '') + '>Ajustar</button>' +
      '<button class="btn secondary" data-acc="copiar">Copiar</button>' +
      '<button class="btn secondary" data-acc="nueva">Nueva</button>' +
      '<button class="btn secondary cls-para-alu" data-acc="verPub"' + (est.generando ? ' disabled' : '') + '>' + (est.publicadaEn ? 'Para alumnos (publicada)' : 'Para alumnos') + '</button>' +
      '<button class="btn secondary cls-vis-b" data-acc="verVisual"' + (est.generando ? ' disabled' : '') + '>' + (tieneVisual() ? 'Material visual (' + est.visual.bloques.length + ')' : 'Material visual') + '</button></div>';
    if (est.pub && !est.generando) h += htmlPublicar();
    if (est.vis && !est.generando) h += htmlVisual();
    if (est.generando) h += '<p class="cls-ajustando">' + ICONO.chispa + 'Gemini está aplicando el cambio… <span id="clsSeg">' + Math.round((Date.now() - est.inicio) / 1000) + ' s</span></p>';
    else if (est.verAjuste) {
      h += '<div class="cls-ajuste"><label for="clsAjuste">¿Qué le cambio?</label>' +
        '<div class="cls-sug">' + ['Hazla más corta', 'Agrega más ejemplos', 'Hazla más sencilla', 'Más práctica, menos explicación', 'Agrega 5 preguntas de examen con respuesta'].map(function (t) {
          return '<button type="button" class="cls-sug-b" data-ajuste-rapido="' + esc(t) + '">' + esc(t) + '</button>'; }).join('') + '</div>' +
        '<textarea id="clsAjuste" rows="2" maxlength="1000" placeholder="Escribe el cambio con tus palabras">' + esc(est.ajuste) + '</textarea>' +
        '<div class="field cls-recordar"><label for="clsRecordar">¿Que Gemini lo recuerde?</label><select id="clsRecordar">' +
        [['no', 'No, solo en esta clase'], ['materia', 'Sí, en todas las clases de esta materia'], ['todas', 'Sí, en todas mis materias']].map(function (o) {
          return '<option value="' + o[0] + '"' + (est.recordar === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select></div>' +
        '<div class="row"><button class="btn" data-acc="aplicarAjuste">Aplicar cambio</button><button class="btn secondary" data-acc="cerrarAjuste">Cancelar</button></div></div>';
    }
    if (est.error) h += '<p class="cls-error">' + esc(est.error) + '</p>';
    if (est.revision && !est.generando) h += htmlRevision(est.revision);

    if (c.verificar && c.verificar.length) h += seccion('Verifica antes de la clase', ul(c.verificar), 'cls-verificar', ICONO.alerta);
    // Antes de la clase: lo que se prepara y lo que se lleva.
    if ((c.preparacion && c.preparacion.length) || (c.materiales && c.materiales.length)) {
      h += seccion('Antes de la clase', (c.preparacion && c.preparacion.length ? '<h4>Prepara</h4>' + ul(c.preparacion, 'cls-check-lista') : '') +
        (c.materiales && c.materiales.length ? '<h4>Lleva</h4>' + ul(c.materiales) : ''), 'cls-antes');
    }
    if (c.seguridad && c.seguridad.length) h += seccion('Seguridad', ul(c.seguridad), 'cls-seguridad', ICONO.escudo);
    // PRISMAL MESH (29/dic/2026): «instrucciones claras de cómo debe fluir la clase»: el guion paso a paso de cada momento.
    if (c.momentos && c.momentos.length) h += htmlGuion(c);
    if (c.explicacion && c.explicacion.length) h += seccion(c.tipo === 'practica' ? 'Lo que explicas antes' : 'Lo que debes dominar', c.explicacion.map(function (x) {
      return '<div class="cls-exp"><h4>' + esc(x.subtitulo) + '</h4>' + parrafos(x.texto) + '</div>'; }).join(''));
    if (c.ejemplos && c.ejemplos.length) h += seccion('Ejemplos', c.ejemplos.map(function (x) { return '<div class="cls-ej">' + parrafos(x) + '</div>'; }).join(''));
    if (c.dudas_alumnos && c.dudas_alumnos.length) h += seccion('Dudas que suelen tener', '<dl class="cls-dudas">' + c.dudas_alumnos.map(function (x) {
      return '<dt>' + esc(x.pregunta) + '</dt><dd>' + parrafos(x.respuesta) + '</dd>'; }).join('') + '</dl>');
    if (c.tabla_es && c.tabla_es.length) h += seccion('Tabla de entradas y salidas', '<div class="cls-tabla"><table><thead><tr><th>Dirección</th><th>Tipo</th><th>Dispositivo</th></tr></thead><tbody>' +
      c.tabla_es.map(function (x) { return '<tr><td><b>' + esc(x.direccion) + '</b></td><td>' + esc(x.tipo) + '</td><td>' + esc(x.dispositivo) + '</td></tr>'; }).join('') + '</tbody></table></div>');
    if (c.pasos && c.pasos.length) h += seccion('Pasos para los alumnos', '<ol class="cls-pasos">' + c.pasos.map(function (x) {
      return '<li><strong>' + esc(x.titulo) + '</strong>' + parrafos(x.detalle) + '</li>'; }).join('') + '</ol>');
    if (c.solucion && c.solucion.length) h += seccion('Solución', c.solucion.map(function (x) {
      // Un diagrama hecho con caracteres (--[ I1 ]--, |) no se parte en renglones: se recorre de lado.
      var arte = /--|\|/.test(x.texto);
      return '<div class="cls-sol"><h4>' + esc(x.lenguaje) + '</h4><pre' + (arte ? ' class="cls-arte"' : '') + '>' + esc(x.texto) + '</pre></div>'; }).join(''));
    if (c.pase_hardware && c.pase_hardware.length) h += seccion('Pase a hardware: revisar en el simulador', '<ul class="cls-check">' + c.pase_hardware.map(function (x) {
      return '<li>' + ICONO.palomita + '<span>' + esc(x) + '</span></li>'; }).join('') + '</ul>');
    if (c.errores_comunes && c.errores_comunes.length) h += seccion('Errores comunes', ul(c.errores_comunes));
    if (c.actividad && (c.actividad.instrucciones || c.actividad.entregable)) h += seccion('Actividad', parrafos(c.actividad.instrucciones || '') +
      (c.actividad.entregable ? '<p class="cls-entregable"><b>Entregable:</b> ' + esc(c.actividad.entregable) + '</p>' : ''));
    if (c.material && c.material.length) h += seccion('Material listo para usar', c.material.map(function (x, i) {
      return '<div class="cls-mat"><div class="cls-mat-cab"><h4>' + esc(x.titulo) + '</h4><button type="button" class="btn secondary" data-copiar-mat="' + i + '">Copiar</button></div>' +
        '<div class="cls-mat-txt">' + esc(x.contenido) + '</div></div>'; }).join(''), 'cls-material');
    if (c.lista_cotejo && c.lista_cotejo.length) {
      var suma = c.lista_cotejo.reduce(function (s, x) { return s + (Number(x.puntos) || 0); }, 0);
      h += seccion('Lista de cotejo', '<div class="cls-tabla"><table><thead><tr><th>Criterio</th><th class="num">Puntos</th></tr></thead><tbody>' +
        c.lista_cotejo.map(function (x) { return '<tr><td>' + esc(x.criterio) + '</td><td class="num">' + esc(x.puntos) + '</td></tr>'; }).join('') +
        '</tbody><tfoot><tr><td>Total</td><td class="num">' + suma + '</td></tr></tfoot></table></div>' +
        (suma !== 100 ? '<p class="cls-nota">Suma ' + suma + ' puntos: pídele «ajusta la lista de cotejo a 100 puntos».</p>' : ''));
    }
    if (c.preguntas_cierre && c.preguntas_cierre.length) h += seccion('Preguntas de cierre', ul(c.preguntas_cierre));
    if (c.tips_docente && c.tips_docente.length) h += seccion('Para ti', ul(c.tips_docente), 'cls-tips', ICONO.foco);
    h += '<p class="cls-pie">Preparada con Gemini' + (est.modelo ? ' (' + esc(est.modelo) + ')' : '') + (est.ajustes && est.ajustes.length ? ' · ' + est.ajustes.length + (est.ajustes.length === 1 ? ' ajuste' : ' ajustes') : '') + '. Revísala antes de usarla en clase.</p>';
    if (est.id) h += '<button type="button" class="cls-borrar" data-acc="eliminar">Eliminar de mis clases</button>';
    return h + '</article>';
  }

  // Al redibujar, el campo que tenía el foco lo pierde y su «change» puede pedir otro dibujo en medio del primero
  // (el mensaje de «Para alumnos»): ese segundo dibujo espera a que termine el primero.
  var pintando = false, repintar = false;
  function pintar() {
    if (pintando) { repintar = true; return; }
    pintando = true;
    try { pintarAhora(); } finally { pintando = false; }
    if (repintar) { repintar = false; pintar(); }
  }
  function pintarAhora() {
    if (!raiz || !document.body.contains(raiz)) return;
    // Lo que se está escribiendo no se pierde al redibujar.
    var a = document.activeElement, idFoco = a && raiz.contains(a) ? a.id : '', sel = null;
    if (idFoco && typeof a.selectionStart === 'number') { try { sel = [a.selectionStart, a.selectionEnd]; } catch (e) { sel = null; } }
    if (!haySesion()) { raiz.innerHTML = htmlSesion(); return; }
    if (!est.generando) aplicarPlan();
    raiz.innerHTML = '<div class="cls-grid"><div class="cls-izq">' + htmlFormulario() + htmlMias() + htmlLecciones() + '</div><div class="cls-der" id="clsResultado">' + htmlClase() + '</div></div>';
    montarVistas();
    if (idFoco) {
      var el = document.getElementById(idFoco);
      if (el) { el.focus(); if (sel && typeof el.setSelectionRange === 'function') { try { el.setSelectionRange(sel[0], sel[1]); } catch (e) { /* nada */ } } }
    }
  }

  // ------------------------------------------------------------------------------------------------- eventos
  function alClic(ev) {
    var b = ev.target.closest('button, a');
    if (!b || !raiz.contains(b)) return;
    if (b.hasAttribute('data-tipo')) { est.tipo = b.getAttribute('data-tipo'); est.verTodas = false; guardarBorrador(); pintar(); return; }
    if (b.hasAttribute('data-sug')) {
      var s = sugerencias()[Number(b.getAttribute('data-sug'))];
      if (s && s.n) {
        // Tema del plan: se elige su sesión (Clase N) y el tipo que le toca.
        var ses = sesionesUnidad()[s.n - 1];
        if (ses) est.sesionSel = ses.clave;
        est.tema = s.t; est.tipo = s.tipo; est.temaPlan = s.t; est.error = ''; guardarBorrador(); pintar();
      } else if (s) { est.tema = s.t; est.error = ''; guardarBorrador(); pintar(); }
      return;
    }
    if (b.hasAttribute('data-abrir')) { abrir(b.getAttribute('data-abrir')); return; }
    if (b.hasAttribute('data-quitar-leccion')) { quitarLeccion(b.getAttribute('data-quitar-leccion')); return; }
    if (b.hasAttribute('data-ajuste-rapido')) { ajustar(b.getAttribute('data-ajuste-rapido')); return; }
    if (b.hasAttribute('data-copiar-mat')) {
      var mat = est.clase && est.clase.material && est.clase.material[Number(b.getAttribute('data-copiar-mat'))];
      if (mat) copiar((mat.titulo ? mat.titulo + '\n\n' : '') + (mat.contenido || ''), '«' + (mat.titulo || 'Material') + '» copiado. Pégalo en Word para imprimirlo.');
      return;
    }
    var acc = b.getAttribute('data-acc');
    if (!acc) return;
    if (acc === 'generar') generar();
    else if (acc === 'irHorario') irAMiHorario();
    else if (acc === 'reintentarHorario') { var hh = hor(); if (hh) hh.cargar(); }
    else if (acc === 'verTodas') { est.verTodas = true; pintar(); }
    else if (acc === 'notas') { est.verNotas = true; pintar(); var n = document.getElementById('clsNotas'); if (n) n.focus(); }
    else if (acc === 'guardar') guardar();
    else if (acc === 'verAjuste') { est.verAjuste = true; pintar(); var t = document.getElementById('clsAjuste'); if (t) t.focus(); }
    else if (acc === 'cerrarAjuste') { est.verAjuste = false; pintar(); }
    else if (acc === 'aplicarAjuste') { var ta = document.getElementById('clsAjuste'), sr = document.getElementById('clsRecordar'); ajustar(ta ? ta.value : est.ajuste, { recordar: sr ? sr.value : est.recordar }); }
    else if (acc === 'agregarLeccion') {
      var tl = document.getElementById('clsLeccion'), al = document.getElementById('clsLeccionAlcance');
      if (al) est.nuevaAlcance = al.value;
      agregarLeccion(tl ? tl.value : est.nuevaLeccion, est.nuevaAlcance === 'todas' ? null : est.materia).then(function (ok) { if (ok) { est.nuevaLeccion = ''; pintar(); } });
    }
    else if (acc === 'verLecciones') { est.verLecciones = true; pintar(); }
    else if (acc === 'copiar') { if (est.clase) copiar(textoPlano(est.clase, est.meta), 'Clase copiada. Pégala en Word, Docs o donde la necesites.'); }
    else if (acc === 'nueva') nueva();
    else if (acc === 'eliminar') eliminar();
    else if (acc === 'verPub') abrirPublicar();
    else if (acc === 'cerrarPub') { est.pub = null; pintar(); }
    else if (acc === 'publicar') publicar();
    else if (acc === 'despublicar') despublicar();
    else if (acc === 'verVisual') abrirVisual();
    else if (acc === 'visRevisar') revisarVisual();
    else if (acc === 'visGuardar') guardarVisual();
    else if (acc === 'visFormato') copiarFormatoVisual();
    else if (acc === 'visCambiar') { est.vis = visNuevo(true); pintar(); var tv = document.getElementById('clsVisTxt'); if (tv) tv.focus(); }
    else if (acc === 'visCancelar') { est.vis = visNuevo(false); pintar(); }
    else if (acc === 'visQuitar') quitarVisual();
    else if (acc === 'visCerrar') { est.vis = null; pintar(); }
    else if (acc === 'guardarClave') guardarClaveIA();
    else if (acc === 'cambiarClave') { est.ia.verCampo = true; est.ia.error = ''; pintar(); }
    else if (acc === 'cancelarClave') { est.ia.verCampo = false; est.ia.error = ''; pintar(); }
    else if (acc === 'recargar') cargarLista();
    else if (acc === 'sesion') sesion().abrir();
    else if (acc === 'refrescar') { est.iniciado = false; montar(raiz.parentNode); }
  }
  function alEscribir(ev) {
    var t = ev.target;
    if (t.id === 'clsTema') { est.tema = t.value; guardarBorrador(); var marcar = raiz.querySelectorAll('.cls-sug-b[data-sug]'); var lista = sugerencias(); marcar.forEach(function (b) { var s = lista[Number(b.getAttribute('data-sug'))]; b.classList.toggle('act', !!s && clave(s.t) === clave(t.value)); }); }
    else if (t.id === 'clsNotas') { est.notas = t.value; guardarBorrador(); }
    else if (t.id === 'clsAjuste') est.ajuste = t.value;
    else if (t.id === 'clsPubMsg' && est.pub) est.pub.mensaje = t.value;
    else if (t.id === 'clsLeccion') est.nuevaLeccion = t.value;
    else if (t.id === 'clsVisTxt' && est.vis) { est.vis.texto = t.value; if (ev.inputType === 'insertFromPaste' && t.value.trim()) revisarVisual(); }
  }
  function alCambiar(ev) {
    var t = ev.target;
    if (t.id === 'clsMateria') { est.materia = t.value; est.unidad = 1; est.verTodas = false; est.sesionSel = ''; est.grupoH = ''; guardarBorrador(); pintar(); }
    else if (t.id === 'clsUnidad') { est.unidad = Number(t.value) || 1; est.verTodas = false; est.sesionSel = ''; guardarBorrador(); pintar(); }
    else if (t.id === 'clsSesion') { est.sesionSel = t.value; est.error = ''; pintar(); }
    else if (t.id === 'clsGrupoH') { est.grupoH = t.value; est.sesionSel = ''; pintar(); }
    else if (est.pub && t.hasAttribute('data-pub-grupo')) { est.pub.grupos[t.getAttribute('data-pub-grupo')] = t.checked; pintar(); }
    else if (est.pub && t.hasAttribute('data-pub-mat')) { est.pub.mat[Number(t.getAttribute('data-pub-mat'))] = t.checked; pintar(); }
    else if (est.pub && t.hasAttribute('data-pub-inc')) { est.pub[t.getAttribute('data-pub-inc')] = t.checked; pintar(); }
    else if (est.pub && t.id === 'clsPubMsg') { est.pub.mensaje = t.value; pintar(); }
    else if (t.hasAttribute('data-vis-foto')) { var fv = t.files && t.files[0]; t.value = ''; if (fv) subirFoto(t.getAttribute('data-vis-foto'), fv); }
    else if (t.id === 'clsRecordar') est.recordar = t.value;
    else if (t.id === 'clsLeccionAlcance') est.nuevaAlcance = t.value;
  }
  function alTecla(ev) {
    if (ev.key !== 'Enter') return;
    if (ev.target.id === 'clsTema') { ev.preventDefault(); generar(); }
    else if (ev.target.id === 'clsClave') { ev.preventDefault(); guardarClaveIA(); }
  }

  function montar(panel) {
    if (!panel) return;
    if (!est.iniciado) {
      leerBorrador();
      var ps = programas();
      // Materia: la del borrador si sigue existiendo; si no, la primera del programa (PLC).
      if (!est.materia || !ps.some(function (p) { return clave(p.materia) === clave(est.materia); })) est.materia = ps.length ? ps[0].materia : '';
      if (est.unidad > unidadesActuales().length) est.unidad = 1;
    }
    raiz = document.createElement('div');
    raiz.className = 'cls';
    raiz.addEventListener('click', alClic);
    raiz.addEventListener('input', alEscribir);
    raiz.addEventListener('change', alCambiar);
    raiz.addEventListener('keydown', alTecla);
    panel.innerHTML = '';
    panel.appendChild(raiz);
    pintar();
    if (!est.iniciado && haySesion()) {
      est.iniciado = true;
      revisarIA();
      cargarLista();
      cargarLecciones();
    } else {
      if (est.generando) empezarReloj();
      // Las lecciones cambian solas (la revisión del servidor agrega errores): se vuelven a leer al volver a la pestaña.
      if (haySesion()) cargarLecciones();
    }
  }

  window.addEventListener('fullstatus:horario', function () { if (raiz && raiz.isConnected) pintar(); });

  window.FullStatusClases = { montar: montar, _sesionElegida: sesionElegida, _estado: est, _ajustar: ajustar, _textoPlano: textoPlano, _quitarRespuestas: quitarRespuestas, _versionAlumno: versionAlumno };
})();
