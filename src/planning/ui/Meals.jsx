import { activeMinutes } from "../prep.js";
import { useState } from "react";
import { foods } from "../../data.js";
import { allowedFestivals, festivalMenus } from "../festivals.js";
import { lockKey } from "../replan.js";
import { requestSubstitute } from "./api.js";

const names = Object.keys(foods);
export const parsePantry = (text) =>
  text
    .split(",")
    .map((x) => x.trim().toLowerCase())
    .flatMap((x) => names.filter((n) => n.toLowerCase() === x));

function Substitute({ settings, city, restricted, plan }) {
  const used = [
    ...new Set(plan.flatMap((d) => d.meals.flatMap((m) => m.items))),
  ];
  const [food, setFood] = useState("");
  const [pantry, setPantry] = useState("");
  const [answer, setAnswer] = useState(null);
  const [busy, setBusy] = useState(false);
  const chosen = used.includes(food) ? food : used[0];
  async function ask(event) {
    event.preventDefault();
    setBusy(true);
    try {
      setAnswer({
        food: chosen,
        ...(await requestSubstitute({
          food: chosen,
          pantry: parsePantry(pantry),
          profile: settings,
          exclude: settings.exclude,
          restricted,
          city,
        })),
      });
    } finally {
      setBusy(false);
    }
  }
  return (
    <form className="card stack" onSubmit={ask}>
      <h3>Swap an ingredient</h3>
      <label>
        Replace
        <select value={chosen} onChange={(e) => setFood(e.target.value)}>
          {used.map((n) => (
            <option key={n}>{n}</option>
          ))}
        </select>
      </label>
      <label>
        In my pantry
        <input
          value={pantry}
          maxLength={400}
          placeholder="Carrot, Methi"
          onChange={(e) => setPantry(e.target.value)}
        />
      </label>
      <button className="primary" disabled={busy || !chosen}>
        {busy ? "Looking…" : "Substitute"}
      </button>
      <div aria-live="polite" className="stack">
        {answer && (
          <>
            <strong>
              {answer.substitute
                ? answer.food + " → " + answer.substitute
                : "No substitute"}
            </strong>
            <span className="chip">
              {answer.source === "nova-2-lite" ? "Nova 2 Lite" : "Rules"}
            </span>
            <p>{answer.reason}</p>
            {answer.recipe && (
              <ol>
                {answer.recipe.steps.map((s) => (
                  <li key={s}>{s}</li>
                ))}
              </ol>
            )}
          </>
        )}
      </div>
    </form>
  );
}

