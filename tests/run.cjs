require("./food.cjs");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const { JSDOM } = require("jsdom");
const { sample, foods } = require("../src/data.js");
const { buildPlan, assess } = require("../src/planner.js");
const { parseReportCSV, sampleWeather } = require("../src/services.js");
const { planText, shoppingCart } = require("../src/shopping.js");
const read = (f) => fs.readFileSync(f, "utf8");
const csv = read("public/samples/winter.csv");
assert.deepEqual(parseReportCSV(csv), sample);
for (const invalid of [
  csv.replace("g/dL", "x"),
  csv.replace("11.2", "-2"),
  csv.replace("LDL", "TSH"),
  csv.replace("380", "=5"),
  csv.trim().split("\n").slice(1).join("\n"),
])
  assert.throws(() => parseReportCSV(invalid));
assert.deepEqual(
  assess(parseReportCSV(read("public/samples/safety.csv"))).serious,
  [0, 3, 4],
);
for (const [i, v] of [
  [0, 7],
  [1, 130],
  [2, 72],
  [3, 190],
  [4, 200],
  [5, 15],
]) {
  const values = sample.slice();
  values[i] = v;
  assert.equal(buildPlan({}, values, sampleWeather()).length, 0);
}
console.log("PASS · CSV and six safety cutoffs");
for (const diet of ["Veg", "Eggs", "Non-veg"])
  for (const goal of [
    "General health",
    "Manage cholesterol",
    "Lose weight",
    "Build muscle",
  ])
    for (const values of [
      sample,
      [14, 30, 650, 70, 90, 3],
      [14, 12, 160, 75, 130, 6],
    ]) {
      const plan = buildPlan({ diet, goal }, values, sampleWeather());
      assert.equal(plan.length, 7);
      for (const d of plan) {
        assert.equal(d.meals.length, 4);
        for (const m of d.meals)
          for (const f of m.items)
            assert(foods[f].diet === "Veg" || foods[f].diet === diet);
      }
      assert(shoppingCart(plan).every((x) => Number.isFinite(x.cost)));
      const text = planText(plan, new Set(), "Sample");
      assert.equal(text.split("Breakfast:").length, 8);
      assert.doesNotMatch(text, /Hemoglobin|LDL|TSH/);
    }
console.log("PASS · 36 planner combinations, cart and export");

