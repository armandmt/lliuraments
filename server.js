// Lliuraments server: transport only, Node built-ins, no dependencies.
// The data file is read on every request (no in-memory copy) and every
// response is JSON or a static file served from webs/ only.

import { createServer as createHttpServer } from "node:http";
import { readFile, writeFile, rename, rm, realpath } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { markDelivery, undoDelivery, addStudent, renameStudent, deleteStudent,
  addPractice, editPractice, deletePractice } from "./webs/lliuraments.js";
import { extname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

// The web root: everything the browser may load lives inside webs/.
const WEB_ROOT = fileURLToPath(new URL("./webs/", import.meta.url));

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

async function readBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size <= 100 * 1024) chunks.push(chunk);
  }
  if (size > 100 * 1024) throw new Error("Body too large");
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

async function saveDelivery(res, dataFile, payload) {
  const data = JSON.parse(await readFile(dataFile, "utf8"));
  const result = markDelivery(data, payload);
  if (!result.ok) {
    const status = result.error === "Unknown student or practice" ? 404
      : result.error === "Delivery already marked" ? 409 : 400;
    return sendJson(res, status, { error: result.error });
  }
  const temporary = `${dataFile}.${randomUUID()}.tmp`;
  try {
    await writeFile(temporary, JSON.stringify(result.data, null, 2) + "\n", { flag: "wx" });
    await rename(temporary, dataFile);
  } finally {
    await rm(temporary, { force: true });
  }
  return sendJson(res, 200, result.data);
}

async function handle(req, res, dataFile, enqueueWrite) {
  const pathname = decodeURIComponent(new URL(req.url, "http://localhost").pathname);

  const memberPath = pathname.match(/^\/api\/(students|practices)(?:\/([^/]+))?$/);
  if (memberPath) {
    const [, collection, id] = memberPath;
    const mutations = collection === "students"
      ? { POST: addStudent, PUT: renameStudent, DELETE: deleteStudent }
      : { POST: addPractice, PUT: editPractice, DELETE: deletePractice };
    const allowed = id === undefined ? req.method === "POST"
      : req.method === "PUT" || req.method === "DELETE";
    if (!allowed) return sendJson(res, 405, { error: "Method not allowed" });
    let payload;
    try {
      if (req.method === "DELETE") {
        let size = 0;
        for await (const chunk of req) size += chunk.length;
        if (size) throw new Error("Request body must be empty");
        payload = {};
      } else {
        payload = await readBody(req);
        if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
          throw new Error("Invalid request body");
        }
      }
    } catch {
      return sendJson(res, 400, { error: "Invalid request body" });
    }
    if (id !== undefined) payload = { ...payload, id: Number(id) };
    return enqueueWrite(async () => {
      const data = JSON.parse(await readFile(dataFile, "utf8"));
      const result = mutations[req.method](data, payload);
      if (!result.ok) return sendJson(res, result.error === "Unknown id" ? 404 : 400,
        { error: result.error });
      const temporary = `${dataFile}.${randomUUID()}.tmp`;
      try {
        await writeFile(temporary, JSON.stringify(result.data, null, 2) + "\n", { flag: "wx" });
        await rename(temporary, dataFile);
      } finally {
        await rm(temporary, { force: true });
      }
      return sendJson(res, 200, result.data);
    });
  }

  const undoPath = pathname.match(/^\/api\/deliveries\/([^/]+)\/([^/]+)$/);
  if (undoPath) {
    if (req.method !== "DELETE") {
      return sendJson(res, 405, { error: "Method not allowed" });
    }
    let size = 0;
    for await (const chunk of req) size += chunk.length;
    if (size) return sendJson(res, 400, { error: "Request body must be empty" });
    return enqueueWrite(async () => {
      const data = JSON.parse(await readFile(dataFile, "utf8"));
      const result = undoDelivery(data, {
        studentId: Number(undoPath[1]), practiceId: Number(undoPath[2]),
      });
      if (!result.ok) return sendJson(res, 404, { error: result.error });
      const temporary = `${dataFile}.${randomUUID()}.tmp`;
      try {
        await writeFile(temporary, JSON.stringify(result.data, null, 2) + "\n", { flag: "wx" });
        await rename(temporary, dataFile);
      } finally {
        await rm(temporary, { force: true });
      }
      return sendJson(res, 200, result.data);
    });
  }

  if (pathname === "/api/deliveries") {
    if (req.method !== "POST") {
      return sendJson(res, 405, { error: "Method not allowed" });
    }
    let payload;
    try {
      payload = await readBody(req);
    } catch {
      return sendJson(res, 400, { error: "Invalid request body" });
    }
    return enqueueWrite(() => saveDelivery(res, dataFile, payload));
  }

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
    const root = await realpath(WEB_ROOT);
    const resolved = await realpath(target.file);
    if (!resolved.startsWith(root + sep)) {
      return sendJson(res, 404, { error: "Not found" });
    }
    file = await readFile(resolved);
  } catch {
    return sendJson(res, 404, { error: "Not found" });
  }
  return sendFile(res, file, target.type);
}

// Returns the server without listening, so tests can start it on port 0
// against a temporary copy of the data.
export function createServer(dataFile) {
  let writes = Promise.resolve();
  const enqueueWrite = (operation) => {
    const next = writes.then(operation);
    writes = next.catch(() => {});
    return next;
  };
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
