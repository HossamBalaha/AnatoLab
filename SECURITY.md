# Security Policy

AnatoLab is a static study site plus an optional desktop build. Almost all
of its surface is the learner's own browser: no accounts, no server-side
user data, no analytics, no tracking. The security story is therefore
about what the app does NOT do, and about the few network surfaces it
ships.

## Reporting a vulnerability

Email the maintainer at **h3ossam@gmail.com** with the subject
`AnatoLab security`. Please do not open a public issue for a
vulnerability. You will receive an acknowledgment within a few days; a
fix and a release note follow, with credit in the changelog if you want
it.

## What the app ships, security-wise

| Surface | What is enforced | Where |
| --- | --- | --- |
| Public site | A restrictive CSP: no remote script, style, frame or object origins beyond the pinned sql.js CDN; no analytics of any kind | `index.html` |
| Browser data | Everything a learner does stays on the device — localStorage, OPFS and IndexedDB; nothing is uploaded anywhere | `src/lib/localData.ts`, `src/lib/ledger.ts` |
| Classroom relay | Every broadcast is re-stamped with the sending socket's own room (a client cannot address another room by rewriting the payload); room codes are 4–16 chars of a confusable-free alphabet; frames must be masked and under 4 MiB; an optional shared token gates every connection | `tools/classroomRelayCore.mjs` |
| WebRTC rooms | Direct data channels are opt-in, DTLS-encrypted end to end, and only used when the user configures STUN/TURN servers | `src/lib/webrtcTurn.ts` |
| Desktop app | The renderer runs with `contextIsolation: true` and `nodeIntegration: false`; the only bridge is a scoped preload exposing exactly one route-opening call, validated against the app's own origin; elevated (sudo/root) launches require explicit informed consent | `desktop/main/index.mjs`, `desktop/preload.mjs` |
| Installer | The Windows uninstaller never deletes user data (`deleteAppDataOnUninstall: false`); the `.deb` registers the `anatolab://` protocol at install time only | `electron-builder.yml`, `build/installer.nsh`, `build/postinst-deb.sh` |
| Offline updates | The service worker only caches the app's own origin and holds update activation until the page accepts it — no surprise reloads mid-quiz | `public/sw.js` |
| Supply chain | Dependencies are locked (`package-lock.json`), Dependabot runs weekly, and every bumped PR must pass the full CI gate (typecheck, lint, content validation, unit tests, production build) | `.github/dependabot.yml`, `.github/workflows/ci.yml` |

## Disclosure policy

1. The maintainer confirms the report and opens a fix branch.
2. A patch release is cut with the fix and a changelog entry that
   describes the issue without a working exploit.
3. Credits are given in the changelog unless the reporter prefers to stay
   anonymous.

## Scope notes

- Reports about the **sample DICOM data** (radiology phantoms) are not
  security issues — the files are synthetic teaching samples.
- Reports about third-party CDN availability (the Anki exporter's sql.js
  load) are availability concerns, not confidentiality breaches — the
  exporter degrades honestly when the CDN is unreachable.

## Copyright and license reports

Claims that a bundled asset, text or dataset is used beyond its license —
and takedown requests naming a specific work — go to the same contact
above with "Licensing report" in the subject. They are triaged like
security reports: acknowledged quickly, investigated against
[`ATTRIBUTION.md`](ATTRIBUTION.md) and [`IP_NOTICE.md`](IP_NOTICE.md),
and resolved by removing or re-licensing the flagged material with a
changelog entry.
