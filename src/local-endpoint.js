function validateLocalEndpoint(endpoint) {
  let url;
  try {
    url = new URL(endpoint);
  } catch {
    throw new Error("L'adresse du serveur IA local n'est pas valide.");
  }
  const isLoopback = url.hostname === "localhost" ||
    url.hostname === "::1" ||
    url.hostname === "[::1]" ||
    /^127(?:\.\d{1,3}){3}$/.test(url.hostname);
  if (!isLoopback || !["http:", "https:"].includes(url.protocol)) {
    throw new Error("OpenRaphia utilise uniquement un serveur IA local (localhost ou adresse loopback).");
  }
  if (url.username || url.password || url.search || url.hash) {
    throw new Error("L'adresse du serveur ne doit pas contenir d'identifiants, de paramètres ou de fragment.");
  }
  return url.toString().replace(/\/+$/, "");
}

module.exports = { validateLocalEndpoint };
