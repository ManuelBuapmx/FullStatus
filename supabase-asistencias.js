/* ============================================================================
   Propiedad intelectual de PRISMAL MESH. Todos los derechos reservados.

   supabase-asistencias.js  (FullStatus)

   Publica las asistencias de FullStatus en Supabase para que cada alumno las
   consulte desde la app FullStatus Student.

   CAMBIO (5/nov/2026): window.FullStatusSupabase.rest(ruta, opciones): llamada REST a tablas con la
   misma sesión de administrador; la usa supabase-examenes.js (pestaña Exámenes). No cambia nada de
   lo que ya publicaba este archivo.

   CAMBIO (10/oct/2026): además de las asistencias, ahora se publican las UNIDADES
   de cada grupo (nombre + fecha inicial y final, las de Historial → "Unidades y
   periodos"). Viajan dentro de cada grupo del envío, en la clave "unidades", y la
   función RPC publicar_asistencias las guarda en la tabla "unidades" de Supabase.
   Con ellas la app del alumno arma sus botones Materia → Unidad y recorta las
   asistencias por periodo. El arreglo se manda SIEMPRE (aunque esté vacío): así, si
   se quitan todas las unidades de un grupo, también se borran en Supabase.

   Cómo funciona:
   - Lee el estado local (`localStorage.listaAsistenciaData_v2`), que sigue
     siendo la fuente de verdad. NO cambia el modelo de datos ni el Excel.
   - Cada vez que app.js guarda ese estado, programa una subida (con espera de
     unos segundos para juntar varios cambios en una sola).
   - Offline primero: si no hay internet o sesión, NO pasa nada malo; se
     reintenta cuando vuelve la conexión o en el siguiente cambio.
   - Se identifica como admin con correo y contraseña de Supabase (los mismos
     de admin.html). Solo se guarda el token de renovación, nunca la contraseña.
   - Escribe SOLO mediante la función RPC `publicar_asistencias`, que comprueba
     en el servidor que seas admin (ver supabase_asistencias.sql).

   Instalación: ver README (agregar <script src="supabase-asistencias.js"> en
   index.html DESPUÉS de app.js y correr `npm run sync:www`).
   ============================================================================ */
