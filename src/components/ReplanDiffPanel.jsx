import { useMemo, useState } from "react";
import { triggerLabel } from "./mealMeta.js";

// Normalizes diff shapes from both src/adapt.js (diffPlans) and src/planning/replan.js (replan).
function normalizeDiff(diff) {
  if (!diff) return null;
  if (Array.isArray(diff.triggers)) {
    const items = diff.changes.map((c) => ({
      key: `${c.kind}-${c.day}-${c.slot}`,
      kind: c.kind || "meal",
      day: c.day,
      slot: c.slot,
      from: c.from,
      to: c.to,
      why: c.why || c.contextChange || "Updated for current conditions.",
      trigger: c.trigger || "plan",
      costFrom: Number.isFinite(c.costFrom) ? c.costFrom : null,
      costTo: Number.isFinite(c.costTo) ? c.costTo : null,
    }));
    const mealChanges = items.filter((x) => x.kind === "meal").length;
    return {
      items,
      changedCount: mealChanges,
      movementCount: items.filter((x) => x.kind === "movement").length,
      costOnlyCount: items.filter((x) => x.kind === "cost").length,
      unchanged: Math.max(0, 28 - mealChanges),
      delta: Number.isFinite(diff.costDelta) ? diff.costDelta : 0,
      summary: diff.summary || "",
      triggers: diff.triggers,
    };
  }
  const movement = (diff.movement || []).map((x) => ({
    key: `move-${x.day}-${x.slot}`,
    kind: "movement",
    day: x.day,
    slot: x.slot,
    from: x.from,
    to: x.to,
    why: x.contextChange || "Adjusted for conditions.",
    trigger: /aqi/i.test(x.contextChange) ? "aqi" : "weather",
    costFrom: null,
    costTo: null,
  }));
  const meals = (diff.changes || []).map((x) => {
    const ctx = x.contextChange || "Meal swap";
    const trigger = /weather/i.test(ctx)
      ? "weather"
      : /cost|budget/i.test(ctx)
        ? "budget"
        : /festival/i.test(ctx)
          ? "festival"
          : /ingredient/i.test(ctx)
            ? "exclusion"
            : "plan";
    return {
      key: `meal-${x.day}-${x.slot}`,
      kind: "meal",
      day: x.day,
      slot: x.slot,
      from: x.from,
      to: x.to,
      why: ctx,
      trigger,
      costFrom: null,
      costTo: null,
    };
  });
  const triggers = [...new Set([...movement, ...meals].map((x) => x.trigger))].map(
    (type) => ({ type, message: triggerLabel(type) + " triggered updates" }),
  );
  return {
    items: [...movement, ...meals],
    changedCount: meals.length,
    movementCount: movement.length,
    costOnlyCount: 0,
    unchanged: Number.isFinite(diff.unchanged)
      ? diff.unchanged
      : Math.max(0, 28 - meals.length),
    delta: Number.isFinite(diff.delta) ? diff.delta : 0,
    summary: "",
    triggers,
  };
}

