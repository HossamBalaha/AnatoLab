#!/usr/bin/env node
/**
 * translate-locale.mjs — the deep-coverage translation pipeline (I18N-DEEP).
 *
 * Fills the missing keys of a locale's ui.json (or the anatomy-name content
 * dictionary) by batch-translating the English source through the z-ai SDK,
 * with checkpoint/resume, strict JSON validation, placeholder parity checks
 * and src+public mirror sync. Idempotent: re-running only translates what is
 * still missing.
 *
 * Usage:
 *   node translate-locale.mjs --lang es            (one language, ui domain)
 *   node translate-locale.mjs --lang es --domain anatomy
 *   node translate-locale.mjs --all                (12 core languages, ui)
 *   node translate-locale.mjs --status             (coverage report, no calls)
 */
import ZAI from "z-ai-web-dev-sdk";
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";

const ROOT = "/home/z/my-project/app/anatolab";
const OUT = "/home/z/my-project/scripts/out";
const CORE_LANGS = ["es", "fr", "de", "pt", "it", "ru", "zh", "ja", "ko", "tr", "hi", "ur"];
const EXTRA_LANGS = ["ar"];
const LANG_NAMES = {
  es: "Spanish (Español)", fr: "French (Français)", de: "German (Deutsch)",
  pt: "Portuguese (Português)", it: "Italian (Italiano)", ru: "Russian (Русский)",
  zh: "Simplified Chinese (简体中文)", ja: "Japanese (日本語)", ko: "Korean (한국어)",
  tr: "Turkish (Türkçe)", hi: "Hindi (हिन्दी)", ur: "Urdu (اردو)", ar: "Arabic (العربية, formal Modern Standard)",
};

// ————— arg parsing —————
const args = process.argv.slice(2);
const flag = (name) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : null;
};
const LANG = flag("lang");
const DOMAIN = flag("domain") || "ui";
const ALL = args.includes("--all");
const STATUS = args.includes("--status");
const CONCURRENCY = Number(flag("concurrency") || 5);
const BATCH_KEYS = Number(flag("batch") || 60);

// ————— helpers —————
const leafEntries = (obj, prefix = "") => {
  const out = [];
  for (const [k, v] of Object.entries(obj)) {
    const p = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === "object") out.push(...leafEntries(v, p));
    else out.push(p);
  }
  return out;
};
const deepGet = (obj, dotted) => dotted.split(".").reduce((cur, part) => cur?.[part], obj);
const deepSet = (obj, dotted, value) => {
  const parts = dotted.split(".");
  let cur = obj;
  for (const part of parts.slice(0, -1)) {
    if (typeof cur[part] !== "object" || cur[part] == null) cur[part] = {};
    cur = cur[part];
  }
  cur[parts[parts.length - 1]] = value;
};
const placeholders = (s) => [...String(s).matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]).sort().join(",");

// ————— the global request pacer (keeps the shared quota happy) —————
let lastCallAt = 0;
const MIN_GAP_MS = Number(process.env.TRANSLATE_MIN_GAP || 4000);
async function pacedGate() {
  const now = Date.now();
  const wait = lastCallAt + MIN_GAP_MS - now;
  lastCallAt = Math.max(now, lastCallAt + MIN_GAP_MS);
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
}

