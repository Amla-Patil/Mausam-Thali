// Model results: memory first, then DynamoDB so instances agree. Cache errors never fail a request.
const DAY = 24 * 3600000;
const RETRY = 5 * 60000;

export function dynamoStore(TableName) {
  let sdk, db;
  async function load() {
    sdk ??= await import("@aws-sdk/client-dynamodb");
    db ??= new sdk.DynamoDBClient({ maxAttempts: 1 });
  }
  return {
    async get(id) {
      await load();
      const { Item } = await db.send(
        new sdk.GetItemCommand({ TableName, Key: { id: { S: id } } }),
      );
      return Item && JSON.parse(Item.data.S);
    },
    async put(id, value, expiresAt) {
      await load();
      await db.send(
        new sdk.PutItemCommand({
          TableName,
          Item: {
            id: { S: id },
            data: { S: JSON.stringify(value) },
            expiresAt: { N: String(Math.floor(expiresAt / 1000)) },
          },
        }),
      );
    },
  };
}

export function createCache(store) {
  const memory = new Map(),
    failed = new Map();
  // check() turns a raw value into a usable one or null. Stored values are re-checked per request.
  return async function cached(key, user, produce, check, now = Date.now()) {
    const hit = memory.get(key);
    let usable = hit && hit.until > now ? check(hit.value) : null;
    if (usable) return usable;
    try {
      const value = await store?.get("ai#" + key);
      usable = value ? check(value) : null;
      if (usable) {
        memory.set(key, { value, until: now + DAY });
        return usable;
      }
    } catch (error) {
      console.error("Cache read failed", error.name);
    }
    if (failed.get(key + user) > now) return null;
    const value = await produce();
    usable = value ? check(value) : null;
    // shortcut: size cap by clearing everything, use an LRU if the hit rate drops.
    if (memory.size + failed.size > 500) {
      memory.clear();
      failed.clear();
    }
    if (!usable) {
      failed.set(key + user, now + RETRY);
      return null;
    }
    memory.set(key, { value, until: now + DAY });
    try {
      await store?.put("ai#" + key, value, now + DAY);
    } catch (error) {
      console.error("Cache write failed", error.name);
    }
    return usable;
  };
}

export const sharedCache = createCache(
  process.env.CACHE_TABLE ? dynamoStore(process.env.CACHE_TABLE) : undefined,
);