export default function ReplanDiffPanel({
  diff,
  headingId = "replan-diff",
  title = "What changed and why",
  lockedCount = 0,
  provenance = "Rule-based planner",
  safetyStatus = "Safety checks passed",
  maxShown = 12,
}) {
  const [filter, setFilter] = useState("all");
  const normalized = useMemo(() => normalizeDiff(diff), [diff]);

  const availableTriggers = useMemo(() => {
    if (!normalized) return [];
    return [...new Set(normalized.items.map((x) => x.trigger))];
  }, [normalized]);

  if (!normalized || normalized.items.length === 0) return null;

  const activeFilter =
    filter === "all" || availableTriggers.includes(filter) ? filter : "all";
  const visible =
    activeFilter === "all"
      ? normalized.items
      : normalized.items.filter((x) => x.trigger === activeFilter);

  const deltaLabel =
    normalized.delta > 0
      ? `+₹${normalized.delta}`
      : normalized.delta < 0
        ? `−₹${Math.abs(normalized.delta)}`
        : "₹0";
  const deltaClass =
    normalized.delta > 0 ? "up" : normalized.delta < 0 ? "down" : "";

  const totalSlots = 28;
  const preservedMeals = Math.max(0, normalized.unchanged);
  const lockedShown = Math.min(lockedCount, preservedMeals);
  const unlockedPreserved = Math.max(0, preservedMeals - lockedShown);
  const changedPct = Math.min(100, (normalized.changedCount / totalSlots) * 100);
  const lockedPct = Math.min(100 - changedPct, (lockedShown / totalSlots) * 100);
  const unchangedPct = Math.max(0, 100 - changedPct - lockedPct);

  return (
    <section className="replanPanel" aria-labelledby={headingId}>
      <div className="replanHead">
        <div>
          <h3 id={headingId}>{title}</h3>
          {normalized.summary && <p className="small">{normalized.summary}</p>}
        </div>
        <div className="badgeRow">
          <span className="badge live">{safetyStatus}</span>
          <span className="badge info">{provenance}</span>
        </div>
      </div>

      <div className="kpiStrip">
        <div className="kpiBox">
          <span>Meals changed</span>
          <strong>{normalized.changedCount}</strong>
        </div>
        <div className="kpiBox">
          <span>Unchanged</span>
          <strong>{preservedMeals} / 28</strong>
        </div>
        <div className="kpiBox">
          <span>Locked by you</span>
          <strong>{lockedCount}</strong>
        </div>
        <div className="kpiBox">
          <span>Weekly cost Δ</span>
          <strong className={deltaClass}>{deltaLabel}</strong>
        </div>
      </div>

      <div className="preserveBar" aria-label="Plan stability breakdown">
        <div className="preserveTrack" aria-hidden="true">
          <div
            className="preserveSeg unchanged"
            style={{ width: unchangedPct + "%" }}
          />
          <div
            className="preserveSeg locked"
            style={{ width: lockedPct + "%" }}
          />
          <div
            className="preserveSeg changed"
            style={{ width: changedPct + "%" }}
          />
        </div>
        <div className="preserveLegend">
          <span>
            <i style={{ background: "var(--green)" }} />
            Unchanged ({unlockedPreserved})
          </span>
          <span>
            <i style={{ background: "var(--gold)" }} />
            Locked ({lockedShown})
          </span>
          <span>
            <i style={{ background: "var(--red)" }} />
            Changed ({normalized.changedCount})
          </span>
        </div>
      </div>

      {availableTriggers.length > 1 && (
        <div className="triggerBar" role="group" aria-label="Filter changes by trigger">
          <button
            type="button"
            aria-pressed={activeFilter === "all"}
            onClick={() => setFilter("all")}
          >
            All ({normalized.items.length})
          </button>
          {availableTriggers.map((t) => (
            <button
              key={t}
              type="button"
              aria-pressed={activeFilter === t}
              onClick={() => setFilter(t)}
            >
              {triggerLabel(t)} (
              {normalized.items.filter((x) => x.trigger === t).length})
            </button>
          ))}
        </div>
      )}

      <div className="diffList">
        {visible.slice(0, maxShown).map((item) => {
          const itemDelta =
            item.costFrom !== null && item.costTo !== null
              ? item.costTo - item.costFrom
              : null;
          return (
            <article className="diffCard" key={item.key}>
              <div className="diffCardTop">
                <strong>
                  Day {item.day + 1} · {item.slot}
                </strong>
                <div className="badgeRow">
                  <span
                    className={
                      "badge " +
                      (item.trigger === "aqi"
                        ? "bad"
                        : item.trigger === "price" || item.trigger === "budget"
                          ? "warn"
                          : "diet")
                    }
                  >
                    {triggerLabel(item.trigger)}
                  </span>
                  {itemDelta !== null && (
                    <span
                      className={
                        "diffDelta " +
                        (itemDelta > 0 ? "up" : itemDelta < 0 ? "down" : "same")
                      }
                    >
                      {itemDelta > 0
                        ? `+₹${itemDelta}`
                        : itemDelta < 0
                          ? `−₹${Math.abs(itemDelta)}`
                          : "Same cost"}
                    </span>
                  )}
                </div>
              </div>

              <div className="diffCompare">
                <div className="diffSide from">
                  <span>Before</span>
                  <strong>{String(item.from)}</strong>
                  {item.costFrom !== null && (
                    <small className="tabular">₹{item.costFrom}</small>
                  )}
                </div>
                <div className="diffArrow" aria-hidden="true">
                  →
                </div>
                <div className="diffSide to">
                  <span>After</span>
                  <strong>{String(item.to)}</strong>
                  {item.costTo !== null && (
                    <small className="tabular">₹{item.costTo}</small>
                  )}
                </div>
              </div>

              <div className="diffReason">
                <span>Reason:</span> {item.why}
              </div>
            </article>
          );
        })}
      </div>

      {visible.length > maxShown && (
        <small>And {visible.length - maxShown} more changes in this update.</small>
      )}
    </section>
  );
}
