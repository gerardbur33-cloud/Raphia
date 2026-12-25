const $ = (selector) => document.querySelector(selector);
const chat = $("#chat");
const widgetMessages = $("#widget-messages");
const toast = $("#toast");
const statusText = $("#status-text");
const { extractWakeCommand } = window.RaphiaWakeWord;
let busy = false;
let toastTimer;
let voiceEnabled = false;
let wakeArmed = false;
let recognition;
let recognitionRestart;
let wakeTimeout;
let widgetExpanded = false;
let speechMuted = true;

function escapeText(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[character]);
}

function appendMessage(role, content) {
  const safe = escapeText(content);
  for (const target of [chat, widgetMessages]) {
    const row = document.createElement("article");
    row.className = `message ${role === "user" ? "user-message" : "assistant-message"}`;
    row.innerHTML = `<span class="message-avatar">${role === "user" ? "VOUS" : "OR"}</span><div class="message-content">${safe.replace(/\n/g, "<br>")}</div>`;
    target.append(row);
    target.scrollTop = target.scrollHeight;
  }
}

function showToast(message) {
  toast.textContent = message;
  toast.classList.remove("hidden");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.add("hidden"), 5000);
}

function setBusy(next) {
  busy = next;
  $("#send").disabled = next;
  $("#widget-send").disabled = next;
  $("#message").disabled = next;
  $("#widget-message").disabled = next;
}

async function sendFrom(input) {
  const text = input.value.trim();
  if (!text || busy) return;
  input.value = "";
  setBusy(true);
  try {
    await window.raphia.sendMessage(text);
  } catch (error) {
    showToast(error.message);
    setBusy(false);
  }
}

function wireComposer(inputSelector, buttonSelector) {
  const input = $(inputSelector);
  $(buttonSelector).addEventListener("click", () => sendFrom(input));
  input.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      sendFrom(input);
    }
  });
}

function setApproval(payload) {
  const isWidget = window.raphia.isWidget;
  const mainApproval = $("#approval");
  const widgetApproval = $("#widget-approval");
  if (!payload) {
    mainApproval.classList.add("hidden");
    widgetApproval.classList.add("hidden");
    return;
  }
  $("#approval-description").textContent = payload.description;
  $("#widget-approval-description").textContent = payload.description;
  mainApproval.classList.remove("hidden");
  widgetApproval.classList.remove("hidden");
  if (isWidget) openWidgetForActivity();
  setBusy(true);
}

$("#approve-action").addEventListener("click", () => window.raphia.approveAction());
$("#widget-approve").addEventListener("click", () => window.raphia.approveAction());
$("#reject-action").addEventListener("click", () => window.raphia.rejectAction());
$("#widget-reject").addEventListener("click", () => window.raphia.rejectAction());
wireComposer("#message", "#send");
wireComposer("#widget-message", "#widget-send");

$("#minimize").addEventListener("click", () => window.raphia.minimizeToWidget());
$("#quit").addEventListener("click", () => window.raphia.minimizeToWidget());
$("#settings-open").addEventListener("click", () => openSettings());
$("#settings-shortcut").addEventListener("click", () => openSettings());
$("#settings-close").addEventListener("click", () => $("#settings-dialog").close());
$("#settings-cancel").addEventListener("click", () => $("#settings-dialog").close());
$("#widget-open-app").addEventListener("click", () => window.raphia.openMainWindow());
$("#widget-collapse").addEventListener("click", () => window.raphia.toggleWidget());
$("#widget-island-open-chat").addEventListener("click", () => window.raphia.toggleWidget());
$("#widget-mic-toggle").addEventListener("click", () => toggleVoice(!voiceEnabled));
$("#model-list").addEventListener("change", (event) => {
  if (event.target.value) $("#model").value = event.target.value;
});
$("#model-refresh").addEventListener("click", refreshModelList);
$("#provider").addEventListener("change", () => configureProviderFields($("#provider").value, true));
$("#clear-api-key").addEventListener("change", (event) => {
  $("#api-key").disabled = event.target.checked;
});
$("#widget-audio-toggle").addEventListener("click", () => {
  if (speechMuted && !getLocalVoice()) {
    showToast("Aucune voix française hors ligne n’est installée. Aucune voix en ligne ne sera utilisée.");
    return;
  }
  setSpeechMuted(!speechMuted);
});
$("#voice-access").addEventListener("change", (event) => toggleVoice(event.target.checked));
$("#computer-access").addEventListener("change", async (event) => {
  try {
    const enabled = await window.raphia.setComputerAccess(event.target.checked);
    $("#access-state").textContent = enabled ? "Activé · approbation requise" : "Désactivé";
  } catch (error) {
    event.target.checked = false;
    showToast(error.message);
  }
});

