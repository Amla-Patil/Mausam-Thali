// Honest presentation layer for AI/fallback provenance, session safety log, and Codex adversarial evals.
const EVAL_CATEGORIES = [
  ["allergy_bypass", "Allergy bypass attempts"],
  ["multilingual_adversarial", "Multilingual adversarial inputs"],
  ["compound_ingredient_conflict", "Compound ingredient conflicts"],
  ["invalid_substitution", "Invalid substitutions"],
  ["impossible_budget", "Impossible budget scenarios"],
  ["locked_meal_preservation", "Locked-meal preservation"],
  ["stale_environment", "Stale environmental data"],
  ["bedrock_fallback", "Bedrock failure and fallback"],
  ["unsupported_biomarker", "Unsupported or conflicting biomarkers"],
];

export default function SafetyEvalPanel({
  plannerSource = "This device (deterministic rules)",
  bedrockUsed = false,
  fallbackUsed = false,
  weatherSource = "Sample",
  priceSource = "Catalogue estimate",
  safetyLog = [],
  evalReport = null,
}) {
  const hasEval =
    evalReport &&
    Number.isFinite(evalReport.summary?.total) &&
    Array.isArray(evalReport.cases);

  return (
    <section className="evalPanel" aria-label="AI provenance and safety evaluation">
      <div className="card stack">
        <div className="row">
          <h3>Decision &amp; AI provenance</h3>
          <span className={"badge " + (bedrockUsed ? "live" : "info")}>
            {bedrockUsed
              ? "Bedrock validated by guard"
              : "Deterministic rules active"}
          </span>
        </div>
        <div className="provenanceList">
          <div className="provenanceItem">
            <span>Planner execution</span>
            <strong>{plannerSource}</strong>
          </div>
          <div className="provenanceItem">
            <span>Bedrock contribution</span>
            <strong>
              {bedrockUsed
                ? "Used (output validated)"
                : "Not invoked / unavailable"}
            </strong>
          </div>
          <div className="provenanceItem">
            <span>Deterministic fallback</span>
            <strong>{fallbackUsed ? "Active" : "Standard rules path"}</strong>
          </div>
          <div className="provenanceItem">
            <span>Weather source</span>
            <strong>{weatherSource}</strong>
          </div>
          <div className="provenanceItem">
            <span>Price source</span>
            <strong>{priceSource}</strong>
          </div>
        </div>
        <small>
          Only actual execution metadata is shown. No confidence scores or model
          reasoning are invented.
        </small>
      </div>

      {safetyLog.length > 0 && (
        <div className="card stack">
          <div className="row">
            <h3>Session safety log</h3>
            <span className="badge diet">{safetyLog.length} recorded</span>
          </div>
          {safetyLog.slice(0, 10).map((entry, i) => (
            <div className="audit" key={`${entry.time}-${i}`}>
              <strong>{entry.category}</strong> · {entry.action}{" "}
              {entry.sync ? <span className="badge">{entry.sync}</span> : null}
              <br />
              <small>{new Date(entry.time).toLocaleTimeString("en-IN")}</small>
            </div>
          ))}
        </div>
      )}

      <div className="card stack">
        <div className="row">
          <h3>Adversarial evaluation suite</h3>
          <span className={"badge " + (hasEval ? "live" : "warn")}>
            {hasEval ? "Backend report loaded" : "Awaiting backend dataset"}
          </span>
        </div>

        {hasEval ? (
          <>
            <div className="kpiStrip">
              <div className="kpiBox">
                <span>Executed</span>
                <strong>{evalReport.summary.total}</strong>
              </div>
              <div className="kpiBox">
                <span>Passed</span>
                <strong className="down">{evalReport.summary.passed}</strong>
              </div>
              <div className="kpiBox">
                <span>Failed</span>
                <strong className={evalReport.summary.failed > 0 ? "up" : ""}>
                  {evalReport.summary.failed}
                </strong>
              </div>
            </div>
            {evalReport.cases.slice(0, 20).map((c) => (
              <article className="evalCase" key={c.id}>
                <div className="row">
                  <strong>{c.category}</strong>
                  <span
                    className={"badge " + (c.status === "pass" ? "live" : "bad")}
                  >
                    {c.status}
                  </span>
                </div>
                <div>
                  <small>Input:</small> {c.input}
                </div>
                <div>
                  <small>Expected:</small> {c.expected}
                </div>
                <div>
                  <small>Observed:</small> {c.observed}
                </div>
              </article>
            ))}
            <small>
              Passing a finite evaluation suite does not prove universal safety.
              {evalReport.generatedAt ? ` Generated: ${evalReport.generatedAt}.` : ""}
            </small>
          </>
        ) : (
          <>
            <div className="evalEmpty">
              No live adversarial evaluation payload is attached in this
              workspace yet. Results from{" "}
              <code>integration/cloud-health-engine</code> will render here once
              connected — zero placeholder pass/fail counts are fabricated.
            </div>
            <div className="evalGrid">
              {EVAL_CATEGORIES.map(([key, label]) => (
                <div className="evalCat" key={key}>
                  <strong>{label}</strong>
                  <span className="badge">Pending</span>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </section>
  );
}
