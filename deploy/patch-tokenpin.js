const fs = require("fs");
const target = process.argv[2];
const MARK = "/*TOKENPIN*/";
let src = fs.readFileSync(target, "utf8");
if (src.includes(MARK)) { console.log("ALREADY"); process.exit(0); }
const orig = src;
if (!/from "node:fs"/.test(src)) {
  src = src.replace(/^(import [^\n]*\n)/, '$1import { existsSync, readFileSync } from "node:fs";\n');
}
const re = /function processLaunchToken\(owner\)\s*\{[\s\S]*?\n\}/;
const m = src.match(re);
if (!m) { console.error("PATTERN_MISS"); process.exit(2); }
const pin = '/*TOKENPIN*/\n' +
'function processLaunchToken(owner) {\n' +
'\tconst existing = PROCESS_LAUNCH_TOKENS.get(owner);\n' +
'\tif (existing !== void 0) return existing;\n' +
'\tlet created;\n' +
'\ttry {\n' +
'\t\tconst v = process.env.DSH_LAUNCH_TOKEN;\n' +
'\t\tif (v && /^[A-Za-z0-9_-]{43}$/.test(v)) created = v;\n' +
'\t} catch (e) {}\n' +
'\tif (!created) {\n' +
'\t\ttry {\n' +
'\t\t\tconst home = process.env.DSH_HOME;\n' +
'\t\t\tif (home) {\n' +
'\t\t\t\tconst p = home + "/launch-token.txt";\n' +
'\t\t\t\tif (existsSync(p)) {\n' +
'\t\t\t\t\tconst t = readFileSync(p, "utf8").trim();\n' +
'\t\t\t\t\tif (/^[A-Za-z0-9_-]{43}$/.test(t)) created = t;\n' +
'\t\t\t\t}\n' +
'\t\t\t}\n' +
'\t\t} catch (e) {}\n' +
'\t}\n' +
'\tif (!created) created = encodeBase64Url(randomBytes(SECRET_BYTES));\n' +
'\tPROCESS_LAUNCH_TOKENS.set(owner, created);\n' +
'\treturn created;\n' +
'}';
src = src.replace(m[0], pin);
if (!fs.existsSync(target + ".bak.tokenpin")) fs.writeFileSync(target + ".bak.tokenpin", orig);
fs.writeFileSync(target, src);
console.log("PATCHED");

