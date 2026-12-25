const test = require("node:test");
const assert = require("node:assert/strict");
const { validateApiEndpoint, validateProviderConfig } = require("../src/provider-config");

test("accepts HTTPS APIs and local loopback endpoints", () => {
  assert.equal(validateApiEndpoint("https://api.example.test/v1/"), "https://api.example.test/v1");
  assert.equal(validateApiEndpoint("http://127.0.0.1:8080/v1"), "http://127.0.0.1:8080/v1");
  assert.deepEqual(validateProviderConfig({
    provider: "local",
    endpoint: "http://127.0.0.1:11434/v1",
    model: "qwen3:1.7b"
  }), {
    provider: "local",
    endpoint: "http://127.0.0.1:11434/v1",
    model: "qwen3:1.7b",
    apiKey: ""
  });
});

test("rejects insecure remote APIs and URL-embedded credentials", () => {
  assert.throws(() => validateApiEndpoint("http://api.example.test/v1"), /HTTPS/);
  assert.throws(() => validateApiEndpoint("https://user:token@api.example.test/v1"), /identifiants/);
  assert.throws(() => validateApiEndpoint("https://api.example.test/v1?token=secret"), /identifiants/);
});

test("validates provider, model, and API key without persisting credentials", () => {
  assert.deepEqual(validateProviderConfig({
    provider: "api",
    endpoint: "https://api.example.test/v1",
    model: "example-chat",
    apiKey: "  sample-key  "
  }), {
    provider: "api",
    endpoint: "https://api.example.test/v1",
    model: "example-chat",
    apiKey: "sample-key"
  });
  assert.throws(() => validateProviderConfig({ provider: "unknown", endpoint: "https://api.example.test", model: "x" }), /fournisseur/);
  assert.throws(() => validateProviderConfig({ provider: "api", endpoint: "https://api.example.test", model: "" }), /modèle/);
  assert.throws(() => validateProviderConfig({ provider: "api", endpoint: "https://api.example.test", model: "x", apiKey: "line\nbreak" }), /clé API/);
});
