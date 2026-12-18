import { sceneFor } from "./conditions";
import { useState, useEffect } from "react";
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
  const { theme: automatic, night } = sceneFor(weather, clock);
  const theme = choice === "auto" ? automatic : choice;
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.scene = theme;
    root.dataset.dusk = choice === "auto" && night ? "yes" : "no";
    root.dataset.motion = paused ? "off" : "on";
  }, [theme, paused, night, choice]);
  return { choice, choose, theme, paused, pause };
}

export function SeasonPicker() {
  const {
    seasons: { choice, choose, paused, pause, theme },
  } = useApp();
  return (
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
      <button
        className="pause"
        type="button"
        aria-pressed={paused}
        onClick={() => pause(!paused)}
      >
        {paused ? "▷ Resume" : "Ⅱ Pause"}
      </button>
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
  );
}
