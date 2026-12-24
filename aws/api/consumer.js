import { accountOwner } from "./account.js";
import { accountStore } from "./accountStore.js";
import {
  checkProfile,
  prepare,
  compose,
  calculate,
  marketRates,
  requireInput,
} from "./kitchen.js";
import {
  providerRequest,
  cityMarket,
  preserveRecipes,
} from "./consumerFood.js";
import { FoodError } from "./foodProvider.js";
import { nutrition } from "./nutrition.js";
import { adapt, persist, revise, undo, visible } from "./revisions.js";
import { nova, substitute } from "./nova.js";
import { getCity } from "./cities.mjs";
import weather from "./weather.cjs";

const failures = {
  ALTERNATIVE: 422,
  STALE: 409,
  LIMIT: 429,
  NO_MATCH: 404,
  INPUT: 400,
  REVIEW: 422,
  WEATHER: 503,
  NO_MODEL: 503,
  MODEL: 502,
  UNAVAILABLE: 503,
};
const reply = (statusCode, body) => ({
  statusCode,
  headers: { "cache-control": "no-store", "content-type": "application/json" },
  body: JSON.stringify(body),
});
const latest = (city) =>
  weather.resolveWeather({ city, cache: weather.dynamoCache() });
async function loadNutrients(foods, store, lookup) {
  const entries = {};
  const queue = [...foods];
  const controller = async () => {
    while (queue.length) {
      const f = queue.shift();
      try {
        const hit = await lookup(f, store);
        if (
          hit?.food === f &&
          hit.basis === "100 g" &&
          hit.source === "USDA FoodData Central"
        )
          entries[f] = hit;
      } catch {
        /* Missing coverage stays unknown. */
      }
    }
  };
  let timer;
  try {
    await Promise.race([
      Promise.all(Array.from({ length: 4 }, controller)),
      new Promise((resolve) => (timer = setTimeout(resolve, 4700))),
    ]);
  } finally {
    clearTimeout(timer);
    queue.length = 0;
  }
  return { ...entries };
}
export async function consumer(event, store, deps = {}) {
  const {
    env = process.env,
    open = accountStore,
    forecast = latest,
    market = cityMarket,
    lookup = nutrition,
    now = Date.now(),
    trace = {},
  } = deps;
  const owner = accountOwner(event, env);
  if (!owner) return reply(401, { code: "AUTH" });
  const method = event.requestContext.http.method;
  try {
    const user = await open(owner);
    const consent = await user.read("consent");
    if (method === "DELETE") {
      await user.remove("workspace");
      return reply(200, { deleted: true });
    }
    if (method === "GET")
      return reply(200, {
        workspace: consent?.history
          ? visible(await user.read("workspace"))
          : null,
      });
    if (
      method !== "POST" ||
      event.isBase64Encoded ||
      event.body?.length > 48000
    )
      return reply(400, { code: "INPUT" });
    let body;
    try {
      body = JSON.parse(event.body);
    } catch {
      return reply(400, { code: "INPUT" });
    }
    if (body?.action === "undo") {
      requireInput(consent?.history && consent?.ai, "CONSENT");
      return reply(200, {
        workspace: await undo(user, body, now),
        saved: true,
      });
    }
    if (
      ["recipes", "recipe", "nutrition", "swapRecipe"].includes(body?.action)
    ) {
      return reply(
        200,
        await providerRequest(body, {
          user,
          owner,
          consent,
          now,
          market,
          lookup,
          store,
          browse: deps.browse,
          loadNutrients,
        }),
      );
    }
    requireInput(
      body &&
        typeof body === "object" &&
        Object.keys(body).every((k) =>
          [
            "action",
            "profile",
            "city",
            "locks",
            "save",
            "index",
            "intent",
            "createdAt",
            "mode",
          ].includes(k),
        ),
    );
    if (body.action === "market") {
      const city = getCity(body.city);
      requireInput(city);

      if (!(await store.admit("audit#market#" + owner)))
        return reply(429, { code: "LIMIT" });
      return reply(200, {
        rates: marketRates(
          { city: city.name, rates: {} },
          await market(store, city.name),
          now,
        ),
      });
    }
    const replacing = body.action === "replace";
    requireInput(
      (body.action === "generate" || replacing) &&
        typeof body.save === "boolean",
    );
    if (replacing)
      requireInput(
        body.save &&
          Number.isInteger(body.index) &&
          body.index >= 0 &&
          body.index < 28 &&
          typeof body.createdAt === "string",
      );
    if (!consent?.ai || (body.save && !consent.history))
      return reply(403, { code: "CONSENT" });
    const previous = consent.history ? await user.read("workspace") : null;
    if (replacing)
      requireInput(previous?.createdAt === body.createdAt, "STALE");
    const p = replacing ? previous.profile : body.profile;
    checkProfile(p);
    if (!(await store.admit("audit#week#" + owner)))
      return reply(429, { code: "LIMIT" });
    const [feed, quotes] = await Promise.all([
      forecast(p.city).catch(() => null),
      market(store, p.city).catch(() => null),
    ]);
    const ctx = prepare(p, feed, quotes, now);
    const opts = {
      invoke: deps.invoke,
      modelId: env.INFERENCE_PROFILE_ID || env.MODEL_ID || "",
      trace,
    };
    const locks = body.locks ?? [];
    requireInput(
      Array.isArray(locks) &&
        locks.every((i) => Number.isInteger(i) && i >= 0 && i < 28),
    );
    if (replacing)
      requireInput(
        previous.plan.days[0].date === ctx.days[0].date &&
          !locks.includes(body.index),
        "STALE",
      );
    const codes = replacing
      ? Array(28).fill(
          await substitute(
            ctx,
            previous.plan.meals[body.index],
            body.index,
            body.intent,
            opts,
          ),
        )
      : await nova(ctx.context, opts);
    const proposals = preserveRecipes(
      compose(ctx, codes, previous?.plan, locks),
      previous?.plan,
      p,
      ctx.safety,
    );
    const meals = adapt(
      ctx,
      previous,
      proposals,
      locks,
      replacing ? "replace" : body.mode,
      body.index,
    );
    if (replacing) {
      const newer = meals[body.index],
        old = previous.plan.meals[body.index];
      requireInput(newer.name !== old.name, "ALTERNATIVE");
      if (body.intent === "Quicker preparation")
        requireInput(newer.minutes < old.minutes, "ALTERNATIVE");
      if (body.intent === "Lower ingredient cost") {
        const priced = calculate(ctx, [old, newer], {}).meals;
        requireInput(
          priced.every((x) => Number.isFinite(x.cost)) &&
            priced[1].cost < priced[0].cost,
          "ALTERNATIVE",
        );
      }
      newer.trigger = body.intent;
    }
    const unique = new Set(meals.flatMap((m) => Object.keys(m.portions)));
    const nutritionData = await loadNutrients(unique, store, lookup);
    const plan = calculate(ctx, meals, nutritionData);
    plan.source = "Amazon Nova";
    plan.conditions = ctx.days;
    plan.season = ctx.context.season;
    plan.observedProduce = ctx.context.observedProduce;
    const next = revise(
      {
        profile: p,
        plan,
        createdAt: new Date(
          Math.max(now, (Date.parse(previous?.createdAt) || 0) + 1),
        ).toISOString(),
      },
      body.save ? previous : null,
    );
    if (body.save) await persist(user, next, previous);
    return reply(200, { workspace: visible(next), saved: body.save });
  } catch (e) {
    if (e instanceof FoodError && [429, 404].includes(e.status))
      return reply(e.status, { code: e.status === 429 ? "LIMIT" : "NO_MATCH" });
    const code = Object.hasOwn(failures, e?.code) ? e.code : "UNAVAILABLE";
    return reply(failures[code], { code });
  }
}
