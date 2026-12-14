// Dựng thử bản vẽ trong Node (không cần trình duyệt): node tools/test_node.mjs [Do ...]
// Ghi DXF vào output/node/, in cảnh báo bố cục.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { FontMetrics } from "../js/font.js";
import { setFonts } from "../js/pvcad.js";
import { build, PRESETS, DEFAULTS, goi_y_so_hieu } from "../js/coc.js";
import { writeDxf } from "../js/dxf.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const buf = (p) => { const b = readFileSync(join(ROOT, p)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };
setFonts({
  STANDARD_VN: new FontMetrics(buf("fonts/OpenSans-Regular.ttf")),
  STANDARD_VN_BOLD: new FontMetrics(buf("fonts/OpenSans-Bold.ttf")),
  STANDARD_VN_ITALIC: new FontMetrics(buf("fonts/OpenSans-Italic.ttf")),
});
const sheet = JSON.parse(readFileSync(join(ROOT, "assets/sheet.json"), "utf8"));
const tpl = readFileSync(join(ROOT, "assets/template_base.dxf"), "utf8");
const out = join(ROOT, "output/node");
mkdirSync(out, { recursive: true });

const cases = process.argv.length > 2
  ? process.argv.slice(2).map((d) => ({ ...DEFAULTS, Do: +d }))
  : [PRESETS["PHC-C1100"], PRESETS["PHC-C1200"]];
let fail = 0;
for (const c of cases) {
  const p = { ...c, SO_HIEU_BV: goi_y_so_hieu(c.TIEN_TO, c.LOAI, c.Do), NGAY_PH: "14/12/2026" };
  try {
    const t0 = Date.now();
    const kq = build(p, sheet);
    const dxf = writeDxf(tpl, kq.bv, sheet.patterns);
    writeFileSync(join(out, kq.name + ".dxf"), dxf);
    console.log(`${kq.name}: ${Date.now() - t0} ms, tỷ lệ ${JSON.stringify(kq.scales)}, ${kq.warnings.length} cảnh báo`);
    for (const w of kq.warnings) console.log("  ! " + w);
  } catch (e) {
    fail++;
    console.log(`D${c.Do}: LỖI ${e.message}`);
  }
}
process.exit(fail ? 1 : 0);
