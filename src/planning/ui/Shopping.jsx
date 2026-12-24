import { priceLabel } from "../../services.js";
import { changeQuantity, shoppingList } from "../shoppingQuantities.js";

export default function Shopping({
  household,
  plan,
  cart,
  setCart,
  prices,
  budget,
}) {
  const { quantities, pantry, purchased } = cart;
  const list = shoppingList(plan, {
    leftovers: cart.leftovers,
    household,
    quantities,
    pantry,
    purchased,
    prices: prices.prices,
  });
  const set = (change) => setCart((c) => ({ ...c, ...change }));
  const change = (item, how) =>
    set({
      quantities: changeQuantity(quantities, item.name, item.grams, how),
    });
  return (
    <div className="stack">
      <section className="card stack" aria-live="polite">
        <h2>
          Total ≈ ₹<span data-total>{list.total}</span>
        </h2>
        <small>
          {household} serving(s) per meal · pantry deducted before purchase
          edits
        </small>
        <p>Still to buy ≈ ₹{list.remaining}</p>
        {budget > 0 && (
          <>
            <progress
              aria-label="Budget used"
              max={budget}
              value={Math.min(list.total, budget)}
            />
            <small>
              {list.total > budget
                ? "₹" + (list.total - budget) + " over your ₹" + budget
                : "₹" + (budget - list.total) + " left of ₹" + budget}
            </small>
          </>
        )}
        <small>
          {prices.priceStatus === "estimate"
            ? "Catalogue price estimates."
            : "Wholesale observations from " +
              prices.source +
              ". Retail may differ. Missing quotes use catalogue estimates."}
        </small>
      </section>
      {list.groups.map((g) => (
        <section className="card stack" key={g.category}>
          <h3>{g.category}</h3>
          {g.items.map((item) => (
            <div className="pitem" key={item.name}>
              <label className="pinline">
                <input
                  type="checkbox"
                  checked={item.purchased}
                  onChange={(e) =>
                    set({
                      purchased: e.target.checked
                        ? [...purchased, item.name]
                        : purchased.filter((n) => n !== item.name),
                    })
                  }
                />
                {item.name}
                <small>
                  {prices.prices[item.name]
                    ? "₹" +
                      prices.prices[item.name].rate +
                      "/kg · " +
                      prices.prices[item.name].date
                    : "Estimated"}
                </small>
              </label>
              <span className="pstep">
                <button
                  type="button"
                  aria-label={"Less " + item.name}
                  onClick={() => change(item, { addUnits: -1 })}
                >
                  −
                </button>
                <input
                  type="number"
                  min="0"
                  aria-label={item.name + " grams to buy"}
                  value={item.grams}
                  onChange={(e) =>
                    change(item, { grams: Number(e.target.value) })
                  }
                />
                <button
                  type="button"
                  aria-label={"More " + item.name}
                  onClick={() => change(item, { addUnits: 1 })}
                >
                  +
                </button>
              </span>
              <label className="pinline">
                Have (g)
                <input
                  type="number"
                  min="0"
                  value={pantry[item.name] ?? ""}
                  onChange={(e) => {
                    // The pantry drives the amount again, so drop a typed quantity.
                    const { [item.name]: _, ...rest } = quantities;
                    set({
                      quantities: rest,
                      pantry: {
                        ...pantry,
                        [item.name]: Number(e.target.value),
                      },
                    });
                  }}
                />
              </label>
              <span>
                ₹{item.cost} ·{" "}
                {priceLabel(prices.prices[item.name], prices.priceStatus)}
              </span>
            </div>
          ))}
        </section>
      ))}
    </div>
  );
}
