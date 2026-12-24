import { useEffect, useRef, useState } from "react";
import { useApp } from "./ui";
import { festivals, weekCost, diffPlans } from "./adapt";
import { Assistant, useAssistant } from "./Assistant.jsx";
import { foods } from "./data";
import { API_BASE } from "./services";
import ReplanDiffPanel from "./components/ReplanDiffPanel";
import SafetyEvalPanel from "./components/SafetyEvalPanel";
import evaluation from "../Docs/eval-results.json";
import "./components/components.css";
import "./studio.css";

const evalReport = {
  generatedAt: evaluation.generatedAt,
  summary: {
    ...evaluation.summary,
    failed: evaluation.summary.total - evaluation.summary.passed,
  },
  cases: evaluation.results.map((row) => ({
    ...row,
    status: row.pass ? "pass" : "fail",
    expected: row.invariant,
    observed: row.actual,
  })),
};

async function request(path, body, token) {
  const r = await fetch(API_BASE.replace(/\/$/, "") + path, {
    method: body ? "POST" : "GET",
    headers: {
      ...(token ? { Authorization: "Bearer " + token } : {}),
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(9000),
  });
  if (!r.ok) throw Error("Service unavailable");
  return r.json();
}
export function useStudio(plan, access) {
  const last = useRef(null);
  const [diff, setDiff] = useState(null);
  const assistant = useAssistant(plan, access);
  const [remote, setRemote] = useState(false);
  const [quantities, setQuantities] = useState({});
  useEffect(() => {
    const changes = diffPlans(last.current, plan);
    setDiff(
      changes &&
        (changes.changes.length || changes.movement.length || changes.delta)
        ? changes
        : null,
    );
    last.current = plan;
    if (!changes || changes.changes.length) setQuantities({});
  }, [plan]);
  return {
    diff,
    ...assistant,
    remote,
    setRemote,
    quantities,
    setQuantities,
  };
}
export function Studio() {
  const {
    plan,
    options,
    basePlan,
    demoCheck,
    safety,
    setOptions,
    results,
    diff,
    remote,
    setRemote,
    profile,
    plannerValues,
    days,
    swaps,
    source,
    log,
  } = useApp();
  const [showEvaluation, setShowEvaluation] = useState(false);
  const [cloud, setCloud] = useState("");
  const [amount, setAmount] = useState(String(options.budget || ""));
  const current = useRef(plan);
  current.current = plan;
  const { budget, festival, exclude, prices } = options;
  const ready = !!plan.length;
  function update(p) {
    setOptions((o) => ({ ...o, ...p }));
  }
  function omit(x) {
    if (x && !exclude.includes(x) && exclude.length < 10)
      update({ exclude: [...exclude, x] });
  }
  const sum = weekCost(plan);
  async function verify() {
    if (!demoCheck || !ready) return;
    setCloud("Checking…");
    try {
      const r = await request("/plan", {
        profile: {
          goal: profile.goal,
          diet: profile.diet,
        },
        values: plannerValues,
        days,
        options: {
          ...options,
          nutrition: undefined,
          nutritionFoods: Object.keys(options.nutrition ?? {}),
        },
        confirmed: true,
        swaps,
      });
      if (current.current !== plan) return;
      setCloud(
        JSON.stringify(r.plan) === JSON.stringify(basePlan)
          ? plan === basePlan
            ? "API plan matches all seven days."
            : "Base plan verified. Recipe swaps are local."
          : "Plan mismatch. Using local rules.",
      );
    } catch {
      setCloud("API unavailable. Local plan retained.");
    }
  }
  useEffect(() => {
    setCloud("");
    setAmount(String(options.budget || ""));
  }, [plan]);
  return (
    <section className="card studio">
      <div className="row">
        <h2>Plan studio</h2>
        {ready && <b>≈ ₹{sum} / week</b>}
      </div>
      {ready && (
        <details>
          <summary>Budget, festivals & ingredients</summary>
          <div className="studioGrid">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                update({ budget: Number(amount) });
              }}
            >
              <label>
                Weekly budget (₹)
                <input
                  type="number"
                  placeholder="No limit"
                  min="1"
                  max="99999"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                />
              </label>
              <button>Apply</button>
            </form>
            <label>
              Festival snack today
              <select
                value={festival}
                onChange={(e) => update({ festival: e.target.value })}
              >
                <option value="">Everyday menu</option>
                {Object.entries(festivals).map(([k, f]) => (
                  <option key={k} value={k}>
                    {f.label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Exclude an ingredient
              <select
                value=""
                disabled={exclude.length >= 10}
                onChange={(e) => omit(e.target.value)}
              >
                <option value="">Choose up to 10</option>
                {Object.keys(foods)
                  .sort()
                  .filter((x) => !safety.blocked.has(x))
                  .map((x) => (
                    <option key={x}>{x}</option>
                  ))}
              </select>
            </label>
          </div>
          <div className="pills">
            {exclude.map((x) => (
              <button
                key={x}
                onClick={() =>
                  update({ exclude: exclude.filter((n) => n !== x) })
                }
              >
                {x} ×
              </button>
            ))}
          </div>
          <small>
            Ingredient preferences only. Check recipes and cross-contact for
            allergies. Budget uses full portions and preserves manual swaps.
          </small>
          {festival && (
            <p className="notice">
              {!results.complete
                ? "Festival snack unavailable for partial reports. Your everyday snack stays in place."
                : results.flagged.length
                  ? "Ask your clinician about festive sweets. Your everyday snack stays in place."
                  : festivals[festival].items.some((x) => safety.blocked.has(x))
                    ? "Festival snack skipped because of your exclusions."
                    : festivals[festival].name +
                      " · Today’s snack only. Regular meals stay in place."}
            </p>
          )}
        </details>
      )}
      {ready && budget > 0 && (
        <p className="notice">
          {sum > budget
            ? "₹" +
              (sum - budget) +
              " over budget after available swaps. No meals removed."
            : "Within ₹" + budget + " by ₹" + (budget - sum)}{" "}
          <button
            className="link"
            onClick={() => {
              setAmount("");
              update({ budget: 0 });
            }}
          >
            Clear limit
          </button>
        </p>
      )}
      <Assistant />
      {diff && (
        <details className="difference">
          <summary>
            What changed? · {diff.unchanged} of 28 meals unchanged ·{" "}
            {diff.delta > 0 ? "+" : diff.delta < 0 ? "−" : ""}₹
            {Math.abs(diff.delta)}
          </summary>
          <ReplanDiffPanel
            diff={diff}
            safetyStatus="Prototype rules"
            maxShown={diff.movement.length + diff.changes.length}
          />
        </details>
      )}
      <details
        onToggle={(event) => setShowEvaluation(event.currentTarget.open)}
      >
        <summary>Fixture evaluation and session decisions</summary>
        <p>{evaluation.environment}</p>
        {showEvaluation && (
          <SafetyEvalPanel
            evalReport={evalReport}
            safetyLog={log}
            bedrockUsed={log.some((x) => x.action === "Bedrock tool")}
            fallbackUsed={log.some(
              (x) => x.sync === "Offline fallback" || x.action === "Template",
            )}
            weatherSource={source}
            priceSource={
              Object.keys(prices || {}).length
                ? "Market where marked and catalogue estimates"
                : "Catalogue estimates"
            }
          />
        )}
      </details>
      {API_BASE && (
        <details>
          <summary>Connected demo</summary>
          <label>
            <input
              type="checkbox"
              checked={remote}
              onChange={(e) => setRemote(e.target.checked)}
            />{" "}
            Enable API for fictional data only
          </label>
          <p>
            Only unchanged fictional examples can be checked. Sample values,
            plan preferences and weather are sent once.
          </p>
          {remote && ready && demoCheck && (
            <button onClick={verify}>Check plan with API</button>
          )}{" "}
          {cloud}
        </details>
      )}
    </section>
  );
}
