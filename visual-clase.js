/* Propiedad intelectual de PRISMAL MESH. Todos los derechos reservados.
   PRISMAL MESH (31/dic/2026): MATERIAL VISUAL DE LAS CLASES.
   «¿Y el JSON dónde lo cargo o cómo?»: el profesor le pide a Gemini material visual para una clase y Gemini le da un
   JSON con «bloques». Aquí se lee, se revisa, se limpia y se dibuja:
   - comparador_tabs: dos pestañas (lado_a / lado_b) y una tabla rápida.
   - glosario_cards: tarjetas de términos con filtro por categoría.
   - diagrama_interactivo: un SVG con partes tocables (<g data-zona="…">) y la explicación de cada zona.
   - hotspot_hardware: puntos numerados sobre la foto del equipo (bornes), con su detalle y su advertencia.
   Este archivo es EL MISMO en FullStatus Admin (visual-clase.js: revisión, vista previa y acomodo de los puntos) y en
   FullStatus Student (copiado dentro de index.html entre las marcas VISUAL-CLASE). Si cambias uno, copia el otro.
   SEGURIDAD: el SVG viene de Gemini y la app del alumno tiene el puente con Android. Nunca se mete con innerHTML: se
   vuelve a construir etiqueta por etiqueta con una lista cerrada (sin scripts, eventos, <style>, enlaces, imágenes ni
   nada que cargue cosas de fuera). Se limpia al guardar y otra vez al dibujar. Todo el texto va con textContent. */
