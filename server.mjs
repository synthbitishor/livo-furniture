import http from "node:http";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { handleApiRequest, renderSeoPageHtml } from "./src/api.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PUBLIC_DIR = path.join(__dirname, "public");
const PORT = Number(process.env.PORT || 3000);

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".xml": "application/xml; charset=utf-8",
  ".txt": "text/plain; charset=utf-8"
};

function readRequestBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on("data", (chunk) => {
      total += chunk.length;
      if (total > 8 * 1024 * 1024) {
        reject(new Error("Payload too large"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      if (!chunks.length) return resolve(null);
      const raw = Buffer.concat(chunks).toString("utf8");
      try {
        resolve(JSON.parse(raw));
      } catch {
        resolve(null);
      }
    });
    req.on("error", reject);
  });
}

async function serveStaticFile(res, filePath) {
  try {
    const stat = await fs.stat(filePath);
    if (!stat.isFile()) return false;
    const ext = path.extname(filePath).toLowerCase();
    const content = await fs.readFile(filePath);
    res.writeHead(200, {
      "Content-Type": MIME_TYPES[ext] || "application/octet-stream",
      "Cache-Control":
        ext === ".webp" || ext === ".png" || ext === ".jpg"
          ? "public, max-age=86400"
          : ext === ".html"
            ? "no-cache"
            : "public, max-age=3600"
    });
    res.end(content);
    return true;
  } catch {
    return false;
  }
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url || "/", `http://${req.headers.host || `localhost:${PORT}`}`);
    const pathname = url.pathname;

    // API + dynamic SEO sitemap/robots
    if (pathname.startsWith("/api/") || pathname === "/sitemap.xml" || pathname === "/robots.txt") {
      const body = req.method === "GET" || req.method === "HEAD" ? null : await readRequestBody(req);
      const result = await handleApiRequest({
        method: req.method,
        pathname,
        query: Object.fromEntries(url.searchParams.entries()),
        headers: req.headers,
        body,
        origin: url.origin
      });
      res.writeHead(result.status, result.headers);
      res.end(result.body);
      return;
    }

    // Admin route
    if (pathname === "/admin" || pathname === "/admin/") {
      const served = await serveStaticFile(res, path.join(PUBLIC_DIR, "admin.html"));
      if (served) return;
    }

    // Server-side SEO HTML injection for Home, Category, and Product routes
    if (
      req.method === "GET" &&
      (pathname === "/" || pathname.startsWith("/product/") || pathname.startsWith("/category/"))
    ) {
      const html = await renderSeoPageHtml(pathname, url.origin);
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-cache" });
      res.end(html);
      return;
    }

    // Static assets under public/
    const decodedPath = decodeURIComponent(pathname);
    const safeRelative = path.normalize(decodedPath).replace(/^(\.\.[/\\])+/, "");
    const candidate = path.join(PUBLIC_DIR, safeRelative);

    if (candidate.startsWith(PUBLIC_DIR) && (await serveStaticFile(res, candidate))) {
      return;
    }

    // Fallback SSR index.html
    const html = await renderSeoPageHtml("/", url.origin);
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    res.end(html);
  } catch (err) {
    console.error("Server error:", err);
    res.writeHead(500, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ error: "Internal server error" }));
  }
});

server.listen(PORT, () => {
  console.log(`Livo Furniture Storefront & CMS running at http://localhost:${PORT}`);
  console.log(`Admin CMS Dashboard: http://localhost:${PORT}/admin`);
});
