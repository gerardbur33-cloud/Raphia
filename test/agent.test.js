const test = require("node:test");
const assert = require("node:assert/strict");
const { AgentSession } = require("../src/agent");

test("sends chat directly to the configured local model without credentials", async () => {
  const originalFetch = global.fetch;
  const emitted = [];
  let request;
  global.fetch = async (url, options) => {
    request = { url: String(url), options, body: JSON.parse(options.body) };
    return {
      ok: true,
      json: async () => ({ choices: [{ message: { role: "assistant", content: "Bonjour !" } }] })
    };
  };
  try {
    const agent = new AgentSession({
      getSettings: () => ({ endpoint: "http://127.0.0.1:11434/v1", model: "qwen3-vl:4b" }),
      isComputerAccessEnabled: () => false,
      captureScreen: async () => { throw new Error("La capture ne doit pas être appelée."); },
      emit: (channel, payload) => emitted.push({ channel, payload })
    });
    agent.lastScreenSize = { width: 640, height: 480 };
    await agent.send("Bonjour");
    assert.equal(request.url, "http://127.0.0.1:11434/v1/chat/completions");
    assert.equal(request.options.headers.Authorization, undefined);
    assert.equal(request.body.model, "qwen3-vl:4b");
    assert.deepEqual(request.body.tools, []);
    assert.equal(agent.lastScreenSize, null);
    assert.ok(emitted.some(({ channel, payload }) => channel === "agent:message" && payload.content === "Bonjour !"));
  } finally {
    global.fetch = originalFetch;
  }
});

test("sends API mode requests to HTTPS-compatible endpoints with a memory-only bearer key", async () => {
  const originalFetch = global.fetch;
  let request;
  global.fetch = async (url, options) => {
    request = { url: String(url), options, body: JSON.parse(options.body) };
    return {
      ok: true,
      json: async () => ({ choices: [{ message: { role: "assistant", content: "Réponse API" } }] })
    };
  };
  try {
    const agent = new AgentSession({
      getSettings: () => ({
        provider: "api",
        endpoint: "https://api.example.test/v1",
        model: "example-chat",
        apiKey: "secret-for-this-process"
      }),
      isComputerAccessEnabled: () => false,
      captureScreen: async () => { throw new Error("La capture ne doit pas être appelée."); },
      emit: () => {}
    });
    await agent.send("Bonjour");
    assert.equal(request.url, "https://api.example.test/v1/chat/completions");
    assert.equal(request.options.headers.Authorization, "Bearer secret-for-this-process");
    assert.equal(request.body.model, "example-chat");
  } finally {
    global.fetch = originalFetch;
  }
});

test("resets prior conversation context when changing providers", () => {
  const agent = new AgentSession({
    getSettings: () => ({ endpoint: "http://127.0.0.1:11434/v1", model: "qwen3:1.7b" }),
    isComputerAccessEnabled: () => false,
    captureScreen: async () => ({}),
    emit: () => {}
  });
  agent.messages.push({ role: "user", content: "local-only chat" });
  agent.actionsThisTurn = 3;
  agent.lastScreenSize = { width: 1280, height: 800 };

  agent.resetConversation();

  assert.equal(agent.messages.length, 1);
  assert.equal(agent.messages[0].role, "system");
  assert.equal(agent.actionsThisTurn, 0);
  assert.equal(agent.lastScreenSize, null);
});

test("computer tools are only proposed for explicit approval", async () => {
  const originalFetch = global.fetch;
  const emitted = [];
  let captureCount = 0;
  global.fetch = async () => ({
    ok: true,
    json: async () => ({
      choices: [{
        message: {
          role: "assistant",
          tool_calls: [{
            id: "call-screen",
            type: "function",
            function: { name: "inspect_screen", arguments: "{}" }
          }]
        }
      }]
    })
  });
  try {
    const agent = new AgentSession({
      getSettings: () => ({ endpoint: "http://127.0.0.1:11434/v1", model: "qwen3-vl:4b" }),
      isComputerAccessEnabled: () => true,
      captureScreen: async () => { captureCount += 1; return {}; },
      emit: (channel, payload) => emitted.push({ channel, payload })
    });
    await agent.send("Regarde mon écran");
    assert.equal(captureCount, 0);
    assert.ok(emitted.some(({ channel, payload }) => channel === "agent:approval" && payload.name === "inspect_screen"));
    await assert.rejects(agent.execute("click_screen", { x: 10, y: 10 }), /hors de la capture/);
  } finally {
    global.fetch = originalFetch;
  }
});

