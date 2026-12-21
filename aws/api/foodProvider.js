import { getSecrets } from "./secrets.js";

export class FoodError extends Error {
  constructor(status, category = "schema", upstream) {
    super("Food service unavailable");
    this.status = status;
    this.category = category;
    this.upstream = upstream;
  }
}
export function requireData(ok) {
  if (!ok) throw new FoodError(502);
}
const pending = new Map();
export function once(id, work) {
  if (!pending.has(id))
    pending.set(
      id,
      Promise.resolve()
        .then(work)
        .finally(() => pending.delete(id)),
    );
  return pending.get(id);
}
export async function providerJson(
  url,
  { request = fetch, secrets = getSecrets },
  signal,
) {
  const usda = url.hostname === "api.nal.usda.gov";
  requireData(
    url.protocol === "https:" &&
      !url.port &&
      (usda || url.hostname === "api.foodoscope.com"),
  );
  const field = usda ? "USDA_API_KEY" : "FOODOSCOPE_API_KEY";
  let key;
  try {
    key = (await secrets(field))[field];
  } catch {
    throw new FoodError(503, "credentials");
  }
  if (typeof key !== "string" || !key.trim())
    throw new FoodError(503, "credentials");
  key = key.trim();
  let stage = "network";
  try {
    const headers = usda
      ? { "X-Api-Key": key }
      : { Authorization: "Bearer " + key.replace(/^Bearer +/i, "") };
    const res = await request(url, { headers, redirect: "error", signal });
    if (!res.ok)
      throw new FoodError(
        res.status === 429 ? 429 : res.status === 404 ? 404 : 502,
        [401, 403].includes(res.status)
          ? "provider_auth"
          : res.status === 429
            ? "rate_limit"
            : "http",
        Number.isInteger(res.status) ? res.status : undefined,
      );
    stage = "json";
    const data = await res.json();
    requireData(
      data &&
        typeof data === "object" &&
        !JSON.stringify(data).includes(
          usda ? key : key.replace(/^Bearer +/i, ""),
        ) &&
        !failed(data),
    );
    return data;
  } catch (e) {
    if (e instanceof FoodError) throw e;
    const timeout =
      signal?.aborted || ["AbortError", "TimeoutError"].includes(e?.name);
    throw new FoodError(timeout ? 504 : 502, timeout ? "timeout" : stage);
  }
}

export function failed(data) {
  return !!(
    data?.error ||
    (Array.isArray(data?.errors) ? data.errors.length : data?.errors) ||
    data?.success === false ||
    data?.ok === false ||
    Number(data?.statusCode ?? data?.status) >= 400 ||
    /^(error|failed|failure|unauthorized|forbidden)$/i.test(data?.status)
  );
}
