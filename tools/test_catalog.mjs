// Dựng thử mọi loại cọc trong danh mục tham khảo: node tools/test_catalog.mjs [--dxf]
// In số loại lỗi thông số / có cảnh báo bố cục, theo đường kính.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { FontMetrics } from "../js/font.js";
import { setFonts } from "../js/pvcad.js";
import { build, DEFAULTS } from "../js/coc.js";
import { writeDxf } from "../js/dxf.js";
import { loadCatalog, entryParams } from "../js/catalog.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const buf = (p) => { const b = readFileSync(join(ROOT, p)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };
setFonts({
  STANDARD_VN: new FontMetrics(buf("fonts/OpenSans-Regular.ttf")),
  STANDARD_VN_BOLD: new FontMetrics(buf("fonts/OpenSans-Bold.ttf")),
  STANDARD_VN_ITALIC: new FontMetrics(buf("fonts/OpenSans-Italic.ttf")),
});
const sheet = JSON.parse(readFileSync(join(ROOT, "assets/sheet.json"), "utf8"));
const tpl = readFileSync(join(ROOT, "assets/template_base.dxf"), "utf8");
const cat = loadCatalog(JSON.parse(readFileSync(join(ROOT, "assets/danh_muc_coc.json"), "utf8")));
const dxf = process.argv.includes("--dxf");
if (dxf) mkdirSync(join(ROOT, "output/catalog"), { recursive: true });
const stat = {}, errs = {}, warns = {};
let t0 = Date.now();
for (const e of cat) {
  const s = (stat[e.Do] ??= { n: 0, err: 0, warn: 0 });
  s.n++;
  const { params } = entryParams(e);
  try {
    const kq = build({ ...DEFAULTS, ...params, SO_HIEU_BV: `DM-${e.id}`, NGAY_PH: "16/12/2026" }, sheet);
    if (kq.warnings.length) { s.warn++; for (const w of kq.warnings) warns[w.replace(/\(.*\)/, "")] = (warns[w.replace(/\(.*\)/, "")] || 0) + 1; }
    if (dxf) writeFileSync(join(ROOT, "output/catalog", `D${e.Do}-${e.id}.dxf`), writeDxf(tpl, kq.bv, sheet.patterns));
  } catch (x) {
    s.err++;
    for (const m of x.message.split("; ")) (errs[m] ??= []).push(e.id);
  }
}
console.log(`${cat.length} loại, ${Date.now() - t0} ms`);
for (const [d, s] of Object.entries(stat)) console.log(`D${d}: ${s.n} loại, ${s.err} lỗi thông số, ${s.warn} có cảnh báo bố cục`);
for (const [m, ids] of Object.entries(errs)) console.log(`  LỖI ${ids.length}: ${m}  (vd. #${ids.slice(0, 5).join(", #")})`);
for (const [m, n] of Object.entries(warns)) console.log(`  ! ${n}: ${m}`);
