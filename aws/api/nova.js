import { requireInput } from "./kitchen.js";
async function send(input) {
  const { BedrockRuntimeClient, ConverseCommand } =
    await import("@aws-sdk/client-bedrock-runtime");
  return new BedrockRuntimeClient({
    region: process.env.BEDROCK_REGION,
    maxAttempts: 1,
  }).send(new ConverseCommand(input), {
    abortSignal: AbortSignal.timeout(11500),
  });
}
export async function nova(
  context,
  {
    invoke = send,
    modelId = process.env.INFERENCE_PROFILE_ID || process.env.MODEL_ID,
    trace = {},
  } = {},
) {
  requireInput(
    modelId && /amazon\.nova-[a-z0-9.:-]+$/i.test(modelId),
    "NO_MODEL",
  );
  const result = await invoke({
    modelId,
    messages: [
      {
        role: "user",
        content: [
          {
            text:
              "Compose seven days of varied Indian meals for the city, season and weather. Use only the supplied choices. Choose a different combination for each slot as practical. Return exactly 28 five-digit strings ordered breakfast, lunch, snack, dinner for each day. Each digit is a zero-based index respectively into grain, protein, vegetable, fruit, methods. All five indexes must be valid. Snacks use fruit alone. Main meals use grain, protein and vegetable. Prefer warm stews for rainy days, grain bowls for short prep and locally seasonal foods. Use available INR/kg prices to minimize cost against the weekly household target, never assume a missing price is zero. Portions are 65g grain, 50g dry pulse or 100g other protein, 100g vegetable, 150g fruit per person. " +
              JSON.stringify(context),
          },
        ],
      },
    ],
    toolConfig: {
      tools: [
        {
          toolSpec: {
            name: "compose_week",
            description: "Select safe recipe components for the full week",
            inputSchema: {
              json: {
                type: "object",
                properties: {
                  meals: {
                    type: "array",
                    items: { type: "string", pattern: "^[0-9]{5}$" },
                    minItems: 28,
                    maxItems: 28,
                  },
                },
                required: ["meals"],
                additionalProperties: false,
              },
            },
          },
        },
      ],
      toolChoice: { any: {} },
    },
    inferenceConfig: { maxTokens: 768, temperature: 0.25 },
  });
  trace.inputTokens = result.usage?.inputTokens;
  trace.outputTokens = result.usage?.outputTokens;
  trace.modelRequestId = result.$metadata?.requestId;
  const blocks = result.output?.message?.content;
  const tool = blocks?.[0]?.toolUse;
  requireInput(
    result.stopReason === "tool_use" &&
      blocks?.length === 1 &&
      tool?.name === "compose_week" &&
      tool.input &&
      Object.keys(tool.input).length === 1,
    "MODEL",
  );
  return tool.input.meals;
}

// A single structured request for one slot. Existing meal titles and free text never enter the prompt.
export async function substitute(
  ctx,
  old,
  index,
  intent,
  { invoke = send, modelId, trace },
) {
  requireInput(
    modelId && /amazon\.nova-[a-z0-9.:-]+$/i.test(modelId),
    "NO_MODEL",
  );
  const options = [
    "Regional alternative",
    "Lower ingredient cost",
    "Quicker preparation",
  ];
  requireInput(options.includes(intent));
  const {
    choices,
    INRperKg,
    methods,
    city,
    region,
    season,
    days,
    servings,
    minutes,
    observedProduce,
  } = ctx.context;
  const allowed = Object.values(choices).flat();
  const input = {
    city,
    region,
    season,
    conditions: days[Math.floor(index / 4)],
    slot: old.slot,
    servings,
    minutes,
    intent,
    choices,
    methods,
    INRperKg,
    observedProduce,
    replace: Object.keys(old.portions).filter((x) => allowed.includes(x)),
  };
  const response = await invoke({
    modelId,
    messages: [
      {
        role: "user",
        content: [
          {
            text:
              "Choose one distinct Indian meal for the requested priority. Return a five-digit string indexing grain, protein, vegetable, fruit and method in order from zero. Snacks use only fruit. Main meals use grain, protein and vegetable. Grain bowl takes 25 minutes, other methods 35. Prices are per kg, unknown prices cannot count as savings. Prefer observed produce and regional combinations. " +
              JSON.stringify(input),
          },
        ],
      },
    ],
    toolConfig: {
      tools: [
        {
          toolSpec: {
            name: "replace_meal",
            description: "Select a different eligible meal",
            inputSchema: {
              json: {
                type: "object",
                properties: {
                  selection: { type: "string", pattern: "^[0-9]{5}$" },
                },
                required: ["selection"],
                additionalProperties: false,
              },
            },
          },
        },
      ],
      toolChoice: { any: {} },
    },
    inferenceConfig: { maxTokens: 128, temperature: 0.25 },
  });
  const blocks = response.output?.message?.content,
    tool = blocks?.[0]?.toolUse;
  requireInput(
    response.stopReason === "tool_use" &&
      blocks?.length === 1 &&
      tool?.name === "replace_meal" &&
      tool.input &&
      Object.keys(tool.input).length === 1 &&
      /^\d{5}$/.test(tool.input.selection) &&
      typeof tool.input.selection === "string",
    "MODEL",
  );
  trace.modelRequestId = response.$metadata?.requestId;
  trace.inputTokens = response.usage?.inputTokens;
  trace.outputTokens = response.usage?.outputTokens;
  return tool.input.selection;
}