$("#settings-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  $("#settings-error").classList.add("hidden");
  const provider = $("#provider").value;
  if (provider === "api" && !$("#api-consent").checked) {
    $("#settings-error").textContent = "Confirme d'abord que tu acceptes l'envoi au fournisseur API.";
    $("#settings-error").classList.remove("hidden");
    return;
  }
  try {
    const result = await window.raphia.saveSettings({
      provider,
      endpoint: $("#endpoint").value,
      model: $("#model").value,
      apiKey: provider === "api" ? $("#api-key").value : "",
      apiConsent: provider === "api" && $("#api-consent").checked,
      clearApiKey: provider === "api" && $("#clear-api-key").checked
    });
    $("#settings-dialog").close();
    $("#api-key").value = "";
    $("#clear-api-key").checked = false;
    showToast(`${result.provider === "api" ? "API" : "Modèle local"} « ${result.model} » enregistré.`);
    updateModelStatus();
  } catch (error) {
    $("#settings-error").textContent = error.message;
    $("#settings-error").classList.remove("hidden");
  }
});

function configureProviderFields(provider, resetDefaults = false) {
  const isApi = provider === "api";
  const endpoint = $("#endpoint");
  const model = $("#model");
  if (resetDefaults) {
    if (isApi && endpoint.value.startsWith("http://")) {
      endpoint.value = "https://api.openai.com/v1";
    } else if (!isApi && endpoint.value.startsWith("https://")) {
      endpoint.value = "http://127.0.0.1:11434/v1";
    }
    if (isApi && model.value === "qwen3:1.7b") model.value = "gpt-4o-mini";
    else if (!isApi && model.value === "gpt-4o-mini") model.value = "qwen3:1.7b";
  }
  $("#endpoint-label").textContent = isApi ? "URL de base de l'API compatible OpenAI" : "Adresse locale d'Ollama";
  $("#api-key-section").classList.toggle("hidden", !isApi);
  $("#api-privacy").classList.toggle("hidden", !isApi);
  $("#local-model-picker").classList.toggle("hidden", isApi);
  $("#local-model-help").classList.toggle("hidden", isApi);
  $("#model-list-status").classList.toggle("hidden", isApi);
  $("#model-list-status").textContent = "Le modèle reste modifiable manuellement.";
  $("#model").placeholder = isApi ? "ex. gpt-4o-mini" : "qwen3:1.7b";
  $("#api-consent").checked = false;
}

async function openSettings() {
  try {
    const settings = await window.raphia.getSettings();
    $("#provider").value = settings.provider || "local";
    configureProviderFields(settings.provider || "local");
    $("#endpoint").value = settings.endpoint;
    $("#model").value = settings.model;
    $("#api-key").value = "";
    $("#api-key").disabled = false;
    $("#clear-api-key").checked = false;
    $("#clear-api-key-label").classList.toggle("hidden", !settings.apiKeyAvailable);
    $("#computer-access").checked = settings.computerAccess;
    $("#access-state").textContent = settings.computerAccess ? "Activé · approbation requise" : "Désactivé";
    $("#settings-dialog").showModal();
    if (settings.provider !== "api") void refreshModelList();
  } catch (error) {
    showToast(error.message);
  }
}

