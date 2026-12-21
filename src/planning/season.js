export function seasonOf(date) {
  const month = Number(/^\d{4}-(\d{2})-\d{2}$/.exec(date ?? "")?.[1]);
  if (!(month >= 1 && month <= 12)) return null;
  if (month >= 11 || month <= 2) return "winter";
  if (month <= 5) return "summer";
  return month <= 9 ? "monsoon" : "transitional";
}
