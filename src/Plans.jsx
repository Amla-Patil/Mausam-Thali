import { Studio } from "./Studio";
import snowArt from "./assets/snow.svg";
import rainArt from "./assets/rain.svg";
import nightArt from "./assets/night.svg";
import springArt from "./assets/spring.svg";
import autumnArt from "./assets/autumn.svg";
import { nextWindow } from "./conditions";

import { useApp, Icon, Chip, Link } from "./ui";
import { foods, labs, routines } from "./data";
import { shoppingCart, downloadPlan, fmt } from "./shopping";
import { mealNutrients } from "./components/mealMeta.js";
import sun from "./assets/sun.svg";
import coldArt from "./assets/chilly.svg";
import smogArt from "./assets/inside.svg";
import walker from "./assets/walk.svg";
import breakfast from "./assets/meal0.svg";
import lunch from "./assets/meal1.svg";
import snack from "./assets/meal2.svg";
import dinner from "./assets/meal3.svg";

function Forecast() {
  const { source, loading, feed, refresh, online, setOnline } = useApp();
  return (
    <div className="row forecast" role="status">
      <small>
        {loading
          ? "Refreshing Pune forecast…"
          : feed.error ||
            (feed.source === "Sample"
              ? "Offline sample · Pune"
              : "Open-Meteo · CAMS · Updated " + feed.updated + " IST")}
        {source === "Simulation" ? " · Simulation on" : ""}
      </small>
      {feed.source !== "Sample" && (
        <a
          className="link"
          href="https://open-meteo.com/"
          target="_blank"
          rel="noopener"
        >
          Open-Meteo
        </a>
      )}
      <button className="link" onClick={() => setOnline(!online)}>
        {online ? "Use sample" : "Use live weather"}
      </button>
      {online && (
        <button className="link" disabled={loading} onClick={refresh}>
          Refresh
        </button>
      )}
    </div>
  );
}
function Weather() {
  const {
    time,
    preview,
    setPreview,
    days,
    scenario,
    setScenario,
    seasons,
    plan,
    source,
    smog,
    cold,
    setSmog,
    setCold,
  } = useApp();
  const w = plan[0].weather;
  const today = days[0];
  const label = {
    rain: "Rain",
    snow: "Snow",
    storm: "Storm",
    mist: "Fog",
    cloud: "Cloudy",
    clear: "Clear",
  }[w.condition];
  const reason =
    w.aqi === null
      ? "AQI unavailable."
      : w.aqi > 100
        ? "High US AQI · " + w.aqi + "."
        : label + " forecast.";

  return (
    <>
      <div className="hero">
        <img
          className="land"
          src={
            {
              snow: snowArt,
              autumn: autumnArt,
              spring: springArt,
              rain: rainArt,
              night: nightArt,
              mist: smogArt,
              cloud: coldArt,
              frost: coldArt,
            }[seasons.theme] || sun
          }
          alt=""
        />
        <div className="air near" aria-hidden="true" />
        <section>
          <div className="line location">
            <Icon name="pin" size={18} />
            <b>Pune</b> · {time} IST · {source}
          </div>
          <div className="line">
            <span className="temp">
              {w.temp}°<sup>C</sup>
            </span>
            <b>
              {w.aqi > 100
                ? "High AQI"
                : w.condition !== "clear"
                  ? label
                  : w.chilly
                    ? "Chilly"
                    : label}
            </b>
            <span className={"chip " + (w.inside ? "bad" : "")}>
              US AQI {w.aqi ?? "N/A"}
            </span>
          </div>
          <div className="window">
            <Icon name="clock" size={17} />
            {w.inside
              ? "Current conditions"
              : w.chilly
                ? "Cold weather"
                : "Suggested outdoor hour"}{" "}
            <b>
              {w.inside
                ? "Stay indoors"
                : w.chilly
                  ? "Indoor warm-up"
                  : nextWindow(today, time)}
            </b>
          </div>
          <div className="switches">
            <label>
              <input
                type="checkbox"
                role="switch"
                checked={smog}
                onChange={(e) => setSmog(e.target.checked)}
              />
              Smoggy day
            </label>
          </div>
        </section>
      </div>
      <div className="timebar">
        <label htmlFor="clockPreview">
          {preview === null ? "Pune time" : "Preview"} · {time} IST
        </label>
        <input
          type="range"
          id="clockPreview"
          min="0"
          max="23"
          step="1"
          value={Number(time.slice(0, 2))}
          aria-valuetext={time + " IST"}
          onChange={(e) => setPreview(+e.target.value)}
        />
        <button
          className="link"
          disabled={preview === null}
          onClick={() => setPreview(null)}
        >
          Now
        </button>
        <small>
          Sunrise {today.sunrise} · Sunset {today.sunset}
        </small>
      </div>
      <div
        className="mealWeather"
        role="group"
        aria-label="Simulate today’s weather"
      >
        <strong>Simulate today</strong>
        {[
          ["forecast", "Forecast"],
          ["cold", "Cold morning"],
          ["rain", "Rainy day"],
          ["hot", "Hot day"],
        ].map(([id, label]) => (
          <button
            key={id}
            aria-pressed={cold ? id === "cold" : scenario === id}
            onClick={() => (id === "cold" ? setCold(!cold) : setScenario(id))}
          >
            {label}
          </button>
        ))}
      </div>
      <Forecast />
      <div className="causalRibbon" aria-label="How today’s environment guides the plan">
        <div className="causalStep">
          <span className="kLabel">Temperature</span>
          <strong>{w.temp ?? "Unavailable"}°C</strong>
          <small>
            {w.chilly
              ? "Cold mode · warm dishes"
              : w.temp >= 26
                ? "Hot mode · fresh cooling sides"
                : "Mild mode · seasonal rotation"}
          </small>
        </div>
        <div className="causalStep">
          <span className="kLabel">Air quality (US AQI)</span>
          <strong>{w.aqi ?? "Unavailable"}</strong>
          <small>
            {w.aqi === null
              ? "AQI missing · indoor caution"
              : w.aqi > 100
                ? "Above 100 · moved indoors"
                : "Outdoor window available"}
          </small>
        </div>
        <div className="causalStep">
          <span className="kLabel">Daylight window</span>
          <strong>
            {today.sunrise} – {today.sunset}
          </strong>
          <small>IST · Pune</small>
        </div>
        <div className="causalStep">
          <span className="kLabel">Data freshness</span>
          <strong>{source}</strong>
          <small>
            {source === "Simulation"
              ? "Override active · not live"
              : source === "Open-Meteo"
                ? "Live forecast · CAMS AQI"
                : "Offline sample data"}
          </small>
        </div>
      </div>
      {w.inside && (
        <div className="note" role="status">
          {reason} Choose indoor movement in a space with cleaner air.
        </div>
      )}
    </>
  );
}

