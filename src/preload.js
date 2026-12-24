const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("raphia", {
  isWidget: process.argv.includes("--raphia-widget"),
  getSettings: () => ipcRenderer.invoke("settings:get"),
  checkLocalModel: () => ipcRenderer.invoke("settings:check-model"),
  getChatHistory: () => ipcRenderer.invoke("chat:get-history"),
  saveSettings: (settings) => ipcRenderer.invoke("settings:save", settings),
  setComputerAccess: (enabled) => ipcRenderer.invoke("computer:set-access", enabled),
  sendMessage: (message) => ipcRenderer.invoke("agent:send", message),
  approveAction: () => ipcRenderer.invoke("agent:approve"),
  rejectAction: () => ipcRenderer.invoke("agent:reject"),
  minimizeToWidget: () => ipcRenderer.invoke("window:minimize-to-widget"),
  toggleWidget: () => ipcRenderer.invoke("window:toggle-widget"),
  openMainWindow: () => ipcRenderer.invoke("window:open-main"),
  quit: () => ipcRenderer.invoke("app:quit"),
  on: (channel, callback) => {
    const allowed = new Set([
      "agent:message",
      "chat:message",
      "agent:status",
      "agent:approval",
      "computer:access",
      "settings:saved",
      "widget:expanded",
      "app:error",
      "screen:captured"
    ]);
    if (!allowed.has(channel)) return () => {};
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on(channel, listener);
    return () => ipcRenderer.removeListener(channel, listener);
  }
});
