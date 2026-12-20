// Weather-aware movement. Only ever keeps the planner's routine, makes it gentler or moves it indoors.
import { routines } from "../data.js";
import { classifyWeather } from "../planner.js";

export const pausedRoutine = [
  "Movement paused",
  0,
  "Review",
  "Paused",
  "Ask a clinician or physiotherapist about your limitations.",
];
const finite = (list) => list.filter(Number.isFinite);

export function recommend({
  routine,
  day,
  index = 0,
  safety,
  stale = day?.stale === true,
}) {
  // Fails closed: anything but an explicit "clear" pauses movement.
  if (safety?.safetyBlocked !== false || safety.holdMovement !== false)
    return {
      routine: [...pausedRoutine],
      reasons: ["Exercise is paused until the health check clears."],
      warmUp: null,
      coolDown: null,
      paused: true,
    };
  const weather = classifyWeather(day);
  const hours = day?.hours ?? [];
  const temps = (from, to) => finite(hours.slice(from, to).map((h) => h?.temp));
  const hottest = Math.max(weather.temp ?? -99, ...temps(9, 19));
  const coolest = Math.min(weather.temp ?? 99, ...temps(6, 10));
  const rain =
    day?.rainfall >= 0.5 ||
    ["rain", "storm", "snow"].includes(weather.condition) ||
    finite(hours.slice(6, 20).map((h) => h?.rainfall)).reduce(
      (a, b) => a + b,
      0,
    ) >= 1;
  const indoors = [
    stale && "The forecast is out of date, so outdoor air is unverified.",
    weather.aqi === null &&
      "No air quality forecast for this day, so an indoor routine is the safe choice.",
    weather.aqi > 150 &&
      "AQI " + weather.aqi + " is high: keep it easy indoors.",
    weather.aqi > 100 &&
      weather.aqi <= 150 &&
      "AQI " + weather.aqi + " is above 100: exercise indoors.",
    rain && "Rain is expected: exercise indoors.",
    weather.condition === "mist" && "Misty conditions: exercise indoors.",
    hottest >= 32 && "Heat up to " + hottest + "°C: avoid exercising outdoors.",
  ].filter(Boolean);
  const easy = weather.aqi > 150 || hottest >= 35;
  const [, , place, intensity] = routine;
  let chosen = routine;
  if ((easy && intensity !== "Easy") || (indoors.length && place === "Outdoor"))
    chosen =
      easy || intensity === "Easy"
        ? routines[index % 2 ? 7 : 6]
        : routines[index % 2 ? 9 : 8];
  else if (indoors.length && intensity === "Vigorous")
    chosen = routines[index % 2 ? 9 : 8];
  const cool = coolest < 14;
  const reasons = [
    ...indoors,
    cool && "Cool morning: warm up for longer.",
  ].filter(Boolean);
  return {
    routine: [...chosen],
    reasons: reasons.length ? reasons : ["Conditions suit the usual routine."],
    warmUp: cool
      ? "8 to 10 minutes: shoulder rolls, ankle circles and easy marching."
      : "3 to 5 minutes of easy marching and shoulder rolls.",
    coolDown:
      hottest >= 32
        ? "Slow down, rest somewhere cool and drink water."
        : "3 to 5 minutes of slow walking and gentle stretches.",
    paused: false,
  };
}
