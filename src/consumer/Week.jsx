import { Changes, Alternative } from "./Changes";
import { Nutrients, RecipeBrowser } from "./Food";
import { useState } from "react";
const price = (v) => (Number.isFinite(v) ? "₹" + v.toFixed(2) : "Unavailable");
function Totals({ row }) {
  return (
    <div className="summary">
      <b>{price(row.cost)}</b>
      <span>{row.nutrition.Calories?.toFixed(0) ?? "—"} kcal</span>
      {["Protein", "Fat", "Carbohydrates", "Fibre"].map((k) => (
        <span key={k}>
          {k} {row.nutrition[k]?.toFixed(1) ?? "—"} g
        </span>
      ))}
    </div>
  );
}
export default function Week({
  workspace,
  locks,
  setLocks,
  saved,
  exclude,
  api,
  swap,
  disabled,
  revise,
}) {
  const [day, select] = useState(0);
  const { plan, createdAt, profile } = workspace;
  const read = (data) => api("/consumer", "POST", { ...data, profile });
  return (
    <section className="panel">
      <div className="eyebrow">
        {saved ? "Saved" : "Unsaved"} ·{" "}
        {new Date(createdAt).toLocaleString("en-IN", {
          timeZone: "Asia/Kolkata",
        })}{" "}
        IST
      </div>
      <h2>{plan.city} · Your week</h2>
      <p>
        Totals for {plan.servings} servings. A dash or unavailable total means
        at least one price or USDA nutrient is missing. Wholesale quotes may
        differ from retail prices.
      </p>
      <p>
        {plan.source || "Saved week"} · {plan.season} · {profile.diet} ·{" "}
        {profile.goal} · cooking target {profile.minutes} min
      </p>
      {plan.observedProduce?.length > 0 && (
        <p>
          Recent local market observations · {plan.observedProduce.join(", ")}
        </p>
      )}
      <Changes
        plan={plan}
        disabled={disabled}
        undo={saved && workspace.canUndo ? () => revise("undo") : null}
      />
      <Totals row={plan} />
      {profile.budget > 0 && (
        <p>
          Weekly target ₹{profile.budget} ·{" "}
          {plan.cost === null
            ? "Cannot verify budget"
            : plan.cost > profile.budget
              ? "Over target"
              : "Within target"}
        </p>
      )}
      <div className="days">
        {plan.days.map((row, i) => (
          <button
            key={row.date}
            aria-pressed={day === i}
            onClick={() => select(i)}
          >
            {new Date(row.date + "T12:00:00+05:30").toLocaleDateString(
              "en-IN",
              { weekday: "short", day: "numeric", timeZone: "Asia/Kolkata" },
            )}
          </button>
        ))}
      </div>
      <Totals row={plan.days[day]} />
      {plan.meals.slice(day * 4, day * 4 + 4).map((m, j) => {
        const i = day * 4 + j;
        return (
          <article key={i}>
            <div className="eyebrow">
              {m.slot} ·{" "}
              {m.recipe
                ? "Prep " +
                  (m.recipe.prep || "unavailable") +
                  " · Cook " +
                  (m.recipe.cook || "unavailable")
                : "about " + m.minutes + " min"}{" "}
              {m.minutes > profile.minutes ? " · over target" : ""}
            </div>
            <h3>{m.name}</h3>
            {m.changedFrom && <p>Replaces {m.changedFrom}</p>}
            <p>{m.why}</p>
            <Totals row={m} />
            <details>
              <summary>Preparation and substitutions</summary>
              <p>
                Amounts per person, before cooking. Times are estimates. Cook
                thoroughly.
              </p>
              {Object.entries(m.portions).map(([food, g]) => (
                <p key={food}>
                  {food} · {g} g{" "}
                  <button disabled={disabled} onClick={() => exclude(food)}>
                    Avoid {food} next time
                  </button>
                </p>
              ))}
              <ol>
                {m.instructions.map((step) => (
                  <li key={step}>{step}</li>
                ))}
              </ol>
            </details>
            {saved && !locks.includes(i) && (
              <Alternative
                replace={(intent) => revise("replace", i, intent)}
                disabled={disabled}
              />
            )}
            <RecipeBrowser
              key={createdAt + "-" + i}
              read={read}
              swap={(id, version) => swap(i, id, version)}
              disabled={disabled}
              saved={saved}
              locked={locks.includes(i)}
            />
            {saved && (
              <button
                disabled={disabled}
                aria-pressed={locks.includes(i)}
                onClick={() =>
                  setLocks(
                    locks.includes(i)
                      ? locks.filter((n) => n !== i)
                      : [...locks, i],
                  )
                }
              >
                {locks.includes(i) ? "Pinned" : "Keep on regeneration"}
              </button>
            )}
          </article>
        );
      })}
      <h2>Shopping list</h2>
      <p>Raw ingredient weights · {price(plan.cost)}</p>
      {plan.shopping.map((x) => (
        <article key={x.food}>
          <strong>
            {x.food} · {x.grams} g
          </strong>
          <p>
            {x.quote
              ? x.quote.source +
                " · " +
                plan.city +
                " · ₹" +
                x.quote.rate +
                "/kg · " +
                x.quote.date +
                (x.quote.names
                  ? " · " +
                    x.quote.commodities.join(", ") +
                    " · " +
                    x.quote.names.join(", ")
                  : "")
              : "Price unavailable"}
          </p>
          <Totals row={x} />
          <Nutrients food={x.food} read={read} />
          {x.fdcId ? (
            <a
              href={
                "https://fdc.nal.usda.gov/food-details/" +
                x.fdcId +
                "/nutrients"
              }
              target="_blank"
              rel="noreferrer"
            >
              USDA FoodData Central
            </a>
          ) : (
            <small>Nutrition unavailable</small>
          )}
        </article>
      ))}
    </section>
  );
}
