"use strict";
// Lambda turns require() of ES modules off by default, so these are loaded with import().
const provider = () => import("./provider.mjs");
const catalogue = () => import("./cities.mjs");
const forecast = async (...args) => (await provider()).forecast(...args);
// A stalled DynamoDB call must fail while there is still time to answer.
const DB_TIMEOUT = 2000;
const FRESH = 30 * 60 * 1000;
const STALE = 3 * 60 * 60 * 1000;
// Inject a cache and clock for reproducible tests. Never trust TTL deletion timing.
async function resolveWeather({
  cache,
  now = Date.now(),
  force = false,
  request,
  city = "pune",
}) {
  const { dateAt } = await provider();
  const { getCity } = await catalogue();
  const place = getCity(city);
  if (!place) throw Error("Unknown city");
  const key = "weather-v3-" + place.name.toLowerCase();
  let saved, age;
  try {
    const payload = (await cache.get(key))?.payload;
    age = now - Date.parse(payload?.fetchedAt);
    // Yesterday's forecast is unusable even when recent.
    if (age < STALE && payload.days[0].date === dateAt(now)) saved = payload;
  } catch (error) {
    console.error("Weather cache read failed", error.name);
  }
  if (!force && saved && age < FRESH) return { ...saved, stale: false };
  let payload;
  try {
    payload = await forecast(now, request, city);
  } catch (error) {
    // A forced refresh must report the failure so EventBridge retries.
    if (force || !saved) throw error;
    console.error("Weather fetch failed, serving stale", error.name);
    return { ...saved, stale: true };
  }
  try {
    await cache.put({
      id: key,
      expiresAt: Math.floor((now + STALE) / 1000),
      payload,
    });
  } catch (error) {
    console.error("Weather cache write failed", error.name);
  }
  return { ...payload, stale: false };
}

// The SDK comes with the Lambda runtime. Only this adapter needs AWS; tests pass their own.
function dynamoCache(sdk = require("@aws-sdk/client-dynamodb")) {
  const { DynamoDBClient, GetItemCommand, PutItemCommand } = sdk;
  const limit = () => ({ abortSignal: AbortSignal.timeout(DB_TIMEOUT) });
  const db = new DynamoDBClient({ maxAttempts: 2 });
  const TableName = process.env.WEATHER_TABLE;
  return {
    async get(id) {
      const { Item } = await db.send(
        new GetItemCommand({ TableName, Key: { id: { S: id } } }),
        limit(),
      );
      return (
        Item && {
          expiresAt: Number(Item.expiresAt.N),
          payload: JSON.parse(Item.payload.S),
        }
      );
    },
    async put(item) {
      await db.send(
        new PutItemCommand({
          TableName,
          Item: {
            id: { S: item.id },
            expiresAt: { N: String(item.expiresAt) },
            payload: { S: JSON.stringify(item.payload) },
          },
        }),
        limit(),
      );
    },
  };
}

async function route(event, { cache, now = Date.now(), request, trace = {} }) {
  const { cities, getCity } = await catalogue();
  if (event.source === "aws.events") {
    const ids = Object.keys(cities);
    const results = await Promise.allSettled(
      ids.map((city) =>
        resolveWeather({ cache, now, request, city, force: true }),
      ),
    );
    const failed = ids.filter((_, i) => results[i].status === "rejected");
    if (failed.length) {
      trace.errorCode = "REFRESH_FAILED";
      throw Error("Weather refresh failed: " + failed.join(", "));
    }
    return { refreshed: ids };
  }
  const reply = (statusCode, data) => ({
    statusCode,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
    },
    body: JSON.stringify(data),
  });
  const city = event.queryStringParameters?.city ?? (process.env.REQUIRE_CITY==="true"?null:"pune");
  if (!getCity(city)) {
    trace.errorCode = "UNKNOWN_CITY";
    return reply(400, { error: "Unknown city" });
  }
  try {
    const data = await resolveWeather({ cache, now, request, city });
    trace.source = data.stale ? "stale-cache" : "open-meteo";
    return reply(200, data);
  } catch (error) {
    console.error("Weather unavailable", error.name);
    trace.errorCode = error.name;
    return reply(503, { error: "Forecast unavailable" });
  }
}
// One line per request or scheduled refresh. No query text is recorded.
async function observe(event, context, deps, log = console.log) {
  const start = Date.now();
  const trace = {};
  let statusCode = 500;
  try {
    const response = await route(event, { ...deps, trace });
    statusCode = response.statusCode ?? 200;
    return response;
  } finally {
    log(
      JSON.stringify({
        requestId:
          event.requestContext?.requestId ?? context?.awsRequestId ?? null,
        route: event.source === "aws.events" ? "refresh" : "/weather",
        statusCode,
        durationMs: Date.now() - start,
        source: trace.source ?? null,
        errorCode: trace.errorCode ?? null,
      }),
    );
  }
}
const handler = (event, context) =>
  observe(event, context, { cache: dynamoCache() });
module.exports = {
  handler,
  observe,
  route,
  forecast,
  resolveWeather,
  dynamoCache,
};
