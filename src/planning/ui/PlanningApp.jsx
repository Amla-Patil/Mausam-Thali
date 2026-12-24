// Standalone 3-city planner at #planner. Demo inputs: the real profile and report screens are merged later.
import { useEffect, useRef, useState, useMemo } from "react";
import { useCityTime } from "../../useSky";
import { assess } from "../../planner.js";
import { sample } from "../../data.js";
import { cities } from "../cities.js";
import { allowedFestivals } from "../festivals.js";
import {
  validPlan,
  accept,
  emptyHistory,
  undo,
  undoBlocker,
} from "../history.js";
import { getPrices } from "../pricesAdapter.js";
import { lockKey, lockOf } from "../replan.js";
import { loadWeather, requestPlan } from "./api.js";
import Dashboard from "./Dashboard.jsx";
import Evidence from "./Evidence.jsx";
import Exercise from "./Exercise.jsx";
import Meals, { parsePantry } from "./Meals.jsx";
import Shopping from "./Shopping.jsx";
import WeatherScene from "./WeatherScene.jsx";
import "./planning.css";

const reports = {
  flagged: ["Sample report (some values out of range)", sample],
  inRange: ["Sample report (all in range)", [14, 30, 650, 70, 90, 3]],
};
const tabs = ["Dashboard", "Meals", "Exercise", "Shopping"];
export default function PlanningApp() {
  const [tab, setTab] = useState(tabs[0]);
  const [city, setCity] = useState("Pune");
  const [settings, setSettings] = useState({
    diet: "Veg",
    goal: "General health",
    report: "flagged",
    avoid: "",
    restricted: false,
    festival: "",
    budget: 0,
    household: 1,
    activeMinutes: 0,
  });
  const [rawFeed, setFeed] = useState(null);
  const [history, setHistory] = useState(emptyHistory);
  const result = history.current;
  const [prices, setPrices] = useState({
    prices: {},
    priceStatus: "estimate",
  });
  const [cart, setCart] = useState({
    quantities: {},
    pantry: {},
    purchased: [],
  });
  const [day, setDay] = useState(0);
  // Dishes the user pinned, by date and meal.
  const [locks, setLocks] = useState({});
  const [released, setReleased] = useState([]);
  const [paused, setPaused] = useState(false);
  const { clock, version } = useCityTime();
  const hour = Number(clock.slice(0, 2));
  const feed = useMemo(
    () =>
      rawFeed && {
        ...rawFeed,
        days: rawFeed.days.map((day, i) =>
          i ? day : { ...day, ...day.hours[hour] },
        ),
      },
    [rawFeed, hour],
  );
  // Inputs of the plan on screen, sent back so the next one can explain its changes.
  const shown = useRef(null);
  const exclude = [...new Set(parsePantry(settings.avoid))];
  const unknown = settings.avoid
    .split(",")
    .filter((x) => x.trim() && !parsePantry(x).length);
  const invalid = unknown.length > 0 || exclude.length > 10;
  const update = (change) => setSettings((s) => ({ ...s, ...change }));

  useEffect(() => {
    let active = true;
    loadWeather(city).then((f) => {
      if (active) setFeed({ ...f, city });
    });
    return () => {
      active = false;
    };
  }, [city, version]);

  useEffect(() => {
    let active = true;
    setPrices({ prices: {}, priceStatus: "estimate" });
    // The planning-only stack does not expose the main food API.
    let timer;
    async function refreshPrices() {
      const p = await getPrices(city);
      if (!active) return;
      setPrices(p);
      const ttl = Date.parse(p.expiresAt) - Date.now();
      timer = setTimeout(
        refreshPrices,
        Number.isFinite(ttl) ? Math.max(1000, Math.min(ttl, 21600000)) : 60000,
      );
    }
    refreshPrices();
    return () => {
      clearTimeout(timer);
      active = false;
    };
  }, [city, version]);

  const { diet, goal, report, restricted, festival, budget, activeMinutes } =
    settings;
  const excluded = exclude.join();
  const perPerson = budget ? budget / settings.household : 0;
  const basket = JSON.stringify(
    result?.plan?.map((d) => d.meals.map((m) => [m.items, m.weights])),
  );
  useEffect(
    () =>
      setCart((c) => ({ ...c, quantities: {}, purchased: [], leftovers: {} })),
    [basket, settings.household, city, feed?.days[0]?.date],
  );

  useEffect(() => {
    if (feed?.city !== city || invalid) return;
    let active = true;
    const rules = {
      diet,
      exclude: excluded ? excluded.split(",") : [],
      flagged: assess(reports[report][1]).flagged.length > 0,
    };
    requestPlan({
      restricted,
      profile: { diet, goal, city },
      values: reports[report][1],
      days: feed.days,
      options: {
        budget: perPerson,
        activeMinutes,
        festival,
        exclude: excluded ? excluded.split(",") : [],
      },
      previous: shown.current,
      locks,
    })
      .then((next) => {
        if (!active) return;
        if (next.released) {
          setReleased(next.released);
          setLocks((old) => {
            const kept = { ...old };
            for (const { key } of next.released) delete kept[key];
            return kept;
          });
        }
        const entry = {
          ...next,
          city,
          inputs: next.suppressed
            ? null
            : {
                city,
                days: feed.days,
                festival,
                ...(next.diff && { prices: next.diff.snapshot.prices }),
              },
          fetchedAt: feed.fetchedAt,
        };
        setHistory((old) => {
          const state = accept(old, entry, rules);
          // The next comparison starts from the plan actually on screen.
          shown.current = state.current.inputs;
          return state;
        });
      })
      .catch(() => {
        if (active)
          setHistory((old) => ({
            ...old,
            notice: "Could not re-plan, so your last plan is kept.",
          }));
      });
    return () => {
      active = false;
    };
  }, [
    feed,
    city,
    diet,
    goal,
    report,
    restricted,
    festival,
    perPerson,
    activeMinutes,
    invalid,
    excluded,
    locks,
  ]);

  function toggleLock(meal) {
    const key = lockKey(feed.days[day].date, meal.key);
    setReleased([]);
    setLocks(({ [key]: found, ...rest }) =>
      found ? rest : { ...rest, [key]: lockOf(meal) },
    );
  }

  function changeCity(next) {
    setCity(next);
    if (festival && !allowedFestivals(next).includes(festival))
      update({ festival: "" });
  }

  const today = feed?.days[0];
  const now = feed?.city === city && today;
  const ready = feed?.city === city && result?.city === city;
  // A health declaration hides a plan at once, without waiting for the next answer.
  const blocked = restricted || result?.suppressed;
  const pendingRules =
    !blocked &&
    ready &&
    !validPlan(result.plan, {
      diet,
      exclude,
      flagged: assess(reports[report][1]).flagged.length > 0,
    });

  const blocker =
    ready &&
    undoBlocker(
      history,
      {
        diet,
        exclude,
        flagged: assess(reports[report][1]).flagged.length > 0,
      },
      locks,
      feed.days,
    );
  function restore() {
    shown.current = history.previous.inputs;
    setHistory(undo);
  }

  return (
    <main className="planner">
      <header className="row">
        <div>
          <div className="eyebrow">Mausam Thali · demo</div>
          <h1>3-city planner</h1>
        </div>
        <a href="#">Back to the main app</a>
      </header>
      <div className="row">
        <div className="pcities" role="group" aria-label="City">
          {Object.values(cities).map((c) => (
            <button
              key={c.name}
              type="button"
              aria-pressed={city === c.name}
              onClick={() => changeCity(c.name)}
            >
              {c.name}
            </button>
          ))}
        </div>
        <button
          type="button"
          aria-pressed={paused}
          onClick={() => setPaused(!paused)}
        >
          {paused ? "Resume animation" : "Pause animation"}
        </button>
      </div>
      {now && (
        <WeatherScene
          city={city}
          source={feed.stale ? "Stale forecast" : feed.source}
          day={now}
          clock={clock}
          paused={paused}
        />
      )}
      <details className="card">
        <summary>Demo profile and report</summary>
        <div className="pfields">
          <label>
            Diet
            <select
              name="diet"
              value={diet}
              onChange={(e) => update({ diet: e.target.value })}
            >
              {["Veg", "Eggs", "Non-veg"].map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </label>
          <label>
            Goal
            <select
              name="goal"
              value={goal}
              onChange={(e) => update({ goal: e.target.value })}
            >
              {[
                "General health",
                "Build muscle",
                "Manage cholesterol",
                "Lose weight",
              ].map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </label>
          <label>
            Report values
            <select
              name="report"
              value={report}
              onChange={(e) => update({ report: e.target.value })}
            >
              {Object.entries(reports).map(([id, [title]]) => (
                <option key={id} value={id}>
                  {title}
                </option>
              ))}
            </select>
          </label>
          <label>
            Household servings
            <select
              name="household"
              value={settings.household}
              onChange={(e) => update({ household: Number(e.target.value) })}
            >
              {Array.from({ length: 10 }, (_, i) => (
                <option key={i}>{i + 1}</option>
              ))}
            </select>
          </label>
          <label>
            Active prep per meal
            <select
              name="prep"
              value={activeMinutes}
              onChange={(e) =>
                update({ activeMinutes: Number(e.target.value) })
              }
            >
              <option value="0">No preference</option>
              {[10, 15, 20, 30].map((n) => (
                <option value={n} key={n}>
                  {n} min target
                </option>
              ))}
            </select>
          </label>
          <label>
            Foods to avoid
            <input
              aria-invalid={invalid}
              value={settings.avoid}
              maxLength={300}
              placeholder="Peanuts, Til"
              onChange={(e) => update({ avoid: e.target.value })}
            />
          </label>
        </div>
        <label className="pinline">
          <input
            name="restricted"
            type="checkbox"
            checked={restricted}
            onChange={(e) => update({ restricted: e.target.checked })}
          />
          I have a medical condition, allergy, injury or pregnancy
        </label>
      </details>
      <div className="ptabs" role="group" aria-label="Views">
        {tabs.map((name) => (
          <button
            key={name}
            type="button"
            aria-pressed={tab === name}
            onClick={() => setTab(name)}
          >
            {name}
          </button>
        ))}
      </div>
      {invalid ? (
        <p role="alert" className="card">
          Planning paused.{" "}
          {unknown.length
            ? "Unknown food: " +
              unknown.join(", ") +
              ". Use exact catalogue names."
            : "Choose up to ten exclusions."}
        </p>
      ) : !ready || pendingRules ? (
        <p className="card" role="status">
          Loading {city}…
        </p>
      ) : tab === "Dashboard" ? (
        <>
          <Dashboard feed={feed} today={now} city={city} />
          <details>
            <summary>Safety checks and evaluation</summary>
            <Evidence />
          </details>
        </>
      ) : blocked ? (
        <section className="card stack" role="alert">
          <h2>Your plan is paused</h2>
          <p>
            {result.review?.[0] ??
              "Ask a clinician before following a personalised food or exercise plan."}
          </p>
        </section>
      ) : tab === "Meals" ? (
        <Meals
          result={result}
          leftovers={cart.leftovers || {}}
          setLeftovers={(key, count) =>
            setCart((c) => ({
              ...c,
              quantities: {},
              purchased: [],
              leftovers: { ...c.leftovers, [key]: count },
            }))
          }
          settings={{ ...settings, exclude }}
          update={update}
          city={city}
          restricted={restricted}
          day={day}
          setDay={setDay}
          date={feed.days[day].date}
          locks={locks}
          toggleLock={toggleLock}
          released={released}
          notice={history.notice}
          canUndo={Boolean(history.previous) && !blocker}
          undoHint={history.previous ? blocker : ""}
          onUndo={restore}
        />
      ) : tab === "Exercise" ? (
        <Exercise today={result.plan[0]} />
      ) : (
        <Shopping
          plan={result.plan}
          household={settings.household}
          cart={cart}
          setCart={setCart}
          prices={prices}
          budget={budget}
        />
      )}
      <footer>Food and fitness guidance, not medical advice.</footer>
    </main>
  );
}
