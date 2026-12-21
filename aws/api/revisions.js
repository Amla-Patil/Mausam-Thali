import { eligible, recipeConflict } from "./core/healthSafety.js";
import { dateAt } from "./provider.mjs";
import { checkProfile, requireInput } from "./kitchen.js";

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const delta = (a, b) =>
  Number.isFinite(a) && Number.isFinite(b) ? b - a : null;
const safeHistory = (a, b) =>
  ["health", "reports", "diet", "city", "servings"].every((k) =>
    same(a[k], b[k]),
  );
export function visible(w) {
  if (!w) return null;
  const { prior, ...current } = w;
  return { ...current, canUndo: !!prior };
}

export function revise(workspace, old, trigger) {
  const { plan, profile } = workspace;
  const saved = { ...workspace };
  if (!old || old.plan.days[0].date !== plan.days[0].date) return saved;
  const previous = old.plan;
  plan.changes = [];
  for (const [i, m] of plan.meals.entries()) {
    const before = previous.meals[i];
    const changed = m.name !== before.name;
    if (
      !changed &&
      same(m.nutrition, before.nutrition) &&
      before.cost === m.cost &&
      !m.locked
    )
      continue;
    plan.changes.push({
      index: i,
      from: before.name,
      to: m.name,
      locked: !!m.locked,
      reason: m.locked
        ? "Kept at your request"
        : m.trigger || trigger || "Updated quantities or data coverage",
      cost: delta(before.cost, m.cost),
      calories: delta(before.nutrition.Calories, m.nutrition.Calories),
      protein: delta(before.nutrition.Protein, m.nutrition.Protein),
    });
  }
  // Never retain a previous medical profile, nor allow undo across new safety constraints.
  if (safeHistory(profile, old.profile)) {
    const { changes, ...snapshot } = previous;
    saved.prior = {
      plan: snapshot,
      profile: old.profile,
      createdAt: old.createdAt,
    };
    if (Buffer.byteLength(JSON.stringify(saved)) > 350000) delete saved.prior;
  }
  return saved;
}
export async function persist(user, next, previous) {
  requireInput(Buffer.byteLength(JSON.stringify(next)) < 350000);
  await user.write(
    "workspace",
    next,
    "history",
    undefined,
    previous?.createdAt ?? null,
  );
}
export async function undo(user, body, now) {
  const current = await user.read("workspace");
  const prior = current?.prior;
  requireInput(
    prior &&
      body.createdAt === current.createdAt &&
      prior.plan.days[0].date === dateAt(now) &&
      safeHistory(current.profile, prior.profile),
    "STALE",
  );
  const { safety } = checkProfile(prior.profile);
  requireInput(
    prior.plan.meals.every(
      (m) =>
        eligible(Object.keys(m.portions), safety) &&
        (!m.recipe || !recipeConflict(m.recipe, safety)),
    ),
    "REVIEW",
  );
  const next = { ...prior, createdAt: new Date(now).toISOString() };
  await persist(user, next, current);
  return visible(next);
}

// Compare the saved observed conditions with the current seven-day feed.
// Deliberate full regeneration is separate from updating just affected slots.
export function adapt(ctx, previous, meals, locks, mode, index) {
  const { p, days, rates, safety } = ctx;
  if (!previous) return meals;
  const prior = previous.plan,
    profile = previous.profile;
  const oldQuotes = Object.fromEntries(
    prior.shopping.map((x) => [x.food, x.quote?.rate]),
  );
  return meals.map((candidate, i) => {
    const old = prior.meals[i];
    if (old.date !== candidate.date) return candidate;
    const ids = Object.keys(old.portions);
    const blocked =
      !eligible(ids, safety) ||
      (old.recipe && recipeConflict(old.recipe, safety));
    if (blocked)
      return {
        ...candidate,
        locked: false,
        released: locks.includes(i),
        trigger: "New dietary restriction",
      };
    if (candidate.locked) return candidate;
    if (mode === "replace" && i !== index)
      return { ...old, locked: false, changedFrom: null };
    if (mode === "replace")
      return { ...candidate, trigger: "Requested substitution" };
    if (mode !== "adapt")
      return { ...candidate, trigger: "Requested new week" };
    const day = Math.floor(i / 4),
      a = prior.conditions?.[day],
      b = days[day];
    const slot = i % 4;
    const priceChanged = ids.some((n) => oldQuotes[n] !== rates[n]?.rate);
    const changedWeather =
      !a ||
      a.rain !== b.rain ||
      Math.abs(a.temperatures[slot] - b.temperatures[slot]) >= 4 ||
      a.air?.[slot] !== b.air[slot];
    const reason =
      profile.city !== p.city
        ? "Location changed"
        : old.recipe && (!safeHistory(profile, p) || p.budget)
          ? "Recheck recipe constraints"
          : p.minutes < old.minutes
            ? "Cooking time target"
            : profile.goal !== p.goal
              ? "Priority changed"
              : priceChanged
                ? "Price or coverage changed"
                : profile.budget !== p.budget &&
                    p.budget > 0 &&
                    (old.cost == null || old.cost > p.budget / 28)
                  ? "Budget target changed"
                  : changedWeather
                    ? "Forecast or air quality changed"
                    : null;
    if (!reason)
      return { ...old, locked: false, changedFrom: null, trigger: null };
    return { ...candidate, trigger: reason };
  });
}
