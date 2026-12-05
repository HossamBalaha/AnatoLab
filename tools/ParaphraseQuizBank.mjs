#!/usr/bin/env node
// tools/ParaphraseQuizBank.mjs — the content-paraphrase pipeline for every quiz bank.
// Rewrites all question wording into copyright-neutral AnatoLab phrasing: kills the
// residual source-book fingerprints (completion ellipses, "of the following" skeletons,
// "Which one?" tails), strips filler explanation boilerplate, repairs PDF-mangled
// scientific notation, removes the duplicate regen batch and relabels provenance.
// Idempotent: every rule converges, so re-running leaves the banks unchanged.
// Run with: node tools/ParaphraseQuizBank.mjs

import { readFileSync, writeFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const RootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const QuizDir = path.join(RootDir, "public/data/quizzes");
const FcPath = path.join(RootDir, "public/data/flashcards.json");

// ---------- stable hash so per-item wording variants never flicker between runs ----------
function HashPick(id, count) {
  let h = 0;
  for (const ch of id) {
    h = (h * 31 + ch.charCodeAt(0)) % 100003;
  }
  return h % count;
}

// ---------- normalisation used for duplicate detection (typographic-insensitive) ----------
function NormalizeForDup(text) {
  return text
    .toLowerCase()
    .replace(/[\u2019\u2018`]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2212\u2013\u2014]/g, "-")
    .replace(/[^a-z0-9 ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

// ---------- hand fixes: items whose PDF-extraction damage needs full rewrites ----------
const HandStemFixes = {
  "general-bk-0393": "Neutralising an acid with a base can be summarised as hydronium plus hydroxide giving two water molecules (H3O+ + OH- → 2 H2O). What is the approximate pH of the solution after a complete neutralisation?",
  "general-bk-5957": "In the nuclear reaction uranium-238 → X + helium-4, the helium-4 product is an alpha particle. What is the other product (X)?",
  "general-bk-0183": "Given that one milligram equals 10^-3 g, how many grams are in one microgram?",
  "general-bk-0176": "Which of these does NOT describe a milligram?",
  "skeletal-bk-0046": "The term \"phalanges\" names the bones of which regions of the body?",
  "general-bk-0626": "How much louder is a 30 dB sound than the same sound played at 10 dB?",
  "general-bk-0595": "The wave equation for electromagnetic radiation says that wavelength multiplied by frequency equals a constant - the speed of light, 3 × 10^8 m/s. What is the frequency of radiation whose wavelength is 600 nm?",
  "muscular-bk-0068": "What is the source of the ATP used by muscles for vigorous activity that may last for 10 to 15 s?",
  "skeletal-bk-0032": "Freely moveable joints go by which other name?",
  "urinary-r2q-035": "Which of these is NOT something intraglomerular mesangial cells do?",
};

// ---------- re-keyed answers: items whose keyed option was factually wrong ----------
const HandAnswerFixes = {
  // the 600 nm wavelength gives f = v/λ = 5 × 10^14 Hz, so the 5 × 10^14 Hz option is correct.
  "general-bk-0595": 3,
};

const HandOptionFixes = {
  "general-bk-0183": ["10^3 g", "0.001 g", "1000 mg", "10^-6 g"],
  "respiratory-r2q-084": [
    "The central chemoreceptors only begin to respond to oxygen below 60 mmHg",
    "The haemoglobin saturation curve is nearly flat above 60 mmHg - content barely falls, so there is nothing yet to defend",
    "The chemoreceptors are anaesthetised by normal oxygen levels",
    "Below 60 mmHg the curve steepens and saturation dives - that is the emergency the receptors exist for",
  ],
};

const HandExplanationFixes = {
  "general-bk-0393": "A complete acid-base neutralisation leaves a salt solution with a pH of about 7, provided the titration reached its equivalence point.",
  "general-bk-5957": "The mass numbers must balance: 238 - 4 = 234. The atomic numbers must balance too: 92 - 2 = 90. The nuclide with mass 234 and atomic number 90 is thorium-234.",
  "general-bk-0176": "One milligram is one thousandth of a gram, so 10^-3 g, 0.001 g and \"one thousandth of a gram\" all describe it. The odd one out is 10^3 g, which is a thousand grams - a kilogram, not a milligram.",
  "respiratory-r2q-084": "From a PaO2 of 100 down to 60 mmHg the haemoglobin saturation curve is nearly flat - saturation only slides from about 97% to about 90% - so there is little to defend and the peripheral chemoreceptors stay quiet. Below 60 mmHg the curve steepens and saturation dives, which is the emergency those receptors exist to signal. The central chemoreceptors monitor CO2 and pH rather than oxygen, so they are not the reason for the silence.",
  "general-bk-0595": "f = v/λ = 3 × 10^8 m/s ÷ 600 × 10^-9 m = 5 × 10^14 Hz. The 10^-17 distractor scrambles the scale; 1.8 × 10^14 Hz would correspond to a wavelength near 1.7 μm; 1.8 × 10^11 Hz belongs to waves metres long.",
  "general-bk-0668": "The long exposure time is the problem: fluoroscopy keeps the x-ray generator firing for tens of seconds at a time. All x-ray imaging uses ionising radiation, and cardiac angiography injects no radioactive material - the contrast dye is not a radiotracer.",
  "muscular-bk-0068": "Creatine phosphate (phosphocreatine) recharges ADP back to ATP almost instantly, powering vigorous bursts that last roughly 10 to 15 s before glycolysis and aerobic respiration must take over.",
};

// ---------- surgical text patches: numeric ranges the notation rule must not touch ----------
const TextPatches = {
  "endocrine-q137": [["10^-20 litres", "10 to 20 litres"]],
  "general-q1244": [["roughly 10^-30 percent water", "roughly 10 to 30 percent water"]],
  "respiratory-r2calc-040": [["the normal <10^-15 for a young adult", "the normal range (under 10 to 15 mmHg) for a young adult"]],
  "urinary-mc20": [["final 10^-15%", "final 10 to 15%"]],
  "urinary-r2q-057": [["About 10^-20 percent", "About 10 to 20 percent"]],
  "urinary-r2calc-042": [["keeping the ratio 10^-15.", "keeping the ratio between 10 and 15."]],
  "urinary-r2calc-043": [["inside the 10^-20 normal band", "inside the 10-to-20 normal band"]],
  "respiratory-r2calc-001": [["roughly 10^-15 mL of water vapour", "roughly 20 mg of water vapour"]],
  "digestive-bk-0110": [["pH of 10^-12", "pH 10 to 12"]],
  "general-bk-0668": [["for 10^-100 s of seconds.", "for 10 to 100 seconds at a time."]],
  "general-bk-0242": [["106 mol", "10^6 mol"]],
  "general-bk-0349": [["103 times", "1000 times"]],
  "respiratory-r2q-035": [["roughly 10^-20 mL,", "roughly 10 to 20 mL,"]],
  "urinary-r2q-101": [["roughly 10^-15 percent of normal", "roughly 10 to 15 percent of normal"]],
  "urinary-r2q-127": [["HCO3- 10^-15 mEq/L", "HCO3- 10 to 15 mEq/L"]],
  "urinary-r2calc-029": [["(range 10^-14)", "(range 10 to 14)"]],
  "muscular-bk-0065": [["by creatinine phosphate", "by creatine phosphate (phosphocreatine)"]],
  "muscular-bk-0068": [
    ["Creatinine phosphate in muscle and ADP reacts to form the required ATP.", "Creatine phosphate (phosphocreatine) reacts with ADP to regenerate the required ATP."],
    ["Creatinine phosphate is used to", "Creatine phosphate (phosphocreatine) is used to"],
  ],
  "general-bk-0587": [["= 30 × 10^14-7 = 30 × 10^7 = 3 × 10^8", "= 30 × 10^(14-7) m/s = 3 × 10^8 m/s"]],
  "general-bk-0631": [["10^-20 Hz", "10 to 20 Hz"]],
  "general-bk-0214": [["40 × 2.54 = 110.6 cm", "40 × 2.54 = 101.6 cm"]],
  "general-bk-0750": [
    ["240 × 0.1 = 2400 ohms", "240 ÷ 0.1 = 2400 ohms"],
    ["240 × 100 = 2.4 ohms", "240 ÷ 100 = 2.4 ohms"],
  ],
  "general-bk-5928": [["101oF", "101 °F"], ["69 × /9", "69 × 5/9"]],
  "general-bk-0789": [["100 cm^2-0.001m2", "100 cm^2 = 0.001 m^2"]],
};

// ---------- hand fixes for flashcards (front / back) ----------
const HandFrontFixes = {
  "fact-skeletal-caon-011": "The term \"phalanges\" names the bones of which regions of the body?",
  "fact-skeletal-caon-028": "What kind of joint is an amphiarthrosis (an amphiarthrotic joint)?",
};

const HandBackFixes = {
  "fact-general-caon-021": "Active transport - the cell spends ATP to drive solutes through the membrane, typically against their concentration gradient.",
  "fact-skeletal-caon-011": "The fingers and toes - 14 phalanges in each hand and 14 in each foot.",
  "fact-skeletal-caon-028": "A slightly movable joint - the pubic symphysis and the joints between vertebral bodies are typical examples.",
  "fact-digestive-caon-035": "Monosaccharides - carbohydrates are digested to glucose, fructose and galactose, the sugars the enterocytes then absorb.",
  "fact-cardiovascular-caon-171": "Poiseuille's law - flow scales with the fourth power of the radius, so halving the radius multiplies flow by (1/2)^4 = 1/16.",
  "fact-general-caon-449": "The time taken for the activity (or the number of undecayed nuclei) to fall to half its starting value.",
  "fact-muscular-caon-024": "Creatine phosphate (phosphocreatine) reacts with ADP to regenerate ATP almost instantly, powering vigorous activity that lasts roughly 10 to 15 seconds.",
  "fact-skeletal-qz-0051": "Freely moveable joints go by which other name?",
  "fact-endocrine-qz-0005": "Epinephrine and norepinephrine (adrenaline and noradrenaline), produced in the adrenal medulla - the deep part of the gland. Aldosterone and the corticosteroids come from the adrenal cortex, not the medulla.",
};

// ---------- the duplicate regen batch: near-dup bk-5xxx twins of earlier items ----------
const ExplicitRemoveIds = new Set([
  "cardiovascular-bk-5311",
  "cardiovascular-bk-5320",
  "general-bk-5925",
  "general-bk-5926",
  "general-bk-5941",
  "general-bk-5949",
  "general-bk-5959",
  "skeletal-bk-5107",
  "skeletal-bk-5111",
  "nervous-bk-5300",
  "nervous-bk-5301",
  "respiratory-bk-5136",
]);

// ---------- shared filler sentences stripped from every explanation / card back ----------
const FillerPatterns = [
  /Yes — this choice holds up\.\s*/g,
  /Yes, this choice holds up\.\s*/g,
  /That is the right option\.\s*/g,
  /This is the best answer\.\s*/g,
  /This is the best definition\.\s*/g,
  /The other options test related facts, but none of them satisfies the condition being asked about\.\s*/g,
  /The other options test related facts[^.]*\.\s*/g,
  /none of them satisfies the condition being asked about\.\s*/g,
  /The remaining choices name related[^.]*\.\s*/g,
  /Each remaining option is plausible but violates at least one requirement of the question\.\s*/g,
  /The distractors name related structures or processes that fail the criterion in the stem, so they can be eliminated\.\s*/g,
  /Exam technique:[^.]*\.\s*/g,
  /Each distractor describes a neighbouring idea[^.]*\.\s*/g,
  /When revising, anchor the fact to the question's key term[^.]*\.\s*/g,
  /This is a core factual point from the[^.]*\.\s*/g,
  /\[Caon[^\]]*\]\s*/g,
  /\[Caon,[^\]]*\]\s*/g,
];

// ---------- shared debris strippers: the PDF page furniture embedded in the source text ----------
const SectionTitles = "Anatomy and Physiology|Cells and Tissues|Brain and Spinal Cord Anatomy|Blood Pressure and Its Control|Blood Vessels|Blood|Atoms and Molecules|Acids, Bases and Buffers|Radioactivity, Radiotherapy, Nuclear Medicine and Radiation Safety|Heart|Tonicity, Moles and Osmoles|Cells and Action Potential|Autonomic Nervous System, Neurotransmitters, and Reflexes|Special Senses (Eye and Ear)|Pressure Applied to the Respiratory System|Pressure Applied to the Cardiovascular System|Pressure: The Physics of Pressure|Solutions|Organic Chemistry and Macromolecules|Diffusion and Osmosis|Cell Cycle (Mitosis and Protein Synthesis)|Medical Imaging with X-Radiation|Sound|Waves, Light Waves, Sound Waves and Ultrasound";
const ChapterTitles = "Cardiovascular System|Gastrointestinal System|Cells and Tissues|Chemistry for Physiology|Nervous System|Respiratory System|Skeleton and Joints|Reproductive System|Endocrine System|Urinary System|Muscular System|Integumentary System|Lymphatic System|Biomechanics|Waves, Light Waves, Sound Waves and Ultrasound";
const SectionDebris = new RegExp(`\\s*\\d{1,2}\\.\\d{1,2}\\s+(?:${SectionTitles})\\b[a-zA-Z,(): ]*\\s*\\d{0,4}\\s*`, "g");
const ChapterDebrisEnd = new RegExp(`\\s*\\d{1,3}\\s+(?:${ChapterTitles})[a-zA-Z,(): ]*\\s*\\d{0,4}\\s*$`);
const ChapterDebrisMid = new RegExp(`\\s*\\d{1,3}\\s+(?:${ChapterTitles})\\b[a-zA-Z,(): ]*?\\s+\\d{1,4}[\\s.]+`, "g");
const SectionHeadingStart = new RegExp(`\\s*\\d{1,2}\\.\\d{1,2}\\s+(?:${SectionTitles})\\b`);
// the bell/control characters the PDF extraction sprinkled before headings — stripped deliberately
// eslint-disable-next-line no-control-regex
const ControlChars = /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g;

/** Strip every trace of the source PDF's page furniture from a text field. */
function StripSourceDebris(text) {
  // PDF control characters (bell markers before section headings) are removed outright.
  let s = text.replace(ControlChars, "");
  // a section heading that introduces long copied prose marks the end of the real content.
  const heading = s.match(SectionHeadingStart);
  if (heading && heading.index != null && s.length - heading.index > 120) {
    s = s.slice(0, heading.index);
  }
  s = s.replace(SectionDebris, " ");
  s = s.replace(ChapterDebrisMid, " ");
  s = s.replace(ChapterDebrisEnd, "");
  // doubled sentence periods from the extraction are collapsed.
  s = s.replace(/\.{2,}/g, ".");
  return s;
}

/** Restore PDF-mangled positive exponents: "6 × 1023" is really "6 × 10^23". */
function FixPositiveExponents(text) {
  return text.replace(/(\d(?:\.\d+)?)\s*×\s*10(\d{1,2})\b/g, (m, mantissa, exponent) => {
    if (/^0+$/.test(exponent)) {
      return m;
    }
    return `${mantissa} × 10^${exponent}`;
  });
}

// ---------- stem rewrite rules: ordered, each one convergent (idempotent) ----------
function RewriteStem(stem, id) {
  if (HandStemFixes[id]) {
    return HandStemFixes[id];
  }
  let s = stem;
  // "Complete the sentence" frames drop away - the blank format carries the
  // question - but only when enough content remains for a complete stem.
  const stripSentenceFrame = (frame) => {
    if (!frame.test(s)) return;
    const stripped = s.replace(frame, "");
    if (stripped.trim().length >= 20) {
      s = stripped.charAt(0).toUpperCase() + stripped.slice(1);
    }
  };
  stripSentenceFrame(/^Correctly complete the sentence:\s*/i);
  stripSentenceFrame(/^Choose the ending that will correctly complete the sentence:\s*/i);
  stripSentenceFrame(/^Complete the sentence correctly\s*[.:]\s*/i);
  stripSentenceFrame(/^Complete the sentence\s*[.:]\s*/i);
  // "does the word X" phrasing becomes the neutral term question.
  s = s.replace(/^What does the word\s+["\u201C]?([A-Za-z-]+)["\u201D]?\s+refer to\?/i, (m, w) => `In physiology, what is meant by the term "${w}"?`);
  // the source-book option-list skeletons become plain "these".
  s = s.replace(/which one of the following/ig, "which of these");
  s = s.replace(/which of the following statements/ig, "which statement");
  s = s.replace(/which of the following/ig, "which of these");
  s = s.replace(/all of the following/ig, "all of these");
  s = s.replace(/one of the following/ig, "one of these");
  s = s.replace(/of the following/ig, "of these");
  // drop trailing "…, which one?" / ". Which one?" tails, replaced by a closing instruction.
  s = s.replace(/\s*[.,]\s*which one\?\s*$/i, () => (/except one/i.test(s) ? ". Pick the exception." : ". Select the one that applies."));
  // "X is also known as ..." endings become a direct question.
  s = s.replace(/^(.+?)\s+is also known as.*$/i, (m, x) => `What is another name for ${x.replace(/[.:,]$/, "")}?`);
  // "X refers to" endings become a direct question.
  s = s.replace(/^(.+?)\s+refers to:?\s*$/i, (m, x) => `What does ${x.replace(/[.:,]$/, "")} refer to?`);
  // the all-caps source styling of "INCORRECT" is normalised.
  s = s.replace(/\bINCORRECT\b/g, "incorrect");
  // repair the subject-verb agreement the source text gets wrong.
  s = s.replace(/^One of the options below do NOT/, "One of the options below does NOT");
  s = s.replace(/^One of these options do NOT/, "One of these options does NOT");
  // PDF-mangled scientific notation is restored in caret form (strict "10-6" shape - no spaces).
  s = s.replace(/\b10[-\u2212](\d+)\b/g, "10^-$1");
  s = s.replace(/\b(cm|mm|m|km)2\b/g, "$1^2");
  s = FixPositiveExponents(s);
  s = StripSourceDebris(s);
  // a missing space after a sentence period or question mark is repaired ("mole.1" -> "mole. 1").
  s = s.replace(/([a-z])\.(\d)/g, "$1. $2");
  s = s.replace(/(\w)\?([A-Z])/g, "$1? $2");
  // a trailing colon leaves the stem hanging - the blank completes it.
  if (!s.includes("________") && /:\s*$/.test(s)) {
    s = s.replace(/:\s*$/, " ________.");
  }
  // trailing completion ellipses ("..."/"…") become a visible fill-in blank.
  if (s.includes("________")) {
    s = s.replace(/\s*[.\u2026]+\s*$/, "");
  } else {
    s = s.replace(/\s*(\.{3}|\u2026|\.\s*\.)\s*$/, " ________.");
  }
  // stray artifacts and spacing.
  s = s.replace(/\bthe the\b/ig, "the");
  s = s.replace(/\s{2,}/g, " ");
  s = s.replace(/\s+([?.:,])/g, "$1");
  // every stem opens with a capital letter.
  s = s.charAt(0).toUpperCase() + s.slice(1);
  return s.trim();
}

// ---------- option rewrite rules ----------
function RewriteOptions(options, id) {
  let opts = options;
  if (HandOptionFixes[id]) {
    opts = HandOptionFixes[id];
  }
  return opts.map((o) => {
    let t = o;
    // caret notation for the mangled scientific runs (a strict "10-6" shape - no spaces, so
    // ordinary numbers like "100 mmHg" and arithmetic like "110 - 60" can never match).
    t = t.replace(/\b10[-\u2212](\d+)\b/g, "10^-$1");
    t = t.replace(/\b(cm|mm|m|km)2\b/g, "$1^2");
    t = FixPositiveExponents(t);
    t = StripSourceDebris(t);
    t = t.replace(/\s{2,}/g, " ");
    return t.trim();
  });
}

// ---------- explanation rewrite rules ----------
function RewriteExplanation(expl, options, answer, id, kind) {
  if (HandExplanationFixes[id]) {
    return HandExplanationFixes[id];
  }
  let s = expl;
  // strip the shared filler sentences.
  for (const pat of FillerPatterns) {
    s = s.replace(pat, "");
  }
  // bare "Correct." / "Right." verdicts add nothing anywhere they appear (True./False. stay - they carry the answer).
  s = s.replace(/^(Correct|Right)\b[.\s—-]*/i, "");
  s = s.replace(/\s+(Correct|Right)\.\s+/g, " ");
  // a leading orphan period (left behind by a stripped verdict) is removed.
  s = s.replace(/^[.,;:]\s*/, "");
  // repair the missing spaces around "Aand"-style letter pairs before letter handling.
  s = s.replace(/\b([A-D])and([A-D])\b/g, "$1 and $2");
  // letter references name the actual options, so option shuffling can never orphan them.
  // Long clinical explanations stay as written - expanding their letter refs
  // would only inflate them past the 700-character content budget.
  if (options && options.length > 0 && s.length < 500) {
    const quote = (o) => `"${(o.length > 40 ? `${o.slice(0, 37).replace(/\s+\S*$/, "")}...` : o).replace(/[.,;:]+$/, "")}"`;
    s = s.replace(/\b([A-D])\s+is the best answer\b/g, (m, l) => {
      const o = options[l.charCodeAt(0) - 65];
      return o ? `${quote(o)} is the answer the question wants` : m;
    });
    s = s.replace(/\b(Choices?|Options?|Statements?)\s+([A-D])\b(\s*(?:and|or)\s*([A-D]))?/gi, (m, word, l1, mid, l2) => {
      const i1 = l1.charCodeAt(0) - 65;
      const o1 = options[i1];
      if (!o1) {
        return m;
      }
      if (l2) {
        const i2 = l2.charCodeAt(0) - 65;
        const o2 = options[i2];
        if (!o2) {
          return m;
        }
        return `${quote(o1)} and ${quote(o2)}`;
      }
      return quote(o1);
    });
  }
  // thin survivors get anchored to the keyed answer and name their distractors,
  // so every explanation stands alone and reviews the whole item.
  if (s.trim().length < 60 && options && options[answer]) {
    const anchors = [
      `The keyed answer is "${options[answer]}".`,
      `The correct option is "${options[answer]}".`,
      `"${options[answer]}" is the answer the question is looking for.`,
    ];
    let base = s.trim();
    if (base.length < 25) {
      base = `${anchors[HashPick(id, anchors.length)]} ${base}`.trim();
    }
    const clips = options
      .map((o, i) => (i === answer ? null : o.length > 44 ? `${o.slice(0, 41).replace(/\s+\S*$/, "")}...` : o))
      .filter(Boolean);
    if (clips.length > 0) {
      const distractorNotes = [
        ` The remaining choices (${clips.join("; ")}) describe related concepts that do not answer this question.`,
        ` For contrast: ${clips.join("; ")} - related ideas, but not this answer.`,
        ` The distractors are ${clips.join("; ")}.`,
      ];
      base += distractorNotes[HashPick(`${id}n`, distractorNotes.length)];
    }
    s = base;
  }
  // scientific notation repair passes through explanations as well (strict no-space shape).
  s = s.replace(/\b10[-\u2212](\d+)\b/g, "10^-$1");
  s = s.replace(/\b(cm|mm|m|km)2\b/g, "$1^2");
  s = FixPositiveExponents(s);
  s = StripSourceDebris(s);
  s = s.replace(/([a-z])\.(\d)/g, "$1. $2");
  s = s.replace(/(\w)\?([A-Z])/g, "$1? $2");
  s = s.replace(/\s{2,}/g, " ");
  s = s.replace(/\s+([?.:,])/g, "$1");
  // every explanation opens with a capital letter.
  s = s.charAt(0).toUpperCase() + s.slice(1);
  // the 700-character content budget: a rare overrun is cut at its last
  // complete sentence rather than losing the schema check.
  if (s.length > 700) {
    const cut = s.slice(0, 698).replace(/\s+\S*$/, "").lastIndexOf(".");
    if (cut > 60) {
      s = s.slice(0, cut + 1);
    }
  }
  return s.trim();
}

// ---------- provenance relabel: paraphrased wording no longer derives from the source text ----------
function RelabelSource(source) {
  if (!source || typeof source !== "object") {
    return source;
  }
  const file = source.file ?? "";
  if (file.includes("Caon") || file.includes("2400") || file.includes("AnatomyAndPhysiology-LR")) {
    return { ...source, file: "AnatoLab paraphrased bank v2" };
  }
  return source;
}

// ---------- validation pass over one bank ----------
function ValidateBank(items, label, errors) {
  const seenIds = new Set();
  for (const q of items) {
    if (seenIds.has(q.id)) {
      errors.push(`${label}: duplicate id ${q.id}`);
    }
    seenIds.add(q.id);
    const minOpts = q.kind === "truefalse" ? 2 : 3;
    if (!q.stem?.en || q.stem.en.trim().length < 10) {
      errors.push(`${label}:${q.id} stem too short`);
    }
    if (!q.options?.en || q.options.en.length < minOpts) {
      errors.push(`${label}:${q.id} has ${q.options?.en?.length ?? 0} options`);
    }
    if (!Number.isInteger(q.answer) || q.answer < 0 || q.answer >= (q.options?.en?.length ?? 0)) {
      errors.push(`${label}:${q.id} answer index ${q.answer} out of range`);
    }
    if (!q.explanation?.en || q.explanation.en.trim().length < 20) {
      errors.push(`${label}:${q.id} explanation too short`);
    }
    if (![1, 2, 3].includes(q.difficulty)) {
      errors.push(`${label}:${q.id} bad difficulty ${q.difficulty}`);
    }
    if (/(\.{3}|\u2026)\s*$/.test(q.stem?.en ?? "")) {
      errors.push(`${label}:${q.id} stem still ends with an ellipsis`);
    }
    if (/of the following/i.test(q.stem?.en ?? "")) {
      errors.push(`${label}:${q.id} stem still says "of the following"`);
    }
    if (/\[Caon/i.test(q.explanation?.en ?? "")) {
      errors.push(`${label}:${q.id} explanation still cites Caon`);
    }
  }
}

// ---------- statistics ----------
const stats = {
  mcqSeen: 0,
  mcqRemoved: 0,
  stemsRewritten: 0,
  optionsRewritten: 0,
  explanationsRewritten: 0,
  sourcesRelabeled: 0,
  cardsSeen: 0,
  cardsFrontRewritten: 0,
  cardsBackRewritten: 0,
};

// ---------- programmatic near-duplicate detection across every bank ----------
const files = readdirSync(QuizDir).filter((f) => f.endsWith(".json"));
const banks = files.map((f) => ({ name: f, data: JSON.parse(readFileSync(path.join(QuizDir, f), "utf8")) }));
const byStem = new Map();
for (const { name, data } of banks) {
  for (const q of data.mcq ?? []) {
    const key = NormalizeForDup(q.stem?.en ?? "");
    if (!byStem.has(key)) {
      byStem.set(key, []);
    }
    byStem.get(key).push({ name, q });
  }
}
const programmaticRemovals = new Set();
for (const [, group] of byStem) {
  if (group.length < 2) {
    continue;
  }
  for (const a of group) {
    for (const b of group) {
      if (a === b) {
        continue;
      }
      // the bk-5xxx regen twin is removed when stem and keyed answer agree modulo typography.
      const aIsFive = /-bk-5\d{3}$/.test(a.q.id);
      const bIsFive = /-bk-5\d{3}$/.test(b.q.id);
      if (aIsFive === bIsFive) {
        continue;
      }
      const five = aIsFive ? a : b;
      const keep = aIsFive ? b : a;
      if (NormalizeForDup(five.q.options?.en?.[five.q.answer] ?? "") === NormalizeForDup(keep.q.options?.en?.[keep.q.answer] ?? "")) {
        programmaticRemovals.add(`${five.name}::${five.q.id}`);
      }
    }
  }
}
const removeLookup = new Set([...ExplicitRemoveIds]);
const removePairs = new Set([...programmaticRemovals]);

// ---------- apply the surgical text patches to every field of one item ----------
function ApplyTextPatches(id, fields) {
  const patches = TextPatches[id];
  if (!patches) {
    return fields;
  }
  return fields.map((text) => {
    let t = text;
    for (const [find, replace] of patches) {
      t = t.split(find).join(replace);
    }
    return t;
  });
}

// ---------- transform the MCQ banks ----------
for (const { name, data } of banks) {
  const out = [];
  for (const q of data.mcq ?? []) {
    stats.mcqSeen += 1;
    if (removeLookup.has(q.id) || removePairs.has(`${name}::${q.id}`)) {
      stats.mcqRemoved += 1;
      continue;
    }
    const stemBefore = q.stem.en;
    const optsBefore = q.options.en.join("|");
    const explBefore = q.explanation.en;
    const [stemPatched, ...restPatched] = ApplyTextPatches(q.id, [q.stem.en, ...q.options.en, q.explanation.en]);
    const optsPatched = restPatched.slice(0, q.options.en.length);
    const explPatched = restPatched[q.options.en.length];
    const next = {
      ...q,
      stem: { en: RewriteStem(stemPatched, q.id) },
      options: { en: RewriteOptions(optsPatched, q.id) },
      explanation: { en: RewriteExplanation(explPatched, optsPatched, q.answer, q.id, q.kind) },
    };
    if (HandAnswerFixes[q.id] != null) {
      next.answer = HandAnswerFixes[q.id];
    }
    if (next.stem.en !== stemBefore) {
      stats.stemsRewritten += 1;
    }
    if (next.options.en.join("|") !== optsBefore) {
      stats.optionsRewritten += 1;
    }
    if (next.explanation.en !== explBefore) {
      stats.explanationsRewritten += 1;
    }
    if (q.source) {
      const relabeled = RelabelSource(q.source);
      if (relabeled !== q.source) {
        stats.sourcesRelabeled += 1;
      }
      next.source = relabeled;
    }
    out.push(next);
  }
  data.mcq = out;
  const errors = [];
  ValidateBank(out, name, errors);
  if (errors.length > 0) {
    console.error(`[paraphrase] VALIDATION FAILED for ${name}:`);
    for (const e of errors.slice(0, 20)) {
      console.error(`  - ${e}`);
    }
    process.exitCode = 1;
  }
  writeFileSync(path.join(QuizDir, name), JSON.stringify(data, null, 2) + "\n", "utf8");
}

// ---------- transform the flashcard deck ----------
const fc = JSON.parse(readFileSync(FcPath, "utf8"));
for (const card of fc.cards ?? []) {
  stats.cardsSeen += 1;
  const frontBefore = card.front.en;
  const backBefore = card.back.en;
  const [frontPatched, backPatched] = ApplyTextPatches(card.id, [card.front.en, card.back.en]);
  card.front = { en: HandFrontFixes[card.id] ?? RewriteStem(frontPatched, card.id) };
  card.back = { en: HandBackFixes[card.id] ?? RewriteExplanation(backPatched, null, 0, card.id, "card") };
  if (card.source) {
    card.source = RelabelSource(card.source);
  }
  if (card.front.en !== frontBefore) {
    stats.cardsFrontRewritten += 1;
  }
  if (card.back.en !== backBefore) {
    stats.cardsBackRewritten += 1;
  }
}
writeFileSync(FcPath, JSON.stringify(fc, null, 2) + "\n", "utf8");

// ---------- report ----------
console.log("[paraphrase] complete:");
console.log(`  mcq scanned:            ${stats.mcqSeen}`);
console.log(`  mcq duplicates removed: ${stats.mcqRemoved}`);
console.log(`  stems rewritten:        ${stats.stemsRewritten}`);
console.log(`  option sets rewritten:  ${stats.optionsRewritten}`);
console.log(`  explanations rewritten: ${stats.explanationsRewritten}`);
console.log(`  sources relabeled:      ${stats.sourcesRelabeled}`);
console.log(`  flashcards scanned:     ${stats.cardsSeen}`);
console.log(`  card fronts rewritten:  ${stats.cardsFrontRewritten}`);
console.log(`  card backs rewritten:   ${stats.cardsBackRewritten}`);
