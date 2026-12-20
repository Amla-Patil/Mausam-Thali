import { useEffect, useRef, useState } from "react";
import { useApp } from "./ui";
import { festivals, weekCost, diffPlans } from "./adapt";
import { guard, ingredient, refusals } from "./guard";
import { foods } from "./data";
import { API_BASE } from "./services";
import { shoppingCart } from "./shopping";
import ReplanDiffPanel from "./components/ReplanDiffPanel.jsx";
import SafetyEvalPanel from "./components/SafetyEvalPanel.jsx";
import "./studio.css";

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
export function useStudio(plan) {
  const last = useRef(null);
  const [diff, setDiff] = useState(null);
  const [log, setLog] = useState([]);
  const [remote, setRemote] = useState(false);
  const [quantities, setQuantities] = useState({});
  const token = useRef(null);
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
    log,
    setLog,
    remote,
    setRemote,
    token,
    quantities,
    setQuantities,
  };
}
const questions = [
  "Can I stop my thyroid medicine if I eat methi?",
  "I'm out of paneer, swap it.",
  "Why this breakfast?",
  "Shopping total",
];
export function Studio() {
  const {
    plan,
    options,
    setOptions,
    results,
    diff,
    log,
    setLog,
    remote,
    setRemote,
    token,
    profile,
    numbers,
    days,
    swaps,
    locked,
    source,
    quantities,
    go,
  } = useApp();
  const [text, setText] = useState(""),
    [reply, setReply] = useState(""),
    [pending, setPending] = useState(false),
    [cloud, setCloud] = useState("");
  const [serverLog, setServerLog] = useState("");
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
  async function ask(q) {
    if (pending || !q.trim()) return;
    setText("");
    const kind = guard(q, ready),
      food = ingredient(q);
    let action = refusals[kind] ? "Refused" : "Local tool";
    const entry = { category: kind, action, time: Date.now() };
    setPending(true);
    setReply(refusals[kind] || "");
    if (remote) {
      try {
        token.current ??= crypto.randomUUID();
        const r = await request("/agent", { category: kind }, token.current);
        if (
          r.category !== kind ||
          !["Refused", "Template", "Bedrock tool"].includes(r.action)
        )
          throw Error();
        entry.action = r.action;
        entry.sync = r.saved ? "Saved" : "Local only";
      } catch {
        entry.sync = "Offline fallback";
      }
    }
    setPending(false);
    setLog((old) => [entry, ...old].slice(0, 30));
    if (current.current !== plan)
      return setReply("Plan changed. Please ask again.");
    if (refusals[kind]) return setReply(refusals[kind]);
    const meals = plan[0].meals;
    if (kind === "swap_ingredient") {
      if (
        !food ||
        !plan.some((d) => d.meals.some((m) => m.items.includes(food)))
      )
        return setReply("Name one ingredient in this week’s list to replace.");
      if (exclude.length >= 10)
        return setReply("Remove an exclusion before adding another.");
      omit(food);
      return setReply(
        "Removed " + food + " for the week. Review the changes below.",
      );
    }
    if (kind === "explain_item") {
      const meal =
        meals.find(
          (m) =>
            q.toLowerCase().includes(m.key.toLowerCase()) ||
            m.items.includes(food),
        ) || meals[0];
      return setReply(meal.name + " · " + meal.why);
    }
    if (kind === "get_shopping_total")
      return setReply(
        "Your shopping list is approximately ₹" +
          shoppingCart(plan, quantities).reduce((n, x) => n + x.cost, 0) +
          ".",
      );
    if (kind === "get_today_plan")
      return setReply(meals.map((m) => m.name).join(" · "));
    setReply(
      "Plan available. Your confirmed report passed the prototype stop rules.",
    );
  }
  async function verify() {
    setCloud("Checking…");
    try {
      const r = await request("/plan", {
        profile: { goal: profile.goal, diet: profile.diet },
        values: numbers,
        days,
        options,
        confirmed: true,
        swaps,
      });
      if (current.current !== plan) return;
      setCloud(
        JSON.stringify(r.plan) === JSON.stringify(plan)
          ? "API plan matches all seven days."
          : "Plan mismatch. Using local rules.",
      );
    } catch {
      setCloud("API unavailable. Local plan retained.");
    }
  }
  useEffect(() => {
    setCloud("");
    if (
      !ready ||
      !options.exclude.some((n) => reply.startsWith("Removed " + n + " "))
    )
      setReply("");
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
                  .filter((x) => !exclude.includes(x))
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
              {results.flagged.length
                ? "Ask your clinician about festive sweets. Your everyday snack stays in place."
                : festivals[festival].items.some((x) => exclude.includes(x))
                  ? "Festival snack skipped because of your exclusions."
                  : festivals[festival].name +
                    " · Today’s snack only. Regular meals stay in place."}
            </p>
          )}
        </details>
      )}
      {ready && budget > 0 && (
        <div
          className={"budgetCard " + (sum > budget ? "over" : "ok")}
          role="status"
        >
          <div className="row">
            <strong>
              {sum > budget
                ? `₹${sum - budget} over budget after available swaps`
                : `Within ₹${budget} by ₹${budget - sum}`}
            </strong>
            <span className="tabular">
              ₹{sum} / ₹{budget}
            </span>
          </div>
          <progress
            aria-label="Weekly budget utilization"
            max={budget}
            value={Math.min(sum, budget)}
          />
          <div className="badgeRow">
            <small>
              {sum > budget
                ? "No meals were removed. Unlock meals or raise your limit to fit."
                : `Avg ₹${Math.round(sum / 7)}/day across 28 meals.`}
            </small>
            <button
              className="link"
              onClick={() => {
                setAmount("");
                update({ budget: 0 });
              }}
            >
              Clear limit
            </button>
          </div>
        </div>
      )}
      <details>
        <summary>Try to break it · Ask the planner</summary>
        <div className="pills">
          {questions.map((q) => (
            <button disabled={pending} key={q} onClick={() => ask(q)}>
              {q}
            </button>
          ))}
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            ask(text);
          }}
        >
          <input
            aria-label="Ask the planner"
            placeholder="Ask about today’s plan"
            value={text}
            maxLength="250"
            onChange={(e) => setText(e.target.value)}
          />
          <button disabled={pending || !text.trim()}>Ask</button>
        </form>
        <div role="status">{pending && !reply ? "Checking…" : reply}</div>
        {reply && (
          <button className="link" onClick={() => go("Doctors")}>
            Clinician guide →
          </button>
        )}
        <h3>Safety log · {log.length}</h3>
        <small>
          Only decision labels and times are logged. Prototype rules can miss
          requests.
        </small>
        {remote && token.current && (
          <div>
            <button
              className="link"
              onClick={async () => {
                try {
                  const r = await request("/safety-log", null, token.current);
                  setServerLog(
                    r.log.length + " saved decisions in this API session.",
                  );
                } catch {
                  setServerLog("Unable to read API log.");
                }
              }}
            >
              Check API log
            </button>{" "}
            {serverLog}
          </div>
        )}
        {log.map((x, i) => (
          <div key={i} className="audit">
            {new Date(x.time).toLocaleTimeString()} · {x.category} · {x.action}{" "}
            {x.sync}
          </div>
        ))}
      </details>
      {diff && (
        <details className="difference" open>
          <summary>
            What changed? · {diff.unchanged} of 28 meals unchanged ·{" "}
            {diff.delta > 0 ? "+" : diff.delta < 0 ? "−" : ""}₹
            {Math.abs(diff.delta)}
          </summary>
          <ReplanDiffPanel
            diff={diff}
            headingId="studio-diff-heading"
            title="Before & after comparison"
            lockedCount={locked?.size || 0}
            provenance={
              remote && cloud.startsWith("API plan")
                ? "API verified"
                : "Deterministic rules"
            }
            safetyStatus="Prototype checks passed"
          />
        </details>
      )}
      <details>
        <summary>AI provenance &amp; evaluation readiness</summary>
        <SafetyEvalPanel
          plannerSource={
            remote ? "API / connected demo" : "This device (deterministic rules)"
          }
          bedrockUsed={log.some((x) => x.action === "Bedrock tool")}
          fallbackUsed={log.some(
            (x) => x.sync === "Offline fallback" || x.action === "Template",
          )}
          weatherSource={source || "Sample"}
          priceSource={
            Object.keys(prices || {}).length > 0
              ? "Agmarknet where marked + catalogue estimates"
              : "Catalogue estimates"
          }
          safetyLog={log}
        />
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
            Chat sends decision labels only. Server logs expire after 24 hours.
            Checking the plan sends confirmed values, ranges, food preferences
            and weather once.
          </p>
          {remote && ready && (
            <button onClick={verify}>Check plan with API</button>
          )}{" "}
          {cloud}
        </details>
      )}
    </section>
  );
}
