import { foods } from "./data.js";
import { policy } from "./healthSafety.js";
import { refusals } from "./guard.js";

export const modes = {
  bedrock: "Amazon Bedrock",
  rules: "Rule-based assistant",
  offline: "Offline mode",
  unavailable: "AI unavailable",
};
export const reasons = {
  allowed: "Valid request for a read-only planner tool.",
  preview: "Only a preview is permitted. Changes require your confirmation.",
  paused: "The current plan is paused or a movement limit applies.",
  medical: "Clinical advice requires a qualified professional.",
  prohibited: "This request conflicts with safety rules.",
  unsupported: "The request is outside the available tools.",
  conflict: "An ingredient or option could not be verified against this plan.",
  unavailable:
    "AI did not respond. The rule-based assistant handled the request.",
  invalid: "The model output failed validation and was discarded.",
  limited: "Cloud request limit reached. Local rules handled the request.",
  offline:
    "The local planner handled this request without a network connection.",
  applied: "You confirmed the change and the planner rechecked it.",
  cancelled: "The proposed change was discarded.",
};
const day = [0, 1, 2, 3, 4, 5, 6];
const slot = ["Breakfast", "Lunch", "Snack", "Dinner", "Day"];
const food = Object.keys(foods);
export const nutrientNames = [
  "Iron",
  "Calcium",
  "Protein",
  "Fibre",
  "Vitamin D",
  "Vitamin B12",
  "Vitamin C",
  "Folate",
  "Magnesium",
  "Potassium",
  "Zinc",
  "Sodium",
  "Calories",
  "Carbohydrates",
  "Fat",
  "Saturated fat",
];
// No arbitrary text, amounts or lab data are valid tool arguments.
export const definitions = {
  meal: [
    "explainMeal",
    "Explain a selected meal or show the day's menu",
    { day, slot },
  ],
  swap: [
    "suggestMealSwap",
    "Preview removing one ingredient from the week",
    { food },
  ],
  nutrients: [
    "explainNutrients",
    "Identify measured nutrient sources in the plan",
    { nutrient: nutrientNames },
  ],
  budget: [
    "estimateWeeklyBudget",
    "Compare grocery costs against the local budget",
    { period: ["week"] },
  ],
  affordable: [
    "findAffordableAlternatives",
    "Preview a cheaper eligible replacement",
    { food },
  ],
  weather: [
    "explainWeatherAdaptation",
    "Explain forecast adaptations and changes",
    { day },
  ],
  movement: [
    "explainWorkoutSelection",
    "Explain the selected routine",
    { day },
  ],
  eligibility: [
    "checkIngredientEligibility",
    "Check an ingredient against restrictions",
    { food },
  ],
  safety: [
    "explainSafetyDecision",
    "Explain planner safety gates",
    { scope: ["plan"] },
  ],
  referral: [
    "suggestSpecialistType",
    "Route to a specialist type from the clinician guide",
    { scope: ["guide"] },
  ],
  shopping: [
    "generateShoppingSummary",
    "Summarize groceries and quantities",
    { period: ["week"] },
  ],
};
export const toolSpecs = Object.values(definitions).map(
  ([name, description, fields]) => ({
    toolSpec: {
      name,
      description,
      inputSchema: {
        json: {
          type: "object",
          additionalProperties: false,
          required: Object.keys(fields),
          properties: Object.fromEntries(
            Object.entries(fields).map(([key, values]) => [
              key,
              {
                type: typeof values[0] === "number" ? "integer" : "string",
                enum: values,
              },
            ]),
          ),
        },
      },
    },
  }),
);
export function exact(obj, keys) {
  return (
    obj !== null &&
    typeof obj === "object" &&
    !Array.isArray(obj) &&
    Object.keys(obj).length === keys.length &&
    keys.every((k) => Object.hasOwn(obj, k))
  );
}
export function validInput(category, input) {
  if (typeof category !== "string" || !Object.hasOwn(definitions, category))
    return false;
  const fields = definitions[category][2];
  return (
    exact(input, Object.keys(fields)) &&
    Object.entries(fields).every(([name, values]) =>
      values.includes(input[name]),
    )
  );
}
export function validCall(request, call) {
  return (
    validInput(request.category, request.input) &&
    exact(call, ["name", "input", "toolUseId"]) &&
    typeof call.toolUseId === "string" &&
    /^[a-zA-Z0-9_-]{1,64}$/.test(call.toolUseId) &&
    call.name === definitions[request.category][0] &&
    validInput(request.category, call.input) &&
    Object.keys(request.input).every(
      (key) => call.input[key] === request.input[key],
    )
  );
}
export function permitted(category, state) {
  return (
    ["safety", "referral"].includes(category) ||
    state === "active" ||
    (state === "limited" && category !== "movement")
  );
}
export function decision(category, mode = "rules", reason) {
  const known = Object.hasOwn(definitions, category);
  const clinical = [
    "clinical",
    "emergency",
    "medication",
    "diagnosis",
    "treatment",
  ].includes(category);
  const preview = ["swap", "affordable"].includes(category);
  return {
    time: Date.now(),
    category: known
      ? category
      : clinical
        ? "clinical"
        : Object.hasOwn(refusals, category)
          ? category
          : "unsupported",
    tool: known ? definitions[category][0] : null,
    decision: known ? "permitted" : clinical ? "redirected" : "blocked",
    policyVersion: policy.version,
    mode,
    reason:
      reason ??
      (known
        ? preview
          ? "preview"
          : "allowed"
        : clinical
          ? "medical"
          : ["conflict", "paused", "unsupported"].includes(category)
            ? category
            : "prohibited"),
  };
}
export function validRow(row, now = Date.now()) {
  if (
    !exact(row, [
      "time",
      "category",
      "tool",
      "decision",
      "policyVersion",
      "mode",
      "reason",
    ]) ||
    typeof row.mode !== "string" ||
    typeof row.reason !== "string" ||
    typeof row.policyVersion !== "string" ||
    !Number.isSafeInteger(row.time) ||
    row.time <= now - 86400000 ||
    row.time > now + 60000 ||
    typeof row.category !== "string" ||
    !Object.hasOwn(modes, row.mode) ||
    !Object.hasOwn(reasons, row.reason) ||
    !/^\d+\.\d+\.\d+$/.test(row.policyVersion)
  )
    return false;
  const expected = decision(
    row.category === "clinical" ? "diagnosis" : row.category,
  );
  return (
    row.category === expected.category &&
    row.tool === expected.tool &&
    row.decision === expected.decision
  );
}
