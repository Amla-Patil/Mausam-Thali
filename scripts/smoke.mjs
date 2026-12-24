import assert from "node:assert/strict";
const [, , api, reports, origin] = process.argv;
for (const base of [api, reports])
  assert.match(
    base,
    /^https:\/\/[a-z0-9]+\.execute-api\.ap-south-1\.amazonaws\.com$/,
  );
assert.match(origin, /^https:\/\/[a-z0-9.-]+(:\d+)?$/i);
for (const [base, path] of [
  [api, "/consumer"],
  [api, "/consent"],
  [api, "/weather?city=pune"],
  [reports, "/reports"],
]) {
  const method = base === reports ? "POST" : "GET";
  const url = base + path;
  const request = (method, headers) =>
    fetch(url, {
      method,
      headers,
      redirect: "error",
      signal: AbortSignal.timeout(12000),
    });
  const preflight = await request("OPTIONS", {
    origin,
    "access-control-request-method": method,
    "access-control-request-headers": "authorization,content-type",
  });
  assert(preflight.ok);
  assert.equal(preflight.headers.get("access-control-allow-origin"), origin);
  const res = await request(method, { origin });
  assert(
    [401, 403].includes(res.status),
    path + " unexpected anonymous status " + res.status,
  );
  console.log(
    path,
    res.status,
    res.headers.get("apigw-requestid")?.slice(0, 6),
  );
}
