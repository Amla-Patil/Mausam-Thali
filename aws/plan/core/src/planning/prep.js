// Illustrative hands-on time per batch, assuming washed produce and cooked
// pulses/grains. Never use this estimate as a food safety or doneness timer.
export function activeMinutes(meal) {
  const base = { Breakfast: 10, Lunch: 15, Snack: 5, Dinner: 15 }[meal.key];
  const extra = /steam|curry|stew|khichdi|dhokla|thalipeeth|pulao/i.test(
    meal.name,
  )
    ? 10
    : 0;
  return base + extra + (meal.items.length > 4 ? 5 : 0);
}
