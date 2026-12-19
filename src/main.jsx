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
import {
  getWeather,
  API_BASE,
  sampleWeather,
  extractReport,
  parseReportCSV,
} from "./services";
import logo from "./assets/logo.svg";
import "./styles.css";
import "./seasons.css";
import WeatherCanvas from "./WeatherCanvas";
import { useSeasons, SeasonPicker } from "./Seasons";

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

function App({ fresh, onReset }) {
  const [page, setPage] = useState(fresh ? "Profile" : "Today");
  const [profile, setProfile] = useState(fresh ? empty : initial);
  const [report, setReport] = useState({
    numbers: fresh ? Array(6).fill(null) : sample,
    confirmed: !fresh,
    demo: !fresh,
  });
  const [busy, setBusy] = useState(false);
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
  const results = useMemo(
    () => assess(numbers, options.ranges),
    [numbers, options.ranges],
  );
  const source =
    smog || cold || scenario !== "forecast" || preview !== null
      ? "Simulation"
      : feed.source;
  const basePlan = useMemo(() => {
    if (!confirmed || busy) return [];
    return buildPlan(profile, numbers, days, swaps, options);
  }, [confirmed, busy, profile, numbers, days, swaps, options]);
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
  const studio = useStudio(plan);
  useEffect(() => {
    document.documentElement.classList.toggle("dark", dark);
  }, [dark]);
  useEffect(() => {
    window.scrollTo(0, 0);
    heading.current?.focus({ preventScroll: true });
  }, [page]);
  function draft(numbers, demo = false, note = "") {
    if (demo) setOptions((o) => ({ ...o, ranges: [] }));
    setReport({ numbers, confirmed: false, demo });
    setMessage(note);
    setChecked(new Set());
    setSwaps({});
    setPicks({});
    setDay(0);
  }
  async function load(file) {
    if (busy) return;
    setMessage("");
    setBusy(true);
    try {
      if (file?.name.toLowerCase().endsWith(".csv")) {
        if (file.size > 16384) throw Error("Choose a CSV under 16 KB.");
        const parsed = parseReportCSV(await file.text());
        setOptions((o) => ({ ...o, ranges: [] }));
        draft(parsed, false, "Six values imported locally. Verify them below.");
      } else {
        if (
          file &&
          !file.type.startsWith("image/") &&
          file.type !== "application/pdf"
        )
          throw Error("Choose a CSV, photo or PDF.");
        const fake = await extractReport();
        setOptions((o) => ({ ...o, ranges: [] }));
        draft(
          fake,
          true,
          "Simulation complete. These are fictional sample values.",
        );
      }
    } catch (e) {
      setMessage(e.message + " Previous values unchanged.");
    } finally {
      setBusy(false);
    }
  }
  function confirm() {
    if (!results.complete || busy) return;
    setReport({ ...report, confirmed: true });
    setMessage("");
    setPage("Today");
  }
  const seasons = useSeasons(days[0], time);
  const api = {
    ...studio,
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
      setProfile(p);
      setChecked(new Set());
      setSwaps({});
      setPicks({});
      setPage("Report");
    },
    numbers,
    confirmed,
    demo,
    results,
    draft,
    load,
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
  const Screen = screens[page];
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
              <button className="chip" onClick={() => setPage("Report")}>
                <Icon name="Report" size={16} />
                {demo
                  ? "Sample report"
                  : confirmed
                    ? "Confirmed report"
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
            ) : confirmed && !busy && results.complete ? (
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
              </section>
            ) : (
              <section className="card stack">
                <h2>
                  {busy ? "Reading sample…" : "Finish setting up your plan"}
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
          <button
            className="link"
            onClick={() =>
              setModal({
                title: "Delete my data?",
                body: "Clear your profile, report, shopping list and session from this tab. If enabled, API decision logs expire after 24 hours.",
                action: onReset,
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
  const [id, setId] = useState(0);
  return <App key={id} fresh={id > 0} onReset={() => setId((n) => n + 1)} />;
}
createRoot(document.getElementById("root")).render(<Session />);
