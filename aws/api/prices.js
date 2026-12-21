import mapping from "./price-map.json" with { type: "json" };

import { getCity } from "./cities.mjs";
import { failed } from "./foodProvider.js";
const coverage = {
  Pune: { state: "Maharashtra", district: "Pune" },
  Mumbai: { state: "Maharashtra", district: "Mumbai" },
  Delhi: { state: "NCT of Delhi", district: "Delhi" },
};
const endpoint =
  "https://api.data.gov.in/resource/9ef84268-d588-465a-a308-a864a43d0070";
const clean = (value) =>
  String(value ?? "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ")
    .replace(/\s*([()])\s*/g, "$1");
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
  const units = [row.price_unit, row.unit]
    .map(clean)
    .filter(Boolean)
    .map((x) => {
      const u = x.replace(/^(?:inr|rs\.?|₹)\s*(?:\/|per)\s*/, "");
      if (/^(kg|kgs|kilograms?)$/.test(u)) return "kg";
      if (/^(quintals?|qtl|qt|100\s*kg)$/.test(u)) return "quintal";
      return "unknown";
    });
  if (new Set(units).size > 1 || units.includes("unknown")) return;
  const unit = units[0];
  if (!/^[0-9]+(?:\.[0-9]+)?$/.test(String(row.modal_price).trim())) return;
  const amount = Number(row.modal_price);
  if (
    !Number.isFinite(amount) ||
    amount <= 0 ||
    (row.min_price != null && !(amount >= Number(row.min_price))) ||
    (row.max_price != null && !(amount <= Number(row.max_price)))
  )
    return;
  if (unit === "kg") return { rate: amount, assumed: false };

  if (
    !unit &&
    (amount < 100 ||
      ["Methi", "Spinach", "Mint", "Banana", "Lemon"].includes(food))
  )
    return;
  return { rate: amount / 100, assumed: !unit };
}

// Latest date per food. Each market gets one vote regardless of variety count.
export function convert(records, now = Date.now(), city = "Pune") {
  const area = coverage[getCity(city)?.name];
  if (!area) return {};
  const groups = new Map();
  for (const row of records) {
    if (
      clean(row?.state) !== clean(area.state) ||
      clean(row.district) !== clean(area.district)
    )
      continue;
    if (typeof row.commodity !== "string" || typeof row.market !== "string")
      continue;
    const food = aliases.get(clean(row.commodity));
    const market = clean(row.market);
    const input = String(row.arrival_date ?? "").trim();
    const dmy = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(input);
    const date = dmy
      ? [dmy[3], dmy[2].padStart(2, "0"), dmy[1].padStart(2, "0")].join("-")
      : input;
    if (
      !food ||
      !market ||
      market.length > 100 ||
      !/^\d{4}-\d{2}-\d{2}$/.test(date)
    )
      continue;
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
    if (
      !group ||
      (group.assumed && !price.assumed) ||
      (group.assumed === price.assumed && date > group.date)
    ) {
      group = {
        date,
        markets: new Map(),
        commodities: new Set(),
        assumed: price.assumed,
      };
      groups.set(food, group);
    }
    if (date !== group.date || group.assumed !== price.assumed) continue;
    group.commodities.add(row.commodity.trim());
    if (!group.markets.has(market)) group.markets.set(market, new Set());
    group.markets.get(market).add(price.rate);
  }
  const prices = {};
  for (const [food, { date, markets, assumed, commodities }] of groups) {
    const rates = Array.from(markets.values(), (set) => median([...set]));
    const rate = Number(median(rates).toFixed(2));
    if (rate <= 0 || rate >= 10000) continue;
    prices[food] = {
      date,
      rate,
      marketCount: rates.length,
      district: area.district,
      commodities: [...commodities],
      markets: [...markets.keys()],
      unit: "INR/kg",
      unitAssumed: assumed,
    };
  }
  return prices;
}

