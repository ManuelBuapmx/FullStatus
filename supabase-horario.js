/* supabase-horario.js — «Mi horario» (FullStatus Admin, Windows y APK). Propiedad intelectual de PRISMAL MESH.
   PRISMAL MESH (29/dic/2026): «quiero que se vean los horarios de cada materia y que en las apps de admin haya opción para
   cargar horario, la IA los analice y los acomode automáticamente».

   - Grupos → tarjeta «Mi horario»: «Cargar horario (foto o PDF)» manda el archivo a la función ia-horario (Gemini gratis, la misma
     clave de «Clases»), que lo lee y lo acomoda (días, horas, materias del catálogo, grupos «5A», bloques seguidos unidos,
     choques). El profesor revisa y corrige la tabla y la guarda (RPC horario_guardar: reemplaza el horario completo).
     También se puede escribir o editar a mano, y se marcan los «Días sin clase» (tabla dias_sin_clase).
   - Lo usan: Pasar lista (abre el grupo que toca a esa hora, app.js), Clases (fecha, duración y número de cada sesión de
     la unidad, supabase-clases.js), la tarjeta «Materias» (horario de cada materia) y la app del alumno (RPC mi_horario).
   - Se guarda una copia en el equipo (localStorage «fsHorario_v1») para que Pasar lista funcione sin internet.
   - A Gemini solo va el archivo del horario, los nombres de las materias y los grupos del profesor: nunca datos de alumnos.
   - 30/dic/2026 (crítica del profesor a la primera lectura): las actividades complementarias (Estadías, Proyectos,
     Asesorías, Tutorías) llegan aparte, ya unidas por horario y con su motivo, en «Actividades complementarias», sin marcar.
     Si el profesor marca alguna se guarda con tipo «actividad»: sale en su semana, pero Pasar lista, Clases, Materias y la
     app del alumno solo usan las de tipo «clase». Los títulos hablan desde la app («Revisa el horario detectado»); la nota
     de privacidad sigue diciendo que el archivo va a Google Gemini, porque es así.

   window.FullStatusHorario = { montarTarjeta(el), cargar(), sesiones(), deMateria(materia, grupo), grupos(materia),
     fechas(materia, grupo, desde, hasta), actual(fecha), siguiente(fecha), sinClase(), claveGrupo(t), resumenMateria(materia),
     textoSesion(s) }
   Cuando cambia el horario se dispara el evento «fullstatus:horario» en window.
   30/dic/2026 — «agrega cargar calendario escolar para leerlo con IA»: «Cargar calendario escolar» (junto a «Cargar horario»)
   (foto o PDF) manda el archivo a ia-horario (accion «calendario»). La app muestra lo detectado: los días sin clase que
   vienen marcados (ya seleccionados y editables) y aparte, plegadas y sin marcar, las evaluaciones, las otras fechas y las
   que ya pasaron. Lo que el profesor guarda va a la tabla dias_sin_clase (Clases y Pasar lista lo usan en seguida).
   Los días sin clase guardados se ven agrupados por periodo («lun 22 mar – vie 2 abr 2027 · Semana Santa, 12 días»).
   30/dic/2026 — experiencia de uso: la tarjeta va arriba en Grupos; mientras falte algo muestra «Para empezar el
   cuatrimestre» (1 horario, 2 calendario escolar, 3 Clases); siempre dice la clase de ahora o la siguiente; la semana
   se pliega («Ver mi semana»), abierta en Windows y cerrada en el celular. calendarioCargado() lo usan Clases y Grupos. */
