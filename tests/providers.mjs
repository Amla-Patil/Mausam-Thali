import assert from "node:assert/strict";
import { route } from "../aws/api/index.js";
import { priceLabel, priceOptions } from "../src/services.js";
import { getPrices } from "../src/planning/pricesAdapter.js";
import { normalizeRecipe } from "../aws/api/recipes.js";
import { convert } from "../aws/api/prices.js";
import { createSecretReader } from "../aws/api/secrets.js";

const credential = "isolated-placeholder";
const secrets = createSecretReader(async () => ({
  SecretString: JSON.stringify({
    USDA_API_KEY: credential,
    FOODOSCOPE_API_KEY: "Bearer " + credential,
    MANDI_KEY: credential,
  }),
}));
const ok = (data) => ({ ok: true, status: 200, json: async () => data });
const memory = () => {
  const m = new Map();
  return { read: (k) => m.get(k), write: (k, v) => m.set(k, v) };
};
async function get(path, query, request, store = memory(), reader = secrets) {
  const r = await route(
    {
      rawPath: path,
      queryStringParameters: query,
      requestContext: { http: { method: "GET" } },
    },
    store,
    undefined,
    { request, secrets: reader },
  );
  assert(!r.body.includes(credential));
  return { code: r.statusCode, data: JSON.parse(r.body) };
}
const item = {
  fdcId: 1234,
  description: "Tomatoes, red, ripe, raw",
  dataType: "Foundation",
};
const calls = [];
const db = memory();
const lookup = () =>
  get(
    "/nutrition",
    { food: "Tomato" },
    async (url, { headers }) => {
      assert.equal(headers["X-Api-Key"], credential);
      const page = url.searchParams.get("pageNumber");
      calls.push(page);
      if (!page)
        return ok({
          ...item,
          foodNutrients: [
            { nutrient: { id: 1003, unitName: "g" }, amount: 1 },
            { nutrient: { id: 1008, unitName: "kJ" }, amount: 5 },
          ],
        });
      if (url.searchParams.get("query").includes("year round"))
        return ok({ foods: [] });
      return ok({
        totalPages: 2,
        foods:
          page === "1"
            ? [
                { ...item, dataType: "Branded" },
                { ...item, description: "Tomatoes, cooked" },
              ]
            : [{ ...item, description: " Tomatoes, red,ripe, raw " }],
      });
    },
    db,
  );
const first = await lookup();
assert.equal(first.data.fdcId, 1234);
assert.equal(first.data.nutrients.Calories, null);
assert.equal(first.data.nutrients.Protein.amount, 1);
assert.deepEqual(await lookup(), first);
assert.deepEqual(calls, ["1", "1", "2", null]);
const info = {
  recipeId: 29,
  recipeTitle: "Test",
  prepTime: "4 min",
  cookTime: "6 min",
  numberOfServings: 2,
  nutrition: { basis: "per serving", protein: "2 g" },
};
const result = await get(
  "/recipes",
  { page: "2" },
  async (url, { headers }) => {
    assert.equal(headers.Authorization, "Bearer " + credential);
    assert.equal(url.searchParams.get("page"), "2");
    return ok({
      data: { recipes: [info], pagination: { currentPage: 2, totalPages: 3 } },
    });
  },
);
assert.equal(result.data.items[0].id, "29");
assert(result.data.more);
const detail = {
  payload: {
    recipe: [info],
    recipeIngredients: [
      { ingredientName: "gajar", quantity: "1/4", measurementUnit: "kg" },
    ],
    recipeInstructions: [{ steps: [{ step: "Wash" }] }],
  },
};
const recipe = normalizeRecipe(detail, "29");
assert.equal(recipe.ingredients[0].grams, 250);
assert.equal(recipe.basis, "per serving");
assert.deepEqual(recipe.steps, ["Wash"]);
assert.throws(() => normalizeRecipe({ ...detail, error: "failure" }, "29"));
assert.throws(() => normalizeRecipe(detail, "31"));
const today = new Date(Date.now() + 19800000).toISOString().slice(0, 10);
const row = {
  district: "Mumbai",
  state: "Maharashtra",
  market: "Mumbai",
  arrival_date: today,
  commodity: "Tomato",
  modal_price: "2500",
  unit: "qtl",
  price_unit: "INR/quintal",
};
const quotes = memory();
const market = async (url) => {
  const district = url.searchParams.get("filters[district]");
  const state = url.searchParams.get("filters[state.keyword]");
  return ok({
    status: "ok",
    total: "1",
    records: [{ ...row, district, state, market: district }],
  });
};
for (const city of ["Mumbai", "Delhi", "Pune"]) {
  const { data } = await get("/prices", { city }, market, quotes);
  assert.equal(data.city, city);
  assert.equal(data.status, "live");
  assert.equal(data.prices.Tomato.rate, 25);
  assert(priceLabel(data.prices.Tomato, data.status).includes(city));
  assert.equal(
    (await get("/prices", { city }, market, quotes)).data.status,
    "cached",
  );
  if (city !== "Pune") assert.throws(() => priceOptions(data));
  const ui = await getPrices(city, {
    base: "https://example.invalid",
    request: async () => ok(data),
  });
  assert.equal(ui.prices.Tomato.rate, 25);
}
assert.equal((await get("/prices", { city: "invalid" }, market)).code, 400);
for (const patch of [
  { unit: "kg" },
  { district: "Pune" },
  { arrival_date: "2025-02-30" },
  { unit: "piece" },
])
  assert.deepEqual(convert([{ ...row, ...patch }], Date.now(), "Mumbai"), {});
const assumed = convert(
  [{ ...row, unit: null, price_unit: null }],
  Date.now(),
  "Mumbai",
);
assert.match(priceLabel(assumed.Tomato, "live"), /^Estimated from/);
const log = [],
  warn = console.warn;
console.warn = (x) => log.push(x);
try {
  for (const [path, q] of [
    ["/prices", { city: "Mumbai" }],
    ["/recipes", {}],
    ["/nutrition", { food: "Carrot" }],
  ]) {
    for (const [code, request, reader] of [
      [
        503,
        async () => assert.fail(),
        async () => {
          throw Error(credential);
        },
      ],
      [502, async () => ({ ok: false, status: 401 })],
      [502, async () => ({ ok: false, status: 403 })],
      [429, async () => ({ ok: false, status: 429 })],
      [
        504,
        async () => {
          throw new DOMException(credential, "TimeoutError");
        },
      ],
      [
        502,
        async () => {
          throw Error(credential);
        },
      ],
      [502, async () => ok({ success: false, data: [], meta: {} })],
      [
        502,
        async () =>
          ok({ error: { message: credential }, foods: [], data: [], meta: {} }),
      ],
    ]) {
      const res = await get(path, q, request, memory(), reader);
      if (path === "/prices") assert.equal(res.data.status, "estimate");
      else assert.equal(res.code, code);
    }
  }
} finally {
  console.warn = warn;
}
assert(!log.join("").includes(credential));
for (const status of [401, 403, 429])
  assert.equal(
    log.filter((line) => JSON.parse(line).upstream === status).length,
    3,
  );
console.log(
  "PASS provider pagination, units, location isolation, nested recipes, cache and sanitized failures",
);
