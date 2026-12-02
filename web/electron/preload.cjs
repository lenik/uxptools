/** Preload — expose API base for packaged Electron (UI via loadFile). */
const { contextBridge } = require("electron");

contextBridge.exposeInMainWorld("uxpDesktop", {
  platform: process.platform,
  packaged: true,
  apiBase: "http://127.0.0.1:2499",
});
