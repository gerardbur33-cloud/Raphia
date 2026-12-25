const { validateLocalEndpoint } = require("./local-endpoint");

async function listOllamaModels(endpoint, fetcher = fetch) {
  const localEndpoint = validateLocalEndpoint(endpoint);
  let response;
  try {
    response = await fetcher(new URL("/api/tags", localEndpoint), {
      signal: AbortSignal.timeout(3000)
    });
  } catch (error) {
    const detail = error.name === "TimeoutError" ? "La connexion a dépassé le délai." : error.message;
    throw new Error(`Impossible de joindre Ollama sur cet ordinateur : ${detail}`);
  }
  if (!response.ok) {
    throw new Error(`Ollama a répondu avec le statut HTTP ${response.status}.`);
  }
  let result;
  try {
    result = await response.json();
  } catch {
    throw new Error("Ollama a renvoyé une réponse JSON invalide pour la liste des modèles.");
  }
  if (!result || !Array.isArray(result.models) ||
      result.models.some((model) => !model || typeof model.name !== "string" || !model.name.trim())) {
    throw new Error("Ollama a renvoyé une liste de modèles mal formée.");
  }
  return [...new Set(result.models.map((model) => model.name.trim()))];
}

async function getOllamaStatus(endpoint, model, fetcher = fetch) {
  let models;
  try {
    models = await listOllamaModels(endpoint, fetcher);
  } catch (error) {
    const invalidResponse = /réponse JSON invalide|liste de modèles mal formée|statut HTTP/.test(error.message);
    return {
      state: invalidResponse ? "invalid-response" : "unavailable",
      title: invalidResponse ? "Réponse Ollama invalide" : "Ollama indisponible",
      nextStep: invalidResponse
        ? "Vérifie Ollama puis actualise l’état."
        : "Lance Ollama puis actualise l’état.",
      error: error.message,
      model
    };
  }
  if (!models.includes(model)) {
    return {
      state: "model-missing",
      title: "Modèle absent",
      nextStep: `Installe-le avec : ollama pull ${model}`,
      model
    };
  }
  return {
    state: "ready",
    title: "Ollama prêt",
    nextStep: `Le modèle ${model} est disponible.`,
    model
  };
}

module.exports = { listOllamaModels, getOllamaStatus };