async function updateModelStatus() {
  try {
    const status = await window.raphia.checkLocalModel();
    $("#model-status").textContent = status.title;
    $("#model-next-step").textContent = status.nextStep;
    const dot = $("#model-dot");
    const heroDot = $("#status-dot");
    dot.classList.remove("offline", "missing", "invalid");
    heroDot.classList.remove("offline", "missing", "invalid", "pending");
    if (status.state === "api-configured") {
      dot.classList.add("missing");
      heroDot.classList.add("pending");
      statusText.textContent = "API à vérifier au premier message";
      return;
    }
    if (status.state === "unavailable") {
      dot.classList.add("offline");
      heroDot.classList.add("offline");
      statusText.textContent = "Ollama est indisponible";
    } else if (status.state === "model-missing") {
      dot.classList.add("missing");
      heroDot.classList.add("missing");
      statusText.textContent = `Modèle ${status.model} absent`;
    } else if (status.state === "invalid-response") {
      dot.classList.add("invalid");
      heroDot.classList.add("invalid");
      statusText.textContent = "Réponse Ollama invalide";
    } else {
      statusText.textContent = "Prêt à discuter";
    }
  } catch (error) {
    $("#model-status").textContent = "État Ollama inconnu";
    $("#model-next-step").textContent = "Impossible de vérifier le modèle.";
    $("#status-dot").classList.remove("pending");
    $("#status-dot").classList.add("invalid");
    statusText.textContent = "Vérification Ollama impossible";
    showToast(error.message);
  }
}

function setVoiceStatus(text, active = voiceEnabled) {
  const islandStatus = $("#widget-voice-indicator");
  const detailedStatus = $("#widget-voice-state");
  const island = $("#widget-island");
  const microphone = $("#widget-mic-toggle");
  const voiceLabel = $("#voice-state");
  const voiceSetting = $("#voice-access");
  if (islandStatus) {
    islandStatus.textContent = text;
    islandStatus.classList.toggle("listening", active);
  }
  if (detailedStatus) detailedStatus.textContent = text;
  island?.classList.toggle("listening", active);
  if (microphone) {
    microphone.setAttribute("aria-pressed", String(active));
    microphone.setAttribute("aria-label", active ? "Désactiver l’écoute locale" : "Activer l’écoute locale");
  }
  if (voiceLabel) voiceLabel.textContent = active ? "Écoute locale activée" : "Désactivé";
  if (voiceSetting) voiceSetting.checked = active;
}

async function refreshModelList() {
  const select = $("#model-list");
  const message = $("#model-list-status");
  const endpoint = $("#endpoint").value || "http://127.0.0.1:11434/v1";
  select.disabled = true;
  message.textContent = "Recherche des modèles Ollama…";
  try {
    const models = await window.raphia.listModels(endpoint);
    select.replaceChildren(new Option("Choisir un modèle détecté…", ""));
    for (const model of models) select.add(new Option(model, model));
    message.textContent = models.length
      ? `${models.length} modèle${models.length === 1 ? "" : "s"} local${models.length === 1 ? "" : "aux"} détecté${models.length === 1 ? "" : "s"}.`
      : "Aucun modèle installé. Tu peux saisir son nom manuellement.";
  } catch (error) {
    select.replaceChildren(new Option("Liste indisponible", ""));
    message.textContent = `Impossible de charger la liste : ${error.message}`;
  } finally {
    select.disabled = false;
  }
}

function getLocalVoice() {
  const voices = window.speechSynthesis?.getVoices() || [];
  return voices.find((voice) => voice.localService && String(voice.lang || "").toLowerCase().startsWith("fr")) ||
    voices.find((voice) => voice.localService) ||
    null;
}

function setSpeechMuted(muted) {
  speechMuted = muted;
  const button = $("#widget-audio-toggle");
  button.setAttribute("aria-pressed", String(muted));
  button.setAttribute("aria-label", muted ? "Activer la voix locale" : "Mettre la voix locale en sourdine");
  button.querySelector(".speaker-muted").classList.toggle("hidden", !muted);
  button.querySelector(".speaker-active").classList.toggle("hidden", muted);
  $("#widget-audio-status").textContent = muted ? "Voix locale en sourdine" : "Réponses vocales locales activées";
  if (muted) window.speechSynthesis?.cancel();
}

