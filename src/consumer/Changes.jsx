import { useState } from "react";
const delta = (x, unit) =>
  Number.isFinite(x)
    ? (x > 0 ? "+" : "") + Number(x.toFixed(2)) + " " + unit
    : "unavailable";
export function Changes({ plan, undo, disabled }) {
  const rows = plan.changes;
  const [filter, setFilter] = useState("All");
  if (!rows) return null;
  const category = (x) =>
    x.locked ? "Pinned" : x.from !== x.to ? "Replaced" : "Updated";
  const groups = [...new Set(rows.map(category))];
  const active = groups.includes(filter) ? filter : "All";
  const visible =
    active === "All" ? rows : rows.filter((x) => category(x) === active);
  return (
    <section aria-label="Revision summary">
      {plan.meals.some((x) => x.released) && (
        <p role="alert">
          A pinned meal was removed because your restrictions changed. Review
          the replacements before cooking.
        </p>
      )}
      <details open={rows.length > 0}>
        <summary>{rows.length} changes and pinned meals</summary>
        <p>
          Differences for the household since the last saved week. Missing
          values are unavailable.
        </p>
        {groups.length > 1 && (
          <label>
            Show revisions
            <select
              value={active}
              onChange={(event) => setFilter(event.target.value)}
            >
              <option value="All">All ({rows.length})</option>
              {groups.map((group) => (
                <option key={group} value={group}>
                  {group} ({rows.filter((x) => category(x) === group).length})
                </option>
              ))}
            </select>
          </label>
        )}
        {visible.map((x) => (
          <p key={x.index}>
            <b>
              {plan.meals[x.index].date} · {plan.meals[x.index].slot}
            </b>
            <br />
            {x.from !== x.to ? (
              <span className="mealComparison">
                <span>
                  Previous meal
                  <br />
                  {x.from}
                </span>
                <span>
                  Replacement
                  <br />
                  {x.to}
                </span>
              </span>
            ) : (
              x.to
            )}
            <br />
            {x.reason} · {delta(x.cost, "₹")} · {delta(x.calories, "kcal")} ·
            Protein {delta(x.protein, "g")}
          </p>
        ))}
      </details>
      {undo && (
        <button disabled={disabled} onClick={undo}>
          Undo last revision
        </button>
      )}
    </section>
  );
}
export function Alternative({ replace, disabled }) {
  const [intent, set] = useState("Regional alternative");
  return (
    <details>
      <summary>Ask Nova for a different meal</summary>
      <label>
        What matters for this swap?
        <select value={intent} onChange={(e) => set(e.target.value)}>
          {[
            "Regional alternative",
            "Lower ingredient cost",
            "Quicker preparation",
          ].map((item) => (
            <option key={item}>{item}</option>
          ))}
        </select>
      </label>
      <small>
        Changes only this meal and saves the updated week. Check the cost and
        nutrition comparison after saving.
      </small>
      <button disabled={disabled} onClick={() => replace(intent)}>
        Replace this meal
      </button>
    </details>
  );
}
