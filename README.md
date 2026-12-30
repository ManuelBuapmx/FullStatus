# FullStatus

Registro institucional de asistencia. Funciona sin conexión (offline-first) y,
cuando hay internet, sincroniza con el Excel institucional en Google Drive.

## Principios del proyecto

- **Offline primero:** ninguna función central (importar/exportar Excel, guardar datos) debe depender de internet.
- **Fidelidad a la plantilla:** los datos se escriben dentro del Excel institucional original (celdas combinadas, colores, fórmulas, estructura). Nunca se genera un archivo "parecido".
- **Anchos de columna:** nunca se modifican al insertar fechas o alumnos.

## Reglas obligatorias para quien modifique el proyecto (personas e IAs)

1. **Actualizar este README en cada cambio, sin excepción:** funciones nuevas o modificadas, fallas encontradas, mejoras, cambios pendientes, archivos creados/borrados, comandos y decisiones. Registrar en "Historial de cambios" (con fecha y hora) y mantener al día "Pendientes conocidos" y "Fallas conocidas".
2. **La hoja "Plantilla" del Excel institucional es intocable:** nunca borrarla, renombrarla ni escribir datos en ella (ni en scripts de diagnóstico). Solo se lee para clonar hojas de grupos nuevos. Debe permanecer vacía/neutral. Si un cambio podría tocarla, detenerse y preguntar.
3. **Tamaños de celda idénticos a "Plantilla":** anchos de columna y altos de fila de cada hoja de grupo deben ser iguales a los de "Plantilla". Si el texto no cabe, reducir el tamaño de fuente; nunca redimensionar celdas.
4. **Fechas de Excel siempre en UTC:** escribir con `Date.UTC(...)` (`excelFechaSerial`) y leer con `getUTCFullYear/getUTCMonth/getUTCDate`. Leer con getters locales desplaza un día en zonas UTC negativas (México) y duplica columnas.
5. **No asumir que las fechas empiezan en la columna de nombre + 1:** en la hoja real son `ALUMNO`, `Grupo`, `No. EQUIPO` y después las fechas (el bloque empieza en la primera cabecera que sea `Date`). `Grupo` y `No. EQUIPO` nunca se tocan al mover/compactar columnas de fechas.
6. **Antes de editar en lote el xlsx real:** hacer copia, simulación (dry-run), comparar encabezados contra la copia y pedir confirmación.
7. **Admin en Windows Y en APK, siempre los dos (regla del 9/dic/2026):** toda mejora de Admin va obligatoriamente en el Admin de Windows (Electron, este repo) y en el **APK de Admin** (repo privado `ManuelBuapmx/FullStatus-Admin-Android`). El APK no tiene copia del código: en cada compilación toma este repo y empaqueta los archivos que carga `index.html`. Por eso se sigue editando solo aquí (`app.js`, `index.html`, `styles.css`, `supabase-*.js`, `vendor/`) y, después de subir el cambio, se compila el APK (Actions → «APK FullStatus Admin» → Run workflow). No hay carpeta `www/` en este repo. Lo que sea solo de Electron (Drive con Google, actualizador, media pantalla) debe seguir funcionando o esconderse sin error fuera de Electron.
8. No subir credenciales, tokens ni datos personales de asistencia.
9. Mantener el idioma español de la interfaz y el estilo visual existente.
10. No usar `confirm()`, `alert()` ni `prompt()` nativos (Electron): usar `confirmar` / `pedirTexto`.
11. **Archivos nuevos de la interfaz (regla del 29/dic/2026):** en Windows la página se sirve desde un servidor interno (`electron-main.cjs`, `http://localhost:5173`) que solo entrega una lista de archivos de la raíz: la lista fija más los scripts, estilos e imágenes que carga `index.html` (se vuelve a leer cuando cambia `index.html`). El instalador empaca `*.js` de la raíz. Un archivo nuevo debe cargarse desde `index.html` en la raíz; las pruebas de Windows se hacen **también por ese servidor**, no solo abriendo `index.html` desde el disco (así se escapó la falla de `supabase-clases.js`).

## Plataformas y arquitectura

Aplicación web de una sola página, en JavaScript puro (sin framework ni bundler), que se usa como programa de escritorio de Windows (Electron) y, desde el 9/dic/2026, también como **APK de Admin** para Android (Capacitor, armado desde este mismo código en el repo `FullStatus-Admin-Android`).

| Destino | Cómo funciona |
|---|---|
| Android (APK de Admin) | Repo privado `ManuelBuapmx/FullStatus-Admin-Android`: su workflow descarga ESTE repo, copia a `www/` los archivos que carga `index.html` (`scripts/preparar-www.cjs`), agrega un `meta viewport` ancho (1100 px, zoom con dos dedos) y compila con Capacitor 7 (`com.fullstatus.admin`, firma fija para actualizar sin desinstalar). Los datos locales (grupos, listas) son del teléfono. No disponible ahí: Drive con Google (Google no permite ese inicio de sesión en WebView), actualizador y media pantalla. |
| Windows (Electron) | `electron-main.cjs` levanta un servidor local interno en el puerto 5173 y abre una ventana apuntando a él (necesario para el inicio de sesión de Google). Sirve solo los archivos de la interfaz (los de `index.html`, `vendor/` y `fonts/`); cualquier otra ruta (`.git`, `package.json`, código del proceso principal, etc.) responde 403 y una URL mal formada responde 400. Se empaqueta con electron-builder (target `nsis`). |

- **Archivo de lógica único:** `app.js` es una IIFE con todo el código; `index.html` solo contiene el esqueleto (cabecera, 6 pestañas, panel y toast) y `app.js` renderiza el resto.
- **Pestañas:** `Grupos` (crear grupos, alumnos, cargar de Drive, cambiar el Excel de la escuela y cerrar el ciclo escolar; ver "Ciclo escolar"), `Pasar lista` (una tarjeta por alumno; segundo pase para convertir faltas en retardos), `Historial y exportar` (consultar, justificar, editar/eliminar/renombrar fechas, unidades y periodos, copiar al portapapeles, descargar xlsx, actualizar Drive), `Calificaciones` (tabla por grupo y unidad con la asistencia calculada sola; ver "Calificaciones") `Resultados` (lectura de los exámenes en Supabase, solo lectura), `Exámenes` (subir exámenes por script a Supabase; ver "Exámenes") y `Clases` (preparar clases de teoría y práctica con Gemini; ver "Clases con IA").
- **Dependencias externas en ejecución:** Google Identity Services (`accounts.google.com/gsi/client`, se carga con reintentos por `asegurarGoogleIdentity`) y Supabase (pestañas Resultados y Exámenes, y la publicación de asistencias y calificaciones). ExcelJS (`vendor/`) y la fuente Inter (`fonts/`) son locales. Todo lo demás es offline.

## Datos y persistencia

| Clave / almacén | Contenido |
|---|---|
| `localStorage` `listaAsistenciaData_v2` | Estado: `{ grupos, grupoActivoId, asistencias, justificantes, hojasPorEliminar, fechasVacias }` |
| `localStorage` `listaAsistenciaCambiosPendientes_v1` | `"1"` si hay cambios sin subir a Drive |
| `localStorage` `listaAsistenciaDriveFileId_v1` | Id del archivo de Drive usado |
| `localStorage` `listaAsistenciaGoogleDriveAuth_v3` | Marca de que ya se concedió permiso (evita pedir consentimiento otra vez) |
| `localStorage` `fullstatusEscuelas_v1` | Lista de escuelas `[{id, nombre, driveFileId, original?}]`. La escuela `original` usa las claves de siempre; las demás agregan el sufijo `__<id>` a `listaAsistenciaData_v2`, `listaAsistenciaCambiosPendientes_v1`, `listaAsistenciaDriveFileId_v1` y a la clave `institucional` de IndexedDB |
| `sessionStorage` `fullstatusEscuelaSesion_v1` | Id de la escuela elegida en esta sesión (si no existe, se muestra la pantalla de inicio) |
| `localStorage` `listaAsistenciaCalificaciones_v1` | Calificaciones capturadas a mano: `{ grupoId: { _modelo?: "nuevo"\|"anterior", unidadId: { cols: { examen\|partic\|trab: { modo, max } }, alumnos: { estudianteId: { examen, partic, extra, trab } } } } }`. Solo viven en la app (no se sincronizan con Drive) |
| `localStorage` `fsHorario_v1` | Copia del horario del profesor y de los días sin clase (`{ filas, sinClase, guardadoEn }`), para que Pasar lista y Clases lo usen sin internet |
| `localStorage` `fullstatusExamenesBorrador_v1` | Borrador de la pestaña Exámenes: `{ texto, materiaNombre, unidad, tipo, modo }` (el script pegado, la materia, unidad y tipo elegidos y "reemplazar"/"agregar"). Se guarda al escribir para no perderlo sin internet |
| IndexedDB `integratorium_cache_v1` | Copia local del Excel institucional (`plantillaExcel`) para trabajar sin conexión; se restaura al iniciar con `restaurarCacheLocal` |

Modelo: `grupos[] = { id, nombre, estudiantes: [{id, nombre}], materia, profesor, unidades?: [{id, nombre, desde, hasta}] }`; `asistencias[grupoId][fechaISO][estudianteId]` con estados `P` (asistencia, exporta `1`), `A` (falta, `0`) y `R` (retardo, `2`); `justificantes[grupoId][fechaISO][estudianteId] = { nota }`. Una fecha existe solo si tiene al menos una marca (`purgarFechasVacias` limpia las vacías al cargar). **No cambiar estas claves ni el formato sin plan de migración.**

## Reglas de conteo (totales)

- **Asistencia (`P`, `1`):** cuenta como asistencia.
- **Falta justificada (`J`):** es una `A` con justificante; cuenta como asistencia (se exporta como `1` con una nota en la celda) y no cuenta como falta.
- **Retardo (`R`, `2`):** cuenta como asistencia normal mientras el alumno tenga 1 o 2 retardos. Cada **3 retardos** de un alumno equivalen a **1 falta injustificada y 2 asistencias** (son 3 días: uno se convierte en falta).
- **Total presente / total de asistencias de un alumno** (`totalAsistencias`): `P + justificadas + retardos − floor(retardos / 3)`. Ejemplos: 1 retardo = 1; 2 retardos = 2; 3 retardos = 2; 4 retardos = 3; 6 retardos = 4.
- **Faltas equivalentes** de un alumno (`faltasEquivalentes`): `faltas injustificadas + floor(retardos / 3)`.
- La regla es **por alumno a lo largo de varias fechas**; el resumen de un solo día (`resumenDia`) muestra conteos simples (presentes = `P` + justificadas, faltas sin justificar, retardos) y no aplica la conversión.
- Las celdas del Excel guardan el valor original (`1`, `0`, `2`); la regla solo afecta a los **totales** (columna TOTAL del Excel, "Total presente" del Historial y "Copiar para pegar en Excel").

## Calificaciones

Pestaña **Calificaciones** (`renderCalificaciones`, `calcularCalificaciones`, `refrescarTotalesCalif`, `htmlReporteCalif`, `generarPdfCalificaciones`), basada en la hoja de calificaciones del usuario. Una tabla por grupo y **unidad** (solo se muestran unidades; si el grupo no tiene, pide definirlas en Historial → "Unidades y periodos"; por defecto se elige la unidad que contiene el día de hoy o la primera).

- **Ponderación (dos modelos, `CALIF_MODELOS`)**, elegible por grupo con el selector "Modelo de ponderación" (se guarda en `califDatos[grupoId]._modelo`):
  - **Modelo anterior** (10° grado, último cuatrimestre): trabajos 60 (6 pts), examen 20 (2 pts), participación 10 (1 pto), asistencias 10 (1 pto). Chips: Saber hacer 60% / Saber 20% / Ser 20%.
  - **Modelo nuevo** (grados anteriores; el que quedará): trabajos 50 (5 pts), examen 30 (3 pts), participación 10 (1 pto), asistencias 10 (1 pto). Chips: Saber hacer 50% / Saber 30% / Ser 20%.
  - Si no se ha elegido, los grupos cuyo nombre empieza con "10" (p. ej. `10A`) usan el modelo anterior y el resto el nuevo (`modeloCalifId`).
  - El **Extra** suma o resta puntos directos. **TOTAL** = suma de puntos, mínimo 0 y tope 10. Los colores de encabezado (los de la hoja original) están en `CALIF_COLORES`.
- **Asistencias (automático):** `totalAsistencias` sobre las fechas de la unidad (justificadas cuentan; 3 retardos = 1 falta + 2 asistencias): `asistencias / días de la unidad` × 1 pto.
- **Modo de captura por columna** (Exámen, Partic., Trabajos): *Porcentaje* (0-100), *Calificación* (0-10) o *Escala*. En escala se escribe el máximo o se deja vacío (automático = valor más alto capturado; en participación, con tope de 10). Por defecto: Exámen en calificación, Partic. y Trabajos en escala automática. Extra y Asistencias no tienen modo.
- **Resumen del periodo (cuadro aparte):** asistencias (días de clase), participaciones y trabajos en clase del periodo (el máximo de la escala efectiva, o el valor más alto capturado si la columna no está en escala).
- **Un decimal (9/dic/2026):** los totales, la columna previa de Remedial/Extraordinarios, el PDF y «Copiar para pegar en Excel» muestran UN decimal (`fmt1`, `fmtValor1`); el examen automático se captura con un decimal. El cálculo interno no cambia.
- **PDF para capturar (9/dic/2026):** botón «PDF para capturar» (`htmlReporteCaptura`, hoja carta vertical): No., nombre y calificación total redondeada a entero con la regla del profesor (`califParaCapturar`): sobre el total con un decimal, **menos de 7 se redondea hacia abajo; a partir de 7, .5 o más sube** (6.9 → 6 · 7.4 → 7 · 7.5 → 8). En rojo quien queda abajo del mínimo aprobatorio o reprobado por faltas.
- **PDF:** botón «PDF desglosado» (antes «Generar PDF»; horizontal, encabezados de color con el puntaje entre paréntesis, ponderaciones 60/20/20, resumen del periodo y tabla, con un decimal). En Electron lo genera el proceso principal (`ipcMain` `fullstatus:generar-pdf` en `electron-main.cjs`, expuesto por `preload.cjs` como `window.fullstatusPDF.generar`): ventana oculta sin JavaScript → `printToPDF` → "Guardar como". En el APK de Admin, `imprimirReporte` usa el complemento nativo `Impresion` (Capacitor, `ImpresionPlugin.java` generado por el workflow del repo `FullStatus-Admin-Android`): abre la impresión de Android, donde se elige «Guardar como PDF». En cualquier otro navegador usa el cuadro de impresión como respaldo.
- Lo capturado se guarda al escribir en `listaAsistenciaCalificaciones_v1`; no marca "cambios pendientes" ni se escribe en el Excel institucional. "Copiar para pegar en Excel" copia la tabla.

## Exámenes

Pestaña **Exámenes** (`supabase-examenes.js`; `app.js` solo la llama desde `render`): sube a Supabase los exámenes que los alumnos contestan en FullStatus Student. Es la lógica de la pestaña "Importar" de `admin.html` (repo CMKAdmin) portada aquí.

