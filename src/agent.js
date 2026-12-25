const SYSTEM_PROMPT = `Tu es OpenRaphia, un assistant de bureau francophone, précis et utile.
Tu peux observer l'écran et proposer des actions simples quand l'accès ordinateur est activé.
IMPORTANT : ne prétends jamais avoir effectué une action avant son approbation explicite et son exécution.
Une seule action est présentée à l'utilisateur à la fois; explique brièvement l'objectif de chaque action.
Les captures d'écran approuvées sont transmises uniquement au fournisseur IA configuré par l'utilisateur.
Avant un clic, observe l'écran dans la demande en cours; après chaque action qui peut modifier l'écran, observe-le à nouveau.
N'essaie jamais de contourner les permissions de l'application ou du système.`;

const KEY_NAMES = {
  ENTER: "enter",
  TAB: "tab",
  ESCAPE: "escape",
  SPACE: "space",
  BACKSPACE: "backspace",
  DELETE: "delete",
  ARROW_UP: "up",
  ARROW_DOWN: "down",
  ARROW_LEFT: "left",
  ARROW_RIGHT: "right"
};

const TOOL_DEFINITIONS = [
  {
    type: "function",
    function: {
      name: "inspect_screen",
      description: "Capturer l'écran principal pour comprendre ce qui est affiché.",
      parameters: { type: "object", properties: {}, additionalProperties: false }
    }
  },
  {
    type: "function",
    function: {
      name: "click_screen",
      description: "Cliquer une fois à un point de la capture d'écran approuvée.",
      parameters: {
        type: "object",
        properties: {
          x: { type: "integer", description: "Coordonnée horizontale en pixels dans la dernière capture." },
          y: { type: "integer", description: "Coordonnée verticale en pixels dans la dernière capture." }
        },
        required: ["x", "y"],
        additionalProperties: false
      }
    }
  },
  {
    type: "function",
    function: {
      name: "type_text",
      description: "Saisir du texte dans le champ actuellement sélectionné.",
      parameters: {
        type: "object",
        properties: { text: { type: "string", maxLength: 500 } },
        required: ["text"],
        additionalProperties: false
      }
    }
  },
  {
    type: "function",
    function: {
      name: "press_key",
      description: "Appuyer une fois sur une touche autorisée du clavier.",
      parameters: {
        type: "object",
        properties: { key: { type: "string", enum: Object.keys(KEY_NAMES) } },
        required: ["key"],
        additionalProperties: false
      }
    }
  }
];

const TOOL_NAMES = new Set(TOOL_DEFINITIONS.map((tool) => tool.function.name));

function parseArguments(raw) {
  let value;
  try {
    value = JSON.parse(raw || "{}");
  } catch {
    throw new Error("La proposition de l'agent n'est pas un JSON valide.");
  }
  if (!value || Array.isArray(value) || typeof value !== "object") {
    throw new Error("La proposition de l'agent a un format invalide.");
  }
  return value;
}

function validateToolCall(call) {
  if (!call || typeof call.id !== "string" || !call.id || typeof call.function?.name !== "string") {
    throw new Error("La proposition d'action du modèle est incomplète.");
  }
  const { name } = call.function;
  if (!TOOL_NAMES.has(name)) throw new Error("Le modèle a proposé une action non autorisée.");
  const args = parseArguments(call.function.arguments);
  const allowedFields = {
    inspect_screen: [],
    click_screen: ["x", "y"],
    type_text: ["text"],
    press_key: ["key"]
  }[name];
  if (Object.keys(args).some((key) => !allowedFields.includes(key))) {
    throw new Error("La proposition d'action contient des paramètres non autorisés.");
  }
  if (name === "click_screen" && ![args.x, args.y].every(Number.isInteger)) {
    throw new Error("Le modèle a proposé des coordonnées de clic invalides.");
  }
  if (name === "type_text" && (typeof args.text !== "string" || args.text.length > 500)) {
    throw new Error("Le texte proposé est invalide ou trop long.");
  }
  if (name === "press_key" && !Object.hasOwn(KEY_NAMES, args.key)) {
    throw new Error("Le modèle a proposé une touche non autorisée.");
  }
  return { id: call.id, name, args };
}

function describeAction(name, args) {
  if (name === "inspect_screen") return "Observer l'écran principal. La capture sera transmise au serveur IA local configuré.";
  if (name === "click_screen") return `Cliquer sur l'écran aux coordonnées (${args.x}, ${args.y}).`;
  if (name === "type_text") return `Saisir ce texte dans le champ actif : « ${args.text} »`;
  if (name === "press_key") return `Appuyer sur la touche ${args.key}.`;
  return "Action non reconnue.";
}

class AgentSession {
  constructor({ getSettings, isComputerAccessEnabled, captureScreen, emit }) {
    this.getSettings = getSettings;
    this.isComputerAccessEnabled = isComputerAccessEnabled;
    this.captureScreen = captureScreen;
    this.emit = emit;
    this.messages = [{ role: "system", content: SYSTEM_PROMPT }];
    this.pending = null;
    this.pendingQueue = [];
    this.pendingSkipped = [];
    this.pendingImages = [];
    this.busy = false;
    this.actionsThisTurn = 0;
    this.lastScreenSize = null;
  }

