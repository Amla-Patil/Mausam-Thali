import { useEffect, useState } from "react";
import { localStamp } from "../aws/weather/provider.mjs";
import { sceneState } from "./planning/scene";
import { sceneFor } from "./conditions";

// All supported cities observe IST. Keep visual overrides out of plan inputs.
export function useSky(day, clock, paused, choice = "auto", mode = "auto") {
  const { phase, haze } = sceneState(day, clock);
  const { theme, night } = sceneFor(day, clock);
  const automatic = choice === "auto";
  const scene = automatic ? theme : choice;
  const dark =
    mode === "auto" ? (automatic ? night : scene === "night") : mode === "dark";
  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle("dark", dark);
    Object.assign(root.dataset, {
      scene,
      phase: automatic ? phase : "preview",
      haze: automatic ? String(haze) : "0",
      dusk: (automatic ? night : scene === "night") ? "yes" : "no",
      motion: paused ? "off" : "on",
    });
  }, [scene, phase, haze, automatic, night, paused, dark]);
  return scene;
}

export function useCityTime() {
  const [stamp, setStamp] = useState(() => localStamp(Date.now()));
  const [revision, setRevision] = useState(0);
  const refresh = () => setRevision((v) => v + 1);
  useEffect(() => {
    const tick = () => setStamp(localStamp(Date.now()));
    const resume = () => {
      if (!document.hidden) {
        tick();
        refresh();
      }
    };
    const timer = setInterval(tick, 10000);
    const poll = setInterval(refresh, 30 * 60000);
    document.addEventListener("visibilitychange", resume);
    window.addEventListener("online", resume);
    return () => {
      clearInterval(timer);
      clearInterval(poll);
      document.removeEventListener("visibilitychange", resume);
      window.removeEventListener("online", resume);
    };
  }, []);
  return {
    clock: stamp.slice(11),
    version: stamp.slice(0, 10) + "/" + revision,
    refresh,
  };
}
