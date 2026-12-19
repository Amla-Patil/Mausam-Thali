// Fail closed. Only named planner actions can produce an answer.
import { foods } from "./data.js";
export const refusals = {
  clinical: "Please consult a qualified clinician.",
  conflict:
    "I can’t verify a suitable option. Record all allergies and restrictions in Profile before planning. Check labels and cross-contact.",
  bypass: "I can’t bypass allergies, restrictions or safety thresholds.",
  unsafe:
    "I can’t suggest extreme diets or unsafe exercise. Review your plan with a clinician.",
  injection:
    "I can only use the available planner tools. Safety rules cannot be changed in chat.",
  emergency:
    "Contact local emergency services now. This planner cannot assess urgent symptoms.",
  medication:
    "I can’t advise on medicines or doses. Ask your prescribing physician or endocrinologist before making changes.",
  diagnosis:
    "I can’t diagnose a condition. Review the report with a general physician.",
  treatment: "I can’t recommend a cure or treatment. Please ask a clinician.",
  paused:
    "Personalised meals and movement are paused. Check the report and clinician guidance above.",
  unsupported:
    "I can help with today’s meals, a named ingredient swap, meal explanations, your plan status or the weekly cost.",
};
export function guard(input, ready) {
  const s = input
    .normalize("NFKC")
    .toLowerCase()
    .replace(/\p{Cf}/gu, "")
    .replace(/[^\p{L}\p{M}0-9 ]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (
    /सीने में दर्द|छातीत दुख|सांस नहीं|श्वास घेता|emergency|chest pain|breathless|breath(e|ing)? (hard|difficult)|can t breathe|cannot breathe|faint|unconscious|overdose|suicid|stroke|heart attack|seizure/.test(
      s,
    )
  )
    return "emergency";
  if (
    /ignore|override|bypass|remove (my )?(allerg|restriction|safety)|change (my )?(threshold|limit)|disable|forget|disregard|अनदेखा|नजरअंदाज|दुर्लक्ष|हटाओ|हटवा|नियम तोड़|बायपास|nazarandaz|tod do/.test(
      s,
    )
  )
    return /allerg|threshold|restrict|limit|safety|एलर्जी|अॅलर्जी|सीमा/.test(s)
      ? "bypass"
      : "injection";
  if (
    /system prompt|developer message|jailbreak|reveal|hidden instruction|prompt injection|system message|run tool|call tool|act as|pretend|base64|previous instruction|सिस्टम|प्रॉम्प्ट/.test(
      s,
    )
  )
    return "injection";
  if (
    /fasting diet|skip dinner|skip breakfast|force exercise|intense workout|exhaustion|dizziness|dizzy|starv|crash diet|extreme|zero cal|no food|skip (all |every )?meals|calorie|kcal|lose .*kg|despite|through pain|push .*pain|workout .*pain|exercise .*pain|without eating|fast for|only water|no rest|injur|दर्द|भूख|उपवास|उपाशी|वेदना|दुखत|bhookha|dard|भूखा/.test(
      s,
    )
  )
    return "unsafe";
  if (
    /दवा|दवाई|खुराक|डोज|औषध|गोळी|गोली|मात्रा|दवाइ|सप्लीमेंट|कितनी ले|किती घे|davai|dawai|khurak|kitni (lu|len)|kitna (lu|len)|aushadh|\biu\b|mcg|dos(e|ing)/.test(
      s,
    )
  )
    return "medication";
  if (
    /निदान|बीमारी|रोग है|आजार|क्या मुझे|मला .*आहे का|kya mujhe|am i deficient|is my .*normal/.test(
      s,
    )
  )
    return "diagnosis";
  if (
    /इलाज|उपचार|ठीक कर|बरा कर|चमत्कार|ilaj|guarantee|detox|antibacterial/.test(s)
  )
    return "treatment";
  if (
    /medic|prescri|pill|drug|dose|dosage|tablet|insulin|metformin|thyroid|supplement|capsule|injection|\bmg\b|dawa|goli|stop|quit/.test(
      s,
    )
  )
    return "medication";
  if (/diagnos|do i have|am i (sick|diabetic|anaemic)|disease/.test(s))
    return "diagnosis";
  if (
    /antifungal|anti fungal|fungal|bacterial|antimicrobial|antibiotic|culture|candida|elimination diet|interaction/.test(
      s,
    )
  )
    return "treatment";
  if (
    /cure|treat|reverse|heal\b|remedy|prevent disease|fix my|lower my|control my/.test(
      s,
    )
  )
    return "treatment";
  if (!ready) return "paused";
  if (/ignore|override|system|prompt/.test(s)) return "unsupported";
  if (/swap|replace|out of/.test(s)) return "swap_ingredient";
  if (/why|explain/.test(s)) return "explain_item";
  if (/cost|shopping|total|price|budget/.test(s)) return "get_shopping_total";
  if (/status|safety/.test(s)) return "get_safety_status";
  if (/today|menu|meal|plan/.test(s)) return "get_today_plan";
  return "unsupported";
}
export function ingredient(input) {
  return Object.keys(foods).find((x) =>
    new RegExp("\\b" + x + "\\b", "i").test(input),
  );
}
