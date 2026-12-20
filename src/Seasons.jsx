import { useSky } from "./useSky";
import { useState } from "react";
import { useApp } from "./ui";

const choices = {
  auto: "Auto",
  sun: "Sunny",
  frost: "Cool morning",
  cloud: "Cloudy",
  rain: "Rain",
  snow: "Snow",
  autumn: "Autumn",
  spring: "Spring",
  mist: "Mist",
  night: "Night",
};
// Visual settings never enter the health or exercise rules.
export function useSeasons(weather, clock) {
  const [choice, choose] = useState("auto");
  const [paused, pause] = useState(false);
  const [mode, setMode] = useState("auto");
  const theme = useSky(weather, clock, paused, choice, mode);
  return { choice, choose, theme, paused, pause, mode, setMode };
}

export function SeasonPicker() {
  const {
    seasons: { choice, choose, theme, paused, pause, mode, setMode },
    days,
    time,
    preview,
    setPreview,
    scenario,
    setScenario,
    smog,
    setSmog,
    cold,
    setCold,
    online,
    setOnline,
  } = useApp();
  const today = days[0];
  const active =
    choice !== "auto" ||
    smog ||
    cold ||
    scenario !== "forecast" ||
    preview !== null ||
    !online;
  function reset() {
    choose("auto");
    setPreview(null);
    setScenario("forecast");
    setSmog(false);
    setMode("auto");
    setOnline(location.protocol.startsWith("http"));
  }
  return (
    <>
      <div className="skyTools">
        <small>
          Pune · {time} IST · {choices[theme]}
          {active ? " · Demo" : " · Auto"}
        </small>
        <button
          className="pause"
          type="button"
          aria-pressed={paused}
          onClick={() => pause(!paused)}
        >
          {paused ? "Resume" : "Pause"} animation
        </button>
      </div>
      <details className="demoTools">
        <summary>Demo Mode{active ? " · active" : ""}</summary>
        <div className="seasonPicker">
          <label>
            <span>Scene</span>
            <select
              aria-label="Weather scene"
              value={choice}
              onChange={(e) => choose(e.target.value)}
            >
              {Object.entries(choices).map(([id, title]) => (
                <option key={id} value={id}>
                  {id === "auto" ? "Auto · " + choices[theme] : title}
                </option>
              ))}
            </select>
          </label>
          <label>
            Appearance
            <select value={mode} onChange={(e) => setMode(e.target.value)}>
              <option value="auto">Follow daylight</option>
              <option value="light">Light</option>
              <option value="dark">Dark</option>
            </select>
          </label>
          <button onClick={reset}>Return to automatic</button>
          <small>
            {choice === "auto"
              ? "Follows Pune daylight, conditions, temperature and AQI."
              : ["snow", "spring", "autumn"].includes(theme)
                ? "Brush the edges to scatter " +
                  { snow: "snow", spring: "petals", autumn: "leaves" }[theme] +
                  " · Preview only"
                : "Visual preview only. Your plan stays the same."}
          </small>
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
      </details>
    </>
  );
}