- **Flujo:** iniciar sesión (la misma de "☁ Alumnos") → elegir **materia + unidad + tipo de examen** → pegar el script de Apps Script para Forms (el que genera Gemini) → **Analizar** (vista previa con secciones, preguntas, respuesta correcta marcada, videos y errores con su línea) → **Subir examen** → confirmación en la pestaña.
- **Qué entiende el script:** `FormApp.create`, `addMultipleChoiceItem`, `setTitle`, `createChoice(valor, esCorrecta)`, `setChoices`; el título de `FormApp.create` / `addSectionHeaderItem` / `addPageBreakItem` es la **sección**; el `setHelpText` del encabezado y `addVideoItem().setVideoUrl` son el **contexto**. Lo que la app no usa se ignora y se avisa. "Limpiar y corregir" es automático: quita ``` e invisibles, arregla comillas curvas, saltos de línea dentro de un texto y comillas interiores sin escapar; un script que ya compila no se modifica.
- **Videos:** un link de YouTube se guarda siempre como `https://www.youtube.com/watch?v=ID`. Un link que no sea de YouTube es **error** (los links externos rompen el examen). Se quita la numeración del título ("1. ¿...?") porque la app del alumno ya numera.
- **Seguridad:** el script se ejecuta para analizarlo, así que corre en un `iframe` con `sandbox="allow-scripts"` **sin** `allow-same-origin`: no puede leer el `localStorage` ni el IndexedDB de FullStatus. La respuesta correcta solo se envía; nunca se vuelve a leer de la base (`select=id`).
- **Destino (materia + unidad + tipo):** la **materia** sale de la tabla `materias` de Supabase (las materias base, la misma lista que ve FullStatus Student: p. ej. INGLES 1, INGLES VI, INGLES IX, PEDAGOGIA, ETICA PROFESIONAL), sin las «Materia · Tipo»; las desactivadas se marcan «(desactivada)». Solo si esa tabla viene vacía se usan de respaldo las materias de inglés/Ética de los grupos (`window.FullStatusMateriasGrupos`, definida en `app.js`). La **unidad** (1 a 5) se guarda en `preguntas.seccion` como «Unidad N», que es como FullStatus Student arma su menú; todas las preguntas del script van a esa unidad (las secciones del script ya no se usan como unidad). El **tipo** (Ordinario, Remedial, Extraordinario 1, 2 o 3) **no es una columna nueva**: *Ordinario* usa la materia tal cual y los demás tipos van a una materia aparte llamada «Materia · Tipo» (p. ej. «Inglés XI · Remedial»), que se crea **activa** al subir (o vacía con «Crear examen vacío»). Así cada tipo tiene su propio horario/asignación en `admin.html` y la pestaña Resultados (que muestra el nombre de la materia como «Tipo de examen») los distingue sin cambios. Los nombres se comparan sin acentos ni mayúsculas. Ya no hay campo «crear materia nueva»: la materia destino se crea sola al subir.
- **Subida segura:** *Reemplazar* ahora solo afecta a **las preguntas activas de la misma unidad** (antes desactivaba toda la materia); las otras unidades no se tocan. Cada examen (unidad de una materia/tipo) es **independiente y su numeración empieza en 1**. Si la unidad todavía no tiene preguntas activas se sube directo, sin preguntar; la opción *Reemplazar*/*Agregar* solo aparece cuando ya hay un examen activo en esa unidad (*Agregar* continúa después del orden más alto de esa unidad). Inserta las preguntas nuevas **desactivadas** → desactiva las anteriores → activa las nuevas (si falla a la mitad el alumno nunca se queda sin examen; el mensaje dice cómo quedó). *Agregar* las inserta activas al final del orden y avisa si ya existen con el mismo texto. Cada paso comprueba las filas afectadas (RLS). Las preguntas anteriores se desactivan, **no se borran**.
- **Qué NO hace la subida:** no edita preguntas sueltas ni las borra y no lee la respuesta correcta. Un examen nuevo se crea **activo** (Supabase lo activa al crearlo); horario, asignaciones, activar/desactivar y eliminar están en «Mis exámenes» → Ajustes.
- **Offline primero:** analizar no necesita internet; cargar materias y subir sí. Sin internet o sin sesión no se rompe nada de lo demás.
- **En vivo (9/dic/2026):** botón «En vivo» en cada examen de «Mis exámenes». Muestra quién tiene acceso y en qué va: *Contestando* (desde qué hora, cuántas lleva contestadas y cuántos minutos le quedan), *Sin entrar*, *Sin asignar* (lo necesita porque reprobó la etapa anterior, pero no está asignado), *Terminado* (aciertos, calificación y hora), *Expulsado*, *Anulado*, *No presentó*, *Bloqueado*, *Otra versión*, y la columna **Salidas** (veces que salió de la app y volvió; al pasar del máximo se anula). Se actualiza sola cada 10 s mientras está abierta y la ventana se ve. Datos: RPC `examen_en_vivo(p_materia_id)` (Supabase, solo administradores).
- **Acciones por alumno en «En vivo» (14/dic/2026):** columna **Acciones**, con confirmación dentro de la pestaña (la caja no se pierde con la actualización de cada 10 s). *Contestando/Cerrando* → **Expulsar** (cierra su examen con 0 y guarda lo que llevaba; RPC `expulsar_de_examen`). *Terminado/Expulsado/Anulado/No presentó con resultado* → **Borrar resultado** (RPC `reactivar_examen`: el resultado queda guardado en `examenes_reactivados` y puede presentarlo de nuevo; si ese resultado lo había mandado al siguiente extraordinario y ahí no ha entrado, también se le quita esa asignación). *Sin entrar/Programado* → **No presentó** (0, RPC `marcar_no_presento`) y **Quitar acceso** (RPC `quitar_acceso_examen`: quita la asignación y, en un ordinario abierto a todo el grupo, lo bloquea con un intento cerrado). *Sin asignar* → **Dar acceso** (RPC `devolver_acceso_examen`) y **No presentó**. *Bloqueado* → **Devolver acceso**. Las 4 RPC nuevas son solo para administradores.
- **Crear examen vacío (14/dic/2026):** en «Subir examen», si el destino (materia + unidad + tipo + versión) todavía no existe, el botón **Crear examen vacío** lo crea sin preguntas (activo; los remediales y extraordinarios quedan «solo asignados» por el disparador de Supabase). Así se asignan alumnos y se fija el horario antes de tener el examen: a los asignados les aparece el botón como «Aún no abre» y, al subir después las preguntas con el mismo destino, caen en ese mismo examen sin perder las asignaciones.
- **Siguiente extraordinario automático (Supabase, 14/dic/2026):** al guardarse un resultado de Remedial, Extraordinario 1 o Extraordinario 2 (disparador `trg_siguiente_extraordinario` → `_siguiente_extraordinario`), si la calificación (aciertos/total × 10, con tope de regularización) queda debajo del mínimo de su unidad, el servidor le asigna el siguiente («Materia · Unidad N · Extraordinario X»), creándolo vacío si todavía no existe. No toca al grupo de prueba ni a quien ya está asignado o ya presentó en esa etapa; si algo falla solo se avisa en el registro y la entrega del examen no se afecta.
- **No presentó automático (Supabase, 14/dic/2026):** cada 5 minutos (`pg_cron` `marcar-no-presentados` → `_marcar_no_presentados`) a quien estaba **asignado** a un remedial o extraordinario con horario, con preguntas activas, cuyo horario ya cerró y nunca entró, se le registra «No presentó» (0) y, por el disparador anterior, pasa solo al siguiente extraordinario. Solo para horarios que cierran después de `config.no_presento_desde` (la fecha en que se instaló: no toca exámenes viejos).
- **Cambio de versión (9/dic/2026):** si al asignar marcas a alguien que ya PRESENTÓ otra versión del mismo examen, se pide confirmación y, al guardar, se borra ese resultado anterior (RPC `borrar_resultados_otras_versiones`): el válido es el último. En la captura automática cuenta la versión asignada y, si no hay asignación que decida, el resultado más reciente (antes era el mejor).
- **Alumno que no está en tu lista (9/dic/2026):** al asignar, quien es de un grupo que tienes en FullStatus (mismo grupo y materia) pero no está en su lista se marca «No está en tu lista de …»; al guardar se ofrece **Agregar a la lista de FullStatus** (`window.FullStatusRoster`, definido en `app.js`).
- **Decisión que cambia (2026-11-05):** hasta ahora la app solo *leía* Resultados y publicaba asistencias/calificaciones mediante funciones RPC. Esta pestaña **escribe directamente** en las tablas `materias` y `preguntas` del proyecto de exámenes, con la sesión de administrador y las políticas RLS "admin" que ya usa `admin.html`. Por eso `window.FullStatusSupabase.rest` se agregó a `supabase-asistencias.js`.

## Sincronización con Google Drive / Excel institucional

- Autenticación OAuth con Google Identity Services (scopes `drive` y `spreadsheets`); el client id está en `app.js` (es público por diseño; el origen debe estar registrado en Google Cloud Console).
- El archivo institucional (`Lista de asistencia.xlsx`) se descarga con `descargarWorkbookInstitucional`; si el archivo es una hoja de Google nativa se usa la ruta `actualizarHojaGoogle` (API de Sheets).
- `guardarEnGoogleDrive` solo descarga el libro si no hay copia local (`plantillaExcel`) para no pisar ediciones locales; luego `crearBufferPlantillaInstitucional` escribe las marcas **solo del grupo activo** y se sube con PATCH.
- Grupos nuevos: se clonan de la hoja "Plantilla" (`clonarHojaDesdePlantilla`); si no existe esa pestaña la creación falla con aviso.
- Auto-sincronización: `autoSincronizarCambios` / `sincronizarPendientes` suben cuando hay internet y cambios pendientes.
- Funciones clave en `app.js`: `extraerGrupoDeHoja`, `encontrarEncabezadoAlumno`, `limiteColumnaAsistencias`, `eliminarFechaDeHoja`, `renombrarFechaEnHoja`, `compactarColumnasVacias`, `construirMatrizActiva`, `descargarXlsxCompleto`, `faltasEquivalentes`, `totalAsistencias`, `resumenDia`; escuelas: `cargarEscuelas`, `sufijoEscuela`, `mostrarSelectorEscuelas`; resultados por escuela: `resEsDeEscuela`.

## Estructura

| Archivo | Descripción |
|---|---|
| `index.html`, `styles.css`, `app.js` | Aplicación (interfaz y lógica) |
| `supabase-asistencias.js` | Publica asistencias y unidades en Supabase (RPC `publicar_asistencias`), guarda la sesión de administrador y expone `window.FullStatusSupabase` (`rpc`, `rest`, `abrir`, `haySesion`) |
| `supabase-calificaciones.js` | Publica las calificaciones por unidad (RPC `publicar_calificaciones`) |
| `supabase-examenes.js` | Pestaña Exámenes: analiza el script pegado y sube el examen a Supabase (ver "Exámenes") |
| `supabase-clases.js` | Pestaña Clases: prepara clases de teoría y práctica con Gemini y las guarda en `clases_ia` (ver "Clases con IA") |
| `supabase-horario.js` | Grupos → «Mi horario»: carga el horario del profesor (foto o PDF leído con Gemini), lo revisa, lo guarda y lo comparte con Pasar lista, Clases y Materias (ver "Mi horario") |
| `supabase/functions/ia-clases/` | Función Edge que arma la clase con Gemini (gratis) |
| `supabase/functions/ia-horario/` | Función Edge que lee el horario (foto o PDF) con Gemini y lo acomoda |
| `vendor/exceljs.min.js` | ExcelJS local (para funcionar sin internet) |
| `fonts/` | Fuente Lexend local (`lexend-latin-wght-normal.woff2`) y su licencia `OFL.txt` |
| `electron-main.cjs` | Ventana de escritorio (Windows), servidor local interno y generación de PDF (IPC) |
| `preload.cjs` | Puente seguro (`contextBridge`) que expone `window.fullstatusPDF` a la interfaz |
| `package.json` | Scripts (`start:windows`, `dist:windows`) y configuración de electron-builder |
| `FS.png`, `FullStatus.png` | Icono de la app y logo de arranque |
| `.github/agents/fullstatus-maintainer.agent.md` | Instrucciones del agente de mantenimiento de Copilot |

Ignorados por git: `node_modules/`, `dist/`, `android/`, `android-build/`, `*.log`.

## Comandos

```
npm run start:windows    # ventana de escritorio con Electron
npm run dist:windows     # instalador de Windows (electron-builder)

# Todo en uno (actualiza desde GitHub, instala dependencias, compila y abre el instalador):
powershell -ExecutionPolicy Bypass -File .\actualizar.ps1
# Solo probar la última versión sin instalar:
powershell -ExecutionPolicy Bypass -File .\actualizar.ps1 -Probar
# Doble clic: baja lo último y abre FullStatus (equivale a actualizar.ps1 -Probar):
.\FullStatus.bat
```

> Mantén el proyecto fuera de carpetas sincronizadas con Google Drive: causan errores EPERM al compilar con electron-builder.

## Ciclo escolar (cerrar un ciclo y empezar el siguiente)

Pestaña **Grupos → «Ciclo escolar» → «Cerrar ciclo escolar…»** (Windows y APK, el mismo `app.js`; sección «CICLO ESCOLAR»). Se aprieta **una vez**, cuando termina el último extraordinario y **antes** de cargar los grupos del ciclo nuevo.

1. **Revisión** (Supabase `ciclo_resumen` y `ciclo_pendientes`, solo administrador): si alguien está contestando un examen no deja cerrar; los exámenes abiertos o programados bloquean salvo que se marque «Desactivarlos al cerrar el ciclo»; los remediales o extraordinarios pendientes solo se avisan, con nombres.
2. **Qué pasa** (Supabase `cerrar_ciclo`, todo o nada): todo el ciclo se guarda en el **historial** (esquema `historico`, que la API no expone) con el nombre del ciclo, junto con una copia de los datos locales del equipo que cierra; se vacían asistencias, calificaciones, unidades, asignaciones, intentos y resultados; los exámenes quedan como **banco** (desactivados, con sus preguntas); todos los alumnos quedan **inactivos** (conservan matrícula y contraseña) salvo el grupo de prueba; las tablas de respaldo viejas (`respaldo_*`, `*_respaldo_*`, `zz_*`) pasan al historial y se borran; `config.ciclo_desde` = fecha del cierre.
3. **Este equipo** se limpia (todas sus escuelas): grupos, asistencias, justificantes, calificaciones y la copia local del Excel (si no, `restaurarCacheLocal` volvería a crear los grupos viejos al abrir). El Excel de Drive **no se toca**. Opcional: el enlace del Excel del ciclo nuevo.
4. **Después:** «Cambiar Excel» (en «Grupos institucionales») con el Excel del ciclo nuevo → «Cargar archivo institucional desde Drive» → pasar lista como siempre. Cada alumno vuelve a quedar **activo solo** en cuanto se publican asistencias o calificaciones de un grupo nuevo donde aparece (o al asignarle un examen); esa primera vez también toma su grupo nuevo.
5. **Otros equipos** (Windows / APK): al abrir consultan `ultimo_ciclo_cerrado` (pública) y, si todavía tienen grupos creados antes del cierre, muestran «Guardar copia y limpiar este equipo» (`respaldar_equipo` + limpieza de esos grupos; los creados después del cierre se quedan). Mientras tanto Supabase ya no acepta sus publicaciones: `publicar_asistencias`, `publicar_calificaciones` y `publicar_etapas` ignoran los grupos de `historico.grupos_cerrados`, y `publicar_asistencias` ignora las marcas anteriores a `ciclo_desde`.
6. **Exámenes archivados (25/dic/2026):** `cerrar_ciclo` marca cada examen del ciclo con `materias.archivada_en` y `ciclo_archivo` (después de desactivarlo y copiarlo al historial). En **Exámenes → Mis exámenes** ya no salen en la lista: van en el chip **«Archivados»**, con «Preguntas» (ver) y **«Restaurar»** (lo regresa a la lista, desactivado, para reusarlo). La restricción `materias_archivada_inactiva` impide activar un examen archivado sin restaurarlo; la app del alumno no los ve (están inactivos y sus resultados se vaciaron con el cierre). `ciclo_resumen` y `ciclo_pendientes` ya no cuentan los archivados.
7. **Ciclos anteriores:** lista de ciclos cerrados (`ciclos_cerrados`), **«Ver calificaciones»** (solo lectura, solo con sesión de administrador: RPC `ciclo_consultar`; por grupo, cada alumno con la calificación de cada unidad —la oficial si la hubo—, sus etapas, faltas, asistencia del ciclo, exámenes en línea y si estaba de baja; buscador por nombre o matrícula; FullStatus Student no puede consultarlo) y «Guardar copia en Drive» (`descargar_ciclo` → JSON en la carpeta del Excel de la escuela). En el APK la autorización de Google puede no abrir; desde Windows sí.

Guardas en la app: la marca del equipo vive en `fullstatusCiclo_v1` (`{id, nombre, cerradoEn, excels}`); si el Excel de la escuela es el de un ciclo cerrado se avisa y se pide confirmación antes de leer grupos de él; los arreglos puntuales del ciclo Sep–Dic 2026 (`corregirNombres7A`, `agregarAltasRoster`, `definirUnidades10B`) ya no se aplican en un equipo que cerró un ciclo.

## IA: importar listas de alumnos (gratis)

Primera tarea con IA (elegida por el profesor el 21/dic/2026). Grupos → **«Importar lista de alumnos»**, en Windows y en el APK. **Todo es gratis** («no voy a estar pagando una IA», 22/dic/2026).

- **Qué hace:** subes la lista de la escuela (Excel .xlsx/.csv, PDF o foto JPG/PNG) y se leen grupo, materia y cada alumno con su matrícula, con avisos de lo dudoso (sin matrícula, repetidas, bajas). Revisas y corriges en la pantalla (nombre, matrícula, quién entra) y con un botón:
  - **«Crear el grupo con estos alumnos»** (con la materia; si tiene programa en `PROGRAMAS_MATERIA` recibe solo sus unidades), o **«Agregar a …»** el grupo que ya existe o el activo (no repite a quien ya está).
  - Con **«Registrar también sus cuentas en Supabase»** (marcado por omisión), RPC `importar_alumnos`: alta de matrícula nueva, reactiva a quien estaba inactivo en ese grupo, pasa de grupo a quien estaba inactivo en otro (ciclo anterior) y **no toca** a quien está activo en otro grupo (lo avisa). Quien no trae matrícula solo queda en la lista de FullStatus.
- **Sin IA, en el propio equipo (Excel, CSV y PDF con texto):** `leerListaLocal` en app.js. El Excel con ExcelJS, el CSV/TXT directo y el PDF con **pdf.js** (`vendor/pdfjs/`, se carga solo al usarlo): junta el texto por renglones y columnas y `analizarFilasLista` reconoce matrícula (7–10 dígitos), nombre (2+ palabras; junta apellido paterno, materno y nombres si vienen en columnas), número de lista, encabezados, «GRUPO: 5° A» → 5A, «ASIGNATURA:/MATERIA:» y filas marcadas como baja. Nada sale del equipo y no necesita internet ni clave. La pantalla dice «leído(s) en este equipo, sin IA».
- **Con la IA gratuita de Google (foto, PDF escaneado o una lista que no se entendió):** la app llama la función Edge **`ia-lista`** (`supabase/functions/ia-lista/index.ts`) con la sesión de administrador (`FullStatusSupabase.funcion`). La función confirma que es el administrador (RPC `soy_admin`) y manda el archivo a **Gemini** (plan gratis de Google AI Studio) pidiendo JSON. Si un modelo no existe o se acabó su cupo prueba el siguiente (`gemini-3.8-flash`, `gemini-3.6-flash`, `gemini-3.1-flash-lite`, `gemini-3.5-flash-lite`; se cambian con el secreto opcional `GEMINI_MODELO`). No guarda nada: lo guarda la app cuando el profesor confirma.
- **Clave gratuita:** se crea en **aistudio.google.com → «Get API key»** (cuenta de Google, sin tarjeta) y se pega una vez en **Clases → «Conecta Gemini»** (queda cifrada en Supabase Vault; desde el 25/dic/2026) o se guarda en Supabase → Edge Functions → Secrets como **`GEMINI_API_KEY`** (tiene prioridad). Nunca va en la app ni en un chat. Sin clave, Excel y PDF con texto funcionan igual y la pantalla explica cómo activarla para fotos. **Privacidad:** en el plan gratuito Google puede usar lo que se le manda para mejorar sus productos; por eso solo las fotos y los escaneos salen del equipo. El plan gratuito tiene límite de solicitudes por minuto y por día; si se acaba, la pantalla lo dice.
- **Claude (opcional, de pago):** si algún día se guarda `ANTHROPIC_API_KEY` y **no** hay `GEMINI_API_KEY`, la función usa Claude Sonnet 5.5 con salida JSON fija. Con la clave de Gemini puesta, Claude nunca se usa.

## Clases con IA: teoría y prácticas (gratis)

Pedido del 25/dic/2026: «vamos a crear un apartado para teoría y prácticas para generar las clases» con Gemini. Pestaña **«Clases»** (entre Exámenes y Grupos), en Windows y en el APK. Es **solo para el profesor**: ningún alumno la ve.

- **Cómo se usa:** eliges **Teoría o Práctica**, la **materia** y la **unidad** (salen de `PROGRAMAS_MATERIA` vía `window.FullStatusProgramasMateria`, más las materias de grupos sin programa), escribes el **tema** o tocas una **sugerencia del plan de la unidad** (PLC: las 12 clases de la Unidad 1, P1–P5 y teoría de la Unidad 2, ideas de la Unidad 3; Cálculo: temas de sus 4 unidades; se ven 4 y «+ N más»), eliges la **duración** (1, 2 o 3 h) y, si quieres, **indicaciones para Gemini**. «Generar con Gemini» tarda de 20 s a 1 min.
- **Qué trae la clase (desde el 29/dic/2026, guion para el profesor):** antes de la clase (prepara y lleva); **cómo va la clase** con la ruta de minutos y, en cada momento, los pasos en orden con qué hacer, qué decir, qué escribir en el pizarrón, qué preguntar y qué respuesta esperar, la señal para avanzar y la frase para pasar al siguiente; lo que debes dominar; dudas que suelen tener los alumnos con su respuesta. Además: objetivo, resumen, **«Verifica antes de la clase»** (lo dudoso, arriba y en naranja), **cómo va la clase** (momentos con minutos: qué haces tú y qué hacen los alumnos), materiales, seguridad, explicación (guion), ejemplos, **tabla de E/S**, pasos para los alumnos, **solución en LAD y FBD** (texto; los diagramas con caracteres no se parten), **pase a hardware** (lo que se revisa en el simulador), errores comunes, actividad y entregable, **lista de cotejo** (suma 100; si no, lo avisa), **material listo para usar** (evaluaciones completas con respuestas, reglamento, hojas de trabajo; cada uno con su botón «Copiar»), preguntas de cierre y **«Para ti»** (asesoría solo para el profesor). «Verifica» es solo para datos técnicos dudosos; Gemini no debe inventar personas, recursos, fechas ni porcentajes (los marca como «[define tú: …]»). En teoría, lo que no aplica va vacío y no se dibuja.
- **Botones:** **Guardar** (tabla `clases_ia`; después «Guardar cambios» hace PATCH), **Ajustar** («Hazla más corta», «Agrega más ejemplos»… o con tus palabras: Gemini devuelve la clase completa con el cambio; cada ajuste queda en `ajustes`), **Copiar** (texto plano para Word o Docs), **Nueva**, y «Eliminar de mis clases» al pie (pide confirmación). **Mis clases** las agrupa por materia y unidad. Lo que está en pantalla se guarda en el equipo (`fullstatusClasesBorrador_v1`) para no perder una clase sin guardar al cambiar de pestaña o cerrar la app; antes de reemplazar una sin guardar, pregunta.
- **Servidor:** función Edge **`ia-clases`** (`supabase/functions/ia-clases/index.ts`, `verify_jwt`): confirma que es el administrador (`soy_admin`), arma las instrucciones con el contexto de la materia (PLC: equipo del laboratorio, reglas «la simulación es el pase de abordar» y firma antes de energizar, ficha técnica verificada del LOGO! 8 tomada del manual de Siemens, plan de las 3 unidades; Cálculo: unidades y estilo de fórmulas en texto) y pide a **Gemini** JSON con esquema fijo (`responseSchema`; si un modelo no lo acepta, reintenta sin él). Mismos modelos gratuitos en cadena que `ia-lista` (`GEMINI_MODELO` opcional). `normalizar` deja la clase siempre con la misma forma. Acciones: `estado`, `generar`, `ajustar`. No guarda nada. Gemini piensa en nivel bajo (más rápido) y la app pide `latido`: la función contesta de inmediato y manda espacios cada 8 s hasta la clase, para que la conexión no se corte a los ~100 s; tope de 135 s con aviso.
- **Clave de Gemini:** se busca primero en el secreto **`GEMINI_API_KEY`** y después en **Supabase Vault** (la que el profesor pega en la propia pestaña: RPC `ia_clave_gemini_guardar`, que solo guarda; la función la lee con la llave de servicio por `ia_clave_gemini_leer`, que la app no puede llamar). Mientras no haya clave, la pestaña muestra «Conecta Gemini (gratis)» con los pasos de aistudio.google.com. **La misma clave la usa `ia-lista`** (importar listas desde foto o PDF escaneado). Probado en Supabase con transacción revertida: guardar dos veces deja una sola clave (la última), el servidor la lee, la app no puede leerla, una clave corta se rechaza y una cuenta que no es la del administrador no puede guardarla.
- **Privacidad:** a Gemini solo se le manda materia, unidad, tema e indicaciones; nunca nombres, matrículas ni calificaciones. En el plan gratuito Google puede usar lo que se le manda.
- **«Para alumnos» (29/dic/2026):** botón en cada clase que abre «Versión para tus alumnos»: **quién la ve** (los grupos de esa materia, por `window.FullStatusGruposDeMateria`; todos marcados = todos los grupos de la materia, también los nuevos), **qué incluye** (de qué trata y qué van a lograr siempre; actividad y entrega, cada hoja de «material», lista de cotejo y preguntas para repasar se marcan o no; las que parecen evaluación salen sin marcar y con el aviso «verían las preguntas»), un **mensaje opcional** y la **vista previa** de lo que verá el alumno. `quitarRespuestas` corta cada hoja desde un renglón «Respuestas», «Clave de respuestas» o «Solución» y quita las «(Respuesta: …)». Se guarda en `clases_ia.alumno` (JSON solo con `titulo`, `tipo`, `unidad`, `duracion_min`, `resumen`, `lograras`, `mensaje`, `actividad`, `hojas`, `cotejo`, `repaso`), `alumno_grupos`, `alumno_materias` (claves de los nombres de materia de esos grupos) y `alumno_publicada_en`. Botones «Publicar» (o «Guardar y publicar»), «Actualizar publicación» y «Dejar de publicar» (pide confirmación; la clase sigue en la biblioteca). La clase publicada lleva la etiqueta «Publicada para alumnos» y en «Mis clases» la marca «Publicada». El alumno la lee con la RPC `mis_clases` (ver el README de FullStatus-Student). Al **cerrar el cuatrimestre** se dejan de publicar todas (paso «1c» de `cerrar_ciclo`); la biblioteca se queda.
- **Tabla `clases_ia`:** `materia`, `unidad`, `tipo` (`teoria`/`practica`), `titulo`, `tema`, `duracion_min`, `contenido` (jsonb con la clase), `ajustes` (jsonb), `modelo`, `creado_en`, `actualizado_en` (trigger). RLS: solo `soy_admin()`; `anon` sin permisos.
- **Reglas estrictas, aprender de sus errores y no perder el hilo (29/dic/2026, `ia-clases` versión 7):** Gemini no recuerda nada entre un pedido y otro, así que lo hace el código:
  - **Revisión automática** (`revisar()` en la función): cada clase se revisa contra las reglas que se pueden comprobar: objetivo «Al terminar, cada alumno…» (máx. ~25 palabras), minutos que suman la duración, margen en el último momento, al menos 3 pasos por momento (2 si dura 5 min o menos), «Antes de seguir» con evidencia (nada de «atentos», «tomaron nota», «entendieron»), palabras prohibidas, cantidades inventadas («30 copias», «30 alumnos» si el profesor no las dio), lista de cotejo de 100, «Verifica» sin logística, material completo si la clase aplica evaluación o reglamento; en PLC además: no afirmar el modelo del LOGO! en el guion, práctica completa (tabla de E/S, LAD y FBD, pase a hardware, seguridad) y, en la Unidad 1, explicar qué es un PLC antes de usarlo. Si algo falla y quedan más de 45 s, **Gemini la corrige en una segunda vuelta** (solo los campos con error; en un ajuste se le recuerda el cambio que pidió el profesor) y la corrección solo se queda si no empeora. Al generar, la duración es siempre la que pidió el profesor; al ajustar, la que él dejó.
  - **Lecciones** (tabla `ia_lecciones`): cada error de la primera vuelta se registra con `ia_leccion_registrar(p_codigo, p_texto, p_materia)` (una fila por tipo de error; si se repite suma en `veces` y se vuelve a encender; las de PLC quedan solo para PLC). Junto con las **reglas del profesor**, se le mandan a Gemini en cada pedido («LECCIONES APRENDIDAS», primero las del profesor). En la app: tarjeta **«Lo que Gemini ya aprendió»** (lista, «Agregar una regla» para esta materia o todas, «Quitar»: los errores solo se apagan con `activa=false`, las reglas del profesor se borran) y en **Ajustar** el selector **«¿Que Gemini lo recuerde?»** (no / en todas las clases de esta materia / en todas mis materias), que guarda el cambio como regla.
  - **El hilo del curso:** se le manda el resumen de las clases que el profesor ya guardó de la misma materia en la unidad anterior y en esta (título, logro, temas, entrega y cómo cerró; hasta 14), con reglas: no volver a explicar desde cero, no adelantar, retomar lo pendiente (por ejemplo, la revisión del diagnóstico) y usar los mismos nombres y forma de trabajo. Al ajustar se excluye la clase que se ajusta (`clase_id`).
  - La respuesta trae `revision: {corregidas, pendientes, lecciones, hilo}` y la clase lo muestra arriba de «Verifica»: en naranja **«esto no quedó bien»** con lo pendiente, en verde plegado **«Gemini corrigió N errores antes de entregártela»**, o «Pasó la revisión automática sin errores», más «Gemini tomó en cuenta N lecciones y siguió el hilo de N clases que ya guardaste». Al abrir una clase guardada no se muestra (la revisión es de la última respuesta de Gemini).
  - **Tabla `ia_lecciones`:** `codigo` (único; nulo en las del profesor), `materia` (nula = todas), `texto` (3 a 600), `origen` (`revision`/`profesor`), `veces`, `activa`, `creado_en`, `actualizado_en` (trigger). RLS: solo `soy_admin()`; `anon` sin permisos. `ia_leccion_registrar` es `security invoker` (la protege el RLS). Si la tabla no existiera, la clase se prepara igual y la tarjeta dice que la memoria no está lista.

## Mi horario (desde el 29/dic/2026)

Grupos → tarjeta **«Mi horario»**, en Windows y en el APK (`supabase-horario.js`). Pedido: «quiero que se vean los horarios de cada materia y que en las apps de admin haya opción para cargar horario, la IA los analice y los acomode automáticamente».

- **Cargar foto o PDF:** la foto se reduce a 2000 px y va como JPEG; el PDF va tal cual (máximo unos 9 MB). Lo lee la función **`ia-horario`** con Gemini gratis (la misma clave de «Clases»: secreto `GEMINI_API_KEY` o la del Vault). A Gemini solo van el archivo, los nombres de las materias (programas y grupos) y de los grupos del equipo, y las «Indicaciones para leerlo» opcionales; nunca alumnos. Respuesta con latido (espacios cada 8 s), como Clases. El aviso de privacidad bajo el botón **sí dice que el archivo va a Google Gemini** (y que en el plan gratis Google puede usarlo); los demás textos de la tarjeta ya no nombran a Gemini («Leyendo tu horario…», «Revisa el horario detectado»), y los errores de la función solo lo nombran cuando el profesor tiene que hacer algo en Gemini (clave no válida, cupo gratuito agotado).
- **Lo que acomoda la función** (`acomodar()`): días 1 = lunes … 7 = domingo; horas «7:00», «7 am», «13.00» → `HH:MM`; materias con el nombre del catálogo («PLC», «Contr. Lóg. Prog.», siglas, sin acentos; las que no están quedan como «nueva»); grupos «5° A», «IMT-5A» → «5A»; une bloques seguidos de la misma clase (hasta 10 min de descanso); quita repetidas; avisa las que se enciman. Gemini devuelve **dos listas**: `sesiones` (clases de una materia) y `actividades` (Estadías, Proyectos, Asesorías, Tutorías, Academia, juntas: `{dia, inicio, fin, nombre, grupo, aula, motivo}`), y las actividades se acomodan igual (bloques seguidos unidos, sin repetidas). Red de seguridad: si una «clase» no está en el catálogo y se llama como actividad (estadía, proyecto, asesoría, tutoría…), pasa a actividades. **`dudas` queda solo para lo que de verdad no se pudo leer** (una celda ilegible, un día o una hora que falta).
- **Revisar antes de guardar:** «Revisa el horario detectado» («Se detectaron N clases del periodo …, se unieron N bloques seguidos de la misma clase») muestra una fila por clase (día, inicio, fin, materia, grupo, aula, y «En el horario: …» si el nombre cambió), el recuadro «No se pudo leer bien» solo si hubo algo ilegible, las materias nuevas y en rojo lo que está mal o se encima. Debajo, la sección plegable **«Actividades complementarias (N)»**: una casilla **desmarcada** por actividad («Martes 10:00–12:00 · Estadías» y su motivo). Lo que marques se guarda con `tipo = 'actividad'`: aparece en tu semana (bloque punteado, y en el total «Actividades … (no cuentan como clases)»), pero **no** en Pasar lista, Clases, Materias ni la app del alumno. Al «Editar», las actividades guardadas salen marcadas. No deja guardar con errores. «Guardar horario» usa la RPC `horario_guardar(p_filas)`, que **reemplaza el horario completo** en una transacción y también rechaza clases que se enciman. También: «Escribirlo a mano» / «Editar», «Borrar horario».
- **Vista:** semana por día (en el celular, un día debajo de otro), el día de hoy marcado y la clase de **ahora**; total por materia y grupo («3 clases, 5 h a la semana»). En **Materias**, cada materia muestra su horario por grupo.
- **Días sin clase** (tabla `dias_sin_clase`): ya vienen los descansos oficiales del cuatrimestre (1/feb y 15/mar/2027); se agregan vacaciones o suspensiones por día o por rango (hasta 60 días). Clases no pone sesiones en esas fechas y Pasar lista no abre grupos.
- **Pasar lista automático:** con la fecha de hoy, si a esa hora toca una clase (desde 10 min antes hasta que termina), abre el grupo de esa clase y avisa «Te toca 5A · … de 7:00 a 9:00 (Lab.): se abrió su lista.». Una sola vez por clase: si eliges otro grupo, se respeta.
- **Clases:** campo **«Sesión»** con las clases reales de la unidad según el horario («Clase 3 · vie 8 ene · 11:00–12:00 (1 h)», «· ya preparada»), elige sola la próxima sin clase preparada; la duración sale del horario (o «Sin fecha» para elegirla a mano); resumen «Unidad 1: 9 clases en tu horario (15 h), del … al …». La clase se guarda con `fecha` y `sesion`; «Mis clases» se ordena por fecha. `ia-clases` (versión 8) recibe fecha, hora, aula, grupo y «clase N de M» (primera / última de la unidad) y ordena el hilo por fecha, marcando las posteriores como «todavía no se da».
- **App del alumno:** RPC `mi_horario(p_matricula, p_materia, p_token)`: solo las clases de su grupo (el grupo de prueba ve todas). Ver el README de FullStatus Student.
- **Supabase:** tablas `horario` (materia, grupo, dia, inicio, fin, aula, `tipo` = `'clase'` | `'actividad'`; el grupo solo es obligatorio en las clases; migración `horario_actividades_complementarias`) y `dias_sin_clase` (fecha, motivo); `horario_guardar` revisa que no se encimen ni clases ni actividades entre sí y `mi_horario` solo manda `tipo = 'clase'`; RLS solo `soy_admin()`, `anon` sin permisos; función `_clave_grupo`; columnas `clases_ia.fecha` y `clases_ia.sesion`; `mis_clases` manda `fecha` y `sesion`. **`cerrar_ciclo`** copia el horario al historial y lo borra (paso 4b): cada cuatrimestre se carga el nuevo. Los días sin clase se conservan.
- **Copia en el equipo:** `localStorage` `fsHorario_v1`; al abrir la app se actualiza de Supabase en cuanto hay sesión. Evento `fullstatus:horario` cuando cambia (Pasar lista, Grupos y Clases se repintan).

## Materias (revisar)

Grupos → **«Materias»** → «Revisar materias», en Windows y en el APK. Es de consulta; lo único que cambia es archivar o reactivar una materia.

- **Qué muestra:** cada materia con su número de unidades y cuántos grupos la llevan; al tocarla, las unidades del programa con título y fechas (lo que recibe un grupo nuevo de esa materia) y los grupos de este equipo con sus alumnos y unidades. Primero van las que tienen **programa oficial** (`PROGRAMAS_MATERIA`: PLC y Cálculo Diferencial), después las demás por nombre.
- **De dónde sale:** Supabase `materia_unidades` (con la sesión de administrador de ☁ Alumnos; son las materias que ofrecen los exámenes y la app del alumno), los programas cargados en la app y los grupos del equipo. Sin sesión o sin internet muestra los programas y los grupos, y lo dice.
- **Avisos (!):** una materia de un grupo que no está dada de alta en Supabase, o un número de unidades en Supabase distinto al del programa.
- **Archivadas (desde el 29/dic/2026):** `materia_unidades.archivada_en`. Van aparte, plegadas en «Archivadas (N)», con la etiqueta «Archivada», la fecha y **«Reactivar materia»**. Las activas que están en Supabase tienen **«Archivar materia»**, que pide confirmación. Una materia archivada no se ofrece en la lista para subir exámenes (`supabase-examenes.js` la filtra) ni al grupo de prueba de la app del alumno (`_mis_materias_impl`). Sus exámenes viejos, su número de unidades y el historial no se tocan. Si una archivada la lleva un grupo de este equipo, sale el aviso (!) «Reactívala si la vas a dar». En Supabase el administrador solo puede cambiar esa columna (`grant update (archivada_en)` y la política «admin archiva materia_unidades» con `soy_admin()`); la app pide la fila de vuelta para confirmar que se guardó. Hoy están activas PLC y Cálculo Diferencial; Inglés I, VI, IX y Ética Profesional están archivadas, y Pedagogía (la materia del grupo de prueba 12F) se borró.
- No crea grupos: los grupos del ciclo nuevo se cargan después de cerrar el ciclo (el cierre quita todos los grupos del equipo), con «Importar lista de alumnos» o «Crear un grupo manualmente».

## Sellos por clase y estaciones (PLC)

Para Controladores Lógicos de Programación (E-CLP-2, Mecatrónica 5.°, desde el 4/ene/2027): un entregable por clase, registrado al momento y sin papel. Mismo `app.js` en Windows y en el APK.

- **Encendido por grupo:** Calificaciones → «Trabajos en clase» → «Con sellos por clase» (`califDatos[grupo]._sellosClase`). Si no se ha elegido, solo los grupos cuya materia dice «Controladores…» lo traen encendido; Inglés y Ética siguen igual («Se capturan a mano»).
- **Pasar lista → «✓ Sellos de la clase»:** por fecha y alumno ✓ cumple / ✗ no cumple / … pendiente, con nota breve (`_sellos[fecha][alumno] = {e, n}`). «✓ a los que faltan por marcar» no incluye a quien tiene falta ese día. La clase se numera sola (clase N = N-ésima fecha con algún ✓ o ✗).
- **Estaciones 1–5:** cada alumno elige su estación (`_estaciones`); la lista se agrupa por estación con «✓ Todos» / «✗ Todos» para la estación, y cada quien conserva su propio sello.
- **Trabajos en clase sale solo:** en cada unidad, ✓ del alumno de N clases con sello en ese periodo (escala, máximo N; `aplicarSellosAuto`). Lo que el profesor escriba a mano en la celda, o si cambia el modo o el máximo de la columna, se respeta (`autoTrab`, `cols.trab.autoSellos`).
- **Candado del examen:** Exámenes → Ajustes → «Elegir alumnos asignados» → elige el grupo → «Con ✓ (sello) en: Clase N» → «Asignar solo a quienes tienen ✓» (`window.FullStatusSellos`): marca a quienes tienen ✓ en esa clase, quita al resto del grupo y avisa quién no tiene cuenta en Supabase; luego «Guardar asignaciones». El examen debe tener «Solo alumnos asignados».
- **Supabase:** la materia está dada de alta en `materia_unidades` como «CONTROLADORES LÓGICOS DE PROGRAMACIÓN» con 3 unidades (aparece en Exámenes y en Student). Al crear el grupo, la materia debe llamarse así (mayúsculas y acentos no importan).
- **Cálculo Diferencial (B-CDI-1, 2.° cuatrimestre):** igual que PLC, la materia trae sola sus 4 unidades: Unidad 1 · Funciones Matemáticas (4–29 ene 2027), Unidad 2 · Límites y Continuidad (1–26 feb), Unidad 3 · La derivada (1–19 mar) y Unidad 4 · Optimización (22 mar – 16 abr), según las horas del programa (25, 20, 20 y 25 h a 6 h por semana, en semanas completas). Sin sellos por clase (eso es solo de PLC). Fila en `materia_unidades` con 4 unidades.
- **Unidades del programa (E-CLP-2):** al escribir la materia en un grupo (o con «Agregar otra materia»), si no tiene unidades recibe solas las 3 del programa: Unidad 1 · Fundamentos de los PLC (4–22 ene 2027), Unidad 2 · Programación de los PLC (25 ene – 5 mar) y Unidad 3 · Aplicaciones PLCs en procesos industriales (8 mar – 16 abr), según las horas del programa (21, 42 y 42 h a 7 h por semana). En Historial → Unidades y periodos se ve el título oficial y, si el grupo se queda sin unidades, el botón «Poner las 3 unidades del programa» (`PROGRAMAS_MATERIA`, `ponerUnidadesDelPrograma`). Los alumnos los agrega el profesor.

## Buscar alumno y revisión de alumnos

Desde el 15/dic/2026, para que no vuelva a pasar «no encuentro a un alumno» (Amador Luna Damián tenía cuenta, exámenes y calificaciones en Supabase pero no estaba en la lista de 7A, así que no salía en Pasar lista, Historial, Calificaciones ni Cuentas). Sección «BUSCAR ALUMNO Y REVISIÓN DE ALUMNOS» de `app.js`.

- **Buscar alumno** (botón del encabezado, o Ctrl+K): por nombre en cualquier orden, sin acentos y con palabras incompletas («luna dami»), o por matrícula. Busca en tus listas y en Supabase (RPC `buscar_alumno`) y dice en qué lista está (con enlace al grupo), el estado de su cuenta y sus exámenes (resultado o si aún no abre / está cerrado / sin asignar). Si no está en ninguna lista: «Agregar a 7A» (su grupo) o a otro grupo; si no puede entrar a la app: «Habilitar registro».
- **Se corrige solo (15/dic/2026, «no quiero hacer yo la búsqueda; esas no tendrían ni siquiera que pasar»):** después de cada revisión, `corregirSolo` agrega a tu lista a todo alumno **activo** inscrito en ese grupo en Supabase que no esté (id `sb-<matrícula>`, igual en todos los equipos para que la sincronización no lo duplique) y habilita el registro de quien tiene un examen por presentar y no puede entrar. Si tú quitas a un alumno de la lista («Quitar»), se guarda en `grupo.alumnosQuitados` y ya no se vuelve a agregar. En Supabase, el disparador `trg_registro_al_asignar` habilita el registro en el momento en que a un alumno sin contraseña se le asigna un examen (migración `registro_automatico_al_asignar_examen`).
- **Revisión automática** (RPC `revision_alumnos`, 6 s después de abrir, cada 10 min, al iniciar sesión y cuando llegan cambios de otro equipo): compara todas tus listas con Supabase. Lo que pide hacer algo aparece en el encabezado («⚠ N alumnos por revisar», abre el panel) y en Grupos, en la tarjeta «Revisa a estos alumnos de …» del grupo activo:
  - alumno de tu grupo en Supabase (activo o con exámenes) que **no está en tu lista** → «Agregar a …» o «No es de este grupo» (se guarda en `grupo.revisionIgnorados` y se sincroniza con los otros equipos);
  - alumno con **examen por presentar de tus materias que no está en ninguna de tus listas** → «Agregar a …» si tienes su grupo;
  - alumno de tu lista con **examen por presentar que no puede entrar a la app** (sin contraseña ni registro, o bloqueado) → «Habilitar registro».
  En el panel también se informa, sin contar en el aviso: alumnos de tu lista que no existen en Supabase (no ven su asistencia ni pueden presentar) y nombres que solo se parecen a los de Supabase.
- **En vivo** (Exámenes): cada alumno muestra si no puede entrar a la app («No puede entrar a la app: sin contraseña ni registro», «Aún no crea su contraseña», «Cuenta bloqueada») y, si todavía tiene que presentar, el botón **Habilitar registro**. «Borrar resultado» avisa si el horario del examen ya cerró (hay que cambiarlo en Ajustes para que pueda entrar).
- **Supabase** (migración `revision_y_busqueda_de_alumnos`): `_estado_cuenta`, `revision_alumnos(p_grupos)`, `buscar_alumno(p_texto)` (solo administradores) y `examen_en_vivo` devuelve `cuenta` por alumno. Relaciona nombres igual que `consultar_matriculas` (sin importar el orden de las palabras).

## Encabezado único

Desde el 14/dic/2026 (`index.html`, sección «ENCABEZADO ÚNICO» de `app.js` y de `styles.css`):

- **Grupo** (`#selGrupoGlobal`, junto al logo): se elige una sola vez y vale para Pasar lista, Historial, Calificaciones y Grupos; se oculta en Resultados y Exámenes. Cambiarlo (`cambiarGrupoActivo`) hace lo mismo que hacían los cuatro selectores que había en esas pestañas: guarda la selección sin marcar cambios pendientes y reinicia el pase de lista, la unidad del historial y la unidad y etapa de calificaciones.
- **Escuela**: debajo del logo, con su nombre completo; al tocarla se vuelve a la pantalla de escuelas.
- **Excel** (`#pillExcel`): «Excel al día», «Excel: subir cambios», «Subiendo al Excel…» o «Sin conexión»; al tocarlo sube al Excel de Drive lo mismo que hacía «Guardar/Actualizar en Google Drive», botón que ya no está en Grupos, Pasar lista ni Historial. En el APK muestra la sincronización con Windows y al tocarlo sincroniza.
- **Celular** (`#pillEquipos`, solo Windows): estado de la sincronización entre equipos; al tocarlo sincroniza ahora. Reemplaza la tarjeta «Sincronización con tus otros equipos» de Grupos.
- **«☁ Alumnos»**: el botón de la sesión de Supabase ya no flota abajo a la izquierda (tapaba nombres); `app.js` lo pone al final del encabezado.
- **Pestañas, lo diario primero:** Pasar lista · Historial y exportar · Calificaciones · Resultados · Exámenes · Grupos. La app abre en Pasar lista.

## Sincronización entre equipos (Windows ↔ APK de Admin)

Desde el 14/dic/2026 los grupos de una escuela se comparten entre la app de Windows y el APK de Admin por Supabase (sección «SINCRONIZACIÓN ENTRE EQUIPOS» de `app.js`; su estado está en el botón «Celular» del encabezado, que también sincroniza al tocarlo; en el APK, en el botón de estado). Necesita la sesión de administrador de «☁ Alumnos» en cada equipo.

- **Qué viaja:** por grupo, el grupo (alumnos, unidades, materia, profesor…) con sus asistencias, justificantes, fechas vacías y calificaciones capturadas. **No viaja:** el grupo activo de cada equipo, las pestañas por eliminar del Excel, la copia local del Excel ni la escuela elegida.
- **Supabase:** tabla `admin_sync` (escuela + grupo_id, `datos` jsonb, `borrado`, `version` de la secuencia `admin_sync_version_seq`; RLS sin políticas, solo por RPC), `admin_sync_leer(p_escuela, p_desde)`, `admin_sync_guardar(p_escuela, p_cambios, p_equipo)` (rechaza con «conflicto» si la versión que el equipo conocía ya no es la actual) y `admin_sync_borrar_todo()` (lo llama el cierre de ciclo). La escuela es su id (`principal`).
- **Cuándo:** al abrir (1.5 s), 2.5 s después de cada cambio guardado, cada 45 s con la app a la vista, al volver internet, al iniciar sesión y al tocar el botón «Celular» del encabezado (en el APK, el botón de estado).
- **Cómo decide:** cada equipo guarda en `fullstatusSync_v1` la huella (JSON con llaves ordenadas) y la versión de lo último sincronizado por grupo. Si su copia cambió, la sube; si cambió en la nube, la baja. Si cambió en los dos lados a la vez, combina (lo que solo está en un lado se conserva; si un mismo dato difiere, gana el equipo que combina; alumnos y unidades se juntan por id) y vuelve a subir. Un grupo eliminado se marca «borrado» y los demás equipos lo quitan; si en un lado se borró y en el otro se editó, se conserva. Si un equipo se queda sin ningún grupo, no borra nada en la nube: vuelve a traer todo.
- **Excel:** lo que llega a Windows desde otro equipo se marca para el Excel de Drive (`state.gruposExcelPendientes`: se escriben esas hojas además la del grupo activo en la siguiente sincronización con Drive) y un grupo eliminado en el celular también se quita del Excel, igual que al eliminarlo en Windows.
- **APK:** sin Google Drive (Google no permite su inicio de sesión dentro de la app): no muestra los botones de Drive, no marca «cambios sin guardar en Drive» y la tarjeta «Grupos institucionales» explica que los grupos llegan de Windows. Los arreglos puntuales del ciclo Sep–Dic 2026 (`corregirNombres7A`, `agregarAltasRoster`, `definirUnidades10B`) solo corren en Windows.

## Vista de celular (APK de Admin)

Desde el 14/dic/2026 el APK de Admin ya no dibuja la pantalla de escritorio encogida: usa el ancho real del teléfono (`meta viewport` `width=device-width` en `index.html`). En pantallas de hasta 760 px **fuera de la app de Windows** (APK y navegador) `index.html` pone la clase `html.vista-celular` y `styles.css` (bloque «VISTA DE CELULAR») cambia:

- **Pestañas** en una barra fija abajo con ícono y nombre corto (Grupos, Lista, Historial, Calif., Resultados, Exámenes); al cambiar de pestaña se sube al inicio.
- **Encabezado compacto**: logo, escuela, estado y el botón «☁ Alumnos» (app.js lo mueve al encabezado; en Windows sigue flotando abajo a la izquierda).
- **Tarjetas** con menos margen, botones de una fila repartidos al ancho, campos a lo ancho y cuadros de diálogo que salen de abajo.
- **Tablas como tarjetas**: Resultados, «En vivo» de Resultados y «En vivo» de Exámenes (clase `tarjetas` y celdas `tj-titulo`, `tj-lado`, `tj-ancho`, `tj-meta` con `data-l`, `tj-accion`, `tj-botones`). Historial y Calificaciones siguen siendo tablas que se desplazan de lado, con la columna de nombres más angosta.
- **Textos de ayuda largos** (más de 170 caracteres) en 2 renglones con «ver más»; al tocarlos se abren o se cierran (app.js, sección «VISTA DE CELULAR»). Desde el 25/dic/2026 también en Windows (1 renglón, más de 240 caracteres).

Al pie de la pantalla el APK muestra su compilación («APK 11 · 69b78a0»: número de compilación y commit de FullStatus), para saber cuál está instalada. En la app de Windows `html.vista-celular` nunca se pone, aunque la ventana se haga angosta, así que se ve igual que antes (comprobado con capturas antes/después).

## Diseño (rediseño del 25/dic/2026, Windows y APK)

Mismo estilo que la app del alumno (FullStatus Student): **tinta violeta oscura `#1C1A33` + amarillo lápiz `#FFC83D`**, letra **Lexend** (`fonts/lexend-latin-wght-normal.woff2`, SIL OFL, ver `fonts/OFL.txt`; sustituye a Inter) y **menos texto a la vista**.

- **Colores y medidas** en las variables de `:root` (`styles.css`); casi todo el archivo las usa. El bloque «REDISEÑO 25/dic/2026» al final de `styles.css` ajusta componentes sin cambiar ninguna clase ni id que use `app.js`.
- **Encabezado** tinta con la franja amarilla arriba (como la credencial del alumno). En Windows los botones de estado son un poco más chicos para que quepan en un renglón a 1366 px.
- **Pestañas** como barra con íconos también en Windows (la elegida en blanco); en el celular siguen abajo.
- **Tarjetas** redondeadas (20 px) con borde suave y sin sombra; campos y botones de 12 px; la acción principal de cada pantalla en amarillo (`#btnPublicarCalif`, `#btnSellosTodos`, `#iaElegir`, `#btnMateriasVer`).
- **Menos texto:** se quitaron las etiquetas en mayúsculas encima de los títulos (`.eyebrow`, oculta) y se acortaron los textos que siempre están a la vista (reglas de retardos y remedial en Historial, extra en Calificaciones, Grupos institucionales, agregar materia, grupos en el APK). Los textos de ayuda largos se pliegan con «ver más» **también en Windows** (1 renglón, más de 240 caracteres; en el celular 2 renglones, más de 170).
- **Botón Atrás del celular (APK):** cierra la ventana abierta (como «Cancelar»), regresa a la pestaña anterior y, en «Pasar lista», cierra la app como antes (`atrasApk` en `app.js`; plugin `@capacitor/app` del proyecto FullStatus-Admin-Android, por el puente `window.Capacitor.addListener` / `nativePromise`). En Windows no aplica.

## Flujo de uso

1. **Grupos:** cargar el archivo institucional desde Drive (queda guardado en el dispositivo).
2. **Pasar lista:** una tarjeta por alumno (Asistencia / Falta). El segundo pase permite convertir faltas en retardos.
3. **Historial y exportar:** consultar, justificar faltas, editar/eliminar fechas, copiar a Excel o actualizar el archivo en Drive.

Reglas: ver "Reglas de conteo (totales)". Una falta justificada cuenta como asistencia (se guarda como `1` con una nota en la celda).

## Historial de cambios

### 2026-12-30 00:45 (México) — Mi horario: actividades complementarias aparte y textos sin «Gemini» (Supabase, Windows y APK)

- **Pedido (crítica a la primera lectura real):** Estadías, Proyectos y Asesorías salían en un recuadro «Gemini no estuvo seguro de esto» como texto suelto y sin unir (Martes 10–11 y 11–12), aunque estaban bien clasificadas. Ahora vienen en su propia lista estructurada y unida, con su motivo; se muestran en la sección plegable «Actividades complementarias» con casillas desmarcadas, y el recuadro de advertencia («No se pudo leer bien») queda solo para errores reales de lectura. Los textos de estado ya no nombran a Gemini («Revisa el horario detectado», «Leyendo tu horario…»). El aviso de privacidad **sigue** diciendo que el archivo va a Google Gemini, a propósito: es cierto y el profesor debe saberlo.
- **Cambios:** migración `horario_actividades_complementarias` (columna `horario.tipo`, grupo opcional en actividades, `horario_guardar` con `tipo`, `mi_horario` solo clases). `ia-horario` versión 2 (esquema con `actividades`, prompt que separa clases de actividades, red de seguridad por nombre, unión de bloques para las dos listas, errores sin nombrar a Gemini salvo clave y cupo; desplegada y comparada con el repositorio: idéntica). `supabase-horario.js`: sección de actividades, guardar clases y actividades marcadas, bloques punteados en la semana, textos nuevos; un error de guardar viejo se quita al corregir una fila. `styles.css`: `.hor-act*`, `.hor-bloque-act`, horas un poco más anchas en el editor.
- **Pruebas:** en Supabase (revertidas): guardar 3 con actividades sin grupo, clase sin grupo rechazada, `tipo` raro rechazado, clase y actividad que se enciman rechazadas, el alumno nunca ve actividades. `ia-horario` 36 OK. «Mi horario» en Windows 1366 px y celular 390 px: 31 OK cada uno, sin errores de JavaScript. Clases con horario 15 OK en cada ancho; Clases por el servidor de Windows sin archivos negados; servidor de Windows bien.

### 2026-12-30 00:14 (México) — Mi horario: Gemini lee el horario y lo usan Pasar lista, Clases y la app del alumno (Supabase, Windows, APK y Student)
- **Pedido:** «quiero que se vean los horarios de cada materia y que en las apps de admin haya opción para cargar horario, la IA los analice y los acomode automáticamente». Respuestas del profesor: foto o captura y PDF; su horario de profesor; el alumno ve solo sus materias; usos: Pasar lista automático, Clases con duración real y fechas de las clases.
- **Nuevo:** `supabase-horario.js` (tarjeta «Mi horario», editor, días sin clase, API `window.FullStatusHorario`), función `ia-horario` (desplegada y comparada con el repositorio: idéntica), migración `horario_docente` (tablas, RPC `horario_guardar` y `mi_horario`, columnas de fecha en `clases_ia`, `mis_clases` y `cerrar_ciclo` actualizados). `app.js`: tarjeta en Grupos, horario en Materias, Pasar lista automático, `window.FullStatusGrupos`; `FullStatusProgramasMateria` manda también las fechas de las unidades de los grupos. `supabase-clases.js`: «Sesión», duración del horario, fecha y número en «Mis clases» y en la clase. `ia-clases` versión 8. Ver «Mi horario».
- **Supabase (aplicado el 30/dic 00:20 con la aprobación del profesor):** migración `horario_docente` y `horario_guardar_corrige_alias` (la variable del ciclo se llamaba igual que el alias de `jsonb_array_elements`: «column reference "f" is ambiguous»; lo encontró la prueba). Probado con transacciones revertidas: grupos «5° A», «IMT-5A», «5a» → 5A; guarda 3 y reemplaza; rechaza clases que se enciman (sin cambiar nada), al revés o sin grupo; días sin clase; `clases_ia` con fecha y sesión; `mis_clases` manda fecha/sesión; la cuenta de prueba ve todo, un alumno de 5A solo PLC 5A, otro grupo nada; `anon` y otra cuenta no leen ni guardan; `cerrar_ciclo` pasa el horario al historial, lo deja vacío y conserva los días sin clase. `ia-clases` versión 8 desplegada e idéntica al repositorio.
- **Pruebas:** `ia-horario` 28 OK (días, horas, grupos, materias por siglas o abreviadas, unir bloques, repetidas, choques, dudas, PDF con latido, tipos y tamaños, solo administrador, sin clave, sin clases, cupo agotado, esquema rechazado). `ia-clases` 57 OK (5 nuevas de la versión 8). «Mi horario» en Windows 1366 px y celular 390 px: 23 OK cada uno, sin errores de JavaScript (foto → Gemini → revisar → choque bloqueado → guardar → semana → Materias → días sin clase → Pasar lista a las 7:05 del lunes abre 5A y respeta el cambio manual → sin sesión, la copia). Clases con horario: 15 OK en cada ancho. Las pruebas anteriores de Clases, «Para alumnos», revisión, Materias y el servidor de Windows siguen bien; el APK copia `supabase-horario.js` (lo toma de `index.html`).

### 2026-12-29 23:50 (México) — Windows: la pestaña Clases decía «Falta cargar supabase-clases.js»
- **Falla (captura del profesor en Windows):** la pestaña Clases nunca cargó en la app de Windows desde que se agregó (25/dic). El servidor interno de `electron-main.cjs` solo entrega una lista fija de archivos, `supabase-clases.js` no estaba y respondía **403**. El instalador tampoco lo empacaba (`build.files` de `package.json`). En el APK sí cargaba, porque su `www` sale de los archivos que carga `index.html`. Las pruebas abrían `index.html` desde el disco y no pasaban por el servidor: por eso no se vio.
- **Arreglo:** `electron-main.cjs` agrega a la lista fija `supabase-clases.js` y además sirve los scripts, estilos e imágenes de la raíz que carga `index.html` (se vuelve a leer cuando cambia; sin subcarpetas). `package.json` empaca `*.js` de la raíz en lugar de la lista a mano. El actualizador ya no pide «npm install» si solo cambió `package.json`: solo si cambió `package-lock.json`.
- **Pruebas:** el servidor real con un «electron» falso. Antes del arreglo: `supabase-clases.js` → 403 y el mismo mensaje de la captura. Después: todos los archivos que carga `index.html` → 200; `package.json`, `electron-main.cjs`, `preload.cjs`, `.git/config`, `supabase/functions/…`, `README.md`, `node_modules` y rutas con `..` → negados. La pestaña Clases, abierta por `http://localhost:5173`, carga sin errores.
- **Para tenerlo:** con `FullStatus.bat` (doble clic: baja lo último y abre) o con el botón «⟳ Actualizar», que reinicia la app sola porque cambió `electron-main.cjs`. Si usas la versión instalada, vuelve a correr `actualizar.ps1` para compilar e instalar el nuevo instalador. El APK no cambia.
- **Segunda parte (23:45):** el profesor actualizó y seguía igual. Sus capturas no muestran el botón «⟳ Actualizar», que solo falta en la **versión instalada** (sin carpeta `.git`): esa no se actualiza desde GitHub, hay que volver a compilar e instalar con `actualizar.ps1`. Además había una trampa: el servidor usa siempre el puerto 5173 (no se puede cambiar: los datos del navegador, como grupos y asistencias, van ligados a `http://localhost:5173`). Si la versión instalada estaba abierta y se abría la de `FullStatus.bat`, el servidor nuevo no arrancaba (puerto ocupado) y la ventana nueva mostraba las páginas de la copia vieja. Ahora la ventana se abre solo cuando el servidor de esa copia está escuchando. Si el puerto está ocupado, sale el aviso «FullStatus ya está abierto» y la copia nueva se cierra. Probado con dos copias: la primera abre su ventana; la segunda avisa, no abre ventana y sale.

### 2026-12-29 22:10 (México) — Materias: Pedagogía borrada; Inglés y Ética archivadas (Supabase, Windows y APK)
- **Pedido:** «Pedagogía eliminada, las otras archivadas» (respuesta a la pregunta de si se quitaban de la lista las materias que ya no da).
- **Antes de tocar nada:** ninguna de las 5 tenía datos vivos (el cierre del 24/dic ya los pasó a `historico`); los exámenes de Inglés ya estaban archivados en `materias`; Pedagogía solo era la materia del grupo de prueba 12F. No se tocaron `historico` ni los exámenes.
- **Supabase:** migración `materias_archivadas` (columna `materia_unidades.archivada_en`, `grant update (archivada_en)` a `authenticated`, política de UPDATE solo con `soy_admin()`, y `_mis_materias_impl` sin las archivadas para el grupo de prueba). Probado con transacción revertida: el administrador archiva 4, no puede cambiar otra columna, otra cuenta no cambia nada, `anon` sin permiso, y la cuenta de prueba pasa de 7 materias a 2. Después, el cambio real: Pedagogía borrada (1 fila) y 4 archivadas.
- **App (Windows y APK):** en Grupos → Materias, las archivadas van aparte («Archivadas (N)») con «Reactivar materia», y las activas traen «Archivar materia» con confirmación. Subir examen ya no ofrece las archivadas.
- **Pruebas:** materias archivadas, 12 OK en Windows y en celular sin errores de JavaScript (incluye reactivar, archivar con confirmación y que Supabase no deje); la lista de Subir examen ofrece solo PLC y Cálculo; las pruebas anteriores de Materias, del candado y de las acciones de examen siguen bien.

### 2026-12-29 19:10 (México) — Clases: reglas estrictas, Gemini aprende de sus errores y sigue el hilo (Supabase, Windows y APK)
- **Pedido:** «Sé muy estricto en las reglas para Gemini y oblígalo a aprender de sus errores y no perder el hilo».
- **Supabase:** migraciones `ia_lecciones` (tabla, RLS solo administrador, trigger y RPC `ia_leccion_registrar`) e `ia_leccion_registrar_invoker`. Probado con transacción revertida: el mismo error suma `veces` en una sola fila, si estaba apagado se vuelve a encender, las de PLC guardan su materia, varias reglas del profesor sin código, texto corto u origen raro rechazados, otra cuenta no ve ni registra nada y `anon` no tiene permisos.
- **`ia-clases` versión 7** (desplegada y comparada con el repositorio: idéntica): revisión automática con segunda vuelta de corrección, lecciones en cada pedido, el hilo del curso, aviso final «ANTES DE RESPONDER… gana la del profesor», duración fija al generar y respetada al ajustar. Se quitó una contradicción de la ficha técnica («el laboratorio usa LOGO! 8» cuando el modelo no está confirmado). Ver «Clases con IA».
- **App (Windows y APK):** cuadro de revisión en cada clase, tarjeta «Lo que Gemini ya aprendió» (en el celular va al final, después de «Mis clases»), selector «¿Que Gemini lo recuerde?» en Ajustar; el ajuste manda `clase_id`; las lecciones se vuelven a leer al volver a la pestaña.
- **Pruebas:** función 52 OK (incluye: clase que cumple = una sola llamada; clase con 4 errores = segunda vuelta que los corrige; si no los corrige quedan como pendientes; registra cada error; PLC solo para PLC; práctica incompleta, minutos y cotejo; clase 1 sin «qué es un PLC»; lecciones de la materia y generales pero no de otra; el hilo sin la clase que se ajusta; sin la tabla la clase sale igual; ajuste a 60 min respetado). Pantalla en Windows 1366 px y celular 390 px: 16 OK cada una, sin errores de JavaScript; las pruebas anteriores de Clases y de «Para alumnos» siguen pasando.

### 2026-12-29 17:30 (México) — Clases: no dar por sabido ningún concepto (`ia-clases` versión 6)
- **Pedido:** «¿Y no opinas nada de que da por hecho que los alumnos saben qué es un PLC?». Tenía razón: la clase 1 aplicaba el diagnóstico y el reglamento sin explicar antes qué es un PLC.
- **Cambio:** regla general de no usar un concepto nuevo sin explicarlo antes con palabras sencillas y un ejemplo; en PLC, «punto de partida del grupo: primer contacto con los PLC»; la clase 1 explica qué es un PLC y para qué sirve con el LOGO! en la mano antes del diagnóstico y del reglamento. (Esta entrada se agregó con la versión 7: en su momento faltó registrarla.)

### 2026-12-29 16:45 (México) — Clases: correcciones tras la crítica de la clase 1 (Supabase, Windows y APK)
- **Pedido:** «Da tu opinión muy crítica, ¿es bueno empezar así de rápido?» sobre la clase 1 generada con el guion nuevo. Lo visto: la hora llena sin margen y con 4 momentos; el reglamento (seguridad) al final con 15 min; faltaba formar equipos por estación; la revisión del diagnóstico se comía el tiempo del reglamento; objetivo desde el profesor («Aplica…»); «30 copias» y «LOGO! 8» inventados; señales para avanzar como «están atentos»; arranque con el profesor hablando solo; «Prepara» y «Lleva» repetidos. En pantalla: los minutos de la ruta se cortaban («10–») y el texto del pizarrón no se veía completo.
- **`ia-clases` versión 5:** margen para imprevistos (≈5 min en 1 h, 10 en 2 h) sin recortar nunca la seguridad; empezar con algo que enganche; objetivo que empieza con «Al terminar, cada alumno…»; «revisa» como evidencia de aprendizaje; no inventar cantidad de alumnos ni de copias; «materiales» sin repetir «preparacion»; el modelo de LOGO! del laboratorio aún sin confirmar; plan de la clase 1 completo (encuadre breve, diagnóstico de 15 min, reglamento regla por regla con su porqué y firmado, equipos por estación; la revisión del diagnóstico al inicio de la clase 2).
- **App:** la ruta no parte los minutos; el pizarrón acomoda el texto normal al ancho y solo las tablas con columnas o diagramas se recorren de lado.

### 2026-12-29 15:40 (México) — Se elimina el usuario HELLO
- **Pedido:** «Elimina hello, mi usuario de prueba es 123456».
- **Supabase:** se borró el registro de HELLO (matrícula 12345, grupo 7A, ya inactivo). No tenía asistencias, calificaciones, exámenes, asignaciones ni sesiones. El usuario de prueba es **123456** (IKO NIK, grupo de prueba 12F, `config.grupo_prueba`), que ve todas las materias configuradas y todas las clases publicadas.
- **App (`app.js`):** `corregirNombres7A` ya no agrega a HELLO a un grupo 7A.

### 2026-12-29 13:30 (México) — Clases: versión para el alumno («Para alumnos») (Supabase, Windows, APK y app del alumno)
- **Pedido:** «¿qué verá el alumno en su aplicación?» → «Me parece perfecto» la propuesta de una versión de cada clase para el alumno, que el profesor publica cuando quiera, sin su guion, soluciones ni respuestas.
- **Supabase:** migración `clases_version_alumno`: columnas `alumno`, `alumno_grupos`, `alumno_materias`, `alumno_publicada_en` (con restricción: publicada ⇒ con contenido), RPC `mis_clases(p_matricula, p_materia, p_token)` (sesión del alumno; solo publicadas, de su materia y su grupo; el grupo de prueba ve todas) y paso «1c» en `cerrar_ciclo` (`clases_despublicadas`). Probado con transacción revertida (todos los grupos, solo 5B, 5A en minúsculas, otra materia, grupo de prueba, despublicada, materia con otro nombre, `anon` puede llamar la RPC, el guion no sale, el paso del cierre está).
- **App (`supabase-clases.js`):** panel «Versión para tus alumnos» (grupos, qué incluye, quitar respuestas, mensaje, vista previa, publicar / actualizar / dejar de publicar), etiqueta «Publicada para alumnos» y marca en «Mis clases»; `guardar()` devuelve su promesa (para «Guardar y publicar»); `pintar()` ya no se cruza consigo mismo cuando un campo pierde el foco. `app.js`: `window.FullStatusGruposDeMateria` y una línea en el resumen del cierre de cuatrimestre.
- **Probado:** Windows (1366 px) y carpeta del APK (390 px): quitar respuestas (4 casos), grupos de PLC y no de Cálculo, hoja marcada y evaluación sin marcar, vista previa sin nada del profesor, «Guardar y publicar» solo para 5A con mensaje, JSON del alumno solo con lo publicable y la hoja sin respuestas, etiquetas, recordar lo publicado, todos los grupos = sin filtro, dejar de publicar con confirmación, clase nueva sin publicación; y las pruebas de la pestaña Clases, sin errores de JavaScript.

### 2026-12-29 12:20 (México) — Clases: guion minucioso para el profesor (Supabase, Windows y APK)
- **Pedido:** «sé muy minucioso con los detalles de las clases ya que en la app de admin quiero ver teoría pero para el profesor con instrucciones claras de cómo debe fluir la clase».
- **`ia-clases` versión 4:** cada momento trae su **guion paso a paso** (`pasos`: `hacer`, `decir`, `pizarron`, `preguntar`, `respuesta`), `proposito`, `revisa` (señal para avanzar) y `transicion` (frase para pasar al siguiente). Campos nuevos `preparacion` (antes de la clase) y `dudas_alumnos` (preguntas típicas con su respuesta). Reglas: «SÉ MINUCIOSO» (que se pueda dar la clase leyendo solo esto), ejemplos con datos concretos y `explicacion` como lo que el profesor debe dominar. `maxOutputTokens` 24000, tope 140 s, ajustes con la clase previa de hasta 150 000 caracteres.
- **App:** orden nuevo de la clase: Verifica → **Antes de la clase** (Prepara con casillas y Lleva) → Seguridad → **Cómo va la clase** (ruta con minutos de inicio y fin y, en cada momento, pasos numerados con «Di», «Pizarrón» (conserva columnas; si no cabe se recorre de lado), «Pregunta» y «Esperas», «Antes de seguir» y «Para pasar») → **Lo que debes dominar** → Ejemplos → **Dudas que suelen tener** → lo demás. «Copiar» lleva el guion completo. Las clases sin pasos (versiones anteriores) muestran «Tú:».
- **Probado:** función en Node (34 casos) y pestaña en Windows y en la carpeta del APK (ruta 0–15/15–55/55–105/105–120, guion completo, señal y transición, clase vieja, Antes de la clase, dudas, texto copiado), sin errores de JavaScript.

### 2026-12-25 17:05 (México) — Clases: ya no se corta la conexión con clases largas (Supabase, Windows y APK)
- **Problema:** al generar de nuevo la clase 1 (con las reglas nuevas y el material completo) salió «Failed to fetch». En los registros, `ia-clases` v2 trabajó ~97 s y se apagó con motivo `EarlyDrop`: la conexión se cortó antes de que llegara la clase (el intermediario de Supabase corta una petición que no manda nada en unos 100 s).
- **`ia-clases` versión 3:** Gemini piensa en nivel bajo (`thinkingConfig.thinkingLevel: "LOW"`; si el modelo no lo acepta, se reintenta sin él), tiempo máximo de 135 s con el aviso «Gemini tardó demasiado…» antes del límite de 150 s de las funciones, y con `{latido: true}` la respuesta sale de inmediato y manda un espacio cada 8 s hasta el JSON final (los errores van como `{error, mensaje}` con estado 200). Sin `latido` funciona como antes (APK viejos).
- **App (`supabase-clases.js`):** generar y ajustar piden `latido`; un `{error}` o una respuesta sin clase se muestran como error, y «Failed to fetch» se traduce a «Se cortó la conexión con el servidor…». La clase que estaba en pantalla nunca se pierde.
- **Probado:** función en Node (31 casos: los anteriores más pensar poco, reintento sin `thinkingLevel`, respuesta con espacios y luego la clase, error dentro del latido, tiempo agotado, `estado` sin latido) y pestaña en Windows y en la carpeta del APK (error del servidor, corte de red y respuesta incompleta con la clase en pantalla), sin errores de JavaScript.

### 2026-12-25 16:50 (México) — Clases: correcciones tras revisar la primera clase real (Supabase, Windows y APK)
- **Pedido:** «Revisa y critica» la primera clase generada (Unidad 1, «Evaluación diagnóstica y reglamento del laboratorio», teoría de 1 h). Problemas vistos: «Verifica antes de la clase» traía pendientes de logística (rotular estaciones, hojas de verificación) en lugar de datos técnicos; inventó un «jefe de taller» y existencias de hojas; objetivo doble y no observable («identificar… y asimilar»); palabras rebuscadas («socialización estricta», «instrumento») y una que no existe («relevación»); 10 reactivos cuando el plan dice 8; momentos con párrafos largos; en el celular la clase quedaba debajo de «Mis clases».
- **`ia-clases` versión 2:** reglas nuevas (verificar solo para datos técnicos y la logística a «Para ti»; no inventar personas, recursos, fechas ni porcentajes, sino «[define tú: …]»; objetivo de una oración observable; momentos de máximo 30 palabras; palabras sencillas y ortografía), el plan de la clase 1 con sus 8 reactivos y el campo nuevo **`material`**: evaluaciones completas con respuestas, reglamento u hoja de trabajo listos para imprimir.
- **App:** sección «Material listo para usar» con su propio botón «Copiar»; «Copiar» de la clase incluye el material; momentos con minutos y título en un renglón y el texto a todo lo ancho; objetivo con su etiqueta y sin negritas; en el celular (y ventanas angostas) el orden es formulario → clase → Mis clases.
- **Probado:** función en Node (esquema con `material`, reglas nuevas en las instrucciones, material vacío se descarta) y pestaña en Windows y en la carpeta del APK (material y su copia, orden en el celular, momentos), sin errores de JavaScript.

### 2026-12-25 16:30 (México) — Pestaña «Clases»: teoría y prácticas preparadas con Gemini (Supabase, Windows y APK)
- **Pedido:** «Me voy a crear una API en Gemini para implementarla, vamos a crear un apartado para teoría y prácticas para generar las clases». Antes había elegido usar Gemini para crear actividades y exámenes, preparar sus clases y asesoría solo para él.
- **Supabase:** migración `clases_ia_teoria_y_practica` (tabla `clases_ia`, RLS solo administrador). Función Edge nueva `ia-clases` (versión 1). Migración `ia_clave_gemini_en_vault` (aplicada a las 16:25, después de que el profesor intentó pegar la clave y salió «Todavía no se puede guardar desde aquí»): RPC `ia_clave_gemini_guardar`/`estado`/`borrar` (solo administrador) e `ia_clave_gemini_leer` (solo `service_role`). `ia-lista` versión 3: también usa la clave pegada en la app, así una sola clave sirve para clases y para importar listas; sus mensajes ya dicen que se pegue en «Clases» → «Conecta Gemini».
- **App:** `supabase-clases.js` (pestaña nueva), en `app.js` el render de «clases», `window.FullStatusProgramasMateria` y `window.FullStatusUI`, y la pestaña se excluye del selector de grupo, del redibujo tras sincronizar y de «Buscar alumno → Ir». `index.html`: botón de pestaña y script. `styles.css`: bloque «PESTAÑA CLASES»; la barra del celular pasa a 7 columnas (íconos de 44 px y «Result.» como nombre corto de Resultados).
- **Probado:** la función en Node con Supabase y Google simulados (21 casos: sin clave, clave en secreto o en Vault, modelo inexistente, cupo agotado, esquema rechazado, clave mala, respuesta incompleta, contexto de PLC y de Cálculo, ajustar, permisos). La pestaña en Windows (1366 px) y en la carpeta del APK (390 px) con 37 revisiones (conectar clave, sugerencias, generar, guardar, ajustar + PATCH, copiar, abrir con confirmación, error de cupo, eliminar, Cálculo, sin RPC, sin sesión, 7 pestañas en un renglón) sin errores de JavaScript, y las pruebas anteriores (sellos, programa, cálculo, importar listas, ciclo, materias, archivados, unidad quitada, candado, botón Atrás, sincronización).

### 2026-12-25 14:40 (México) — Los exámenes del ciclo cerrado quedan archivados (Supabase, Windows y APK)
- **Pedido:** «Se siguen viendo los exámenes, esos tuvieron que haber quedado archivados junto con el cierre de cuatrimestre». El cierre solo los desactivaba y guardaba la copia en el historial; seguían en «Mis exámenes» como «Desactivados».
- **Supabase:** migración `examenes_archivados_al_cerrar_ciclo`: columnas `materias.archivada_en` y `ciclo_archivo`, restricción `materias_archivada_inactiva`, los 20 exámenes de Inglés (I, VI, IX; 805 preguntas) archivados con el ciclo «Septiembre–Diciembre 2026», `cerrar_ciclo` archiva solo (paso 1b, `examenes_archivados` en su resumen) y `ciclo_pendientes` los ignora. Migración `ciclo_resumen_sin_archivados`: el resumen cuenta solo los del ciclo actual.
- **App (`supabase-examenes.js`):** `cargarMaterias` separa `est.materias` (ciclo actual) de `est.archivados`; chip «Archivados N»; `filaArchivada` (Preguntas, Restaurar) y `restaurarExamen`. «Ciclo escolar» dice que los exámenes se archivan.
- **Probado:** en Supabase con transacción revertida (examen nuevo → `cerrar_ciclo` lo archiva → activarlo archivado se rechaza → restaurarlo y activarlo funciona) y en la app (Windows y carpeta del APK): la lista muestra solo el examen del ciclo actual, «Archivados 3» muestra los de Inglés agrupados, «Restaurar» manda `archivada_en: null` y el examen pasa a «Desactivados» con su aviso.

### 2026-12-25 14:20 (México) — Rediseño del Admin con el estilo de la app del alumno (Windows y APK)
- **Pedido:** «optimizaremos la app de admin al igual que hicimos con la student».
- **Qué cambió:** ver «Diseño». Colores, letra Lexend, encabezado, pestañas con íconos en Windows, tarjetas, botones y campos; textos fijos acortados y textos de ayuda largos plegados también en Windows; botón Atrás del APK. Arreglos chicos: «Exámen automático» → «Examen automático» y un examen sin relacionar sin nombre ya no dice «undefined».
- **Qué no cambió:** ninguna función, id ni clase que use `app.js` o los módulos de Supabase; la lógica de pasar lista, historial, calificaciones, exámenes, sincronización, Excel y ciclo es la misma.
- **Probado** (Windows 1366 px y carpeta del APK a 390 px): capturas de las 6 pestañas antes y después; las pruebas de siempre (`sync`, `sellos`, `programa` PLC, `calculo`, `materias`, `ia_lista`, `ciclo_vista`, `ciclo_drive`, `unidad_quitada`, `candado`) sin errores en los dos; Atrás simulado en el APK: cierra «Buscar alumno», luego Calificaciones → Exámenes → Grupos → Pasar lista y, ahí, cierra la app; texto largo en Windows plegado a 1 renglón y se abre al tocarlo.

### 2026-12-24 14:00 (México) — APK: sin botón de Google Drive en «Ciclos anteriores»
- **Qué pasó:** ya cerrado el ciclo «Septiembre–Diciembre 2026» (24/dic, 13:47), en el APK «Guardar copia en Drive» abrió Google y salió «Acceso bloqueado: error de autorización · Error 400: origin_mismatch». El APK no tiene Google Drive: Google no deja iniciar sesión dentro de una app de celular (por eso todo lo de Drive ya estaba oculto en el APK; este botón se había quedado).
- **App:** en el APK, «Ciclos anteriores» muestra en su lugar «La copia ya quedó guardada en Supabase… usa "Guardar copia en Drive" en la app de Windows». `iniciarGoogleDrive` y `guardarCicloEnDrive` no hacen nada en el APK (solo avisan), por si algún otro botón de Drive llegara a quedar visible. Windows igual que antes.
- **Probado:** Windows → el botón sigue y abre Google; carpeta del APK a 390 px → sin botón, con la nota.

### 2026-12-24 13:50 (México) — Arreglo: «DELETE requires a WHERE clause» al cerrar el ciclo (Supabase)
- **Qué pasó:** al tocar «Cerrar el ciclo» en el APK salió «DELETE requires a WHERE clause» y no se cerró nada (la función es una sola transacción). Las llamadas de la app pasan por el rol `authenticator` de Supabase, que carga `safeupdate`: rechaza `DELETE`/`UPDATE` sin `WHERE`, aunque estén dentro de una función. En las pruebas por SQL directo eso no aplica, por eso no se vio antes.
- **Arreglo:** migración `cerrar_ciclo_delete_con_where`: los 11 `delete from public.<tabla>` del paso 4 de `cerrar_ciclo` llevan `where true`. Nada más cambia. Se revisaron todas las funciones de `public` y los triggers de las tablas que se limpian: ninguna otra tiene `DELETE`/`UPDATE` sin `WHERE`.
- **Probado** en transacción revertida con los datos reales: el cierre completo tarda 0.75 s (el límite del rol `authenticated` es 8 s), archiva todo (2,691 asistencias, 372 calificaciones por unidad, 169 resultados, 148 alumnos…), desactiva 9 exámenes y 146 alumnos, y al revertir todo queda igual (0 ciclos, 9 exámenes activos, 148 alumnos activos). No hace falta APK nuevo.

### 2026-12-22 19:45 (México) — Grupos → Materias para revisar las materias (Windows y APK)
- **Pedido:** «¿Cómo le hago para revisar las materias en la app de admin?» Las materias solo se veían dentro de un grupo, y todavía no hay grupos de PLC ni de Cálculo.
- **App:** tarjeta «Materias» en Grupos (`htmlMaterias`, `materiasParaRevisar`, `cargarMaterias`, `attachMaterias`; estilos `.mat-*`). Lee `materia_unidades` con `FullStatusSupabase.rest`. No cambia nada en Supabase.
- **Probado** (Windows 1366 px, APK 390 px y la carpeta del APK): las 7 materias de Supabase más una de un grupo que no está dada de alta (con aviso), Cálculo y PLC primero con sus unidades y fechas, Inglés IX con su grupo, sin sesión → aviso y solo programas y grupos, ocultar.

### 2026-12-22 19:30 (México) — El cierre del ciclo ya no deja revivir grupos viejos (Supabase)
- **Pedido:** «¿Y ahora para cerrar el cuatrimestre y revisar el nuevo?» → antes de cerrar se revisó el caso del otro equipo (Windows/APK).
- **Supabase:** migración `admin_sync_no_revive_grupos_de_ciclo_cerrado`. `admin_sync_guardar` rechaza (`ciclo_cerrado`) subir de nuevo un grupo que `admin_sync_borrar_todo` quitó al cerrar el ciclo. Antes, si el otro equipo tenía cambios sin sincronizar de un grupo viejo, lo volvía a subir y reaparecía en el equipo que ya estaba limpio. Ese grupo se queda solo en ese equipo hasta «Guardar copia y limpiar este equipo». Los grupos nuevos entran normal.
- **Probado** en transacción revertida con datos reales: subida normal antes del cierre → entra; después del cierre, el grupo viejo (aun con la versión del borrado) → rechazado y sigue borrado; grupo nuevo → entra.

### 2026-12-22 17:40 (México) — Importar listas gratis y Cálculo Diferencial con sus 4 unidades (Supabase, Windows y APK)
- **Pedido:** «no voy a estar pagando una IA, quiero todo gratis» y «Quiero IA pero IA gratis»; después mandó los programas oficiales de PLC (ya dado de alta) y de **Cálculo Diferencial (B-CDI-1)**.
- **App:** Excel, CSV y PDF con texto se leen en el propio equipo, sin IA (`leerListaLocal`, `analizarFilasLista`, pdf.js 3.11 en `vendor/pdfjs/`); solo fotos y PDF escaneados van a la IA. La tarjeta se llama «Importar lista de alumnos» y dice si se leyó en el equipo o con la IA. Cálculo Diferencial en `PROGRAMAS_MATERIA` con sus 4 unidades.
- **Supabase:** `ia-lista` versión 2 usa Gemini gratis (`GEMINI_API_KEY`, varios modelos de respaldo; Claude solo si no hay clave de Gemini). Fila `calculo diferencial` en `materia_unidades` (4 unidades).
- **Probado** (Windows 1366 px y APK 390 px): Excel con apellidos en columnas, PDF en tabla y PDF en renglones → grupo, materia, alumnos y avisos (sin matrícula, baja) sin llamar a la IA; una foto sí va a la IA; sin clave, la foto explica cómo sacar la clave gratis y el PDF se lee igual; crear 5A desde el PDF → 3 unidades PLC y `importar_alumnos` con 6 alumnos. La función con Google simulado: respuesta con ``` y partes de razonamiento, modelo inexistente → pasa al siguiente, cupo agotado en todos → mensaje claro, clave mala → mensaje claro.

### 2026-12-21 12:10 (México) — IA: importar listas de alumnos (Supabase, Windows y APK)
- **Pedido:** «Necesitas empezar a implementar IA de alguna forma para mejorar la automatización de las tareas» → eligió **Importar listas**; todavía no tiene clave de la API.
- **Supabase:** función Edge `ia-lista` (JWT obligatorio + `soy_admin`), migraciones `importar_alumnos_desde_lista` y `soy_admin_para_funciones_ia`.
- **App:** tarjeta «Importar lista con IA» en Grupos; `FullStatusSupabase.funcion` en supabase-asistencias.js.
- **Probado:** `importar_alumnos` en transacción revertida con datos reales (alta, cambio de grupo de una baja de 7A, activo en otro grupo, sin matrícula, mismo nombre con otra matrícula; sin sesión de administrador → «No autorizado»). La pantalla en Windows (1366 px) y APK (390 px) con la IA simulada: sin clave muestra cómo activarla; Excel → texto; corregir nombre, desmarcar, crear 5A con materia PLC (3 unidades, profesor), registro en Supabase y resumen; volver a leer ofrece «Agregar a 5A» sin repetir. La llamada real a Claude se prueba en cuanto esté la clave.

### 2026-12-21 11:20 (México) — PLC: la materia trae sus 3 unidades del programa (Windows y APK)
- **Pedido:** con el programa oficial (E-CLP-2), «dala de alta junto con sus unidades pero no asignes estudiantes aún». Fechas: la propuesta por horas del programa.
- Supabase ya la tenía (`materia_unidades`, 3 unidades). Como aún no hay nombre de grupo, no se creó ningún grupo ni alumnos: el grupo que el profesor cree con esa materia recibe solo sus 3 unidades con fechas y título oficial.
- **Probado** (Windows y APK): grupo nuevo sin alumnos + materia → 3 unidades con sus fechas; Historial muestra los títulos; al quitarlas aparece «Poner las 3 unidades del programa»; un grupo de Inglés no recibe nada.

### 2026-12-21 08:50 (México) — PLC: sellos por clase, estaciones y candado del examen (Supabase, Windows y APK)
- **Pedido:** «Contexto operativo – Mejoras FullStatus PLC» (prioridad 1) y «Sigamos».
- **Bloque 0:** materia «CONTROLADORES LÓGICOS DE PROGRAMACIÓN» (3 unidades) en `materia_unidades`.
- **Bloque 1 y 2:** sellos por clase en Pasar lista con nota y estaciones 1–5; Trabajos en clase se llena solo con la cuenta de ✓ (ver «Sellos por clase y estaciones (PLC)»).
- **Bloque 3:** en las asignaciones del examen, «Asignar solo a quienes tienen ✓» en una clase.
- **Descartado por ahora:** subir y validar PDFs dentro de FullStatus (no existía; los entregables se siguen entregando por el canal de siempre y en FullStatus queda su sello).
- **Probado** (Playwright, Windows 1366 px y APK 390 px): grupo 5A de prueba con 6 alumnos → clase 1: ✓/✗/… y nota, «✓ a los que faltan» sin el que faltó; clase 2 por estaciones; Trabajos U1 = [2,1,0,1,0,1] de 2; un valor escrito a mano (2) se respeta tras una 3.ª clase (máx. 3); un grupo de Inglés no muestra nada nuevo. Candado: clase 2 asigna a 3 (nombres con otro orden y acentos), quita al que tuvo ✗ y avisa del que no tiene cuenta. Las pruebas anteriores (sincronización, unidades, etapas automáticas) siguen pasando.

### 2026-12-21 01:10 (México) — Ver ciclos cerrados, solo en el Admin (Supabase, Windows y APK)
- **Pedido:** «¿Y qué pasa si ocupo acceso para revisar algo después de cerrar?» → «Que solo se puedan revisar en el admin».
- **Supabase** (migración `ciclo_consultar_solo_admin`): `ciclo_consultar(p_ciclo_id, p_grupo, p_materia)`, solo lectura y solo administrador (`admins`). Sin grupo devuelve los grupos del ciclo; con grupo, cada alumno con sus unidades (oficial o calculada, mínimo, faltas), etapas (las publicadas o, si no hay, las oficiales), estado (aprobada / regularizada / reprobada), asistencia del ciclo (P, R, A, justificadas), exámenes en línea y si estaba de baja. Lee el esquema `historico`, que la API no expone; FullStatus Student no la puede usar.
- **App:** Grupos → Ciclo escolar → «Ciclos anteriores» → **«Ver calificaciones»** abre una ventana de solo lectura: grupo, resumen (aprobados, reprobados, bajas), buscador y una tarjeta por alumno (`abrirCicloVista`, `pintarCicloVista`; estilos `.cv-*`).
- **Probado:** la función en una transacción revertida con una copia del ciclo actual (sin sesión de administrador responde «No autorizado»; 7 grupos; 7A con sus 31 alumnos, etapas y exámenes) y la ventana en Windows (1366 px) y en el APK (390 px), con buscador; sin errores.

### 2026-12-21 01:00 (México) — Cierre del cuatrimestre: todos aprobados (solo datos)
- A pedido del profesor («Todos aprobaron… con eso damos por concluido el cuatrimestre») se publicaron 25 calificaciones de etapa con la mínima aprobatoria en la etapa siguiente a lo que ya tenía cada alumno, en `calificaciones_etapa` y como captura a mano en `admin_sync`:
  - 4C Ética U3: remedial capturado de 7 publicado (Ortiz Torres, Gutiérrez Jiménez, Luna Machorro, González Dávila); remedial capturado de 5 publicado y Ext 1 = 7 (Díaz García, López Cruz, Villamil Rojas, Rojas Rodríguez, Rojas Rojas, Vásquez Castillo, Apolinar Maldonado). 4C U1: Ortiz Torres Ext 1 = 7.
  - 10A y 10B Inglés IX U2 (mínimo 8): Cadenas Iniesta, Sandoval Mendoza y Ramos Chávez, Ext 1 = 8.
  - 1C Inglés I U2: De la Cruz Nolasco y Tapia Basilio, remedial = 7. 7B Inglés VI U1: Ortiz Ortiz Chistoper, remedial = 7.
- Resultado: 0 reprobados en 10A, 10B, 1C, 4C, 7A y 7B (sin contar la cuenta de prueba «HELLO» de 7A).

### 2026-12-21 00:55 (México) — Cierre de extraordinarios de Inglés VI (solo datos)
- A pedido del profesor: se dieron de baja (`alumnos.activo = false`) Galindo Barrales Josué, García Hernández Pedro Ignacio y Sánchez Norato José Ángel (7A), los 3 que quedaban para el Ext 3; ya no entran a Student ni se les marca «No presentó».
- Ext 2 de la U2 aprobado con **7**: Amador Luna Damián (7A, el examen en línea daba 6.5) y Pérez Ramos Iván Oswaldo (7B), en `calificaciones_etapa` y en la sincronización (`admin_sync`, como captura a mano para que el examen en línea no la reemplace). A Damián se le quitó la asignación del Ext 3 de la U2.
- Con eso 7A queda sin reprobados.

### 2026-12-21 00:45 (México) — Al quitar una unidad ya no se pierden sus calificaciones (Windows y APK)
- **Pedido:** «¿Cuántos reprobados tengo?» → en 7B salían los 31 reprobados en la U2. «Pero cómo, si ya todos tienen calificación».
- **Causa:** el 26/nov se quitó la «Unidad 2» de 7B y se crearon de nuevo la U2 (15 oct – 11 nov) y la U3 (12 nov – 2 dic). «Quitar unidad» deja las calificaciones guardadas con el id de la unidad quitada, así que la U2 nueva salía vacía y el 12/dic se publicó solo con asistencias (promedio 0.95).
- **Reparación de datos (21/dic):** las calificaciones de los 31 alumnos (trabajos, examen y participación) se copiaron de la U2 quitada a la U2 actual en `admin_sync` (versión nueva, llega sola a Windows y al celular; la copia vieja no se borró) y en `calificaciones_unidad` de Supabase (asistencias sin cambio). La U2 de 7B queda con promedio 8.81; solo Pérez Ramos Iván Oswaldo queda abajo de 7.
- **Para que no vuelva a pasar:** «Quitar» marca las calificaciones de la unidad con su nombre (`_quitada`) y el aviso lo dice; al crear otra unidad con el mismo nombre (y sin calificaciones todavía), `recuperarCalifQuitada` le pasa las calificaciones y etapas, y lo avisa.
- **Probado** con la copia real de 7A: quitar la U2 (31 alumnos con calificación) y volver a crearla con las mismas fechas → la U2 nueva trae las 31 calificaciones y las etapas Remedial y Ext 2; Calificaciones las muestra; sin errores.

### 2026-12-15 15:45 (México) — Remedial y extraordinarios se publican solos (Supabase, Windows y APK)
- **Pedido:** «¿Por qué no se publicaron solos?» (los Ext 1 y Ext 2 de 7A no le llegaban a los alumnos; Damián seguía con 0 en Ext 2 U3 aunque sacó 40/40).
- **Por qué:** las calificaciones de etapa (Remedial, Ext 1–3) solo se publicaban con el botón «Publicar …» de Calificaciones; lo único automático era el 0 de «No presentó» al cerrar el horario.
- **Ahora, en Supabase** (migración `etapas_se_publican_solas`): el disparador `trg_etapa_al_guardar_resultado` publica la calificación en `calificaciones_etapa` en cuanto se guarda el resultado del examen (aciertos/total × 10, un decimal; se publica con tope 8). Las etapas anteriores que se saltó, si tenían examen en línea con preguntas, quedan en 0 (no presentó). No publica si el alumno ya había aprobado la unidad o una etapa anterior (`_aprobo_antes_de_etapa`), si es una versión que no le tocaba, si el grupo ya se cerró, ni encima de lo que el profesor publicó después del examen o de una fila protegida. Se publicaron de una vez los exámenes ya presentados (Damián: Ext 2 U3 = 8, Ext 2 U2 = 6.5).
- **Cierre automático:** `cerrar_examenes_no_presentados` ya no pone «No presentó» en un examen **sin preguntas** (no se podía presentar; pasó hoy con el Ext 3 de Inglés VI U2/U3), ni a quien se le reactivó el examen después del cierre, ni al grupo de prueba.
- **`publicar_etapas`:** una celda vacía ya no quita una calificación que salió de un examen en línea (protege también a equipos que aún no se actualizan).
- **Segunda parte (aplicada el 21/dic/2026, migración `etapas_limpieza_ext3_y_resultado_borrado`):** si se borra el resultado de un remedial o extraordinario para que el alumno lo vuelva a presentar, su calificación de etapa vuelve a quedar pendiente (disparador `trg_etapa_al_borrar_resultado`). Se quitaron los 7 «No presentó» (0) que el cierre automático había puesto el 15/dic en el Ext 3 de Inglés VI U2/U3, que no tenía preguntas: esos alumnos quedan pendientes para el siguiente cuatrimestre.
- **En la app (Windows y APK):** lo que escribes a mano en Remedial/Extraordinarios se publica solo a los 5 s (solo los alumnos cuya celda cambió; `programarEtapaAuto` / `publicarEtapaAuto`). El botón pasa a «Publicar toda la lista otra vez» y ya no manda celdas vacías (`armarPayloadEtapa` solo incluye celdas con calificación).
- **Probado:** migración en transacción revertida con los datos reales (cambios esperados; alta y baja de un resultado de prueba; celda vacía no borra; el cierre ya no da 0 en exámenes sin preguntas) y la app con la copia real de 7A U3 Ext 2 (escribir 7.5 → se publica solo ese alumno; el botón manda solo celdas con valor). Sin errores.

### 2026-12-15 14:15 (México) — Los alumnos ya no se pierden: se agregan y se habilitan solos
- **Pedido:** «Es que no quiero hacer yo la búsqueda, esas no tendrían ni siquiera que pasar».
- **Qué cambió:** la revisión ya no solo avisa: agrega sola a la lista a los alumnos activos inscritos en tu grupo en Supabase y habilita el registro de quien tiene examen por presentar; Supabase también habilita el registro al asignar cualquier examen. Solo se avisa lo que necesita tu decisión (alumno inactivo con exámenes, alumno con examen que no es de ningún grupo tuyo). Quitar a un alumno de la lista se respeta.
- **Probado** con la lista real de 7A sin Damián: sin tocar nada, a los 7 s Damián ya estaba en la lista y se habilitó el registro del alumno con examen pendiente; al quitar a un alumno a mano, la siguiente revisión no lo regresó.

### 2026-12-15 14:00 (México) — Buscar alumno y revisión automática de alumnos (Windows y APK)
- **Pedido:** «Prevé ese tipo de problemas, ya que no quiero que vuelva a pasar que no encuentro a un alumno».
- **Qué se agregó:** «Buscar alumno» en el encabezado (Ctrl+K), revisión automática de tus listas contra Supabase con aviso en el encabezado y tarjeta en Grupos, y en «En vivo» el estado de la cuenta con «Habilitar registro» y el aviso de horario cerrado al borrar un resultado. Ver «Buscar alumno y revisión de alumnos».
- **Revisión con los datos reales de hoy:** todas tus listas coinciden con Supabase (los nombres escritos en otro orden, como «CRISTIAN RAMIREZ HERNANDEZ», ya se relacionan bien); solo en **10A** hay 12 alumnos de tu lista que no existen en Supabase (no ven su asistencia ni pueden presentar exámenes).
- **Probado:** RPC en una transacción revertida con los datos reales (7A sin Damián lo detecta; buscar «damian luna», «24324002» y «barrien edu» lo encuentran; un alumno con examen pendiente y sin registro aparece). En la app (Windows a 1366 px y el APK a 390 px, con la lista real de 7A sin Damián): el aviso del encabezado, la tarjeta de Grupos, agregar, «No es de este grupo», habilitar registro, la búsqueda y «En vivo» con el botón de registro; sin errores.

### 2026-12-15 11:40 (México) — Calificaciones: el Extraordinario 2 ya aparece (7A Inglés VI U3)
- **Pedido:** «No veo el extra 2» (7A, Unidad 3, Calificaciones: la etapa llegaba solo hasta Extraordinario 1, con la columna vacía).
- **Falla 1:** `infoExamen` no quitaba «Extraordinario 1» completo del nombre del examen (dejaba «ingles vi 1»), así que el examen en línea del Extraordinario 1 nunca se relacionaba con el grupo. Ahora quita también «1 / I / uno»: Arenas (36/40 → 9), Blanco (40/40 → 10) y Daza (37/40 → 9.3) se llenan solos.
- **Falla 2:** quien no presentó una etapa (sin calificación) se quedaba atorado en ella y la siguiente etapa nunca aparecía. Ahora, si ya tiene la siguiente etapa (calificación capturada o examen en línea), la que no presentó cuenta como **«No presentó» (0)**: en su tabla aparece «NP» y «No presentó (cuenta 0; sigue en …)», y en la siguiente su calificación previa sale «No presentó (0)». Funciones `siguioEnEtapaPosterior` y `alumnosConExamenPorEtapa`; `listasEtapasCalif(r, conExamen)` (también al publicar una etapa).
- **Falla 3:** un 0 que llegó de la nube (el «No presentó» que se registra al cerrar el horario) se tomaba como captura a mano y no dejaba entrar el examen que el alumno presentó después. Ahora un examen con aciertos reemplaza ese 0 (Amador Luna Damián, Ext 2 U3: 40/40 → 10, se publica con 8).
- **Probado** con la copia real de 7A (sincronizada desde Windows) y los resultados reales de Supabase: etapas Ordinario · Remedial · Extraordinario 1 · Extraordinario 2 · Extraordinario 3; Ext 1 con Arenas, Blanco y Daza aprobados y Amador, Galindo, García y Sánchez Norato como «No presentó»; Ext 2 con Amador aprobado y los otros tres reprobados (pasan al Ext 3, que ya tienen asignado). Sin errores; la sincronización entre equipos y el encabezado siguen pasando sus pruebas.

### 2026-12-15 10:10 (México) — Exámenes de 50 minutos (Supabase)
- Cambio global: `duracion_examen()` regresa **50 minutos** (antes 60; migración `duracion_examen_50_minutos`). De ahí lo toman el límite de cada intento, el cierre automático, «En vivo» y la app del alumno (que pide al servidor el tiempo restante). El margen de red sigue igual (120 s tras el tiempo, 30 s tras el cierre del horario). Donde este README dice «60 minutos» del examen, ahora son 50.
- **«No presentó» automático (15/dic/2026):** ya no vuelve a marcar a un alumno al que se le borró el resultado después de que cerró el horario; solo cuando cierre un horario nuevo posterior al borrado (migración `no_presento_respeta_resultado_borrado`). Caso: Amador Luna Damián, Inglés VI U3 Extraordinario 2.

### 2026-12-14 23:30 (México) — Encabezado único y pestañas con lo diario primero (Windows y APK)
- **Pedido:** «Vuélvete experto en experiencia de usuario… mejora la vista de FullStatus de Windows, ya tiene demasiadas funciones que podrían ser simplificadas». Se revisaron las 6 pestañas y se propusieron 4 cambios; el profesor eligió **encabezado único** y **lo diario primero** (lo demás —juntar Resultados con Exámenes, pestañas más limpias, textos cortos en Windows— queda sin aplicar).
- **Qué cambió:** un solo selector de grupo arriba (antes había 4, uno por pestaña); escuela debajo del logo; estado del Excel, del celular y de «☁ Alumnos» como botones en el encabezado; sin los 3 botones «Guardar en Google Drive», sin la tarjeta de sincronización y sin el botón flotante; pestañas en orden Pasar lista · Historial · Calificaciones · Resultados · Exámenes · Grupos. Ninguna función se quitó. Ver «Encabezado único».
- **Probado** (Chrome en modo Windows a 1366 px y el `www` del APK a 390 px): el encabezado cabe en un renglón con el nombre completo de la escuela; cambiar de grupo arriba cambia Calificaciones, Historial y Pasar lista y no marca cambios pendientes; el selector se oculta en Resultados y Exámenes; el botón Excel lanza la subida a Drive; «☁ Alumnos» queda en el encabezado; la sincronización entre equipos sigue pasando todas sus pruebas usando los botones nuevos; sin errores.

### 2026-12-14 12:30 (México) — Sincronización entre Windows y el APK de Admin
- **Pedido:** «¿Y para que se vea todo?» (en el APK no aparecían los grupos). Decisión del profesor: sincronizar en **ambos sentidos** (lo que se haga en el celular regresa a Windows y de ahí al Excel).
- **Supabase** (migraciones `admin_sync_entre_equipos` y `admin_sync_borrar_todo_al_cerrar_ciclo`): tabla `admin_sync` y RPC `admin_sync_leer`, `admin_sync_guardar`, `admin_sync_borrar_todo`.
- **App:** sección «SINCRONIZACIÓN ENTRE EQUIPOS» en `app.js`, tarjeta en Grupos, aviso en las pestañas sin grupos del celular, hojas extra para el Excel en Windows, el cierre de ciclo borra también los grupos compartidos, y en el APK se ocultan los botones de Drive. `supabase-asistencias.js` avisa al iniciar sesión (`fullstatus-sesion-iniciada`) para traer los grupos en ese momento. Ver la sección «Sincronización entre equipos».
- **Probado:** RPC contra la base real en una transacción revertida (sin sesión se niega, alta, conflicto, actualización, borrado, lectura desde una versión). En la app, un Windows y un celular (el `www` real del APK) contra un Supabase simulado: Windows sube sus grupos al abrir; el celular los recibe con asistencias y calificaciones; el celular pasa lista y Windows lo recibe y lo marca para el Excel; cambios a la vez en los dos (justificante en Windows sin red + alumno nuevo en el celular) se combinan en ambos; borrar el 10B en Windows lo quita del celular; un celular sin datos locales los vuelve a traer sin borrar nada en la nube; equipos sin cambios no vuelven a subir nada. El cierre de ciclo sigue funcionando.

### 2026-12-14 12:00 (México) — APK de Admin con vista de celular (Windows sin cambios)
- **Pedido:** «La APK de admin está horrible, yo quería que la adaptaras a vista de celular».
- **Causa:** el APK le ponía a la página un `meta viewport` de 1100 px y Android la encogía para que cupiera: todo se veía diminuto y había que hacer zoom.
- **Cambio:** `index.html` (meta viewport `width=device-width`, clase `vista-celular` fuera de Electron, íconos y nombres cortos de las pestañas), `styles.css` (bloque «VISTA DE CELULAR»), `app.js` (tarjetas en Resultados, «☁ Alumnos» en el encabezado, «ver más» en textos largos, subir al inicio al cambiar de pestaña) y `supabase-examenes.js` (tarjetas en «En vivo»). En el repo del APK: `preparar-www.cjs` ya no fuerza el ancho de 1100 px y Capacitor deja libres las barras del sistema (`adjustMarginsForEdgeToEdge: auto`). Ver la sección «Vista de celular (APK de Admin)».
- **Probado** en Chrome simulando un teléfono de 390 px: las 6 pestañas, Ajustes, En vivo con su confirmación, Subir examen, Resultados, «ver más», cambio de pestaña y que la barra de abajo no tape el contenido; sin errores. En escritorio (1300 px) las capturas antes/después son iguales salvo las horas.

### 2026-12-14 11:25 (México) — Exámenes: expulsar, borrar resultado, quitar/dar acceso, «No presentó», examen vacío y siguiente extraordinario automático (Windows + APK)
- **Pedido:** «Los cambios y configuraciones yo los quiero realizar desde la app, no tener que abrir a cada rato a Claude para pedir ayuda». Lo que faltaba en la app: crear un examen vacío, que el siguiente extraordinario se cree y se asigne solo, marcar 0 / No presentó, expulsar / borrar resultado / quitar acceso y borrar un resultado viejo.
- **App** (`supabase-examenes.js`, `styles.css`): columna «Acciones» en «En vivo» y botón «Crear examen vacío» en «Subir examen» (ver la sección «Exámenes»). Se corrigió el aviso de subida que decía que un examen nuevo se crea desactivado (se crea activo).
- **Supabase** (migración `acciones_examen_y_siguiente_extraordinario`): RPC `expulsar_de_examen`, `marcar_no_presento`, `quitar_acceso_examen`, `devolver_acceso_examen` (solo administradores); internas `_resultado_cero`, `_siguiente_extraordinario` (disparador `trg_siguiente_extraordinario` en `resultados`) y `_marcar_no_presentados` (cron cada 5 min); `examen_en_vivo` ahora devuelve `resultado_id` y distingue «No presentó» registrado; `reactivar_examen` también quita la asignación automática al siguiente extraordinario si ahí no ha entrado. Configuración nueva `no_presento_desde`.
- **Probado:** contra la base real dentro de una transacción revertida, con los Extraordinarios 2 de Inglés VI de hoy (U1, U2, U3): reprobar el Ext 2 U3 creó y asignó el Ext 3 U3; aprobarlo no; expulsar cerró el intento con 0 y lo pasó al Ext 3; expulsar dos veces y expulsar a quien no ha entrado se niegan con mensaje; quitar y devolver acceso; «No presentó» y borrar ese resultado (se le quitó también el Ext 3); el «No presentó» automático marcó a los 5 asignados al cerrar el horario y una segunda vuelta no repitió; no tocó exámenes viejos. Al final la base quedó igual. En la app (navegador simulado): botones por estado, confirmaciones, error del servidor dentro de la caja, la caja se conserva con la actualización automática y «Crear examen vacío».

### 2026-12-12 14:55 (México) — Ciclo escolar: botón «Cerrar ciclo escolar» (Windows + APK) y arreglo del cuadro de texto
- **Pedido:** «Ya casi termina el ciclo escolar, ¿cómo renuevo todo el sistema para el nuevo ciclo?». Decisión del profesor: construir el botón ya (no hace nada hasta apretarlo) y que los alumnos solo vean el ciclo nuevo (lo anterior queda en el historial, solo para él).
- **Supabase** (migraciones `ciclo_escolar_historial_y_cierre` y `ciclo_escolar_publicar_respeta_ciclo_cerrado`): esquema `historico` (`ciclos`, `filas` jsonb, `grupos_cerrados`, `respaldos_equipo`; RLS y sin permisos para `anon`/`authenticated`), funciones `ciclo_resumen`, `ciclo_pendientes`, `cerrar_ciclo`, `ultimo_ciclo_cerrado` (pública), `ciclos_cerrados`, `respaldar_equipo`, `descargar_ciclo` y el disparador `trg_asignacion_activa_alumno`. `publicar_asistencias`, `publicar_calificaciones` y `publicar_etapas` ignoran grupos de ciclos cerrados y reactivan al alumno inactivo que aparece en un grupo nuevo; mientras no se cierre ningún ciclo se comportan igual que antes.
- **App:** tarjeta «Ciclo escolar» en Grupos (revisión, qué se guarda y qué se limpia, nombre sugerido según las asistencias, Excel nuevo opcional, confirmación escribiendo CERRAR), aviso al recargar, aviso y limpieza en otros equipos, «Cambiar Excel» de la escuela con aviso si es el del ciclo cerrado, «Ciclos anteriores» y «Guardar copia en Drive». Ver la sección «Ciclo escolar».
- **Arreglo:** `pedirTexto` usaba una variable `opciones` que no recibía (desde el 3/dic tronaba con ReferenceError): **justificar una falta** y **Renombrar** escuela no hacían nada. Ya funcionan.
- **Probado:** cierre completo contra la base real dentro de una transacción revertida (se negó sin forzar por el Extraordinario 1 de la Unidad 2 de Inglés VI abierto; forzado guardó 2,713 asistencias, 372 calificaciones, 156 resultados, 160 intentos, 685 preguntas y 12 tablas de respaldo; quedaron activos solo los 2 alumnos del grupo de prueba 12F; después, el grupo viejo 10A fue rechazado, un grupo nuevo 8A guardó solo las marcas de 2027 y reactivó a Álvaro con grupo 8A, y asignar un examen reactivó a Cadenas). Al final la base quedó igual que antes. En la app (navegador simulado): cierre, limpieza, copia local del Excel borrada, aviso tras recargar, «Cambiar Excel», ciclos anteriores, limpieza de otro equipo (se queda el grupo creado después del cierre), arreglos de 7A/10A/10B desactivados tras un cierre y justificar una falta.

### 2026-12-10 00:25 (México) — Remedial: entra a la lista quien ya presentó el remedial aunque no tenga ordinario capturado

- `listasEtapasCalif`: antes solo entraba a la lista de Remedial quien tenía examen ordinario capturado (o total oficial ●). Rojas Durán (10A, Inglés IX U2) presentó el remedial (39/40) pero su celda de examen ordinario está vacía y no aparecía; lo mismo Sandoval Mendoza. Ahora también entra quien ya tiene calificación de Remedial.
- `renderCalificaciones`: para los reprobados SIN ordinario capturado se trae su resultado del Remedial en línea (`aplicarExamenesAuto(g, unidad, "remedial", sinOrdinario)`); a quien no presentó nada no se le agrega, así no se llena la lista con unidades que no se han capturado.
- Las calificaciones de etapa traídas de Supabase (`obtener_etapas_publicadas`) se guardan con un decimal.
- Probado en Chrome con la app completa: Rojas (sin ordinario, remedial publicado 9.75) aparece; un alumno sin ordinario ni remedial no.

### 2026-12-09 22:25 (México) — Calificaciones con un decimal y PDF «para capturar» (Windows + APK)

- **Un decimal** en la tabla de Calificaciones, Remedial/Extraordinarios, PDF y «Copiar para pegar en Excel» (`redondear1`, `fmt1`, `fmtValor1`). `aplicarExamenesAuto` guarda el examen automático con un decimal (antes dos); los valores automáticos ya guardados se actualizan solos al abrir la unidad (cambio de centésimas en el total).
- **Dos botones de PDF:** «PDF desglosado» (el de siempre, con un decimal) y «PDF para capturar» (`htmlReporteCaptura`: nombres y total redondeado con `califParaCapturar`). Regla indicada por el profesor: menos de 7 hacia abajo; a partir de 7, .5 sube. Se aplica sobre el total ya mostrado con un decimal (lo que se ve en la tabla), así 7.45 se muestra 7.5 y se captura 8.
- **Supuesto (sin respuesta del profesor):** a un alumno reprobado se le escribe su número redondeado con la misma regla, en rojo; quien excede faltas lleva además la leyenda «Reprobado por faltas».
- **Impresión en cualquier plataforma** (`imprimirReporte`): Electron (guardar como), APK de Admin (complemento `Impresion`) o cuadro de impresión.
- Probado en Chrome con la app completa: totales 8.7 / 6.2 / 7.7 / 6.9 / 10.0 y su captura 9 / 6 / 8 / 6 / 10; vista de ambos PDF revisada.

### 2026-12-09 22:15 (México) — Supabase: un examen presentado se sigue viendo aunque se desactive

- `_mis_examenes_impl` (lista de exámenes de FullStatus Student) solo mostraba exámenes **activos**: al desactivar un examen, los alumnos que ya lo habían presentado dejaban de ver su botón y su calificación (caso Carreón Machorro, Remedial U3 de Inglés VI, 39/40). Ahora un examen con resultado del alumno siempre aparece como presentado; uno desactivado y sin presentar sigue oculto. Con varias versiones, gana la asignada y, entre las presentadas, la más reciente. Se recuperaron 101 resultados de Inglés VI que estaban ocultos (Unidad 2, Unidad 3 A/B y Remediales). Verificado: las 156 listas de alumnos activos se generan sin error y ningún resultado queda sin mostrar.

### 2026-12-09 22:30 (México) — Admin: vista En vivo, cambio de versión, alumnos fuera de la lista y etapas publicadas (Windows + APK)

- **Regla nueva:** toda mejora de Admin va en Windows y en el APK de Admin. Se creó la compilación del APK en `ManuelBuapmx/FullStatus-Admin-Android` a partir de este mismo código (ver «Plataformas y arquitectura»).
- **En vivo** (`supabase-examenes.js`: `abrirEnVivo`, `cargarEnVivo`, `pintarContenidoVivo`, `vistaEnVivo`; estilos `.viv-*` en `styles.css`): lista en vivo por examen con estado, avance, calificación y salidas de la app. Se refresca cada 10 s solo mientras está abierta (se detiene al salir de la vista o de la sub-pestaña).
- **Cambio de versión** (`abrirAsignacion` carga aciertos de las otras versiones en `a.resOtra`; `guardarAsignacion` pide confirmación y llama `borrar_resultados_otras_versiones`): el resultado anterior se borra y solo cuenta el último.
- **Captura automática** (`aplicarExamenesAuto`, `app.js`): con varias versiones cuenta la ASIGNADA y, si no hay asignación que decida, la MÁS RECIENTE (antes, el mejor puntaje; ver entrada del 2026-12-03 16:45). Se revisaron los datos reales: todos los alumnos con dos resultados tienen una versión asignada, así que ninguna calificación capturada cambia.
- **Alumno fuera de la lista** (`window.FullStatusRoster.gruposDeMateria/agregar` en `app.js`; `fueraDeListaUno`, `alumnosFueraDeLista`, `vistaAltaRoster` en `supabase-examenes.js`).
- **Remedial/Extraordinarios ya publicados** (`aplicarOficialesAutomatico`): además de los oficiales, trae `obtener_etapas_publicadas` (los 0 automáticos de quien no presentó y lo capturado directo en Supabase) y llena solo celdas vacías, marcadas como automáticas (`autoEtapa`) para que un resultado en línea pueda actualizarlas. Antes, publicar la lista con esas celdas vacías las borraba.
- **Supabase (migración `admin_vista_en_vivo_versiones_y_etapas_publicadas`):** `examen_en_vivo`, `borrar_resultados_otras_versiones`, `obtener_etapas_publicadas`; las tres exigen administrador y solo las puede ejecutar el rol `authenticated`.
- **Probado** en Chrome (Playwright) con datos simulados: vista En vivo (filtros, orden, minutos restantes, salidas), confirmación y borrado al cambiar de versión, aviso y alta en la lista; y en la app completa: `FullStatusRoster` y llenado de etapas publicadas (7.25 y 0) con `autoEtapa`. Las funciones de Supabase se probaron contra los exámenes reales del 9/dic (Inglés IX U2 Remedial A y B).

### 2026-12-09 21:45 (México) — Supabase: el examen cierra puntual a la hora de su horario

- Si el horario del examen (o de la asignación del alumno) cierra antes de que se cumplan sus 60 minutos, el examen termina a esa hora y se califica lo que alcanzó a contestar. La app del alumno ya toma el tiempo restante del servidor, así que su reloj marca el tiempo real. Funciones nuevas `_cierre_ventana`, `_limite_intento`, `_limite_con_gracia` (30 s de red tras el cierre del horario; 120 s tras los 60 min) usadas por `iniciar_intento`, `obtener_preguntas`, `guardar_progreso`, `calificar_examen`, `_cerrar_agotado` y la tarea `_cerrar_intentos_vencidos` (cada minuto). Sin cambios en FullStatus.

### 2026-12-09 19:55 (México) — 10A: SANDOVAL MENDOZA JESUS se agrega a la lista una sola vez

- `ALTAS_ROSTER` / `agregarAltasRoster` (`app.js`): agrega al final de los grupos 10A a un alumno que ya existía en Supabase pero faltaba en la lista local. Queda registrado en `estado.altasHechas`: si se borra a mano, no reaparece. En Supabase su fila de Unidad 2 de Inglés IX quedó `protegido` (en ceros) hasta que se capturen sus calificaciones reales.

### 2026-12-09 15:10 (México) — Búsqueda de alumnos por palabras en cualquier orden

- Al asignar un examen y en Resultados, «brandon bravo» no encontraba a «PEREZ BRAVO BRANDON URIEL»: se buscaba el texto completo en el mismo orden. Ahora basta con que estén todas las palabras, en cualquier orden y sin acentos (`vistaAsignacion` en `supabase-examenes.js`, `resultadosFiltrados` en `app.js`).

### 2026-12-09 14:28 (México) — Supabase: remediales y extraordinarios solo para alumnos asignados

- `_motivo_no_disponible`: un remedial o extraordinario sin asignación del alumno ya no está disponible (antes bastaba con tener la unidad reprobada, y alumnos que no estaban en el salón pudieron presentarlo). Para aplicarlo hay que asignar en «Ajustes» a los alumnos presentes.

### 2026-12-07 12:35 (México) — La lista de Remedial se llena sola con el examen en línea

- **Falla:** los alumnos contestaron el remedial en la app, pero la lista de «Remedial» en Calificaciones seguía vacía. `aplicarExamenesAuto` tenía un filtro `if(inf.rango !== 1) return;` («solo ordinario por ahora»): únicamente rellenaba la columna Exámen del ordinario.
- **Corrección (`app.js`):** `aplicarExamenesAuto(g, unidad, etapaId, permitidos)` acepta la etapa. Al abrir Remedial, Extraordinario 1, 2 o 3, la lista se rellena con el examen en línea de esa misma etapa, en escala 0-10 (el tope de 8 se sigue aplicando al publicar). Respeta la versión asignada a cada alumno y solo toca a los alumnos de esa lista.
- **Lo capturado a mano manda:** se guarda aparte en `datos.autoEtapa` lo que puso la app, así que si escribes encima, tu valor no se pisa. Un aviso dice cuántas se trajeron y cuántas se respetaron.
- **Probado** con jsdom y los datos reales del remedial de 7A: 39/40 → 9.75 (Aprobado), 12/40 → 3 (Reprobado), quien no presentó queda vacío; con un 7.5 escrito a mano, ese valor se conserva y el aviso lo reporta.

### 2026-12-06 21:55 (México) — La ventana ya se puede mover, y botones de media pantalla

- **Falla de fondo:** la ventana **no se podía arrastrar en absoluto**. `index.html` activaba la clase `is-electron` preguntando si el user agent decía «Electron», pero `electron-main.cjs` lo cambia por uno de Chrome puro para que funcione el acceso con Google. Sin esa clase, el encabezado no llevaba `-webkit-app-region:drag` (y tampoco su altura compacta ni el espacio para los botones de la ventana).
- **Corrección:** `preload.cjs` expone `window.fullstatusEscritorio` y `index.html` se guía por eso, no por el user agent.
- **Media pantalla:** dos botones nuevos en el encabezado (◧ ◨) acomodan la ventana en la mitad izquierda o derecha del monitor donde esté, respetando la barra de tareas; doble clic en el encabezado maximiza y restaura (`fullstatus:ventana` en `electron-main.cjs`). Arrastrar a la orilla no abre la vista de pantalla dividida de Windows: con una barra de título propia el arrastre lo hace Chromium y el sistema no reconoce el gesto. `Win + ←` y `Win + →` siguen funcionando.
- **`minWidth` baja de 900 a 700 px** para que la mitad de pantalla quepa en un portátil de 1366 px de ancho.
- **Probado** con Electron de verdad (pantalla virtual 1920×1080): clase aplicada, encabezado arrastrable, y clic en los botones deja la ventana en 0,0 960×1080 y 960,0 960×1080. Maximizar y el doble clic no se pudieron comprobar aquí porque el entorno de prueba no tiene gestor de ventanas (`maximize()` nativo tampoco hace nada ahí).

### 2026-12-06 18:10 (México) — Versiones de examen: una sola versión por alumno

- **Pedido:** cuando una unidad tiene 2 o más versiones (A, B, C…), cada alumno se asigna a una sola; ve y presenta solo esa, y esa es la calificación que se captura en la tabla y en la app del alumno. Además, en FullStatus Student la «Versión B» aparecía como una materia nueva.
- **Supabase (migración `una_version_por_alumno`):** `_base_examen` ignora «Versión X» (la versión ya no crea una materia aparte en la app del alumno); nuevas `_version_examen` y `_grupo_examen`; trigger `trg_una_version_por_alumno` en `asignaciones` que rechaza una segunda versión del mismo examen; `_motivo_no_disponible` devuelve `otra_version` si el alumno intenta abrir una versión que no es la suya; `_mis_examenes_impl` muestra una sola entrada por unidad y tipo (la asignada; si no, la presentada, la que está en curso o la disponible).
- **Limpieza:** 18 alumnos de 7B tenían varias versiones de Inglés VI · Unidad 3; se dejó la versión de su calificación válida (33 asignaciones quitadas, respaldo en `asignaciones_respaldo_versiones`).
- **FullStatus:** la columna Examen usa el resultado de la versión asignada (si no hay asignación, el mejor). El panel «Elegir alumnos asignados» marca a quien ya tiene otra versión («Tiene Versión B · ya la presentó») y, al guardar, lo mueve a esta versión.

### 2026-12-06 17:50 (México) — Pestaña Exámenes rediseñada + ver y editar preguntas

- **Pedido:** mejorar la organización y el diseño de la pestaña Exámenes y poder ver y editar las preguntas de cada examen.
- **Organización (`supabase-examenes.js`, `styles.css`):** sub-pestañas «Mis exámenes» (primera) y «Subir examen» como selector; la app recuerda la última. «Mis exámenes» agrupa por materia (INGLÉS I, INGLÉS VI…) y ordena por unidad, tipo y versión; tiene buscador, filtro por materia y filtros por estado con conteo (Abiertos, Programados, Cerrados, Desactivados). Cada examen muestra estado con color, horario compacto y cuántas preguntas, asignados y resultados tiene. «Ajustes» abre los controles de antes (fechas, asignados, activar, eliminar).
- **Preguntas:** botón «Preguntas» en cada examen: lista agrupada por sección, con la respuesta correcta marcada y la lectura o el video desplegables. Se puede editar texto, opciones (2 a 6), respuesta correcta, sección y lectura/video; agregar preguntas nuevas; y desactivar/activar (no se borran). Si el examen ya tiene resultados se avisa que corregir no recalcula calificaciones guardadas.
- **Probado:** en Chrome con datos de ejemplo (escritorio y celular): lista, filtros, ajustes, ver, editar y validaciones. No se probó contra Supabase real.

### 2026-12-03 16:45 (México) — Calificaciones: el examen automático usa el MEJOR puntaje, no el más reciente

- **Falla:** Becerra López Sarai (7B) tenía 35/40 en la Versión C y 0/40 «agotado» en la Versión B; al reconocerse ya la «Versión B», la app tomó el más reciente (0) y lo publicó, pisando 2.63 con 0.00.
- **Corrección (`app.js`, `aplicarExamenesAuto`):** entre varios ordinarios de la misma unidad se usa el mejor puntaje (a igualdad, el más reciente). Un intento anulado, agotado o en 0 ya no borra una calificación buena.

### 2026-12-03 12:50 (México) — 10B: se definen sus unidades (Unidad 1 y 2)

- **Pedido:** el 10B no tenía unidades y no se veía la tabla de Calificaciones.
- **Cambio (`app.js`, `definirUnidades10B`):** al abrir, si el grupo 10B no tiene esas unidades, se crean Unidad 1 (02/09–12/10/2026) y Unidad 2 (13/10–01/12/2026, las mismas fechas que el 10A). No toca unidades ya definidas ni las que se empalman. Con esto las calificaciones de Unidad 1 (ordinario y remedial) y las faltas se muestran.

### 2026-12-03 12:35 (México) — Grupo sin unidades: la recuperación desde la nube se reintenta

- **Falla:** el 10B se quedó sin unidades en la app («Este grupo no tiene unidades»). La recuperación automática desde la nube se intentaba una sola vez por sesión, aunque en ese momento la nube estuviera vacía; si los datos llegaban después, no se reponían hasta reiniciar.
- **Corrección (`app.js`, `aplicarOficialesAutomatico`):** solo se marca como intentado si la nube devolvió unidades; si no, se reintenta en cada ciclo (5 min).

### 2026-12-03 12:20 (México) — Drive: ya no pregunta, FUSIONA los cambios de Drive con los de este equipo

- **Pedido:** el aviso de «Excel modificado en Drive» seguía apareciendo mientras se pasaba lista; había que prevenirlo, no solo advertirlo.
- **Cambio (`app.js`, `fusionarDriveEnLocal`):** si la versión de Drive cambió desde la última lectura, la app baja la versión nueva, agrega al estado local las marcas de asistencia (y fechas sin marcas) que existan en Drive y falten aquí —alumnos relacionados por nombre—, y luego sube todo. Si hay choque en la misma celda, manda lo de este equipo. No se pierde nada de ninguno de los dos lados y no se pregunta nada.
- **Respaldo:** si la fusión falla (sin red, archivo ilegible), se usa el aviso seguro de antes (Cancelar enfocado, Enter no reemplaza, no insiste).
- **Probado:** prueba de la lógica de fusión con datos de ejemplo (local gana, Drive rellena lo faltante). No se probó contra el Excel real.

### 2026-12-03 12:05 (México) — Aviso de «Excel modificado en Drive»: ahora es seguro por defecto

- **Falla vista:** al pasar lista salió el aviso «El Excel institucional en Drive fue modificado…» con **Aceptar** enfocado y Enter confirmando: una tecla de más reemplazaba el Excel de Drive. Además se repetía en cada sincronización automática. (Revisiones de Drive: las dos últimas, 10:08 y 10:09 a.m., fueron de la misma cuenta, no de otra persona.)
- **Cambio (`app.js`):** `confirmar` acepta opciones (`seguro`, `textoCancelar`, `textoAceptar`). En este aviso el botón enfocado es «Cancelar (recomendado)», Enter nunca reemplaza y el botón riesgoso se llama «Reemplazar de todos modos». El aviso dice quién y cuándo modificó el archivo (Drive `lastModifyingUser`/`modifiedTime`). Tras cancelar, no se vuelve a preguntar por esa versión en la sesión: solo un aviso corto para cargar la versión nueva.
- **Pendiente:** fusionar automáticamente los cambios de Drive con los locales en vez de pedir elegir.

### 2026-12-03 11:20 (México) — Calificaciones: el examen «Versión B» ya llena la columna Exámen

- **Falla:** el resultado de un examen cuya materia se llama «INGLÉS VI · Unidad 3 · Versión B» (ej. SANCHEZ GUTIERREZ EDUARDO, 39/40) no llegaba a la columna Exámen de Calificaciones: `infoExamen` dejaba «version b» dentro del nombre base y no coincidía con la materia del grupo («INGLÉS VI»).
- **Corrección:** `infoExamen` (`app.js`) ahora quita «Versión A–F» del nombre base. Si un alumno tiene varios ordinarios de la misma unidad se usa el más reciente (como antes).

### 2026-12-03 — 7A: el usuario HELLO aparece en las listas como un alumno normal

- **Pedido:** que el usuario HELLO (matrícula 12345, grupo 7A) aparezca en las listas igual que un alumno normal.
- **Cambio:** `app.js` (`corregirNombres7A`) agrega "HELLO" al roster local del grupo 7A una sola vez si no está. Así sale en Pasar lista, Calificaciones, Excel y Publicar.
- **Pendiente:** sus 3 calificaciones en Supabase tienen origen `prueba-hello`; al publicar desde el grupo 7A se reemplazan por el origen normal.

### 2026-11-28 17:40 — Exámenes: mensaje de confirmación junto a los botones de cada examen

- **Pedido:** al pulsar "Guardar fechas" (o "Guardar asignaciones") no se veía ningún mensaje y no quedaba claro si se había guardado.
- **Causa:** el mensaje existía, pero se dibujaba hasta arriba de la pestaña Exámenes; con la lista de exámenes larga y la pantalla desplazada hacia abajo no se veía.
- **Ahora (`supabase-examenes.js`):** el resultado también aparece junto a los botones del examen que se guardó ("✓ Fechas de «…» guardadas." en verde, o el error en rojo, incluida la validación de cierre anterior a la apertura) y desaparece solo a los 8 segundos. Aplica a Guardar fechas, Quitar fechas, Desactivar/Activar y Guardar asignaciones. El mensaje general de arriba se conserva. Estado nuevo: `est.admAviso`. No cambia datos ni claves.
- **Probado** con jsdom (guardar bien, y la base sin aplicar el cambio). No se probó en Electron.

### 2026-11-28 17:30 — Fix: "Solo alumnos asignados" y las fechas se borraban al hacer clic

- **Falla:** en "Administrar exámenes", si se marcaba "Solo alumnos asignados" (o se escribía una fecha) y se hacía clic en otra cosa —abrir la lista de alumnos, filtrar por grupo, marcar alumnos—, la casilla y las fechas volvían a su valor guardado. Cada clic repinta toda la pestaña y los campos se redibujaban con el valor de la base, sin recordar lo que aún no se había guardado.
- **Corrección (`supabase-examenes.js`):** lo que se cambia y todavía no se guarda se conserva en `est.admBorrador` (por id de examen: `abre`, `cierra`, `solo`) y se usa al repintar. Se limpia al guardar ("Guardar fechas" o "Quitar fechas"). No cambia datos en Supabase ni claves de almacenamiento.
- **Probado** con jsdom (marcar la casilla y escribir apertura, abrir la lista de alumnos, filtrar, marcar y guardar: los valores se mantienen y se guardan en un solo PATCH). No se probó en Electron.

### 2026-11-28 17:27 — Exámenes: elegir los alumnos asignados a cada examen

- **Pedido:** en "Administrar exámenes" existía la casilla "Solo alumnos asignados" pero no había forma de elegir *qué* alumnos. Las asignaciones solo se podían hacer en otro panel de administración.
- **Nuevo (`supabase-examenes.js`):** cada examen de "Administrar exámenes" tiene el botón **"Elegir alumnos asignados"**. Abre una lista con todos los alumnos activos de Supabase (tabla `alumnos`), con filtro por grupo, búsqueda por nombre o matrícula (sin distinguir acentos), "Marcar los que se ven" / "Quitar los que se ven" y contador. "Guardar asignaciones" agrega y quita solo lo que cambió en la tabla `asignaciones` (`matricula` + `materia_id`, única por pareja).
- **Detalles:** las asignaciones que ya existen se conservan tal cual (incluidas las fechas propias `abre_en`/`cierra_en` de cada alumno); los alumnos dados de baja no se listan y sus asignaciones no se tocan. La asignación solo tiene efecto si el examen tiene marcado "Solo alumnos asignados" y se pulsó "Guardar fechas"; la pantalla lo avisa. No se editan las fechas por alumno desde aquí (pendiente).
- **Base de datos:** sin cambios. Las políticas RLS de `asignaciones` y `alumnos` ya permiten leer, insertar y borrar a la cuenta de administrador.
- **Probado** con jsdom y una base simulada (abrir, filtrar por grupo, buscar con acentos, marcar, quitar y guardar: 1 borrado y 2 altas). **No se probó contra Supabase real ni en Electron.**

### 2026-11-26 22:55 — Historial: remedial por faltas según el número de unidades

- **Pedido:** en la pestaña Historial, marcar a los alumnos que van a remedial por faltas: grupo con **4 unidades** → **3 faltas o más**; con **3 unidades** → **4 o más**; con **2 unidades** → **5 o más**.
- **`app.js`:** `REMEDIAL_FALTAS_POR_UNIDADES`, `umbralRemedialFaltas(g)` y `faltasTotalesAlumno(g, estId)`. El número de unidades es el de "Unidades y periodos" del grupo (`unidadesDelGrupo`). Las faltas se cuentan en **todo el registro** del grupo (aunque haya filtro de unidad o fechas): injustificadas + 1 por cada 3 retardos; las justificadas ("J") no suman. Si el grupo no tiene 2, 3 o 4 unidades definidas no se marca a nadie y se muestra un aviso.
- **En pantalla:** la fila del alumno se resalta con la etiqueta "Remedial" (con el detalle en el tooltip del nombre), el resumen muestra cuántos alumnos van a remedial por faltas y debajo de la leyenda se explica la regla. La columna "Faltas" sigue mostrando las faltas de las fechas visibles; la marca usa siempre el total.
- **No cambia:** datos, claves de almacenamiento, Excel institucional, "Copiar para pegar en Excel" ni la publicación a Supabase. Es independiente del selector "Máx. de faltas permitidas" de Calificaciones (que cuenta por unidad y reprueba la unidad).
- **Probado** con jsdom sobre el `index.html` real (grupos de 4, 3, 2 y 1 unidades; faltas justificadas y retardos). No se probó en Electron.

### 2026-11-26 (noche) — Remedial/Extraordinarios con tope de 8: se continúa el trabajo del otro chat

- **Estado encontrado:** en Supabase ya estaban aplicadas las migraciones `calificaciones_etapa_y_sin_duplicados`, `etapas_publicar_elegibilidad_y_mis_calificaciones` y `mis_materias_solo_las_propias`: tabla `calificaciones_etapa` (calificación publicada con tope = `config.tope_regularizacion`, 8; calificación capturada aparte), `publicar_etapas` que guarda ahí (ya no crea resultados «presentado») y prepara el siguiente examen si alguien no aprueba, `mis_calificaciones` con `etapas` + estado `aprobada_en_etapa`, y el trigger `trg_calif_unidad_una_sola_fila` (0 duplicados de calificaciones; se respaldaron 175 filas en `calificaciones_unidad_respaldo_duplicados`). **No** se había tocado ninguna de las dos apps.
- **Regla:** remedial y extraordinarios tienen máximo 8, **no sustituyen** la calificación de la unidad; si aprueba en una etapa se muestra «Aprobada en Remedial/Extraordinario N» y el historial de reprobaciones sigue visible.
- **FullStatus (`app.js`):** la tabla de cada etapa avisa del máximo de 8 (constante `TOPE_REGULARIZACION`, refleja el config del servidor, que es quien lo aplica), marca «(se publica con 8)» si se capturó más y el mensaje al publicar indica el máximo aplicado.
- **Probado** con una publicación simulada como administrador dentro de una transacción revertida (10 → publica 8; 5 → reprueba y se prepara «Extraordinario 1»; la calificación de la unidad no cambia) y con `node` para la pantalla. No se probó en Electron.

### 2026-11-26 — Máximo de faltas por grupo (reprobado por faltas)

- **Pedido:** poner por grupo un máximo de faltas permitidas por unidad; quien lo exceda queda reprobado aunque su calificación sea aprobatoria.
- **`app.js`:** selector **Máx. de faltas permitidas** en Calificaciones (`califDatos[grupo]._maxFaltas`; vacío = sin límite). El conteo se reinicia en cada unidad (injustificadas + 1 por cada 3 retardos). La tabla, el PDF y «Copiar para pegar en Excel» muestran la columna Faltas y «Reprobado por faltas»; esos alumnos entran a la lista de Remedial, el máximo se publica (`max_faltas`) y se repone desde la nube con `restaurarGrupoDesdeNube`.
- Este cambio se hizo también en otra sesión (commit `2e861de`, junto con la vista previa de examen paginada con video); se conservó esa versión, que es la más completa, y se descartó la implementación duplicada de esta sesión.

### 2026-11-26 09:39 (hora de México) — Historial: columna "Faltas" por unidad seleccionada

- **Pedido:** en la pestaña Historial y exportar, mostrar el número de faltas de cada alumno en la unidad seleccionada.
- **`app.js` (`renderHistorial`):** nueva columna **Faltas** a la derecha de "Total presente". Cuenta solo las fechas que muestra la tabla, así que al elegir una unidad en el selector "Unidad" (o un rango Desde/Hasta) el número corresponde a ese periodo; con "Todas las unidades" es el total. Si hay una unidad elegida, su nombre aparece bajo el encabezado.
- **Regla de conteo:** faltas sin justificar + 1 por cada 3 retardos (`faltasEquivalentes`, la misma regla de siempre). Las faltas justificadas ("J") no cuentan como falta. Así, para cada alumno: Total presente + Faltas = días mostrados.
- No cambia el modelo de datos, el Excel institucional ni "Copiar para pegar en Excel" (la matriz exportada sigue igual).
- Verificado con `node --check app.js`; falta probarlo visualmente en Electron y Android. Después de copiar el archivo hay que ejecutar `npm run sync:www`.

### 2026-11-25 — Examen de prueba de Pedagogía (Unidad 2) y lista de materias de la pestaña Exámenes

- **Pedido:** crear un examen ficticio de 5 preguntas para la Unidad 2 de Pedagogía (materia de prueba con 2 unidades) y que se vea en FullStatus Student y se guarde una calificación real.
- **Supabase:** `materia_unidades` ← `pedagogia / PEDAGOGÍA / 2` (con esto el alumno ve «Unidad 1: aún no hay examen» y «Unidad 2»); `materias` ← «PEDAGOGÍA · Unidad 2» (id 22, activa, `solo_asignados`: solo la ve el grupo de prueba, ya que `config.grupo_prueba = 12F`, o quien se asigne); `preguntas` ← 5 preguntas de opción múltiple (teorías del aprendizaje, `seccion = 'Unidad 2'`). Nueva política `admin puede leer materia_unidades` (SELECT, solo la cuenta de administrador) y `grant select ... to authenticated`: sin ella FullStatus no podía leer esa tabla (RLS sin políticas).
- **`supabase-examenes.js` (pestaña Exámenes):** la lista de materias salía solo de `materias`, donde hoy solo hay filas de exámenes («INGLÉS VI · Unidad 2»), por eso ofrecía únicamente las materias de inglés/Ética de los grupos. Ahora `cargarMaterias` lee también `materia_unidades` y `materiasDisponibles` junta: materias dadas de alta, materias base sueltas y las que ya tienen examen por unidad (`baseDeExamen`). La lista de **Unidad** ya no es siempre 1-5: usa las unidades de la materia (`unidadesDeLaMateria`; Pedagogía = 2) y, si no está dada de alta o no hay permiso, `MAX_UNIDADES`. Al cambiar de materia, una unidad que ya no existe vuelve a «Unidad 1».
- **FullStatus Student:** sin cambios de código; todo llega por `mis_materias` / `mis_examenes` (verificado: el alumno de prueba ve Pedagogía con Unidad 1 «sin examen» y Unidad 2 «disponible»; un alumno real no ve la materia).
- **Calificación:** `calificar_examen` guarda en `resultados` (matrícula, grupo, correctas, total). En Calificaciones, 12F · Unidad 2 · Exámen se llena solo (5/5 = 10, 4/5 = 8, probado con el motor real y datos simulados).
- **Repetir la prueba:** cada alumno solo tiene un intento por examen (`intentos`); para volver a presentarlo hay que borrar su fila de `intentos` y de `resultados` de la materia 22.
- **Probado solo con `node`** (lógica de la lista y de la captura automática); no en Electron ni en el celular.

### 2026-11-20 — Versión 1.0.1 empaquetada

- Se subió la versión a 1.0.1 en `package.json` y se generó `dist\FullStatus Setup 1.0.1.exe` (`npm run dist:windows`).
- Se revirtió un intento de publicar remediales con `publicar_etapas` (borraba resultados remediales existentes). Pendiente: crear la fila «Materia · Unidad N · Remedial» en Supabase para que el botón aparezca «No disponible» en FullStatus Student.

### 2026-11-20 — Remediales y extraordinarios OFICIALES: se aplican solos desde la nube

- **Pedido:** capturar la «Acción Remedial 1» (PDF de la escuela del 20/11/2026) de 4C, Ética Profesional, Unidad 1: los 5 alumnos que reprobaron la unidad (5, 5, 5, 4 y 4) sacaron 7, 7, 7, 6 y 7 (promedio 6.80, 1 reprobado: Ortiz con 6).
- **Supabase:** tabla nueva `calificaciones_etapas_oficiales` (grupo, materia, unidad, etapa `remedial|ext1|ext2|ext3`, matrícula, total 0-10; RLS activo y sin acceso directo) y RPC `obtener_etapas_oficiales(p_grupo, p_materia)` (solo admin, mismo patrón que `obtener_calificaciones_oficiales`). Ya tiene las 5 filas del remedial de 4C Unidad 1.
- **`app.js` (`aplicarOficialesAutomatico`):** además de los totales oficiales de la unidad, pide `obtener_etapas_oficiales` y guarda cada calificación en `califDatos[grupo][unidad].etapas[etapa][alumno]` (la tabla de Remedial/Extraordinario de la pestaña Calificaciones). **Solo llena celdas vacías:** lo capturado a mano manda. Si la función no existe o falla, se omite sin afectar a los totales de la unidad. Si la unidad falta en local, se trae de la nube como antes.
- **No publica a los alumnos:** el botón «Publicar Remedial a los alumnos» sigue siendo manual.
- **Para oficializar otro remedial/extraordinario:** basta insertar filas en `calificaciones_etapas_oficiales`; la app las toma sola (al abrir, al entrar a Calificaciones, cada 5 min).
- **Probado solo con `node`** (nube simulada): llena los 5, no pisa lo capturado a mano, tolera que la función falle y funciona con la unidad faltante. No se probó en Electron.

### 2026-11-20 (6) — 05:29 UTC (19/11 11:29 p. m., hora de México) — Calificaciones: «Cómo capturas cada columna» va plegado

- **Cambio de usabilidad (`app.js`):** el cuadro con los modos de captura de Exámen, Partic. y Trabajos ocupaba media pantalla arriba de la tabla aunque casi nunca se cambia. Ahora es un `<details>` cerrado que muestra en una línea el modo vigente de cada columna (`resumenModosCalif`, p. ej. «Exámen: 0-10 · Partic.: escala (máx. automático) · Trabajos en clase: escala (máx. 13)») y se despliega con «Cambiar». Si se despliega, queda abierto al redibujar (`modosCalifAbierto`). Los selectores y sus manejadores son los mismos: no cambia ningún cálculo ni dato.

### 2026-11-20 (5) — 05:25 UTC (11:25 p. m. del 19/nov, hora de México) — Un grupo sin unidades las repone solo desde la nube

- **Falla encontrada:** el grupo 12F se quedó sin unidades en Calificaciones («Este grupo no tiene unidades») aunque sus unidades y calificaciones seguían publicadas en Supabase (`unidades` y `calificaciones_unidad`). La rutina automática solo traía las unidades de la nube a los grupos que tenían calificaciones oficiales (`continue` cuando `obtener_calificaciones_oficiales` devolvía vacío).
- **Cambio (`app.js`):** nueva `restaurarGrupoDesdeNube(g, rec)`, usada por `aplicarOficialesAutomatico` ANTES de mirar las oficiales: si el grupo no tiene ninguna unidad, llama a `recuperar_datos_grupo` (una vez por sesión por grupo, o al forzar) y repone unidades y calificaciones publicadas. Es aditiva: no agrega unidades que se empalmen ni repetidas por nombre, solo llena a alumnos sin datos capturados y deja las columnas en modo «Calificación (0-10)» (mismos puntos que ya estaban publicados). Aviso: «Se recuperaron desde la nube las unidades y calificaciones de: …».
- **Límite:** lo que se recupera son los **puntos publicados**, no las capturas originales; lo que nunca se publicó no se puede reponer.

### 2026-11-20 (5b) — Resumen de cambios del 11 al 19 de noviembre que faltaban en este historial

- **Calificaciones → lista «Etapa»** junto a la unidad: Ordinario siempre; Remedial y Extraordinario 1-3 solo si hay reprobados que la necesiten (reprobado = examen capturado y total menor al mínimo del modelo, `CALIF_MINIMA`). Cada etapa tiene su tabla de captura (0-10) y se guarda en `califDatos[grupo][unidad].etapas`. Botón **«Publicar … a los alumnos»** → RPC `publicar_etapas`: la calificación queda como examen «presentado» (correctas = calificación × 10 de 100) en la materia «Materia · Unidad N · Tipo»; a quien no aprobó se le crea (si falta) el siguiente examen sin preguntas, que el alumno ve inactivo («Aún no abre»).
- **Calificaciones → «Pegar participaciones desde Excel»:** pegar nombre + número; se asigna por nombre (exacto, orden distinto, palabras de más o de menos o error de dedo de distancia ≤ 2, solo si es único) a la columna «Partic.» de la unidad a la vista. Pide confirmar si reemplaza valores.
- **Grupos → Estudiantes:** se muestra la matrícula de cada alumno (RPC `consultar_matriculas`) y el botón **Editar** para agregarla o corregirla (RPC `guardar_matricula`, solo admin: en una edición cambia la matrícula también en asistencias, calificaciones, intentos y resultados, todo o nada). Se quitaron los avisos de «nombre parecido».
- **Resultados:** ya no tiene su propio inicio de sesión con correo y contraseña; usa la sesión de «☁ Alumnos».
- **Resultados → «En vivo: contestando ahora»:** arriba de la tabla muestra quién está presentando un examen, cuánto lleva, cuánto le queda y cuántas preguntas ha respondido. Llama a la función de Supabase `intentos_en_curso` (solo administrador) cada 5 s y el contador corre cada segundo; se detiene al salir de la pestaña. Código: `htmlVivo`, `vivoConsultar`, `vivoIniciar` en `app.js`. Si las columnas de la función no coinciden con las esperadas, se muestra la tabla tal como llega.
- **Supabase (funciones):** `_alumno_por_nombre_flexible` (empata por nombre cuando a uno de los dos le sobran o faltan palabras; solo si es único y con ≥ 3 palabras) usada por `consultar_matriculas`, `publicar_asistencias` y `publicar_calificaciones`; `_motivo_no_disponible` (un examen sin preguntas activas se ve inactivo); `_elegible_siguiente_examen` (el Remedial sale a quien reprobó la unidad aunque no haya presentado el ordinario; los Extraordinarios, a quien presentó el examen del tipo anterior y no lo aprobó); trigger que activa solo las materias nuevas (`activa = true`).
- **Regla del proyecto (dicha por el usuario el 11/nov):** el registro de estudiantes (Supabase `alumnos`) y el Excel de Drive deben ser **uno solo**; si un nombre difiere, queda el del Excel. Pendiente: dar de alta en `alumnos` a los alumnos del Excel que aún no existen (4C, 10A, 1C, 7A y algunos de 7B/10B) cuando haya sus matrículas.
- **Forma de trabajo (dicha por el usuario el 19/nov):** los cambios se suben directo a GitHub y a Supabase; no se le entregan archivos.

### 2026-11-20 (4) — Simplificación: se quitan los 3 botones de calificaciones oficiales / recuperación

- **Quitado de Calificaciones:** «Fijar “Unidad X” con las calificaciones oficiales», «Traer unidades que falten desde la nube» y «Recuperar unidades y calificaciones desde la nube» (este último también en los estados vacíos de Calificaciones y de Historial → Unidades), junto con sus funciones manuales `fijarOficialDesdeNube` y `recuperarDesdeNube`.
- **Queda un solo mecanismo:** `aplicarOficialesAutomatico` (al abrir, al entrar a Calificaciones, al volver el internet y cada 5 min). Avisa con un aviso discreto «Calificaciones oficiales aplicadas.» cuando cambia algo y, si el servidor falla, «No se pudieron aplicar las calificaciones oficiales: …» una sola vez por sesión; sin internet reintenta en silencio.
- **Consecuencia:** si el profesor escribe algo a mano en un alumno con total oficial, ese alumno queda sin oficial (`oficialQuitado`) y ya no hay botón para reponerlo; para reponerlo basta borrar el campo `oficialQuitado` de ese alumno en el estado local o volver a cargar el dato.
- La RPC `recuperar_datos_grupo` se conserva: la usa la rutina automática para traer una unidad que falte; `obtener_calificaciones_oficiales` y la tabla `calificaciones_oficiales` no cambian.

### 2026-11-20 (3) — Botón «⟳ Actualizar» dentro de la app (sin terminal)

- **Archivos:** `actualizador.js` (interfaz, cargado desde `index.html`), IPC en `electron-main.cjs` (`fullstatus:actualizar-revisar` / `-aplicar` / `recargar` / `reiniciar`) y `preload.cjs` (`window.fullstatusActualizar`). `actualizador.js` también está en `build.files` de `package.json`.
- **Cómo funciona:** al abrir (8 s) y cada 10 min hace `git fetch` (no cambia nada) y, si hay commits nuevos en `origin/main`, el botón «⟳ Actualizar» (abajo a la derecha) muestra un punto rojo. Al pulsarlo: `git pull --ff-only`; si solo cambiaron archivos de la interfaz recarga la ventana (`reloadIgnoringCache`); si cambió `electron-main.cjs`, `preload.cjs` o `package.json`/`package-lock.json` reinicia la app sola (`app.relaunch`). Si cambió `package.json` avisa por si hace falta `npm install`.
- **Seguridad:** no actualiza si hay cambios locales sin guardar en la carpeta del proyecto (`git status`), solo acepta `--ff-only`, y los IPC solo responden desde `http://localhost:5173`. En web/Android o en el instalador (sin carpeta `.git`) el botón no aparece.
- **Primera vez:** esta versión hay que traerla con `git pull` y reiniciar a mano; desde ahí las siguientes se actualizan con el botón.
- No se actualiza sola a propósito: lo que está en GitHub se ejecuta en esta PC; el botón deja decidir cuándo.

### 2026-11-20 (2) — Remedial automático para alumnos con calificación oficial

- **Falla:** `listasEtapasCalif` solo metía a la lista de Remedial a quien tuviera el examen ordinario capturado en la app. Con calificaciones oficiales (●) no hay examen capturado, así que alumnos reprobados (p. ej. 1C con 6.0, mínimo 7 del modelo nuevo) nunca aparecían.
- **Ahora:** un total oficial cuenta como ordinario cerrado; si es menor al mínimo del modelo (7 nuevo, 8 anterior) el alumno entra solo a la lista de Remedial (y de ahí a Extraordinarios si siguen reprobando). La etapa «Remedial» aparece sola en el selector de Calificaciones. Publicar la etapa a los alumnos (`publicar_etapas`) sigue siendo con el botón.

### 2026-11-20 — Calificaciones oficiales automáticas (sin botón)

- `aplicarOficialesAutomatico` (app.js) aplica solas las calificaciones oficiales de `calificaciones_oficiales` a TODOS los grupos: al abrir la app (4 s después de cargar), al entrar a la pestaña Calificaciones, al volver el internet y cada 5 min (con un mínimo de 60 s entre corridas). Si a un grupo le falta localmente una unidad que tiene oficiales, la trae de la nube (solo agrega: no empalma con otra ni sobrescribe). Sin sesión o sin internet no hace nada y reintenta.
- Si el profesor escribe algo a mano en un alumno, se marca `oficialQuitado` y el automático lo respeta; el botón «Fijar…» sigue disponible para volver a fijarlo.
- Para oficializar otra unidad/grupo basta insertar sus filas en `calificaciones_oficiales`; la app las toma sola.

### 2026-11-19 (noche, 3) — La sesión de Supabase ya no se cierra sola (solo Electron para el auto-reingreso)

- **Falla:** había que volver a iniciar sesión con frecuencia. Causas en `supabase-asistencias.js`: (1) cualquier error del servidor (429/500/503) se trataba como «sesión inválida» y borraba el token guardado; (2) varias llamadas simultáneas (subida automática, Exámenes, Calificaciones) renovaban a la vez con el mismo `refresh_token`, Supabase lo rota en cada uso y rechazaba la segunda, que cerraba la sesión.
- **Ahora:** solo 400/401/403/422 cuentan como rechazo; una sola renovación a la vez (promesa compartida); si otra llamada ya rotó el token se prueba con el más nuevo; se guarda también el `access_token` vigente (al abrir la app no se renueva si sigue válido); y, como último recurso, la app **vuelve a entrar sola** con el correo y la contraseña guardados.
- **Credenciales:** se guardan cifradas con `safeStorage` de Electron (DPAPI en Windows, solo este usuario de este equipo) en `<userData>/secretos.bin`, vía `window.fullstatusSecretos` (`preload.cjs`, IPC `fullstatus:secreto-*` en `electron-main.cjs`, solo desde `http://localhost:5173`). Solo «Cerrar sesión» las borra. Si la contraseña cambia en Supabase, se pide una vez. En web/Android no hay `safeStorage`: queda el token de renovación.
- **Para activarlo:** reiniciar Electron (cambió el proceso principal) e iniciar sesión **una vez** con el botón ☁.

### 2026-11-19 (noche, 2) — Total oficial por alumno (documento de la escuela) en Calificaciones

- **Por qué:** la app calcula y publica los totales desde lo capturado en local (`califDatos`) y `publicar_calificaciones` reemplaza lo de la nube; si el documento oficial de la escuela difiere de lo capturado, cualquier corrección hecha solo en Supabase se perdía en la siguiente sincronización.
- **Qué:** cada alumno de una unidad puede traer `oficial` (total 0-10). Si existe, manda sobre el total calculado (`calcularCalificaciones`), se marca con ● y se publica tal cual: `supabase`/`FullStatusCalifExport` manda `extra = oficial − (asistencias + trabajos + participación + examen)` para que la suma cuadre, y el examen deja de publicarse como «vacío» (la unidad ya está cerrada). Escribir cualquier celda a mano en ese alumno quita su `oficial`.
- **Botón** «Fijar “Unidad X” con las calificaciones oficiales» (pestaña Calificaciones): llama a la RPC `obtener_calificaciones_oficiales(p_grupo, p_materia)` (solo lectura, solo admin) y fija el total por nombre. No borra lo capturado y se puede repetir.
- **Supabase:** tabla `calificaciones_oficiales (grupo, materia, unidad, matricula, total, fuente)` con RLS sin políticas (solo se lee por la RPC). Cargadas: 7A Unidad 1 y 2 (30 alumnos, «Evaluaciones.pdf» del 18/11/2026) y 7B Unidad 1 (31 alumnos, «Evaluaciones (1).pdf» del 19/11/2026). 7B ahora tiene también la unidad «Unidad 1» (2026-09-02 a 2026-10-14; fechas inferidas: la «Unidad 2» de 7B empieza el 2026-10-15).
- Para cargar otro documento oficial: insertar sus filas en `calificaciones_oficiales` y pulsar el botón en esa unidad.

### 2026-11-19 (noche) — Falla: al recargar desde Drive se perdían unidades y calificaciones (también en Supabase)

- **Falla:** `cargarGruposExcelDrive` y la carga desde Google Sheets daban un id nuevo (`uid()`) a cada grupo y a cada alumno. Las unidades (`grupo.unidades`), las calificaciones capturadas (`califDatos[grupoId]`) y los justificantes viven en el estado local ligados a esos ids, así que se quedaban huérfanos. Además `publicar_asistencias` y `publicar_calificaciones` reemplazan en Supabase TODO lo de un `origen_grupo` con lo que manda la app: el grupo "nuevo" mandaba `unidades: []` y sin calificaciones, y la nube quedaba sin ellas (los datos viejos quedaban bajo el id anterior, sin que la app los viera).
- **Ahora:** `conservarIdentidadGrupos` (app.js) reutiliza el id, las unidades y los ids de los alumnos (por nombre) de los grupos que ya existían (mismo nombre y materia) y re-liga las asistencias a esos ids. `supabase-asistencias.js` ya no manda la clave `unidades` si el grupo nunca tuvo ese arreglo (así un grupo sin unidades locales no borra las de Supabase); si el profesor quita todas, `g.unidades` queda `[]` y sí se borran.
- **Recuperación:** botón «Recuperar unidades y calificaciones desde la nube» (Calificaciones y Historial → Unidades, cuando el grupo no tiene unidades). Llama a la RPC nueva `recuperar_datos_grupo(p_grupo, p_materia)` (solo lectura, solo admin). Es aditivo: no sobrescribe unidades ni alumnos con datos capturados; las columnas recuperadas quedan en modo «Calificación (0-10)» (mismos puntos que ya estaban publicados). Los alumnos se enlazan por nombre.
- Supabase: migración `recuperar_datos_grupo_rpc`; respaldos `respaldo_20261118_*` y `respaldo_20261119_*` (unidades, calificaciones_unidad, asistencias).
- Pendiente: las filas con el `origen_grupo` anterior siguen en Supabase (asistencias, unidades, calificaciones duplicadas); limpiar con cuidado cuando todo esté verificado.

### 2026-11-11 (tarde) — Calificaciones: el examen automático ya no pierde alumnos con el nombre escrito distinto

- **Falla encontrada:** Dimas Juárez (examen 40/40 guardado a las 9:17) y Karla Pérez (26/40) no se capturaron solos. En el examen escribieron su nombre distinto al de la lista (JUAREZ/JUARES, MARTINEZ/MATINEZ). El empate por matrícula depende de la lectura `consultar_matriculas`; si no estaba disponible, `aplicarExamenesAuto` caía a nombre **exacto** y fallaba en silencio (comprobado con los datos reales: el código anterior daba 5 capturados y 4 sin examen, el nuevo 7 y 2).
- **Cambio en `aplicarExamenesAuto` (`app.js`):** el empate va por pasos: 1) matrícula resuelta, 2) matrícula «posible» sugerida por el servidor, 3) nombre exacto, 4) nombre casi igual (distancia de edición ≤ 2, único, mismo grupo, sin examen ya usado por otro). Un examen con la matrícula de otro alumno del grupo nunca se asigna por nombre. La consulta de `resultados` ahora pide también `grupo`.
- **Avisos en la línea «Exámen automático»:** exámenes terminados del grupo que no se pudieron relacionar con nadie (nombre y matrícula), calificaciones capturadas a mano distintas de la del examen, y si las matrículas no se pudieron leer (se relaciona solo por nombre). Antes el hueco pasaba sin avisar.
- **Probado solo con `node`** simulando los datos reales de hoy (matrículas cargadas, sin caché, con error de lectura, calificación manual distinta, examen sin dueño, examen de otro grupo). No se probó en Electron.

### 2026-11-10 (noche) — Exámenes: aviso cuando Supabase no devuelve materias

- La tarjeta «Destino del examen» muestra un aviso en rojo si la lectura de `materias` devuelve 0 filas (la lista cae al respaldo de los grupos). Sirve para detectar sesión sin permisos de administrador o tabla vacía (`supabase-examenes.js`).

### 2026-11-10 (noche) — Exámenes: la lista de materias sale de Supabase

- **Falla corregida:** la lista salía de los grupos y no coincidía con FullStatus Student (aparecía «Ética» repetida, faltaba «Pedagogía» y «Inglés I» no coincidía con «INGLES 1»). Ahora sale de la tabla `materias` (materias base) y solo cae a los grupos si la tabla viene vacía (`supabase-examenes.js`).

### 2026-11-10 (noche) — Historial: columna «Matrícula» plegable y filtro

- **Pedido:** en el Historial, una columna desplegable para verificar qué alumnos tienen matrícula y cuáles no.
- **Cambio (`app.js`):** botón «Matrícula ▸/▾» sobre la tabla del historial (el mismo de Pasar lista; la elección abierta/cerrada se comparte y se recuerda). Abierto, agrega la columna «Matrícula» (matrícula, «Sin matrícula» o «⚠ Varias coincidencias»), el conteo «N con matrícula · N sin matrícula» y una lista para filtrar: Todos / Solo sin matrícula / Solo con matrícula. Usa la misma consulta de solo lectura (`consultar_matriculas`, coincidencia por nombre, requiere sesión de «☁ Alumnos»). Es solo visual: no cambia el Excel ni lo que se copia/descarga. Nuevas funciones: `asegurarMatriculas`, `tieneMatricula`, `celdaMatriculaHtml`; variable `matFiltro`. Las «Varias coincidencias» cuentan como «sin matrícula» en el conteo y el filtro.
- **Sin probar en Electron con Supabase real.**

### 2026-11-10 (noche) — Exámenes: cada examen empieza en 1 y sin «Reemplazar» si no hay nada que reemplazar

- **Cambio:** la numeración de cada examen (unidad de una materia/tipo) empieza en 1, sin depender de otras unidades. Si la unidad no tiene preguntas activas se sube directo; *Reemplazar*/*Agregar* solo se ofrece cuando ya hay un examen activo ahí (`supabase-examenes.js`).
- **Supuesto a confirmar:** FullStatus Student filtra por unidad (`seccion`) antes de ordenar. Probar con un examen de prueba en una materia desactivada.

