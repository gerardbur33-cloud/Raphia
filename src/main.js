const path = require("node:path");
const fs = require("node:fs");
const {
  app,
  BrowserWindow,
  desktopCapturer,
  ipcMain,
  Menu,
  screen
} = require("electron");
const { AgentSession } = require("./agent");
const { validateLocalEndpoint } = require("./local-endpoint");

let mainWindow;
let widgetWindow;
let computerAccess = false;
let chatHistory = [];
let settings = { endpoint: "http://127.0.0.1:11434/v1", model: "qwen3-vl:4b" };
let agent;

const settingsPath = () => path.join(app.getPath("userData"), "settings.json");

function readSettings() {
  try {
    const saved = JSON.parse(fs.readFileSync(settingsPath(), "utf8"));
    settings = {
      endpoint: validateLocalEndpoint(typeof saved.endpoint === "string" ? saved.endpoint : settings.endpoint),
      model: typeof saved.model === "string" ? saved.model : settings.model
    };
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
}

function sendToWindows(channel, payload) {
  for (const window of [mainWindow, widgetWindow]) {
    if (window && !window.isDestroyed()) window.webContents.send(channel, payload);
  }
}

function createMainWindow() {
  mainWindow = new BrowserWindow({
    width: 1180,
    height: 780,
    minWidth: 760,
    minHeight: 600,
    show: false,
    frame: false,
    backgroundColor: "#080a12",
    title: "OpenRaphia",
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });
  mainWindow.loadFile(path.join(__dirname, "index.html"));
  mainWindow.once("ready-to-show", () => mainWindow.show());
  mainWindow.on("close", (event) => {
    if (app.isQuitting) return;
    event.preventDefault();
    mainWindow.hide();
    showWidget();
  });
  mainWindow.on("closed", () => { mainWindow = null; });
}

function showWidget() {
  if (!widgetWindow) {
    widgetWindow = new BrowserWindow({
      width: 104,
      height: 124,
      x: screen.getPrimaryDisplay().workArea.x + screen.getPrimaryDisplay().workArea.width - 112,
      y: screen.getPrimaryDisplay().workArea.y + Math.round(screen.getPrimaryDisplay().workArea.height * 0.58),
      frame: false,
      transparent: true,
      resizable: false,
      alwaysOnTop: true,
      skipTaskbar: true,
      show: false,
      backgroundColor: "#00000000",
      webPreferences: {
        preload: path.join(__dirname, "preload.js"),
        additionalArguments: ["--raphia-widget"],
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true
      }
    });
    widgetWindow.loadFile(path.join(__dirname, "index.html"));
    widgetWindow.on("closed", () => { widgetWindow = null; });
    widgetWindow.webContents.on("context-menu", (event) => {
      event.preventDefault();
      showWidgetMenu();
    });
    widgetWindow.on("blur", () => {
      if (widgetWindow && widgetWindow.isExpanded) collapseWidget();
    });
  }
  widgetWindow.showInactive();
}

function showWidgetMenu() {
  const menu = Menu.buildFromTemplate([
    { label: "Ouvrir OpenRaphia", click: showMainWindow },
    { type: "separator" },
    { label: "Quitter", click: () => app.quit() }
  ]);
  menu.popup({ window: widgetWindow || undefined });
}

function showMainWindow() {
  if (!mainWindow) createMainWindow();
  mainWindow.show();
  mainWindow.focus();
  if (widgetWindow) widgetWindow.hide();
}

function expandWidget() {
  if (!widgetWindow) return;
  const display = screen.getDisplayMatching(widgetWindow.getBounds());
  const width = 360;
  const height = 490;
  const area = display.workArea;
  widgetWindow.isExpanded = true;
  widgetWindow.setBounds({
    x: area.x + area.width - width - 18,
    y: area.y + area.height - height - 24,
    width,
    height
  });
  widgetWindow.webContents.send("widget:expanded", true);
}

function collapseWidget() {
  if (!widgetWindow) return;
  widgetWindow.isExpanded = false;
  widgetWindow.setBounds({ ...widgetWindow.getBounds(), width: 104, height: 124 });
  widgetWindow.webContents.send("widget:expanded", false);
}

async function captureScreen() {
  const sources = await desktopCapturer.getSources({
    types: ["screen"],
    thumbnailSize: { width: 1280, height: 800 }
  });
  if (!sources.length) throw new Error("Aucun écran disponible pour la capture.");
  const primaryId = String(screen.getPrimaryDisplay().id);
  const source = sources.find((item) => item.display_id === primaryId) || sources[0];
  if (source.thumbnail.isEmpty()) throw new Error("La capture d'écran est vide ou a été refusée.");
  const image = source.thumbnail.toJPEG(72);
  const dimensions = source.thumbnail.getSize();
  return {
    dataUrl: `data:image/jpeg;base64,${image.toString("base64")}`,
    width: dimensions.width,
    height: dimensions.height
  };
}

function registerIpc() {
  ipcMain.handle("chat:get-history", () => chatHistory);
  ipcMain.handle("settings:get", () => ({
    endpoint: settings.endpoint,
    model: settings.model,
    computerAccess
  }));
  ipcMain.handle("settings:check-model", async () => {
    const url = new URL("/api/tags", settings.endpoint);
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(3000) });
      if (!response.ok) return { serverAvailable: false, modelAvailable: false };
      const result = await response.json();
      const modelAvailable = Array.isArray(result.models) &&
        result.models.some((model) => model.name === settings.model);
      return { serverAvailable: true, modelAvailable, model: settings.model };
    } catch {
      return { serverAvailable: false, modelAvailable: false, model: settings.model };
    }
  });
  ipcMain.handle("settings:save", (_event, value) => {
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      throw new Error("Les paramètres transmis sont invalides.");
    }
    const endpoint = validateLocalEndpoint(String(value.endpoint || ""));
    const model = String(value.model || "").trim();
    if (!model || model.length > 120) throw new Error("Indique un nom de modèle valide.");
    settings = { endpoint, model };
    fs.mkdirSync(path.dirname(settingsPath()), { recursive: true });
    fs.writeFileSync(settingsPath(), JSON.stringify(settings), { mode: 0o600 });
    sendToWindows("settings:saved", { model });
    return { endpoint, model };
  });
  ipcMain.handle("computer:set-access", (_event, enabled) => {
    if (typeof enabled !== "boolean") throw new Error("Le réglage d'accès ordinateur doit être un booléen.");
    computerAccess = enabled;
    sendToWindows("computer:access", computerAccess);
    return computerAccess;
  });
  ipcMain.handle("agent:send", async (_event, message) => {
    if (typeof message !== "string" || !message.trim() || message.length > 4000) {
      throw new Error("Le message doit contenir entre 1 et 4 000 caractères.");
    }
    if (agent.busy || agent.pending) {
      throw new Error("Termine ou refuse l'action en attente avant d'envoyer un message.");
    }
    const text = message;
    chatHistory.push({ role: "user", content: text });
    if (chatHistory.length > 50) chatHistory.shift();
    sendToWindows("chat:message", { role: "user", content: text });
    await agent.send(text);
  });
  ipcMain.handle("agent:approve", async () => {
    try {
      await agent.approve();
    } catch (error) {
      sendToWindows("app:error", error.message);
    }
  });
  ipcMain.handle("agent:reject", () => agent.reject());
  ipcMain.handle("window:minimize-to-widget", () => {
    if (mainWindow) mainWindow.hide();
    showWidget();
  });
  ipcMain.handle("window:toggle-widget", () => {
    if (!widgetWindow) return;
    if (widgetWindow.isExpanded) collapseWidget();
    else expandWidget();
  });
  ipcMain.handle("window:open-main", showMainWindow);
  ipcMain.handle("app:quit", () => app.quit());
}

app.whenReady().then(() => {
  try {
    readSettings();
  } catch (error) {
    dialog.showErrorBox("Paramètres locaux invalides", error.message);
    app.quit();
    return;
  }
  agent = new AgentSession({
    getSettings: () => ({ ...settings }),
    isComputerAccessEnabled: () => computerAccess,
    captureScreen,
    emit: (channel, payload) => {
      if (channel === "agent:message") {
        chatHistory.push(payload);
        if (chatHistory.length > 50) chatHistory.shift();
        sendToWindows("chat:message", payload);
      } else {
        sendToWindows(channel, payload);
      }
    }
  });
  registerIpc();
  createMainWindow();
  app.on("activate", showMainWindow);
});

app.on("before-quit", () => { app.isQuitting = true; });
app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
