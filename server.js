// Lliuraments server: transport only, Node built-ins, no dependencies.
// The data file is read on every request (no in-memory copy) and every
// response is JSON or a static file served from webs/ only.

import { createServer as createHttpServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, resolve } from "node:path";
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

async function handle(req, res, dataFile) {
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
  return createHttpServer((req, res) => {
    handle(req, res, dataFile).catch(() => {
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
