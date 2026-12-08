const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("chessBridge", {
  analyzePosition: (payload) => ipcRenderer.invoke("analyze-position", payload)
});