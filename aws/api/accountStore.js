// Partition key is derived exclusively from the gateway's verified issuer and subject.
export async function accountStore(owner) {
  const {
    DynamoDBClient,
    GetItemCommand,
    PutItemCommand,
    DeleteItemCommand,
    QueryCommand,
    TransactWriteItemsCommand,
  } = await import("@aws-sdk/client-dynamodb");
  const db = new DynamoDBClient({ maxAttempts: 2 }),
    TableName = process.env.ACCOUNT_TABLE;
  // IAM scopes the report and assistant writers to their own key prefixes.
  const partition = (sort) =>
    (sort === "consent"
      ? "consent"
      : sort.startsWith("report#")
        ? "report"
        : sort.startsWith("audit#")
          ? "audit"
          : "health") +
    "#" +
    owner;
  const key = (sort) => ({ id: { S: partition(sort) }, sort: { S: sort } });
  const params = (sort) => ({ TableName, Key: key(sort) });
  const item = (sort, value) => ({
    ...key(sort),
    payload: { S: JSON.stringify(value) },
  });
  const read = async (sort) => {
    const { Item } = await db.send(
      new GetItemCommand({ ...params(sort), ConsistentRead: true }),
    );
    return Item ? JSON.parse(Item.payload.S) : null;
  };
  const remove = async (sort) =>
    !!(
      await db.send(
        new DeleteItemCommand({ ...params(sort), ReturnValues: "ALL_OLD" }),
      )
    ).Attributes;
  async function query(prefix, Limit, cursor) {
    return db.send(
      new QueryCommand({
        TableName,
        Limit,
        ConsistentRead: true,
        ScanIndexForward: false,
        KeyConditionExpression:
          "id = :id" + (prefix ? " AND begins_with(#s,:prefix)" : ""),
        ExpressionAttributeNames: prefix ? { "#s": "sort" } : undefined,
        ExpressionAttributeValues: {
          ":id": { S: partition(prefix) },
          ...(prefix ? { ":prefix": { S: prefix } } : {}),
        },
        ExclusiveStartKey: cursor ? key(prefix + cursor) : undefined,
      }),
    );
  }
  async function page(prefix, limit, cursor) {
    const { Items, LastEvaluatedKey } = await query(prefix, limit, cursor);
    return {
      items: Items.filter(
        (x) => !x.expiresAt || Number(x.expiresAt.N) > Date.now() / 1000,
      ).map((x) => JSON.parse(x.payload.S)),
      cursor: LastEvaluatedKey?.sort.S.slice(prefix.length) ?? null,
    };
  }
  async function write(sort, value, permission, ttl, expected) {
    await db.send(
      new TransactWriteItemsCommand({
        TransactItems: [
          {
            ConditionCheck: {
              ...params("consent"),
              ConditionExpression:
                sort === "workspace"
                  ? "#permission = :yes AND #ai = :yes"
                  : "#permission = :yes",
              ExpressionAttributeNames: {
                "#permission": permission,
                ...(sort === "workspace" ? { "#ai": "ai" } : {}),
              },
              ExpressionAttributeValues: { ":yes": { BOOL: true } },
            },
          },
          {
            Put: {
              TableName,
              ...(sort === "workspace" && expected !== undefined
                ? expected === null
                  ? { ConditionExpression: "attribute_not_exists(id)" }
                  : {
                      ConditionExpression:
                        "attribute_exists(id) AND (#v = :v OR attribute_not_exists(#v))",
                      ExpressionAttributeNames: { "#v": "revision" },
                      ExpressionAttributeValues: { ":v": { S: expected } },
                    }
                : {}),
              Item: {
                ...item(sort, value),
                ...(sort === "workspace"
                  ? { revision: { S: value.createdAt } }
                  : {}),
                ...(ttl
                  ? {
                      expiresAt: {
                        N: String(Math.floor(Date.now() / 1000) + ttl),
                      },
                    }
                  : {}),
              },
            },
          },
        ],
      }),
    );
  }
  async function consent(value, previous) {
    await db.send(
      new PutItemCommand({
        TableName,
        Item: {
          ...item("consent", value),
          history: { BOOL: value.history },
          reports: { BOOL: value.reports },
          ai: { BOOL: value.ai },
        },
        ConditionExpression: previous
          ? "#p = :previous"
          : "attribute_not_exists(id)",
        ...(previous
          ? {
              ExpressionAttributeNames: { "#p": "payload" },
              ExpressionAttributeValues: {
                ":previous": { S: JSON.stringify(previous) },
              },
            }
          : {}),
      }),
    );
  }
  async function destroy(sort) {
    if (sort.startsWith("report#")) {
      const { S3Client, PutObjectCommand } = await import("@aws-sdk/client-s3");
      const name = owner + "/" + sort.slice(7);
      // Zero-byte tombstone also blocks replay of a pending If-None-Match upload.
      await new S3Client({ maxAttempts: 2 }).send(
        new PutObjectCommand({
          Bucket: process.env.REPORT_BUCKET,
          Key: "uploads/" + name,
          Body: new Uint8Array(),
        }),
      );
      await db.send(
        new DeleteItemCommand({
          TableName: process.env.REPORT_TABLE,
          Key: { id: { S: name } },
        }),
      );
    }
    await remove(sort);
  }
  async function purge(prefix) {
    for (let batch = 0; batch < 50; batch++) {
      const { Items } = await query(prefix, 25);
      const rows = Items.map((x) => x.sort.S).filter((s) => s !== "consent");
      if (!rows.length) return;
      await Promise.all(rows.map(destroy));
    }
    throw Error("Retry deletion");
  }
  async function erase() {
    // Close the write gate before draining the partition. On failure only erase can resume.
    await db.send(
      new PutItemCommand({
        TableName,
        Item: {
          ...item("consent", { deleting: true }),
          deleting: { BOOL: true },
        },
      }),
    );
    await purge("report#");
    await purge("audit#");
    await purge("");
    await remove("consent");
  }
  return { read, remove, page, write, erase, consent, purge };
}
