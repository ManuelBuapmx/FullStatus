// Puente seguro entre la interfaz y el proceso principal de Electron.
// Solo expone la generación de PDF (la interfaz no tiene acceso a Node).
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("fullstatusPDF", {
  generar: (html, nombreSugerido) =>
    ipcRenderer.invoke("fullstatus:generar-pdf", { html: html, nombre: nombreSugerido })
});

// Secretos del equipo cifrados por el sistema (sesión de Supabase que se mantiene sola). Solo guardar / leer / borrar.
contextBridge.exposeInMainWorld("fullstatusSecretos", {
  guardar: (clave, valor) => ipcRenderer.invoke("fullstatus:secreto-guardar", { clave: clave, valor: valor }),
  leer: (clave) => ipcRenderer.invoke("fullstatus:secreto-leer", clave),
  borrar: (clave) => ipcRenderer.invoke("fullstatus:secreto-borrar", clave)
});

// Actualizar la app desde GitHub desde la propia interfaz (ver actualizador.js).
contextBridge.exposeInMainWorld("fullstatusActualizar", {
  revisar: () => ipcRenderer.invoke("fullstatus:actualizar-revisar"),
  aplicar: () => ipcRenderer.invoke("fullstatus:actualizar-aplicar"),
  recargar: () => ipcRenderer.invoke("fullstatus:recargar"),
  reiniciar: () => ipcRenderer.invoke("fullstatus:reiniciar")
});

// Señal de que corremos dentro de la app de escritorio. NO se puede usar el user agent: electron-main.cjs
// lo cambia por uno de Chrome puro para que funcione el acceso con Google, y entonces no dice "Electron".
contextBridge.exposeInMainWorld("fullstatusEscritorio", true);

// Acomodar la ventana: media pantalla izquierda/derecha y maximizar (la barra de título es propia del programa).
contextBridge.exposeInMainWorld("fullstatusVentana", {
  acomodar: (accion) => ipcRenderer.invoke("fullstatus:ventana", accion)
});
