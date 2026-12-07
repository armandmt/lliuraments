import test from "node:test";
import assert from "node:assert/strict";
import { copyFile, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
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
    assert.deepEqual(Object.keys(data).sort(), ["deliveries", "practices", "students"]);
    assert.ok(Array.isArray(data.practices));
    assert.ok(Array.isArray(data.students));
    assert.ok(Array.isArray(data.deliveries));
    assert.equal(data.students.length, 5);
    assert.equal(data.practices.length, 3);
    assert.equal(data.deliveries.length, 8);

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

function postDelivery(base, payload) {
  return fetch(`${base}/api/deliveries`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: typeof payload === "string" ? payload : JSON.stringify(payload),
  });
}

test("POST /api/deliveries stores a delivery and answers the full snapshot", async () => {
  await withServer("copy", async (base, dataFile) => {
    const response = await postDelivery(base, {
      studentId: 2,
      practiceId: 3,
      date: "2026-12-01",
    });
    assert.equal(response.status, 200);
    const data = await response.json();
    assert.deepEqual(Object.keys(data).sort(), ["deliveries", "practices", "students"]);
    assert.equal(data.deliveries.length, 9);
    assert.deepEqual(
      data.deliveries.find(
        (delivery) =>
          delivery.studentId === 2 && delivery.practiceId === 3,
      ),
      { studentId: 2, practiceId: 3, date: "2026-12-01" },
    );

    // The temporary file on disk holds the new delivery too.
    const onDisk = JSON.parse(await readFile(dataFile, "utf8"));
    assert.equal(onDisk.deliveries.length, 9);
    assert.ok(
      onDisk.deliveries.some(
        (delivery) =>
          delivery.studentId === 2 &&
          delivery.practiceId === 3 &&
          delivery.date === "2026-12-01",
      ),
    );
  });
});

test("POST /api/deliveries answers 404 for an unknown studentId or practiceId", async () => {
  await withServer("copy", async (base, dataFile) => {
    const before = await readFile(dataFile, "utf8");
    for (const payload of [
      { studentId: 99, practiceId: 1, date: "2026-10-14" },
      { studentId: 1, practiceId: 99, date: "2026-10-14" },
    ]) {
      const response = await postDelivery(base, payload);
      assert.equal(response.status, 404);
      const body = await response.json();
      assert.equal(typeof body.error, "string");
    }
    assert.equal(await readFile(dataFile, "utf8"), before);
  });
});

test("POST /api/deliveries answers 409 for an already marked pair", async () => {
  await withServer("copy", async (base, dataFile) => {
    const before = await readFile(dataFile, "utf8");
    const response = await postDelivery(base, {
      studentId: 1,
      practiceId: 1,
      date: "2026-10-20",
    });
    assert.equal(response.status, 409);
    const body = await response.json();
    assert.equal(typeof body.error, "string");
    assert.equal(await readFile(dataFile, "utf8"), before);
  });
});

test("POST /api/deliveries answers 400 for an empty body and a malformed date", async () => {
  await withServer("copy", async (base, dataFile) => {
    const before = await readFile(dataFile, "utf8");

    const empty = await postDelivery(base, "");
    assert.equal(empty.status, 400);
    assert.equal(typeof (await empty.json()).error, "string");

    const malformed = await postDelivery(base, {
      studentId: 2,
      practiceId: 3,
      date: "2026-13-45",
    });
    assert.equal(malformed.status, 400);
    assert.equal(typeof (await malformed.json()).error, "string");

    assert.equal(await readFile(dataFile, "utf8"), before);
  });
});

test("two concurrent POSTs for the same pair store exactly one delivery", async () => {
  await withServer("copy", async (base, dataFile) => {
    const payload = { studentId: 2, practiceId: 3, date: "2026-12-01" };
    const responses = await Promise.all([
      postDelivery(base, payload),
      postDelivery(base, payload),
    ]);
    assert.deepEqual(
      responses.map((response) => response.status).sort(),
      [200, 409],
    );

    const onDisk = JSON.parse(await readFile(dataFile, "utf8"));
    const matching = onDisk.deliveries.filter(
      (delivery) =>
        delivery.studentId === 2 && delivery.practiceId === 3,
    );
    assert.equal(matching.length, 1);
    assert.equal(onDisk.deliveries.length, 9);
  });
});
