// Opt-in. Uses only the selected stack, public food inputs and the local AWS identity.
// Never print exception text, CLI output, URLs, headers, tokens or raw bodies.
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createSecretReader } from "../aws/api/secrets.js";
import { getCity } from "../aws/api/cities.mjs";
const [stack, cityName = "Pune"] = process.argv.slice(2);
const city = getCity(cityName)?.name;
const region = "ap-south-1";
function aws(...args) {
  try {
    return JSON.parse(
      execFileSync(
        "aws",
        [...args, "--region", region, "--no-cli-pager", "--output", "json"],
        { stdio: ["ignore", "pipe", "pipe"], encoding: "utf8", timeout: 35000 },
      ),
    );
  } catch (e) {
    const reason = String(e.stderr).match(
      /AccessDeniedException|AccessDenied|ExpiredToken|ResourceNotFoundException|ValidationError|InvalidClientTokenId|Unable to locate credentials|could not be found/,
    )?.[0];
    throw new Error(reason || "CLI unavailable or command failed");
  }
}
let stage = "inventory";
const report = (label, success, status = {}) => {
  console.log(JSON.stringify({ label, success, ...status }));
  if (!success) process.exitCode = 1;
};
async function main() {
  if (!city || !stack || !/^[A-Za-z][A-Za-z0-9-]{0,127}$/.test(stack))
    throw Error();
  const resources = aws(
    "cloudformation",
    "list-stack-resources",
    "--stack-name",
    stack,
    "--query",
    "StackResourceSummaries[].{id:LogicalResourceId,type:ResourceType,name:PhysicalResourceId}",
  );
  const planner = resources.find(
    (r) => r.id === "Planner" && r.type === "AWS::Lambda::Function",
  )?.name;
  const api = resources.find(
    (r) => r.id === "Api" && r.type === "AWS::ApiGatewayV2::Api",
  )?.name;
  if (!planner || !/^[a-z0-9]+$/.test(api || "")) throw Error();
  stage = "configuration";
  const { secretId, restricted } = aws(
    "lambda",
    "get-function-configuration",
    "--function-name",
    planner,
    "--query",
    "Environment.Variables.{secretId:SECRET_ID,restricted:CONSUMER_ONLY}",
  );
  const parameters = aws(
    "cloudformation",
    "describe-stacks",
    "--stack-name",
    stack,
    "--query",
    "Stacks[0].Parameters[?ParameterKey=='ApiSecretName'||ParameterKey=='WebOrigin']",
  );
  const param = (k) =>
    parameters.find((p) => p.ParameterKey === k)?.ParameterValue;
  if (!secretId || param("ApiSecretName") !== secretId) throw Error();
  const origin = param("WebOrigin");
  process.env.SECRET_ID = secretId;
  const secrets = createSecretReader(async (id) =>
    aws(
      "secretsmanager",
      "get-secret-value",
      "--secret-id",
      id,
      "--query",
      "{SecretString:SecretString}",
    ),
  );
  for (const field of ["USDA_API_KEY", "FOODOSCOPE_API_KEY", "MANDI_KEY"]) {
    try {
      await secrets(field);
      report(field + " present", true);
    } catch {
      report(field + " secret retrieval/format", false);
    }
  }
  const { route } = await import("../aws/api/index.js");
  const store = { read: () => null, write: () => {} };
  const request = async (url, options) => {
    const response = await fetch(url, options);
    report(
      url.hostname +
        " " +
        (url.pathname.includes("/search") ? "search/detail" : "request"),
      response.ok,
      { status: response.status },
    );
    return response;
  };
  const dir = mkdtempSync(join(tmpdir(), "food-check-"));
  try {
    if (restricted === "true")
      console.log(
        "Direct adapters only. Authenticated deployed checks are still required. See DEPLOYMENT.md.",
      );
    for (const layer of restricted === "true"
      ? ["direct"]
      : ["direct", "lambda", "gateway"]) {
      async function test(path, query, valid) {
        const event = {
          version: "2.0",
          rawPath: path,
          requestContext: { http: { method: "GET" } },
          queryStringParameters: query,
        };
        const label = layer + " " + path;
        try {
          let code, data, cors;
          if (layer === "direct") {
            const r = await route(event, store, undefined, {
              request,
              secrets,
            });
            code = r.statusCode;
            data = JSON.parse(r.body);
          } else if (layer === "lambda") {
            const file = join(dir, "result.json");
            const meta = aws(
              "lambda",
              "invoke",
              "--function-name",
              planner,
              "--payload",
              Buffer.from(JSON.stringify(event)).toString("base64"),
              "--cli-binary-format",
              "base64",
              file,
            );
            if (meta.FunctionError) throw Error();
            const r = JSON.parse(readFileSync(file, "utf8"));
            code = r.statusCode;
            data = JSON.parse(r.body);
          } else {
            const res = await fetch(
              "https://" +
                api +
                ".execute-api." +
                region +
                ".amazonaws.com" +
                path +
                "?" +
                new URLSearchParams(query),
              {
                headers: { Origin: origin },
                signal: AbortSignal.timeout(15000),
                redirect: "error",
              },
            );
            code = res.status;
            cors =
              !!origin &&
              res.headers.get("access-control-allow-origin") === origin;
            data = await res.json().catch(() => null);
          }
          const ok = code === 200 && cors !== false && !!valid(data);
          report(label, ok, {
            status: code,
            cors,
            fdcId: ok && path === "/nutrition" ? data.fdcId : undefined,
            cache:
              path === "/prices" &&
              ["live", "cached", "estimate"].includes(data?.status)
                ? data.status
                : undefined,
          });
          if (ok) return data;
        } catch {
          report(label, false, { category: "request or validation" });
        }
      }
      await test(
        "/nutrition",
        { food: "Carrot" },
        (d) =>
          d?.source === "USDA FoodData Central" &&
          d.food === "Carrot" &&
          d.basis === "100 g" &&
          Number.isSafeInteger(d.fdcId) &&
          Object.values(d.nutrients).some((x) => Number.isFinite(x?.amount)),
      );
      const list = await test(
        "/recipes",
        { page: "1" },
        (d) =>
          d?.source === "Foodoscope" && /^[1-9]\d{0,9}$/.test(d.items?.[0]?.id),
      );
      if (list) {
        const id = list.items[0].id;
        await test(
          "/recipes/" + id,
          {},
          (d) =>
            d?.source === "Foodoscope" &&
            d.id === id &&
            d.ingredients?.length &&
            d.steps?.length,
        );
      }
      await test(
        "/prices",
        { city },
        (d) =>
          d?.source === "Agmarknet" &&
          d.city === city &&
          Date.parse(d.expiresAt) > Date.now() &&
          Object.values(d.prices).some(
            (x) =>
              x.unitAssumed === false &&
              x.unit === "INR/kg" &&
              x.markets?.length &&
              x.rate > 0,
          ),
      );
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
main().catch((e) =>
  report(stage, false, {
    category:
      /^(AccessDeniedException|AccessDenied|ExpiredToken|ResourceNotFoundException|ValidationError|InvalidClientTokenId|Unable to locate credentials|could not be found)$/.test(
        e.message,
      )
        ? e.message
        : "check CLI, stack and configuration",
  }),
);
