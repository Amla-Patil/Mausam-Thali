import { createHash, randomUUID } from "node:crypto";
import { validHealth } from "./core/healthSafety.js";
import { historyLabs as labs } from "./core/biomarkers.js";
import { foods } from "./core/data.js";
import { accountStore } from "./accountStore.js";

export function accountOwner(event, env = process.env) {
  const jwt = event.requestContext?.authorizer?.jwt,
    c = jwt?.claims;
  if (
    !env.ACCOUNT_ISSUER ||
    !env.ACCOUNT_CLIENT ||
    !c ||
    c.iss !== env.ACCOUNT_ISSUER ||
    c.client_id !== env.ACCOUNT_CLIENT ||
    c.token_use !== "access" ||
    typeof c.sub !== "string" ||
    !c.sub.trim() ||
    c.sub.length > 128 ||
    !Number.isSafeInteger(Number(c.exp)) ||
    Number(c.exp) <= Date.now() / 1000 ||
    !Array.isArray(jwt.scopes) ||
    !jwt.scopes.includes("openid")
  )
    return null;
  return createHash("sha256")
    .update(JSON.stringify([c.iss, c.sub]))
    .digest("hex");
}
const initial = { history: false, reports: false, ai: false };
const object = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
const only = (x, keys) =>
  object(x) && Object.keys(x).every((k) => keys.includes(k));
const exact = (x, keys) =>
  only(x, keys) && Object.keys(x).length === keys.length;
const validConsent = (x) =>
  exact(x, Object.keys(initial)) &&
  Object.values(x).every((v) => typeof v === "boolean");
const between = (v, min, max) => Number.isFinite(v) && v >= min && v <= max;
export function validProfile(p) {
  if (
    !only(p, ["basic", "dietary", "health", "meals", "budget"]) ||
    !Object.keys(p).length
  )
    return false;
  const { basic: b, dietary: d, meals: m } = p;
  if (
    b !== undefined &&
    (!exact(b, ["city", "age", "weight", "height"]) ||
      b.city !== "Pune" ||
      !Number.isInteger(b.age) ||
      !between(b.age, 20, 120) ||
      !between(b.weight, 20, 400) ||
      !between(b.height, 80, 250))
  )
    return false;
  if (
    d !== undefined &&
    (!exact(d, ["diet", "goal"]) ||
      !["Veg", "Eggs", "Non-veg"].includes(d.diet) ||
      ![
        "Build muscle",
        "General health",
        "Manage cholesterol",
        "Lose weight",
      ].includes(d.goal))
  )
    return false;
  if (
    m !== undefined &&
    (!exact(m, ["exclude", "festival"]) ||
      !["", "lohri", "sankranti"].includes(m.festival) ||
      !Array.isArray(m.exclude) ||
      m.exclude.length > 10 ||
      new Set(m.exclude).size !== m.exclude.length ||
      !m.exclude.every((n) => typeof n === "string" && Object.hasOwn(foods, n)))
  )
    return false;
  return (
    validHealth(p.health) &&
    (!p.health || !("medications" in p.health || "supplements" in p.health)) &&
    (p.budget === undefined ||
      (Number.isInteger(p.budget) && between(p.budget, 0, 99999)))
  );
}
const idPattern =
  /^\d{4}-\d{2}-\d{2}_[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
function measurement(x) {
  if (
    !exact(x, ["confirmed", "date", "source", "measurements"]) ||
    x.confirmed !== true ||
    typeof x.date !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(x.date) ||
    !Number.isFinite(Date.parse(x.date)) ||
    new Date(x.date).toISOString().slice(0, 10) !== x.date ||
    x.date > new Date(Date.now() + 19800000).toISOString().slice(0, 10) ||
    !["Manual", "CSV", "PDF.js", "Tesseract.js", "AWS Textract"].includes(
      x.source,
    )
  )
    return false;
  const m = x.measurements;
  return (
    only(
      m,
      labs.map(([name]) => name),
    ) &&
    Object.keys(m).length > 0 &&
    labs.every(
      ([name, unit]) =>
        !Object.hasOwn(m, name) ||
        (exact(m[name], ["value", "unit"]) &&
          m[name].unit === unit &&
          between(m[name].value, 0, Number.MAX_SAFE_INTEGER)),
    )
  );
}
function reply(statusCode, data = {}) {
  return {
    statusCode,
    headers: {
      "cache-control": "no-store",
      "content-type": "application/json",
    },
    body: JSON.stringify(data),
  };
}
export async function accountRoute(
  event,
  open = accountStore,
  env = process.env,
) {
  const owner = accountOwner(event, env);
  if (!owner) return reply(401);
  const method = event.requestContext.http.method,
    path = event.rawPath,
    q = event.queryStringParameters ?? {};
  const history = path === "/history" && method === "GET";
  if (
    event.isBase64Encoded ||
    event.body?.length > 32000 ||
    !only(q, history ? ["limit", "cursor"] : []) ||
    (event.body && !["POST", "PUT"].includes(method))
  )
    return reply(400);
  let data;
  try {
    data = JSON.parse(event.body || "{}");
  } catch {
    return reply(400);
  }
  try {
    const store = await open(owner);
    if (path === "/account/data" && method === "DELETE") {
      await store.erase();
      return reply(200, { deleted: true });
    }
    const previous = await store.read("consent");
    const consent = previous ?? initial;
    if (!validConsent(consent))
      return method === "GET" && path === "/consent"
        ? reply(200, initial)
        : reply(409);
    if (path === "/consent") {
      if (method === "GET") return reply(200, consent);
      if (
        method !== "PUT" ||
        !only(data, Object.keys(initial)) ||
        !Object.keys(data).length ||
        !Object.values(data).every((v) => typeof v === "boolean")
      )
        return reply(400);
      const next = { ...consent, ...data };
      await store.consent(next, previous);
      return reply(200, next);
    }
    if (path === "/profile" && method === "DELETE") {
      await store.remove("profile");
      return reply(200, { deleted: true });
    }
    if (method === "DELETE" && path.startsWith("/history/")) {
      const id = path.slice(9);
      if (!idPattern.test(id)) return reply(400);
      return (await store.remove("history#" + id))
        ? reply(200, { deleted: true })
        : reply(404);
    }
    if (!consent.history) return reply(403);
    if (path === "/profile") {
      if (method === "GET")
        return reply(200, { profile: (await store.read("profile")) ?? null });
      if (method !== "PUT" || !validProfile(data)) return reply(400);
      await store.write("profile", data, "history");
      return reply(200, { profile: data });
    }
    if (history) {
      if (
        (q.cursor !== undefined && !idPattern.test(q.cursor)) ||
        !/^(?:[1-9]|1\d|20)$/.test(q.limit ?? "10")
      )
        return reply(400);
      const page = await store.page(
        "history#",
        Number(q.limit ?? 10),
        q.cursor,
      );
      return reply(200, page);
    }
    if (path === "/history" && method === "POST") {
      if (!measurement(data)) return reply(400);
      const record = { ...data, id: data.date + "_" + randomUUID() };
      await store.write("history#" + record.id, record, "history");
      return reply(201, record);
    }
    return reply(404);
  } catch {
    return reply(503);
  }
}
export const handler = (event) => accountRoute(event);