(function () {
  'use strict';

  var FUNCION = 'ia-horario';
  var CLAVE_CACHE = 'fsHorario_v1';
  var DIAS = ['', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
  var DIAS_C = ['', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb', 'dom'];
  var MESES_C = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  var MAX_BYTES = 9 * 1024 * 1024;

  var ICONO = {
    subir: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m17 8-5-5-5 5"/><path d="M12 3v12"/></svg>',
    chispa: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l1.9 5.8L20 11l-6.1 2.2L12 19l-1.9-5.8L4 11l6.1-2.2z"/></svg>',
    quitar: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>'
  };

  var est = {
    filas: [], sinClase: [], guardadoEn: null, cargando: false, error: '', sinTabla: false, cargadoUnaVez: false,
    modo: 'ver', borrador: null, actividades: [], verActividades: false, desdeGemini: false, dudas: [], unidos: 0, periodo: '',
    leyendo: false, inicio: 0, errorLeer: '', notas: '', verNotas: false, archivo: '',
    guardando: false, errorGuardar: '',
    verSinClase: false, nuevoDesde: '', nuevoHasta: '', nuevoMotivo: '', guardandoDia: false,
    verSemana: null,
    cal: null, calLeyendo: false, calInicio: 0, calArchivo: '', calError: '', calDudas: [], guardandoCal: false, calErrorGuardar: ''
  };
  var raiz = null, reloj = null;

  // ------------------------------------------------------------------------------------------------- utilidades
  function esc(t) { return String(t == null ? '' : t).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function claveNombre(t) { return String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').replace(/\s+/g, ' ').trim(); }
  function claveGrupo(t) {
    var x = String(t == null ? '' : t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[\s°º\-_.]+/g, '');
    var m = /(\d{1,2}[A-Z])$/.exec(x);
    return m ? m[1] : x;
  }
  function bonito(t) {
    var pequenas = { de: 1, del: 1, la: 1, las: 1, los: 1, el: 1, y: 1, e: 1, en: 1, a: 1, para: 1, con: 1 };
    return String(t || '').toLowerCase().split(/\s+/).map(function (p, i) {
      if (!p) return p;
      if (/^(i|ii|iii|iv|v|vi|vii|viii|ix|x|plc|plcs)$/.test(p)) return p.toUpperCase();
      return i > 0 && pequenas[p] ? p : p.charAt(0).toUpperCase() + p.slice(1);
    }).join(' ');
  }
  function corto(materia) {
    var b = bonito(materia);
    if (/controladores l[oó]gicos/i.test(b)) return 'PLC';
    return b.length > 26 ? b.slice(0, 24).trim() + '…' : b;
  }
  function minutos(hhmm) { var p = String(hhmm || '').split(':'); return Number(p[0]) * 60 + Number(p[1] || 0); }
  function hhmm(t) { var m = /^(\d{1,2}):(\d{2})/.exec(String(t || '')); return m ? (m[1].length === 1 ? '0' + m[1] : m[1]) + ':' + m[2] : ''; }
  function horaBonita(t) { var h = hhmm(t); return h ? String(Number(h.slice(0, 2))) + ':' + h.slice(3) : ''; }
  function duracionTxt(min) {
    min = Number(min) || 0;
    var h = Math.floor(min / 60), r = min % 60;
    return h ? h + ' h' + (r ? ' ' + r + ' min' : '') : r + ' min';
  }
  function isoDe(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function diaDeIso(iso) { var p = iso.split('-'); var d = new Date(Date.UTC(+p[0], +p[1] - 1, +p[2])); return ((d.getUTCDay() + 6) % 7) + 1; }
  function fechaCorta(iso) { var p = String(iso || '').split('-'); if (p.length < 3) return ''; return DIAS_C[diaDeIso(iso)] + ' ' + Number(p[2]) + ' ' + MESES_C[Number(p[1]) - 1]; }
  function sesion() { return window.FullStatusSupabase; }
  function listo() { var s = sesion(); return !!(s && typeof s.rest === 'function' && typeof s.rpc === 'function'); }
  function haySesion() { try { return listo() && sesion().haySesion(); } catch (e) { return false; } }
  function aviso(msg, ms) { if (window.FullStatusUI && window.FullStatusUI.aviso) window.FullStatusUI.aviso(msg, ms); }
  function confirmar(msg, si) { if (window.FullStatusUI && window.FullStatusUI.confirmar) window.FullStatusUI.confirmar(msg, si); else if (window.confirm(msg)) si(); }
  function sinSesionErr() { var e = new Error('Inicia sesión de administrador en «☁ Alumnos» para continuar.'); e.sinSesion = true; return e; }
  function rest(ruta, op) { return sesion().rest(ruta, op).then(function (r) { if (r && r.sinSesion) throw sinSesionErr(); return r; }); }
  function rpc(nombre, cuerpo) { return sesion().rpc(nombre, cuerpo).then(function (r) { if (r && r.sinSesion) throw sinSesionErr(); return r; }); }
  function esFaltaTabla(e) { return /does not exist|no existe|PGRST20[25]|Could not find the (table|function)|schema cache|\(404\)/i.test((e && e.message) || ''); }

  // Materias que el profesor da (programas y grupos) y grupos del equipo: el catálogo que se le manda a Gemini.
  function catalogoMaterias() {
    var lista = [];
    try { if (typeof window.FullStatusProgramasMateria === 'function') lista = (window.FullStatusProgramasMateria() || []).map(function (p) { return p && p.materia; }); } catch (e) { lista = []; }
    var vistos = {}, salida = [];
    lista.concat(clases().map(function (f) { return f.materia; })).forEach(function (m) {
      var k = claveNombre(m);
      if (m && k && !vistos[k]) { vistos[k] = true; salida.push(String(m).trim()); }
    });
    return salida;
  }
  function gruposEquipo() {
    var g = [];
    try { if (typeof window.FullStatusGrupos === 'function') g = window.FullStatusGrupos() || []; } catch (e) { g = []; }
    var vistos = {};
    return g.map(function (x) { return claveGrupo(x.grupoBase || x.nombre); }).filter(function (k) { if (!k || vistos[k]) return false; vistos[k] = true; return true; });
  }

  // ------------------------------------------------------------------------------------------------- datos
  function guardarCache() {
    try { localStorage.setItem(CLAVE_CACHE, JSON.stringify({ filas: est.filas, sinClase: est.sinClase, guardadoEn: est.guardadoEn })); } catch (e) { /* sin espacio */ }
  }
  function leerCache() {
    try {
      var c = JSON.parse(localStorage.getItem(CLAVE_CACHE) || 'null');
      if (c && Array.isArray(c.filas)) { est.filas = c.filas; est.sinClase = Array.isArray(c.sinClase) ? c.sinClase : []; est.guardadoEn = c.guardadoEn || null; }
    } catch (e) { /* copia dañada: se ignora */ }
  }
  function normalizarFila(f) {
    return { materia: String(f.materia || '').trim(), grupo: claveGrupo(f.grupo), dia: Number(f.dia) || 0, inicio: hhmm(f.inicio), fin: hhmm(f.fin), aula: String(f.aula || '').trim(), tipo: f.tipo === 'actividad' ? 'actividad' : 'clase' };
  }
  // Clases (con pase de lista) y actividades complementarias (solo para ver la semana).
  function clases() { return est.filas.filter(function (f) { return f.tipo !== 'actividad'; }); }
  function actividadesGuardadas() { return est.filas.filter(function (f) { return f.tipo === 'actividad'; }); }
  function avisarCambio() {
    try { window.dispatchEvent(new CustomEvent('fullstatus:horario')); } catch (e) { /* navegador viejo */ }
  }
  function cargar() {
    if (!haySesion()) return Promise.resolve(false);
    // La primera lectura avisa siempre al terminar (aunque el horario siga vacío o falle): Clases espera ese aviso para dejar
    // de decir «Leyendo tu horario…» y explicar qué falta.
    var primera = !est.cargadoUnaVez;
    est.cargando = true; est.error = ''; pintar();
    return Promise.all([
      rest('horario?select=materia,grupo,dia,inicio,fin,aula,tipo&order=dia.asc,inicio.asc'),
      rest('dias_sin_clase?select=fecha,motivo&order=fecha.asc').catch(function () { return null; })
    ]).then(function (r) {
      var antes = JSON.stringify([est.filas, est.sinClase]);
      est.filas = (Array.isArray(r[0]) ? r[0] : []).map(normalizarFila).filter(function (f) { return f.dia && f.inicio && f.fin; });
      if (Array.isArray(r[1])) est.sinClase = r[1].map(function (d) { return { fecha: String(d.fecha).slice(0, 10), motivo: d.motivo || '' }; });
      est.sinTabla = false; est.cargadoUnaVez = true; est.guardadoEn = new Date().toISOString();
      guardarCache();
      if (antes !== JSON.stringify([est.filas, est.sinClase])) avisarCambio();
      return true;
    }, function (e) {
      if (esFaltaTabla(e)) est.sinTabla = true;
      else if (!e.sinSesion) est.error = (e && e.message) || 'No se pudo leer tu horario.';
      return false;
    }).then(function (ok) { est.cargando = false; pintar(); if (primera) avisarCambio(); return ok; });
  }

  // Sesiones de una materia (y de un grupo, si se pide) ordenadas por día y hora.
  function deMateria(materia, grupo) {
    var k = claveNombre(materia), kg = grupo ? claveGrupo(grupo) : '';
    return clases().filter(function (f) { return claveNombre(f.materia) === k && (!kg || f.grupo === kg); })
      .sort(function (a, b) { return a.dia - b.dia || minutos(a.inicio) - minutos(b.inicio); });
  }
  function grupos(materia) {
    var vistos = {}, g = [];
    deMateria(materia).forEach(function (f) { if (!vistos[f.grupo]) { vistos[f.grupo] = true; g.push(f.grupo); } });
    return g;
  }
  function esSinClase(iso) { return est.sinClase.some(function (d) { return d.fecha === iso; }); }
  // Fechas reales de clase de una materia entre dos fechas (AAAA-MM-DD), sin los días sin clase.
  function fechas(materia, grupo, desde, hasta) {
    var ses = deMateria(materia, grupo);
    if (!ses.length || !/^\d{4}-\d{2}-\d{2}$/.test(desde || '') || !/^\d{4}-\d{2}-\d{2}$/.test(hasta || '') || hasta < desde) return [];
    var salida = [], p = desde.split('-'), d = new Date(Date.UTC(+p[0], +p[1] - 1, +p[2])), vueltas = 0;
    while (vueltas++ < 400) {
      var iso = d.toISOString().slice(0, 10);
      if (iso > hasta) break;
      var dia = ((d.getUTCDay() + 6) % 7) + 1;
      if (!esSinClase(iso)) ses.forEach(function (s) {
        if (s.dia === dia) salida.push({ fecha: iso, dia: dia, inicio: s.inicio, fin: s.fin, minutos: minutos(s.fin) - minutos(s.inicio), aula: s.aula, grupo: s.grupo, materia: s.materia });
      });
      d.setUTCDate(d.getUTCDate() + 1);
    }
    return salida;
  }
  // La clase que toca ahora (desde 10 min antes de empezar hasta que termina).
  // Periodo de clases: de la primera a la última fecha de las unidades de las materias del horario (programas de app.js).
  // Antes del inicio (vacaciones) no hay «clase de ahora» y la «siguiente» es la primera del cuatrimestre.
  function periodo() {
    var progs = [];
    try { if (typeof window.FullStatusProgramasMateria === 'function') progs = window.FullStatusProgramasMateria() || []; } catch (e) { progs = []; }
    var claves = {}; clases().forEach(function (f) { claves[claveNombre(f.materia)] = true; });
    var desde = '', hasta = '';
    progs.forEach(function (p) {
      if (!p || !claves[claveNombre(p.materia)]) return;
      (p.unidades || []).forEach(function (u) {
        if (/^\d{4}-\d{2}-\d{2}$/.test(u.desde || '') && (!desde || u.desde < desde)) desde = u.desde;
        if (/^\d{4}-\d{2}-\d{2}$/.test(u.hasta || '') && (!hasta || u.hasta > hasta)) hasta = u.hasta;
      });
    });
    return { desde: desde, hasta: hasta };
  }
  function fueraDelPeriodo(iso, per) { per = per || periodo(); return (per.desde && iso < per.desde) || (per.hasta && iso > per.hasta); }
  function actual(ahora) {
    ahora = ahora || new Date();
    if (esSinClase(isoDe(ahora)) || fueraDelPeriodo(isoDe(ahora))) return null;
    var dia = ((ahora.getDay() + 6) % 7) + 1, m = ahora.getHours() * 60 + ahora.getMinutes();
    return clases().filter(function (f) { return f.dia === dia && m >= minutos(f.inicio) - 10 && m < minutos(f.fin); })
      .sort(function (a, b) { return minutos(a.inicio) - minutos(b.inicio); })[0] || null;
  }
  function siguiente(ahora) {
    ahora = ahora || new Date();
    if (!clases().length) return null;
    var per = periodo(), hoyIso = isoDe(ahora), base = ahora;
    if (per.hasta && hoyIso > per.hasta) return null;
    if (per.desde && hoyIso < per.desde) { var p = per.desde.split('-'); base = new Date(+p[0], +p[1] - 1, +p[2]); }
    for (var k = 0; k < 15; k++) {
      var d = new Date(base.getFullYear(), base.getMonth(), base.getDate() + k);
      var iso = isoDe(d);
      if (esSinClase(iso)) continue;
      if (per.hasta && iso > per.hasta) return null;
      var dia = ((d.getDay() + 6) % 7) + 1, m = k === 0 && base === ahora ? ahora.getHours() * 60 + ahora.getMinutes() : -1;
      var hoy = clases().filter(function (f) { return f.dia === dia && minutos(f.fin) > m; }).sort(function (a, b) { return minutos(a.inicio) - minutos(b.inicio); });
      if (hoy.length) return Object.assign({ fecha: iso }, hoy[0]);
    }
    return null;
  }
  function textoSesion(s) { return DIAS[s.dia] + ' ' + horaBonita(s.inicio) + '–' + horaBonita(s.fin) + (s.aula ? ' · ' + s.aula : ''); }
  // «Lun y mié 7:00–9:00 · 5A · 4 h a la semana» (para la tarjeta Materias).
  function resumenMateria(materia) {
    var ses = deMateria(materia);
    if (!ses.length) return null;
    var porGrupo = {};
    ses.forEach(function (s) { (porGrupo[s.grupo] = porGrupo[s.grupo] || []).push(s); });
    return Object.keys(porGrupo).map(function (g) {
      var l = porGrupo[g], total = l.reduce(function (t, s) { return t + minutos(s.fin) - minutos(s.inicio); }, 0);
      return { grupo: g, sesiones: l, minutos: total, texto: l.map(function (s) { return DIAS_C[s.dia] + ' ' + horaBonita(s.inicio) + '–' + horaBonita(s.fin); }).join(', ') };
    });
  }

  // ------------------------------------------------------------------------------------------------- leer con Gemini
  function leerArchivo(file) {
    return new Promise(function (resolve, reject) {
      if (!file) return reject(new Error('No se eligió ningún archivo.'));
      var tipo = String(file.type || '').toLowerCase();
      var esPdf = tipo === 'application/pdf' || /\.pdf$/i.test(file.name || '');
      if (!esPdf && !/^image\//.test(tipo)) return reject(new Error('Elige una foto (JPG o PNG) o un PDF del horario.'));
      if (file.size > (esPdf ? MAX_BYTES : 25 * 1024 * 1024)) return reject(new Error('El archivo es muy grande (máximo 9 MB). Usa solo la página del horario.'));
      var fr = new FileReader();
      fr.onerror = function () { reject(new Error('No se pudo abrir el archivo.')); };
      fr.onload = function () {
        var url = String(fr.result || '');
        if (esPdf) return resolve({ tipo: 'application/pdf', datos: url.replace(/^data:[^,]*,/, '') });
        // Foto: se reduce a 2000 px por lado (se lee igual y sube mucho más rápido).
        var img = new Image();
        img.onerror = function () { reject(new Error('No se pudo abrir la imagen. Usa una foto JPG o PNG.')); };
        img.onload = function () {
          var lado = Math.max(img.naturalWidth, img.naturalHeight) || 1, f = Math.min(1, 2000 / lado);
          var c = document.createElement('canvas');
          c.width = Math.max(1, Math.round(img.naturalWidth * f)); c.height = Math.max(1, Math.round(img.naturalHeight * f));
          var ctx = c.getContext('2d');
          ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
          ctx.drawImage(img, 0, 0, c.width, c.height);
          var jpg = c.toDataURL('image/jpeg', 0.88);
          resolve({ tipo: 'image/jpeg', datos: jpg.replace(/^data:[^,]*,/, '') });
        };
        img.src = url;
      };
      fr.readAsDataURL(file);
    });
  }
  function leerConGemini(file) {
    if (est.leyendo || est.calLeyendo) return;
    if (!haySesion()) { est.errorLeer = 'Inicia sesión de administrador en «☁ Alumnos» para leer el horario.'; pintar(); return; }
    est.leyendo = true; est.inicio = Date.now(); est.errorLeer = ''; est.calError = ''; est.calDudas = []; est.archivo = file ? file.name || '' : ''; pintar(); empezarReloj();
    leerArchivo(file).then(function (archivo) {
      return sesion().funcion(FUNCION, { accion: 'leer', latido: true, archivo: archivo, materias: catalogoMaterias(), grupos: gruposEquipo(), notas: est.notas.trim() });
    }).then(function (r) {
      if (r && r.sinSesion) throw sinSesionErr();
      if (r && r.error && !r.ok) { var e = new Error(r.mensaje || 'No se pudo leer el horario.'); e.dudas = r.dudas; throw e; }
      if (!r || !Array.isArray(r.sesiones)) throw new Error('La respuesta no llegó completa (se cortó la conexión). Vuelve a intentar sin cerrar la app ni apagar la pantalla.');
      est.borrador = r.sesiones.map(function (s) { return { dia: Number(s.dia) || 1, inicio: hhmm(s.inicio), fin: hhmm(s.fin), materia: s.materia || '', grupo: s.grupo || '', aula: s.aula || '', nueva: !!s.nueva, texto: s.materia_texto || '' }; });
      est.actividades = (r.actividades || []).map(function (a) { return { dia: Number(a.dia) || 1, inicio: hhmm(a.inicio), fin: hhmm(a.fin), nombre: String(a.nombre || '').trim(), grupo: a.grupo || '', aula: a.aula || '', motivo: a.motivo || '', incluir: false }; });
      est.verActividades = false;
      est.dudas = (r.dudas || []).slice(0, 20); est.unidos = Number(r.unidos) || 0; est.periodo = r.periodo || '';
      est.desdeGemini = true; est.modo = 'editar'; est.errorGuardar = '';
    }).catch(function (e) {
      var m = (e && e.message) || 'No se pudo leer el horario.';
      m = m.replace(/^Gemini no encontró clases/, 'No se encontraron clases');
      if (/Failed to fetch|NetworkError|Load failed/i.test(m)) m = 'Se cortó la conexión con el servidor. Revisa tu internet y vuelve a intentar.';
      if (/Not Found|\(404\)|Requested function was not found/i.test(m)) m = 'La lectura de horarios todavía no está lista en Supabase.';
      est.errorLeer = m;
      est.dudas = (e && e.dudas) || [];
    }).then(function () { est.leyendo = false; pararReloj(); pintar(); });
  }
  function empezarReloj() { pararReloj(); reloj = setInterval(function () { var s = raiz && raiz.querySelector('#horSeg'); if (s) s.textContent = Math.round((Date.now() - est.inicio) / 1000) + ' s'; }, 1000); }
  function pararReloj() { if (reloj) { clearInterval(reloj); reloj = null; } }

  // ------------------------------------------------------------------------------------------------- calendario escolar
  var TIPO_CAL = { sin_clase: 'Sin clase', evaluacion: 'Evaluación', otro: 'Otra fecha' };
  function leerCalendario(file) {
    if (est.calLeyendo || est.leyendo) return;
    if (!haySesion()) { est.calError = 'Inicia sesión de administrador en «☁ Alumnos» para leer el calendario.'; pintar(); return; }
    est.calLeyendo = true; est.calInicio = Date.now(); est.calError = ''; est.calDudas = []; est.errorLeer = ''; est.calArchivo = file ? file.name || '' : ''; pintar();
    pararReloj(); reloj = setInterval(function () { var t = raiz && raiz.querySelector('#horCalSeg'); if (t) t.textContent = Math.round((Date.now() - est.calInicio) / 1000) + ' s'; }, 1000);
    leerArchivo(file).then(function (archivo) {
      return sesion().funcion(FUNCION, { accion: 'calendario', latido: true, archivo: archivo, notas: est.notas.trim() });
    }).then(function (r) {
      if (r && r.sinSesion) throw sinSesionErr();
      if (r && r.error && !r.ok) { var e = new Error(r.mensaje || 'No se pudo leer el calendario.'); e.dudas = r.dudas; throw e; }
      if (!r || !Array.isArray(r.fechas)) throw new Error('La respuesta no llegó completa (se cortó la conexión). Vuelve a intentar.');
      var hoy = /^\d{4}-\d{2}-\d{2}$/.test(r.hoy || '') ? r.hoy : isoDe(new Date());
      est.cal = {
        periodo: r.periodo || '', inicio: r.inicio_clases || '', fin: r.fin_clases || '', hoy: hoy, verOtras: false,
        dudas: (r.dudas || []).slice(0, 20),
        fechas: r.fechas.map(function (f) {
          var pasada = String(f.hasta || f.desde) < hoy;
          return { desde: f.desde, hasta: f.hasta || f.desde, nombre: String(f.nombre || '').trim(), tipo: TIPO_CAL[f.tipo] ? f.tipo : 'otro', pasada: pasada,
            principal: f.tipo === 'sin_clase' && !pasada, incluir: f.tipo === 'sin_clase' && !pasada };
        })
      };
      est.modo = 'calendario'; est.calErrorGuardar = '';
    }).catch(function (e) {
      var m = (e && e.message) || 'No se pudo leer el calendario.';
      if (/Failed to fetch|NetworkError|Load failed/i.test(m)) m = 'Se cortó la conexión con el servidor. Revisa tu internet y vuelve a intentar.';
      if (/Not Found|\(404\)|Requested function was not found/i.test(m)) m = 'La lectura del calendario todavía no está lista en Supabase.';
      if (/Acción no reconocida/.test(m)) m = 'La lectura del calendario todavía no está lista en Supabase (falta actualizar la función ia-horario).';
      est.calError = m.replace(/(Elige una foto \(JPG o PNG\) o un PDF) del horario/, '$1 del calendario').replace(/página del horario/, 'página del calendario');
      // 30/dic/2026 (primera lectura real: se pasó de los 140 s): qué hacer en lugar de solo «vuelve a intentar».
      if (/tardó demasiado/.test(est.calError)) est.calError = 'La lectura del calendario tardó demasiado. Si es el calendario de todo el año, toma una captura solo de los meses de este cuatrimestre (por ejemplo, enero a abril) y cárgala; también ayuda una foto derecha y con buena luz.';
      else if (/se cortó la conexión|no llegó completa/.test(est.calError)) est.calError += ' Mientras lee, no cierres la app ni apagues la pantalla.';
      est.calDudas = (e && e.dudas) || [];
    }).then(function () { est.calLeyendo = false; pararReloj(); pintar(); });
  }
  function diasDe(desde, hasta) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(desde || '') || !/^\d{4}-\d{2}-\d{2}$/.test(hasta || '')) return 0;
    return Math.round((Date.parse(hasta + 'T00:00:00Z') - Date.parse(desde + 'T00:00:00Z')) / 86400000) + 1;
  }
  function problemaCal(f) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(f.desde || '')) return 'Falta la fecha inicial.';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(f.hasta || '')) return 'Falta la fecha final.';
    if (f.hasta < f.desde) return 'La fecha final es antes de la inicial.';
    if (diasDe(f.desde, f.hasta) > 60) return 'Son más de 60 días seguidos: revisa las fechas.';
    return '';
  }
  function rangoTxt(desde, hasta) {
    if (!desde) return '';
    if (!hasta || hasta === desde) return fechaCorta(desde) + ' ' + desde.slice(0, 4);
    return fechaCorta(desde) + (desde.slice(0, 4) !== hasta.slice(0, 4) ? ' ' + desde.slice(0, 4) : '') + ' – ' + fechaCorta(hasta) + ' ' + hasta.slice(0, 4);
  }
  // Días que se guardarían (cada día del rango, sin repetir).
  function diasCalendario() {
    var vistos = {}, filas = [];
    ((est.cal && est.cal.fechas) || []).forEach(function (f) {
      if (!f.incluir || problemaCal(f)) return;
      var p = f.desde.split('-'), d = new Date(Date.UTC(+p[0], +p[1] - 1, +p[2]));
      for (var n = 0; n < 61; n++) {
        var iso = d.toISOString().slice(0, 10);
        if (iso > f.hasta) break;
        if (!vistos[iso]) { vistos[iso] = true; filas.push({ fecha: iso, motivo: (f.nombre || 'Día sin clase').slice(0, 120) }); }
        d.setUTCDate(d.getUTCDate() + 1);
      }
    });
    return filas.sort(function (a, b) { return a.fecha < b.fecha ? -1 : 1; });
  }
  function guardarCalendario() {
    if (!est.cal || est.guardandoCal) return;
    var malas = est.cal.fechas.filter(function (f) { return f.incluir && problemaCal(f); });
    if (malas.length) { est.calErrorGuardar = 'Corrige las fechas marcadas en rojo antes de guardar.'; pintar(); return; }
    var filas = diasCalendario();
    if (!filas.length) { est.calErrorGuardar = 'No marcaste ningún día sin clase.'; pintar(); return; }
    if (filas.length > 400) { est.calErrorGuardar = 'Son demasiados días (' + filas.length + '). Desmarca lo que no sea de este cuatrimestre.'; pintar(); return; }
    est.guardandoCal = true; est.calErrorGuardar = ''; pintar();
    rest('dias_sin_clase', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: filas })
      .then(function () {
        est.cal = null; est.modo = 'ver'; est.verSinClase = true;
        try { localStorage.setItem(CLAVE_CAL, new Date().toISOString()); } catch (e) { /* sin espacio */ }
        aviso(filas.length === 1 ? 'Se guardó 1 día sin clase.' : 'Se guardaron ' + filas.length + ' días sin clase.');
        return cargar();
      }, function (e) { est.calErrorGuardar = (e && e.message) || 'No se pudieron guardar los días sin clase.'; })
      .then(function () { est.guardandoCal = false; pintar(); });
  }
  // Si el calendario dice otras fechas de inicio o fin de clases que las unidades de tus programas, se avisa (no se cambia nada).
  function avisoUnidades() {
    var c = est.cal; if (!c || (!c.inicio && !c.fin)) return '';
    var progs = [];
    try { if (typeof window.FullStatusProgramasMateria === 'function') progs = window.FullStatusProgramasMateria() || []; } catch (e) { progs = []; }
    var min = '', max = '';
    progs.forEach(function (p) { (p && p.unidades || []).forEach(function (u) {
      if (/^\d{4}-\d{2}-\d{2}$/.test(u.desde || '') && (!min || u.desde < min)) min = u.desde;
      if (/^\d{4}-\d{2}-\d{2}$/.test(u.hasta || '') && (!max || u.hasta > max)) max = u.hasta;
    }); });
    var partes = [];
    if (c.inicio && min && min < c.inicio && diasDe(min, c.inicio) < 120) partes.push('tus unidades empiezan el ' + fechaCorta(min) + ' y el calendario dice que las clases empiezan el ' + fechaCorta(c.inicio));
    if (c.fin && max && max > c.fin && diasDe(c.fin, max) < 120) partes.push('tus unidades terminan el ' + fechaCorta(max) + ' y el calendario dice que las clases terminan el ' + fechaCorta(c.fin));
    if (!partes.length) return '';
    var txt = partes.join('; ');
    return '<div class="hor-cal-aviso"><b>Revisa las fechas de tus unidades</b><p>' + esc(txt.charAt(0).toUpperCase() + txt.slice(1)) + '. Las fechas de cada unidad se cambian en Grupos (no se cambian solas).</p></div>';
  }

  // ------------------------------------------------------------------------------------------------- editar y guardar
  function choques(lista) {
    var r = [];
    for (var i = 0; i < lista.length; i++) for (var j = i + 1; j < lista.length; j++) {
      var a = lista[i], b = lista[j];
      if (a.dia === b.dia && a.inicio && a.fin && b.inicio && b.fin && minutos(a.inicio) < minutos(b.fin) && minutos(b.inicio) < minutos(a.fin)) r.push([i, j]);
    }
    return r;
  }
  function problemaFila(f) {
    if (!f.materia.trim()) return 'Falta la materia.';
    if (!claveGrupo(f.grupo)) return 'Falta el grupo.';
    if (!f.inicio || !f.fin) return 'Falta la hora.';
    if (minutos(f.fin) <= minutos(f.inicio)) return 'Termina antes de empezar.';
    return '';
  }
  function abrirEditor() {
    est.borrador = clases().map(function (f) { return Object.assign({ nueva: false, texto: '' }, f); });
    est.actividades = actividadesGuardadas().map(function (a) { return { dia: a.dia, inicio: a.inicio, fin: a.fin, nombre: a.materia, grupo: a.grupo, aula: a.aula, motivo: '', incluir: true }; });
    est.verActividades = est.actividades.length > 0;
    if (!est.borrador.length) est.borrador.push({ dia: 1, inicio: '07:00', fin: '09:00', materia: catalogoMaterias()[0] || '', grupo: '', aula: '', nueva: false, texto: '' });
    est.desdeGemini = false; est.dudas = []; est.unidos = 0; est.modo = 'editar'; est.errorGuardar = ''; pintar();
  }
  function guardar() {
    if (est.guardando || !est.borrador) return;
    var lista = est.borrador, incluidas = actividadesIncluidas();
    var malas = lista.map(problemaFila).filter(Boolean);
    if (malas.length) { est.errorGuardar = 'Revisa las clases marcadas en rojo: ' + malas[0]; pintar(); return; }
    if (choques(lista.concat(incluidas)).length) { est.errorGuardar = 'Hay horas que se enciman (marcadas en rojo). Corrige la hora o quita una.'; pintar(); return; }
    est.guardando = true; est.errorGuardar = ''; pintar();
    var filas = lista.map(function (f) { return { materia: f.materia.trim(), grupo: claveGrupo(f.grupo), dia: f.dia, inicio: f.inicio, fin: f.fin, aula: f.aula.trim(), tipo: 'clase' }; })
      .concat(incluidas.map(function (a) { return { materia: a.nombre.trim(), grupo: claveGrupo(a.grupo), dia: a.dia, inicio: a.inicio, fin: a.fin, aula: String(a.aula || '').trim(), tipo: 'actividad' }; }));
    rpc('horario_guardar', { p_filas: filas })
      .then(function (r) {
        est.modo = 'ver'; est.borrador = null; est.dudas = []; est.actividades = [];
        aviso('Horario guardado: ' + lista.length + (lista.length === 1 ? ' clase' : ' clases') + ' a la semana' + (incluidas.length ? ' y ' + incluidas.length + (incluidas.length === 1 ? ' actividad' : ' actividades') : '') + '.');
        return cargar();
      }, function (e) {
        est.errorGuardar = esFaltaTabla(e) ? 'El horario todavía no está listo en Supabase (falta aplicar el cambio de la base de datos).' : ((e && e.message) || 'No se pudo guardar el horario.');
      }).then(function () { est.guardando = false; pintar(); });
  }
  function actividadesIncluidas() {
    return (est.actividades || []).filter(function (a) { return a.incluir; }).map(function (a) { return Object.assign({ materia: a.nombre }, a); });
  }
  function borrarHorario() {
    confirmar('¿Borrar tu horario? Pasar lista y Clases dejarán de usarlo hasta que cargues otro.', function () {
      est.guardando = true; pintar();
      rpc('horario_guardar', { p_filas: [] }).then(function () { aviso('Horario borrado.'); return cargar(); }, function (e) { aviso((e && e.message) || 'No se pudo borrar.'); })
        .then(function () { est.guardando = false; pintar(); });
    });
  }

  // Días sin clase: un día o un rango (hasta 60 días), con su motivo.
  function agregarSinClase() {
    var desde = est.nuevoDesde, hasta = est.nuevoHasta || est.nuevoDesde, motivo = est.nuevoMotivo.trim().slice(0, 120);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(desde)) { aviso('Elige la fecha.'); return; }
    if (hasta < desde) { aviso('La fecha final es antes de la inicial.'); return; }
    var filas = [], p = desde.split('-'), d = new Date(Date.UTC(+p[0], +p[1] - 1, +p[2]));
    while (filas.length < 61) { var iso = d.toISOString().slice(0, 10); if (iso > hasta) break; filas.push({ fecha: iso, motivo: motivo }); d.setUTCDate(d.getUTCDate() + 1); }
    if (filas.length > 60) { aviso('Son demasiados días (máximo 60 a la vez).'); return; }
    est.guardandoDia = true; pintar();
    rest('dias_sin_clase', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: filas })
      .then(function () { est.nuevoDesde = ''; est.nuevoHasta = ''; est.nuevoMotivo = ''; aviso(filas.length === 1 ? 'Día sin clase agregado.' : filas.length + ' días sin clase agregados.'); return cargar(); },
        function (e) { aviso((e && e.message) || 'No se pudo guardar.'); })
      .then(function () { est.guardandoDia = false; pintar(); });
  }
  // «fecha» puede ser una fecha o varias separadas por coma (un periodo agrupado).
  function quitarSinClase(fecha) {
    var lista = String(fecha || '').split(',').filter(function (f) { return /^\d{4}-\d{2}-\d{2}$/.test(f); });
    if (!lista.length) return;
    var filtro = lista.length === 1 ? 'fecha=eq.' + lista[0] : 'fecha=in.(' + lista.join(',') + ')';
    rest('dias_sin_clase?' + filtro, { method: 'DELETE' })
      .then(function () { return cargar(); }, function (e) { aviso((e && e.message) || 'No se pudo quitar.'); });
  }
  // ¿Ya se cargó el calendario escolar? Sí, si se guardó desde aquí o si hay más días sin clase que los 2 descansos que
  // vienen de fábrica (también cuenta si los agregó a mano: la app ya sabe qué días no hay clase).
  var CLAVE_CAL = 'fsCalendarioCargado_v1';
  function calendarioCargado() {
    if (est.sinClase.length > 2) return true;
    try { return !!localStorage.getItem(CLAVE_CAL); } catch (e) { return false; }
  }
  function esCelular() { return document.documentElement.classList.contains('vista-celular') || window.innerWidth < 700; }
  function irAClases() { var t = document.getElementById('tabBtnClases'); if (t) t.click(); }
  // Días seguidos con el mismo motivo se ven como un solo periodo.
  function agruparSinClase() {
    var grupos = [];
    est.sinClase.slice().sort(function (a, b) { return a.fecha < b.fecha ? -1 : 1; }).forEach(function (d) {
      var g = grupos[grupos.length - 1];
      if (g && g.motivo === d.motivo && diasDe(g.hasta, d.fecha) === 2) { g.hasta = d.fecha; g.fechas.push(d.fecha); }
      else grupos.push({ desde: d.fecha, hasta: d.fecha, motivo: d.motivo, fechas: [d.fecha] });
    });
    return grupos;
  }

  // ------------------------------------------------------------------------------------------------- dibujo
  function colorDe(materia) {
    var cat = catalogoMaterias(), k = claveNombre(materia), i = cat.findIndex(function (m) { return claveNombre(m) === k; });
    return 'hor-c' + ((i < 0 ? 0 : i) % 5);
  }
  function htmlSemana() {
    var hoyDia = ((new Date().getDay() + 6) % 7) + 1, ahora = actual(new Date());
    var dias = [1, 2, 3, 4, 5].concat([6, 7].filter(function (d) { return est.filas.some(function (f) { return f.dia === d; }); }));
    var h = '<div class="hor-semana" style="--hor-cols:' + dias.length + '">';
    dias.forEach(function (d) {
      var del = est.filas.filter(function (f) { return f.dia === d; }).sort(function (a, b) { return minutos(a.inicio) - minutos(b.inicio); });
      h += '<div class="hor-dia' + (d === hoyDia ? ' hoy' : '') + '"><h4>' + DIAS[d] + (d === hoyDia ? '<span>Hoy</span>' : '') + '</h4>';
      if (!del.length) h += '<p class="hor-libre">Sin clases</p>';
      del.forEach(function (f) {
        if (f.tipo === 'actividad') {
          h += '<div class="hor-bloque hor-bloque-act"><b>' + esc(horaBonita(f.inicio)) + '–' + esc(horaBonita(f.fin)) + '</b><span class="hor-mat">' + esc(bonito(f.materia)) + '</span><span class="hor-det">Actividad' + (f.grupo ? ' · ' + esc(f.grupo) : '') + (f.aula ? ' · ' + esc(f.aula) : '') + '</span></div>';
          return;
        }
        var esAhora = ahora && ahora.dia === f.dia && ahora.inicio === f.inicio && ahora.grupo === f.grupo;
        h += '<div class="hor-bloque ' + colorDe(f.materia) + (esAhora ? ' ahora' : '') + '"><b>' + esc(horaBonita(f.inicio)) + '–' + esc(horaBonita(f.fin)) + (esAhora ? ' <span class="hor-ahora">Ahora</span>' : '') + '</b>' +
          '<span class="hor-mat" title="' + esc(bonito(f.materia)) + '">' + esc(corto(f.materia)) + '</span><span class="hor-det">' + esc(f.grupo) + (f.aula ? ' · ' + esc(f.aula) : '') + '</span></div>';
      });
      h += '</div>';
    });
    return h + '</div>';
  }
  function htmlTotales() {
    var mats = {}, orden = [];
    clases().forEach(function (f) { var k = claveNombre(f.materia) + '|' + f.grupo; if (!mats[k]) { mats[k] = { materia: f.materia, grupo: f.grupo, min: 0, n: 0 }; orden.push(k); } mats[k].min += minutos(f.fin) - minutos(f.inicio); mats[k].n++; });
    var acts = {}, ordenA = [];
    actividadesGuardadas().forEach(function (f) { var k = claveNombre(f.materia); if (!acts[k]) { acts[k] = { nombre: f.materia, min: 0 }; ordenA.push(k); } acts[k].min += minutos(f.fin) - minutos(f.inicio); });
    return '<ul class="hor-totales">' + orden.map(function (k) {
      var m = mats[k];
      return '<li><span class="hor-punto ' + colorDe(m.materia) + '"></span><b>' + esc(bonito(m.materia)) + ' · ' + esc(m.grupo) + '</b><span>' + m.n + (m.n === 1 ? ' clase' : ' clases') + ', ' + esc(duracionTxt(m.min)) + ' a la semana</span></li>';
    }).join('') + (ordenA.length ? '<li class="hor-totales-act"><span class="hor-punto hor-punto-act"></span><b>Actividades</b><span>' + ordenA.map(function (k) { return esc(bonito(acts[k].nombre)) + ' ' + esc(duracionTxt(acts[k].min)); }).join(', ') + ' (no cuentan como clases)</span></li>' : '') + '</ul>';
  }
  function htmlSinClase() {
    var h = '<div class="hor-sinclase"><h3>Días sin clase</h3><p class="helptext">En estas fechas Clases no pone sesiones y Pasar lista no abre grupos. Usa «Cargar calendario escolar» (arriba) para sacarlos del calendario, o agrégalos a mano.</p>';
    if (est.sinClase.length) {
      h += '<ul class="hor-dias">' + agruparSinClase().map(function (g) {
        var n = g.fechas.length;
        return '<li><span><b>' + esc(rangoTxt(g.desde, g.hasta)) + '</b>' + (g.motivo ? ' · ' + esc(g.motivo) : '') + (n > 1 ? ' <small>(' + n + ' días)</small>' : '') + '</span><button type="button" class="link-sutil hor-quitar-dia" data-hor-quitar-dia="' + esc(g.fechas.join(',')) + '">Quitar</button></li>';
      }).join('') + '</ul>';
    } else h += '<p class="empty">No hay días marcados.</p>';
    h += '<div class="hor-fila-dia"><div class="field"><label for="horDiaDesde">Desde</label><input type="date" id="horDiaDesde" value="' + esc(est.nuevoDesde) + '"></div>' +
      '<div class="field"><label for="horDiaHasta">Hasta (opcional)</label><input type="date" id="horDiaHasta" value="' + esc(est.nuevoHasta) + '"></div>' +
      '<div class="field hor-motivo"><label for="horDiaMotivo">Motivo</label><input type="text" id="horDiaMotivo" maxlength="120" placeholder="Ej. Vacaciones de Semana Santa" value="' + esc(est.nuevoMotivo) + '"></div>' +
      '<button type="button" class="btn secondary" data-hor="agregarDia"' + (est.guardandoDia ? ' disabled' : '') + '>' + (est.guardandoDia ? 'Guardando…' : 'Agregar') + '</button></div>';
    return h + '</div>';
  }
  function htmlEditor() {
    var lista = est.borrador || [], cat = catalogoMaterias(), incluidas = actividadesIncluidas();
    var ch = choques(lista.concat(incluidas)), conChoque = {};
    ch.forEach(function (p) { conChoque[p[0]] = true; conChoque[p[1]] = true; });
    var h = '<h2>' + (est.desdeGemini ? 'Revisa el horario detectado' : 'Editar mi horario') + '</h2>';
    if (est.desdeGemini) {
      h += '<p class="helptext hor-intro">Se detectaron ' + lista.length + (lista.length === 1 ? ' clase' : ' clases') + (est.periodo ? ' del periodo ' + esc(est.periodo) : '') + (est.unidos ? ' (se unieron ' + est.unidos + (est.unidos === 1 ? ' bloque seguido' : ' bloques seguidos') + ' de la misma clase)' : '') + '. Corrige lo que haga falta y guarda: nada se guarda hasta que tú lo digas.</p>';
    }
    if (est.dudas.length) h += '<div class="hor-dudas"><b>No se pudo leer bien</b><ul>' + est.dudas.map(function (d) { return '<li>' + esc(d) + '</li>'; }).join('') + '</ul><p>Revisa esas horas en tu horario y agrégalas a mano si hace falta.</p></div>';
    var nuevas = lista.filter(function (f) { return f.nueva; });
    if (nuevas.length) h += '<div class="hor-dudas"><b>Materias que no están en tus programas ni en tus grupos</b><p>' + nuevas.map(function (f) { return '«' + esc(f.materia) + '»'; }).filter(function (x, i, a) { return a.indexOf(x) === i; }).join(', ') + ': elige la correcta en la lista o déjala si es una materia nueva.</p></div>';
    if (ch.length) h += '<div class="hor-error-caja">Hay ' + ch.length + (ch.length === 1 ? ' par de clases que se enciman' : ' pares de clases que se enciman') + ' (en rojo). Corrige la hora o quita una.</div>';
    h += '<div class="hor-tabla" role="table" aria-label="Clases de la semana"><div class="hor-tr hor-th" role="row"><span>Día</span><span>Inicio</span><span>Fin</span><span>Materia</span><span>Grupo</span><span>Aula</span><span></span></div>';
    lista.forEach(function (f, i) {
      var prob = problemaFila(f), opciones = cat.slice();
      if (f.materia && !opciones.some(function (m) { return claveNombre(m) === claveNombre(f.materia); })) opciones.push(f.materia);
      h += '<div class="hor-tr' + (prob || conChoque[i] ? ' mala' : '') + '" role="row">' +
        '<label class="hor-td"><span>Día</span><select data-hor-campo="dia" data-i="' + i + '">' + [1, 2, 3, 4, 5, 6, 7].map(function (d) { return '<option value="' + d + '"' + (f.dia === d ? ' selected' : '') + '>' + DIAS[d] + '</option>'; }).join('') + '</select></label>' +
        '<label class="hor-td"><span>Inicio</span><input type="time" step="300" data-hor-campo="inicio" data-i="' + i + '" value="' + esc(f.inicio) + '"></label>' +
        '<label class="hor-td"><span>Fin</span><input type="time" step="300" data-hor-campo="fin" data-i="' + i + '" value="' + esc(f.fin) + '"></label>' +
        '<label class="hor-td hor-td-mat"><span>Materia</span><select data-hor-campo="materia" data-i="' + i + '">' + (f.materia ? '' : '<option value="">Elige…</option>') + opciones.map(function (m) { return '<option value="' + esc(m) + '"' + (claveNombre(m) === claveNombre(f.materia) ? ' selected' : '') + '>' + esc(bonito(m)) + '</option>'; }).join('') + '</select>' + (f.texto && claveNombre(f.texto) !== claveNombre(f.materia) ? '<small>En el horario: ' + esc(f.texto) + '</small>' : '') + '</label>' +
        '<label class="hor-td"><span>Grupo</span><input type="text" maxlength="20" data-hor-campo="grupo" data-i="' + i + '" value="' + esc(f.grupo) + '" placeholder="5A"></label>' +
        '<label class="hor-td"><span>Aula</span><input type="text" maxlength="80" data-hor-campo="aula" data-i="' + i + '" value="' + esc(f.aula) + '" placeholder="Lab. 3"></label>' +
        '<span class="hor-td hor-td-x"><button type="button" class="hor-x" data-hor-quitar="' + i + '" aria-label="Quitar esta clase">' + ICONO.quitar + '</button></span>' +
        (prob ? '<span class="hor-prob">' + esc(prob) + '</span>' : '') + '</div>';
    });
    h += '</div><button type="button" class="link-sutil hor-agregar" data-hor="agregarFila">+ Agregar clase</button>';
    h += htmlActividades(lista.length, conChoque);
    if (est.errorGuardar) h += '<p class="hor-error">' + esc(est.errorGuardar) + '</p>';
    h += '<div class="row hor-botones"><button class="btn" data-hor="guardar"' + (est.guardando ? ' disabled' : '') + '>' + (est.guardando ? 'Guardando…' : 'Guardar horario') + '</button>' +
      '<button class="btn secondary" data-hor="cancelar"' + (est.guardando ? ' disabled' : '') + '>Cancelar</button></div>';
    return h;
  }
  // Actividades complementarias: aparte, plegadas y sin marcar. Marcar = guardarla como «actividad».
  function htmlActividades(nClases, conChoque) {
    var acts = est.actividades || [];
    if (!acts.length) return '';
    var marcadas = acts.filter(function (a) { return a.incluir; }).length;
    var h = '<details class="hor-act"' + (est.verActividades ? ' open' : '') + '><summary><span>Actividades complementarias (' + acts.length + ')</span><small>' +
      (marcadas ? marcadas + (marcadas === 1 ? ' se guardará' : ' se guardarán') + ' en tu semana' : 'Se dejaron fuera porque no son clases') + '</small></summary>';
    h += '<p class="helptext">Estadías, proyectos, asesorías y tutorías no llevan pase de lista. Si marcas alguna, aparece en tu semana, pero no en Pasar lista, Clases ni en la app de tus alumnos.</p><ul class="hor-act-lista">';
    var k = 0;
    acts.forEach(function (a, i) {
      var idx = a.incluir ? nClases + (k++) : -1, choca = idx >= 0 && conChoque[idx];
      h += '<li' + (choca ? ' class="mala"' : '') + '><label><input type="checkbox" data-hor-act="' + i + '"' + (a.incluir ? ' checked' : '') + '><span><b>' + esc(DIAS[a.dia]) + ' ' + esc(horaBonita(a.inicio)) + '–' + esc(horaBonita(a.fin)) + ' · ' + esc(bonito(a.nombre)) + '</b>' +
        (a.grupo || a.aula ? '<small>' + esc([a.grupo, a.aula].filter(Boolean).join(' · ')) + '</small>' : '') + (a.motivo ? '<small>' + esc(a.motivo) + '</small>' : '') + (choca ? '<small class="hor-prob">Se encima con una clase.</small>' : '') + '</span></label></li>';
    });
    return h + '</ul></details>';
  }
  function htmlCalendario() {
    var c = est.cal, fs = c.fechas;
    var principales = [], otras = [];
    fs.forEach(function (f, i) { (f.principal ? principales : otras).push(i); });
    var filas = diasCalendario(), marcadasOtras = otras.filter(function (i) { return fs[i].incluir; }).length;
    var h = '<h2>Revisa el calendario detectado</h2>';
    h += '<p class="helptext hor-intro">Se detectaron ' + fs.length + (fs.length === 1 ? ' fecha' : ' fechas') + (c.periodo ? ' del periodo ' + esc(c.periodo) : '') +
      (c.inicio && c.fin ? ' (clases del ' + esc(rangoTxt(c.inicio, c.fin)) + ')' : '') + '. Marca los días sin clase y guarda: nada se guarda hasta que tú lo digas.</p>';
    if (c.dudas.length) h += '<div class="hor-dudas"><b>No se pudo leer bien</b><ul>' + c.dudas.map(function (d) { return '<li>' + esc(d) + '</li>'; }).join('') + '</ul><p>Revisa esas fechas en el calendario y agrégalas a mano si hace falta.</p></div>';
    h += avisoUnidades();
    h += '<h3 class="hor-cal-tit">Días sin clase (' + principales.length + ')</h3>';
    if (!principales.length) h += '<p class="empty">El calendario no marca días sin clase de aquí en adelante. Revisa las otras fechas abajo.</p>';
    else h += '<ul class="hor-cal-lista">' + principales.map(function (i) { return htmlFilaCal(fs[i], i, true); }).join('') + '</ul>';
    if (otras.length) {
      h += '<details class="hor-act hor-cal-otras"' + (c.verOtras ? ' open' : '') + '><summary><span>Otras fechas del calendario (' + otras.length + ')</span><small>' +
        (marcadasOtras ? marcadasOtras + (marcadasOtras === 1 ? ' marcada como día sin clase' : ' marcadas como días sin clase') : 'Evaluaciones, entregas y fechas que ya pasaron: normalmente sí hay clases') + '</small></summary>' +
        '<p class="helptext">Márcala solo si ese día no das clase.</p><ul class="hor-cal-lista">' + otras.map(function (i) { return htmlFilaCal(fs[i], i, false); }).join('') + '</ul></details>';
    }
    h += '<p class="hor-cal-total">' + (filas.length ? 'Se guardarán <b>' + filas.length + (filas.length === 1 ? ' día sin clase' : ' días sin clase') + '</b>. Los que ya tenías se quedan.' : 'No hay días marcados para guardar.') + '</p>';
    if (est.calErrorGuardar) h += '<p class="hor-error">' + esc(est.calErrorGuardar) + '</p>';
    h += '<div class="row hor-botones"><button class="btn" data-hor="guardarCal"' + (est.guardandoCal ? ' disabled' : '') + '>' + (est.guardandoCal ? 'Guardando…' : 'Guardar días sin clase') + '</button>' +
      '<button class="btn secondary" data-hor="cancelarCal"' + (est.guardandoCal ? ' disabled' : '') + '>Cancelar</button></div>';
    return h;
  }
  function htmlFilaCal(f, i, editable) {
    var prob = f.incluir ? problemaCal(f) : '', n = diasDe(f.desde, f.hasta);
    var etq = f.pasada ? 'Ya pasó' : TIPO_CAL[f.tipo];
    var abrir = editable && f.incluir && (f.editar || !!prob);
    var h = '<li class="hor-cal-fila' + (prob ? ' mala' : '') + (f.incluir ? '' : ' fuera') + '"><div class="hor-cal-cab"><label class="hor-cal-check"><input type="checkbox" data-cal-incluir="' + i + '"' + (f.incluir ? ' checked' : '') + '>' +
      '<span><span class="hor-cal-1"><b>' + esc(rangoTxt(f.desde, f.hasta)) + '</b>' + (n > 1 ? ' <small>·\u00a0' + n + '\u00a0días</small>' : '') + (editable ? '' : ' <small>·\u00a0' + esc(etq) + '</small>') + '</span><small>' + esc(f.nombre) + '</small></span></label>' +
      (editable && f.incluir && !abrir ? '<button type="button" class="link-sutil hor-cal-cambiar" data-cal-editar="' + i + '">Cambiar</button>' : '') + '</div>';
    if (abrir) {
      h += '<div class="hor-cal-campos"><label class="hor-td"><span>Desde</span><input type="date" data-cal-campo="desde" data-i="' + i + '" value="' + esc(f.desde) + '"></label>' +
        '<label class="hor-td"><span>Hasta</span><input type="date" data-cal-campo="hasta" data-i="' + i + '" value="' + esc(f.hasta) + '"></label>' +
        '<label class="hor-td hor-cal-nombre"><span>Motivo</span><input type="text" maxlength="120" data-cal-campo="nombre" data-i="' + i + '" value="' + esc(f.nombre) + '"></label></div>';
    }
    if (prob) h += '<span class="hor-prob">' + esc(prob) + '</span>';
    return h + '</li>';
  }
  // Pasos para empezar el cuatrimestre: solo mientras falte algo.
  function htmlPasos() {
    var conHorario = clases().length > 0, conCal = calendarioCargado();
    if (conHorario && conCal) return '';
    var paso = function (hecho, n, titulo, texto) {
      return '<li class="' + (hecho ? 'hecho' : '') + '"><span class="hor-paso-n" aria-hidden="true">' + (hecho ? '✓' : n) + '</span><span><b>' + esc(titulo) + '</b><small>' + esc(texto) + '</small></span></li>';
    };
    return '<div class="hor-pasos"><b class="hor-pasos-tit">Para empezar el cuatrimestre</b><ol>' +
      paso(conHorario, 1, conHorario ? 'Horario guardado' : 'Carga tu horario', conHorario ? clases().length + (clases().length === 1 ? ' clase' : ' clases') + ' a la semana.' : 'Foto o PDF: de ahí salen el grupo de Pasar lista y la fecha y duración de cada clase.') +
      paso(conCal, 2, conCal ? 'Calendario escolar cargado' : 'Carga el calendario escolar', conCal ? est.sinClase.length + ' días sin clase.' : 'Así la app no planea clases en vacaciones ni días festivos.') +
      paso(false, 3, 'Prepara tus clases', 'En la pestaña «Clases», cada clase sale para una sesión de tu horario.') +
      '</ol>' + (conHorario ? '<button type="button" class="link-sutil hor-link" data-hor="irClases">Ir a Clases</button>' : '') + '</div>';
  }
  // La clase de ahora, o la siguiente (sin abrir la semana).
  function htmlAhora() {
    if (!clases().length) return '';
    var a = actual(new Date());
    if (a) return '<p class="hor-ahora-linea"><span class="hor-ahora">Ahora</span> ' + esc(bonito(a.materia)) + ' · ' + esc(a.grupo) + ' · ' + esc(horaBonita(a.inicio)) + '–' + esc(horaBonita(a.fin)) + (a.aula ? ' · ' + esc(a.aula) : '') + '</p>';
    var s = siguiente(new Date());
    if (!s) return '';
    var hoy = s.fecha === isoDe(new Date()), per = periodo(), antes = per.desde && isoDe(new Date()) < per.desde;
    return '<p class="hor-ahora-linea"><span class="hor-sig">' + (antes ? 'Primera clase' : 'Siguiente') + '</span> ' + (hoy ? 'hoy' : esc(fechaCorta(s.fecha))) + ' · ' + esc(bonito(s.materia)) + ' · ' + esc(s.grupo) + ' · ' + esc(horaBonita(s.inicio)) + '–' + esc(horaBonita(s.fin)) + (s.aula ? ' · ' + esc(s.aula) : '') + '</p>';
  }
  function htmlVer() {
    var nCl = clases().length, nAct = actividadesGuardadas().length;
    var h = '<h2>Mi horario' + (nCl ? ' <span class="hor-cuenta">' + nCl + (nCl === 1 ? ' clase' : ' clases') + ' a la semana' + (nAct ? ' + ' + nAct + (nAct === 1 ? ' actividad' : ' actividades') : '') + '</span>' : '') + '</h2>';
    if (!listo()) return h + '<p class="empty">Falta cargar supabase-asistencias.js.</p>';
    if (est.sinTabla) h += '<p class="hor-error">El horario todavía no está listo en Supabase: falta aplicar el cambio de la base de datos.</p>';
    if (est.error) h += '<p class="hor-error">' + esc(est.error) + ' <button type="button" class="link-sutil" data-hor="recargar">Reintentar</button></p>';
    if (!haySesion()) h += '<p class="helptext">Inicia sesión en «☁ Alumnos» para cargar o cambiar tu horario.' + (est.filas.length ? ' Mientras, se ve la copia guardada en este equipo.' : '') + '</p>';
    if (est.leyendo) {
      h += '<div class="hor-leyendo"><span class="hor-pulso">' + ICONO.chispa + '</span><div><b>Leyendo tu horario…</b><span><span id="horSeg">' + Math.round((Date.now() - est.inicio) / 1000) + ' s</span>' + (est.archivo ? ' · ' + esc(est.archivo) : '') + '</span><small class="hor-espera">Puede tardar hasta 2 minutos. No cierres la app ni apagues la pantalla mientras lee.</small></div></div>';
    }
    if (est.errorLeer && !est.leyendo) {
      h += '<p class="hor-error">' + esc(est.errorLeer) + '</p>';
      if (est.dudas.length) h += '<div class="hor-dudas"><ul>' + est.dudas.map(function (d) { return '<li>' + esc(d) + '</li>'; }).join('') + '</ul></div>';
    }
    if (est.calLeyendo) {
      h += '<div class="hor-leyendo"><span class="hor-pulso">' + ICONO.chispa + '</span><div><b>Leyendo el calendario…</b><span><span id="horCalSeg">' + Math.round((Date.now() - est.calInicio) / 1000) + ' s</span>' + (est.calArchivo ? ' · ' + esc(est.calArchivo) : '') + '</span><small class="hor-espera">Puede tardar hasta 2 minutos. No cierres la app ni apagues la pantalla mientras lee.</small></div></div>';
    }
    if (est.calError && !est.calLeyendo) {
      h += '<p class="hor-error hor-cal-error">' + esc(est.calError) + '</p>';
      if (est.calDudas.length) h += '<div class="hor-dudas"><ul>' + est.calDudas.map(function (d) { return '<li>' + esc(d) + '</li>'; }).join('') + '</ul></div>';
    }
    var pasos = haySesion() && !est.leyendo && !est.calLeyendo ? htmlPasos() : '';
    h += pasos;
    if (est.filas.length) {
      var abierta = est.verSemana === null ? !esCelular() : est.verSemana;
      h += htmlAhora();
      h += '<details class="hor-semana-det"' + (abierta ? ' open' : '') + '><summary><span>Ver mi semana</span></summary>' + htmlSemana() + htmlTotales() + '</details>';
    } else if (!est.leyendo && !pasos) {
      h += '<p class="helptext hor-intro">Toma una foto o una captura de tu horario (o elige el PDF de la universidad). La app lo lee, lo acomoda por día y hora, y tú lo revisas antes de guardarlo. Con él, Pasar lista abre el grupo que te toca y Clases sabe la fecha y la duración de cada sesión. Carga también el calendario escolar para que la app sepa qué días no hay clases.</p>';
    }
    if (haySesion()) {
      h += '<div class="row hor-botones">' +
        '<label class="btn hor-subir' + (est.leyendo || est.calLeyendo ? ' deshabilitado' : '') + '">' + ICONO.subir + '<span>' + (est.filas.length ? 'Cargar otro horario' : 'Cargar horario (foto o PDF)') + '</span><input type="file" id="horArchivo" accept="image/*,application/pdf"' + (est.leyendo || est.calLeyendo ? ' disabled' : '') + '></label>' +
        // 30/dic/2026: a la vista (antes estaba dentro de «Días sin clase» y no se encontraba).
        '<label class="btn hor-subir hor-subir-sec' + (est.leyendo || est.calLeyendo ? ' deshabilitado' : '') + '">' + ICONO.subir + '<span>Cargar calendario escolar</span><input type="file" id="horCalArchivo" accept="image/*,application/pdf"' + (est.leyendo || est.calLeyendo ? ' disabled' : '') + '></label>' +
        '<button type="button" class="btn secondary" data-hor="editar"' + (est.leyendo ? ' disabled' : '') + '>' + (est.filas.length ? 'Editar' : 'Escribirlo a mano') + '</button>' +
        '<button type="button" class="btn secondary" data-hor="verSinClase" aria-expanded="' + est.verSinClase + '">Días sin clase' + (est.sinClase.length ? ' (' + est.sinClase.length + ')' : '') + '</button></div>';
      if (est.verNotas || est.notas) h += '<div class="field hor-notas"><label for="horNotas">Indicaciones para leerlo (opcional)</label><input type="text" id="horNotas" maxlength="600" placeholder="Ej. Lo de los martes es en el Lab. 2 · En el calendario, lo verde es vacaciones" value="' + esc(est.notas) + '"></div>';
      else h += '<button type="button" class="link-sutil hor-link" data-hor="notas">+ Indicaciones para leerlo</button>';
      h += '<p class="helptext hor-privado">Para leer tu horario o tu calendario, la app manda el archivo a Google Gemini (gratis); con el horario van también los nombres de tus materias y grupos. Google puede usarlo para mejorar sus modelos: no subas listas de alumnos.</p>';
      if (est.filas.length) h += '<button type="button" class="link-sutil hor-borrar" data-hor="borrar">Borrar horario</button>';
    }
    if (est.verSinClase) h += htmlSinClase();
    return h;
  }
  function pintar() {
    if (!raiz || !raiz.isConnected) return;
    var foco = document.activeElement && raiz.contains(document.activeElement) ? document.activeElement : null;
    var focoSel = foco ? (foco.id ? '#' + foco.id : (foco.getAttribute('data-hor-campo') ? '[data-hor-campo="' + foco.getAttribute('data-hor-campo') + '"][data-i="' + foco.getAttribute('data-i') + '"]' :
      (foco.getAttribute('data-cal-campo') ? '[data-cal-campo="' + foco.getAttribute('data-cal-campo') + '"][data-i="' + foco.getAttribute('data-i') + '"]' : null))) : null;
    raiz.innerHTML = est.modo === 'editar' && est.borrador ? htmlEditor() : (est.modo === 'calendario' && est.cal ? htmlCalendario() : htmlVer());
    if (focoSel) { var f = raiz.querySelector(focoSel); if (f && f.focus) { try { f.focus(); } catch (e) { /* nada */ } } }
  }

  // ------------------------------------------------------------------------------------------------- eventos
  function alClic(ev) {
    var b = ev.target.closest('[data-hor],[data-hor-quitar],[data-hor-quitar-dia],[data-cal-editar]');
    if (!b || !raiz.contains(b) || b.disabled) return;
    if (b.hasAttribute('data-cal-editar') && est.cal) { var fe = est.cal.fechas[Number(b.getAttribute('data-cal-editar'))]; if (fe) fe.editar = true; pintar(); var ce = raiz.querySelector('[data-cal-campo="desde"][data-i="' + b.getAttribute('data-cal-editar') + '"]'); if (ce) ce.focus(); return; }
    if (b.hasAttribute('data-hor-quitar')) { est.borrador.splice(Number(b.getAttribute('data-hor-quitar')), 1); pintar(); return; }
    if (b.hasAttribute('data-hor-quitar-dia')) { quitarSinClase(b.getAttribute('data-hor-quitar-dia')); return; }
    var acc = b.getAttribute('data-hor');
    if (acc === 'editar') abrirEditor();
    else if (acc === 'cancelar') {
      var cerrar = function () { est.modo = 'ver'; est.borrador = null; est.dudas = []; est.actividades = []; est.errorGuardar = ''; pintar(); };
      if (est.desdeGemini) confirmar('¿Descartar el horario detectado? No se guardó nada.', cerrar); else cerrar();
    }
    else if (acc === 'guardar') guardar();
    else if (acc === 'agregarFila') {
      var ult = est.borrador[est.borrador.length - 1];
      est.borrador.push({ dia: ult ? ult.dia : 1, inicio: ult ? ult.fin : '07:00', fin: '', materia: ult ? ult.materia : '', grupo: ult ? ult.grupo : '', aula: ult ? ult.aula : '', nueva: false, texto: '' });
      pintar();
    }
    else if (acc === 'verSinClase') { est.verSinClase = !est.verSinClase; pintar(); }
    else if (acc === 'agregarDia') agregarSinClase();
    else if (acc === 'guardarCal') guardarCalendario();
    else if (acc === 'cancelarCal') confirmar('¿Descartar el calendario detectado? No se guardó nada.', function () { est.cal = null; est.modo = 'ver'; est.calErrorGuardar = ''; pintar(); });
    else if (acc === 'notas') { est.verNotas = true; pintar(); var n = document.getElementById('horNotas'); if (n) n.focus(); }
    else if (acc === 'borrar') borrarHorario();
    else if (acc === 'recargar') cargar();
    else if (acc === 'irClases') irAClases();
  }
  function alEscribir(ev) {
    var t = ev.target, i = t.getAttribute('data-i'), campo = t.getAttribute('data-hor-campo');
    if (campo && est.borrador && est.borrador[i]) {
      var f = est.borrador[i];
      if (campo === 'dia') f.dia = Number(t.value) || 1;
      else if (campo === 'materia') { f.materia = t.value; f.nueva = !catalogoMaterias().some(function (m) { return claveNombre(m) === claveNombre(t.value); }); }
      else f[campo] = t.value;
      return;
    }
    var cc = t.getAttribute('data-cal-campo');
    if (cc && est.cal && est.cal.fechas[i]) { est.cal.fechas[i][cc] = t.value; return; }
    if (t.id === 'horNotas') est.notas = t.value;
    else if (t.id === 'horDiaDesde') est.nuevoDesde = t.value;
    else if (t.id === 'horDiaHasta') est.nuevoHasta = t.value;
    else if (t.id === 'horDiaMotivo') est.nuevoMotivo = t.value;
  }
  function alCambiar(ev) {
    var t = ev.target;
    if (t.hasAttribute('data-hor-act')) { var a = est.actividades[Number(t.getAttribute('data-hor-act'))]; if (a) a.incluir = t.checked; est.verActividades = true; est.errorGuardar = ''; pintar(); return; }
    if (t.id === 'horArchivo') { var file = t.files && t.files[0]; t.value = ''; if (file) leerConGemini(file); return; }
    if (t.id === 'horCalArchivo') { var fc = t.files && t.files[0]; t.value = ''; if (fc) leerCalendario(fc); return; }
    if (t.hasAttribute('data-cal-incluir') && est.cal) { var fi = est.cal.fechas[Number(t.getAttribute('data-cal-incluir'))]; if (fi) fi.incluir = t.checked; if (!fi.principal) est.cal.verOtras = true; est.calErrorGuardar = ''; pintar(); return; }
    if (t.getAttribute('data-cal-campo')) { alEscribir(ev); est.calErrorGuardar = ''; pintar(); return; }
    alEscribir(ev);
    // Al terminar de editar una fila se repinta para marcar en rojo lo que esté mal (y se quita el aviso viejo de guardar).
    if (t.getAttribute('data-hor-campo')) { est.errorGuardar = ''; pintar(); }
  }
  function montarTarjeta(el) {
    if (!el) return;
    if (raiz !== el) {
      raiz = el;
      el.addEventListener('toggle', function (ev) {
        if (!ev.target || !ev.target.classList) return;
        if (ev.target.classList.contains('hor-cal-otras')) { if (est.cal) est.cal.verOtras = ev.target.open; }
        else if (ev.target.classList.contains('hor-semana-det')) est.verSemana = ev.target.open;
        else if (ev.target.classList.contains('hor-act')) est.verActividades = ev.target.open;
      }, true);
      el.addEventListener('click', alClic);
      el.addEventListener('input', alEscribir);
      el.addEventListener('change', alCambiar);
    }
    pintar();
    if (!est.cargadoUnaVez && !est.cargando && haySesion()) cargar();
  }

  leerCache();
  // Al abrir la app: en cuanto haya sesión se trae el horario de Supabase (sin bloquear nada).
  (function intentar(n) {
    if (est.cargadoUnaVez || n > 20) return;
    if (haySesion()) { cargar(); return; }
    setTimeout(function () { intentar(n + 1); }, 1500);
  })(0);

  window.FullStatusHorario = {
    montarTarjeta: montarTarjeta, cargar: cargar,
    sesiones: function () { return clases(); },
    actividades: function () { return actividadesGuardadas(); },
    deMateria: deMateria, grupos: grupos, fechas: fechas, actual: actual, siguiente: siguiente,
    sinClase: function () { return est.sinClase.slice(); },
    claveGrupo: claveGrupo, resumenMateria: resumenMateria, calendarioCargado: calendarioCargado, periodo: periodo, textoSesion: textoSesion, fechaCorta: fechaCorta, duracionTxt: duracionTxt, horaBonita: horaBonita,
    _estado: est
  };
  avisarCambio();
})();
