// The setup window's bridge to main.js (issue #284): no Node in the page, only these calls
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("desktop", {
  info: () => ipcRenderer.invoke("setup:info"),
  download: id => ipcRenderer.invoke("setup:download", id),
  chooseFile: () => ipcRenderer.invoke("setup:choose"),
  useExternal: () => ipcRenderer.invoke("setup:external"),
  onProgress: fn => ipcRenderer.on("setup:progress", (_e, p) => fn(p))
});
