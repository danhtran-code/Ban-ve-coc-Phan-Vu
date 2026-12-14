// app.js — giao diện web: nhập thông số, xem trước, tải DXF / PDF / PNG. Chạy hoàn toàn trên trình duyệt.
import { FontMetrics } from "./font.js";
import { setFonts } from "./pvcad.js";
import { build, DEFAULTS, PRESETS, VENT_MIN_DO, goi_y_so_hieu, LoiThongSo } from "./coc.js";
import { writeDxf } from "./dxf.js";
import { flatten, paintCanvas, paintPdf } from "./paint.js";

const FONT_FILES = {
  STANDARD_VN: "fonts/OpenSans-Regular.ttf",
  STANDARD_VN_BOLD: "fonts/OpenSans-Bold.ttf",
  STANDARD_VN_ITALIC: "fonts/OpenSans-Italic.ttf",
};
const FAMILIES = { STANDARD_VN: "PV Regular", STANDARD_VN_BOLD: "PV Bold", STANDARD_VN_ITALIC: "PV Italic" };

const GROUPS = [
  ["Kích thước", [["Do", "Do", "mm"], ["Dp", "Dp", "mm"], ["Di", "Di", "mm"], ["Dei", "Dei", "mm"], ["Tbt", "Tbt = (Do−Di)/2", "mm", "ro"]]],
  ["Thép dự ứng lực", [["D_PC", "ØPC", "mm"], ["N1", "N1", "thanh"]]],
  ["Moment uốn tiêu chuẩn", [["MCR", "Mcr – gây nứt", "kN.m"], ["MU", "Mu – phá hủy", "kN.m"]]],
  ["Thép gia cường GC", [["D_GC", "ØGC", "mm"], ["N2", "N2 (0 = không có)", "thanh"], ["L2", "L2", "mm"]]],
  ["Thép đai", [["FS", "ØFs", "mm"]]],
  ["Mặt bích", [["TF", "Tf – dày", "mm"], ["T", "T – rộng", "mm"]]],
  ["Măng xông", [["HC", "hc – cao", "mm"], ["TC", "tc – dày", "mm"], ["TC_BT", "tc khi có bản táp", "mm"]]],
  ["Chi tiết A (mép vát)", [["W", "w", "mm"], ["H", "h", "mm"], ["HW1", "hw1 – hàn góc", "mm"]]],
  ["Mũi cọc 6 cánh", [["TM", "Tm", "mm"], ["TG", "Tg – cánh", "mm"], ["HW2", "hw2 – hàn góc", "mm"], ["H_MUI", "H = Do/5", "mm", "ro"]]],
  ["Bản táp (4 tấm)", [["BT_T", "Dày", "mm"], ["BT_L", "Dài cung", "mm"], ["BT_H", "Cao", "mm"]]],
  ["Ghi chú & bảng", [["BE_TONG", "Cường độ bê tông", "MPa"], ["L_MAX", "Đoạn dài nhất (trống = ……)", "m", "txt"], ["TAI_TC", "Tải thi công", "T", "txt"]]],
];

const $ = (s) => document.querySelector(s);
const f = $("#f");
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
let R = null;          // tài nguyên: fonts, sheet, template
let last = null;       // kết quả dựng gần nhất
let urls = [];

$("#groups").innerHTML = GROUPS.map(([g, items]) => `<fieldset class="${items.length > 3 ? "full" : ""}"><legend>${g}</legend><div class="grid">` +
  items.map(([k, lab, unit, kind]) => `<label><b>${lab}</b>${unit ? ` (${unit})` : ""}` +
    `<input name="${k}" ${kind === "txt" ? "" : 'inputmode="decimal"'} ${kind === "ro" ? "readonly tabindex=-1" : ""}></label>`).join("") +
  `</div></fieldset>`).join("");