async function ui() {
  // Run the actual bundled React code in a DOM. jsdom does not load module scripts.
  const html = read("Mausam-Thali-Offline.html");
  const dom = new JSDOM(html, {
    runScripts: "outside-only",
    pretendToBeVisual: true,
  });
  const w = dom.window;
  w.scrollTo = () => {};
  w.HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  const $ = (s) => w.document.querySelector(s);
  const all = (s) => [...w.document.querySelectorAll(s)];
  const tick = () => new Promise((resolve) => setTimeout(resolve, 45));
  const click = async (el) => {
    assert(el);
    el.click();
    await tick();
  };
  const btn = (text, parent = "") =>
    all(parent + " button").find((x) => x.textContent.trim().startsWith(text));
  const go = (name) => click(btn(name, "nav"));
  const check = (pattern) => assert.match($("main").textContent, pattern);
  try {
    w.eval($("script").textContent);
    await tick();
    // A first visit is empty. Fictional data needs an explicit click.
    check(/Finish setting up your plan/);
    assert.equal($(".meal"), null);
    await go("Profile");
    assert.deepEqual(
      ["age", "height", "weight"].map((n) => $(`input[name=${n}]`).value),
      ["", "", ""],
    );
    await go("Today");
    await click(btn("Explore with fictional demo data"));
    assert.equal($("aside .chip").textContent, "Demo");
    const slide = async (h) => {
      const range = $("#clockPreview");
      Object.getOwnPropertyDescriptor(
        w.HTMLInputElement.prototype,
        "value",
      ).set.call(range, h);
      range.dispatchEvent(new w.Event("input", { bubbles: true }));
      await tick();
    };
    await slide(22);
    assert.equal(w.document.documentElement.dataset.scene, "night");
    await slide(10);
    assert.equal(w.document.documentElement.dataset.scene, "sun");
    check(/Winter walk/);
    const scene = $('select[aria-label="Weather scene"]');
    const selectScene = async (name) => {
      scene.value = name;
      scene.dispatchEvent(new w.Event("change", { bubbles: true }));
      await tick();
    };
    const root = w.document.documentElement;
    const original = $(".meal").textContent;
    for (const name of [
      "sun",
      "rain",
      "autumn",
      "snow",
      "spring",
      "mist",
      "night",
    ]) {
      await selectScene(name);
      assert.equal(root.dataset.scene, name);
      assert.equal(all("canvas.weatherFilm").length, 1);
      assert.equal($(".meal").textContent, original);
      check(/Winter walk/);
    }
    await click($(".pause"));
    assert.equal(root.dataset.motion, "off");
    await click($(".pause"));
    assert.equal(root.dataset.motion, "on");
    await selectScene("auto");
    await click(btn("Cold morning"));
    assert.equal(root.dataset.scene, "frost");
    await click(btn("Cold morning"));
    await click($("[role=switch]"));
    assert.equal(root.dataset.scene, "mist");
    console.log("PASS · Seven scenes, pause, auto and plan isolation");
    check(/Indoor stroll/);
    await click(btn("Cold morning"));
    check(/Cold morning warm-up/);
    await go("Move");
    assert.equal(all("details").length, 12);
    await go("Week plan");
    assert.equal(all(".days button").length, 7);
    await click(all(".days button")[2]);
    const before = $(".budget").textContent;
    await click($(".shop input"));
    assert.notEqual($(".budget").textContent, before);
    await go("Profile");
    check(/BMI 22.0/);
    await click(btn("Save profile"));
    assert.equal(all("tbody input").length, 6);
    await click(btn("Safety demo"));
    check(/Please see a doctor soon/);
    await click(btn("Confirm values"));
    for (const screen of ["Today", "Week plan", "Move"]) {
      await go(screen);
      check(/Please see a doctor soon/);
      assert(!$(".meal,.move,.shop,details:not(.studio details)"));
    }
    await go("Doctors");
    assert.equal(all("article").length, 3);
    await click(btn("Show 3 more samples"));
    assert.equal(all("article").length, 6);
    await click(btn("Share report"));
    assert.match($("dialog").textContent, /24 hours/);
    await click(btn("Close"));
    await go("Report");
    const input = $("input[type=file]");
    Object.defineProperty(input, "files", {
      value: [{ name: "winter.csv", size: csv.length, text: async () => csv }],
    });
    input.dispatchEvent(new w.Event("change", { bubbles: true }));
    await tick();
    check(/Six values imported/);
    await go("Today");
    assert(!$(".meal"), "CSV import needs confirmation");
    await go("Report");
    await click(btn("Confirm values"));
    assert.equal(all(".meal").length, 4);
    await click(btn("Guest", "header"));
    check(/Guest mode/);
    // No sign-in button in a build without account settings.
    assert.equal(btn("Sign in"), undefined);
    check(/Accounts are disabled in this build/);
    await click(btn("Continue as Guest"));
    assert.equal(all(".meal").length, 4);
    await go("Report");
    const partial = "test,value,unit\nVitamin D,23,ng/mL";
    const upload = $("input[type=file]");
    Object.defineProperty(upload, "files", {
      value: [{ name: "single.csv", size: partial.length, text: async () => partial }],
    });
    upload.dispatchEvent(new w.Event("change", { bubbles: true }));
    await tick();
    check(/Partial CSV imported/);
    assert.equal(all("tbody input").length, 1);
    assert.equal($("tbody input").value, "23");
    await click(btn("Add measurement"));
    assert.equal(all("tbody input").length, 6);
    assert.equal(all("tbody input").filter(x => x.value === "").length, 5);
    await click(btn("Confirm values"));
    check(/Partial report/);
    assert.equal(all(".meal").length, 4);
    assert.doesNotMatch($("main").textContent, /Glucose in range|Hb missing|B12 missing|Discuss your TSH/);
    console.log("PASS · Single-result import, expansion and confirmed plan");
    await click(btn("Delete my data", "footer"));
    await click(btn("Delete my data", "dialog"));
    assert.equal($("[name=age]").value, "");
    await go("Today");
    assert(!$(".meal"));
    console.log(
      "PASS · Bundled React screens, toggles, safety gate, CSV upload, sharing and deletion",
    );
  } finally {
    w.close();
  }
}
require("./weather.cjs")()
  .then(ui)
  .catch((e) => {
    console.error(e.message.slice(0, 600));
    process.exitCode = 1;
  });
