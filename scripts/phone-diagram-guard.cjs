#!/usr/bin/env node
/**
 * phone-diagram-guard — every diagram must be readable on a phone.
 *
 * A wide diagram either gets cut off (it has a min-width and scrolls sideways)
 * or shrinks until its labels cannot be read. Both hide the point of it. So any
 * SVG with text that is drawn wider than a phone must be paired like this:
 *
 *   <div class="diagram-wide"><svg viewBox="0 0 720 ...">...</svg></div>
 *   <div class="diagram-phone"><svg viewBox="0 0 340 ...">...</svg></div>
 *
 * css/styles.css shows one or the other. The phone version has no min-width, is
 * drawn at most 360 wide, and uses text of 13 or more.
 *
 * Source of truth is the CRM repo (scripts/phone-diagram-guard.cjs); copied here
 * because each brand site is its own repository.
 *
 * Usage: node scripts/phone-diagram-guard.cjs <site-dir>
 */
const fs = require("fs");
const path = require("path");

const MAX_PHONE_WIDTH = 360;
const MIN_PHONE_FONT = 13;
// Icons and badges up to this width scale down without losing their text.
const MAX_SINGLE_WIDTH = 400;

const viewWidth = (svg) => {
  const m = svg.match(/viewBox="\s*[\d.-]+[\s,]+[\d.-]+[\s,]+([\d.]+)/);
  return m ? parseFloat(m[1]) : null;
};

function auditHtml(html) {
  const problems = [];
  const re = /<svg\b[\s\S]*?<\/svg>/g;
  let m;
  while ((m = re.exec(html))) {
    const svg = m[0];
    if (!/<text\b/.test(svg)) continue;
    const line = html.slice(0, m.index).split("\n").length;
    const title = (svg.match(/<title[^>]*>([\s\S]*?)<\/title>/) || [])[1] || "untitled diagram";
    const name = title.replace(/\s+/g, " ").trim();
    const before = html.slice(0, m.index);
    const after = html.slice(re.lastIndex);
    const add = (detail) => problems.push({ line, detail: `"${name}": ${detail}` });

    if (/<div class="diagram-phone">\s*$/.test(before)) {
      const w = viewWidth(svg);
      if (!w || w > MAX_PHONE_WIDTH) add(`phone version is drawn ${w || "?"} wide, the limit is ${MAX_PHONE_WIDTH}`);
      if (/min-width/.test(svg)) add("phone version has a min-width, so it will be cut off");
      const sizes = [...svg.matchAll(/font-size="([\d.]+)"/g)].map((x) => parseFloat(x[1]));
      const small = sizes.length ? Math.min(...sizes) : null;
      if (small !== null && small < MIN_PHONE_FONT) add(`phone version has text of ${small}, the minimum is ${MIN_PHONE_FONT}`);
      continue;
    }

    const w = viewWidth(svg);
    if (w !== null && w <= MAX_SINGLE_WIDTH && !/min-width/.test(svg)) continue;
    const paired =
      /<div class="diagram-wide">\s*$/.test(before) &&
      /^\s*<\/div>\s*<div class="diagram-phone">\s*<svg\b/.test(after);
    if (!paired) add("no phone version. Wrap it in diagram-wide and follow it with a diagram-phone version");
  }
  return problems;
}

function main() {
  const dir = process.argv[2];
  if (!dir || !fs.existsSync(dir)) {
    console.error("Usage: node scripts/phone-diagram-guard.cjs <site-dir>");
    return 2;
  }
  const files = fs.readdirSync(dir).filter((f) => f.endsWith(".html"));
  let count = 0;
  for (const f of files) {
    for (const p of auditHtml(fs.readFileSync(path.join(dir, f), "utf8"))) {
      count++;
      console.log(`::error file=${path.posix.join(dir.replace(/\\/g, "/"), f)},line=${p.line}::${p.detail}`);
    }
  }
  if (count) {
    console.log(`\nphone-diagram-guard: ${count} problem(s). See the top of scripts/phone-diagram-guard.cjs.`);
    return 1;
  }
  console.log(`phone-diagram-guard: OK, ${files.length} page(s) scanned.`);
  return 0;
}

if (require.main === module) process.exit(main());
module.exports = { auditHtml };