export default function Meals({
  result,
  settings,
  update,
  city,
  restricted,
  day,
  setDay,
  date,
  locks,
  toggleLock,
  released,
  notice,
  canUndo,
  undoHint,
  onUndo,
  leftovers,
  setLeftovers,
}) {
  const { plan, diff, festival, optimization, seasonal, fetchedAt } = result;
  const locked = plan.reduce(
    (n, d, i) =>
      n +
      d.meals.filter(
        (m) => lockKey(result.inputs?.days[i].date, m.key) in locks,
      ).length,
    0,
  );
  return (
    <div className="stack">
      <section className="card stack">
        <div className="pfields">
          <label>
            Festival Mode
            <select
              name="festival"
              value={settings.festival}
              onChange={(e) => update({ festival: e.target.value })}
            >
              <option value="">Off</option>
              {allowedFestivals(city).map((id) => (
                <option key={id} value={id}>
                  {festivalMenus[id].label}
                </option>
              ))}
            </select>
          </label>
          <label>
            Weekly household budget (₹)
            <input
              name="budget"
              type="number"
              min="0"
              max="100000"
              value={settings.budget || ""}
              placeholder="No limit"
              onChange={(e) =>
                update({ budget: Math.max(0, Number(e.target.value) || 0) })
              }
            />
          </label>
        </div>
        {festival && (
          <p role="status">
            {festival.applied
              ? "Today’s snack: " + festival.name
              : festival.reason}
          </p>
        )}
        {festival?.recipe && (
          <details>
            <summary>Recipe · {festival.recipe.prepMinutes} min</summary>
            <ol>
              {festival.recipe.steps.map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ol>
            <small>{festival.recipe.nutritionNote}</small>
          </details>
        )}
        {settings.activeMinutes > 0 && (
          <small>
            Hands-on estimates assume pre-cooked grains and pulses. Allow extra
            time for soaking and safe cooking. Meals over target are marked.
          </small>
        )}
        {optimization && settings.budget > 0 && (
          <p role="status">
            ₹{optimization.afterCost} per person this week, was ₹
            {optimization.beforeCost}.{" "}
            {optimization.withinBudget ? "Within budget." : "Over budget."}{" "}
            Variety score {optimization.varietyScore}/100.
          </p>
        )}
        <small>
          Planned: {result.via}
          {seasonal &&
            " · seasonal foods from " +
              (seasonal.source === "nova-2-lite" ? "Nova 2 Lite" : "rules")}
        </small>
      </section>

      {(notice || canUndo || undoHint) && (
        <section className="card stack">
          <p role="status">{notice}</p>
          {canUndo && (
            <button type="button" onClick={onUndo}>
              Undo last change
            </button>
          )}
          {undoHint && <small>{undoHint}</small>}
        </section>
      )}

      {diff?.changed && (
        <section className="card stack" aria-labelledby="pdiff">
          <h3 id="pdiff">What changed and why</h3>
          <p>{diff.summary}</p>
          <small>
            {fetchedAt
              ? "Forecast fetched " +
                new Date(fetchedAt).toLocaleString("en-IN", {
                  timeZone: "Asia/Kolkata",
                  dateStyle: "medium",
                  timeStyle: "short",
                }) +
                " IST. "
              : "Sample weather. "}
            Checked: diet and exclusions on all 28 meals; {locked} locked meals
            kept
            {optimization && settings.budget
              ? optimization.withinBudget
                ? "; within budget"
                : "; over budget"
              : ""}
            .
          </small>
          <ul>
            {diff.changes.slice(0, 12).map((c, i) => (
              <li key={i}>
                Day {c.day + 1}: {String(c.from)} → {String(c.to)}
                <br />
                <small>{c.why}</small>
              </li>
            ))}
          </ul>
          {diff.changes.length > 12 && (
            <small>And {diff.changes.length - 12} more.</small>
          )}
        </section>
      )}

      <section className="card stack">
        <div className="row">
          <h3>Week planner</h3>
          <label className="pinline">
            Day
            <select value={day} onChange={(e) => setDay(+e.target.value)}>
              {plan.map((_, i) => (
                <option key={i} value={i}>
                  {i === 0 ? "Today" : "Day " + (i + 1)}
                </option>
              ))}
            </select>
          </label>
        </div>
        {released.length > 0 && (
          <ul role="status">
            {released.map((r) => (
              <li key={r.key}>
                Unlocked {r.name}: {r.reason}.
              </li>
            ))}
          </ul>
        )}
        <small>
          Count only safely stored portions of the same dish with matching
          ingredients. Updating leftovers recalculates shopping and clears
          manual purchases.
        </small>
        {plan[day].meals.map((m) => (
          <article key={m.key} className="pmeal">
            <strong>
              {m.key} · {m.name}
            </strong>
            <span>₹{m.cost} / person</span>
            <small>{m.items.join(", ")}</small>
            <small>{m.why}</small>
            <small>
              About {activeMinutes(m)} min active prep{" "}
              {settings.activeMinutes > 0 &&
                activeMinutes(m) > settings.activeMinutes &&
                " · Over target"}
            </small>
            <label>
              Leftover portions
              <select
                aria-label={m.key + " leftover portions"}
                value={leftovers[day + "-" + m.key] || 0}
                onChange={(e) =>
                  setLeftovers(day + "-" + m.key, Number(e.target.value))
                }
              >
                {Array.from({ length: settings.household + 1 }, (_, i) => (
                  <option key={i}>{i}</option>
                ))}
              </select>
            </label>
            <button
              type="button"
              aria-pressed={lockKey(date, m.key) in locks}
              aria-label={"Lock " + m.key + ": " + m.name}
              onClick={() => toggleLock(m)}
            >
              {lockKey(date, m.key) in locks ? "Locked" : "Lock meal"}
            </button>
          </article>
        ))}
      </section>
      <Substitute
        key={JSON.stringify([
          plan[day].meals,
          settings.exclude,
          settings.diet,
          city,
        ])}
        settings={settings}
        city={city}
        restricted={restricted}
        plan={plan}
      />
    </div>
  );
}
