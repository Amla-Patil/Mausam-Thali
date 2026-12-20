"use strict";
const { forecast, dateAt } = require("./provider.mjs");
const { cities, getCity } = require("./cities.mjs");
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

function dynamoCache() {
  // Runtime-provided AWS SDK v3. Only this adapter needs AWS.
  const {
    DynamoDBClient,
    GetItemCommand,
    PutItemCommand,
  } = require("@aws-sdk/client-dynamodb");
  const db = new DynamoDBClient({ maxAttempts: 2 });
  const TableName = process.env.WEATHER_TABLE;
  return {
    async get(id) {
      const { Item } = await db.send(
        new GetItemCommand({ TableName, Key: { id: { S: id } } }),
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
      );
    },
  };
}

async function route(event, { cache, now = Date.now(), request }) {
  if (event.source === "aws.events") {
    const ids = Object.keys(cities);
    const results = await Promise.allSettled(
      ids.map((city) =>
        resolveWeather({ cache, now, request, city, force: true }),
      ),
    );
    const failed = ids.filter((_, i) => results[i].status === "rejected");
    if (failed.length)
      throw Error("Weather refresh failed: " + failed.join(", "));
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
  const city = event.queryStringParameters?.city ?? "pune";
  if (!getCity(city)) return reply(400, { error: "Unknown city" });
  try {
    return reply(200, await resolveWeather({ cache, now, request, city }));
  } catch (error) {
    console.error("Weather unavailable", error.name);
    return reply(503, { error: "Forecast unavailable" });
  }
}
const handler = (event) => route(event, { cache: dynamoCache() });
module.exports = { handler, route, forecast, resolveWeather };
