// Network with on-device fallbacks. A server answer of "paused" is always respected.
import { forecast } from "../../../aws/weather/provider.mjs";
import { API_BASE, sampleWeather } from "../../services.js";
import { makePlan, replan } from "../replan.js";
import { toSafety } from "../safetyAdapter.js";
import { substituteRules } from "../substituteRules.js";

export const BASE = (
  import.meta.env?.VITE_PLAN_API_BASE ||
  API_BASE ||
  ""
).replace(/\/+$/, "");
const HOUR = 3600000;

async function json(url, options, timeout) {
  const response = await fetch(url, {
    ...options,
    credentials: "omit",
    signal: AbortSignal.timeout(timeout),
  });
  if (!response.ok) throw Error("Request failed");
  return response.json();
}

function checked(data, now) {
  const age = now - Date.parse(data?.fetchedAt);
  if (
    !(age > -300000 && age < 3 * HOUR) ||
    data.days?.length !== 7 ||
    !data.days.every(
      (d) =>
        /^\d{4}-\d{2}-\d{2}$/.test(d.date) &&
        Number.isFinite(d.temp) &&
        d.hours?.length === 24,
    )
  )
    throw Error("Unverified forecast");
  const stale = data.stale === true || age > 0.75 * HOUR;
  return {
    source: "Open-Meteo",
    fetchedAt: data.fetchedAt,
    stale,
    days: stale ? data.days.map((d) => ({ ...d, stale: true })) : data.days,
  };
}

export async function loadWeather(city, now = Date.now()) {
  const tries = [];
  if (BASE)
    tries.push(() =>
      json(BASE + "/weather?city=" + city.toLowerCase(), {}, 8500),
    );
  if (globalThis.location?.protocol.startsWith("http"))
    tries.push(() => forecast(now, fetch, city));
  for (const attempt of tries)
    try {
      return checked(await attempt(), now);
    } catch {
      // Try the next source.
    }
  return {
    source: "Sample",
    fetchedAt: null,
    stale: false,
    days: sampleWeather().map((d, i) => ({
      ...d,
      ...d.hours[10],
      date: new Date(now + 19800000 + i * 86400000).toISOString().slice(0, 10),
    })),
  };
}

const post = (path, body) =>
  json(
    BASE + path,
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
