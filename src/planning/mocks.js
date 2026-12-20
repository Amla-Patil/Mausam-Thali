// Stand-ins for Amla's outputs, for tests and standalone runs only. Fictional values.
export function mockPrices(now = Date.now(), city = "Pune") {
  const date = new Date(now + 19800000).toISOString().slice(0, 10);
  return {
    city,
    source: "Agmarknet",
    status: "live",
    prices: {
      Tomato: { date, rate: 30, marketCount: 2, unitAssumed: false },
      Onion: { date, rate: 25, marketCount: 1, unitAssumed: true },
    },
    records: 3,
    fetchedAt: new Date(now).toISOString(),
    expiresAt: new Date(now + 6 * 3600000).toISOString(),
  };
}

export const mockEvaluation = () => ({
  paused: false,
  blocked: new Set(),
  holdMovement: false,
  reasons: [],
});
