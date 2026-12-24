import { LocationSearch, nearby } from "./Location";
import { useEffect, useRef, useState } from "react";
import { cities, getCity } from "../planning/cities";
import { dateAt } from "../../aws/weather/provider.mjs";
import { useCityTime, useSky } from "../useSky";
import WeatherCanvas from "../WeatherCanvas";
import Landscape from "../Landscape";
import logo from "../assets/logo.svg";
import Reports from "./Reports";
import Week from "./Week";
import { isConsent } from "../accountAuth";
import { cloudAvailable } from "../reports/cloud";

const blank = {
  city: "",
  diet: "",
  goal: "",
  minutes: "",
  budget: "",
  servings: "",
  health: {},
  rates: {},
  reports: [],
};
const failures = {
  STALE: "Your saved week changed or expired. Reload it before continuing.",
  ALTERNATIVE:
    "No different meal meeting that request was verified. Your plan is unchanged.",
  INPUT: "Check your selections and confirmed report dates.",
  WEATHER: "Current weather is unavailable. Try again later.",
  CONSENT: "Review your permissions before continuing.",
  REVIEW:
    "Planning paused. Check exclusions and results with a qualified clinician or dietitian before proceeding.",
  LIMIT: "Please wait a minute before trying again.",
  NO_MODEL: "Meal generation is unavailable.",
  MODEL: "The proposed week failed its checks. No new plan was saved.",
};
const list = (text) =>
  text
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean);
const time = (stamp) =>
  new Date(stamp).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" });
