# The deep-coverage translation pipeline

`translate-locale.mjs` fills a locale's missing `ui.json` keys (and the
anatomy content dictionaries) by batch-translating the English source
through the z-ai SDK — checkpointed, resumable, idempotent (re-running
translates only what is still missing), with strict JSON validation,
placeholder-parity checks and automatic src/public mirror sync.

The script runs from a Node workspace that has `z-ai-web-dev-sdk`
installed (it is a backend SDK — it must never enter the app bundle):

```bash
# one-time setup, outside the anatolab folder
mkdir -p ~/translate-workspace && cd ~/translate-workspace
npm init -y && npm install z-ai-web-dev-sdk
cp /path/to/anatolab/tools/i18n-pipeline/translate-locale.mjs .

# fill the missing interface keys for the 12 core locales + Arabic
node translate-locale.mjs --all --concurrency 2 --batch 150
node translate-locale.mjs --lang ar --concurrency 1 --batch 150

# generate the atlas structure-name dictionaries (content layer)
for lang in es fr de pt it ru zh ja ko tr hi ur ar; do
  node translate-locale.mjs --lang $lang --domain anatomy --concurrency 1 --batch 150
done

# status report only (no API calls)
node translate-locale.mjs --status
```

The pipeline is quota-aware (patient 429 backoff) — if the shared quota
window is exhausted it waits and retries; checkpoints under `out/` mean
an interrupted run resumes exactly where it stopped.

Every locale keeps per-key English fallback through i18next, so the app
is complete and honest at ANY coverage level: the picker's coverage
badge and the content validator both compute coverage from the actual
key sets.
