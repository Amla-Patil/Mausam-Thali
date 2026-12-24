import { createHash, randomUUID } from "node:crypto";
import { identify, maxBytes, mime, pageLimit } from "./limits.js";

export const hash = (s) => createHash("sha256").update(s).digest("hex");
const reply = (statusCode, data = {}) => ({
  statusCode,
  headers: { "content-type": "application/json", "cache-control": "no-store" },
  body: JSON.stringify(data),
});
export const now = () => Math.floor(Date.now() / 1000);
export async function handle(event, io, enabled = false) {
  if (!enabled) return reply(404);
  const jwt = event.requestContext?.authorizer?.jwt;
  const claims = jwt?.claims;
  const cognito = !!process.env.ACCOUNT_TABLE;
  if (
    cognito &&
    (!process.env.ACCOUNT_ISSUER ||
      !process.env.ACCOUNT_CLIENT ||
      claims?.iss !== process.env.ACCOUNT_ISSUER ||
      claims.client_id !== process.env.ACCOUNT_CLIENT ||
      claims.token_use !== "access" ||
      !Number.isSafeInteger(Number(claims.exp)) ||
      Number(claims.exp) <= Date.now() / 1000 ||
      !Array.isArray(jwt.scopes) ||
      !jwt.scopes.includes("openid"))
  )
    return reply(401);
  if (
    typeof claims?.sub !== "string" ||
    !claims.sub.trim() ||
    !claims.iss ||
    (!cognito &&
      !String(claims.scope ?? "")
        .split(" ")
        .includes("reports:process"))
  )
    return reply(401);
  const method = event.requestContext.http?.method,
    path = event.rawPath;
  const owner = hash(JSON.stringify([claims.iss, claims.sub]));
  try {
    if (cognito && method !== "DELETE" && !(await io.allowed(owner)))
      return reply(403);
    if (path === "/reports" && method === "POST") {
      if (event.isBase64Encoded || !event.body || event.body.length > 512)
        return reply(400);
      let input;
      try {
        input = JSON.parse(event.body);
      } catch {
        return reply(400);
      }
      if (
        input?.consent !== true ||
        Object.keys(input).some(
          (k) => !["kind", "size", "checksum", "consent"].includes(k),
        )
      )
        return reply(403);
      const { kind, size, checksum } = input;
      if (
        typeof kind !== "string" ||
        !Object.hasOwn(mime, kind) ||
        !Number.isInteger(size) ||
        size < 16 ||
        size > maxBytes ||
        typeof checksum !== "string" ||
        !/^[A-Za-z0-9+/]{43}=$/.test(checksum)
      )
        return reply(400);
      const id = randomUUID(),
        key = owner + "/" + id;
      const upload = await io.sign(key, kind, size, checksum);
      await io.create(key, { kind, size, expires: now() + 3600 });
      return reply(201, { id, upload });
    }
    const match =
      /^\/reports\/([a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12})(\/start)?$/.exec(
        path,
      );
    if (!match) return reply(404);
    const key = owner + "/" + match[1];
    const record = await io.read(key);
    if (!record) return reply(404);
    if (method === "DELETE" && !match[2]) {
      await io.remove(key);
      return reply(200, { deleted: true });
    }
    if (record.expires <= now()) return reply(410);
    if (method === "POST" && match[2]) {
      if (!record.job) {
        const bytes = await io.bytes(key, record.size);
        try {
          identify(bytes, record.kind);
          if (record.kind === "pdf") {
            pageLimit(await io.pages(bytes));
          }
        } catch {
          return reply(422);
        }
        const job = await io.start(key);
        await io.attach(key, job);
      }
      return reply(202, { status: "processing" });
    }
    if (method !== "GET" || match[2] || !record.job) return reply(409);
    const lines = [];
    let token, pageCount;
    for (let i = 0; i < 40; i++) {
      const result = await io.poll(record.job, token);
      if (result.JobStatus === "IN_PROGRESS")
        return reply(202, { status: "processing" });
      if (result.JobStatus !== "SUCCEEDED") return reply(502);
      pageLimit(result.DocumentMetadata?.Pages);
      pageCount ??= result.DocumentMetadata.Pages;
      if (result.DocumentMetadata.Pages !== pageCount) return reply(422);
      for (const b of result.Blocks ?? []) {
        if (b.BlockType !== "LINE" || !b.Text) continue;
        const box = b.Geometry?.BoundingBox;
        if (!box || lines.length >= 3000 || b.Text.length > 1000)
          return reply(422);
        lines.push({
          text: b.Text,
          confidence: b.Confidence,
          page: b.Page,
          x: box.Left,
          y: box.Top,
          height: box.Height,
        });
      }
      token = result.NextToken;
      if (!token) {
        if ((await io.read(key))?.job !== record.job) return reply(404);
        return reply(200, { status: "complete", pageCount, lines });
      }
    }
    return reply(422);
  } catch {
    return reply(503);
  }
}
