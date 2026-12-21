import { dateAt } from "../aws/weather/provider.mjs";
export const env = {
  ACCOUNT_ISSUER: "test",
  ACCOUNT_CLIENT: "client",
  MODEL_ID: "amazon.nova-lite-v1:0",
};
export function event(sub, body, method = body ? "POST" : "GET") {
  return {
    rawPath: "/consumer",
    body: JSON.stringify(body),
    requestContext: {
      http: { method },
      authorizer: {
        jwt: {
          claims: {
            iss: "test",
            client_id: "client",
            sub,
            exp: Math.floor(Date.now() / 1000) + 600,
            token_use: "access",
          },
          scopes: ["openid"],
        },
      },
    },
  };
}
export const now = Date.now();
export const forecast = async (city) => ({
  city,
  scale: "US AQI",
  fetchedAt: new Date(now).toISOString(),
  days: Array.from({ length: 7 }, (_, i) => ({
    date: dateAt(now, i),
    sunrise: "06:30",
    sunset: "18:30",
    hours: Array.from({ length: 24 }, () => ({
      temp: 26,
      code: 61,
      rainfall: 1,
      aqi: 110,
      humidity: 70,
    })),
  })),
});
export const response = (code = "00000") => ({
  stopReason: "tool_use",
  output: {
    message: {
      content: [
        {
          toolUse: {
            name: "compose_week",
            input: { meals: Array(28).fill(code) },
          },
        },
      ],
    },
  },
});
export const store = { admit: async () => true };
export function fixtures() {
  const users = new Map();
  const open = async (owner) => {
    if (!users.has(owner)) users.set(owner, new Map());
    const data = users.get(owner);
    return {
      erase: async () => data.clear(),
      read: async (k) => data.get(k) ?? null,
      write: async (k, v) => data.set(k, v),
      remove: async (k) => data.delete(k),
      consent: async (v) => data.set("consent", v),
    };
  };
  return {
    open,
    now,
    env,
    forecast,
    market: async () => null,
    lookup: async () => null,
    invoke: async () => response(),
  };
}
