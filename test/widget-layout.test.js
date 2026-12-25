const test = require("node:test");
const assert = require("node:assert/strict");
const { getWidgetBounds } = require("../src/widget-layout");

test("centers the dynamic island at the top of the selected display", () => {
  assert.deepEqual(getWidgetBounds({ x: 100, y: 30, width: 1200, height: 800 }, false), {
    x: 548,
    y: 42,
    width: 304,
    height: 248
  });
  assert.deepEqual(getWidgetBounds({ x: 100, y: 30, width: 1200, height: 800 }, true), {
    x: 490,
    y: 42,
    width: 420,
    height: 520
  });
});

test("keeps the island inside small display work areas", () => {
  assert.deepEqual(getWidgetBounds({ x: 0, y: 0, width: 240, height: 390 }, true), {
    x: 8,
    y: 12,
    width: 224,
    height: 374
  });
});
