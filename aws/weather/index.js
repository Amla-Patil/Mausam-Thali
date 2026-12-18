"use strict";
const { forecast, dateAt } = require("./provider.mjs");
const TTL = 3 * 60 * 60;
const key = "pune-hourly-v2";
// Inject a cache and clock for reproducible tests. Never trust TTL deletion timing.
async function resolveWeather({
  cache,
  now = Date.now(),
  force = false,
  request,
}) {
  if (!force) {
    const item = await cache.get(key);
    if (
      item &&
      item.expiresAt * 1000 > now &&
      item.payload.days[0].date === dateAt(now)
    ) {
      return item.payload;
    }
  }
  const payload = await forecast(now, request);
  await cache.put({
    id: key,
    expiresAt: Math.floor(now / 1000) + TTL,
    payload,
  });
  return payload;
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

async function handler(event) {
  const scheduled = event.source === "aws.events";
  try {
    const payload = await resolveWeather({
      cache: dynamoCache(),
      force: scheduled,
    });
    if (scheduled) return { refreshed: true };
    return {
      statusCode: 200,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    };
  } catch (error) {
    console.error("Weather refresh failed", error.name);
    if (scheduled) throw error;
    return {
      statusCode: 503,
      body: JSON.stringify({ error: "Pune forecast unavailable" }),
    };
  }
}
module.exports = { handler, forecast, resolveWeather };