// ————— the batch translator with retries —————
async function translateBatch(zai, lang, entries) {
  const languageName = LANG_NAMES[lang];
  const payload = Object.fromEntries(entries.map(([k, v]) => [k, v]));
  const system = [
    `You are a professional medical-education software translator. Translate UI strings into ${languageName}.`,
    `Rules (follow exactly):`,
    `1. Return STRICT JSON only: an object mapping each input key to its ${languageName} translation. No markdown fences, no commentary.`,
    `2. Keep every {{placeholder}} token EXACTLY as-is (do not translate or reorder the words inside {{...}}).`,
    `3. Keep brand names (AnatoLab, Anki, GitHub, DICOM, SM-2, KaTeX, OPFS, AAMC) untranslated.`,
    `4. Latin anatomical terms (e.g. "Os frontale") stay Latin; keep the Latin part when the source pairs an English name with Latin.`,
    `5. Keep HTML entities, markup tags (<b>, <br/>) and escape sequences verbatim.`,
    `6. Use the concise, polite register of educational software. Match the source's tone (short labels stay short; sentences stay sentences).`,
    `7. Keys are opaque identifiers — never translate keys.`,
    `8. Translate every key, never drop one, never merge two.`,
  ].join("\n");
  const user = `Translate these ${entries.length} strings to ${languageName}:\n${JSON.stringify(payload, null, 1)}`;
  let lastErr = "";
  for (let attempt = 1; attempt <= 8; attempt++) {
    if (attempt > 1) await new Promise((r) => setTimeout(r, 3000 * attempt));
    await pacedGate();
    try {
      const res = await zai.chat.completions.create({
        messages: [
          { role: "system", content: system },
          { role: "user", content: attempt === 1 ? user : `${user}\n\nYour previous attempt failed: ${lastErr}. Be careful.` },
        ],
        thinking: { type: "disabled" },
      });
      let text = res.choices?.[0]?.message?.content ?? "";
      // strip possible fences
      text = text.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();
      const first = text.indexOf("{");
      const last = text.lastIndexOf("}");
      if (first < 0 || last <= first) throw new Error("no JSON object in the reply");
      const parsed = JSON.parse(text.slice(first, last + 1));
      // validate: every requested key present, non-empty string, placeholders intact
      const problems = [];
      for (const [k, en] of entries) {
        const v = parsed[k];
        if (typeof v !== "string" || v.trim().length === 0) { problems.push(`${k}: missing/empty`); continue; }
        if (placeholders(en) !== placeholders(v)) problems.push(`${k}: placeholder mismatch (${placeholders(en)} vs ${placeholders(v)})`);
      }
      const unknown = Object.keys(parsed).filter((k) => !(k in payload));
      if (unknown.length) problems.push(`unknown keys: ${unknown.slice(0, 3).join(", ")}`);
      if (problems.length > 0) throw new Error(problems.slice(0, 5).join("; "));
      const out = {};
      for (const [k] of entries) out[k] = parsed[k];
      return out;
    } catch (e) {
      lastErr = String(e.message || e).slice(0, 300);
      // a 429 means the shared quota is exhausted — back off hard and retry
      const rate = /429|Too many/i.test(lastErr);
      if (attempt === 8) throw new Error(`batch failed after 8 attempts: ${lastErr}`);
      await new Promise((r) => setTimeout(r, (rate ? 90000 : 1500) * attempt));
    }
  }
}

// ————— domain: ui —————
async function runUi(zai, lang) {
  const enPath = join(ROOT, "src/locales/en/ui.json");
  const srcPath = join(ROOT, `src/locales/${lang}/ui.json`);
  const pubPath = join(ROOT, `public/locales/${lang}/ui.json`);
  const en = JSON.parse(readFileSync(enPath, "utf8"));
  const cur = JSON.parse(readFileSync(srcPath, "utf8"));
  const enLeaves = leafEntries(en);
  const curLeaves = new Set(leafEntries(cur));
  const missing = enLeaves.filter((k) => !curLeaves.has(k));
  console.log(`[${lang}] ui: ${enLeaves.length} keys total, ${curLeaves.size} present, ${missing.length} missing`);
  if (missing.length === 0) { syncMirror(srcPath, pubPath); return; }
  // checkpoint file for resume
  const ckPath = join(OUT, `ui-${lang}.progress.json`);
  const done = existsSync(ckPath) ? JSON.parse(readFileSync(ckPath, "utf8")) : {};
  let todo = missing.filter((k) => !(k in done));
  // batch by key count
  const batches = [];
  for (let i = 0; i < todo.length; i += BATCH_KEYS) batches.push(todo.slice(i, i + BATCH_KEYS));
  console.log(`[${lang}] ${batches.length} batches (resuming past ${missing.length - todo.length} done)`);
  let idx = 0;
  let failures = 0;
  const worker = async () => {
    while (true) {
      const myIdx = idx++;
      if (myIdx >= batches.length) return;
      const batch = batches[myIdx].map((k) => [k, deepGet(en, k)]);
      try {
        const res = await translateBatch(zai, lang, batch);
        Object.assign(done, res);
        writeFileSync(ckPath, JSON.stringify(done));
        process.stdout.write(`[${lang}] batch ${myIdx + 1}/${batches.length} ok (${batch.length} keys)\n`);
      } catch (e) {
        failures++;
        console.error(`[${lang}] batch ${myIdx + 1}/${batches.length} FAILED: ${e.message}`);
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, batches.length) }, worker));
  // merge into the locale
  for (const [k, v] of Object.entries(done)) deepSet(cur, k, v);
  writeFileSync(srcPath, JSON.stringify(cur, null, 2) + "\n");
  syncMirror(srcPath, pubPath);
  const nowLeaves = leafEntries(JSON.parse(readFileSync(srcPath, "utf8")));
  const stillMissing = enLeaves.filter((k) => !nowLeaves.includes(k));
  console.log(`[${lang}] ui done: ${nowLeaves.length}/${enLeaves.length} keys present, ${stillMissing.length} still missing, ${failures} failed batches`);
}

