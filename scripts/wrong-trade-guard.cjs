#!/usr/bin/env node
/**
 * Wrong-trade text guard.
 *
 * Catches text copied from another trade's template, e.g. "bespoke pond or
 * water feature" under an "Architraves & Skirting" heading, or "pruning" on a
 * carpentry card. Those slips hurt trust and confuse Google about what a page
 * is for, and nobody spots them by eye.
 *
 * The words that don't belong live in wrong-trade-words.json at the site root,
 * so the same script works on every brand site:
 *   {
 *     "words":   ["pond", "pruning", ...],        // whole words / phrases
 *     "allow":   ["landscaping-*.html", ...],     // pages where they're fine
 *     "allowPhrases": ["fish pond decking"]       // exact phrases that are fine anywhere
 *   }
 *
 * It reads visible text plus alt/title/aria-label (scripts, styles and HTML
 * comments are ignored). Exit code 1 lists every hit with file and line.
 *
 * Usage: node scripts/wrong-trade-guard.cjs [siteRoot]
 */
const fs = require("fs");
const path = require("path");

const root = path.resolve(process.argv[2] || ".");
const cfgPath = path.join(root, "wrong-trade-words.json");
if (!fs.existsSync(cfgPath)) {
  console.log("wrong-trade-guard: no wrong-trade-words.json, nothing to check.");
  process.exit(0);
}
const cfg = JSON.parse(fs.readFileSync(cfgPath, "utf8"));
const words = (cfg.words || []).filter(Boolean);
const allow = (cfg.allow || []).map(globToRe);
const allowPhrases = (cfg.allowPhrases || []).map((p) => p.toLowerCase());

function globToRe(g) {
  return new RegExp(
    "^" + g.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\?/g, ".") + "$",
    "i"
  );
}

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
// "pond" should match "ponds" but not "respond" / "correspondence".
const wordRes = words.map((w) => ({
  word: w,
  re: new RegExp("\\b" + esc(w).replace(/\s+/g, "[\\s-]+") + "(?:s|es)?\\b", "gi"),
}));

// Blank out the parts nobody reads, keeping newlines so line numbers stay right.
function blank(s) {
  return s.replace(/[^\n]/g, " ");
}
function visibleText(html) {
  let s = html
    .replace(/<!--[\s\S]*?-->/g, blank)
    .replace(/<script\b[\s\S]*?<\/script>/gi, blank)
    .replace(/<style\b[\s\S]*?<\/style>/gi, blank)
    .replace(/<noscript\b[\s\S]*?<\/noscript>/gi, blank);
  // Keep alt / title / aria-label values; drop the rest of each tag.
  s = s.replace(/<[^>]*>/g, (tag) => {
    const keep = [];
    tag.replace(/\b(?:alt|title|aria-label)\s*=\s*(["'])([\s\S]*?)\1/gi, (_, __, v) => {
      keep.push(v);
    });
    const kept = keep.join(" ");
    const nl = (tag.match(/\n/g) || []).length;
    return " " + kept + "\n".repeat(nl) + " ";
  });
  return s;
}

function htmlFiles(dir) {
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((d) => d.isFile() && d.name.toLowerCase().endsWith(".html"))
    .map((d) => d.name);
}

const hits = [];
for (const file of htmlFiles(root)) {
  if (allow.some((re) => re.test(file))) continue;
  const text = visibleText(fs.readFileSync(path.join(root, file), "utf8"));
  const lower = text.toLowerCase();
  for (const { word, re } of wordRes) {
    re.lastIndex = 0;
    let m;
    while ((m = re.exec(text))) {
      const around = lower.slice(Math.max(0, m.index - 60), m.index + m[0].length + 60);
      if (allowPhrases.some((p) => around.includes(p))) continue;
      const line = text.slice(0, m.index).split("\n").length;
      const snippet = text
        .slice(Math.max(0, m.index - 50), m.index + m[0].length + 50)
        .replace(/\s+/g, " ")
        .trim();
      hits.push(`  ${file}:${line}  "${word}"  …${snippet}…`);
    }
  }
}

if (hits.length) {
  console.error(
    `wrong-trade-guard: ${hits.length} bit(s) of text that look copied from another trade:\n` +
      hits.join("\n") +
      "\n\nFix the text, or if it really belongs on that page add the page to \"allow\"" +
      " (or the phrase to \"allowPhrases\") in wrong-trade-words.json."
  );
  process.exit(1);
}
console.log(`wrong-trade-guard: ${words.length} words checked, no wrong-trade text.`);
