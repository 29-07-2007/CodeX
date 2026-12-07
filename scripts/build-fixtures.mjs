import fs from "node:fs";
import path from "node:path";
import { zipSync } from "fflate";

function walk(dir, base = dir, out = {}) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, base, out);
    else out[path.relative(base, p).replaceAll("\\", "/")] = fs.readFileSync(p);
  }
  return out;
}
for (const name of ["clean", "vulnerable", "vulnerable-v2", "unsupported", "secrets"]) {
  const zip = zipSync(walk(path.join("fixtures", name)));
  const out = `fixtures/${name}.zip`;
  fs.writeFileSync(out, zip);
  console.log(out, zip.length, "bytes");
}
fs.mkdirSync("public/samples", { recursive: true });
fs.copyFileSync("fixtures/vulnerable.zip", "public/samples/CollegeManagement.zip");
fs.copyFileSync("fixtures/vulnerable-v2.zip", "public/samples/CollegeManagement-improved.zip");
console.log("public/samples/CollegeManagement*.zip written");
fs.writeFileSync("fixtures/empty.zip", Buffer.from([0x50, 0x4b, 0x05, 0x06, ...new Array(18).fill(0)]));
fs.writeFileSync("fixtures/corrupted.zip", Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.from("this is not really a zip archive at all".repeat(4))]));
console.log("fixtures/empty.zip, fixtures/corrupted.zip written");
