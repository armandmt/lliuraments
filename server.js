// Lliuraments server: transport only, Node built-ins, no dependencies.
// The data file is read on every request (no in-memory copy) and every
// response is JSON or a static file served from webs/ only.

import { createServer as createHttpServer } from "node:http";
import { readFile, rename, writeFile } from "node:fs/promises";
import { extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { markDelivery } from "./webs/lliuraments.js";

// The web root: everything the browser may load lives inside webs/.
const WEB_ROOT = fileURLToPath(new URL("./webs/", import.meta.url));

// Request bodies larger than this are rejected before being parsed.
const MAX_BODY_BYTES = 100 * 1024;

// HTTP status for each verdict of markDelivery; the logic layer decides what
// is wrong, this map only translates it into transport.
const DELIVERY_ERROR_STATUS = new Map([
  ["Invalid date", 400],
  ["Unknown student", 404],
  ["Unknown practice", 404],
  ["Delivery already marked", 409],
]);

const MIME_TYPES = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
};

function sendJson(res, status, payload) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  res.end(JSON.stringify(payload));
}

function sendFile(res, file, type) {
  res.writeHead(200, { "Content-Type": type, "Cache-Control": "no-store" });
  res.end(file);
}

// Resolve a URL pathname to a file inside the web root, or null when the
// path escapes webs/ (e.g. /../server.js) or has no serveable type.
function resolveStatic(pathname) {
  const relative = pathname === "/" ? "index.html" : pathname.slice(1);
  // join() normalises ".." segments; the prefix check keeps them out anyway.
  const file = join(WEB_ROOT, relative);
  if (file !== WEB_ROOT && !file.startsWith(WEB_ROOT)) return null;
  const type = MIME_TYPES[extname(file).toLowerCase()];
  return type ? { file, type } : null;
}

// Reads a request body as UTF-8 text, or resolves null when it grows over the
// size limit (the rest is drained but discarded, so the client still gets the
// error answer).
function readBody(req) {
  return new Promise((done, fail) => {
    const chunks = [];
    let size = 0;
    let tooLarge = false;
    req.on("data", (chunk) => {
      if (tooLarge) return;
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        tooLarge = true;
        chunks.length = 0;
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => done(tooLarge ? null : Buffer.concat(chunks).toString("utf8")));
    req.on("error", fail);
  });
}

// Writes through a temporary file and renames it over the target, so a reader
// never sees a half-written file.
let tempCounter = 0;
async function writeDataFile(dataFile, data) {
  const tempFile = `${dataFile}.${process.pid}.${tempCounter++}.tmp`;
  await writeFile(tempFile, `${JSON.stringify(data, null, 2)}\n`, "utf8");
  await rename(tempFile, dataFile);
}

// Serialises read-modify-write requests so two concurrent marks cannot both
// see the same empty pair. The queue holds no data, only pending work.
function createWriteQueue() {
  let tail = Promise.resolve();
  return function enqueue(task) {
    const run = tail.then(task, task);
    tail = run.then(
      () => {},
      () => {},
    );
    return run;
  };
}

async function handle(req, res, dataFile, enqueueWrite) {
  const pathname = decodeURIComponent(new URL(req.url, "http://localhost").pathname);

  if (pathname === "/api/data") {
    if (req.method !== "GET" && req.method !== "HEAD") {
      return sendJson(res, 405, { error: "Method not allowed" });
    }
    // Read the file on every request: no in-memory copy, no cache.
    let data;
    try {
      data = JSON.parse(await readFile(dataFile, "utf8"));
    } catch {
      return sendJson(res, 500, { error: "Could not read the data file" });
    }
    return sendJson(res, 200, data);
  }

  if (pathname === "/api/deliveries") {
    if (req.method !== "POST") {
      return sendJson(res, 405, { error: "Method not allowed" });
    }

    let payload;
    try {
      const body = await readBody(req);
      if (body === null) {
        return sendJson(res, 400, { error: "Request body too large" });
      }
      payload = JSON.parse(body);
    } catch {
      return sendJson(res, 400, { error: "Malformed request body" });
    }

    let answer;
    await enqueueWrite(async () => {
      let data;
      try {
        data = JSON.parse(await readFile(dataFile, "utf8"));
      } catch {
        answer = { status: 500, body: { error: "Could not read the data file" } };
        return;
      }
      const verdict = markDelivery(data, payload);
      if (!verdict.ok) {
        answer = {
          status: DELIVERY_ERROR_STATUS.get(verdict.error) ?? 400,
          body: { error: verdict.error },
        };
        return;
      }
      try {
        await writeDataFile(dataFile, verdict.data);
      } catch {
        answer = { status: 500, body: { error: "Could not write the data file" } };
        return;
      }
      answer = { status: 200, body: verdict.data };
    });
    return sendJson(res, answer.status, answer.body);
  }

  if (pathname.startsWith("/api/")) {
    return sendJson(res, 404, { error: "Not found" });
  }

  if (req.method !== "GET" && req.method !== "HEAD") {
    return sendJson(res, 405, { error: "Method not allowed" });
  }

  const target = resolveStatic(pathname);
  if (!target) return sendJson(res, 404, { error: "Not found" });

  let file;
  try {
    file = await readFile(target.file);
  } catch {
    return sendJson(res, 404, { error: "Not found" });
  }
  return sendFile(res, file, target.type);
}

// Returns the server without listening, so tests can start it on port 0
// against a temporary copy of the data.
export function createServer(dataFile) {
  const enqueueWrite = createWriteQueue();
  return createHttpServer((req, res) => {
    handle(req, res, dataFile, enqueueWrite).catch(() => {
      if (!res.headersSent) {
        sendJson(res, 500, { error: "Internal server error" });
      } else {
        res.end();
      }
    });
  });
}

// Listen only when executed directly, never when imported by a test.
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const dataFile = resolve(process.cwd(), "data", "lliuraments.json");
  const server = createServer(dataFile);
  const port = Number(process.env.PORT) || 3000;
  server.listen(port, () => {
    console.log(`Lliuraments server listening on http://localhost:${port}`);
  });
}
