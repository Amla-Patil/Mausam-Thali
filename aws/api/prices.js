import mapping from "./price-map.json" with { type: "json" };

const endpoint =
  "https://api.data.gov.in/resource/9ef84268-d588-465a-a308-a864a43d0070";
const clean = (value) =>
  String(value ?? "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
const aliases = new Map(
  Object.entries(mapping).flatMap(([food, names]) =>
    names.map((name) => [clean(name), food]),
  ),
);
const maxAge = 72 * 3600000;
const midnight = (date) => Date.parse(date + "T00:00:00+05:30");
const median = (values) => {
  values.sort((a, b) => a - b);
  const i = Math.floor(values.length / 2);
  return values.length % 2 ? values[i] : (values[i - 1] + values[i]) / 2;
};

// This feed often omits units. Assume INR/quintal for ordinary bulk lots
// only. Never convert bunches, pieces or suspiciously small unitless prices.
function quote(row, food) {
  const unit = clean(clean(row.price_unit) || row.unit).replace(
    /^(inr|rs\.?|₹)\s*(\/|per)\s*/,
    "",
  );
  if (
    clean(row.price_unit) &&
    clean(row.unit) &&
    clean(row.price_unit) !== clean(row.unit)
  )
    return;
  const amount = Number(row.modal_price);
  if (
    !Number.isFinite(amount) ||
    amount <= 0 ||
    (row.min_price != null && amount < Number(row.min_price)) ||
    (row.max_price != null && amount > Number(row.max_price))
  )
    return;
  if (["kg", "kilogram", "kgs"].includes(unit))
    return { rate: amount, assumed: false };
  if (unit && !["quintal", "qtl", "qt", "100 kg"].includes(unit)) return;
  if (
    !unit &&
    (amount < 100 ||
      ["Methi", "Spinach", "Mint", "Banana", "Lemon"].includes(food))
  )
    return;
  return { rate: amount / 100, assumed: !unit };
}

// Latest date per food. Each market gets one vote regardless of variety count.
export function convert(records, now = Date.now()) {
  const groups = new Map();
  for (const row of records) {
    if (clean(row?.state) !== "maharashtra" || clean(row.district) !== "pune")
      continue;
    const food = aliases.get(clean(row.commodity));
    const market = clean(row.market);
    const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(
      String(row.arrival_date).trim(),
    );
    if (!food || !market || !match) continue;
    const [, day, month, year] = match;
    const date = [year, month, day].join("-");
    const utc = Date.parse(date + "T00:00:00Z");
    const age = now - midnight(date);
    if (
      !Number.isFinite(utc) ||
      new Date(utc).toISOString().slice(0, 10) !== date ||
      age < 0 ||
      age >= maxAge
    )
      continue;
    const price = quote(row, food);
    if (!price || price.rate >= 10000) continue;
    let group = groups.get(food);
    if (!group || date > group.date) {
      group = { date, markets: new Map(), assumed: false };
      groups.set(food, group);
    }
    if (date !== group.date) continue;
    group.assumed ||= price.assumed;
    if (!group.markets.has(market)) group.markets.set(market, new Set());
    group.markets.get(market).add(price.rate);
  }
  const prices = {};
  for (const [food, { date, markets, assumed }] of groups) {
    const rates = Array.from(markets.values(), (set) => median([...set]));
    prices[food] = {
      date,
      rate: Number(median(rates).toFixed(2)),
      marketCount: rates.length,
      unitAssumed: assumed,
    };
  }
  return prices;
}

// Bound pagination to fit the Lambda timeout. Reject incomplete snapshots.
export async function fetchPune(key, request = fetch) {
  const signal = AbortSignal.timeout(7500);
  const rows = [];
  let total;
  for (let page = 0; page < 12; page++) {
    const url = new URL(endpoint);
    url.search = new URLSearchParams({
      "api-key": key,
      format: "json",
      limit: "100",
      offset: String(rows.length),
      "filters[state.keyword]": "Maharashtra",
      "filters[district]": "Pune",
    });
    const res = await request(url, { signal, redirect: "error" });
    if (!res.ok) throw Error("Mandi request failed");
    const data = await res.json();
    if (!/^\d+$/.test(String(data.total)) || !/^\d+$/.test(String(data.offset)))
      throw Error("Invalid pagination");
    total ??= Number(data.total);
    if (
      data.status !== "ok" ||
      !Array.isArray(data.records) ||
      !Number.isSafeInteger(total) ||
      total < 0 ||
      Number(data.total) !== total ||
      Number(data.offset) !== rows.length
    )
      throw Error("Invalid mandi page");
    rows.push(...data.records);
    if (rows.length === total) return rows;
    if (!data.records.length || rows.length > total) break;
  }
  throw Error("Incomplete mandi result");
}

async function loadKey() {
  // Lazy import keeps offline builds independent of the AWS SDK.
  const { getSecrets } = await import("./secrets.js");
  return (await getSecrets()).MANDI_KEY;
}

export async function getPrices(
  store,
  force = false,
  keyProvider = loadKey,
  request = fetch,
) {
  const id = "mandi-pune-v3";
  // Never serialize provider errors, URLs or credential values.
  function warn(stage, error) {
    console.warn(
      JSON.stringify({
        event: "mandi",
        stage,
        timeout: ["TimeoutError", "AbortError"].includes(error?.name),
      }),
    );
  }
  async function save(value, ttl) {
    try {
      await store.write(id, value, ttl);
    } catch (error) {
      warn("cache_write", error);
    }
  }
  let cached;
  try {
    const item = await store.read(id);
    if (item && Date.parse(item.expiresAt) > Date.now()) {
      cached =
        item.source === "Agmarknet" ? { ...item, status: "cached" } : item;
    }
  } catch (error) {
    warn("cache_read", error);
  }
  if (cached && !force) return cached;
  let stage = "credentials";
  try {
    const key = await keyProvider();
    if (typeof key !== "string" || !key.trim()) throw Error();
    stage = "fetch";
    const rows = await fetchPune(key, request);
    stage = "no_usable_quotes";
    const prices = convert(rows);
    if (!Object.keys(prices).length) throw Error();
    const now = Date.now();
    const expiry = Math.min(
      now + 21600000,
      ...Object.values(prices).map((p) => midnight(p.date) + maxAge),
    );
    const value = {
      source: "Agmarknet",
      status: "live",
      prices,
      records: rows.length,
      fetchedAt: new Date(now).toISOString(),
      expiresAt: new Date(expiry).toISOString(),
    };
    const ttl = Math.floor((expiry - now) / 1000);
    if (ttl > 0) await save(value, ttl);
    return value;
  } catch (error) {
    warn(stage, error);
  }
  if (cached && Date.parse(cached.expiresAt) > Date.now()) return cached;
  const fallback = {
    source: "Catalogue estimates",
    status: "estimate",
    prices: {},
    expiresAt: new Date(Date.now() + 300000).toISOString(),
  };
  await save(fallback, 300);
  return fallback;
}
