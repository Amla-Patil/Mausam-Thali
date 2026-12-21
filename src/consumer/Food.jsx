import { useState } from "react";
import { perServing } from "../recipePlan";

const errors = {
  REVIEW: "This recipe is unavailable under your current restrictions.",
  LIMIT: "Request limit reached. Please wait a minute.",
  NO_MATCH: "No verified record available.",
  STALE: "Reload your saved week and preview the recipe again.",
  CONSENT: "Check your saved-week permissions.",
};
const message = (e) =>
  errors[e.code] ||
  "Provider unavailable. Check your saved week before retrying.";
function Values({ values }) {
  return (
    <p>
      {Object.entries(values)
        .map(
          ([k, v]) =>
            k +
            " " +
            (v
              ? Number(v.amount.toPrecision(4)) + " " + v.unit
              : "unavailable"),
        )
        .join(" · ")}
    </p>
  );
}

export function Nutrients({ food, read, record, remember }) {
  const [result, set] = useState(null),
    [busy, wait] = useState(false),
    [error, tell] = useState("");
  const hit = record || result;
  async function lookup() {
    wait(true);
    tell("");
    try {
      const { record } = await read({ action: "nutrition", food });
      if (
        record?.food !== food ||
        record?.source !== "USDA FoodData Central" ||
        record.basis !== "100 g" ||
        !record.nutrients
      )
        throw Error();
      set(record);
      remember?.(record);
    } catch (e) {
      tell(message(e));
    } finally {
      wait(false);
    }
  }
  return hit ? (
    <details>
      <summary>{food} · USDA per 100 g</summary>
      <a
        target="_blank"
        rel="noreferrer"
        href={
          "https://fdc.nal.usda.gov/food-details/" + hit.fdcId + "/nutrients"
        }
      >
        {hit.description} · FDC {hit.fdcId}
      </a>
      <Values values={hit.nutrients} />
    </details>
  ) : (
    <>
      <button type="button" disabled={busy} onClick={lookup}>
        {busy ? "Checking…" : "USDA nutrition · " + food}
      </button>
      {error && <p role="status">{error}</p>}
    </>
  );
}

export function RecipeBrowser({ read, swap, locked, saved, disabled }) {
  const [list, setList] = useState(null),
    [detail, show] = useState(null),
    [busy, wait] = useState(false),
    [error, tell] = useState(""),
    [records, record] = useState({});
  const recipe = detail?.recipe;
  const totals = recipe && perServing(recipe, records);
  async function load(work) {
    wait(true);
    tell("");
    try {
      await work();
    } catch (e) {
      tell(message(e));
    } finally {
      wait(false);
    }
  }
  function page(n) {
    load(async () => {
      const result = await read({ action: "recipes", page: n });
      if (result?.source !== "Foodoscope" || !Array.isArray(result.items))
        throw Error();
      setList(result);
      show(null);
    });
  }
  return (
    <details>
      <summary>Foodoscope recipes</summary>
      <fieldset disabled={busy || disabled}>
        {!list ? (
          <button type="button" onClick={() => page(1)}>
            Browse recipes
          </button>
        ) : (
          <>
            <label>
              Preview a recipe
              <select
                value={recipe?.id || ""}
                onChange={(e) => {
                  const id = e.target.value;
                  show(null);
                  if (id)
                    load(async () => {
                      const result = await read({ action: "recipe", id });
                      if (
                        result.recipe?.id !== id ||
                        result.recipe.source !== "Foodoscope"
                      )
                        throw Error();
                      show(result);
                    });
                }}
              >
                <option value="">Choose a recipe</option>
                {list.items.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.title}
                  </option>
                ))}
              </select>
            </label>
            {!list.items.length && <p>No matching titles on this page.</p>}
            {list.page > 1 && (
              <button type="button" onClick={() => page(list.page - 1)}>
                Previous page
              </button>
            )}
            {list.more && (
              <button type="button" onClick={() => page(list.page + 1)}>
                Next page
              </button>
            )}
          </>
        )}
        {recipe && (
          <>
            <h3>{recipe.title}</h3>
            <p>
              Foodoscope · {recipe.servings ?? "Unknown"} servings · Prep{" "}
              {recipe.prep || "unavailable"} · Cook{" "}
              {recipe.cook || "unavailable"}
            </p>
            <ul>
              {recipe.ingredients.map((x, i) => (
                <li key={i}>
                  {x.raw || "Quantity unknown"} {x.unit} {x.name} {x.state}
                </li>
              ))}
            </ul>
            <ol>
              {recipe.steps.map((step, i) => (
                <li key={i}>{step}</li>
              ))}
            </ol>
            {recipe.reported.length > 0 && (
              <p>
                Foodoscope · {recipe.basis || "basis unverified"} ·{" "}
                {recipe.reported.map((x) => x.key + " " + x.value).join(" · ")}
              </p>
            )}
            {[...new Set(recipe.ingredients.map((x) => x.food))].map((food) => (
              <Nutrients
                key={food}
                food={food}
                read={read}
                record={records[food]}
                remember={(r) => record((old) => ({ ...old, [food]: r }))}
              />
            ))}
            {totals && (
              <>
                <strong>USDA per serving before cooking</strong>
                <Values values={totals} />
              </>
            )}
            {detail.reason ? (
              <p>Preview only · {detail.reason}</p>
            ) : !saved ? (
              <p>Save your week to swap recipes.</p>
            ) : locked ? (
              <p>Unpin the meal before swapping.</p>
            ) : (
              <button
                type="button"
                onClick={() => load(() => swap(recipe.id, detail.version))}
              >
                Swap in this recipe and save
              </button>
            )}
          </>
        )}
      </fieldset>
      {busy && <p role="status">Checking recipe…</p>}
      {error && <p role="alert">{error}</p>}
    </details>
  );
}
