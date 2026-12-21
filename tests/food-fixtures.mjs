import { normalizeRecipe } from "../aws/api/recipes.js";
import { dateAt } from "../aws/api/provider.mjs";
export const foodFixtures = {
  async browse(id, page) {
    const title = "Carrot and tomato bowl";
    if (!id)
      return {
        source: "Foodoscope",
        items: [
          { title, id: "23" },
          { title: "Chicken", id: "24" },
        ],
        page,
        more: false,
      };
    return normalizeRecipe(
      {
        id,
        title,
        ingredients: [
          { ingredient: "Carrot", quantity: 200, unit: "g" },
          {
            ingredient: id === "23" ? "Tomato" : "Chicken",
            quantity: 100,
            unit: "g",
          },
        ],
        servings: 2,
        instructions: ["Steam the vegetables."],
      },
      id,
    );
  },
  async market(store, city) {
    return {
      city,
      source: "Agmarknet",
      expiresAt: new Date(Date.now() + 60000).toISOString(),
      prices: {
        Tomato: {
          unit: "INR/kg",
          unitAssumed: false,
          rate: 30,
          date: dateAt(Date.now()),
          district: city,
          marketCount: 1,
          markets: ["Test market"],
          commodities: ["Tomato"],
        },
      },
    };
  },
  async lookup(food) {
    return {
      food,
      source: "USDA FoodData Central",
      basis: "100 g",
      fdcId: 123,
      description: food + ", raw",
      nutrients: { Protein: { amount: 2, unit: "g" } },
    };
  },
};
