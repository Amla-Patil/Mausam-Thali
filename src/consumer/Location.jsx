import { useState } from "react";
import { cities } from "../planning/cities";
export function nearby(lat, lon) {
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  return Object.values(cities).find(
    (c) =>
      Math.hypot(
        c.lat - lat,
        (c.lon - lon) * Math.cos((c.lat * Math.PI) / 180),
      ) *
        111 <=
      25,
  );
}
export function LocationSearch({ select, disabled }) {
  const [query, set] = useState(""),
    [message, tell] = useState(""),
    [busy, wait] = useState(false),
    [results, show] = useState([]);
  async function search() {
    if (query.trim().length < 2) return;
    wait(true);
    show([]);
    tell("Searching…");
    const url = new URL("https://geocoding-api.open-meteo.com/v1/search");
    url.search = new URLSearchParams({
      name: query.trim(),
      countryCode: "IN",
      language: "en",
      count: 10,
    });
    try {
      const res = await fetch(url, {
        credentials: "omit",
        referrerPolicy: "no-referrer",
        signal: AbortSignal.timeout(7000),
      });
      if (!res.ok) throw Error();
      const data = await res.json();
      const places = (data.results || [])
        .filter((x) => x.country_code === "IN")
        .map((x) => ({
          id: x.id,
          name: x.name,
          city: nearby(x.latitude, x.longitude)?.name,
        }))
        .filter((x) => x.city);
      show(places);
      tell(
        places.length
          ? "Select the city whose forecast and market coverage you want."
          : "No supported city nearby. Choose a listed city instead.",
      );
    } catch {
      tell("Location search unavailable. Choose a city from the list.");
    } finally {
      wait(false);
    }
  }
  return (
    <details>
      <summary>Search by town or locality</summary>
      <label>
        Town or locality in India
        <input
          type="search"
          disabled={disabled || busy}
          maxLength={80}
          value={query}
          onChange={(e) => {
            set(e.target.value);
            show([]);
            tell("");
          }}
        />
      </label>
      <small>
        Search sends this place name to Open-Meteo. Coverage extends 25 km from
        each listed city centre.
      </small>
      <button
        disabled={disabled || busy || query.trim().length < 2}
        onClick={search}
      >
        Find coverage
      </button>
      <p role="status">{message}</p>
      {results.map((x) => (
        <button
          key={x.id}
          disabled={disabled}
          onClick={() => {
            select(x.city);
            show([]);
            set("");
            tell("Selected " + x.city);
          }}
        >
          {x.name} · Use {x.city}
        </button>
      ))}
    </details>
  );
}
