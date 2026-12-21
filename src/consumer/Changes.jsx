import { useState } from "react";
const delta = (x, unit) =>
  Number.isFinite(x)
    ? (x > 0 ? "+" : "") + Number(x.toFixed(2)) + " " + unit
    : "unavailable";
export function Changes({ plan, undo, disabled }) {
  const rows = plan.changes;
  if (!rows) return null;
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
        {rows.map((x) => (
          <p key={x.index}>
            <b>
              {plan.meals[x.index].date} · {plan.meals[x.index].slot}
            </b>
            <br />
            {x.from}
            {x.from !== x.to && " → " + x.to}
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
