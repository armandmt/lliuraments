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
async function page(saveStatus = 200, deliveries = [], initial) {
  let activeElement;
  let opener;
  class Element {
    constructor(tagName) {
      this.tagName = tagName;
      this.children = [];
      this.listeners = {};
      this.attributes = {};
      this.classList = { add() {} };
      this.value = "";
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
  const html = await readFile(new URL("../webs/index.html", import.meta.url), "utf8");
  const ids = Object.fromEntries([...html.matchAll(/\bid="([^"]+)"/g)]
    .map(([, id]) => [id, new Element("div")]));
  const descendants = (element) => [element, ...element.children.flatMap(descendants)];
  const document = {
    getElementById: (id) => ids[id] || descendants(ids["matrix-content"]).find((node) => node.id === id),
    createElement: (tag) => new Element(tag),
    createTextNode: (text) => Object.assign(new Element("#text"), { textContent: text }),
  };
  let data = initial || {
    students: [{ id: 1, name: "Aitana" }, { id: 2, name: "Biel" }],
    practices: [{ id: 1, title: "A" }, { id: 2, title: "B", dueDate: "2026-03-05" }],
    deliveries,
  };
  const requests = [];
  const fetch = async (url, options) => {
    requests.push({ url, options });
    if (url === "/api/data") return { ok: true, json: async () => data };
    if (saveStatus === "network") throw new Error("Offline");
    if (saveStatus === 200) {
      const member = url.match(/^\/api\/(students|practices)(?:\/(\d+))?$/);
      if (member) {
        const [, collection, id] = member;
        const mutations = collection === "students"
          ? { POST: logic.addStudent, PUT: logic.renameStudent, DELETE: logic.deleteStudent }
          : { POST: logic.addPractice, PUT: logic.editPractice, DELETE: logic.deletePractice };
        const result = mutations[options.method](data, {
          ...(options.body ? JSON.parse(options.body) : {}), id: Number(id),
        });
        assert.equal(result.ok, true);
        data = result.data;
      } else {
        data = options.method === "DELETE" ? { ...data, deliveries: [] }
          : { ...data, deliveries: [JSON.parse(options.body)] };
      }
    }
    return {
      ok: saveStatus === 200,
      json: async () => data,
    };
  };
  runInNewContext(source, { ...logic, document, fetch, Date });
  await new Promise(setImmediate);
  const nodes = () => descendants(ids["matrix-content"]);
  const pending = nodes().filter((node) => node.id?.startsWith("delivery-")).at(-1);
  const open = () => { pending.focus(); pending.listeners.click(); };
  return { ids, requests, nodes, pending, open, active: () => activeElement };
}

for (const [date, label] of [["2026-03-05", "Lliurat"], ["2026-03-06", "Tard"]]) {
  test(`saving restores focus to the corresponding ${label} undo button, never the date picker`, async () => {
    const app = await page();
    app.open();
    app.ids["delivery-date"].value = date;
    await app.ids["delivery-form"].listeners.submit({ preventDefault() {} });
    const focused = app.active();
    assert.equal(focused.tagName, "button");
    assert.equal(focused.id, "delivery-2-2");
    assert.ok(app.nodes().includes(focused));
    assert.equal(focused.children[0].textContent, label);
    assert.equal(focused.children.at(-1).textContent, logic.formatDate(date));
    assert.equal(focused.children.some((node) => node.tagName === "button"), false);
    assert.deepEqual(Object.keys(focused.listeners), ["click"]);
    assert.equal(app.nodes().filter((node) => node.id?.startsWith("delivery-")).length, 4);
    assert.equal(focused.attributes["aria-label"], `Biel · B · ${label} · ${logic.formatDate(date)}`);
    focused.listeners.click();
    assert.equal(app.ids["undo-dialog"].open, true);
    assert.equal(app.ids["delivery-dialog"].open, false);
    assert.equal(app.requests.length, 2);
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

const marked = [{ studentId: 2, practiceId: 2, date: "2026-03-06" }];

test("undo uses a native titled dialog with visible confirmation and close controls", async () => {
  const html = await readFile(new URL("../webs/index.html", import.meta.url), "utf8");
  assert.match(html, /<dialog id="undo-dialog"[^>]*aria-labelledby="undo-title"/);
  assert.match(html, /<h2 id="undo-title">Lliurament<\/h2>/);
  for (const [id, label] of [["undo-delete", "Esborra el lliurament"], ["undo-cancel", "Cancel·la"], ["undo-close", "Tanca"]]) {
    assert.match(html, new RegExp(`<button id="${id}"[^>]*>${label}</button>`));
  }
});

test("Cancel·la, Tanca and native Escape dismissal preserve marks and focus without requests", async () => {
  const app = await page(200, marked);
  for (const action of ["undo-cancel", "undo-close", "Escape"]) {
    app.open();
    assert.equal(app.ids["undo-dialog"].open, true);
    assert.equal(app.ids["delivery-dialog"].open, undefined);
    assert.equal(app.ids["undo-details"].textContent, "Biel · B · 06/03/2026");
    // Native dialog Escape closes it; model that browser behaviour in the double.
    if (action === "Escape") app.ids["undo-dialog"].close();
    else app.ids[action].listeners.click();
    assert.equal(app.requests.length, 1);
    assert.equal(app.active(), app.pending);
    assert.ok(app.nodes().includes(app.pending));
    await app.ids["undo-delete"].listeners.click();
    assert.equal(app.requests.length, 1);
  }
});

test("confirmed undo sends a bodyless DELETE, redraws totals and focuses the new pending button", async () => {
  const app = await page(200, marked);
  assert.ok(app.nodes().some((node) => node.className === "summary" &&
    node.textContent === "1/2 · Lliurats: 0 · Tards: 1 · Pendents: 1"));
  assert.ok(app.nodes().some((node) => node.className === "progress" &&
    node.textContent.startsWith("Lliurades: 1/2 · 50 %")));
  app.open();
  await app.ids["undo-delete"].listeners.click();
  assert.equal(app.requests.length, 2);
  assert.equal(app.requests[1].url, "/api/deliveries/2/2");
  assert.deepEqual(Object.keys(app.requests[1].options), ["method"]);
  assert.equal(app.requests[1].options.method, "DELETE");
  const focused = app.active();
  assert.notEqual(focused, app.pending);
  assert.equal(focused.id, "delivery-2-2");
  assert.equal(focused.tagName, "button");
  assert.equal(focused.attributes["aria-label"], "Biel · B · Pendent");
  assert.equal(focused.children[0].textContent, "Pendent");
  assert.ok(app.nodes().includes(focused));
  assert.equal(app.nodes().filter((node) => node.className === "summary" &&
    node.textContent === "0/2 · Lliurats: 0 · Tards: 0 · Pendents: 2").length, 2);
  assert.equal(app.nodes().filter((node) => node.className === "progress" &&
    node.textContent.startsWith("Lliurades: 0/2 · 0 %")).length, 2);
  focused.listeners.click();
  assert.equal(app.ids["delivery-dialog"].open, true);
});

for (const failure of [404, "network"]) {
  test(`undo ${failure} preserves the original matrix and focus with the exact error`, async () => {
    const app = await page(failure, marked);
    const original = app.nodes();
    app.open();
    await app.ids["undo-delete"].listeners.click();
    assert.deepEqual(app.nodes(), original);
    assert.equal(app.active(), app.pending);
    assert.equal(app.ids["save-error"].hidden, false);
    assert.equal(app.ids["save-error"].textContent, "No s'ha pogut desfer el lliurament.");
    assert.equal(app.ids["undo-delete"].disabled, false);
  });
}

const submit = (app, id) => app.ids[id].listeners.submit({ preventDefault() {} });
const click = (app, id) => {
  const button = app.ids[id] || app.nodes().find((node) => node.id === id);
  assert.ok(button, id);
  button.focus();
  return button.listeners.click();
};

test("management uses native labelled forms and dialogs after the matrix", async () => {
  const html = await readFile(new URL("../webs/index.html", import.meta.url), "utf8");
  assert.ok(html.indexOf('id="management"') > html.indexOf('id="matrix"'));
  for (const text of ["Gestió de la classe", "Nou alumne", "Nova pràctica", "Afegeix l'alumne", "Afegeix la pràctica", "Aquesta acció no es pot desfer."]) {
    assert.ok(html.includes(text));
  }
  for (const prefix of ["student", "practice"]) {
    assert.match(html, new RegExp(`<dialog id="${prefix}-edit-dialog"[^>]*aria-labelledby="${prefix}-edit-heading"`));
  }
  for (const [, id] of html.matchAll(/<input id="([^"]+)"/g)) {
    assert.ok(html.includes(`<label for="${id}">`), id);
  }
});

test("adding both kinds works from an empty class and clears forms only after full snapshot redraw", async () => {
  const app = await page(200, [], { students: [], practices: [], deliveries: [] });
  assert.ok(app.nodes().some((node) => node.textContent === "Encara no hi ha cap alumne o cap pràctica."));
  assert.equal(app.ids.management.hidden, false);
  app.ids["student-name"].value = "Clara";
  app.ids["student-group"].value = "A";
  await submit(app, "student-add-form");
  assert.equal(app.requests[1].url, "/api/students");
  assert.equal(app.requests[1].options.method, "POST");
  assert.equal(app.ids["student-name"].value, "");
  assert.equal(app.active(), app.ids["student-name"]);
  // Remaining rows/columns can still be managed when the opposite list is empty.
  assert.ok(app.nodes().some((node) => node.id === "student-edit-1"));
  app.ids["practice-title"].value = "Nova";
  app.ids["practice-due-date"].value = "2026-03-05";
  await submit(app, "practice-add-form");
  assert.equal(app.requests[2].url, "/api/practices");
  assert.equal(app.requests[2].options.method, "POST");
  assert.equal(app.ids["practice-title"].value, "");
  assert.ok(app.nodes().some((node) => node.id === "delivery-1-1"));
  assert.ok(app.nodes().some((node) => node.textContent === "0/1 · Lliurats: 0 · Tards: 0 · Pendents: 1"));
  assert.ok(app.nodes().some((node) => node.className === "progress" && node.textContent.startsWith("Lliurades: 0/1 · 0 %")));
  assert.equal(app.nodes().some((node) => node.className === "message empty"), false);
});

test("deleting the last student or practice preserves the empty message and remaining management actions", async () => {
  for (const prefix of ["student", "practice"]) {
    const app = await page(200, [], {
      students: [{ id: 1, name: "Clara" }],
      practices: [{ id: 1, title: "A", dueDate: "2026-03-05" }], deliveries: [],
    });
    click(app, `${prefix}-delete-1`);
    assert.ok(app.ids["member-delete-details"].textContent.includes("Perdràs 0 lliuraments."));
    await click(app, "member-delete-confirm");
    assert.ok(app.nodes().some((node) => node.textContent === "Encara no hi ha cap alumne o cap pràctica."));
    assert.equal(app.ids.management.hidden, false);
    const other = prefix === "student" ? "practice" : "student";
    assert.ok(app.nodes().some((node) => node.id === `${other}-edit-1`));
  }
});

test("invalid dates send nothing from either practice form, and correction permits saving", async () => {
  const app = await page();
  app.ids["practice-title"].value = "Nova";
  app.ids["practice-due-date"].value = "2026-13-45";
  await submit(app, "practice-add-form");
  assert.equal(app.requests.length, 1);
  app.ids["practice-due-date"].value = "2026-03-05";
  await submit(app, "practice-add-form");
  assert.equal(app.requests.length, 2);
  click(app, "practice-edit-3");
  app.ids["practice-edit-due-date"].value = "2026-02-29";
  await submit(app, "practice-edit-form");
  assert.equal(app.requests.length, 2);
  app.ids["practice-edit-due-date"].value = "2028-02-29";
  await submit(app, "practice-edit-form");
  assert.equal(app.requests.length, 3);
  assert.ok(app.nodes().some((node) => node.className === "date" && node.textContent.startsWith("29/02/2028")));
});

for (const [prefix, field, value, collection] of [
  ["student", "name", "Berta", "students"], ["practice", "title", "Romanes", "practices"],
]) {
  test(`${prefix}: edit prefill, Cancel/Escape without mutation, PUT and focus after redraw`, async () => {
    const app = await page(200, marked);
    const original = app.nodes();
    for (const cancel of ["button", "Escape"]) {
      click(app, `${prefix}-edit-2`);
      assert.equal(app.ids[`${prefix}-edit-dialog`].open, true);
      assert.equal(app.ids[`${prefix}-edit-${field}`].value, prefix === "student" ? "Biel" : "B");
      if (prefix === "practice") assert.equal(app.ids["practice-edit-due-date"].value, "2026-03-05");
      app.ids[`${prefix}-edit-${field}`].value = "Discarded";
      if (cancel === "Escape") app.ids[`${prefix}-edit-dialog`].close();
      else click(app, `${prefix}-edit-cancel`);
      await submit(app, `${prefix}-edit-form`);
      assert.equal(app.requests.length, 1);
      assert.deepEqual(app.nodes(), original);
      // The DOM double's explicit click focuses Cancel; native close restores opener.
      assert.equal(app.active().id, `${prefix}-edit-2`);
    }
    click(app, `${prefix}-edit-2`);
    app.ids[`${prefix}-edit-${field}`].value = value;
    if (prefix === "practice") app.ids["practice-edit-due-date"].value = "2026-03-07";
    await submit(app, `${prefix}-edit-form`);
    assert.equal(app.requests[1].url, `/api/${collection}/2`);
    assert.equal(app.requests[1].options.method, "PUT");
    assert.equal(app.active().id, `${prefix}-edit-2`);
    assert.ok(app.nodes().includes(app.active()));
    assert.ok(app.nodes().some((node) => node.textContent === value));
    if (prefix === "practice") {
      assert.ok(app.nodes().some((node) => node.textContent === "1/2 · Lliurats: 1 · Tards: 0 · Pendents: 1"));
      click(app, "practice-edit-2");
      app.ids["practice-edit-due-date"].value = "2026-03-04";
      await submit(app, "practice-edit-form");
      assert.ok(app.nodes().some((node) => node.textContent === "1/2 · Lliurats: 0 · Tards: 1 · Pendents: 1"));
    }
  });

  test(`${prefix}: delete counts, Cancel/Escape, confirmed cascade and focus`, async () => {
    const app = await page(200, marked);
    const original = app.nodes();
    for (const cancel of ["button", "Escape"]) {
      click(app, `${prefix}-delete-2`);
      assert.ok(app.ids["member-delete-details"].textContent.includes("Perdràs 1 lliuraments."));
      assert.ok(app.ids["member-delete-details"].textContent.includes(prefix === "student" ? "Biel" : "B"));
      if (cancel === "Escape") app.ids["member-delete-dialog"].close();
      else click(app, "member-delete-cancel");
      await click(app, "member-delete-confirm");
      assert.equal(app.requests.length, 1);
      assert.deepEqual(app.nodes(), original);
    }
    click(app, `${prefix}-delete-2`);
    await click(app, "member-delete-confirm");
    assert.equal(app.requests[1].url, `/api/${collection}/2`);
    assert.deepEqual(Object.keys(app.requests[1].options), ["method"]);
    assert.equal(app.requests[1].options.method, "DELETE");
    assert.equal(app.nodes().some((node) => node.id === `${prefix}-delete-2`), false);
    assert.equal(app.active(), app.ids[`${prefix}-${field}`]);
    assert.equal(app.nodes().some((node) => node.textContent === "Tard"), false);
    assert.ok(app.nodes().some((node) => node.className === "progress" && node.textContent.startsWith("Lliurades: 0/")));
  });

  test(`${prefix}: invalid forms send nothing and remain usable`, async () => {
    const app = await page();
    app.ids[`${prefix}-${field}`].value = "  ";
    await submit(app, `${prefix}-add-form`);
    click(app, `${prefix}-edit-2`);
    app.ids[`${prefix}-edit-${field}`].value = "  ";
    await submit(app, `${prefix}-edit-form`);
    assert.equal(app.requests.length, 1);
    assert.equal(app.ids[`${prefix}-edit-dialog`].open, true);
    assert.equal(app.ids["save-error"].textContent, "No s'ha pogut fer el canvi.");
    assert.equal(app.ids[`${prefix}-edit-save`].disabled, undefined);
  });

  for (const failure of [400, 404, "network"]) {
    for (const action of ["add", "edit", "delete"]) {
      test(`${prefix}: ${action} ${failure} preserves the matrix and shows the exact error`, async () => {
        const app = await page(failure, marked);
        const original = app.nodes();
        if (action === "add") {
          app.ids[`${prefix}-${field}`].value = value;
          if (prefix === "practice") app.ids["practice-due-date"].value = "2026-03-05";
          await submit(app, `${prefix}-add-form`);
          assert.equal(app.ids[`${prefix}-${field}`].value, value);
        } else {
          click(app, `${prefix}-${action}-2`);
          if (action === "edit") await submit(app, `${prefix}-edit-form`);
          else await click(app, "member-delete-confirm");
        }
        assert.equal(app.requests.length, 2);
        assert.deepEqual(app.nodes(), original);
        assert.equal(app.ids["save-error"].textContent, "No s'ha pogut fer el canvi.");
        assert.equal(app.ids["save-error"].hidden, false);
      });
    }
  }
}

const filterSnapshot = {
  students: [
    { id: 1, name: "Aitana Ferrer", group: "A" },
    { id: 2, name: "Clara Mas", group: "B" },
    { id: 3, name: "Dídac Puig", group: "A" },
    { id: 4, name: "Ester Solé", group: "B" },
  ],
  practices: [{ id: 1, title: "A", dueDate: "2026-03-05" }],
  deliveries: [{ studentId: 2, practiceId: 1, date: "2026-03-05" }],
};

test("the name filter narrows the matrix in place and clearing it restores every row", async () => {
  const html = await readFile(new URL("../webs/index.html", import.meta.url), "utf8");
  assert.ok(html.includes('<label for="student-filter">Filtra per nom</label>'));
  assert.ok(html.indexOf('id="student-filter"') < html.indexOf('id="matrix-content"'));

  const app = await page(200, [], structuredClone(filterSnapshot));
  const names = () => app.nodes()
    .filter((node) => node.className === "student-name")
    .map((node) => node.textContent);
  const filter = (value) => {
    app.ids["student-filter"].value = value;
    app.ids["student-filter"].listeners.input();
  };
  const everyName = ["Aitana Ferrer", "Clara Mas", "Dídac Puig", "Ester Solé"];

  assert.equal(app.ids["matrix-filter"].hidden, false);
  assert.deepEqual(names(), everyName);
  assert.equal(app.ids["filter-status"].textContent, "Es mostren 4 de 4 alumnes");
  assert.equal(app.requests.length, 1);
  assert.equal(app.requests[0].url, "/api/data");

  filter("cla");
  assert.deepEqual(names(), ["Clara Mas"]);
  assert.equal(app.ids["filter-status"].textContent, "Es mostren 1 de 4 alumnes");
  // The visible row keeps its badge and Resum totals, and the header and the
  // Progrés footer stay on screen.
  assert.ok(app.nodes().some((node) => node.textContent === "Lliurat"));
  assert.ok(app.nodes().some((node) => node.className === "summary" &&
    node.textContent === "1/1 · Lliurats: 1 · Tards: 0 · Pendents: 0"));
  assert.ok(app.nodes().some((node) => node.textContent === "Alumne"));
  assert.ok(app.nodes().some((node) => node.textContent === "Progrés"));

  filter("AITANA");
  assert.deepEqual(names(), ["Aitana Ferrer"]);
  filter("didac");
  assert.deepEqual(names(), ["Dídac Puig"]);
  filter("sole");
  assert.deepEqual(names(), ["Ester Solé"]);
  filter("ferrer");
  assert.deepEqual(names(), ["Aitana Ferrer"]);

  filter("zzz");
  assert.deepEqual(names(), []);
  assert.ok(app.nodes().some((node) => node.className === "message empty" &&
    node.textContent === "Cap alumne coincideix amb el filtre."));
  assert.equal(app.ids["filter-status"].textContent, "Es mostren 0 de 4 alumnes");

  filter("");
  assert.deepEqual(names(), everyName);
  assert.equal(app.ids["filter-status"].textContent, "Es mostren 4 de 4 alumnes");
  assert.equal(app.nodes().some((node) => node.className === "message empty"), false);
  // Filtering is read-only: the only request is the initial GET /api/data.
  assert.equal(app.requests.length, 1);
});
