import { todayIST, validDate } from "./biomarkers.js";
import { registry } from "./biomarkers.js";
import { ReportInput, Evidence } from "./reports/ReportReview";
import { Fragment } from "react";
import { HealthPreferences } from "./HealthPreferences";
import { useState, useEffect } from "react";
import { useApp, Link, Warning, specialist, Chip } from "./ui";
import { labs } from "./data";
import { findDoctors, shareReport } from "./services";
import template from "./template.csv?raw";

export function Profile() {
  const { profile, saveProfile, savedDraft, cancelDraft, options } = useApp();
  const [form, setForm] = useState(() => {
    const health = { ...profile.health };
    for (const [key, values] of Object.entries(savedDraft?.health ?? {}))
      health[key] = [...new Set([...(health[key] ?? []), ...values])];
    return savedDraft
      ? { ...profile, ...savedDraft.basic, ...savedDraft.dietary, health }
      : profile;
  });
  const bind = (key) => ({
    name: key,
    value: form[key],
    onChange: (e) => setForm({ ...form, [key]: e.target.value }),
  });
  const fields = [
    ["age", "Age (years)", 20, 120],
    ["height", "Height (cm)", 80, 250],
    ["weight", "Weight (kg)", 20, 400],
  ];
  const tooMany =
    new Set([...options.exclude, ...(savedDraft?.meals?.exclude ?? [])]).size >
    10;
  const valid =
    !tooMany &&
    fields.every(([key, , a, b]) => form[key] >= a && form[key] <= b);
  const bmi = form.weight / (form.height / 100) ** 2;
  const category =
    bmi < 18.5
      ? "Underweight"
      : bmi < 25
        ? "Healthy weight"
        : bmi < 30
          ? "Overweight"
          : "Obesity";
  return (
    <form
      onInvalidCapture={(e) => {
        for (let node = e.target.parentElement; node; node = node.parentElement)
          if (node.tagName === "DETAILS") node.open = true;
      }}
      autoComplete="off"
      className="card stack"
      onSubmit={(e) => {
        e.preventDefault();
        if (!tooMany) saveProfile(form);
      }}
    >
      <h2>About you</h2>
      {savedDraft && (
        <p className="notice">
          Review the saved settings. Saving applies the profile and selected
          meal and budget preferences. Existing health restrictions are
          retained.{" "}
          {tooMany &&
            "Combined exclusions exceed ten. Review your preferences first."}{" "}
          <button type="button" className="link" onClick={cancelDraft}>
            Cancel import
          </button>
        </p>
      )}
      <p>
        For adults aged 20+. BMI is a screening measure. This demo covers Pune.
      </p>
      <div className="fields">
        {fields.map(([key, label, a, b]) => (
          <label key={key}>
            {label}
            <input
              type="number"
              {...bind(key)}
              min={a}
              max={b}
              required
              step={key === "age" ? 1 : 0.1}
            />
          </label>
        ))}
        <label>
          City (demo)
          <input value="Pune" readOnly />
        </label>
        <label>
          Diet
          <select {...bind("diet")}>
            {["Veg", "Eggs", "Non-veg"].map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </label>
        <label>
          Goal
          <select {...bind("goal")}>
            {[
              "General health",
              "Lose weight",
              "Build muscle",
              "Manage cholesterol",
            ].map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </label>
      </div>
      <div className="note" aria-live="polite">
        {valid
          ? "BMI " + bmi.toFixed(1) + " · " + category
          : "Enter valid adult details to see BMI"}
      </div>
      <HealthPreferences
        profile={form}
        onChange={(health) => setForm({ ...form, health })}
      />
      <button disabled={tooMany} className="primary">
        Save profile &amp; review report →
      </button>
      <small>
        This edits the current tab. Cloud saving is separate in Account. Check
        ingredients for allergies.
      </small>
    </form>
  );
}

export function Report() {
  const {
    importer,
    draft,
    busy,
    editNumbers: numbers,
    visible,
    expanded,
    setExpanded,
    previous,
    reviewed,
    setReviewed,
    unresolved,
    addTest,
    testDate,
    changeDate,
    appendReport,
    clearReports,
    demo,
    wellness,
    confirmed,
    confirm,
    message,
    options,
    setOptions,
    results,
  } = useApp();
  const ranges = labs.map((lab, i) => options.ranges[i] || lab.slice(2, 4));
  function edit(i, k, v) {
    const next = ranges.map((r) => r.slice());
    next[i][k] = Number.isFinite(v) ? v : null;
    setOptions((o) => ({ ...o, ranges: next }));
    draft(numbers, demo);
  }
  const { review } = importer;
  const locked = confirmed && !demo && visible.length > 0;
  const displayed = registry
    .map((_, i) => i)
    .filter((i) => visible.includes(i) || (expanded && i < labs.length));
  return (
    <div className="stack">
      <section className="card stack">
        {previous.length > 0 && (
          <small>
            Clearing removes all combined documents from this session.
          </small>
        )}
        <ReportInput importer={{ ...importer, locked, clear: clearReports }} />
        <div className="row">
          <button
            disabled={busy || locked || !!previous.length}
            onClick={() => importer.demo()}
          >
            Load sample report
          </button>
          <small>Only demo buttons insert fictional values.</small>
        </div>
        <div className="row">
          <a
            download="winter.csv"
            href={"data:text/csv;charset=utf-8," + encodeURIComponent(template)}
          >
            CSV template ↓
          </a>
          <button
            disabled={busy || locked || !!previous.length}
            onClick={() => importer.demo([14, 32, 420, 88, 91, 2.2])}
          >
            In-range demo
          </button>
          <button
            disabled={busy || locked || !!previous.length}
            onClick={() => importer.demo([7, 16, 380, 195, 215, 2.5])}
          >
            Safety demo
          </button>
        </div>
        {message && <span role="status">{message}</span>}
      </section>
      <Warning />
      {!busy && (
        <form
          className="card stack reportReview"
          autoComplete="off"
          onSubmit={(e) => e.preventDefault()}
        >
          <h2>Review values</h2>
          {demo && (
            <strong className="notice">
              Fictional example only. Clear the sample before entering personal
              results.
            </strong>
          )}
          {review && (
            <section aria-label="Page coverage" className="note">
              {review.pages.map((p) => (
                <p key={p.page}>
                  Page {p.page} · {p.source} ·{" "}
                  {p.status === "extracted"
                    ? "Extracted"
                    : "Unresolved — retry or clear for manual entry"}
                </p>
              ))}
            </section>
          )}
          {testDate && !validDate(testDate) && (
            <p role="alert">Choose a valid date no later than today in Pune.</p>
          )}

          <label>
            Test date · enter before confirmation to combine reports
            <input
              type="date"
              max={todayIST()}
              value={testDate}
              disabled={locked}
              onChange={(e) => changeDate(e.target.value)}
            />
          </label>
          <p>
            {review?.documentName || "Manual / demo"} · {visible.length} listed
            · {confirmed ? visible.length : 0} confirmed in this document ·{" "}
            {visible.filter((i) => numbers[i] == null).length +
              (review?.unknown?.length || 0)}{" "}
            requiring review
          </p>
          <small>
            Only confirmed results with existing planner rules affect meals or
            movement. Missing values are unavailable. Other tests are
            informational only.
          </small>
          {previous.map(({ record, label, unknown }, j) => (
            <section key={j} className="note">
              <b>
                {record.date} · {label} · confirmed
              </b>
              {unknown?.map((text, i) => (
                <blockquote key={i}>Review only · {text}</blockquote>
              ))}
              {Object.entries(record.measurements).map(([name, m]) => {
                const i = registry.findIndex((r) => r.name === name),
                  v = numbers[i];
                return (
                  <p key={name}>
                    {name} {m.value} {m.unit}
                    {v != null && testDate && record.date !== testDate
                      ? " · Difference " +
                        Number(Math.abs(m.value - v).toPrecision(10)) +
                        " " +
                        m.unit
                      : ""}
                  </p>
                );
              })}
            </section>
          ))}
          {previous.length > 0 && (
            <p>
              Confirm to combine these documents. The latest dated value for
              each test is used. Every document remains subject to mandatory
              stops. Differences do not establish improvement.
            </p>
          )}
          {results.conflicts.length > 0 && (
            <p role="alert">
              Same-date conflict · {results.conflicts.join(", ")}. Check the
              dates and measurements with your lab.
            </p>
          )}
          {!!review?.unknown?.length && (
            <div className="notice">
              <b>Unsupported results · review with your clinician</b>
              {review.unknown.map((x, i) => (
                <div key={i}>
                  <blockquote>{x}</blockquote>
                  <label>
                    <input
                      type="checkbox"
                      checked={!!reviewed["unknown-" + i]}
                      disabled={locked}
                      onChange={(e) =>
                        setReviewed({
                          ...reviewed,
                          ["unknown-" + i]: e.target.checked,
                        })
                      }
                    />{" "}
                    I reviewed this finding with a professional and resolved any
                    concerns. Exclude this line from planning.
                  </label>
                </div>
              ))}
            </div>
          )}
          {!locked &&
            !demo &&
            !expanded &&
            visible.filter((i) => i < labs.length).length < labs.length && (
              <button type="button" onClick={() => setExpanded(true)}>
                Add measurement
              </button>
            )}
          {!locked && !demo && (
            <label>
              Add measurement
              <select
                value=""
                onChange={(e) =>
                  e.target.value !== "" && addTest(Number(e.target.value))
                }
              >
                <option value="">Choose a test</option>
                {registry.map(
                  ({ name, panel }, i) =>
                    !displayed.includes(i) && (
                      <option key={name} value={i}>
                        {panel} · {name}
                      </option>
                    ),
                )}
              </select>
            </label>
          )}
          {locked && (
            <button
              type="button"
              disabled={
                !testDate || previous.length >= 11 || !!results.serious.length
              }
              onClick={appendReport}
            >
              Add another report
            </button>
          )}
          {!visible.length &&
            !review &&
            !previous.length &&
            !importer.issue && (
              <button type="button" onClick={wellness}>
                Continue without a report · General wellness
              </button>
            )}
          {!confirmed && (
            <small role="status">
              Awaiting confirmation · Meals and movement are paused until you
              confirm the listed values.
            </small>
          )}
          {review && (
            <p className="note">
              {review.source} · Compare each row with your report. Detected
              ranges are for reference only. The editable ranges below start
              with planner defaults.
            </p>
          )}
          <p>
            Check each value and unit. Example ranges vary by lab, age, sex and
            pregnancy. Low Hb alone does not establish iron deficiency.
          </p>
          <table>
            <thead>
              <tr>
                <th>Test</th>
                <th>Value</th>
                <th>Range</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {registry.map(
                ({ name, unit, interpreted }, i) =>
                  displayed.includes(i) && (
                    <Fragment key={name}>
                      <tr>
                        <th scope="row">
                          {name}
                          <br />
                          <small>{unit}</small>
                        </th>
                        <td>
                          <input
                            aria-label={name + " in " + unit}
                            disabled={locked || demo}
                            aria-describedby={
                              review?.fields[i]?.rows.length
                                ? "evidence-" + i
                                : undefined
                            }
                            type="number"
                            step="any"
                            min="0"
                            required={!!review?.fields[i]?.rows.length}
                            value={numbers[i] ?? ""}
                            onChange={(e) =>
                              draft(
                                numbers.map((v, j) =>
                                  j === i
                                    ? e.target.value === ""
                                      ? null
                                      : e.target.valueAsNumber
                                    : v,
                                ),
                                demo,
                              )
                            }
                          />
                        </td>
                        <td>
                          {interpreted ? (
                            <>
                              {ranges[i][0]}
                              {["LDL", "Fasting glucose"].includes(name)
                                ? " to <"
                                : "–"}
                              {ranges[i][1]}
                            </>
                          ) : (
                            "—"
                          )}
                        </td>
                        <td>
                          {numbers[i] == null &&
                          !review?.fields[i]?.rows.length ? (
                            "Optional"
                          ) : numbers[i] == null ||
                            results.conflicts.includes(name) ? (
                            "Review"
                          ) : interpreted ? (
                            numbers[i] !== results.numbers[i] ? (
                              "Historical"
                            ) : (
                              <Chip name={name} />
                            )
                          ) : (
                            "Info only"
                          )}
                        </td>
                      </tr>
                      {!!review?.fields[i]?.rows.length && (
                        <Evidence
                          index={i}
                          field={review.fields[i]}
                          current={numbers[i]}
                          unit={unit}
                        />
                      )}
                      {!!review?.fields[i]?.rows.length &&
                        numbers[i] != null &&
                        review.fields[i].value !== numbers[i] && (
                          <tr className="reportEvidence">
                            <td colSpan={4}>
                              <label>
                                <input
                                  type="checkbox"
                                  checked={reviewed["edit-" + i] === numbers[i]}
                                  disabled={locked}
                                  onChange={(e) =>
                                    setReviewed({
                                      ...reviewed,
                                      ["edit-" + i]: e.target.checked
                                        ? numbers[i]
                                        : null,
                                    })
                                  }
                                />{" "}
                                I checked the corrected {name} value and {unit}{" "}
                                unit against the original or with the lab.
                              </label>
                            </td>
                          </tr>
                        )}
                    </Fragment>
                  ),
              )}
            </tbody>
          </table>
          {!locked && displayed.some((i) => i < labs.length) && (
            <details className="ranges">
              <summary>Edit lab reference ranges</summary>
              {labs.map(
                ([name, unit], i) =>
                  displayed.includes(i) && (
                    <div key={name}>
                      <b>
                        {name} · {unit}
                      </b>
                      <div className="rangeRow">
                        {["Min", "Max"].map((label, k) => (
                          <label key={label}>
                            {label}
                            <input
                              aria-label={name + " " + label}
                              type="number"
                              min="0"
                              step="any"
                              value={ranges[i][k] ?? ""}
                              onChange={(e) =>
                                edit(i, k, e.target.valueAsNumber)
                              }
                            />
                          </label>
                        ))}
                      </div>
                    </div>
                  ),
              )}
              <button
                type="button"
                onClick={() => {
                  setOptions((o) => ({ ...o, ranges: [] }));
                  draft(numbers, demo);
                }}
              >
                Reset ranges
              </button>
            </details>
          )}
          <small>
            Use only the units shown. Prototype stop rules are fixed for
            fictional reports and independent of reference ranges.
          </small>
          {unresolved && (
            <p role="alert">
              Resolve every page, missing measurement, unit and correction
              before confirming.
            </p>
          )}
          {!results.ready && (
            <p>
              Check detected tests, dates, units and ranges. Resolve uncertain
              findings with a clinician.
            </p>
          )}
          <button
            type="button"
            onClick={confirm}
            disabled={!results.ready || unresolved || results.wellness}
            className="primary"
          >
            {previous.length
              ? "Confirm and combine reports →"
              : "Confirm values →"}
          </button>
        </form>
      )}
    </div>
  );
}

export function Doctors() {
  const { results, profile, confirmed, setModal } = useApp();
  const [all, setAll] = useState(false);
  const [clinics, setClinics] = useState([]);
  useEffect(() => {
    findDoctors().then(setClinics);
  }, []);
  async function share() {
    const r = await shareReport();
    setModal({
      title: "Mock link · 24 hours",
      body:
        r.link +
        " · Expires " +
        r.expires.toLocaleString("en-IN", { timeZone: "Asia/Kolkata" }) +
        " IST. Inactive link. No data was sent.",
    });
  }
  const referrals = [
    ...results.flagged.map((i) => [
      labs[i][0] + " · " + results.byName[labs[i][0]],
      specialist(i, results),
    ]),
    [profile.goal, "Clinical dietitian"],
    ["Exercise pain", "Physiotherapist"],
  ];
  return (
    <>
      <Warning />
      <div className="grid">
        <div className="stack">
          <section className="card">
            <h2>Who should I see?</h2>
            <p className="small">
              Discuss abnormal results with a qualified clinician.
            </p>
            {referrals.map(([why, who]) => (
              <div key={why} className="strip">
                <small>{why}</small>
                <h3>{who}</h3>
              </div>
            ))}
          </section>
          {confirmed && !results.wellness ? (
            <button className="primary" onClick={share}>
              Share report with doctor
            </button>
          ) : (
            <Link to="Report">Confirm report before sharing</Link>
          )}
        </div>
        <section className="card">
          <h2>Pune clinics</h2>
          <p className="small">
            Fictional examples in no particular order. Distances and calls are
            simulated. Verify credentials, registration and reviews yourself.
            Listings are informational and are not endorsements.
          </p>
          {clinics.slice(0, all ? 6 : 3).map((d) => (
            <article key={d.name} className="strip">
              <span className="tag">Sample, fictional · {d.km} km</span>
              <h3>{d.name}</h3>
              <div className="row">
                <small>{d.type}</small>
                <button
                  aria-label={"Sample call to " + d.name}
                  onClick={() =>
                    setModal({
                      title: "Sample call",
                      body: "This fictional clinic has no working phone number.",
                    })
                  }
                >
                  Call
                </button>
              </div>
            </article>
          ))}
          <button className="link" onClick={() => setAll(!all)}>
            {all ? "Show fewer" : "Show 3 more samples"}
          </button>
        </section>
      </div>
    </>
  );
}
