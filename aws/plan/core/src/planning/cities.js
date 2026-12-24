// Single source of truth for supported cities. Keep dependency-free: the weather Lambda gets a copy.
// Festival ids without an entry in ../adapt.js get menus in task 6.
const timeZone = "Asia/Kolkata";
export const cities = {
  pune: {
    name: "Pune",
    lat: 18.5204,
    lon: 73.8567,
    region: "maharashtra-inland",
    timeZone,
    festivals: ["sankranti", "gudi-padwa", "ganesh-chaturthi", "diwali"],
  },
  mumbai: {
    name: "Mumbai",
    lat: 19.076,
    lon: 72.8777,
    region: "maharashtra-coast",
    timeZone,
    festivals: [
      "sankranti",
      "gudi-padwa",
      "ganesh-chaturthi",
      "navratri",
      "diwali",
    ],
  },
  delhi: {
    name: "Delhi",
    lat: 28.6139,
    lon: 77.209,
    region: "north",
    timeZone,
    festivals: ["lohri", "holi", "navratri", "diwali"],
  },
};

// Accepts "pune" or "Pune" (profile.city). Anything unknown is null.
export function getCity(value) {
  const id = typeof value === "string" ? value.toLowerCase() : "";
  return Object.hasOwn(cities, id) ? cities[id] : null;
}
