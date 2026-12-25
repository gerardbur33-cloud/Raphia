const { validateLocalEndpoint } = require("./local-endpoint");

function validateApiEndpoint(endpoint) {
  let url;
  try {
    url = new URL(endpoint);
  } catch {
    throw new Error("L'adresse de l'API n'est pas valide.");
  }
  const isLoopback = url.hostname === "localhost" ||
    url.hostname === "::1" ||
    url.hostname === "[::1]" ||
    /^127(?:\.\d{1,3}){3}$/.test(url.hostname);
  if ((!isLoopback && url.protocol !== "https:") ||
      (isLoopback && !["http:", "https:"].includes(url.protocol))) {
    throw new Error("L'API doit utiliser HTTPS, sauf pour une adresse locale.");
  }
  if (url.username || url.password || url.search || url.hash) {
    throw new Error("L'adresse de l'API ne doit pas contenir d'identifiants, de paramètres ou de fragment.");
  }
  return url.toString().replace(/\/+$/, "");
}

function validateProviderConfig(config) {
  if (!config || !["local", "api"].includes(config.provider)) {
    throw new Error("Choisis un fournisseur IA valide.");
  }
  const endpoint = config.provider === "local"
    ? validateLocalEndpoint(String(config.endpoint || ""))
    : validateApiEndpoint(String(config.endpoint || ""));
  const model = String(config.model || "").trim();
  if (!model || model.length > 120) throw new Error("Indique un nom de modèle valide.");
  const apiKey = String(config.apiKey || "").trim();
  if (apiKey.length > 4096 || /[\u0000-\u001f\u007f]/.test(apiKey)) {
    throw new Error("La clé API contient des caractères invalides ou est trop longue.");
  }
  return { provider: config.provider, endpoint, model, apiKey };
}

module.exports = { validateApiEndpoint, validateProviderConfig };
