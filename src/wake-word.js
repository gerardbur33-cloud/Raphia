(() => {
function normalizeSpeech(text) {
  return String(text)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("fr-FR");
}

function extractWakeCommand(transcript) {
  const text = String(transcript || "").trim();
  const match = [...text.matchAll(/[\p{L}\p{N}_]+/gu)]
    .find((word) => normalizeSpeech(word[0]) === "raphia");
  if (!match) return null;

  const command = text.slice(match.index + match[0].length)
    .replace(/^[\s,.:;!?-]+/u, "")
    .trim();

  return { command, activated: true };
}

const api = { extractWakeCommand, normalizeSpeech };
if (typeof module !== "undefined" && module.exports) module.exports = api;
else globalThis.RaphiaWakeWord = api;
})();