### 2026-11-10 18:10 — Exámenes: materia (lista), unidad y tipo de examen

- **Pedido:** en la pestaña Exámenes elegir la materia desde una lista (inglés de los grupos y Ética), el número de unidad y el tipo de examen (Ordinario, Remedial, Extraordinario 1, 2 o 3).
- **Cambios:** `supabase-examenes.js` (tarjeta «Destino del examen» con tres listas; subida a la unidad elegida; materia destino «Materia · Tipo» creada desactivada si no existe; *Reemplazar* limitado a la unidad) y `app.js` (nueva `window.FullStatusMateriasGrupos`, solo lectura). Sin migraciones en Supabase.
- **Decisión:** el tipo no se guarda en una columna sino en el nombre de la materia destino (ver «Exámenes»); así FullStatus Student, `admin.html` y Resultados siguen funcionando sin tocarlos.
- **Probado:** `node --check` y una prueba con jsdom y datos simulados (listas, texto informativo, y que *Reemplazar* en la Unidad 2 no desactive la Unidad 1). Falta probar en Electron con Supabase real.

### 2026-11-10 17:40 — Pantalla de inicio para elegir escuela; Resultados por escuela; arreglo de columna 0

- **Nuevo (`app.js`, `styles.css`):** al abrir la app se muestra "¿En qué escuela vas a trabajar?" (`mostrarSelectorEscuelas`). Cada escuela tiene su propio estado, cambios pendientes, copia local del Excel (IndexedDB) y archivo de Drive. Se pueden agregar (nombre + enlace/ID del Excel en Drive), renombrar y quitar escuelas (quitar borra solo los datos locales y pide confirmación). Un botón con el nombre de la escuela en el encabezado vuelve a la pantalla de inicio (recarga la ventana). `GOOGLE_SHEET_ID` ahora sale de la escuela elegida.
- **Compatibilidad:** la escuela `original` ("Escuela 1") conserva las claves de siempre sin sufijo, así que no hay migración ni se pierden datos; las demás usan las mismas claves con el sufijo `__<id>`. Las claves nuevas están en "Datos y persistencia".
- **Resultados por escuela:** la pestaña Resultados solo muestra los resultados cuyo `grupo` coincide con el nombre de algún grupo de la escuela seleccionada (`resEsDeEscuela`, sin distinguir mayúsculas ni espacios extra). El selector de grupo y el de "Tipo de examen" solo listan lo que tiene resultados en esa escuela, y se indica cuántos resultados de otros grupos quedan ocultos. Solo lectura; no cambia Supabase.
- **Falla corregida:** al sincronizar una hoja cuya columna `ALUMNO` es la primera (columna A), `crearBufferPlantillaInstitucional` leía `getCell(nameCol - 1)` con `nameCol = 1` (columna 0) y ExcelJS lanzaba "0 is out of bounds. Excel supports columns from 1 to 16384". La guarda correcta es `nameCol > 1`.
- **No cambia (a propósito):** `supabase-asistencias.js` y `supabase-calificaciones.js` leen `localStorage.listaAsistenciaData_v2`, o sea solo la escuela original; no publican a FullStatus Student los grupos de otras escuelas. Se dejó así porque no se sabe cómo `publicar_asistencias` trata los grupos que no vienen en el envío (podría borrar los de otra escuela). La clave de calificaciones se comparte entre escuelas sin problema porque va por `grupoId`, que es único.
- **Verificación:** `node --check app.js` y prueba con jsdom sobre el `index.html` real (pantalla de inicio, botón de escuela, aislamiento de grupos entre escuelas). **No se probó en Electron ni contra Drive/Supabase reales.**

