import { useId, useState } from "react";
import { foods } from "./data";
import { policy, foodFields, evaluateHealth, duplicates } from "./healthSafety";
import "./healthPreferences.css";

const foodNames = [...Object.keys(policy.allergens), ...Object.keys(foods)];
const groups = [
  ["conditions", "Existing medical conditions", policy.conditions],
  ...Object.entries(foodFields).map(([key, label]) => [
    key,
    label,
    [...new Set(foodNames)],
  ]),
  [
    "limitations",
    "Physical injuries and movement limitations",
    [
      "Knee injury",
      "Back injury",
      "Limited mobility",
      "No high-impact exercise",
      "No outdoor activity",
    ],
  ],
  ["lifeStage", "Pregnancy or breastfeeding", ["Pregnant", "Breastfeeding"]],
];
function Picker({ title, choices, values, onChange }) {
  const list = useId();
  const [query, setQuery] = useState("");
  function add() {
    const v = query.trim();
    if (!v) return;
    if (!values.some((x) => x.toLowerCase() === v.toLowerCase()))
      onChange([...values, v]);
    setQuery("");
  }
  return (
    <div className="healthPicker">
      <label>
        {title}
        <input
          list={list}
          value={query}
          maxLength={100}
          disabled={values.length >= 32}
          placeholder="Search or enter your own"
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              add();
            }
          }}

          ref={(node) =>
            node?.setCustomValidity(
              query.trim() ? "Add or clear this entry before saving." : "",
            )
          }
        />
      </label>
      <datalist id={list}>
        {choices.map((v) => (
          <option key={v} value={v} />
        ))}
      </datalist>
      <button
        type="button"
        disabled={!query.trim()}
        aria-label={"Add to " + title}
        onClick={add}
      >
        Add
      </button>
      <div className="healthTags">
        {values.map((v, i) => (
          <button
            type="button"
            key={v}
            aria-label={"Remove " + v + " from " + title}
            onClick={() => onChange(values.filter((_, j) => i !== j))}
          >
            {v} ×
          </button>
        ))}
      </div>
    </div>
  );
}
function Products({ title, values, onChange }) {
  const id = useId();
  return (
    <details>
      <summary>
        {title} ({values.length})
      </summary>
      <p>
        Enter one active ingredient per record as printed on the label. Leave
        unknown fields blank. Add another record for each additional active
        ingredient.
      </p>
      <datalist id={id}>
        {policy.products.map((x) => (
          <option key={x} value={x} />
        ))}
      </datalist>
      {values.map((p, i) => (
        <fieldset key={i}>
          <legend>{p.name || title + " " + (i + 1)}</legend>
          <div className="fields">
            {Object.entries({
              name: "Product name",
              active: "Active ingredient",
              dose: "Dose as entered",
              unit: "Unit",
              frequency: "Frequency",
              timing: "Timing",
            }).map(([key, label]) => (
              <label key={key}>
                {label}
                <input
                  type="text"
                  list={["name", "active"].includes(key) ? id : undefined}
                  maxLength={100}
                  required={key === "name" && !p.active?.trim()}
                  pattern={
                    key === "name" && !p.active?.trim() ? ".*\\S.*" : undefined
                  }
                  value={p[key] ?? ""}
                  onChange={(e) =>
                    onChange(
                      values.map((x, j) =>
                        i === j ? { ...p, [key]: e.target.value } : x,
                      ),
                    )
                  }
                />
              </label>
            ))}
          </div>
          <button
            type="button"
            className="chip"
            onClick={() => onChange(values.filter((_, j) => i !== j))}
          >
            Remove {p.name || "record"} ×
          </button>
        </fieldset>
      ))}
      <button
        type="button"
        disabled={values.length >= 32}
        onClick={() => onChange([...values, {}])}
      >
        Add {title.toLowerCase()}
      </button>
    </details>
  );
}
export function HealthSummary({ health = {}, diet, exclude = [] }) {
  const state = evaluateHealth(
    Object.fromEntries(
      Object.entries(health).filter(
        ([key]) => !policy.productReview.includes(key),
      ),
    ),
    diet,
    exclude,
  );
  const duplicate = duplicates(health);
  const products = policy.productReview.flatMap((k) => health[k] ?? []);
  if (!Object.values(health).some((list) => list.length) && !exclude.length)
    return null;
  return (
    <section className="card stack healthPrefs" aria-label="Health preferences">
      <b>Health preferences · {diet}</b>
      {groups.map(([key, label]) =>
        health[key]?.length ? (
          <small key={key}>
            {label} · {health[key].join(", ")}
          </small>
        ) : null,
      )}
      {exclude.length > 0 && (
        <small>Plan studio exclusions · {exclude.join(", ")}</small>
      )}
      {state.entries.length > 0 && (
        <small>
          Family matches may exclude related foods. Check labels and preparation
          with the cook. Shared surfaces and equipment can introduce allergens
          through cross-contact.
        </small>
      )}
      {!!state.blocked.size && (
        <small>
          Excluded catalogue foods · {[...state.blocked].join(", ")}
        </small>
      )}
      {state.reasons.map((x) => (
        <p role="alert" key={x}>
          {x}
        </p>
      ))}
      {state.holdMovement && (
        <p>
          Movement paused. Review your limitations with a clinician or
          physiotherapist.
        </p>
      )}
      {products.length > 0 && (
        <div className="note" role="status">
          <b>{products.length} medication or supplement records</b>
          {duplicate.length > 0 && (
            <p>
              Possible duplicate active ingredient · {duplicate.join(", ")}.
              Confirm the labels with a pharmacist.
            </p>
          )}
          <p>
            Interactions unknown. No verified interaction checks are available.
            Review all products with a doctor or pharmacist. This planner does
            not adjust doses or dietary goals.
          </p>
        </div>
      )}
      <small>
        Policy {policy.version} · {policy.reviewStatus}
      </small>
    </section>
  );
}
export function HealthPreferences({ profile, onChange }) {
  const h = profile.health ?? {};
  function bind(key) {
    return {
      values: h[key] ?? [],
      onChange: (values) => onChange({ ...h, [key]: values }),
    };
  }
  return (
    <>
      <details className="healthPrefs">
        <summary>Health and dietary preferences (optional)</summary>
        <p>
          Choose a suggestion or enter one item at a time and press Add. Use
          food names for restrictions. Unclear instructions require professional
          review.
        </p>
        {groups.map(([key, label, choices]) => (
          <div key={key}>
            {key === "confirmedFoods" && (
              <small>
                For bacterial or fungal concerns, enter only specific food
                exclusions confirmed by your clinician. Culture, infection and
                antibiotic sensitivity results cannot determine foods to avoid.
              </small>
            )}
            <Picker title={label} choices={choices} {...bind(key)} />
          </div>
        ))}
        <Products title="Medications" {...bind("medications")} />
        <Products title="Supplements" {...bind("supplements")} />
      </details>
      <HealthSummary health={h} diet={profile.diet} />
    </>
  );
}