function Meals({ day = 0 }) {
  const { page, profile, plan, swap, locked, toggleLock, options, time, diff } =
    useApp();
  const meals = plan[day].meals;
  const current =
    day === 0 ? meals.findIndex((m) => m.hour >= Number(time.slice(0, 2))) : -1;
  const total = meals.reduce((n, m) => n + m.cost, 0);
  const today = page === "Today";
  return (
    <section className="card">
      <div className="row">
        <h2>{today ? "Today’s thali" : "Daily thali"}</h2>
        {today ? (
          <Link to="Week plan">View week</Link>
        ) : (
          <span className="chip">{profile.diet}</span>
        )}
      </div>
      <div className="mealSummary">
        <span>
          {profile.diet} · 4 meals
          {options.exclude?.length > 0
            ? ` · ${options.exclude.length} excluded`
            : ""}
          {locked?.size > 0 ? ` · ${locked.size} locked` : ""}
        </span>
        <b className="tabular" aria-live="polite">
          ≈ ₹{total} for the day
        </b>
      </div>
      <p className="small">
        Each meal uses its scheduled hour’s weather. Swap to cycle 3 options, or
        lock to protect a meal during budget and weather updates.
      </p>
      {meals.map((m, i) => {
        const isLocked = locked?.has(day + "-" + i);
        const isChanged = diff?.changes.some(
          (x) => x.day === day && x.slot === m.key,
        );
        const nutrients = mealNutrients(m.items, 3);
        return (
          <div
            className={
              "meal" + (isChanged ? " changed" : "") + (isLocked ? " locked" : "")
            }
            key={m.key}
          >
            <img src={[breakfast, lunch, snack, dinner][i]} alt="" />
            <div className="mealBody">
              <div className="mealMeta">
                <span className="tag">
                  {m.key} · {m.label}
                </span>
                <div className="badgeRow">
                  {isLocked && <span className="badge locked">Locked</span>}
                  {isChanged && <span className="badge warn">Updated</span>}
                  {i === current && (
                    <span className="nextMeal">
                      {Number(time.slice(0, 2)) === m.hour ? "Now" : "Up next"}
                    </span>
                  )}
                </div>
              </div>
              <h3 aria-live="polite">{m.name}</h3>
              <div className="mealClimate">
                {m.temp}°C · {m.weather} ·{" "}
                {
                  {
                    cold: "Serve warm",
                    rain: "Hot preparation",
                    hot: "Fresh sides",
                    mild: "Everyday pick",
                  }[m.mode]
                }
              </div>
              {nutrients.length > 0 && (
                <div className="mealTags" aria-label="Key food nutrients">
                  {nutrients.map((n) => (
                    <span className="badge nutrient" key={n}>
                      {n}
                    </span>
                  ))}
                  {m.ruleId?.startsWith("festival.") && (
                    <span className="badge warn">Festival treat</span>
                  )}
                </div>
              )}
              <small>{m.why}</small>
              <details className="ingredients">
                <summary>Ingredients · ≈ ₹{m.cost}</summary>
                <p>
                  {m.items
                    .map((x) => (x === "Mushrooms" ? "UV-exposed mushrooms" : x))
                    .join(" · ")}
                </p>
              </details>
              <div className="mealActions">
                {m.ruleId.startsWith("festival.") ? (
                  <small>Change in Plan studio</small>
                ) : (
                  <button
                    className="swap"
                    disabled={isLocked}
                    aria-label={"Swap " + m.key}
                    onClick={() => swap(day, i)}
                  >
                    {isLocked ? "Unlock to swap" : "↻ Swap"}{" "}
                    {!isLocked && <span>{1 + (m.swap || 0)}/3</span>}
                  </button>
                )}
                <button
                  type="button"
                  className="lockBtn"
                  aria-pressed={isLocked}
                  aria-label={(isLocked ? "Unlock " : "Lock ") + m.key}
                  onClick={() => toggleLock(day, i)}
                >
                  {isLocked ? "Unlock" : "Lock meal"}
                </button>
              </div>
            </div>
          </div>
        );
      })}
    </section>
  );
}
function Movement({ day = 0 }) {
  const {
    go,
    plan,
    page,
    results: { byName },
  } = useApp();
  const {
    routine: [name, min, loc, level, steps],
    weather,
  } = plan[day];
  return (
    <>
      <section className="card move">
        <img src={walker} className="walk" alt="" />
        <div className="eyebrow">
          {page === "Week plan"
            ? "Movement · US AQI " + (weather.aqi ?? "N/A")
            : "Today’s movement"}
        </div>
        <h2>{name}</h2>
        <b className="small">
          {min} min · {level} · {loc}
        </b>
        <p className="small">
          {byName.Hemoglobin === "Low"
            ? "Low Hb · Keep it easy and rest if tired."
            : "Glucose " +
              byName["Fasting glucose"].toLowerCase() +
              " · Regular movement supports glucose balance."}
        </p>
        {page === "Today" && (
          <button className="primary" onClick={() => go("Move")}>
            View routine →
          </button>
        )}
      </section>
      {page !== "Today" && (
        <section className="card stack">
          <h2>How to move</h2>
          {page === "Week plan" && weather.inside && (
            <b>Indoor routine due to weather or air quality.</b>
          )}
          <p>{steps}</p>
          <small>
            Check actual conditions. Skip exercise if unwell. Stop for pain,
            dizziness or unusual breathlessness.
          </small>
        </section>
      )}
    </>
  );
}