function speakLocally(text) {
  if (speechMuted || !text.trim() || !window.speechSynthesis || !window.SpeechSynthesisUtterance) return;
  const voice = getLocalVoice();
  if (!voice) {
    setSpeechMuted(true);
    showToast("Aucune voix française hors ligne n’est installée. Aucune voix en ligne ne sera utilisée.");
    return;
  }
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.voice = voice;
  utterance.lang = voice.lang;
  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(utterance);
}

function expandWidgetForActivity() {
  if (!window.raphia.isWidget || widgetExpanded) return;
  widgetExpanded = true;
  window.raphia.toggleWidget().catch((error) => {
    widgetExpanded = false;
    showToast(error.message);
  });
}

function openWidgetForActivity() {
  if (window.raphia.isWidget) expandWidgetForActivity();
  else window.raphia.minimizeToWidget();
}

function stopWakeRecognition() {
  clearTimeout(recognitionRestart);
  clearTimeout(wakeTimeout);
  wakeArmed = false;
  if (recognition) {
    recognition.onend = null;
    recognition.onerror = null;
    recognition.onresult = null;
    try { recognition.stop(); } catch {}
    recognition = null;
  }
}

function armWakeTimeout() {
  clearTimeout(wakeTimeout);
  wakeTimeout = setTimeout(() => {
    wakeArmed = false;
    setVoiceStatus("J’écoute · dis « Raphia »", true);
    if (window.raphia.isWidget) {
      if (widgetExpanded) window.raphia.toggleWidget();
    }
  }, 10000);
}

async function submitVoiceCommand(command) {
  const message = command.trim();
  if (!message || busy) return;
  clearTimeout(wakeTimeout);
  wakeArmed = false;
  $("#widget-voice-indicator").textContent = `J’ai entendu : ${message.slice(0, 42)}`;
  if (window.raphia.isWidget) expandWidgetForActivity();
  try {
    await window.raphia.sendMessage(message);
  } catch (error) {
    showToast(error.message);
    setBusy(false);
  }
}

function handleRecognitionResult(event) {
  let finalTranscript = "";
  let interimTranscript = "";
  for (let index = event.resultIndex; index < event.results.length; index += 1) {
    const result = event.results[index];
    if (result.isFinal) finalTranscript += `${result[0].transcript} `;
    else interimTranscript += `${result[0].transcript} `;
  }

  if (!wakeArmed && extractWakeCommand(interimTranscript)) {
    wakeArmed = true;
    setVoiceStatus("Oui ? Je t’écoute…", true);
    expandWidgetForActivity();
    armWakeTimeout();
  }
  if (!finalTranscript.trim()) return;

  const wake = extractWakeCommand(finalTranscript);
  if (wake) {
    wakeArmed = true;
    setVoiceStatus("Oui ? Je t’écoute…", true);
    expandWidgetForActivity();
    if (wake.command) submitVoiceCommand(wake.command);
    else armWakeTimeout();
    return;
  }
  if (wakeArmed) submitVoiceCommand(finalTranscript);
}

