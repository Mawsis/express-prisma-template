// Copies src/templates (EJS email/PDF templates) into dist after tsc build,
// since tsc only emits .js/.d.ts and would otherwise drop the .ejs files.
const fs = require("fs");
const path = require("path");

const src = path.join(__dirname, "..", "src", "templates");
const dst = path.join(__dirname, "..", "dist", "templates");

function copy(s, d) {
  if (!fs.existsSync(s)) return;
  fs.mkdirSync(d, { recursive: true });
  for (const entry of fs.readdirSync(s)) {
    const sp = path.join(s, entry);
    const dp = path.join(d, entry);
    if (fs.statSync(sp).isDirectory()) copy(sp, dp);
    else fs.copyFileSync(sp, dp);
  }
}

copy(src, dst);
console.log("Templates copied to dist/templates");
