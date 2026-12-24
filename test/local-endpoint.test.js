const test = require("node:test");
const assert = require("node:assert/strict");
const { validateLocalEndpoint } = require("../src/local-endpoint");

test("accepts local Ollama addresses", () => {
  assert.equal(validateLocalEndpoint("http://127.0.0.1:11434/v1/"), "http://127.0.0.1:11434/v1");
  assert.equal(validateLocalEndpoint("http://localhost:11434/v1"), "http://localhost:11434/v1");
  assert.equal(validateLocalEndpoint("http://[::1]:11434/v1"), "http://[::1]:11434/v1");
});

test("rejects non-local inference servers, even over HTTPS", () => {
  assert.throws(() => validateLocalEndpoint("https://example.com/v1"), /uniquement un serveur IA local/);
  assert.throws(() => validateLocalEndpoint("http://192.168.1.20:11434/v1"), /uniquement un serveur IA local/);
});

test("rejects embedded credentials and URL query values", () => {
  assert.throws(() => validateLocalEndpoint("http://user:pass@localhost:11434/v1"), /identifiants/);
  assert.throws(() => validateLocalEndpoint("http://localhost:11434/v1?mode=local"), /identifiants/);
});
