// Same forecast contract in the browser, local proxy and Lambda. Only Pune coordinates leave the app.
export const localStamp = (now) =>
  new Date(now + 19800000).toISOString().slice(0, 16);
export const dateAt = (now, i = 0) =>
  localStamp(now + i * 86400000).slice(0, 10);
export async function forecast(now, request = fetch) {
  const params = new URLSearchParams({
    latitude: "18.5204",
    longitude: "73.8567",
    timezone: "Asia/Kolkata",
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
      "hourly=temperature_2m,weather_code&daily=sunrise,sunset",
    ),
    read("air-quality-api", "air-quality", "hourly=us_aqi").catch(() => null),
  ]);
  const aq = new Map(
    (air?.hourly?.time || []).map((time, i) => [time, air.hourly.us_aqi?.[i]]),
  );
  const temps = new Map(weather.hourly.time.map((time, i) => [time, i]));
  const days = Array.from({ length: 7 }, (_, i) => {
    const date = dateAt(now, i),
      idx = weather.daily.time.indexOf(date);
    if (idx < 0) throw Error("Missing sunrise/sunset date");
    const sunrise = weather.daily.sunrise[idx].slice(11, 16),
      sunset = weather.daily.sunset[idx].slice(11, 16);
    const hours = Array.from({ length: 24 }, (_, hour) => {
      const time = date + "T" + String(hour).padStart(2, "0") + ":00";
      const k = temps.get(time),
        temp = weather.hourly.temperature_2m[k],
        code = weather.hourly.weather_code[k],
        aqi = aq.get(time);
      if (!Number.isFinite(temp) || !Number.isInteger(code))
        throw Error("Incomplete weather");
      return {
        temp,
        code,
        aqi:
          Number.isFinite(aqi) && aqi >= 0 && aqi <= 1000
            ? Math.ceil(aqi)
            : null,
      };
    });
    return { date, sunrise, sunset, hours, ...hours[10] };
  });
  return {
    city: "Pune",
    scale: "US AQI",
    fetchedAt: new Date(now).toISOString(),
    days,
  };
}
