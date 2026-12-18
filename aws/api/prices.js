import mapping from "./price-map.json" with { type: "json" };
export function convert(records, now = Date.now()) {
  const prices = {};
  for (const row of records) {
    if (
      row.state !== "Maharashtra" ||
      row.district !== "Pune" ||
      row.market !== "Pune"
    )
      continue;
    const name = Object.keys(mapping).find(
      (k) => mapping[k].toLowerCase() === row.commodity?.toLowerCase(),
    );
    const [d, m, y] = String(row.arrival_date).split("/");
    const date = [y, m, d].join("-"),
      stamp = Date.parse(date + "T00:00:00+05:30");
    const rate = Number(row.modal_price) / 100;
    if (
      !name ||
      !Number.isFinite(stamp) ||
      stamp > now ||
      now - stamp > 72 * 3600000 ||
      !(rate > 0 && rate < 10000)
    )
      continue;
    if (!prices[name] || prices[name].date < date)
      prices[name] = { date, rate };
  }
  return prices;
}
export async function getPrices(store, force = false) {
  const key = "mandi-pune";
  const cached = await store.read(key);
  if (cached && !force) return cached;
  if (process.env.MANDI_KEY) {
    try {
      const url = new URL(
        "https://api.data.gov.in/resource/9ef84268-d588-465a-a308-a864a43d0070",
      );
      url.search = new URLSearchParams({
        "api-key": process.env.MANDI_KEY,
        format: "json",
        limit: 500,
        "filters[state]": "Maharashtra",
        "filters[district]": "Pune",
        "filters[market]": "Pune",
      });
      const response = await fetch(url, { signal: AbortSignal.timeout(5000) });
      if (!response.ok) throw Error();
      const prices = convert((await response.json()).records);
      if (Object.keys(prices).length) {
        const value = { source: "Agmarknet", prices };
        await store.write(key, value, 86400);
        return value;
      }
    } catch {
      /* Do not log request URLs or secrets. */
    }
  }
  if (cached) return cached;
  const fallback = { source: "Catalogue estimates", prices: {} };
  await store.write(key, fallback, 1800);
  return fallback;
}
