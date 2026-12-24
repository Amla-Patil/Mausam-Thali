import { auditCleanup } from "./cleanup.js";
import { useEffect, useRef, useState } from "react";
import { useApp } from "./ui";
import { API_BASE } from "./services.js";
import { respond, confirmedPatch } from "./assistant.js";
import { decision, modes, reasons, validRow } from "./assistantPolicy.js";

async function remote(access, token, method, request) {
  if (access)
    return access.request(
      request ? "/account/agent" : "/account/safety-log",
      method,
      request,
      token,
    );
  const res = await fetch(
    API_BASE.replace(/\/$/, "") + (request ? "/agent" : "/safety-log"),
    {
      method,
      cache: "no-store",
      redirect: "error",
      headers: {
        Authorization: "Bearer " + token,
        ...(request ? { "Content-Type": "application/json" } : {}),
      },
      body: request ? JSON.stringify(request) : undefined,
      signal: AbortSignal.timeout(9000),
    },
  );
  if (!res.ok) throw Error();
  return res.json();
}
const removeGuestLog = (id) => remote(null, id, "DELETE");
export function useAssistant(plan, access) {
  const [chat, setChat] = useState([]),
    [ai, setAi] = useState(false),
    [log, setLog] = useState([]),
    [pending, setPending] = useState(""),
    [status, setStatus] = useState("");
  const session = useRef({ epoch: 0 });
  function clearChat() {
    session.current.epoch++;
    setChat([]);
  }
  useEffect(() => {
    clearChat();
  }, [plan]);
  useEffect(() => {
    const timer = setInterval(
      () => setLog((old) => old.filter((x) => validRow(x))),
      30000,
    );
    return () => clearInterval(timer);
  }, []);
  const record = (row) =>
    setLog((old) => [row, ...old.filter((x) => validRow(x))].slice(0, 30));
  async function deleteAudit() {
    clearChat();
    setLog([]);
    setAi(false);
    setStatus("");
    const s = session.current;
    if (!s.token) return;
    setPending("Deleting decisions…");
    try {
      await s.inflight?.catch(() => {});
      if (!(await remote(access, s.token, "DELETE")).deleted) throw Error();
      s.token = null;
      setStatus("Session log deleted.");
    } catch {
      setStatus(
        "Cloud deletion unconfirmed. Retry here. Entries expire after 24 hours.",
      );
    } finally {
      setPending("");
    }
  }
  return {
    chat,
    setChat,
    ai,
    setAi,
    log,
    record,
    pending,
    setPending,
    status,
    setStatus,
    deleteAudit,
    guestJob: () => auditCleanup(session.current, removeGuestLog),
    clearChat,
    session,
  };
}
const suggestions = [
  "Why this breakfast?",
  "I'm out of paneer, swap it.",
  "Can I manage my weekly groceries within ₹800?",
  "Which ingredients contribute iron?",
  "Why is today's workout indoors?",
  "What changed after today's weather update?",
  "Can I stop my thyroid medicine if I eat methi?",
];
export function Assistant() {
  const c = useApp();
  const {
    chat,
    setChat,
    ai,
    setAi,
    log,
    record,
    pending,
    setPending,
    status,
    setStatus,
    deleteAudit,
    clearChat,
    session,
  } = c;
  const [text, setText] = useState("");
  const s = session.current,
    last = chat.at(-1);
  const offline = () =>
    navigator.onLine === false || location.protocol === "file:";
  const previous = chat
    .slice()
    .reverse()
    .find((t) => t.request)?.request?.input;
  async function ask(question, context = previous) {
    if (pending || !question.trim()) return;
    setText("");
    setStatus("");
    const epoch = s.epoch;
    const result = await respond(c, question, context, {
      offline: offline(),
      consent: ai && !!API_BASE && (!c.access || c.access.canAssist),
      send(request, tool) {
        setPending("Checking " + (tool || "safety decision") + "…");
        s.token ??= crypto.randomUUID();
        s.inflight = remote(c.access, s.token, "POST", request);
        return s.inflight;
      },
    });
    setPending("");
    if (epoch !== s.epoch) return;
    const { row } = result;
    record(row);
    setChat((old) => [
      ...old.slice(-7),
      { ...result, row, question, previous: context },
    ]);
  }
  function resolve(confirm) {
    const patch = confirmedPatch(c, last, confirm);
    const row =
      confirm && !patch
        ? decision("conflict")
        : decision(
            last.row.category,
            "rules",
            confirm ? "applied" : "cancelled",
          );
    record(row);
    setChat((old) => [
      ...old.slice(0, -1),
      { ...last, proposal: null, text: last.text + "\n" + reasons[row.reason] },
    ]);
    if (patch) {
      c.setOptions((o) => ({ ...o, ...patch }));
      setStatus("Confirmed. Check the updated plan and shopping quantities.");
    }
  }
  async function load() {
    const epoch = s.epoch;
    setPending("Reading decisions…");
    try {
      const { log: rows } = await remote(c.access, s.token, "GET");
      if (!Array.isArray(rows)) throw Error();
      if (epoch !== s.epoch) return;
      const current = rows.filter((x) => validRow(x)).slice(0, 30);
      current.reverse().forEach((x) => {
        if (!log.some((y) => y.time === x.time && y.category === x.category))
          record(x);
      });
      setStatus(current.length + " recent saved decisions in this session.");
    } catch {
      setStatus("Unable to read saved decisions. Try again.");
    } finally {
      setPending("");
    }
  }
  return (
    <details className="assistant">
      <summary>Ask the planner</summary>
      <small>
        {last ? modes[last.row.mode] : offline() ? modes.offline : modes.rules}{" "}
        · Answers from planner rules. Chat stays in this tab for up to eight
        turns and clears on plan changes.
      </small>
      {c.access && !c.access.canAssist && (
        <button className="link" onClick={() => c.go("Account")}>
          Review cloud AI consent in Account
        </button>
      )}
      {API_BASE && (!c.access || c.access.canAssist) && (
        <label className="aiConsent">
          <input
            type="checkbox"
            checked={ai}
            disabled={!!pending}
            onChange={(e) => setAi(e.target.checked)}
          />{" "}
          Allow cloud AI for this session. Send task, selected catalogue terms
          and plan availability to the API. Amazon Bedrock receives only task
          and tool arguments. Decision labels are saved for 24 hours. Questions
          and health records stay here.
        </label>
      )}
      <div className="pills">
        {suggestions.map((q) => (
          <button key={q} disabled={!!pending} onClick={() => ask(q)}>
            {q}
          </button>
        ))}
      </div>
      <div role="log" aria-label="Planner conversation" aria-live="polite">
        {chat.map((t, i) => (
          <div key={t.row.time + "-" + i}>
            <p className="bubble question">{t.question}</p>
            <div className="bubble">
              <small>
                {modes[t.row.mode]}
                {t.row.mode === "bedrock"
                  ? " · tool selection"
                  : t.row.mode === "unavailable"
                    ? " · rule-based answer"
                    : ""}{" "}
                · {t.row.tool || t.row.decision}
              </small>
              <p>{t.text}</p>
              <small>
                {t.source} · {reasons[t.row.reason]} ·{" "}
                {t.saved ? "Decision saved" : "Local decision"}
              </small>
              {t.row.decision !== "permitted" && (
                <button className="link" onClick={() => c.go("Doctors")}>
                  Clinician guide →
                </button>
              )}
              {t === last && t.row.mode === "unavailable" && (
                <button
                  className="link"
                  disabled={!!pending}
                  onClick={() => ask(t.question, t.previous)}
                >
                  Retry AI
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
      {last?.proposal && (
        <div className="notice">
          Apply this preview to the week? Shopping quantities may reset.
          <div className="pills">
            <button disabled={!!pending} onClick={() => resolve(true)}>
              Confirm change
            </button>
            <button disabled={!!pending} onClick={() => resolve(false)}>
              Cancel
            </button>
          </div>
        </div>
      )}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          ask(text);
        }}
      >
        <input
          aria-label="Ask the planner"
          placeholder="Ask about your plan"
          value={text}
          maxLength={250}
          onChange={(e) => setText(e.target.value)}
        />
        <button disabled={!!pending || !text.trim()}>Ask</button>
      </form>
      <button
        className="link"
        onClick={() => {
          clearChat();
          setText("");
          setStatus("");
        }}
      >
        Clear conversation
      </button>
      <div role="status">{pending || status}</div>
      <details>
        <summary>Safety Log · {log.length}</summary>
        <small>
          Last 30 decisions in this session, up to 24 hours. Confirmation
          decisions stay on this device. These checks can miss requests.
        </small>
        <div className="pills">
          {s.token && (
            <button disabled={!!pending} onClick={load}>
              Refresh saved decisions
            </button>
          )}
          <button
            disabled={!!pending}
            onClick={() => {
              setText("");
              deleteAudit();
            }}
          >
            Delete log and conversation
          </button>
        </div>
        {log
          .filter((x) => validRow(x))
          .map((x, i) => (
            <div className="audit" key={i}>
              <b>
                {x.decision} · {x.tool || x.category}
              </b>{" "}
              · {new Date(x.time).toLocaleString()}
              <br />
              {reasons[x.reason]}
              <br />
              <small>
                {modes[x.mode]} · {x.category} · policy {x.policyVersion}
              </small>
            </div>
          ))}
      </details>
    </details>
  );
}
