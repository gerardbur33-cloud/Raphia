const path = require("node:path");
const fs = require("node:fs");
const {
  app,
  BrowserWindow,
  desktopCapturer,
  dialog,
  ipcMain,
  Menu,
  session,
  screen
} = require("electron");
const { AgentSession } = require("./agent");
const { validateLocalEndpoint } = require("./local-endpoint");
const { getOllamaStatus, listOllamaModels } = require("./ollama-status");
const { validateApiEndpoint, validateProviderConfig } = require("./provider-config");
const { getWidgetBounds } = require("./widget-layout");

let mainWindow;
let widgetWindow;
let widgetExpanded = false;
let computerAccess = false;
let chatHistory = [];
let apiKey = "";
let apiKeyEndpoint = "";
let settings = {
  provider: "local",
  endpoint: "http://127.0.0.1:11434/v1",
  model: "qwen3:1.7b",
  wakeWordEnabled: false
};
let agent;

const settingsPath = () => path.join(app.getPath("userData"), "settings.json");

function readSettings() {
  try {
    const saved = JSON.parse(fs.readFileSync(settingsPath(), "utf8"));
    settings = {
      provider: saved.provider === "api" ? "api" : "local",
      endpoint: saved.provider === "api"
        ? validateApiEndpoint(typeof saved.endpoint === "string" ? saved.endpoint : "https://api.openai.com/v1")
        : validateLocalEndpoint(typeof saved.endpoint === "string" ? saved.endpoint : settings.endpoint),
      model: typeof saved.model === "string" ? saved.model : settings.model,
      wakeWordEnabled: saved.wakeWordEnabled === true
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
    const area = screen.getPrimaryDisplay().workArea;
    widgetWindow = new BrowserWindow({
      ...getWidgetBounds(area, widgetExpanded),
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
    widgetWindow.webContents.on("did-finish-load", () => {
      widgetWindow.webContents.send("widget:expanded", widgetExpanded);
      widgetWindow.webContents.send("voice:state", settings.wakeWordEnabled);
    });
    widgetWindow.on("closed", () => { widgetWindow = null; });
    widgetWindow.webContents.on("context-menu", (event) => {
      event.preventDefault();
      showWidgetMenu();
    });
  }
  widgetWindow.setAlwaysOnTop(true);
  if (widgetExpanded) {
    widgetWindow.show();
    widgetWindow.focus();
  } else {
    widgetWindow.showInactive();
  }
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
  if (settings.wakeWordEnabled) showWidget();
  else if (widgetWindow) widgetWindow.hide();
}

function expandWidget() {
  if (!widgetWindow) return;
  const display = screen.getDisplayMatching(widgetWindow.getBounds());
  const area = display.workArea;
  widgetWindow.isExpanded = true;
  widgetExpanded = true;
  widgetWindow.setBounds(getWidgetBounds(area, true));
  widgetWindow.webContents.send("widget:expanded", true);
}

function collapseWidget() {
  if (!widgetWindow) return;
  widgetWindow.isExpanded = false;
  widgetExpanded = false;
  const area = screen.getDisplayMatching(widgetWindow.getBounds()).workArea;
  widgetWindow.setBounds(getWidgetBounds(area, false));
  widgetWindow.webContents.send("widget:expanded", false);
  widgetWindow.showInactive();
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
    provider: settings.provider,
    endpoint: settings.endpoint,
    model: settings.model,
    apiKeyAvailable: settings.provider === "api" && apiKeyEndpoint === settings.endpoint && Boolean(apiKey),
    computerAccess,
    wakeWordEnabled: settings.wakeWordEnabled
  }));
  ipcMain.handle("settings:check-model", async () => {
    if (settings.provider === "api") {
      return {
        state: "api-configured",
        title: "API sélectionnée",
        nextStep: "La connexion sera vérifiée lors du premier message.",
        model: settings.model
      };
    }
    return getOllamaStatus(settings.endpoint, settings.model);
  });
  ipcMain.handle("settings:list-models", (_event, endpoint) => {
    return listOllamaModels(validateLocalEndpoint(String(endpoint || "")));
  });
  ipcMain.handle("settings:save", (_event, value) => {
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      throw new Error("Les paramètres transmis sont invalides.");
    }
    const config = validateProviderConfig(value);
    if (config.provider === "api" && value.apiConsent !== true) {
      throw new Error("Confirme explicitement l'envoi des demandes au fournisseur API.");
    }
    if (typeof value.clearApiKey !== "boolean") {
      throw new Error("Le réglage de la clé API est invalide.");
    }
    if (agent.busy || agent.pending) {
      throw new Error("Termine ou refuse l'action en attente avant de changer de fournisseur.");
    }
    if (config.apiKey) {
      apiKey = config.apiKey;
      apiKeyEndpoint = config.endpoint;
    } else if (value.clearApiKey || config.provider !== "api" ||
        (apiKeyEndpoint && apiKeyEndpoint !== config.endpoint)) {
      apiKey = "";
      apiKeyEndpoint = "";
    }
    const providerChanged = settings.provider !== config.provider || settings.endpoint !== config.endpoint;
    if (providerChanged) {
      agent.resetConversation();
      chatHistory = [];
      sendToWindows("chat:reset");
    }
    settings = { ...settings, provider: config.provider, endpoint: config.endpoint, model: config.model };
    fs.mkdirSync(path.dirname(settingsPath()), { recursive: true });
    fs.writeFileSync(settingsPath(), JSON.stringify(settings), { mode: 0o600 });
    sendToWindows("settings:saved", { provider: settings.provider, model: settings.model });
    return { provider: settings.provider, endpoint: config.endpoint, model: config.model };
  });
  ipcMain.handle("computer:set-access", (_event, enabled) => {
    if (typeof enabled !== "boolean") throw new Error("Le réglage d'accès ordinateur doit être un booléen.");
    computerAccess = enabled;
    sendToWindows("computer:access", computerAccess);
    return computerAccess;
  });
  ipcMain.handle("voice:set-enabled", (_event, enabled) => {
    if (typeof enabled !== "boolean") throw new Error("Le réglage vocal doit être un booléen.");
    settings = { ...settings, wakeWordEnabled: enabled };
    fs.mkdirSync(path.dirname(settingsPath()), { recursive: true });
    fs.writeFileSync(settingsPath(), JSON.stringify(settings), { mode: 0o600 });
    if (enabled) showWidget();
    sendToWindows("voice:state", enabled);
    return enabled;
  });
  ipcMain.handle("window:widget-state", () => widgetExpanded);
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
  session.defaultSession.setPermissionCheckHandler((webContents, permission) =>
    permission === "media" && Boolean(webContents?.getURL().startsWith("file://"))
  );
  session.defaultSession.setPermissionRequestHandler((webContents, permission, callback, details) => {
    const localApp = Boolean(webContents?.getURL().startsWith("file://"));
    const audioOnly = !details?.mediaTypes || details.mediaTypes.includes("audio");
    callback(permission === "media" && localApp && audioOnly);
  });
  agent = new AgentSession({
    getSettings: () => ({
      ...settings,
      apiKey: settings.provider === "api" && apiKeyEndpoint === settings.endpoint ? apiKey : ""
    }),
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
  if (settings.wakeWordEnabled) showWidget();
  app.on("activate", showMainWindow);
});

app.on("before-quit", () => { app.isQuitting = true; });
app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
