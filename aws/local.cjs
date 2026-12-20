const { createServer } = require("node:http");
const { resolveWeather } = require("./weather");
const entries = new Map();
const cache = {
  get: (id) => entries.get(id),
  put: (item) => entries.set(item.id, item),
};
const store = {
  read: (id) => {
    const item = entries.get(id);
    return item?.expires > Date.now() ? item.data : null;
  },
  write: (id, data, ttl, sort = "") =>
    entries.set(id + sort, { data, expires: Date.now() + ttl * 1000 }),
  purge: (id) => {
    for (const k of entries.keys()) if (k.startsWith(id)) entries.delete(k);
  },
  list: (id) =>
    [...entries]
      .filter(([key, v]) => key.startsWith(id) && v.expires > Date.now())
      .map(([, v]) => v.data)
      .reverse()
      .slice(0, 30),
};
createServer(async (req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Headers", "authorization,content-type");
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,DELETE,OPTIONS");
  res.setHeader("Content-Type", "application/json");
  if (req.method === "OPTIONS") return res.end();
  try {
    const at = new URL(req.url, "http://127.0.0.1");
    if (at.pathname === "/weather") {
      const city = at.searchParams.get("city") || "pune";
      return res.end(JSON.stringify(await resolveWeather({ cache, city })));
    }
    let body = "";
    for await (const part of req) {
      body += part;
      if (body.length > 64000) throw Error();
    }
    const { route } = at.pathname.startsWith("/planning/")
      ? await import("./plan/index.js")
      : await import("./api/index.js");
    const url = new URL(req.url, "http://127.0.0.1");
    const response = await route(
      {
        rawPath: url.pathname,
        queryStringParameters: Object.fromEntries(url.searchParams),
        requestContext: { http: { method: req.method } },
        headers: req.headers,
        body,
      },
      store,
    );
    res.writeHead(response.statusCode, response.headers);
    res.end(response.body);
  } catch {
    res.writeHead(503);
    res.end("{}");
  }
}).listen(8787, "127.0.0.1", () =>
  console.log("Demo API http://127.0.0.1:8787"),
);