### 2026-11-05 (noche) — Nueva pestaña "Exámenes": subir exámenes a FullStatus Student por script
- **Qué:** nueva pestaña **Exámenes** para subir a Supabase los exámenes que los alumnos contestan en FullStatus Student, pegando el script de Apps Script para Forms que genera Gemini. Detalle de flujo, reglas y límites en la sección "Exámenes".
- **Archivos:** nuevo `supabase-examenes.js`; `index.html` (botón de pestaña `examenes` y `<script>` después de `supabase-calificaciones.js`); `app.js` (5 líneas en `render` que llaman a `window.FullStatusExamenes.montar`); `supabase-asistencias.js` (nuevo `window.FullStatusSupabase.rest`, sin tocar lo que ya publicaba); `package.json` (`supabase-examenes.js` en `build.files`); este README.
- **Decisión:** la app ahora **escribe** en `materias` y `preguntas` (antes solo leía `resultados` y publicaba por RPC). Se reutiliza la sesión de "☁ Alumnos"; no hay otro inicio de sesión ni otra clave.
- **Diferencias con `admin.html`:** la subida inserta primero desactivado y activa al final (no desactiva primero); los links que no son de YouTube son error; los links de YouTube se normalizan a `watch?v=ID`; el script se ejecuta aislado en un iframe sin acceso al almacenamiento de la app.
- **Probado solo con `node`/jsdom:** parser con scripts tipo Gemini, scripts rotos (comillas curvas, saltos de línea, comillas sin escapar, error con línea), validaciones, secuencia de subida con una API simulada (incluye fallo por RLS, por red y a la mitad) y el flujo de la pestaña con un `fetch` simulado y el iframe simulado con `vm`. **No se probó en Electron ni contra el Supabase real.** Probar: iniciar sesión, analizar el script real de Gemini, subir a una materia **desactivada** de prueba y comprobar en FullStatus Student que lo ve (después de activarla en admin.html); probar *Reemplazar* y *Agregar*; probar que el iframe aislado funciona en Electron (si el análisis se queda en "Analizando..." o dice que tardó demasiado, ahí está el problema); recompilar con `npm run dist:windows` y comprobar que `supabase-examenes.js` entra en el instalador.
- **Observación:** este README no documentaba `supabase-asistencias.js` ni `supabase-calificaciones.js`; se agregaron a la tabla de estructura.