export function Today() {
  const {
    results: { flagged, byName },
    numbers,
  } = useApp();
  const tips = [
    byName["Vitamin D"] === "Low" &&
      "Low vitamin D · Morning sun exposure varies. Avoid sunburn and discuss your result with a clinician.",
    byName["Fasting glucose"] === "High" &&
      "High glucose · Choose unsweetened drinks and whole fruit.",
    byName.TSH !== "Normal" &&
      "Discuss your TSH result with an endocrinologist before changing your diet.",
  ].filter(Boolean);
  return (
    <>
      <Weather />
      <Studio />
      <div className="grid">
        <div className="stack">
          <Meals />
          {tips.length > 0 && (
            <div className="card stack">
              {tips.map((t) => (
                <p key={t}>{t}</p>
              ))}
            </div>
          )}
        </div>
        <div className="stack">
          <Movement />
          <section className="card">
            <div className="row">
              <h2>Report highlights</h2>
              <Link to="Report">Edit</Link>
            </div>
            {(flagged.length ? flagged : [0, 1, 2]).map((i) => (
              <div className="row strip" key={i}>
                <b>{labs[i][0]}</b>
                <div className="tools">
                  <small>
                    {numbers[i]} {labs[i][1]}
                  </small>
                  <Chip name={labs[i][0]} />
                </div>
              </div>
            ))}
            <Link to="Doctors">Who should I see?</Link>
          </section>
        </div>
      </div>
    </>
  );
}
export function Move() {
  const { plan, results } = useApp();
  return (
    <>
      <Weather />
      <div className="grid">
        <div className="stack">
          <Movement />
        </div>
        <section className="card">
          <h2>Routine library</h2>
          <small>Explore options at your own pace.</small>
          {routines.map(([name, min, loc, level, steps]) => (
            <details className="strip" key={name}>
              <summary>
                {name}
                <br />
                <small>
                  {min} min · {level} · {loc}
                </small>
              </summary>
              <p>
                {plan[0].weather.inside && loc === "Outdoor"
                  ? "Unavailable with these weather or air quality conditions."
                  : results.byName.Hemoglobin === "Low" && level !== "Easy"
                    ? "Stick to easy movement until reviewed."
                    : steps}
              </p>
            </details>
          ))}
        </section>
      </div>
    </>
  );
}

