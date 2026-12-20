// Adapter for Amla's GET /prices. Anything unverifiable means catalogue estimates.
import { foods } from "../data.js";
import { API_BASE } from "../services.js";
import { getCity } from "./cities.js";

const estimates = () => ({
  prices: {},
  priceStatus: "estimate",
  source: "Catalogue estimates",
});

function validQuote([name, p], now) {
  const age = now - Date.parse(p?.date + "T00:00:00+05:30");
  return (
    Object.hasOwn(foods, name) &&
    Number.isFinite(p?.rate) &&
    p.rate > 0 &&
    p.rate < 10000 &&
    age >= 0 &&
    age < 72 * 3600000 &&
    Number.isInteger(p.marketCount) &&
    p.marketCount > 0
  );
}

export async function getPrices(
  city,
  { base = API_BASE, request = fetch, now = Date.now() } = {},
) {
  const wanted = getCity(city);
  if (!wanted || !base) return estimates();
  try {
    const url = new URL(base.replace(/\/+$/, "") + "/prices");
    url.searchParams.set("city", wanted.name.toLowerCase());
    const response = await request(url.href, {
      signal: AbortSignal.timeout(5000),
      credentials: "omit",
    });
    if (!response.ok) return estimates();
    const data = await response.json();
    const { source, status, prices, expiresAt } = data;
    // The current API ignores ?city= and returns Pune, so other cities must be echoed back.
    const cityMatches =
      data.city === undefined
        ? wanted.name === "Pune"
        : getCity(data.city) === wanted;
    if (
      !cityMatches ||
      source !== "Agmarknet" ||
      !["live", "cached"].includes(status) ||
      !(Date.parse(expiresAt) > now)
    )
      return estimates();
    const quotes = Object.entries(prices);
    if (!quotes.length || !quotes.every((q) => validQuote(q, now)))
      return estimates();
    return { prices, priceStatus: status, source };
  } catch {
    return estimates();
  }
}
