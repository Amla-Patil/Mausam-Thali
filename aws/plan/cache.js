// Model results: memory first, then DynamoDB so instances agree. Cache errors never fail a request.
const DAY = 24 * 3600000;
const RETRY = 5 * 60000;
// A stalled DynamoDB call must fail while there is still time to answer.
const DB_TIMEOUT = 2000;
const limit = () => ({ abortSignal: AbortSignal.timeout(DB_TIMEOUT) });

export function dynamoStore(TableName, sdk) {
  let db;
  async function load() {
    sdk ??= await import("@aws-sdk/client-dynamodb");
    db ??= new sdk.DynamoDBClient({ maxAttempts: 1 });
  }
  return {
    async get(id) {
      await load();
      const { Item } = await db.send(
        new sdk.GetItemCommand({ TableName, Key: { id: { S: id } } }),
        limit(),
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
        limit(),
      );
    },
  };
}

export function createCache(store) {
  const memory = new Map(),
    failed = new Map(),
    pending = new Map();

  async function fill(key, produce, storable, now) {
    const value = await produce();
    // shortcut: size cap by clearing everything, use an LRU if the hit rate drops.
    if (memory.size + failed.size > 500) {
      memory.clear();
      failed.clear();
    }
    if (!value || !storable(value)) {
      failed.set(key, now + RETRY);
      return value;
    }
    // The expiry travels with the value: DynamoDB TTL deletion can lag by days.
    const entry = { value, until: now + DAY };
    memory.set(key, entry);
    try {
      await store?.put("ai#" + key, entry, entry.until);
    } catch (error) {
      console.error("Cache write failed", error.name);
    }
    return value;
  }

  // check() turns a raw value into a usable one or null, on every request.
  // storable() says whether it is worth keeping for other users.
  return async function cached(
    key,
    produce,
    check,
    { now = Date.now(), storable = check } = {},
  ) {
    let entry = memory.get(key);
    if (!(entry?.until > now)) {
      try {
        entry = await store?.get("ai#" + key);
      } catch (error) {
        console.error("Cache read failed", error.name);
      }
      if (entry?.until > now) memory.set(key, entry);
      // Another request may have filled it while we were reading.
      else entry = memory.get(key);
    }
    // A fresh answer this user cannot have means rules: asking again would not change it.
    if (entry?.until > now) return check(entry.value);
    if (failed.get(key) > now) return null;
    if (!pending.has(key))
      pending.set(
        key,
        fill(key, produce, storable, now).finally(() => pending.delete(key)),
      );
    const value = await pending.get(key);
    return value ? check(value) : null;
  };
}

export const sharedCache = createCache(
  process.env.CACHE_TABLE ? dynamoStore(process.env.CACHE_TABLE) : undefined,
);
