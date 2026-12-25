const test = require("node:test");
const assert = require("node:assert/strict");
const { extractWakeCommand, normalizeSpeech } = require("../src/wake-word");

test("activates only on the spoken wake word and extracts the following request", () => {
  assert.deepEqual(extractWakeCommand("Raphia, ouvre le navigateur"), {
    activated: true,
    command: "ouvre le navigateur"
  });
  assert.deepEqual(extractWakeCommand("Hey Raphia s’il te plaît"), {
    activated: true,
    command: "s’il te plaît"
  });
  assert.deepEqual(extractWakeCommand("Raphia"), { activated: true, command: "" });
  assert.deepEqual(extractWakeCommand("Ráphia, ouvre le chat"), {
    activated: true,
    command: "ouvre le chat"
  });
});

test("does not mistake a longer word for the wake phrase", () => {
  assert.equal(extractWakeCommand("J'aime les raphias"), null);
  assert.equal(extractWakeCommand("Raphaël, écoute"), null);
  assert.deepEqual(extractWakeCommand("Bonjour, RAPHIA ! Fais ça"), {
    activated: true,
    command: "Fais ça"
  });
});

test("normalizes French accents for robust speech transcript comparison", () => {
  assert.equal(normalizeSpeech("Hé, ça va ?"), "he, ca va ?");
});
