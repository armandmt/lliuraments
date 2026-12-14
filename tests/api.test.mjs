import test from "node:test";
import assert from "node:assert/strict";
import { copyFile, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { createServer } from "../server.js";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const realDataFile = join(root, "data", "lliuraments.json");

// Every test works on a temporary copy, never on data/lliuraments.json.
async function withServer(source, run) {
  const dir = await mkdtemp(join(tmpdir(), "lliuraments-test-"));
  const dataFile = join(dir, "lliuraments.json");
  if (source === "copy") {
    await copyFile(realDataFile, dataFile);
  } else {
    await writeFile(dataFile, source);
  }
  const server = createServer(dataFile);
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  try {
    await run(`http://127.0.0.1:${server.address().port}`, dataFile);
  } finally {
    // Drop pooled keep-alive sockets so close() cannot hang on them.
    server.closeAllConnections?.();
    await new Promise((done) => server.close(done));
    await rm(dir, { recursive: true, force: true });
  }
}

test("GET /api/data answers 200 with the full snapshot", async () => {
  await withServer("copy", async (base, dataFile) => {
    const response = await fetch(`${base}/api/data`);
    assert.equal(response.status, 200);
    const data = await response.json();
    assert.deepEqual(Object.keys(data).sort(),
      ["deliveries", "idCounters", "practices", "students"]);
    assert.ok(Array.isArray(data.practices));
    assert.ok(Array.isArray(data.students));
    assert.ok(Array.isArray(data.deliveries));
    assert.equal(data.students.length, 6);
    assert.equal(data.practices.length, 4);
    assert.equal(data.deliveries.length, 13);

    // The file is read on every request: the copy is never modified.
    assert.equal(await readFile(dataFile, "utf8"), await readFile(realDataFile, "utf8"));
  });
});

test("GET /api/data answers 500 on a malformed data file", async () => {
  await withServer("{ not json", async (base) => {
    const response = await fetch(`${base}/api/data`);
    assert.equal(response.status, 500);
    const body = await response.json();
    assert.equal(typeof body.error, "string");
  });
});

test("an unknown /api route answers 404 with an error object", async () => {
  await withServer("copy", async (base) => {
    const response = await fetch(`${base}/api/unknown`);
    assert.equal(response.status, 404);
    const body = await response.json();
    assert.equal(typeof body.error, "string");
  });
});

test("a wrong method on /api/data answers 405", async () => {
  await withServer("copy", async (base) => {
    const response = await fetch(`${base}/api/data`, {
      method: "POST",
      body: JSON.stringify({}),
    });
    assert.equal(response.status, 405);
    const body = await response.json();
    assert.equal(typeof body.error, "string");
  });
});

test("static files are served from webs/", async () => {
  await withServer("copy", async (base) => {
    for (const path of ["/", "/styles.css", "/main.js", "/lliuraments.js"]) {
      const response = await fetch(`${base}${path}`);
      assert.equal(response.status, 200, `${path} answered ${response.status}`);
      assert.match(response.headers.get("Content-Type"), /text\/(html|css|javascript)/);
    }
  });
});

test("a path that escapes webs/ is not served", async () => {
  await withServer("copy", async (base) => {
    for (const path of ["/../server.js", "/..%2Fserver.js", "/package.json"]) {
      const response = await fetch(`${base}${path}`);
      assert.equal(response.status, 404, `${path} was served`);
    }
  });
});

test("static serving confines file and directory symlinks to the real web root", async () => {
  await withServer("copy", async (base, dataFile) => {
    const links = await mkdtemp(join(root, "webs", "static-test-"));
    const url = links.slice(join(root, "webs").length);
    try {
      const external = join(dirname(dataFile), "external.js");
      await writeFile(external, "External content must not be served");
      await symlink(external, join(links, "external.js"));
      await symlink(dirname(dataFile), join(links, "external-directory"));
      await symlink(join(root, "webs", "main.js"), join(links, "internal.js"));
      for (const path of ["/external.js", "/external-directory/external.js"]) {
        const response = await fetch(`${base}${url}${path}`);
        assert.equal(response.status, 404);
        assert.equal(typeof (await response.json()).error, "string");
      }
      const response = await fetch(`${base}${url}/internal.js`);
      assert.equal(response.status, 200);
      assert.match(response.headers.get("Content-Type"), /text\/javascript/);
      assert.equal(await response.text(), await readFile(join(root, "webs", "main.js"), "utf8"));
    } finally {
      await rm(links, { recursive: true, force: true });
    }
  });
});

const deliveryFixture = JSON.stringify({
  students: [{ id: 1, name: "Aitana" }, { id: 2, name: "Biel" }],
  practices: [{ id: 1, title: "A", dueDate: "2026-03-05" }],
  deliveries: [{ studentId: 2, practiceId: 1, date: "2026-03-04" }],
}, null, 2) + "\n";
const newDelivery = { studentId: 1, practiceId: 1, date: "2026-03-05" };
const postDelivery = (base, body) => fetch(`${base}/api/deliveries`, {
  method: "POST", headers: { "Content-Type": "application/json" }, body,
});

test("POST /api/deliveries returns and persists the whole updated snapshot", async () => {
  await withServer(deliveryFixture, async (base, dataFile) => {
    const response = await postDelivery(base, JSON.stringify(newDelivery));
    assert.equal(response.status, 200);
    const expected = JSON.parse(deliveryFixture);
    expected.idCounters = { students: 2, practices: 1 };
    expected.deliveries.push(newDelivery);
    assert.deepEqual(await response.json(), expected);
    assert.deepEqual(JSON.parse(await readFile(dataFile, "utf8")), expected);
    assert.deepEqual(await (await fetch(`${base}/api/data`)).json(), expected);
  });
});

test("invalid delivery requests return errors without changing any file bytes", async () => {
  await withServer(deliveryFixture, async (base, dataFile) => {
    const cases = [
      [404, { ...newDelivery, studentId: 999 }],
      [404, { ...newDelivery, practiceId: 999 }],
      [409, { ...newDelivery, studentId: 2 }],
      [400, { studentId: 1, practiceId: 1 }],
      [400, { practiceId: 1, date: newDelivery.date }],
      [400, { studentId: 1, date: newDelivery.date }],
      [400, { ...newDelivery, studentId: null }],
      [400, { ...newDelivery, practiceId: "1" }],
      ...["2026-13-45", "2026-02-29", "2026-04-31", "2026-3-05", "05/03/2026", "", null]
        .map((date) => [400, { ...newDelivery, date }]),
      [400, null], [400, []],
    ];
    const bodies = cases.map(([status, body]) => [status, JSON.stringify(body)]);
    bodies.push([400, ""], [400, "{ broken"],
      [400, JSON.stringify({ ...newDelivery, padding: "x".repeat(100 * 1024) })]);
    for (const [status, body] of bodies) {
      const before = await readFile(dataFile);
      const response = await postDelivery(base, body);
      assert.equal(response.status, status, body.slice(0, 100));
      assert.equal(typeof (await response.json()).error, "string");
      assert.deepEqual(await readFile(dataFile), before);
    }
    // A rejected request does not poison the write queue.
    assert.equal((await postDelivery(base, JSON.stringify(newDelivery))).status, 200);
  });
});

test("concurrent duplicate submissions store exactly one delivery and return 200 and 409", async () => {
  await withServer(deliveryFixture, async (base, dataFile) => {
    const responses = await Promise.all([
      postDelivery(base, JSON.stringify(newDelivery)),
      postDelivery(base, JSON.stringify(newDelivery)),
    ]);
    assert.deepEqual(responses.map((response) => response.status).sort(), [200, 409]);
    const success = await responses.find((response) => response.status === 200).json();
    assert.equal(typeof (await responses.find((response) => response.status === 409).json()).error, "string");
    const stored = JSON.parse(await readFile(dataFile, "utf8"));
    assert.deepEqual(stored, success);
    assert.deepEqual(stored.deliveries, [...JSON.parse(deliveryFixture).deliveries, newDelivery]);
  });
});

test("concurrent distinct submissions do not lose updates", async () => {
  const fixture = JSON.parse(deliveryFixture);
  fixture.deliveries = [];
  await withServer(JSON.stringify(fixture), async (base, dataFile) => {
    const responses = await Promise.all([1, 2].map((studentId) =>
      postDelivery(base, JSON.stringify({ ...newDelivery, studentId }))));
    assert.deepEqual(responses.map((response) => response.status), [200, 200]);
    const stored = JSON.parse(await readFile(dataFile, "utf8"));
    assert.deepEqual(stored.deliveries.map((delivery) => delivery.studentId).sort(), [1, 2]);
  });
});

test("wrong methods on /api/deliveries answer 405 without writing", async () => {
  await withServer(deliveryFixture, async (base, dataFile) => {
    for (const method of ["GET", "PUT", "DELETE"]) {
      const response = await fetch(`${base}/api/deliveries`, { method });
      assert.equal(response.status, 405);
      assert.equal(typeof (await response.json()).error, "string");
      assert.equal(await readFile(dataFile, "utf8"), deliveryFixture);
    }
  });
});

test("DELETE returns the full persisted snapshot and removes only the requested mark", async () => {
  const fixture = JSON.parse(deliveryFixture);
  fixture.deliveries.push(newDelivery);
  await withServer(JSON.stringify(fixture), async (base, dataFile) => {
    const response = await fetch(`${base}/api/deliveries/2/1`, { method: "DELETE" });
    assert.equal(response.status, 200);
    const expected = { ...fixture, deliveries: [newDelivery], idCounters: { students: 2, practices: 1 } };
    assert.deepEqual(await response.json(), expected);
    assert.deepEqual(JSON.parse(await readFile(dataFile, "utf8")), expected);
    assert.deepEqual(await (await fetch(`${base}/api/data`)).json(), expected);
  });
});

test("DELETE missing pairs and unknown IDs return 404 with byte-for-byte unchanged files", async () => {
  await withServer(deliveryFixture, async (base, dataFile) => {
    for (const pair of ["1/1", "999/1", "2/999"]) {
      const before = await readFile(dataFile);
      const response = await fetch(`${base}/api/deliveries/${pair}`, { method: "DELETE" });
      assert.equal(response.status, 404);
      assert.equal(typeof (await response.json()).error, "string");
      assert.deepEqual(await readFile(dataFile), before);
    }
  });
});

test("all non-DELETE methods on a delivery pair return 405 without writing", async () => {
  await withServer(deliveryFixture, async (base, dataFile) => {
    for (const method of ["GET", "HEAD", "POST", "PUT", "PATCH", "OPTIONS"]) {
      const response = await fetch(`${base}/api/deliveries/2/1`, { method });
      assert.equal(response.status, 405);
      if (method !== "HEAD") assert.equal(typeof (await response.json()).error, "string");
      assert.equal(await readFile(dataFile, "utf8"), deliveryFixture);
    }
  });
});

test("DELETE rejects request bodies without writing", async () => {
  await withServer(deliveryFixture, async (base, dataFile) => {
    for (const body of ["{}", "x".repeat(101 * 1024)]) {
      const response = await fetch(`${base}/api/deliveries/2/1`, { method: "DELETE", body });
      assert.equal(response.status, 400);
      assert.equal(typeof (await response.json()).error, "string");
      assert.equal(await readFile(dataFile, "utf8"), deliveryFixture);
    }
  });
});

test("concurrent undo requests serialize and do not lose a concurrent POST", async () => {
  await withServer(deliveryFixture, async (base, dataFile) => {
    const responses = await Promise.all([
      fetch(`${base}/api/deliveries/2/1`, { method: "DELETE" }),
      fetch(`${base}/api/deliveries/2/1`, { method: "DELETE" }),
      postDelivery(base, JSON.stringify(newDelivery)),
    ]);
    assert.deepEqual(responses.slice(0, 2).map((response) => response.status).sort(), [200, 404]);
    assert.equal(responses[2].status, 200);
    const stored = JSON.parse(await readFile(dataFile, "utf8"));
    assert.deepEqual(stored.deliveries, [newDelivery]);
  });
});

const memberRequest = (base, collection, method, id, payload) => fetch(
  `${base}/api/${collection}${id === undefined ? "" : `/${id}`}`, {
    method, ...(payload === undefined ? {} : {
      headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
    }),
  });

for (const [collection, payload, edited, foreignKey] of [
  ["students", { name: "Clara", group: "A" }, { name: "Carla", group: "B" }, "studentId"],
  ["practices", { title: "B", dueDate: "2026-03-05" }, { title: "C", dueDate: "2026-03-01" }, "practiceId"],
]) {
  test(`${collection}: all three routes return full persisted snapshots and cascade deliveries`, async () => {
    await withServer(deliveryFixture, async (base, dataFile) => {
      const expected = JSON.parse(deliveryFixture);
      expected.idCounters = { students: 2, practices: 1 };
      const id = expected.idCounters[collection] + 1;
      const check = async (method, memberId, values) => {
        const response = await memberRequest(base, collection, method, memberId, values);
        assert.equal(response.status, 200);
        assert.deepEqual(await response.json(), expected);
        assert.deepEqual(JSON.parse(await readFile(dataFile, "utf8")), expected);
        assert.deepEqual(await (await fetch(`${base}/api/data`)).json(), expected);
      };
      expected.idCounters[collection] = id;
      expected[collection].push({ id, ...payload });
      await check("POST", undefined, payload);
      expected[collection][expected[collection].length - 1] = { id, ...edited };
      await check("PUT", id, edited);
      const unrelatedMark = { studentId: 1, practiceId: collection === "practices" ? id : 1,
        date: "2026-03-04" };
      const marked = await postDelivery(base, JSON.stringify(unrelatedMark));
      assert.equal(marked.status, 200);
      expected.deliveries.push(unrelatedMark);
      assert.deepEqual(await marked.json(), expected);
      // Delete an existing marked member, preserving other collections and marks.
      const deletedId = collection === "students" ? 2 : 1;
      expected[collection] = expected[collection].filter((item) => item.id !== deletedId);
      expected.deliveries = expected.deliveries.filter((delivery) => delivery[foreignKey] !== deletedId);
      await check("DELETE", deletedId);
    });
  });

  test(`${collection}: all error paths preserve exact legacy bytes and reject wrong methods`, async () => {
    await withServer(deliveryFixture, async (base, dataFile) => {
      const field = collection === "students" ? "name" : "title";
      const cases = [
        [404, "PUT", 999, payload], [404, "DELETE", 999],
        [400, "POST", undefined, { ...payload, [field]: " " }],
        [400, "POST", undefined, {}], [400, "POST", undefined, null],
        [400, "POST", undefined, []],
        [400, "PUT", 1, { ...payload, [field]: "" }],
        [400, "DELETE", 1, {}],
        ...["GET", "PUT", "DELETE", "PATCH", "OPTIONS"].map((method) => [405, method, undefined]),
        ...["GET", "POST", "PATCH", "OPTIONS"].map((method) => [405, method, 1]),
      ];
      if (collection === "practices") {
        for (const method of ["POST", "PUT"]) {
          for (const dueDate of ["2026-13-45", "2026-02-29", "2026-04-31", "", undefined]) {
            cases.push([400, method, method === "PUT" ? 1 : undefined, { ...payload, dueDate }]);
          }
        }
      }
      for (const [status, method, id, values] of cases) {
        const response = await memberRequest(base, collection, method, id, values);
        assert.equal(response.status, status, `${method} ${id} ${JSON.stringify(values)}`);
        assert.equal(typeof (await response.json()).error, "string");
        assert.equal(await readFile(dataFile, "utf8"), deliveryFixture);
      }
      for (const body of ["{broken", "", JSON.stringify({ ...payload, padding: "x".repeat(101 * 1024) })]) {
        for (const suffix of ["", "/1"]) {
          const response = await fetch(`${base}/api/${collection}${suffix}`, {
            method: suffix ? "PUT" : "POST", body,
          });
          assert.equal(response.status, 400);
          assert.equal(typeof (await response.json()).error, "string");
          assert.equal(await readFile(dataFile, "utf8"), deliveryFixture);
        }
      }
      const unknown = await fetch(`${base}/api/${collection}/1/unknown`);
      assert.equal(unknown.status, 404);
      assert.equal(typeof (await unknown.json()).error, "string");
      const read = await fetch(`${base}/api/data`);
      assert.deepEqual(await read.json(), JSON.parse(deliveryFixture));
      assert.equal(await readFile(dataFile, "utf8"), deliveryFixture);
    });
  });

  test(`${collection}: legacy highest deletion, delete-all and real server restart never reuse issued IDs`, async () => {
    await withServer(deliveryFixture, async (base, dataFile) => {
      const legacy = JSON.parse(deliveryFixture);
      const highest = Math.max(...legacy[collection].map((item) => item.id));
      const removed = await memberRequest(base, collection, "DELETE", highest);
      assert.equal(removed.status, 200);
      let data = await removed.json();
      assert.equal(data.idCounters[collection], highest);
      for (const item of data[collection]) {
        assert.equal((await memberRequest(base, collection, "DELETE", item.id)).status, 200);
      }
      const restarted = createServer(dataFile);
      await new Promise((done) => restarted.listen(0, "127.0.0.1", done));
      const restartedBase = `http://127.0.0.1:${restarted.address().port}`;
      try {
        const added = await memberRequest(restartedBase, collection, "POST", undefined, payload);
        assert.equal(added.status, 200);
        data = await added.json();
        assert.equal(data[collection][0].id, highest + 1);
        assert.equal(data.idCounters[collection], highest + 1);
        assert.deepEqual(JSON.parse(await readFile(dataFile, "utf8")), data);
        // Delivery writes must preserve BOTH counters, even after deleting maxima.
        const other = collection === "students" ? "practices" : "students";
        if (!data[other].length) throw new Error("Missing counterpart");
        const pair = { studentId: data.students[0].id, practiceId: data.practices[0].id,
          date: "2026-03-04" };
        const marked = await postDelivery(restartedBase, JSON.stringify(pair));
        assert.equal(marked.status, 200);
        assert.deepEqual((await marked.json()).idCounters, data.idCounters);
        const undone = await fetch(`${restartedBase}/api/deliveries/${pair.studentId}/${pair.practiceId}`, { method: "DELETE" });
        assert.equal(undone.status, 200);
        assert.deepEqual((await undone.json()).idCounters, data.idCounters);
        assert.deepEqual(JSON.parse(await readFile(dataFile, "utf8")).idCounters, data.idCounters);
      } finally {
        restarted.closeAllConnections?.();
        await new Promise((done) => restarted.close(done));
      }
    });
  });
}