(function (g) {
  'use strict';
  var SVG = 'http://www.w3.org/2000/svg', XLINK = 'http://www.w3.org/1999/xlink';
  var LIM = { bloques: 20, items: 80, puntos: 12, filas: 20, zonas: 20, marcas: 40, svg: 100000, nodos: 4000 };
  var TIPOS = { comparador_tabs: 'Comparador', glosario_cards: 'Glosario', diagrama_interactivo: 'Diagrama', hotspot_hardware: 'Bornes del equipo' };
  var CLASE = { comparador_tabs: 'comp', glosario_cards: 'glos', diagrama_interactivo: 'diag', hotspot_hardware: 'bornes' };
  var ICONO_BLOQUE = { comparador_tabs: 'columns-2', glosario_cards: 'book-open', diagrama_interactivo: 'workflow', hotspot_hardware: 'map-pin' };

  // ------------------------------------------------------------------------------------------------ textos y datos
  function txt(v, max) {
    if (typeof v === 'number' && isFinite(v)) v = String(v);
    if (typeof v !== 'string') return '';
    v = v.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').replace(/[ \t]+\n/g, '\n').trim();
    return max && v.length > max ? v.slice(0, max - 1).replace(/\s+$/, '') + '…' : v;
  }
  function lista(v, max, largo) { return (Array.isArray(v) ? v : []).map(function (x) { return txt(x, largo || 300); }).filter(Boolean).slice(0, max); }
  function primero(o, claves) {
    for (var i = 0; i < claves.length; i++) { var v = o[claves[i]]; if (v != null && v !== '') return v; }
    return undefined;
  }
  function obj(x) { return x && typeof x === 'object' && !Array.isArray(x) ? x : {}; }
  function idSeguro(v, def) { var s = txt(v, 60).replace(/[^\w.-]+/g, '-').replace(/^-+|-+$/g, ''); return s || def; }
  function entero(v, def, min, max) { var n = Math.round(Number(v)); return isFinite(n) && n >= min && n <= max ? n : def; }
  function porciento(v, def) { var n = Number(v); return isFinite(n) ? Math.round(Math.max(0, Math.min(100, n)) * 10) / 10 : def; }
  function aspecto(v) {
    var m = /^\s*(\d+(?:\.\d+)?)\s*[\/:x]\s*(\d+(?:\.\d+)?)\s*$/.exec(String(v == null ? '' : v)), n = m ? Number(m[1]) / Number(m[2]) : Number(v);
    return isFinite(n) && n >= 0.3 && n <= 3 ? Math.round(n * 1000) / 1000 : 4 / 3;
  }
  // Colores de Gemini: solo #rgb o #rrggbb y que se lean con texto blanco encima (si no, el de siempre).
  function luz(hex) {
    var h = hex.slice(1); if (h.length === 3) h = h.replace(/./g, '$&$&');
    var c = [0, 2, 4].map(function (i) { var x = parseInt(h.substr(i, 2), 16) / 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); });
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  }
  function color(v, def) {
    v = typeof v === 'string' ? v.trim() : '';
    if (!/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(v)) return def;
    return 1.05 / (luz(v) + 0.05) >= 4.5 ? v.toLowerCase() : def;
  }
  function url(v) {
    if (typeof v !== 'string') return null;
    v = v.trim();
    if (!/^https:\/\//i.test(v) || v.length > 600 || /[\s"'<>\\]/.test(v)) return null;
    try { var u = new URL(v); return u.protocol === 'https:' ? u.href : null; } catch (e) { return null; }
  }

  // ------------------------------------------------------------------------------------------------ leer el JSON
  // Recorre el texto como lo haría JSON.parse y lo arregla donde Gemini (o el copiar y pegar) lo suele romper: saltos
  // de renglón dentro de un texto, diagonales de más (\'), comas colgantes y texto antes o después del JSON. Guarda los
  // puntos donde termina cada valor para rescatar los bloques completos si el texto se cortó.
  function escanear(t) {
    var o = [], pila = [], enCad = false, esc = false, fin = -1, cortes = [];
    for (var i = 0; i < t.length; i++) {
      var c = t.charAt(i);
      if (enCad) {
        if (esc) {
          esc = false;
          if ('"\\/bfnrtu'.indexOf(c) >= 0) { o.push(c); continue; }
          o.pop();   // escape inválido (\' o \x): se quita la diagonal y sigue como letra normal
        } else if (c === '\\') { o.push(c); esc = true; continue; }
        else if (c === '"') { enCad = false; o.push(c); continue; }
        if (c === '\n') o.push('\\n');
        else if (c === '\t') o.push('\\t');
        else if (c >= ' ') o.push(c);
        continue;
      }
      if (c === '"') { enCad = true; o.push(c); continue; }
      if (c === '{' || c === '[') { pila.push(c); o.push(c); continue; }
      if (c === '}' || c === ']') {
        var j = o.length - 1;
        while (j >= 0 && /\s/.test(o[j])) j--;
        if (o[j] === ',') o.splice(j, 1);
        pila.pop(); o.push(c);
        if (!pila.length) { fin = i; break; }
        cortes.push({ n: o.length, pila: pila.join('') });
        continue;
      }
      o.push(c);
    }
    return { o: o, completo: fin >= 0, cortes: cortes };
  }
  function cerrar(pila) { return pila.split('').reverse().map(function (c) { return c === '{' ? '}' : ']'; }).join(''); }
  // Texto cortado: se cierra en el último bloque completo de «bloques» (la pila ahí es «{[»: el objeto y la lista).
  function rescatar(e) {
    var cands = e.cortes.filter(function (k) { return k.pila === '{['; });
    for (var i = cands.length - 1, n = 0; i >= 0 && n < 40; i--, n++) {
      try {
        var r = JSON.parse(e.o.slice(0, cands[i].n).join('') + cerrar(cands[i].pila));
        if (r && Array.isArray(r.bloques) && r.bloques.length) return { obj: r, n: cands[i].n };
      } catch (x) { /* se prueba con el corte anterior */ }
    }
    return null;
  }
  function tituloSiguiente(resto) {
    var m = /"titulo"\s*:\s*"((?:[^"\\]|\\.){1,160})"/.exec(resto);
    if (!m) return '';
    try { return txt(JSON.parse('"' + m[1] + '"'), 80); } catch (e) { return ''; }
  }
  function errorSintaxis(x, t) {
    var m = /position (\d+)/i.exec(String(x && x.message)), pos = m ? Number(m[1]) : -1;
    var cerca = pos >= 0 ? t.slice(Math.max(0, pos - 30), pos + 10).replace(/\s+/g, ' ').trim() : '';
    return 'El JSON tiene un error' + (cerca ? ' cerca de «…' + cerca + '…»' : '') + '. Suele ser una coma o unas comillas de más. Pídele a Gemini que te lo dé otra vez y cópialo con el botón de copiar del bloque de código.';
  }
  function leer(texto) {
    var t = String(texto || '').replace(/^\uFEFF/, '').trim();
    if (!t) return { error: 'Pega el JSON que te dio Gemini.', avisos: [] };
    var f = /```[a-z]*[ \t]*\n?([\s\S]*?)(```|$)/i.exec(t);
    if (f && f[1].indexOf('{') >= 0) t = f[1];
    var i = t.indexOf('{');
    if (i < 0) return { error: 'Eso no parece el JSON: debe empezar con «{». Pídele a Gemini «dame solo el JSON en un bloque de código».', avisos: [] };
    var e = escanear(t.slice(i)), datos, avisos = [];
    if (e.completo) {
      var limpio = e.o.join('');
      try { datos = JSON.parse(limpio); } catch (x) { return { error: errorSintaxis(x, limpio), avisos: [] }; }
    } else {
      var r = rescatar(e);
      if (!r) return { error: 'El JSON está incompleto: se cortó antes de terminar. Pasa cuando el texto es muy largo para copiarlo a mano. En Gemini toca el botón de copiar del bloque de código y pégalo otra vez.', avisos: [] };
      datos = r.obj;
      var nom = tituloSiguiente(e.o.slice(r.n).join(''));
      avisos.push('El JSON se cortó al final: ' + (nom ? 'el bloque «' + nom + '» quedó a medias y no se incluye.' : 'el último bloque quedó a medias y no se incluye.') + ' Para tenerlo, cópialo otra vez completo con el botón de copiar de Gemini.');
    }
    var n = normalizar(datos);
    n.avisos = avisos.concat(n.avisos || []);
    return n;
  }

  // ------------------------------------------------------------------------------------------------ revisar bloques
  var NORM = {
    comparador_tabs: function (b, avisos, nombre) {
      function lado(x, def, col) {
        x = obj(x);
        return { etiqueta: txt(primero(x, ['etiqueta', 'titulo', 'nombre']), 60) || def, color: color(x.color, col),
          resumen: txt(primero(x, ['resumen', 'descripcion']), 700), puntos: lista(primero(x, ['puntos', 'caracteristicas']), LIM.puntos, 300), ejemplo: txt(x.ejemplo, 400) };
      }
      var lados = Array.isArray(b.lados) ? b.lados : [];
      var a = lado(b.lado_a || lados[0], 'Opción A', '#b45309'), z = lado(b.lado_b || lados[1], 'Opción B', '#1d4ed8');
      var filas = (Array.isArray(b.tabla_rapida) ? b.tabla_rapida : Array.isArray(b.tabla) ? b.tabla : []).slice(0, LIM.filas).map(function (f) {
        f = obj(f); return { criterio: txt(f.criterio, 80), a: txt(f.a, 200), b: txt(f.b, 200) };
      }).filter(function (f) { return f.criterio && (f.a || f.b); });
      var vacio = function (l) { return !l.resumen && !l.puntos.length && !l.ejemplo; };
      if (vacio(a) && vacio(z) && !filas.length) { avisos.push('«' + nombre + '» viene vacío: no se incluye.'); return null; }
      return { titulo: txt(b.titulo, 120) || (a.etiqueta + ' vs. ' + z.etiqueta), subtitulo: txt(b.subtitulo, 200), lado_a: a, lado_b: z, tabla_rapida: filas };
    },
    glosario_cards: function (b, avisos, nombre) {
      var items = (Array.isArray(b.items) ? b.items : Array.isArray(b.terminos) ? b.terminos : []).slice(0, LIM.items).map(function (x) {
        x = obj(x);
        var it = { termino: txt(primero(x, ['termino', 'nombre', 'titulo']), 80), categoria: txt(x.categoria, 40), resumen: txt(primero(x, ['resumen', 'definicion', 'descripcion']), 600),
          ejemplo: txt(x.ejemplo, 300), icono: txt(x.icono, 30).toLowerCase() };
        var u = url(x.imagen_url);
        if (u) { it.imagen_url = u; it.imagen_alt = txt(x.imagen_alt, 140) || it.termino; }
        return it;
      }).filter(function (x) { return x.termino && x.resumen; });
      if (!items.length) { avisos.push('«' + nombre + '» no trae términos con su explicación: no se incluye.'); return null; }
      var cats = lista(b.categorias, 12, 40);
      items.forEach(function (x) { if (x.categoria && cats.indexOf(x.categoria) < 0 && cats.length < 12) cats.push(x.categoria); });
      cats = cats.filter(function (c) { return items.some(function (x) { return x.categoria === c; }); });
      return { titulo: txt(b.titulo, 120) || 'Glosario', categorias: cats, items: items };
    },
    diagrama_interactivo: function (b, avisos, nombre) {
      var svg = limpiarSvg(typeof b.svg === 'string' ? b.svg : '', '');
      if (!svg) { avisos.push('«' + nombre + '» no trae un dibujo que se pueda mostrar: no se incluye.'); return null; }
      var enDibujo = zonasDelSvg(svg.el), zonas = leerZonas(b);
      enDibujo.forEach(function (z) { if (!zonas.some(function (x) { return x.id === z.id; })) zonas.push({ id: z.id, titulo: z.titulo || z.id, descripcion: '', detalle_extra: '', puntos: [] }); });
      if (!enDibujo.length) avisos.push('El dibujo de «' + nombre + '» no tiene partes tocables (data-zona): se verá fijo, con los botones abajo.');
      if (zonas.length && zonas.every(function (z) { return !z.descripcion; })) avisos.push('«' + nombre + '» no trae la explicación de sus partes: al tocarlas solo se marca cuál es.');
      if (svg.quitado) avisos.push('Del dibujo de «' + nombre + '» se quitaron ' + svg.quitado + (svg.quitado === 1 ? ' cosa que no es segura' : ' cosas que no son seguras') + ' o que la app no puede mostrar.');
      return { titulo: txt(b.titulo, 120) || 'Diagrama', instruccion: txt(b.instruccion, 300), svg: svg.texto, zonas: zonas.slice(0, LIM.zonas) };
    },
    hotspot_hardware: function (b, avisos, nombre) {
      var vistos = {};
      var puntos = (Array.isArray(b.puntos) ? b.puntos : []).slice(0, LIM.marcas).map(function (x, i) {
        x = obj(x);
        return { numero: entero(x.numero, i + 1, 1, 99), x: porciento(x.x, 50), y: porciento(x.y, 50), titulo: txt(x.titulo, 100), tipo: txt(x.tipo, 40),
          detalle: txt(primero(x, ['detalle', 'descripcion']), 500), advertencia: txt(x.advertencia, 300) };
      }).filter(function (p) {
        if (!p.titulo) return false;
        while (vistos[p.numero]) p.numero++;
        vistos[p.numero] = 1; return p.numero <= 99;
      });
      if (!puntos.length) { avisos.push('«' + nombre + '» no trae puntos con su nombre: no se incluye.'); return null; }
      var r = { titulo: txt(b.titulo, 120) || 'Bornes del equipo', instruccion: txt(b.instruccion, 300), imagen_url: url(b.imagen_url), aspect_ratio: aspecto(b.aspect_ratio),
        placeholder_texto: txt(b.placeholder_texto, 200), puntos: puntos };
      if (!r.imagen_url) avisos.push('«' + nombre + '» todavía no tiene la foto del equipo: guarda el material y súbela abajo. Mientras, tus alumnos ven la lista de puntos.');
      avisos.push('Revisa con el manual del equipo los bornes y voltajes de «' + nombre + '» antes de publicarlo: Gemini se puede equivocar en esos datos.');
      return r;
    }
  };
  function leerZonas(b) {
    var v = primero(b, ['zonas', 'fases', 'pasos', 'hotspots', 'areas', 'etapas']);
    if (v && !Array.isArray(v) && typeof v === 'object') {
      v = Object.keys(v).map(function (k) { var x = v[k]; return typeof x === 'string' ? { id: k, descripcion: x } : Object.assign({ id: k }, obj(x)); });
    }
    var vistos = {};
    return (Array.isArray(v) ? v : []).map(function (x) {
      x = obj(x);
      return { id: idSeguro(primero(x, ['id', 'zona', 'data_zona', 'clave']), ''), titulo: txt(primero(x, ['titulo', 'nombre', 'etiqueta', 'label']), 100),
        descripcion: txt(primero(x, ['descripcion', 'detalle', 'texto', 'explicacion', 'contenido', 'resumen']), 700),
        detalle_extra: txt(primero(x, ['detalle_extra', 'extra', 'dato_extra', 'nota']), 400), puntos: lista(x.puntos, 8, 300) };
    }).filter(function (z) {
      if (!z.id || vistos[z.id]) return false;
      vistos[z.id] = 1; if (!z.titulo) z.titulo = z.id; return true;
    }).slice(0, LIM.zonas);
  }
  function normalizar(datos) {
    var avisos = [], esLista = Array.isArray(datos), o = obj(datos);
    var bloques = esLista ? datos : primero(o, ['bloques', 'blocks', 'recursos']);
    if (!Array.isArray(bloques) || !bloques.length) return { error: 'El JSON no trae «bloques»: no hay nada que mostrar.', avisos: avisos };
    var doc = { version: 1, titulo: esLista ? '' : txt(o.titulo, 160), descripcion: esLista ? '' : txt(o.descripcion, 400), bloques: [] }, usados = {};
    bloques.slice(0, LIM.bloques).forEach(function (b, i) {
      b = obj(b);
      var tipo = txt(b.tipo, 40), f = NORM[tipo], nombre = txt(b.titulo, 80) || ('el bloque ' + (i + 1));
      if (!f) { avisos.push('«' + nombre + '» es de un tipo que la app todavía no sabe mostrar (' + (tipo || 'sin tipo') + '): tus alumnos no lo verán.'); return; }
      var r = f(b, avisos, nombre);
      if (!r) return;
      var id = idSeguro(b.id, 'b' + (i + 1));
      while (usados[id]) id += '-' + (i + 1);
      usados[id] = 1;
      var fila = { id: id, tipo: tipo };
      Object.keys(r).forEach(function (k) { fila[k] = r[k]; });
      doc.bloques.push(fila);
    });
    if (bloques.length > LIM.bloques) avisos.push('Trae más de ' + LIM.bloques + ' bloques: solo se usan los primeros ' + LIM.bloques + '.');
    if (!doc.bloques.length) return { error: 'Ningún bloque se puede mostrar.', avisos: avisos };
    return { doc: doc, avisos: avisos };
  }
  function resumen(doc) {
    var b = (doc && doc.bloques) || [];
    return b.length + (b.length === 1 ? ' bloque: ' : ' bloques: ') + b.map(function (x) { return TIPOS[x.tipo] || x.tipo; }).join(', ');
  }

  // ------------------------------------------------------------------------------------------------ SVG limpio
  var ETIQ = {};
  ('svg g defs marker path rect circle ellipse line polyline polygon text tspan title desc lineargradient radialgradient stop clippath mask pattern symbol use ' +
    'filter fegaussianblur feoffset feblend feflood fecomposite femerge femergenode fedropshadow fecolormatrix').split(' ').forEach(function (k) { ETIQ[k] = 1; });
  var INOFENSIVAS = { metadata: 1, 'sodipodi:namedview': 1 };
  var ATR = {};
  ('id x y x1 y1 x2 y2 cx cy r rx ry fx fy width height d points viewbox preserveaspectratio transform fill fill-opacity fill-rule clip-rule ' +
    'stroke stroke-width stroke-opacity stroke-linecap stroke-linejoin stroke-dasharray stroke-dashoffset stroke-miterlimit opacity ' +
    'font-family font-size font-weight font-style font-variant text-anchor dominant-baseline alignment-baseline baseline-shift letter-spacing word-spacing text-decoration ' +
    'dx dy textlength lengthadjust offset stop-color stop-opacity gradientunits gradienttransform spreadmethod ' +
    'markerwidth markerheight refx refy orient markerunits marker-start marker-mid marker-end clip-path clippathunits mask maskunits maskcontentunits ' +
    'patternunits patterncontentunits patterntransform pointer-events cursor visibility display vector-effect paint-order filter ' +
    'stddeviation in in2 result mode operator k1 k2 k3 k4 flood-color flood-opacity values type color style data-zona aria-label href xlink:href').split(' ').forEach(function (k) { ATR[k] = 1; });
  var CSS = {};
  ('fill fill-opacity fill-rule stroke stroke-width stroke-opacity stroke-linecap stroke-linejoin stroke-dasharray stroke-dashoffset opacity font-family ' +
    'font-size font-weight font-style text-anchor dominant-baseline letter-spacing cursor pointer-events display visibility stop-color stop-opacity').split(' ').forEach(function (k) { CSS[k] = 1; });
  function limpiarEstilo(v) {
    return String(v).split(';').map(function (d) {
      var i = d.indexOf(':');
      if (i < 0) return '';
      var p = d.slice(0, i).trim().toLowerCase(), val = d.slice(i + 1).trim();
      if (!CSS[p] || !val || /url\s*\(|expression|javascript|[\\<>@{}]/i.test(val)) return '';
      return p + ':' + val;
    }).filter(Boolean).join(';');
  }
  // Devuelve { el, texto, quitado } o null si no es un SVG que se pueda leer. «prefijo» va delante de cada id (para que
  // dos dibujos en la misma pantalla no se pisen las flechas).
  function limpiarSvg(texto, prefijo) {
    texto = String(texto || '').trim().replace(/^<\?xml[^>]*\?>\s*/i, '');
    if (!texto || texto.length > LIM.svg || /<!ENTITY|<!DOCTYPE/i.test(texto) || !/^<svg[\s>]/i.test(texto)) return null;
    if (!/^<svg[^>]*\sxmlns\s*=/i.test(texto)) texto = texto.replace(/^<svg/i, '<svg xmlns="' + SVG + '"');
    var xml;
    try { xml = new DOMParser().parseFromString(texto, 'image/svg+xml'); } catch (e) { return null; }
    if (!xml || !xml.documentElement || xml.getElementsByTagName('parsererror').length || xml.documentElement.localName !== 'svg' || xml.documentElement.namespaceURI !== SVG) return null;
    var quitado = 0, nodos = 0;
    var pref = function (id) { return (prefijo || '') + id; };
    function copiar(n, prof) {
      if (n.nodeType === 3) return document.createTextNode(n.nodeValue);
      if (n.nodeType !== 1) return null;
      if (++nodos > LIM.nodos || prof > 40) { quitado++; return null; }
      var nombre = n.localName, bajo = nombre.toLowerCase();
      if (n.namespaceURI !== SVG) { if (!INOFENSIVAS[String(n.nodeName).toLowerCase()]) quitado++; return null; }
      if (bajo === 'a') { nombre = 'g'; bajo = 'g'; }
      if (!ETIQ[bajo]) { if (!INOFENSIVAS[bajo]) quitado++; return null; }
      var el = document.createElementNS(SVG, nombre);
      for (var i = 0; i < n.attributes.length; i++) {
        var a = n.attributes[i], an = a.name, ab = an.toLowerCase(), v = a.value;
        if (/^on/i.test(ab)) { quitado++; continue; }
        if (!ATR[ab] || v.length > 20000) continue;
        if (ab === 'style') {
          var limpio = limpiarEstilo(v);
          if (/url\s*\(|expression|javascript|@import/i.test(v)) quitado++;
          if (limpio) el.setAttribute('style', limpio);
          continue;
        }
        if (/javascript:|vbscript:|data:|expression\s*\(/i.test(v)) { quitado++; continue; }
        if (ab === 'href' || ab === 'xlink:href') {
          var h = /^\s*#([\w.-]+)\s*$/.exec(v);
          if (!h) { quitado++; continue; }
          el.setAttributeNS(XLINK, 'xlink:href', '#' + pref(h[1])); el.setAttribute('href', '#' + pref(h[1]));
          continue;
        }
        if (/url\s*\(/i.test(v)) {
          var u = /^\s*url\(\s*['"]?#([\w.-]+)['"]?\s*\)\s*$/i.exec(v);
          if (!u) { quitado++; continue; }
          v = 'url(#' + pref(u[1]) + ')';
        }
        if (ab === 'id') { v = idSeguro(v, ''); if (!v) continue; v = pref(v); }
        else if (ab === 'data-zona') { v = idSeguro(v, ''); if (!v) continue; }
        el.setAttribute(an, v);
      }
      for (var c = n.firstChild; c; c = c.nextSibling) {
        if (c.nodeType === 3 && !/^(text|tspan|title|desc)$/.test(bajo)) continue;
        var hijo = copiar(c, prof + 1);
        if (hijo) el.appendChild(hijo);
      }
      return el;
    }
    var el = copiar(xml.documentElement, 0);
    if (!el) return null;
    if (!el.getAttribute('viewBox')) {
      var w = parseFloat(el.getAttribute('width')), h = parseFloat(el.getAttribute('height'));
      if (w > 0 && h > 0) el.setAttribute('viewBox', '0 0 ' + w + ' ' + h);
    }
    el.removeAttribute('width'); el.removeAttribute('height');
    return { el: el, texto: new XMLSerializer().serializeToString(el), quitado: quitado };
  }
  function zonasDelSvg(svg) {
    var vistos = {}, r = [];
    Array.prototype.forEach.call(svg.querySelectorAll('[data-zona]'), function (gz) {
      var id = gz.getAttribute('data-zona');
      if (!id || vistos[id]) return;
      vistos[id] = 1;
      var t = gz.querySelector('text');
      r.push({ id: id, titulo: t ? txt(t.textContent, 100) : '' });
    });
    return r;
  }

  // ------------------------------------------------------------------------------------------------ dibujar
  // Íconos sencillos de línea (24×24), armados elemento por elemento.
  var ICONOS = {
    'columns-2': [['rect', { x: 3, y: 3, width: 18, height: 18, rx: 2 }], ['path', { d: 'M12 3v18' }]],
    'book-open': [['path', { d: 'M2 4h6a4 4 0 0 1 4 4v13a3 3 0 0 0-3-3H2z' }], ['path', { d: 'M22 4h-6a4 4 0 0 0-4 4v13a3 3 0 0 1 3-3h7z' }]],
    'workflow': [['rect', { x: 3, y: 3, width: 8, height: 8, rx: 2 }], ['path', { d: 'M7 11v4a2 2 0 0 0 2 2h4' }], ['rect', { x: 13, y: 13, width: 8, height: 8, rx: 2 }]],
    'map-pin': [['path', { d: 'M20 10c0 5-5.5 10.2-7.4 11.8a1 1 0 0 1-1.2 0C9.5 20.2 4 15 4 10a8 8 0 0 1 16 0' }], ['circle', { cx: 12, cy: 10, r: 3 }]],
    'cpu': [['rect', { x: 4, y: 4, width: 16, height: 16, rx: 2 }], ['rect', { x: 9, y: 9, width: 6, height: 6, rx: 1 }], ['path', { d: 'M15 2v2M15 20v2M2 15h2M2 9h2M20 15h2M20 9h2M9 2v2M9 20v2' }]],
    'zap': [['path', { d: 'M13 2 3 14h9l-1 8 10-12h-9l1-8z' }]],
    'toggle-right': [['rect', { x: 2, y: 6, width: 20, height: 12, rx: 6 }], ['circle', { cx: 16, cy: 12, r: 2 }]],
    'toggle-left': [['rect', { x: 2, y: 6, width: 20, height: 12, rx: 6 }], ['circle', { cx: 8, cy: 12, r: 2 }]],
    'plug': [['path', { d: 'M12 22v-5M9 8V2M15 8V2M18 8v5a4 4 0 0 1-4 4h-4a4 4 0 0 1-4-4V8z' }]],
    'gauge': [['path', { d: 'm12 14 4-4' }], ['path', { d: 'M3.34 19a10 10 0 1 1 17.32 0' }]],
    'wifi': [['path', { d: 'M12 20h.01M2 8.82a15 15 0 0 1 20 0M5 12.86a10 10 0 0 1 14 0M8.5 16.43a5 5 0 0 1 7 0' }]],
    'network': [['rect', { x: 16, y: 16, width: 6, height: 6, rx: 1 }], ['rect', { x: 2, y: 16, width: 6, height: 6, rx: 1 }], ['rect', { x: 9, y: 2, width: 6, height: 6, rx: 1 }], ['path', { d: 'M5 16v-3a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v3M12 12V8' }]],
    'lightbulb': [['path', { d: 'M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5M9 18h6M10 22h4' }]],
    'activity': [['path', { d: 'M22 12h-4l-3 9L9 3l-3 9H2' }]],
    'power': [['path', { d: 'M12 2v10M18.4 6.6a9 9 0 1 1-12.77.04' }]],
    'monitor': [['rect', { x: 2, y: 3, width: 20, height: 14, rx: 2 }], ['path', { d: 'M8 21h8M12 17v4' }]],
    'server': [['rect', { x: 2, y: 2, width: 20, height: 8, rx: 2 }], ['rect', { x: 2, y: 14, width: 20, height: 8, rx: 2 }], ['path', { d: 'M6 6h.01M6 18h.01' }]],
    'thermometer': [['path', { d: 'M14 4v10.54a4 4 0 1 1-4 0V4a2 2 0 0 1 4 0z' }]],
    'timer': [['path', { d: 'M10 2h4M12 14l3-3' }], ['circle', { cx: 12, cy: 14, r: 8 }]],
    'shield': [['path', { d: 'M20 13c0 5-3.5 7.5-7.7 9a1 1 0 0 1-.6 0C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.2-2.7a1.2 1.2 0 0 1 1.6 0C14.5 3.8 17 5 19 5a1 1 0 0 1 1 1z' }]],
    'cog': [['circle', { cx: 12, cy: 12, r: 3 }], ['path', { d: 'M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9 7 7M17 17l2.1 2.1M4.9 19.1 7 17M17 7l2.1-2.1' }]],
    'info': [['circle', { cx: 12, cy: 12, r: 10 }], ['path', { d: 'M12 16v-4M12 8h.01' }]],
    'alerta': [['path', { d: 'm21.7 18-8-14a2 2 0 0 0-3.5 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.7-3' }], ['path', { d: 'M12 9v4M12 17h.01' }]]
  };
  var ALIAS = { settings: 'cog', gear: 'cog', 'toggle': 'toggle-right', 'switch': 'toggle-right', bolt: 'zap', 'triangle-alert': 'alerta', 'alert-triangle': 'alerta', chip: 'cpu', 'memory': 'cpu', 'book': 'book-open', 'cable': 'plug', 'radio': 'wifi' };
  function icono(nombre) {
    var d = ICONOS[ALIAS[nombre] || nombre];
    if (!d) return null;
    var s = document.createElementNS(SVG, 'svg');
    [['viewBox', '0 0 24 24'], ['fill', 'none'], ['stroke', 'currentColor'], ['stroke-width', '2'], ['stroke-linecap', 'round'], ['stroke-linejoin', 'round'], ['aria-hidden', 'true'], ['focusable', 'false']]
      .forEach(function (p) { s.setAttribute(p[0], p[1]); });
    d.forEach(function (p) { var e = document.createElementNS(SVG, p[0]); Object.keys(p[1]).forEach(function (k) { e.setAttribute(k, String(p[1][k])); }); s.appendChild(e); });
    return s;
  }
  function nodo(tag, texto, clase) { var e = document.createElement(tag); if (texto) e.textContent = texto; if (clase) e.className = clase; return e; }
  function boton(texto, clase) { var b = nodo('button', texto, clase); b.type = 'button'; return b; }
  function conEtiqueta(clase, etq, texto) { var p = nodo('p', '', clase); p.appendChild(nodo('b', etq + ' ')); p.appendChild(document.createTextNode(texto)); return p; }
  function seccion(b, op) {
    var s = nodo('section', '', 'vis-bloque vis-' + CLASE[b.tipo] + (op.claseBloque ? ' ' + op.claseBloque : ''));
    var cab = nodo('div', '', 'vis-cab'), ic = icono(ICONO_BLOQUE[b.tipo]);
    if (ic) { var sp = nodo('span', '', 'vis-ico'); sp.appendChild(ic); cab.appendChild(sp); }
    cab.appendChild(nodo('h3', b.titulo, 'vis-tit'));
    s.appendChild(cab);
    return s;
  }
  function marcar(lista, elegido) { lista.forEach(function (x) { var si = x === elegido; x.classList.toggle('act', si); x.setAttribute('aria-pressed', si ? 'true' : 'false'); }); }

  function dibComparador(b, op) {
    var s = seccion(b, op);
    if (b.subtitulo) s.appendChild(nodo('p', b.subtitulo, 'vis-sub'));
    var lados = [b.lado_a, b.lado_b], tabs = nodo('div', '', 'vis-tabs'), panel = nodo('div', '', 'vis-lado'), bots = [];
    tabs.setAttribute('role', 'tablist');
    panel.setAttribute('role', 'tabpanel');
    function elegir(i) {
      var l = lados[i];
      bots.forEach(function (bt, j) { bt.setAttribute('aria-selected', i === j ? 'true' : 'false'); bt.classList.toggle('act', i === j); bt.tabIndex = i === j ? 0 : -1; });
      panel.textContent = '';
      panel.style.setProperty('--vis-color', l.color);
      if (l.resumen) panel.appendChild(nodo('p', l.resumen, 'vis-resumen'));
      if (l.puntos.length) { var ul = nodo('ul', '', 'vis-puntos'); l.puntos.forEach(function (p) { ul.appendChild(nodo('li', p)); }); panel.appendChild(ul); }
      if (l.ejemplo) panel.appendChild(conEtiqueta('vis-ej', 'Ejemplo:', l.ejemplo));
    }
    lados.forEach(function (l, i) {
      var bt = boton(l.etiqueta, 'vis-tab');
      bt.setAttribute('role', 'tab');
      bt.style.setProperty('--vis-color', l.color);
      bt.onclick = function () { elegir(i); };
      bots.push(bt); tabs.appendChild(bt);
    });
    tabs.addEventListener('keydown', function (e) {
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      var i = bots.indexOf(document.activeElement);
      if (i < 0) return;
      e.preventDefault(); var n = (i + 1) % bots.length; elegir(n); bots[n].focus();
    });
    s.appendChild(tabs); s.appendChild(panel);
    elegir(0);
    if (b.tabla_rapida.length) {
      var caja = nodo('div', '', 'vis-tabla'), t = nodo('table'), th = nodo('thead'), tr = nodo('tr'), tb = nodo('tbody');
      [['Criterio', null], [b.lado_a.etiqueta, b.lado_a.color], [b.lado_b.etiqueta, b.lado_b.color]].forEach(function (c) {
        var h = nodo('th', c[0]); h.scope = 'col'; if (c[1]) h.style.setProperty('--vis-color', c[1]); tr.appendChild(h);
      });
      th.appendChild(tr); t.appendChild(th);
      b.tabla_rapida.forEach(function (f) {
        var r = nodo('tr'), c0 = nodo('th', f.criterio); c0.scope = 'row';
        r.appendChild(c0); r.appendChild(nodo('td', f.a)); r.appendChild(nodo('td', f.b)); tb.appendChild(r);
      });
      t.appendChild(tb); caja.appendChild(t); s.appendChild(caja);
    }
    return s;
  }

  function dibGlosario(b, op) {
    var s = seccion(b, op), cajas = [];
    if (b.categorias.length > 1) {
      var fil = nodo('div', '', 'vis-filtros'), bots = [];
      fil.setAttribute('role', 'group'); fil.setAttribute('aria-label', 'Filtrar por categoría');
      ['Todos'].concat(b.categorias).forEach(function (c, i) {
        var bt = boton(c, 'vis-chip');
        bt.onclick = function () { marcar(bots, bt); cajas.forEach(function (k) { k.el.hidden = i > 0 && k.cat !== c; }); };
        bots.push(bt); fil.appendChild(bt);
      });
      marcar(bots, bots[0]);
      s.appendChild(fil);
    }
    var rej = nodo('div', '', 'vis-tarjetas');
    b.items.forEach(function (x) {
      var t = nodo('article', '', 'vis-tarj'), cab = nodo('div', '', 'vis-tarj-cab'), ic = nodo('span', '', 'vis-tarj-ico'), sv = icono(x.icono);
      ic.setAttribute('aria-hidden', 'true');
      if (sv) ic.appendChild(sv); else ic.textContent = x.termino.charAt(0).toUpperCase();
      cab.appendChild(ic);
      var tt = nodo('div', '', 'vis-tarj-tt');
      tt.appendChild(nodo('h4', x.termino));
      if (x.categoria) tt.appendChild(nodo('span', x.categoria, 'vis-cat'));
      cab.appendChild(tt); t.appendChild(cab);
      t.appendChild(nodo('p', x.resumen, 'vis-def'));
      if (x.ejemplo) t.appendChild(conEtiqueta('vis-ej', 'Ejemplo:', x.ejemplo));
      if (x.imagen_url) {
        var im = document.createElement('img');
        im.className = 'vis-img'; im.alt = x.imagen_alt || x.termino; im.loading = 'lazy'; im.decoding = 'async'; im.referrerPolicy = 'no-referrer';
        im.onerror = function () { if (im.parentNode) im.parentNode.removeChild(im); };
        im.src = x.imagen_url; t.appendChild(im);
      }
      rej.appendChild(t); cajas.push({ el: t, cat: x.categoria });
    });
    s.appendChild(rej);
    return s;
  }

  var cuenta = 0;
  function dibDiagrama(b, op) {
    var r = limpiarSvg(b.svg, 'vz' + (++cuenta) + '-');
    if (!r) return null;
    var s = seccion(b, op);
    if (b.instruccion && b.zonas.length) s.appendChild(nodo('p', b.instruccion, 'vis-sub'));
    var caja = nodo('div', '', 'vis-svg'), svg = r.el, grupos = {}, porId = {}, bots = [];
    svg.setAttribute('role', 'group'); svg.setAttribute('aria-label', b.titulo);
    caja.appendChild(svg); s.appendChild(caja);
    Array.prototype.forEach.call(svg.querySelectorAll('[data-zona]'), function (gz) { var id = gz.getAttribute('data-zona'); (grupos[id] = grupos[id] || []).push(gz); });
    var info = nodo('div', '', 'vis-info');
    info.setAttribute('aria-live', 'polite');
    function elegir(id) {
      var z = b.zonas.filter(function (x) { return x.id === id; })[0];
      if (!z) return;
      caja.classList.add('con-sel');
      Object.keys(grupos).forEach(function (k) { grupos[k].forEach(function (gz) { gz.classList.toggle('vis-act', k === id); }); });
      marcar(bots, porId[id]);
      info.textContent = '';
      info.appendChild(nodo('h4', z.titulo));
      if (z.descripcion) info.appendChild(nodo('p', z.descripcion));
      if (z.puntos.length) { var ul = nodo('ul', '', 'vis-puntos'); z.puntos.forEach(function (p) { ul.appendChild(nodo('li', p)); }); info.appendChild(ul); }
      if (z.detalle_extra) info.appendChild(conEtiqueta('vis-extra', 'Dato extra:', z.detalle_extra));
    }
    var fila = nodo('div', '', 'vis-zonas');
    b.zonas.forEach(function (z) {
      var bt = boton(z.titulo, 'vis-chip');
      bt.onclick = function () { elegir(z.id); };
      porId[z.id] = bt; bots.push(bt); fila.appendChild(bt);
      (grupos[z.id] || []).forEach(function (gz) {
        gz.setAttribute('tabindex', '0'); gz.setAttribute('role', 'button'); gz.setAttribute('aria-label', z.titulo);
        gz.addEventListener('click', function () { elegir(z.id); });
        gz.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); elegir(z.id); } });
      });
    });
    if (b.zonas.length) {
      marcar(bots, null);
      info.appendChild(nodo('p', 'Toca una parte del dibujo o uno de los botones.', 'vis-vacio'));
      s.appendChild(fila); s.appendChild(info);
    }
    return s;
  }

  // Bornes del equipo. Sin foto, el alumno ve la lista de puntos (en el Admin, op.plantilla muestra el recuadro donde
  // irá la foto). Con op.editar el profesor elige un punto y toca su lugar en la foto: op.alMover(idBloque, numero, x, y).
  function dibBornes(b, op) {
    var s = seccion(b, op), hayFoto = !!b.imagen_url, verFoto = hayFoto || !!op.plantilla;
    if (b.instruccion && hayFoto) s.appendChild(nodo('p', b.instruccion, 'vis-sub'));
    var marcas = {}, items = {}, elegido = null, info = nodo('div', '', 'vis-info');
    info.setAttribute('aria-live', 'polite');
    function punto(n) { return b.puntos.filter(function (p) { return p.numero === n; })[0]; }
    function elegir(n) {
      var p = punto(n);
      if (!p) return;
      elegido = n;
      Object.keys(marcas).forEach(function (k) { marcas[k].classList.toggle('act', Number(k) === n); });
      Object.keys(items).forEach(function (k) { items[k].classList.toggle('act', Number(k) === n); items[k].setAttribute('aria-pressed', Number(k) === n ? 'true' : 'false'); });
      info.textContent = '';
      var h = nodo('h4', '', 'vis-pt-tit');
      h.appendChild(nodo('span', String(p.numero), 'vis-pt-n'));
      h.appendChild(document.createTextNode(p.titulo));
      info.appendChild(h);
      if (p.tipo) info.appendChild(nodo('span', p.tipo, 'vis-cat'));
      if (p.detalle) info.appendChild(nodo('p', p.detalle));
      if (p.advertencia) {
        var adv = nodo('div', '', 'vis-adv'), ia = icono('alerta');
        if (ia) adv.appendChild(ia);
        adv.appendChild(conEtiqueta('', 'Precaución:', p.advertencia));
        info.appendChild(adv);
      }
    }
    if (verFoto) {
      var fig = nodo('div', '', 'vis-foto' + (hayFoto ? '' : ' sin-foto'));
      if (hayFoto) {
        var im = document.createElement('img');
        im.alt = 'Foto del equipo: ' + b.titulo; im.decoding = 'async'; im.referrerPolicy = 'no-referrer'; im.draggable = false;
        im.onerror = function () { fig.classList.add('sin-foto'); fig.style.aspectRatio = String(b.aspect_ratio); if (im.parentNode) im.parentNode.removeChild(im); fig.insertBefore(nodo('p', 'No se pudo cargar la foto.', 'vis-foto-pend'), fig.firstChild); };
        im.src = b.imagen_url; fig.appendChild(im);
      } else {
        fig.style.aspectRatio = String(b.aspect_ratio);
        fig.appendChild(nodo('p', b.placeholder_texto || 'Aquí va la foto del equipo.', 'vis-foto-pend'));
      }
      b.puntos.forEach(function (p) {
        var m = boton(String(p.numero), 'vis-pt');
        m.style.left = p.x + '%'; m.style.top = p.y + '%';
        m.setAttribute('aria-label', p.numero + '. ' + p.titulo);
        m.onclick = function (e) { e.stopPropagation(); elegir(p.numero); };
        marcas[p.numero] = m; fig.appendChild(m);
      });
      if (op.editar && hayFoto) {
        fig.classList.add('editando');
        fig.addEventListener('click', function (e) {
          if (elegido == null) return;
          var r = fig.getBoundingClientRect();
          if (!r.width || !r.height) return;
          var p = punto(elegido);
          p.x = porciento((e.clientX - r.left) / r.width * 100, p.x); p.y = porciento((e.clientY - r.top) / r.height * 100, p.y);
          marcas[elegido].style.left = p.x + '%'; marcas[elegido].style.top = p.y + '%';
          if (typeof op.alMover === 'function') op.alMover(b.id, p.numero, p.x, p.y);
        });
        s.appendChild(nodo('p', 'Para acomodar: elige un punto y toca su lugar en la foto.', 'vis-sub vis-editar'));
      }
      s.appendChild(fig);
    }
    var ol = nodo('ol', '', 'vis-pts');
    b.puntos.forEach(function (p) {
      var li = nodo('li'), bt = boton('', 'vis-pt-item');
      bt.appendChild(nodo('span', String(p.numero), 'vis-pt-n'));
      var tx = nodo('span', '', 'vis-pt-tx'); tx.appendChild(nodo('b', p.titulo)); if (p.tipo) tx.appendChild(nodo('small', p.tipo));
      bt.appendChild(tx);
      bt.onclick = function () { elegir(p.numero); };
      items[p.numero] = bt; li.appendChild(bt); ol.appendChild(li);
    });
    s.appendChild(ol); s.appendChild(info);
    elegir(b.puntos[0].numero);
    return s;
  }

  var DIB = { comparador_tabs: dibComparador, glosario_cards: dibGlosario, diagrama_interactivo: dibDiagrama, hotspot_hardware: dibBornes };
  // datos: el material guardado (se vuelve a revisar y limpiar aquí). op: { claseBloque, plantilla, editar, alMover }.
  function dibujar(datos, op) {
    op = op || {};
    var frag = document.createDocumentFragment(), r = datos && typeof datos === 'object' ? normalizar(datos) : {};
    if (!r.doc) return frag;
    r.doc.bloques.forEach(function (b) {
      var s = null;
      try { s = DIB[b.tipo](b, op); } catch (e) { s = null; }
      if (s) frag.appendChild(s);
    });
    return frag;
  }

  // Lo que el profesor le pide a Gemini para que el JSON salga justo como la app lo lee.
  function formatoGemini(tema, materia) {
    return 'Dame material visual para mis alumnos de la clase «' + (tema || 'TEMA') + '»' + (materia ? ' de ' + materia : '') + '. ' +
      'Contesta SOLO con un JSON (sin texto antes ni después), en un bloque de código, con este formato. Usa los bloques que sirvan para el tema:\n\n' +
      '{\n  "version": 1,\n  "titulo": "…",\n  "bloques": [\n' +
      '    { "id": "comp_1", "tipo": "comparador_tabs", "titulo": "…", "subtitulo": "…",\n' +
      '      "lado_a": { "etiqueta": "…", "color": "#b45309", "resumen": "…", "puntos": ["…"], "ejemplo": "…" },\n' +
      '      "lado_b": { "etiqueta": "…", "color": "#1d4ed8", "resumen": "…", "puntos": ["…"], "ejemplo": "…" },\n' +
      '      "tabla_rapida": [ { "criterio": "…", "a": "…", "b": "…" } ] },\n' +
      '    { "id": "glos_1", "tipo": "glosario_cards", "titulo": "…", "categorias": ["…"],\n' +
      '      "items": [ { "termino": "…", "categoria": "…", "resumen": "…", "ejemplo": "…", "icono": "cpu" } ] },\n' +
      '    { "id": "diag_1", "tipo": "diagrama_interactivo", "titulo": "…", "instruccion": "…",\n' +
      '      "svg": "<svg viewBox=\'0 0 600 280\' xmlns=\'http://www.w3.org/2000/svg\'> … <g data-zona=\'parte1\'> … </g> … </svg>",\n' +
      '      "zonas": [ { "id": "parte1", "titulo": "…", "descripcion": "…", "detalle_extra": "…" } ] },\n' +
      '    { "id": "bornes_1", "tipo": "hotspot_hardware", "titulo": "…", "instruccion": "…", "imagen_url": null, "aspect_ratio": "4/3",\n' +
      '      "puntos": [ { "numero": 1, "x": 20, "y": 15, "titulo": "…", "tipo": "…", "detalle": "…", "advertencia": "…" } ] }\n' +
      '  ]\n}\n\n' +
      'Reglas:\n' +
      '- Textos cortos, en español, para alumnos universitarios.\n' +
      '- En el SVG usa comillas simples, sin <script>, sin <style>, sin imágenes y sin enlaces. Cada parte que se toca va en <g data-zona=\'…\'> y cada «id» de «zonas» es igual a su data-zona.\n' +
      '- Íconos del glosario: cpu, zap, toggle-right, plug, gauge, wifi, network, lightbulb, activity, power, monitor, server, thermometer, timer, shield, cog o info.\n' +
      '- En «hotspot_hardware», «x» y «y» van de 0 a 100 (porcentaje sobre la foto) y no inventes voltajes ni bornes: si no estás seguro, di que se verifique en la etiqueta o el manual.';
  }

  g.FullStatusVisual = { leer: leer, normalizar: normalizar, dibujar: dibujar, limpiarSvg: limpiarSvg, resumen: resumen, formatoGemini: formatoGemini, tipos: TIPOS };
})(typeof window !== 'undefined' ? window : this);