### 2026-11-04 22:30 — Calificaciones: modelo de ponderación anterior (10°) y nuevo
- **Corrección de criterio:** el 60/20/20 aplica solo a 10° grado (último cuatrimestre con el modelo anterior). Los demás grados usan el modelo nuevo: trabajos 50, examen 30, participación 10 y asistencias 10 (5 / 3 / 1 / 1 puntos). Esto también coincide con el `×5` de trabajos de la fórmula original del Excel de calificaciones.
- Nuevo `CALIF_MODELOS`, `modeloCalifId` y selector "Modelo de ponderación" por grupo; por defecto los grupos que empiezan con "10" usan el modelo anterior. Los puntos por columna, los encabezados, los chips de ponderación y el PDF (que ahora indica el modelo) se calculan según el modelo del grupo. Se retiró `CALIF_PUNTOS`.
- Supuesto: en el modelo nuevo se mantienen las mismas categorías (Saber hacer = trabajos, Saber = examen, Ser = asistencias + participación) con 50 / 30 / 20.
- Probado solo con `node` y datos de ejemplo (grupos `10A` y `4C`); no se probó en Electron.

### 2026-11-04 22:00 — Calificaciones: solo unidades, modos por columna, resumen y PDF
- **Solo unidades:** se quitó la opción "Todas las fechas"; la pestaña exige elegir una unidad (por defecto la actual). Los datos de la versión anterior guardados como "general" ya no se usan.
- **Ponderación 60/20/20 con puntaje por columna:** Trabajos 6 pts, Exámen 2, Asistencias 1, Participación 1, Extra directo, tope 10. **Cambio frente a la versión anterior de la pestaña:** trabajos valían 5 puntos (copiado de la fórmula del Excel de calificaciones) y ahora valen 6, para que Saber hacer sea realmente el 60%. Si el criterio es otro, se ajusta en `CALIF_PUNTOS`.
- **Modos por columna** (porcentaje / calificación / escala con máximo manual o automático) para Exámen, Partic. y Trabajos; el "Máx. trabajos" suelto se sustituyó por esta configuración (compatibilidad en `califBucket`).
- **Cuadro "Resumen del periodo"** con asistencias (días), participaciones y trabajos en clase.
- **Botón "Generar PDF":** nuevos `preload.cjs` y manejador IPC en `electron-main.cjs`; `package.json` incluye `preload.cjs` en `build.files`. Encabezados de color como la hoja original y puntaje entre paréntesis.
- Archivos tocados: `app.js`, `electron-main.cjs`, `package.json`, `README.md` y nuevo `preload.cjs`.
- Probado solo con `node` y datos de ejemplo (cálculo de totales y armado del HTML); el PDF y la interfaz no se probaron en Electron. Probar: generar el PDF, confirmar que guarda, que conserva colores y que la app sigue aceptando teclado después del cuadro "Guardar como".

