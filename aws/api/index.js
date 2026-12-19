import { validHealth, evaluateHealth } from "./core/healthSafety.js";
import { recipes } from "./recipes.js";
import { nutrition, cachedNutrition } from "./nutrition.js";
import { FoodError } from "./foodProvider.js";
import { createHash, randomUUID } from "node:crypto";
import { buildPlan, assess } from "./core/planner.js";
import { tools, refusals, validateTool } from "./core/guard.js";
import { foods } from "./core/data.js";
import { getPrices } from "./prices.js";

// Lambda provides AWS SDK v3. Lazy imports keep local and offline tests independent.
async function storage() {
  const { DynamoDBClient, GetItemCommand, PutItemCommand, QueryCommand } =
    await import("@aws-sdk/client-dynamodb");
  const db = new DynamoDBClient({ maxAttempts: 2 });
  const TableName = process.env.APP_TABLE;
  const now = () => Math.floor(Date.now() / 1000);
  const decode = (item) =>
    item && Number(item.expiresAt.N) > now()
      ? JSON.parse(item.payload.S)
      : null;
  return {
    async read(id) {
      return decode(
        (
          await db.send(
            new GetItemCommand({
              TableName,
              Key: { id: { S: id }, sort: { S: "latest" } },
            }),
          )
        ).Item,
      );
    },
    async write(id, payload, ttl, sort = "latest") {
      await db.send(
        new PutItemCommand({
          TableName,
          Item: {
            id: { S: id },
            sort: { S: sort },
            expiresAt: { N: String(now() + ttl) },
            payload: { S: JSON.stringify(payload) },
          },
        }),
      );
    },
    async list(id) {
      const res = await db.send(
        new QueryCommand({
          TableName,
          KeyConditionExpression: "id = :id",
          ExpressionAttributeValues: { ":id": { S: id } },
          Limit: 30,
          ScanIndexForward: false,
          ConsistentRead: true,
        }),
      );
      return res.Items.map(decode).filter(Boolean);
    },
  };
}
async function converse(kind) {
  if (!process.env.MODEL_ID) return null;
  const { BedrockRuntimeClient, ConverseCommand } =
    await import("@aws-sdk/client-bedrock-runtime");
  const descriptions = [
    "Show today’s meals",
    "Replace an ingredient",
    "Explain a meal",
    "Read safety status",
    "Total the grocery cost",
  ];
  const client = new BedrockRuntimeClient({ maxAttempts: 1 });
  const result = await client.send(
    new ConverseCommand({
      modelId: process.env.MODEL_ID,
      messages: [
        {
          role: "user",
          content: [
            {
              text:
                "Select one tool for this task. " +
                descriptions[tools.indexOf(kind)],
            },
          ],
        },
      ],
      toolConfig: {
        tools: tools.map((name, i) => ({
          toolSpec: {
            name,
            description: descriptions[i],
            inputSchema: { json: { type: "object", properties: {} } },
          },
        })),
        toolChoice: { any: {} },
      },
      inferenceConfig: { maxTokens: 100, temperature: 0 },
    }),
    { abortSignal: AbortSignal.timeout(4500) },
  );
  const content = result.output?.message?.content;
  return content?.length === 1 ? content[0].toolUse : null;
}
function valid({ confirmed, values, profile, days, swaps = {}, options = {} }) {
  return (
    confirmed === true &&
    validHealth(profile?.health) &&
    Object.keys(profile ?? {}).every((k) =>
      ["diet", "goal", "age", "weight", "height", "city", "health"].includes(k),
    ) &&
    options &&
    typeof options === "object" &&
    !Array.isArray(options) &&
    Object.keys(options).every((k) =>
      [
        "prices",
        "priceStatus",
        "nutritionFoods",
        "budget",
        "festival",
        "exclude",
        "ranges",
      ].includes(k),
    ) &&
    (options.nutritionFoods === undefined ||
      (Array.isArray(options.nutritionFoods) &&
        options.nutritionFoods.length <= 6 &&
        options.nutritionFoods.every(
          (n) => typeof n === "string" && Object.hasOwn(foods, n),
        ))) &&
    (options.exclude === undefined || Array.isArray(options.exclude)) &&
    Array.isArray(values) &&
    values.length === 6 &&
    Array.isArray(days) &&
    days.length === 7 &&
    days.every((d) => d && Number.isFinite(d.temp)) &&
    ["Veg", "Eggs", "Non-veg"].includes(profile?.diet) &&
    [
      "Build muscle",
      "Manage cholesterol",
      "General health",
      "Lose weight",
    ].includes(profile?.goal) &&
    swaps &&
    typeof swaps === "object" &&
    !Array.isArray(swaps) &&
    Object.entries(swaps).every(
      ([k, v]) => /^[0-6]-[0-3]$/.test(k) && [0, 1, 2].includes(v),
    ) &&
    (!options.ranges ||
      (Array.isArray(options.ranges) &&
        [0, 6].includes(options.ranges.length) &&
        options.ranges.every((r) => Array.isArray(r) && r.length === 2))) &&
    (!options.exclude ||
      (Array.isArray(options.exclude) &&
        options.exclude.length <= 10 &&
        options.exclude.every(
          (x) => typeof x === "string" && Object.hasOwn(foods, x),
        ))) &&
    ["", "sankranti", "lohri"].includes(options.festival ?? "") &&
    Number.isFinite(options.budget ?? 0) &&
    Object.entries(options.prices ?? {}).every(
      ([name, p]) =>
        Object.hasOwn(foods, name) &&
        Number.isFinite(p.rate) &&
        p.rate > 0 &&
        p.rate < 10000,
    ) &&
    assess(values, options.ranges).complete
  );
}
export async function route(event, store, model = converse, io = {}) {
  const send = (statusCode, data) => ({
    statusCode,
    headers: {
      "content-type": "application/json",
      "cache-control": "no-store",
    },
    body: JSON.stringify(data),
  });
  const bad = () => send(400, { error: "Invalid demo input" });
  const path = event.rawPath,
    method = event.requestContext?.http?.method;
  if (
    method === "GET" &&
    (path === "/recipes" ||
      path?.startsWith("/recipes/") ||
      path === "/nutrition")
  ) {
    const q = event.queryStringParameters ?? {};
    const id = /^\/recipes\/([1-9]\d{0,9})$/.exec(path)?.[1];
    try {
      if (path === "/nutrition") {
        if (
          Object.keys(q).length !== 1 ||
          typeof q.food !== "string" ||
          !Object.hasOwn(foods, q.food)
        )
          return bad();
        return send(200, await nutrition(q.food, store, io));
      }
      if (
        id
          ? Object.keys(q).length
          : path !== "/recipes" ||
            Object.keys(q).some((k) => k !== "page") ||
            !/^[1-5]$/.test(q.page ?? "1")
      )
        return bad();
      return send(200, await recipes(id, Number(q.page ?? 1), io));
    } catch (e) {
      const status = e instanceof FoodError ? e.status : 502;
      console.warn(
        JSON.stringify({
          event: path === "/nutrition" ? "nutrition" : "recipe",
          status,
        }),
      );
      return send(status, {
        error:
          status === 404 ? "No verified match" : "Food service unavailable",
      });
    }
  }
  if (event.source === "aws.events" || (path === "/prices" && method === "GET"))
    return send(200, await getPrices(store, !!event.source));
  if (event.body?.length > 64000 || event.isBase64Encoded) return bad();
  let body;
  try {
    body = JSON.parse(event.body || "{}");
  } catch {
    return bad();
  }
  if (!body || typeof body !== "object") return bad();
  if (path === "/plan" && method === "POST") {
    try {
      if (
        Object.keys(body).some(
          (k) =>
            ![
              "confirmed",
              "profile",
              "values",
              "days",
              "swaps",
              "options",
            ].includes(k),
        ) ||
        !valid(body)
      )
        return bad();
      // Rehydrate public nutrient data from the cache only. Never fetch on behalf of a profile.
      const nutrition = {};
      await Promise.all(
        [...new Set(body.options?.nutritionFoods ?? [])].map(async (food) => {
          try {
            nutrition[food] = await cachedNutrition(food, store);
          } catch {
            nutrition[food] = null;
          }
        }),
      );
      const plan = buildPlan(body.profile, body.values, body.days, body.swaps, {
        ...body.options,
        nutrition,
      });
      const safety = evaluateHealth(
        body.profile.health,
        body.profile.diet,
        body.options?.exclude,
      );
      return send(200, {
        plan,
        suppressed: !plan.length,
        ...(!plan.length
          ? {
              review: safety.reasons.length
                ? safety.reasons
                : ["No eligible plan. Review report values and restrictions."],
            }
          : {}),
      });
    } catch {
      return bad();
    }
  }
  const token = event.headers?.authorization;
  if (
    !/^Bearer [0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      token,
    )
  )
    return send(401, { error: "Missing session" });
  const id = createHash("sha256").update(token).digest("hex");
  if (path === "/safety-log" && method === "GET")
    return send(200, { log: await store.list(id) });
  if (path !== "/agent" || method !== "POST") return send(404, {});
  const { category } = body;
  if (
    typeof category !== "string" ||
    Object.keys(body).length !== 1 ||
    (!tools.includes(category) && !Object.hasOwn(refusals, category))
  )
    return bad();
  let action = "Refused";
  if (tools.includes(category)) {
    action = "Template";
    try {
      if (validateTool(category, await model(category)))
        action = "Bedrock tool";
    } catch {
      /* quota, timeout or missing access */
    }
  }
  const row = { time: Date.now(), category, action };
  let saved = false;
  try {
    await store.write(id, row, 86400, row.time + "-" + randomUUID());
    saved = true;
  } catch {}
  return send(200, { ...row, saved });
}
export async function handler(event) {
  try {
    return await route(event, await storage());
  } catch {
    return { statusCode: 503, body: "{}" };
  }
}
