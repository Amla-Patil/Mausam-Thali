import limits from "./safety-policy.json" with { type: "json" };
("use strict");

const sample = [11.2, 16, 380, 146, 92, 2.5];
// Illustrative adult ranges and conservative demo stops, never clinical triage.
const labs = [
  ["Hemoglobin", "g/dL", 12, 16, null, "General physician"],
  ["Vitamin D", "ng/mL", 20, 50, null, "Endocrinologist"],
  ["Vitamin B12", "pg/mL", 200, 900, null, "General physician"],
  ["LDL", "mg/dL", 20, 100, null, "Physician or cardiologist"],
  ["Fasting glucose", "mg/dL", 70, 100, null, "Diabetologist"],
  ["TSH", "mIU/L", 0.4, 4, null, "Endocrinologist"],
];
for (const lab of labs) {
  const [min, max] = limits[lab[0]];
  lab[4] = (x) => x < min || (lab[0] === "Vitamin B12" ? x > max : x >= max);
}
// Winter pantry. Prices in INR/kg.
const foods = {};
for (const [category, rows] of Object.entries({
  Vegetables:
    "Methi मेथी iron 60|Spinach पालक iron 50|Carrot गाजर carotene 50|Peas मटर fibre 90|Beetroot चुकंदर folate 55|Cauliflower गोभी fibre 40|Radish मूली fibre 35|Mushrooms मशरूम D 280|Tomato टमाटर C 45|Cabbage पत्तागोभी fibre 45|Ginger अदरक potassium 130|Onion कांदा fibre 40|Corn मक्का fibre 70|Cucumber खीरा fibre 50|Mint पुदीना flavour 150|Pepper कालीमिर्च flavour 800",
  Fruit:
    "Amla आंवला C 100|Lemon नींबू C 110|Guava अमरूद C 80|Orange संतरा C 90|Pomegranate अनार fibre 160|Banana केला potassium 45",
  "Grains & pulses":
    "Bajra बाजरा iron 55|Ragi नाचणी calcium 80|Jowar ज्वारी fibre 60|Oats जई fibre 165|Poha पोहे carbohydrate 65|Rice चावल carbohydrate 95|Moong मूंग protein 135|Chana चना iron 95|Masoor मसूर protein 110|Rajma राजमा protein 150|Dalia दलिया fibre 65|Besan बेसन protein 90",
  "Nuts, seeds & extras":
    "Til तिल calcium 210|Peanuts मूंगफली protein 145|Flax अलसी fibre 185|Dates खजूर fibre 320|Jaggery गुड़ sugar 75|Almonds बादाम fat 800",
  "Dairy & proteins":
    "Paneer पनीर protein 430|Curd दही B12 85|Eggs अंडे D,B12 140 Eggs|Fish मछली D,B12 450 Non-veg|Chicken मुर्गी protein 260 Non-veg",
}))
  for (const row of rows.split("|")) {
    const [name, local, nutrients, price, diet = "Veg"] = row.split(" ");
    foods[name] = { name, local, category, nutrients, price: +price, diet };
  }
const routines = [
  [
    "Winter walk",
    25,
    "Outdoor",
    "Easy",
    "Walk slowly for 5 min, comfortably for 15, then slow down for 5.",
  ],
  [
    "Park intervals",
    20,
    "Outdoor",
    "Moderate",
    "Start and end with 5 easy minutes. Alternate brisk and easy minutes for 10.",
  ],
  [
    "Garden mobility",
    15,
    "Outdoor",
    "Easy",
    "Walk for 5 min, roll shoulders and circle ankles with support for 5, then stroll for 5.",
  ],
  [
    "Steady cycling",
    30,
    "Outdoor",
    "Moderate",
    "Ride on a safe flat route. Start and finish with 5 easy minutes.",
  ],
  [
    "Hill intervals",
    20,
    "Outdoor",
    "Vigorous",
    "Trained walkers only. Warm up for 5 min, alternate a minute uphill and a minute easy for 10, cool down for 5.",
  ],
  [
    "Walk and jog",
    24,
    "Outdoor",
    "Vigorous",
    "Experienced runners only. Walk 6 min, alternate jogging and walking for 12, walk 6 min.",
  ],
  [
    "Indoor stroll",
    15,
    "Indoor",
    "Easy",
    "March gently for 3 min, walk room to room for 9, then slow for 3.",
  ],
  [
    "Chair mobility",
    12,
    "Indoor",
    "Easy",
    "Sit on a stable chair. Spend 4 minutes each on shoulder rolls, heel lifts and gentle seated steps.",
  ],
  [
    "Strength circuit",
    20,
    "Indoor",
    "Moderate",
    "Warm up for 5 min. Alternate chair rises and wall presses with rests for 10. Cool down for 5.",
  ],
  [
    "Dance break",
    18,
    "Indoor",
    "Moderate",
    "Step gently for 4 min, dance comfortably for 10, slow down for 4.",
  ],
  [
    "Fast feet",
    15,
    "Indoor",
    "Vigorous",
    "Trained adults only. Walk 5 min, alternate 20 seconds of fast steps with 40 seconds easy five times, then walk 5 min.",
  ],
  [
    "Cold morning warm-up",
    8,
    "Indoor",
    "Easy",
    "Spend 2 minutes each on shoulder rolls, ankle circles, easy marching and gentle side steps. Use a chair for balance.",
  ],
];

export { labs, routines, foods, sample };

// Shopping labels. Order follows the catalogue above.
const hindi =
  "मेथी|पालक|गाजर|मटर|चुकंदर|फूलगोभी|मूली|मशरूम|टमाटर|पत्तागोभी|अदरक|प्याज़|मक्का|खीरा|पुदीना|काली मिर्च|आंवला|नींबू|अमरूद|संतरा|अनार|केला|बाजरा|रागी|ज्वार|जई|पोहा|चावल|मूंग|चना|मसूर|राजमा|दलिया|बेसन|तिल|मूंगफली|अलसी|खजूर|गुड़|बादाम|पनीर|दही|अंडे|मछली|चिकन".split(
    "|",
  );
const marathi =
  "मेथी|पालक|गाजर|वाटाणा|बीट|फ्लॉवर|मुळा|अळिंबी|टोमॅटो|कोबी|आले|कांदा|मका|काकडी|पुदिना|काळी मिरी|आवळा|लिंबू|पेरू|संत्रे|डाळिंब|केळे|बाजरी|नाचणी|ज्वारी|ओट्स|पोहे|तांदूळ|मूग|हरभरा|मसूर|राजमा|गव्हाचा रवा|बेसन|तीळ|शेंगदाणे|जवस|खजूर|गूळ|बदाम|पनीर|दही|अंडी|मासे|चिकन".split(
    "|",
  );
Object.values(foods).forEach((f, i) => {
  f.hi = hindi[i];
  f.mr = marathi[i];
});