### 2026-11-04 15:20 — Nueva pestaña "Calificaciones"
- Nueva pestaña con tabla Nombre / Asistencias / Exámen / Partic. / Extra / Trabajos en clase / Total, por grupo y unidad. La asistencia se rellena sola desde el historial (regla de totales vigente) y lo demás se captura a mano. Fórmula y reglas en la sección "Calificaciones".
- Funciones nuevas en `app.js`: `cargarCalificaciones`, `guardarCalificaciones`, `numCalif`, `claveCalif`, `califBucket`, `calcularCalificaciones`, `textoInfoCalif`, `refrescarTotalesCalif`, `renderCalificaciones` y sus eventos en `attachHandlers`. `render` y el botón de pestaña (`index.html`) se actualizaron. Al eliminar un grupo también se borran sus calificaciones.
- Datos en una clave nueva (`listaAsistenciaCalificaciones_v1`); no se cambió ninguna clave ni formato existente.
- **Pendiente:** no hay exportación a un Excel con este formato ni sincronización con Drive. No se ejecutó la app: solo se validó la sintaxis con `node --check`. Probar con la hoja `4C 2` y comparar totales contra el Excel de calificaciones.

### 2026-11-04 14:49 — Totales: la falta justificada cuenta como asistencia y 3 retardos = 1 falta + 2 asistencias
- **Regla nueva (`totalAsistencias`):** el total de asistencias de un alumno es `P + justificadas + retardos − floor(retardos / 3)`. Con 1 o 2 retardos siguen contando como asistencias normales; al completar el tercero, ese grupo de 3 días pasa a ser 1 falta injustificada y 2 asistencias. Antes los retardos no sumaban nada al total.
- **Dónde se aplica:** columna TOTAL del Excel (`crearBufferPlantillaInstitucional`), "Total presente" del Historial (`renderHistorial`), "Copiar para pegar en Excel" (`construirMatrizActiva`) y la ruta de hojas de Google nativas (`actualizarHojaGoogle`).
- **Resumen de "Pasar lista" (`resumenDia`, nuevo):** ahora "presentes" incluye las faltas justificadas, "faltas" cuenta solo las injustificadas y "retardos" es el conteo simple del día. Antes mostraba "faltas equivalentes" sumando retardos de alumnos distintos, lo cual no corresponde a la regla (que es por alumno en varias fechas). El botón "Segundo pase" sigue revisando todas las faltas del día, justificadas o no.
- **`actualizarHojaGoogle`:** ahora exporta las faltas justificadas como `1` (igual que la ruta de Excel) y calcula el total con la regla nueva. Antes escribía `0` y no las contaba.
- Textos de ayuda del Historial y de "Pasar lista" actualizados con la regla. Las celdas del Excel siguen guardando `1`, `0` y `2`; solo cambian los totales.
- Además: `renderHistorial` y `construirMatrizActiva` leen `state.asistencias[g.id]` con protección (`|| {}`) por si un grupo tiene fechas sin marcas importadas pero no tiene entrada de asistencias.
- Verificado en el código: `app.js` ya no contiene `confirm()` nativo ni `importarArchivoExcel` (se eliminaron de "Funciones clave" y de pendientes).
- README: corregidos "3 pestañas" → 4 (Resultados), `server.cjs` quitado de la tabla de estructura y añadida la sección "Reglas de conteo (totales)".
- **Pendiente de probar en Electron:** solo se escribió el código; no se ejecutó la app. Probar con un alumno con 1, 2, 3 y 4 retardos y con una falta justificada, y comparar la columna TOTAL en el Excel.