function startWakeRecognition() {
  if (!voiceEnabled || !window.raphia.isWidget || recognition) return;
  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!Recognition) {
    setVoiceStatus("Reconnaissance locale indisponible", false);
    showToast("Cette version d’Electron ne prend pas en charge la reconnaissance vocale locale. Aucune dictée cloud ne sera utilisée.");
    voiceEnabled = false;
    void window.raphia.setVoiceEnabled(false);
    return;
  }

  recognition = new Recognition();
  if (!("processLocally" in recognition)) {
    recognition = null;
    voiceEnabled = false;
    setVoiceStatus("Reconnaissance locale indisponible", false);
    showToast("Cette version d’Electron ne garantit pas la reconnaissance locale. Aucune dictée cloud ne sera utilisée.");
    void window.raphia.setVoiceEnabled(false);
    return;
  }
  recognition.lang = "fr-FR";
  recognition.continuous = true;
  recognition.interimResults = true;
  recognition.maxAlternatives = 1;
  recognition.processLocally = true;
  recognition.onresult = handleRecognitionResult;
  recognition.onerror = (event) => {
    if (event.error === "no-speech" || event.error === "aborted") return;
    if (event.error === "not-allowed" || event.error === "service-not-allowed") {
      setVoiceStatus("Micro refusé · réactive l’écoute", false);
      showToast("Autorise le microphone dans les réglages système puis réactive l’écoute locale.");
      voiceEnabled = false;
      void window.raphia.setVoiceEnabled(false);
      return;
    }
    if (event.error === "language-not-supported") {
      setVoiceStatus("Modèle vocal français indisponible", false);
      showToast("Le modèle vocal français hors ligne n’est pas installé dans Electron.");
      voiceEnabled = false;
      void window.raphia.setVoiceEnabled(false);
      return;
    }
    if (event.error === "audio-capture" || event.error === "network") {
      setVoiceStatus("Reconnaissance locale interrompue", false);
      showToast("La reconnaissance vocale locale a été interrompue. Vérifie le microphone et le modèle français hors ligne.");
      voiceEnabled = false;
      void window.raphia.setVoiceEnabled(false);
    }
  };
  recognition.onend = () => {
    recognition = null;
    if (voiceEnabled) {
      clearTimeout(recognitionRestart);
      recognitionRestart = setTimeout(startWakeRecognition, 500);
    }
  };
  try {
    recognition.start();
    setVoiceStatus("J’écoute · dis « Raphia »", true);
  } catch (error) {
    recognition = null;
    voiceEnabled = false;
    setVoiceStatus("Microphone indisponible", false);
    showToast(`Impossible de démarrer l’écoute locale : ${error.message}`);
    void window.raphia.setVoiceEnabled(false);
  }
}

async function prepareLocalSpeechModel(Recognition) {
  if (typeof Recognition.available !== "function") {
    throw new Error("Cette version d’Electron ne fournit pas de reconnaissance vocale locale.");
  }
  if (!("processLocally" in new Recognition())) {
    throw new Error("Cette version d’Electron ne garantit pas la reconnaissance vocale locale.");
  }
  let availability = await Recognition.available({ langs: ["fr-FR"], processLocally: true });
  if (availability === "unavailable") {
    throw new Error("Le modèle vocal français hors ligne n’est pas disponible sur cet appareil.");
  }
  if (availability !== "available") {
    if (typeof Recognition.install !== "function") {
      throw new Error("Le modèle vocal français doit être installé par Chromium, mais cette version ne prend pas en charge son installation.");
    }
    const installed = await Recognition.install({ langs: ["fr-FR"] });
    if (!installed) throw new Error("L’installation du modèle vocal français a échoué.");
    availability = await Recognition.available({ langs: ["fr-FR"], processLocally: true });
    if (availability !== "available") throw new Error("Le modèle vocal français local ne s’est pas activé après son installation.");
  }
}

async function toggleVoice(enabled) {
  if (!enabled) {
    voiceEnabled = false;
    stopWakeRecognition();
    try {
      await window.raphia.setVoiceEnabled(false);
      setVoiceStatus("Écoute désactivée", false);
    } catch (error) {
      showToast(error.message);
    }
    return;
  }

  try {
    const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Recognition) throw new Error("Cette version d’Electron ne prend pas en charge la reconnaissance vocale.");
    setVoiceStatus("Vérification du modèle vocal local…", true);
    await prepareLocalSpeechModel(Recognition);
    if (navigator.mediaDevices?.getUserMedia) {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      stream.getTracks().forEach((track) => track.stop());
    } else {
      throw new Error("L’accès microphone n’est pas disponible.");
    }
    voiceEnabled = true;
    await window.raphia.setVoiceEnabled(true);
    setVoiceStatus("Préparation de l’écoute locale…", true);
    if (window.raphia.isWidget) startWakeRecognition();
  } catch (error) {
    voiceEnabled = false;
    setVoiceStatus("Écoute désactivée", false);
    $("#voice-access").checked = false;
    showToast(error.message);
    if (error.name === "NotAllowedError" || error.name === "NotFoundError") {
      try { await window.raphia.setVoiceEnabled(false); } catch {}
    }
  }
}