// Bound pagination to fit the Lambda timeout. Reject incomplete snapshots.
export async function fetchMarket(key, request = fetch, city = "Pune") {
  const area = coverage[getCity(city)?.name];
  if (!area) throw Error("Unsupported location");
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
      "filters[state.keyword]": area.state,
      "filters[district]": area.district,
    });
    let res;
    try {
      res = await request(url, { signal, redirect: "error" });
    } catch (e) {
      throw Object.assign(Error("Mandi unavailable"), {
        name:
          signal.aborted || ["TimeoutError", "AbortError"].includes(e?.name)
            ? "TimeoutError"
            : "NetworkError",
      });
    }
    if (!res.ok)
      throw Object.assign(Error("Mandi request failed"), {
        upstream: res.status,
      });
    const data = await res.json();
    if (
      !data ||
      failed(data) ||
      JSON.stringify(data.records ?? []).includes(key)
    )
      throw Error("Invalid response");
    if (
      data.offset == null &&
      rows.length === 0 &&
      Number(data.total) === data.records?.length
    )
      data.offset = 0;
    if (!/^\d+$/.test(String(data.total)) || !/^\d+$/.test(String(data.offset)))
      throw Error("Invalid pagination");
    total ??= Number(data.total);
    if (
      !["ok", "success", "200"].includes(clean(data.status)) ||
      !Array.isArray(data.records) ||
      !Number.isSafeInteger(total) ||
      total < 0 ||
      Number(data.total) !== total ||
      Number(data.offset) !== rows.length
    )
      throw Error("Invalid mandi page");
    if (
      data.records.length > 100 ||
      data.records.some(
        (row) =>
          clean(row?.state) !== clean(area.state) ||
          clean(row.district) !== clean(area.district),
      )
    )
      throw Error("Location mismatch");
    rows.push(...data.records);
    if (rows.length === total) return rows;
    if (!data.records.length || rows.length > total) break;
  }
  throw Error("Incomplete mandi result");
}

export const fetchPune = (key, request) => fetchMarket(key, request, "Pune");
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
  location = "Pune",
) {
  const city = getCity(location)?.name;
  if (!city) throw Error("Unknown city");
  const id = "mandi-" + city.toLowerCase() + "-v4";
  // Never serialize provider errors, URLs or credential values.
  function warn(stage, error) {
    console.warn(
      JSON.stringify({
        event: "mandi",
        stage,
        upstream: Number.isInteger(error?.upstream)
          ? error.upstream
          : undefined,
        category: [401, 403].includes(error?.upstream)
          ? "provider_auth"
          : error?.upstream === 429
            ? "rate_limit"
            : error?.name === "NetworkError"
              ? "network"
              : error?.name === "TimeoutError"
                ? "timeout"
                : stage === "fetch"
                  ? error?.upstream
                    ? "http"
                    : "schema"
                  : stage,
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
    if (
      item?.city === city &&
      Date.parse(item.expiresAt) > Date.now() &&
      ((item.status === "estimate" && item.source === "Catalogue estimates") ||
        (item.source === "Agmarknet" &&
          item.prices &&
          Object.keys(item.prices).length &&
          Object.entries(item.prices).every(
            ([food, q]) =>
              Object.hasOwn(mapping, food) &&
              q?.district === city &&
              q.unit === "INR/kg" &&
              Number.isFinite(q.rate) &&
              q.rate > 0 &&
              q.rate < 10000 &&
              midnight(q.date) <= Date.now() &&
              Date.now() - midnight(q.date) < maxAge,
          )))
    ) {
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
    const rows = await fetchMarket(key, request, city);
    stage = "no_usable_quotes";
    const prices = convert(rows, Date.now(), city);
    if (!Object.keys(prices).length) throw Error();
    const now = Date.now();
    const expiry = Math.min(
      now + 21600000,
      ...Object.values(prices).map((p) => midnight(p.date) + maxAge),
    );
    const value = {
      city,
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
    city,
    source: "Catalogue estimates",
    status: "estimate",
    prices: {},
    expiresAt: new Date(Date.now() + 60000).toISOString(),
  };
  await save(fallback, 60);
  return fallback;
}
