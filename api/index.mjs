import { handleApiRequest } from "../src/api.mjs";

function readRawJsonBody(req) {
  if (req.body !== undefined && req.body !== null) {
    if (typeof req.body === "object" && !Buffer.isBuffer(req.body)) return Promise.resolve(req.body);
    try {
      return Promise.resolve(JSON.parse(String(req.body)));
    } catch {
      return Promise.resolve(null);
    }
  }
  return new Promise((resolve) => {
    const chunks = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => {
      if (!chunks.length) return resolve(null);
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")));
      } catch {
        resolve(null);
      }
    });
    req.on("error", () => resolve(null));
  });
}

export default async function handler(req, res) {
  try {
    const proto = req.headers["x-forwarded-proto"] || "https";
    const host = req.headers["x-forwarded-host"] || req.headers.host || "localhost";
    const origin = `${proto}://${host}`;
    const parsedUrl = new URL(req.url || "/", origin);

    const rewrittenPath = parsedUrl.searchParams.get("__path");
    const pathname = rewrittenPath || parsedUrl.pathname;

    const query = {};
    for (const [k, v] of parsedUrl.searchParams.entries()) {
      if (k !== "__path") query[k] = v;
    }

    const body = req.method === "GET" || req.method === "HEAD" ? null : await readRawJsonBody(req);

    const result = await handleApiRequest({
      method: req.method,
      pathname,
      query,
      headers: req.headers,
      body,
      origin
    });

    res.statusCode = result.status || 200;
    for (const [key, value] of Object.entries(result.headers || {})) {
      res.setHeader(key, value);
    }
    res.end(result.body);
  } catch (err) {
    console.error("Vercel API error:", err);
    res.statusCode = 500;
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.end(JSON.stringify({ error: "Internal server error" }));
  }
}
