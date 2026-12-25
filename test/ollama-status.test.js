const test = require("node:test");
const assert = require("node:assert/strict");
const { getOllamaStatus, listOllamaModels } = require("../src/ollama-status");

const endpoint = "http://127.0.0.1:11434/v1";
const jsonResponse = (body, options = {}) => ({
  ok: options.ok ?? true,
  status: options.status ?? 200,
  json: async () => body
});

test("lists locally installed Ollama models", async () => {
  const models = await listOllamaModels(endpoint, async (url) => {
    assert.equal(String(url), "http://127.0.0.1:11434/api/tags");
    return jsonResponse({ models: [{ name: "qwen3:1.7b" }, { name: "llama3.2:latest" }, { name: "qwen3:1.7b" }] });
  });
  assert.deepEqual(models, ["qwen3:1.7b", "llama3.2:latest"]);
});

test("reports ready only when the selected model is listed", async () => {
  const status = await getOllamaStatus(endpoint, "qwen3:1.7b", async () =>
    jsonResponse({ models: [{ name: "qwen3:1.7b" }] }));
  assert.equal(status.state, "ready");
  assert.match(status.nextStep, /disponible/);

  const missing = await getOllamaStatus(endpoint, "other-model", async () =>
    jsonResponse({ models: [{ name: "qwen3:1.7b" }] }));
  assert.equal(missing.state, "model-missing");
  assert.match(missing.nextStep, /ollama pull other-model/);
});

test("reports unavailable and malformed Ollama responses explicitly", async () => {
  const unavailable = await getOllamaStatus(endpoint, "qwen3:1.7b", async () => {
    throw new TypeError("fetch failed");
  });
  assert.equal(unavailable.state, "unavailable");
  assert.match(unavailable.nextStep, /Lance Ollama/);

  const malformed = await getOllamaStatus(endpoint, "qwen3:1.7b", async () => jsonResponse({}));
  assert.equal(malformed.state, "invalid-response");
  assert.match(malformed.title, /invalide/);
});

test("rejects unsuccessful and non-JSON model-list responses", async () => {
  await assert.rejects(
    listOllamaModels(endpoint, async () => jsonResponse({}, { ok: false, status: 503 })),
    /statut HTTP 503/
  );
  await assert.rejects(
    listOllamaModels(endpoint, async () => ({ ok: true, json: async () => { throw new SyntaxError("invalid"); } })),
    /JSON invalide/
  );
});