### 2026-10-10 — Falla: el campo "Motivo" del justificante no dejaba escribir
- **Causa:** en Electron, tras cerrar un `confirm()` nativo la ventana pierde el foco del teclado y los campos de texto que se abren después no aceptan escritura. El justificante hacía `confirm()` y luego mostraba el cuadro del motivo.
- **Arreglo:** nuevo cuadro propio `confirmar(mensaje, alAceptar, alCancelar)` (junto a `pedirTexto`) que sustituye a **todos** los `confirm()` activos de la app (eliminar grupo, quitar alumno, agregar fecha, quitar unidad, cambiar/eliminar fecha, quitar justificante). Marcar una falta como justificada ahora usa un solo cuadro: confirmación + motivo opcional.
- Regla: no usar `confirm()`, `alert()` ni `prompt()` nativos en la app (Electron); usar `confirmar` / `pedirTexto`.

### 2026-10-09 — Historial: filtro de unidad siempre visible y sin totales
- Quitados del Historial los totales de **asistencias, faltas equivalentes, retardos y justificadas** (y el cálculo `resumen` en `renderHistorial`); solo queda "días registrados", que cuenta los días visibles: todos, o solo los de la unidad elegida (la etiqueta pasa a "días en <unidad>"). Se conservan la columna "Total presente" por alumno y la regla de 3 retardos = 1 falta (`faltasEquivalentes`) para otros usos.
- El selector **Unidad** (`selUnidadHistorial`) ahora aparece siempre: si el grupo no tiene unidades queda deshabilitado con "Sin unidades definidas"; si las tiene, permite ver todas o solo la unidad seleccionada (filtra la tabla y "Copiar para pegar en Excel"). Las unidades se definen en "Unidades y periodos" del mismo Historial.