function fill(obj) {
  for (const [k, v] of Object.entries(obj)) {
    const el = f.elements[k];
    if (!el) continue;
    if (k === "VENT") el.value = v === null || v === undefined ? "auto" : String(v);
    else el.value = v ?? "";
  }
  derive();
}

function collect() {
  const o = {};
  for (const el of f.elements) {
    if (!el.name || el.readOnly) continue;
    o[el.name] = el.value.trim();
  }
  o.VENT = o.VENT === "auto" ? null : o.VENT === "true";
  return o;
}

const numv = (s) => Number(String(s).replace(",", "."));

function derive() {
  const Do = numv(f.Do.value), Di = numv(f.Di.value);
  f.Tbt.value = Do && Di ? (Do - Di) / 2 : "";
  f.H_MUI.value = Do ? Math.round(Do / 5) : "";
  const v = f.VENT.value;
  const on = v === "auto" ? Do >= VENT_MIN_DO : v === "true";
  $("#ventHint").innerHTML = (v === "auto" ? `Tự động: cọc đóng từ D${VENT_MIN_DO} trở lên mới có lỗ thông hơi. ` : "") +
    `D${Do || "?"} → <span class="badge">${on ? "CÓ lỗ thông hơi" : "KHÔNG có lỗ thông hơi"}</span>`;
  f.VENT_D.disabled = f.VENT_K.disabled = !on;
  localStorage.setItem("coc-form", JSON.stringify(collect()));
}

function goiY() {
  f.SO_HIEU_BV.value = goi_y_so_hieu(f.TIEN_TO.value, f.LOAI.value, numv(f.Do.value) || 0);
  derive();
}

function showMsgs(cls, title, list) {
  $("#msgs").innerHTML = (list && list.length) || title
    ? `<div class="msg ${cls}">${esc(title)}${list && list.length ? "<ul>" + list.map((x) => `<li>${esc(x)}</li>`).join("") + "</ul>" : ""}</div>` : "";
}

async function loadResources() {
  const get = async (u, kind) => {
    const r = await fetch(u);
    if (!r.ok) throw new Error(`Không tải được ${u}`);
    return r[kind]();
  };
  const [sheet, template, ...bufs] = await Promise.all([
    get("assets/sheet.json", "json"), get("assets/template_base.dxf", "text"),
    ...Object.values(FONT_FILES).map((u) => get(u, "arrayBuffer")),
  ]);
  const fonts = {}, b64 = {};
  const keys = Object.keys(FONT_FILES);
  await Promise.all(keys.map(async (k, i) => {
    fonts[k] = new FontMetrics(bufs[i]);
    const ff = new FontFace(FAMILIES[k], bufs[i]);
    await ff.load();
    document.fonts.add(ff);
    let bin = "";
    const u8 = new Uint8Array(bufs[i]);
    for (let j = 0; j < u8.length; j += 0x8000) bin += String.fromCharCode.apply(null, u8.subarray(j, j + 0x8000));
    b64[k] = btoa(bin);
  }));
  setFonts(fonts);
  return { sheet, template, fonts, b64 };
}

function render() {
  const t0 = performance.now();
  let kq;
  try {
    kq = build(collect(), R.sheet);
  } catch (e) {
    if (e instanceof LoiThongSo) showMsgs("err", "Thông số chưa hợp lệ:", e.message.split("; "));
    else { showMsgs("err", "Lỗi khi dựng bản vẽ: " + e.message, []); console.error(e); }
    $("#toolbar").hidden = true;
    $("#status").textContent = "";
    last = null;
    return;
  }
  const items = flatten(kq.bv, R.sheet);
  const cv = $("#cv");
  const k = 7;   // px/mm cho ảnh xem trước (~180 dpi)
  cv.width = Math.round(420 * k); cv.height = Math.round(297 * k);
  paintCanvas(cv.getContext("2d"), items, k, R.fonts, FAMILIES);
  cv.hidden = false;
  $("#empty").hidden = true;
  last = { kq, items };
  const p = kq.params, s = kq.scales;
  $("#tName").textContent = `${p.TEN_BAN_VE} · ${p.SO_HIEU_BV}`;
  $("#toolbar").hidden = false;
  $("#status").textContent = `Tỷ lệ: hình chiếu 1:${s.hinh_chieu}, mặt cắt 1:${s.mat_cat}, hàn nối 1:${s.han_noi}` +
    ` · ${p.VENT ? "có" : "không có"} lỗ thông hơi · ${Math.round(performance.now() - t0)} ms`;
  if (kq.warnings.length) showMsgs("warn", "Bố cục cần xem lại:", kq.warnings);
  else showMsgs("", "", []);
}

