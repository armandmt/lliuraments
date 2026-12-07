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