### 2026-10-09 — Resultados: sin conteo/promedio/porcentaje y filtro por tipo de examen
- Quitados de la pestaña Resultados el contador de resultados, el promedio y la columna `%`. Se mantiene la columna "Aciertos" (correctas / total).
- El filtro de materia ahora se llama **Tipo de examen** (`selResMateria`) y su primera opción es "Todos los resultados"; las demás son las materias de la tabla `materias`. Siguen los filtros de grupo y la búsqueda por nombre o matrícula.

### 2026-10-09 — Pestaña "Resultados" (Supabase, solo lectura)
- Nueva pestaña **Resultados** (`renderResultados`, `supabaseLogin`, `supabaseLeer`, `cargarResultados`, `htmlTablaResultados` en `app.js`): muestra la tabla `resultados` del proyecto de exámenes de Supabase (nombre, matrícula, grupo, materia, aciertos, %, fecha, reanudaciones) con filtros por materia y grupo y búsqueda por nombre o matrícula, más conteo y promedio.
- **Seguridad:** la RLS del proyecto solo permite leer `resultados` al usuario autenticado con el correo del administrador; sin sesión Supabase devuelve `permission denied` (verificado). La app inicia sesión con correo y contraseña por la API de Auth (`/auth/v1/token`), guarda el token **solo en memoria** (nunca en disco ni `localStorage`) y no guarda la contraseña. La URL y la clave `sb_publishable_…` del proyecto están en `app.js` (son públicas por diseño). Todo es de **solo lectura**: la app nunca escribe en Supabase.
- Requiere internet; sin conexión muestra un aviso. No se usa Supabase para guardar asistencia: eso sigue en Google Drive.
- Eliminado `.vscode/mcp.json` (el acceso de Copilot a Supabase ya no se necesita).
- Pendiente: probar con la cuenta real; la sesión expira cada hora (hay que volver a entrar); límite de 2000 filas más recientes.

### 2026-10-09 — Acceso de Copilot al proyecto de Supabase (solo lectura)
- Instalada la extensión `supabase.vscode-supabase-extension`; solo conecta con una instancia **local** de Supabase (CLI + Docker), no con el proyecto en la nube.
- Nuevo `.vscode/mcp.json` con el servidor MCP oficial de Supabase acotado al proyecto `juvqvshcfsrtscvzluaa` y en modo solo lectura (`read_only=true`). No contiene claves: la autenticación se hace por OAuth en el navegador al iniciar el servidor desde VS Code. Aún no se usa Supabase en la app; la integración (respaldo en la nube) está por definir.
- **Decisión (2026-10-09):** FullStatus **sigue guardando únicamente en Google Drive** (Excel institucional) y `localStorage`/IndexedDB; no se integra Supabase. El proyecto de Supabase existente es de otro sistema (exámenes en línea: `alumnos`, `materias`, `preguntas`, `asignaciones`, `intentos`, `resultados`, `config`) y no debe modificarse desde este repositorio.

### 2026-10-09 — Fechas sin marcas importadas del Excel (`fechasVacias`)
- Nuevo `state.fechasVacias[grupoId][fechaISO] = true`: fechas que existen como columna en el Excel pero sin ninguna marca. `fechasDelGrupo` ahora devuelve fechas con marcas **más** estas; se registran al importar (`registrarFechasVacias` en `cargarGruposExcelDrive`, `restaurarCacheLocal` y `agregarGruposNuevosDeDrive`, que también las añade a grupos ya existentes). La app nunca crea estas fechas por sí sola.
- `compactarColumnasVacias` recibe las fechas protegidas del grupo y no quita esas columnas al sincronizar. Cambiar o eliminar una fecha, y eliminar un grupo, también actualizan `fechasVacias`.
- **Hallazgo:** el 2026-10-09 a las 23:11 una sincronización quitó de la hoja `12F` la columna vacía del 21/09 (era el comportamiento de `compactarColumnasVacias`), por lo que `12F` quedó realmente con 3 fechas en el Excel y en la app. Para tener una cuarta fecha hay que marcar ese día en "Pasar lista".
- Probado solo con datos de ejemplo (`node`), no en la app.

### 2026-10-09 — Botón "Agregar grupos nuevos del Excel"
- **Problema:** la lista de grupos es estado local y solo se refrescaba con "Cargar archivo institucional desde Drive" (que reemplaza todo). Una pestaña creada o existente en el Excel de Drive (ej. `12F`, verificada en el archivo real, que se importa bien: 2 alumnos y 4 fechas) no aparecía en la app.
- **Ahora:** en Grupos, el botón "Agregar grupos nuevos del Excel" (`agregarGruposNuevosDeDrive`) descarga el libro y añade solo las pestañas que no son grupos locales (nunca "Plantilla"), sin reemplazar nada. Se rechaza si hay cambios pendientes (hay que subirlos antes, porque descargar reemplaza la copia local del libro `plantillaExcel`). Solo funciona con el `.xlsx` en Drive, no con hojas de Google nativas.
- Nota: el Excel institucional está sincronizado con Drive para Windows (carpeta `Documentos\UTTECAM SEP-DIC 2026\Lista de asistencia.xlsx` es el mismo archivo que el de Drive).

### 2026-10-09 — Indicador de conexión y cambios sin guardar
- El indicador de la cabecera (`updateConn`) ahora distingue cuatro estados: **En línea · todo guardado** (punto verde), **En línea · cambios sin guardar en Drive** (ámbar), **Sin conexión · tus datos se guardan en este equipo** (rojo) y **Sin conexión · cambios sin guardar en Drive** (rojo).
- **Fallas corregidas:** (1) el color de "sin conexión" nunca se aplicaba, porque la clase `offline` se ponía en el punto pero la regla CSS era `.conn.offline .dot`; ahora la clase va en el contenedor `.conn` (`offline` / `pendiente`). (2) Tras sincronizar con éxito el texto seguía mostrando "cambios pendientes"; `marcarSincronizado` ahora llama a `updateConn`.
- Regla: el indicador debe mostrar siempre estos estados; cualquier cambio que modifique `cambiosPendientes` o la conexión debe llamar a `updateConn`.
- Añadido el estado **Sincronizando con Drive…** (punto azul parpadeante, variable `sincronizando`): se activa al inicio de `guardarEnGoogleDrive` y se apaga en su `finally`. Al cargar grupos desde Drive (`cargarGruposExcelDrive` / `cargarGruposGoogle`) ahora se llama a `marcarSincronizado()`, porque el estado local pasa a ser el de Drive y ya no hay cambios por subir.

### 2026-10-09 — Fuente Inter local (offline)
- La tipografía Inter ya no se descarga de Google Fonts: se usa `fonts/inter-latin-wght-normal.woff2` (variable, pesos 100–900, subconjunto `latin`, 48 KB) declarada con `@font-face` en `styles.css` y licencia en `fonts/OFL.txt` (SIL OFL). Se quitaron los tres `<link>` de Google Fonts de `index.html`, se añadió `.woff2` al mapa MIME de `electron-main.cjs` y `fonts/**/*` a `build.files`.
- La carpeta `fonts/` está versionada en git (no ignorada), así que la fuente queda en el repositorio y en el instalador aunque no haya internet. Pendiente: recompilar y probar el `.exe` sin conexión.

### 2026-10-09 — Proyecto solo de escritorio Windows: se eliminan Android y copias `www/`
- El proyecto se enfoca únicamente en la app de escritorio de Windows (Electron). Eliminados: carpeta `android/` (proyecto Capacitor generado, ignorado por git; no contenía claves), `www/` (copia para Android), `capacitor.config.json`, `sync-www.cjs`, `.github/workflows/build-android-apk.yml` y los scripts `sync:www` / `sync:android` de `package.json`.
- Retirada la versión web y PWA: eliminados `server.cjs`, `Iniciar FullStatus.bat`, `manifest.webmanifest`, el script `start:web`, la etiqueta `<link rel="manifest">` de `index.html`, el tipo MIME `.webmanifest` de `electron-main.cjs` y esos archivos de `build.files`. Para ejecutar la app ahora solo existe `npm run start:windows`.
- Retirado código móvil/Capacitor: `&& !window.Capacitor` en `iniciarGoogleDrive` (`app.js`), la etiqueta `viewport` de `index.html`, los bloques `@media (max-width:700px)` y `(max-width:420px)` de `styles.css` (la ventana de Electron mide 900 px como mínimo) y las propiedades `touch-action`, `-webkit-overflow-scrolling` y `env(safe-area-inset-bottom)`. El comentario "CORREGIDO" de `index.html` se redujo a una línea.
- Pendiente de retirar (opcional, requiere prueba visual): `fallbackCopy` del portapapeles y la clase `is-electron`.
- Retiradas las dependencias `@capacitor/*` (android, core, cli, assets) de `package.json` y regenerado `package-lock.json`; `node_modules` solo conserva `electron` y `electron-builder`. `server.cjs` salió de `build.files` (Electron usa su propio servidor en `electron-main.cjs`).

### 2026-10-09 — La copia local del Excel se actualiza tras sincronizar

- **Falla:** tras subir a Drive, la copia local en IndexedDB (`integratorium_cache_v1`) no se actualizaba. Al reiniciar se restauraba el libro viejo y la siguiente sincronización podía pisar en Drive lo subido antes (otros grupos, fechas nuevas) o resucitar pestañas eliminadas.
- **Ahora:** `guardarEnGoogleDrive` llama a `guardarPlantillaLocal(resultado.buffer)` justo después de una subida exitosa (en su propio `try/catch`, para que un fallo de caché no cuente como fallo de subida).
- Pendiente: probar: pasar lista, sincronizar, reiniciar, sincronizar otro grupo y verificar en Drive que el primero conserve sus datos.

### 2026-10-08 — Eliminar grupo también elimina su pestaña en el Excel
- **Falla:** "Eliminar este grupo" solo borraba el grupo en la app; su pestaña quedaba en el Excel de Drive (ej. la hoja de prueba `12F` seguía en el archivo pero ya no aparecía en la lista de grupos).
- **Ahora:** el nombre del grupo se guarda en `state.hojasPorEliminar` y `crearBufferPlantillaInstitucional` elimina esa pestaña (nunca "Plantilla") en la siguiente sincronización; `marcarSincronizado` vacía la lista. Crear un grupo con el mismo nombre la cancela, y recargar desde Drive también la reinicia. La confirmación avisa del borrado en Excel.
- Limitación: solo aplica a la ruta de Excel (`.xlsx`); no a hojas de Google nativas (`actualizarHojaGoogle`). Las pestañas eliminadas que ya existían antes de este cambio (como `12F`) no se borran solas: se recuperan con "Cargar archivo institucional desde Drive" o se eliminan a mano.

### 2026-10-08 — Unidades/periodos y arreglo del justificante
- **Unidades y periodos:** cada grupo puede definir unidades (nombre + fecha inicial y final, p. ej. 2, 3 o 4 por materia). Se gestionan en Historial → "Unidades y periodos" (`renderUnidades`, `unidadesDelGrupo`, `unidadDeFecha`). El historial tiene un selector "Unidad" que filtra las fechas (`fechasFiltradas`, usado también por `construirMatrizActiva`, así que "Copiar para pegar en Excel" respeta la unidad); la tabla muestra la unidad bajo cada fecha y una línea dorada donde cambia de unidad. Se valida que `hasta >= desde` y que no se empalmen. Se guardan en `grupo.unidades = [{id, nombre, desde, hasta}]` dentro de `localStorage`; **no se escriben en el Excel institucional** y cambiarlas no marca "cambios pendientes".
- **Falla corregida — el botón de justificar no hacía nada en escritorio:** tras confirmar, el código llamaba a `prompt()`, que Electron no soporta (lanza error y se abortaba la acción). Se reemplazó por un cuadro propio (`pedirTexto`, estilos `.modal-fondo`/`.modal-caja`).
- `www/` re-sincronizado.

### 2026-10-08 — Limpieza del proyecto y documentación
- Eliminados: carpeta duplicada `FullStatus/`, `android/app/src/main/assets/public/` (generada), salidas de compilación (`android-build/`, `android/**/build/`, `dist/`), `inspect-header-block.cjs`, `create-plantilla.cjs`, `Logo Cuadrado.jfif` (y su MIME en `server.cjs`/`electron-main.cjs`), `resources/` (copias de los PNG) y los tests de ejemplo de Android.
- Nuevo `sync-www.cjs` y scripts `sync:www` / `sync:android`; `www/` quedó sincronizado con la raíz (incluye `www/vendor/exceljs.min.js`, así Android ya no depende del CDN). El workflow de CI usa `sync:android`.
- `package.json`: target de Windows unificado en `nsis` (se quitó `portable`), `www/**/*` fuera de `build.files`, script `test` vacío eliminado, `@capacitor/cli` movido a `devDependencies`, lockfile regenerado.
- README ampliado (reglas, arquitectura, datos, sincronización, pendientes).

### Fecha de hoy ya no se crea sola
- **Problema:** al seleccionar un grupo con la fecha de hoy se creaba un registro vacío de esa fecha; al sincronizar aparecía una columna vacía en el Excel aunque ese día no hubiera clase.
- **Ahora:** una fecha existe únicamente cuando tiene al menos una marca. Solo mirar un grupo ya no crea nada.
- Si se quitan todas las marcas de un día, la fecha desaparece (y su columna vacía se retira en la siguiente sincronización).
- Cambiar de grupo ya no marca "cambios pendientes" ni dispara sincronizaciones.
- Al abrir la app se limpian las fechas vacías que dejó la versión anterior.

### Anteriores
- ExcelJS local en `vendor/` (antes dependía de un CDN).
- Google Identity Services se carga dinámicamente con reintentos (`asegurarGoogleIdentity`).
- La sincronización ya no vuelve a descargar de Drive si hay un libro local cargado (no pisa ediciones locales).
- `Actualizar` compacta columnas de fecha vacías sin dejar huecos.
- Los grupos nuevos generan su pestaña clonando la hoja "Plantilla".

## Pendientes conocidos

- **Mejoras pedidas (9/dic/2026), pendientes:** app del alumno: aviso en el reloj cuando el horario cierra antes de los 60 min y mensaje al cerrarse; ambas apps: avisar en el momento en que el alumno sale de la app (hoy la salida se cuenta cuando vuelve a entrar) y botón de **Expulsar / Quitar acceso** en «En vivo» con mensaje claro en la app del alumno; seguridad: llave de firma fija del APK del alumno, exigir contraseña, versión mínima obligatoria y permisos por defecto de tablas nuevas en Supabase.
- APK de Admin: sin ícono propio (usa el de Capacitor); falta probarlo en un teléfono real.

- Exámenes asignados: no hay edición de las fechas propias por alumno (`abre_en`/`cierra_en` de `asignaciones`) desde FullStatus; hoy se conservan las que ya existan.

- Extraordinarios por unidades reprobadas: el alumno presentaría de golpe un examen por cada unidad reprobada y la calificación sería el promedio (con tope de 8). Hoy el sistema los trata como una cadena Extraordinario 1 → 2 → 3 por unidad. Pendiente de confirmar si el promedio reemplaza la calificación final de la materia; requiere cambios en `publicar_etapas` (Supabase).

- Exámenes: probar en Electron con Supabase real (materia «Inglés XI» vs «ENGLISH XI», unidad y tipo). Si FullStatus Student debe mostrar los exámenes Remedial/Extraordinario como parte de la misma materia en vez de materias aparte, habría que agregar una columna `tipo_examen` y adaptar la app del alumno.
- Escuelas: falta un botón "Cambiar archivo de Drive" (editar el enlace sin perder grupos; hoy hay que quitar y volver a agregar la escuela, lo que borra sus datos locales) y una protección que impida borrar pestañas cuando el Excel de la escuela no tiene `Plantilla`.
- Escuelas y FullStatus Student: `supabase-asistencias.js` y `supabase-calificaciones.js` solo publican la escuela original; decidir cómo publicar varias escuelas (depende de cómo `publicar_asistencias` trata los grupos ausentes).
- Resultados por escuela: se filtra por nombre de grupo; falta una columna `escuela` en Supabase para no depender de que los nombres coincidan ni de que no se repitan entre escuelas.

- Exámenes: probar en Electron (iframe aislado, sesión compartida con "☁ Alumnos") y contra el Supabase real con una materia de prueba; no hay edición ni borrado de preguntas sueltas (se hace en admin.html); un fallo a la mitad de *Reemplazar* deja preguntas nuevas desactivadas que hay que activar o borrar en admin.html; el análisis ejecuta el script pegado (aislado, pero un ciclo infinito congelaría la ventana hasta que el tope de 10 s lo cancele, si el navegador lo permite).

- Calificaciones: confirmar los nombres de las categorías del modelo nuevo, probar el PDF en Electron, exportar a Excel con el formato de CALIFICACIONES.xlsx y decidir si se sincroniza con Drive. Recompilar con `npm run dist:windows` para verificar que `preload.cjs` entra en el instalador.
- Probar en Electron la regla de totales (1, 2, 3 y 4 retardos, faltas justificadas) y revisar la columna TOTAL del Excel real.
- Si la columna TOTAL de la hoja institucional contiene una fórmula propia, `crearBufferPlantillaInstitucional` la sustituye por el valor calculado (comportamiento previo); confirmar que es lo deseado.
- Unidades: no hay edición (solo agregar/quitar), ni totales de asistencia por unidad en la tabla, ni se importan/exportan al Excel institucional; tampoco se muestra la unidad en "Pasar lista". Probar en Electron.
- Alumnos quitados de un grupo dejan filas viejas en el Excel.
- La sincronización solo escribe el grupo activo (decisión deliberada, pero hay que avisar al usuario).
- Cargar desde Drive no avisa si hay cambios locales sin subir.
- `actualizarHojaGoogle` (hojas de Google nativas) usa `Object.keys(state.asistencias[...])` en vez de `fechasDelGrupo` y `cargarGruposGoogle` no reinicia `fechasVacias`; el archivo real es `.xlsx`, así que casi no se ejecuta.
- Las notas de justificantes (`cell.note`) no se mueven al compactar o eliminar columnas; se regeneran en la siguiente sincronización.
- `electron-main.cjs`: el puerto 5173 es fijo (si está ocupado, la app no carga y Google exige ese origen) y no hay bloqueo de instancia única. (La URL mal formada con `decodeURIComponent` ya se responde con 400.)
- `GOOGLE_SHEET_ID` fijo: `driveFileId` se guarda pero las funciones usan siempre la constante.
- [index.html](index.html): comentario "CORREGIDO" de 17 líneas sobre Google Identity Services; reducirlo a una línea.
- Dependencias: Electron fijado en `^37` (última 44).
- Hacer commit de los cambios sin confirmar.

## Fallas y riesgos conocidos

- **Excel de una escuela sin pestaña `Plantilla`:** al sincronizar, la app no puede crear la hoja de un grupo nuevo (avisa) y además elimina del archivo las pestañas de grupos quitados en la app (p. ej. una `Sheet1` vacía cargada como grupo). Si era la única pestaña, el archivo podría quedar sin hojas. Cada escuela debe usar una copia del Excel institucional con su `Plantilla`.

- `npm run dist:windows` se verificó el 2026-10-08 (genera `dist/FullStatus Setup 1.0.0.exe`); tras retirar Android y Capacitor el 2026-10-09 aún no se ha vuelto a compilar.
- No hay pruebas automatizadas (`npm test` ya no existe).
- `app.js` es un único archivo grande sin módulos; los cambios deben ser pequeños y localizados.

## Mantenimiento de este README

Este documento es la fuente de verdad para personas e IAs. Cada cambio (código, archivos, scripts, configuración) debe reflejarse aquí en la misma sesión: añadir entrada al historial (con fecha y hora), actualizar estructura/arquitectura si cambió, y mover pendientes y fallas según corresponda.
