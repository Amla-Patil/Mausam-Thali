import { cleanupQueue } from "./cleanup.js";
import { reviewComplete } from "./reports/document.js";
import { blank, measurementsOf } from "./biomarkers.js";
import { Account, History } from "./Account.jsx";
import { useAccount } from "./useAccount.js";
import { accessFor } from "./accountAuth.js";
import { useReportImport } from "./reports/useReportImport";
import { HealthSummary } from "./HealthPreferences";
import { evaluateHealth } from "./healthSafety";
import { createBrowser } from "./Recipes";
import { applyRecipes } from "./recipePlan";
import { priceOptions } from "./services.js";
import { Studio, useStudio } from "./Studio";
import { atHour, puneClock } from "./conditions";
import { dateAt } from "../aws/weather/provider.mjs";
import { createRoot } from "react-dom/client";
import { useState, useEffect, useRef, useMemo } from "react";
import { Context, Icon, Warning, Modal } from "./ui";
import { Today, Move, Week } from "./Plans";
import { Doctors, Profile, Report } from "./Health";
import { assess, buildPlan } from "./planner";
import { sample } from "./data";
import { fmt } from "./shopping";
import { getWeather, API_BASE, sampleWeather } from "./services";
import logo from "./assets/logo.svg";
import "./styles.css";
import "./seasons.css";
import WeatherCanvas from "./WeatherCanvas";
import { useSeasons, SeasonPicker } from "./Seasons";
import PlanningApp from "./planning/ui/PlanningApp.jsx";

const screens = { Today, "Week plan": Week, Move, Report, Doctors, Profile };
const initial = {
  age: 32,
  height: 165,
  weight: 60,
  diet: "Veg",
  goal: "General health",
  city: "Pune",
};
const empty = { ...initial, age: "", height: "", weight: "" };

function useForecast() {
  const [online, setOnline] = useState(
    Boolean(API_BASE) || window.location.protocol.startsWith("http"),
  );
  const [stamp, setStamp] = useState(() => dateAt(Date.now()));
  useEffect(() => {
    function tick() {
      setStamp(dateAt(Date.now()));
    }
    const midnight = setInterval(tick, 30000);
    const refresh = setInterval(() => setVersion((v) => v + 1), 30 * 60000);
    function resume() {
      if (!document.hidden) {
        tick();
        setVersion((v) => v + 1);
      }
    }
    document.addEventListener("visibilitychange", resume);
    return () => {
      clearInterval(midnight);
      clearInterval(refresh);
      document.removeEventListener("visibilitychange", resume);
    };
  }, []);

  const [feed, setFeed] = useState(() => ({
    days: sampleWeather(),
    source: "Sample",
  }));
  const [loading, setLoading] = useState(Boolean(API_BASE));
  const [version, setVersion] = useState(0);
  useEffect(() => {
    if (!online) {
      setLoading(false);
      setFeed({ days: sampleWeather(), source: "Sample" });
      return;
    }
    let active = true;
    setLoading(true);
    getWeather(API_BASE || "direct").then((result) => {
      if (active) {
        setFeed(result);
        setLoading(false);
      }
    });
    return () => {
      active = false;
    };
  }, [version, online, stamp]);
  return {
    feed,
    loading,
    online,
    setOnline,
    refresh: () => setVersion((v) => v + 1),
  };
}

