import Landscape from "../../Landscape";
import WeatherCanvas from "../../WeatherCanvas";
import { useSky } from "../../useSky";

export default function WeatherScene({ day, clock, paused, city, source }) {
  const theme = useSky(day, clock, paused);
  return (
    <>
      <WeatherCanvas theme={theme} page="planner" paused={paused} />
      <div className="hero">
        <Landscape theme={theme} />
        <section>
          <div className="line">
            {city} · {clock} IST
          </div>
          <div className="temp">
            {day.temp}°<sup>C</sup>
          </div>
          <div>
            {source} · US AQI {day.aqi ?? "unavailable"}
          </div>
          <strong role="status">
            {day.aqi > 100
              ? "High AQI · Stay indoors"
              : day.stale
                ? "Stale forecast · Stay indoors"
                : ""}
          </strong>
        </section>
      </div>
    </>
  );
}