function Shopping() {
  const { plan, checked, setChecked, quantities, setQuantities, options } =
    useApp();
  const entries = shoppingCart(plan, quantities);
  const prices = options.prices;
  const total = (items) => items.reduce((sum, x) => sum + x.cost, 0);
  const remaining = entries.filter((x) => !checked.has(x.name + ":" + x.grams));
  const count = entries.length - remaining.length;
  function toggle(name) {
    const next = new Set(checked);
    if (next.has(name)) next.delete(name);
    else next.add(name);
    setChecked(next);
  }
  return (
    <section className="card">
      <div className="row">
        <h2>Shopping list</h2>
        <b>≈ ₹{total(entries)}</b>
      </div>
      <small>
        English / Hindi / Marathi · 7 days · Rough quantities and Pune prices
        for one. Excludes oil and spices. Estimates from demo catalogue · 18 Dec
        2026.{" "}
        {Object.keys(prices).length > 0 &&
          "Agmarknet wholesale where marked. Retail may be higher."}
      </small>
      <div className="budget" aria-live="polite">
        <div className="row">
          <b>
            {count} of {entries.length} items
          </b>
          <b>₹{total(remaining)} left to buy</b>
        </div>
        <progress
          aria-label="Groceries collected"
          value={count}
          max={entries.length || 1}
        />
      </div>
      {Object.keys(quantities).length > 0 && (
        <button onClick={() => setQuantities({})}>
          Restore planned quantities
        </button>
      )}
      {[...new Set(entries.map((x) => foods[x.name].category))].map((c) => (
        <div key={c}>
          <h3 className="category">{c}</h3>
          {entries
            .filter((x) => foods[x.name].category === c)
            .map(({ name, grams, cost }) => (
              <div className="shopRowWrap" key={name}>
                <label className="row strip shop">
                  <span className="tools">
                    <input
                      type="checkbox"
                      checked={checked.has(name + ":" + grams)}
                      onChange={() => toggle(name + ":" + grams)}
                    />
                    <span>
                      {name}
                      <br />
                      <small lang="hi">{foods[name].hi}</small>
                      {foods[name].hi !== foods[name].mr && (
                        <small lang="mr"> · {foods[name].mr}</small>
                      )}
                    </span>
                  </span>
                  <small className="tabular" style={{ textAlign: "right" }}>
                    {grams} g · <strong>₹{cost}</strong> <br />
                    <span
                      className={
                        "priceBadge " + (prices[name] ? "live" : "estimate")
                      }
                    >
                      {prices[name]
                        ? "Agmarknet " + prices[name].date
                        : "Estimate"}
                    </span>
                  </small>
                </label>
                <div className="qty">
                  {[-50, 50, 0].map((n) => (
                    <button
                      key={n}
                      disabled={n < 0 && grams <= 50}
                      aria-label={
                        (n === 0
                          ? "Remove "
                          : n < 0
                            ? "Decrease "
                            : "Increase ") + name
                      }
                      onClick={() =>
                        setQuantities((q) => ({
                          ...q,
                          [name]: n ? grams + n : 0,
                        }))
                      }
                    >
                      {n === 0 ? "Remove" : n < 0 ? "−50 g" : "+50 g"}
                    </button>
                  ))}
                </div>
              </div>
            ))}
        </div>
      ))}
    </section>
  );
}
export function Week() {
  const { plan, profile, day, setDay, checked, source, quantities } = useApp();
  return (
    <>
      <Forecast />
      <Studio />
      <section className="row weekbar">
        <b>
          7 days · {profile.diet} · {profile.goal}
        </b>
        <button onClick={() => downloadPlan(plan, checked, source, quantities)}>
          Download weekly plan ↓
        </button>
      </section>
      <div className="days">
        {plan.map((_, i) => (
          <button key={i} aria-pressed={day === i} onClick={() => setDay(i)}>
            {fmt(i, { weekday: "short" })}
            <b>{fmt(i, { day: "numeric" })}</b>
          </button>
        ))}
      </div>
      <div className="grid">
        <div className="stack">
          <Meals day={day} />
          <Movement day={day} />
        </div>
        <Shopping />
      </div>
    </>
  );
}