function App({ fresh, onReset, account, cleanup }) {
  const access = accessFor(account.user);
  const [savedDraft, setSavedDraft] = useState(null);
  const [page, setPage] = useState(
    account.user || account.notice ? "Account" : fresh ? "Profile" : "Today",
  );
  const [profile, setProfile] = useState(fresh ? empty : initial);
  const [report, setReport] = useState({
    numbers: fresh ? blank() : sample,
    confirmed: !fresh,
    fixture: !fresh,
    demo: !fresh,
  });

  const [message, setMessage] = useState("");
  const [smog, setSmog] = useState(false),
    [cold, changeCold] = useState(false);
  const [scenario, changeScenario] = useState("forecast");
  const [swaps, setSwaps] = useState({});
  function setCold(enabled) {
    changeCold(enabled);
    if (enabled) changeScenario("forecast");
  }
  function setScenario(value) {
    changeScenario(value);
    changeCold(false);
  }
  const [readFood] = useState(() => createBrowser());
  const [picks, setPicks] = useState({});
  function chooseRecipe(slot, recipe) {
    setPicks((prev) => ({ ...prev, [slot]: recipe }));
    setChecked(new Set());
  }
  function swap(day, slot) {
    const id = day + "-" + slot;
    chooseRecipe(id, null);
    setSwaps((prev) => ({
      ...prev,
      [id]: ((plan[day].meals[slot].swap || 0) + 1) % 3,
    }));
  }
  const [day, setDay] = useState(0),
    [checked, setChecked] = useState(new Set());
  const [dark, setDark] = useState(false),
    [modal, setModal] = useState(null);
  const heading = useRef(null);
  const { feed, loading, refresh, online, setOnline } = useForecast();
  const [clock, setClock] = useState(puneClock);
  const [preview, setPreview] = useState(null);
  useEffect(() => {
    const tick = () => setClock(puneClock());
    const timer = setInterval(tick, 10000);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, []);
  const time =
    preview === null ? clock : String(preview).padStart(2, "0") + ":00";
  const hour = time.slice(0, 2);
  const days = useMemo(
    () => atHour(feed.days, hour, smog, cold, scenario),
    [feed, hour, smog, cold, scenario],
  );

  const { numbers, confirmed, demo } = report;
  const [options, setOptions] = useState({
    ranges: [],
    budget: 0,
    festival: "",
    exclude: [],
    prices: {},
  });
  useEffect(() => {
    if (!API_BASE) return;
    const c = new AbortController();
    let timer;
    async function refresh() {
      let delay = 300000;
      let next = { prices: {}, priceStatus: "estimate" };
      try {
        const response = await fetch(API_BASE.replace(/\/$/, "") + "/prices", {
          signal: AbortSignal.any([c.signal, AbortSignal.timeout(13000)]),
        });
        if (!response.ok) throw Error();
        const data = await response.json();
        next = priceOptions(data);
        delay = Math.max(
          1000,
          Math.min(21600000, Date.parse(data.expiresAt) - Date.now()),
        );
      } catch {
        if (c.signal.aborted) return;
        console.warn(
          JSON.stringify({ event: "mandi", stage: "frontend_fallback" }),
        );
      }
      if (c.signal.aborted) return;
      setOptions((o) => ({ ...o, ...next }));
      timer = setTimeout(refresh, delay);
    }
    refresh();
    return () => {
      clearTimeout(timer);
      c.abort();
    };
  }, []);
  const importer = useReportImport(draft, setOptions, access);
  const [previous, setPrevious] = useState([]);
  const [testDate, setTestDate] = useState("");
  const [added, setAdded] = useState([]);
  const [reviewed, setReviewed] = useState({});
  const [personal, setPersonal] = useState(fresh);
  const [expanded, setExpanded] = useState(false);
  const visible = numbers.flatMap((v, i) =>
    v != null || importer.review?.fields[i]?.rows.length || added.includes(i)
      ? [i]
      : [],
  );
  const unresolved =
    !!(importer.issue && !importer.review) ||
    !reviewComplete(importer.review, numbers, reviewed) ||
    added.some((i) => numbers[i] == null);
  const current = { date: testDate, measurements: measurementsOf(numbers) };
  const plannerValues = useMemo(
    () =>
      report.wellness
        ? { wellness: true }
        : {
            reports: [
              ...previous.map((x) => x.record),
              { date: testDate, measurements: measurementsOf(numbers) },
            ],
          },
    [report, testDate, previous],
  );
  const results = useMemo(
    () => assess(plannerValues, options.ranges),
    [plannerValues, options.ranges],
  );
  const source =
    smog || cold || scenario !== "forecast" || preview !== null
      ? "Simulation"
      : feed.source;

  const busy = !!importer.stage;
  const basePlan = useMemo(() => {
    if (!confirmed || busy || unresolved) return [];
    return buildPlan(profile, plannerValues, days, swaps, options);
  }, [
    confirmed,
    busy,
    unresolved,
    profile,
    plannerValues,
    days,
    swaps,
    options,
  ]);
  const plan = useMemo(
    () =>
      applyRecipes(
        basePlan,
        picks,
        profile.diet,
        options,
        results,
        profile.health,
      ),
    [basePlan, picks, profile.diet, options, results, profile.health],
  );
  const studio = useStudio(plan, access);
  useEffect(() => {
    document.documentElement.classList.toggle("dark", dark);
  }, [dark]);
  useEffect(() => {
    window.scrollTo(0, 0);
    heading.current?.focus({ preventScroll: true });
  }, [page]);
  function draft(numbers, demo = false, note = "") {
    if (numbers.every((v) => v === null) && !demo && note === "import") {
      setAdded([]);
      setTestDate("");
      setReviewed({});
      setExpanded(false);
    }
    if (demo && note) {
      setTestDate("");
      setReviewed({});
      setExpanded(false);
      setAdded([]);
      setOptions((o) => ({ ...o, ranges: [] }));
    }
    setReport({ numbers, confirmed: false, demo, fixture: demo && !!note });
    setMessage(note === "import" ? "" : note);
    setChecked(new Set());
    setSwaps({});
    setPicks({});
    setDay(0);
  }
  function confirm() {
    if (!results.ready || busy || unresolved || report.wellness) return;
    importer.release();
    setReport({ ...report, confirmed: true });
    setMessage("");
    setPage("Today");
  }
  const seasons = useSeasons(days[0], time);
  function confirmErase() {
    setModal({
      title: "Delete all application data?",
      body: "This deletes profile, history, permissions, linked uploads and account decisions. The login stays active. Textract results have separate seven-day retention.",
      action: async () => {
        setModal({
          title: "Deleting data…",
          body: "Waiting for cloud confirmation.",
        });
        if (busy) importer.cancel();
        try {
          await account.erase();
        } catch {
          setModal({
            title: "Deletion unconfirmed",
            body: "Some records may remain. Reconnect and retry Delete all application health data.",
          });
        }
      },
    });
  }
  const api = {
    account: { ...account, confirmErase },
    access,
    savedDraft,
    cancelDraft: () => {
      setSavedDraft(null);
      setPage("Account");
    },
    reviewSaved: (saved) => {
      setSavedDraft(saved);
      setPage("Profile");
    },
    ...studio,
    picks,
    safety: evaluateHealth(profile.health, profile.diet, options.exclude),
    readFood,
    chooseRecipe,
    basePlan,
    options,
    setOptions,
    scenario,
    setScenario,
    swap,
    swaps,
    online,
    setOnline,
    days,
    time,
    preview,
    setPreview,
    seasons,
    page,
    go: setPage,
    profile,
    saveProfile: (p) => {
      if (savedDraft) {
        setOptions((o) => ({
          ...o,
          ...savedDraft.meals,
          exclude: [
            ...new Set([...o.exclude, ...(savedDraft.meals?.exclude ?? [])]),
          ],
          budget: savedDraft.budget ?? o.budget,
        }));
        setSavedDraft(null);
      }
      setPersonal(true);
      if (demo) {
        importer.reset();
        setAdded([]);
        setExpanded(false);
        setReviewed({});
        setTestDate("");
        draft(
          blank(),
          false,
          "Sample results cleared. Enter your results or continue without a report.",
        );
      }
      setProfile(p);
      setChecked(new Set());
      setSwaps({});
      setPicks({});
      setPage("Report");
    },
    numbers: results.numbers,
    editNumbers: numbers,
    plannerValues,
    visible,
    expanded,
    setExpanded,
    personal,
    previous,
    unresolved,
    reviewed,
    setReviewed,
    testDate,
    changeDate: (date) => {
      setTestDate(date);
      draft(numbers, demo);
    },
    addTest: (i) => {
      setAdded((a) => [...a, i]);
      draft(
        [...blank()].map((_, j) => numbers[j] ?? null),
        demo,
      );
    },
    clearReports: () => {
      setPrevious([]);
      setTestDate("");
      setAdded([]);
      setReviewed({});
      setExpanded(false);
      importer.clear();
    },
    wellness: () => {
      if (
        !visible.length &&
        !previous.length &&
        !importer.review &&
        !busy &&
        !importer.issue
      ) {
        setReport({
          numbers: blank(),
          wellness: true,
          confirmed: true,
          demo: false,
        });
        setPage("Today");
      }
    },
    appendReport: () => {
      if (
        !confirmed ||
        demo ||
        !testDate ||
        !visible.length ||
        previous.length >= 11 ||
        results.serious.length
      )
        return;
      setPrevious([
        ...previous,
        {
          record: current,
          label: importer.review?.documentName || "Manual",
          unknown: importer.review?.unknown,
        },
      ]);
      setAdded([]);
      setTestDate("");
      setReviewed({});
      setExpanded(false);
      importer.reset();
      draft(blank());
    },
    confirmed,
    demo,
    demoCheck: demo && report.fixture && !personal && !account.user,
    results,
    draft,
    importer,
    confirm,
    busy,
    message,
    modal,
    setModal,
    feed,
    loading,
    refresh,
    source,
    smog,
    cold,
    setSmog,
    setCold,
    day,
    setDay,
    checked,
    setChecked,
    plan,
  };
  const Screen =
    page === "Account"
      ? Account
      : page === "Health History"
        ? History
        : screens[page];
  const gated = ["Today", "Move", "Week plan"].includes(page) && !plan.length;
  return (
    <Context.Provider value={api}>
      <WeatherCanvas
        theme={seasons.theme}
        page={page}
        paused={seasons.paused}
      />
      <aside>
        <div className="brand">
          <img width="41" height="41" src={logo} alt="" />
          Mausam Thali
        </div>
        <span className="chip">
          {demo ? "Demo" : confirmed ? "Confirmed" : "Setup"}
        </span>
        <nav aria-label="Main">
          {Object.keys(screens).map((name) => (
            <button
              key={name}
              aria-current={page === name ? "page" : undefined}
              onClick={() => setPage(name)}
            >
              <Icon name={name} />
              {name}
            </button>
          ))}
        </nav>
        <div className="sidefoot">
          ❄　Winter edition
          <br />
          　　Pune, Maharashtra
        </div>
      </aside>
      <div id="shell">
        <main>
          <header className="row">
            <div>
              <div className="eyebrow">
                {fmt(0, { weekday: "long", day: "numeric", month: "long" })}
              </div>
              <h1 ref={heading} tabIndex={-1}>
                {page === "Today" ? "Today’s plan" : page}
              </h1>
            </div>
            <div className="tools">
              <button
                className="link accountLink"
                onClick={() => setPage("Account")}
              >
                {account.user
                  ? "Account"
                  : account.configured
                    ? "Guest / Sign in"
                    : "Guest"}{" "}
                · {account.connected ? "Online" : "Offline"}
              </button>
              <button className="chip" onClick={() => setPage("Report")}>
                <Icon name="Report" size={16} />
                {demo
                  ? "Sample report"
                  : confirmed
                    ? report.wellness
                      ? "General wellness"
                      : "Confirmed report"
                    : "Review report"}
              </button>
              <button
                className="icon"
                aria-label="Toggle dark mode"
                aria-pressed={dark}
                onClick={() => setDark(!dark)}
              >
                <Icon name="moon" />
              </button>
            </div>
          </header>
          <SeasonPicker />
          {["Report", "Today", "Move", "Week plan"].includes(page) && (
            <HealthSummary
              health={profile.health}
              diet={profile.diet}
              exclude={options.exclude}
            />
          )}
          {gated ? (
            results.serious.length ? (
              <>
                <Warning />
                {page === "Today" && <Studio />}
              </>
            ) : confirmed && !busy && results.ready ? (
              <section className="card stack">
                <h2>Planning paused</h2>
                <p>
                  No complete week meets the current restrictions or review
                  requirements. Ask your clinician or dietitian to review them.
                  No exclusions have been relaxed.
                </p>
                <button onClick={() => setPage("Profile")}>
                  Review profile
                </button>
                {options.exclude.length > 0 && (
                  <button
                    onClick={() => setOptions((o) => ({ ...o, exclude: [] }))}
                  >
                    Clear Plan studio preferences only
                  </button>
                )}
                <Studio />
              </section>
            ) : (
              <section className="card stack">
                <h2>
                  {busy ? "Processing report…" : "Finish setting up your plan"}
                </h2>
                <button onClick={() => setPage("Report")}>
                  Review and confirm values →
                </button>
              </section>
            )
          ) : (
            <Screen />
          )}
        </main>
        <footer>
          Food and fitness guidance, not medical advice.
          <a href="#planner">3-city planner</a>
          <button
            className="link"
            onClick={
              account.user
                ? confirmErase
                : () =>
                    setModal({
                      title: "Delete my data?",
                      body: "Clear this tab’s profile, report and shopping list. Cloud cleanup is requested if needed. Textract retains results for seven days. Optional decision logs expire after 24 hours.",
                      action: () => {
                        void cleanup.add(
                          studio.guestJob(),
                          importer.guestJob(),
                        );
                        onReset();
                      },
                    })
            }
          >
            Delete my data
          </button>
        </footer>
      </div>
      {modal && <Modal />}
    </Context.Provider>
  );
}
// Remounting discards all personal state and isolates late async responses.
function Session() {
  const account = useAccount();
  const [status, setStatus] = useState("");
  const [cleanup] = useState(() => cleanupQueue(setStatus));
  if (account.deleting)
    return (
      <main className="card" role="status">
        {account.deleting === "pending" ? (
          "Local data cleared. Waiting for cloud deletion…"
        ) : (
          <>
            Cloud deletion unconfirmed. Reconnect and retry for this account.
            <button onClick={account.erase}>Retry account deletion</button>
            <button onClick={() => account.leave(false)}>
              Clear session without confirming deletion
            </button>
          </>
        )}
      </main>
    );
  if (account.loading) return <main role="status">Verifying sign-in…</main>;
  return (
    <>
      {!account.user && status && (
        <section className="card" role="status">
          {status === "pending" ? (
            "Local data cleared. Cloud deletion is pending."
          ) : status === "failed" ? (
            <>
              Local data cleared. Cloud deletion unconfirmed. Reconnect and
              retry before closing this tab.{" "}
              <button onClick={cleanup.retry}>Retry cloud deletion</button>
            </>
          ) : (
            <>
              Cloud deletion confirmed.{" "}
              <button onClick={() => setStatus("")}>Dismiss</button>
            </>
          )}
        </section>
      )}
      <App
        cleanup={cleanup}
        key={account.revision}
        fresh={account.revision > 0}
        account={account}
        onReset={account.reset}
      />
    </>
  );
}
// #planner is a separate entry. Switching reloads so neither side keeps the other's state.
window.addEventListener("hashchange", () => window.location.reload());
createRoot(document.getElementById("root")).render(
  window.location.hash === "#planner" ? <PlanningApp /> : <Session />,
);
