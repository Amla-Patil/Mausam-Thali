import { useState, useEffect, useRef } from "react";
import {
  registry,
  measurementsOf,
  todayIST,
  validDate,
  normalize,
} from "../biomarkers";
import { readDocument } from "../reports/local";
import { pageReview, coverageReady } from "../reports/document";
import { cloudAvailable, cloudClient } from "../reports/cloud";

function reportDate(lines = []) {
  const found = new Set();
  for (const { text } of lines) {
    const match =
      /\b(?:report(?:ed)?|collection|sample collected|test)\s*(?:date|on)?\s*[:\-]?\s*(\d{4}-\d{2}-\d{2})\b/i.exec(
        text,
      );
    if (match && validDate(match[1])) found.add(match[1]);
  }
  return found.size === 1 ? [...found][0] : "";
}
export default function Reports({
  user,
  reports,
  update,
  pending,
  setPending,
  disabled,
}) {
  const [agree, setAgree] = useState(false),
    [mode, setMode] = useState("local"),
    [review, setReview] = useState(null),
    [values, setValues] = useState({}),
    [date, setDate] = useState(""),
    [note, setNote] = useState(""),
    [busy, setBusy] = useState(false),
    [ticket, setTicket] = useState(null);
  const controller = useRef();
  const cloud = cloudClient(undefined, user.token);
  useEffect(() => () => controller.current?.abort(), []);
  function clear() {
    setReview(null);
    setValues({});
    setDate("");
    setPending(false);
    setNote("");
  }
  function manual() {
    clear();
    setPending(true);
    setReview({ source: "Manual", fields: [], unknown: [], pages: [] });
  }
  async function upload(file) {
    if (!file || !agree) return;
    clear();
    setBusy(true);
    setPending(true);
    const job = new AbortController();
    controller.current = job;
    try {
      const result = await readDocument(file, {
        mode,
        signal: job.signal,
        stage: setNote,
        cloud: (f, kind, pageCount) =>
          cloud.run(f, kind, {
            signal: job.signal,
            stage: setNote,
            consent: agree,
            pageCount,
            onTicket: setTicket,
          }),
      });
      job.signal.throwIfAborted();
      const next = pageReview(result);
      if (!coverageReady(next.pages)) throw Error();
      setReview(next);
      setDate(reportDate(result.lines));
      setValues(
        Object.fromEntries(next.fields.map((f, i) => [i, f.value ?? ""])),
      );
      setNote(
        "Check every value and the collection date against your original report.",
      );
    } catch {
      setNote(
        "Unable to verify all pages. Try another file or transcribe your results manually.",
      );
    } finally {
      setBusy(false);
    }
  }
  function confirm() {
    const numbers = registry.map((_, i) =>
      values[i] == null || values[i] === "" ? null : Number(values[i]),
    );
    if (
      !validDate(date) ||
      review.fields.some((f, i) => f.rows.length && numbers[i] === null)
    )
      return setNote(
        "Resolve every detected row and enter a valid report date.",
      );
    const next = [...reports, { date, measurements: measurementsOf(numbers) }];
    if (!normalize({ reports: next }).valid)
      return setNote(
        "Enter a result and resolve invalid values or same-date conflicts first.",
      );
    update(next);
    clear();
  }
  return (
    <fieldset disabled={disabled}>
      <legend>Reports · optional</legend>
      <p>
        Only six markers have precautionary stop checks. The other 41 are for
        transcription. These checks have not been clinically validated. They
        cannot diagnose a condition.
      </p>
      {reports.map((r, i) => (
        <details key={i}>
          <summary>
            Confirmed · {r.date} · {Object.keys(r.measurements).length} results
          </summary>
          {Object.entries(r.measurements).map(([name, m]) => (
            <p key={name}>
              {name} · {m.value} {m.unit}
            </p>
          ))}
          <button
            type="button"
            onClick={() => update(reports.filter((_, j) => i !== j))}
          >
            Remove from draft
          </button>
        </details>
      ))}
      <label className="check">
        <input
          type="checkbox"
          disabled={busy}
          checked={agree}
          onChange={(e) => setAgree(e.target.checked)}
        />
        I consent to processing these results and sending confirmed measurements
        to the planning service for safety checks.
      </label>
      {agree && (
        <>
          <label>
            Extraction method
            <select
              disabled={busy}
              value={mode}
              onChange={(e) => setMode(e.target.value)}
            >
              <option value="local">On device · digital PDF or CSV</option>
              <option value="ocr">On device · scanned PDF or image</option>
              {cloudAvailable({
                canReport: user.consent.reports,
                reportToken: user.token,
              }) && (
                <option value="cloud">
                  AWS Textract · upload to private storage
                </option>
              )}
            </select>
          </label>
          {mode === "cloud" && (
            <p>
              Choosing a file sends it to AWS. We request file deletion after
              processing. Textract can retain results for seven days.
            </p>
          )}
          <label>
            Choose a report
            <input
              type="file"
              disabled={busy || !!ticket}
              accept=".pdf,.jpg,.jpeg,.png,.csv"
              onChange={(e) => {
                upload(e.target.files[0]);
                e.target.value = "";
              }}
            />
          </label>
          <button type="button" disabled={busy} onClick={manual}>
            Enter manually
          </button>
        </>
      )}
      {busy && (
        <button type="button" onClick={() => controller.current.abort()}>
          Cancel processing
        </button>
      )}
      {ticket && !busy && (
        <button
          type="button"
          onClick={async () => {
            try {
              await cloud.remove(ticket);
              setTicket(null);
            } catch {
              setNote("Deletion unavailable. Retry or delete account data.");
            }
          }}
        >
          Retry cloud file deletion
        </button>
      )}
      {pending && !busy && (
        <button type="button" onClick={clear}>
          Discard unconfirmed report
        </button>
      )}
      {review && (
        <>
          <h3>{review.source} · unconfirmed</h3>
          <label>
            Report date
            <input
              type="date"
              value={date}
              max={todayIST()}
              onChange={(e) => setDate(e.target.value)}
            />
          </label>
          {review.unknown.map((line, i) => (
            <p key={i}>Unmatched · {line.text || String(line)}</p>
          ))}
          <div className="fields">
            {registry.map((r, i) => {
              const f = review.fields[i];
              return (
                <label key={r.name}>
                  {r.name} · {r.unit}
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={values[i] ?? ""}
                    onChange={(e) =>
                      setValues({ ...values, [i]: e.target.value })
                    }
                  />
                  {f?.rows.map((x, j) => (
                    <small key={j}>
                      Page {x.page} · {x.raw} {x.unit} ·{" "}
                      {x.range || "Range unknown"}{" "}
                      {Number.isFinite(x.confidence)
                        ? " · Confidence " + Math.round(x.confidence) + "%"
                        : ""}
                    </small>
                  ))}
                  <small>
                    {f?.rows.length
                      ? f.warning ||
                        (values[i] !== "" && Number(values[i]) === f.value
                          ? "Extracted"
                          : "Edited")
                      : "Manual"}
                  </small>
                </label>
              );
            })}
          </div>
          <button type="button" disabled={!agree} onClick={confirm}>
            I checked the results and date · confirm
          </button>
        </>
      )}
      <p role="status">{note}</p>
    </fieldset>
  );
}
