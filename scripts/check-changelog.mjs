#!/usr/bin/env node
/**
 * check-changelog.mjs — the release-metadata consistency gate.
 *
 * One version, one date, everywhere they appear:
 *   - package.json "version"
 *   - CITATION.cff "version" and "date-released"
 *   - CHANGELOG.md's heading for that version ("## [<version>] - <date>")
 *
 * Any disagreement fails the gate (CI runs this before a release can be
 * drafted). The version is read from package.json — the single editable
 * source; every other surface must agree with it.
 */
import fs from "node:fs";

function Fail(message) {
  console.error(`[anatolab] changelog gate: ${message}`);
  process.exitCode = 1;
}

const pkg = JSON.parse(fs.readFileSync("package.json", "utf8"));
const version = pkg.version;
if (typeof version !== "string" || !/^\d+\.\d+\.\d+$/.test(version)) {
  Fail(`package.json carries a non-semver version: ${String(version)}`);
}

const citation = fs.readFileSync("CITATION.cff", "utf8");
const cffVersion = /^version:\s*"([^"]+)"$/m.exec(citation)?.[1];
const cffDate = /^date-released:\s*"([^"]+)"$/m.exec(citation)?.[1];
if (cffVersion !== version) {
  Fail(`CITATION.cff version ${String(cffVersion)} disagrees with package.json ${version}`);
}

const changelog = fs.readFileSync("CHANGELOG.md", "utf8");
const heading = new RegExp(`^## \\[${version.replace(/\./g, "\\.")}\\] - (\\d{4}-\\d{2}-\\d{2})$`, "m").exec(changelog);
if (heading == null) {
  Fail(`CHANGELOG.md carries no "## [${version}] - YYYY-MM-DD" section`);
} else if (heading[1] !== cffDate) {
  Fail(`CHANGELOG date ${heading[1]} disagrees with CITATION.cff date-released ${String(cffDate)}`);
}

if (process.exitCode === 1) {
  console.error("[anatolab] fix the version/date surfaces so they agree, then re-run.");
} else {
  console.log(`[anatolab] changelog gate: PASS — ${version} / ${cffDate} agree across package.json, CITATION.cff and CHANGELOG.md`);
}
