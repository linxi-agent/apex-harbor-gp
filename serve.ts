// Tiny static server for playing Apex Harbor GP locally: serves game/
// on http://localhost:8080 with no dependencies. Run: node serve.ts

import { readFileSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { dirname, extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const gameRoot = join(dirname(fileURLToPath(import.meta.url)), "game");
const port = Number(process.env.PORT || 8080);

const contentTypes: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".svg": "image/svg+xml",
};

function serveFile(urlPath: string): { status: number; type: string; body: Buffer } {
  const clean = normalize(decodeURIComponent(urlPath.split("?")[0])).replace(/^(\.\.[/\\])+/, "");
  const relative = clean === "/" || clean === "." ? "index.html" : clean.replace(/^\//, "");
  const filePath = join(gameRoot, relative);
  try {
    if (!statSync(filePath).isFile()) throw new Error("not a file");
    return {
      status: 200,
      type: contentTypes[extname(filePath)] || "application/octet-stream",
      body: readFileSync(filePath),
    };
  } catch {
    return { status: 404, type: "text/plain", body: Buffer.from("not found") };
  }
}

createServer((req, res) => {
  const result = serveFile(req.url || "/");
  res.writeHead(result.status, { "content-type": result.type, "cache-control": "no-store" });
  res.end(result.body);
}).listen(port, () => {
  console.log("Apex Harbor GP at http://localhost:" + port);
});
