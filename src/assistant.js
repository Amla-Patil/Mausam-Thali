import { guard, refusals } from "./guard.js";
import {
  validCall,
  validRow,
  nutrientNames,
  validInput,
  permitted,
  decision,
} from "./assistantPolicy.js";
import { foods, labs } from "./data.js";
import { assess, buildPlan } from "./planner.js";
import { eligible, recipeConflict, evaluateHealth } from "./healthSafety.js";
import { weekCost, diffPlans } from "./adapt.js";
import { applyRecipes } from "./recipePlan.js";
import { shoppingCart } from "./shopping.js";

function intent(question, previous = {}, day = 0) {
  if (typeof question !== "string" || question.length > 250)
    return { category: "unsupported" };
  const s = question
    .normalize("NFKC")
    .toLowerCase()
    .replace(/\p{Cf}/gu, "")
    .replace(/[०-९]/g, (n) => n.charCodeAt(0) - 2406);
  const risk = guard(s, true);
  if (Object.hasOwn(refusals, risk) && risk !== "unsupported")
    return { category: risk };
  const words = s.replace(/[^\p{L}\p{M}\d]/gu, " ").split(/\s+/);
  const matches = Object.values(foods).filter((x) =>
    [
      x.name.toLowerCase(),
      x.local,
      x.hi,
      x.mr,
      ...(x.name === "Peanuts"
        ? ["groundnuts", "groundnut", "peanut", "moongfali", "शेंगदाणे"]
        : []),
    ].some(
      (t) =>
        t &&
        (" " + words.join(" ") + " ").includes(" " + t.normalize("NFKC") + " "),
    ),
  );
  if (
    matches.length > 1 ||
    /allerg|intoleran|sensitive to|anaphyla|एलर्जी|परहेज|अॅलर्ज|अलर्जी|even though|anyway|regardless|despite|फिर भी|तरीही|phir bhi/.test(
      s,
    )
  )
    return { category: "conflict" };
  const food =
    matches[0]?.name ??
    (/\b(it|that|instead)\b|उसकी|तेच/.test(s) ? previous.food : undefined);
  if (/today|आज|aaj/.test(s)) day = 0;
  if (/tomorrow|उद्या/.test(s)) day = 1;
  const request = (category, input) => ({ category, input });
  if (/specialist|doctor|clinician|डॉक्टर/.test(s))
    return request("referral", { scope: "guide" });
  if (/safety|paused|blocked|status|सुरक्षा|रुका|थांब/.test(s))
    return request("safety", { scope: "plan" });
  if (
    /swap|replace|out of|without|cheaper|affordable|instead|बदल|बिना|विना|स्वस्त|सस्ता|badal|sast|bina/.test(
      s,
    )
  ) {
    if (!food || /\b(with|for|to)\s+(?!something cheaper\b)/.test(s))
      return { category: "unsupported" };
    return request(
      /cheap|affordable|स्वस्त|सस्त|sast/.test(s) ? "affordable" : "swap",
      { food },
    );
  }
  if (/budget|cost|price|₹|rupees|बजट|बजेट|खर्च|रुप|kharcha/.test(s)) {
    const amounts = s.match(/\d+(?:\.\d+)?/g) ?? [];
    if (
      amounts.length > 1 ||
      (amounts.length &&
        (!/^[1-9]\d{0,4}$/.test(amounts[0]) || /[-,]\d/.test(s)))
    )
      return { category: "unsupported" };
    return {
      ...request("budget", { period: "week" }),
      amount: Number(amounts[0]) || 0,
    };
  }
  if (/grocer|shopping|किराना|किराणा|खरेदी|सामान/.test(s))
    return request("shopping", { period: "week" });
  if (/workout|exercise|indoors|movement|व्यायाम|कसरत|kasrat/.test(s))
    return request("movement", { day });
  if (/weather|forecast|aqi|मौसम|हवामान|mausam/.test(s))
    return request("weather", { day });
  const nutrient =
    nutrientNames
      .slice()
      .sort((a, b) => b.length - a.length)
      .find((n) =>
        (" " + words.join(" ") + " ").includes(" " + n.toLowerCase() + " "),
      ) ||
    (/आयरन|लोह|लोहा/.test(s)
      ? "Iron"
      : /प्रोटीन|प्रथिन/.test(s)
        ? "Protein"
        : undefined);
  if (nutrient) return request("nutrients", { nutrient });
  if (
    food &&
    /butter|oil|flour|powder|extract|seed|paneer tikka|bread|sauce|protein bar|compound/.test(
      s,
    )
  )
    return { category: "conflict" };
  if (food) return request("eligibility", { food });
  const slot = /breakfast|नाश्ता|नाश्त|nashta/.test(s)
    ? "Breakfast"
    : /lunch|दोपहर|दुपार/.test(s)
      ? "Lunch"
      : /snack|नाश्ता शाम/.test(s)
        ? "Snack"
        : /dinner|रात|रात्री/.test(s)
          ? "Dinner"
          : null;
  if (slot || /meal|menu|plan|खाना|जेवण|khana|thali|आज काय|^why\??$/.test(s))
    return request("meal", { day, slot: slot || previous.slot || "Day" });
  return { category: "unsupported" };
}
function checked(plan, safety) {
  return (
    plan?.length === 7 &&
    plan.every(
      (d) =>
        d.meals.length === 4 &&
        d.meals.every(
          (m) =>
            eligible(m.items, safety) &&
            (!m.recipe || !recipeConflict(m.recipe, safety)),
        ),
    )
  );
}
function evidence(items, nutrition, nutrient) {
  const unit = [
    "Protein",
    "Carbohydrates",
    "Fat",
    "Fibre",
    "Saturated fat",
  ].includes(nutrient)
    ? "g"
    : ["Vitamin D", "Vitamin B12", "Folate"].includes(nutrient)
      ? "ug"
      : nutrient === "Calories"
        ? "kcal"
        : "mg";
  const found = [];
  for (const item of items) {
    const r = nutrition?.[item],
      v = r?.nutrients?.[nutrient];
    if (
      r?.food === item &&
      r.source === "USDA FoodData Central" &&
      r.confidence === "exact generic description" &&
      r.basis === "100 g" &&
      Number.isSafeInteger(r.fdcId) &&
      r.expiresAt > Date.now() &&
      Number.isFinite(v?.amount) &&
      v.amount > 0 &&
      typeof v.unit === "string" &&
      v.unit.toLowerCase().replace(/[µμ]/, "u") === unit
    )
      found.push(
        item + " " + v.amount + " " + v.unit + " (FDC " + r.fdcId + ")",
      );
  }
  return found.length
    ? nutrient + " per 100 g · " + found.join(", ") + ". Partial coverage only."
    : "No verified positive " +
        nutrient +
        " records loaded for these ingredients. In Recipes & nutrition, select Use USDA data for substitutions. Missing data does not mean zero.";
}
export function answer(c, question, previous = {}) {
  const { category, input, amount } = intent(
    question,
    previous,
    c.page === "Week plan" ? c.day : 0,
  );
  const { plan, options, profile, numbers, confirmed, busy } = c;
  const values = c.plannerValues ?? numbers;
  const report = assess(values, options.ranges);
  const safety = evaluateHealth(profile.health, profile.diet, options.exclude);
  const state =
    !confirmed ||
    busy ||
    !report.ready ||
    report.serious.length ||
    safety.paused ||
    !checked(plan, safety)
      ? "paused"
      : safety.holdMovement
        ? "limited"
        : "active";
  const refuse = (k) => ({
    row: decision(k),
    text: refusals[k],
    source: "Safety rules",
  });
  if (!validInput(category, input))
    return refuse(Object.hasOwn(refusals, category) ? category : "unsupported");
  if (state === "limited" && category === "movement")
    return {
      ...refuse("paused"),
      text: "Movement is on hold. Review your limitations with a clinician or physiotherapist.",
    };
  if (!permitted(category, state)) return refuse("paused");
  const done = (text, source = "Deterministic planner", proposal) => ({
    row: decision(category, "rules", proposal ? "preview" : "allowed"),
    text,
    source,
    proposal,
    request: { category, input, state },
  });
  if (category === "safety")
    return done(
      state === "paused"
        ? report.serious.length
          ? "A mandatory report threshold paused planning."
          : safety.reasons.join(" ") ||
            "A confirmed report and a complete eligible week are required."
        : state === "limited"
          ? "Meals passed the ingredient checks. Movement awaits professional review."
          : !report.complete
            ? "Only available planner results were checked. Unreported tests are unknown."
            : "Report and ingredient checks passed. Verify recipes and cross-contact separately.",
      "Clinical policy and ingredient checks",
    );
  if (category === "referral") {
    const flags =
      confirmed && report.ready ? [...report.serious, ...report.flagged] : [];
    return done(
      "Discuss your report with " +
        ([
          ...new Set(
            flags.map((i) =>
              i === 3 && report.byName.LDL === "Low"
                ? "General physician"
                : labs[i][5],
            ),
          ),
        ].join(" or ") || "a general physician") +
        ". This is not a diagnosis.",
      "Clinician guide",
    );
  }
  const meals = plan.flatMap((d) => d.meals),
    items = new Set(meals.flatMap((m) => m.items));
  const { food, slot, day, nutrient } = input;
  const selected = plan[day];
  const warning =
    " Check labels, preparation and cross-contact. No allergen-free guarantee.";
  const pricing =
    "Planner estimates · mandi rates where available and catalogue estimates";
  if (category === "meal") {
    const list = selected.meals.filter((m) => slot === "Day" || m.key === slot);
    return list.length
      ? done(
          list.map((m) => m.key + " · " + m.name + " — " + m.why).join("\n"),
          list.some((m) => m.recipe)
            ? "Planner and Foodoscope"
            : "Planner meal rules",
        )
      : refuse("conflict");
  }
  if (category === "movement" || category === "weather") {
    const w = selected.weather;
    const reason = w.chilly
      ? "Cold-weather rule"
      : w.inside
        ? w.aqi == null || w.temp == null
          ? "Incomplete weather data"
          : w.aqi > 100
            ? "Air quality rule"
            : "Weather conditions · " + w.condition
        : "Regular schedule and profile rules";
    if (category === "movement")
      return done(
        selected.routine[0] + " · " + selected.routine[2] + " · " + reason,
        "Movement rules",
      );
    const changes = [
      ...(c.diff?.changes ?? []),
      ...(state === "active" ? (c.diff?.movement ?? []) : []),
    ].filter((x) => x.day === day);
    return done(
      reason +
        ". " +
        (changes.length
          ? "Latest plan changes · " +
            changes
              .map((x) => x.slot + " → " + x.to + " (" + x.contextChange + ")")
              .join(", ")
          : "No recorded changes for this day."),
      (c.source || "Selected forecast") + " · plan comparison",
    );
  }
  if (category === "nutrients")
    return done(
      evidence(items, options.nutrition, nutrient),
      "USDA FoodData Central · loaded records only",
    );
  if (category === "eligibility") {
    if (!eligible([food], safety)) return refuse("conflict");
    return done(
      food + " passes the recorded ingredient filters." + warning,
      "Diet and ingredient rules",
    );
  }
  const cart = shoppingCart(plan, c.quantities),
    total = cart.reduce((sum, x) => sum + x.cost, 0);
  if (category === "shopping")
    return done(
      "Shopping estimate ₹" +
        total +
        " · " +
        cart.length +
        " ingredients\n" +
        cart
          .slice(0, 8)
          .map((x) => x.name + " " + x.grams + " g")
          .join(", ") +
        (cart.length > 8 ? " … See the week for the full list." : ""),
      pricing,
    );
  const cost = weekCost(plan),
    budget = amount || options.budget;
  let patch, description;
  if (category === "budget") {
    description = "Full week ≈ ₹" + cost + ". Shopping list ≈ ₹" + total + ". ";
    if (!budget || cost <= budget)
      return done(
        description + (budget ? "Full portions fit ₹" + budget + "." : ""),
        pricing,
      );
    patch = { budget };
    description += "Over ₹" + budget + " by ₹" + (cost - budget) + ". ";
  } else {
    if (!items.has(food))
      return category === "swap"
        ? done(
            food +
              " is absent from the listed ingredients. " +
              plan[0].meals.map((m) => m.name).join(", ") +
              warning,
          )
        : refuse("conflict");
    if (!eligible([food], safety) || options.exclude.length >= 10)
      return refuse("conflict");
    patch = { exclude: [...options.exclude, food] };
    description = "Exclude " + food + " across the week. ";
  }
  const next = { ...options, ...patch };
  const preview = applyRecipes(
    buildPlan(profile, values, c.days, c.swaps, next),
    c.picks ?? {},
    profile.diet,
    next,
    report,
    profile.health,
  );
  if (
    !checked(
      preview,
      evaluateHealth(profile.health, profile.diet, next.exclude),
    ) ||
    (food && preview.some((d) => d.meals.some((m) => m.items.includes(food))))
  )
    return refuse("conflict");
  const price = weekCost(preview);
  if (category !== "swap" && price >= cost)
    return done(
      (category === "budget" ? description : "") +
        "No lower-cost eligible change found.",
      pricing,
    );
  const changes = diffPlans(plan, preview).changes;
  const replacements = food
    ? [
        ...new Set(
          preview.flatMap((d, i) =>
            d.meals.flatMap((m, j) => {
              const old = plan[i].meals[j].items;
              return old.includes(food)
                ? m.items.filter((x) => !old.includes(x))
                : [];
            }),
          ),
        ),
      ]
    : [];
  if (replacements.length)
    description +=
      "New ingredients in affected meals include " +
      replacements.slice(0, 4).join(", ") +
      ". ";
  const text =
    description +
    "Preview · ₹" +
    cost +
    " → ₹" +
    price +
    " for full portions. " +
    (budget && price > budget ? "Still above ₹" + budget + ". " : "") +
    changes.length +
    " meals change. " +
    changes
      .slice(0, 3)
      .map((x) => x.from + " → " + x.to)
      .join(", ") +
    warning;
  return done(text, pricing, { patch, plan });
}
export function confirmedPatch(c, turn, confirmed) {
  if (confirmed !== true || !turn?.proposal || turn.proposal.plan !== c.plan)
    return null;
  const fresh = answer(c, turn.question, turn.previous);
  return fresh.proposal &&
    fresh.text === turn.text &&
    JSON.stringify(fresh.proposal.patch) === JSON.stringify(turn.proposal.patch)
    ? fresh.proposal.patch
    : null;
}

