// Same forecast contract in the browser, local proxy and Lambda. Only public city coordinates leave the app.
// cities.mjs is a synced copy of src/planning/cities.js.
import { getCity } from "./cities.mjs";
export const localStamp = (now) =>
  new Date(now + 19800000).toISOString().slice(0, 16);
export const dateAt = (now, i = 0) =>
  localStamp(now + i * 86400000).slice(0, 10);
// Optional readings stay null rather than being guessed.
const within = (x, min, max) =>
  Number.isFinite(x) && x >= min && x <= max ? x : null;
export async function forecast(
  now = Date.now(),
  request = fetch,
  city = "pune",
) {
  const place = getCity(city);
  if (!place) throw Error("Unknown city");
  const params = new URLSearchParams({
    latitude: String(place.lat),
    longitude: String(place.lon),
    timezone: place.timeZone,
    forecast_days: "7",
  });
  async function read(host, path, query) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5500);
    try {
      const result = await request(
        "https://" +
          host +
          ".open-meteo.com/v1/" +
          path +
          "?" +
          params +
          "&" +
          query,
        {
          signal: controller.signal,
          credentials: "omit",
          referrerPolicy: "no-referrer",
        },
      );
      if (!result.ok) throw Error("Weather request failed");
      return await result.json();
    } finally {
      clearTimeout(timer);
    }
  }
  const [weather, air] = await Promise.all([
    read(
      "api",
      "forecast",
      "hourly=temperature_2m,weather_code,relative_humidity_2m,precipitation,wind_speed_10m&daily=sunrise,sunset",
    ),
    read("air-quality-api", "air-quality", "hourly=us_aqi,pm2_5,pm10").catch(
      () => null,
    ),
  ]);
  const aq = new Map((air?.hourly?.time || []).map((time, i) => [time, i]));
  let aqiAvailable = false;
  const temps = new Map(weather.hourly.time.map((time, i) => [time, i]));
  const days = Array.from({ length: 7 }, (_, i) => {
    const date = dateAt(now, i),
      idx = weather.daily.time.indexOf(date);
    if (idx < 0) throw Error("Missing sunrise/sunset date");
    const sunrise = weather.daily.sunrise[idx].slice(11, 16),
      sunset = weather.daily.sunset[idx].slice(11, 16);
    const clock = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
    if (!clock.test(sunrise) || !clock.test(sunset) || sunrise >= sunset)
      throw Error("Invalid daylight");
    const hours = Array.from({ length: 24 }, (_, hour) => {
      const time = date + "T" + String(hour).padStart(2, "0") + ":00";
      const k = temps.get(time),
        temp = weather.hourly.temperature_2m[k],
        code = weather.hourly.weather_code[k],
        a = aq.get(time),
        raw = within(air?.hourly?.us_aqi?.[a], 0, 1000),
        aqi = raw === null ? null : Math.ceil(raw);
      if (!Number.isFinite(temp) || !Number.isInteger(code))
        throw Error("Incomplete weather");
      if (aqi !== null) aqiAvailable = true;
      return {
        temp,
        code,
        aqi,
        humidity: within(weather.hourly.relative_humidity_2m?.[k], 0, 100),
        rainfall: within(weather.hourly.precipitation?.[k], 0, 500),
        wind: within(weather.hourly.wind_speed_10m?.[k], 0, 500),
        pm25: within(air?.hourly?.pm2_5?.[a], 0, 5000),
        pm10: within(air?.hourly?.pm10?.[a], 0, 5000),
      };
    });
    return { date, sunrise, sunset, hours, ...hours[10] };
  });
  return {
    city: place.name,
    scale: "US AQI",
    fetchedAt: new Date(now).toISOString(),
    aqiAvailable,
    days,
  };
}
