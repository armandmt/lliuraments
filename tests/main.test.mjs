import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";
import * as logic from "../webs/lliuraments.js";

test("the delivered badge meets AA contrast for small text", async () => {
  const css = await readFile(new URL("../webs/styles.css", import.meta.url), "utf8");
  const luminance = (property) => {
    const hex = css.match(new RegExp(`${property}:\\s*#([0-9a-f]{6});`, "i"))[1];
    const channels = hex.match(/../g).map((value) => {
      const channel = parseInt(value, 16) / 255;
      return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
    });
    return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
  };
  const text = luminance("--badge-green-text");
  const background = luminance("--badge-green-bg");
  const contrast = (Math.max(text, background) + 0.05) / (Math.min(text, background) + 0.05);
  assert.ok(contrast >= 4.5, `Delivered badge contrast is ${contrast}:1`);
});

const source = (await readFile(new URL("../webs/main.js", import.meta.url), "utf8"))
  .replace(/import\s*\{[^}]*\}\s*from "\.\/lliuraments\.js";/, "");

// Minimal DOM double: run the real page handlers and renderer without dependencies.
async function page(saveStatus = 200) {
  let activeElement;
  let opener;
  class Element {
    constructor(tagName) {
      this.tagName = tagName;
      this.children = [];
      this.listeners = {};
      this.attributes = {};
      this.classList = { add() {} };
    }
    append(...children) { this.children.push(...children); }
    replaceChildren(...children) { this.children = children; }
    setAttribute(name, value) { this.attributes[name] = value; }
    addEventListener(name, handler) { this.listeners[name] = handler; }
    focus() { activeElement = this; }
    showModal() { opener = activeElement; this.open = true; }
    close() {
      this.open = false;
      opener.focus();
      this.listeners.close();
    }
  }
  const ids = Object.fromEntries([
    "matrix-content", "delivery-dialog", "delivery-date", "delivery-save",
    "save-error", "delivery-cancel", "delivery-form",
  ].map((id) => [id, new Element("div")]));
  const descendants = (element) => [element, ...element.children.flatMap(descendants)];
  const document = {
    getElementById: (id) => ids[id] || descendants(ids["matrix-content"]).find((node) => node.id === id),
    createElement: (tag) => new Element(tag),
    createTextNode: (text) => Object.assign(new Element("#text"), { textContent: text }),
  };
  const data = {
    students: [{ id: 1, name: "Aitana" }, { id: 2, name: "Biel" }],
    practices: [{ id: 1, title: "A" }, { id: 2, title: "B", dueDate: "2026-03-05" }],
    deliveries: [],
  };
  const requests = [];
  const fetch = async (url, options) => {
    requests.push({ url, options });
    if (url === "/api/data") return { ok: true, json: async () => data };
    return {
      ok: saveStatus === 200,
      json: async () => ({ ...data, deliveries: [JSON.parse(options.body)] }),
    };
  };
  runInNewContext(source, { ...logic, document, fetch, Date });
  await new Promise(setImmediate);
  const nodes = () => descendants(ids["matrix-content"]);
  const pending = nodes().filter((node) => node.tagName === "button").at(-1);
  const open = () => { pending.focus(); pending.listeners.click(); };
  return { ids, requests, nodes, pending, open, active: () => activeElement };
}

for (const [date, label] of [["2026-03-05", "Lliurat"], ["2026-03-06", "Tard"]]) {
  test(`saving restores focus to the corresponding non-editable ${label} cell`, async () => {
    const app = await page();
    app.open();
    app.ids["delivery-date"].value = date;
    await app.ids["delivery-form"].listeners.submit({ preventDefault() {} });
    const focused = app.active();
    assert.equal(focused.tagName, "td");
    assert.equal(focused.id, "delivery-2-2");
    assert.equal(focused.tabIndex, -1);
    assert.ok(app.nodes().includes(focused));
    assert.equal(focused.children[0].textContent, label);
    assert.equal(focused.children.at(-1).textContent, logic.formatDate(date));
    assert.equal(focused.children.some((node) => node.tagName === "button"), false);
    assert.deepEqual(Object.keys(focused.listeners), []);
    assert.equal(app.nodes().filter((node) => node.tagName === "button").length, 3);
  });
}

test("cancel and a failed save keep focus on the original pending button", async () => {
  const app = await page(409);
  app.open();
  app.ids["delivery-cancel"].listeners.click();
  assert.equal(app.requests.length, 1);
  assert.equal(app.active(), app.pending);
  app.open();
  app.ids["delivery-date"].value = "2026-03-05";
  await app.ids["delivery-form"].listeners.submit({ preventDefault() {} });
  assert.equal(app.active(), app.pending);
  assert.ok(app.nodes().includes(app.pending));
  assert.equal(app.ids["save-error"].hidden, false);
  assert.equal(app.ids["save-error"].textContent, "No s'ha pogut desar el lliurament.");
});
