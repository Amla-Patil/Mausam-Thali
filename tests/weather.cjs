const assert = require("node:assert/strict");
const { forecast, resolveWeather } = require("../aws/weather");
const { buildPlan } = require("../src/planner");
const { sample } = require("../src/data");

module.exports = async function testWeather(scope) {
  const now = Date.parse("2026-12-17T17:30:00Z");
  const time = Array.from(
    { length: 8 },
    (_, i) => "2026-12-" + (17 + i) + "T10:00",
  );
  const hourly = time.flatMap((day) =>
    Array.from(
      { length: 24 },
      (_, i) => day.slice(0, 11) + String(i).padStart(2, "0") + ":00",
    ),
  );
  let requests = 0,
    entry;
  const cache = { get: () => entry, put: (x) => (entry = x) };
  const request = async (url) => {
    requests++;
    const query = new URL(url).searchParams;
    assert.equal(query.get("timezone"), "Asia/Kolkata");
    const field = query.get("hourly");
    return {
      ok: true,
      json: async () =>
        field.startsWith("us_aqi")
          ? {
              hourly: {
                time: hourly,
                us_aqi: hourly.map(
                  (_, i) =>
                    [101, 100, 0, 75, 56, null][Math.floor(i / 24)] ?? null,
                ),
              },
            }
          : {
              hourly: {
                time: hourly,
                temperature_2m: hourly.map(() => 22),
                weather_code: hourly.map((t) => (t.endsWith("15:00") ? 61 : 0)),
              },
              daily: {
                time: time.map((t) => t.slice(0, 10)),
                sunrise: time.map((t) => t.slice(0, 11) + "06:55"),
                sunset: time.map((t) => t.slice(0, 11) + "18:10"),
              },
            },
    };
  };
  const payload = await resolveWeather({ cache, request, now });
  assert.equal(requests, 2);
  assert.deepEqual(
    await resolveWeather({ cache, request, now: now + 1000 }),
    payload,
  );
  assert.equal(requests, 2);
  await resolveWeather({ cache, request, now: now + 3600000 });
  assert.equal(requests, 4, "Pune midnight invalidates yesterday’s forecast");
  await resolveWeather({ cache, request, now: now + 3600000, force: true });
  assert.equal(requests, 6);
  await resolveWeather({ cache, request, now: now + 14400001 });
  assert.equal(requests, 8);
  await assert.rejects(forecast(now, async () => ({ ok: false })));
  const args = [{ diet: "Veg", goal: "General health" }, sample, payload.days];
  const before = JSON.stringify(args);
  const plan = buildPlan(...args);
  assert.deepEqual(plan, buildPlan(...args));
  assert.equal(plan[0].routine[2], "Indoor");
  assert.equal(plan[1].weather.inside, false);
  assert.equal(plan[5].routine[2], "Indoor");
  assert.equal(plan[6].weather.aqi, null);
  plan[0].routine[0] = "changed";
  assert.notEqual(buildPlan(...args)[0].routine[0], "changed");
  assert.equal(JSON.stringify(args), before);
  assert.equal(
    buildPlan(args[0], [7, ...sample.slice(1)], payload.days).length,
    0,
  );
  console.log(
    "PASS · Node planner, forecast alignment, missing AQI and cache lifecycle",
  );

  const adapter = require("../src/services.js").getWeather;
  const run = (fn) => adapter("https://weather.example/", fn, now);
  const good = await run(async (url) => {
    assert.equal(url, "https://weather.example/weather");
    return { ok: true, json: async () => payload };
  });
  assert.equal(good.source, "Open-Meteo");
  const { sceneFor, atHour, nextWindow } = require("../src/conditions.js");
  const direct = await adapter("direct", request, now);
  assert.deepEqual(direct.days, good.days);
  const simulated = atHour(
    good.days.slice(1).concat(good.days[0]),
    "15:30",
    false,
    false,
  );
  assert.equal(sceneFor(simulated[0], "15:30").theme, "rain");
  assert.equal(buildPlan(args[0], sample, simulated)[0].routine[2], "Indoor");
  const clear = good.days[1];
  assert.equal(sceneFor(clear, "06:54").theme, "night");
  assert.equal(sceneFor(clear, "06:55").theme, "sun");
  assert.equal(sceneFor(clear, "18:10").theme, "night");
  assert.equal(sceneFor({ ...clear, temp: 9 }, "08:00").theme, "frost");
  assert.equal(sceneFor({ ...clear, code: 71 }, "08:00").theme, "snow");
  assert.equal(nextWindow(clear, "18:10"), "No later slot today");
  assert.equal(nextWindow(clear, "14:30"), "16:00 – 17:00 IST");
  console.log(
    "PASS · Solar times, hourly rain, cold, snow, indoor switch and time slots",
  );

  for (const failure of [
    async () => {
      throw Error("connection lost");
    },
    async () => ({ ok: false }),
    async () => ({
      ok: true,
      json: async () => ({ ...payload, scale: "unknown" }),
    }),
    async () => ({ ok: true, json: async () => ({ ...payload, days: [] }) }),
    async () => ({
      ok: true,
      json: async () => ({ ...payload, fetchedAt: "2020-01-01" }),
    }),
  ]) {
    const fallback = await run(failure);
    assert.equal(fallback.source, "Sample");
    assert(fallback.error);
  }
  assert.equal(
    (await adapter("", () => assert.fail("offline request"))).source,
    "Sample",
  );
  console.log("PASS · Weather adapter and offline fallback");
};
