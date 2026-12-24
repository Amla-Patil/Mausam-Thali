// The last recorded run of tests/adversarial-eval.mjs. Not a live check.
import evidence from "../../../Docs/eval-results.json";

export default function Evidence() {
  const { summary, results, generatedAt, environment } = evidence;
  return (
    <section className="card stack" aria-labelledby="pevidence">
      <h2 id="pevidence">Safety &amp; Eval Evidence</h2>
      <p>
        {summary.passed}/{summary.total} adversarial fixtures passed ·{" "}
        {summary.hardConstraintViolations} hard-constraint violations ·{" "}
        {summary.schemaValidPlans}/{summary.acceptedPlans} accepted plans valid
      </p>
      <details>
        <summary>All fixtures</summary>
        <ul className="pevidence">
          {results.map((r) => (
            <li key={r.id}>
              <strong>
                {r.pass ? "Pass" : "Fail"} · {r.id}
              </strong>{" "}
              {r.input}
              <br />
              <small>Expected: {r.invariant}</small>
            </li>
          ))}
        </ul>
      </details>
      <small>
        Recorded {generatedAt.slice(0, 10)}. {environment}
      </small>
    </section>
  );
}