(function () {
  'use strict';

  // --- Configuración -------------------------------------------------------
  // La clave anon es pública por diseño (la seguridad real está en las políticas
  // y funciones de Supabase). NUNCA poner aquí la Secret key (service_role).
  const SUPABASE_URL = 'https://juvqvshcfsrtscvzluaa.supabase.co';
  const SUPABASE_ANON_KEY = 'sb_publishable_IYf3ISEUGCRGKEM2Bnq1UQ_qFkBHvk5';

  // Claves de localStorage. La primera es la de app.js (no cambiarla).
  const CLAVE_ESTADO = 'listaAsistenciaData_v2';
  const CLAVE_AUTH = 'fullstatusSupabaseAuth_v1';

  // Espera antes de subir tras un cambio: así tomar lista de 30 alumnos no
  // dispara 30 subidas, solo una al terminar.
  const ESPERA_MS = 5000;

  // Si no se rellenó la configuración, el módulo se queda apagado sin romper nada.
  const configurado = !/TU-PROYECTO|TU_CLAVE/.test(SUPABASE_URL + SUPABASE_ANON_KEY);
  if (!configurado) {
    console.warn('[supabase-asistencias] Falta configurar SUPABASE_URL y SUPABASE_ANON_KEY.');
    return;
  }

  // --- Estado interno ------------------------------------------------------
  let sesion = null;          // { access_token, refresh_token, expira }
  let subiendo = false;       // evita dos subidas simultáneas
  let pendiente = false;      // hubo cambios mientras se subía
  let temporizador = null;    // debounce
  let ultimoEnviado = '';     // evita reenviar exactamente lo mismo
  const info = { estado: 'sin sesión', registros: 0, unidades: 0, sinMatch: [], ambiguos: [], error: '' };

  // ==========================================================================
  // Construcción del envío a partir del estado local
  // ==========================================================================

  // Convierte el estado de FullStatus a lo que espera `publicar_asistencias`.
  // Modelo (ver README): asistencias[grupoId][fechaISO][estudianteId] = 'P'|'A'|'R'
  //                      justificantes[grupoId][fechaISO][estudianteId] = { nota }
  //                      grupo.unidades = [{ id, nombre, desde, hasta }]
  function construirPayload() {
    let estado;
    try {
      estado = JSON.parse(localStorage.getItem(CLAVE_ESTADO) || 'null');
    } catch (e) {
      return null; // estado ilegible: mejor no subir nada
    }
    if (!estado || !Array.isArray(estado.grupos)) return null;

    const asist = estado.asistencias || {};
    const just = estado.justificantes || {};

    const grupos = estado.grupos.map(function (g) {
      const porFecha = asist[g.id] || {};
      const justGrupo = just[g.id] || {};
      const fechas = Object.keys(porFecha).sort();

      const alumnos = (g.estudiantes || []).map(function (est) {
        const marcas = [];
        fechas.forEach(function (fecha) {
          const e = porFecha[fecha] && porFecha[fecha][est.id];
          if (e !== 'P' && e !== 'A' && e !== 'R') return; // sin marca = no se envía
          const j = justGrupo[fecha] && justGrupo[fecha][est.id];
          marcas.push({
            f: fecha,
            e: e,
            // Una justificación solo tiene sentido sobre una falta.
            j: e === 'A' && !!j,
            n: e === 'A' && j && j.nota ? String(j.nota) : null
          });
        });
        return { nombre: est.nombre, marcas: marcas };
      });

      // Unidades del grupo, en el mismo orden que ve el profesor en FullStatus (por fecha
      // inicial). El servidor numera las unidades según su posición en este arreglo.
      // CAMBIO (19/nov/2026): si el grupo NUNCA tuvo el arreglo "unidades" (grupo recién cargado de Drive) NO se manda la
      // clave: el servidor solo reemplaza las unidades cuando la clave viene, y así un grupo sin unidades locales ya no
      // borra las que existan en Supabase. Si el profesor quita todas las unidades, g.unidades queda [] y sí se borran.
      const tieneUnidades = Array.isArray(g.unidades);
      const unidades = (tieneUnidades ? g.unidades : [])
        .slice()
        .sort(function (a, b) { return a.desde < b.desde ? -1 : (a.desde > b.desde ? 1 : 0); })
        .map(function (u) {
          return { nombre: String(u.nombre || ''), desde: u.desde, hasta: u.hasta };
        });

      // PRISMAL MESH: si el grupo tiene varias materias, "nombre" lleva la materia (nombre de la hoja de Excel);
      // a Supabase se publica el grupo base (grupoBase, p. ej. "7B"), que es el que usa el servidor para desempatar homónimos.
      const envio = { id: String(g.id), nombre: g.grupoBase || g.nombre || '', materia: g.materia || '', alumnos: alumnos };
      if (tieneUnidades) envio.unidades = unidades;
      return envio;
    });

    return { grupos: grupos };
  }

  // ==========================================================================
  // Autenticación con Supabase Auth (REST, sin librerías)
  // ==========================================================================

  // Pide tokens a Supabase. Distingue errores de red (se reintenta luego, la
  // sesión guardada sigue válida) de rechazos del servidor (sesión inválida).
  async function pedirTokens(tipo, cuerpo) {
    const resp = await fetch(SUPABASE_URL + '/auth/v1/token?grant_type=' + tipo, {
      method: 'POST',
      headers: { apikey: SUPABASE_ANON_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify(cuerpo)
    });
    const datos = await resp.json().catch(function () { return {}; });
    if (!resp.ok) {
      const err = new Error(datos.error_description || datos.msg || datos.message || 'No se pudo iniciar sesión');
      // CAMBIO (19/nov/2026): antes CUALQUIER error del servidor (429, 500, 503...) contaba como "sesión inválida" y borraba
      // la sesión guardada, y había que iniciar sesión otra vez. Ahora solo 400/401/403/422 significan token o contraseña
      // inválidos; lo demás es transitorio (se reintenta luego y la sesión guardada se conserva).
      err.rechazado = (resp.status === 400 || resp.status === 401 || resp.status === 403 || resp.status === 422);
      throw err;
    }
    sesion = {
      access_token: datos.access_token,
      refresh_token: datos.refresh_token,
      // Se resta 1 minuto para renovar antes de que expire.
      expira: Date.now() + (datos.expires_in || 3600) * 1000 - 60000
    };
    // Supabase rota el refresh_token en cada renovación: se guarda el nuevo.
    // Se guarda solo el token de renovación, nunca la contraseña.
    // También se guarda el access_token vigente: al abrir la app no hace falta renovar (menos rotaciones del refresh_token).
    guardarAuth({ refresh_token: sesion.refresh_token, access_token: sesion.access_token, expira: sesion.expira });
  }

  // Los tokens viven en memoria y, en Electron, cifrados por el sistema (fullstatusSecretos); nunca en localStorage,
  // que un XSS podría leer. Solo en web/Android (sin almacén seguro) se usa localStorage.
  const CLAVE_AUTH_SEGURA = 'supabase_auth';
  const hayAlmacenSeguro = !!window.fullstatusSecretos;
  let authCache = null;
  function guardarAuth(obj) {
    authCache = obj;
    if (hayAlmacenSeguro) {
      localStorage.removeItem(CLAVE_AUTH);
      window.fullstatusSecretos.guardar(CLAVE_AUTH_SEGURA, JSON.stringify(obj)).then(function (ok) {
        if (!ok) { try { localStorage.setItem(CLAVE_AUTH, JSON.stringify(obj)); } catch (e) { /* nada */ } }
      }).catch(function () { /* el token sigue en memoria */ });
    } else {
      localStorage.setItem(CLAVE_AUTH, JSON.stringify(obj));
    }
  }
  function borrarAuth() {
    authCache = null;
    localStorage.removeItem(CLAVE_AUTH);
    if (hayAlmacenSeguro) window.fullstatusSecretos.borrar(CLAVE_AUTH_SEGURA).catch(function () { /* nada */ });
  }
  async function cargarAuth() {
    try {
      if (hayAlmacenSeguro) {
        const v = await window.fullstatusSecretos.leer(CLAVE_AUTH_SEGURA);
        if (v) { authCache = JSON.parse(v); return; }
      }
      // Migración: sesión guardada antes en localStorage.
      const viejo = JSON.parse(localStorage.getItem(CLAVE_AUTH) || 'null');
      if (viejo && viejo.refresh_token) {
        authCache = viejo;
        if (hayAlmacenSeguro && await window.fullstatusSecretos.guardar(CLAVE_AUTH_SEGURA, JSON.stringify(viejo))) localStorage.removeItem(CLAVE_AUTH);
      }
    } catch (e) { /* sin sesión guardada */ }
  }

  // --- Sesión que se mantiene sola en este equipo (solo Electron) -----------------------------------------------------
  // El correo y la contraseña se guardan CIFRADOS por el sistema (DPAPI en Windows) a través de window.fullstatusSecretos.
  // Si el token de renovación deja de servir, la app vuelve a entrar sola. Solo "Cerrar sesión" (manual) los borra.
  const CLAVE_CRED = 'supabase_login';
  async function guardarCredenciales(correo, contrasena) {
    try { if (window.fullstatusSecretos) await window.fullstatusSecretos.guardar(CLAVE_CRED, JSON.stringify({ correo: correo, contrasena: contrasena })); } catch (e) { /* sin almacén seguro: queda solo el token */ }
  }
  async function leerCredenciales() {
    try {
      if (!window.fullstatusSecretos) return null;
      const v = await window.fullstatusSecretos.leer(CLAVE_CRED);
      const c = v ? JSON.parse(v) : null;
      return (c && c.correo && c.contrasena) ? c : null;
    } catch (e) { return null; }
  }
  async function borrarCredenciales() {
    try { if (window.fullstatusSecretos) await window.fullstatusSecretos.borrar(CLAVE_CRED); } catch (e) { /* nada */ }
  }

  async function iniciarSesion(correo, contrasena) {
    await pedirTokens('password', { email: correo, password: contrasena });
    await guardarCredenciales(correo, contrasena);
    // PRISMAL MESH (14/dic/2026): avisa a app.js para que traiga en ese momento los grupos de los otros equipos.
    try { window.dispatchEvent(new Event('fullstatus-sesion-iniciada')); } catch (e) { /* nada */ }
  }

  function cerrarSesion() {
    sesion = null;
    borrarAuth();
    borrarCredenciales();
    ultimoEnviado = '';
    info.estado = 'sin sesión';
    pintarBoton();
  }

  function haySesionGuardada() {
    return !!(authCache && authCache.refresh_token);
  }

  // Devuelve un access_token vigente, o null si hay que volver a iniciar sesión.
  // Lanza error de red si no hay internet (el llamador lo trata como "offline").
  // CAMBIO (19/nov/2026): (1) una sola renovación a la vez (antes varias llamadas simultáneas gastaban el mismo refresh_token y
  // Supabase rechazaba la segunda, lo que cerraba la sesión); (2) si el token fue rotado por otra llamada se prueba con el más
  // nuevo; (3) como último recurso se vuelve a entrar con las credenciales guardadas cifradas en este equipo.
  let renovando = null;
  function leerAuthGuardada() {
    return authCache;
  }
  async function obtenerToken() {
    if (sesion && Date.now() < sesion.expira) return sesion.access_token;
    const g0 = leerAuthGuardada();
    if (g0 && g0.access_token && g0.expira && Date.now() < g0.expira) {
      sesion = { access_token: g0.access_token, refresh_token: g0.refresh_token, expira: g0.expira };
      return sesion.access_token;
    }
    if (!renovando) renovando = renovarSesion().finally(function () { renovando = null; });
    return renovando;
  }
  async function renovarSesion() {
    const guardada = leerAuthGuardada();
    if (guardada && guardada.refresh_token) {
      try {
        await pedirTokens('refresh_token', { refresh_token: guardada.refresh_token });
        return sesion.access_token;
      } catch (e) {
        if (!e.rechazado) throw e; // error de red o del servidor: la sesión guardada se conserva
        const nueva = leerAuthGuardada();
        if (nueva && nueva.refresh_token && nueva.refresh_token !== guardada.refresh_token) {
          try {
            await pedirTokens('refresh_token', { refresh_token: nueva.refresh_token });
            return sesion.access_token;
          } catch (e2) { if (!e2.rechazado) throw e2; }
        }
      }
    }
    const cred = await leerCredenciales();
    if (cred) {
      try {
        await pedirTokens('password', { email: cred.correo, password: cred.contrasena });
        return sesion.access_token;
      } catch (e3) {
        if (!e3.rechazado) throw e3;
        await borrarCredenciales(); // la contraseña ya no es válida (cambió): habrá que escribirla una vez
      }
    }
    borrarAuth();
    sesion = null;
    return null;
  }

  // ==========================================================================
  // Subida
  // ==========================================================================

  function programarSubida() {
    if (!haySesionGuardada() && !sesion) return; // sin sesión no hay nada que hacer
    clearTimeout(temporizador);
    temporizador = setTimeout(function () { subir(false); }, ESPERA_MS);
  }

  // manual = true: ignora la comprobación de "nada ha cambiado".
  async function subir(manual) {
    if (subiendo) { pendiente = true; return; }
    if (!navigator.onLine) {
      info.estado = 'sin conexión';
      pintarBoton();
      return; // el evento "online" volverá a programar la subida
    }
    const payload = construirPayload();
    if (!payload) return;
    // El texto incluye las unidades: si solo cambian las unidades también se vuelve a subir.
    const texto = JSON.stringify(payload);
    if (!manual && texto === ultimoEnviado) return;

    subiendo = true;
    info.estado = 'subiendo…';
    info.error = '';
    pintarBoton();
    try {
      const token = await obtenerToken();
      if (!token) {
        info.estado = 'sin sesión';
        return;
      }
      const resp = await fetch(SUPABASE_URL + '/rest/v1/rpc/publicar_asistencias', {
        method: 'POST',
        headers: {
          apikey: SUPABASE_ANON_KEY,
          Authorization: 'Bearer ' + token,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ p_payload: payload })
      });
      const datos = await resp.json().catch(function () { return {}; });
      if (!resp.ok) throw new Error(datos.message || 'Error al publicar (' + resp.status + ')');

      ultimoEnviado = texto;
      info.registros = datos.registros || 0;
      info.unidades = datos.unidades || 0;
      info.sinMatch = datos.sin_match || [];
      info.ambiguos = datos.ambiguos || [];
      const hora = new Date().toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' });
      info.estado = 'al día ' + hora;
    } catch (e) {
      // TypeError de fetch = sin red: no es un error "real", solo se reintenta.
      if (e instanceof TypeError) {
        info.estado = 'sin conexión';
      } else {
        info.estado = 'error';
        info.error = e.message || String(e);
      }
    } finally {
      subiendo = false;
      pintarBoton();
      refrescarModal();
      if (pendiente) { // hubo cambios durante la subida
        pendiente = false;
        programarSubida();
      }
    }
  }

  // ==========================================================================
  // Interfaz: botón flotante + cuadro propio
  // (no se usa alert/confirm/prompt: Electron no soporta prompt y los demás
  //  son diálogos nativos; mismo criterio que `pedirTexto` de app.js)
  // ==========================================================================

  let boton = null;
  let fondo = null;
  let cajaCuerpo = null;

  function estilos() {
    const s = document.createElement('style');
    s.textContent =
      '#fsb-boton{position:fixed;left:12px;bottom:12px;z-index:9998;background:#1e2327;color:#fff;' +
      'border:1px solid #555;border-radius:999px;padding:6px 12px;font:12px/1.2 system-ui,sans-serif;cursor:pointer;opacity:.9}' +
      '#fsb-boton:hover{opacity:1}' +
      '#fsb-fondo{position:fixed;inset:0;z-index:9999;background:rgba(0,0,0,.55);display:none;align-items:center;justify-content:center;padding:16px}' +
      '#fsb-caja{background:#fff;color:#222;border-radius:10px;max-width:420px;width:100%;max-height:90vh;overflow:auto;' +
      'padding:16px;font:14px/1.4 system-ui,sans-serif;box-shadow:0 8px 30px rgba(0,0,0,.4)}' +
      '#fsb-caja h3{margin:0 0 8px;font-size:16px}' +
      '#fsb-caja input{width:100%;box-sizing:border-box;margin:4px 0 8px;padding:8px;border:1px solid #bbb;border-radius:6px;font-size:14px}' +
      '#fsb-caja button{margin:4px 6px 0 0;padding:8px 12px;border:0;border-radius:6px;background:#1e2327;color:#fff;font-size:14px;cursor:pointer}' +
      '#fsb-caja button.sec{background:#e3e3e3;color:#222}' +
      '#fsb-caja .aviso{background:#fff4d6;border:1px solid #e0b84a;border-radius:6px;padding:8px;margin:8px 0;font-size:13px}' +
      '#fsb-caja .error{background:#fde3e3;border:1px solid #d66;border-radius:6px;padding:8px;margin:8px 0;font-size:13px}';
    document.head.appendChild(s);
  }

  function pintarBoton() {
    if (!boton) return;
    const avisos = info.sinMatch.length + info.ambiguos.length;
    boton.textContent = '☁ Alumnos: ' + info.estado + (avisos ? ' ⚠' : '');
  }

  function el(tag, texto, clase) {
    const e = document.createElement(tag);
    if (texto) e.textContent = texto; // textContent: los nombres de alumnos nunca se interpretan como HTML
    if (clase) e.className = clase;
    return e;
  }

  function lista(titulo, nombres, clase) {
    const d = el('div', null, clase);
    d.appendChild(el('strong', titulo));
    d.appendChild(el('div', nombres.join(', ')));
    return d;
  }

  function refrescarModal() {
    if (!fondo || fondo.style.display !== 'flex') return;
    cajaCuerpo.textContent = '';
    cajaCuerpo.appendChild(el('h3', 'Publicar asistencias a la app del alumno'));
    cajaCuerpo.appendChild(el('div', 'Estado: ' + info.estado));

    if (info.error) cajaCuerpo.appendChild(el('div', info.error, 'error'));

    if (!sesion && !haySesionGuardada()) {
      // --- Sin sesión: formulario de acceso (sin <form>, se envía con el botón o Enter)
      cajaCuerpo.appendChild(el('p', 'Inicia sesión con tu cuenta de administrador de Supabase (la de admin.html).'));
      if (window.fullstatusSecretos) cajaCuerpo.appendChild(el('p', 'Solo una vez: en este equipo la sesión se mantiene sola (la contraseña se guarda cifrada por Windows). Solo «Cerrar sesión» la borra.'));
      const correo = el('input');
      correo.type = 'email';
      correo.placeholder = 'Correo';
      correo.autocomplete = 'username';
      const pass = el('input');
      pass.type = 'password';
      pass.placeholder = 'Contraseña';
      pass.autocomplete = 'current-password';
      const entrar = el('button', 'Iniciar sesión');
      const hacerLogin = async function () {
        entrar.disabled = true;
        info.error = '';
        try {
          await iniciarSesion(correo.value.trim(), pass.value);
          pass.value = ''; // no dejar la contraseña en el DOM
          info.estado = 'sesión iniciada';
          pintarBoton();
          await subir(true);
        } catch (e) {
          info.error = e instanceof TypeError ? 'Sin conexión a internet.' : (e.message || String(e));
        }
        refrescarModal();
      };
      entrar.addEventListener('click', hacerLogin);
      pass.addEventListener('keydown', function (ev) { if (ev.key === 'Enter') hacerLogin(); });
      cajaCuerpo.appendChild(correo);
      cajaCuerpo.appendChild(pass);
      cajaCuerpo.appendChild(entrar);
    } else {
      // --- Con sesión
      if (info.registros) cajaCuerpo.appendChild(el('div', 'Registros publicados: ' + info.registros));
      if (info.unidades) cajaCuerpo.appendChild(el('div', 'Unidades publicadas: ' + info.unidades));
      if (info.sinMatch.length) {
        cajaCuerpo.appendChild(lista(
          'Sin matrícula en Supabase (no verán sus asistencias):', info.sinMatch, 'aviso'));
        cajaCuerpo.appendChild(el('div',
          'Revisa que el nombre sea el mismo que en la tabla "alumnos" (se ignoran acentos, mayúsculas y orden).'));
      }
      if (info.ambiguos.length) {
        cajaCuerpo.appendChild(lista(
          'Nombre repetido en "alumnos" (el grupo no desempata):', info.ambiguos, 'aviso'));
      }
      const subirBtn = el('button', 'Subir ahora');
      subirBtn.addEventListener('click', function () { subir(true); });
      const salir = el('button', 'Cerrar sesión', 'sec');
      salir.addEventListener('click', function () { cerrarSesion(); refrescarModal(); });
      cajaCuerpo.appendChild(subirBtn);
      cajaCuerpo.appendChild(salir);
    }

    const cerrar = el('button', 'Cerrar', 'sec');
    cerrar.addEventListener('click', function () { fondo.style.display = 'none'; });
    cajaCuerpo.appendChild(cerrar);
  }

  function abrirModal() {
    fondo.style.display = 'flex';
    refrescarModal();
  }

  function montarInterfaz() {
    estilos();
    boton = el('button');
    boton.id = 'fsb-boton';
    boton.type = 'button';
    boton.addEventListener('click', abrirModal);

    fondo = el('div');
    fondo.id = 'fsb-fondo';
    cajaCuerpo = el('div');
    cajaCuerpo.id = 'fsb-caja';
    fondo.appendChild(cajaCuerpo);
    // Cerrar al tocar fuera de la caja.
    fondo.addEventListener('click', function (ev) { if (ev.target === fondo) fondo.style.display = 'none'; });

    document.body.appendChild(boton);
    document.body.appendChild(fondo);
    if (haySesionGuardada()) info.estado = 'pendiente';
    pintarBoton();
  }

  // ==========================================================================
  // Arranque
  // ==========================================================================

  // Engancha el guardado de app.js SIN editarlo: cada vez que escribe su estado
  // en localStorage, se programa una subida. La subida solo LEE el estado.
  // (Agregar o quitar una unidad también pasa por saveState de app.js, así que dispara
  // la subida sin necesidad de marcar "cambios pendientes" de Drive.)
  const setItemOriginal = Storage.prototype.setItem;
  Storage.prototype.setItem = function (clave) {
    const resultado = setItemOriginal.apply(this, arguments);
    try {
      if (this === window.localStorage && clave === CLAVE_ESTADO) programarSubida();
    } catch (e) { /* un fallo aquí nunca debe afectar el guardado de la app */ }
    return resultado;
  };

  // Al volver el internet se reintenta lo que haya quedado pendiente.
  window.addEventListener('online', programarSubida);

  function iniciar() {
    montarInterfaz();
    (async function () {
      await cargarAuth();
      if (haySesionGuardada()) { info.estado = 'pendiente'; pintarBoton(); }
      // Sin token guardado pero con credenciales cifradas en este equipo: entra solo, sin pedir nada.
      if (!haySesionGuardada()) {
        const c = await leerCredenciales();
        if (c) {
          try { await pedirTokens('password', { email: c.correo, password: c.contrasena }); info.estado = 'sesión iniciada'; pintarBoton(); refrescarModal(); } catch (e) { /* si falla, se verá el formulario */ }
        }
      }
      // Al abrir la app se sube una vez (si ya hay sesión) para ponerse al día.
      if (haySesionGuardada()) setTimeout(function () { subir(false); }, 3000);
    })();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar);
  else iniciar();

  // Por si quieres dispararlo desde la consola o desde app.js más adelante.
  window.FullStatusSupabase = {
    subirAhora: function () { return subir(true); },
    haySesion: function () { return !!sesion || haySesionGuardada(); },
    abrir: function () { abrirModal(); },
    // Llama una función RPC con la sesión de admin (la usa supabase-calificaciones.js).
    // Devuelve { sinSesion: true } si no hay sesión; lanza error si Supabase la rechaza.
    rpc: async function (nombre, cuerpo) {
      const token = await obtenerToken();
      if (!token) return { sinSesion: true };
      const resp = await fetch(SUPABASE_URL + '/rest/v1/rpc/' + nombre, {
        method: 'POST',
        headers: { apikey: SUPABASE_ANON_KEY, Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: JSON.stringify(cuerpo)
      });
      const datos = await resp.json().catch(function () { return {}; });
      if (!resp.ok) throw new Error(datos.message || 'Error en ' + nombre + ' (' + resp.status + ')');
      return datos;
    },
    // PRISMAL MESH (21/dic/2026): llama una función Edge de Supabase (p. ej. «ia-lista») con la sesión de admin.
    // Devuelve { sinSesion: true } si no hay sesión; lanza un error con el mensaje en español que mande la función.
    funcion: async function (nombre, cuerpo) {
      const token = await obtenerToken();
      if (!token) return { sinSesion: true };
      const resp = await fetch(SUPABASE_URL + '/functions/v1/' + nombre, {
        method: 'POST',
        headers: { apikey: SUPABASE_ANON_KEY, Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: JSON.stringify(cuerpo || {})
      });
      const datos = await resp.json().catch(function () { return {}; });
      if (!resp.ok) { const e = new Error(datos.mensaje || datos.message || ('Error en ' + nombre + ' (' + resp.status + ')')); e.codigo = datos.error || ''; throw e; }
      return datos;
    },
    // Llamada REST a una tabla (la usa supabase-examenes.js): ruta SIN "/rest/v1/", por ejemplo
    // 'preguntas?select=id'. opciones = { method, headers, body } (el body se manda como JSON).
    // Devuelve { sinSesion: true } si no hay sesión; lanza error si Supabase la rechaza. La
    // seguridad real son las políticas RLS: solo la cuenta de administrador puede escribir.
    rest: async function (ruta, opciones) {
      const token = await obtenerToken();
      if (!token) return { sinSesion: true };
      opciones = opciones || {};
      const resp = await fetch(SUPABASE_URL + '/rest/v1/' + ruta, {
        method: opciones.method || 'GET',
        headers: Object.assign({ apikey: SUPABASE_ANON_KEY, Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, opciones.headers || {}),
        body: opciones.body === undefined ? undefined : JSON.stringify(opciones.body)
      });
      const texto = await resp.text();
      let datos = null;
      try { datos = texto ? JSON.parse(texto) : null; } catch (e) { /* respuesta sin JSON */ }
      if (!resp.ok) throw new Error((datos && (datos.message || datos.hint)) || 'Error en ' + ruta + ' (' + resp.status + ')');
      return datos;
    },
    // PRISMAL MESH (31/dic/2026): sube una imagen a Supabase Storage (la usa supabase-clases.js para la foto del equipo
    // del material visual). Solo la cuenta de administrador puede subir (políticas de storage.objects). Devuelve
    // { url } con el enlace público, o { sinSesion: true } si no hay sesión.
    subirImagen: async function (bucket, ruta, archivo) {
      const token = await obtenerToken();
      if (!token) return { sinSesion: true };
      const camino = String(ruta).split('/').map(encodeURIComponent).join('/');
      const resp = await fetch(SUPABASE_URL + '/storage/v1/object/' + encodeURIComponent(bucket) + '/' + camino, {
        method: 'POST',
        headers: { apikey: SUPABASE_ANON_KEY, Authorization: 'Bearer ' + token, 'Content-Type': archivo.type || 'image/jpeg', 'x-upsert': 'false' },
        body: archivo
      });
      if (!resp.ok) {
        const datos = await resp.json().catch(function () { return {}; });
        throw new Error(datos.message || datos.error || ('No se pudo subir la foto (' + resp.status + ')'));
      }
      return { url: SUPABASE_URL + '/storage/v1/object/public/' + encodeURIComponent(bucket) + '/' + camino };
    }
  };
})();