test("rejects malformed or unknown model actions before asking for approval", async () => {
  const originalFetch = global.fetch;
  const emitted = [];
  global.fetch = async () => ({
    ok: true,
    json: async () => ({
      choices: [{
        message: {
          role: "assistant",
          tool_calls: [{
            id: "call-unknown",
            type: "function",
            function: { name: "unknown_tool", arguments: "{}" }
          }]
        }
      }]
    })
  });
  try {
    const agent = new AgentSession({
      getSettings: () => ({ endpoint: "http://127.0.0.1:11434/v1", model: "qwen3-vl:4b" }),
      isComputerAccessEnabled: () => true,
      captureScreen: async () => ({}),
      emit: (channel, payload) => emitted.push({ channel, payload })
    });
    await assert.rejects(agent.send("Fais une action"), /action non autorisée/);
    assert.equal(agent.busy, false);
    assert.equal(agent.pending, null);
    assert.ok(!emitted.some(({ channel }) => channel === "agent:approval"));
  } finally {
    global.fetch = originalFetch;
  }
});

test("serializes parallel actions so a new screenshot is seen before its next action", async () => {
  const originalFetch = global.fetch;
  const requests = [];
  const responses = [
    {
      choices: [{
        message: {
          role: "assistant",
          tool_calls: [
            { id: "call-inspect", type: "function", function: { name: "inspect_screen", arguments: "{}" } },
            { id: "call-click", type: "function", function: { name: "click_screen", arguments: "{\"x\":4,\"y\":3}" } }
          ]
        }
      }]
    },
    { choices: [{ message: { role: "assistant", content: "Je peux maintenant analyser la capture." } }] }
  ];
  global.fetch = async (_url, options) => {
    requests.push(JSON.parse(options.body));
    return { ok: true, json: async () => responses.shift() };
  };
  try {
    const agent = new AgentSession({
      getSettings: () => ({ endpoint: "http://127.0.0.1:11434/v1", model: "qwen3-vl:4b" }),
      isComputerAccessEnabled: () => true,
      captureScreen: async () => ({
        dataUrl: "data:image/jpeg;base64,AA==",
        width: 1280,
        height: 800
      }),
      emit: () => {}
    });
    await agent.send("Observe mon écran");
    assert.equal(agent.pending.name, "inspect_screen");
    await agent.approve();
    const messages = requests[1].messages;
    const toolCallIndex = messages.findIndex((message) => message.tool_calls);
    assert.equal(messages[toolCallIndex + 1].tool_call_id, "call-inspect");
    assert.equal(messages[toolCallIndex + 2].tool_call_id, "call-click");
    assert.equal(messages[toolCallIndex + 3].role, "user");
    assert.equal(messages[toolCallIndex + 3].content[1].type, "image_url");
    assert.equal(agent.lastScreenSize.width, 1280);
  } finally {
    global.fetch = originalFetch;
  }
});

test("clears the busy state after network, HTTP, malformed JSON, and empty replies", async (t) => {
  const originalFetch = global.fetch;
  const cases = [
    ["network failure", async () => { throw new TypeError("fetch failed"); }, /Impossible de joindre/],
    ["HTTP failure", async () => ({ ok: false, status: 503, json: async () => ({}) }), /statut 503/],
    ["invalid JSON", async () => ({ ok: true, json: async () => { throw new SyntaxError("invalid"); } }), /JSON invalide/],
    ["empty response", async () => ({ ok: true, json: async () => ({ choices: [{ message: { role: "assistant", content: "" } }] }) }), /réponse vide/]
  ];

  try {
    for (const [name, fetcher, expectedError] of cases) {
      await t.test(name, async () => {
        const emitted = [];
        global.fetch = fetcher;
        const agent = new AgentSession({
          getSettings: () => ({ endpoint: "http://127.0.0.1:11434/v1", model: "qwen3:1.7b" }),
          isComputerAccessEnabled: () => false,
          captureScreen: async () => { throw new Error("La capture ne doit pas être appelée."); },
          emit: (channel, payload) => emitted.push({ channel, payload })
        });

        await assert.rejects(agent.send("Bonjour"), expectedError);
        assert.equal(agent.busy, false);
        assert.equal(agent.messages.at(-1).role, "user");
        assert.ok(emitted.some(({ channel, payload }) => channel === "agent:status" && payload === "idle"));
      });
    }
  } finally {
    global.fetch = originalFetch;
  }
});
