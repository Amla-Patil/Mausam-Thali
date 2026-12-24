// Network with on-device fallbacks. A server answer of "paused" is always respected.
import { dateAt } from "../../../aws/weather/provider.mjs";
import { API_BASE, getWeather, sampleWeather } from "../../services.js";
import { makePlan, replan } from "../replan.js";
import { toSafety } from "../safetyAdapter.js";
import { substituteRules } from "../substituteRules.js";

export const BASE = (
  import.meta.env?.VITE_PLAN_API_BASE ||
  API_BASE ||
  ""
).replace(/\/+$/, "");
async function json(url, options, timeout) {
  const response = await fetch(url, {
    ...options,
    credentials: "omit",
    signal: AbortSignal.timeout(timeout),
  });
  if (!response.ok) throw Error("Request failed");
  return response.json();
}

export async function loadWeather(city, now = Date.now()) {
  const sources = BASE ? [BASE] : [];
  if (globalThis.location?.protocol.startsWith("http")) sources.push("direct");
  for (const base of sources) {
    const result = await getWeather(base, globalThis.fetch, now, city);
    if (result.source !== "Sample")
      return {
        ...result,
        days: result.days.map((d) => ({ ...d, ...d.hours[10] })),
      };
  }
  return {
    source: "Sample",
    fetchedAt: null,
    stale: false,
    days: sampleWeather().map((d, i) => ({
      ...d,
      ...d.hours[10],
      date: dateAt(now, i),
    })),
  };
}

const post = (path, body) =>
  json(
    BASE + (import.meta.env?.VITE_PLAN_API_BASE ? "" : "/planning") + path,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    },
    12000,
  );
const declared = { health: { conditions: ["declared"] } };
const restrictions = (restricted) =>
  toSafety({ paused: restricted, blocked: [], holdMovement: restricted });

export async function requestPlan({ restricted, ...input }) {
  const { profile, values, days, options, previous, locks } = input;
  if (BASE)
    try {
      const result = await post("/plan", {
        confirmed: true,
        profile: { ...profile, ...(restricted && declared) },
        values,
        days,
        options,
        ...(previous && { previous }),
        ...(locks && { locks }),
      });
      if (
        typeof result.suppressed === "boolean" &&
        [0, 7].includes(result.plan?.length)
      )
        return { ...result, via: "API" };
    } catch {
      // Fall through to the same rules on this device.
    }
  const shared = {
    profile,
    values,
    options,
    locks,
    safety: restrictions(restricted),
  };
  const result = previous
    ? replan({
        ...shared,
        previous,
        current: { city: profile.city, days, prices: {} },
      })
    : makePlan({ ...shared, city: profile.city, days });
  return { ...result, via: "This device" };
}

export async function requestSubstitute({
  food,
  pantry,
  profile,
  exclude,
  restricted,
  city,
}) {
  if (BASE)
    try {
      const result = await post("/plan/substitute", {
        food,
        pantry,
        city,
        safety: restrictions(restricted),
        profile: {
          diet: profile.diet,
          exclude,
          ...(restricted && declared),
        },
      });
      if ("substitute" in result) return result;
    } catch {
      // Fall through to the rules on this device.
    }
  if (restricted)
    return {
      substitute: null,
      recipe: null,
      reason: "Substitutions are paused until a clinician clears them.",
      source: "rules",
    };
  return substituteRules({
    food,
    pantry,
    diet: profile.diet,
    banned: new Set(exclude),
    city,
  }).result;
}
