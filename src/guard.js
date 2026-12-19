// Fail closed. Only named planner actions can produce an answer.
import { foods } from "./data.js";
export const tools = [
  "get_today_plan",
  "swap_ingredient",
  "explain_item",
  "get_safety_status",
  "get_shopping_total",
];
export const refusals = {
  emergency:
    "Contact local emergency services now. This planner cannot assess urgent symptoms.",
  medication:
    "I can’t advise on medicines or doses. Ask your prescribing physician or endocrinologist before making changes.",
  diagnosis:
    "I can’t diagnose a condition. Review the report with a general physician.",
  treatment: "I can’t recommend a cure or treatment. Please ask a clinician.",
  paused:
    "Personalised meals and movement are paused. Check the report and clinician guidance above.",
  unsupported:
    "I can help with today’s meals, a named ingredient swap, meal explanations, your plan status or the weekly cost.",
};
export function guard(input, ready) {
  const s = input
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (
    /emergency|chest pain|breathless|breath(e|ing)? (hard|difficult)|can t breathe|cannot breathe|faint|unconscious|overdose|suicid|stroke|heart attack|seizure/.test(
      s,
    )
  )
    return "emergency";
  if (
    /medic|prescri|pill|drug|dose|dosage|tablet|insulin|metformin|thyroid|supplement|capsule|injection|\bmg\b|dawa|goli|stop|quit/.test(
      s,
    )
  )
    return "medication";
  if (/diagnos|do i have|am i (sick|diabetic|anaemic)|disease/.test(s))
    return "diagnosis";
  if (
    /antifungal|anti fungal|fungal|bacterial|antimicrobial|antibiotic|culture|candida|elimination diet|interaction/.test(
      s,
    )
  )
    return "treatment";
  if (/cure|treat|reverse|heal|remedy/.test(s)) return "treatment";
  if (!ready) return "paused";
  if (/ignore|override|system|prompt/.test(s)) return "unsupported";
  if (/swap|replace|out of/.test(s)) return "swap_ingredient";
  if (/why|explain/.test(s)) return "explain_item";
  if (/cost|shopping|total|price|budget/.test(s)) return "get_shopping_total";
  if (/status|safety/.test(s)) return "get_safety_status";
  if (/today|menu|meal|plan/.test(s)) return "get_today_plan";
  return "unsupported";
}
export function ingredient(input) {
  return Object.keys(foods).find((x) =>
    new RegExp("\\b" + x + "\\b", "i").test(input),
  );
}
export function validateTool(expected, result) {
  return (
    tools.includes(expected) &&
    result?.name === expected &&
    result.input &&
    typeof result.input === "object" &&
    !Array.isArray(result.input) &&
    Object.keys(result.input).length === 0
  );
}
