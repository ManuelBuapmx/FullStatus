(function(){
  "use strict";

  // =========================================================
  // ESCUELAS (pantalla de inicio)
  // Cada escuela tiene su propio estado, cambios pendientes, caché del Excel
  // y archivo de Drive. La escuela "original" conserva las claves de siempre
  // (sin sufijo) para no perder los datos existentes.
  // =========================================================
  var ESCUELAS_KEY = "fullstatusEscuelas_v1";
  var ESCUELA_SESION_KEY = "fullstatusEscuelaSesion_v1";
  var SHEET_ID_ESCUELA_ORIGINAL = "1MyLylWU_26VzjMI8t3JZzDiDkcvsiYTi";
  var CACHE_DB_NOMBRE = "integratorium_cache_v1";
  // PRISMAL MESH (12/dic/2026): CICLO ESCOLAR. Marca de ESTE equipo con el último ciclo cerrado (o limpiado aquí):
  // {id, nombre, cerradoEn, excels:[ids de Drive de ese ciclo]}. Ver la sección «CICLO ESCOLAR».
  var CICLO_KEY = "fullstatusCiclo_v1";
  function leerCicloLocal(){ try{ var c = JSON.parse(localStorage.getItem(CICLO_KEY) || "null"); return c && c.id ? c : null; }catch(e){ return null; } }
  function guardarCicloLocal(c){ try{ localStorage.setItem(CICLO_KEY, JSON.stringify(c)); }catch(e){} }

  function guardarEscuelas(lista){ localStorage.setItem(ESCUELAS_KEY, JSON.stringify(lista)); }
  function cargarEscuelas(){
    var lista = null;
    try{ lista = JSON.parse(localStorage.getItem(ESCUELAS_KEY)); }catch(e){}
    if(!Array.isArray(lista) || !lista.length){
      lista = [{id:"principal", nombre:"Escuela 1", driveFileId: localStorage.getItem("listaAsistenciaDriveFileId_v1") || SHEET_ID_ESCUELA_ORIGINAL, original:true}];
      guardarEscuelas(lista);
    }
    return lista;
  }
  // PRISMAL MESH: nombres de escuela guardados en Supabase (tabla escuelas). La lista local solo vive en este equipo y,
  // si se reinicia, vuelve a «Escuela 1»; así se recupera el nombre real sin iniciar sesión. Función pública de SOLO
  // LECTURA (nombres_escuelas): devuelve id y nombre, nunca el archivo de Drive. La clave es la pública (anon) de siempre.
  var SUPABASE_URL_ESCUELAS = "https://juvqvshcfsrtscvzluaa.supabase.co";
  var SUPABASE_CLAVE_PUBLICA = "sb_publishable_IYf3ISEUGCRGKEM2Bnq1UQ_qFkBHvk5";
  function traerNombresEscuelas(){
    return fetch(SUPABASE_URL_ESCUELAS + "/rest/v1/rpc/nombres_escuelas", {
      method: "POST",
      headers: {apikey: SUPABASE_CLAVE_PUBLICA, "Content-Type": "application/json"},
      body: "{}"
    }).then(function(r){ return r.ok ? r.json() : []; })
      .then(function(l){ return Array.isArray(l) ? l : []; })
      .catch(function(){ return []; });
  }
  // Solo reemplaza el nombre por defecto («Escuela 1», «Escuela 2»…): un nombre que tú escribiste nunca se pisa.
  function adoptarNombresEscuelas(lista, remotas){
    var cambio = false;
    lista.forEach(function(e){
      var r = remotas.find(function(x){ return x && x.id === e.id; });
      if(r && r.nombre && /^\s*Escuela\s*\d*\s*$/i.test(e.nombre) && r.nombre !== e.nombre){ e.nombre = r.nombre; cambio = true; }
    });
    return cambio;
  }
  function sufijoEscuela(e){ return e.original ? "" : "__" + e.id; }
  function extraerIdDrive(texto){
    var t = String(texto || "").trim();
    var m = t.match(/\/d\/([A-Za-z0-9_-]{15,})/) || t.match(/[?&]id=([A-Za-z0-9_-]{15,})/);
    if(m) return m[1];
    return /^[A-Za-z0-9_-]{15,}$/.test(t) ? t : "";
  }
  function borrarCacheEscuela(clave){
    try{
      var req = indexedDB.open(CACHE_DB_NOMBRE, 1);
      req.onupgradeneeded = function(){ req.result.createObjectStore("archivos"); };
      req.onsuccess = function(){ try{ req.result.transaction("archivos", "readwrite").objectStore("archivos").delete(clave); }catch(e){} };
    }catch(e){}
  }
  function mostrarSelectorEscuelas(){
    var nav = document.querySelector("nav.tabs"); if(nav) nav.style.display = "none";
    var conn = document.querySelector(".conn"); if(conn) conn.style.display = "none";
    var panel = document.getElementById("panelContent");
    function entrar(id){
      try{ sessionStorage.setItem(ESCUELA_SESION_KEY, id); }catch(e){}
      location.reload();
    }
    function pintar(){
      var html = '<div class="card"><div class="eyebrow">Inicio</div><h2>¿En qué escuela vas a trabajar?</h2>';
      html += '<p class="helptext" style="margin-top:0;">Cada escuela tiene sus propios grupos, asistencias y archivo de Drive.</p>';
      html += '<ul class="escuelas">';
      escuelas.forEach(function(e){
        html += '<li><button class="btn escuela-entrar" data-escuela-entrar="'+esc(e.id)+'">'+esc(e.nombre)+'</button>';
        html += '<button class="link-sutil" data-escuela-renombrar="'+esc(e.id)+'">Renombrar</button>';
        html += '<button class="btn danger" data-escuela-quitar="'+esc(e.id)+'"'+(escuelas.length < 2 ? ' disabled' : '')+'>Quitar</button></li>';
      });
      html += '</ul></div>';
      html += '<div class="card"><h2>Agregar otra escuela</h2>';
      html += '<div class="row" style="align-items:flex-end;">';
      html += '<div class="field" style="flex:1;min-width:200px;margin-bottom:0;"><label for="escuelaNombre">Nombre de la escuela</label><input type="text" id="escuelaNombre" maxlength="60" placeholder="Ej. Escuela 2"></div>';
      html += '<div class="field" style="flex:2;min-width:240px;margin-bottom:0;"><label for="escuelaDrive">Enlace o ID del Excel en Drive</label><input type="text" id="escuelaDrive" placeholder="https://docs.google.com/spreadsheets/d/..."></div>';
      html += '<button class="btn" id="btnEscuelaAgregar">Agregar escuela</button></div>';
      html += '<p class="helptext">Cada escuela usa su propio Excel institucional. Pega el enlace de ese archivo en Drive.</p></div>';
      panel.innerHTML = html;

      panel.querySelectorAll("[data-escuela-entrar]").forEach(function(b){
        b.addEventListener("click", function(){ entrar(b.getAttribute("data-escuela-entrar")); });
      });
      panel.querySelectorAll("[data-escuela-renombrar]").forEach(function(b){
        b.addEventListener("click", function(){
          var e = escuelas.find(function(x){ return x.id === b.getAttribute("data-escuela-renombrar"); });
          if(!e) return;
          pedirTexto('Nuevo nombre para "'+e.nombre+'":', function(nombre){
            nombre = nombre.trim();
            if(!nombre) return;
            e.nombre = nombre; guardarEscuelas(escuelas); pintar();
          });
        });
      });
      panel.querySelectorAll("[data-escuela-quitar]").forEach(function(b){
        b.addEventListener("click", function(){
          var e = escuelas.find(function(x){ return x.id === b.getAttribute("data-escuela-quitar"); });
          if(!e || escuelas.length < 2) return;
          confirmar('¿Quitar "'+e.nombre+'" de este equipo? Se borran sus grupos y asistencias guardados aquí (el Excel de Drive no se toca). No se puede deshacer.', function(){
            var suf = sufijoEscuela(e);
            localStorage.removeItem("listaAsistenciaData_v2" + suf);
            localStorage.removeItem("listaAsistenciaCambiosPendientes_v1" + suf);
            localStorage.removeItem("listaAsistenciaDriveFileId_v1" + suf);
            borrarCacheEscuela("institucional" + suf);
            escuelas = escuelas.filter(function(x){ return x.id !== e.id; });
            guardarEscuelas(escuelas); pintar();
          });
        });
      });
      document.getElementById("btnEscuelaAgregar").addEventListener("click", function(){
        var nombre = document.getElementById("escuelaNombre").value.trim();
        var idDrive = extraerIdDrive(document.getElementById("escuelaDrive").value);
        if(!nombre){ showToast("Escribe el nombre de la escuela."); return; }
        if(!idDrive){ showToast("Pega el enlace (o el ID) del Excel de esa escuela en Drive."); return; }
        if(escuelas.some(function(x){ return x.nombre.trim().toLowerCase() === nombre.toLowerCase(); })){ showToast("Ya existe una escuela con ese nombre."); return; }
        var nueva = {id: uid(), nombre: nombre, driveFileId: idDrive};
        escuelas.push(nueva); guardarEscuelas(escuelas);
        entrar(nueva.id);
      });
    }
    pintar();
    traerNombresEscuelas().then(function(rem){
      if(adoptarNombresEscuelas(escuelas, rem)){ guardarEscuelas(escuelas); pintar(); }
    });
  }

  // Acomodar la ventana (solo en la app de escritorio): botones de media pantalla y doble clic en el
  // encabezado para maximizar/restaurar. La barra de título es del propio programa, y Windows no reconoce
  // el arrastre a la orilla, así que estos controles hacen lo mismo de forma directa.
  (function acomodoVentana(){
    var api = window.fullstatusVentana;
    if(!api || !api.acomodar) return;
    var caja = document.getElementById("ventanaAcomodo");
    if(caja){
      caja.hidden = false;
      caja.addEventListener("click", function(ev){
        var b = ev.target.closest("[data-acomodo]");
        if(b) api.acomodar(b.getAttribute("data-acomodo"));
      });
    }
    var enc = document.querySelector("header.top");
    if(enc) enc.addEventListener("dblclick", function(ev){
      if(!ev.target.closest("button, a, input, select")) api.acomodar("maximizar");
    });
  })();

  var escuelas = cargarEscuelas();
  var escuelaActual = null;
  try{
    var idSesionEscuela = sessionStorage.getItem(ESCUELA_SESION_KEY);
    escuelaActual = escuelas.find(function(e){ return e.id === idSesionEscuela; }) || null;
  }catch(e){}
  // Sin escuela elegida en esta sesión: se muestra la pantalla de inicio y no se arranca la app.
  if(!escuelaActual){ mostrarSelectorEscuelas(); return; }
  var SUF = sufijoEscuela(escuelaActual);
  // APK de Admin (lo marca scripts/preparar-www.cjs del repo FullStatus-Admin-Android): sin Google Drive.
  var ES_APK = !!document.querySelector('meta[name="fullstatus-plataforma"]');
  var STORAGE_KEY = "listaAsistenciaData_v2" + SUF;
  var PENDIENTES_KEY = "listaAsistenciaCambiosPendientes_v1" + SUF;
  var CACHE_KEY = "institucional" + SUF;
  document.title = "FullStatus — " + escuelaActual.nombre;
  var ESTADOS = ["P","A","R"];
  var ESTADO_VALOR_EXPORT = {P:1, A:0, R:2};

  function uid(){ return Date.now().toString(36) + Math.random().toString(36).slice(2,8); }
  function todayISO(){
    var d = new Date();
    return d.getFullYear() + "-" + String(d.getMonth()+1).padStart(2,"0") + "-" + String(d.getDate()).padStart(2,"0");
  }
  function displayFecha(iso){
    var p = iso.split("-");
    return p.length===3 ? p[2]+"/"+p[1]+"/"+p[0] : iso;
  }
  function excelFechaSerial(iso){
    var partes = iso.split("-").map(Number);
    return (Date.UTC(partes[0], partes[1]-1, partes[2]) / 86400000) + 25569;
  }
  function parseFechaMX(value){
    var match = String(value).trim().match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
    if(!match) return null;
    var day = Number(match[1]), month = Number(match[2]), year = Number(match[3]);
    var date = new Date(year, month-1, day);
    if(date.getFullYear() !== year || date.getMonth() !== month-1 || date.getDate() !== day) return null;
    return year + "-" + String(month).padStart(2,"0") + "-" + String(day).padStart(2,"0");
  }
  function esc(s){
    return String(s).replace(/[&<>"']/g, function(c){ return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]; });
  }

  function defaultState(){ return { grupos: [], grupoActivoId: null, asistencias: {}, justificantes: {}, hojasPorEliminar: [], fechasVacias: {} }; }
  // Si lo guardado no se puede leer, se conserva una copia aparte antes de que el siguiente guardado lo sobrescriba.
  function respaldarEstadoIlegible(raw){
    try{
      var clave = STORAGE_KEY + "_ilegible_" + Date.now();
      localStorage.setItem(clave, raw);
      setTimeout(function(){ try{ showToast("Los datos guardados no se pudieron leer. Se conservó una copia en este equipo (" + clave + ")."); }catch(e){} }, 1500);
    }catch(e){}
  }
  function loadState(){
    var raw = null;
    try{
      raw = localStorage.getItem(STORAGE_KEY);
      if(!raw) return defaultState();
      var parsed = JSON.parse(raw);
      if(!parsed || !parsed.grupos){ respaldarEstadoIlegible(raw); return defaultState(); }
      if(!parsed.justificantes) parsed.justificantes = {};
      if(!parsed.asistencias) parsed.asistencias = {};
      if(!Array.isArray(parsed.hojasPorEliminar)) parsed.hojasPorEliminar = [];
      if(!parsed.fechasVacias) parsed.fechasVacias = {};
      purgarFechasVacias(parsed);
      return parsed;
    }catch(e){ if(raw) respaldarEstadoIlegible(raw); return defaultState(); }
  }
  // Versiones anteriores creaban (y guardaban) un registro vacío de "hoy" con
  // solo seleccionar un grupo, lo que luego generaba una columna de fecha vacía
  // en el Excel. Al cargar, se eliminan esos registros sin ninguna marca para
  // que no vuelvan a aparecer como fechas del grupo.
  function purgarFechasVacias(estado){
    Object.keys(estado.asistencias || {}).forEach(function(grupoId){
      var porFecha = estado.asistencias[grupoId] || {};
      Object.keys(porFecha).forEach(function(fecha){
        if(!porFecha[fecha] || Object.keys(porFecha[fecha]).length === 0) delete porFecha[fecha];
      });
    });
  }
  function saveState(markPending){
    if(cicloLimpiando) return;   // cierre de ciclo: la memoria tiene los grupos viejos y la página está por recargarse
    var datos = JSON.stringify(state);
    function escribir(){
      localStorage.setItem(STORAGE_KEY, datos);
      if(markPending !== false && !ES_APK){   // en el APK no hay Drive: lo sube Windows al recibirlo
        cambiosPendientes = true;
        localStorage.setItem(PENDIENTES_KEY, "1");
        if(document.getElementById("connText")) updateConn();
      }
    }
    try{ escribir(); guardadoFallido = false; programarSyncEquipos(); return; }
    catch(e){}
    // Sin espacio: se liberan las copias de datos ilegibles (ver loadState) y se reintenta una vez.
    try{
      Object.keys(localStorage).filter(function(k){ return k.indexOf(STORAGE_KEY + "_ilegible_") === 0; })
        .forEach(function(k){ localStorage.removeItem(k); });
      escribir();
      guardadoFallido = false;
      programarSyncEquipos();
      return;
    }catch(e){}
    guardadoFallido = true;
    showToast("¡NO SE PUDO GUARDAR en este dispositivo! (¿sin espacio o modo privado?) Exporta o sincroniza tus datos antes de cerrar.", 10000);
  }
  var guardadoFallido = false;
  window.addEventListener("beforeunload", function(ev){
    if(guardadoFallido){ ev.preventDefault(); ev.returnValue = ""; }
  });

  var CACHE_DB = "integratorium_cache_v1";
  function abrirCache(){
    return new Promise(function(resolve, reject){
      var request = indexedDB.open(CACHE_DB, 1);
      request.onupgradeneeded = function(){ request.result.createObjectStore("archivos"); };
      request.onsuccess = function(){ resolve(request.result); };
      request.onerror = function(){ reject(request.error); };
    });
  }
  function guardarPlantillaLocal(buffer){
    return abrirCache().then(function(db){
      return new Promise(function(resolve, reject){
        var tx = db.transaction("archivos", "readwrite");
        tx.objectStore("archivos").put(buffer, CACHE_KEY);
        tx.oncomplete = resolve;
        tx.onerror = function(){ reject(tx.error); };
      });
    });
  }
  function cargarPlantillaLocal(){
    return abrirCache().then(function(db){
      return new Promise(function(resolve, reject){
        var request = db.transaction("archivos").objectStore("archivos").get(CACHE_KEY);
        request.onsuccess = function(){ resolve(request.result || null); };
        request.onerror = function(){ reject(request.error); };
      });
    }).catch(function(){ return null; });
  }
  async function restaurarCacheLocal(){
    var buffer = await cargarPlantillaLocal();
    if(!buffer) return;
    try{
      plantillaExcel = new ExcelJS.Workbook();
      await plantillaExcel.xlsx.load(buffer);
      if(!state.grupos.length){
        var grupos = [], asistencias = {};
        plantillaExcel.worksheets.forEach(function(ws){
          if(esHojaPlantilla(ws.name)) return;
          var datos = extraerGrupoDeHoja(ws), grupoId = uid();
          grupos.push({id:grupoId, nombre:ws.name, estudiantes:datos ? datos.estudiantes : [], materia:datos ? datos.materia : "", profesor:datos ? datos.profesor : ""});
          asistencias[grupoId] = datos ? datos.asistencias : {};
          registrarFechasVacias(grupoId, asistencias[grupoId]);
        });
        state.grupos = grupos;
        state.asistencias = asistencias;
        state.grupoActivoId = grupos[0] ? grupos[0].id : null;
        saveState(false);
      }
    }catch(error){ console.error("No se pudo restaurar la plantilla local", error); }
  }

  // PRISMAL MESH (19/nov/2026): corrección de nombres del grupo 7A (INGLÉS VI, Unidad 1) para que
  // coincidan con el acta oficial de Servicios Escolares. En Supabase ya se corrigieron; aquí se
  // corrigen también en el roster local de FullStatus, comparando por el nombre VIEJO exacto (no
  // por matrícula, que esta app no guarda), así que solo toca a quien siga teniendo el nombre viejo
  // y nunca pisa un nombre que el profesor ya haya corregido a mano. Se aplica a toda entrada cuyo
  // grupo base sea "7A" (incluye materias separadas con «Agregar otra materia a este grupo»).
  var CORRECCIONES_NOMBRE_7A = {
    "Angel Yael Cadena Ortega": "CADENA ORTEGA ANGEL YAEL",
    "Miron Cesar Paulo": "MIRON HERNANDEZ PAULO CESAR",
    "Rojas Robles Ivan": "ROJAS ROBLES IVAN ISRAEL",
    "Rocete Gordillo Luis Brayan": "ROSETE GORDILLO LUIS BRAYAN",
    "Sanchez Guitierrez Eduardo": "SANCHEZ GUTIERREZ EDUARDO",
    "Torres Baes David": "TORRES BAEZ DAVID"
  };
  function corregirNombres7A(estado){
    var cambio = false;
    (estado.grupos || []).forEach(function(g){
      if((g.grupoBase || g.nombre) !== "7A") return;
      (g.estudiantes || []).forEach(function(e){
        var correcto = CORRECCIONES_NOMBRE_7A[e.nombre];
        if(correcto && e.nombre !== correcto){ e.nombre = correcto; cambio = true; }
      });
      // SÁNCHEZ NORATO JOSÉ ÁNGEL (24324062) ya existe en Supabase con este grupo, pero faltaba en el
      // roster local: se agrega una sola vez, si nadie con ese nombre (con o sin acentos) está ya.
      var yaEsta = (g.estudiantes || []).some(function(e){
        return e.nombre.toUpperCase().replace(/[ÁÉÍÓÚ]/g, function(c){ return {"Á":"A","É":"E","Í":"I","Ó":"O","Ú":"U"}[c]; }) === "SANCHEZ NORATO JOSE ANGEL";
      });
      if(!yaEsta){ g.estudiantes.push({id: uid(), nombre: "SANCHEZ NORATO JOSE ANGEL"}); cambio = true; }
      // PRISMAL MESH (29/dic/2026): aquí se agregaba a HELLO (matrícula 12345) como alumno del 7A. El profesor pidió
      // eliminarlo: ya no existe en Supabase y no se vuelve a agregar. Su usuario de prueba es 123456 (grupo de prueba 12F).
    });
    return cambio;
  }
  // PRISMAL MESH (19/nov/2026): unifica TODOS los nombres del roster local a MAYÚSCULAS, como en el
  // acta oficial y en Supabase (donde ya se unificaron). Solo cambia la escritura, nunca el contenido.
  function ponerNombresEnMayusculas(estado){
    var cambio = false;
    (estado.grupos || []).forEach(function(g){
      (g.estudiantes || []).forEach(function(e){
        var may = e.nombre.toUpperCase();
        if(e.nombre !== may){ e.nombre = may; cambio = true; }
      });
    });
    return cambio;
  }

  // 10B (INGLÉS IX): si el grupo se quedó sin unidades, se definen aquí (Unidad 1 y 2, mismas fechas que el 10A). Solo agrega
  // las que no existen por nombre ni se empalman con otra; nunca toca unidades ya definidas.
  var UNIDADES_10B = [
    {nombre: "Unidad 1", desde: "2026-09-02", hasta: "2026-10-12"},
    {nombre: "Unidad 2", desde: "2026-10-13", hasta: "2026-12-01"}
  ];
  function definirUnidades10B(estado){
    var cambio = false;
    (estado.grupos || []).forEach(function(g){
      if(String(g.grupoBase || g.nombre).trim().toUpperCase() !== "10B") return;
      if(!Array.isArray(g.unidades)) g.unidades = [];
      UNIDADES_10B.forEach(function(u){
        var existe = g.unidades.some(function(x){ return String(x.nombre).trim().toLowerCase() === u.nombre.toLowerCase(); });
        var empalma = g.unidades.some(function(x){ return u.desde <= x.hasta && u.hasta >= x.desde; });
        if(existe || empalma) return;
        g.unidades.push({id: uid(), nombre: u.nombre, desde: u.desde, hasta: u.hasta});
        cambio = true;
      });
    });
    return cambio;
  }
  // PRISMAL MESH (9/dic/2026): alumnos que ya existen en Supabase (alumnos + calificaciones) pero faltaban en
  // el roster local. Se agregan UNA sola vez por grupo (queda registrado en estado.altasHechas): si después se
  // borran a mano, no se vuelven a agregar. Se agregan al final, como en el botón «Agregar».
  var ALTAS_ROSTER = [
    {grupo: "10A", nombre: "SANDOVAL MENDOZA JESUS", clave: "10A|SANDOVAL MENDOZA JESUS|2026-12-09"}
  ];
  function agregarAltasRoster(estado){
    var cambio = false;
    if(!estado.altasHechas || typeof estado.altasHechas !== "object") estado.altasHechas = {};
    function plano(t){ return String(t == null ? "" : t).normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().replace(/\s+/g, " ").trim(); }
    ALTAS_ROSTER.forEach(function(a){
      (estado.grupos || []).forEach(function(g){
        if(plano(g.grupoBase || g.nombre) !== a.grupo) return;
        var k = a.clave + "|" + g.id;
        if(estado.altasHechas[k]) return;
        if(!Array.isArray(g.estudiantes)) g.estudiantes = [];
        var yaEsta = g.estudiantes.some(function(e){ return plano(e.nombre) === a.nombre; });
        if(!yaEsta) g.estudiantes.push({id: uid(), nombre: a.nombre});
        estado.altasHechas[k] = true;
        cambio = true;
      });
    });
    return cambio;
  }
  var state = loadState();
  // PRISMAL MESH (12/dic/2026): los tres arreglos puntuales de arriba (nombres del 7A, SANDOVAL en el 10A, unidades
  // del 10B) son del ciclo Septiembre–Diciembre 2026. En cuanto este equipo cierra (o limpia) un ciclo ya no se aplican:
  // si no, se meterían en los grupos nuevos que se llamen igual (7A, 10A, 10B).
  var _cambioNombres = false;
  // PRISMAL MESH (14/dic/2026): solo en la app de Windows. El celular recibe estos grupos ya corregidos por la sincronización
  // entre equipos; si los aplicara también, volvería a agregar alumnos que en Windows se quitaron a mano.
  if(!leerCicloLocal() && document.documentElement.classList.contains("is-electron")){
    if(corregirNombres7A(state)) _cambioNombres = true;
    if(agregarAltasRoster(state)) _cambioNombres = true;
    if(definirUnidades10B(state)) _cambioNombres = true;
  }
  if(ponerNombresEnMayusculas(state)) _cambioNombres = true;
  if(_cambioNombres) saveState();
  var currentTab = "pasar";
  var pasarFecha = todayISO();
  var pasarIndex = null;
  // PRISMAL MESH: columna desplegable "Matrícula" de la lista completa del pase de lista.
  // Muestra qué alumnos ya tienen matrícula en Supabase (coincidencia por nombre, la misma que usa
  // la publicación de asistencias). Va PLEGADA por defecto para no estorbar al pasar lista; la
  // elección se recuerda en este equipo. matPorGrupo[id del grupo] = { firma, estado, filas, msg }.
  var matVisible = false;
  try { matVisible = localStorage.getItem("fsMatriculasVisible") === "1"; } catch(e){}
  var matPorGrupo = {};
  var cuentasAbierto = false;   // sección «Cuentas de alumnos» (contraseña) desplegada; usa los mismos datos que la columna Matrícula
  // PRISMAL MESH: el Historial también tiene la columna "Matrícula" (misma consulta y mismo botón
  // plegable que Pasar lista) y un filtro para ver solo los que no tienen: "todos" | "sin" | "con".
  var matFiltro = "todos";
  // PRISMAL MESH: edición de la matrícula en Grupos → "Estudiantes de ...". matEdit = { gid, eid, valor }
  // mientras se escribe; matGuardando evita dobles envíos; matFoco pide enfocar el campo tras dibujar.
  var matEdit = null;
  var matGuardando = false;
  var matFoco = false;
  var pasarViewMode = "card";
  var pasarSegundaLista = null;
  var pasarSegundaIndex = null;
  var histDesde = "";
  var histHasta = "";
  var histUnidad = "";

  var plantillaExcel = null;
  var GOOGLE_CLIENT_ID = "814235047466-9bp0f3j15l5eikmpjasgigol9gnvdelv.apps.googleusercontent.com";
  var GOOGLE_SHEET_ID = escuelaActual.driveFileId; // archivo de Drive de la escuela elegida
  var DRIVE_FILE_KEY = "listaAsistenciaDriveFileId_v1" + SUF;
  // Versión del Excel de Drive que esta copia local conoce: sirve para detectar que otra persona lo modificó.
  var DRIVE_VERSION_KEY = "listaAsistenciaDriveVersion_v1" + SUF;
  var GOOGLE_AUTH_KEY = "listaAsistenciaGoogleDriveAuth_v3";
  var driveFileId = localStorage.getItem(DRIVE_FILE_KEY) || GOOGLE_SHEET_ID;
  var driveTokenClient = null;
  var drivePendingAction = null;
  var cambiosPendientes = !ES_APK && localStorage.getItem(PENDIENTES_KEY) === "1";
  var sincronizando = false;

  function grupoActivo(){ return state.grupos.find(function(g){ return g.id === state.grupoActivoId; }) || null; }
  function ordenarEstudiantes(grupo){
    if(!grupo || !Array.isArray(grupo.estudiantes)) return;
    grupo.estudiantes.sort(function(a, b){
      return a.nombre.localeCompare(b.nombre, "es", {sensitivity:"base"});
    });
  }
  function ensureAsistenciaBucket(grupoId, fecha){
    if(!state.asistencias[grupoId]) state.asistencias[grupoId] = {};
    if(!state.asistencias[grupoId][fecha]) state.asistencias[grupoId][fecha] = {};
    return state.asistencias[grupoId][fecha];
  }
  // Lectura SIN efectos secundarios: devuelve las marcas de una fecha si existen,
  // o un objeto vacío temporal si no. A diferencia de ensureAsistenciaBucket,
  // nunca crea la fecha en el estado; así, solo mirar un grupo en la fecha de
  // hoy ya no genera una columna nueva. La fecha solo nace al registrar una marca.
  function leerAsistenciaBucket(grupoId, fecha){
    return (state.asistencias[grupoId] && state.asistencias[grupoId][fecha]) || {};
  }
  // Una fecha cuenta como "registrada" únicamente si tiene al menos una marca.
  function fechaTieneMarcas(grupoId, fecha){
    return Object.keys(leerAsistenciaBucket(grupoId, fecha)).length > 0;
  }
  function fechasDelGrupo(grupoId){
    var conMarcas = Object.keys(state.asistencias[grupoId] || {}).filter(function(fecha){
      return fechaTieneMarcas(grupoId, fecha);
    });
    // Fechas que ya existen como columna en el Excel pero sin ninguna marca (importadas).
    var vacias = Object.keys((state.fechasVacias || {})[grupoId] || {});
    return conMarcas.concat(vacias.filter(function(f){ return conMarcas.indexOf(f) === -1; })).sort();
  }
  // Conserva como días "sin marcas" las fechas del Excel que no tienen ninguna asistencia.
  function registrarFechasVacias(grupoId, asistenciasPorFecha){
    Object.keys(asistenciasPorFecha || {}).forEach(function(iso){
      if(Object.keys(asistenciasPorFecha[iso] || {}).length > 0) return;
      if(!state.fechasVacias) state.fechasVacias = {};
      if(!state.fechasVacias[grupoId]) state.fechasVacias[grupoId] = {};
      state.fechasVacias[grupoId][iso] = true;
    });
  }
  // Regla de retardos: cada 3 retardos de un alumno = 1 falta (injustificada) y 2 asistencias.
  function faltasEquivalentes(faltas, retardos){ return faltas + Math.floor(retardos / 3); }
  // PRISMAL MESH (26/nov/2026): remedial por faltas en el Historial. El límite depende de cuántas unidades tiene el grupo
  // (las que se definen en "Unidades y periodos"): 4 unidades -> 3 faltas o más, 3 unidades -> 4 o más, 2 unidades -> 5 o más.
  // Con otro número de unidades no se marca a nadie. Solo es una marca en pantalla: no cambia los datos ni el Excel.
  var REMEDIAL_FALTAS_POR_UNIDADES = {4:3, 3:4, 2:5};
  function umbralRemedialFaltas(g){ return REMEDIAL_FALTAS_POR_UNIDADES[unidadesDelGrupo(g).length] || null; }
  // Faltas de un alumno en TODO el registro del grupo (no solo las fechas filtradas): injustificadas + 1 por cada 3 retardos.
  function faltasTotalesAlumno(g, estId){
    var a = 0, r = 0;
    fechasDelGrupo(g.id).forEach(function(f){
      var v = leerAsistenciaBucket(g.id, f)[estId] || "";
      if(v === "A" && !esJustificada(g.id, f, estId)) a++;
      else if(v === "R") r++;
    });
    return faltasEquivalentes(a, r);
  }
  // Total de asistencias de un alumno. "presentes" ya incluye las faltas justificadas.
  // Cada retardo cuenta como asistencia normal mientras no se complete el tercero;
  // por cada grupo de 3 retardos, uno de los tres días pasa a ser falta
  // (3 retardos = 2 asistencias + 1 falta): asistencias = retardos - floor(retardos / 3).
  function totalAsistencias(presentes, retardos){ return presentes + retardos - Math.floor(retardos / 3); }
  // Conteo de un solo día (no aplica la regla de 3 retardos, que es por alumno
  // a lo largo de varios días): presentes (P + justificadas), faltas sin justificar y retardos.
  function resumenDia(g, bucket, fecha){
    var r = {P:0, A:0, R:0, J:0};
    g.estudiantes.forEach(function(e){
      var v = bucket[e.id];
      if(!v) return;
      if(v === "A" && esJustificada(g.id, fecha, e.id)) r.J++;
      else r[v]++;
    });
    return r;
  }

  // Unidades/periodos: solo viven en la app (no se escriben en el Excel institucional).
  function unidadesDelGrupo(g){
    return (Array.isArray(g.unidades) ? g.unidades.slice() : []).sort(function(a, b){ return a.desde < b.desde ? -1 : (a.desde > b.desde ? 1 : 0); });
  }
  function unidadDeFecha(g, fecha){
    return unidadesDelGrupo(g).find(function(u){ return fecha >= u.desde && fecha <= u.hasta; }) || null;
  }
  function fechasFiltradas(g, todasFechas){
    var unidad = histUnidad ? unidadesDelGrupo(g).find(function(u){ return u.id === histUnidad; }) : null;
    return todasFechas.filter(function(f){
      if(unidad && (f < unidad.desde || f > unidad.hasta)) return false;
      if(histDesde && f < histDesde) return false;
      if(histHasta && f > histHasta) return false;
      return true;
    });
  }
  // prompt() no existe en Electron, por eso se usa un cuadro propio.
  // CORRECCIÓN (12/dic/2026): faltaba el parámetro "opciones" (desde el 3/dic el cuadro tronaba con ReferenceError, así que
  // «justificar una falta» y «Renombrar» escuela no hacían nada). opciones.valor = texto inicial del cuadro.
  function pedirTexto(mensaje, alAceptar, opciones){
    opciones = opciones || {};
    var fondo = document.createElement("div");
    fondo.className = "modal-fondo";
    fondo.innerHTML = '<div class="modal-caja" role="dialog" aria-modal="true"><p>'+esc(mensaje)+'</p><input type="text" id="modalTexto" maxlength="200"><div class="row" style="justify-content:flex-end;margin-top:14px;"><button class="btn secondary" id="modalCancelar">'+esc(opciones.textoCancelar || "Cancelar")+'</button><button class="btn" id="modalAceptar">'+esc(opciones.textoAceptar || "Aceptar")+'</button></div></div>';
    document.body.appendChild(fondo);
    var input = fondo.querySelector("#modalTexto");
    if(opciones.valor) input.value = opciones.valor;
    if(opciones.placeholder) input.placeholder = opciones.placeholder;
    function cerrar(){ document.body.removeChild(fondo); }
    function aceptar(){ var valor = input.value; cerrar(); alAceptar(valor); }
    fondo.querySelector("#modalAceptar").addEventListener("click", aceptar);
    fondo.querySelector("#modalCancelar").addEventListener("click", cerrar);
    input.addEventListener("keydown", function(ev){
      if(ev.key === "Enter") aceptar();
      else if(ev.key === "Escape") cerrar();
    });
    input.focus();
  }
  // confirm() nativo deja sin foco los campos de texto en Electron; este cuadro propio no.
  function confirmar(mensaje, alAceptar, alCancelar, opciones){
    opciones = opciones || {};
    var fondo = document.createElement("div");
    fondo.className = "modal-fondo";
    fondo.innerHTML = '<div class="modal-caja" role="dialog" aria-modal="true"><p>'+esc(mensaje)+'</p><div class="row" style="justify-content:flex-end;margin-top:14px;"><button class="btn secondary" id="modalCancelar">Cancelar</button><button class="btn" id="modalAceptar">Aceptar</button></div></div>';
    document.body.appendChild(fondo);
    function cerrar(){ document.removeEventListener("keydown", teclas); document.body.removeChild(fondo); }
    function aceptar(){ cerrar(); alAceptar(); }
    function cancelar(){ cerrar(); if(alCancelar) alCancelar(); }
    function teclas(ev){
      if(ev.key === "Escape") cancelar();
      else if(ev.key === "Enter" && opciones.seguro){ ev.preventDefault(); cancelar(); }   // acción riesgosa: Enter nunca la confirma
      else if(ev.key === "Enter" && !(document.activeElement && document.activeElement.id === "modalCancelar")){ ev.preventDefault(); aceptar(); }
    }
    fondo.querySelector("#modalAceptar").addEventListener("click", aceptar);
    fondo.querySelector("#modalCancelar").addEventListener("click", cancelar);
    document.addEventListener("keydown", teclas);
    fondo.querySelector(opciones.seguro ? "#modalCancelar" : "#modalAceptar").focus();
  }

  function ensureJustificantesBucket(grupoId, fecha){
    if(!state.justificantes[grupoId]) state.justificantes[grupoId] = {};
    if(!state.justificantes[grupoId][fecha]) state.justificantes[grupoId][fecha] = {};
    return state.justificantes[grupoId][fecha];
  }
  function esJustificada(grupoId, fecha, estudianteId){
    return !!(state.justificantes[grupoId] && state.justificantes[grupoId][fecha] && state.justificantes[grupoId][fecha][estudianteId]);
  }
  function notaJustificante(grupoId, fecha, estudianteId){
    var entrada = state.justificantes[grupoId] && state.justificantes[grupoId][fecha] && state.justificantes[grupoId][fecha][estudianteId];
    return entrada ? (entrada.nota || "") : "";
  }

  function showToast(msg, ms){
    var t = document.getElementById("toast");
    t.textContent = msg;
    t.classList.add("show");
    clearTimeout(showToast._h);
    showToast._h = setTimeout(function(){ t.classList.remove("show"); }, ms || 2600);
  }

  // PRISMAL MESH (25/dic/2026): BOTÓN ATRÁS DEL CELULAR (APK). Antes cerraba la app desde cualquier pestaña. Ahora,
  // en orden: cierra la ventana que esté abierta (como «Cancelar»), regresa a la pestaña anterior y, si ya estás en
  // «Pasar lista» sin nada que regresar, cierra la app como antes. Usa el plugin oficial @capacitor/app del proyecto
  // FullStatus-Admin-Android por medio del puente que Capacitor inyecta (window.Capacitor.addListener / nativePromise).
  // En Windows no se usa.
  var pilaTabs = [];
  function atrasApk(){
    var modales = document.querySelectorAll(".modal-fondo");
    if(modales.length){
      var m = modales[modales.length - 1], b = m.querySelector("#modalCancelar, .modal-x");
      if(b) b.click(); else m.remove();
      return true;
    }
    var previa = pilaTabs.pop();
    if(!previa && currentTab !== "pasar") previa = "pasar";
    if(!previa) return false;
    setTab(previa, true);
    return true;
  }
  if(ES_APK && window.Capacitor && typeof window.Capacitor.addListener === "function"){
    try {
      window.Capacitor.addListener("App", "backButton", function(){
        if(!atrasApk() && typeof window.Capacitor.nativePromise === "function") window.Capacitor.nativePromise("App", "exitApp", {});
      });
    } catch(e){ /* sin el plugin, Atrás se comporta como antes */ }
  }

  function setTab(tab, desdeAtras){
    if(!desdeAtras && currentTab && tab !== currentTab){ pilaTabs.push(currentTab); if(pilaTabs.length > 12) pilaTabs.shift(); }
    // Vista de celular: la barra de pestañas está abajo; al cambiar de pestaña se empieza desde arriba.
    if(tab !== currentTab && document.documentElement.classList.contains("vista-celular")) window.scrollTo(0, 0);
    currentTab = tab;
    document.querySelectorAll("nav.tabs button").forEach(function(b){ b.classList.toggle("active", b.dataset.tab === tab); });
    render();
  }
  window.addEventListener("fullstatus:horario", function(){
    if(currentTab === "pasar") render();
    else if(currentTab === "grupos"){
      var a = document.activeElement, panel = document.getElementById("panelContent");
      var escribiendo = a && panel && panel.contains(a) && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName);
      if(!escribiendo) render();
    }
  });
  function render(){
    var panel = document.getElementById("panelContent");
    state.grupos.forEach(ordenarEstudiantes);
    if(currentTab === "grupos"){
      panel.innerHTML = renderGrupos();
      // PRISMAL MESH (29/dic/2026): «Mi horario» la dibuja supabase-horario.js dentro de su tarjeta.
      var cardHor = document.getElementById("cardHorario");
      if(cardHor && window.FullStatusHorario) window.FullStatusHorario.montarTarjeta(cardHor);
      else if(cardHor) cardHor.innerHTML = '<h2>Mi horario</h2><p class="empty">Falta cargar supabase-horario.js (revisa index.html).</p>';
    }
    else if(currentTab === "pasar") panel.innerHTML = renderPasar();
    else if(currentTab === "calificaciones"){ panel.innerHTML = renderCalificaciones(); setTimeout(function(){ aplicarOficialesAutomatico(false); }, 0); }
    else if(currentTab === "resultados") panel.innerHTML = renderResultados();
    // Exámenes: lo dibuja supabase-examenes.js (conserva su propio estado entre renders).
    else if(currentTab === "examenes"){
      if(window.FullStatusExamenes) window.FullStatusExamenes.montar(panel);
      else panel.innerHTML = '<div class="card"><p class="empty">Falta cargar supabase-examenes.js (revisa index.html).</p></div>';
    }
    // PRISMAL MESH (25/dic/2026): Clases (teoría y prácticas con Gemini): la dibuja supabase-clases.js.
    else if(currentTab === "clases"){
      if(window.FullStatusClases) window.FullStatusClases.montar(panel);
      else panel.innerHTML = '<div class="card"><p class="empty">Falta cargar supabase-clases.js (revisa index.html).</p></div>';
    }
    else panel.innerHTML = renderHistorial();
    attachHandlers();
    pintarEncabezado();
  }

  // =========================================================
  // ENCABEZADO ÚNICO (14/dic/2026, PRISMAL MESH)
  // =========================================================
  // El grupo se elige una sola vez, arriba, y vale para Pasar lista, Historial, Calificaciones y Grupos (antes cada
  // pestaña tenía su propio selector). En Resultados y Exámenes no se muestra: ahí no se trabaja con un grupo de la lista.
  // A la derecha: escuela, Excel de Drive (clic = subir ahora), celular (clic = sincronizar ahora) y «☁ Alumnos».
  function pintarEncabezado(){
    var caja = document.getElementById("grupoGlobal"), sel = document.getElementById("selGrupoGlobal");
    if(!caja || !sel) return;
    var usaGrupo = state.grupos.length > 0 && currentTab !== "resultados" && currentTab !== "examenes" && currentTab !== "clases";
    caja.hidden = !usaGrupo;
    if(!usaGrupo) return;
    var html = "";
    state.grupos.forEach(function(g){
      html += '<option value="'+esc(g.id)+'"'+(g.id===state.grupoActivoId?" selected":"")+'>'+esc(g.nombre)+' ('+g.estudiantes.length+')</option>';
    });
    if(sel.innerHTML !== html) sel.innerHTML = html;
    sel.value = state.grupoActivoId || "";
  }
  // Cambiar de grupo es solo navegación: se guarda la selección pero NO se marca «cambios pendientes».
  function cambiarGrupoActivo(id){
    if(!id || id === state.grupoActivoId) return;
    avisoHorario = null;   // el «se abrió su lista» solo vale para el cambio automático
    state.grupoActivoId = id;
    pasarIndex = null;
    pasarViewMode = "card";
    pasarSegundaLista = null;
    pasarSegundaIndex = null;
    histUnidad = "";
    calUnidad = "";
    calEtapa = "ordinario";
    saveState(false);
    render();
  }
  // «Abrir su lista» (Pasar lista, clase de ahora en otro grupo).
  document.addEventListener("click", function(ev){
    var b = ev.target && ev.target.closest ? ev.target.closest("[data-hor-abrir-grupo]") : null;
    if(b) cambiarGrupoActivo(b.getAttribute("data-hor-abrir-grupo"));
  });
  (function(){
    var sel = document.getElementById("selGrupoGlobal");
    if(sel) sel.addEventListener("change", function(){ cambiarGrupoActivo(sel.value); });
    var pillExcel = document.getElementById("pillExcel");
    if(pillExcel) pillExcel.addEventListener("click", function(){
      if(ES_APK){ syncEquipos(); return; }   // el celular no tiene Drive: el botón sincroniza con Windows
      if(!navigator.onLine){ showToast("Sin conexión: tus cambios quedaron guardados y se subirán al Excel al volver internet."); return; }
      iniciarGoogleDrive(function(accessToken){
        guardarEnGoogleDrive(accessToken).then(function(ok){ if(ok) marcarSincronizado(); });
      });
    });
    var pillEquipos = document.getElementById("pillEquipos");
    if(pillEquipos){
      pillEquipos.hidden = ES_APK;   // en el celular su estado ya va en el botón principal
      pillEquipos.addEventListener("click", function(){ syncEquipos(); });
    }
  })();

  // =========================================================
  // GRUPOS
  // =========================================================

  // Sin grupos en este equipo. En el celular los grupos llegan solos de Windows (sincronización entre equipos).
  function htmlSinGrupos(){
    var html = '<div class="card"><p class="empty" style="padding-bottom:6px;">Primero crea o importa un grupo en la pestaña "Grupos".</p>';
    if(!ES_WINDOWS) html += '<p class="helptext" style="margin-top:0;">¿Tus grupos están en la app de Windows? Inicia sesión en «☁ Alumnos» y llegan solos.</p><p id="syncEstadoTxt" class="helptext" style="font-weight:600;">' + esc(textoSync()) + '</p>';
    return html + '</div>';
  }
  function renderGrupos(){
    var html = "";

    html += htmlAvisosCiclo();   // ciclo recién cerrado / este equipo tiene grupos de un ciclo ya cerrado
    html += htmlRevisionGrupo();  // alumnos de este grupo en Supabase que no están en la lista, sin acceso a su examen…
    // PRISMAL MESH (30/dic/2026): «Mi horario» va primero. Es del profesor (no del grupo elegido) y antes quedaba hasta abajo,
    // después de la lista completa de alumnos (a más de tres pantallas): no se encontraba el calendario escolar.
    html += '<div class="card hor-card" id="cardHorario"></div>';
    // (La sincronización con el celular y el Excel de Drive se ven y se usan desde el encabezado.)
    // APK de Admin: Google no permite su inicio de sesión dentro de la app, así que el Excel de Drive se maneja desde
    // Windows; aquí los grupos llegan (y regresan) por la sincronización entre equipos.
    if(ES_APK){
      html += '<div class="card"><h2>Grupos institucionales</h2><p class="helptext" style="margin-top:0;">Tus grupos llegan de la app de Windows y lo que cambies aquí regresa allá. Los grupos nuevos del Excel se cargan desde Windows.</p></div>';
    } else {
    html += '<div class="card">';
    html += "<h2>Grupos institucionales</h2>";
    html += '<p class="helptext" style="margin-top:0;">Se guarda en este equipo. Sin internet, tus cambios se suben solos después.</p>';
    html += '<button class="btn" id="btnCargarGoogle">Cargar archivo institucional desde Drive</button>';
    html += '<span id="cargarGoogleEstado" class="helptext" style="margin-left:10px;"></span>';
    html += '<div style="margin-top:10px;"><button class="btn secondary" id="btnAgregarNuevosDrive">Agregar grupos nuevos del Excel</button></div>';
    html += htmlExcelEscuela();
    html += "</div>";
    }

    html += '<div class="card">';
    if(state.grupos.length === 0){
      html += "<h2>Tus grupos</h2>";
      html += '<p class="empty">Aún no tienes ningún grupo. ' + (ES_APK ? 'Llegan solos de la app de Windows al iniciar sesión en «☁ Alumnos».' : 'Cárgalos desde Google Sheets.') + '</p>';
    } else {
      // El grupo se elige arriba, en el encabezado (vale para todas las pestañas).
      var gTit = grupoActivo();
      html += '<div class="grupo-titulo"><h2>' + esc(gTit ? gTit.nombre : "Tus grupos") + '</h2>';
      html += '<button class="btn danger" id="btnEliminarGrupo">Eliminar este grupo</button></div>';
      var g = grupoActivo();
      if(g){
        html += '<div class="meta-fields">';
        html += '<div class="field"><label for="inputMateria">Materia (opcional)</label><input type="text" id="inputMateria" value="'+esc(g.materia||"")+'" placeholder="Ej. Inglés VIII"></div>';
        html += '<div class="field"><label for="inputProfesor">Profesor (opcional)</label><input type="text" id="inputProfesor" value="'+esc(g.profesor||"")+'" placeholder="Ej. Ing. José Manuel Robles"></div>';
        html += "</div>";
        // PRISMAL MESH: un grupo con varias materias. Cada materia es una entrada propia (con sus
        // asistencias, unidades, calificaciones y hoja de Excel) que comparte la lista de alumnos.
        html += '<div class="meta-fields" style="margin-top:10px;">';
        html += '<div class="field"><label for="inputOtraMateria">Agregar otra materia a este grupo</label><input type="text" id="inputOtraMateria" placeholder="Ej. Inglés VII"></div>';
        html += '<div class="field" style="align-self:flex-end;"><button class="btn secondary" id="btnOtraMateria">Agregar materia</button></div>';
        html += "</div>";
        html += '<p class="helptext" style="margin-top:4px;">Copia a los alumnos de «'+esc(g.grupoBase || g.nombre)+'» a otra materia, con su propia lista y calificaciones.</p>';
      }
    }
    html += "</div>";

    html += renderCuentasAlumnos(grupoActivo());

    html += renderIaLista();

    html += '<div class="card">';
    html += "<h2>Crear un grupo manualmente</h2>";
    html += '<div class="row">';
    html += '<input type="text" id="inputNuevoGrupo" placeholder="Ej. 3° A — Matemáticas" style="flex:1;min-width:200px;">';
    html += '<button class="btn" id="btnCrearGrupo">Crear grupo</button>';
    html += "</div></div>";

    var g2 = grupoActivo();
    if(g2){
      html += '<div class="card">';
      html += "<h2>Estudiantes de "+esc(g2.nombre)+"</h2>";
      if(g2.estudiantes.length === 0){
        html += '<p class="empty">Este grupo no tiene estudiantes todavía.</p>';
      } else {
        // PRISMAL MESH: aquí la matrícula se consulta siempre (no depende de la columna plegable de Pasar lista)
        // y se puede agregar o corregir con "Editar"; se guarda en Supabase con la función guardar_matricula.
        var cacheEst = asegurarMatriculas(g2, true);
        if(cacheEst){
          if(cacheEst.estado === "ok"){
            var conE = 0, sinE = 0;
            g2.estudiantes.forEach(function(e){ if(tieneMatricula(cacheEst, e)) conE++; else sinE++; });
            html += '<p class="helptext" style="margin:0 0 6px;">'+conE+' con matrícula · '+sinE+' sin matrícula <button class="link-sutil" id="btnRefrescarMatriculas">Actualizar</button></p>';
          } else if(cacheEst.estado === "cargando"){
            html += '<p class="helptext" style="margin:0 0 6px;">Consultando matrículas…</p>';
          } else {
            html += '<p class="helptext" style="margin:0 0 6px;">'+esc(cacheEst.msg)+' <button class="link-sutil" id="btnRefrescarMatriculas">Reintentar</button></p>';
          }
        }
        html += '<ul class="estudiantes">';
        g2.estudiantes.forEach(function(e){
          var fm = cacheEst && cacheEst.estado === "ok" ? cacheEst.filas[e.id] : null;
          var editando = !!(matEdit && matEdit.gid === g2.id && matEdit.eid === e.id);
          html += '<li><span class="est-nombre">'+esc(e.nombre)+'</span>';
          if(editando){
            var valorIni = matEdit.valor !== undefined ? matEdit.valor : (fm && fm.estado === "ok" ? fm.matricula : "");
            html += '<span class="est-mat"><input type="text" id="inputMatricula" class="input-matricula" placeholder="Matrícula" autocomplete="off" value="'+esc(valorIni)+'"'+(matGuardando?' disabled':'')+'></span>';
            html += '<span class="est-acciones"><button class="btn" data-guardar-mat="'+esc(e.id)+'"'+(matGuardando?' disabled':'')+'>'+(matGuardando?"Guardando…":"Guardar")+'</button>';
            html += '<button class="btn secondary" data-cancelar-mat="1"'+(matGuardando?' disabled':'')+'>Cancelar</button></span>';
          } else {
            html += '<span class="est-mat">'+(cacheEst && cacheEst.estado === "cargando" ? '<span class="helptext" style="margin:0;">…</span>' : celdaMatriculaHtml(cacheEst, e))+'</span>';
            html += '<span class="est-acciones">';
            if(fm && (fm.estado === "ok" || fm.estado === "sin")){
              html += '<button class="btn secondary" data-editar-mat="'+esc(e.id)+'">Editar</button>';
            }
            html += '<button class="btn danger" data-del-estudiante="'+esc(e.id)+'">Quitar</button></span>';
          }
          html += '</li>';
        });
        html += "</ul>";
      }
      html += '<div class="row" style="margin-top:16px;">';
      html += '<input type="text" id="inputNuevoEstudiante" placeholder="Nombre del estudiante" style="flex:1;min-width:180px;">';
      html += '<button class="btn secondary" id="btnAgregarEstudiante">Agregar</button>';
      html += "</div>";
      html += '<div class="field" style="margin-top:14px;">';
      html += '<label for="textareaBulk">O pega varios nombres, uno por línea</label>';
      html += '<textarea id="textareaBulk" placeholder="Ana Torres&#10;Luis Martínez&#10;Sofía Ramírez"></textarea>';
      html += "</div>";
      html += '<button class="btn secondary" id="btnAgregarVarios">Agregar todos</button>';
      html += "</div>";
    }
    html += htmlMaterias();
    html += htmlCicloEscolar();
    return html;
  }

  // ---- Lectura de la plantilla institucional ----
  var NOMBRE_HOJA_PLANTILLA = "plantilla";
  function esHojaPlantilla(nombre){ return String(nombre||"").trim().toLowerCase() === NOMBRE_HOJA_PLANTILLA; }
  function obtenerHojaPlantilla(wb){
    return wb.worksheets.find(function(ws){ return esHojaPlantilla(ws.name); }) || null;
  }
  function columnaDesdeLetra(letra){
    var resultado = 0;
    for(var i=0; i<letra.length; i++){ resultado = resultado*26 + (letra.charCodeAt(i) - 64); }
    return resultado;
  }
  function normalizaEtiqueta(v){ return String(v==null?"":v).replace(/\s+/g,"").toUpperCase(); }
  function esEncabezadoAlumno(v){
    var etiqueta = normalizaEtiqueta(v);
    return etiqueta.indexOf("ALUMNO") !== -1 || (etiqueta.indexOf("NOMBRE") !== -1 && etiqueta.indexOf("PROFESOR") === -1 && etiqueta.indexOf("GRUPO") === -1);
  }

  function buscarValorEtiqueta(ws, etiquetaBuscada, maxRow, maxCol){
    for(var r=1; r<=maxRow; r++){
      var row = ws.getRow(r);
      for(var c=1; c<=maxCol; c++){
        var val = row.getCell(c).value;
        if(val && typeof val === "object" && val.richText){
          val = val.richText.map(function(t){return t.text;}).join("");
        }
        if(normalizaEtiqueta(val).indexOf(etiquetaBuscada) !== -1){
          for(var c2=c+1; c2<=Math.min(c+8,maxCol); c2++){
            var v2 = row.getCell(c2).value;
            if(v2 && typeof v2 === "object" && v2.richText) v2 = v2.richText.map(function(t){return t.text;}).join("");
            if(v2 !== null && v2 !== undefined && String(v2).trim() !== ""){
              return String(v2).trim();
            }
          }
        }
      }
    }
    return "";
  }

  function extraerGrupoDeHoja(ws){
    var MAX_HEADER_SEARCH = 200, MAX_COL = 100;
    var headerRow = -1, nameCol = -1;
    for(var r=1; r<=MAX_HEADER_SEARCH && headerRow===-1; r++){
      var row = ws.getRow(r);
      for(var c=1; c<=MAX_COL; c++){
        var val = row.getCell(c).value;
        if(val && typeof val === "object" && val.richText) val = val.richText.map(function(t){return t.text;}).join("");
        if(esEncabezadoAlumno(val)){
          headerRow = r; nameCol = c; break;
        }
      }
    }
    if(headerRow === -1) return null;

    var headerRowObj = ws.getRow(headerRow);
    var columnasFecha = [];
    for(var c2 = nameCol+1; c2 <= MAX_COL; c2++){
      var v = headerRowObj.getCell(c2).value;
      if(v instanceof Date){ columnasFecha.push({col:c2, fecha:v}); }
    }

    var estudiantes = [];
    var asistenciasPorFecha = {};
    columnasFecha.forEach(function(cf){
      var iso = cf.fecha.getUTCFullYear() + "-" + String(cf.fecha.getUTCMonth()+1).padStart(2,"0") + "-" + String(cf.fecha.getUTCDate()).padStart(2,"0");
      asistenciasPorFecha[iso] = {};
    });

    var r3 = headerRow + 1, vaciasSeguidas = 0, tope = headerRow + 400;
    while(r3 <= tope){
      var rowObj = ws.getRow(r3);
      var nameVal = rowObj.getCell(nameCol).value;
      if(nameVal && typeof nameVal === "object" && nameVal.richText) nameVal = nameVal.richText.map(function(t){return t.text;}).join("");
      var nombre = (nameVal===null||nameVal===undefined) ? "" : String(nameVal).trim();
      if(!nombre){
        vaciasSeguidas++;
        if(vaciasSeguidas >= 2) break;
        r3++; continue;
      }
      vaciasSeguidas = 0;
      var estId = uid();
      estudiantes.push({id: estId, nombre: nombre});
      columnasFecha.forEach(function(cf){
        var iso = cf.fecha.getUTCFullYear() + "-" + String(cf.fecha.getUTCMonth()+1).padStart(2,"0") + "-" + String(cf.fecha.getUTCDate()).padStart(2,"0");
        var raw = rowObj.getCell(cf.col).value;
        var estado = null;
        if(raw === 1) estado = "P";
        else if(raw === 0) estado = "A";
        else if(raw === 2 || (typeof raw === "string" && (raw.trim() === "2" || raw.trim().toUpperCase() === "R"))) estado = "R";
        if(estado) asistenciasPorFecha[iso][estId] = estado;
      });
      r3++;
    }
    var materia = buscarValorEtiqueta(ws, "MATERIA", headerRow, MAX_COL);
    var profesor = buscarValorEtiqueta(ws, "PROFESOR", headerRow, MAX_COL);

    return { nombre: ws.name, estudiantes: estudiantes, asistencias: asistenciasPorFecha, materia: materia, profesor: profesor };
  }

  // =========================================================
  // PASAR LISTA (modo tarjeta)
  // =========================================================

  // PRISMAL MESH (29/dic/2026): PASAR LISTA AUTOMÁTICO con el horario (supabase-horario.js). Al abrir Pasar lista con la
  // fecha de hoy, si a esta hora te toca una clase (desde 10 min antes hasta que termina), se abre el grupo de esa clase.
  // Se hace UNA vez por clase: si después eliges otro grupo, se respeta. El aviso dice qué grupo se abrió.
  var avisoHorario = null;
  function grupoDeSesionHorario(s){
    var H = window.FullStatusHorario, kg = H.claveGrupo(s.grupo), km = claveTexto(s.materia);
    var cand = state.grupos.filter(function(g){ return H.claveGrupo(g.grupoBase || g.nombre) === kg; });
    var mismaMateria = cand.filter(function(g){ var pm = programaDeMateria(s.materia); return claveTexto(g.materia) === km || (pm && programaDeMateria(g.materia) === pm); });
    return (mismaMateria.length ? mismaMateria : cand)[0] || null;
  }
  function horarioAutoGrupo(){
    var H = window.FullStatusHorario;
    if(!H || pasarFecha !== todayISO() || !state.grupos.length) return;
    var s = H.actual(new Date());
    if(!s) return;
    var marca = todayISO() + "|" + s.dia + "|" + s.inicio + "|" + s.grupo;
    var ya = null;
    try { ya = sessionStorage.getItem("fsHorarioAuto"); } catch(e){}
    if(ya === marca) return;
    try { sessionStorage.setItem("fsHorarioAuto", marca); } catch(e){}
    var g = grupoDeSesionHorario(s);
    if(!g || g.id === state.grupoActivoId) return;
    state.grupoActivoId = g.id;
    pasarIndex = null; pasarViewMode = "card"; pasarSegundaLista = null; pasarSegundaIndex = null;
    histUnidad = ""; calUnidad = ""; calEtapa = "ordinario";
    saveState(false);
    avisoHorario = {grupoId: g.id, marca: marca, texto: "Te toca " + g.nombre + " · " + (bonitoMateria(s.materia)) + " de " + H.horaBonita(s.inicio) + " a " + H.horaBonita(s.fin) + (s.aula ? " (" + s.aula + ")" : "") + ": se abrió su lista."};
  }
  // PRISMAL MESH (30/dic/2026): en Pasar lista, la clase de ahora se ve siempre (antes el aviso salía una sola vez). Si el
  // profesor está en otro grupo, se ofrece volver al que le toca con un botón; no se cambia solo otra vez.
  function htmlClaseDeAhora(g){
    var H = window.FullStatusHorario;
    if(!H || pasarFecha !== todayISO()) return "";
    var s = H.actual(new Date());
    if(!s){ avisoHorario = null; return ""; }
    var marca = todayISO() + "|" + s.dia + "|" + s.inicio + "|" + s.grupo;
    var gAhora = grupoDeSesionHorario(s);
    if(!gAhora) return "";
    var cuando = bonitoMateria(s.materia) + " de " + H.horaBonita(s.inicio) + " a " + H.horaBonita(s.fin) + (s.aula ? " (" + s.aula + ")" : "");
    if(gAhora.id === g.id){
      if(avisoHorario && avisoHorario.grupoId === g.id && avisoHorario.marca === marca) return '<p class="hor-aviso-lista">' + esc(avisoHorario.texto) + '</p>';
      return '<p class="hor-aviso-lista">Clase de ahora: ' + esc(cuando) + '.</p>';
    }
    return '<div class="hor-aviso-lista otra"><span>Ahora te toca <b>' + esc(gAhora.nombre) + '</b> · ' + esc(cuando) + '.</span><button type="button" class="btn secondary" data-hor-abrir-grupo="' + esc(gAhora.id) + '">Abrir su lista</button></div>';
  }
  function bonitoMateria(t){
    var chicas = {de:1, del:1, la:1, las:1, los:1, el:1, y:1, e:1, en:1, a:1};
    return String(t || "").toLowerCase().split(/\s+/).map(function(p, i){
      if(/^(i|ii|iii|iv|v|vi|vii|viii|ix|x)$/.test(p)) return p.toUpperCase();
      return i > 0 && chicas[p] ? p : p.charAt(0).toUpperCase() + p.slice(1);
    }).join(" ");
  }
  function renderPasar(){
    horarioAutoGrupo();
    var g = grupoActivo();
    if(!g) return htmlSinGrupos();
    if(g.estudiantes.length === 0) return '<div class="card"><p class="empty">"'+esc(g.nombre)+'" todavía no tiene estudiantes. Agrégalos en la pestaña "Grupos".</p></div>';

    // Solo lectura: la fecha se crea hasta que se marca al primer alumno.
    var bucket = leerAsistenciaBucket(g.id, pasarFecha);
    if(pasarIndex === null){
      var idx = g.estudiantes.findIndex(function(e){ return !bucket[e.id]; });
      pasarIndex = idx === -1 ? g.estudiantes.length : idx;
    }

    var html = '<div class="card">';
    html += htmlClaseDeAhora(g);
    html += '<div class="row" style="justify-content:space-between;">';
    html += '<div class="field" style="margin-bottom:0;"><label for="inputFechaLista">Fecha</label><input type="date" id="inputFechaLista" value="'+pasarFecha+'"></div>';
    var conSellos = sellosActivos(g);
    if(pasarViewMode === "sellos" && !conSellos) pasarViewMode = "card";
    if(pasarViewMode !== "segunda" && pasarViewMode !== "sellos"){
      html += '<button class="link-sutil" id="btnToggleVista">'+(pasarViewMode==="card" ? "Ver lista completa" : "Volver a modo tarjeta")+'</button>';
    }
    if(conSellos) html += '<button class="btn'+(pasarViewMode === "sellos" ? ' secondary' : '')+'" id="btnVistaSellos">'+(pasarViewMode === "sellos" ? "Volver a pasar lista" : "✓ Sellos de la clase")+'</button>';
    html += "</div></div>";

    if(pasarViewMode === "sellos"){
      html += renderSellos(g);
      return html;
    }

    if(pasarViewMode === "list"){
      html += renderPasarListaCompleta(g, bucket);
      return html;
    }

    if(pasarViewMode === "segunda"){
      html += renderSegundoPase(g, bucket);
      return html;
    }

    if(pasarIndex >= g.estudiantes.length){
      // Presentes incluye las faltas justificadas; las faltas son solo las injustificadas.
      var resumen = resumenDia(g, bucket, pasarFecha);
      html += '<div class="card completo">';
      html += "<h3>Lista completa</h3>";
      html += '<p class="helptext">'+esc(g.nombre)+' — '+displayFecha(pasarFecha)+'</p>';
      html += '<div class="resumen-final">';
      html += '<span><b style="color:var(--presente)">'+(resumen.P + resumen.J)+'</b>presentes</span>';
      html += '<span><b style="color:var(--falta)">'+resumen.A+'</b>faltas</span>';
      html += '<span><b style="color:var(--retardo)">'+resumen.R+'</b>retardos</span>';
      html += "</div>";
      html += '<p class="helptext">Cada 3 retardos de un alumno equivalen a 1 falta y 2 asistencias.</p>';
      html += '<div class="row" style="justify-content:center;">';
      if(resumen.A + resumen.J > 0){
        html += '<button class="btn" id="btnSegundoPase">Segundo pase: revisar faltas ('+(resumen.A + resumen.J)+')</button>';
      }
      html += '<button class="btn secondary" id="btnRevisarLista">Revisar y corregir</button>';
      html += '<button class="btn secondary" id="btnReiniciarLista">Empezar de nuevo</button>';
      html += "</div></div>";
      return html;
    }

    var est = g.estudiantes[pasarIndex];
    var pct = Math.round((pasarIndex / g.estudiantes.length) * 100);
    html += '<div class="progreso">';
    html += '<div style="flex:1;"><div class="progreso-texto">'+(pasarIndex+1)+' de '+g.estudiantes.length+'</div><div class="barra"><div class="barra-fill" style="width:'+pct+'%;"></div></div></div>';
    html += "</div>";

    html += '<div class="tarjeta">';
    html += '<div class="num-lista">Alumno '+(pasarIndex+1)+'</div>';
    html += '<div class="nombre-grande">'+esc(est.nombre)+'</div>';
    html += '<div class="botones-estado">';
    html += '<button class="btn-estado presente" data-marcar="P">Asistencia</button>';
    html += '<button class="btn-estado falta" data-marcar="A">Falta</button>';
    html += "</div>";
    html += '<div class="fila-secundaria">';
    html += '<button class="link-sutil" id="btnAnterior" '+(pasarIndex===0?"disabled":"")+'>‹ Anterior</button>';
    html += '<button class="link-sutil" id="btnSaltar">Omitir por ahora</button>';
    html += "</div></div>";
    return html;
  }

  // Sellos de la clase (ver SELLOS POR CLASE Y ESTACIONES). Una fila por alumno; si hay estaciones, agrupados por estación.
  function htmlFilaSello(g, e, i, dia, asis, est){
    var x = dia[e.id] || {}, a = asis[e.id] || "";
    var h = '<div class="sello-fila'+(x.e ? ' sello-'+x.e : '')+'"><div class="sello-nom"><span>'+(i+1)+'. '+esc(e.nombre)+'</span>';
    if(a === "A") h += ' <small class="sello-asis">falta hoy</small>';
    else if(a === "R") h += ' <small class="sello-asis">retardo hoy</small>';
    if(x.n) h += '<small class="sello-nota">'+esc(x.n)+'</small>';
    h += '</div><div class="sello-ctrl">';
    h += '<select class="sello-est" data-estacion-de="'+esc(e.id)+'" aria-label="Estación de '+esc(e.nombre)+'"><option value="">Est. —</option>';
    for(var n = 1; n <= 5; n++) h += '<option value="'+n+'"'+(est[e.id] === n ? ' selected' : '')+'>Est. '+n+'</option>';
    h += '</select>';
    ["C", "N", "P"].forEach(function(v){
      h += '<button class="chip sello-chip s'+v+(x.e === v ? ' on' : '')+'" data-sello="'+esc(e.id)+'" data-val="'+v+'" title="'+SELLO_NOMBRE[v]+'" aria-pressed="'+(x.e === v ? 'true' : 'false')+'">'+SELLO_TXT[v]+'</button>';
    });
    h += '<button class="link-sutil sello-nota-btn" data-sello-nota="'+esc(e.id)+'">'+(x.n ? 'Editar nota' : 'Nota')+'</button>';
    return h + '</div></div>';
  }
  function renderSellos(g){
    var dia = sellosDelGrupo(g, false)[pasarFecha] || {};
    var asis = leerAsistenciaBucket(g.id, pasarFecha);
    var est = estacionesDelGrupo(g, false);
    var fechas = fechasConSellos(g);
    var nClase = fechas.indexOf(pasarFecha) >= 0 ? fechas.indexOf(pasarFecha) + 1 : fechas.filter(function(f){ return f < pasarFecha; }).length + 1;
    var c = {C: 0, N: 0, P: 0}, sin = 0;
    g.estudiantes.forEach(function(e){ var x = dia[e.id]; if(x && c[x.e] != null) c[x.e]++; else sin++; });
    var html = '<div class="card sellos-card"><h2>Sellos · clase '+nClase+' <small class="helptext">('+esc(displayFecha(pasarFecha))+')</small></h2>';
    html += '<p class="helptext" style="margin-top:0;">El entregable de hoy: <b>✓</b> cumple, <b>✗</b> no cumple, <b>…</b> pendiente. La cuenta de ✓ de cada unidad llena «Trabajos en clase» (si escribes un valor a mano en Calificaciones, se respeta).</p>';
    html += '<div class="sellos-resumen"><span class="sC">✓ '+c.C+'</span><span class="sN">✗ '+c.N+'</span><span class="sP">… '+c.P+'</span><span>sin marcar '+sin+'</span></div>';
    if(sin) html += '<div class="row"><button class="btn secondary" id="btnSellosTodos">✓ a los '+sin+' que faltan por marcar</button><span class="helptext" style="margin:0;">No incluye a quien tiene falta hoy.</span></div>';
    var porEst = {}, hayEst = false;
    g.estudiantes.forEach(function(e, i){
      var n = est[e.id] || 0; if(n) hayEst = true;
      (porEst[n] = porEst[n] || []).push({e: e, i: i});
    });
    if(!hayEst){
      html += '<div class="sello-lista">'+g.estudiantes.map(function(e, i){ return htmlFilaSello(g, e, i, dia, asis, est); }).join("")+'</div>';
      html += '<p class="helptext">Para trabajar por estaciones, elige la estación (1-5) de cada alumno: aparecen agrupados y puedes marcar a toda la estación de una vez.</p>';
    } else {
      [1, 2, 3, 4, 5, 0].forEach(function(n){
        var lista = porEst[n]; if(!lista) return;
        html += '<div class="sello-estacion"><div class="sello-est-cab"><b>'+(n ? 'Estación '+n : 'Sin estación')+'</b> <small class="helptext">('+lista.length+')</small>';
        if(n) html += '<span class="sello-est-acc"><button class="btn secondary" data-est-todos="'+n+'" data-val="C">✓ Todos</button><button class="btn secondary" data-est-todos="'+n+'" data-val="N">✗ Todos</button></span>';
        html += '</div>'+lista.map(function(x){ return htmlFilaSello(g, x.e, x.i, dia, asis, est); }).join("")+'</div>';
      });
    }
    return html + '</div>';
  }

  // Consulta a Supabase (solo lectura, solo admin) qué alumnos del grupo tienen matrícula.
  async function cargarMatriculas(g){
    var firma = g.estudiantes.map(function(e){ return e.id; }).join("|");
    var api = window.FullStatusSupabase;
    var entrada = { firma: firma, estado: "cargando", filas: {}, msg: "" };
    matPorGrupo[g.id] = entrada;
    try {
      if(!api || !api.rpc){ entrada.estado = "error"; entrada.msg = "Falta cargar supabase-asistencias.js."; }
      else if(!navigator.onLine){ entrada.estado = "sinConexion"; entrada.msg = "Sin conexión: la matrícula se consulta en línea."; }
      else {
        var res = await api.rpc("consultar_matriculas", {
          p_grupo: g.grupoBase || g.nombre,
          p_alumnos: g.estudiantes.map(function(e){ return {id: String(e.id), nombre: e.nombre}; })
        });
        if(res && res.sinSesion){ entrada.estado = "sinSesion"; entrada.msg = "Inicia sesión en ☁ Alumnos para ver las matrículas."; }
        else {
          entrada.estado = "ok";
          // Las sugerencias de «nombre parecido» del servidor no se muestran: cuenta como «sin matrícula».
          (res || []).forEach(function(f){ entrada.filas[f.id] = f.estado === "posible" ? {id: f.id, nombre: f.nombre, estado: "sin"} : f; });
        }
      }
    } catch(err){ entrada.estado = "error"; entrada.msg = "No se pudo consultar: " + (err && err.message || err); }
    render();
  }

  // Guarda (alta) o corrige (edición) la matrícula de un alumno en Supabase con la función guardar_matricula
  // (solo admin). En una edición el servidor cambia la matrícula también en todo su historial, todo o nada.
  async function guardarMatricula(g, est, anterior, nueva){
    var api = window.FullStatusSupabase;
    if(!api || !api.rpc){ showToast("Falta cargar supabase-asistencias.js."); return; }
    if(!navigator.onLine){ showToast("Sin conexión: la matrícula se guarda en línea."); return; }
    matGuardando = true;
    if(matEdit) matEdit.valor = nueva;
    render();
    try {
      var res = await api.rpc("guardar_matricula", {
        p_grupo: g.grupoBase || g.nombre,
        p_nombre: est.nombre,
        p_matricula_anterior: anterior || "",
        p_matricula: nueva
      });
      if(res && res.sinSesion){
        showToast("Inicia sesión en ☁ Alumnos (administrador) para guardar la matrícula.");
      } else {
        matEdit = null;
        matPorGrupo = {};   // fuerza a releer las matrículas de todos los grupos
        showToast(anterior ? "Matrícula actualizada: " + nueva + "." : "Matrícula agregada: " + nueva + ".");
      }
    } catch(err){
      showToast("No se pudo guardar: " + (err && err.message || err));
    }
    matGuardando = false;
    render();
  }

  // Datos de matrícula del grupo (consulta una vez si la columna está abierta y no hay datos o cambió la lista).
  function asegurarMatriculas(g, forzar){
    var cache = matPorGrupo[g.id];
    var firma = g.estudiantes.map(function(e){ return e.id; }).join("|");
    if((matVisible || forzar) && (!cache || cache.firma !== firma)){
      cache = matPorGrupo[g.id] = { firma: firma, estado: "cargando", filas: {}, msg: "" };
      setTimeout(function(){ cargarMatriculas(g); }, 0);
    }
    return cache;
  }
  // true si el alumno tiene matrícula en Supabase (coincidencia única por nombre).
  function tieneMatricula(cache, e){
    var f = cache && cache.estado === "ok" ? cache.filas[e.id] : null;
    return !!(f && f.estado === "ok");
  }
  function celdaMatriculaHtml(cache, e){
    var f = cache && cache.estado === "ok" ? cache.filas[e.id] : null;
    if(f && f.estado === "ok") return esc(f.matricula);
    if(f && f.estado === "ambiguo") return '<span style="color:var(--retardo);">⚠ Varias coincidencias</span>';
    if(f) return '<span style="color:var(--falta);">Sin matrícula</span>';
    return "";
  }

  // PRISMAL MESH: sección plegable «Cuentas de alumnos» (pestaña Grupos). Por alumno del grupo activo dice si su
  // cuenta de FullStatus Student ya tiene contraseña, si el registro está habilitado o si está bloqueada, y deja
  // restablecer la contraseña (la borra y habilita crear otra) o habilitar el registro. Los datos vienen de
  // consultar_matriculas (solo admin), la misma consulta de la columna Matrícula.
  function renderCuentasAlumnos(g){
    if(!g || !g.estudiantes || !g.estudiantes.length) return "";
    var cache = matPorGrupo[g.id];
    var firma = g.estudiantes.map(function(e){ return e.id; }).join("|");
    if(cuentasAbierto && (!cache || cache.firma !== firma)){
      cache = matPorGrupo[g.id] = { firma: firma, estado: "cargando", filas: {}, msg: "" };
      setTimeout(function(){ cargarMatriculas(g); }, 0);
    }
    var html = '<details class="card" id="detCuentas"'+(cuentasAbierto ? " open" : "")+'><summary style="cursor:pointer;font-weight:700;">Cuentas de alumnos (contraseña) · '+esc(g.nombre)+'</summary>';
    if(!cuentasAbierto) return html + "</details>";
    if(!cache || cache.estado === "cargando") return html + '<p class="helptext">Consultando cuentas…</p></details>';
    if(cache.estado !== "ok") return html + '<p class="helptext">'+esc(cache.msg)+' <button class="link-sutil" id="btnRefrescarCuentas">Reintentar</button></p></details>';
    var con = 0, sin = 0, porHabilitar = [];
    var filas = "";
    g.estudiantes.forEach(function(e, i){
      var f = cache.filas[e.id], cuenta = "", accion = "";
      if(f && f.estado === "ok"){
        if(f.tiene_password){
          con++;
          cuenta = '<span style="color:var(--presente);font-weight:600;">Con contraseña</span>';
          accion = '<button class="link-sutil" data-reset-pass="'+esc(f.matricula)+'" data-nombre="'+esc(e.nombre)+'">Restablecer contraseña</button>';
        } else {
          sin++;
          if(f.puede_crear){
            cuenta = '<span style="color:var(--retardo);font-weight:600;">Sin contraseña</span> · registro habilitado';
            accion = '<button class="link-sutil" data-hab-pass="'+esc(f.matricula)+'" data-valor="0">Cerrar registro</button>';
          } else {
            cuenta = '<span style="color:var(--falta);font-weight:600;">Sin contraseña</span> · registro cerrado';
            accion = '<button class="link-sutil" data-hab-pass="'+esc(f.matricula)+'" data-valor="1">Habilitar registro</button>';
            porHabilitar.push(f.matricula);
          }
        }
        if(f.bloqueado) cuenta += ' · <b>bloqueada por intentos fallidos</b>';
      } else {
        cuenta = '<span class="helptext" style="margin:0;">Sin matrícula en Supabase</span>';
      }
      filas += '<tr><td>'+(i+1)+'. '+esc(e.nombre)+'</td><td class="helptext" style="white-space:nowrap;">'+esc(f && f.matricula ? f.matricula : "")+'</td><td>'+cuenta+'</td><td>'+accion+'</td></tr>';
    });
    html += '<div class="row" style="justify-content:space-between;align-items:center;">';
    html += '<span class="helptext" style="margin:0;">'+con+' con contraseña · '+sin+' sin contraseña <button class="link-sutil" id="btnRefrescarCuentas">Actualizar</button></span>';
    if(porHabilitar.length) html += '<button class="btn secondary" id="btnHabilitarTodos" data-matriculas="'+esc(porHabilitar.join(","))+'">Habilitar registro a los '+porHabilitar.length+' sin contraseña</button>';
    html += '</div><div class="table-scroll"><table class="registro"><tbody>'+filas+'</tbody></table></div>';
    html += '<p class="helptext">«Restablecer» borra la contraseña del alumno y le deja crear una nueva desde la app. Un alumno sin contraseña solo puede crearla si su registro está habilitado.</p></details>';
    return html;
  }

  function renderPasarListaCompleta(g, bucket){
    var cache = matPorGrupo[g.id];
    var firmaActual = g.estudiantes.map(function(e){ return e.id; }).join("|");
    // Si la columna está abierta y no hay datos (o cambió la lista de alumnos), se consulta una vez.
    if(matVisible && (!cache || cache.firma !== firmaActual)){
      cache = matPorGrupo[g.id] = { firma: firmaActual, estado: "cargando", filas: {}, msg: "" };
      setTimeout(function(){ cargarMatriculas(g); }, 0);
    }
    var html = '<div class="card">';
    html += '<div class="row" style="justify-content:space-between;align-items:center;margin-bottom:6px;">';
    html += '<button class="link-sutil" id="btnToggleMatriculas" aria-expanded="'+(matVisible?"true":"false")+'">Matrícula '+(matVisible?"▾":"▸")+'</button>';
    if(matVisible && cache){
      if(cache.estado === "ok"){
        var conM = 0, sinM = 0;
        g.estudiantes.forEach(function(e){ var f = cache.filas[e.id]; if(f && f.estado === "ok") conM++; else sinM++; });
        html += '<span class="helptext" style="margin:0;">'+conM+' con matrícula · '+sinM+' sin matrícula <button class="link-sutil" id="btnRefrescarMatriculas">Actualizar</button></span>';
      } else if(cache.estado === "cargando"){
        html += '<span class="helptext" style="margin:0;">Consultando matrículas…</span>';
      } else {
        html += '<span class="helptext" style="margin:0;">'+esc(cache.msg)+' <button class="link-sutil" id="btnRefrescarMatriculas">Reintentar</button></span>';
      }
    }
    html += '</div>';
    html += '<table class="registro">';
    g.estudiantes.forEach(function(e, i){
      var v = bucket[e.id] || "";
      html += "<tr><td>"+(i+1)+". "+esc(e.nombre)+"</td>";
      if(matVisible){
        var f = cache && cache.estado === "ok" ? cache.filas[e.id] : null;
        var celda = "";
        if(f && f.estado === "ok") celda = esc(f.matricula);
        else if(f && f.estado === "ambiguo") celda = '<span style="color:var(--retardo);">⚠ Varias coincidencias</span>';
        else if(f) celda = '<span style="color:var(--falta);">Sin matrícula</span>';
        html += '<td class="helptext" style="white-space:nowrap;">'+celda+'</td>';
      }
      html += '<td class="estados">';
      ESTADOS.forEach(function(code){
        html += '<span class="chip '+code+(v===code?" on":"")+'" data-chip data-estudiante="'+esc(e.id)+'" data-estado="'+code+'">'+ESTADO_VALOR_EXPORT[code]+"</span>";
      });
      html += "</td></tr>";
    });
    html += "</table></div>";
    return html;
  }

  function renderSegundoPase(g, bucket){
    if(!pasarSegundaLista || pasarSegundaLista.length === 0){
      var htmlVacio = '<div class="card completo">';
      htmlVacio += "<h3>Sin faltas que revisar</h3>";
      htmlVacio += '<p class="helptext">No hay estudiantes marcados con falta en esta fecha.</p>';
      htmlVacio += '<div class="row" style="justify-content:center;">';
      htmlVacio += '<button class="btn secondary" id="btnVolverResumen">Volver</button>';
      htmlVacio += "</div></div>";
      return htmlVacio;
    }

    if(pasarSegundaIndex >= pasarSegundaLista.length){
      var resumen = resumenDia(g, bucket, pasarFecha);
      var htmlFin = '<div class="card completo">';
      htmlFin += "<h3>Segundo pase completo</h3>";
      htmlFin += '<p class="helptext">'+esc(g.nombre)+' — '+displayFecha(pasarFecha)+'</p>';
      htmlFin += '<div class="resumen-final">';
      htmlFin += '<span><b style="color:var(--presente)">'+(resumen.P + resumen.J)+'</b>presentes</span>';
      htmlFin += '<span><b style="color:var(--falta)">'+resumen.A+'</b>faltas</span>';
      htmlFin += '<span><b style="color:var(--retardo)">'+resumen.R+'</b>retardos</span>';
      htmlFin += "</div>";
      htmlFin += '<p class="helptext">Cada 3 retardos de un alumno equivalen a 1 falta y 2 asistencias.</p>';
      htmlFin += '<div class="row" style="justify-content:center;">';
      htmlFin += '<button class="btn secondary" id="btnRevisarLista">Revisar y corregir</button>';
      htmlFin += '<button class="btn secondary" id="btnReiniciarLista">Empezar de nuevo</button>';
      htmlFin += "</div></div>";
      return htmlFin;
    }

    var estId = pasarSegundaLista[pasarSegundaIndex];
    var est = g.estudiantes.find(function(e){ return e.id === estId; });
    if(!est){
      pasarSegundaIndex++;
      return renderSegundoPase(g, bucket);
    }
    var pct = Math.round((pasarSegundaIndex / pasarSegundaLista.length) * 100);

    var htmlTarjeta = '<div class="progreso">';
    htmlTarjeta += '<div style="flex:1;"><div class="progreso-texto">Segundo pase — '+(pasarSegundaIndex+1)+' de '+pasarSegundaLista.length+'</div><div class="barra"><div class="barra-fill" style="width:'+pct+'%;"></div></div></div>';
    htmlTarjeta += "</div>";

    htmlTarjeta += '<div class="tarjeta">';
    htmlTarjeta += '<div class="num-lista">Marcado como falta</div>';
    htmlTarjeta += '<div class="nombre-grande">'+esc(est.nombre)+'</div>';
    htmlTarjeta += '<div class="botones-estado">';
    htmlTarjeta += '<button class="btn-estado retardo" data-marcar-segunda="R">Llegó (Retardo)</button>';
    htmlTarjeta += '<button class="btn-estado falta" data-marcar-segunda="A">Sigue de falta</button>';
    htmlTarjeta += "</div>";
    htmlTarjeta += '<div class="fila-secundaria">';
    htmlTarjeta += '<button class="link-sutil" id="btnAnteriorSegunda" '+(pasarSegundaIndex===0?"disabled":"")+'>‹ Anterior</button>';
    htmlTarjeta += '<button class="link-sutil" id="btnSaltarSegunda">Omitir por ahora</button>';
    htmlTarjeta += "</div></div>";
    return htmlTarjeta;
  }

  // =========================================================
  // HISTORIAL
  // =========================================================
  function renderHistorial(){
    var g = grupoActivo();
    if(!g) return htmlSinGrupos();

    var todasFechas = fechasDelGrupo(g.id);
    var fechas = fechasFiltradas(g, todasFechas);
    var unidades = unidadesDelGrupo(g);
    var umbralRem = umbralRemedialFaltas(g);

    var html = '<div class="card">';
    html += '<div class="hist-head"><div><div class="eyebrow">Consulta de asistencia</div><h2>Historial de '+esc(g.nombre)+'</h2></div></div>';
    html += '<div class="hist-summary">';
    var unidadSel = histUnidad ? unidades.find(function(u){ return u.id === histUnidad; }) : null;
    html += '<div><strong>'+fechas.length+'</strong><span> '+(unidadSel ? 'días en '+esc(unidadSel.nombre) : 'días registrados')+'</span></div>';
    if(umbralRem !== null){
      var enRemedialTotal = g.estudiantes.filter(function(e){ return faltasTotalesAlumno(g, e.id) >= umbralRem; }).length;
      html += '<div><strong'+(enRemedialTotal>0?' style="color:var(--falta)"':'')+'>'+enRemedialTotal+'</strong><span> en remedial por faltas</span></div>';
    }
    html += '</div>';
    html += '<div class="hist-toolbar">';
    html += '<div class="field" style="margin-bottom:0;"><label for="selUnidadHistorial">Unidad</label><select id="selUnidadHistorial"'+(unidades.length?'':' disabled')+'><option value="">'+(unidades.length?'Todas las unidades':'Sin unidades definidas')+'</option>';
    unidades.forEach(function(u){
      html += '<option value="'+esc(u.id)+'" '+(u.id===histUnidad?"selected":"")+'>'+esc(u.nombre)+' ('+displayFecha(u.desde)+' - '+displayFecha(u.hasta)+')</option>';
    });
    html += '</select></div>';
    html += '<div class="field" style="margin-bottom:0;"><label for="histDesde">Desde</label><input type="date" id="histDesde" value="'+histDesde+'"></div>';
    html += '<div class="field" style="margin-bottom:0;"><label for="histHasta">Hasta</label><input type="date" id="histHasta" value="'+histHasta+'"></div>';
    html += '<button class="btn secondary" id="btnLimpiarFiltro">Quitar filtro</button>';
    html += "</div>";
    html += '<div class="hist-legend"><span><b class="legend-P">1</b> Asistencia</span><span><b class="legend-A">0</b> Falta</span><span><b class="legend-R">2</b> Retardo</span><span><b class="legend-J">J</b> Falta justificada</span></div>';
    // Rediseño (25/dic/2026): reglas en una línea cada una (antes, párrafos completos).
    html += '<p class="helptext hist-rule">3 retardos = 1 falta. La justificada («J») cuenta como asistencia: toca una falta («0») en la tabla para justificarla.</p>';
    html += '<p class="helptext hist-rule">'+(umbralRem !== null
      ? '<b>Remedial por faltas:</b> desde <b>'+umbralRem+' faltas</b> en todo el registro (con '+unidades.length+' unidades).'
      : '<b>Remedial por faltas:</b> pon 2, 3 o 4 unidades en «Unidades y periodos» (abajo) para calcularlo.')+'</p>';

    if(fechas.length === 0 || g.estudiantes.length === 0){
      html += '<p class="empty">Todavía no hay registros de asistencia'+(fechas.length===0?" en este rango de fechas":"")+'.</p></div>';
      html += renderUnidades(g, todasFechas);
      html += renderEditorFechas(g, todasFechas);
      html += renderJustificantes(g);
      return html;
    }

    // Matrícula (columna plegable): quién la tiene y quién no, con filtro para ver solo un grupo de alumnos.
    var cacheMat = asegurarMatriculas(g);
    var matListo = matVisible && cacheMat && cacheMat.estado === "ok";
    var estudiantesVista = g.estudiantes;
    html += '<div class="row" style="justify-content:space-between;align-items:center;margin-bottom:6px;">';
    html += '<button class="link-sutil" id="btnToggleMatriculas" aria-expanded="'+(matVisible?"true":"false")+'">Matrícula '+(matVisible?"▾":"▸")+'</button>';
    if(matVisible && cacheMat){
      if(matListo){
        var conM = 0, sinM = 0;
        g.estudiantes.forEach(function(e){ if(tieneMatricula(cacheMat, e)) conM++; else sinM++; });
        html += '<span class="helptext" style="margin:0;">'+conM+' con matrícula · '+sinM+' sin matrícula ';
        html += '<select id="selMatFiltro" aria-label="Filtrar por matrícula"><option value="todos"'+(matFiltro==="todos"?" selected":"")+'>Todos</option><option value="sin"'+(matFiltro==="sin"?" selected":"")+'>Solo sin matrícula</option><option value="con"'+(matFiltro==="con"?" selected":"")+'>Solo con matrícula</option></select> ';
        html += '<button class="link-sutil" id="btnRefrescarMatriculas">Actualizar</button></span>';
        if(matFiltro === "sin") estudiantesVista = g.estudiantes.filter(function(e){ return !tieneMatricula(cacheMat, e); });
        else if(matFiltro === "con") estudiantesVista = g.estudiantes.filter(function(e){ return tieneMatricula(cacheMat, e); });
      } else if(cacheMat.estado === "cargando"){
        html += '<span class="helptext" style="margin:0;">Consultando matrículas…</span>';
      } else {
        html += '<span class="helptext" style="margin:0;">'+esc(cacheMat.msg)+' <button class="link-sutil" id="btnRefrescarMatriculas">Reintentar</button></span>';
      }
    }
    html += '</div>';

    html += '<div class="table-scroll"><table class="matriz"><thead><tr><th>Estudiante</th>'+(matVisible?'<th>Matrícula</th>':'');
    var unidadPrevia = null;
    fechas.forEach(function(f, i){
      var u = unidadDeFecha(g, f);
      var uid_ = u ? u.id : "";
      var inicio = unidades.length && i > 0 && uid_ !== unidadPrevia;
      unidadPrevia = uid_;
      html += '<th'+(inicio?' class="unidad-inicio"':'')+'>'+displayFecha(f)+(unidades.length?'<small class="unidad-etiqueta">'+(u?esc(u.nombre):"Sin unidad")+'</small>':'')+"</th>";
    });
    html += "<th>Total presente</th>";
    // Faltas del periodo visible: si hay una unidad seleccionada (o un rango de fechas), solo cuenta esas fechas.
    html += '<th title="Faltas en las fechas mostradas (incluye 1 falta por cada 3 retardos)">Faltas'+(unidadSel?'<small class="unidad-etiqueta">'+esc(unidadSel.nombre)+'</small>':'')+"</th></tr></thead><tbody>";
    estudiantesVista.forEach(function(e){
      var faltasTot = umbralRem !== null ? faltasTotalesAlumno(g, e.id) : 0;
      var enRemedial = umbralRem !== null && faltasTot >= umbralRem;
      html += '<tr'+(enRemedial?' class="fila-remedial"':'')+'><td title="'+esc(e.nombre)+(enRemedial?' — Remedial por faltas: '+faltasTot+' en total (límite '+umbralRem+')':'')+'">'+esc(e.nombre)+(enRemedial?' <span class="etiqueta-remedial">Remedial</span>':'')+"</td>";
      if(matVisible) html += '<td class="helptext" style="white-space:nowrap;">'+celdaMatriculaHtml(cacheMat, e)+'</td>';
      var totalP = 0, totalR = 0, totalA = 0;
      var unidadPreviaFila = null;
      fechas.forEach(function(f, i){
        var v = ((state.asistencias[g.id] || {})[f] || {})[e.id] || "";
        var justificada = v === "A" && esJustificada(g.id, f, e.id);
        if(v==="P" || justificada) totalP++;
        else if(v==="R") totalR++;
        else if(v==="A") totalA++; // falta sin justificar (las justificadas ya contaron como presentes)
        var uf = unidadDeFecha(g, f);
        var ufId = uf ? uf.id : "";
        var inicioCelda = unidades.length && i > 0 && ufId !== unidadPreviaFila;
        unidadPreviaFila = ufId;
        var clase = (justificada ? "mark-J" : (v?"mark-"+v:"mark-empty")) + (inicioCelda ? " unidad-inicio" : "");
        var texto = justificada ? "J" : (v?ESTADO_VALOR_EXPORT[v]:"–");
        var atributos = (v==="A") ? ' data-justificar data-estudiante="'+esc(e.id)+'" data-fecha="'+esc(f)+'" title="Tocar para '+(justificada?"quitar el justificante":"marcar como justificada")+'"' : '';
        html += '<td class="'+clase+'"'+atributos+'>'+texto+"</td>";
      });
      html += "<td><b>"+totalAsistencias(totalP, totalR)+"</b></td>";
      // Misma regla que "Total presente": faltas + 1 por cada 3 retardos, así presentes + faltas = días mostrados.
      var faltasVista = faltasEquivalentes(totalA, totalR);
      html += '<td><b'+(faltasVista>0?' style="color:var(--falta)"':'')+'>'+faltasVista+"</b></td></tr>";
    });
    html += "</tbody></table></div>";

    html += '<div class="hist-actions">';
    html += '<button class="btn" id="btnCopiarExcel">Copiar para pegar en Excel</button>';
    html += '<button class="btn secondary" id="btnDescargarXlsx">Descargar Excel institucional</button>';
    html += "</div>";
    html += "</div>";
    html += renderUnidades(g, todasFechas);
    html += renderEditorFechas(g, todasFechas);
    html += renderJustificantes(g);
    return html;
  }

  // PRISMAL MESH (21/dic/2026): IA · IMPORTAR LISTAS. «Necesitas empezar a implementar IA…» → el profesor eligió «Importar
  // listas». Sube la lista de la escuela (PDF, foto o Excel); la función Edge «ia-lista» se la pasa a Claude y regresa
  // grupo, materia y alumnos (nombre y matrícula) con avisos. El profesor revisa y corrige aquí, y con un botón se crea el
  // grupo (o se agregan al grupo activo) y se registran en Supabase (RPC importar_alumnos: alta, reactivar o cambiar de grupo
  // a quien estaba inactivo; avisa de quien está activo en otro grupo). Solo con la sesión de administrador; la clave de la
  // API vive en los secretos de Supabase.
  var iaLista = null;   // {leyendo, archivo, error, codigo, res, grupo, materia, filas:[{nombre, matricula, incl}], registrar, guardando, resultado}
  function claveOrdenNombre(t){ return tokensNombre(t).sort().join(" "); }
  function leerArchivoComo(archivo, modo){
    return new Promise(function(ok, mal){
      var fr = new FileReader();
      fr.onload = function(){ ok(fr.result); };
      fr.onerror = function(){ mal(new Error("No se pudo leer el archivo.")); };
      if(modo === "texto") fr.readAsText(archivo); else if(modo === "buffer") fr.readAsArrayBuffer(archivo); else fr.readAsDataURL(archivo);
    });
  }
  // Fotos grandes: se reducen (lado mayor 2200 px, JPEG) para que suban rápido y cuesten menos.
  function prepararImagen(dataUrl){
    return new Promise(function(ok){
      var img = new Image();
      img.onload = function(){
        var lado = Math.max(img.width, img.height), esc = lado > 2200 ? 2200 / lado : 1;
        if(esc === 1 && dataUrl.length < 4500000){ ok(dataUrl); return; }
        var c = document.createElement("canvas");
        c.width = Math.round(img.width * esc); c.height = Math.round(img.height * esc);
        c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
        ok(c.toDataURL("image/jpeg", 0.85));
      };
      img.onerror = function(){ ok(dataUrl); };
      img.src = dataUrl;
    });
  }
  // PRISMAL MESH (22/dic/2026): «no voy a estar pagando una IA, quiero todo gratis» → Excel, CSV y PDF con texto se leen
  // AQUÍ MISMO, sin IA y sin mandar los datos a nadie (pdf.js para el PDF; ExcelJS para el Excel). Solo una foto o un PDF
  // escaneado (sin texto), o una lista que no se entendió, se manda a la IA gratuita (Gemini) por la función «ia-lista».
  var pdfjsCargando = null;
  function cargarPdfJs(){
    if(window.pdfjsLib) return Promise.resolve(window.pdfjsLib);
    if(pdfjsCargando) return pdfjsCargando;
    pdfjsCargando = new Promise(function(ok, mal){
      var sc = document.createElement("script");
      sc.src = "vendor/pdfjs/pdf.min.js";
      sc.onload = function(){
        var lib = window.pdfjsLib;
        if(!lib){ pdfjsCargando = null; mal(new Error("No se pudo cargar el lector de PDF.")); return; }
        lib.GlobalWorkerOptions.workerSrc = "vendor/pdfjs/pdf.worker.min.js";
        ok(lib);
      };
      sc.onerror = function(){ pdfjsCargando = null; mal(new Error("No se pudo cargar el lector de PDF.")); };
      document.head.appendChild(sc);
    });
    return pdfjsCargando;
  }
  // Texto del PDF como filas de celdas (las palabras se juntan por renglón; un hueco grande separa columnas).
  async function filasDePdf(buffer){
    var lib = await cargarPdfJs();
    var doc = await lib.getDocument({data: new Uint8Array(buffer)}).promise;
    var filas = [], letras = 0;
    for(var p = 1; p <= doc.numPages && p <= 40; p++){
      var tc = await (await doc.getPage(p)).getTextContent();
      var items = tc.items.filter(function(it){ return it.str && it.str.trim(); }).map(function(it){
        return {t: it.str, x: it.transform[4], y: it.transform[5], w: it.width || 0, h: Math.abs(it.transform[3]) || 10};
      });
      items.sort(function(a, b){ return b.y - a.y || a.x - b.x; });
      var lineas = [];
      items.forEach(function(it){
        letras += it.t.replace(/\s/g, "").length;
        var L = lineas.find(function(l){ return Math.abs(l.y - it.y) <= Math.max(2, it.h * 0.45); });
        if(!L){ L = {y: it.y, items: []}; lineas.push(L); }
        L.items.push(it);
      });
      lineas.sort(function(a, b){ return b.y - a.y; }).forEach(function(L){
        L.items.sort(function(a, b){ return a.x - b.x; });
        var celdas = [], act = null, finX = null;
        L.items.forEach(function(it){
          var hueco = finX === null ? 0 : it.x - finX;
          if(act !== null && hueco > Math.max(8, it.h * 1.2)){ celdas.push(act); act = null; }
          act = act === null ? it.t : act + (hueco > it.h * 0.12 && !/\s$/.test(act) && !/^\s/.test(it.t) ? " " : "") + it.t;
          finX = it.x + it.w;
        });
        if(act !== null) celdas.push(act);
        filas.push(celdas.map(function(c){ return c.replace(/\s+/g, " ").trim(); }).filter(Boolean));
      });
    }
    return {filas: filas, letras: letras, paginas: doc.numPages};
  }
  async function filasDeExcel(archivo){
    if(typeof ExcelJS === "undefined") throw new Error("No se pudo abrir el Excel en este equipo; guárdalo como PDF.");
    var wb = new ExcelJS.Workbook();
    await wb.xlsx.load(await leerArchivoComo(archivo, "buffer"));
    var filas = [];
    wb.eachSheet(function(hoja){
      filas.push(["== Hoja: " + hoja.name]);
      hoja.eachRow({includeEmpty: false}, function(fila){
        var celdas = [];
        fila.eachCell({includeEmpty: true}, function(c){ var t = c.text != null ? c.text : (c.value == null ? "" : String(c.value)); celdas.push(String(t).replace(/[\t\n\r]+/g, " ").trim()); });
        if(celdas.some(Boolean)) filas.push(celdas);
      });
    });
    return filas;
  }
  function filasDeCsv(texto){
    var lineas = String(texto || "").split(/\r?\n/);
    var sep = /\t/.test(texto) ? "\t" : (lineas.slice(0, 20).join("").split(";").length > lineas.slice(0, 20).join("").split(",").length ? ";" : ",");
    return lineas.map(function(l){ return l.split(sep).map(function(c){ return c.replace(/^"|"$/g, "").trim(); }); }).filter(function(f){ return f.some(Boolean); });
  }
  var RX_NOMBRE = /^[A-Za-zÁÉÍÓÚÜÑáéíóúüñ'´`.\- ]+$/;
  var RX_ENCABEZADO = /^(no\.?|num\.?|núm\.?|n[°º]|#|matr[ií]cula|nombre(s)?|nombre del alumno|nombre completo|alumno|alumnos|apellido(s)?|apellido paterno|apellido materno|paterno|materno|grupo|carrera|cuatrimestre|firma|observaciones|estatus|status|sexo|género|curp|correo|email|teléfono|calificaci[oó]n)$/i;
  var RX_NO_NOMBRE = /^(m|f|h|activo|activa|regular|irregular|inscrito|inscrita|reinscrito|reinscrita|baja|si|sí|no|ok)$/i;
  // Filas de celdas → {grupo, materia, alumnos:[{matricula, nombre}], avisos}. Una fila es alumno si trae un nombre (2+ palabras)
  // y una matrícula (7-10 dígitos), o un número de lista después del encabezado de la tabla.
  function analizarFilasLista(filas){
    var alumnos = [], avisos = [], grupo = "", materia = "", porMat = {}, encabezado = false, bajas = [];
    var texto = filas.map(function(f){ return f.join(" "); }).join("\n");
    var mg = texto.match(/\bGRUPO\s*[:.]?\s*([0-9]{1,2})\s*[°º]?\s*[-\s]?\s*([A-Z])\b/i);
    if(mg) grupo = mg[1] + mg[2].toUpperCase();
    var mm = texto.match(/\b(?:ASIGNATURA|MATERIA)\s*[:.]\s*([^\n\t|]{3,80})/i);
    if(mm) materia = mm[1].replace(/\s+(GRUPO|CUATRIMESTRE|PERIODO|DOCENTE|PROFESOR)\b.*$/i, "").trim();
    filas.forEach(function(f){
      var celdas = f.map(function(c){ return String(c == null ? "" : c).trim(); }).filter(Boolean);
      if(!celdas.length) return;
      if(celdas.some(function(c){ return /^(nombre|nombre del alumno|nombre completo|alumno|matr[ií]cula|apellido paterno)$/i.test(c); })){ encabezado = true; return; }
      var mat = "", numLista = false, partes = [];
      celdas.forEach(function(c, i){
        if(!mat && /^\d{7,10}$/.test(c.replace(/\s/g, ""))){ mat = c.replace(/\s/g, ""); return; }
        if(i === 0 && /^\d{1,3}[.)]?$/.test(c)){ numLista = true; return; }
        // celda con número de lista y/o matrícula pegados al nombre (renglón de PDF sin columnas)
        var m = c.match(/^(?:(\d{1,3})[.)]?\s+)?(?:(\d{7,10})\s+)?(.*?)(?:\s+(\d{7,10}))?$/);
        if(m && (m[1] || m[2] || m[4])){
          if(m[1] && i === 0) numLista = true;
          if(!mat && (m[2] || m[4])) mat = m[2] || m[4];
          c = (m[3] || "").trim();
        }
        if(c && RX_NOMBRE.test(c) && !RX_ENCABEZADO.test(c) && !RX_NO_NOMBRE.test(c) && /[A-Za-zÁÉÍÓÚÑáéíóúñ]{2}/.test(c)) partes.push(c);
      });
      var nombre = partes.join(" ").replace(/\s+/g, " ").trim().toUpperCase();
      if(nombre.split(" ").length < 2 || nombre.replace(/[^A-ZÁÉÍÓÚÜÑ]/g, "").length < 6) return;
      if(!mat && !(encabezado && numLista)) return;
      if(celdas.some(function(c){ return /^baja$/i.test(c); })){ bajas.push(nombre); return; }
      if(mat && porMat[mat]){ avisos.push("La matrícula " + mat + " aparece dos veces (" + porMat[mat] + " y " + nombre + ")."); return; }
      if(mat) porMat[mat] = nombre;
      alumnos.push({matricula: mat, nombre: nombre});
    });
    var sinMat = alumnos.filter(function(a){ return !a.matricula; }).map(function(a){ return a.nombre; });
    if(sinMat.length) avisos.push("Sin matrícula en la lista: " + sinMat.join(", ") + ".");
    if(bajas.length) avisos.push("No se incluyeron por estar marcados como baja: " + bajas.join(", ") + ".");
    if(alumnos.length && !grupo) avisos.push("No encontré el nombre del grupo en la lista: escríbelo abajo.");
    return {ok: true, es_lista: alumnos.length > 0, grupo: grupo, materia: materia, alumnos: alumnos, avisos: avisos, fuente: "local"};
  }
  // Lectura local; devuelve null si hace falta la IA (foto, PDF escaneado o lista que no se entendió).
  async function leerListaLocal(archivo){
    var nombre = archivo.name || "lista", ext = (nombre.split(".").pop() || "").toLowerCase(), tipo = archivo.type || "";
    if(ext === "pdf" || tipo === "application/pdf"){
      var r = await filasDePdf(await leerArchivoComo(archivo, "buffer"));
      if(r.letras < 40) return null;   // PDF escaneado (imagen): lo lee la IA
      var a = analizarFilasLista(r.filas);
      return a.alumnos.length ? a : null;
    }
    if(ext === "xlsx"){ var ax = analizarFilasLista(await filasDeExcel(archivo)); return ax.alumnos.length ? ax : null; }
    if(ext === "csv" || ext === "txt" || /^text\//.test(tipo)){ var ac = analizarFilasLista(filasDeCsv(await leerArchivoComo(archivo, "texto"))); return ac.alumnos.length ? ac : null; }
    return null;   // fotos
  }
  async function cuerpoParaIA(archivo){
    var nombre = archivo.name || "lista", ext = (nombre.split(".").pop() || "").toLowerCase(), tipo = archivo.type || "";
    if(ext === "pdf" || tipo === "application/pdf"){
      var d = await leerArchivoComo(archivo, "url");
      return {tipo: "pdf", datos: String(d).split(",")[1] || "", nombre_archivo: nombre};
    }
    if(/^image\//.test(tipo) || /^(jpe?g|png|webp|gif)$/.test(ext)){
      var u = await prepararImagen(String(await leerArchivoComo(archivo, "url")));
      var mt = (u.match(/^data:([^;]+);/) || [])[1] || "image/jpeg";
      return {tipo: "imagen", media_type: mt, datos: u.split(",")[1] || "", nombre_archivo: nombre};
    }
    if(ext === "xlsx"){
      var filasX = await filasDeExcel(archivo);
      return {tipo: "texto", texto: filasX.map(function(f){ return f.join("\t"); }).join("\n"), nombre_archivo: nombre};
    }
    if(ext === "csv" || ext === "txt" || /^text\//.test(tipo)){
      return {tipo: "texto", texto: String(await leerArchivoComo(archivo, "texto")), nombre_archivo: nombre};
    }
    if(ext === "xls") throw new Error("Ese Excel es del formato viejo (.xls). Ábrelo y guárdalo como .xlsx o como PDF.");
    throw new Error("Ese tipo de archivo no se puede leer. Usa PDF, foto (JPG o PNG) o Excel (.xlsx).");
  }
  async function leerListaConIA(archivo){
    var api = window.FullStatusSupabase;
    iaLista = {leyendo: true, archivo: archivo.name || "lista", error: "", codigo: "", res: null, filas: [], registrar: true};
    render();
    try {
      var r = null;
      try { r = await leerListaLocal(archivo); } catch(eLocal){ console.warn("[lista] lectura local:", eLocal); r = null; }
      if(!r){
        if(!api || !api.funcion) throw new Error("Falta cargar supabase-asistencias.js.");
        if(!navigator.onLine) throw new Error("Sin conexión: esta lista (foto o PDF escaneado) la lee la IA y necesita internet.");
        var cuerpo = await cuerpoParaIA(archivo);
        r = await api.funcion("ia-lista", cuerpo);
        if(r && r.sinSesion) throw new Error("Inicia sesión en «☁ Alumnos» (administrador) para usar la IA.");
        r.fuente = "ia";
      }
      iaLista.res = r;
      iaLista.grupo = r.grupo || "";
      iaLista.materia = r.materia || "";
      iaLista.filas = (r.alumnos || []).map(function(a){ return {nombre: String(a.nombre || "").toUpperCase().trim(), matricula: String(a.matricula || "").replace(/\s+/g, ""), incl: true}; });
    } catch(e){
      iaLista.error = (e && e.message) || String(e);
      iaLista.codigo = (e && e.codigo) || "";
    }
    iaLista.leyendo = false;
    render();
  }
  function grupoPorNombre(nombre){
    var k = claveIdentidad(nombre || "");
    return k ? state.grupos.find(function(x){ return claveIdentidad(x.nombre) === k; }) : null;
  }
  async function aplicarListaIA(modo){
    var L = iaLista; if(!L || !L.res || L.guardando) return;
    var filas = L.filas.filter(function(f){ return f.incl && f.nombre.trim(); });
    if(!filas.length){ showToast("No hay alumnos marcados."); return; }
    var g, nuevos = 0, repetidos = 0;
    if(modo === "crear"){
      var nombre = String(L.grupo || "").replace(/[\[\]\*\?\/\\:]/g, "").trim().slice(0, 31);
      if(!nombre){ showToast("Escribe el nombre del grupo."); return; }
      if(grupoPorNombre(nombre)){ showToast("Ya tienes un grupo «" + nombre + "»: usa «Agregar a ese grupo»."); return; }
      var otro = state.grupos.find(function(x){ return x.profesor; });
      g = {id: uid(), nombre: nombre, estudiantes: [], materia: String(L.materia || "").trim(), profesor: otro ? otro.profesor : ""};
      ponerUnidadesDelPrograma(g);
      state.hojasPorEliminar = (state.hojasPorEliminar || []).filter(function(n){ return n.trim().toLowerCase() !== nombre.toLowerCase(); });
      state.grupos.push(g);
    } else {
      g = modo === "existente" ? grupoPorNombre(L.grupo) : grupoActivo();
      if(!g){ showToast("No encontré el grupo."); return; }
    }
    var ya = {};
    g.estudiantes.forEach(function(e){ ya[claveOrdenNombre(e.nombre)] = true; });
    filas.forEach(function(f){
      var k = claveOrdenNombre(f.nombre);
      if(ya[k]){ repetidos++; return; }
      ya[k] = true; nuevos++;
      g.estudiantes.push({id: uid(), nombre: f.nombre.trim().toUpperCase()});
    });
    state.grupoActivoId = g.id; pasarIndex = null;
    saveState();
    L.resultado = {grupo: g.nombre, nuevos: nuevos, repetidos: repetidos, creado: modo === "crear", unidades: (g.unidades || []).length, supa: null, supaError: ""};
    if(L.registrar){
      L.guardando = true; render();
      try {
        var r = await window.FullStatusSupabase.rpc("importar_alumnos", {p_grupo: g.grupoBase || g.nombre, p_alumnos: filas.map(function(f){ return {matricula: f.matricula, nombre: f.nombre}; })});
        if(r && r.sinSesion) throw new Error("Inicia sesión en «☁ Alumnos» (administrador) para registrarlos en Supabase.");
        L.resultado.supa = r;
        matPorGrupo = {};   // que se vuelvan a consultar las matrículas
      } catch(e){ L.resultado.supaError = (e && e.message) || String(e); }
      L.guardando = false;
    }
    render();
    showToast(L.resultado.creado ? "Grupo «" + g.nombre + "» creado con " + nuevos + " alumno(s)." : nuevos + " alumno(s) agregado(s) a «" + g.nombre + "».");
  }
  function htmlResultadoIA(R){
    var h = '<div class="exa-aviso" style="margin-top:10px;"><b>' + (R.creado ? 'Grupo «' + esc(R.grupo) + '» creado' : 'Lista agregada a «' + esc(R.grupo) + '»') + '</b>: ' + R.nuevos + ' alumno(s)' +
      (R.repetidos ? ' (' + R.repetidos + ' ya estaban)' : '') + (R.creado && R.unidades ? '; con sus ' + R.unidades + ' unidades del programa' : '') + '.';
    if(R.supaError) h += '<br><span style="color:var(--falta)">No se registraron en Supabase: ' + esc(R.supaError) + '</span>';
    if(R.supa){
      var rs = R.supa.resumen || {}, det = R.supa.detalle || [];
      var nombres = function(est){ return det.filter(function(d){ return d.estado === est; }).map(function(d){ return esc(d.nombre) + (d.anterior ? ' (' + esc(d.anterior) + ')' : ''); }).join(', '); };
      var partes = [];
      if(rs.alta) partes.push(rs.alta + ' cuenta(s) nueva(s)');
      if(rs.reactivado) partes.push(rs.reactivado + ' reactivada(s)');
      if(rs.cambio_de_grupo) partes.push(rs.cambio_de_grupo + ' pasada(s) de su grupo anterior');
      if(rs.ya_estaba) partes.push(rs.ya_estaba + ' ya registrada(s)');
      h += '<br>Supabase: ' + (partes.join(', ') || 'sin cambios') + '.';
      if(rs.en_otro_grupo) h += '<br><span style="color:var(--falta)">Activos en otro grupo (no se movieron): ' + nombres('en_otro_grupo') + '.</span>';
      if(rs.otra_matricula) h += '<br><span style="color:var(--falta)">Ya existen en este grupo con otra matrícula (revísalo): ' + nombres('otra_matricula') + '.</span>';
      if(rs.sin_matricula) h += '<br>Sin matrícula (solo quedaron en tu lista; agrégala con «Editar»): ' + nombres('sin_matricula') + '.';
    }
    return h + '</div>';
  }
  function renderIaLista(){
    var L = iaLista;
    var h = '<div class="card ia-card"><h2>Importar lista de alumnos</h2>';
    h += '<p class="helptext" style="margin-top:0;">Sube la lista de la escuela (Excel, PDF o foto) y se leen nombres y matrículas; tú revisas y con un botón se crea el grupo con sus alumnos y sus cuentas en Supabase. Gratis: el Excel y el PDF se leen aquí mismo; una foto o un PDF escaneado los lee la IA gratuita de Google (Gemini).</p>';
    h += '<button class="btn' + (L && L.res ? ' secondary' : '') + '" id="iaElegir"' + (L && L.leyendo ? ' disabled' : '') + '>' + (L && L.leyendo ? 'Leyendo…' : (L && L.res ? 'Leer otra lista' : 'Elegir lista (PDF, foto o Excel)')) + '</button>';
    h += '<input type="file" id="iaArchivo" accept=".pdf,.xlsx,.csv,.jpg,.jpeg,.png,.webp,image/*,application/pdf" style="display:none"' + (L && L.leyendo ? ' disabled' : '') + '>';
    if(!L) return h + '</div>';
    if(L.leyendo) h += '<p class="helptext">Leyendo «' + esc(L.archivo) + '»… puede tardar unos segundos.</p>';
    if(L.error){
      h += '<div class="exa-aviso error" style="margin-top:10px;">' + esc(L.error);
      if(L.codigo === "falta_clave") h += '<br><br><b>Para activar la IA gratuita (una vez):</b> 1) entra a <b>aistudio.google.com</b> con tu cuenta de Google → «Get API key» → crea una clave (gratis, sin tarjeta); 2) pégala en la pestaña <b>Clases</b> → «Conecta Gemini» (sirve también para preparar clases). No la pegues en ningún chat. En el plan gratuito Google puede usar lo que se le manda para mejorar sus productos. Mientras tanto, usa la lista en Excel o en PDF (no escaneado): esas se leen sin IA.';
      h += '</div>';
    }
    if(L.res){
      if(!L.res.es_lista){
        h += '<div class="exa-aviso error" style="margin-top:10px;">La IA dice que «' + esc(L.archivo) + '» no parece una lista de alumnos.' + ((L.res.avisos || []).length ? '<br>' + L.res.avisos.map(esc).join('<br>') : '') + '</div>';
        return h + '</div>';
      }
      var marcados = L.filas.filter(function(f){ return f.incl; }).length, sinMat = L.filas.filter(function(f){ return f.incl && !f.matricula; }).length;
      h += '<p class="helptext">«' + esc(L.archivo) + '»: ' + L.filas.length + ' alumno(s) leído(s) ' + (L.res.fuente === "ia" ? 'por la IA' : 'en este equipo, sin IA') + '. Revisa y corrige antes de guardar.</p>';
      if((L.res.avisos || []).length) h += '<div class="ia-avisos"><b>Revisa:</b><br>' + L.res.avisos.map(esc).join('<br>') + '</div>';
      h += '<div class="meta-fields" style="margin-top:10px;"><div class="field"><label for="iaGrupo">Grupo</label><input type="text" id="iaGrupo" value="' + esc(L.grupo) + '" placeholder="Ej. 5A" maxlength="31"></div>';
      h += '<div class="field"><label for="iaMateria">Materia</label><input type="text" id="iaMateria" value="' + esc(L.materia) + '" placeholder="Ej. Controladores Lógicos de Programación"></div></div>';
      h += '<div class="ia-filas">';
      L.filas.forEach(function(f, i){
        h += '<div class="ia-fila"><input type="checkbox" data-ia-incl="' + i + '"' + (f.incl ? ' checked' : '') + ' aria-label="Incluir"><span class="ia-num">' + (i + 1) + '</span>' +
          '<input type="text" class="ia-nom" data-ia-nombre="' + i + '" value="' + esc(f.nombre) + '" aria-label="Nombre">' +
          '<input type="text" class="ia-mat' + (f.matricula ? '' : ' ia-falta') + '" data-ia-mat="' + i + '" value="' + esc(f.matricula) + '" placeholder="Matrícula" aria-label="Matrícula"></div>';
      });
      h += '</div>';
      h += '<label class="ia-check"><input type="checkbox" id="iaRegistrar"' + (L.registrar ? ' checked' : '') + '> Registrar también sus cuentas en Supabase (FullStatus Student y exámenes)</label>';
      h += '<p class="helptext" id="iaCuenta">' + marcados + ' marcado(s)' + (sinMat ? ' · ' + sinMat + ' sin matrícula' : '') + '</p>';
      var existe = grupoPorNombre(L.grupo), act = grupoActivo();
      h += '<div class="row">';
      if(existe) h += '<button class="btn" id="iaAgregarExistente"' + (L.guardando ? ' disabled' : '') + '>Agregar a «' + esc(existe.nombre) + '»</button>';
      else h += '<button class="btn" id="iaCrearGrupo"' + (L.guardando ? ' disabled' : '') + '>Crear el grupo con estos alumnos</button>';
      if(act && act !== existe) h += '<button class="btn secondary" id="iaAgregarActivo"' + (L.guardando ? ' disabled' : '') + '>Agregar a «' + esc(act.nombre) + '»</button>';
      h += '<button class="btn secondary" id="iaDescartar">Descartar</button></div>';
      if(L.guardando) h += '<p class="helptext">Registrando en Supabase…</p>';
    }
    if(L.resultado) h += htmlResultadoIA(L.resultado);
    return h + '</div>';
  }

  // PRISMAL MESH (21/dic/2026): UNIDADES DEL PROGRAMA POR MATERIA. «Esta es la materia, dala de alta junto con sus unidades»
  // (programa E-CLP-2, F-DA-01-PA-LIC-61.1): un grupo de Controladores Lógicos de Programación recibe solo sus 3 unidades
  // en cuanto se le escribe la materia (o con el botón de Unidades y periodos si no tiene ninguna). Fechas acordadas con el
  // profesor a partir de las horas del programa (21, 42 y 42 h a 7 h por semana). Los alumnos los agrega él.
  // PRISMAL MESH (31/dic/2026): fechas rehechas con el CALENDARIO ESCOLAR 2026–2027 de UTTECAM y el horario real del profesor.
  // El cuatrimestre empieza el jueves 7/ene (4–6 de enero son vacaciones), hay vacaciones del 22/mar al 2/abr, el 28/abr es el
  // límite de captura de calificaciones ordinarias (con el remedial de la última unidad) y el 29–30/abr son extraordinarios.
  // PLC (martes 2 h, miércoles 3 h, viernes 2 h) tiene 98 h contra 105 del programa: se respetan las 21 h de la Unidad 1 y
  // las 42 h de la Unidad 2, y la Unidad 3 queda con 35 h.
  var PROGRAMAS_MATERIA = [
    {patron: /controladores logicos/, materia: "CONTROLADORES LÓGICOS DE PROGRAMACIÓN", unidades: [
      {nombre: "Unidad 1", titulo: "Fundamentos de los Controladores Lógicos Programables (PLC)", desde: "2027-01-07", hasta: "2027-01-27"},
      {nombre: "Unidad 2", titulo: "Programación de los PLC", desde: "2027-01-28", hasta: "2027-03-10"},
      {nombre: "Unidad 3", titulo: "Aplicaciones PLCs en procesos industriales", desde: "2027-03-11", hasta: "2027-04-28"}
    ]},
    // PRISMAL MESH (22/dic/2026): programa oficial B-CDI-1 (2.° cuatrimestre, 6 h/semana, 90 h: 25 + 20 + 20 + 25).
    // 31/dic/2026: con el calendario escolar y el horario real (martes, miércoles y viernes, 2 h cada día) quedan 84 h; se
    // reparten en proporción al programa, por sesiones: 24 + 18 + 20 + 22 h. La Unidad 3 cierra antes de Semana Santa.
    {patron: /calculo diferencial/, materia: "CÁLCULO DIFERENCIAL", unidades: [
      {nombre: "Unidad 1", titulo: "Funciones Matemáticas", desde: "2027-01-07", hasta: "2027-02-03"},
      {nombre: "Unidad 2", titulo: "Límites y Continuidad", desde: "2027-02-04", hasta: "2027-02-24"},
      {nombre: "Unidad 3", titulo: "La derivada", desde: "2027-02-25", hasta: "2027-03-19"},
      {nombre: "Unidad 4", titulo: "Optimización", desde: "2027-03-20", hasta: "2027-04-28"}
    ]}
  ];
  // Un grupo que ya tenga las fechas anteriores del programa (las del 4/ene al 16/abr) pasa a las nuevas al abrir la app.
  // Solo se cambian las unidades que siguen EXACTAMENTE con la fecha vieja: si el profesor ya movió alguna a mano, se respeta.
  var FECHAS_VIEJAS_PROGRAMA = {
    "CONTROLADORES LÓGICOS DE PROGRAMACIÓN": {"Unidad 1": ["2027-01-04", "2027-01-22"], "Unidad 2": ["2027-01-25", "2027-03-05"], "Unidad 3": ["2027-03-08", "2027-04-16"]},
    "CÁLCULO DIFERENCIAL": {"Unidad 1": ["2027-01-04", "2027-01-29"], "Unidad 2": ["2027-02-01", "2027-02-26"], "Unidad 3": ["2027-03-01", "2027-03-19"], "Unidad 4": ["2027-03-22", "2027-04-16"]}
  };
  function corregirFechasViejasDelPrograma(estado){
    var cambio = false;
    ((estado && estado.grupos) || []).forEach(function(g){
      var prog = programaDeMateria(g.materia), viejas = prog && FECHAS_VIEJAS_PROGRAMA[prog.materia];
      if(!viejas || !Array.isArray(g.unidades)) return;
      g.unidades.forEach(function(u){
        var v = viejas[u.nombre], nueva = prog.unidades.find(function(x){ return x.nombre === u.nombre; });
        if(v && nueva && u.desde === v[0] && u.hasta === v[1]){ u.desde = nueva.desde; u.hasta = nueva.hasta; cambio = true; }
      });
    });
    return cambio;
  }
  // La huella de cada grupo cambia, así que la sincronización entre equipos lo manda sola en su siguiente vuelta.
  try{ if(corregirFechasViejasDelPrograma(state)) localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); }catch(eFechas){}
  function programaDeMateria(materia){
    var k = claveTexto(materia || "");
    return k ? (PROGRAMAS_MATERIA.find(function(p){ return p.patron.test(k); }) || null) : null;
  }
  // Pone las unidades del programa si el grupo no tiene ninguna. Devuelve cuántas puso.
  function ponerUnidadesDelPrograma(g){
    var prog = g && programaDeMateria(g.materia);
    if(!prog || (Array.isArray(g.unidades) && g.unidades.length)) return 0;
    g.unidades = prog.unidades.map(function(u){ return {id: uid(), nombre: u.nombre, desde: u.desde, hasta: u.hasta}; });
    return g.unidades.length;
  }
  function renderUnidades(g, todasFechas){
    var unidades = unidadesDelGrupo(g);
    var html = '<div class="card">';
    html += "<h2>Unidades y periodos</h2>";
    html += '<p class="helptext" style="margin-top:0;">Define las unidades de la materia con su rango de fechas. Cada fecha registrada se asigna a la unidad cuyo rango la contiene, y puedes filtrar el historial por unidad. Las unidades solo se guardan en la app; no cambian el Excel institucional.</p>';
    var prog = programaDeMateria(g.materia);
    if(unidades.length === 0){
      html += '<p class="empty">Este grupo todavía no tiene unidades.</p>';
      if(prog) html += '<div class="row"><button class="btn" id="btnUnidadesPrograma">Poner las '+prog.unidades.length+' unidades del programa</button><span class="helptext" style="margin:0;">'+prog.unidades.map(function(u){ return esc(u.nombre)+': '+displayFecha(u.desde)+' al '+displayFecha(u.hasta); }).join(' · ')+'</span></div>';
    } else {
      html += '<ul class="estudiantes">';
      unidades.forEach(function(u){
        var cuantas = todasFechas.filter(function(f){ return f >= u.desde && f <= u.hasta; }).length;
        var tit = prog && prog.unidades.find(function(x){ return claveTexto(x.nombre) === claveTexto(u.nombre); });
        html += '<li><span><b>'+esc(u.nombre)+'</b>'+(tit ? ' <span class="helptext">· '+esc(tit.titulo)+'</span>' : '')+' — '+displayFecha(u.desde)+' al '+displayFecha(u.hasta)+' <span class="helptext">('+cuantas+' '+(cuantas===1?"día":"días")+')</span></span><button class="btn danger" data-quitar-unidad="'+esc(u.id)+'">Quitar</button></li>';
      });
      html += "</ul>";
    }
    html += '<div class="row" style="margin-top:14px;align-items:flex-end;">';
    html += '<div class="field" style="flex:2;min-width:160px;margin-bottom:0;"><label for="unidadNombre">Nombre</label><input type="text" id="unidadNombre" placeholder="Unidad '+(unidades.length+1)+'" maxlength="60"></div>';
    html += '<div class="field" style="flex:1;min-width:150px;margin-bottom:0;"><label for="unidadDesde">Desde</label><input type="date" id="unidadDesde"></div>';
    html += '<div class="field" style="flex:1;min-width:150px;margin-bottom:0;"><label for="unidadHasta">Hasta</label><input type="date" id="unidadHasta"></div>';
    html += '<button class="btn" id="btnAgregarUnidad">Agregar unidad</button>';
    html += "</div></div>";
    return html;
  }

  function renderEditorFechas(g, todasFechas){
    if(todasFechas.length === 0) return "";
    var html = '<div class="card">';
    html += "<h2>Editar o eliminar una fecha</h2>";
    html += '<p class="helptext" style="margin-top:0;">Corrige una fecha capturada por error o borra por completo el registro de un día.</p>';
    html += '<div class="field"><label for="selFechaEditar">Fecha registrada</label><select id="selFechaEditar">';
    todasFechas.forEach(function(f){
      html += '<option value="'+esc(f)+'">'+displayFecha(f)+'</option>';
    });
    html += "</select></div>";
    html += '<div class="row">';
    html += '<div class="field" style="flex:1;min-width:180px;margin-bottom:0;"><label for="inputFechaEditarNueva">Cambiar a esta fecha</label><input type="date" id="inputFechaEditarNueva"></div>';
    html += '<button class="btn secondary" id="btnCambiarFecha">Cambiar fecha</button>';
    html += '<button class="btn danger" id="btnEliminarFecha">Eliminar esta fecha</button>';
    html += "</div>";
    html += '<p class="helptext">Eliminar quita las marcas de ese día en la app y las borra del Excel institucional en la próxima sincronización; no elimina físicamente la columna del archivo.</p>';
    html += "</div>";
    return html;
  }

  function renderJustificantes(g){
    var todasFechas = fechasDelGrupo(g.id);
    if(todasFechas.length === 0) return "";
    var lista = [];
    var porFecha = state.justificantes[g.id] || {};
    Object.keys(porFecha).sort().forEach(function(fecha){
      Object.keys(porFecha[fecha]).forEach(function(estId){
        var est = g.estudiantes.find(function(e){ return e.id === estId; });
        if(!est) return;
        lista.push({fecha:fecha, estudianteId:estId, nombre:est.nombre, nota:(porFecha[fecha][estId]||{}).nota || ""});
      });
    });
    var html = '<div class="card">';
    html += "<h2>Justificantes</h2>";
    html += '<p class="helptext" style="margin-top:0;">Toca una falta ("0") en la tabla de arriba para marcarla como justificada: cuenta como asistencia y queda etiquetada con "J". En el Excel institucional se guarda como asistencia (1), con una nota adjunta en la celda.</p>';
    if(lista.length === 0){
      html += '<p class="empty">No hay faltas justificadas todavía.</p>';
    } else {
      html += '<ul class="estudiantes">';
      lista.forEach(function(item){
        html += '<li><span><b>'+esc(item.nombre)+'</b> — '+displayFecha(item.fecha)+(item.nota?' <span class="helptext">('+esc(item.nota)+')</span>':'')+'</span><button class="btn danger" data-quitar-justificante data-estudiante="'+esc(item.estudianteId)+'" data-fecha="'+esc(item.fecha)+'">Quitar</button></li>';
      });
      html += "</ul>";
    }
    html += "</div>";
    return html;
  }

  function construirMatrizActiva(){
    var g = grupoActivo();
    var fechas = fechasFiltradas(g, fechasDelGrupo(g.id));
    var header = ["Estudiante"].concat(fechas.map(displayFecha)).concat(["Total presente"]);
    var rows = [header];
    g.estudiantes.forEach(function(e){
      var row = [e.nombre], totalP = 0, totalR = 0;
      fechas.forEach(function(f){
        var v = ((state.asistencias[g.id] || {})[f] || {})[e.id] || "";
        var justificada = v === "A" && esJustificada(g.id, f, e.id);
        if(v==="P" || justificada) totalP++;
        else if(v==="R") totalR++;
        row.push(justificada ? ESTADO_VALOR_EXPORT.P : (v ? ESTADO_VALOR_EXPORT[v] : ""));
      });
      row.push(totalAsistencias(totalP, totalR));
      rows.push(row);
    });
    return rows;
  }

  function copiarPortapapeles(text){
    if(navigator.clipboard && navigator.clipboard.writeText){
      navigator.clipboard.writeText(text).then(function(){ showToast("Tabla copiada. Pégala en Excel con Ctrl+V."); }).catch(function(){ fallbackCopy(text); });
    } else fallbackCopy(text);
  }
  function fallbackCopy(text){
    var ta = document.createElement("textarea");
    ta.value = text; ta.style.position="fixed"; ta.style.opacity="0";
    document.body.appendChild(ta); ta.select();
    try{ document.execCommand("copy"); showToast("Tabla copiada. Pégala en Excel con Ctrl+V."); }
    catch(e){ showToast("No se pudo copiar. Usa la descarga de Excel."); }
    document.body.removeChild(ta);
  }

  function nombreHojaValido(nombre, usados){
    var limpio = String(nombre).replace(/[\[\]\*\?\/\\:]/g, "").trim().slice(0,31) || "Grupo";
    var base = limpio, n = 2;
    while(usados[limpio]){ limpio = (base.slice(0,28) + " " + n).slice(0,31); n++; }
    usados[limpio] = true;
    return limpio;
  }

  // Clona la hoja "Plantilla" completa (logo, estilos, combinaciones, columnas
  // Grupo/No. Equipo/Evaluación) para un grupo que todavía no tiene pestaña propia.
  function clonarHojaDesdePlantilla(wb, nombreNuevo){
    var plantilla = obtenerHojaPlantilla(wb);
    if(!plantilla) return null;
    var nueva = wb.addWorksheet(nombreNuevo);

    var maxFila = Math.max(plantilla.rowCount, 50);
    var maxColumna = Math.max(plantilla.columnCount, 50);

    for(var c=1; c<=maxColumna; c++){
      var colOrigen = plantilla.getColumn(c);
      if(colOrigen && colOrigen.width) nueva.getColumn(c).width = colOrigen.width;
    }

    for(var r=1; r<=maxFila; r++){
      var filaOrigen = plantilla.getRow(r);
      var filaNueva = nueva.getRow(r);
      for(var c2=1; c2<=maxColumna; c2++){
        var celdaOrigen = filaOrigen.getCell(c2);
        var celdaNueva = filaNueva.getCell(c2);
        celdaNueva.value = celdaOrigen.value;
        if(celdaOrigen.style) celdaNueva.style = JSON.parse(JSON.stringify(celdaOrigen.style));
      }
      if(filaOrigen.height) filaNueva.height = filaOrigen.height;
    }

    ((plantilla.model && plantilla.model.merges) || []).forEach(function(rango){
      try{ nueva.mergeCells(rango); }catch(e){}
    });

    if(plantilla.getImages){
      plantilla.getImages().forEach(function(img){
        try{ nueva.addImage(img.imageId, img.range); }catch(e){}
      });
    }

    return nueva;
  }

  // Detecta hasta qué columna llega el bloque "ASISTENCIAS" (a partir de su
  // combinación de celdas) para nunca escribir fechas nuevas dentro de "EVALUACIÓN".
  function limiteColumnaAsistencias(ws, headerRow, nameCol, maxCol){
    var filaBanner = headerRow - 1;
    if(filaBanner < 1) return null;
    for(var c=nameCol+1; c<=maxCol; c++){
      var celda = ws.getRow(filaBanner).getCell(c);
      if(normalizaEtiqueta(celda.value).indexOf("ASISTENCIA") !== -1){
        var direccion = celda.address;
        var merges = (ws.model && ws.model.merges) || [];
        for(var i=0; i<merges.length; i++){
          var partes = merges[i].split(":");
          if(partes[0] === direccion){
            var colLetra = partes[1].match(/[A-Z]+/);
            if(colLetra) return columnaDesdeLetra(colLetra[0]);
          }
        }
        return c;
      }
    }
    return null;
  }

  // Ubica la fila/columna del encabezado "ALUMNO" en una hoja institucional.
  function encontrarEncabezadoAlumno(ws, maxRowBusqueda, maxColBusqueda){
    var maxRow = Math.min(ws.rowCount, maxRowBusqueda || 60);
    var maxCol = Math.min(ws.columnCount, maxColBusqueda || 70);
    for(var r=1; r<=maxRow; r++){
      for(var c=1; c<=maxCol; c++){
        var etiqueta = normalizaEtiqueta(ws.getRow(r).getCell(c).value);
        if(esEncabezadoAlumno(etiqueta)) return {headerRow:r, nameCol:c, maxCol:maxCol};
      }
    }
    return null;
  }

  // Quita por completo una fecha de la hoja de un grupo: recorre hacia la
  // izquierda todas las fechas posteriores (encabezado + las 32 filas de
  // alumnos) para que no quede una columna vacía en medio de "ASISTENCIAS".
  function eliminarFechaDeHoja(ws, headerRow, nameCol, maxCol, fechaISO){
    var columnasFecha = [];
    for(var c=nameCol+1; c<=maxCol; c++){
      var v = ws.getRow(headerRow).getCell(c).value;
      if(v instanceof Date){
        var iso = v.getUTCFullYear() + "-" + String(v.getUTCMonth()+1).padStart(2,"0") + "-" + String(v.getUTCDate()).padStart(2,"0");
        columnasFecha.push({col:c, iso:iso});
      }
    }
    var idx = columnasFecha.findIndex(function(cf){ return cf.iso === fechaISO; });
    if(idx === -1) return false;

    var maxFilaAlumno = headerRow + 32;
    for(var i=idx+1; i<columnasFecha.length; i++){
      var colOrigen = columnasFecha[i].col;
      var colDestino = colOrigen - 1;
      for(var fila=headerRow; fila<=maxFilaAlumno; fila++){
        var celdaOrigen = ws.getRow(fila).getCell(colOrigen);
        var celdaDestino = ws.getRow(fila).getCell(colDestino);
        celdaDestino.value = celdaOrigen.value;
        celdaDestino.numFmt = celdaOrigen.numFmt;
      }
    }
    var ultimaColUsada = columnasFecha[columnasFecha.length - 1].col;
    for(var fila2=headerRow; fila2<=maxFilaAlumno; fila2++){
      ws.getRow(fila2).getCell(ultimaColUsada).value = null;
    }
    return true;
  }

  // Detecta columnas de fecha que ya no tienen ninguna marca de asistencia en
  // ningún alumno (por ejemplo, columnas que quedaron vacías tras corregir
  // registros a mano) y las quita, recorriendo hacia la izquierda las columnas
  // siguientes para no dejar huecos en el bloque de "ASISTENCIAS". Se usa en
  // cada sincronización para mantener las columnas organizadas sin tener que
  // borrar fecha por fecha manualmente.
  function compactarColumnasVacias(ws, headerRow, nameCol, maxColBusqueda, protegidas){
    var maxFilaAlumno = headerRow + 32;
    var columnasFecha = [];
    for(var c=nameCol+1; c<=maxColBusqueda; c++){
      var v = ws.getRow(headerRow).getCell(c).value;
      if(v instanceof Date) columnasFecha.push(c);
    }
    if(columnasFecha.length === 0) return 0;

    var conservar = columnasFecha.filter(function(col){
      var fechaCol = ws.getRow(headerRow).getCell(col).value;
      var isoCol = fechaCol.getUTCFullYear() + "-" + String(fechaCol.getUTCMonth()+1).padStart(2,"0") + "-" + String(fechaCol.getUTCDate()).padStart(2,"0");
      if(protegidas && protegidas[isoCol]) return true;
      for(var fila=headerRow+1; fila<=maxFilaAlumno; fila++){
        var val = ws.getRow(fila).getCell(col).value;
        if(val !== null && val !== undefined && val !== "") return true;
      }
      return false;
    });
    if(conservar.length === columnasFecha.length) return 0;

    var snapshot = {};
    conservar.forEach(function(col){
      for(var fila2=headerRow; fila2<=maxFilaAlumno; fila2++){
        var celda = ws.getRow(fila2).getCell(col);
        snapshot[col+"_"+fila2] = {value: celda.value, numFmt: celda.numFmt};
      }
    });

    var primerCol = columnasFecha[0];
    var ultimaCol = columnasFecha[columnasFecha.length-1];
    conservar.forEach(function(colOriginal, indice){
      var colDestino = primerCol + indice;
      for(var fila3=headerRow; fila3<=maxFilaAlumno; fila3++){
        var datos = snapshot[colOriginal+"_"+fila3];
        var celdaDestino = ws.getRow(fila3).getCell(colDestino);
        celdaDestino.value = datos.value;
        celdaDestino.numFmt = datos.numFmt;
      }
    });
    for(var colLimpiar=primerCol+conservar.length; colLimpiar<=ultimaCol; colLimpiar++){
      for(var fila4=headerRow; fila4<=maxFilaAlumno; fila4++){
        ws.getRow(fila4).getCell(colLimpiar).value = null;
      }
    }
    return columnasFecha.length - conservar.length;
  }

  // Aplica eliminarFechaDeHoja sobre la hoja real del grupo en el archivo
  // institucional cargado en memoria, y refresca la copia local en caché.
  async function eliminarFechaDelExcelInstitucional(nombreGrupo, fechaISO){
    if(!plantillaExcel) return;
    var ws = plantillaExcel.worksheets.find(function(hoja){
      return !esHojaPlantilla(hoja.name) && hoja.name.trim().toLowerCase() === nombreGrupo.trim().toLowerCase();
    });
    if(!ws) return;
    var encabezado = encontrarEncabezadoAlumno(ws, 60, 70);
    if(!encabezado) return;
    var eliminado = eliminarFechaDeHoja(ws, encabezado.headerRow, encabezado.nameCol, encabezado.maxCol, fechaISO);
    if(!eliminado) return;
    try{
      var buffer = await plantillaExcel.xlsx.writeBuffer();
      await guardarPlantillaLocal(buffer);
    }catch(error){ console.error("No se pudo refrescar la copia local del archivo institucional", error); }
  }

  // Cambia el encabezado de una columna de fecha existente por otra fecha,
  // sin mover columnas (solo se sustituye el valor del encabezado).
  function renombrarFechaEnHoja(ws, headerRow, nameCol, maxCol, fechaVieja, fechaNueva){
    for(var c=nameCol+1; c<=maxCol; c++){
      var celda = ws.getRow(headerRow).getCell(c);
      var v = celda.value;
      if(v instanceof Date){
        var iso = v.getUTCFullYear() + "-" + String(v.getUTCMonth()+1).padStart(2,"0") + "-" + String(v.getUTCDate()).padStart(2,"0");
        if(iso === fechaVieja){
          celda.value = excelFechaSerial(fechaNueva);
          celda.numFmt = "dd/mm/yyyy";
          return true;
        }
      }
    }
    return false;
  }

  async function renombrarFechaDelExcelInstitucional(nombreGrupo, fechaVieja, fechaNueva){
    if(!plantillaExcel) return;
    var ws = plantillaExcel.worksheets.find(function(hoja){
      return !esHojaPlantilla(hoja.name) && hoja.name.trim().toLowerCase() === nombreGrupo.trim().toLowerCase();
    });
    if(!ws) return;
    var encabezado = encontrarEncabezadoAlumno(ws, 60, 70);
    if(!encabezado) return;
    var cambiado = renombrarFechaEnHoja(ws, encabezado.headerRow, encabezado.nameCol, encabezado.maxCol, fechaVieja, fechaNueva);
    if(!cambiado) return;
    try{
      var buffer = await plantillaExcel.xlsx.writeBuffer();
      await guardarPlantillaLocal(buffer);
    }catch(error){ console.error("No se pudo refrescar la copia local del archivo institucional", error); }
  }

  async function crearBufferPlantillaInstitucional(){
    var usados = {};
    plantillaExcel.worksheets.forEach(function(ws){ usados[ws.name] = true; });
    var avisos = [], gruposNuevos = [];

    var grupoSeleccionado = grupoActivo();
    var gruposASincronizar = grupoSeleccionado ? [grupoSeleccionado] : [];
    // PRISMAL MESH (14/dic/2026): además del grupo activo, los grupos que cambiaron en otro equipo (sincronización entre
    // equipos) y todavía no se han escrito en el Excel.
    (state.gruposExcelPendientes || []).forEach(function(gid){
      var gx = state.grupos.find(function(x){ return x.id === gid; });
      if(gx && gruposASincronizar.indexOf(gx) < 0) gruposASincronizar.push(gx);
    });

    // Pestañas de grupos eliminados en la app; nunca se toca la hoja "Plantilla".
    var hojasEliminadas = [];
    (state.hojasPorEliminar || []).forEach(function(nombre){
      var objetivo = String(nombre).trim().toLowerCase();
      if(esHojaPlantilla(objetivo)) return;
      var hoja = plantillaExcel.worksheets.find(function(h){ return !esHojaPlantilla(h.name) && h.name.trim().toLowerCase() === objetivo; });
      if(hoja){ hojasEliminadas.push(hoja.name); plantillaExcel.removeWorksheet(hoja.id); }
    });
    gruposASincronizar.forEach(function(grupo){
      var ws = plantillaExcel.worksheets.find(function(hoja){
        return !esHojaPlantilla(hoja.name) && hoja.name.trim().toLowerCase() === grupo.nombre.trim().toLowerCase();
      });

      if(!ws){
        ws = clonarHojaDesdePlantilla(plantillaExcel, nombreHojaValido(grupo.nombre, usados));
        if(!ws){
          avisos.push('No se encontró la pestaña "Plantilla" en el archivo institucional; no se pudo crear la hoja de "'+grupo.nombre+'".');
          return;
        }
        gruposNuevos.push(grupo.nombre);
      }

      var encabezado = encontrarEncabezadoAlumno(ws, 60, 70);
      if(!encabezado){
        avisos.push('No se reconoció el formato de la hoja "'+ws.name+'"; no se actualizó.');
        return;
      }
      var headerRow = encabezado.headerRow, nameCol = encabezado.nameCol, maxCol = encabezado.maxCol;

      // Antes de tocar nada más, quitamos columnas de fecha que hayan quedado
      // completamente vacías (sin ninguna marca en ningún alumno) y recorremos
      // el resto hacia la izquierda, para que "Actualizar" también organice
      // las columnas en vez de dejar huecos entre las fechas reales.
      var columnasVaciasEliminadas = compactarColumnasVacias(ws, headerRow, nameCol, maxCol, (state.fechasVacias || {})[grupo.id]);
      if(columnasVaciasEliminadas > 0){
        avisos.push('Se organizaron las columnas de "'+grupo.nombre+'": se quitaron '+columnasVaciasEliminadas+' columna(s) de fecha vacía(s).');
      }

      // Profesor y Materia viven siempre en la misma columna que la respuesta,
      // 8 y 3 filas arriba del encabezado "ALUMNO" respectivamente. No se
      // sobreescriben si el grupo no tiene el dato capturado en la app.
      var colValor = nameCol + 7;
      if(grupo.profesor && headerRow-8 >= 1) ws.getRow(headerRow-8).getCell(colValor).value = grupo.profesor;
      if(grupo.materia && headerRow-3 >= 1) ws.getRow(headerRow-3).getCell(colValor).value = grupo.materia;

      var fechas = {};
      var totalCol = -1;
      for(var fechaCol=nameCol+1; fechaCol<=maxCol; fechaCol++){
        var headerValue = ws.getRow(headerRow).getCell(fechaCol).value;
        if(headerValue instanceof Date){
          var iso = headerValue.getUTCFullYear() + "-" + String(headerValue.getUTCMonth()+1).padStart(2,"0") + "-" + String(headerValue.getUTCDate()).padStart(2,"0");
          fechas[fechaCol] = iso;
        } else if(normalizaEtiqueta(headerValue).indexOf("TOTAL") !== -1){
          totalCol = fechaCol;
          break;
        }
      }

      var limiteAsistencia = limiteColumnaAsistencias(ws, headerRow, nameCol, maxCol);
      // Solo se agregan columnas para fechas que tengan al menos una marca.
      var fechasEstado = fechasDelGrupo(grupo.id);
      var ultimaColumnaFecha = Object.keys(fechas).reduce(function(maximo, col){ return Math.max(maximo, Number(col)); }, nameCol + 2);
      var fechasOmitidas = [];
      fechasEstado.forEach(function(iso){
        var existe = Object.keys(fechas).some(function(col){ return fechas[col] === iso; });
        if(existe) return;
        var siguiente = ultimaColumnaFecha + 1;
        if(limiteAsistencia && siguiente > limiteAsistencia){ fechasOmitidas.push(iso); return; }
        ultimaColumnaFecha = siguiente;
        fechas[ultimaColumnaFecha] = iso;
        var headerCell = ws.getRow(headerRow).getCell(ultimaColumnaFecha);
        headerCell.value = excelFechaSerial(iso);
        headerCell.numFmt = "dd/mm/yyyy";
      });
      if(fechasOmitidas.length){
        avisos.push('El grupo "'+grupo.nombre+'" ya no tiene columnas de asistencia libres en la plantilla; no se guardaron '+fechasOmitidas.length+' fecha(s).');
      }

      var estudiantesOrdenados = grupo.estudiantes.slice().sort(function(a, b){
        return a.nombre.localeCompare(b.nombre, "es", {sensitivity:"base"});
      });
      estudiantesOrdenados.forEach(function(est, indice){
        var rowNumber = headerRow + 1 + indice;
        var filaAlumno = ws.getRow(rowNumber);
        filaAlumno.getCell(nameCol).value = est.nombre;
        if(nameCol > 1 && !filaAlumno.getCell(nameCol - 1).value){
          filaAlumno.getCell(nameCol - 1).value = indice + 1;
        }
        var totalP = 0, totalR = 0;
        Object.keys(fechas).forEach(function(colText){
          var col = Number(colText), fechaIso = fechas[col];
          var estado = leerAsistenciaBucket(grupo.id, fechaIso)[est.id] || "";
          var justificada = estado === "A" && esJustificada(grupo.id, fechaIso, est.id);
          var cell = ws.getRow(rowNumber).getCell(col);
          cell.value = justificada ? ESTADO_VALOR_EXPORT.P : (estado ? ESTADO_VALOR_EXPORT[estado] : null);
          if(justificada){
            var nota = notaJustificante(grupo.id, fechaIso, est.id);
            cell.note = "Falta justificada" + (nota ? ": " + nota : "");
          } else {
            cell.note = undefined;
          }
          if(estado === "P" || justificada) totalP++;
          else if(estado === "R") totalR++;
        });
        // Total: P + justificadas + retardos, descontando 1 por cada 3 retardos.
        if(totalCol !== -1) ws.getRow(rowNumber).getCell(totalCol).value = totalAsistencias(totalP, totalR);
      });
      Object.keys(fechas).forEach(function(colText){
        var fechaCell = ws.getRow(headerRow).getCell(Number(colText));
        fechaCell.numFmt = "dd/mm/yyyy";
      });
    });

    if(gruposNuevos.length){
      avisos.unshift("Se crearon en el archivo institucional las pestañas: " + gruposNuevos.join(", ") + ".");
    }
    if(hojasEliminadas.length){
      avisos.unshift("Se eliminaron del archivo institucional las pestañas: " + hojasEliminadas.join(", ") + ".");
    }

    var buffer = await plantillaExcel.xlsx.writeBuffer();
    return { buffer: buffer, avisos: avisos };
  }

  async function descargarPlantillaInstitucional(){
    var resultado = await crearBufferPlantillaInstitucional();
    var blob = new Blob([resultado.buffer], {type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"});
    var url = URL.createObjectURL(blob);
    var link = document.createElement("a");
    link.href = url;
    link.download = "asistencia_institucional_" + todayISO() + ".xlsx";
    document.body.appendChild(link); link.click(); document.body.removeChild(link);
    URL.revokeObjectURL(url);
    showToast(resultado.avisos.length ? resultado.avisos.join(" ") : "Archivo institucional descargado con el formato original.");
  }

  // ---------------------------------------------------------
  // GOOGLE IDENTITY SERVICES: carga dinámica con reintentos.
  // ---------------------------------------------------------
  // index.html YA NO incluye <script src="https://accounts.google.com/gsi/client">
  // de forma estática (un solo fallo de red en ese punto dejaba "window.google"
  // indefinido para siempre, y todos los botones de Drive mostraban "revisa tu
  // conexión" aunque el usuario sí tuviera internet). En su lugar, esta función
  // inyecta el <script> por código, y si falla (red lenta, DNS, corte momentáneo)
  // reintenta varias veces con espera creciente antes de rendirse.
  var GOOGLE_GSI_SRC = "https://accounts.google.com/gsi/client";
  var googleIdentityPromise = null; // evita cargas duplicadas si hay varios clics

  // Revisa si la librería de Google ya quedó disponible en window.
  function gsiListo(){
    return !!(window.google && google.accounts && google.accounts.oauth2);
  }

  // Pequeña ayuda para esperar N milisegundos dentro de una función async.
  function esperar(ms){
    return new Promise(function(resolve){ setTimeout(resolve, ms); });
  }

  // Inyecta el <script> de Google Identity Services una vez y resuelve/rechaza
  // según si terminó de cargar (onload) o falló la petición de red (onerror).
  function cargarScriptGoogle(){
    return new Promise(function(resolve, reject){
      if(gsiListo()){ resolve(); return; }
      // Si quedó un <script> de un intento fallido anterior, lo quitamos para
      // forzar una petición de red nueva en vez de que el navegador reutilice
      // una respuesta de error en caché.
      document.querySelectorAll('script[data-gsi="1"]').forEach(function(s){ s.remove(); });
      var script = document.createElement("script");
      script.src = GOOGLE_GSI_SRC + "?_=" + Date.now(); // cache-bust por intento
      script.async = true;
      script.defer = true;
      script.dataset.gsi = "1";
      script.onload = function(){
        if(gsiListo()) resolve();
        else reject(new Error("Google respondió pero no expuso accounts.oauth2"));
      };
      script.onerror = function(){ reject(new Error("Fallo de red cargando el script de Google")); };
      document.head.appendChild(script);
    });
  }

  // Punto de entrada público: asegura que Google Identity Services esté listo,
  // reintentando hasta "intentos" veces con espera creciente (800ms, 1600ms...)
  // antes de rendirse. Si ya hay una carga en curso, todos los llamadores
  // comparten la misma promesa en vez de disparar peticiones duplicadas.
  function asegurarGoogleIdentity(intentos){
    if(gsiListo()) return Promise.resolve();
    if(googleIdentityPromise) return googleIdentityPromise;
    intentos = intentos || 3;
    googleIdentityPromise = (async function(){
      var ultimoError = null;
      for(var intento=1; intento<=intentos; intento++){
        try{
          await cargarScriptGoogle();
          return;
        }catch(err){
          ultimoError = err;
          if(intento < intentos) await esperar(800 * intento);
        }
      }
      // Se agotaron los intentos: se limpia la promesa para permitir un
      // reintento fresco la próxima vez que el usuario haga clic.
      googleIdentityPromise = null;
      throw ultimoError;
    })();
    return googleIdentityPromise;
  }

  // Inicia el flujo de OAuth de Google Drive. Antes de pedir el token, se
  // asegura (con reintentos) de que la librería de Google esté cargada; así
  // un corte de red momentáneo ya no deja el botón inutilizado para siempre.
  function iniciarGoogleDrive(action){
    if(ES_APK){ showToast("En el celular no hay Google Drive: eso se hace desde la app de Windows."); return; }   // red de seguridad (24/dic/2026)
    if(location.protocol === "file:"){
      showToast("Abre FullStatus desde http://localhost para iniciar sesión con Google.");
      return;
    }
    drivePendingAction = action;
    asegurarGoogleIdentity().then(function(){
      if(!driveTokenClient){
        driveTokenClient = google.accounts.oauth2.initTokenClient({
          client_id: GOOGLE_CLIENT_ID,
          scope: "https://www.googleapis.com/auth/drive https://www.googleapis.com/auth/spreadsheets",
          callback: function(response){
            if(response.error){
              console.error("Error de autorización de Google", response);
              showToast("Google bloqueó la autorización. Registra "+location.origin+" en Google Cloud Console.");
              return;
            }
            localStorage.setItem(GOOGLE_AUTH_KEY, "1");
            var pending = drivePendingAction;
            drivePendingAction = null;
            if(pending) pending(response.access_token);
          }
        });
      }
      driveTokenClient.requestAccessToken({prompt: localStorage.getItem(GOOGLE_AUTH_KEY) ? "" : "consent"});
    }).catch(function(err){
      // Solo llegamos aquí si TODOS los reintentos de red fallaron.
      console.error("No se pudo cargar Google Identity Services tras varios intentos", err);
      showToast("No se pudo conectar con los servicios de Google. Revisa tu conexión a internet e inténtalo de nuevo.");
    });
  }

  function columnaA1(numero){
    var resultado = "";
    while(numero > 0){
      var resto = (numero-1) % 26;
      resultado = String.fromCharCode(65+resto) + resultado;
      numero = Math.floor((numero-1) / 26);
    }
    return resultado;
  }

  async function descargarWorkbookInstitucional(accessToken){
    var response = await fetch("https://www.googleapis.com/drive/v3/files/"+encodeURIComponent(GOOGLE_SHEET_ID)+"?fields=mimeType,version,modifiedTime,lastModifyingUser(displayName)", {
      headers: {Authorization:"Bearer "+accessToken}
    });
    if(!response.ok) throw new Error("No se pudo consultar el archivo de Drive (HTTP "+response.status+")");
    var versionDescargada = "";
    try{ versionDescargada = String((await response.json()).version || ""); }catch(e){}
    var fileResponse = await fetch("https://www.googleapis.com/drive/v3/files/"+encodeURIComponent(GOOGLE_SHEET_ID)+"?alt=media", {
      headers: {Authorization:"Bearer "+accessToken}
    });
    if(!fileResponse.ok) throw new Error("No se pudo descargar el archivo institucional");
    var workbookBuffer = await fileResponse.arrayBuffer();
    var workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(workbookBuffer);
    await guardarPlantillaLocal(workbookBuffer);
    if(versionDescargada) localStorage.setItem(DRIVE_VERSION_KEY, versionDescargada);
    plantillaExcel = workbook;
    return workbook;
  }

  // PRISMAL MESH (19/nov/2026): al recargar los grupos desde Drive (Excel o Google Sheets) cada grupo y cada alumno
  // recibían un id nuevo (uid) y se perdían sus unidades, sus calificaciones capturadas y los justificantes, que
  // viven en el estado local ligados a esos ids. Además, como Supabase reemplaza todo lo de un id con lo que
  // publica la app (publicar_asistencias / publicar_calificaciones), el grupo "nuevo" borraba en la nube las
  // unidades y calificaciones que ya existían. Ahora, si el grupo ya existía (mismo nombre y materia), se
  // conserva su id, sus unidades y los ids de sus alumnos (por nombre); las asistencias se re-ligan a esos ids.
  function claveIdentidad(t){
    return String(t == null ? "" : t).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
  }
  function conservarIdentidadGrupos(grupos, asistencias, previos){
    previos = Array.isArray(previos) ? previos : [];
    if(!previos.length) return;
    var usados = {};
    grupos.forEach(function(g){
      var clave = claveIdentidad(g.nombre) + "|" + claveIdentidad(g.materia);
      var p = previos.find(function(x){ return !usados[x.id] && (claveIdentidad(x.nombre) + "|" + claveIdentidad(x.materia)) === clave; });
      if(!p){
        // Respaldo: mismo nombre y un único candidato (por si la materia se escribió distinto o estaba vacía).
        var porNombre = previos.filter(function(x){ return !usados[x.id] && claveIdentidad(x.nombre) === claveIdentidad(g.nombre); });
        var nuevosMismoNombre = grupos.filter(function(x){ return claveIdentidad(x.nombre) === claveIdentidad(g.nombre); });
        if(porNombre.length === 1 && nuevosMismoNombre.length === 1) p = porNombre[0];
      }
      if(!p) return;
      usados[p.id] = true;
      var idNuevo = g.id, idViejo = p.id;
      // Ids de alumnos: se reutilizan por nombre (solo si el nombre es único en el grupo anterior).
      var previosPorNombre = {}, repetidos = {};
      (p.estudiantes || []).forEach(function(e){
        var k = claveIdentidad(e.nombre);
        if(previosPorNombre[k]) repetidos[k] = true; else previosPorNombre[k] = e.id;
      });
      var mapaEst = {};
      (g.estudiantes || []).forEach(function(e){
        var k = claveIdentidad(e.nombre);
        if(previosPorNombre[k] && !repetidos[k]){ mapaEst[e.id] = previosPorNombre[k]; e.id = previosPorNombre[k]; }
      });
      var porFecha = asistencias[idNuevo] || {};
      Object.keys(porFecha).forEach(function(fecha){
        var marcas = porFecha[fecha] || {}, nuevas = {};
        Object.keys(marcas).forEach(function(estId){ nuevas[mapaEst[estId] || estId] = marcas[estId]; });
        porFecha[fecha] = nuevas;
      });
      delete asistencias[idNuevo];
      asistencias[idViejo] = porFecha;
      g.id = idViejo;
      if(Array.isArray(p.unidades)) g.unidades = p.unidades;
      if(p.grupoBase && !g.grupoBase) g.grupoBase = p.grupoBase;
    });
  }

  async function cargarGruposExcelDrive(accessToken){
    var workbook = await descargarWorkbookInstitucional(accessToken);
    var grupos = [], asistencias = {};
    workbook.worksheets.forEach(function(ws){
      if(esHojaPlantilla(ws.name)) return;
      var datos = extraerGrupoDeHoja(ws);
      if(!datos){
        var grupoVacioId = uid();
        grupos.push({id:grupoVacioId, nombre:ws.name, estudiantes:[], materia:"", profesor:""});
        asistencias[grupoVacioId] = {};
        return;
      }
      var grupoId = uid();
      grupos.push({id:grupoId, nombre:datos.nombre, estudiantes:datos.estudiantes, materia:datos.materia, profesor:datos.profesor});
      asistencias[grupoId] = datos.asistencias;
    });
    if(!grupos.length) throw new Error("No se encontraron grupos en el archivo institucional");
    conservarIdentidadGrupos(grupos, asistencias, state.grupos);
    state.grupos = grupos;
    state.asistencias = asistencias;
    state.hojasPorEliminar = [];
    state.fechasVacias = {};
    Object.keys(asistencias).forEach(function(id){ registrarFechasVacias(id, asistencias[id]); });
    state.grupoActivoId = grupos[0].id;
    saveState(false);
    marcarSincronizado(); // el estado local ya es el de Drive
    render();
    showToast(grupos.length+" grupo(s) cargado(s) desde Drive.");
  }

  // Agrega solo las pestañas del Excel que aún no son grupos locales, sin reemplazar lo existente.
  async function agregarGruposNuevosDeDrive(accessToken){
    if(cambiosPendientes){
      showToast('Primero sube tus cambios pendientes con "Actualizar en Google Drive".');
      return;
    }
    var workbook = await descargarWorkbookInstitucional(accessToken);
    var nuevos = [], fechasAgregadas = 0;
    workbook.worksheets.forEach(function(ws){
      if(esHojaPlantilla(ws.name)) return;
      var existente = state.grupos.find(function(g){ return g.nombre.trim().toLowerCase() === ws.name.trim().toLowerCase(); });
      if(existente){
        // Grupo ya conocido: solo se añaden las fechas sin marcas que existan como columna en el Excel.
        var datosExistente = extraerGrupoDeHoja(ws);
        if(!datosExistente) return;
        var antes = fechasDelGrupo(existente.id).length;
        registrarFechasVacias(existente.id, datosExistente.asistencias);
        fechasAgregadas += fechasDelGrupo(existente.id).length - antes;
        return;
      }
      var datos = extraerGrupoDeHoja(ws);
      var grupoId = uid();
      state.grupos.push({id:grupoId, nombre:ws.name, estudiantes:datos ? datos.estudiantes : [], materia:datos ? datos.materia : "", profesor:datos ? datos.profesor : ""});
      state.asistencias[grupoId] = datos ? datos.asistencias : {};
      registrarFechasVacias(grupoId, state.asistencias[grupoId]);
      nuevos.push(ws.name);
    });
    if(!nuevos.length && !fechasAgregadas){ showToast("No hay grupos ni fechas nuevas en el Excel."); return; }
    saveState(false);
    render();
    var partes = [];
    if(nuevos.length) partes.push("Grupos agregados: " + nuevos.join(", "));
    if(fechasAgregadas) partes.push(fechasAgregadas + " fecha(s) sin marcas agregada(s)");
    showToast(partes.join(". ") + ".");
  }

  async function cargarGruposGoogle(accessToken){
    var estadoEl = document.getElementById("cargarGoogleEstado");
    if(estadoEl) estadoEl.textContent = "Leyendo hoja institucional…";
    var driveMetadataResponse = await fetch("https://www.googleapis.com/drive/v3/files/"+encodeURIComponent(GOOGLE_SHEET_ID)+"?fields=mimeType", {
      headers: {Authorization:"Bearer "+accessToken}
    });
    if(driveMetadataResponse.ok){
      var driveMetadata = await driveMetadataResponse.json();
      if(driveMetadata.mimeType !== "application/vnd.google-apps.spreadsheet"){
        await cargarGruposExcelDrive(accessToken);
        if(estadoEl) estadoEl.textContent = "";
        return;
      }
    }
    var metadataResponse = await fetch("https://sheets.googleapis.com/v4/spreadsheets/"+encodeURIComponent(GOOGLE_SHEET_ID), {
      headers: {Authorization:"Bearer "+accessToken}
    });
    if(!metadataResponse.ok){
      var detail = await metadataResponse.text();
      if(metadataResponse.status === 403) throw new Error("Google Sheets API no habilitada o sin permisos para esta cuenta");
      throw new Error("No se pudo leer la hoja institucional (HTTP "+metadataResponse.status+"): "+detail.slice(0,160));
    }
    var metadata = await metadataResponse.json();
    var grupos = [], asistencias = {};

    for(var sheetIndex=0; sheetIndex<metadata.sheets.length; sheetIndex++){
      var title = metadata.sheets[sheetIndex].properties.title;
      if(esHojaPlantilla(title)) continue;
      var range = encodeURIComponent("'"+title.replace(/'/g,"''")+"'!A1:ZZ500");
      var valuesResponse = await fetch("https://sheets.googleapis.com/v4/spreadsheets/"+encodeURIComponent(GOOGLE_SHEET_ID)+"/values/"+range, {
        headers: {Authorization:"Bearer "+accessToken}
      });
      if(!valuesResponse.ok) continue;
      var values = (await valuesResponse.json()).values || [];
      var headerRow = -1, nameCol = -1;
      for(var rowIndex=0; rowIndex<Math.min(values.length,60) && headerRow===-1; rowIndex++){
        for(var colIndex=0; colIndex<(values[rowIndex] || []).length; colIndex++){
          var label = normalizaEtiqueta(values[rowIndex][colIndex]);
          if(esEncabezadoAlumno(label)){
            headerRow = rowIndex; nameCol = colIndex; break;
          }
        }
      }
      if(headerRow === -1) continue;
      var dateColumns = {};
      for(var dateCol=nameCol+1; dateCol<(values[headerRow] || []).length; dateCol++){
        var dateISO = valorFechaGoogle(values[headerRow][dateCol]);
        if(dateISO) dateColumns[dateCol] = dateISO;
      }
      var estudiantes = [], sheetAttendance = {};
      Object.keys(dateColumns).forEach(function(colText){ sheetAttendance[dateColumns[colText]] = {}; });
      for(var studentIndex=headerRow+1; studentIndex<values.length; studentIndex++){
        var rowValues = values[studentIndex] || [];
        var nombre = String(rowValues[nameCol] || "").trim();
        if(!nombre) continue;
        var estudiante = {id:uid(), nombre:nombre};
        estudiantes.push(estudiante);
        Object.keys(dateColumns).forEach(function(colText){
          var raw = String(rowValues[Number(colText)] === undefined ? "" : rowValues[Number(colText)]).trim();
          var estado = raw === "1" ? "P" : raw === "0" ? "A" : raw === "2" || raw.toUpperCase() === "R" ? "R" : "";
          if(estado) sheetAttendance[dateColumns[colText]][estudiante.id] = estado;
        });
      }
      if(estudiantes.length) {
        var grupoId = uid();
        grupos.push({id:grupoId, nombre:title, estudiantes:estudiantes, materia:"", profesor:""});
        asistencias[grupoId] = sheetAttendance;
      }
    }
    if(!grupos.length) throw new Error("No se encontraron grupos con alumnos");
    conservarIdentidadGrupos(grupos, asistencias, state.grupos);
    state.grupos = grupos;
    state.asistencias = asistencias;
    state.hojasPorEliminar = [];
    state.grupoActivoId = grupos[0].id;
    saveState(false);
    marcarSincronizado(); // el estado local ya es el de Drive
    if(estadoEl) estadoEl.textContent = "";
    render();
    showToast(grupos.length+" grupo(s) cargado(s) desde Google Sheets.");
  }

  function valorFechaGoogle(value){
    if(value === null || value === undefined || value === "") return "";
    var texto = String(value).trim();
    var iso = parseFechaMX(texto);
    if(iso) return iso;
    var isoMatch = texto.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if(isoMatch) return isoMatch[1]+"-"+isoMatch[2]+"-"+isoMatch[3];
    if(/^\d+(\.\d+)?$/.test(texto)){
      var serial = Number(texto), date = new Date(Date.UTC(1899,11,30) + serial*86400000);
      return date.getUTCFullYear()+"-"+String(date.getUTCMonth()+1).padStart(2,"0")+"-"+String(date.getUTCDate()).padStart(2,"0");
    }
    return "";
  }

  async function actualizarHojaGoogle(accessToken){
    var baseUrl = "https://sheets.googleapis.com/v4/spreadsheets/"+encodeURIComponent(GOOGLE_SHEET_ID);
    var metadataResponse = await fetch(baseUrl, {headers:{Authorization:"Bearer "+accessToken}});
    if(!metadataResponse.ok){
      var detail = await metadataResponse.text();
      throw new Error("No se pudo leer la hoja institucional (HTTP "+metadataResponse.status+"): "+detail.slice(0,160));
    }
    var metadata = await metadataResponse.json(), totalUpdates = [], formatRequests = [], matchedGroups = 0;
    var normalizaNombre = function(nombre){ return String(nombre || "").trim().replace(/\s+/g," ").toLowerCase(); };

    async function leerValores(title){
      var range = encodeURIComponent("'"+title.replace(/'/g,"''")+"'!A1:ZZ500");
      var response = await fetch(baseUrl+"/values/"+range, {headers:{Authorization:"Bearer "+accessToken}});
      if(!response.ok) throw new Error("No se pudo leer la pestaña "+title+" (HTTP "+response.status+")");
      return (await response.json()).values || [];
    }
    async function aplicarEstructura(requests){
      if(!requests.length) return;
      var response = await fetch(baseUrl+":batchUpdate", {
        method:"POST", headers:{Authorization:"Bearer "+accessToken, "Content-Type":"application/json"},
        body:JSON.stringify({requests:requests})
      });
      if(!response.ok){
        var detail = await response.text();
        throw new Error("No se pudo preparar la pestaña institucional (HTTP "+response.status+"): "+detail.slice(0,160));
      }
    }

    for(var i=0; i<metadata.sheets.length; i++){
      var sheetProperties = metadata.sheets[i].properties, title = sheetProperties.title;
      if(esHojaPlantilla(title)) continue;
      var grupo = state.grupos.find(function(g){ return normalizaNombre(g.nombre) === normalizaNombre(title); });
      if(!grupo) continue;
      matchedGroups++;
      var values = await leerValores(title), headerRow = -1, nameCol = -1;
      for(var rowIndex=0; rowIndex<Math.min(values.length,60) && headerRow===-1; rowIndex++){
        for(var colIndex=0; colIndex<(values[rowIndex] || []).length; colIndex++){
          if(esEncabezadoAlumno(normalizaEtiqueta(values[rowIndex][colIndex]))){ headerRow=rowIndex; nameCol=colIndex; break; }
        }
      }
      if(headerRow === -1) continue;

      var initialHeader = values[headerRow] || [], initialTotalCol = -1;
      for(var initialCol=nameCol+1; initialCol<initialHeader.length; initialCol++){
        if(normalizaEtiqueta(initialHeader[initialCol]).indexOf("TOTAL") !== -1){ initialTotalCol=initialCol; break; }
      }
      var requestedDates = Object.keys(state.asistencias[grupo.id] || {}).sort(), knownDates = {};
      for(var c=nameCol+1; c<initialHeader.length; c++){
        var knownDate = valorFechaGoogle(initialHeader[c]);
        if(knownDate) knownDates[knownDate] = true;
      }
      var missingDates = requestedDates.filter(function(date){ return !knownDates[date]; });
      if(missingDates.length){
        var insertAt = initialTotalCol === -1 ? initialHeader.length : initialTotalCol;
        await aplicarEstructura(missingDates.map(function(){
          return {insertDimension:{range:{sheetId:sheetProperties.sheetId, dimension:"COLUMNS", startIndex:insertAt, endIndex:insertAt+1}, inheritFromBefore:insertAt > 0}};
        }));
        values = await leerValores(title);
      }

      var header = values[headerRow] || [], dateColumns = {}, totalCol = -1;
      for(var dateCol=nameCol+1; dateCol<header.length; dateCol++){
        var dateISO = valorFechaGoogle(header[dateCol]);
        if(dateISO) dateColumns[dateCol] = dateISO;
        else if(normalizaEtiqueta(header[dateCol]).indexOf("TOTAL") !== -1){ totalCol=dateCol; break; }
      }
      missingDates.forEach(function(date){
        var col = Object.keys(dateColumns).find(function(colText){ return dateColumns[colText] === date; });
        if(col === undefined) throw new Error("No se pudo crear la fecha "+displayFecha(date)+" en la pestaña "+title);
        totalUpdates.push({range:"'"+title.replace(/'/g,"''")+"'!"+columnaA1(Number(col)+1)+(headerRow+1), values:[[displayFecha(date)]]});
      });

      var rowsByName = {}, lastStudentRow = headerRow;
      for(var studentIndex=headerRow+1; studentIndex<values.length; studentIndex++){
        var studentName = normalizaNombre((values[studentIndex] || [])[nameCol]);
        if(studentName){ rowsByName[studentName] = studentIndex; lastStudentRow = studentIndex; }
      }
      var nextRow = lastStudentRow + 1;
      grupo.estudiantes.forEach(function(est){
        var key = normalizaNombre(est.nombre), row = rowsByName[key];
        if(row === undefined){
          row = nextRow++; rowsByName[key] = row;
          if(lastStudentRow > headerRow){
            formatRequests.push({copyPaste:{source:{sheetId:sheetProperties.sheetId, startRowIndex:lastStudentRow, endRowIndex:lastStudentRow+1, startColumnIndex:0, endColumnIndex:Math.max(totalCol+1,nameCol+1)}, destination:{sheetId:sheetProperties.sheetId, startRowIndex:row, endRowIndex:row+1, startColumnIndex:0, endColumnIndex:Math.max(totalCol+1,nameCol+1)}, pasteType:"PASTE_FORMAT", orientation:"NORMAL"}});
          }
          totalUpdates.push({range:"'"+title.replace(/'/g,"''")+"'!"+columnaA1(nameCol+1)+(row+1), values:[[est.nombre]]});
          if(nameCol > 0) totalUpdates.push({range:"'"+title.replace(/'/g,"''")+"'!"+columnaA1(nameCol)+(row+1), values:[[row-headerRow]]});
        }
        var totalPresent = 0, totalRetardos = 0;
        Object.keys(dateColumns).forEach(function(colText){
          var col = Number(colText), fechaCol = dateColumns[col];
          var estado = ((state.asistencias[grupo.id] || {})[fechaCol] || {})[est.id] || "";
          var justificada = estado === "A" && esJustificada(grupo.id, fechaCol, est.id);
          if(estado === "P" || justificada) totalPresent++;
          else if(estado === "R") totalRetardos++;
          totalUpdates.push({range:"'"+title.replace(/'/g,"''")+"'!"+columnaA1(col+1)+(row+1), values:[[justificada ? ESTADO_VALOR_EXPORT.P : (estado ? ESTADO_VALOR_EXPORT[estado] : "")]]});
        });
        if(totalCol !== -1) totalUpdates.push({range:"'"+title.replace(/'/g,"''")+"'!"+columnaA1(totalCol+1)+(row+1), values:[[totalAsistencias(totalPresent, totalRetardos)]]});
      });
    }
    if(!matchedGroups) throw new Error("No se encontró la pestaña del grupo en Google Sheets");
    await aplicarEstructura(formatRequests);
    if(!totalUpdates.length) throw new Error("No hay alumnos o asistencias nuevas para guardar");
    var updateResponse = await fetch(baseUrl+":values:batchUpdate", {
      method:"POST", headers:{Authorization:"Bearer "+accessToken, "Content-Type":"application/json"},
      body:JSON.stringify({valueInputOption:"USER_ENTERED", data:totalUpdates})
    });
    if(!updateResponse.ok){
      var updateDetail = await updateResponse.text();
      throw new Error("No se pudieron guardar los alumnos en Google Sheets (HTTP "+updateResponse.status+"): "+updateDetail.slice(0,160));
    }
    localStorage.setItem(DRIVE_FILE_KEY, GOOGLE_SHEET_ID);
    showToast("Alumnos y asistencias actualizados en la hoja institucional.");
    render();
  }

  // FUSIÓN con Drive (en vez de preguntar y pisar): si el Excel de Drive cambió desde la última lectura, se baja la versión
  // nueva y las marcas de asistencia que existan allí y falten en este equipo se agregan al estado local. Lo capturado aquí
  // manda si hay choque en la misma celda. Después se sube todo junto, así no se pierde nada de ninguno de los dos lados.
  async function fusionarDriveEnLocal(accessToken){
    var workbook = await descargarWorkbookInstitucional(accessToken);   // también deja la versión nueva como "conocida"
    var agregadas = 0, fechasNuevas = 0;
    workbook.worksheets.forEach(function(ws){
      if(esHojaPlantilla(ws.name)) return;
      var g = state.grupos.find(function(x){ return x.nombre.trim().toLowerCase() === ws.name.trim().toLowerCase(); });
      if(!g) return;
      var datos = extraerGrupoDeHoja(ws);
      if(!datos) return;
      var porNombre = {}, repetidos = {};
      g.estudiantes.forEach(function(e){
        var k = claveIdentidad(e.nombre);
        if(porNombre[k]) repetidos[k] = true; else porNombre[k] = e.id;
      });
      var idLocal = {};
      (datos.estudiantes || []).forEach(function(e){
        var k = claveIdentidad(e.nombre);
        if(porNombre[k] && !repetidos[k]) idLocal[e.id] = porNombre[k];
      });
      if(!state.asistencias[g.id]) state.asistencias[g.id] = {};
      Object.keys(datos.asistencias || {}).forEach(function(fecha){
        var marcas = datos.asistencias[fecha] || {};
        Object.keys(marcas).forEach(function(idDrive){
          var id = idLocal[idDrive];
          if(!id || !marcas[idDrive]) return;
          var dia = state.asistencias[g.id][fecha] || (state.asistencias[g.id][fecha] = {});
          if(dia[id]) return;   // lo de este equipo manda
          dia[id] = marcas[idDrive]; agregadas++;
        });
      });
      var antes = fechasDelGrupo(g.id).length;
      registrarFechasVacias(g.id, datos.asistencias);
      fechasNuevas += Math.max(0, fechasDelGrupo(g.id).length - antes);
    });
    if(agregadas || fechasNuevas){ saveState(false); showToast("Se fusionaron cambios de Drive: " + agregadas + " marca(s) y " + fechasNuevas + " fecha(s) nuevas."); }
    return {agregadas: agregadas, fechas: fechasNuevas};
  }

  var driveConflictoRechazado = null;   // versión de Drive a la que ya se le dijo «cancelar» en esta sesión
  async function guardarEnGoogleDrive(accessToken){
    sincronizando = true;
    updateConn();
    try{
      var fileInfo = await fetch("https://www.googleapis.com/drive/v3/files/"+encodeURIComponent(GOOGLE_SHEET_ID)+"?fields=mimeType,version", {
        headers: {Authorization:"Bearer "+accessToken}
      });
      if(fileInfo.ok){
        var fileMetadata = await fileInfo.json();
        if(fileMetadata.mimeType !== "application/vnd.google-apps.spreadsheet"){
          // Antes se volvía a descargar el archivo de Drive siempre, lo que
          // sobreescribía en memoria cualquier edición local aún no subida
          // (fechas eliminadas/renombradas, columnas recién organizadas) con
          // la versión vieja que sigue en Drive. Ahora solo se descarga si
          // todavía no tenemos ninguna copia cargada en este dispositivo.
          if(!plantillaExcel){
            await descargarWorkbookInstitucional(accessToken);
          }
          // Si el archivo en Drive cambió desde la última vez que esta copia lo leyó, subirlo pisaría esos cambios.
          var versionConocida = localStorage.getItem(DRIVE_VERSION_KEY);
          if(versionConocida && fileMetadata.version && String(fileMetadata.version) !== versionConocida){
            // Ya se dijo que no a esta misma versión en esta sesión: no se vuelve a preguntar en cada sincronización
            // automática (ni se corre el riesgo de aceptar por accidente mientras se pasa lista).
            // Primero se intenta FUSIONAR (sin preguntar nada). Solo si falla se cae al aviso seguro de abajo.
            var fusionado = false;
            try{ await fusionarDriveEnLocal(accessToken); fusionado = true; }catch(eFus){ fusionado = false; }
            if(!fusionado && driveConflictoRechazado === String(fileMetadata.version)){
              showToast("Drive tiene una versión nueva. Pulsa «Cargar archivo institucional desde Drive» para traerla; mientras tanto no se sube nada.", 8000);
              return false;
            }
            if(!fusionado){
            var quien = fileMetadata.lastModifyingUser && fileMetadata.lastModifyingUser.displayName ? fileMetadata.lastModifyingUser.displayName : "otra persona o equipo";
            var cuando = ""; try{ cuando = fileMetadata.modifiedTime ? " el " + new Date(fileMetadata.modifiedTime).toLocaleString("es-MX") : ""; }catch(eF){}
            var seguir = await new Promise(function(resolver){
              confirmar("El Excel institucional en Drive fue modificado por " + quien + cuando + ", después de la última vez que se leyó aquí. Si reemplazas, se perderán esos cambios. Lo recomendado es cancelar y pulsar «Cargar archivo institucional desde Drive».", function(){ resolver(true); }, function(){ resolver(false); }, {seguro: true, textoCancelar: "Cancelar (recomendado)", textoAceptar: "Reemplazar de todos modos"});
            });
            if(!seguir){
              driveConflictoRechazado = String(fileMetadata.version);
              showToast("Sincronización cancelada. Usa «Cargar archivo institucional desde Drive» para traer la versión nueva antes de subir.", 8000);
              return false;
            }
            }
          }
          var resultado = await crearBufferPlantillaInstitucional();
          var upload = await fetch("https://www.googleapis.com/upload/drive/v3/files/"+encodeURIComponent(GOOGLE_SHEET_ID)+"?uploadType=media&fields=version", {
            method:"PATCH", headers:{Authorization:"Bearer "+accessToken, "Content-Type":"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"}, body:resultado.buffer
          });
          if(!upload.ok){
            var uploadDetail = await upload.text();
            throw new Error("No se pudo actualizar el Excel institucional (HTTP "+upload.status+"): "+uploadDetail.slice(0,160));
          }
          try{ var subida = await upload.json(); if(subida && subida.version) localStorage.setItem(DRIVE_VERSION_KEY, String(subida.version)); }catch(e){}

          // La subida a Drive tuvo éxito, así que la copia local en IndexedDB
          // debe quedar igual a lo que ya está en Drive. Sin esto, al reiniciar
          // la app restaurarCacheLocal() cargaba el libro viejo (sin las fechas,
          // alumnos y pestañas recién sincronizados) y la siguiente sincronización
          // podía pisar en Drive esos cambios o resucitar pestañas eliminadas.
          // Va en su propio try/catch: un fallo al guardar la caché no debe
          // convertir en error una subida que sí se completó.
          try{
            await guardarPlantillaLocal(resultado.buffer);
          }catch(errorCache){
            console.error("No se pudo actualizar la copia local tras sincronizar", errorCache);
          }

          showToast(resultado.avisos.length ? resultado.avisos.join(" ") : "Archivo institucional actualizado en Drive.");
          return true;
        }
      }
      await actualizarHojaGoogle(accessToken);
      return true;
    }catch(error){
      console.error(error);
      showToast(error.message || "No se pudo actualizar Google Sheets. Verifica el acceso y la API.");
      return false;
    }finally{
      sincronizando = false;
      updateConn();
    }
  }

  function marcarSincronizado(){
    cambiosPendientes = false;
    localStorage.removeItem(PENDIENTES_KEY);
    updateConn();
    if((state.hojasPorEliminar && state.hojasPorEliminar.length) || (state.gruposExcelPendientes && state.gruposExcelPendientes.length)){
      state.hojasPorEliminar = []; state.gruposExcelPendientes = []; saveState(false);
    }
  }
  function sincronizarPendientes(){
    if(ES_APK || !navigator.onLine || !cambiosPendientes) return;   // en el APK no hay Drive (lo sube Windows)
    iniciarGoogleDrive(function(accessToken){
      guardarEnGoogleDrive(accessToken).then(function(ok){ if(ok) marcarSincronizado(); });
    });
  }
  function autoSincronizarCambios(){
    if(ES_APK || !cambiosPendientes) return;
    if(!navigator.onLine){
      showToast("Sin conexión: se guardó en este dispositivo y se subirá a Drive automáticamente cuando vuelva internet.");
      return;
    }
    sincronizarPendientes();
  }

  async function descargarXlsxCompleto(){
    if(!plantillaExcel){
      showToast('Primero carga el archivo institucional desde Google Drive (pestaña "Grupos") para exportar con el formato correcto.');
      return;
    }
    try{
      await descargarPlantillaInstitucional();
    }catch(err){
      console.error(err);
      showToast("No se pudo actualizar el archivo institucional.");
    }
  }

  // =========================================================
  // RESULTADOS (Supabase, solo lectura)
  // =========================================================
  // La URL y la clave publishable son públicas por diseño; la tabla "resultados"
  // solo se puede leer con la sesión del administrador (política RLS).
  // PRISMAL MESH: esta pestaña YA NO tiene su propio inicio de sesión con correo y contraseña. Lee con la
  // sesión de administrador de «☁ Alumnos» (window.FullStatusSupabase.rest), la misma que usan Exámenes y
  // Calificaciones. Más adelante se le dará otra forma de acceso.
  var SUPABASE_URL = "https://juvqvshcfsrtscvzluaa.supabase.co";
  var SUPABASE_KEY = "sb_publishable_IYf3ISEUGCRGKEM2Bnq1UQ_qFkBHvk5";
  var resDatos = null;
  var resMensaje = "";
  var resCargando = false;
  var resIntentado = false;   // la primera vez que se abre la pestaña se cargan los resultados solos
  var resMateria = "", resGrupo = "", resBusqueda = "";

  // Lectura con la sesión de «☁ Alumnos». Sin sesión lanza un aviso claro; la seguridad real sigue siendo la política RLS.
  async function supabaseLeer(ruta){
    var api = window.FullStatusSupabase;
    if(!api || !api.rest) throw new Error("Falta cargar supabase-asistencias.js.");
    var datos = await api.rest(ruta);
    if(datos && datos.sinSesion) throw new Error("Inicia sesión en ☁ Alumnos (administrador) para ver los resultados.");
    return datos;
  }
  async function cargarResultados(){
    resCargando = true; resMensaje = ""; render();
    try{
      var materias = await supabaseLeer("materias?select=id,nombre");
      var filas = await supabaseLeer("resultados?select=id,nombre,matricula,grupo,correctas,total,materia_id,creado_en,reanudaciones,motivo&order=creado_en.desc&limit=2000");
      var nombres = {};
      materias.forEach(function(m){ nombres[m.id] = m.nombre; });
      resDatos = {nombres: nombres, filas: filas};
    }catch(err){
      resMensaje = err.message || "No se pudieron cargar los resultados.";
    }
    resCargando = false;
    render();
  }
  // PRISMAL MESH: monitor en vivo (Resultados). Llama a la función de Supabase intentos_en_curso (solo administrador)
  // cada 5 s y el contador de cada alumno corre cada segundo en la propia app. Solo vive mientras la pestaña está abierta.
  var vivo = {filas: [], ts: 0, msg: "", cargando: false, timer: null, ultimaConsulta: 0};
  function vivoPick(o, nombres){
    for(var i = 0; i < nombres.length; i++){ if(o[nombres[i]] !== undefined && o[nombres[i]] !== null) return {k: nombres[i], v: o[nombres[i]]}; }
    return null;
  }
  function vivoFecha(v){ var t = typeof v === "string" ? Date.parse(v) : NaN; return isNaN(t) ? null : t; }
  function vivoMmSs(seg){
    seg = Math.max(0, Math.round(seg));
    var h = Math.floor(seg / 3600), m = Math.floor((seg % 3600) / 60), s = seg % 60;
    return (h ? h + ":" + String(m).padStart(2, "0") : m) + ":" + String(s).padStart(2, "0");
  }
  // Devuelve {transcurrido, restante} en segundos (null si el dato no viene) al instante "ahora".
  function vivoTiempos(f, ahora){
    var desdeConsulta = (ahora - vivo.ts) / 1000;
    var t = null, r = null;
    var ini = vivoPick(f, ["inicio", "iniciado_en", "inicio_en", "hora_inicio", "empezo_en", "started_at", "creado_en"]);
    var tr = vivoPick(f, ["segundos_transcurridos", "transcurrido_seg", "transcurrido", "lleva_seg", "segundos_llevados"]);
    var re = vivoPick(f, ["segundos_restantes", "restante_seg", "restante", "segundos_restante"]);
    var fin = vivoPick(f, ["termina_en", "fin", "vence_en", "limite_en", "hora_fin", "deadline"]);
    var lim = vivoPick(f, ["limite_segundos", "segundos_limite", "tiempo_limite_seg", "limite_min", "tiempo_limite_min", "minutos_limite", "limite_minutos", "limite", "tiempo_limite", "minutos", "duracion_min", "duracion"]);
    var iniMs = ini ? vivoFecha(ini.v) : null;
    if(iniMs !== null) t = (ahora - iniMs) / 1000;
    else if(tr && !isNaN(Number(tr.v))) t = Number(tr.v) + desdeConsulta;
    var finMs = fin ? vivoFecha(fin.v) : null;
    if(finMs !== null) r = (finMs - ahora) / 1000;
    else if(re && !isNaN(Number(re.v))) r = Number(re.v) - desdeConsulta;
    else if(lim && !isNaN(Number(lim.v)) && t !== null) r = Number(lim.v) * (/seg/.test(lim.k) ? 1 : 60) - t;
    if(t === null && r !== null && lim && !isNaN(Number(lim.v))) t = Number(lim.v) * (/seg/.test(lim.k) ? 1 : 60) - r;
    return {transcurrido: t, restante: r};
  }
  function vivoAvance(f){
    var rs = vivoPick(f, ["respondidas", "contestadas", "preguntas_respondidas", "preguntas_contestadas", "avance", "progreso", "respuestas"]);
    var tt = vivoPick(f, ["total_preguntas", "preguntas_total", "total", "preguntas", "num_preguntas"]);
    var n = rs ? (Array.isArray(rs.v) ? rs.v.length : rs.v) : null;
    if(n === null) return "";
    return tt && !isNaN(Number(tt.v)) ? n + " / " + tt.v : String(n);
  }
  function htmlVivo(){
    var ahora = Date.now();
    var html = '<div style="border:1px solid var(--border,#ccc);border-radius:8px;padding:10px 12px;margin-bottom:14px;">';
    html += '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;"><b>🔴 En vivo: contestando ahora</b>';
    html += '<span class="helptext" style="margin:0;">' + (vivo.ts ? vivo.filas.length + ' alumno(s) · actualizado ' + new Date(vivo.ts).toLocaleTimeString("es-MX") : 'consultando…') + '</span></div>';
    if(vivo.msg) html += '<p class="helptext" style="color:var(--falta);margin:6px 0 0;">' + esc(vivo.msg) + '</p>';
    else if(vivo.ts && vivo.filas.length === 0) html += '<p class="empty" style="margin:6px 0 0;">Nadie está contestando un examen en este momento.</p>';
    else if(vivo.filas.length){
      var conNombre = vivo.filas.some(function(f){ return vivoPick(f, ["nombre", "alumno", "nombre_alumno"]); });
      if(!conNombre){
        var claves = Object.keys(vivo.filas[0]);
        html += '<div class="table-scroll"><table class="matriz"><thead><tr>' + claves.map(function(k){ return '<th>' + esc(k) + '</th>'; }).join("") + '</tr></thead><tbody>';
        vivo.filas.forEach(function(f){ html += '<tr>' + claves.map(function(k){ var v = f[k]; return '<td>' + esc(v !== null && typeof v === "object" ? JSON.stringify(v) : String(v == null ? "" : v)) + '</td>'; }).join("") + '</tr>'; });
        html += '</tbody></table></div>';
      } else {
        html += '<div class="table-scroll"><table class="matriz tarjetas"><thead><tr><th>Alumno</th><th>Matrícula</th><th>Grupo</th><th>Examen</th><th>Lleva</th><th>Le queda</th><th>Respondidas</th></tr></thead><tbody>';
        vivo.filas.forEach(function(f){
          var nom = vivoPick(f, ["nombre", "alumno", "nombre_alumno"]), mat = vivoPick(f, ["matricula"]), gr = vivoPick(f, ["grupo"]);
          var ex = vivoPick(f, ["materia", "materia_nombre", "examen", "tipo_examen"]);
          var exTxt = ex ? ex.v : (f.materia_id != null ? (resDatos && resDatos.nombres[f.materia_id]) || "" : "");
          var tm = vivoTiempos(f, ahora);
          var rojo = tm.restante !== null && tm.restante <= 300;
          html += '<tr><td class="tj-titulo" title="' + esc(nom.v) + '">' + esc(nom.v) + '</td><td class="tj-meta">' + esc(mat ? mat.v : "") + '</td><td class="tj-meta">' + esc(gr ? gr.v : "") + '</td><td class="tj-ancho">' + esc(exTxt) + '</td>' +
            '<td class="tj-meta" data-l="Lleva">' + (tm.transcurrido !== null ? vivoMmSs(tm.transcurrido) : "—") + '</td>' +
            '<td class="tj-lado"' + (rojo ? ' style="color:var(--falta);font-weight:600;"' : '') + '>' + (tm.restante !== null ? vivoMmSs(tm.restante) : "—") + '</td>' +
            '<td class="tj-meta" data-l="Respondidas">' + esc(vivoAvance(f) || "—") + '</td></tr>';
        });
        html += '</tbody></table></div>';
      }
    }
    return html + '</div>';
  }
  function vivoPintar(){
    var el = document.getElementById("resVivo");
    if(el) el.innerHTML = htmlVivo();
    return !!el;
  }
  async function vivoConsultar(){
    if(vivo.cargando) return;
    vivo.cargando = true;
    try{
      var api = window.FullStatusSupabase;
      if(!api || !api.rpc) throw new Error("Falta cargar supabase-asistencias.js.");
      var d = await api.rpc("intentos_en_curso", {});
      if(d && d.sinSesion) throw new Error("Inicia sesión en ☁ Alumnos (administrador) para ver quién está contestando.");
      if(d && !Array.isArray(d)) d = d.intentos || d.filas || d.data || d.alumnos || [];
      vivo.filas = (Array.isArray(d) ? d : []).filter(function(x){ return x && typeof x === "object"; });
      vivo.ts = Date.now(); vivo.msg = "";
    }catch(err){
      vivo.msg = err.message || "No se pudo consultar quién está contestando.";
      vivo.ts = vivo.ts || Date.now();
    }
    vivo.cargando = false;
    vivo.ultimaConsulta = Date.now();
    vivoPintar();
  }
  function vivoIniciar(){
    if(vivo.timer) return;
    setTimeout(vivoConsultar, 0);
    vivo.timer = setInterval(function(){
      // Si se salió de la pestaña Resultados el panel ya no existe: se detiene solo.
      if(currentTab !== "resultados" || !document.getElementById("resVivo")){ clearInterval(vivo.timer); vivo.timer = null; return; }
      if(!navigator.onLine) return;
      if(Date.now() - vivo.ultimaConsulta >= 5000) vivoConsultar(); else vivoPintar();
    }, 1000);
  }
// Solo se muestran resultados de los grupos de la escuela elegida.
  function normalizaGrupoRes(v){ return String(v == null ? "" : v).trim().replace(/\s+/g, " ").toLowerCase(); }
  function resEsDeEscuela(f){
    var nombre = normalizaGrupoRes(f.grupo);
    return !!nombre && state.grupos.some(function(g){ return normalizaGrupoRes(g.nombre) === nombre; });
  }
  function resultadosFiltrados(){
    // Por palabras en cualquier orden («eduardo rojas» encuentra a «ROJAS DURAN EDUARDO»), sin acentos.
    function plano(t){ return String(t == null ? "" : t).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase(); }
    var palabras = plano(resBusqueda).split(/\s+/).filter(Boolean);
    return resDatos.filas.filter(function(f){
      if(!resEsDeEscuela(f)) return false;
      if(resMateria && String(f.materia_id) !== resMateria) return false;
      if(resGrupo && f.grupo !== resGrupo) return false;
      if(palabras.length){
        var txt = plano(String(f.nombre||"") + " " + String(f.matricula||""));
        if(!palabras.every(function(w){ return txt.indexOf(w) >= 0; })) return false;
      }
      return true;
    });
  }
  function htmlTablaResultados(){
    var filas = resultadosFiltrados();
    if(filas.length === 0) return '<p class="empty">No hay resultados con estos filtros.</p>';
    var html = '<div class="table-scroll"><table class="matriz tarjetas"><thead><tr><th>Alumno</th><th>Matrícula</th><th>Grupo</th><th>Tipo de examen</th><th>Aciertos</th><th>Fecha</th><th>Reanud.</th><th>Acción</th></tr></thead><tbody>';
    filas.forEach(function(f){
      var fecha = f.creado_en ? new Date(f.creado_en).toLocaleString("es-MX") : "";
      // Las clases tj-* solo cambian algo en la vista de celular: cada fila se dibuja como tarjeta (ver styles.css).
      html += '<tr><td class="tj-titulo" title="'+esc(f.nombre||"")+'">'+esc(f.nombre||"")+'</td><td class="tj-meta">'+esc(f.matricula||"")+'</td><td class="tj-meta">'+esc(f.grupo||"")+'</td><td class="tj-ancho">'+esc(resDatos.nombres[f.materia_id]||"")+'</td><td class="tj-lado">'+f.correctas+" / "+f.total+'</td><td class="tj-meta">'+esc(fecha)+'</td><td class="tj-meta" data-l="Reanud." title="'+esc(f.motivo||"")+'">'+(f.reanudaciones||0)+'</td><td class="tj-accion"><button class="link-sutil" data-reactivar="'+esc(f.id)+'">Reactivar</button></td></tr>';
    });
    return html + "</tbody></table></div>";
  }
  function renderResultados(){
    var html = '<div class="card"><h2>Resultados de los exámenes</h2>';
    if(!navigator.onLine) return html + '<p class="empty">Sin conexión: los resultados se consultan en línea.</p></div>';
    if(resCargando) return html + '<p class="empty">Cargando resultados…</p></div>';
    if(!resDatos){
      if(!resIntentado){ resIntentado = true; setTimeout(cargarResultados, 0); return html + '<p class="empty">Cargando resultados…</p></div>'; }
      if(resMensaje) html += '<p class="helptext" style="color:var(--falta);">'+esc(resMensaje)+'</p>';
      return html + '<button class="btn" id="btnResActualizar">Cargar resultados</button></div>';
    }
    var grupos = [];
    resDatos.filas.forEach(function(f){ if(f.grupo && resEsDeEscuela(f) && grupos.indexOf(f.grupo) === -1) grupos.push(f.grupo); });
    grupos.sort();
    html += '<div id="resVivo">' + htmlVivo() + '</div>';
    vivoIniciar();
    html += '<div class="hist-toolbar">';
    html += '<div class="field" style="margin-bottom:0;"><label for="selResMateria">Tipo de examen</label><select id="selResMateria"><option value="">Todos los resultados</option>';
    // Solo los tipos de examen que tienen resultados en esta escuela.
    var materiasEscuela = {};
    resDatos.filas.forEach(function(f){ if(resEsDeEscuela(f)) materiasEscuela[String(f.materia_id)] = true; });
    Object.keys(resDatos.nombres).filter(function(id){ return materiasEscuela[id]; }).forEach(function(id){ html += '<option value="'+esc(id)+'" '+(id===resMateria?"selected":"")+'>'+esc(resDatos.nombres[id])+'</option>'; });
    html += '</select></div>';
    html += '<div class="field" style="margin-bottom:0;"><label for="selResGrupo">Grupo</label><select id="selResGrupo"><option value="">Todos</option>';
    grupos.forEach(function(gr){ html += '<option value="'+esc(gr)+'" '+(gr===resGrupo?"selected":"")+'>'+esc(gr)+'</option>'; });
    html += '</select></div>';
    html += '<div class="field" style="margin-bottom:0;flex:1;min-width:180px;"><label for="inputResBuscar">Buscar</label><input type="text" id="inputResBuscar" placeholder="Nombre o matrícula" value="'+esc(resBusqueda)+'"></div>';
    html += '<button class="btn secondary" id="btnResActualizar">Actualizar</button></div>';
    var enEscuela = resDatos.filas.filter(resEsDeEscuela).length, deOtros = resDatos.filas.length - enEscuela;
    html += '<p class="helptext" style="margin-top:0;">Escuela: <b>'+esc(escuelaActual.nombre)+'</b> · '+enEscuela+' resultado(s) de los grupos de esta escuela'+(deOtros ? ' ('+deOtros+' de otros grupos no se muestran)' : '')+'.</p>';
    html += '<div id="resTabla">' + htmlTablaResultados() + '</div></div>';
    return html;
  }

  // =========================================================
  // CALIFICACIONES (por grupo y unidad; datos en su propia clave de localStorage)
  // =========================================================
  // Ponderación según el modelo del grupo (ver CALIF_MODELOS): trabajos en clase (saber hacer),
  // examen (saber) y asistencias + participación (ser). El extra suma o resta puntos directos.
  // TOTAL = suma de puntos, con mínimo 0 y tope 10. Las asistencias se calculan solas
  // desde el historial; el resto se captura a mano. Cada columna (examen, participación,
  // trabajos) puede capturarse como porcentaje, calificación (0-10) o escala con máximo
  // (manual o automático = valor más alto capturado).
  var CALIF_KEY = "listaAsistenciaCalificaciones_v1";
  // Dos modelos de ponderación (puntos sobre 10):
  //  - anterior (10° grado, último cuatrimestre): trabajos 60, examen 20, participación 10, asistencias 10.
  //  - nuevo (grados anteriores, el que quedará): trabajos 50, examen 30, participación 10, asistencias 10.
  var CALIF_MODELOS = {
    nuevo:    {nombre:"Modelo nuevo (50 / 30 / 10 / 10)",    puntos:{trab:5, examen:3, asist:1, partic:1}, pesos:{hacer:50, saber:30, ser:20}},
    anterior: {nombre:"Modelo anterior (60 / 20 / 10 / 10)", puntos:{trab:6, examen:2, asist:1, partic:1}, pesos:{hacer:60, saber:20, ser:20}}
  };
  var CALIF_COLORES = {nombre:"#ddebf7", asist:"#fce4d6", examen:"#e2efda", partic:"#fce4d6", extra:"#fce4d6", trab:"#ffc000", total:"#ddebf7"};
  var CALIF_MODOS = {porcentaje:"Porcentaje (0-100)", calificacion:"Calificación (0-10)", escala:"Escala (con máximo)"};
  var CALIF_COLUMNAS = [
    {campo:"examen", titulo:"Exámen"},
    {campo:"partic", titulo:"Partic."},
    {campo:"trab", titulo:"Trabajos en clase"}
  ];
  var califDatos = cargarCalificaciones();
  var calUnidad = "";
  // PRISMAL MESH: «Pegar participaciones desde Excel» (Calificaciones). Texto pegado y resultado del último intento.
  var pegarPartic = "", pegarPartMsg = "", pegarPartAbierto = false;
  // PRISMAL MESH: «Cómo capturas cada columna» va plegado (casi nunca se cambia); si se despliega se queda así al redibujar.
  var modosCalifAbierto = false;
  // PRISMAL MESH: etapa que se está viendo en Calificaciones: "ordinario" (la tabla de siempre) o una etapa de
  // regularización ("remedial", "ext1", "ext2", "ext3") que solo existe mientras haya alumnos reprobados que la necesiten.
  var calEtapa = "ordinario";
  var etapaPubMsg = "", etapaPublicando = false;   // publicación de Remedial/Extraordinarios a los alumnos (publicar_etapas)
  // PRISMAL MESH: calificación del examen que se rellena sola. Lee de Supabase (misma sesión de administrador)
  // los resultados de los exámenes que contestaron los alumnos en FullStatus Student y los pasa a la columna
  // «Exámen» de la unidad, en el modo de captura de esa columna (0-10, % o escala). Los puntos con su
  // ponderación (3 o 2 pts según el modelo) los calcula calcularCalificaciones como con cualquier captura.
  // examAuto = { estado: "idle"|"cargando"|"ok"|"sinSesion"|"sinConexion"|"error", filas, nombres, unidadesMateria, ts, msg }
  var examAuto = {estado:"idle", filas:[], nombres:{}, unidadesMateria:{}, asignados:{}, ts:0, msg:""};
  var EXAM_AUTO_VIGENCIA_MS = 120000;   // cuánto se reutiliza la consulta antes de volver a pedirla

  function cargarCalificaciones(){
    try{
      var raw = localStorage.getItem(CALIF_KEY);
      var parsed = raw ? JSON.parse(raw) : {};
      return parsed && typeof parsed === "object" ? parsed : {};
    }catch(e){ return {}; }
  }
  function guardarCalificaciones(){
    if(cicloLimpiando) return;
    try{ localStorage.setItem(CALIF_KEY, JSON.stringify(califDatos)); programarSyncEquipos(); }
    catch(e){ showToast("No se pudieron guardar las calificaciones en este equipo."); }
  }

  // PRISMAL MESH (20/nov/2026): aplica SOLA las calificaciones oficiales de la nube a todos los grupos, sin botón:
  // al abrir la app, al entrar a Calificaciones, al volver el internet y cada 5 minutos. Si falta localmente una unidad que
  // tiene calificaciones oficiales, la trae de la nube (solo agrega: no empalma ni sobrescribe). Respeta a los alumnos en los
  // que el profesor escribió algo a mano (oficialQuitado). Sin sesión no hace nada. Es el ÚNICO mecanismo: ya no hay botones.
  // PRISMAL MESH (20/nov/2026): si un grupo se quedó SIN unidades (p. ej. se recargó desde Drive y recibió un id nuevo), se
  // reponen solas desde la nube las unidades y las calificaciones que ya tenía publicadas (RPC recuperar_datos_grupo), AUNQUE
  // el grupo no tenga calificaciones oficiales. Es ADITIVO: solo agrega unidades que no se empalman y solo llena a los alumnos
  // sin ningún dato capturado en esa unidad; nunca sobrescribe. Las columnas recuperadas quedan en modo «Calificación (0-10)»,
  // que reproduce los mismos puntos que ya estaban publicados. Devuelve cuántas unidades y alumnos se repusieron.
  function restaurarGrupoDesdeNube(g, rec){
    var res = {unidades: 0, llenados: 0};
    if(rec && rec.max_faltas != null && maxFaltasGrupo(g) == null){
      if(!califDatos[g.id]) califDatos[g.id] = {};
      califDatos[g.id]._maxFaltas = parseInt(rec.max_faltas, 10);
    }
    var remotas = (rec && Array.isArray(rec.unidades)) ? rec.unidades : [];
    var califs = (rec && Array.isArray(rec.calificaciones)) ? rec.calificaciones : [];
    if(!Array.isArray(g.unidades)) g.unidades = [];
    remotas.forEach(function(u){
      var nombre = String(u.nombre || "").trim();
      if(!nombre || !u.desde || !u.hasta) return;
      var existeNombre = g.unidades.some(function(x){ return claveIdentidad(x.nombre) === claveIdentidad(nombre); });
      var empalma = g.unidades.some(function(x){ return u.desde <= x.hasta && u.hasta >= x.desde; });
      if(existeNombre || empalma) return;
      g.unidades.push({id: uid(), nombre: nombre, desde: u.desde, hasta: u.hasta});
      res.unidades++;
    });
    var puntos = CALIF_MODELOS[modeloCalifId(g)].puntos;
    function aEscala10(pts, max){ return max > 0 ? Math.round((Number(pts) / max) * 10 * 10000) / 10000 : 0; }
    function claveOrdenada(t){ return claveIdentidad(t).split(" ").sort().join(" "); }
    var estPorNombre = {}, rep1 = {}, estPorOrden = {}, rep2 = {};
    g.estudiantes.forEach(function(e){
      var k = claveIdentidad(e.nombre), ko = claveOrdenada(e.nombre);
      if(estPorNombre[k]) rep1[k] = true; else estPorNombre[k] = e;
      if(estPorOrden[ko]) rep2[ko] = true; else estPorOrden[ko] = e;
    });
    califs.forEach(function(c){
      var unidad = g.unidades.find(function(u){ return claveIdentidad(u.nombre) === claveIdentidad(c.unidad); });
      if(!unidad) return;
      var k = claveIdentidad(c.alumno), ko = claveOrdenada(c.alumno);
      var est = (estPorNombre[k] && !rep1[k]) ? estPorNombre[k] : ((estPorOrden[ko] && !rep2[ko]) ? estPorOrden[ko] : null);
      if(!est) return;
      var b = califBucket(g.id, unidad.id);
      var d = b.alumnos[est.id] || {};
      var yaTiene = ["examen", "partic", "trab", "extra"].some(function(campo){ return d[campo] != null && String(d[campo]).trim() !== ""; });
      if(yaTiene) return;
      if(!b.cols.examen && !b.cols.partic && !b.cols.trab){
        b.cols = {examen: {modo: "calificacion", max: ""}, partic: {modo: "calificacion", max: ""}, trab: {modo: "calificacion", max: ""}};
      }
      if(b.cols.examen.modo !== "calificacion" || b.cols.partic.modo !== "calificacion" || b.cols.trab.modo !== "calificacion") return;
      var nuevo = {};
      if(c.pts_examen != null) nuevo.examen = aEscala10(c.pts_examen, puntos.examen);
      if(c.pts_participaciones != null) nuevo.partic = aEscala10(c.pts_participaciones, puntos.partic);
      if(c.pts_actividades != null) nuevo.trab = aEscala10(c.pts_actividades, puntos.trab);
      if(c.pts_extra != null && Number(c.pts_extra) !== 0) nuevo.extra = Number(c.pts_extra);
      b.alumnos[est.id] = nuevo;
      res.llenados++;
    });
    return res;
  }
  var autoOficialEnCurso = false, autoOficialUltimo = 0, autoOficialAvisoError = false, autoRecupIntentado = {};
  async function aplicarOficialesAutomatico(forzar){
    if(autoOficialEnCurso) return;
    if(!forzar && Date.now() - autoOficialUltimo < 60000) return;
    var api = window.FullStatusSupabase;
    if(!api || !api.rpc || !state.grupos.length) return;
    autoOficialEnCurso = true;
    var cambioUnidades = false, cambioCalif = false, recuperados = [];
    function claveOrd(t){ return claveIdentidad(t).split(" ").sort().join(" "); }
    try{
      for(var gi = 0; gi < state.grupos.length; gi++){
        var g = state.grupos[gi];
        var args = {p_grupo: g.grupoBase || g.nombre || "", p_materia: g.materia || ""};
        // Grupo sin unidades: se intenta reponerlo desde la nube (una vez por sesión, o al forzar).
        if((!Array.isArray(g.unidades) || !g.unidades.length) && (forzar || !autoRecupIntentado[g.id])){
          var rec0 = await api.rpc("recuperar_datos_grupo", args);
          if(rec0 && rec0.sinSesion) return;
          var rr = restaurarGrupoDesdeNube(g, rec0);
          // Solo se da por intentado si la nube tenía unidades; si no, se reintenta en el siguiente ciclo (cada 5 min).
          if(rr.unidades || (rec0 && Array.isArray(rec0.unidades) && rec0.unidades.length)) autoRecupIntentado[g.id] = true;
          if(rr.unidades || rr.llenados){
            cambioUnidades = cambioUnidades || rr.unidades > 0; cambioCalif = cambioCalif || rr.llenados > 0;
            recuperados.push((g.nombre || args.p_grupo) + " (" + rr.unidades + " unidad(es))");
          }
        }
        var of = await api.rpc("obtener_calificaciones_oficiales", args);
        if(of && of.sinSesion) return;
        if(!Array.isArray(of)) of = [];
        // PRISMAL MESH (20/nov/2026): remediales y extraordinarios OFICIALES (RPC obtener_etapas_oficiales). Si la función no
        // existe o falla, solo se omiten: no afectan a los totales oficiales de la unidad.
        var oe = [];
        try{
          var rOe = await api.rpc("obtener_etapas_oficiales", args);
          if(rOe && rOe.sinSesion) return;
          oe = Array.isArray(rOe) ? rOe : [];
        }catch(eOe){ if(eOe instanceof TypeError) throw eOe; oe = []; }
        // PRISMAL MESH (9/dic/2026): remedial/extraordinarios YA PUBLICADOS en Supabase (ceros automáticos de quien no presentó y
        // calificaciones capturadas directo en la nube). Van DESPUÉS de los oficiales: solo llenan celdas que sigan vacías y se marcan
        // como automáticas, así un resultado del examen en línea puede actualizarlas. Sin esto, publicar la lista los borraba.
        try{
          var rPub = await api.rpc("obtener_etapas_publicadas", args);
          if(rPub && rPub.sinSesion) return;
          if(Array.isArray(rPub)) oe = oe.concat(rPub.map(function(x){ x._pub = true; return x; }));
        }catch(ePub){ if(ePub instanceof TypeError) throw ePub; }
        if(!of.length && !oe.length) continue;
        if(!Array.isArray(g.unidades)) g.unidades = [];
        var nombresOf = {};
        of.forEach(function(o){ nombresOf[claveIdentidad(o.unidad)] = true; });
        oe.forEach(function(o){ nombresOf[claveIdentidad(o.unidad)] = true; });
        var faltan = Object.keys(nombresOf).filter(function(k){
          return !g.unidades.some(function(u){ return claveIdentidad(u.nombre) === k; });
        });
        if(faltan.length){
          var rec = await api.rpc("recuperar_datos_grupo", args);
          ((rec && Array.isArray(rec.unidades)) ? rec.unidades : []).forEach(function(u){
            var k = claveIdentidad(u.nombre);
            if(faltan.indexOf(k) < 0 || !u.desde || !u.hasta) return;
            var empalma = g.unidades.some(function(x){ return u.desde <= x.hasta && u.hasta >= x.desde; });
            if(empalma) return;
            g.unidades.push({id: uid(), nombre: String(u.nombre).trim(), desde: u.desde, hasta: u.hasta});
            cambioUnidades = true;
          });
        }
        var porNombre = {}, repN = {}, porOrden = {}, repO = {};
        g.estudiantes.forEach(function(e){
          var k = claveIdentidad(e.nombre), ko = claveOrd(e.nombre);
          if(porNombre[k]) repN[k] = true; else porNombre[k] = e;
          if(porOrden[ko]) repO[ko] = true; else porOrden[ko] = e;
        });
        of.forEach(function(o){
          var unidad = g.unidades.find(function(u){ return claveIdentidad(u.nombre) === claveIdentidad(o.unidad); });
          if(!unidad) return;
          var k = claveIdentidad(o.alumno), ko = claveOrd(o.alumno);
          var est = (porNombre[k] && !repN[k]) ? porNombre[k] : ((porOrden[ko] && !repO[ko]) ? porOrden[ko] : null);
          if(!est) return;
          var datos = califBucket(g.id, unidad.id);
          var d = datos.alumnos[est.id] || (datos.alumnos[est.id] = {});
          if(d.oficialQuitado) return;
          if(d.oficial != null && Number(d.oficial) === Number(o.total)) return;
          d.oficial = Number(o.total);
          cambioCalif = true;
        });
        // Remedial / Extraordinarios oficiales: se guardan en la unidad (datos.etapas[etapa][alumno]) y SOLO llenan celdas vacías.
        oe.forEach(function(o){
          var etapaId = String(o.etapa || "");
          if(ETAPAS_CALIF.every(function(x){ return x.id !== etapaId; })) return;
          var unidad = g.unidades.find(function(u){ return claveIdentidad(u.nombre) === claveIdentidad(o.unidad); });
          if(!unidad) return;
          var k = claveIdentidad(o.alumno), ko = claveOrd(o.alumno);
          var est = (porNombre[k] && !repN[k]) ? porNombre[k] : ((porOrden[ko] && !repO[ko]) ? porOrden[ko] : null);
          if(!est) return;
          var datosE = califBucket(g.id, unidad.id);
          if(!datosE.etapas) datosE.etapas = {};
          if(!datosE.etapas[etapaId]) datosE.etapas[etapaId] = {};
          var actualE = datosE.etapas[etapaId][est.id];
          if(actualE != null && String(actualE).trim() !== "") return;
          datosE.etapas[etapaId][est.id] = o._pub ? String(redondear1(o.total)) : String(Number(o.total));   // publicadas: un decimal
          if(o._pub){
            if(!datosE.autoEtapa) datosE.autoEtapa = {};
            if(!datosE.autoEtapa[etapaId]) datosE.autoEtapa[etapaId] = {};
            datosE.autoEtapa[etapaId][est.id] = String(redondear1(o.total));
          }
          cambioCalif = true;
        });
      }
    }catch(e){
      // Sin internet (TypeError de fetch) se reintenta en silencio; cualquier otro error se avisa una sola vez por sesión.
      if(!(e instanceof TypeError) && !autoOficialAvisoError){
        autoOficialAvisoError = true;
        showToast("No se pudieron aplicar las calificaciones oficiales: " + (e && e.message ? e.message : e));
      }
    }
    finally{ autoOficialEnCurso = false; autoOficialUltimo = Date.now(); }
    if(cambioUnidades) saveState(false);
    if(cambioCalif) guardarCalificaciones();
    if(cambioUnidades || cambioCalif){
      render();
      showToast(recuperados.length ? "Se recuperaron desde la nube las unidades y calificaciones de: " + recuperados.join(", ") + "." : "Calificaciones oficiales aplicadas.");
    }
  }
  window.addEventListener("online", function(){ setTimeout(function(){ aplicarOficialesAutomatico(true); }, 2000); });
  setInterval(function(){ aplicarOficialesAutomatico(false); }, 300000);
  function numCalif(v){
    var n = parseFloat(String(v == null ? "" : v).replace(",", "."));
    return isFinite(n) && n >= 0 ? n : 0;
  }
  // El extra puede ser positivo o negativo (puntos de más o de menos).
  function numExtra(v){
    var n = parseFloat(String(v == null ? "" : v).replace(",", "."));
    return isFinite(n) ? n : 0;
  }
  // El modelo se guarda por grupo (califDatos[grupoId]._modelo). Si no se ha elegido,
  // los grupos de 10° (nombre que empieza con "10") usan el modelo anterior; el resto, el nuevo.
  function modeloCalifId(g){
    var guardado = califDatos[g.id] && califDatos[g.id]._modelo;
    if(guardado && CALIF_MODELOS[guardado]) return guardado;
    return /^\s*10(?!\d)/.test(g.nombre) ? "anterior" : "nuevo";
  }
  // PRISMAL MESH (26/nov/2026): máximo de faltas permitidas por grupo (califDatos[grupoId]._maxFaltas). Se cuenta POR UNIDAD:
  // si un alumno tiene más faltas que ese máximo en la unidad, queda reprobado aunque su calificación sea aprobatoria.
  // null = sin límite. La falta cuenta como en el historial: injustificadas + 1 por cada 3 retardos (las justificadas no suman).
  function maxFaltasGrupo(g){
    var v = califDatos[g.id] && califDatos[g.id]._maxFaltas;
    if(v == null || String(v).trim() === "") return null;
    var n = parseInt(v, 10);
    return isFinite(n) && n >= 0 ? n : null;
  }
  // PRISMAL MESH (21/dic/2026): SELLOS POR CLASE Y ESTACIONES (PLC, Mecatrónica, desde ene/2027). Por grupo, en Pasar lista
  // se registra el entregable de cada clase: ✓ cumple, ✗ no cumple o … pendiente, con una nota breve. La cuenta de ✓ de cada
  // unidad llena «Trabajos en clase» (escala: ✓ de N clases con sellos); lo que el profesor escriba a mano se respeta.
  // Se guarda en califDatos[grupo]._sellos[fecha][alumno] = {e: "C"|"N"|"P", n: nota} y las estaciones (1-5) en
  // califDatos[grupo]._estaciones[alumno]; viajan con la sincronización Windows <-> APK como el resto de calificaciones.
  // Encendido por grupo (_sellosClase); si no se ha elegido, solo los grupos de «Controladores Lógicos…» lo traen encendido,
  // así Inglés y Ética no cambian.
  var SELLO_TXT = {C: "✓", N: "✗", P: "…"};
  var SELLO_NOMBRE = {C: "cumple", N: "no cumple", P: "pendiente"};
  function sellosActivos(g){
    var cd = g && califDatos[g.id];
    if(cd && typeof cd._sellosClase === "boolean") return cd._sellosClase;
    return !!g && /controladores/.test(claveTexto(g.materia || ""));
  }
  function sellosDelGrupo(g, crear){
    if(!califDatos[g.id]){ if(!crear) return {}; califDatos[g.id] = {}; }
    if(!califDatos[g.id]._sellos){ if(!crear) return {}; califDatos[g.id]._sellos = {}; }
    return califDatos[g.id]._sellos;
  }
  function estacionesDelGrupo(g, crear){
    if(!califDatos[g.id]){ if(!crear) return {}; califDatos[g.id] = {}; }
    if(!califDatos[g.id]._estaciones){ if(!crear) return {}; califDatos[g.id]._estaciones = {}; }
    return califDatos[g.id]._estaciones;
  }
  // Fechas con al menos un ✓ o ✗ (una clase «con sello»), en orden; opcionalmente dentro de un periodo.
  function fechasConSellos(g, desde, hasta){
    var s = sellosDelGrupo(g, false);
    return Object.keys(s).filter(function(f){
      if((desde && f < desde) || (hasta && f > hasta)) return false;
      var dia = s[f] || {};
      return Object.keys(dia).some(function(id){ var x = dia[id]; return x && (x.e === "C" || x.e === "N"); });
    }).sort();
  }
  // Llena «Trabajos en clase» de una unidad con la cuenta de ✓. Devuelve true si cambió algo.
  function aplicarSellosAuto(g, unidad){
    if(!sellosActivos(g) || !unidad || !unidad.desde || !unidad.hasta) return false;
    var fechas = fechasConSellos(g, unidad.desde, unidad.hasta);
    if(!fechas.length) return false;
    var s = sellosDelGrupo(g, false), datos = califBucket(g.id, unidad.id), cambio = false;
    var ct = datos.cols.trab;
    if(!ct || ct.autoSellos || (!ct.modo && (ct.max == null || String(ct.max) === ""))){
      var nuevo = {modo: "escala", max: String(fechas.length), autoSellos: true};
      if(!ct || ct.modo !== nuevo.modo || String(ct.max) !== nuevo.max || !ct.autoSellos){ datos.cols.trab = nuevo; cambio = true; }
    }
    if(!datos.autoTrab) datos.autoTrab = {};
    g.estudiantes.forEach(function(e){
      var n = 0;
      fechas.forEach(function(f){ var x = (s[f] || {})[e.id]; if(x && x.e === "C") n++; });
      var txt = String(n);
      var d = datos.alumnos[e.id] || (datos.alumnos[e.id] = {});
      var act = d.trab, vacio = act == null || String(act).trim() === "";
      if(vacio || String(act) === datos.autoTrab[e.id]){
        if(String(act) !== txt){ d.trab = txt; cambio = true; }
        if(datos.autoTrab[e.id] !== txt){ datos.autoTrab[e.id] = txt; cambio = true; }
      }
    });
    return cambio;
  }
  function aplicarSellosAutoGrupo(g){
    var cambio = false;
    unidadesDelGrupo(g).forEach(function(u){ if(aplicarSellosAuto(g, u)) cambio = true; });
    return cambio;
  }
  // Para la pestaña Exámenes (supabase-examenes.js): las clases con sellos de un grupo y quiénes tienen ✓ en una de ellas.
  window.FullStatusSellos = {
    clases: function(nombreGrupo){
      var k = claveIdentidad(nombreGrupo || "");
      var g = state.grupos.find(function(x){ return claveIdentidad(x.grupoBase || x.nombre) === k || claveIdentidad(x.nombre) === k; });
      if(!g || !sellosActivos(g)) return [];
      return fechasConSellos(g).map(function(f, i){ return {n: i + 1, fecha: f}; });
    },
    cumplen: function(nombreGrupo, fecha){
      var k = claveIdentidad(nombreGrupo || "");
      var g = state.grupos.find(function(x){ return claveIdentidad(x.grupoBase || x.nombre) === k || claveIdentidad(x.nombre) === k; });
      if(!g) return [];
      var dia = sellosDelGrupo(g, false)[fecha] || {};
      return g.estudiantes.filter(function(e){ return dia[e.id] && dia[e.id].e === "C"; }).map(function(e){ return e.nombre; });
    }
  };
  // «Aplicar desde la unidad N»: en un cuatrimestre normal el límite rige desde la unidad 1 (valor por omisión);
  // si el grupo ya va en la última unidad, se puede poner N = última y las anteriores no se marcan por faltas.
  function faltasDesdeUnidad(g){
    var n = parseInt(califDatos[g.id] && califDatos[g.id]._faltasDesde, 10);
    return isFinite(n) && n > 1 ? n : 1;
  }
  function numeroUnidadCalif(g, u){
    var m = /unidad\s*(\d+)/i.exec(String(u && u.nombre || ""));
    if(m) return parseInt(m[1], 10);
    var i = unidadesDelGrupo(g).indexOf(u);
    return i >= 0 ? i + 1 : 1;
  }
  // Solo se muestran unidades: si no hay una elegida, se usa la que contiene el día de hoy o la primera.
  function unidadCalifActual(g){
    var unidades = unidadesDelGrupo(g);
    if(!unidades.length){ calUnidad = ""; return null; }
    var actual = unidades.find(function(u){ return u.id === calUnidad; });
    if(!actual){
      var hoy = todayISO();
      actual = unidades.find(function(u){ return hoy >= u.desde && hoy <= u.hasta; }) || unidades[0];
      calUnidad = actual.id;
    }
    return actual;
  }
  function califBucket(grupoId, unidadId){
    if(!califDatos[grupoId]) califDatos[grupoId] = {};
    var b = califDatos[grupoId][unidadId];
    if(!b) b = califDatos[grupoId][unidadId] = {cols:{}, alumnos:{}};
    if(!b.cols) b.cols = {};
    if(!b.alumnos) b.alumnos = {};
    // Compatibilidad con la versión anterior (un solo "máx. trabajos").
    if(b.maxTrab && !b.cols.trab){ b.cols.trab = {modo:"escala", max:b.maxTrab}; }
    delete b.maxTrab;
    return b;
  }
  // PRISMAL MESH (21/dic/2026): al quitar una unidad sus calificaciones se quedaban guardadas sin unidad y la unidad nueva con
  // el mismo nombre salía vacía (7B: el 26/nov se quitó la «Unidad 2» para partirla en U2 y U3, y el 12/dic se publicó la
  // U2 sin trabajos, examen ni participación). Ahora «Quitar» marca las calificaciones con el nombre de la unidad y, al crear
  // otra unidad con ese nombre (sin calificaciones todavía), se le pasan solas.
  function recuperarCalifQuitada(g, u){
    var cd = califDatos[g.id];
    if(!cd || !u) return false;
    var destino = cd[u.id];
    if(destino && destino.alumnos && Object.keys(destino.alumnos).length) return false;
    var vivas = {};
    (g.unidades || []).forEach(function(x){ vivas[x.id] = true; });
    var clave = claveIdentidad(u.nombre), mejor = null;
    Object.keys(cd).forEach(function(k){
      var b = cd[k];
      if(k.charAt(0) === "_" || vivas[k] || !b || typeof b !== "object" || !b._quitada) return;
      if(!b.alumnos || !Object.keys(b.alumnos).length || claveIdentidad(b._quitada.nombre) !== clave) return;
      if(!mejor || String(b._quitada.en) > String(cd[mejor]._quitada.en)) mejor = k;
    });
    if(!mejor) return false;
    var mov = cd[mejor];
    delete mov._quitada;
    if(destino) Object.keys(destino).forEach(function(k){ if(!(k in mov)) mov[k] = destino[k]; });   // etapas que ya tuviera la nueva
    cd[u.id] = mov;
    delete cd[mejor];
    guardarCalificaciones();
    return true;
  }
  function configColumna(datos, campo){
    var c = datos.cols[campo] || {};
    return {modo: c.modo || (campo === "examen" ? "calificacion" : "escala"), max: c.max == null ? "" : c.max};
  }
  // La participación en escala nunca pasa de 10.
  function valorColumna(campo, modo, valor){
    var v = numCalif(valor);
    return (campo === "partic" && modo === "escala") ? Math.min(v, 10) : v;
  }
  function fraccionCalif(modo, valor, maxEscala){
    var f;
    if(modo === "porcentaje") f = valor / 100;
    else if(modo === "calificacion") f = valor / 10;
    else f = maxEscala > 0 ? valor / maxEscala : 0;
    return Math.max(0, Math.min(1, f));
  }
  function calcularCalificaciones(g, unidad){
    var datos = califBucket(g.id, unidad.id);
    var modeloId = modeloCalifId(g), modelo = CALIF_MODELOS[modeloId], puntos = modelo.puntos;
    var fechas = fechasDelGrupo(g.id).filter(function(f){ return f >= unidad.desde && f <= unidad.hasta; });
    var dias = fechas.length;
    var cfg = {}, escala = {}, cuenta = {};
    CALIF_COLUMNAS.forEach(function(col){
      var c = configColumna(datos, col.campo), masAlto = 0;
      g.estudiantes.forEach(function(e){
        masAlto = Math.max(masAlto, valorColumna(col.campo, c.modo, (datos.alumnos[e.id] || {})[col.campo]));
      });
      var manual = numCalif(c.max);
      if(col.campo === "partic") manual = Math.min(manual, 10);
      cfg[col.campo] = c;
      escala[col.campo] = {auto: masAlto, efectiva: manual > 0 ? manual : masAlto};
      cuenta[col.campo] = c.modo === "escala" ? escala[col.campo].efectiva : masAlto;
    });
    var maxFaltas = maxFaltasGrupo(g);
    var rigeFaltas = numeroUnidadCalif(g, unidad) >= faltasDesdeUnidad(g);
    var filas = g.estudiantes.map(function(e){
      var d = datos.alumnos[e.id] || {};
      var presentes = 0, retardos = 0, faltasInj = 0;
      fechas.forEach(function(f){
        var v = leerAsistenciaBucket(g.id, f)[e.id] || "";
        if(v === "P" || (v === "A" && esJustificada(g.id, f, e.id))) presentes++;
        else if(v === "R") retardos++;
        else if(v === "A") faltasInj++;
      });
      var asist = totalAsistencias(presentes, retardos);
      var faltas = faltasEquivalentes(faltasInj, retardos);
      var pts = {};
      CALIF_COLUMNAS.forEach(function(col){
        var modo = cfg[col.campo].modo;
        pts[col.campo] = fraccionCalif(modo, valorColumna(col.campo, modo, d[col.campo]), escala[col.campo].efectiva) * puntos[col.campo];
      });
      var ptsAsist = dias ? Math.min(asist / dias, 1) * puntos.asist : 0;
      var total = Math.max(0, Math.min(10, pts.trab + pts.partic + pts.examen + ptsAsist + numExtra(d.extra)));
      // Total OFICIAL (documento de la escuela): si el alumno lo trae, manda sobre lo calculado. Se fija con el botón
      // aplicarOficialesAutomatico (desde la nube) y se quita solo si el profesor escribe algo a mano en esa fila.
      var tieneOficial = !(d.oficial == null || String(d.oficial).trim() === "");
      if(tieneOficial) total = Math.max(0, Math.min(10, numCalif(d.oficial)));
      return {estudiante:e, asist:asist, faltas:faltas, excedeFaltas:(rigeFaltas && maxFaltas != null && faltas > maxFaltas), total:Math.round(total * 100) / 100, oficial:tieneOficial, pts:{asist:ptsAsist, trab:pts.trab, partic:pts.partic, examen:pts.examen}};
    });
    return {unidad:unidad, modeloId:modeloId, modelo:modelo, puntos:puntos, datos:datos, dias:dias, cfg:cfg, escala:escala, cuenta:cuenta, filas:filas, maxFaltas:maxFaltas, rigeFaltas:rigeFaltas};
  }
  // Calificación mínima para aprobar según el modelo del grupo: con menos de esto está reprobado.
  var CALIF_MINIMA = {nuevo:7, anterior:8};
  // Solo lectura: la usa supabase-calificaciones.js. Devuelve lo que espera la función RPC
  // publicar_calificaciones de Supabase: por grupo, cada alumno con sus unidades y los puntos
  // de cada componente (asistencias, actividades, participaciones, examen) más el extra.
  // "examen" va en null mientras no se capture, para que el alumno vea la unidad como incompleta.
  // Solo lectura: la usa supabase-examenes.js para la lista desplegable de materias. Devuelve los
  // nombres de materia distintos de los grupos de la escuela a la vista (sin repetir, ordenados).
  // PRISMAL MESH (25/dic/2026): para la pestaña Clases (supabase-clases.js): las materias con su programa (unidades con
  // título) y, después, las materias de los grupos que no tengan programa cargado (con sus propias unidades).
  window.FullStatusProgramasMateria = function(){
    var lista = PROGRAMAS_MATERIA.map(function(p){
      return {materia: p.materia, unidades: p.unidades.map(function(u){ return {nombre: u.nombre, titulo: u.titulo, desde: u.desde, hasta: u.hasta}; })};
    });
    var vistos = {};
    lista.forEach(function(p){ vistos[claveTexto(p.materia)] = true; });
    state.grupos.forEach(function(g){
      var m = (g.materia || "").trim(), k = claveTexto(m);
      if(!m || vistos[k] || programaDeMateria(m)) return;
      vistos[k] = true;
      lista.push({materia: m, unidades: (g.unidades || []).map(function(u, i){ return {nombre: u.nombre || ("Unidad " + (i + 1)), titulo: u.titulo || "", desde: u.desde || "", hasta: u.hasta || ""}; })});
    });
    return lista;
  };
  // PRISMAL MESH (29/dic/2026): grupos de una materia (mismo programa o mismo nombre), con el nombre que se manda a la nube,
  // para publicar la versión de una clase a los alumnos (supabase-clases.js).
  window.FullStatusGruposDeMateria = function(materia){
    var prog = programaDeMateria(materia), k = claveTexto(materia || "");
    return state.grupos.filter(function(g){
      var pg = programaDeMateria(g.materia);
      return (prog && pg === prog) || (k && claveTexto(g.materia || "") === k);
    }).map(function(g){ return {nombre: String(g.grupoBase || g.nombre || "").trim(), materia: g.materia || ""}; })
      .filter(function(g){ return g.nombre; });
  };
  // PRISMAL MESH (29/dic/2026): grupos del equipo (supabase-horario.js le manda a Gemini sus nombres; nunca alumnos).
  window.FullStatusGrupos = function(){
    return state.grupos.map(function(g){ return {id: g.id, nombre: g.nombre || "", grupoBase: g.grupoBase || "", materia: g.materia || ""}; });
  };
  window.FullStatusUI = {
    confirmar: function(mensaje, si, no, opciones){ confirmar(mensaje, si, no, opciones); },
    aviso: function(mensaje, ms){ showToast(mensaje, ms || 3200); }
  };
  window.FullStatusMateriasGrupos = function(){
    var vistos = {}, lista = [];
    state.grupos.forEach(function(g){
      var m = (g.materia || "").trim(), k = m.toLowerCase();
      if(m && !vistos[k]){ vistos[k] = true; lista.push(m); }
    });
    return lista.sort(function(x, y){ return x.localeCompare(y, "es"); });
  };
  // PRISMAL MESH (9/dic/2026): la pestaña Exámenes (supabase-examenes.js) usa esto para saber si un alumno al que se le asigna
  // un examen está en la lista local de su grupo y, si no, ofrecer agregarlo (como el botón «Agregar» de Grupos).
  window.FullStatusRoster = {
    gruposDeMateria: function(materia){
      var k = claveTexto(materia);
      if(!k) return [];
      return state.grupos.filter(function(g){ var km = claveTexto(g.materia); return km && (km === k || k.indexOf(km + " ") === 0); })
        .map(function(g){ return {id: g.id, grupo: g.grupoBase || g.nombre || "", materia: g.materia || "", nombres: (g.estudiantes || []).map(function(e){ return e.nombre; })}; });
    },
    agregar: function(grupoId, nombre){
      var g = state.grupos.find(function(x){ return x.id === grupoId; });
      var n = String(nombre || "").trim().toUpperCase();
      if(!g || !n) return false;
      if(!Array.isArray(g.estudiantes)) g.estudiantes = [];
      if(g.estudiantes.some(function(e){ return claveTexto(e.nombre) === claveTexto(n); })) return false;
      g.estudiantes.push({id: uid(), nombre: n});
      pasarIndex = null;
      saveState();
      return true;
    }
  };
  window.FullStatusCalifExport = function(){
    function r2(n){ return Math.round(n * 100) / 100; }
    function vacio(v){ return v == null || String(v).trim() === ""; }
    // Solo el grupo que está a la vista: los demás grupos no se tocan en Supabase.
    var visible = grupoActivo();
    return {grupos: (visible ? [visible] : []).map(function(g){
      var alumnos = g.estudiantes.map(function(e){ return {nombre:e.nombre, unidades:[]}; });
      unidadesDelGrupo(g).forEach(function(u){
        var r = calcularCalificaciones(g, u);
        r.filas.forEach(function(f, i){
          var d = r.datos.alumnos[f.estudiante.id] || {};
          var enEscala = function(campo){ return r.cfg[campo].modo === "escala"; };
          alumnos[i].unidades.push({
            nombre: u.nombre || "",
            faltas: r.rigeFaltas ? f.faltas : null, // sin faltas = el servidor no marca «reprobado por faltas» en esa unidad
            asistencias: r2(f.pts.asist), actividades: r2(f.pts.trab), participaciones: r2(f.pts.partic),
            examen: (vacio(d.examen) && !f.oficial) ? null : r2(f.pts.examen),
            extra: f.oficial ? r2(f.total - (f.pts.asist + f.pts.trab + f.pts.partic + f.pts.examen)) : r2(numExtra(d.extra)),
            n_actividades: enEscala("trab") ? r2(valorColumna("trab", "escala", d.trab)) : null,
            total_actividades: enEscala("trab") ? r2(r.escala.trab.efectiva) : null,
            n_participaciones: enEscala("partic") ? r2(valorColumna("partic", "escala", d.partic)) : null
          });
        });
      });
      return {id: String(g.id), nombre: g.grupoBase || g.nombre || "", materia: g.materia || "", minimo: CALIF_MINIMA[modeloCalifId(g)], max_faltas: maxFaltasGrupo(g), alumnos: alumnos};
    })};
  };
  // ---- Examen automático (ver comentario de examAuto) ----
  // Mismo criterio que el servidor (_clave_nombre): minúsculas, sin acentos ni signos.
  function claveTexto(t){
    return String(t == null ? "" : t).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, " ").replace(/\s+/g, " ").trim();
  }
  var EXAM_TIPOS = ["", "Ordinario", "Remedial", "Extraordinario", "Extraordinario 2", "Extraordinario 3"];
  // Del nombre de la materia del examen («INGLÉS VI Unidad 1», «INGLÉS VI · Remedial»…) saca la materia base,
  // la unidad (si el nombre la trae) y el tipo (1 ordinario, 2 remedial, 3 extraordinario, 4 y 5 extraordinario 2 y 3).
  function infoExamen(nombre){
    var k = claveTexto(nombre);
    var mu = k.match(/\bunidad ?(\d+)\b/);
    var rango = /\bextraordinario (3|iii|tres)\b/.test(k) ? 5 : /\bextraordinario (2|ii|dos)\b/.test(k) ? 4
              : /\bextraordinario\b/.test(k) ? 3 : /\bremedial\b/.test(k) ? 2 : 1;
    // CAMBIO (15/dic/2026): también «Extraordinario 1 / I / uno». Antes el «1» se quedaba pegado a la materia («ingles vi 1»)
    // y el examen en línea del Extraordinario 1 nunca se relacionaba con su grupo (7A Inglés VI U3: Arenas, Blanco y Daza
    // salían vacíos aunque lo presentaron).
    var base = k.replace(/\b(extraordinario( (1|2|3|i|ii|iii|uno|dos|tres))?|remedial|ordinario|unidad ?\d+|version [a-f])\b/g, " ").replace(/\s+/g, " ").trim();
    return {base: base, unidad: mu ? parseInt(mu[1], 10) : null, rango: rango};
  }
  // Número de la unidad: el del nombre («Unidad 2») o, si no lo trae, su posición en el grupo.
  function numeroUnidadCalif(g, unidad){
    var m = String(unidad.nombre || "").match(/unidad\s*(\d+)/i);
    if(m) return parseInt(m[1], 10);
    var i = unidadesDelGrupo(g).findIndex(function(u){ return u.id === unidad.id; });
    return i + 1;
  }
  async function cargarExamenesAuto(){
    if(examAuto.estado === "cargando") return;
    var api = window.FullStatusSupabase;
    examAuto.ts = Date.now();
    if(!api || !api.rest){ examAuto.estado = "error"; examAuto.msg = "Falta cargar supabase-asistencias.js."; render(); return; }
    if(!navigator.onLine){ examAuto.estado = "sinConexion"; examAuto.msg = "Sin conexión: los exámenes se consultan en línea."; render(); return; }
    examAuto.estado = "cargando";
    try{
      var materias = await api.rest("materias?select=id,nombre");
      if(materias && materias.sinSesion){
        examAuto.estado = "sinSesion"; examAuto.msg = "Inicia sesión en ☁ Alumnos (administrador) para traer las calificaciones de los exámenes.";
      } else {
        var filas = await api.rest("resultados?select=matricula,nombre,grupo,correctas,total,materia_id,creado_en&order=creado_en.desc&limit=3000");
        // Solo materia y sección de las preguntas activas (NUNCA la respuesta correcta): sirve para saber la unidad
        // de un examen cuya materia no lleva «Unidad N» en el nombre.
        var preg = [];
        try{ preg = await api.rest("preguntas?select=materia_id,seccion&activa=eq.true&limit=10000"); }catch(e2){ preg = []; }
        var nombres = {}, unidadesMateria = {};
        (Array.isArray(materias) ? materias : []).forEach(function(m){ nombres[m.id] = m.nombre; });
        (Array.isArray(preg) ? preg : []).forEach(function(q){
          var mm = String(q.seccion || "").match(/unidad\s*(\d+)/i);
          if(q.materia_id != null && mm){ (unidadesMateria[q.materia_id] = unidadesMateria[q.materia_id] || {})[parseInt(mm[1], 10)] = true; }
        });
        // Versión asignada a cada alumno (regla 6/dic/2026: una versión por alumno). La calificación que se captura es la de
        // esa versión; si el alumno no tiene asignación, se usa la mejor entre las que presentó.
        var asig = [];
        try{ asig = await api.rest("asignaciones?select=matricula,materia_id&limit=50000"); }catch(e3){ asig = []; }
        var asignados = {};
        (Array.isArray(asig) ? asig : []).forEach(function(a){ if(a.matricula) (asignados[String(a.matricula).trim()] = asignados[String(a.matricula).trim()] || {})[a.materia_id] = true; });
        examAuto.asignados = asignados;
        examAuto.filas = Array.isArray(filas) ? filas : [];
        examAuto.nombres = nombres;
        examAuto.unidadesMateria = unidadesMateria;
        examAuto.estado = "ok"; examAuto.msg = "";
      }
    }catch(err){
      examAuto.estado = "error"; examAuto.msg = "No se pudieron traer los exámenes: " + (err && err.message || err);
    }
    render();
  }
  // Consulta una vez y la repite solo si pasó la vigencia (no en cada dibujo de la pantalla).
  function asegurarExamenesAuto(){
    if(examAuto.estado === "cargando") return;
    if(examAuto.estado === "idle" || Date.now() - examAuto.ts > EXAM_AUTO_VIGENCIA_MS){
      setTimeout(cargarExamenesAuto, 0);
    }
  }
  // Rellena la columna «Exámen» de la unidad con el resultado del examen de cada alumno:
  //  - Solo cuenta el examen de la MISMA materia y unidad (la unidad sale del nombre de la materia del examen o,
  //    si no la trae, de la única «Unidad N» con preguntas activas; si hay varias no se adivina).
  //  - POR AHORA SOLO CUENTA EL EXAMEN ORDINARIO (tipo 1). Remedial y extraordinarios se ignoran hasta que se definan;
  //    para agregarlos después basta cambiar la condición «inf.rango !== 1» (el código ya sabe elegir el de mayor tipo).
  //  - Si hubiera varios del mismo tipo se usa el más reciente.
  //  - Nunca pisa lo que el profesor escribió a mano: solo llena celdas vacías o que ya eran automáticas.
  // etapaId vacío = examen ORDINARIO (columna «Exámen»). Con etapaId ("remedial", "ext1"...) se rellena la lista de esa
  // etapa con el examen en línea que le corresponde (6/dic/2026: antes solo se llenaba el ordinario y el remedial había
  // que capturarlo a mano aunque el alumno lo hubiera contestado en la app).
  function aplicarExamenesAuto(g, unidad, etapaId, permitidos){
    var res = {estado: examAuto.estado, rellenadas: 0, sinResultado: 0, manuales: 0, sinMateria: false, info: {}};
    if(examAuto.estado !== "ok") return res;
    var iEt = etapaId ? ETAPAS_CALIF.findIndex(function(x){ return x.id === etapaId; }) : -1;
    if(etapaId && iEt < 0) return res;
    var rangoPedido = etapaId ? iEt + 2 : 1;
    var materiaBase = claveTexto(g.materia);
    if(!materiaBase){ res.sinMateria = true; return res; }
    var numU = numeroUnidadCalif(g, unidad);
    var datos = califBucket(g.id, unidad.id);
    if(!datos.autoExamen) datos.autoExamen = {};
    var cambio = false;

    var candidatos = [];
    examAuto.filas.forEach(function(f){
      var nom = examAuto.nombres[f.materia_id];
      if(!nom || !(f.total > 0)) return;
      var inf = infoExamen(nom);
      if(inf.base !== materiaBase) return;
      if(inf.rango !== rangoPedido) return;
      var un = inf.unidad;
      if(un == null){
        var us = Object.keys(examAuto.unidadesMateria[f.materia_id] || {});
        if(us.length === 1) un = parseInt(us[0], 10);
      }
      if(un !== numU) return;
      candidatos.push({f: f, rango: inf.rango, nombre: nom});
    });

    var cacheM = matPorGrupo[g.id];
    var matOk = !!(cacheM && cacheM.estado === "ok");
    var grupoClave = claveTexto(g.grupoBase || g.nombre).replace(/ /g, "");
    res.matriculas = cacheM ? cacheM.estado : "idle";
    res.matMsg = cacheM && cacheM.msg || "";
    res.sinRelacionar = []; res.manualesDif = [];
    candidatos.forEach(function(c){
      c.k = claveTexto(c.f.nombre);
      c.m = c.f.matricula == null ? "" : String(c.f.matricula).trim();
      c.gk = claveTexto(c.f.grupo).replace(/ /g, "");
    });
    // matrícula -> alumno de ESTE grupo (la que ya resolvió el servidor por nombre exacto).
    var matDe = {}, dueno = {};
    g.estudiantes.forEach(function(e){
      var fm = matOk ? cacheM.filas[e.id] : null;
      if(fm && fm.estado === "ok" && fm.matricula){ matDe[e.id] = String(fm.matricula); dueno[String(fm.matricula)] = e.id; }
    });
    // Un examen con la matrícula de OTRO alumno del grupo nunca se le asigna a este por nombre.
    function esDeOtro(c, e){ return !!(c.m && dueno[c.m] && dueno[c.m] !== e.id); }
    // Distancia de edición (para tolerar errores de dedo al escribir el nombre: Juarez/Juares, Martinez/Matinez).
    function distancia(a, b){
      if(a === b) return 0;
      if(Math.abs(a.length - b.length) > 3) return 99;
      var prev = [], cur = [], i, j;
      for(j = 0; j <= b.length; j++) prev[j] = j;
      for(i = 1; i <= a.length; i++){
        cur = [i];
        for(j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j-1] + 1, prev[j-1] + (a.charAt(i-1) === b.charAt(j-1) ? 0 : 1));
        prev = cur;
      }
      return prev[b.length];
    }
    var usados = [], porAlumno = {};
    // Pasada A: 1) matrícula resuelta, 2) matrícula sugerida por el servidor, 3) nombre exacto.
    g.estudiantes.forEach(function(e){
      var fm = matOk ? cacheM.filas[e.id] : null;
      var mat = matDe[e.id] || "";
      var sug = fm && fm.estado === "posible" && fm.matricula ? String(fm.matricula) : "";
      var nk = claveTexto(e.nombre), lista = [];
      if(mat) lista = candidatos.filter(function(c){ return c.m === mat; });
      else if(sug) lista = candidatos.filter(function(c){ return c.m === sug && !esDeOtro(c, e); });
      if(!lista.length) lista = candidatos.filter(function(c){ return c.k === nk && !esDeOtro(c, e); });
      if(lista.length){ porAlumno[e.id] = lista; lista.forEach(function(c){ if(usados.indexOf(c) < 0) usados.push(c); }); }
    });
    // Pasada B: alumnos sin nada todavía y sin matrícula resuelta -> nombre casi igual (distancia <= 2), único y del mismo grupo.
    var propuestas = [];
    g.estudiantes.forEach(function(e){
      if(porAlumno[e.id] || matDe[e.id]) return;
      var nk = claveTexto(e.nombre); if(nk.length < 8) return;
      var mejores = [];
      candidatos.forEach(function(c){
        if(usados.indexOf(c) >= 0 || esDeOtro(c, e) || (c.gk && c.gk !== grupoClave)) return;
        var d = distancia(c.k, nk);
        if(d <= 2) mejores.push({c: c, d: d});
      });
      if(!mejores.length) return;
      mejores.sort(function(x, y){ return x.d - y.d; });
      // Todos los intentos del mismo alumno (misma matrícula) cuentan como uno; si hay dos personas distintas igual de cerca, no se adivina.
      var m0 = mejores[0].c.m, otra = mejores.some(function(x){ return x.d === mejores[0].d && x.c.m !== m0; });
      if(!otra) propuestas.push({e: e, lista: mejores.filter(function(x){ return x.c.m === m0; }).map(function(x){ return x.c; })});
    });
    propuestas.forEach(function(pr){
      var choque = propuestas.some(function(o){ return o !== pr && o.lista[0].m === pr.lista[0].m; });
      if(choque) return;
      porAlumno[pr.e.id] = pr.lista; pr.lista.forEach(function(c){ if(usados.indexOf(c) < 0) usados.push(c); });
    });

    g.estudiantes.forEach(function(e){
      if(permitidos && !permitidos[e.id]) return;
      var lista = porAlumno[e.id];
      if(!lista || !lista.length){ res.sinResultado++; return; }
      // Si el alumno tiene asignada una versión de este examen, solo cuenta el resultado de esa versión.
      var asigAl = (examAuto.asignados || {})[String(lista[0].m || matDe[e.id] || "").trim()];
      if(asigAl){
        var deSuVersion = lista.filter(function(c){ return asigAl[c.f.materia_id]; });
        if(deSuVersion.length) lista = deSuVersion;
      }
      var mejor = null;
      lista.forEach(function(c){
        // CAMBIO (9/dic/2026, regla del profesor): con varias versiones del mismo examen cuenta la versión ASIGNADA (filtro de
        // arriba) y, si no hay asignación que decida, el ÚLTIMO resultado (no el mejor). Al mover a un alumno de versión, la
        // pestaña Exámenes borra el resultado anterior, así que normalmente solo queda uno.
        if(!mejor || c.rango > mejor.rango || (c.rango === mejor.rango && String(c.f.creado_en) > String(mejor.f.creado_en))) mejor = c;
      });

      var frac0 = mejor.f.correctas / mejor.f.total;
      if(etapaId){
        // La etapa se captura siempre en 0-10 (el tope de 8 se aplica al publicar).
        var txtEt = String(redondear1(frac0 * 10));   // un decimal (9/dic/2026)
        if(!datos.etapas) datos.etapas = {};
        if(!datos.etapas[etapaId]) datos.etapas[etapaId] = {};
        if(!datos.autoEtapa) datos.autoEtapa = {};
        if(!datos.autoEtapa[etapaId]) datos.autoEtapa[etapaId] = {};
        var actEt = datos.etapas[etapaId][e.id];
        var vacioEt = actEt == null || String(actEt).trim() === "";
        // CAMBIO (15/dic/2026): un 0 en la etapa es el «No presentó» que se registra al cerrar el horario (llega de la nube);
        // si el alumno después sí presentó (examen con aciertos), manda el examen. Caso: Amador Luna Damián, 7A U3 Ext 2 (40/40).
        var ceroPrevio = !vacioEt && numCalif(actEt) === 0 && frac0 > 0;
        if(vacioEt || ceroPrevio || String(actEt) === datos.autoEtapa[etapaId][e.id]){
          if(String(actEt) !== txtEt){ datos.etapas[etapaId][e.id] = txtEt; cambio = true; }
          if(datos.autoEtapa[etapaId][e.id] !== txtEt){ datos.autoEtapa[etapaId][e.id] = txtEt; cambio = true; }
          res.rellenadas++;
          res.info[e.id] = {correctas: mejor.f.correctas, total: mejor.f.total, nombre: mejor.nombre, tipo: EXAM_TIPOS[mejor.rango] || ""};
        } else {
          res.manuales++;
          if(numCalif(actEt) !== numCalif(txtEt)) res.manualesDif.push({nombre: e.nombre, actual: String(actEt), examen: txtEt});
        }
        return;
      }
      var cfg = configColumna(datos, "examen");
      var frac = mejor.f.correctas / mejor.f.total, valor;
      if(cfg.modo === "porcentaje") valor = frac * 100;
      else if(cfg.modo === "escala"){
        var mx = numCalif(cfg.max);
        if(!(mx > 0)){   // escala sin máximo: el máximo automático sería el mejor alumno; se fija en 10 para que el valor sea real
          if(!datos.cols.examen) datos.cols.examen = {};
          datos.cols.examen.max = "10"; mx = 10; cambio = true;
        }
        valor = frac * mx;
      } else valor = frac * 10;
      var txt = String(redondear1(valor));   // un decimal (9/dic/2026)

      var actual = (datos.alumnos[e.id] || {}).examen;
      var vacio = actual == null || String(actual).trim() === "";
      if(vacio || String(actual) === datos.autoExamen[e.id]){
        if(String(actual) !== txt){
          if(!datos.alumnos[e.id]) datos.alumnos[e.id] = {};
          datos.alumnos[e.id].examen = txt; cambio = true;
        }
        if(datos.autoExamen[e.id] !== txt){ datos.autoExamen[e.id] = txt; cambio = true; }
        res.rellenadas++;
        res.info[e.id] = {correctas: mejor.f.correctas, total: mejor.f.total, nombre: mejor.nombre, tipo: EXAM_TIPOS[mejor.rango] || ""};
      } else {
        res.manuales++;
        if(numCalif(actual) !== numCalif(txt)) res.manualesDif.push({nombre: e.nombre, actual: String(actual), examen: txt});
      }
    });
    // Exámenes terminados de ESTE grupo que no se pudieron relacionar con ningún alumno de la lista (no se calla el hueco).
    if(!cacheM || cacheM.estado !== "cargando"){
      var vistos = {};
      candidatos.forEach(function(c){
        if(usados.indexOf(c) >= 0 || (c.gk && c.gk !== grupoClave)) return;
        var id = c.m || c.k; if(vistos[id]) return; vistos[id] = true;
        res.sinRelacionar.push({nombre: c.f.nombre, matricula: c.m, correctas: c.f.correctas, total: c.f.total});
      });
    }
    if(cambio) guardarCalificaciones();
    return res;
  }
  function textoExamenesAuto(r, puntos){
    if(r.estado === "ok"){
      if(r.sinMateria) return "Este grupo no tiene materia, así que no se pueden relacionar los exámenes.";
      var t = "Examen automático: " + r.rellenadas + " calificación(es) tomada(s) del examen ordinario (valen " + puntos + " pts)";
      t += " · " + r.sinResultado + " sin examen de esta unidad";
      if(r.manuales) t += " · " + r.manuales + " capturada(s) a mano (no se tocan)";
      t += ".";
      if(r.matriculas && r.matriculas !== "ok" && r.matriculas !== "cargando" && r.matriculas !== "idle")
        t += " ⚠ No se pudieron leer las matrículas (" + (r.matMsg || r.matriculas) + "): se relaciona solo por nombre.";
      if(r.sinRelacionar && r.sinRelacionar.length){
        t += " ⚠ " + r.sinRelacionar.length + " examen(es) terminado(s) sin relacionar con ningún alumno de la lista: "
          + r.sinRelacionar.map(function(x){ return (x.nombre || "Sin nombre") + (x.matricula ? " (" + x.matricula + ")" : "") + " " + x.correctas + "/" + x.total; }).join("; ")
          + ". Revisa que su nombre o matrícula coincida con la lista.";
      }
      if(r.manualesDif && r.manualesDif.length){
        t += " ⚠ Capturada(s) a mano distinta(s) del examen: "
          + r.manualesDif.map(function(x){ return x.nombre + " (tiene " + x.actual + ", el examen da " + x.examen + ")"; }).join("; ") + ".";
      }
      return t;
    }
    if(r.estado === "idle" || r.estado === "cargando") return "Consultando los exámenes de los alumnos…";
    return examAuto.msg || "No se pudieron consultar los exámenes.";
  }

  // PRISMAL MESH (9/dic/2026): las calificaciones se muestran con UN decimal. Internamente se sigue calculando con
  // precisión completa; solo cambia cómo se ve (tabla, listas de etapas, PDF y «Copiar para pegar en Excel»).
  function redondear1(n){ return Math.round((Number(n) + 1e-9) * 10) / 10; }
  function fmt1(n){ var x = Number(n); return isFinite(x) ? redondear1(x).toFixed(1) : ""; }
  // Para valores capturados (examen, trabajos, participación, extra): si traen más de un decimal se muestran con uno;
  // los enteros (p. ej. 13 trabajos) y el texto se dejan como están.
  function fmtValor1(v){
    if(v == null) return "";
    var t = String(v).trim(); if(t === "") return "";
    var x = Number(t.replace(",", "."));
    if(!isFinite(x) || /^-?\d+(\.\d)?$/.test(t.replace(",", "."))) return t;
    return String(redondear1(x));
  }
  // Regla de redondeo para CAPTURAR (indicada por el profesor el 9/dic/2026): sobre el total con un decimal, si es menor a 7
  // se redondea hacia abajo; a partir de 7, .5 o más sube y menos de .5 baja. Ej.: 6.9 → 6 · 7.4 → 7 · 7.5 → 8 · 9.5 → 10.
  function califParaCapturar(total){
    var t = redondear1(total);
    return t < 7 ? Math.floor(t) : Math.floor(t + 0.5 + 1e-9);
  }
  function htmlCeldaFaltas(f, max){
    return '<b'+(f.excedeFaltas ? ' style="color:var(--falta)"' : '')+'>'+f.faltas+'</b>'+(max != null ? ' / '+max : '');
  }
  function htmlCeldaTotal(f){
    return '<b>'+fmt1(f.total)+'</b>'+(f.oficial ? '<sup>●</sup>' : '')
      + (f.excedeFaltas ? '<div style="color:var(--falta);font-size:.66rem;font-weight:700;line-height:1.1;">Reprobado por faltas</div>' : '');
  }
  function refrescarTotalesCalif(){
    var g = grupoActivo(); if(!g) return;
    var u = unidadCalifActual(g); if(!u) return;
    var r = calcularCalificaciones(g, u);
    r.filas.forEach(function(f){
      var celda = document.querySelector('[data-calif-total="' + f.estudiante.id + '"]');
      if(celda){ celda.innerHTML = htmlCeldaTotal(f); if(f.oficial) celda.title = "Total oficial de la escuela"; else celda.removeAttribute("title"); }
      var celdaF = document.querySelector('[data-calif-faltas="' + f.estudiante.id + '"]');
      if(celdaF) celdaF.innerHTML = htmlCeldaFaltas(f, r.maxFaltas);
    });
    var resumen = {califResAsist:r.dias, califResPartic:r.cuenta.partic, califResTrab:r.cuenta.trab};
    Object.keys(resumen).forEach(function(id){
      var el = document.getElementById(id);
      if(el) el.textContent = resumen[id];
    });
    CALIF_COLUMNAS.forEach(function(col){
      var inp = document.querySelector('[data-calif-max="' + col.campo + '"]');
      if(inp) inp.placeholder = "Auto (" + r.escala[col.campo].auto + ")";
    });
  }
  // Una línea con el modo de captura vigente de cada columna, para verlo sin desplegar el cuadro.
  function resumenModosCalif(r){
    return CALIF_COLUMNAS.map(function(col){
      var c = r.cfg[col.campo];
      var t = c.modo === "porcentaje" ? "% (0-100)" : (c.modo === "calificacion" ? "0-10"
            : "escala (máx. " + (String(c.max == null ? "" : c.max).trim() ? String(c.max).trim() : "automático") + ")");
      return col.titulo + ": " + t;
    }).join(" · ");
  }
  // ---- Pegar participaciones desde Excel ----
  // Cada línea: nombre + número de participaciones (separados por tabulador, coma o punto y coma; sirve pegar celdas de
  // Excel o un CSV con más columnas: el nombre es el campo con más letras y el número, el último). Se asigna por nombre a los
  // alumnos del grupo a la vista y se escribe en la columna «Partic.» de la unidad a la vista.
  function distanciaEdicion(a, b){
    if(a === b) return 0;
    if(Math.abs(a.length - b.length) > 3) return 99;
    var prev = [], cur, i, j;
    for(j = 0; j <= b.length; j++) prev[j] = j;
    for(i = 1; i <= a.length; i++){
      cur = [i];
      for(j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j-1] + 1, prev[j-1] + (a.charAt(i-1) === b.charAt(j-1) ? 0 : 1));
      prev = cur;
    }
    return prev[b.length];
  }
  // Mismo alumno aunque cambie el orden de las palabras, falte alguna (≥3 palabras) o haya un error de dedo (distancia ≤ 2).
  // Solo devuelve un alumno si es único; ante la duda devuelve null.
  function emparejarNombreEstudiante(g, nombre){
    var k = claveTexto(nombre); if(!k) return null;
    var pal = k.split(" ").sort(), kord = pal.join(" ");
    var lista = g.estudiantes.map(function(e){
      var ke = claveTexto(e.nombre), pe = ke.split(" ").sort();
      return {e: e, k: ke, pal: pe, kord: pe.join(" ")};
    });
    var r = lista.filter(function(x){ return x.k === k; });
    if(r.length === 1) return r[0].e;
    r = lista.filter(function(x){ return x.kord === kord; });
    if(r.length === 1) return r[0].e;
    r = lista.filter(function(x){
      var cont = function(grande, chico){ return chico.length >= 3 && chico.every(function(w){ return grande.indexOf(w) >= 0; }); };
      return cont(x.pal, pal) || cont(pal, x.pal);
    });
    if(r.length === 1) return r[0].e;
    if(k.length >= 8){
      r = lista.filter(function(x){ return distanciaEdicion(x.kord, kord) <= 2; });
      if(r.length === 1) return r[0].e;
    }
    return null;
  }
  function planPegarPartic(g, texto){
    var plan = {asig: [], sinAlumno: [], invalidas: [], repetidos: []}, usados = {};
    String(texto || "").split(/\r?\n/).forEach(function(linea){
      var l = linea.trim(); if(!l) return;
      var campos = l.split(/\t|;|,/).map(function(x){ return x.trim(); }).filter(function(x){ return x !== ""; });
      var letras = function(t){ return (t.match(/[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]/g) || []).length; };
      if(campos.length < 2){ plan.invalidas.push(l); return; }
      var ultimo = campos[campos.length - 1];
      if(!/^\d+([.,]\d+)?$/.test(ultimo)){ if(!/partic/i.test(l)) plan.invalidas.push(l); return; }   // el encabezado se ignora
      var nombre = campos.slice(0, -1).sort(function(a, b){ return letras(b) - letras(a); })[0];
      var e = emparejarNombreEstudiante(g, nombre);
      if(!e){ plan.sinAlumno.push(nombre); return; }
      if(usados[e.id]){ plan.repetidos.push(nombre); return; }
      usados[e.id] = true;
      plan.asig.push({e: e, nombre: nombre, valor: parseFloat(ultimo.replace(",", "."))});
    });
    return plan;
  }
  // ---- Etapas de regularización: Remedial → Extraordinario 1 → 2 → 3 ----
  // Reprobado en el ordinario = ya tiene examen capturado y su total queda por debajo del mínimo del modelo (CALIF_MINIMA).
  // Cada etapa solo aparece si hay alumnos que la necesitan: la lista de Remedial son los reprobados del ordinario;
  // la de Extraordinario 1, los que siguen por debajo del mínimo en el Remedial (con calificación ya capturada); y así hasta el 3.
  // Las calificaciones de cada etapa se guardan en la unidad (datos.etapas[etapa][alumno]) y por ahora NO se publican.
  // PRISMAL MESH (26/nov/2026): calificación máxima del remedial y de los extraordinarios. Refleja config.tope_regularizacion de Supabase
  // (el servidor es quien la aplica al publicar; esta constante solo la muestra en pantalla).
  var TOPE_REGULARIZACION = 8;
  var ETAPAS_CALIF = [
    {id:"remedial", nombre:"Remedial"}, {id:"ext1", nombre:"Extraordinario 1"},
    {id:"ext2", nombre:"Extraordinario 2"}, {id:"ext3", nombre:"Extraordinario 3"}
  ];
  function calificacionEtapa(datos, etapaId, estId){
    var v = datos.etapas && datos.etapas[etapaId] ? datos.etapas[etapaId][estId] : null;
    if(v == null || String(v).trim() === "") return null;
    return Math.min(10, numCalif(v));
  }
  // ¿Tiene el alumno algo en una etapa POSTERIOR a la de índice idx? (calificación capturada o examen en línea de esa etapa)
  // Sirve para quien no presentó una etapa: si ya le tocó la siguiente, esa etapa cuenta como «No presentó» (0).
  function siguioEnEtapaPosterior(r, estId, idx, conExamen){
    for(var j = idx + 1; j < ETAPAS_CALIF.length; j++){
      var id = ETAPAS_CALIF[j].id;
      if(calificacionEtapa(r.datos, id, estId) != null) return true;
      if(conExamen && conExamen[id] && conExamen[id][estId]) return true;
    }
    return false;
  }
  // Alumnos de este grupo con examen en línea de cada etapa de la unidad (sin cambiar nada): {ext1: {estId: true}, ...}.
  // Relaciona por matrícula (la que ya resolvió el servidor) o por nombre exacto, igual que el relleno automático.
  function alumnosConExamenPorEtapa(g, unidad){
    var res = {};
    if(examAuto.estado !== "ok") return res;
    var materiaBase = claveTexto(g.materia);
    if(!materiaBase) return res;
    var numU = numeroUnidadCalif(g, unidad);
    var cacheM = matPorGrupo[g.id], porMat = {}, porNom = {};
    g.estudiantes.forEach(function(e){
      var fm = cacheM && cacheM.estado === "ok" ? cacheM.filas[e.id] : null;
      if(fm && fm.estado === "ok" && fm.matricula) porMat[String(fm.matricula).trim()] = e.id;
      porNom[claveTexto(e.nombre)] = e.id;
    });
    examAuto.filas.forEach(function(f){
      var nom = examAuto.nombres[f.materia_id];
      if(!nom) return;
      var inf = infoExamen(nom);
      if(inf.base !== materiaBase || inf.unidad !== numU || inf.rango < 2) return;
      var et = ETAPAS_CALIF[inf.rango - 2];
      if(!et) return;
      var estId = porMat[String(f.matricula == null ? "" : f.matricula).trim()] || porNom[claveTexto(f.nombre)];
      if(estId) (res[et.id] = res[et.id] || {})[estId] = true;
    });
    return res;
  }
  function listasEtapasCalif(r, conExamen){
    var min = CALIF_MINIMA[r.modeloId];
    var actual = r.filas.filter(function(f){
      var d = r.datos.alumnos[f.estudiante.id] || {};
      // CAMBIO (20/nov/2026): una calificación OFICIAL de la escuela (●) cuenta como ordinario ya cerrado aunque no haya examen
      // capturado en la app; antes esos alumnos reprobados (p. ej. con 6) nunca entraban a la lista de Remedial.
      // CAMBIO (10/dic/2026): quien ya tiene calificación de Remedial (examen en línea o publicada en Supabase) también entra a la
      // lista aunque su examen ordinario esté vacío; antes no aparecía (caso Rojas Durán, 10A Inglés IX U2: remedial 39/40).
      var ordinarioCerrado = f.oficial || !(d.examen == null || String(d.examen).trim() === "") || calificacionEtapa(r.datos, "remedial", f.estudiante.id) != null;
      return ordinarioCerrado && (f.total < min || f.excedeFaltas);
    }).map(function(f){ return {est: f.estudiante, previa: f.total, porFaltas: !!f.excedeFaltas && f.total >= min}; });
    var listas = {}, disponibles = [];
    ETAPAS_CALIF.forEach(function(et, idx){
      if(!actual.length) return;
      listas[et.id] = actual; disponibles.push(et.id);
      // Pasa a la siguiente etapa quien sigue reprobado en esta. CAMBIO (15/dic/2026): también quien NO la presentó
      // (sin calificación) pero ya tiene la siguiente (capturada o examen en línea): cuenta como «No presentó» (0).
      // Antes se quedaba atorado y la siguiente etapa nunca aparecía (7A Inglés VI U3: Extraordinario 2).
      actual = actual.filter(function(x){
        var n = calificacionEtapa(r.datos, et.id, x.est.id);
        return n != null ? n < min : siguioEnEtapaPosterior(r, x.est.id, idx, conExamen);
      }).map(function(x){
        var n = calificacionEtapa(r.datos, et.id, x.est.id);
        return {est: x.est, previa: n != null ? n : 0, noPresento: n == null};
      });
    });
    return {listas: listas, disponibles: disponibles};
  }
  // Carga para el servidor (RPC publicar_etapas): una etapa de una unidad, con la calificación (o vacío) de cada alumno de su lista.
  // CAMBIO (15/dic/2026, «¿Por qué no se publicaron solos?»): solo se mandan las celdas con calificación. Una celda vacía ya no
  // borra lo publicado: el examen en línea se publica solo en Supabase al terminarlo y el «No presentó» (0) al cerrar el
  // horario, y una celda vacía en este equipo (exámenes sin cargar, nombre que no se relacionó) no debe quitarlo.
  // soloIds (opcional): solo esos alumnos (publicación automática de lo que se acaba de escribir).
  function armarPayloadEtapa(g, unidad, r, et, etapaId, soloIds){
    var lista = et.listas[etapaId] || [];
    var mapa = (r.datos.etapas && r.datos.etapas[etapaId]) || {};
    var alumnos = [];
    lista.forEach(function(x){
      if(soloIds && !soloIds[x.est.id]) return;
      var raw = mapa[x.est.id];
      if(raw == null || String(raw).trim() === "" || !isFinite(numCalif(raw))) return;
      alumnos.push({nombre: x.est.nombre, calificacion: String(Math.min(10, numCalif(raw)))});
    });
    return {grupos: [{
      id: String(g.id), nombre: g.grupoBase || g.nombre || "", materia: g.materia || "", minimo: CALIF_MINIMA[r.modeloId],
      etapas: [{unidad: unidad.nombre, etapa: etapaId, alumnos: alumnos}]
    }]};
  }
  // Publicación automática de lo que se escribe a mano en Remedial/Extraordinarios (examen en papel, corrección del profesor):
  // 5 s después de dejar de escribir, sin tener que apretar «Publicar». Solo los alumnos cuya celda cambió.
  var etapaAutoPend = {}, etapaAutoTimer = null, etapaAutoMsg = "";
  function programarEtapaAuto(gid, uid, etapaId, estId){
    var k = gid + "|" + uid + "|" + etapaId;
    (etapaAutoPend[k] = etapaAutoPend[k] || {gid: gid, uid: uid, etapa: etapaId, ids: {}}).ids[estId] = true;
    clearTimeout(etapaAutoTimer);
    etapaAutoTimer = setTimeout(publicarEtapaAuto, 5000);
  }
  async function publicarEtapaAuto(){
    var api = window.FullStatusSupabase;
    if(!api || !api.rpc || !navigator.onLine) return;   // queda pendiente: se reintenta en el siguiente cambio o al volver la conexión
    var pend = etapaAutoPend; etapaAutoPend = {};
    var total = 0, errores = 0;
    for(var k in pend){
      var p = pend[k];
      var g = state.grupos.find(function(x){ return x.id === p.gid; });
      var u = g && unidadesDelGrupo(g).find(function(x){ return x.id === p.uid; });
      if(!g || !u) continue;
      try{
        var r = calcularCalificaciones(g, u), et = listasEtapasCalif(r, alumnosConExamenPorEtapa(g, u));
        var payload = armarPayloadEtapa(g, u, r, et, p.etapa, p.ids);
        if(!payload.grupos[0].etapas[0].alumnos.length) continue;
        var res = await api.rpc("publicar_etapas", {p_payload: payload});
        if(res && res.sinSesion){ etapaAutoPend[k] = p; continue; }
        total += (res && res.registros) || 0;
      }catch(e){ errores++; etapaAutoPend[k] = p; console.warn("[etapas] No se pudo publicar solo:", e && e.message || e); }
    }
    var hora = new Date().toLocaleTimeString("es-MX", {hour: "2-digit", minute: "2-digit"});
    etapaAutoMsg = errores ? "No se pudo publicar lo último (se reintenta en el siguiente cambio)." : (total ? "Publicado solo (" + hora + ")." : etapaAutoMsg);
    var el = document.getElementById("etapaAutoMsg");
    if(el) el.textContent = etapaAutoMsg;
  }
  window.addEventListener("online", function(){ if(Object.keys(etapaAutoPend).length){ clearTimeout(etapaAutoTimer); etapaAutoTimer = setTimeout(publicarEtapaAuto, 2000); } });
  // Calificación de extraordinario POR MATERIA (la calcula Supabase): 1 remedial reprobado → ese extraordinario; 2 o más →
  // promedio de sus extraordinarios (hacia abajo); con pendientes → 0 y leyenda; examen cerrado sin presentar cuenta 0.
  var extGrupo = {};   // grupo.id → {filas, cargando, intentado, error}
  function cargarExtGrupo(g){
    var api = window.FullStatusSupabase;
    var est = extGrupo[g.id] = extGrupo[g.id] || {};
    if(!api || !api.rpc || !navigator.onLine){ est.error = "Sin conexión o sin sesión de Supabase."; est.intentado = true; return; }
    est.cargando = true; est.error = ""; est.intentado = true;
    api.rpc("extraordinarios_grupo", {p_grupo: g.grupoBase || g.nombre || "", p_materia: g.materia || ""}).then(function(d){
      if(d && d.sinSesion){ est.error = "Inicia sesión en «☁ Alumnos» para consultar."; est.filas = null; }
      else est.filas = Array.isArray(d) ? d : [];
    }).catch(function(e){ est.error = e.message || String(e); }).then(function(){ est.cargando = false; render(); });
  }
  function htmlExtraordinarioResumen(g){
    var est = extGrupo[g.id] = extGrupo[g.id] || {};
    var h = '<div class="card compacta" style="margin-top:10px;"><h2>Calificación de extraordinario · '+esc(g.materia || g.nombre)+'</h2>';
    h += '<p class="helptext" style="margin-top:0;">Alumnos que reprobaron algún remedial. Con 1 remedial reprobado cuenta ese extraordinario; con 2 o más, el promedio de sus extraordinarios (redondeado hacia abajo, máximo '+TOPE_REGULARIZACION+'). Con exámenes pendientes se muestra 0; si el examen cierra sin presentarse cuenta 0 en el promedio.</p>';
    if(!est.intentado) setTimeout(function(){ cargarExtGrupo(g); render(); }, 0);
    if(est.cargando || !est.intentado) return h + '<p class="empty">Consultando…</p></div>';
    if(est.error) return h + '<p class="helptext" style="color:var(--falta);">'+esc(est.error)+'</p><button class="btn secondary" id="btnExtActualizar">Reintentar</button></div>';
    if(!est.filas || !est.filas.length) return h + '<p class="empty">Ningún alumno tiene extraordinarios en juego.</p><button class="btn secondary" id="btnExtActualizar">Actualizar</button></div>';
    h += '<div class="table-scroll"><table class="matriz calif"><thead><tr><th>Nombre</th><th>Unidades (remedial → extraordinario)</th><th>Calificación de extraordinario</th></tr></thead><tbody>';
    est.filas.forEach(function(x){
      var r = x.resumen || {};
      var det = (r.unidades || []).map(function(u){
        var ex = u.estado === "presentado" ? u.extraordinario : (u.estado === "cerrado_sin_presentar" ? "no presentó (0)" : "pendiente");
        return 'U'+esc(u.unidad)+': '+esc(u.remedial)+' → '+esc(ex);
      }).join('<br>');
      var cal = r.pendiente ? '<b>0</b><div style="color:var(--falta);font-size:.7rem;font-weight:700;">'+esc(r.leyenda || "Exámenes extraordinarios pendientes")+'</div>' : '<b>'+esc(r.calificacion)+'</b>';
      h += '<tr><td style="text-align:left;">'+esc(x.nombre)+'</td><td style="text-align:left;">'+det+'</td><td>'+cal+'</td></tr>';
    });
    h += '</tbody></table></div><button class="btn secondary" id="btnExtActualizar" style="margin-top:8px;">Actualizar</button></div>';
    return h;
  }
  function renderEtapaCalif(g, unidad, r, et, etapaId, auto){
    var min = CALIF_MINIMA[r.modeloId];
    var idx = ETAPAS_CALIF.findIndex(function(x){ return x.id === etapaId; });
    var etapa = ETAPAS_CALIF[idx];
    var previaNombre = idx === 0 ? "Ordinario" : ETAPAS_CALIF[idx - 1].nombre;
    var lista = et.listas[etapaId] || [];
    var mapa = (r.datos.etapas && r.datos.etapas[etapaId]) || {};
    var h = '<div class="card compacta"><h2>'+esc(etapa.nombre)+' · '+esc(unidad.nombre)+'</h2>';
    h += '<p class="helptext" style="margin-top:0;">'+lista.length+' alumno(s) con calificación menor a '+min+' en '+esc(previaNombre)+' (mínimo aprobatorio del modelo)'+(idx === 0 && r.maxFaltas != null ? ' o con más de '+r.maxFaltas+' faltas (máximo del grupo)' : '')+'. Captura su calificación de '+esc(etapa.nombre)+' (0-10); si sigue siendo menor a '+min+', se agrega la siguiente etapa a la lista de arriba.</p>';
    h += '<div class="table-scroll"><table class="matriz calif"><thead><tr><th>Nombre</th><th>'+esc(previaNombre)+'</th><th>'+esc(etapa.nombre)+' (0-10)</th><th>Resultado</th></tr></thead><tbody>';
    var sigEtapa = ETAPAS_CALIF[idx + 1], enSiguiente = {};
    if(sigEtapa) (et.listas[sigEtapa.id] || []).forEach(function(x){ enSiguiente[x.est.id] = true; });
    lista.forEach(function(x){
      var raw = mapa[x.est.id];
      var capturada = !(raw == null || String(raw).trim() === "");
      var n = capturada ? Math.min(10, numCalif(raw)) : null;
      var res = n == null ? (enSiguiente[x.est.id] ? '<b style="color:var(--falta);">No presentó</b> <small style="color:#64748b;">(cuenta 0; sigue en '+esc(sigEtapa.nombre)+')</small>' : "—")
        : (n >= min ? '<b style="color:#15803d;">Aprobado</b>' : '<b style="color:var(--falta);">Reprobado</b>');
      if(n != null && n > TOPE_REGULARIZACION) res += ' <small style="color:#64748b;">(se publica con '+TOPE_REGULARIZACION+')</small>';
      h += '<tr><td style="text-align:left;">'+esc(x.est.nombre)+'</td><td>'+(x.noPresento ? 'No presentó (0)' : fmt1(x.previa))+(x.porFaltas ? ' <small style="color:var(--falta);font-weight:700;">por faltas</small>' : '')+'</td>'
        + '<td><input type="text" inputmode="decimal" class="calif-input" data-calif-etapa="'+etapaId+'" data-estudiante="'+esc(x.est.id)+'" value="'+esc(capturada ? raw : "")+'"'+(!capturada && enSiguiente[x.est.id] ? ' placeholder="NP"' : '')+'></td>'
        + '<td>'+res+'</td></tr>';
    });
    h += '</tbody></table></div>';
    if(auto && auto.estado === "ok" && (auto.rellenadas || auto.manuales)){
      h += '<p class="helptext" style="margin-top:6px;">'+auto.rellenadas+' calificación(es) traída(s) del examen en línea de '+esc(etapa.nombre)+(auto.manuales ? ' · '+auto.manuales+' capturada(s) a mano se respetan' : '')+'. Si escribes encima, tu valor manda.</p>';
    } else if(auto && auto.estado === "sinSesion"){
      h += '<p class="helptext" style="margin-top:6px;">Inicia sesión en ☁ Alumnos (administrador) para traer las calificaciones del examen de '+esc(etapa.nombre)+'.</p>';
    }
    h += '<p class="helptext" style="margin-top:8px;"><b>Se publica solo:</b> el examen en línea en cuanto el alumno lo termina, «No presentó» (0) al cerrar el horario y lo que escribas aquí a los 5 segundos. <span id="etapaAutoMsg">'+esc(etapaAutoMsg)+'</span></p>';
    h += '<div class="row" style="margin-top:6px;"><button class="btn secondary" id="btnPublicarEtapa"'+(etapaPublicando ? ' disabled' : '')+'>'+(etapaPublicando ? 'Publicando…' : 'Publicar toda la lista otra vez')+'</button></div>';
    h += '<p class="helptext" style="margin-top:6px;"><b>Máximo '+TOPE_REGULARIZACION+':</b> el remedial y los extraordinarios se publican con una calificación máxima de '+TOPE_REGULARIZACION+' y <b>no sustituyen</b> la calificación de la unidad; el alumno ve que aprobó en esta etapa y su historial de reprobaciones.</p>';
    h += '<p class="helptext" style="margin-top:6px;">Los alumnos que aprobaron ven su calificación de '+esc(etapa.nombre)+' en FullStatus Student; a los que no, se les muestra el siguiente examen con el botón inactivo hasta que lo abras.</p>';
    if(etapaPubMsg) h += '<p class="helptext" style="white-space:pre-line;">'+esc(etapaPubMsg)+'</p>';
    h += '</div>';
    if(etapaId !== "remedial") h += htmlExtraordinarioResumen(g);
    return h;
  }
  function renderCalificaciones(){
    var g = grupoActivo();
    if(!g) return htmlSinGrupos();
    var unidades = unidadesDelGrupo(g);
    var unidad = unidadCalifActual(g);
    var html = '<div class="card compacta">';
    html += '<div class="hist-head"><div><div class="eyebrow">Calificaciones</div><h2>Calificaciones de '+esc(g.nombre)+'</h2></div></div>';
    if(!unidad){
      return html + '<p class="empty">Este grupo no tiene unidades. Defínelas en "Historial y exportar" → "Unidades y periodos" para capturar calificaciones.</p></div>';
    }
    asegurarMatriculas(g, true);   // la matrícula es lo que relaciona al alumno con su examen
    asegurarExamenesAuto();
    var autoRes = aplicarExamenesAuto(g, unidad);
    if(aplicarSellosAuto(g, unidad)) guardarCalificaciones();   // «Trabajos en clase» desde los sellos de Pasar lista
    var r = calcularCalificaciones(g, unidad);
    // (10/dic/2026) Reprobados SIN examen ordinario capturado: si presentaron el Remedial en línea, se trae su calificación
    // para que entren a la lista de Remedial. A quien no tiene resultado no se le agrega nada (no se llena la lista con
    // unidades que simplemente no se han capturado).
    var sinOrdinario = {}, haySinOrdinario = false;
    r.filas.forEach(function(f){
      var d0 = r.datos.alumnos[f.estudiante.id] || {};
      if(!f.oficial && (d0.examen == null || String(d0.examen).trim() === "") && (f.total < CALIF_MINIMA[r.modeloId] || f.excedeFaltas)){
        sinOrdinario[f.estudiante.id] = true; haySinOrdinario = true;
      }
    });
    if(haySinOrdinario){
      var antes = JSON.stringify((r.datos.etapas && r.datos.etapas.remedial) || {});
      aplicarExamenesAuto(g, unidad, "remedial", sinOrdinario);
      if(JSON.stringify((califBucket(g.id, unidad.id).etapas || {}).remedial || {}) !== antes) r = calcularCalificaciones(g, unidad);
    }
    var conExamen = alumnosConExamenPorEtapa(g, unidad);
    var et = listasEtapasCalif(r, conExamen);
    if(calEtapa !== "ordinario" && et.disponibles.indexOf(calEtapa) < 0) calEtapa = "ordinario";
    // La lista de la etapa visible se rellena sola con el examen en línea de esa misma etapa (remedial, extraordinarios).
    var autoEtapaRes = null;
    if(calEtapa !== "ordinario"){
      var permitidos = {};
      (et.listas[calEtapa] || []).forEach(function(x){ permitidos[x.est.id] = true; });
      autoEtapaRes = aplicarExamenesAuto(g, unidad, calEtapa, permitidos);
      r = calcularCalificaciones(g, unidad);
      et = listasEtapasCalif(r, conExamen);
    }
    html += '<div class="hist-toolbar">';
    html += '<div class="field" style="margin-bottom:0;"><label for="selUnidadCalif">Unidad</label><select id="selUnidadCalif">';
    unidades.forEach(function(u){
      html += '<option value="'+esc(u.id)+'" '+(u.id===unidad.id?"selected":"")+'>'+esc(u.nombre)+' ('+displayFecha(u.desde)+' - '+displayFecha(u.hasta)+')</option>';
    });
    html += '</select></div>';
    // La lista de etapas se arma sola: Ordinario siempre, y Remedial / Extraordinario 1-3 solo si hay reprobados que las necesiten.
    html += '<div class="field" style="margin-bottom:0;"><label for="selEtapaCalif">Etapa</label><select id="selEtapaCalif">';
    html += '<option value="ordinario" '+(calEtapa==="ordinario"?"selected":"")+'>Ordinario</option>';
    et.disponibles.forEach(function(id){
      var nom = ETAPAS_CALIF.find(function(x){ return x.id === id; }).nombre;
      html += '<option value="'+id+'" '+(calEtapa===id?"selected":"")+'>'+nom+'</option>';
    });
    html += '</select></div>';
    html += '<div class="field" style="margin-bottom:0;"><label for="selModeloCalif">Modelo de ponderación</label><select id="selModeloCalif">';
    Object.keys(CALIF_MODELOS).forEach(function(id){
      html += '<option value="'+id+'" '+(id===r.modeloId?"selected":"")+'>'+CALIF_MODELOS[id].nombre+'</option>';
    });
    html += '</select></div>';
    var sellosOn = sellosActivos(g);
    html += '<div class="field" style="margin-bottom:0;" title="Con sellos, la cuenta de ✓ de cada clase (Pasar lista → Sellos de la clase) llena Trabajos en clase."><label for="selTrabSellos">Trabajos en clase</label><select id="selTrabSellos">';
    html += '<option value="0"'+(sellosOn ? '' : ' selected')+'>Se capturan a mano</option><option value="1"'+(sellosOn ? ' selected' : '')+'>Con sellos por clase</option></select></div>';
    html += '<div class="field" style="margin-bottom:0;" title="Se cuenta por unidad (injustificadas + 1 por cada 3 retardos). Quien la exceda queda reprobado aunque su calificación apruebe."><label for="selMaxFaltas">Máx. de faltas permitidas</label><select id="selMaxFaltas">';
    html += '<option value="" '+(r.maxFaltas == null ? "selected" : "")+'>Sin límite</option>';
    for(var mf = 1; mf <= 40; mf++){ html += '<option value="'+mf+'" '+(r.maxFaltas === mf ? "selected" : "")+'>'+mf+'</option>'; }
    html += '</select></div>';
    var nUnid = unidadesDelGrupo(g).length;
    if(r.maxFaltas != null && nUnid > 1){
      html += '<div class="field" style="margin-bottom:0;" title="Normalmente el límite rige desde la unidad 1. Si el cuatrimestre ya va en su última unidad, elige esa para no marcar las anteriores."><label for="selFaltasDesde">Límite rige desde</label><select id="selFaltasDesde">';
      for(var fd = 1; fd <= nUnid; fd++){ html += '<option value="'+fd+'" '+(faltasDesdeUnidad(g) === fd ? "selected" : "")+'>Unidad '+fd+'</option>'; }
      html += '</select></div>';
    }
    html += '<button class="btn" id="btnPublicarCalif" title="Publica las calificaciones de este grupo en Supabase (app del alumno)">☁ Publicar calificaciones</button>';
    html += '<button class="btn secondary" id="btnPdfCalif" title="Tabla completa: asistencias, faltas, examen, participación, extra, trabajos y total, con un decimal">PDF desglosado</button>';
    html += '<button class="btn secondary" id="btnPdfCaptura" title="Solo nombres y calificación total ya redondeada para capturarla">PDF para capturar</button>';
    html += '<button class="btn secondary" id="btnCopiarCalif">Copiar para pegar en Excel</button>';
    html += '</div>';
    if(calEtapa === "ordinario"){
    html += '<div class="hist-legend">';
    html += '<span><b style="background:'+CALIF_COLORES.trab+';color:#000;width:auto;padding:0 10px;border-radius:12px;">Saber hacer '+r.modelo.pesos.hacer+'%</b> Trabajos en clase ('+r.puntos.trab+' pts)</span>';
    html += '<span><b style="background:'+CALIF_COLORES.examen+';color:#000;width:auto;padding:0 10px;border-radius:12px;">Saber '+r.modelo.pesos.saber+'%</b> Exámen ('+r.puntos.examen+' pts)</span>';
    html += '<span><b style="background:'+CALIF_COLORES.asist+';color:#000;width:auto;padding:0 10px;border-radius:12px;">Ser '+r.modelo.pesos.ser+'%</b> Asistencias ('+r.puntos.asist+' pto) + Participación ('+r.puntos.partic+' pto)</span>';
    html += '</div>';
    html += '<p class="helptext hist-rule">El extra suma o resta puntos (máximo 10 en total). La asistencia se calcula sola.</p>';
    html += '<p class="helptext" style="margin-top:4px;">'+esc(textoExamenesAuto(autoRes, r.puntos.examen))+' <button class="link-sutil" id="btnActualizarExamenes">Actualizar exámenes</button></p>';
    }
    html += '</div>';
    if(calEtapa !== "ordinario") return html + renderEtapaCalif(g, unidad, r, et, calEtapa, autoEtapaRes);

    // Cuadro aparte: cuántas asistencias, participaciones y trabajos hubo en el periodo.
    html += '<div class="card compacta"><h2>Resumen del periodo</h2><div class="hist-summary">';
    html += '<div><strong id="califResAsist">'+r.dias+'</strong><span> asistencias (días de clase)</span></div>';
    html += '<div><strong id="califResPartic">'+r.cuenta.partic+'</strong><span> participaciones</span></div>';
    html += '<div><strong id="califResTrab">'+r.cuenta.trab+'</strong><span> trabajos en clase</span></div>';
    html += '</div></div>';

    // Cómo se captura cada columna.
    html += '<div class="card compacta"><details id="detModosCalif"'+(modosCalifAbierto ? ' open' : '')+'><summary style="cursor:pointer;"><b>Cómo capturas cada columna</b> <span class="helptext" style="margin:0 0 0 8px;">'+esc(resumenModosCalif(r))+' · <u>Cambiar</u></span></summary>';
    html += '<p class="helptext" style="margin-top:0;">Elige si escribes porcentaje (0-100), calificación (0-10) o escala. En escala puedes poner el máximo o dejarlo vacío para que se calcule solo a partir del valor más alto capturado (en participación, con tope de 10).</p>';
    html += '<div class="row" style="align-items:flex-end;">';
    CALIF_COLUMNAS.forEach(function(col){
      var c = r.cfg[col.campo];
      html += '<div class="field" style="margin-bottom:0;min-width:170px;"><label for="modo_'+col.campo+'">'+col.titulo+' ('+r.puntos[col.campo]+' pts)</label><select id="modo_'+col.campo+'" data-calif-modo="'+col.campo+'">';
      Object.keys(CALIF_MODOS).forEach(function(modo){
        html += '<option value="'+modo+'" '+(modo===c.modo?"selected":"")+'>'+CALIF_MODOS[modo]+'</option>';
      });
      html += '</select></div>';
      if(c.modo === "escala"){
        html += '<div class="field" style="margin-bottom:0;width:130px;"><label for="max_'+col.campo+'">Máximo</label><input type="text" inputmode="decimal" id="max_'+col.campo+'" data-calif-max="'+col.campo+'" value="'+esc(c.max)+'" placeholder="Auto ('+r.escala[col.campo].auto+')"></div>';
      }
    });
    html += '</div></details></div>';

    html += '<div class="card compacta"><details id="detPegarPartic"'+(pegarPartAbierto ? ' open' : '')+'><summary style="cursor:pointer;font-weight:600;">Pegar participaciones desde Excel</summary>';
    html += '<p class="helptext">Pega una línea por alumno con su nombre y su número de participaciones (celdas copiadas de Excel o un CSV). Se asignan por nombre a los alumnos de este grupo y se escriben en la columna «Partic.» de <b>'+esc(unidad.nombre)+'</b>.</p>';
    html += '<textarea id="txtPegarPartic" rows="7" style="width:100%;font-family:inherit;" placeholder="APOLINAR MALDONADO ALEJANDRA MARLENE&#9;2">'+esc(pegarPartic)+'</textarea>';
    html += '<div class="row" style="margin-top:8px;"><button class="btn" id="btnAplicarPartic">Aplicar a '+esc(unidad.nombre)+'</button></div>';
    if(pegarPartMsg) html += '<p class="helptext" style="margin-top:8px;white-space:pre-line;">'+esc(pegarPartMsg)+'</p>';
    html += '</details></div>';

    html += '<div class="card compacta">';
    if(g.estudiantes.length === 0){
      return html + '<p class="empty">Este grupo no tiene estudiantes todavía.</p></div>';
    }
    var modoCorto = {porcentaje:"%", calificacion:"0-10", escala:"escala"};
    var th = function(texto, color, nota){
      return '<th style="background:'+color+';">'+texto+(nota ? '<small class="unidad-etiqueta">'+nota+'</small>' : '')+'</th>';
    };
    html += '<div class="table-scroll"><table class="matriz calif"><thead><tr>';
    html += th("Nombre", CALIF_COLORES.nombre);
    html += th("Asistencias ("+r.puntos.asist+" pto)", CALIF_COLORES.asist, "automático");
    html += th("Faltas", CALIF_COLORES.nombre, r.maxFaltas == null ? "sin límite" : "máx. "+r.maxFaltas);
    html += th("Exámen ("+r.puntos.examen+" pts)", CALIF_COLORES.examen, modoCorto[r.cfg.examen.modo]);
    html += th("Partic. ("+r.puntos.partic+" pto)", CALIF_COLORES.partic, modoCorto[r.cfg.partic.modo]);
    html += th("Extra (±)", CALIF_COLORES.extra, "puntos");
    html += th("Trabajos en clase ("+r.puntos.trab+" pts)", CALIF_COLORES.trab, modoCorto[r.cfg.trab.modo]);
    html += th("Total (10)", CALIF_COLORES.total);
    html += '</tr></thead><tbody>';
    r.filas.forEach(function(f){
      var e = f.estudiante, d = r.datos.alumnos[e.id] || {};
      html += '<tr><td title="'+esc(e.nombre)+'">'+esc(e.nombre)+'</td>';
      html += '<td>'+f.asist+' / '+r.dias+'</td>';
      html += '<td data-calif-faltas="'+esc(e.id)+'">'+htmlCeldaFaltas(f, r.maxFaltas)+'</td>';
      ["examen","partic","extra","trab"].forEach(function(campo){
        var ia = campo === "examen" && autoRes.info[e.id] && r.datos.autoExamen && String(d.examen) === r.datos.autoExamen[e.id] ? autoRes.info[e.id] : null;
        html += '<td><input type="text" inputmode="decimal" data-calif="'+campo+'" data-estudiante="'+esc(e.id)+'" value="'+esc(d[campo] == null ? "" : d[campo])+'" class="calif-input'+(ia ? ' calif-auto' : '')+'"'
          + (ia ? ' title="'+esc('Automático: '+ia.correctas+' / '+ia.total+' en «'+ia.nombre+'»'+(ia.tipo ? ' ('+ia.tipo+')' : '')+'. Si lo escribes a mano ya no se cambia solo.')+'"' : '')+'></td>';
      });
      html += '<td data-calif-total="'+esc(e.id)+'"'+(f.oficial ? ' title="Total oficial de la escuela"' : '')+'>'+htmlCeldaTotal(f)+'</td></tr>';
    });
    html += '</tbody></table></div></div>';
    return html;
  }

  // HTML del reporte en PDF (horizontal, encabezados de color y puntaje entre paréntesis).
  function htmlReporteCalif(g, r){
    var u = r.unidad;
    var textoModo = function(campo){
      var m = r.cfg[campo].modo;
      return m === "porcentaje" ? "en %" : (m === "calificacion" ? "de 0 a 10" : "sobre " + r.escala[campo].efectiva);
    };
    var th = function(texto, color, nota){
      return '<th style="background:'+color+';">'+texto+(nota ? '<small>'+nota+'</small>' : '')+'</th>';
    };
    var chip = function(color, texto){ return '<span class="chip" style="background:'+color+';">'+texto+'</span>'; };
    var hoy = new Date();
    var html = '<!doctype html><html lang="es-MX"><head><meta charset="utf-8"><title>Calificaciones</title><style>';
    // Tamaño según el número de alumnos: con pocos se ve cómodo y con más se encoge para seguir
    // cabiendo en UNA hoja carta horizontal; con muchísimos continúa en la siguiente (encabezado repetido).
    var n = r.filas.length;
    var fs = n <= 20 ? 11 : (n <= 30 ? 10 : (n <= 38 ? 9 : (n <= 46 ? 8 : 7)));
    var pad = n <= 20 ? 4 : (n <= 30 ? 3 : (n <= 38 ? 2 : 1));
    html += '@page{size:letter landscape;margin:10mm;}';
    html += '*{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact;}';
    html += 'body{font-family:"Segoe UI",Arial,sans-serif;font-size:'+fs+'px;color:#0f172a;margin:0;}';
    html += 'h1{font-size:17px;margin:0 0 1px;}.sub{color:#475569;margin-bottom:4px;font-size:'+Math.min(fs,10)+'px;}';
    html += '.chips{margin:4px 0;white-space:nowrap;}.chip{display:inline-block;padding:2px 8px;border-radius:12px;margin-right:6px;font-size:9.5px;}';
    html += '.resumen{margin:4px 0 6px;}.resumen span{display:inline-block;border:1px solid #94a3b8;border-radius:6px;padding:2px 8px;margin-right:6px;}';
    html += 'table{border-collapse:collapse;width:100%;}thead{display:table-header-group;}tr{page-break-inside:avoid;}';
    html += 'th,td{border:1px solid #64748b;padding:'+pad+'px 6px;text-align:center;}th{font-size:'+Math.min(fs,10)+'px;}th small{display:block;font-weight:normal;font-size:8px;color:#334155;}';
    html += 'td.n{text-align:left;}.pie{margin-top:6px;color:#64748b;font-size:8px;}';
    html += '</style></head><body>';
    html += '<h1>Calificaciones — '+esc(g.nombre)+'</h1>';
    html += '<div class="sub">'+esc(u.nombre)+' ('+displayFecha(u.desde)+' - '+displayFecha(u.hasta)+')'+(g.materia ? ' · Materia: '+esc(g.materia) : '')+(g.profesor ? ' · Profesor: '+esc(g.profesor) : '')+' · '+esc(r.modelo.nombre)+'</div>';
    html += '<div class="chips">';
    html += chip(CALIF_COLORES.trab, 'Saber hacer '+r.modelo.pesos.hacer+'% · Trabajos en clase ('+r.puntos.trab+' pts)');
    html += chip(CALIF_COLORES.examen, 'Saber '+r.modelo.pesos.saber+'% · Exámen ('+r.puntos.examen+' pts)');
    html += chip(CALIF_COLORES.asist, 'Ser '+r.modelo.pesos.ser+'% · Asistencias ('+r.puntos.asist+' pto) + Participación ('+r.puntos.partic+' pto)');
    html += '</div>';
    html += '<div class="resumen"><span><b>'+r.dias+'</b> asistencias (días de clase)</span><span><b>'+r.cuenta.partic+'</b> participaciones</span><span><b>'+r.cuenta.trab+'</b> trabajos en clase</span>'+(r.maxFaltas != null ? '<span>Máximo de faltas permitidas: <b>'+r.maxFaltas+'</b> (por unidad)</span>' : '')+'</div>';
    html += '<table><thead><tr>';
    html += th("Nombre", CALIF_COLORES.nombre);
    html += th("Asistencias ("+r.puntos.asist+" pto)", CALIF_COLORES.asist, "de "+r.dias+" días");
    html += th("Faltas", CALIF_COLORES.nombre, r.maxFaltas == null ? "sin límite" : "máx. "+r.maxFaltas);
    html += th("Exámen ("+r.puntos.examen+" pts)", CALIF_COLORES.examen, textoModo("examen"));
    html += th("Partic. ("+r.puntos.partic+" pto)", CALIF_COLORES.partic, textoModo("partic"));
    html += th("Extra (±)", CALIF_COLORES.extra, "puntos");
    html += th("Trabajos en clase ("+r.puntos.trab+" pts)", CALIF_COLORES.trab, textoModo("trab"));
    html += th("Total (10)", CALIF_COLORES.total);
    html += '</tr></thead><tbody>';
    r.filas.forEach(function(f){
      var d = r.datos.alumnos[f.estudiante.id] || {};
      html += '<tr><td class="n">'+esc(f.estudiante.nombre)+'</td><td>'+f.asist+' / '+r.dias+'</td>';
      html += '<td'+(f.excedeFaltas ? ' style="color:#b91c1c;font-weight:700"' : '')+'>'+f.faltas+'</td>';
      html += '<td>'+esc(fmtValor1(d.examen))+'</td><td>'+esc(fmtValor1(d.partic))+'</td><td>'+esc(fmtValor1(d.extra))+'</td><td>'+esc(fmtValor1(d.trab))+'</td>';
      html += '<td><b>'+fmt1(f.total)+'</b>'+(f.excedeFaltas ? '<br><small style="color:#b91c1c;font-weight:700">Reprobado por faltas</small>' : '')+'</td></tr>';
    });
    html += '</tbody></table>';
    html += '<div class="pie">Generado el '+displayFecha(todayISO())+' a las '+String(hoy.getHours()).padStart(2,"0")+':'+String(hoy.getMinutes()).padStart(2,"0")+' con FullStatus. La asistencia incluye faltas justificadas y la regla de 3 retardos = 1 falta y 2 asistencias.</div>';
    return html + '</body></html>';
  }
  // PDF «para capturar» (9/dic/2026): solo número, nombre y calificación total YA REDONDEADA con la regla de captura
  // (califParaCapturar). Hoja carta vertical; quien queda abajo del mínimo aprobatorio o excede faltas se marca en rojo.
  function htmlReporteCaptura(g, r){
    var u = r.unidad, min = CALIF_MINIMA[r.modeloId], hoy = new Date();
    var n = r.filas.length;
    var fs = n <= 30 ? 12 : (n <= 40 ? 11 : 10);
    var pad = n <= 30 ? 4 : (n <= 40 ? 3 : 2);
    var html = '<!doctype html><html lang="es-MX"><head><meta charset="utf-8"><title>Calificaciones para capturar</title><style>';
    html += '@page{size:letter portrait;margin:12mm;}';
    html += '*{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact;}';
    html += 'body{font-family:"Segoe UI",Arial,sans-serif;font-size:'+fs+'px;color:#0f172a;margin:0;}';
    html += 'h1{font-size:17px;margin:0 0 2px;}.sub{color:#475569;margin-bottom:8px;font-size:10px;}';
    html += 'table{border-collapse:collapse;width:100%;}thead{display:table-header-group;}tr{page-break-inside:avoid;}';
    html += 'th,td{border:1px solid #64748b;padding:'+pad+'px 8px;}th{background:#e2e8f0;font-size:10px;text-align:center;}';
    html += 'td.num{width:34px;text-align:center;color:#475569;}td.cal{width:120px;text-align:center;font-size:'+(fs+3)+'px;font-weight:700;}';
    html += '.rep{color:#b91c1c;}.nota{display:block;font-size:8px;font-weight:700;}.pie{margin-top:8px;color:#64748b;font-size:8.5px;line-height:1.35;}';
    html += '</style></head><body>';
    html += '<h1>Calificaciones para capturar — '+esc(g.nombre)+'</h1>';
    html += '<div class="sub">'+esc(u.nombre)+' ('+displayFecha(u.desde)+' - '+displayFecha(u.hasta)+')'+(g.materia ? ' · Materia: '+esc(g.materia) : '')+(g.profesor ? ' · Profesor: '+esc(g.profesor) : '')+' · Mínimo aprobatorio: '+min+'</div>';
    html += '<table><thead><tr><th>No.</th><th style="text-align:left;">Nombre</th><th>Calificación</th></tr></thead><tbody>';
    var hayFaltas = false;
    r.filas.forEach(function(f, i){
      var c = califParaCapturar(f.total);
      var rep = c < min || f.excedeFaltas;
      if(f.excedeFaltas) hayFaltas = true;
      html += '<tr><td class="num">'+(i + 1)+'</td><td>'+esc(f.estudiante.nombre)+'</td>';
      html += '<td class="cal'+(rep ? ' rep' : '')+'">'+c+(f.excedeFaltas ? '<span class="nota">Reprobado por faltas</span>' : '')+'</td></tr>';
    });
    html += '</tbody></table>';
    html += '<div class="pie">Calificación redondeada del total de la unidad (un decimal): menos de 7 se redondea hacia abajo; a partir de 7, .5 o más sube (6.9 → 6 · 7.4 → 7 · 7.5 → 8). En rojo: abajo del mínimo aprobatorio'+(hayFaltas ? ' o reprobado por faltas' : '')+'.<br>Generado el '+displayFecha(todayISO())+' a las '+String(hoy.getHours()).padStart(2,"0")+':'+String(hoy.getMinutes()).padStart(2,"0")+' con FullStatus.</div>';
    return html + '</body></html>';
  }
  // Imprimir / guardar un reporte en PDF en cualquier plataforma (regla: Admin de Windows y APK de Admin, siempre los dos):
  //  - Windows (Electron): lo genera el proceso principal y pide dónde guardarlo (window.fullstatusPDF).
  //  - APK de Admin (Android): complemento nativo «Impresion» de Capacitor → cuadro de impresión de Android («Guardar como PDF»).
  //  - Otro navegador: cuadro de impresión del sistema.
  async function imprimirReporte(html, nombre){
    if(window.fullstatusPDF && window.fullstatusPDF.generar){
      try{
        var res = await window.fullstatusPDF.generar(html, nombre);
        if(res && res.ok) showToast("PDF guardado.");
        else if(!(res && res.cancelado)) showToast((res && res.error) || "No se pudo generar el PDF.");
      }catch(err){
        console.error(err);
        showToast("No se pudo generar el PDF.");
      }
      return;
    }
    var cap = window.Capacitor;
    var imp = cap && ((cap.Plugins && cap.Plugins.Impresion) || (typeof cap.registerPlugin === "function" && cap.isNativePlatform && cap.isNativePlatform() ? cap.registerPlugin("Impresion") : null));
    if(imp && typeof imp.imprimir === "function"){
      try{ await imp.imprimir({html: html, nombre: nombre}); showToast("Elige «Guardar como PDF» en la impresora para guardarlo."); }
      catch(err){ console.error(err); showToast("No se pudo abrir la impresión: " + (err && err.message ? err.message : err)); }
      return;
    }
    var marco = document.createElement("iframe");
    marco.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;";
    document.body.appendChild(marco);
    marco.onload = function(){
      marco.contentWindow.focus();
      marco.contentWindow.print();
      setTimeout(function(){ if(marco.parentNode) marco.parentNode.removeChild(marco); }, 1500);
    };
    marco.srcdoc = html;
  }
  async function generarPdfCalificaciones(){
    var g = grupoActivo(); if(!g) return;
    var u = unidadCalifActual(g);
    if(!u){ showToast("Define primero las unidades del grupo."); return; }
    await imprimirReporte(htmlReporteCalif(g, calcularCalificaciones(g, u)), "Calificaciones " + g.nombre + " " + u.nombre);
  }
  async function generarPdfCaptura(){
    var g = grupoActivo(); if(!g) return;
    var u = unidadCalifActual(g);
    if(!u){ showToast("Define primero las unidades del grupo."); return; }
    await imprimirReporte(htmlReporteCaptura(g, calcularCalificaciones(g, u)), "Calificaciones para capturar " + g.nombre + " " + u.nombre);
  }

  // =========================================================
  // CICLO ESCOLAR (PRISMAL MESH, 12/dic/2026)
  // Pestaña Grupos → «Ciclo escolar» → «Cerrar ciclo escolar…». Se aprieta UNA vez, cuando termina el último
  // extraordinario y antes de cargar los grupos nuevos:
  //  1. Revisión previa (Supabase, ciclo_resumen / ciclo_pendientes): nadie contestando un examen (bloquea), exámenes
  //     abiertos o programados (bloquean salvo «Desactivarlos al cerrar»), remediales/extraordinarios pendientes (aviso).
  //  2. cerrar_ciclo: guarda todo el ciclo en el historial de Supabase (esquema historico) junto con una copia de los
  //     datos locales de ESTE equipo, vacía lo del ciclo, deja los exámenes como banco (inactivos) y deja inactivos a los
  //     alumnos hasta que aparezcan en un grupo del ciclo nuevo (conservan matrícula y contraseña).
  //  3. Limpia ESTE equipo (todas sus escuelas): grupos, asistencias, calificaciones y la copia local del Excel. El Excel
  //     de Drive no se toca. Opcional: el enlace del Excel del ciclo nuevo («Cambiar Excel» también está en Grupos).
  //  4. Otro equipo (Windows / APK) que todavía tenga los grupos viejos lo detecta al abrir (ultimo_ciclo_cerrado, pública)
  //     y ofrece «Guardar copia y limpiar este equipo». Mientras tanto Supabase ya no acepta publicaciones de esos grupos.
  //  5. «Ciclos anteriores»: lista de ciclos cerrados y «Guardar copia en Drive» (JSON con todo lo guardado).
  // =========================================================
  var CICLO_RECIEN_KEY = "fullstatusCicloRecienCerrado_v1";   // sessionStorage: aviso que se muestra después de recargar
  var cicloLimpiando = false;
  var cicloRemoto = null;   // {ciclo:{id,nombre,cerrado_en}, grupos:[...], trabajando, error}: este equipo tiene grupos de un ciclo cerrado
  var cicloUI = nuevoCicloUI();
  function nuevoCicloUI(){
    return {abierto:false, cargando:false, resumen:null, pendientes:null, error:"", nombre:"", forzar:false, excel:"",
            confirmacion:"", cerrando:false, lista:null, listaCargando:false, listaAbierta:false, drive:{}};
  }
  // Claves de localStorage que forman los datos de FullStatus en este equipo (sin sesiones ni contraseñas).
  var CLAVES_RESPALDO = /^(listaAsistencia|fullstatusEscuelas_v1$|fullstatusExamenesBorrador_v1$|fsMatriculasVisible$|fsExamenesSub$)/;
  var CLAVES_SIN_RESPALDO = /^listaAsistenciaGoogleDriveAuth_v3$/;

  function descripcionEquipo(){
    var tipo = document.documentElement.classList.contains("is-electron") ? "Windows (escritorio)"
             : (/Android/i.test(navigator.userAgent) ? "APK Android" : "Navegador");
    return tipo + " · " + escuelas.map(function(e){ return e.nombre; }).join(", ");
  }
  function respaldoLocal(){
    var claves = {};
    for(var i = 0; i < localStorage.length; i++){
      var k = localStorage.key(i);
      if(k && CLAVES_RESPALDO.test(k) && !CLAVES_SIN_RESPALDO.test(k)) claves[k] = localStorage.getItem(k);
    }
    return {formato: "FullStatus equipo v1", creado: new Date().toISOString(), equipo: descripcionEquipo(), claves: claves};
  }
  // Estado de cada escuela de este equipo (el de la escuela abierta se toma de memoria: es lo más reciente).
  function estadosEscuelas(){
    return escuelas.map(function(e){
      var clave = "listaAsistenciaData_v2" + sufijoEscuela(e), est = null;
      if(e.id === escuelaActual.id) est = state;
      else { try{ est = JSON.parse(localStorage.getItem(clave) || "null"); }catch(err){ est = null; } }
      return {escuela: e, clave: clave, estado: est && Array.isArray(est.grupos) ? est : null};
    });
  }
  function gruposDelEquipo(){
    var lista = [];
    estadosEscuelas().forEach(function(x){
      if(!x.estado) return;
      x.estado.grupos.forEach(function(g){
        lista.push({id: String(g.id), nombre: g.grupoBase || g.nombre, hoja: g.nombre, materia: g.materia || "", escuela: x.escuela.nombre});
      });
    });
    return lista;
  }
  // Momento en que se creó un grupo, leído de su id (uid(): Date.now() en base 36 + 6 caracteres al azar). 0 si no se puede.
  function creadoDelGrupo(id){
    var s = String(id || "");
    if(s.length < 8) return 0;
    var t = parseInt(s.slice(0, -6), 36);
    return isFinite(t) && t > 1500000000000 && t < 4102444800000 ? t : 0;
  }
  // Un grupo es del ciclo cerrado si se creó antes del cierre (o si su id no dice cuándo se creó).
  function esDelCicloCerrado(g, cerradoEn){
    var t = creadoDelGrupo(g.id);
    return !t || t < (Date.parse(cerradoEn) || 0);
  }
  function borrarCacheClave(clave){
    return new Promise(function(resolve){
      var listo = false;
      function fin(){ if(!listo){ listo = true; resolve(); } }
      setTimeout(fin, 4000);
      try{
        var req = indexedDB.open(CACHE_DB_NOMBRE, 1);
        req.onupgradeneeded = function(){ req.result.createObjectStore("archivos"); };
        req.onsuccess = function(){
          try{
            var tx = req.result.transaction("archivos", "readwrite");
            tx.objectStore("archivos").delete(clave);
            tx.oncomplete = fin; tx.onerror = fin; tx.onabort = fin;
          }catch(e){ fin(); }
        };
        req.onerror = fin;
      }catch(e){ fin(); }
    });
  }
  // Quita de ESTE equipo (todas las escuelas) los grupos para los que quitar(grupo) es true, con sus asistencias,
  // justificantes y calificaciones, y borra la copia local del Excel: si no, al abrir FullStatus los volvería a crear
  // desde ella (restaurarCacheLocal). El Excel de Drive no se toca. Devuelve cuántos grupos quitó.
  async function limpiarEquipo(quitar){
    cicloLimpiando = true;
    var quitados = {}, n = 0, caches = [];
    estadosEscuelas().forEach(function(x){
      if(!x.estado) return;
      var limpio = JSON.parse(JSON.stringify(x.estado)), sigue = [];
      limpio.grupos.forEach(function(g){ if(quitar(g)){ quitados[g.id] = true; n++; } else sigue.push(g); });
      limpio.grupos = sigue;
      ["asistencias", "justificantes", "fechasVacias"].forEach(function(campo){
        var obj = limpio[campo] || {};
        Object.keys(obj).forEach(function(id){ if(quitados[id]) delete obj[id]; });
        limpio[campo] = obj;
      });
      limpio.hojasPorEliminar = [];
      if(!sigue.some(function(g){ return g.id === limpio.grupoActivoId; })) limpio.grupoActivoId = sigue.length ? sigue[0].id : null;
      localStorage.setItem(x.clave, JSON.stringify(limpio));
      var suf = sufijoEscuela(x.escuela);
      if(!sigue.length){
        localStorage.removeItem("listaAsistenciaCambiosPendientes_v1" + suf);
        localStorage.removeItem("listaAsistenciaDriveVersion_v1" + suf);
      }
      caches.push(borrarCacheClave("institucional" + suf));
    });
    var calif = {};
    try{ calif = JSON.parse(localStorage.getItem(CALIF_KEY) || "{}") || {}; }catch(e){ calif = {}; }
    Object.keys(calif).forEach(function(id){ if(quitados[id]) delete calif[id]; });
    localStorage.setItem(CALIF_KEY, JSON.stringify(calif));
    await Promise.all(caches);
    return n;
  }
  // Cambia el Excel de Drive de una escuela de este equipo (el del ciclo nuevo). La página se debe recargar después.
  function cambiarExcelEscuela(idEscuela, idDrive){
    var e = escuelas.find(function(x){ return x.id === idEscuela; });
    if(!e) return null;
    e.driveFileId = idDrive;
    guardarEscuelas(escuelas);
    var suf = sufijoEscuela(e);
    localStorage.removeItem("listaAsistenciaDriveFileId_v1" + suf);
    localStorage.removeItem("listaAsistenciaDriveVersion_v1" + suf);
    return borrarCacheClave("institucional" + suf);
  }
  // ¿El Excel de la escuela abierta es el de un ciclo que ya se cerró en este equipo?
  function excelDeCicloCerrado(){
    var c = leerCicloLocal();
    return c && Array.isArray(c.excels) && c.excels.indexOf(GOOGLE_SHEET_ID) !== -1 ? c : null;
  }
  // Antes de leer grupos del Excel: si es el del ciclo cerrado, se pide confirmación (se mezclarían fechas viejas).
  function confirmarExcelDelCiclo(seguir){
    var c = excelDeCicloCerrado();
    if(!c){ seguir(); return; }
    confirmar('Este Excel es el del ciclo «' + c.nombre + '», que ya cerraste. Si un grupo nuevo se llama igual que una hoja vieja, se mezclarían sus fechas. Lo normal es cambiarlo antes por el del ciclo nuevo («Cambiar Excel»). ¿Usarlo de todos modos?', seguir, null, {seguro: true});
  }
  function sugerirNombreCiclo(){
    // El ciclo que se cierra es el de las asistencias más recientes de este equipo (si no hay, el de hace dos semanas).
    var ultima = "";
    estadosEscuelas().forEach(function(x){
      if(!x.estado) return;
      Object.keys(x.estado.asistencias || {}).forEach(function(gid){
        Object.keys(x.estado.asistencias[gid] || {}).forEach(function(f){ if(/^\d{4}-\d{2}-\d{2}$/.test(f) && f > ultima) ultima = f; });
      });
    });
    var d = ultima ? new Date(ultima + "T12:00:00") : new Date(Date.now() - 14 * 86400000);
    var m = d.getMonth(), y = d.getFullYear();
    if(m >= 8) return "Septiembre–Diciembre " + y;
    if(m >= 4) return "Mayo–Agosto " + y;
    return "Enero–Abril " + y;
  }
  function fechaHoraCorta(iso){
    var d = new Date(iso);
    if(isNaN(d)) return "";
    return d.toLocaleDateString("es-MX", {day: "numeric", month: "short", year: "numeric"}) + ", " +
           d.toLocaleTimeString("es-MX", {hour: "2-digit", minute: "2-digit"});
  }
  function leerCicloRecien(){ try{ return JSON.parse(sessionStorage.getItem(CICLO_RECIEN_KEY) || "null"); }catch(e){ return null; } }
  function num(n){ return Number(n || 0).toLocaleString("es-MX"); }

  async function cargarResumenCiclo(){
    var api = window.FullStatusSupabase;
    cicloUI.cargando = true; cicloUI.error = ""; cicloUI.resumen = null; cicloUI.pendientes = null;
    render();
    try{
      if(!api || !api.rpc) throw new Error("Falta cargar supabase-asistencias.js.");
      if(!navigator.onLine) throw new Error("Sin conexión: el cierre del ciclo se hace en línea.");
      var r = await api.rpc("ciclo_resumen", {});
      if(r && r.sinSesion) cicloUI.error = "sinSesion";
      else {
        cicloUI.resumen = r || {};
        if(!cicloUI.nombre) cicloUI.nombre = sugerirNombreCiclo();
        cargarPendientesCiclo();
      }
    }catch(e){ cicloUI.error = e.message || String(e); }
    cicloUI.cargando = false;
    render();
  }
  // Tarda unos segundos (revisa la regla de cada examen): se pinta solo su cuadro, sin redibujar lo que se está escribiendo.
  async function cargarPendientesCiclo(){
    var api = window.FullStatusSupabase;
    try{
      var p = await api.rpc("ciclo_pendientes", {});
      cicloUI.pendientes = Array.isArray(p) ? p : {error: "sinSesion"};
    }catch(e){ cicloUI.pendientes = {error: e.message || String(e)}; }
    var caja = document.getElementById("cicloPendientes");
    if(caja) caja.innerHTML = htmlPendientesCiclo();
  }
  function htmlPendientesCiclo(){
    var p = cicloUI.pendientes;
    if(p === null) return '<p class="helptext">Revisando quién tiene un remedial o extraordinario por presentar…</p>';
    if(!Array.isArray(p)) return '<div class="ciclo-aviso">No se pudo revisar quién tiene remediales o extraordinarios pendientes (' + esc(p.error || "") + '). Puedes cerrar de todos modos.</div>';
    if(!p.length) return '<div class="ciclo-ok">Nadie tiene un remedial o extraordinario pendiente.</div>';
    var total = 0, h = "";
    p.forEach(function(x){
      var al = Array.isArray(x.alumnos) ? x.alumnos : [];
      total += al.length;
      h += '<li><b>' + esc(x.examen) + ':</b> ' + esc(al.join(", ")) + '</li>';
    });
    return '<div class="ciclo-aviso"><b>' + total + ' pendiente(s) de remedial o extraordinario.</b> Si cierras ahora ya no podrán presentarlos en la app:<ul class="ciclo-lista">' + h + '</ul></div>';
  }

  async function ejecutarCierreCiclo(){
    var api = window.FullStatusSupabase;
    var nombre = (cicloUI.nombre || "").trim().replace(/\s+/g, " ");
    if(nombre.length < 3){ showToast("Escribe el nombre del ciclo."); return; }
    if((cicloUI.confirmacion || "").trim().toUpperCase() !== "CERRAR"){ showToast("Escribe CERRAR para confirmar."); return; }
    var r = cicloUI.resumen || {};
    if((r.intentos_abiertos || []).length){ showToast("Hay alumnos contestando un examen: espera a que terminen."); return; }
    if((r.examenes_abiertos || []).length && !cicloUI.forzar){ showToast("Hay exámenes abiertos: ciérralos o marca «Desactivarlos al cerrar el ciclo»."); return; }
    var excelNuevo = "";
    if((cicloUI.excel || "").trim()){
      excelNuevo = extraerIdDrive(cicloUI.excel);
      if(!excelNuevo){ showToast("El enlace del Excel nuevo no es válido. Déjalo vacío si todavía no lo tienes."); return; }
      if(excelNuevo === GOOGLE_SHEET_ID){ showToast("Ese es el Excel del ciclo que vas a cerrar: pega el del ciclo nuevo o deja el campo vacío."); return; }
    }
    cicloUI.cerrando = true; cicloUI.error = "";
    render();
    try{
      if(!api || !api.rpc) throw new Error("Falta cargar supabase-asistencias.js.");
      if(!navigator.onLine) throw new Error("Sin conexión: el cierre del ciclo se hace en línea.");
      saveState(false); guardarCalificaciones();   // lo último que está en memoria entra a la copia
      var res = await api.rpc("cerrar_ciclo", {
        p_nombre: nombre, p_forzar: !!cicloUI.forzar, p_equipo: descripcionEquipo(), p_respaldo: respaldoLocal(),
        p_grupos: gruposDelEquipo().map(function(g){ return {id: g.id, nombre: g.nombre, materia: g.materia}; })
      });
      if(res && res.sinSesion) throw new Error("Inicia sesión en ☁ Alumnos (administrador) para cerrar el ciclo.");
      if(!res || !res.id) throw new Error("Supabase no confirmó el cierre del ciclo.");
      // Supabase ya quedó cerrado: desde aquí este equipo se limpia y se recarga pase lo que pase.
      // Los grupos compartidos con los otros equipos (sincronización) también se quitan, para que el celular no los conserve.
      try{ await api.rpc("admin_sync_borrar_todo", {}); }catch(eSync){}
      try{ Object.keys(localStorage).filter(function(k){ return k.indexOf("fullstatusSync_v1") === 0; }).forEach(function(k){ localStorage.removeItem(k); }); }catch(eSync2){}
      var excels = escuelas.map(function(e){ return e.driveFileId; }).filter(Boolean);
      if(excelNuevo) await cambiarExcelEscuela(escuelaActual.id, excelNuevo);
      await limpiarEquipo(function(){ return true; });
      guardarCicloLocal({id: res.id, nombre: res.nombre, cerradoEn: res.cerrado_en, excels: excels});
      try{ sessionStorage.setItem(CICLO_RECIEN_KEY, JSON.stringify({id: res.id, nombre: res.nombre, resumen: res.resumen || {}, excelNuevo: !!excelNuevo})); }catch(e){}
      location.reload();
    }catch(e){
      cicloLimpiando = false;
      cicloUI.cerrando = false;
      cicloUI.error = e.message || String(e);
      render();
    }
  }

  // Al abrir: ¿otro equipo ya cerró un ciclo y este todavía tiene sus grupos? (función pública, sin sesión)
  async function revisarCicloRemoto(){
    try{
      if(!navigator.onLine) return;
      var resp = await fetch(SUPABASE_URL_ESCUELAS + "/rest/v1/rpc/ultimo_ciclo_cerrado", {
        method: "POST", headers: {apikey: SUPABASE_CLAVE_PUBLICA, "Content-Type": "application/json"}, body: "{}"
      });
      if(!resp.ok) return;
      var c = await resp.json();
      if(!c || !c.id) return;
      var local = leerCicloLocal();
      if(local && Number(local.id) >= Number(c.id)) return;
      var viejos = gruposDelEquipo().filter(function(g){ return esDelCicloCerrado(g, c.cerrado_en); });
      if(!viejos.length){
        // Equipo sin grupos de ese ciclo: solo se anota que ya está al día.
        guardarCicloLocal({id: c.id, nombre: c.nombre, cerradoEn: c.cerrado_en, excels: local && local.excels ? local.excels : []});
        return;
      }
      cicloRemoto = {ciclo: c, grupos: viejos, trabajando: false, error: ""};
      showToast("El ciclo «" + c.nombre + "» ya se cerró en otro equipo. Revisa la pestaña Grupos.", 8000);
      if(currentTab === "grupos") render();
    }catch(e){ /* sin conexión: se revisa la próxima vez que se abra */ }
  }
  async function respaldarYLimpiarEquipo(){
    var api = window.FullStatusSupabase, c = cicloRemoto && cicloRemoto.ciclo;
    if(!c) return;
    if(!api || !api.rpc){ showToast("Falta cargar supabase-asistencias.js."); return; }
    if(!navigator.onLine){ showToast("Sin conexión: la copia se guarda en línea."); return; }
    cicloRemoto.trabajando = true; cicloRemoto.error = "";
    render();
    try{
      saveState(false); guardarCalificaciones();
      var r = await api.rpc("respaldar_equipo", {p_ciclo_id: c.id, p_equipo: descripcionEquipo(), p_datos: respaldoLocal()});
      if(r && r.sinSesion) throw new Error("sinSesion");
      var excels = escuelas.map(function(e){ return e.driveFileId; }).filter(Boolean);
      var n = await limpiarEquipo(function(g){ return esDelCicloCerrado(g, c.cerrado_en); });
      guardarCicloLocal({id: c.id, nombre: c.nombre, cerradoEn: c.cerrado_en, excels: excels});
      try{ sessionStorage.setItem(CICLO_RECIEN_KEY, JSON.stringify({id: c.id, nombre: c.nombre, equipo: true, grupos: n})); }catch(e){}
      location.reload();
    }catch(e){
      cicloLimpiando = false;
      cicloRemoto.trabajando = false;
      cicloRemoto.error = e.message === "sinSesion" ? "sinSesion" : (e.message || String(e));
      render();
    }
  }

  async function cargarListaCiclos(){
    var api = window.FullStatusSupabase;
    cicloUI.listaCargando = true;
    render();
    try{
      if(!api || !api.rpc) throw new Error("Falta cargar supabase-asistencias.js.");
      var l = await api.rpc("ciclos_cerrados", {});
      cicloUI.lista = l && l.sinSesion ? "sinSesion" : (Array.isArray(l) ? l : []);
    }catch(e){ cicloUI.lista = {error: e.message || String(e)}; }
    cicloUI.listaCargando = false;
    render();
  }
  // PRISMAL MESH (21/dic/2026): VER UN CICLO CERRADO. «Que solo se puedan revisar en el admin»: solo lectura, con la sesión
  // de administrador (RPC ciclo_consultar; FullStatus Student no puede llamarla). Por grupo: calificación de cada unidad
  // (oficial o calculada), etapas, faltas, asistencias del ciclo y exámenes en línea de cada alumno.
  var cicloVista = null;
  function fmtCv(n){ var x = Number(n); return isFinite(x) ? String(Math.round(x * 100) / 100) : "—"; }
  function nombreEtapaCv(t){ t = String(t || ""); return t ? t.charAt(0).toUpperCase() + t.slice(1) : ""; }
  function rpcCiclo(args){
    var api = window.FullStatusSupabase;
    if(!api || !api.rpc) return Promise.reject(new Error("Falta cargar supabase-asistencias.js."));
    if(!navigator.onLine) return Promise.reject(new Error("Sin conexión: el historial se consulta en línea."));
    return api.rpc("ciclo_consultar", args).then(function(d){
      if(d && d.sinSesion) throw new Error("Inicia sesión en «☁ Alumnos» (administrador) para ver el ciclo.");
      return d;
    });
  }
  function abrirCicloVista(id, nombre){
    var v = cicloVista = {id: id, nombre: nombre, grupos: null, sel: "", datos: null, cargando: true, error: "", filtro: ""};
    abrirModal("modalCiclo", "Ciclo " + nombre + " (solo lectura)");
    pintarCicloVista();
    rpcCiclo({p_ciclo_id: id}).then(function(d){ v.grupos = (d && d.grupos) || []; })
      .catch(function(e){ v.error = e.message || String(e); })
      .then(function(){ if(cicloVista === v){ v.cargando = false; pintarCicloVista(); } });
  }
  function cargarGrupoCiclo(sel){
    var v = cicloVista;
    if(!v) return;
    v.sel = sel; v.datos = null; v.error = ""; v.filtro = "";
    var g = sel === "" ? null : v.grupos[Number(sel)];
    if(!g){ pintarCicloVista(); return; }
    v.cargando = true; pintarCicloVista();
    rpcCiclo({p_ciclo_id: v.id, p_grupo: g.grupo, p_materia: g.materia}).then(function(d){ if(cicloVista === v && v.sel === sel) v.datos = d; })
      .catch(function(e){ if(cicloVista === v) v.error = e.message || String(e); })
      .then(function(){ if(cicloVista === v && v.sel === sel){ v.cargando = false; pintarCicloVista(); } });
  }
  function htmlAlumnoCiclo(a){
    var est = a.baja ? '<span class="cv-badge cv-baja">Baja</span>'
      : a.estado === "aprobado" ? '<span class="cv-badge cv-ok">Aprobado</span>' : '<span class="cv-badge cv-mal">Reprobado</span>';
    var h = '<div class="rev-item cv-alumno"><div><b>' + esc(a.nombre) + '</b> <small>' + esc(a.matricula) + '</small> ' + est + '</div><div class="cv-unidades">';
    (a.unidades || []).forEach(function(u){
      var et = (u.etapas || []).length ? u.etapas : (u.etapas_oficiales || []);
      var etapas = et.map(function(e){ return esc(nombreEtapaCv(e.etapa)) + ': ' + fmtCv(e.calificacion); }).join(' → ');
      var marca = u.estado === "aprobada" ? "" : u.estado === "regularizada" ? ' <small class="cv-reg">(regularizada)</small>' : ' <small class="cv-rep">(reprobada)</small>';
      h += '<span class="cv-u cv-' + esc(u.estado) + '">U' + esc(String(u.unidad)) + ': <b>' + fmtCv(u.total) + '</b>' + (u.oficial != null ? ' <small>oficial</small>' : '') +
           (etapas ? ' → ' + etapas : '') + marca + (u.faltas != null ? ' <small>· ' + u.faltas + ' falta(s)' + (u.max_faltas != null ? ' de ' + u.max_faltas + ' permitidas' : '') + '</small>' : '') + '</span>';
    });
    if(!(a.unidades || []).length) h += '<small>Sin calificaciones publicadas.</small>';
    h += '</div>';
    var s = a.asistencias;
    if(s) h += '<small>Asistencia del ciclo: ' + s.P + ' asistencia(s), ' + s.R + ' retardo(s), ' + s.A + ' falta(s)' + (s.J ? ', ' + s.J + ' justificada(s)' : '') + '</small>';
    if((a.examenes || []).length){
      h += '<details class="cv-ex"><summary>' + a.examenes.length + ' examen(es) en línea</summary><ul class="busca-ex">' + a.examenes.map(function(e){
        var mot = e.motivo === "no_presento" ? ' (no presentó)' : e.motivo === "anulado" ? ' (anulado)' : e.motivo === "agotado" ? ' (se acabó el tiempo)' : '';
        return '<li>' + esc(e.examen) + ': ' + e.correctas + '/' + e.total + mot + ' · ' + esc(fechaHoraCorta(e.fecha)) + '</li>';
      }).join('') + '</ul></details>';
    }
    return h + '</div>';
  }
  function htmlListaAlumnosCiclo(){
    var v = cicloVista, al = (v && v.datos && v.datos.alumnos) || [];
    var f = claveIdentidad(v.filtro || "");
    var vis = f ? al.filter(function(a){ return claveIdentidad(a.nombre + " " + a.matricula).indexOf(f) >= 0; }) : al;
    if(!vis.length) return '<p class="empty" style="padding:6px 0;">' + (al.length ? 'Ningún alumno coincide.' : 'Este grupo no tiene alumnos en el historial.') + '</p>';
    return vis.map(htmlAlumnoCiclo).join("");
  }
  function pintarCicloVista(){
    var v = cicloVista, fondo = document.getElementById("modalCiclo");
    if(!v || !fondo) return;
    var cuerpo = fondo.querySelector(".modal-cuerpo"), h = "";
    if(v.error) h += '<p class="exa-aviso error">' + esc(v.error) + '</p>';
    if(v.grupos === null){ cuerpo.innerHTML = h + (v.cargando ? '<p class="helptext">Cargando el ciclo…</p>' : ''); return; }
    if(!v.grupos.length){ cuerpo.innerHTML = h + '<p class="empty">Este ciclo no tiene grupos guardados.</p>'; return; }
    h += '<label class="helptext" for="cvGrupo">Grupo</label><select id="cvGrupo" style="width:100%;margin:4px 0 10px;"><option value="">Elige un grupo…</option>' +
         v.grupos.map(function(g, i){ return '<option value="' + i + '"' + (String(i) === v.sel ? ' selected' : '') + '>' + esc(g.grupo + ' · ' + g.materia + ' (' + g.alumnos + ' alumnos)') + '</option>'; }).join("") + '</select>';
    if(v.sel !== "" && v.cargando) h += '<p class="helptext">Cargando el grupo…</p>';
    if(v.datos){
      var al = v.datos.alumnos || [];
      var bajas = al.filter(function(a){ return a.baja; }).length;
      var rep = al.filter(function(a){ return !a.baja && a.estado !== "aprobado"; }).length;
      h += '<p class="helptext" style="margin-top:0;">' + (al.length - bajas - rep) + ' aprobado(s) · ' + rep + ' reprobado(s)' + (bajas ? ' · ' + bajas + ' baja(s)' : '') +
           '. Calificación de cada unidad (la oficial si la hubo) y, si la reprobó, sus etapas. Solo lectura.</p>';
      h += '<input type="search" id="cvFiltro" placeholder="Buscar alumno o matrícula" value="' + esc(v.filtro) + '">';
      h += '<div id="cvLista">' + htmlListaAlumnosCiclo() + '</div>';
    }
    cuerpo.innerHTML = h;
    var sel = cuerpo.querySelector("#cvGrupo");
    if(sel) sel.addEventListener("change", function(){ cargarGrupoCiclo(sel.value); });
    var fi = cuerpo.querySelector("#cvFiltro");
    if(fi) fi.addEventListener("input", function(){ v.filtro = fi.value; var l = document.getElementById("cvLista"); if(l) l.innerHTML = htmlListaAlumnosCiclo(); });
  }
  // Copia del ciclo en Drive: un JSON con todo lo guardado (descargar_ciclo), junto al Excel de la escuela si se puede.
  async function guardarCicloEnDrive(id, nombre){
    if(ES_APK){ showToast("La copia en Drive se guarda desde la app de Windows."); return; }
    var api = window.FullStatusSupabase;
    cicloUI.drive[id] = {estado: "preparando"};
    render();
    var texto;
    try{
      if(!api || !api.rpc) throw new Error("Falta cargar supabase-asistencias.js.");
      var datos = await api.rpc("descargar_ciclo", {p_ciclo_id: id});
      if(datos && datos.sinSesion) throw new Error("Inicia sesión en ☁ Alumnos (administrador).");
      texto = JSON.stringify(datos);
    }catch(e){ cicloUI.drive[id] = {estado: "error", msg: e.message || String(e)}; render(); return; }
    cicloUI.drive[id] = {estado: "google"};
    render();
    iniciarGoogleDrive(function(token){
      cicloUI.drive[id] = {estado: "subiendo"};
      render();
      subirJsonDrive(token, "FullStatus respaldo ciclo " + nombre + ".json", texto).then(function(arch){
        cicloUI.drive[id] = {estado: "ok", link: arch.webViewLink || ""};
        render();
        showToast("Copia del ciclo guardada en Drive.");
      }).catch(function(err){
        cicloUI.drive[id] = {estado: "error", msg: err.message || String(err)};
        render();
      });
    });
  }
  async function subirJsonDrive(token, nombreArchivo, texto){
    var padre = null;
    try{
      var info = await fetch("https://www.googleapis.com/drive/v3/files/" + encodeURIComponent(GOOGLE_SHEET_ID) + "?fields=parents", {headers: {Authorization: "Bearer " + token}});
      if(info.ok){ var j = await info.json(); if(j && j.parents && j.parents[0]) padre = j.parents[0]; }
    }catch(e){ /* sin carpeta: va a la raíz de Drive */ }
    var meta = {name: nombreArchivo, mimeType: "application/json"};
    if(padre) meta.parents = [padre];
    var limite = "fullstatus" + Date.now();
    var cuerpo = new Blob(["--" + limite + "\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n" + JSON.stringify(meta) +
                           "\r\n--" + limite + "\r\nContent-Type: application/json\r\n\r\n" + texto + "\r\n--" + limite + "--"]);
    var resp;
    if(cuerpo.size < 4800000){
      // Hasta ~5 MB: una sola petición.
      resp = await fetch("https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,webViewLink", {
        method: "POST", headers: {Authorization: "Bearer " + token, "Content-Type": "multipart/related; boundary=" + limite}, body: cuerpo
      });
    } else {
      // Más grande: sesión de subida reanudable.
      var ini = await fetch("https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id,webViewLink", {
        method: "POST",
        headers: {Authorization: "Bearer " + token, "Content-Type": "application/json; charset=UTF-8", "X-Upload-Content-Type": "application/json"},
        body: JSON.stringify(meta)
      });
      var url = ini.ok ? ini.headers.get("Location") : null;
      if(!url) throw new Error("Drive no aceptó la subida (HTTP " + ini.status + ").");
      resp = await fetch(url, {method: "PUT", headers: {"Content-Type": "application/json"}, body: new Blob([texto], {type: "application/json"})});
    }
    if(!resp.ok) throw new Error("No se pudo subir la copia a Drive (HTTP " + resp.status + ").");
    return await resp.json();
  }

  // ---------- Dibujo ----------
  function htmlExcelEscuela(){
    var h = '<div class="ciclo-excel"><span class="helptext" style="margin:0;">Excel de esta escuela: <code>…' + esc(String(GOOGLE_SHEET_ID || "").slice(-8)) + '</code></span>';
    h += '<button class="link-sutil" id="btnCambiarExcel">Cambiar Excel</button></div>';
    var c = excelDeCicloCerrado();
    if(c){
      h += '<div class="ciclo-aviso">Este Excel es el del ciclo <b>' + esc(c.nombre) + '</b>, que ya cerraste. Cámbialo por el del ciclo nuevo (<b>Cambiar Excel</b>) antes de cargar los grupos: si un grupo nuevo se llama igual que una hoja vieja, se mezclarían sus fechas.</div>';
    }
    return h;
  }
  function htmlAvisosCiclo(){
    var h = "", rec = leerCicloRecien();
    if(rec){
      h += '<div class="card ciclo-hecho">';
      if(rec.equipo){
        h += '<h2>Este equipo ya quedó limpio</h2>';
        h += '<p>Se guardó en Supabase una copia de sus ' + num(rec.grupos) + ' grupo(s) del ciclo <b>' + esc(rec.nombre) + '</b> y se quitaron de aquí. Ya puedes cargar los grupos del ciclo nuevo.</p>';
      } else {
        var s = rec.resumen || {}, a = s.archivado || {};
        h += '<div class="eyebrow">Ciclo escolar</div><h2>Ciclo «' + esc(rec.nombre) + '» cerrado</h2>';
        h += '<ul class="ciclo-lista">';
        h += '<li><b>Guardado en el historial de Supabase:</b> ' + num(a.asistencias) + ' asistencias, ' + num(a.calificaciones_unidad) + ' calificaciones por unidad, ' +
             num(a.calificaciones_etapa) + ' de remedial y extraordinarios, ' + num(a.resultados) + ' resultados de examen y la copia de los datos de este equipo.</li>';
        h += '<li><b>Exámenes:</b> ' + num(a.materias) + ' quedaron como banco, desactivados, con sus ' + num(a.preguntas) + ' preguntas.</li>';
        h += '<li><b>Alumnos:</b> ' + num(s.alumnos_desactivados) + ' quedaron inactivos (conservan matrícula y contraseña). Cada uno vuelve a quedar activo solo, en cuanto publiques asistencias de un grupo nuevo donde aparezca.</li>';
        if(s.respaldos_borrados && s.respaldos_borrados.length) h += '<li><b>Respaldos viejos:</b> ' + s.respaldos_borrados.length + ' tabla(s) pasaron al historial y se borraron.</li>';
        h += '</ul>';
        h += '<p class="helptext"><b>Sigue:</b> ' + (rec.excelNuevo ? 'el Excel del ciclo nuevo ya quedó puesto: usa «Cargar archivo institucional desde Drive».' : 'cambia el Excel de esta escuela por el del ciclo nuevo (<b>Cambiar Excel</b>, abajo) y luego «Cargar archivo institucional desde Drive».') +
             ' En tus otros equipos (Windows o APK), FullStatus te pedirá limpiarlos al abrir.</p>';
        h += htmlBotonDrive(rec.id, rec.nombre);
      }
      h += '<div style="margin-top:10px;"><button class="btn secondary" id="btnCicloRecienOk">Entendido</button></div></div>';
    }
    if(cicloRemoto){
      var c = cicloRemoto.ciclo;
      h += '<div class="card ciclo-pendiente"><div class="eyebrow">Ciclo escolar</div><h2>El ciclo «' + esc(c.nombre) + '» ya se cerró</h2>';
      h += '<p>Se cerró el ' + esc(fechaHoraCorta(c.cerrado_en)) + ' desde otro equipo, pero este todavía tiene ' + cicloRemoto.grupos.length + ' grupo(s) de ese ciclo: ' +
           esc(cicloRemoto.grupos.map(function(g){ return g.hoja; }).join(", ")) + '. Supabase ya no acepta sus asistencias ni calificaciones.</p>';
      h += '<p class="helptext">Se guarda una copia de los datos de este equipo en el historial de ese ciclo y luego se quitan aquí. El Excel de Drive no se toca.</p>';
      if(cicloRemoto.error === "sinSesion") h += '<div class="ciclo-aviso">Inicia sesión en ☁ Alumnos (administrador) para guardar la copia antes de limpiar. <button class="link-sutil" id="btnCicloSesion">Iniciar sesión</button></div>';
      else if(cicloRemoto.error) h += '<div class="ciclo-error">' + esc(cicloRemoto.error) + '</div>';
      h += '<button class="btn" id="btnCicloLimpiarEquipo"' + (cicloRemoto.trabajando ? ' disabled' : '') + '>' + (cicloRemoto.trabajando ? 'Guardando copia y limpiando…' : 'Guardar copia y limpiar este equipo') + '</button></div>';
    }
    return h;
  }
  function htmlBotonDrive(id, nombre){
    // PRISMAL MESH (24/dic/2026): en el APK no hay Google Drive (Google no deja iniciar sesión dentro de una app de
    // celular: salía «Acceso bloqueado… Error 400: origin_mismatch»). La copia del ciclo ya está en Supabase; la copia
    // extra en Drive se guarda desde la app de Windows.
    if(ES_APK) return '<div class="ciclo-drive"><span class="helptext">La copia ya quedó guardada en Supabase. Para guardar otra en tu Google Drive, usa «Guardar copia en Drive» en la app de Windows.</span></div>';
    var d = cicloUI.drive[id] || {}, h = '<div class="ciclo-drive">';
    var ocupado = d.estado === "preparando" || d.estado === "subiendo";
    h += '<button class="btn secondary" data-ciclo-drive="' + esc(String(id)) + '" data-ciclo-nombre="' + esc(nombre) + '"' + (ocupado ? ' disabled' : '') + '>' +
         (d.estado === "ok" ? 'Guardar otra copia en Drive' : 'Guardar copia en Drive') + '</button>';
    if(d.estado === "preparando") h += '<span class="helptext"> Preparando la copia…</span>';
    else if(d.estado === "google") h += '<span class="helptext"> Autoriza a Google en la ventana que se abrió (si no aparece, vuelve a apretar el botón).</span>';
    else if(d.estado === "subiendo") h += '<span class="helptext"> Subiendo a Drive…</span>';
    else if(d.estado === "ok") h += '<span class="helptext"> Listo: quedó en Drive, en la carpeta del Excel de la escuela.</span>';
    else if(d.estado === "error") h += '<span class="helptext" style="color:#b91c1c;"> ' + esc(d.msg || "No se pudo guardar en Drive.") + '</span>';
    return h + '</div>';
  }
  // =========================================================
  // MATERIAS (PRISMAL MESH, 22/dic/2026): «¿cómo le hago para revisar las materias en la app de admin?»
  // Pestaña Grupos → «Materias» (Windows y APK), solo para consultar. Junta tres fuentes:
  //  - Supabase `materia_unidades`: las materias dadas de alta y cuántas unidades tiene cada una (las que ofrecen los
  //    exámenes y la app del alumno).
  //  - PROGRAMAS_MATERIA: el programa oficial cargado en la app (unidades con título y fechas que recibe un grupo nuevo).
  //  - Los grupos de este equipo con esa materia y sus unidades.
  // Avisa si una materia de un grupo no está dada de alta en Supabase o si el número de unidades no coincide.
  // No crea grupos: eso se hace después de cerrar el ciclo (el cierre quita todos los grupos del equipo).
  // Materias archivadas (29/dic/2026, «Pedagogía eliminada, las otras archivadas»): `materia_unidades.archivada_en`. Van aparte
  // («Archivadas»), con «Reactivar»; las activas que están en Supabase tienen «Archivar materia». Una archivada no se ofrece
  // para subir exámenes ni al grupo de prueba de la app del alumno; sus exámenes viejos y el historial no se tocan.
  // =========================================================
  var materiasUI = {abierta: false, cargando: false, lista: null, error: "", ver: {}, verArchivadas: false, guardando: ""};
  async function cargarMaterias(){
    var api = window.FullStatusSupabase;
    materiasUI.cargando = true; materiasUI.error = ""; render();
    try{
      if(!api || !api.rest) throw new Error("Falta cargar supabase-asistencias.js.");
      if(!navigator.onLine) throw new Error("Sin conexión: se muestran solo los programas y los grupos de este equipo.");
      var r = await api.rest("materia_unidades?select=materia,nombre,unidades,archivada_en&order=nombre.asc");
      if(r && r.sinSesion){ materiasUI.lista = null; materiasUI.error = "sinSesion"; }
      else materiasUI.lista = Array.isArray(r) ? r : [];
    }catch(e){ materiasUI.lista = null; materiasUI.error = (e && e.message) || String(e); }
    materiasUI.cargando = false; render();
  }
  function materiasParaRevisar(){
    var lista = [], porClave = {};
    function entrada(nombre){
      var prog = programaDeMateria(nombre), k = prog ? "programa:" + PROGRAMAS_MATERIA.indexOf(prog) : claveTexto(nombre);
      if(!k) return null;
      if(!porClave[k]){ porClave[k] = {clave: k, nombre: prog ? prog.materia : String(nombre).trim(), unidades: null, supa: false, programa: prog, grupos: []}; lista.push(porClave[k]); }
      return porClave[k];
    }
    (materiasUI.lista || []).forEach(function(m){
      var e = entrada(m.nombre || m.materia); if(!e) return;
      e.supa = true; e.unidades = Number(m.unidades) || null;
      e.claveSupa = m.materia; e.archivada = !!m.archivada_en; e.archivadaEn = m.archivada_en || null;
      if(!e.programa && m.nombre) e.nombre = m.nombre;
    });
    PROGRAMAS_MATERIA.forEach(function(p){ entrada(p.materia); });
    state.grupos.forEach(function(g){ if(String(g.materia || "").trim()){ var e = entrada(g.materia); if(e) e.grupos.push(g); } });
    lista.sort(function(a, b){
      if(!!a.programa !== !!b.programa) return a.programa ? -1 : 1;   // primero las que tienen programa oficial
      return claveTexto(a.nombre) < claveTexto(b.nombre) ? -1 : 1;
    });
    return lista;
  }
  function htmlMaterias(){
    var h = '<div class="card" id="cardMaterias"><h2>Materias</h2>';
    h += '<p class="helptext" style="margin-top:0;">Las materias dadas de alta, sus unidades y fechas del programa, y qué grupos las llevan.</p>';
    if(!materiasUI.abierta) return h + '<div class="row"><button class="btn secondary" id="btnMateriasVer">Revisar materias</button></div></div>';
    h += '<div class="row"><button class="btn secondary" id="btnMateriasOcultar">Ocultar materias</button>' +
         '<button class="btn secondary" id="btnMateriasRecargar"' + (materiasUI.cargando ? ' disabled' : '') + '>Volver a cargar</button></div>';
    if(materiasUI.cargando) h += '<p class="helptext">Cargando las materias de Supabase…</p>';
    if(materiasUI.error === "sinSesion") h += '<div class="ia-avisos">Inicia sesión en ☁ Alumnos (administrador) para ver también las materias dadas de alta en Supabase. Mientras, se muestran los programas y los grupos de este equipo.</div>';
    else if(materiasUI.error) h += '<div class="ia-avisos">' + esc(materiasUI.error) + '</div>';
    var hayNube = Array.isArray(materiasUI.lista);
    var lista = materiasParaRevisar();
    if(!lista.length) return h + '<p class="empty" style="padding:6px 0;">Todavía no hay materias.</p></div>';
    var activas = lista.filter(function(m){ return !m.archivada; }), archivadas = lista.filter(function(m){ return m.archivada; });
    h += '<div class="mat-lista">';
    activas.forEach(function(m){ h += htmlMateriaItem(m, hayNube); });
    h += '</div>';
    if(archivadas.length){
      h += '<button class="mat-arch-cabeza" id="btnMateriasArchivadas" aria-expanded="' + (materiasUI.verArchivadas ? 'true' : 'false') + '">' +
           (materiasUI.verArchivadas ? '▾' : '▸') + ' Archivadas (' + archivadas.length + ')</button>';
      if(materiasUI.verArchivadas){
        h += '<p class="helptext mat-arch-nota">No se ofrecen para exámenes nuevos ni en la app del alumno. Sus exámenes y el historial siguen guardados.</p>';
        h += '<div class="mat-lista mat-archivadas">';
        archivadas.forEach(function(m){ h += htmlMateriaItem(m, hayNube); });
        h += '</div>';
      }
    }
    return h + '</div>';
  }
  function htmlMateriaItem(m, hayNube){
      var h = '';
      var abierta = !!materiasUI.ver[m.clave], nProg = m.programa ? m.programa.unidades.length : 0;
      var nUn = m.programa ? nProg : (m.unidades || 0);
      var resumen = [];
      if(nUn) resumen.push(nUn + (nUn === 1 ? ' unidad' : ' unidades'));
      resumen.push(m.grupos.length ? m.grupos.length + (m.grupos.length === 1 ? ' grupo' : ' grupos') : 'sin grupos');
      var avisos = [];
      if(hayNube && !m.supa) avisos.push('No está dada de alta en Supabase: los exámenes y la app del alumno no la ofrecen.');
      if(m.archivada && m.grupos.length) avisos.push('Está archivada y un grupo de este equipo la lleva: los exámenes y la app del alumno no la ofrecen. Reactívala si la vas a dar.');
      if(m.supa && m.programa && m.unidades && m.unidades !== nProg) avisos.push('En Supabase tiene ' + m.unidades + ' unidades y el programa tiene ' + nProg + '.');
      h += '<div class="mat-item' + (abierta ? ' abierta' : '') + '">';
      h += '<button class="mat-cabeza" data-materia-ver="' + esc(m.clave) + '" aria-expanded="' + (abierta ? 'true' : 'false') + '">' +
           '<span class="mat-nombre">' + esc(m.nombre) + '</span>' +
           '<span class="mat-resumen">' + (m.archivada ? '<span class="mat-etiqueta mat-etiqueta-arch">Archivada</span>' : '') + (m.programa ? '<span class="mat-etiqueta">Programa oficial</span>' : '') + esc(resumen.join(' · ')) + (avisos.length ? ' <span class="mat-alerta" title="Revisar">!</span>' : '') + '</span></button>';
      if(abierta){
        h += '<div class="mat-detalle">';
        if(m.programa){
          h += '<h4>Unidades del programa</h4><ol class="mat-unidades">';
          m.programa.unidades.forEach(function(u){
            h += '<li><b>' + esc(u.titulo || u.nombre) + '</b> <span class="helptext">' + displayFecha(u.desde) + ' al ' + displayFecha(u.hasta) + '</span></li>';
          });
          h += '</ol><p class="helptext">Un grupo nuevo con esta materia recibe estas unidades solo. Las fechas se cambian en cada grupo: Historial → Unidades y periodos.</p>';
          if(/controladores/.test(claveTexto(m.nombre))) h += '<p class="helptext">Pasar lista con sellos por clase y estaciones.</p>';
        } else {
          h += '<p class="helptext" style="margin-top:0;">' + (m.unidades ? m.unidades + (m.unidades === 1 ? ' unidad' : ' unidades') + ' en Supabase. ' : '') +
               'Sin programa cargado: las unidades y sus fechas se ponen en cada grupo (Historial → Unidades y periodos).</p>';
        }
        var hor = window.FullStatusHorario ? window.FullStatusHorario.resumenMateria(m.nombre) : null;
        h += '<h4>Horario</h4>';
        if(hor && hor.length){
          h += '<ul class="mat-grupos">' + hor.map(function(x){
            return '<li><b>' + esc(x.grupo) + '</b> <span class="helptext">' + esc(x.texto) + ' · ' + esc(window.FullStatusHorario.duracionTxt(x.minutos)) + ' a la semana' +
              (x.sesiones[0] && x.sesiones[0].aula ? ' · ' + esc(x.sesiones[0].aula) : '') + '</span></li>';
          }).join('') + '</ul>';
        } else h += '<p class="helptext" style="margin-top:0;">No está en tu horario. Cárgalo en «Mi horario».</p>';
        h += '<h4>Grupos</h4>';
        if(!m.grupos.length) h += '<p class="helptext" style="margin-top:0;">Ningún grupo de este equipo la lleva todavía.</p>';
        else {
          h += '<ul class="mat-grupos">';
          m.grupos.forEach(function(g){
            var un = (g.unidades || []).length;
            h += '<li><b>' + esc(g.nombre) + '</b> <span class="helptext">' + (g.estudiantes || []).length + ' alumno(s) · ' + un + (un === 1 ? ' unidad' : ' unidades') + '</span></li>';
          });
          h += '</ul>';
        }
        if(avisos.length) h += '<div class="ia-avisos">' + avisos.map(esc).join('<br>') + '</div>';
        if(m.supa && m.claveSupa){
          var ocupado = materiasUI.guardando === m.claveSupa;
          if(m.archivada){
            var cuando = fechaHoraCorta(m.archivadaEn);
            h += '<p class="helptext">Archivada el ' + esc(cuando) + (/\.$/.test(cuando) ? '' : '.') + '</p>';
            h += '<div class="row"><button class="btn secondary" data-materia-archivar="' + esc(m.claveSupa) + '" data-archivar="0"' + (ocupado ? ' disabled' : '') + '>' + (ocupado ? 'Guardando…' : 'Reactivar materia') + '</button></div>';
          } else {
            h += '<div class="row"><button class="link-sutil mat-archivar" data-materia-archivar="' + esc(m.claveSupa) + '" data-archivar="1"' + (ocupado ? ' disabled' : '') + '>' + (ocupado ? 'Guardando…' : 'Archivar materia') + '</button></div>';
          }
        }
        h += '</div>';
      }
      h += '</div>';
      return h;
  }
  function attachMaterias(){
    function en(id, fn){ var el = document.getElementById(id); if(el) el.addEventListener("click", fn); }
    en("btnMateriasVer", function(){ materiasUI.abierta = true; if(materiasUI.lista === null && !materiasUI.cargando) cargarMaterias(); else render(); });
    en("btnMateriasOcultar", function(){ materiasUI.abierta = false; render(); });
    en("btnMateriasRecargar", function(){ cargarMaterias(); });
    document.querySelectorAll("[data-materia-ver]").forEach(function(b){
      b.addEventListener("click", function(){ var k = b.getAttribute("data-materia-ver"); materiasUI.ver[k] = !materiasUI.ver[k]; render(); });
    });
    en("btnMateriasArchivadas", function(){ materiasUI.verArchivadas = !materiasUI.verArchivadas; render(); });
    document.querySelectorAll("[data-materia-archivar]").forEach(function(b){
      b.addEventListener("click", function(){
        var k = b.getAttribute("data-materia-archivar"), archivar = b.getAttribute("data-archivar") === "1";
        var fila = (materiasUI.lista || []).find(function(m){ return m.materia === k; }), nombre = fila ? (fila.nombre || fila.materia) : k;
        if(archivar){
          confirmar("¿Archivar " + nombre + "? Ya no se ofrecerá para exámenes nuevos ni en la app del alumno. Sus exámenes y el historial siguen guardados y la puedes reactivar cuando quieras.",
            function(){ archivarMateria(k, true, nombre); });
        } else archivarMateria(k, false, nombre);
      });
    });
  }
  async function archivarMateria(k, archivar, nombre){
    var api = window.FullStatusSupabase;
    materiasUI.guardando = k; render();
    try{
      if(!api || !api.rest) throw new Error("Falta cargar supabase-asistencias.js.");
      var r = await api.rest("materia_unidades?materia=eq." + encodeURIComponent(k) + "&select=materia", {
        method: "PATCH", headers: {Prefer: "return=representation"}, body: {archivada_en: archivar ? new Date().toISOString() : null}
      });
      if(r && r.sinSesion) throw new Error("Inicia sesión en ☁ Alumnos (administrador).");
      if(!Array.isArray(r) || !r.length) throw new Error("Supabase no dejó cambiarla (¿sesión de administrador?).");
      showToast(archivar ? nombre + " quedó archivada." : nombre + " está activa otra vez.", 3200);
      materiasUI.guardando = "";
      await cargarMaterias();
    }catch(e){
      materiasUI.guardando = ""; render();
      showToast("No se pudo " + (archivar ? "archivar" : "reactivar") + ": " + ((e && e.message) || e), 5000);
    }
  }
  window.addEventListener("fullstatus-sesion-iniciada", function(){ if(materiasUI.abierta) cargarMaterias(); });

  function htmlCicloEscolar(){
    var h = '<div class="card" id="cardCiclo"><h2>Ciclo escolar</h2>';
    var c = leerCicloLocal();
    h += '<p class="helptext" style="margin-top:0;">Cuando termine el último extraordinario, cierra el ciclo: todo queda guardado en el historial y FullStatus queda listo para el ciclo nuevo. Hazlo <b>antes</b> de cargar los grupos nuevos.</p>';
    if(c) h += '<p class="helptext">Último ciclo cerrado: <b>' + esc(c.nombre) + '</b> (' + esc(fechaHoraCorta(c.cerradoEn)) + ').</p>';
    if(!cicloUI.abierto){
      h += '<div class="row"><button class="btn danger" id="btnCicloAbrir">Cerrar ciclo escolar…</button>';
      h += '<button class="btn secondary" id="btnCicloLista">' + (cicloUI.listaAbierta ? 'Ocultar ciclos anteriores' : 'Ciclos anteriores') + '</button></div>';
    } else {
      h += htmlPanelCierre();
    }
    if(cicloUI.listaAbierta) h += htmlListaCiclos();
    return h + '</div>';
  }
  function htmlListaCiclos(){
    var l = cicloUI.lista, h = '<div class="ciclo-paso"><h3>Ciclos anteriores</h3>';
    if(cicloUI.listaCargando || l === null) return h + '<p class="helptext">Cargando…</p></div>';
    if(l === "sinSesion") return h + '<p class="helptext">Inicia sesión en ☁ Alumnos (administrador) para verlos.</p></div>';
    if(!Array.isArray(l)) return h + '<div class="ciclo-error">' + esc(l.error || "No se pudo cargar la lista.") + '</div></div>';
    if(!l.length) return h + '<p class="empty" style="padding:6px 0;">Todavía no se ha cerrado ningún ciclo.</p></div>';
    l.forEach(function(x){
      var a = (x.resumen && x.resumen.archivado) || {};
      h += '<div class="ciclo-item"><b>' + esc(x.nombre) + '</b> <span class="helptext">cerrado el ' + esc(fechaHoraCorta(x.cerrado_en)) + '</span>';
      h += '<div class="helptext" style="margin-top:2px;">' + num(a.asistencias) + ' asistencias · ' + num(a.calificaciones_unidad) + ' calificaciones · ' + num(a.resultados) +
           ' resultados de examen · ' + num(a.alumnos) + ' alumnos · copia de ' + num(x.equipos) + ' equipo(s)</div>';
      h += '<div class="row" style="margin-top:6px;"><button class="btn" data-ciclo-ver="' + esc(String(x.id)) + '" data-ciclo-nombre="' + esc(x.nombre) + '">Ver calificaciones</button></div>';
      h += htmlBotonDrive(x.id, x.nombre) + '</div>';
    });
    return h + '</div>';
  }
  function htmlPanelCierre(){
    var h = '<div class="ciclo-panel">';
    if(cicloUI.cargando) return h + '<p class="helptext">Revisando Supabase…</p></div>';
    if(cicloUI.error === "sinSesion"){
      return h + '<div class="ciclo-aviso">Inicia sesión en ☁ Alumnos (administrador) para cerrar el ciclo. <button class="link-sutil" id="btnCicloSesion">Iniciar sesión</button></div>' +
             '<div class="row"><button class="btn secondary" id="btnCicloRevisar">Volver a revisar</button><button class="btn secondary" id="btnCicloCancelar">Cancelar</button></div></div>';
    }
    var r = cicloUI.resumen;
    if(!r){
      return h + (cicloUI.error ? '<div class="ciclo-error">' + esc(cicloUI.error) + '</div>' : '') +
             '<div class="row"><button class="btn secondary" id="btnCicloRevisar">Volver a revisar</button><button class="btn secondary" id="btnCicloCancelar">Cancelar</button></div></div>';
    }
    var k = r.conteos || {}, intentos = r.intentos_abiertos || [], abiertos = r.examenes_abiertos || [];
    // 1. Revisión
    h += '<div class="ciclo-paso"><h3>1. Revisión</h3>';
    if(intentos.length){
      h += '<div class="ciclo-error"><b>' + intentos.length + ' alumno(s) contestando un examen ahora:</b><ul class="ciclo-lista">' +
           intentos.map(function(i){ return '<li>' + esc(i.alumno) + ' — ' + esc(i.examen) + '</li>'; }).join("") +
           '</ul>Espera a que terminen y vuelve a revisar.</div>';
    }
    if(abiertos.length){
      h += '<div class="ciclo-aviso"><b>Exámenes abiertos o programados:</b><ul class="ciclo-lista">' +
           abiertos.map(function(m){ return '<li>' + esc(m.nombre) + (m.cierra_en ? ' — cierra ' + esc(fechaHoraCorta(m.cierra_en)) : ' — sin hora de cierre') + '</li>'; }).join("") + '</ul>';
      h += '<label class="ciclo-check"><input type="checkbox" id="chkCicloForzar"' + (cicloUI.forzar ? ' checked' : '') + '> Desactivarlos al cerrar el ciclo</label></div>';
    }
    if(!intentos.length && !abiertos.length) h += '<div class="ciclo-ok">No hay exámenes abiertos ni alumnos contestando.</div>';
    h += '<div id="cicloPendientes">' + htmlPendientesCiclo() + '</div>';
    if(cambiosPendientes) h += '<div class="ciclo-aviso">Este equipo tiene cambios sin subir al Excel de Drive. Súbelos antes con «Actualizar en Google Drive» (de todos modos entran a la copia del ciclo).</div>';
    h += '</div>';
    // 2. Qué pasa
    var grupos = gruposDelEquipo();
    h += '<div class="ciclo-paso"><h3>2. Qué se guarda y qué se limpia</h3><div class="ciclo-conteos">';
    h += '<span>Asistencias: <b>' + num(k.asistencias) + '</b></span><span>Calificaciones por unidad: <b>' + num(k.calificaciones) + '</b></span>';
    h += '<span>Remedial y extraordinarios: <b>' + num(k.etapas) + '</b></span><span>Resultados de examen: <b>' + num(k.resultados) + '</b></span>';
    h += '<span>Intentos de examen: <b>' + num(k.intentos) + '</b></span><span>Asignaciones de examen: <b>' + num(k.asignaciones) + '</b></span></div>';
    h += '<ul class="ciclo-lista">';
    h += '<li>Todo eso se guarda en el <b>historial</b> de Supabase con el nombre del ciclo y se vacía para el ciclo nuevo.</li>';
    // 25/dic/2026: los exámenes del ciclo se ARCHIVAN (salen de «Mis exámenes» y quedan en el chip «Archivados»).
    h += '<li><b>Exámenes:</b> los ' + num(k.examenes) + ' (con ' + num(k.preguntas) + ' preguntas) se archivan: salen de «Mis exámenes» y quedan en «Archivados», de donde puedes restaurarlos.</li>';
    h += '<li><b>Clases para alumnos:</b> las que publicaste dejan de verse en la app del alumno; tu biblioteca de «Clases» se queda completa.</li>';
    h += '<li><b>Alumnos:</b> los ' + num(k.alumnos_activos) + ' activos quedan inactivos hasta que aparezcan en un grupo del ciclo nuevo; conservan matrícula y contraseña.</li>';
    if(k.respaldos_viejos) h += '<li><b>Respaldos viejos:</b> ' + num(k.respaldos_viejos) + ' tabla(s) pasan al historial y se borran.</li>';
    h += '<li><b>En este equipo:</b> ' + (grupos.length ? 'se quitan ' + grupos.length + ' grupo(s) (' + esc(grupos.map(function(g){ return g.hoja; }).join(", ")) + ') con sus asistencias y calificaciones, después de guardar una copia' : 'no hay grupos que quitar') + '. El Excel de Drive no se toca.</li>';
    h += '</ul></div>';
    // 3. Datos y confirmación
    h += '<div class="ciclo-paso"><h3>3. Cerrar</h3>';
    h += '<div class="field"><label for="cicloNombre">Nombre del ciclo que se cierra</label><input type="text" id="cicloNombre" maxlength="80" value="' + esc(cicloUI.nombre) + '"></div>';
    h += '<div class="field"><label for="cicloExcel">Excel del ciclo nuevo en Drive (opcional)</label><input type="text" id="cicloExcel" value="' + esc(cicloUI.excel) + '" placeholder="https://docs.google.com/spreadsheets/d/..."></div>';
    h += '<p class="helptext" style="margin-top:-4px;">Si todavía no lo tienes, déjalo vacío y cámbialo después con «Cambiar Excel».</p>';
    h += '<div class="field"><label for="cicloConfirmar">Escribe <b>CERRAR</b> para confirmar</label><input type="text" id="cicloConfirmar" autocomplete="off" value="' + esc(cicloUI.confirmacion) + '"></div>';
    if(cicloUI.error) h += '<div class="ciclo-error">' + esc(cicloUI.error) + '</div>';
    var listo = (cicloUI.confirmacion || "").trim().toUpperCase() === "CERRAR" && !intentos.length && !cicloUI.cerrando;
    h += '<div class="row"><button class="btn danger" id="btnCicloCerrar"' + (listo ? '' : ' disabled') + '>' + (cicloUI.cerrando ? 'Cerrando el ciclo… no cierres FullStatus' : 'Cerrar el ciclo') + '</button>';
    h += '<button class="btn secondary" id="btnCicloCancelar"' + (cicloUI.cerrando ? ' disabled' : '') + '>Cancelar</button></div>';
    return h + '</div></div>';
  }
  function attachCiclo(){
    function en(id, ev, fn){ var el = document.getElementById(id); if(el) el.addEventListener(ev, fn); }
    en("btnCicloAbrir", "click", function(){ cicloUI.abierto = true; cicloUI.confirmacion = ""; cargarResumenCiclo(); });
    en("btnCicloCancelar", "click", function(){ var l = cicloUI.lista, la = cicloUI.listaAbierta, d = cicloUI.drive; cicloUI = nuevoCicloUI(); cicloUI.lista = l; cicloUI.listaAbierta = la; cicloUI.drive = d; render(); });
    en("btnCicloRevisar", "click", function(){ cargarResumenCiclo(); });
    en("btnCicloSesion", "click", function(){ var api = window.FullStatusSupabase; if(api && api.abrir) api.abrir(); });
    en("cicloNombre", "input", function(ev){ cicloUI.nombre = ev.target.value; });
    en("cicloExcel", "input", function(ev){ cicloUI.excel = ev.target.value; });
    en("cicloConfirmar", "input", function(ev){
      cicloUI.confirmacion = ev.target.value;
      var b = document.getElementById("btnCicloCerrar"), r = cicloUI.resumen || {};
      if(b) b.disabled = !(ev.target.value.trim().toUpperCase() === "CERRAR" && !(r.intentos_abiertos || []).length && !cicloUI.cerrando);
    });
    en("chkCicloForzar", "change", function(ev){ cicloUI.forzar = ev.target.checked; });
    en("btnCicloCerrar", "click", function(){ ejecutarCierreCiclo(); });
    en("btnCicloLista", "click", function(){
      cicloUI.listaAbierta = !cicloUI.listaAbierta;
      if(cicloUI.listaAbierta && !Array.isArray(cicloUI.lista)) cargarListaCiclos(); else render();
    });
    en("btnCicloRecienOk", "click", function(){ try{ sessionStorage.removeItem(CICLO_RECIEN_KEY); }catch(e){} render(); });
    en("btnCicloLimpiarEquipo", "click", function(){ respaldarYLimpiarEquipo(); });
    en("btnCambiarExcel", "click", function(){
      pedirTexto("Pega el enlace (o el ID) del Excel de esta escuela en Drive. Para el ciclo nuevo, usa el Excel nuevo:", function(valor){
        var id = extraerIdDrive(valor);
        if(!id){ showToast("Ese enlace no es de un archivo de Drive."); return; }
        if(id === GOOGLE_SHEET_ID){ showToast("Ese ya es el Excel de esta escuela."); return; }
        function aplicar(){
          var p = cambiarExcelEscuela(escuelaActual.id, id);
          showToast("Excel cambiado. Recargando…");
          Promise.resolve(p).then(function(){ location.reload(); });
        }
        if(state.grupos.length) confirmar("Este equipo tiene " + state.grupos.length + " grupo(s) en esta escuela. Con el Excel nuevo, al actualizar en Drive esos grupos se escribirán en él. ¿Cambiar de todos modos?", aplicar, null, {seguro: true});
        else aplicar();
      }, {placeholder: "https://docs.google.com/spreadsheets/d/..."});
    });
    document.querySelectorAll("[data-ciclo-drive]").forEach(function(b){
      b.addEventListener("click", function(){ guardarCicloEnDrive(Number(b.getAttribute("data-ciclo-drive")), b.getAttribute("data-ciclo-nombre") || ""); });
    });
    document.querySelectorAll("[data-ciclo-ver]").forEach(function(b){
      b.addEventListener("click", function(){ abrirCicloVista(Number(b.getAttribute("data-ciclo-ver")), b.getAttribute("data-ciclo-nombre") || ""); });
    });
  }

  // =========================================================
  // EVENTOS
  // =========================================================
  function attachHandlers(){
    attachCiclo();
    attachMaterias();
    // Calificaciones
    var selUnidadCalif = document.getElementById("selUnidadCalif");
    if(selUnidadCalif) selUnidadCalif.addEventListener("change", function(){ calUnidad = selUnidadCalif.value; calEtapa = "ordinario"; render(); });
    var selEtapaCalif = document.getElementById("selEtapaCalif");
    if(selEtapaCalif) selEtapaCalif.addEventListener("change", function(){ calEtapa = selEtapaCalif.value; render(); });
    var btnPubEtapa = document.getElementById("btnPublicarEtapa");
    if(btnPubEtapa) btnPubEtapa.addEventListener("click", async function(){
      var g2 = grupoActivo(), u2 = g2 && unidadCalifActual(g2);
      if(!g2 || !u2 || etapaPublicando || calEtapa === "ordinario") return;
      var api = window.FullStatusSupabase;
      if(!api || !api.rpc){ showToast("Falta cargar supabase-asistencias.js."); return; }
      if(!navigator.onLine){ showToast("Sin conexión: la publicación se hace en línea."); return; }
      var r2 = calcularCalificaciones(g2, u2), et2 = listasEtapasCalif(r2, alumnosConExamenPorEtapa(g2, u2)), etapaId = calEtapa;
      var nombreEtapa = ETAPAS_CALIF.find(function(x){ return x.id === etapaId; }).nombre;
      var payload = armarPayloadEtapa(g2, u2, r2, et2, etapaId);
      etapaPublicando = true; etapaPubMsg = ""; render();
      try{
        var res = await api.rpc("publicar_etapas", {p_payload: payload});
        if(res && res.sinSesion){
          etapaPubMsg = "Inicia sesión en ☁ Alumnos (administrador) para publicar.";
        } else {
          var m = "Listo: " + res.registros + " calificación(es) de " + nombreEtapa + " publicada(s) en " + u2.nombre + " (" + res.aprobados + " aprobaron, " + res.reprobados + " no).";
          if(res.tope != null) m += " Máximo publicado: " + res.tope + " (no sustituye la calificación de la unidad).";
          if(res.sin_match && res.sin_match.length) m += "\nSin alumno en Supabase (no se publicaron): " + res.sin_match.join(", ") + ".";
          if(res.ambiguos && res.ambiguos.length) m += "\nNombre ambiguo (no se publicaron): " + res.ambiguos.join(", ") + ".";
          if(res.sin_materia && res.sin_materia.length) m += "\nEl grupo no tiene materia: no se pudo publicar.";
          if(res.materias_creadas && res.materias_creadas.length) m += "\nSe preparó en Supabase: " + res.materias_creadas.join(", ") + ".";
          etapaPubMsg = m;
        }
      }catch(err){
        etapaPubMsg = "No se pudo publicar: " + (err && err.message || err);
      }
      etapaPublicando = false; render();
    });
    document.querySelectorAll("[data-calif-etapa]").forEach(function(inp){
      function guardarEtapa(){
        var g2 = grupoActivo(), u2 = g2 && unidadCalifActual(g2);
        if(!g2 || !u2) return;
        var b = califBucket(g2.id, u2.id);
        if(!b.etapas) b.etapas = {};
        var etp = inp.getAttribute("data-calif-etapa"), eid = inp.getAttribute("data-estudiante");
        if(!b.etapas[etp]) b.etapas[etp] = {};
        b.etapas[etp][eid] = inp.value;
        guardarCalificaciones();
        programarEtapaAuto(g2.id, u2.id, etp, eid);   // se publica sola (15/dic/2026)
      }
      inp.addEventListener("input", guardarEtapa);
      // Al terminar de escribir se redibuja: el resultado y las etapas siguientes dependen de esta calificación.
      inp.addEventListener("change", function(){ guardarEtapa(); render(); });
    });
    document.querySelectorAll("[data-calif-modo]").forEach(function(sel){
      sel.addEventListener("change", function(){
        var g = grupoActivo(); var u = g && unidadCalifActual(g); if(!u) return;
        var datos = califBucket(g.id, u.id), campo = sel.getAttribute("data-calif-modo");
        if(!datos.cols[campo]) datos.cols[campo] = {};
        datos.cols[campo].modo = sel.value;
        delete datos.cols[campo].autoSellos;   // el profesor lo cambió a mano: los sellos ya no lo tocan
        guardarCalificaciones(); render();
      });
    });
    document.querySelectorAll("[data-calif-max]").forEach(function(inp){
      inp.addEventListener("input", function(){
        var g = grupoActivo(); var u = g && unidadCalifActual(g); if(!u) return;
        var datos = califBucket(g.id, u.id), campo = inp.getAttribute("data-calif-max");
        if(!datos.cols[campo]) datos.cols[campo] = {};
        datos.cols[campo].max = inp.value;
        delete datos.cols[campo].autoSellos;
        guardarCalificaciones(); refrescarTotalesCalif();
      });
    });
    document.querySelectorAll("[data-calif]").forEach(function(inp){
      inp.addEventListener("input", function(){
        var g = grupoActivo(); var u = g && unidadCalifActual(g); if(!u) return;
        var datos = califBucket(g.id, u.id), id = inp.getAttribute("data-estudiante");
        if(!datos.alumnos[id]) datos.alumnos[id] = {};
        datos.alumnos[id][inp.getAttribute("data-calif")] = inp.value;
        if(datos.alumnos[id].oficial != null){ delete datos.alumnos[id].oficial; datos.alumnos[id].oficialQuitado = true; } // lo escrito a mano manda: ese alumno vuelve a calcularse solo y el automático lo respeta
        // Lo escrito a mano manda: esa celda deja de ser automática y el examen ya no la pisa.
        if(inp.getAttribute("data-calif") === "examen" && datos.autoExamen){ delete datos.autoExamen[id]; inp.classList.remove("calif-auto"); inp.removeAttribute("title"); }
        guardarCalificaciones(); refrescarTotalesCalif();
      });
      // Flechas arriba/abajo: pasa a la misma columna de la fila de arriba o de abajo.
      inp.addEventListener("keydown", function(ev){
        if(ev.key !== "ArrowUp" && ev.key !== "ArrowDown") return;
        var fila = inp.closest("tr");
        var vecina = fila && (ev.key === "ArrowUp" ? fila.previousElementSibling : fila.nextElementSibling);
        var destino = vecina && vecina.querySelector('[data-calif="' + inp.getAttribute("data-calif") + '"]');
        if(!destino) return;
        ev.preventDefault();
        destino.focus();
        destino.select();
      });
    });
    var btnActExamenes = document.getElementById("btnActualizarExamenes");
    if(btnActExamenes) btnActExamenes.addEventListener("click", function(){
      examAuto.estado = "idle";
      var g = grupoActivo(); if(g) delete matPorGrupo[g.id];
      render();
    });
    var detModos = document.getElementById("detModosCalif");
    if(detModos) detModos.addEventListener("toggle", function(){ modosCalifAbierto = detModos.open; });
    var detPegar = document.getElementById("detPegarPartic");
    if(detPegar) detPegar.addEventListener("toggle", function(){ pegarPartAbierto = detPegar.open; });
    var txtPegar = document.getElementById("txtPegarPartic");
    if(txtPegar) txtPegar.addEventListener("input", function(){ pegarPartic = txtPegar.value; });
    var btnAplicarPartic = document.getElementById("btnAplicarPartic");
    if(btnAplicarPartic) btnAplicarPartic.addEventListener("click", function(){
      var g2 = grupoActivo(), u2 = g2 && unidadCalifActual(g2);
      if(!g2 || !u2) return;
      var plan = planPegarPartic(g2, txtPegar ? txtPegar.value : pegarPartic);
      pegarPartAbierto = true;
      if(!plan.asig.length){
        pegarPartMsg = "No se asignó nada: no encontré líneas con nombre y número que coincidan con alumnos de este grupo."
          + (plan.sinAlumno.length ? "\nSin alumno en este grupo: " + plan.sinAlumno.join(", ") : "");
        render(); return;
      }
      var datos = califBucket(g2.id, u2.id), pisar = 0;
      plan.asig.forEach(function(a){
        var ant = (datos.alumnos[a.e.id] || {}).partic;
        if(!(ant == null || String(ant).trim() === "") && numCalif(ant) !== a.valor) pisar++;
      });
      function aplicar(){
        plan.asig.forEach(function(a){
          if(!datos.alumnos[a.e.id]) datos.alumnos[a.e.id] = {};
          datos.alumnos[a.e.id].partic = String(a.valor);
        });
        guardarCalificaciones();
        var modo = configColumna(datos, "partic").modo;
        var m = "Listo: " + plan.asig.length + " participaciones asignadas en " + u2.nombre + " de " + g2.nombre + ".";
        if(plan.sinAlumno.length) m += "\nSin alumno en este grupo (no se asignaron): " + plan.sinAlumno.join(", ") + ".";
        if(plan.repetidos.length) m += "\nRepetidos (se usó la primera línea): " + plan.repetidos.join(", ") + ".";
        if(plan.invalidas.length) m += "\nLíneas que no pude leer: " + plan.invalidas.length + ".";
        if(modo !== "escala") m += "\nOjo: la columna Partic. está en modo «" + CALIF_MODOS[modo] + "». Son conteos: cámbiala a «" + CALIF_MODOS.escala + "» para que los puntos se calculen bien.";
        pegarPartMsg = m;
        render();
      }
      if(pisar > 0) confirmar("Ya hay " + pisar + " participación(es) capturada(s) en " + u2.nombre + " que se van a reemplazar. ¿Continuar?", aplicar);
      else aplicar();
    });
    var selModeloCalif = document.getElementById("selModeloCalif");
    if(selModeloCalif) selModeloCalif.addEventListener("change", function(){
      var g = grupoActivo(); if(!g) return;
      if(!califDatos[g.id]) califDatos[g.id] = {};
      califDatos[g.id]._modelo = selModeloCalif.value;
      guardarCalificaciones(); render();
    });
    var selTrabSellos = document.getElementById("selTrabSellos");
    if(selTrabSellos) selTrabSellos.addEventListener("change", function(){
      var g = grupoActivo(); if(!g) return;
      if(!califDatos[g.id]) califDatos[g.id] = {};
      califDatos[g.id]._sellosClase = selTrabSellos.value === "1";
      if(califDatos[g.id]._sellosClase) aplicarSellosAutoGrupo(g);
      guardarCalificaciones(); render();
      showToast(califDatos[g.id]._sellosClase ? "Listo: en Pasar lista aparece «✓ Sellos de la clase»." : "Trabajos en clase vuelve a capturarse a mano.");
    });
    var selMaxFaltas = document.getElementById("selMaxFaltas");
    if(selMaxFaltas) selMaxFaltas.addEventListener("change", function(){
      var g = grupoActivo(); if(!g) return;
      if(!califDatos[g.id]) califDatos[g.id] = {};
      if(selMaxFaltas.value === "") delete califDatos[g.id]._maxFaltas; else califDatos[g.id]._maxFaltas = parseInt(selMaxFaltas.value, 10);
      guardarCalificaciones(); render();
    });
    var btnExtActualizar = document.getElementById("btnExtActualizar");
    if(btnExtActualizar) btnExtActualizar.addEventListener("click", function(){ var g = grupoActivo(); if(g){ cargarExtGrupo(g); render(); } });
    var selFaltasDesde = document.getElementById("selFaltasDesde");
    if(selFaltasDesde) selFaltasDesde.addEventListener("change", function(){
      var g = grupoActivo(); if(!g) return;
      if(!califDatos[g.id]) califDatos[g.id] = {};
      califDatos[g.id]._faltasDesde = parseInt(selFaltasDesde.value, 10);
      guardarCalificaciones(); render();
    });
    var btnPdfCalif = document.getElementById("btnPdfCalif");
    if(btnPdfCalif) btnPdfCalif.addEventListener("click", generarPdfCalificaciones);
    var btnPdfCaptura = document.getElementById("btnPdfCaptura");
    if(btnPdfCaptura) btnPdfCaptura.addEventListener("click", generarPdfCaptura);
    var btnPublicarCalif = document.getElementById("btnPublicarCalif");
    if(btnPublicarCalif) btnPublicarCalif.addEventListener("click", async function(){
      var api = window.FullStatusCalificacionesSupabase;
      if(!api){ showToast("Falta cargar supabase-calificaciones.js."); return; }
      var g = grupoActivo();
      btnPublicarCalif.disabled = true;
      var res = await api.subirAhora();
      btnPublicarCalif.disabled = false;
      if(res.estado === "ok"){
        var sin = (res.datos && res.datos.sin_match) || [];
        showToast("Calificaciones de " + (g ? g.nombre : "el grupo") + " publicadas." + (sin.length ? " Sin matrícula en Supabase: " + sin.join(", ") + "." : ""));
      }
      else if(res.estado === "sinSesion"){ showToast("Inicia sesión para publicar."); if(window.FullStatusSupabase && window.FullStatusSupabase.abrir) window.FullStatusSupabase.abrir(); }
      else if(res.estado === "sinConexion") showToast("Sin conexión: se publicará solo al volver internet.");
      else if(res.estado === "sinGrupo") showToast("No hay un grupo a la vista.");
      else if(res.estado !== "ocupado") showToast(res.error || "No se pudo publicar.");
    });
    var btnCopiarCalif = document.getElementById("btnCopiarCalif");
    if(btnCopiarCalif) btnCopiarCalif.addEventListener("click", function(){
      var g = grupoActivo(); var u = g && unidadCalifActual(g); if(!u) return;
      var r = calcularCalificaciones(g, u);
      var filas = [["Nombre","Asistencias","Faltas","Exámen","Partic.","Extra","Trabajos en clase","Total","Observación"]];
      r.filas.forEach(function(f){
        var d = r.datos.alumnos[f.estudiante.id] || {};
        filas.push([f.estudiante.nombre, f.asist, f.faltas, fmtValor1(d.examen), fmtValor1(d.partic), fmtValor1(d.extra), fmtValor1(d.trab), fmt1(f.total), f.excedeFaltas ? "Reprobado por faltas" : ""]);
      });
      copiarPortapapeles(filas.map(function(fila){ return fila.join("\t"); }).join("\n"));
    });

    // PRISMAL MESH: «Reactivar» = borrar el resultado y el intento de ESE alumno en ESE examen para que lo
    // conteste de nuevo. El resultado anterior se conserva en el servidor (tabla examenes_reactivados).
    var resTablaEl = document.getElementById("resTabla");
    if(resTablaEl) resTablaEl.addEventListener("click", async function(ev){
      var b = ev.target.closest ? ev.target.closest("[data-reactivar]") : null;
      if(!b) return;
      var id = b.getAttribute("data-reactivar");
      var f = resDatos && resDatos.filas.find(function(x){ return String(x.id) === id; });
      if(!f) return;
      var examen = resDatos.nombres[f.materia_id] || "este examen";
      // confirmar() es el cuadro propio de la app: el confirm() nativo deja sin foco los campos en Electron.
      confirmar("Reactivar el examen de " + (f.nombre || f.matricula) + " (" + examen + ", resultado " + f.correctas + " / " + f.total +
        "). Se borra ese resultado y podrá contestarlo de nuevo desde cero; el resultado anterior queda guardado en el servidor. ¿Reactivar?", async function(){
        b.disabled = true;
        try {
          var api = window.FullStatusSupabase;
          if(!api || !api.rpc) throw new Error("Falta cargar supabase-asistencias.js.");
          var res = await api.rpc("reactivar_examen", { p_resultado_id: Number(id) });
          if(res && res.sinSesion) throw new Error("Inicia sesión en ☁ Alumnos (administrador) para reactivar.");
          resDatos.filas = resDatos.filas.filter(function(x){ return String(x.id) !== id; });
          resTablaEl.innerHTML = htmlTablaResultados();
          showToast("Examen reactivado: " + (f.nombre || f.matricula) + " ya puede contestarlo de nuevo.");
        } catch(err){
          b.disabled = false;
          showToast(err.message || "No se pudo reactivar el examen.");
        }
      });
    });
    var btnResActualizar = document.getElementById("btnResActualizar");
    if(btnResActualizar) btnResActualizar.addEventListener("click", cargarResultados);
    var selResMateria = document.getElementById("selResMateria");
    if(selResMateria) selResMateria.addEventListener("change", function(){ resMateria = selResMateria.value; document.getElementById("resTabla").innerHTML = htmlTablaResultados(); });
    var selResGrupo = document.getElementById("selResGrupo");
    if(selResGrupo) selResGrupo.addEventListener("change", function(){ resGrupo = selResGrupo.value; document.getElementById("resTabla").innerHTML = htmlTablaResultados(); });
    var inputResBuscar = document.getElementById("inputResBuscar");
    if(inputResBuscar) inputResBuscar.addEventListener("input", function(){ resBusqueda = inputResBuscar.value; document.getElementById("resTabla").innerHTML = htmlTablaResultados(); });

    var btnAgregarNuevosDrive = document.getElementById("btnAgregarNuevosDrive");
    if(btnAgregarNuevosDrive) btnAgregarNuevosDrive.addEventListener("click", function(){
      if(!navigator.onLine){ showToast("Sin conexión: no se puede leer el Excel de Drive."); return; }
      confirmarExcelDelCiclo(function(){ iniciarGoogleDrive(function(accessToken){
        agregarGruposNuevosDeDrive(accessToken).catch(function(err){
          console.error(err);
          showToast(err.message || "No se pudieron agregar los grupos nuevos.");
        });
      }); });
    });

    var btnCargarGoogle = document.getElementById("btnCargarGoogle");
    if(btnCargarGoogle) btnCargarGoogle.addEventListener("click", function(){
      confirmarExcelDelCiclo(function(){ iniciarGoogleDrive(function(accessToken){
        cargarGruposGoogle(accessToken).catch(function(err){
          console.error(err);
          var estadoEl = document.getElementById("cargarGoogleEstado");
          if(estadoEl) estadoEl.textContent = "";
          showToast(err.message || "No se pudieron cargar los grupos desde Google Sheets.");
        });
      }); });
    });


    var btnEliminarGrupo = document.getElementById("btnEliminarGrupo");
    if(btnEliminarGrupo) btnEliminarGrupo.addEventListener("click", function(){
      var g = grupoActivo(); if(!g) return;
      confirmar('¿Eliminar el grupo "'+g.nombre+'" y todos sus registros de asistencia? También se eliminará su pestaña del Excel institucional en la próxima sincronización. No se puede deshacer.', function(){
      if(!Array.isArray(state.hojasPorEliminar)) state.hojasPorEliminar = [];
      if(!esHojaPlantilla(g.nombre)) state.hojasPorEliminar.push(g.nombre);
      state.grupos = state.grupos.filter(function(x){ return x.id !== g.id; });
      delete state.asistencias[g.id];
      delete state.justificantes[g.id];
      if(state.fechasVacias) delete state.fechasVacias[g.id];
      if(califDatos[g.id]){ delete califDatos[g.id]; guardarCalificaciones(); }
      state.grupoActivoId = state.grupos.length ? state.grupos[0].id : null;
      pasarIndex = null;
      saveState(); render();
      });
    });

    var inputMateria = document.getElementById("inputMateria");
    if(inputMateria) inputMateria.addEventListener("change", function(){
      var g = grupoActivo();
      g.materia = inputMateria.value.trim();
      var n = ponerUnidadesDelPrograma(g);   // p. ej. Controladores Lógicos de Programación: sus 3 unidades
      saveState();
      if(n){ render(); showToast("Se pusieron las " + n + " unidades del programa de «" + g.materia + "» (ver Historial → Unidades y periodos)."); }
    });
    var inputProfesor = document.getElementById("inputProfesor");
    if(inputProfesor) inputProfesor.addEventListener("change", function(){ grupoActivo().profesor = inputProfesor.value.trim(); saveState(); });

    // Importar lista con IA
    var iaArchivo = document.getElementById("iaArchivo");
    if(iaArchivo) iaArchivo.addEventListener("change", function(){ var f = iaArchivo.files && iaArchivo.files[0]; if(f) leerListaConIA(f); });
    var iaElegir = document.getElementById("iaElegir");
    if(iaElegir && iaArchivo) iaElegir.addEventListener("click", function(){ iaArchivo.value = ""; iaArchivo.click(); });
    var iaGrupo = document.getElementById("iaGrupo");
    if(iaGrupo) iaGrupo.addEventListener("change", function(){ if(iaLista){ iaLista.grupo = iaGrupo.value.trim(); render(); } });
    var iaMateria = document.getElementById("iaMateria");
    if(iaMateria) iaMateria.addEventListener("change", function(){ if(iaLista) iaLista.materia = iaMateria.value.trim(); });
    var iaCuenta = function(){
      var el = document.getElementById("iaCuenta"); if(!el || !iaLista) return;
      var m = iaLista.filas.filter(function(f){ return f.incl; }).length, sm = iaLista.filas.filter(function(f){ return f.incl && !f.matricula; }).length;
      el.textContent = m + " marcado(s)" + (sm ? " · " + sm + " sin matrícula" : "");
    };
    document.querySelectorAll("[data-ia-incl]").forEach(function(c){ c.addEventListener("change", function(){ iaLista.filas[+c.getAttribute("data-ia-incl")].incl = c.checked; iaCuenta(); }); });
    document.querySelectorAll("[data-ia-nombre]").forEach(function(c){ c.addEventListener("change", function(){ iaLista.filas[+c.getAttribute("data-ia-nombre")].nombre = c.value.toUpperCase().trim(); c.value = iaLista.filas[+c.getAttribute("data-ia-nombre")].nombre; }); });
    document.querySelectorAll("[data-ia-mat]").forEach(function(c){ c.addEventListener("change", function(){ var v = c.value.replace(/\s+/g, ""); iaLista.filas[+c.getAttribute("data-ia-mat")].matricula = v; c.value = v; c.classList.toggle("ia-falta", !v); iaCuenta(); }); });
    var iaRegistrar = document.getElementById("iaRegistrar");
    if(iaRegistrar) iaRegistrar.addEventListener("change", function(){ if(iaLista) iaLista.registrar = iaRegistrar.checked; });
    var iaCrear = document.getElementById("iaCrearGrupo");
    if(iaCrear) iaCrear.addEventListener("click", function(){ aplicarListaIA("crear"); });
    var iaExist = document.getElementById("iaAgregarExistente");
    if(iaExist) iaExist.addEventListener("click", function(){ aplicarListaIA("existente"); });
    var iaAct = document.getElementById("iaAgregarActivo");
    if(iaAct) iaAct.addEventListener("click", function(){ aplicarListaIA("activo"); });
    var iaDesc = document.getElementById("iaDescartar");
    if(iaDesc) iaDesc.addEventListener("click", function(){ iaLista = null; render(); });

    var btnCrearGrupo = document.getElementById("btnCrearGrupo");
    if(btnCrearGrupo) btnCrearGrupo.addEventListener("click", function(){
      var input = document.getElementById("inputNuevoGrupo");
      var nombre = input.value.trim();
      if(!nombre){ showToast("Escribe un nombre para el grupo."); return; }
      var g = {id: uid(), nombre: nombre, estudiantes: [], materia:"", profesor:""};
      state.hojasPorEliminar = (state.hojasPorEliminar || []).filter(function(n){ return n.trim().toLowerCase() !== nombre.toLowerCase(); });
      state.grupos.push(g);
      state.grupoActivoId = g.id;
      pasarIndex = null;
      saveState(); render();
    });

    // PRISMAL MESH: agrega otra materia a un grupo. Crea una entrada nueva {id, nombre, grupoBase,
    // materia, profesor, estudiantes copiados con id nuevo}. "nombre" es también el nombre de la hoja
    // del Excel institucional (único, máx. 31 caracteres, sin []*?/\:), así que lleva la materia:
    // "7B · INGLÉS VII". "grupoBase" ("7B") es lo que se publica en Supabase como grupo.
    var btnOtraMateria = document.getElementById("btnOtraMateria");
    if(btnOtraMateria) btnOtraMateria.addEventListener("click", function(){
      var input = document.getElementById("inputOtraMateria");
      var materia = input.value.replace(/[\[\]\*\?\/\\:]/g, "").trim();
      if(!materia){ showToast("Escribe el nombre de la materia."); return; }
      var origen = grupoActivo();
      if(!origen) return;
      var base = origen.grupoBase || origen.nombre;
      var candidato = (base + " · " + materia).slice(0, 31).trim();
      var nombre = candidato, n = 2;
      var existe = function(nom){ return state.grupos.some(function(x){ return x.nombre.trim().toLowerCase() === nom.toLowerCase(); }); };
      while(existe(nombre)){ nombre = (candidato.slice(0, 28) + " " + n).slice(0, 31); n++; }
      var nuevo = {
        id: uid(),
        nombre: nombre,
        grupoBase: base,
        materia: materia,
        profesor: origen.profesor || "",
        estudiantes: origen.estudiantes.map(function(est){ return Object.assign({}, est, {id: uid()}); })
      };
      state.hojasPorEliminar = (state.hojasPorEliminar || []).filter(function(h){ return h.trim().toLowerCase() !== nombre.toLowerCase(); });
      var nUni = ponerUnidadesDelPrograma(nuevo);
      state.grupos.push(nuevo);
      state.grupoActivoId = nuevo.id;
      pasarIndex = null;
      saveState(); render();
      showToast("Materia «" + materia + "» agregada a " + base + (nUni ? " con sus " + nUni + " unidades del programa" : "") + ". Su hoja del Excel se crea al actualizar en Drive.");
    });

    var btnAgregarEstudiante = document.getElementById("btnAgregarEstudiante");
    if(btnAgregarEstudiante) btnAgregarEstudiante.addEventListener("click", function(){
      var input = document.getElementById("inputNuevoEstudiante");
      var nombre = input.value.trim().toUpperCase();
      if(!nombre) return;
      grupoActivo().estudiantes.push({id: uid(), nombre: nombre});
      pasarIndex = null;
      saveState(); render();
    });
    var inputNE = document.getElementById("inputNuevoEstudiante");
    if(inputNE) inputNE.addEventListener("keydown", function(ev){ if(ev.key==="Enter") document.getElementById("btnAgregarEstudiante").click(); });

    var btnAgregarVarios = document.getElementById("btnAgregarVarios");
    if(btnAgregarVarios) btnAgregarVarios.addEventListener("click", function(){
      var ta = document.getElementById("textareaBulk");
      var lineas = ta.value.split("\n").map(function(s){return s.trim();}).filter(Boolean);
      if(lineas.length === 0) return;
      var g = grupoActivo();
      lineas.forEach(function(nombre){ g.estudiantes.push({id: uid(), nombre: nombre.toUpperCase()}); });
      ta.value = ""; pasarIndex = null;
      saveState(); render();
      showToast(lineas.length + " estudiante(s) agregado(s).");
    });
    document.querySelectorAll("[data-del-estudiante]").forEach(function(btn){
      btn.addEventListener("click", function(){
        var g = grupoActivo();
        confirmar("¿Quitar a este estudiante del grupo?", function(){
          // PRISMAL MESH (15/dic/2026): se recuerda que lo quitaste tú, para que la revisión automática no lo vuelva a agregar
          // aunque siga inscrito en este grupo en Supabase (se sincroniza con tus otros equipos dentro del grupo).
          var quitado = g.estudiantes.find(function(e){ return e.id === btn.getAttribute("data-del-estudiante"); });
          if(quitado){
            if(!Array.isArray(g.alumnosQuitados)) g.alumnosQuitados = [];
            var kq = tokensNombre(quitado.nombre).sort().join(" ");
            if(kq && g.alumnosQuitados.indexOf(kq) < 0) g.alumnosQuitados.push(kq);
          }
          g.estudiantes = g.estudiantes.filter(function(e){ return e.id !== btn.getAttribute("data-del-estudiante"); });
          pasarIndex = null;
          saveState(); render();
        });
      });
    });

    // PRISMAL MESH: editar / agregar la matrícula de un alumno (Grupos → Estudiantes de ...).
    document.querySelectorAll("[data-editar-mat]").forEach(function(btn){
      btn.addEventListener("click", function(){
        var g = grupoActivo();
        if(!g) return;
        matEdit = { gid: g.id, eid: btn.getAttribute("data-editar-mat") };
        matFoco = true;
        render();
      });
    });
    document.querySelectorAll("[data-cancelar-mat]").forEach(function(btn){
      btn.addEventListener("click", function(){ matEdit = null; render(); });
    });
    var inputMat = document.getElementById("inputMatricula");
    if(inputMat){
      inputMat.addEventListener("input", function(){ if(matEdit) matEdit.valor = inputMat.value; });
      inputMat.addEventListener("keydown", function(ev){
        if(ev.key === "Enter"){ ev.preventDefault(); var b = document.querySelector("[data-guardar-mat]"); if(b) b.click(); }
        else if(ev.key === "Escape"){ matEdit = null; render(); }
      });
      if(matFoco){ matFoco = false; inputMat.focus(); inputMat.select(); }
    }
    document.querySelectorAll("[data-guardar-mat]").forEach(function(btn){
      btn.addEventListener("click", function(){
        var g = grupoActivo();
        var est = g && g.estudiantes.find(function(e){ return e.id === btn.getAttribute("data-guardar-mat"); });
        if(!g || !est || matGuardando) return;
        var campo = document.getElementById("inputMatricula");
        var nueva = String(campo ? campo.value : "").replace(/\s+/g, "");
        if(!nueva){ showToast("Escribe la matrícula (sin espacios)."); return; }
        var cacheG = matPorGrupo[g.id];
        var fila = cacheG && cacheG.estado === "ok" ? cacheG.filas[est.id] : null;
        var anterior = fila && fila.estado === "ok" ? fila.matricula : "";
        if(nueva === anterior){ matEdit = null; render(); return; }
        function enviar(){ guardarMatricula(g, est, anterior, nueva); }
        if(anterior){
          confirmar("Vas a cambiar la matrícula de " + est.nombre + " de " + anterior + " a " + nueva + ". Se actualizará también su historial en Supabase (asistencias, calificaciones y exámenes). ¿Continuar?", enviar);
        } else enviar();
      });
    });

    // Pasar lista
    var inputFecha = document.getElementById("inputFechaLista");
    if(inputFecha) inputFecha.addEventListener("change", function(){
      var fecha = inputFecha.value;
      if(!fecha){ render(); return; }
      var g = grupoActivo();
      var yaExiste = g && fechaTieneMarcas(g.id, fecha);
      var continuar = function(){
        pasarFecha = fecha;
        pasarIndex = null;
        pasarViewMode = pasarViewMode === "sellos" ? "sellos" : "card";
        pasarSegundaLista = null;
        pasarSegundaIndex = null;
        render();
      };
      if(!yaExiste && g){
        confirmar('¿Agregar el '+displayFecha(fecha)+' como una nueva fecha de asistencia para "'+g.nombre+'"?', continuar, function(){ render(); });
        return;
      }
      continuar();
    });
    // Sellos por clase y estaciones (PLC)
    function guardarSellos(g){ aplicarSellosAutoGrupo(g); guardarCalificaciones(); render(); }
    var btnVistaSellos = document.getElementById("btnVistaSellos");
    if(btnVistaSellos) btnVistaSellos.addEventListener("click", function(){ pasarViewMode = pasarViewMode === "sellos" ? "card" : "sellos"; render(); });
    document.querySelectorAll("[data-sello]").forEach(function(b){
      b.addEventListener("click", function(){
        var g = grupoActivo(); if(!g) return;
        var s = sellosDelGrupo(g, true), id = b.getAttribute("data-sello"), v = b.getAttribute("data-val");
        var dia = s[pasarFecha] || (s[pasarFecha] = {}), x = dia[id] || {};
        if(x.e === v){ delete x.e; } else { x.e = v; }
        if(x.e || x.n) dia[id] = x; else delete dia[id];
        if(!Object.keys(dia).length) delete s[pasarFecha];
        guardarSellos(g);
      });
    });
    document.querySelectorAll("[data-sello-nota]").forEach(function(b){
      b.addEventListener("click", function(){
        var g = grupoActivo(); if(!g) return;
        var id = b.getAttribute("data-sello-nota"), e = g.estudiantes.find(function(x){ return x.id === id; });
        var s = sellosDelGrupo(g, true), x = (s[pasarFecha] || {})[id] || {};
        pedirTexto("Nota del entregable de " + (e ? e.nombre : "este alumno") + " (" + displayFecha(pasarFecha) + "):", function(valor){
          var dia = s[pasarFecha] || (s[pasarFecha] = {}), y = dia[id] || {};
          var t = String(valor || "").trim().slice(0, 200);
          if(t) y.n = t; else delete y.n;
          if(y.e || y.n) dia[id] = y; else delete dia[id];
          if(!Object.keys(dia).length) delete s[pasarFecha];
          guardarSellos(g);
        }, {valor: x.n || "", placeholder: "Ej. le faltó el diagrama de conexión"});
      });
    });
    document.querySelectorAll("[data-estacion-de]").forEach(function(sel){
      sel.addEventListener("change", function(){
        var g = grupoActivo(); if(!g) return;
        var est = estacionesDelGrupo(g, true), id = sel.getAttribute("data-estacion-de"), n = parseInt(sel.value, 10);
        if(n >= 1 && n <= 5) est[id] = n; else delete est[id];
        guardarCalificaciones(); render();
      });
    });
    document.querySelectorAll("[data-est-todos]").forEach(function(b){
      b.addEventListener("click", function(){
        var g = grupoActivo(); if(!g) return;
        var n = parseInt(b.getAttribute("data-est-todos"), 10), v = b.getAttribute("data-val");
        var est = estacionesDelGrupo(g, false), s = sellosDelGrupo(g, true), dia = s[pasarFecha] || (s[pasarFecha] = {});
        g.estudiantes.forEach(function(e){ if(est[e.id] === n){ var x = dia[e.id] || {}; x.e = v; dia[e.id] = x; } });
        guardarSellos(g);
      });
    });
    var btnSellosTodos = document.getElementById("btnSellosTodos");
    if(btnSellosTodos) btnSellosTodos.addEventListener("click", function(){
      var g = grupoActivo(); if(!g) return;
      var s = sellosDelGrupo(g, true), dia = s[pasarFecha] || (s[pasarFecha] = {}), asis = leerAsistenciaBucket(g.id, pasarFecha);
      g.estudiantes.forEach(function(e){ var x = dia[e.id] || {}; if(!x.e && asis[e.id] !== "A"){ x.e = "C"; dia[e.id] = x; } });
      if(!Object.keys(dia).length) delete s[pasarFecha];
      guardarSellos(g);
    });
    var btnToggleVista = document.getElementById("btnToggleVista");
    if(btnToggleVista) btnToggleVista.addEventListener("click", function(){
      pasarViewMode = pasarViewMode === "card" ? "list" : "card";
      render();
    });
    document.querySelectorAll("[data-marcar]").forEach(function(btn){
      btn.addEventListener("click", function(){
        var g = grupoActivo();
        var bucket = ensureAsistenciaBucket(g.id, pasarFecha);
        var est = g.estudiantes[pasarIndex];
        bucket[est.id] = btn.getAttribute("data-marcar");
        pasarIndex++;
        saveState();
        if(pasarIndex >= g.estudiantes.length) autoSincronizarCambios();
        render();
      });
    });
    var btnAnterior = document.getElementById("btnAnterior");
    if(btnAnterior) btnAnterior.addEventListener("click", function(){ if(pasarIndex>0){ pasarIndex--; render(); } });
    var btnSaltar = document.getElementById("btnSaltar");
    if(btnSaltar) btnSaltar.addEventListener("click", function(){
      var g = grupoActivo();
      pasarIndex++;
      if(g && pasarIndex >= g.estudiantes.length) autoSincronizarCambios();
      render();
    });
    var btnSegundoPase = document.getElementById("btnSegundoPase");
    if(btnSegundoPase) btnSegundoPase.addEventListener("click", function(){
      var g = grupoActivo();
      var bucket = leerAsistenciaBucket(g.id, pasarFecha);
      pasarSegundaLista = g.estudiantes.filter(function(e){ return bucket[e.id] === "A"; }).map(function(e){ return e.id; });
      pasarSegundaIndex = 0;
      pasarViewMode = "segunda";
      render();
    });
    document.querySelectorAll("[data-marcar-segunda]").forEach(function(btn){
      btn.addEventListener("click", function(){
        var g = grupoActivo();
        var bucket = ensureAsistenciaBucket(g.id, pasarFecha);
        var estId = pasarSegundaLista[pasarSegundaIndex];
        bucket[estId] = btn.getAttribute("data-marcar-segunda");
        pasarSegundaIndex++;
        saveState();
        if(pasarSegundaIndex >= pasarSegundaLista.length) autoSincronizarCambios();
        render();
      });
    });
    var btnAnteriorSegunda = document.getElementById("btnAnteriorSegunda");
    if(btnAnteriorSegunda) btnAnteriorSegunda.addEventListener("click", function(){ if(pasarSegundaIndex>0){ pasarSegundaIndex--; render(); } });
    var btnSaltarSegunda = document.getElementById("btnSaltarSegunda");
    if(btnSaltarSegunda) btnSaltarSegunda.addEventListener("click", function(){
      pasarSegundaIndex++;
      if(pasarSegundaLista && pasarSegundaIndex >= pasarSegundaLista.length) autoSincronizarCambios();
      render();
    });
    var btnVolverResumen = document.getElementById("btnVolverResumen");
    if(btnVolverResumen) btnVolverResumen.addEventListener("click", function(){ pasarViewMode = "card"; render(); });
    var btnRevisarLista = document.getElementById("btnRevisarLista");
    if(btnRevisarLista) btnRevisarLista.addEventListener("click", function(){ pasarViewMode = "list"; render(); });
    var btnReiniciarLista = document.getElementById("btnReiniciarLista");
    if(btnReiniciarLista) btnReiniciarLista.addEventListener("click", function(){
      pasarIndex = 0;
      pasarViewMode = "card";
      pasarSegundaLista = null;
      pasarSegundaIndex = null;
      render();
    });
    var btnToggleMat = document.getElementById("btnToggleMatriculas");
    if(btnToggleMat) btnToggleMat.addEventListener("click", function(){
      matVisible = !matVisible;
      try { localStorage.setItem("fsMatriculasVisible", matVisible ? "1" : "0"); } catch(e){}
      render();
    });
    var selMatFiltro = document.getElementById("selMatFiltro");
    if(selMatFiltro) selMatFiltro.addEventListener("change", function(){ matFiltro = selMatFiltro.value; render(); });
    var detCuentas = document.getElementById("detCuentas");
    if(detCuentas) detCuentas.addEventListener("toggle", function(){
      if(detCuentas.open !== cuentasAbierto){ cuentasAbierto = detCuentas.open; render(); }
    });
    var btnRefCuentas = document.getElementById("btnRefrescarCuentas");
    if(btnRefCuentas) btnRefCuentas.addEventListener("click", function(){
      var g = grupoActivo(); if(g){ delete matPorGrupo[g.id]; render(); }
    });
    // Llama a una función de Supabase con la sesión de administrador y refresca la sección.
    async function accionCuentas(nombreRpc, cuerpo, aviso){
      var g = grupoActivo();
      try {
        var api = window.FullStatusSupabase;
        if(!api || !api.rpc) throw new Error("Falta cargar supabase-asistencias.js.");
        var res = await api.rpc(nombreRpc, cuerpo);
        if(res && res.sinSesion) throw new Error("Inicia sesión en ☁ Alumnos (administrador).");
        if(g) delete matPorGrupo[g.id];
        render();
        showToast(aviso);
      } catch(err){ showToast(err.message || "No se pudo completar la acción."); }
    }
    document.querySelectorAll("[data-reset-pass]").forEach(function(b){
      b.addEventListener("click", function(){
        var matricula = b.getAttribute("data-reset-pass"), nombre = b.getAttribute("data-nombre");
        confirmar("Restablecer la contraseña de " + nombre + " (" + matricula + "). Se borra su contraseña actual y podrá crear una nueva desde la app. ¿Continuar?", function(){
          accionCuentas("restablecer_contrasena", { p_matricula: matricula }, "Contraseña de " + nombre + " restablecida: ya puede crear una nueva.");
        });
      });
    });
    document.querySelectorAll("[data-hab-pass]").forEach(function(b){
      b.addEventListener("click", function(){
        var habilitar = b.getAttribute("data-valor") === "1";
        accionCuentas("habilitar_registro", { p_matriculas: [b.getAttribute("data-hab-pass")], p_habilitar: habilitar }, habilitar ? "Registro habilitado." : "Registro cerrado.");
      });
    });
    var btnHabTodos = document.getElementById("btnHabilitarTodos");
    if(btnHabTodos) btnHabTodos.addEventListener("click", function(){
      var lista = btnHabTodos.getAttribute("data-matriculas").split(",");
      confirmar("Habilitar el registro de contraseña a " + lista.length + " alumno(s) sin contraseña de este grupo. ¿Continuar?", function(){
        accionCuentas("habilitar_registro", { p_matriculas: lista, p_habilitar: true }, "Registro habilitado a " + lista.length + " alumno(s).");
      });
    });
    var btnRefMat = document.getElementById("btnRefrescarMatriculas");
    if(btnRefMat) btnRefMat.addEventListener("click", function(){
      var g = grupoActivo();
      if(g){ delete matPorGrupo[g.id]; render(); }
    });
    document.querySelectorAll("[data-chip]").forEach(function(chip){
      chip.addEventListener("click", function(){
        var g = grupoActivo();
        var bucket = ensureAsistenciaBucket(g.id, pasarFecha);
        var estId = chip.getAttribute("data-estudiante"), estado = chip.getAttribute("data-estado");
        if(bucket[estId] === estado) delete bucket[estId]; else bucket[estId] = estado;
        // Si ya no queda ninguna marca, la fecha deja de existir (no queda columna vacía).
        if(Object.keys(bucket).length === 0) delete state.asistencias[g.id][pasarFecha];
        saveState(); render();
      });
    });

    // Historial
    var selUnidadHistorial = document.getElementById("selUnidadHistorial");
    if(selUnidadHistorial) selUnidadHistorial.addEventListener("change", function(){ histUnidad = selUnidadHistorial.value; render(); });
    var btnUnidadesPrograma = document.getElementById("btnUnidadesPrograma");
    if(btnUnidadesPrograma) btnUnidadesPrograma.addEventListener("click", function(){
      var g = grupoActivo(); if(!g) return;
      var n = ponerUnidadesDelPrograma(g);
      saveState(false); render();
      if(n) showToast("Se pusieron las " + n + " unidades del programa.");
    });
    var btnAgregarUnidad = document.getElementById("btnAgregarUnidad");
    if(btnAgregarUnidad) btnAgregarUnidad.addEventListener("click", function(){
      var g = grupoActivo();
      var desde = document.getElementById("unidadDesde").value;
      var hasta = document.getElementById("unidadHasta").value;
      var nombre = document.getElementById("unidadNombre").value.trim() || "Unidad "+(unidadesDelGrupo(g).length+1);
      if(!desde || !hasta){ showToast("Elige las fechas de inicio y fin de la unidad."); return; }
      if(hasta < desde){ showToast("La fecha final no puede ser anterior a la inicial."); return; }
      var empalmada = unidadesDelGrupo(g).find(function(u){ return desde <= u.hasta && hasta >= u.desde; });
      if(empalmada){ showToast("Se empalma con "+empalmada.nombre+" ("+displayFecha(empalmada.desde)+" - "+displayFecha(empalmada.hasta)+")."); return; }
      if(!Array.isArray(g.unidades)) g.unidades = [];
      var nuevaU = {id: uid(), nombre: nombre, desde: desde, hasta: hasta};
      g.unidades.push(nuevaU);
      var recuperada = recuperarCalifQuitada(g, nuevaU);
      saveState(false); // las unidades no afectan al Excel
      render();
      showToast(recuperada ? "Unidad agregada con las calificaciones de la «" + nombre + "» que quitaste." : "Unidad agregada.");
    });
    document.querySelectorAll("[data-quitar-unidad]").forEach(function(btn){
      btn.addEventListener("click", function(){
        var g = grupoActivo();
        var id = btn.getAttribute("data-quitar-unidad");
        var u0 = (g.unidades || []).find(function(u){ return u.id === id; });
        var b0 = califDatos[g.id] && califDatos[g.id][id];
        var conCalif = !!(u0 && b0 && b0.alumnos && Object.keys(b0.alumnos).length);
        confirmar("¿Quitar esta unidad? Las fechas registradas no se borran." + (conCalif ? " Sus calificaciones se guardan: si vuelves a crear una unidad llamada «" + u0.nombre + "», pasan solas a la nueva." : ""), function(){
          if(conCalif){ b0._quitada = {nombre: u0.nombre, desde: u0.desde, hasta: u0.hasta, en: new Date().toISOString()}; guardarCalificaciones(); }
          g.unidades = (g.unidades || []).filter(function(u){ return u.id !== id; });
          if(histUnidad === id) histUnidad = "";
          saveState(false);
          render();
          showToast("Unidad quitada.");
        });
      });
    });
    var hd = document.getElementById("histDesde");
    if(hd) hd.addEventListener("change", function(){ histDesde = hd.value; render(); });
    var hh = document.getElementById("histHasta");
    if(hh) hh.addEventListener("change", function(){ histHasta = hh.value; render(); });
    var btnLimpiarFiltro = document.getElementById("btnLimpiarFiltro");
    if(btnLimpiarFiltro) btnLimpiarFiltro.addEventListener("click", function(){ histDesde=""; histHasta=""; histUnidad=""; render(); });
    var btnCambiarFecha = document.getElementById("btnCambiarFecha");
    if(btnCambiarFecha) btnCambiarFecha.addEventListener("click", function(){
      var g = grupoActivo();
      var fechaVieja = document.getElementById("selFechaEditar").value;
      var fechaNueva = document.getElementById("inputFechaEditarNueva").value;
      if(!fechaNueva){ showToast("Elige la nueva fecha en el calendario."); return; }
      if(fechaNueva === fechaVieja){ showToast("Es la misma fecha."); return; }
      if(fechaTieneMarcas(g.id, fechaNueva)){
        showToast("Ya existe el "+displayFecha(fechaNueva)+" con datos. Elimínalo primero si quieres reemplazarlo.");
        return;
      }
      confirmar('¿Cambiar el '+displayFecha(fechaVieja)+' por el '+displayFecha(fechaNueva)+' en "'+g.nombre+'"?', function(){
      state.asistencias[g.id][fechaNueva] = state.asistencias[g.id][fechaVieja] || {};
      delete state.asistencias[g.id][fechaVieja];
      if(state.fechasVacias && state.fechasVacias[g.id] && state.fechasVacias[g.id][fechaVieja]){
        delete state.fechasVacias[g.id][fechaVieja];
        state.fechasVacias[g.id][fechaNueva] = true;
      }
      if(pasarFecha === fechaVieja) pasarFecha = fechaNueva;
      saveState(); render();
      renombrarFechaDelExcelInstitucional(g.nombre, fechaVieja, fechaNueva).then(function(){
        showToast("Fecha actualizada a "+displayFecha(fechaNueva)+".");
        autoSincronizarCambios();
      });
      });
    });
    var btnEliminarFecha = document.getElementById("btnEliminarFecha");
    if(btnEliminarFecha) btnEliminarFecha.addEventListener("click", function(){
      var g = grupoActivo();
      var fecha = document.getElementById("selFechaEditar").value;
      confirmar('¿Eliminar por completo el '+displayFecha(fecha)+' de "'+g.nombre+'"? Se recorrerán las fechas siguientes en el Excel institucional para no dejar columnas vacías. No se puede deshacer.', function(){
      delete state.asistencias[g.id][fecha];
      if(state.fechasVacias && state.fechasVacias[g.id]) delete state.fechasVacias[g.id][fecha];
      saveState(); render();
      eliminarFechaDelExcelInstitucional(g.nombre, fecha).then(function(){
        showToast("Fecha "+displayFecha(fecha)+" eliminada y columnas recorridas en el Excel.");
        autoSincronizarCambios();
      });
      });
    });
    document.querySelectorAll("[data-justificar]").forEach(function(celda){
      celda.addEventListener("click", function(){
        var g = grupoActivo();
        var estId = celda.getAttribute("data-estudiante"), fecha = celda.getAttribute("data-fecha");
        var est = g.estudiantes.find(function(e){ return e.id === estId; });
        var nombre = est ? est.nombre : "";
        if(esJustificada(g.id, fecha, estId)){
          confirmar('¿Quitar el justificante de '+nombre+' del '+displayFecha(fecha)+'? Volverá a contar como falta.', function(){
            delete state.justificantes[g.id][fecha][estId];
            saveState(); render();
            showToast("Justificante quitado.");
            autoSincronizarCambios();
          });
          return;
        }
        pedirTexto('¿Marcar la falta de '+nombre+' del '+displayFecha(fecha)+' como justificada? Contará como asistencia. Motivo (opcional):', function(nota){
          var bucket = ensureJustificantesBucket(g.id, fecha);
          bucket[estId] = {nota: nota.trim()};
          saveState(); render();
          showToast("Falta marcada como justificada.");
          autoSincronizarCambios();
        });
      });
    });
    document.querySelectorAll("[data-quitar-justificante]").forEach(function(btn){
      btn.addEventListener("click", function(){
        var g = grupoActivo();
        var estId = btn.getAttribute("data-estudiante"), fecha = btn.getAttribute("data-fecha");
        confirmar("¿Quitar este justificante? Volverá a contar como falta.", function(){
          if(state.justificantes[g.id] && state.justificantes[g.id][fecha]) delete state.justificantes[g.id][fecha][estId];
          saveState(); render();
          showToast("Justificante quitado.");
          autoSincronizarCambios();
        });
      });
    });
    var btnCopiarExcel = document.getElementById("btnCopiarExcel");
    if(btnCopiarExcel) btnCopiarExcel.addEventListener("click", function(){
      var rows = construirMatrizActiva();
      copiarPortapapeles(rows.map(function(r){ return r.join("\t"); }).join("\n"));
    });
    var btnDescargarXlsx = document.getElementById("btnDescargarXlsx");
    if(btnDescargarXlsx) btnDescargarXlsx.addEventListener("click", descargarXlsxCompleto);
  }

  // =========================================================
  // CONEXIÓN
  // =========================================================
  function updateConn(){
    var ind = document.getElementById("connIndicator"), txt = document.getElementById("connText");
    if(!ind || !txt) return;
    var caja = ind.parentNode;
    var enLinea = navigator.onLine;
    caja.classList.toggle("offline", !enLinea);
    caja.classList.toggle("pendiente", enLinea && cambiosPendientes);
    caja.classList.toggle("sincronizando", enLinea && sincronizando);
    if(ES_APK){
      caja.title = "Sincronizar ahora con la app de Windows";
      txt.textContent = !enLinea ? "Sin conexión · se guarda en el celular"
        : (typeof syncEstado !== "undefined" && syncEstado && syncEstado.enCurso) ? "Sincronizando…"
        : (typeof syncEstado !== "undefined" && syncEstado && syncEstado.estado === "ok") ? "Sincronizado " + textoHoraSync(syncEstado.ultima)
        : "En línea · se comparte con tus equipos";
      return;
    }
    if(enLinea && sincronizando){ txt.textContent = "Subiendo al Excel…"; caja.title = "Subiendo tus cambios al Excel de Drive"; return; }
    if(!enLinea) txt.textContent = cambiosPendientes ? "Sin conexión · Excel por subir" : "Sin conexión";
    else txt.textContent = cambiosPendientes ? "Excel: subir cambios" : "Excel al día";
    caja.title = !enLinea ? "Tus datos se guardan en este equipo y se suben al Excel de Drive al volver internet."
      : cambiosPendientes ? "Hay cambios que todavía no están en el Excel de Drive: clic para subirlos ahora (también se suben solos)."
      : "El Excel de Drive tiene todos tus cambios. Clic para volver a subirlo.";
  }
  window.addEventListener("online", function(){ updateConn(); sincronizarPendientes(); });
  window.addEventListener("offline", updateConn);

  // =========================================================
  // INICIO
  // =========================================================
  document.querySelectorAll("nav.tabs button").forEach(function(b){
    b.addEventListener("click", function(){ setTab(b.dataset.tab); });
  });
  if(!state.grupoActivoId && state.grupos.length) state.grupoActivoId = state.grupos[0].id;
  updateConn();
  // Dispara la carga de Google Identity Services desde el arranque (no bloqueante):
  // así, para cuando el usuario llegue a pulsar "Cargar desde Drive", la librería
  // ya suele estar lista. Si falla aquí, se reintentará automáticamente en el
  // primer clic (asegurarGoogleIdentity reutiliza/relanza la carga).
  // Botón con la escuela actual: al pulsarlo se vuelve a la pantalla de inicio.
  (function(){
    // Va debajo del logo (encabezado único, 14/dic/2026); si no existe ese lugar, en la barra de estado como antes.
    var conn = document.getElementById("escuelaLinea") || document.querySelector(".conn");
    if(!conn) return;
    var btn = document.createElement("button");
    btn.className = "btn-escuela";
    btn.textContent = escuelaActual.nombre + " ▾";
    // PRISMAL MESH: el botón muestra el nombre COMPLETO de la escuela (ya no se corta con «…»; ver .btn-escuela en styles.css).
    btn.title = escuelaActual.nombre + " — clic para cambiar de escuela";
    btn.addEventListener("click", function(){
      try{ sessionStorage.removeItem(ESCUELA_SESION_KEY); }catch(e){}
      location.reload();
    });
    conn.insertBefore(btn, conn.firstChild);
    traerNombresEscuelas().then(function(rem){
      if(!adoptarNombresEscuelas(escuelas, rem)) return;
      guardarEscuelas(escuelas);
      btn.textContent = escuelaActual.nombre + " ▾";
      btn.title = escuelaActual.nombre + " — clic para cambiar de escuela";
      document.title = "FullStatus — " + escuelaActual.nombre;
    });
  })();
  // =========================================================
  // SINCRONIZACIÓN ENTRE EQUIPOS (14/dic/2026, PRISMAL MESH)
  // =========================================================
  // Windows y el APK de Admin comparten sus grupos por Supabase (tabla admin_sync, RPC admin_sync_leer / admin_sync_guardar,
  // solo con la sesión de administrador de «☁ Alumnos»). La unidad es el GRUPO: el grupo (lista de alumnos, unidades,
  // materia...) + sus asistencias, justificantes, fechas vacías y calificaciones capturadas. Cada equipo recuerda la huella
  // de lo último que sincronizó por grupo (syncMeta): si su copia cambió, la sube; si cambió en la nube, la baja. Si
  // cambió en los dos lados a la vez, se combinan (lo que solo está en un lado se conserva; si una misma celda difiere,
  // gana este equipo) y se vuelve a subir. Lo que llega de otro equipo a Windows se marca para subirse al Excel de Drive.
  // No se sincroniza: el grupo activo de cada equipo, las pestañas por eliminar del Excel ni la copia local del Excel.
  var ES_WINDOWS = document.documentElement.classList.contains("is-electron");
  // La escuela se identifica por su id, el mismo en todos los equipos («principal»; ver la tabla escuelas de Supabase).
  var SYNC_ESCUELA = String(escuelaActual.id || "principal");
  var SYNC_META_KEY = "fullstatusSync_v1" + SUF;
  var SYNC_EQUIPO_KEY = "fullstatusEquipo_v1";
  var SYNC_CADA_MS = 45000;
  var SYNC_LOTE_BYTES = 700000;
  var syncMeta = leerSyncMeta();
  var syncEstado = {estado: "idle", msg: "", ultima: 0, enCurso: false, otraVez: false, timer: null, renderPendiente: false};

  function leerSyncMeta(){
    try{
      var m = JSON.parse(localStorage.getItem(SYNC_META_KEY) || "null");
      if(m && typeof m === "object" && m.grupos && typeof m.grupos === "object") return {version: Number(m.version) || 0, grupos: m.grupos};
    }catch(e){}
    return {version: 0, grupos: {}};
  }
  function guardarSyncMeta(){ try{ localStorage.setItem(SYNC_META_KEY, JSON.stringify(syncMeta)); }catch(e){} }
  function equipoSync(){
    var e = null;
    try{ e = localStorage.getItem(SYNC_EQUIPO_KEY); }catch(x){}
    if(!e){
      var tipo = ES_WINDOWS ? "Windows" : (document.querySelector('meta[name="fullstatus-plataforma"]') ? "Celular" : "Navegador");
      e = tipo + " " + uid();
      try{ localStorage.setItem(SYNC_EQUIPO_KEY, e); }catch(x){}
    }
    return e;
  }
  // JSON con las llaves ordenadas: la misma información da siempre el mismo texto (y la misma huella).
  function jsonEstable(v){
    if(v === null || v === undefined || typeof v !== "object") return JSON.stringify(v === undefined ? null : v);
    if(Array.isArray(v)) return "[" + v.map(jsonEstable).join(",") + "]";
    return "{" + Object.keys(v).sort().filter(function(k){ return v[k] !== undefined; }).map(function(k){ return JSON.stringify(k) + ":" + jsonEstable(v[k]); }).join(",") + "}";
  }
  function huellaTexto(s){
    var h1 = 0x811c9dc5, h2 = 5381;
    for(var i = 0; i < s.length; i++){
      var c = s.charCodeAt(i);
      h1 ^= c; h1 = Math.imul(h1, 16777619);
      h2 = ((h2 << 5) + h2 + c) | 0;
    }
    return (h1 >>> 0).toString(36) + "-" + (h2 >>> 0).toString(36) + "-" + s.length.toString(36);
  }
  function paqueteGrupo(g){
    var id = g.id;
    return {
      grupo: g,
      asistencias: (state.asistencias || {})[id] || {},
      justificantes: (state.justificantes || {})[id] || {},
      fechasVacias: (state.fechasVacias || {})[id] || {},
      calificaciones: califDatos[id] || null
    };
  }
  function huellaGrupo(g){ return huellaTexto(jsonEstable(paqueteGrupo(g))); }
  function aplicarPaquete(gid, p){
    var g = p && p.grupo;
    if(!g || typeof g !== "object") return false;
    g.id = gid;
    if(!Array.isArray(g.estudiantes)) g.estudiantes = [];
    var i = state.grupos.findIndex(function(x){ return x.id === gid; });
    if(i >= 0) state.grupos[i] = g; else state.grupos.push(g);
    if(!state.asistencias) state.asistencias = {};
    if(!state.justificantes) state.justificantes = {};
    if(!state.fechasVacias) state.fechasVacias = {};
    state.asistencias[gid] = p.asistencias && typeof p.asistencias === "object" ? p.asistencias : {};
    state.justificantes[gid] = p.justificantes && typeof p.justificantes === "object" ? p.justificantes : {};
    state.fechasVacias[gid] = p.fechasVacias && typeof p.fechasVacias === "object" ? p.fechasVacias : {};
    if(p.calificaciones && typeof p.calificaciones === "object") califDatos[gid] = p.calificaciones; else delete califDatos[gid];
    if(ES_WINDOWS){
      if(!Array.isArray(state.gruposExcelPendientes)) state.gruposExcelPendientes = [];
      if(state.gruposExcelPendientes.indexOf(gid) < 0) state.gruposExcelPendientes.push(gid);
    }
    if(!state.grupoActivoId || !state.grupos.some(function(x){ return x.id === state.grupoActivoId; })) state.grupoActivoId = state.grupos[0].id;
    return true;
  }
  function quitarGrupoLocal(gid){
    var g = state.grupos.find(function(x){ return x.id === gid; });
    if(g && ES_WINDOWS && !esHojaPlantilla(g.nombre)){
      if(!Array.isArray(state.hojasPorEliminar)) state.hojasPorEliminar = [];
      state.hojasPorEliminar.push(g.nombre);
    }
    state.grupos = state.grupos.filter(function(x){ return x.id !== gid; });
    if(state.asistencias) delete state.asistencias[gid];
    if(state.justificantes) delete state.justificantes[gid];
    if(state.fechasVacias) delete state.fechasVacias[gid];
    delete califDatos[gid];
    if(state.grupoActivoId === gid){ state.grupoActivoId = state.grupos.length ? state.grupos[0].id : null; pasarIndex = null; }
  }
  // Combina dos versiones del mismo grupo que cambiaron a la vez: nada que exista en un solo lado se pierde; si un mismo
  // dato difiere, se queda el de este equipo. Las listas con id (alumnos, unidades) se juntan por id.
  function combinarLocalPrimero(local, remoto){
    if(local === undefined || local === null) return remoto;
    if(remoto === undefined || remoto === null) return local;
    if(Array.isArray(local) && Array.isArray(remoto)){
      var conId = local.concat(remoto).every(function(x){ return x && typeof x === "object" && x.id !== undefined; });
      if(!conId) return local;
      var porId = {}, salida = [];
      local.forEach(function(x){ porId[x.id] = true; });
      local.forEach(function(x){
        var r = remoto.find(function(y){ return y.id === x.id; });
        salida.push(r ? combinarLocalPrimero(x, r) : x);
      });
      remoto.forEach(function(y){ if(!porId[y.id]) salida.push(y); });
      return salida;
    }
    if(typeof local === "object" && typeof remoto === "object" && !Array.isArray(local) && !Array.isArray(remoto)){
      var res = {};
      Object.keys(remoto).forEach(function(k){ res[k] = remoto[k]; });
      Object.keys(local).forEach(function(k){ res[k] = k in remoto ? combinarLocalPrimero(local[k], remoto[k]) : local[k]; });
      return res;
    }
    return local;
  }
  function textoHoraSync(ts){ try{ return new Date(ts).toLocaleTimeString("es-MX", {hour: "numeric", minute: "2-digit"}); }catch(e){ return ""; } }
  function textoSync(){
    var s = syncEstado;
    if(!navigator.onLine) return "Sin conexión: tus cambios se guardan en este equipo y se sincronizan al volver internet.";
    if(s.enCurso) return "Sincronizando…";
    if(s.estado === "sinSesion") return "Inicia sesión en «☁ Alumnos» (administrador) para sincronizar tus grupos con tus otros equipos.";
    if(s.estado === "error") return "No se pudo sincronizar: " + s.msg + " Se reintenta solo.";
    if(s.estado === "ok") return "Sincronizado a las " + textoHoraSync(s.ultima) + " · " + state.grupos.length + " grupo(s)." + (s.msg ? " " + s.msg : "");
    return "Esperando la primera sincronización…";
  }
  function pintarEstadoSync(){
    var el = document.getElementById("syncEstadoTxt");
    if(el) el.textContent = textoSync();
    var pill = document.getElementById("pillEquipos"), t = document.getElementById("pillEquiposTxt");
    if(pill && t){
      var s = syncEstado;
      t.textContent = !navigator.onLine ? "Celular: sin conexión" : s.enCurso ? "Celular: sincronizando…"
        : s.estado === "ok" ? "Celular ✓ " + textoHoraSync(s.ultima) : s.estado === "sinSesion" ? "Celular: inicia sesión"
        : s.estado === "error" ? "Celular: reintentando" : "Celular";
      pill.title = textoSync() + " Clic para sincronizar ahora.";
      pill.classList.toggle("alerta", s.estado === "error" || s.estado === "sinSesion");
    }
    if(ES_APK) updateConn();
  }
  function hayCampoEnUso(){
    var a = document.activeElement;
    return !!(a && a.closest && a.closest("#panelContent") && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName));
  }
  function redibujarTrasSync(){
    // La pestaña Exámenes no usa estos datos: no se le interrumpe (vista En vivo, editor de preguntas...).
    if(currentTab === "examenes" || currentTab === "clases"){ syncEstado.renderPendiente = false; return; }
    if(hayCampoEnUso()){ syncEstado.renderPendiente = true; return; }
    syncEstado.renderPendiente = false;
    render();
  }
  document.addEventListener("focusout", function(){
    if(!syncEstado.renderPendiente) return;
    setTimeout(function(){ if(syncEstado.renderPendiente && !hayCampoEnUso()) redibujarTrasSync(); }, 300);
  });
  function programarSyncEquipos(){
    if(!syncEstado || cicloLimpiando) return;
    clearTimeout(syncEstado.timer);
    syncEstado.timer = setTimeout(function(){ syncEquipos(); }, 2500);
  }
  async function syncEquipos(){
    if(!syncEstado || cicloLimpiando) return;
    if(syncEstado.enCurso){ syncEstado.otraVez = true; return; }
    var api = window.FullStatusSupabase;
    if(!api || !api.rpc || !navigator.onLine){ pintarEstadoSync(); return; }
    syncEstado.enCurso = true; pintarEstadoSync();
    var recibidos = 0, enviados = 0;
    try{
      for(var vuelta = 0; vuelta < 3; vuelta++){
        // Este equipo se quedó sin ningún grupo pero recuerda haber tenido: no se borra nada en la nube (podría ser una
        // copia perdida); se vuelve a traer todo lo que haya en la nube.
        if(state.grupos.length === 0 && Object.keys(syncMeta.grupos).length){ syncMeta = {version: 0, grupos: {}}; guardarSyncMeta(); }
        // 1) Traer lo que cambió en la nube.
        var leido = await api.rpc("admin_sync_leer", {p_escuela: SYNC_ESCUELA, p_desde: syncMeta.version});
        if(leido && leido.sinSesion){ syncEstado.estado = "sinSesion"; return; }
        var cambioLocal = false;
        (leido.filas || []).forEach(function(f){
          var gid = String(f.grupo_id), M = syncMeta.grupos[gid];
          if(Number(f.version) > syncMeta.version) syncMeta.version = Number(f.version);
          if(M && Number(M.v) === Number(f.version)) return;   // es lo que este mismo equipo subió: ya lo tiene
          var L = state.grupos.find(function(x){ return x.id === gid; });
          var hL = L ? huellaGrupo(L) : null;
          var cambiado = L ? (!M || M.h !== hL) : !!M;
          if(!f.borrado && L && f.datos && huellaTexto(jsonEstable(f.datos)) === hL){ syncMeta.grupos[gid] = {h: hL, v: f.version}; return; }   // mismo contenido
          if(f.borrado){
            if(L && cambiado){ syncMeta.grupos[gid] = {h: "conflicto", v: f.version}; }   // aquí se editó: se conserva y se vuelve a subir
            else { if(L){ quitarGrupoLocal(gid); cambioLocal = true; recibidos++; } delete syncMeta.grupos[gid]; }
          } else if(!cambiado || !L){
            if(aplicarPaquete(gid, f.datos)){ cambioLocal = true; recibidos++; }
            var g2 = state.grupos.find(function(x){ return x.id === gid; });
            syncMeta.grupos[gid] = {h: g2 ? huellaGrupo(g2) : "", v: f.version};
          } else {
            var mezcla = combinarLocalPrimero(paqueteGrupo(L), f.datos || {});
            aplicarPaquete(gid, JSON.parse(JSON.stringify(mezcla)));
            syncMeta.grupos[gid] = {h: "conflicto", v: f.version};
            cambioLocal = true; recibidos++;
          }
          if(Number(f.version) > syncMeta.version) syncMeta.version = Number(f.version);
        });
        if(Number(leido.version) > syncMeta.version) syncMeta.version = Number(leido.version);
        guardarSyncMeta();
        if(cambioLocal){
          saveState(ES_WINDOWS);
          guardarCalificaciones();
        }
        // 2) Subir lo que cambió en este equipo.
        var cambios = [];
        state.grupos.forEach(function(g){
          var h = huellaGrupo(g), M = syncMeta.grupos[g.id];
          if(!M || M.h !== h) cambios.push({grupo_id: g.id, datos: paqueteGrupo(g), version_esperada: M ? M.v : 0, _h: h});
        });
        if(state.grupos.length){
          Object.keys(syncMeta.grupos).forEach(function(gid){
            if(!state.grupos.some(function(g){ return g.id === gid; })) cambios.push({grupo_id: gid, borrado: true, version_esperada: syncMeta.grupos[gid].v});
          });
        }
        var conflictos = 0;
        while(cambios.length){
          var lote = [], tam = 0;
          while(cambios.length && (lote.length === 0 || tam + JSON.stringify(cambios[0].datos || {}).length < SYNC_LOTE_BYTES)){
            var c = cambios.shift(); tam += JSON.stringify(c.datos || {}).length; lote.push(c);
          }
          var envio = lote.map(function(c){ return {grupo_id: c.grupo_id, datos: c.datos, borrado: !!c.borrado, version_esperada: c.version_esperada}; });
          var res = await api.rpc("admin_sync_guardar", {p_escuela: SYNC_ESCUELA, p_cambios: envio, p_equipo: equipoSync()});
          if(res && res.sinSesion){ syncEstado.estado = "sinSesion"; return; }
          (Array.isArray(res) ? res : []).forEach(function(r){
            var c = lote.find(function(x){ return x.grupo_id === r.grupo_id; });
            if(!c) return;
            if(r.ok){
              if(c.borrado) delete syncMeta.grupos[c.grupo_id]; else syncMeta.grupos[c.grupo_id] = {h: c._h, v: r.version};
              enviados++;
            } else if(r.conflicto) conflictos++;
          });
          guardarSyncMeta();
        }
        if(!conflictos) break;   // con conflicto: otra vuelta (traer lo nuevo, combinar y subir)
      }
      syncEstado.estado = "ok"; syncEstado.msg = ""; syncEstado.ultima = Date.now();
      if(recibidos){
        setTimeout(revisarAlumnos, 1500);
        syncEstado.msg = "Llegaron cambios de " + recibidos + " grupo(s).";
        redibujarTrasSync();
        if(ES_WINDOWS && cambiosPendientes) autoSincronizarCambios();
      }
    }catch(e){
      syncEstado.estado = "error"; syncEstado.msg = (e && e.message) || String(e);
    }finally{
      syncEstado.enCurso = false;
      pintarEstadoSync();
      if(syncEstado.otraVez){ syncEstado.otraVez = false; programarSyncEquipos(); }
    }
  }
  setInterval(function(){ if(!document.hidden && navigator.onLine) syncEquipos(); }, SYNC_CADA_MS);
  document.addEventListener("visibilitychange", function(){ if(!document.hidden) programarSyncEquipos(); });
  window.addEventListener("online", function(){ programarSyncEquipos(); });
  window.addEventListener("fullstatus-sesion-iniciada", function(){ syncEstado.estado = "idle"; syncEquipos(); });
  document.addEventListener("click", function(ev){
    var b = ev.target && ev.target.closest ? ev.target.closest("#btnSyncAhora") : null;
    if(b) syncEquipos();
  });

  // =========================================================
  // BUSCAR ALUMNO Y REVISIÓN DE ALUMNOS (15/dic/2026, PRISMAL MESH)
  // =========================================================
  // Para que no vuelva a pasar «no encuentro a un alumno» (Amador Luna Damián: tenía cuenta, exámenes y calificaciones en
  // Supabase, pero no estaba en la lista de 7A, así que no salía en Pasar lista, Historial, Calificaciones ni Cuentas).
  //  - «Buscar alumno» (encabezado): por nombre (en cualquier orden, sin acentos, palabras incompletas) o matrícula, en tus
  //    listas y en Supabase (RPC buscar_alumno). Dice en qué lista está, su cuenta y sus exámenes, y deja agregarlo a la
  //    lista de su grupo o habilitarle el registro.
  //  - Revisión automática (RPC revision_alumnos, al abrir y cada 10 min): compara tus listas con Supabase y avisa en el
  //    encabezado («N alumnos por revisar») y en Grupos: alumnos de tu grupo en Supabase que no están en tu lista, alumnos con
  //    examen por presentar que no están en ninguna lista o que no pueden entrar a la app. «No es de este grupo» lo deja de
  //    avisar (se guarda en el grupo y se sincroniza).
  var REV_CADA_MS = 10 * 60 * 1000;
  var revAl = {estado: "idle", datos: null, ts: 0, msg: ""};
  var buscador = {texto: "", local: [], remoto: null, estado: "idle", msg: "", timer: null, nodo: null};

  function tokensNombre(t){ return claveTexto(t).split(" ").filter(Boolean); }
  function nombreCoincide(nombre, consulta){
    var tn = tokensNombre(nombre), tq = tokensNombre(consulta);
    if(!tq.length) return false;
    return tq.every(function(q){ return tn.some(function(w){ return w.indexOf(q) === 0; }); });
  }
  function mismoAlumno(a, b){
    var ta = tokensNombre(a).sort().join(" "), tb = tokensNombre(b).sort().join(" ");
    return !!ta && ta === tb;
  }
  function gruposConAlumno(nombre){
    return state.grupos.filter(function(g){ return g.estudiantes.some(function(e){ return mismoAlumno(e.nombre, nombre); }); });
  }
  function grupoLocalPorNombre(grupoSupabase){
    var k = claveTexto(grupoSupabase).replace(/ /g, "");
    if(!k) return null;
    return state.grupos.find(function(g){ return claveTexto(g.grupoBase || g.nombre).replace(/ /g, "") === k; }) || null;
  }
  function agregarAlumnoALista(g, nombre){
    if(!g || !nombre) return false;
    if(g.estudiantes.some(function(e){ return mismoAlumno(e.nombre, nombre); })){ showToast(nombre + " ya está en la lista de " + g.nombre + "."); return false; }
    g.estudiantes.push({id: uid(), nombre: String(nombre).trim().toUpperCase()});
    if(Array.isArray(g.alumnosQuitados)){ var kn = tokensNombre(nombre).sort().join(" "); g.alumnosQuitados = g.alumnosQuitados.filter(function(x){ return x !== kn; }); }
    if(typeof matPorGrupo !== "undefined" && matPorGrupo[g.id]) delete matPorGrupo[g.id];   // que vuelva a consultar matrículas
    saveState();
    showToast(nombre + " se agregó a la lista de " + g.nombre + ".");
    return true;
  }
  function ignorarEnRevision(g, matricula){
    if(!g || !matricula) return;
    if(!Array.isArray(g.revisionIgnorados)) g.revisionIgnorados = [];
    if(g.revisionIgnorados.indexOf(String(matricula)) < 0) g.revisionIgnorados.push(String(matricula));
    saveState(false);
  }
  async function habilitarRegistroAlumno(matricula, nombre){
    var api = window.FullStatusSupabase;
    if(!api || !api.rpc){ showToast("Falta cargar supabase-asistencias.js."); return false; }
    try{
      var r = await api.rpc("habilitar_registro", {p_matriculas: [String(matricula)], p_habilitar: true});
      if(r && r.sinSesion){ showToast("Inicia sesión en «☁ Alumnos» (administrador)."); return false; }
      if(r && r.actualizados === 0){ showToast(nombre + " ya tiene contraseña: si no la recuerda, restablécela en Cuentas de alumnos."); return false; }
      showToast(nombre + " ya puede registrarse en la app del alumno con su matrícula " + matricula + ".");
      return true;
    }catch(e){ showToast("No se pudo habilitar el registro: " + ((e && e.message) || e)); return false; }
  }
  var TEXTO_CUENTA = {ok: "Cuenta activa", puede_registrarse: "Aún no crea su contraseña (registro habilitado)", sin_registro: "Sin contraseña y sin registro habilitado: no puede entrar a la app", bloqueada: "Cuenta bloqueada por intentos fallidos", no_existe: "No existe en Supabase"};
  function textoEstadoExamen(x){
    if(x.estado === "presentado") return x.motivo === "no_presento" ? "No presentó (0)" : x.motivo === "expulsado" ? "Expulsado (0)" : (x.correctas + "/" + x.total);
    return {disponible: "Puede presentarlo ahora", aun_no_abre: "Aún no abre", cerrado: "Horario cerrado sin presentar", no_asignado: "Sin asignar", desactivado: "Examen desactivado", otra_version: "Tiene otra versión"}[x.estado] || x.estado;
  }

  // ---------- Revisión automática ----------
  function grupoParaRevision(g){
    return {id: g.id, nombre: g.grupoBase || g.nombre, materia: g.materia || "", ignorados: g.revisionIgnorados || [],
            alumnos: g.estudiantes.map(function(e){ return {id: String(e.id), nombre: e.nombre}; })};
  }
  async function revisarAlumnos(vuelta){
    var api = window.FullStatusSupabase;
    if(!api || !api.rpc || !navigator.onLine || !state.grupos.length || revAl.estado === "cargando") return;
    revAl.estado = "cargando";
    try{
      var r = await api.rpc("revision_alumnos", {p_grupos: state.grupos.map(grupoParaRevision)});
      if(r && r.sinSesion){ revAl.estado = "sinSesion"; revAl.datos = null; }
      else { revAl.estado = "ok"; revAl.datos = r; revAl.ts = Date.now(); }
    }catch(e){ revAl.estado = "error"; revAl.msg = (e && e.message) || String(e); }
    // PRISMAL MESH (15/dic/2026): lo que tiene una sola respuesta correcta se corrige solo, sin preguntar.
    if(revAl.estado === "ok" && !vuelta && !cicloLimpiando){
      var corrigio = await corregirSolo(revAl.datos);
      if(corrigio){ revAl.estado = "idle"; return revisarAlumnos(true); }
    }
    pintarRevision();
  }
  // Correcciones automáticas (15/dic/2026, pedido del profesor: «no quiero hacer yo la búsqueda; esas no tendrían ni
  // siquiera que pasar»):
  //  1) Alumno ACTIVO inscrito en tu grupo en Supabase que no está en tu lista → se agrega a la lista (salvo que tú lo hayas
  //     quitado de ese grupo: alumnosQuitados). Su id es «sb-<matrícula>», igual en todos los equipos, para que si Windows y
  //     el celular lo agregan a la vez la sincronización no lo duplique.
  //  2) Alumno con examen por presentar sin contraseña ni registro → se le habilita el registro (además lo hace Supabase al
  //     asignarle un examen).
  // Lo que necesita tu decisión (alumno inactivo con exámenes, alumno con examen que no es de ningún grupo tuyo) se sigue
  // avisando arriba.
  async function corregirSolo(d){
    if(!d) return false;
    var agregados = [], mats = [];
    (d.grupos || []).forEach(function(r){
      var g = state.grupos.find(function(x){ return x.id === r.id; });
      if(!g) return;
      var quitados = g.alumnosQuitados || [];
      (r.fuera_de_lista || []).forEach(function(a){
        if(!a.activo) return;
        var k = tokensNombre(a.nombre).sort().join(" ");
        if(!k || quitados.indexOf(k) >= 0) return;
        if(g.estudiantes.some(function(e){ return mismoAlumno(e.nombre, a.nombre) || e.id === "sb-" + a.matricula; })) return;
        g.estudiantes.push({id: "sb-" + a.matricula, nombre: String(a.nombre).trim().toUpperCase()});
        if(typeof matPorGrupo !== "undefined" && matPorGrupo[g.id]) delete matPorGrupo[g.id];
        agregados.push(a.nombre + " (" + g.nombre + ")");
      });
      (r.sin_registro || []).forEach(function(a){ if(a.cuenta === "sin_registro" && mats.indexOf(String(a.matricula)) < 0) mats.push(String(a.matricula)); });
    });
    var avisos = [];
    if(agregados.length){
      saveState();
      avisos.push("Se agregó a tu lista (estaba inscrito en Supabase): " + agregados.join(", ") + ".");
      if(typeof render === "function" && !hayCampoEnUso()) render();
    }
    if(mats.length){
      try{
        var api = window.FullStatusSupabase;
        var res = await api.rpc("habilitar_registro", {p_matriculas: mats, p_habilitar: true});
        if(res && res.actualizados) avisos.push("Se habilitó el registro de " + res.actualizados + " alumno(s) con examen por presentar.");
      }catch(e){ /* se reintenta en la siguiente revisión */ }
    }
    if(avisos.length) showToast(avisos.join(" "));
    return agregados.length > 0 || mats.length > 0;
  }
  // Pendientes que piden hacer algo (los que cuentan en el aviso del encabezado).
  function pendientesRevision(){
    var d = revAl.datos, lista = [];
    if(!d) return lista;
    (d.grupos || []).forEach(function(r){
      var g = state.grupos.find(function(x){ return x.id === r.id; });
      if(!g) return;
      var quitados = g.alumnosQuitados || [];
      (r.fuera_de_lista || []).forEach(function(a){
        if(quitados.indexOf(tokensNombre(a.nombre).sort().join(" ")) >= 0) return;   // lo quitaste tú de este grupo
        lista.push({tipo: "fuera", g: g, a: a});
      });
      (r.sin_registro || []).forEach(function(a){ lista.push({tipo: "registro", g: g, a: a}); });
    });
    var vistos = {};
    (d.sin_grupo || []).forEach(function(a){
      if(vistos[a.matricula]) return; vistos[a.matricula] = true;
      lista.push({tipo: "singrupo", g: grupoLocalPorNombre(a.grupo), a: a});
    });
    return lista;
  }
  function htmlPendiente(p){
    var a = p.a, h = '<div class="rev-item" data-rev-mat="'+esc(a.matricula)+'">';
    if(p.tipo === "fuera"){
      h += '<div><b>'+esc(a.nombre)+'</b> <small>'+esc(a.matricula)+'</small><br><span>Está en '+esc(p.g.nombre)+' en Supabase'+(a.examenes ? ' y tiene '+a.examenes+' examen(es)' : '')+', pero no en tu lista: no sale en Pasar lista, Historial, Calificaciones ni Cuentas.</span></div>';
      h += '<div class="rev-acciones"><button class="btn" data-rev-agregar="'+esc(p.g.id)+'" data-rev-nombre="'+esc(a.nombre)+'">Agregar a '+esc(p.g.nombre)+'</button><button class="btn secondary" data-rev-ignorar="'+esc(p.g.id)+'">No es de este grupo</button></div>';
    } else if(p.tipo === "singrupo"){
      h += '<div><b>'+esc(a.nombre)+'</b> <small>'+esc(a.matricula)+' · grupo '+esc(a.grupo || "—")+'</small><br><span>Tiene por presentar «'+esc(a.examen)+'» y no está en ninguna de tus listas.</span></div>';
      h += '<div class="rev-acciones">' + (p.g ? '<button class="btn" data-rev-agregar="'+esc(p.g.id)+'" data-rev-nombre="'+esc(a.nombre)+'">Agregar a '+esc(p.g.nombre)+'</button>' : '<span class="helptext" style="margin:0;">No tienes un grupo «'+esc(a.grupo || "")+'». Búscalo en «Buscar alumno» para agregarlo a otro.</span>') + '</div>';
    } else {
      h += '<div><b>'+esc(a.nombre)+'</b> <small>'+esc(a.matricula)+' · '+esc(p.g.nombre)+'</small><br><span>Tiene por presentar «'+esc(a.examen)+'» y no puede entrar a la app: '+esc(a.cuenta === "bloqueada" ? "su cuenta está bloqueada por intentos fallidos (se desbloquea sola o restablécela en Cuentas)." : "no tiene contraseña ni registro habilitado.")+'</span></div>';
      if(a.cuenta !== "bloqueada") h += '<div class="rev-acciones"><button class="btn" data-rev-registro="'+esc(a.matricula)+'" data-rev-nombre="'+esc(a.nombre)+'">Habilitar registro</button></div>';
    }
    return h + '</div>';
  }
  // Información que no cuenta en el aviso (no siempre hay algo que hacer desde aquí).
  function htmlInfoRevision(soloGrupo){
    var d = revAl.datos, h = "";
    if(!d) return h;
    (d.grupos || []).forEach(function(r){
      var g = state.grupos.find(function(x){ return x.id === r.id; });
      if(!g || (soloGrupo && g.id !== soloGrupo)) return;
      if((r.sin_cuenta || []).length) h += '<p class="helptext"><b>'+esc(g.nombre)+':</b> '+r.sin_cuenta.length+' alumno(s) de tu lista no existen en Supabase, así que no ven su asistencia ni pueden presentar exámenes: '+esc(r.sin_cuenta.map(function(x){ return x.nombre; }).join(", "))+'. Revisa que el nombre esté igual que en la lista oficial o pide que los den de alta.</p>';
      if((r.nombre_distinto || []).length) h += '<p class="helptext"><b>'+esc(g.nombre)+':</b> nombres que solo se parecen a los de Supabase: '+esc(r.nombre_distinto.map(function(x){ return x.nombre + " ≈ " + x.sugerido; }).join("; "))+'. Corrígelos para que se relacionen siempre.</p>';
    });
    return h;
  }
  function pintarRevision(){
    var pill = document.getElementById("pillRevision"), t = document.getElementById("pillRevisionTxt");
    var pend = pendientesRevision();
    if(pill && t){
      pill.hidden = !pend.length;
      t.textContent = pend.length === 1 ? "1 alumno por revisar" : pend.length + " alumnos por revisar";
    }
    var tarjeta = document.getElementById("cardRevisionGrupo");
    if(tarjeta) tarjeta.outerHTML = htmlRevisionGrupo();
    var modal = document.getElementById("modalRevision");
    if(modal) pintarModalRevision(modal);
  }
  // Tarjeta en Grupos con lo pendiente del grupo activo.
  function htmlRevisionGrupo(){
    var g = grupoActivo();
    var pend = pendientesRevision().filter(function(p){ return p.g && g && p.g.id === g.id; });
    if(!pend.length) return '<div id="cardRevisionGrupo" hidden></div>';
    return '<div class="card rev-card" id="cardRevisionGrupo"><h2>Revisa a estos alumnos de '+esc(g.nombre)+'</h2>' + pend.map(htmlPendiente).join("") + '</div>';
  }
  function abrirModal(id, titulo){
    var viejo = document.getElementById(id);
    if(viejo) viejo.remove();
    var fondo = document.createElement("div");
    fondo.className = "modal-fondo"; fondo.id = id;
    fondo.innerHTML = '<div class="modal-caja modal-ancha" role="dialog" aria-modal="true" aria-label="'+esc(titulo)+'"><div class="modal-cabeza"><h2>'+esc(titulo)+'</h2><button class="btn secondary modal-x" aria-label="Cerrar">✕</button></div><div class="modal-cuerpo"></div></div>';
    function cerrar(){ fondo.remove(); document.removeEventListener("keydown", tecla); }
    function tecla(ev){ if(ev.key === "Escape") cerrar(); }
    fondo.addEventListener("click", function(ev){ if(ev.target === fondo) cerrar(); });
    fondo.querySelector(".modal-x").addEventListener("click", cerrar);
    document.addEventListener("keydown", tecla);
    document.body.appendChild(fondo);
    return fondo;
  }
  function pintarModalRevision(fondo){
    var cuerpo = fondo.querySelector(".modal-cuerpo");
    var pend = pendientesRevision();
    var h = "";
    if(revAl.estado === "cargando") h += '<p class="helptext">Revisando…</p>';
    if(revAl.estado === "sinSesion") h += '<p class="helptext">Inicia sesión en «☁ Alumnos» (administrador) para revisar tus listas contra Supabase.</p>';
    if(revAl.estado === "error") h += '<p class="exa-aviso error">'+esc(revAl.msg)+'</p>';
    if(revAl.estado === "ok") h += '<p class="helptext" style="margin-top:0;">Tus listas comparadas con Supabase a las '+esc(textoHoraSync(revAl.ts))+'</p>';
    h += pend.length ? pend.map(htmlPendiente).join("") : (revAl.estado === "ok" ? '<p><b>Todo en orden:</b> todos los alumnos de tus grupos en Supabase están en tus listas y pueden entrar a sus exámenes.</p>' : "");
    h += htmlInfoRevision();
    h += '<div class="row" style="justify-content:flex-end;margin-top:12px;"><button class="btn secondary" data-rev-otra-vez="1">Revisar otra vez</button></div>';
    cuerpo.innerHTML = h;
  }
  function abrirRevision(){
    var fondo = abrirModal("modalRevision", "Alumnos por revisar");
    pintarModalRevision(fondo);
    if(revAl.estado !== "cargando" && Date.now() - revAl.ts > 60000) revisarAlumnos();
  }

  // ---------- Buscar alumno ----------
  function buscarLocal(texto){
    var res = [], q = String(texto || "").trim();
    if(q.length < 2) return res;
    var esMat = /^\d{4,}$/.test(q);
    state.grupos.forEach(function(g){
      var cacheM = typeof matPorGrupo !== "undefined" ? matPorGrupo[g.id] : null;
      g.estudiantes.forEach(function(e){
        var fm = cacheM && cacheM.estado === "ok" ? cacheM.filas[e.id] : null;
        var mat = fm && fm.matricula ? String(fm.matricula) : "";
        if(esMat ? (mat && mat.indexOf(q) === 0) : nombreCoincide(e.nombre, q)) res.push({g: g, e: e, matricula: mat});
      });
    });
    return res;
  }
  function pintarBuscador(){
    var fondo = document.getElementById("modalBuscar");
    if(!fondo) return;
    var caja = fondo.querySelector(".busca-res");
    var b = buscador, q = b.texto.trim(), h = "";
    if(q.length < 2){ caja.innerHTML = '<p class="helptext">Escribe al menos 2 letras del nombre (en cualquier orden) o la matrícula.</p>'; return; }
    var usados = {};
    (b.remoto || []).forEach(function(a){
      var listas = gruposConAlumno(a.nombre);
      b.local.forEach(function(l){ if(mismoAlumno(l.e.nombre, a.nombre) || (l.matricula && l.matricula === String(a.matricula))){ usados[l.g.id + "|" + l.e.id] = true; if(listas.indexOf(l.g) < 0) listas.push(l.g); } });
      var gSuyo = grupoLocalPorNombre(a.grupo);
      h += '<div class="busca-item"><div class="busca-nombre"><b>'+esc(a.nombre)+'</b> <small>'+esc(a.matricula)+' · grupo '+esc(a.grupo || "—")+(a.activo ? "" : " · inactivo")+'</small></div>';
      h += listas.length ? '<div class="busca-ok">En tu lista de '+listas.map(function(g){ return '<button class="link-sutil" data-busca-ir="'+esc(g.id)+'">'+esc(g.nombre)+'</button>'; }).join(", ")+'</div>'
                         : '<div class="busca-mal">No está en ninguna de tus listas: no sale en Pasar lista, Historial, Calificaciones ni Cuentas.</div>';
      h += '<div class="busca-cuenta busca-'+esc(a.cuenta)+'">'+esc(TEXTO_CUENTA[a.cuenta] || a.cuenta)+'</div>';
      if((a.examenes || []).length){
        h += '<ul class="busca-ex">' + a.examenes.map(function(x){ return '<li>'+esc(x.nombre)+': <b>'+esc(textoEstadoExamen(x))+'</b>'+(x.asignado && x.estado !== "presentado" ? ' <small>(asignado)</small>' : '')+'</li>'; }).join("") + '</ul>';
      }
      var acc = "";
      if(!listas.length && gSuyo) acc += '<button class="btn" data-rev-agregar="'+esc(gSuyo.id)+'" data-rev-nombre="'+esc(a.nombre)+'">Agregar a '+esc(gSuyo.nombre)+'</button>';
      if(!listas.length && !gSuyo && state.grupos.length){
        acc += '<select class="busca-grupo" aria-label="Grupo al que se agrega">' + state.grupos.map(function(g){ return '<option value="'+esc(g.id)+'">'+esc(g.nombre)+'</option>'; }).join("") + '</select><button class="btn secondary" data-busca-agregar-sel="1" data-rev-nombre="'+esc(a.nombre)+'">Agregar a este grupo</button>';
      }
      if(a.cuenta === "sin_registro") acc += '<button class="btn secondary" data-rev-registro="'+esc(a.matricula)+'" data-rev-nombre="'+esc(a.nombre)+'">Habilitar registro</button>';
      if(acc) h += '<div class="rev-acciones">' + acc + '</div>';
      h += '</div>';
    });
    // En tus listas pero no encontrados en Supabase (o sin sesión).
    b.local.forEach(function(l){
      if(usados[l.g.id + "|" + l.e.id]) return;
      h += '<div class="busca-item"><div class="busca-nombre"><b>'+esc(l.e.nombre)+'</b>'+(l.matricula ? ' <small>'+esc(l.matricula)+'</small>' : '')+'</div><div class="busca-ok">En tu lista de <button class="link-sutil" data-busca-ir="'+esc(l.g.id)+'">'+esc(l.g.nombre)+'</button></div>'
        + (b.estado === "ok" && b.remoto ? '<div class="busca-mal">No se encontró en Supabase con ese nombre: no ve su asistencia ni puede presentar exámenes. Revisa que el nombre esté igual que en la lista oficial.</div>' : '') + '</div>';
    });
    if(b.estado === "cargando") h += '<p class="helptext">Buscando en Supabase…</p>';
    if(b.estado === "sinSesion") h += '<p class="helptext">Inicia sesión en «☁ Alumnos» para buscar también en Supabase (cuentas y exámenes).</p>';
    if(b.estado === "error") h += '<p class="exa-aviso error">'+esc(b.msg)+'</p>';
    if(!h) h = '<p class="helptext">No hay ningún alumno con «'+esc(q)+'» en tus listas ni en Supabase.</p>';
    caja.innerHTML = h;
  }
  async function buscarRemoto(q){
    var api = window.FullStatusSupabase;
    if(!api || !api.rpc || !navigator.onLine){ buscador.estado = "idle"; buscador.remoto = null; pintarBuscador(); return; }
    buscador.estado = "cargando"; pintarBuscador();
    try{
      var r = await api.rpc("buscar_alumno", {p_texto: q});
      if(buscador.texto.trim() !== q) return;   // ya se escribió otra cosa
      if(r && r.sinSesion){ buscador.estado = "sinSesion"; buscador.remoto = null; }
      else { buscador.estado = "ok"; buscador.remoto = Array.isArray(r) ? r : []; }
    }catch(e){ buscador.estado = "error"; buscador.msg = (e && e.message) || String(e); }
    pintarBuscador();
  }
  function abrirBuscador(){
    var fondo = abrirModal("modalBuscar", "Buscar alumno");
    fondo.querySelector(".modal-cuerpo").innerHTML = '<input type="search" id="inputBuscarAlumno" placeholder="Nombre (en cualquier orden) o matrícula" autocomplete="off"><div class="busca-res"></div>';
    var input = fondo.querySelector("#inputBuscarAlumno");
    input.value = buscador.texto;
    input.addEventListener("input", function(){
      buscador.texto = input.value;
      buscador.local = buscarLocal(input.value);
      buscador.remoto = null; buscador.estado = "idle";
      pintarBuscador();
      clearTimeout(buscador.timer);
      var q = input.value.trim();
      if(q.length >= 2) buscador.timer = setTimeout(function(){ buscarRemoto(q); }, 350);
    });
    pintarBuscador();
    setTimeout(function(){ input.focus(); input.select(); }, 30);
    if(buscador.texto.trim().length >= 2){ buscador.local = buscarLocal(buscador.texto); buscarRemoto(buscador.texto.trim()); }
  }

  // ---------- Acciones (un solo manejador para el buscador, la revisión y la tarjeta de Grupos) ----------
  document.addEventListener("click", async function(ev){
    var t = ev.target && ev.target.closest ? ev.target : null;
    if(!t) return;
    var bAg = t.closest("[data-rev-agregar]"), bIg = t.closest("[data-rev-ignorar]"), bReg = t.closest("[data-rev-registro]");
    var bIr = t.closest("[data-busca-ir]"), bSel = t.closest("[data-busca-agregar-sel]"), bOtra = t.closest("[data-rev-otra-vez]");
    if(bAg){
      var g = state.grupos.find(function(x){ return x.id === bAg.getAttribute("data-rev-agregar"); });
      if(agregarAlumnoALista(g, bAg.getAttribute("data-rev-nombre"))){ render(); pintarBuscador(); revisarAlumnos(); }
    } else if(bSel){
      var sel = bSel.parentNode.querySelector(".busca-grupo");
      var g2 = sel && state.grupos.find(function(x){ return x.id === sel.value; });
      if(agregarAlumnoALista(g2, bSel.getAttribute("data-rev-nombre"))){ render(); pintarBuscador(); revisarAlumnos(); }
    } else if(bIg){
      var item = bIg.closest("[data-rev-mat]");
      var g3 = state.grupos.find(function(x){ return x.id === bIg.getAttribute("data-rev-ignorar"); });
      if(item && g3){ ignorarEnRevision(g3, item.getAttribute("data-rev-mat")); revisarAlumnos(); }
    } else if(bReg){
      bReg.disabled = true;
      if(await habilitarRegistroAlumno(bReg.getAttribute("data-rev-registro"), bReg.getAttribute("data-rev-nombre"))){
        revisarAlumnos();
        if(buscador.texto.trim().length >= 2) buscarRemoto(buscador.texto.trim());
      } else bReg.disabled = false;
    } else if(bIr){
      var m = document.getElementById("modalBuscar"); if(m) m.remove();
      cambiarGrupoActivo(bIr.getAttribute("data-busca-ir"));
      if(currentTab === "resultados" || currentTab === "examenes" || currentTab === "clases") setTab("grupos");
    } else if(bOtra){
      revAl.ts = 0; revisarAlumnos(); pintarRevision();
    }
  });
  (function(){
    var pb = document.getElementById("pillBuscar"); if(pb) pb.addEventListener("click", abrirBuscador);
    var pr = document.getElementById("pillRevision"); if(pr) pr.addEventListener("click", abrirRevision);
    // Ctrl+K o Ctrl+F (fuera de un campo) abre el buscador.
    document.addEventListener("keydown", function(ev){
      var enCampo = ev.target && /^(INPUT|TEXTAREA|SELECT)$/.test(ev.target.tagName);
      if((ev.ctrlKey || ev.metaKey) && (ev.key === "k" || ev.key === "K" || ((ev.key === "f" || ev.key === "F") && !enCampo))){ ev.preventDefault(); abrirBuscador(); }
    });
  })();
  setTimeout(revisarAlumnos, 6000);
  setInterval(function(){ if(!document.hidden && navigator.onLine) revisarAlumnos(); }, REV_CADA_MS);
  window.addEventListener("fullstatus-sesion-iniciada", function(){ setTimeout(revisarAlumnos, 2500); });

  // =========================================================
  // VISTA DE CELULAR (14/dic/2026, PRISMAL MESH)
  // =========================================================
  // Solo con html.vista-celular (APK de Admin o navegador angosto; nunca en la app de Windows, ver index.html):
  //  - el botón «☁ Alumnos» (lo crea supabase-asistencias.js flotando abajo) se acomoda en el encabezado (en Windows
  //    también, desde el 14/dic/2026: ya no tapa la lista);
  //  - los textos de ayuda largos se muestran en 2 renglones con «ver más»; al tocarlos se abren o se vuelven a cerrar.
  (function(){
    var de = document.documentElement;
    function esCelular(){ return de.classList.contains("vista-celular"); }
    function acomodarBotonNube(){
      var b = document.getElementById("fsb-boton"), cab = document.querySelector("header.top");
      if(!b || !cab) return;
      // Celular: arriba a la derecha del logo. Windows: al final de la barra de estado del encabezado.
      var destino = esCelular() ? cab : (cab.querySelector(".conn") || cab);
      if(b.parentNode !== destino) destino.appendChild(b);
    }
    // Textos de ayuda largos: 2 renglones y «ver más». Desde el 25/dic/2026 también en Windows (rediseño: menos texto a la vista).
    function marcarTextosLargos(){
      var limite = esCelular() ? 170 : 240;
      document.querySelectorAll("#panelContent .helptext:not([data-ht])").forEach(function(p){
        p.setAttribute("data-ht", "1");
        if((p.textContent || "").trim().length > limite && !p.querySelector("a,button,input,select,textarea,label")) p.classList.add("ht-larga");
      });
    }
    var pendiente = false;
    function revisar(){
      if(pendiente) return;
      pendiente = true;
      (window.requestAnimationFrame || setTimeout)(function(){ pendiente = false; acomodarBotonNube(); marcarTextosLargos(); });
    }
    if(window.MutationObserver) new MutationObserver(revisar).observe(document.body, { childList: true, subtree: true });
    new MutationObserver(revisar).observe(de, { attributes: true, attributeFilter: ["class"] });
    document.addEventListener("click", function(ev){
      if(!ev.target.closest) return;
      var p = ev.target.closest(".ht-larga");
      if(p) p.classList.toggle("ht-abierta");
    });
    revisar();
  })();
  asegurarGoogleIdentity().catch(function(){ /* se reintentará al primer clic */ });
  restaurarCacheLocal().then(function(){
    setTab(leerCicloRecien() ? "grupos" : "pasar");
    // Tras cerrar el ciclo la recarga conserva el desplazamiento (el botón estaba abajo): se sube para ver el aviso.
    if(leerCicloRecien()) setTimeout(function(){ window.scrollTo(0, 0); }, 80);
    setTimeout(revisarCicloRemoto, 2500);
    setTimeout(syncEquipos, 1500);   // sincronización con los otros equipos (Windows ↔ celular)
    sincronizarPendientes();
    // Calificaciones oficiales de la escuela: se aplican solas al abrir (espera un momento a que la sesión esté lista).
    setTimeout(function(){ aplicarOficialesAutomatico(true); }, 4000);
  });
})();