// ————— domain: anatomy (structure-name dictionary) —————
async function runAnatomy(zai, lang) {
  const systems = ["skeletal", "muscular", "cardiovascular", "urinary", "respiratory", "nervous", "digestive", "endocrine", "lymphatic", "integumentary", "reproductive"];
  const dict = {};
  for (const sys of systems) {
    const file = JSON.parse(readFileSync(join(ROOT, `public/data/anatomy/${sys}.json`), "utf8"));
    for (const s of file.structures) {
      dict[`${sys}:${s.id}:name`] = s.name.en;
      if (s.latin && s.latin.en) dict[`${sys}:${s.id}:latin`] = s.latin.en;
    }
  }
  const outDir = join(ROOT, `public/data/i18n/${lang}`);
  const outPath = join(outDir, "anatomy.json");
  const existing = existsSync(outPath) ? JSON.parse(readFileSync(outPath, "utf8")) : {};
  const missing = Object.entries(dict).filter(([k]) => !(k in existing));
  console.log(`[${lang}] anatomy: ${Object.keys(dict).length} keys, ${Object.keys(existing).length} present, ${missing.length} missing`);
  if (missing.length === 0) return;
  const ckPath = join(OUT, `anatomy-${lang}.progress.json`);
  const done = existsSync(ckPath) ? JSON.parse(readFileSync(ckPath, "utf8")) : {};
  let todo = missing.filter(([k]) => !(k in done));
  const batches = [];
  for (let i = 0; i < todo.length; i += 80) batches.push(todo.slice(i, i + 80));
  let idx = 0;
  const worker = async () => {
    while (true) {
      const myIdx = idx++;
      if (myIdx >= batches.length) return;
      try {
        const res = await translateBatch(zai, lang, batches[myIdx]);
        Object.assign(done, res);
        writeFileSync(ckPath, JSON.stringify(done));
        process.stdout.write(`[${lang}] anatomy batch ${myIdx + 1}/${batches.length} ok\n`);
      } catch (e) {
        console.error(`[${lang}] anatomy batch ${myIdx + 1} FAILED: ${e.message}`);
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, batches.length) }, worker));
  const merged = { ...existing, ...done };
  mkdirSync(outDir, { recursive: true });
  writeFileSync(outPath, JSON.stringify(merged, null, 2) + "\n");
  console.log(`[${lang}] anatomy done: ${Object.keys(merged).length} keys`);
}

function syncMirror(srcPath, pubPath) {
  writeFileSync(pubPath, readFileSync(srcPath, "utf8"));
}

// ————— status report —————
function status() {
  const en = JSON.parse(readFileSync(join(ROOT, "src/locales/en/ui.json"), "utf8"));
  const enLeaves = leafEntries(en);
  console.log(`en: ${enLeaves.length} keys`);
  for (const lang of CORE_LANGS) {
    const cur = JSON.parse(readFileSync(join(ROOT, `src/locales/${lang}/ui.json`), "utf8"));
    const curLeaves = leafEntries(cur);
    const anatomyPath = join(ROOT, `public/data/i18n/${lang}/anatomy.json`);
    const anatomyCount = existsSync(anatomyPath) ? Object.keys(JSON.parse(readFileSync(anatomyPath, "utf8"))).length : 0;
    console.log(`${lang}: ui ${curLeaves.length}/${enLeaves.length} (${(100 * curLeaves.length / enLeaves.length).toFixed(1)}%), anatomy ${anatomyCount}`);
  }
}

// ————— main —————
const zai = await ZAI.create();
if (STATUS) { status(); process.exit(0); }
mkdirSync(OUT, { recursive: true });
const langs = ALL ? CORE_LANGS : [LANG].filter(Boolean);
if (langs.length === 0) { console.error("no language (use --lang xx or --all)"); process.exit(1); }
for (const lang of langs) {
  if (DOMAIN === "ui") await runUi(zai, lang);
  if (DOMAIN === "anatomy") await runAnatomy(zai, lang);
}
status();
