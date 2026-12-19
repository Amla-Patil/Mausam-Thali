import { HealthPreferences } from "./HealthPreferences";
import { useState, useEffect } from "react";
import { useApp, Icon, Link, Warning, specialist, Chip } from "./ui";
import { labs } from "./data";
import { findDoctors, shareReport } from "./services";
import template from "./template.csv?raw";

export function Profile() {
  const { profile, saveProfile } = useApp();
  const [form, setForm] = useState(profile);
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
  const valid = fields.every(
    ([key, , a, b]) => form[key] >= a && form[key] <= b,
  );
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
        saveProfile(form);
      }}
    >
      <h2>About you</h2>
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
      <button className="primary">Save profile &amp; review report →</button>
      <small>
        Only held in this tab. Refresh restores the sample demo. Check
        ingredients for allergies.
      </small>
    </form>
  );
}

export function Report() {
  const {
    load,
    draft,
    busy,
    numbers,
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
    draft(numbers);
  }
  const [over, setOver] = useState(false);
  return (
    <div className="stack">
      <section className="card stack">
        <label
          className={over ? "drop over" : "drop"}
          onDragOver={(e) => {
            e.preventDefault();
            setOver(true);
          }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setOver(false);
            if (e.dataTransfer.files.length) load(e.dataTransfer.files[0]);
          }}
        >
          <Icon name="upload" size={32} />
          Drop a report or tap to upload
          <input
            type="file"
            accept="image/*,application/pdf,.csv"
            disabled={busy}
            onChange={(e) => {
              if (e.target.files.length) load(e.target.files[0]);
              e.target.value = "";
            }}
          />
          <br />
          <small>CSV · Local import | Photo or PDF · Simulation</small>
        </label>
        <div className="row">
          <button disabled={busy} onClick={() => load()}>
            Load sample report
          </button>
          <small>
            Photos and PDFs load fictional values. CSV imports six results on
            this device.
          </small>
        </div>
        <div className="row">
          <a
            download="winter.csv"
            href={"data:text/csv;charset=utf-8," + encodeURIComponent(template)}
          >
            CSV template ↓
          </a>
          <button
            disabled={busy}
            onClick={() => draft([14, 32, 420, 88, 91, 2.2], true)}
          >
            In-range demo
          </button>
          <button
            disabled={busy}
            onClick={() => draft([7, 16, 380, 195, 215, 2.5], true)}
          >
            Safety demo
          </button>
        </div>
        {message && <span role="status">{message}</span>}
      </section>
      <Warning />
      {busy ? (
        <div role="status" className="card">
          <progress /> Reading sample…
        </div>
      ) : (
        <form
          className="card stack"
          autoComplete="off"
          onSubmit={(e) => {
            e.preventDefault();
            confirm();
          }}
        >
          <h2>Review values</h2>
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
              {labs.map(([name, unit, min, max], i) => (
                <tr key={name}>
                  <th scope="row">
                    {name}
                    <br />
                    <small>{unit}</small>
                  </th>
                  <td>
                    <input
                      aria-label={name + " in " + unit}
                      type="number"
                      step="any"
                      min="0"
                      required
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
                        )
                      }
                    />
                  </td>
                  <td>
                    {ranges[i][0]}
                    {["LDL", "Fasting glucose"].includes(name) ? " to <" : "–"}
                    {ranges[i][1]}
                  </td>
                  <td>
                    <Chip name={name} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <details className="ranges">
            <summary>Edit lab reference ranges</summary>
            {labs.map(([name, unit], i) => (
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
                        onChange={(e) => edit(i, k, e.target.valueAsNumber)}
                      />
                    </label>
                  ))}
                </div>
              </div>
            ))}
            <button
              type="button"
              onClick={() => {
                setOptions((o) => ({ ...o, ranges: [] }));
                draft(numbers);
              }}
            >
              Reset ranges
            </button>
          </details>
          <small>
            Use only the units shown. Prototype stop rules are fixed for
            fictional reports and independent of reference ranges.
          </small>
          {!results.complete && (
            <p>Fill all values and check each minimum is below its maximum.</p>
          )}
          <button disabled={!results.complete} className="primary">
            Confirm values →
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
          {confirmed ? (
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