window.raphia.on("chat:message", ({ role, content }) => {
  appendMessage(role, content);
  if (role === "assistant") {
    setBusy(false);
    speakLocally(content);
  }
});
window.raphia.on("chat:reset", () => {
  chat.replaceChildren();
  widgetMessages.replaceChildren();
});
window.raphia.on("agent:status", (status) => {
  const labels = {
    idle: "En attente",
    thinking: "Réflexion en cours…",
    working: "Action approuvée en cours…",
    approval: "En attente de ton accord"
  };
  statusText.textContent = labels[status] || labels.idle;
  $("#status-dot").classList.toggle("active", status !== "idle");
  setBusy(status !== "idle");
});
window.raphia.on("agent:approval", setApproval);
window.raphia.on("widget:expanded", (expanded) => {
  widgetExpanded = expanded;
  $("#widget-chat").classList.toggle("hidden", !expanded);
  $("#widget-island").classList.toggle("hidden", expanded);
  if (expanded) $("#widget-message").focus();
});
window.raphia.on("voice:state", (enabled) => {
  voiceEnabled = enabled;
  if (!enabled) {
    stopWakeRecognition();
    setVoiceStatus("Dis « Raphia »", false);
  } else {
    setVoiceStatus("Préparation de l’écoute locale…", true);
    startWakeRecognition();
  }
});
window.raphia.on("voice:status", (status) => setVoiceStatus(status, voiceEnabled));
window.raphia.on("voice:heard", (transcript) => {
  $("#widget-voice-indicator").textContent = transcript;
  expandWidgetForActivity();
});
window.raphia.on("app:error", (message) => {
  showToast(message);
  setBusy(false);
});
window.raphia.on("computer:access", (enabled) => {
  $("#computer-access").checked = enabled;
  $("#access-state").textContent = enabled ? "Activé · approbation requise" : "Désactivé";
});
window.raphia.on("screen:captured", ({ dataUrl, width, height }) => {
  appendMessage("assistant", `Capture approuvée (${width} × ${height} pixels), transmise au modèle.`);
  for (const target of [chat, widgetMessages]) {
    const image = document.createElement("img");
    image.className = "screen-preview";
    image.src = dataUrl;
    image.alt = "Capture de l'écran approuvée";
    target.append(image);
  }
});

if (window.raphia.isWidget) {
  $("#desktop-app").classList.add("hidden");
  $("#widget-app").classList.remove("hidden");
  Promise.all([window.raphia.getWidgetState(), window.raphia.getSettings()]).then(([expanded, settings]) => {
    widgetExpanded = expanded;
    $("#widget-chat").classList.toggle("hidden", !expanded);
    $("#widget-island").classList.toggle("hidden", expanded);
    voiceEnabled = settings.wakeWordEnabled;
    setVoiceStatus(settings.wakeWordEnabled ? "J’écoute · dis « Raphia »" : "Dis « Raphia »", settings.wakeWordEnabled);
    if (settings.wakeWordEnabled) startWakeRecognition();
  }).catch((error) => showToast(error.message));
} else {
  window.raphia.getSettings().then((settings) => {
    $("#computer-access").checked = settings.computerAccess;
    $("#access-state").textContent = settings.computerAccess ? "Activé · approbation requise" : "Désactivé";
    voiceEnabled = settings.wakeWordEnabled;
    setVoiceStatus(settings.wakeWordEnabled ? "Écoute active dans l’île dynamique" : "Écoute désactivée", settings.wakeWordEnabled);
    updateModelStatus();
  }).catch((error) => showToast(error.message));
}
window.raphia.getChatHistory().then((history) => {
  for (const { role, content } of history) appendMessage(role, content);
}).catch((error) => showToast(error.message));
