/**
 * Registration desk helper: map what the patient says ("my eye is red",
 * "عيني", "ear pain") to the clinic (doctor specialization) they should see.
 * Keyword matching in English and Arabic. It only suggests a clinic: the clerk
 * always confirms, and only clinics with doctors at this hospital are offered.
 */
const RULES: { specialization: RegExp; label: string; words: RegExp }[] = [
  { specialization: /ophthalm|eye/i, label: "Eye clinic", words: /\b(eye|eyes|vision|sight|blur|red eye|glasses|cataract)\b|عين|عيون|نظر|رؤية/i },
  { specialization: /\bent\b|otolaryng/i, label: "ENT clinic", words: /\b(ent|ear|ears|nose|throat|sinus|tonsil|hearing|nosebleed|deaf)\b|أذن|اذن|انف|أنف|حنجرة|بلعوم|لوز|سمع/i },
  { specialization: /cardio/i, label: "Heart clinic", words: /\b(heart|chest pain|palpitation|blood pressure|bp)\b|قلب|ضغط|خفقان/i },
  { specialization: /dermat/i, label: "Skin clinic", words: /\b(skin|rash|itch|acne|eczema|mole)\b|جلد|حكة|طفح|حب الشباب/i },
  { specialization: /ortho/i, label: "Bone & joint clinic", words: /\b(bone|fracture|joint|knee|back pain|shoulder|sprain)\b|عظم|كسر|مفصل|ركبة|ظهر/i },
  { specialization: /urolog/i, label: "Urology clinic", words: /\b(urine|kidney stone|prostate|bladder)\b|بول|كلية|حصى|بروستات/i },
  { specialization: /neuro/i, label: "Neurology clinic", words: /\b(headache|migraine|seizure|numb|stroke|dizz)\w*|صداع|شقيقة|تنميل|دوخة|صرع/i },
  { specialization: /pulmon|chest/i, label: "Chest clinic", words: /\b(cough|asthma|breath|wheez)\w*|سعال|كحة|ربو|ضيق تنفس/i },
  { specialization: /gyn|obstet/i, label: "Women's clinic", words: /\b(pregnan|period|gyn|antenatal)\w*|حمل|حامل|دورة/i },
  { specialization: /pediat/i, label: "Children's clinic", words: /\b(child|baby|infant|kid)s?\b|طفل|رضيع|أطفال/i },
  { specialization: /surg/i, label: "Surgery clinic", words: /\b(hernia|appendi|lump|gallbladder|wound)\w*|فتق|زائدة|مرارة|جرح/i },
  { specialization: /internal|family/i, label: "Internal medicine", words: /\b(diabet|sugar|fever|stomach|tired|weak)\w*|سكر|حمى|معدة|تعب/i },
];

/** Friendly clinic name for a specialization ("Ophthalmology" → "Eye clinic"). */
export function clinicLabel(specialization: string): string {
  const r = RULES.find((x) => x.specialization.test(specialization));
  return r && !/emergency/i.test(specialization) ? `${r.label} · ${specialization}` : specialization;
}

/** Suggest which of the available specializations fits the complaint (best first). */
export function suggestClinics(complaint: string, available: string[]): string[] {
  if (!complaint.trim()) return [];
  const hits: string[] = [];
  // The patient (or clerk) named the specialty itself: "cardiology", "orthopedic"
  const text = complaint.toLowerCase();
  for (const s of available) {
    const stem = s.toLowerCase().replace(/[^a-z]/g, "").slice(0, 6);
    if (stem.length >= 5 && text.replace(/[^a-z]/g, "").includes(stem)) hits.push(s);
  }
  for (const rule of RULES) {
    if (!rule.words.test(complaint)) continue;
    for (const s of available) if (rule.specialization.test(s) && !hits.includes(s)) hits.push(s);
  }
  return hits;
}