  async send(text) {
    if (this.busy || this.pending) throw new Error("Termine ou refuse l'action en attente avant d'envoyer un message.");
    const content = text.trim();
    if (!content) throw new Error("Le message ne peut pas être vide.");
    if (content.length > 4000) throw new Error("Le message est trop long (maximum 4 000 caractères).");
    if (this.messages.length > 32) this.messages = [this.messages[0]];
    this.actionsThisTurn = 0;
    this.lastScreenSize = null;
    this.messages.push({ role: "user", content });
    this.busy = true;
    this.emit("agent:status", "thinking");
    await this.requestNext();
  }

  resetConversation() {
    this.messages = [this.messages[0]];
    this.actionsThisTurn = 0;
    this.lastScreenSize = null;
  }

  async requestNext() {
    const settings = this.getSettings();
    const endpoint = `${settings.endpoint.replace(/\/+$/, "")}/chat/completions`;
    const body = {
      model: settings.model,
      messages: this.messages,
      tools: this.isComputerAccessEnabled() ? TOOL_DEFINITIONS : [],
      tool_choice: this.isComputerAccessEnabled() ? "auto" : "none"
    };
    let response;
    try {
      response = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(settings.provider === "api" && settings.apiKey
            ? { Authorization: `Bearer ${settings.apiKey}` }
            : {})
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(60000)
      });
    } catch (error) {
      this.busy = false;
      this.emit("agent:status", "idle");
      const detail = error.name === "TimeoutError"
        ? "La génération a dépassé le délai de 60 secondes."
        : error.message;
      const provider = settings.provider === "api" ? "l'API configurée" : "Ollama local";
      throw new Error(`Impossible de joindre ${provider} : ${detail}. Vérifie l'adresse et ta connexion.`);
    }
    if (!response.ok) {
      this.busy = false;
      this.emit("agent:status", "idle");
      let detail = "";
      try {
        const errorResult = await response.json();
        if (typeof errorResult?.error?.message === "string") detail = ` ${errorResult.error.message}`;
      } catch {
        // The HTTP status remains useful even when an error body is not JSON.
      }
      throw new Error(`Le fournisseur IA a répondu avec le statut ${response.status}.${detail}`);
    }
    let result;
    try {
      result = await response.json();
    } catch {
      this.busy = false;
      this.emit("agent:status", "idle");
      throw new Error("Le fournisseur IA a renvoyé une réponse JSON invalide.");
    }
    const assistant = result?.choices?.[0]?.message;
    if (!assistant) {
      this.busy = false;
      this.emit("agent:status", "idle");
      throw new Error("La réponse du fournisseur IA ne contient aucun message.");
    }
    this.messages.push(assistant);
    const calls = assistant.tool_calls || [];
    if (calls.length) {
      try {
        const parsedCalls = calls.map(validateToolCall);
        this.pendingQueue = parsedCalls.slice(0, 1);
        this.pendingSkipped = parsedCalls.slice(1);
      } catch (error) {
        this.messages.pop();
        this.busy = false;
        this.emit("agent:status", "idle");
        throw error;
      }
      this.busy = false;
      this.publishNextApproval();
      return;
    }
    const answer = typeof assistant.content === "string" ? assistant.content : "";
    if (!calls.length && !answer.trim()) {
      this.messages.pop();
      this.busy = false;
      this.emit("agent:status", "idle");
      throw new Error("Le modèle a renvoyé une réponse vide. Vérifie le modèle sélectionné et réessaie.");
    }
    if (answer.trim()) this.emit("agent:message", { role: "assistant", content: answer });
    this.actionsThisTurn = 0;
    this.busy = false;
    this.emit("agent:status", "idle");
  }

  publishNextApproval() {
    if (this.actionsThisTurn >= 8) {
      for (const call of [...this.pendingQueue, ...this.pendingSkipped]) {
        this.messages.push({
          role: "tool",
          tool_call_id: call.id,
          content: "Action non exécutée : limite de huit actions par demande atteinte."
        });
      }
      this.pendingQueue = [];
      this.pendingSkipped = [];
      this.messages.push(...this.pendingImages);
      this.pendingImages = [];
      this.messages.push({ role: "user", content: "Arrête les actions ordinateur et résume ce qui a été fait." });
      this.busy = true;
      this.requestNext().catch((error) => this.fail(error));
      return;
    }
    this.pending = this.pendingQueue.shift();
    if (!this.pending) {
      this.busy = true;
      this.requestNext().catch((error) => this.fail(error));
      return;
    }
    this.emit("agent:approval", {
      name: this.pending.name,
      description: describeAction(this.pending.name, this.pending.args)
    });
    this.emit("agent:status", "approval");
  }

  async approve() {
    if (!this.pending) throw new Error("Aucune action n'attend d'approbation.");
    if (!this.isComputerAccessEnabled()) throw new Error("L'accès ordinateur a été désactivé.");
    const action = this.pending;
    this.pending = null;
    this.busy = true;
    this.emit("agent:approval", null);
    this.emit("agent:status", "working");
    this.actionsThisTurn += 1;
    let result;
    try {
      result = await this.execute(action.name, action.args);
    } catch (error) {
      result = { content: `Action non exécutée : ${error.message}` };
    }
    this.messages.push({ role: "tool", tool_call_id: action.id, content: result.content });
    if (result.dataUrl) {
      this.emit("screen:captured", { dataUrl: result.dataUrl, width: result.width, height: result.height });
      this.pendingImages.push({
        role: "user",
        content: [
          { type: "text", text: `Voici la capture autorisée de l'écran, de ${result.width} × ${result.height} pixels.` },
          { type: "image_url", image_url: { url: result.dataUrl } }
        ]
      });
    }
    for (const skippedAction of this.pendingSkipped) {
      this.messages.push({
        role: "tool",
        tool_call_id: skippedAction.id,
        content: "Cette action parallèle n'a pas été exécutée. Reconsidère-la après avoir analysé les résultats de l'action approuvée."
      });
    }
    this.pendingSkipped = [];
    if (this.pendingQueue.length) {
      this.busy = false;
      this.publishNextApproval();
      return;
    }
    this.messages.push(...this.pendingImages);
    this.pendingImages = [];
    this.emit("agent:status", "thinking");
    try {
      await this.requestNext();
    } catch (error) {
      this.fail(error);
    }
  }

  reject() {
    if (!this.pending) return false;
    const action = this.pending;
    this.messages.push({
      role: "tool",
      tool_call_id: action.id,
      content: "L'utilisateur a refusé cette action. Ne la répète pas; demande-lui comment continuer."
    });
    for (const queuedAction of this.pendingQueue) {
      this.messages.push({
        role: "tool",
        tool_call_id: queuedAction.id,
        content: "L'utilisateur a refusé la séquence. Cette action n'a pas été exécutée."
      });
    }
    this.pendingQueue = [];
    for (const skippedAction of this.pendingSkipped) {
      this.messages.push({
        role: "tool",
        tool_call_id: skippedAction.id,
        content: "L'utilisateur a refusé la séquence. Cette action n'a pas été exécutée."
      });
    }
    this.pendingSkipped = [];
    this.messages.push(...this.pendingImages);
    this.pendingImages = [];
    this.pending = null;
    this.emit("agent:approval", null);
    this.emit("agent:status", "idle");
    this.emit("agent:message", { role: "assistant", content: "Action refusée. Dis-moi si tu souhaites essayer une autre approche." });
    this.actionsThisTurn = 0;
    this.busy = false;
    return true;
  }

  async execute(name, args) {
    if (name === "inspect_screen") {
      const capture = await this.captureScreen();
      this.lastScreenSize = { width: capture.width, height: capture.height };
      return { ...capture, content: `Capture effectuée (${capture.width} × ${capture.height} pixels).` };
    }
    if (name === "click_screen") {
      const { x, y } = args;
      const captureSize = this.lastScreenSize;
      if (![x, y].every(Number.isInteger) || !captureSize ||
          x < 0 || y < 0 || x >= captureSize.width || y >= captureSize.height) {
        throw new Error("Les coordonnées de clic sont hors de la capture ou invalides.");
      }
      const displaySize = require("electron").screen.getPrimaryDisplay().size;
      const { libnut } = require("@nut-tree-fork/libnut/dist/import_libnut");
      const scaledX = Math.round(x * displaySize.width / captureSize.width);
      const scaledY = Math.round(y * displaySize.height / captureSize.height);
      libnut.moveMouse(scaledX, scaledY);
      libnut.mouseClick("left");
      this.lastScreenSize = null;
      return { content: `Clic effectué à (${x}, ${y}) sur la capture.` };
    }
    if (name === "type_text") {
      if (typeof args.text !== "string" || args.text.length > 500) throw new Error("Le texte est invalide ou trop long.");
      const { libnut } = require("@nut-tree-fork/libnut/dist/import_libnut");
      libnut.typeString(args.text);
      this.lastScreenSize = null;
      return { content: "Texte saisi." };
    }
    if (name === "press_key") {
      const key = KEY_NAMES[args.key];
      if (!key) throw new Error("Cette touche n'est pas autorisée.");
      const { libnut } = require("@nut-tree-fork/libnut/dist/import_libnut");
      libnut.keyTap(key);
      this.lastScreenSize = null;
      return { content: `Touche ${args.key} envoyée.` };
    }
    throw new Error("Cette action n'est pas autorisée.");
  }

  fail(error) {
    this.busy = false;
    this.actionsThisTurn = 0;
    this.pending = null;
    this.pendingQueue = [];
    this.pendingSkipped = [];
    this.emit("agent:approval", null);
    this.emit("agent:status", "idle");
    this.emit("app:error", error.message);
  }
}

module.exports = { AgentSession };