function Sky({ feed, clock, limited }) {
  const [paused, pause] = useState(false);
  const day = feed.days[0],
    now = { ...day, ...day.hours[Number(clock.slice(0, 2))] };
  const theme = useSky(now, clock, paused);
  const inside =
    feed.stale ||
    now.aqi == null ||
    now.aqi > 100 ||
    ["mist", "rain", "snow"].includes(theme) ||
    now.temp >= 35;
  return (
    <>
      <WeatherCanvas page="kitchen" theme={theme} paused={paused} />
      <div className="hero">
        <Landscape theme={theme} />
        <section>
          <b>
            {feed.city} · {clock} IST
          </b>
          <div className="temp">{now.temp}°C</div>
          <p>
            US AQI {now.aqi ?? "unavailable"} · Humidity{" "}
            {now.humidity == null ? "unavailable" : now.humidity + "%"} · Rain{" "}
            {now.rainfall == null ? "unavailable" : now.rainfall + " mm"}
          </p>
          <div>
            Sunrise {day.sunrise} · Sunset {day.sunset}
          </div>
        </section>
      </div>
      <div className="bar">
        <small>
          {feed.stale ? "Stale · " : ""}Open-Meteo and CAMS ·{" "}
          {time(feed.fetchedAt)} IST
        </small>
        <button onClick={() => pause(!paused)}>
          {paused ? "Resume" : "Pause"} animation
        </button>
      </div>
      <p>
        {limited
          ? "Ask a qualified clinician about suitable movement."
          : inside
            ? "Choose gentle movement indoors in clean air if appropriate."
            : clock < day.sunrise || clock >= day.sunset
              ? "Consider a short walk during daylight after checking local conditions."
              : "Consider an easy walk if conditions are safe for you."}
      </p>
      <details>
        <summary>Seven-day forecast</summary>
        {feed.days.map((d) => (
          <p key={d.date}>
            {d.date} · {Math.min(...d.hours.map((h) => h.temp))}–
            {Math.max(...d.hours.map((h) => h.temp))}°C · noon US AQI{" "}
            {d.hours[12].aqi ?? "unavailable"}
          </p>
        ))}
      </details>
    </>
  );
}
function validFeed(f, city) {
  return (
    f?.city === city &&
    f.scale === "US AQI" &&
    Date.now() - Date.parse(f.fetchedAt) < 10800000 &&
    Date.now() - Date.parse(f.fetchedAt) >= -300000 &&
    f.days?.length === 7 &&
    f.days.every(
      (d, i) =>
        d.date === dateAt(Date.now(), i) &&
        d.hours?.length === 24 &&
        d.hours.every(
          (h) => Number.isFinite(h.temp) && Number.isInteger(h.code),
        ) &&
        d.sunrise &&
        d.sunset,
    )
  );
}
function signature(f, rates) {
  return JSON.stringify([
    f.days.map((d) => [
      d.date,
      ...[8, 13, 16, 19].map((i) => {
        const h = d.hours[i];
        return [
          Math.round(h.temp / 4),
          h.code,
          h.aqi == null ? -1 : h.aqi > 100,
        ];
      }),
    ]),
    rates,
  ]);
}
export function Kitchen({ account }) {
  const { user } = account;
  const [p, set] = useState(blank),
    [workspace, show] = useState(null),
    [saved, save] = useState(false);
  const [locks, pin] = useState([]),
    [pending, setPending] = useState(false),
    [busy, wait] = useState(false),
    [loading, load] = useState(true),
    [notice, tell] = useState(""),
    [consent, permit] = useState(user.consent),
    [confirm, approve] = useState(false),
    [feed, weather] = useState(null),
    [market, prices] = useState({}),
    [changed, warn] = useState(false),
    [checking, check] = useState(false),
    [locationNote, locate] = useState("");
  const { version, clock, refresh } = useCityTime();
  const previous = useRef(null),
    city = p.city;
  const [resetKey, bump] = useState(0);
  function selectCity(city) {
    update({ city, rates: {} });
    weather(null);
    prices({});
    locate("");
    refresh();
  }
  const update = (patch) => {
    set((old) => ({ ...old, ...patch }));
    approve(false);
    show(null);
    tell("");
  };
  function restore(w) {
    show(w);
    save(!!w);
    set(w?.profile || blank);
    pin(w?.plan.meals.flatMap((m, i) => (m.locked ? [i] : [])) || []);
    approve(false);
    bump((x) => x + 1);
  }
  async function read() {
    load(true);
    try {
      const response = await user.api("/consumer");
      restore(response.workspace);
      tell("");
    } catch {
      tell("Unable to open your saved week. Try loading it again.");
    } finally {
      load(false);
    }
  }
  useEffect(() => {
    read();
  }, []);
  useEffect(() => {
    let active = true;
    if (!getCity(city)) {
      weather(null);
      prices({});
      check(false);
      return;
    }
    check(true);
    Promise.all([
      user.api("/weather?city=" + city.toLowerCase()).catch(() => null),
      user
        .api("/consumer", "POST", { action: "market", city })
        .catch(() => null),
    ]).then(([data, quotes]) => {
      if (!active) return;
      const valid = validFeed(data, city);
      weather(
        valid
          ? {
              ...data,
              stale:
                data.stale || Date.now() - Date.parse(data.fetchedAt) > 2700000,
            }
          : null,
      );
      const rates = quotes?.rates || {};
      prices(rates);
      if (valid) {
        const stamp = signature(data, rates);
        if (previous.current && stamp !== previous.current) warn(true);
        previous.current = stamp;
      }
      check(false);
    });
    return () => {
      active = false;
    };
  }, [city, version, user.api]);
  useEffect(() => {
    if (!feed) return;
    return () => {
      const root = document.documentElement;
      root.classList.remove("dark");
      for (const k of ["scene", "phase", "haze", "motion", "dusk"])
        delete root.dataset[k];
    };
  }, [feed?.city]);
  function locateCity() {
    if (!navigator.geolocation)
      return locate("Location permission unavailable. Select a city.");
    locate("Checking location…");
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        const match = nearby(coords.latitude, coords.longitude);
        if (match) {
          update({ city: match.name, rates: {} });
          weather(null);
          prices({});
          refresh();
          locate("Confirm your city below. Coordinates stay on this device.");
        } else
          locate("Outside the supported city areas. No city was substituted.");
      },
      () => locate("Location unavailable. Select a supported city."),
      { timeout: 8000 },
    );
  }
  async function generate(e) {
    e.preventDefault();
    if (
      busy ||
      !confirm ||
      pending ||
      !consent.ai ||
      !active ||
      checking ||
      feed.stale
    )
      return;
    wait(true);
    tell("");
    try {
      const profile = {
        ...p,
        minutes: Number(p.minutes),
        budget: Number(p.budget),
        servings: Number(p.servings),
        confirmed: true,
      };
      const result = await user.api("/consumer", "POST", {
        action: "generate",
        mode: e.nativeEvent.submitter?.value === "fresh" ? "fresh" : "adapt",
        profile,
        locks,
        save: consent.history,
      });
      if (
        result.workspace?.plan?.meals?.length !== 28 ||
        result.saved !== consent.history
      )
        throw Error();
      show(result.workspace);
      save(result.saved);
      pin(result.workspace.plan.meals.flatMap((m, i) => (m.locked ? [i] : [])));
      warn(false);
      tell(
        result.saved
          ? "Your week is saved."
          : "Your week is available until you leave this session.",
      );
    } catch (err) {
      tell(
        failures[err.code] ||
          "Unable to generate a verified week. Check your saved week before retrying.",
      );
    } finally {
      wait(false);
    }
  }
  async function swap(index, id, version) {
    if (
      busy ||
      pending ||
      locks.includes(index) ||
      !saved ||
      !consent.history ||
      !consent.ai
    )
      throw Error();
    wait(true);
    tell("");
    try {
      const result = await user.api("/consumer", "POST", {
        action: "swapRecipe",
        index,
        id,
        version,
        createdAt: workspace.createdAt,
      });
      if (
        !result.saved ||
        result.workspace?.plan?.meals?.[index]?.recipe?.id !== id
      )
        throw Error();
      show(result.workspace);
      tell("Recipe saved. Shopping quantities and available totals updated.");
    } finally {
      wait(false);
    }
  }
  async function revise(action, index, intent) {
    if (
      busy ||
      !saved ||
      pending ||
      !workspace ||
      !consent.ai ||
      !consent.history
    )
      return;
    if (
      action === "undo" &&
      !window.confirm("Restore the previous saved week and its settings?")
    )
      return;
    wait(true);
    try {
      const response = await user.api("/consumer", "POST", {
        action,
        index,
        intent,
        createdAt: workspace.createdAt,
        save: true,
        locks,
      });
      if (response?.workspace?.plan?.meals?.length !== 28 || !response.saved)
        throw Error();
      if (action === "undo") restore(response.workspace);
      else show(response.workspace);
      tell(
        action === "undo"
          ? "Previous week restored. Check the observation dates."
          : "Replacement saved. Review the changes below.",
      );
    } catch (e) {
      tell(
        failures[e.code] ||
          "No update confirmed. Reload your saved week before retrying.",
      );
    } finally {
      wait(false);
    }
  }
  async function permission(name) {
    wait(true);
    try {
      const result = await user.api("/consent", "PUT", {
        [name]: !consent[name],
      });
      if (!isConsent(result)) throw Error();
      permit(result);
      account.updateConsent(result);
      tell(
        "Permissions updated. To remove previously stored information, choose Delete saved data.",
      );
    } catch {
      tell("Could not change permissions. Try again.");
    } finally {
      wait(false);
    }
  }
  async function remove(identity) {
    if (
      !window.confirm(
        identity
          ? "Permanently delete saved data and your sign-in?"
          : "Permanently delete all saved app data, including reports and history?",
      )
    )
      return;
    wait(true);
    try {
      await user.api("/account/data", "DELETE");
      restore(null);
      if (identity) {
        try {
          await user.deleteIdentity();
          account.leave(true);
        } catch {
          account.leave(false);
          window.alert(
            "Data removed. Account deletion could not be confirmed. Sign in to retry.",
          );
        }
      } else {
        account.updateConsent({ ai: false, reports: false, history: false });
        account.reset();
      }
    } catch {
      tell("Deletion could not be confirmed. Retry before using your account.");
    } finally {
      wait(false);
    }
  }
  const active =
    city && feed?.city === city && feed.days[0].date === dateAt(Date.now());
  const canUpload = cloudAvailable({
    canReport: true,
    reportToken: user.token,
  });
  return (
    <main className="kitchen">
      <header className="bar">
        <div className="brand">
          <img alt="" src={logo} width="38" />
          Mausam Thali
        </div>
        <button disabled={busy} onClick={() => account.leave(true)}>
          Sign out
        </button>
      </header>
      <div className="top">
        <div className="eyebrow">My kitchen</div>
        <h1>Plan your week</h1>
      </div>
      {loading ? (
        <p role="status">Opening your kitchen…</p>
      ) : (
        <>
          <section className="panel">
            <h2>Where are you cooking?</h2>
            <div className="bar">
              <label>
                City
                <select
                  value={city}
                  disabled={busy}
                  onChange={(e) => {
                    selectCity(e.target.value);
                  }}
                >
                  <option value="">Select your city</option>
                  {Object.values(cities).map((c) => (
                    <option key={c.name}>{c.name}</option>
                  ))}
                </select>
              </label>
              <button disabled={busy} onClick={locateCity}>
                Use my location
              </button>
            </div>
            <small role="status">{locationNote}</small>
            <LocationSearch select={selectCity} disabled={busy} />
            {active ? (
              <Sky
                feed={feed}
                clock={clock}
                limited={
                  !!p.health.limitations?.length ||
                  !!p.health.conditions?.length ||
                  !!p.reports.length
                }
              />
            ) : (
              city && (
                <p role="status">
                  {checking
                    ? "Checking local conditions…"
                    : "Forecast unavailable. Planning requires fresh weather."}
                </p>
              )
            )}
            {city && (
              <div className="bar">
                <button disabled={checking} onClick={refresh}>
                  Refresh conditions
                </button>
                <a
                  rel="noreferrer"
                  target="_blank"
                  href={
                    "https://www.google.com/maps/search/?api=1&query=" +
                    encodeURIComponent("doctors in " + city + ", India")
                  }
                >
                  Find local doctors on Google Maps ↗
                </a>
              </div>
            )}
            {changed && (
              <p role="status">
                Your forecast or price coverage changed. Review your settings
                and regenerate to update the week.
              </p>
            )}
          </section>
          <form className="panel" onSubmit={generate}>
            <fieldset disabled={busy}>
              <legend>Household</legend>
              <div className="fields">
                {Object.entries({
                  diet: ["Veg", "Eggs", "Non-veg"],
                  goal: ["Variety", "Lower cost", "Quick preparation"],
                }).map(([k, opts]) => (
                  <label key={k}>
                    {k === "diet" ? "Diet" : "Priority"}
                    <select
                      value={p[k]}
                      onChange={(e) => update({ [k]: e.target.value })}
                      required
                    >
                      <option value="">Choose</option>
                      {opts.map((o) => (
                        <option key={o}>{o}</option>
                      ))}
                    </select>
                  </label>
                ))}
                {Object.entries({
                  servings: ["Servings", 1, 10],
                  budget: ["Weekly budget in ₹ (0 for no target)", 0, 1000000],
                  minutes: ["Cooking time per meal (min)", 5, 180],
                }).map(([k, [label, min, max]]) => (
                  <label key={k}>
                    {label}
                    <input
                      required
                      type="number"
                      min={min}
                      max={max}
                      value={p[k]}
                      onChange={(e) => update({ [k]: e.target.value })}
                    />
                  </label>
                ))}
              </div>
              <p>
                Enter one ingredient or family per item, separated by commas.
                Unrecognized restrictions pause planning. Check every ingredient
                and product label for cross-contact.
              </p>
              <div className="fields">
                {Object.entries({
                  allergies: "Food allergies",
                  intolerances: "Intolerances",
                  prescribed: "Clinician-prescribed exclusions",
                  exclusions: "Disliked or unavailable foods",
                }).map(([k, label]) => (
                  <label key={k}>
                    {label}
                    <input
                      key={resetKey}
                      defaultValue={p.health[k]?.join(", ")}
                      onChange={(e) =>
                        update({
                          health: { ...p.health, [k]: list(e.target.value) },
                        })
                      }
                    />
                  </label>
                ))}
              </div>
              {Object.entries({
                conditions:
                  "I need medical or pregnancy-specific nutrition advice",
                limitations: "I have movement limitations",
              }).map(([k, label]) => (
                <label className="check" key={k}>
                  <input
                    type="checkbox"
                    checked={!!p.health[k]?.length}
                    onChange={(e) =>
                      update({
                        health: {
                          ...p.health,
                          [k]: e.target.checked ? ["declared"] : [],
                        },
                      })
                    }
                  />
                  {label}
                </label>
              ))}
              <details>
                <summary>Market and grocery prices</summary>
                <p>
                  {Object.keys(market).length
                    ? "Agmarknet wholesale observations · " + city
                    : "No verified wholesale quotes available."}{" "}
                  Enter prices you actually pay in ₹/kg. Missing prices stay
                  unavailable.
                </p>
                <div className="fields">
                  {[
                    "Oats",
                    "Jowar",
                    "Rice",
                    "Bajra",
                    "Ragi",
                    "Moong",
                    "Masoor",
                    "Paneer",
                    "Eggs",
                    "Chicken",
                    "Fish",
                    "Carrot",
                    "Spinach",
                    "Peas",
                    "Tomato",
                    "Cabbage",
                    "Cauliflower",
                    "Beetroot",
                    "Methi",
                    "Guava",
                    "Orange",
                    "Banana",
                    "Pomegranate",
                    "Amla",
                  ].map((n) => (
                    <label key={n}>
                      {n}{" "}
                      {market[n] &&
                        " · ₹" +
                          market[n].rate +
                          " · " +
                          market[n].date +
                          " · " +
                          market[n].names.join(", ")}
                      <input
                        type="number"
                        min=".01"
                        max="100000"
                        step=".01"
                        value={p.rates[n] ?? ""}
                        onChange={(e) => {
                          const rates = { ...p.rates };
                          if (e.target.value) rates[n] = +e.target.value;
                          else delete rates[n];
                          update({ rates });
                        }}
                      />
                    </label>
                  ))}
                </div>
              </details>
            </fieldset>
            <Reports
              user={{ ...user, consent }}
              disabled={busy}
              reports={p.reports}
              update={(reports) => update({ reports })}
              pending={pending}
              setPending={setPending}
            />
            <fieldset disabled={busy}>
              <legend>Privacy and planning</legend>
              {Object.entries({
                ai: "Allow Nova to choose meals from eligible ingredients using city weather, preferences and prices. No report text or lab values go to Nova.",
                history:
                  "Save my preferences, confirmed measurements and generated week to my account.",
                ...(canUpload
                  ? {
                      reports:
                        "Allow optional AWS Textract processing of selected files.",
                    }
                  : {}),
              }).map(([key, label]) => (
                <label key={key} className="check">
                  <input
                    type="checkbox"
                    checked={consent[key]}
                    onChange={() => permission(key)}
                  />
                  {label}
                </label>
              ))}
              <label className="check">
                <input
                  type="checkbox"
                  checked={confirm}
                  onChange={(e) => approve(e.target.checked)}
                />
                I confirm these inputs and consent to the safety check. This is
                general food planning, not medical advice.
              </label>
              <button
                className="primary"
                disabled={
                  !active ||
                  checking ||
                  feed.stale ||
                  !confirm ||
                  pending ||
                  !consent.ai
                }
              >
                {busy
                  ? "Working…"
                  : workspace
                    ? "Update affected meals"
                    : "Create my week"}
              </button>
              {workspace && (
                <button
                  value="fresh"
                  disabled={
                    !active ||
                    checking ||
                    feed.stale ||
                    !confirm ||
                    pending ||
                    !consent.ai
                  }
                >
                  Regenerate unlocked meals
                </button>
              )}
            </fieldset>
          </form>
          <p role="status">{notice}</p>
          {workspace && !pending && (
            <Week
              revise={revise}
              api={user.api}
              swap={swap}
              disabled={busy}
              workspace={workspace}
              locks={locks}
              setLocks={pin}
              saved={saved && consent.history && consent.ai}
              exclude={(food) => {
                bump((x) => x + 1);
                update({
                  health: {
                    ...p.health,
                    exclusions: [
                      ...new Set([...(p.health.exclusions || []), food]),
                    ],
                  },
                });
              }}
            />
          )}
          <footer className="panel">
            <button disabled={busy || pending} onClick={read}>
              Reload saved week
            </button>
            <button disabled={busy || pending} onClick={() => remove(false)}>
              Delete saved data
            </button>
            <button disabled={busy || pending} onClick={() => remove(true)}>
              Delete account
            </button>
          </footer>
        </>
      )}
    </main>
  );
}
