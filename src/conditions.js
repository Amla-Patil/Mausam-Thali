import { localStamp } from "../aws/weather/provider.mjs";
export const puneClock = () => localStamp(Date.now()).slice(11);
export function kind(code) {
  if ([71, 73, 75, 77, 85, 86].includes(code)) return "snow";
  if (code >= 95) return "storm";
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) return "rain";
  if (code === 45 || code === 48) return "mist";
  if (code === 2 || code === 3) return "cloud";
  return "clear";
}
export function sceneFor(
  { temp, aqi, code, rainfall, sunrise = "07:00", sunset = "18:00" },
  clock,
) {
  const condition = kind(code);
  const night = clock < sunrise || clock >= sunset;
  const effect =
    condition === "storm" || (rainfall >= 0.5 && condition !== "snow")
      ? "rain"
      : condition;
  const theme = ["rain", "snow", "mist"].includes(effect)
    ? effect
    : aqi > 100
      ? "mist"
      : night
        ? "night"
        : temp < 14
          ? "frost"
          : effect === "cloud"
            ? "cloud"
            : "sun";
  return { theme, night, condition };
}
export function atHour(days, clock, smog, cold, scenario = "forecast") {
  const hour = Number(clock.slice(0, 2));
  return days.map((day, i) => {
    // Overrides affect today only. A cold morning specifically changes breakfast.
    const hours = day.hours?.map((reading, h) => {
      if (i !== 0) return reading;
      const adjusted =
        scenario === "rain"
          ? { ...reading, code: 61, rainfall: 1, temp: 18 }
          : scenario === "hot"
            ? { ...reading, code: 0, rainfall: 0, temp: 30 }
            : cold && h < 12
              ? { ...reading, code: 0, rainfall: 0, temp: 9 }
              : reading;
      return smog ? { ...adjusted, aqi: 268 } : adjusted;
    });
    const reading = hours?.[i === 0 ? hour : 10] || day;
    return {
      ...day,
      ...reading,
      hours,
      ...(i === 0 && cold ? { temp: 9, code: 0 } : {}),
      ...(i === 0 && smog ? { aqi: 268 } : {}),
    };
  });
}
// Rank future daylight hours by AQI, then proximity to 21 degrees. This is a demo heuristic.
export function nextWindow(day, clock) {
  const hours = day.hours || [];
  const slots = hours
    .map((reading, hour) => ({ ...reading, hour }))
    .filter(({ hour, code, temp, aqi }) => {
      const start = String(hour).padStart(2, "0") + ":00",
        end = String(hour + 1).padStart(2, "0") + ":00";
      return (
        start >= clock &&
        start >= day.sunrise &&
        end <= day.sunset &&
        temp >= 14 &&
        temp <= 30 &&
        aqi != null &&
        aqi <= 100 &&
        ["cloud", "clear"].includes(kind(code))
      );
    });
  const score = (x) => x.aqi + Math.abs(21 - x.temp) * 2;
  const best = slots.sort((a, b) => score(a) - score(b))[0];
  return best
    ? best.hour + ":00 – " + (best.hour + 1) + ":00 IST"
    : "No later slot today";
}
