const $ = (selector) => document.querySelector(selector);
const chat = $("#chat");
const widgetMessages = $("#widget-messages");
const toast = $("#toast");
const statusText = $("#status-text");
let busy = false;
let toastTimer;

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
  if (isWidget) $("#widget-chat").classList.remove("hidden");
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
$("#widget-orb").addEventListener("click", () => window.raphia.toggleWidget());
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
  try {
    const result = await window.raphia.saveSettings({
      endpoint: $("#endpoint").value,
      model: $("#model").value
    });
    $("#settings-dialog").close();
    showToast(`Modèle local « ${result.model} » enregistré.`);
    updateModelStatus();
  } catch (error) {
    $("#settings-error").textContent = error.message;
    $("#settings-error").classList.remove("hidden");
  }
});

async function openSettings() {
  try {
    const settings = await window.raphia.getSettings();
    $("#endpoint").value = settings.endpoint;
    $("#model").value = settings.model;
    $("#computer-access").checked = settings.computerAccess;
    $("#access-state").textContent = settings.computerAccess ? "Activé · approbation requise" : "Désactivé";
    $("#settings-dialog").showModal();
  } catch (error) {
    showToast(error.message);
  }
}

async function updateModelStatus() {
  try {
    const status = await window.raphia.checkLocalModel();
    const label = $("#model-status");
    const dot = $(".side-footer .online-dot");
    if (!status.serverAvailable) {
      label.textContent = "OLLAMA HORS LIGNE";
      dot.classList.add("offline");
      dot.classList.remove("missing");
      statusText.textContent = "Lance Ollama pour discuter";
      return;
    }
    if (!status.modelAvailable) {
      label.textContent = "MODÈLE À INSTALLER";
      dot.classList.add("missing");
      dot.classList.remove("offline");
      statusText.textContent = `Installe ${status.model} avec Ollama`;
      return;
    }
    label.textContent = "MODÈLE LOCAL PRÊT";
    dot.classList.remove("offline", "missing");
    statusText.textContent = "Prêt à discuter";
  } catch (error) {
    showToast(error.message);
  }
}

window.raphia.on("chat:message", ({ role, content }) => {
  appendMessage(role, content);
  if (role === "assistant") setBusy(false);
});
window.raphia.on("agent:status", (status) => {
  const labels = {
    idle: "Prêt à discuter",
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
  $("#widget-chat").classList.toggle("hidden", !expanded);
  $("#widget-orb").classList.toggle("hidden", expanded);
  if (expanded) $("#widget-message").focus();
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
} else {
  window.raphia.getSettings().then((settings) => {
    $("#computer-access").checked = settings.computerAccess;
    $("#access-state").textContent = settings.computerAccess ? "Activé · approbation requise" : "Désactivé";
    updateModelStatus();
  }).catch((error) => showToast(error.message));
}
window.raphia.getChatHistory().then((history) => {
  for (const { role, content } of history) appendMessage(role, content);
}).catch((error) => showToast(error.message));
