import { handle, hash, now } from "./route.js";
import { maxBytes, mime } from "./limits.js";
import {
  S3Client,
  GetObjectCommand,
  PutObjectCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import {
  DynamoDBClient,
  GetItemCommand,
  PutItemCommand,
  DeleteItemCommand,
  UpdateItemCommand,
  TransactWriteItemsCommand,
} from "@aws-sdk/client-dynamodb";
import {
  TextractClient,
  StartDocumentTextDetectionCommand,
  GetDocumentTextDetectionCommand,
} from "@aws-sdk/client-textract";
import { PDFDocument } from "pdf-lib";
function aws() {
  const s3 = new S3Client({ maxAttempts: 2 }),
    db = new DynamoDBClient({ maxAttempts: 2 }),
    textract = new TextractClient({ maxAttempts: 2 });
  const Bucket = process.env.REPORT_BUCKET,
    TableName = process.env.REPORT_TABLE;
  const object = (key) => ({ Bucket, Key: "uploads/" + key });
  const params = (key) => ({ TableName, Key: { id: { S: key } } });
  const account = process.env.ACCOUNT_TABLE;
  const accountKey = (id, sort) => ({
    id: { S: (sort === "consent" ? "consent#" : "report#") + id },
    sort: { S: sort },
  });
  const link = (key) => {
    const [owner, id] = key.split("/");
    return accountKey(owner, "report#" + id);
  };
  return {
    async allowed(owner) {
      const { Item } = await db.send(
        new GetItemCommand({
          TableName: account,
          Key: accountKey(owner, "consent"),
          ConsistentRead: true,
          ProjectionExpression: "#r",
          ExpressionAttributeNames: { "#r": "reports" },
        }),
      );
      return Item?.reports?.BOOL === true;
    },
    async pages(bytes) {
      const pdf = await PDFDocument.load(bytes, {
        updateMetadata: false,
        throwOnInvalidObject: true,
      });
      return pdf.getPages().length;
    },
    sign: (key, kind, size, checksum) =>
      getSignedUrl(
        s3,
        new PutObjectCommand({
          ...object(key),
          ContentLength: size,
          ContentType: mime[kind],
          ChecksumSHA256: checksum,
          IfNoneMatch: "*",
        }),
        {
          expiresIn: 120,
          unhoistableHeaders: new Set(["x-amz-checksum-sha256"]),
          signableHeaders: new Set([
            "content-type",
            "content-length",
            "if-none-match",
          ]),
        },
      ),
    create(key, r) {
      const Put = {
        TableName,
        Item: {
          id: { S: key },
          kind: { S: r.kind },
          size: { N: String(r.size) },
          expiresAt: { N: String(r.expires) },
        },
        ConditionExpression: "attribute_not_exists(id)",
      };
      if (!account) return db.send(new PutItemCommand(Put));
      return db.send(
        new TransactWriteItemsCommand({
          TransactItems: [
            {
              ConditionCheck: {
                TableName: account,
                Key: accountKey(key.split("/")[0], "consent"),
                ConditionExpression: "#r = :yes",
                ExpressionAttributeNames: { "#r": "reports" },
                ExpressionAttributeValues: { ":yes": { BOOL: true } },
              },
            },
            {
              Put: {
                TableName: account,
                Item: {
                  ...link(key),
                  expiresAt: { N: String(now() + 259200) },
                },
              },
            },
            { Put },
          ],
        }),
      );
    },
    async read(key) {
      const { Item } = await db.send(
        new GetItemCommand({ ...params(key), ConsistentRead: true }),
      );
      return (
        Item && {
          kind: Item.kind.S,
          size: Number(Item.size.N),
          expires: Number(Item.expiresAt.N),
          job: Item.job?.S,
        }
      );
    },
    async bytes(key, size) {
      const res = await s3.send(
        new GetObjectCommand({ ...object(key), Range: "bytes=0-" + maxBytes }),
      );
      if (res.ContentLength !== size) throw Error();
      return res.Body.transformToByteArray();
    },
    async start(key) {
      const { JobId } = await textract.send(
        new StartDocumentTextDetectionCommand({
          DocumentLocation: { S3Object: { Bucket, Name: object(key).Key } },
          ClientRequestToken: hash(key),
        }),
      );
      return JobId;
    },
    attach: (key, job) =>
      db.send(
        new UpdateItemCommand({
          ...params(key),
          UpdateExpression: "SET job = :j",
          ConditionExpression: "attribute_exists(id) AND expiresAt > :now",
          ExpressionAttributeValues: {
            ":j": { S: job },
            ":now": { N: String(now()) },
          },
        }),
      ),
    poll: (JobId, NextToken) =>
      textract.send(
        new GetDocumentTextDetectionCommand({
          JobId,
          NextToken,
          MaxResults: 1000,
        }),
      ),
    async remove(key) {
      // Replace the unversioned object with zero bytes to prevent replay of a still-valid conditional PUT.
      await s3.send(
        new PutObjectCommand({ ...object(key), Body: new Uint8Array() }),
      );
      await db.send(new DeleteItemCommand(params(key)));
      if (account)
        await db.send(
          new DeleteItemCommand({ TableName: account, Key: link(key) }),
        );
    },
  };
}
export const handler = (event) =>
  handle(event, aws(), process.env.REPORTS_ENABLED === "true");