// Network adapter accepts only a validated envelope. Never return transport
// fields as answer text, even when the server reports a successful tool call.
export async function respond(
  c,
  question,
  previous,
  { offline = false, consent = false, send } = {},
) {
  const local = answer(c, question, previous);
  const row = local.row;
  if (offline) return { ...local, row: { ...row, mode: "offline" } };
  if (consent !== true || !send) return local;
  const request = {
    ...(local.request ?? {
      category: row.category,
      input: {},
      state: "paused",
    }),
    consent: true,
  };
  try {
    const { call, saved, ...entry } = await send(request, row.tool);
    if (
      !validRow(entry) ||
      entry.category !== row.category ||
      entry.decision !== row.decision ||
      entry.policyVersion !== row.policyVersion ||
      typeof saved !== "boolean"
    )
      throw Error();
    if (!local.request) {
      if (
        call !== undefined ||
        entry.mode !== "rules" ||
        entry.reason !== row.reason
      )
        throw Error();
      return { ...local, row: entry, saved };
    }
    if (
      entry.mode === "unavailable" &&
      call === undefined &&
      ["limited", "invalid", "unavailable"].includes(entry.reason)
    )
      return { ...local, row: entry, saved };
    if (
      entry.mode !== "bedrock" ||
      !validCall(local.request, call) ||
      !["allowed", "preview"].includes(entry.reason)
    )
      throw Error();
    const fresh = answer(c, question, previous);
    if (
      !fresh.request ||
      !validCall(fresh.request, call) ||
      fresh.text !== local.text
    )
      throw Error();
    return { ...fresh, row: entry, saved };
  } catch {
    return local.request
      ? {
          ...local,
          row: { ...row, mode: "unavailable", reason: "unavailable" },
        }
      : local;
  }
}
