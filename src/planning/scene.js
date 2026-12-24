// What the sky should look like. Visual only: never an input to health or exercise rules.
import { kind } from "../conditions.js";
import { seasonOf } from "./season.js";

const minutes = (clock) =>
  Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3, 5));

export function sceneState(
  { code, rainfall, aqi, temp, sunrise, sunset, date },
  clock,
) {
  if (!sunrise || !sunset)
    return { theme: null, phase: "unknown", season: seasonOf(date), haze: 0 };
  const t = minutes(clock),
    up = minutes(sunrise),
    down = minutes(sunset);
  const phase =
    t >= up - 30 && t < up + 45
      ? "dawn"
      : t >= up + 45 && t < down - 45
        ? "day"
        : t >= down - 45 && t < down + 30
          ? "dusk"
          : "night";
  const sky = kind(code);
  const season = seasonOf(date);
  const theme =
    sky === "snow"
      ? "snow"
      : sky === "rain" || sky === "storm" || rainfall >= 0.5
        ? "rain"
        : sky === "mist"
          ? "mist"
          : phase === "night"
            ? "night"
            : temp < 14
              ? "frost"
              : sky === "cloud"
                ? "cloud"
                : ["02", "03"].includes(date?.slice(5, 7))
                  ? "spring"
                  : season === "transitional"
                    ? "autumn"
                    : "sun";
  return { theme, phase, season, haze: aqi > 200 ? 2 : aqi > 100 ? 1 : 0 };
}
