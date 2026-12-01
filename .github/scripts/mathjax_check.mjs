// Render every formula with MathJax 3 (what GitHub uses) and fail on any TeX error or undefined command.
// math_lint.py catches GitHub's Markdown/HTML pitfalls; this catches the TeX itself
// (missing braces, misspelled or unsupported macros such as \thickspace, which render as red text).
//
// Setup once:  npm install --no-save mathjax-full@3.2.2
// Run:         node .github/scripts/mathjax_check.mjs [files...]   (default: every *.md)
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { mathjax } from "mathjax-full/js/mathjax.js";
import { TeX } from "mathjax-full/js/input/tex.js";
import { AllPackages } from "mathjax-full/js/input/tex/AllPackages.js";
import { liteAdaptor } from "mathjax-full/js/adaptors/liteAdaptor.js";
import { RegisterHTMLHandler } from "mathjax-full/js/handlers/html.js";
import { SerializedMmlVisitor } from "mathjax-full/js/core/MmlTree/SerializedMmlVisitor.js";

RegisterHTMLHandler(liteAdaptor());
// Mirror MathJax's default browser setup (what GitHub serves): base + ams + newcommand + configmacros,
// plus the packages its autoload can pull in. noundefined/noerrors are left out so problems stay visible.
// Packages outside this set (e.g. physics, textmacros) are NOT available on GitHub, so their macros fail here too.
const GITHUB_LIKE = ["base", "ams", "newcommand", "configmacros", "action", "amscd", "bbox", "boldsymbol",
  "braket", "cancel", "cases", "centernot", "color", "colortbl", "empheq", "enclose", "extpfeil", "gensymb",
  "html", "mathtools", "mhchem", "upgreek", "unicode", "verb"];
const packages = AllPackages.filter((p) => GITHUB_LIKE.includes(p));
const doc = mathjax.document("", { InputJax: new TeX({ packages }) });
const visitor = new SerializedMmlVisitor();

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    if (name.startsWith(".") || name === "node_modules") continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (name.endsWith(".md")) out.push(p);
  }
  return out;
}

const files = process.argv.slice(2).length ? process.argv.slice(2) : walk(".");
const FORMULA = /```math\n([\s\S]*?)```|\$`([^`\n]*)`\$/g;
let total = 0;
const problems = [];
for (const file of files) {
  const text = readFileSync(file, "utf8");
  for (const m of text.matchAll(FORMULA)) {
    const tex = m[1] ?? m[2];
    const line = text.slice(0, m.index).split("\n").length;
    total++;
    let mml;
    try {
      mml = visitor.visitTree(doc.convert(tex, { display: m[1] !== undefined, end: "MmlNode" }));
    } catch (e) {
      problems.push(`${file}:${line}: ${e.message} :: ${tex.slice(0, 80)}`);
      continue;
    }
    const err = mml.match(/<merror[\s\S]*?<mtext[^>]*>([^<]*)/);
    if (err) problems.push(`${file}:${line}: ${err[1]} :: ${tex.slice(0, 80)}`);
  }
}
for (const p of problems) console.log(p);
console.log(`${total} formulas checked, ${problems.length} problem(s)`);
process.exit(problems.length ? 1 : 0);
