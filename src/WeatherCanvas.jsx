import { useEffect, useRef } from "react";
import { startWeather } from "./weatherEngine";

export default function WeatherCanvas({ theme, paused, page }) {
  const ref = useRef(null),
    engine = useRef(null);
  useEffect(() => {
    if (!window.CanvasRenderingContext2D) return;
    const layer = startWeather(ref.current, theme);
    engine.current = layer;
    return () => {
      layer?.dispose();
      engine.current = null;
    };
  }, [theme, page]);
  useEffect(() => {
    engine.current?.pause(paused);
  }, [paused, theme, page]);
  return <canvas className="weatherFilm" ref={ref} aria-hidden="true" />;
}
