import assert from "node:assert/strict";
import { foods, sample } from "../src/data.js";
import { buildPlan } from "../src/planner.js";
import { sampleWeather } from "../src/services.js";
import { cities, getCity } from "../src/planning/cities.js";
import { getPrices } from "../src/planning/pricesAdapter.js";
import { toSafety } from "../src/planning/safetyAdapter.js";
import { mockEvaluation, mockPrices } from "../src/planning/mocks.js";

// Cities
assert.deepEqual(Object.keys(cities), ["pune", "mumbai", "delhi"]);
for (const [id, c] of Object.entries(cities)) {
  assert.equal(c.name.toLowerCase(), id);
  assert(c.lat > 8 && c.lat < 37 && c.lon > 68 && c.lon < 98);
  assert(c.region && c.festivals.length);
  assert.equal(c.timeZone, "Asia/Kolkata");
}
assert.equal(getCity("Pune"), cities.pune);
assert.equal(getCity("DELHI"), cities.delhi);
for (const bad of ["Nagpur", "", "__proto__", "toString", 5, null, undefined])
  assert.equal(getCity(bad), null);
console.log("PASS · Cities");

// Prices
const now = Date.parse("2026-12-20T06:00:00Z");
const base = "https://api.example/";
const reply = (data) => async () => ({ ok: true, json: async () => data });
const get = (data, city = "Pune") =>
  getPrices(city, { base, now, request: reply(data) });
const good = mockPrices(now);
const estimate = {
  prices: {},
  priceStatus: "estimate",
  source: "Catalogue estimates",
};

const live = await getPrices("Mumbai", {
  base,
  now,
  request: async (url) => {
    assert.equal(url, "https://api.example/prices?city=mumbai");
    return reply(mockPrices(now, "Mumbai"))();
  },
});
assert.equal(live.priceStatus, "live");
assert.equal(live.prices.Tomato.rate, 30);
assert.equal((await get({ ...good, status: "cached" })).priceStatus, "cached");
const noCity = { ...good, city: undefined };
assert.equal((await get(noCity)).priceStatus, "live");

const tomato = good.prices.Tomato;
const withQuote = (quote, name = "Tomato") => ({
  ...good,
  prices: { [name]: quote },
});
for (const data of [
  null,
  {},
  { ...good, expiresAt: new Date(now).toISOString() },
  { ...good, expiresAt: undefined },
  { ...good, source: "Other" },
  { ...good, status: "estimate" },
  { ...good, city: "Delhi" },
  { ...good, city: 7 },
  { ...good, prices: {} },
  { ...good, prices: null },
  withQuote(null),
  withQuote({ ...tomato, rate: -1 }),
  withQuote({ ...tomato, rate: "30" }),
  withQuote({ ...tomato, rate: 10000 }),
  withQuote({ ...tomato, date: "2026-12-16" }),
  withQuote({ ...tomato, date: "2026-12-22" }),
  withQuote({ ...tomato, date: "soon" }),
  withQuote({ ...tomato, marketCount: 0 }),
  withQuote(tomato, "Caviar"),
])
  assert.deepEqual(await get(data), estimate, JSON.stringify(data));
assert.deepEqual(await get(noCity, "Mumbai"), estimate);

const never = () => assert.fail("no request expected");
for (const [city, options] of [
  ["Pune", { base: "", request: never }],
  ["Nagpur", { base, request: never }],
  ["Pune", { base: "not a url", request: never }],
  [
    "Pune",
    {
      base,
      request: async () => {
        throw Error("offline");
      },
    },
  ],
  ["Pune", { base, request: async () => ({ ok: false }) }],
  [
    "Pune",
    {
      base,
      request: async () => ({
        ok: true,
        json: async () => {
          throw SyntaxError("bad JSON");
        },
      }),
    },
  ],
])
  assert.deepEqual(await getPrices(city, { now, ...options }), estimate);

for (const { prices } of [live, estimate])
  assert.equal(
    buildPlan(
      { diet: "Veg", goal: "General health" },
      sample,
      sampleWeather(),
      {},
      { prices },
    ).length,
    7,
  );
console.log("PASS · Price adapter, fallbacks and planner compatibility");

// Safety
const clear = {
  safetyBlocked: false,
  blockedFoods: [],
  holdMovement: false,
};
assert.deepEqual(toSafety(mockEvaluation()), clear);
assert.deepEqual(
  toSafety({ paused: true, blocked: new Set(["Paneer"]), holdMovement: false }),
  { safetyBlocked: true, blockedFoods: ["Paneer"], holdMovement: false },
);
assert.deepEqual(
  toSafety({ paused: false, blocked: ["Curd"], holdMovement: true }),
  { safetyBlocked: false, blockedFoods: ["Curd"], holdMovement: true },
);
const ok = mockEvaluation();
for (const bad of [
  undefined,
  null,
  {},
  "clear",
  { ...ok, paused: "false" },
  { ...ok, paused: undefined },
  { ...ok, holdMovement: 0 },
  { ...ok, blocked: undefined },
  { ...ok, blocked: "Paneer" },
  { ...ok, blocked: {} },
  { ...ok, blocked: ["Unknown"] },
  { ...ok, blocked: [null] },
]) {
  const result = toSafety(bad);
  assert.equal(result.safetyBlocked, true);
  assert.equal(result.holdMovement, true);
  assert.deepEqual(result.blockedFoods, Object.keys(foods));
}
console.log("PASS · Safety adapter fails closed");
