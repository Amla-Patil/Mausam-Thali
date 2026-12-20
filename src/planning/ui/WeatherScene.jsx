import { useEffect } from "react";
import WeatherCanvas from "../../WeatherCanvas";
import { sceneState } from "../scene.js";

// Reuses the existing canvas and season themes, adding twilight and smog layers.
export default function WeatherScene({ day, clock, paused }) {
  const { theme, phase, haze } = sceneState(day, clock);
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.scene = theme;
    root.dataset.dusk = phase === "night" ? "yes" : "no";
    root.dataset.motion = paused ? "off" : "on";
  }, [theme, phase, paused]);
  return (
    <>
      <WeatherCanvas theme={theme} page="planner" paused={paused} />
      <div className={"psky " + phase} aria-hidden="true" />
      {haze > 0 && <div className={"psmog level" + haze} aria-hidden="true" />}
    </>
  );
}