function download(blob, name) {
  const u = URL.createObjectURL(blob);
  urls.push(u);
  const a = document.createElement("a");
  a.href = u; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => { URL.revokeObjectURL(u); urls = urls.filter((x) => x !== u); }, 60000);
}

function makePdf() {
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a3", compress: true });
  const pf = {};
  for (const k of Object.keys(FONT_FILES)) {
    doc.addFileToVFS(`${k}.ttf`, R.b64[k]);
    doc.addFont(`${k}.ttf`, k, "normal");
    pf[k] = k;
  }
  paintPdf(doc, last.items, R.fonts, pf);
  const p = last.kq.params;
  doc.setProperties({ title: `${p.SO_HIEU_BV} – ${p.TEN_BAN_VE}`, subject: p.TEN_BAN_VE_EN, creator: "Bản vẽ cọc Phan Vũ (web)" });
  return doc.output("blob");
}

function act(fn) {
  return () => {
    if (!last) render();
    if (!last) return;
    try { fn(); } catch (e) { showMsgs("err", "Không xuất được file: " + e.message, []); console.error(e); }
  };
}

$("#bDxf").onclick = act(() => {
  const dxf = writeDxf(R.template, last.kq.bv, R.sheet.patterns);
  download(new Blob([dxf], { type: "application/dxf" }), `${last.kq.name}.dxf`);
});
$("#bPdf").onclick = act(() => download(makePdf(), `${last.kq.name}.pdf`));
$("#bPng").onclick = act(() => {
  const k = 300 / 25.4;
  const cv = document.createElement("canvas");
  cv.width = Math.round(420 * k); cv.height = Math.round(297 * k);
  paintCanvas(cv.getContext("2d"), last.items, k, R.fonts, FAMILIES);
  cv.toBlob((b) => download(b, `${last.kq.name}.png`), "image/png");
});

let timer = null;
const schedule = () => { clearTimeout(timer); timer = setTimeout(() => R && render(), 450); };
f.addEventListener("input", () => { derive(); schedule(); });
f.addEventListener("change", () => { derive(); schedule(); });
f.addEventListener("submit", (e) => { e.preventDefault(); render(); });
$("#goiY").onclick = () => { goiY(); schedule(); };
$("#reset").onclick = () => { fill({ ...DEFAULTS, ...PRESETS[$("#preset").value], SO_HIEU_BV: "" }); goiY(); render(); };
$("#preset").onchange = () => $("#reset").onclick();
$("#cv").onclick = () => $("#img").classList.toggle("zoom");
$("#preset").innerHTML = Object.keys(PRESETS).map((k) => `<option>${k}</option>`).join("");

(async () => {
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem("coc-form") || "null"); } catch { saved = null; }
  if (saved) fill({ ...DEFAULTS, ...saved });
  else { fill(DEFAULTS); goiY(); }
  $("#status").textContent = "Đang tải font và template…";
  try {
    R = await loadResources();
  } catch (e) {
    showMsgs("err", "Không tải được tài nguyên: " + e.message +
      (location.protocol === "file:" ? " — hãy mở trang qua http (GitHub Pages hoặc máy chủ web), không mở trực tiếp file." : ""), []);
    $("#status").textContent = "";
    return;
  }
  render();
})();
