// coc.js — bộ dựng bản vẽ chuẩn cọc đóng ly tâm PHC/PC (chuyển từ python/coc.py).
// Tỷ lệ các hình tự chọn theo Do để tờ A3 giữ bố cục bản mẫu PHC-C1100-D-CO11260000.
import {
  BanVe, L_CHINH, L_THEP, L_PHU, L_KHUAT, S_ITAL, H_NHO,
} from "./pvcad.js";

// Thông số mặc định = bản vẽ PHC-C1100 đã duyệt
export const DEFAULTS = {
  TIEN_TO: "PHC", LOAI: "C",
  Do: 1100, Dp: 980, Di: 820, Dei: 820,
  D_PC: 12.6, N1: 44, D_GC: 16, N2: 10, L2: 1000,
  MCR: 1521, MU: 3042, FS: 8,
  TF: 25, T: 140, HC: 300, TC: 6, TC_BT: 12,
  W: 8, H: 18, HW1: 4,
  TM: 18, TG: 20, HW2: 18,
  BT_T: 12, BT_L: 450, BT_H: 200,
  VENT: null, VENT_D: 21, VENT_K: 1.5,   // VENT=null: tự động theo Do (>= 700 mới có lỗ thông hơi)
  MUI: "nhon",                            // "nhon": mũi thép 6 cánh, "bang": mũi bằng (mặt bích như đầu trên)
  // thép đai: vùng đai dày ở hai đầu, bước đai đầu / giữa, vùng đai đôi quanh L/5.
  // Chiều dài vùng: số mm, "2Do", hoặc theo chiều dài đoạn cọc: "L", "L/4", "0.1L"; Z_DBL = 0: không có đai đôi.
  N_DAI_DAU: 2, Z_END: "2Do", P_END: 50, P_MID: 80, Z_DBL: "2Do",
  BE_TONG: 80, L_MAX: "", TAI_TC: "......",
  TEN_BAN_VE: "", TEN_BAN_VE_EN: "", SO_HIEU_BV: "",
  DON_VI_AP_DUNG: "NHÀ MÁY SẢN XUẤT THUỘC PVI", DON_VI_AP_DUNG_EN: "PVI MANUFACTURING PLANT",
  TEN_DU_AN: "BẢN VẼ CHUẨN - TCVN 7888:2014", TEN_DU_AN_EN: "STANDARD DESIGN - TCVN 7888:2014",
  HANG_MUC: "CỌC LY TÂM ỨNG SUẤT TRƯỚC", HANG_MUC_EN: "PRESTRESSED CONCRETE SPUN PILE",
  NGUOI_TK: "HUỲNH MINH PHÚC", NGUOI_KT: "TRẦN NGUYỄN CÔNG DANH", NGUOI_PD: "LỮ TRIỀU DƯƠNG",
  PHIEN_BAN: "R00", SO_TO: "01/01", NGAY_PH: "",
};

export const VENT_MIN_DO = 700;   // cọc đóng: từ D700 trở lên mới cần lỗ thông hơi

export const PRESETS = {
  "PHC-C1100": { ...DEFAULTS },
  "PHC-C1200": {
    ...DEFAULTS, Do: 1200, Dp: 1080, Di: 900, Dei: 900, N1: 52,
    MCR: 1962, MU: 3924, TF: 25, T: 150, W: 9, H: 20, HW1: 4,
  },
};

const STD_SCALES = [5, 10, 15, 20, 25, 30, 40, 50, 100];

function scaleFor(sizeReal, targetPaper) {
  for (const s of STD_SCALES) if (sizeReal / s <= targetPaper) return s;
  return STD_SCALES[STD_SCALES.length - 1];
}

/** Ghi số gọn: 12.6 -> '12.6', 16 -> '16'. */
const num = (v) => String(v);
const f0 = (v) => Math.round(v).toFixed(0);
const rad = (d) => (d * Math.PI) / 180;
const deg = (r) => (r * 180) / Math.PI;
/** round() của Python: làm tròn nửa về số chẵn. */
function pyRound(x) {
  const r = Math.round(x);
  return Math.abs(x % 1) === 0.5 && r % 2 !== 0 ? r - 1 : r;
}

export class LoiThongSo extends Error {}

const FLOATS = ["Do", "Dp", "Di", "Dei", "D_PC", "D_GC", "L2", "FS", "P_END", "P_MID", "TF", "T", "HC", "TC", "TC_BT",
  "W", "H", "HW1", "TM", "TG", "HW2", "BT_T", "BT_L", "BT_H", "VENT_D", "VENT_K", "BE_TONG"];

function toNumber(v) {
  if (typeof v === "number") return v;
  const s = String(v ?? "").trim().replace(",", ".");
  if (s === "") return NaN;
  return Number(s);
}

/** Ép kiểu, điền giá trị suy ra, kiểm tra hợp lệ. Trả object thông số đầy đủ. */
export function normalize(p) {
  const q = { ...DEFAULTS };
  for (const [k, v] of Object.entries(p)) if (v !== null && v !== undefined && v !== "") q[k] = v;
  if ("VENT" in p) q.VENT = p.VENT;
  for (const k of ["MCR", "MU"]) if (k in p && (p[k] === "" || p[k] === null)) q[k] = null;   // để trống: không lấy mặc định
  const errs = [];
  for (const k of FLOATS) {
    const x = toNumber(q[k]);
    if (!Number.isFinite(x)) errs.push(`${k}: '${q[k]}' không phải là số`);
    else q[k] = x;
  }
  for (const k of ["MCR", "MU"]) {     // moment: để trống thì bảng ghi "......"
    if (q[k] === null || q[k] === undefined || String(q[k]).trim() === "" || /^\.+$/.test(String(q[k]).trim())) { q[k] = null; continue; }
    const x = toNumber(q[k]);
    if (!Number.isFinite(x)) errs.push(`${k}: '${q[k]}' không phải là số`);
    else q[k] = x;
  }
  for (const k of ["N1", "N2", "N_DAI_DAU"]) {
    const x = toNumber(q[k]);
    if (!Number.isFinite(x)) errs.push(`${k}: '${q[k]}' không phải là số nguyên`);
    else q[k] = Math.trunc(x);
  }
  q.MUI = String(q.MUI).toLowerCase().startsWith("b") ? "bang" : "nhon";
  for (const k of ["Z_END", "Z_DBL"]) {
    try { q[k] = parseZone(q[k], q.Do, k === "Z_DBL"); } catch (e) { errs.push(`${k}: ${e.message}`); }
  }
  if (errs.length) throw new LoiThongSo(errs.join("; "));
  const { Do, Dp, Di } = q;
  const chk = [
    [Do >= 300 && Do <= 1500, "Do phải trong khoảng 300 – 1500 mm"],
    [Di < Dp && Dp < Do, "Phải có Di < Dp < Do"],
    [q.Dei <= Dp, "Dei phải nhỏ hơn Dp"],
    [q.N1 >= 4 && q.N1 <= 120, "N1 phải từ 4 đến 120 thanh"],
    [q.N2 >= 0 && q.N2 <= 60, "N2 phải từ 0 đến 60 thanh"],
    [(Do - Dp) / 2 > q.D_PC, "Lớp bê tông bảo vệ quá mỏng: (Do - Dp)/2 phải lớn hơn ØPC"],
    [q.TC < q.H && q.H < q.T, "Phải có tc < h < T"],
    [1 + q.W < q.TF - 5, "Phải có 1 + w < Tf - 5 (mép vát nằm trên mặt bích)"],
    [q.T <= 1.5 * (Do - Di) / 2 + 1e-6 && Do - 2 * q.T > 0, "Bề rộng mặt bích T quá lớn so với thành cọc (Do - Di)/2"],
    [q.HC > q.TF + 20, "Chiều cao măng xông hc phải lớn hơn Tf + 20"],
    [q.L2 > q.TF, "L2 phải lớn hơn Tf"],
    [q.MUI === "bang" || q.TM < Do / 5, "Tm phải nhỏ hơn chiều cao mũi Do/5"],
    [q.N_DAI_DAU === 1 || q.N_DAI_DAU === 2, "Số lớp đai đầu phải là 1 hoặc 2"],
    [q.P_END > 0 && q.P_MID > 0, "Bước đai phải lớn hơn 0"],
    [q.Z_END.kind !== "none", "Vùng đai đầu không được bằng 0"],
  ];
  const bad = chk.filter(([ok]) => !ok).map(([, m]) => m);
  if (bad.length) throw new LoiThongSo(bad.join("; "));
  if (q.VENT === null || q.VENT === undefined || q.VENT === "" || q.VENT === "auto") q.VENT = Do >= VENT_MIN_DO;
  else q.VENT = [true, 1, "1", "true", "True", "on", "yes"].includes(q.VENT);
  for (const k of ["TIEN_TO", "LOAI", "TEN_BAN_VE", "TEN_BAN_VE_EN", "SO_HIEU_BV"]) q[k] = String(q[k] ?? "").trim();
  const ten = `${q.TIEN_TO}-${q.LOAI}${num(Do)}`;
  q.TEN_BAN_VE = q.TEN_BAN_VE || `CỌC ĐÓNG ${ten}`;
  q.TEN_BAN_VE_EN = q.TEN_BAN_VE_EN || `DRIVEN SPUN PILE ${ten}`;
  if (!q.SO_HIEU_BV) throw new LoiThongSo("Chưa nhập số hiệu bản vẽ");
  return q;
}

/**
 * Chiều dài vùng đai: số mm | "kDo" | "L" | "L/n" | "kL" (theo chiều dài đoạn cọc) | 0 (không có).
 * Trả {kind: "mm"|"do"|"frac"|"none", mm, frac, k, txt}.
 */
export function parseZone(v, Do, allowNone = false) {
  if (v && typeof v === "object" && v.kind) return v;
  const s = String(v ?? "").trim().replace(/\s+/g, "").replace(",", ".");
  const n = Number(s);
  if (s !== "" && Number.isFinite(n)) {
    if (n === 0) {
      if (!allowNone) throw new Error("phải lớn hơn 0");
      return { kind: "none", txt: "0" };
    }
    if (n < 0) throw new Error("không được âm");
    return { kind: "mm", mm: n, txt: num(n) };
  }
  let m = /^(\d*\.?\d+)?D[Oo]$/i.exec(s);
  if (m) {
    const k = m[1] ? Number(m[1]) : 1;
    return { kind: "do", k, mm: k * Do, txt: `${num(k)}Do` };
  }
  const S = s.toUpperCase();
  if (S === "L") return { kind: "frac", frac: 1, txt: "L" };
  m = /^L\/(\d*\.?\d+)$/.exec(S);
  if (m && Number(m[1]) >= 1) return { kind: "frac", frac: 1 / Number(m[1]), txt: `L/${num(Number(m[1]))}` };
  m = /^(\d*\.?\d+)\*?L$|^L[X*](\d*\.?\d+)$/.exec(S);
  if (m) {
    const k = Number(m[1] ?? m[2]);
    if (k > 0 && k <= 1) return { kind: "frac", frac: k, txt: `${num(k)}L` };
  }
  throw new Error(`'${v}' không hiểu — nhập số mm, 2Do, L, L/4 hoặc 0.1L${allowNone ? " (0 = không có)" : ""}`);
}

/** Gợi ý số hiệu theo mẫu đã dùng: PHC-C1100-D-CO11260000. */
export function goi_y_so_hieu(tien_to, loai, Do, nam = 26) {
  const z = (n) => String(n).padStart(2, "0");
  return `${tien_to}-${loai}${num(toNumber(Do))}-D-CO${z(Math.trunc(toNumber(Do) / 100))}${z(nam)}0000`;
}

/** Tên file an toàn từ số hiệu bản vẽ. */
export function fileName(soHieu) {
  return [...soHieu].map((c) => (/[\p{L}\p{N}\-_.]/u.test(c) ? c : "_")).join("");
}

// ---------------------------------------------------------------------------
class ThieuCho extends Error {}

/**
 * Dựng bản vẽ. sheet = assets/sheet.json.
 * Trả {bv, warnings, params, scales, name}.
 */
export function build(params, sheet) {
  const p = normalize(params);
  // thiếu chỗ thì thu nhỏ dần: hình chiếu trước, rồi mặt cắt
  for (const bump of [[0, 0], [1, 0], [0, 1], [1, 1], [0, 2], [1, 2]]) {
    try { return buildOnce(p, sheet, bump, false); } catch (e) { if (!(e instanceof ThieuCho)) throw e; }
  }
  return buildOnce(p, sheet, [2, 2], true);
}

function buildOnce(p, sheet, bump, force) {
  const { Do, Dp, Di, Dei } = p;
  const Tbt = (Do - Di) / 2;
  const LOAI = p.LOAI;
  const { D_PC, N1, D_GC, N2, L2, MCR, MU, FS, TF, T, HC, TC, TC_BT, W, H, HW1, TM, TG, HW2 } = p;
  const BT = [p.BT_T, p.BT_L, p.BT_H];
  const H_MUI = Do / 5;
  const VENT_ON = p.VENT;
  const VENT_D = p.VENT_D;
  const VENT = p.VENT_K * Do;
  const HAS_GC = N2 > 0;
  const TIP = p.MUI !== "bang";          // mũi thép 6 cánh

  const R = Do / 2, Rp = Dp / 2, Ri = Di / 2;
  const Y_PC = Rp;
  const Y_GC = Rp - D_PC / 2 - D_GC / 2 - 4;

  // --- tỷ lệ theo Do (bản mẫu D1100: hình chiếu 1:50, mặt cắt 1:40, hàn nối 1:20) ---
  const ES = [10, 15, 20, 25, 30, 40, 50, 100];
  let sE = ES.reduce((best, s) => {
    const k = Math.abs(Do / s - 24), kb = Math.abs(Do / best - 24);
    return k < kb || (k === kb && s < best) ? s : best;
  });
  sE = ES[Math.min(ES.indexOf(sE) + bump[0], ES.length - 1)];
  const sS = STD_SCALES[Math.min(STD_SCALES.indexOf(scaleFor(Do, 30)) + bump[1], STD_SCALES.length - 1)];
  const sH = Math.max(scaleFor(2 * R, 60), scaleFor(2 * (HC + 100), 45));
  const s1 = Math.max(5, scaleFor(TF + HC + 15, 70));

  // hình chiếu: chiều dài sơ đồ cố định trên giấy (248 mm như bản mẫu)
  let LD = 248 * sE;
  let XB = LD / 2;
  const GAP = 1.5 * sE;
  // vùng đai: vẽ sơ đồ, chiều dài thật ghi trên kích thước; giới hạn theo LD để hình không vỡ bố cục
  const ZE = p.Z_END, ZD = p.Z_DBL, P_END = p.P_END, P_MID = p.P_MID, END2 = p.N_DAI_DAU > 1;
  const drawLen = (z, lo, hi) => Math.min(Math.max(z.kind === "frac" ? z.frac * LD : z.mm, lo * LD), hi * LD);
  const END_FULL = ZE.kind === "frac" && ZE.frac >= 1;          // đai dày suốt đoạn cọc
  const DBL = END_FULL || ZD.kind === "none" ? "none" : ZD.kind === "frac" && ZD.frac >= 1 ? "full" : "part";
  let Z_END = END_FULL ? LD : drawLen(ZE, 0.06, 0.21);
  const half = DBL === "part" ? drawLen(ZD, 0.06, 0.21) / 2 : 0;
  const X_L5 = Math.ceil(Math.max(0.306 * LD, (END_FULL ? 0 : Z_END) + half + 6 * sE) / 50) * 50;
  const Z_DBL = [X_L5 - half, X_L5 + half];
  if (Z_DBL[1] > XB - GAP - 2 * sE) {
    LD = 2 * (Z_DBL[1] + GAP + 4 * sE);
    XB = LD / 2;
    if (END_FULL) Z_END = LD;
  }

  const FS_TXT = `Ø${num(FS)}`;
  const N_END = END2 ? "2" : "";
  const endLen = ZE.kind === "do" ? `${ZE.txt}=${f0(ZE.mm)}` : ZE.txt;
  const T_END = END_FULL ? `${N_END}${FS_TXT} a${num(P_END)} (*)` : `${N_END}${FS_TXT} a${num(P_END)}, L=${endLen} (*)`;
  const T_A80 = `${FS_TXT} a${num(P_MID)}`;
  const T_DBL = DBL === "full" ? `2${FS_TXT} a${num(P_MID)} (**)` : `2${FS_TXT} a${num(P_MID)}, L=${ZD.txt} (**)`;
  const TC_TXT = `${num(TC)}(${num(TC_BT)})`;

  const bv = new BanVe(sheet);

  const XS = TF - 5;
  const FW1 = [[TF, -TC], [TF + HW1, -TC], [TF, -TC - HW1]];

  const flange_pieces = (yb) => [[[0, yb], [0, -H], [1, -H], [1 + W, 0], [XS, 0], [XS, -TC], [TF, -TC], [TF, yb]]];

  const weld_hatch = (v, pts) => {
    v.polyline(pts, { closed: true, layer: L_PHU });
    v.hatch([pts], "ANSI37", { scale: 0.06 * v.scale });
  };

  const D0 = -(R / sS + 4);
  const SM = (Do / sS <= 28 ? 1.5 : 0.625) * sS;   // ký hiệu mặt cắt E/F: hình lớn thì kéo sát lại

  const ring_points = (r, n, start = 90.0) => {
    const out = [];
    for (let i = 0; i < n; i++) {
      const a = rad(start + (360 * i) / n);
      out.push([r * Math.cos(a), r * Math.sin(a)]);
    }
    return out;
  };

  const arc_pts = (r, a0, a1, n = 24) => {
    const out = [];
    for (let i = 0; i <= n; i++) {
      const a = rad(a0 + ((a1 - a0) * i) / n);
      out.push([r * Math.cos(a), r * Math.sin(a)]);
    }
    return out;
  };

  const PAIR = 0.3 * sE;
  const N_SYM = 3;
  // đai suốt chiều dài: chia đều 5 khúc để ký hiệu đai hiện thành từng nhóm dọc thân cọc
  const ZONES = END_FULL ? [0, 1, 2, 3, 4].map((i) => [(i * LD) / 5, ((i + 1) * LD) / 5, P_END, END2])
    : DBL === "part" ? [[0, Z_END, P_END, END2], [Z_END, Z_DBL[0], P_MID, false], [Z_DBL[0], Z_DBL[1], P_MID, true],
      [Z_DBL[1], LD - Z_DBL[1], P_MID, false], [LD - Z_DBL[1], LD - Z_DBL[0], P_MID, true],
      [LD - Z_DBL[0], LD - Z_END, P_MID, false], [LD - Z_END, LD, P_END, END2]]
    : [[0, Z_END, P_END, END2], [Z_END, LD - Z_END, P_MID, DBL === "full"], [LD - Z_END, LD, P_END, END2]];
  // chuỗi kích thước vùng đai phía trên hình chiếu
  const CHAIN = END_FULL ? [[0, LD], [T_END]]
    : DBL === "part" ? [[0, Z_END, Z_DBL[0], Z_DBL[1], LD - Z_DBL[1], LD - Z_DBL[0], LD - Z_END, LD],
      [T_END, T_A80, T_DBL, T_A80, T_DBL, T_A80, T_END]]
    : [[0, Z_END, LD - Z_END, LD], [T_END, DBL === "full" ? T_DBL : T_A80, T_END]];

  const spiral_symbolic = (zones, lo, hi, gap = null, pair = PAIR) => {
    const xs = [];
    for (const [a, b, pitch, dbl] of zones) {
      for (let k = 0; k < N_SYM; k++) {
        for (const x of [a + pitch / 2 + k * pitch, b - pitch / 2 - k * pitch - (dbl ? pair : 0)]) {
          if (a < x && x < b) { if (dbl) xs.push(x, x + pair); else xs.push(x); }
        }
      }
    }
    const uniq = [...new Set(xs.map((x) => Math.round(x * 10) / 10))].sort((m, n) => m - n);
    return uniq.filter((x) => lo <= x && x <= hi && !(gap && gap[0] <= x && x <= gap[1]));
  };

  // ------------------------------------------------------------------ hình chiếu
  const elevation = (tip, vent) => {
    const v = bv.view(sE);
    const segs = [[0, XB - GAP], [XB + GAP, LD]];
    for (const [a, b] of segs) {
      v.line([a, R], [b, R]);
      v.line([a, -R], [b, -R]);
    }
    v.line([0, -R], [0, R]);
    v.line([LD, -R], [LD, R]);
    for (const xg of [XB - GAP, XB + GAP]) v.break_line([xg, -R - 1.2 * sE], [xg, R + 1.2 * sE], { amp: 1.0, waves: 3 });
    v.centerline([0, 0], [LD + (tip ? H_MUI : 0), 0]);
    for (const [a, b] of segs) v.line([Math.max(a, TF), Y_PC], [Math.min(b, LD - TF), Y_PC], L_THEP);
    if (HAS_GC) for (const [a, b] of [[TF, L2], [LD - L2, LD - TF]]) v.line([a, Y_GC], [b, Y_GC], L_THEP);
    for (const x of spiral_symbolic(ZONES, TF + 15, LD - TF - 15, [XB - GAP - 0.6 * sE, XB + GAP + 0.6 * sE])) {
      v.line([x, 0], [x, Y_PC], L_THEP);
    }
    for (const xe of [TF, HC, LD - TF, LD - HC]) v.line([xe, -R], [xe, 0], L_PHU);
    if (tip) {
      v.rect(LD, -(R - H), TM, 2 * (R - H));
      v.polyline([[LD + TM, R - H], [LD + H_MUI, 0], [LD + TM, -(R - H)]]);
      v.view_arrow([LD + H_MUI + 2.4 * sE, 0], "F", [-1, 0]);
    } else {
      v.view_arrow([LD + 2.4 * sE, 0], "E", [-1, 0]);
      if (vent && VENT_ON) {
        v.rect(VENT - VENT_D / 2, -R, VENT_D, Tbt, L_KHUAT);
        const yv = -R + 3 * sE;
        v.leader([[VENT, -R + 1.4 * sE], [VENT + 5 * sE, yv], [VENT + 41 * sE, yv]],
          [`2 LỖ THÔNG HƠI D${num(VENT_D)}, CÁCH ĐẦU ${num(p.VENT_K)}Do`,
            `2 VENT HOLES D${num(VENT_D)} @${num(p.VENT_K)}Do`]);
      }
    }
    v.view_arrow([-2.4 * sE, 0], "E", [1, 0]);
    const d0 = DBL === "part" ? Z_DBL[0] : X_L5;
    const x4 = 0.27 * Math.min(Z_END, 0.25 * LD), x1 = d0 - 0.15 * (d0 - (END_FULL ? 0 : Z_END));
    for (const [xs, lab, lk] of [[x4, "4", [-1, 0]], [x1, "1", [-1, 0]], [LD - x4, "4", [1, 0]]]) {
      v.section_pair([xs, R + 0.8 * sE], [xs, -R - 0.8 * sE], lab, lk);
    }
    v.dim_chain(CHAIN[0].map((q) => [q, R]), { offset: 7, texts: CHAIN[1] });
    const yt = -R - 6.4 * sE;   // chữ L/5 lệch về phía đầu cọc, tránh ký hiệu mặt cắt 1
    v.dim([0, -R], [X_L5, -R], { offset: -8, text: "L/5", text_at: [0.35 * X_L5, yt] });
    v.dim([LD - X_L5, -R], [LD, -R], { offset: -8, text: "L/5", text_at: [LD - 0.35 * X_L5, yt] });
    v.dim([0, -R], [LD, -R], { offset: -13, text: "L" });
    if (HAS_GC) {
      const xg = LD - 0.75 * L2;
      const yg = -R + 5.8 * sE;
      v.leader([[xg, Y_GC], [xg - 4 * sE, yg], [xg - 39 * sE, yg]], [`N2 = ${N2}Ø${num(D_GC)}, L=${num(L2)}`]);
    }
    return v;
  };

  const v_tren = elevation(false, true);
  const v_mui = elevation(TIP, false);

  // ------------------------------------------------------------------ HƯỚNG NHÌN E
  const vE = bv.view(sS);
  vE.circle([0, 0], R);
  vE.circle([0, 0], Ri);
  for (const q of ring_points(Rp, N1)) {
    vE.circle(q, 0.91 * D_PC, L_CHINH);
    vE.circle(q, D_PC / 2 + 0.7, L_CHINH);
  }
  vE.center_mark([0, 0], R);
  vE.dim([0, -Dei / 2], [0, Dei / 2], { offset: D0 });
  vE.dim([0, -Rp], [0, Rp], { offset: D0 - 5 });
  vE.dim([0, -R], [0, R], { offset: D0 - 10 });
  vE.section_pair([0, R + SM], [0, -R - SM], "2", [1, 0]);
  const hp = ring_points(Rp, N1)[Math.floor(N1 * 0.62)];
  vE.leader([hp, [0.69 * R, -R - 3 * sS], [0.69 * R + 13 * sS, -R - 3 * sS]], [`N1 = ${N1} LỖ / HOLES`]);

  // MẶT CẮT 2-2
  const v22 = bv.view(sS);
  const XL = HC + 3.75 * sS;
  v22.polyline([[0, -R], [XL, -R]]);
  v22.polyline([[0, R], [XL, R]]);
  v22.line([0, -R], [0, R]);
  v22.rect(0, Ri, TF, R - Ri);
  v22.hatch([[[0, Ri], [TF, Ri], [TF, R], [0, R]]], "ANSI31");
  v22.line([0, R - TC], [HC, R - TC]);
  v22.line([TF, Ri], [XL, Ri]);
  v22.hatch([[[TF, Ri], [XL, Ri], [XL, R - TC], [TF, R - TC]]], "AR-CONC");
  v22.line([TF, Y_PC], [XL, Y_PC], L_THEP);
  if (HAS_GC) v22.line([TF, Y_GC], [XL, Y_GC], L_THEP);
  for (const xe of [TF, HC]) v22.line([xe, -R], [xe, 0], L_PHU);
  v22.break_line([XL, -R - sS], [XL, R + sS], { amp: 1.0, waves: 2 });
  v22.centerline([0, 0], [XL, 0]);
  v22.dim([0, 0], [0, Rp], { offset: -5 });
  v22.dim([0, 0], [0, R], { offset: -10 });
  v22.dim([XL, Ri], [XL, R], { offset: 6 });
  v22.leader([[HC * 0.8, R - TC / 2], [HC * 0.8 + 3 * sS, R + 5.5 * sS], [HC * 0.8 + 11.5 * sS, R + 5.5 * sS]],
    [`tc=${TC_TXT}`]);

  let vF = null, v33 = null;
  if (TIP) {
    // HƯỚNG NHÌN F
    vF = bv.view(sS);
    vF.circle([0, 0], R);
    vF.circle([0, 0], Ri, L_KHUAT);
    const RF = R - H;
    for (const ang of [30, 90, 150]) {
      const c = Math.cos(rad(ang)), s = Math.sin(rad(ang));
      const n = [-s * TG / 2, c * TG / 2];
      for (const sg of [1, -1]) vF.line([-RF * c + sg * n[0], -RF * s + sg * n[1]], [RF * c + sg * n[0], RF * s + sg * n[1]]);
      let k = 1.5 * sS;
      while (k < RF) {
        for (const sd of [1, -1]) {
          for (const sg of [1, -1]) {
            const bx = sd * k * c + sg * n[0], by = sd * k * s + sg * n[1];
            vF.line([bx, by], [bx + sg * n[0] * 1.6, by + sg * n[1] * 1.6], L_PHU);
          }
        }
        k += 1.125 * sS;
      }
    }
    vF.dim([0, -RF], [0, RF], { offset: D0, text: "Do-2h=<>" });
    vF.dim([0, -R], [0, R], { offset: D0 - 5 });
    vF.section_pair([0, R + SM], [0, -R - SM], "3", [1, 0]);
    const pw = [RF * 0.75 * Math.cos(rad(30)), RF * 0.75 * Math.sin(rad(30)) + TG / 2];
    const yw = R + (Do / sS <= 28 ? 2.25 : 0.9) * sS;
    vF.leader([pw, [0.87 * R, yw], [0.87 * R + 10.5 * sS, yw]], ["HÀN GÓC / FILLET WELD", `hw2=${num(HW2)}`]);
    const pf = [RF * 0.6 * Math.cos(rad(-30)), RF * 0.6 * Math.sin(rad(-30))];
    vF.leader([pf, [R + 1.25 * sS, -R - 0.25 * sS], [R + 8.75 * sS, -R - 0.25 * sS]],
      [`6 CÁNH @60°, Tg=${num(TG)}`, "6 FINS @60°"]);

    // MẶT CẮT 3-3
    v33 = bv.view(sS);
    const XL3 = -10 * sS;
    v33.line([XL3, R], [0, R]);
    v33.line([XL3, -R], [0, -R]);
    v33.line([0, -R], [0, R]);
    v33.rect(-TF, Ri, TF, R - Ri);
    v33.hatch([[[-TF, Ri], [0, Ri], [0, R], [-TF, R]]], "ANSI31");
    v33.line([XL3, Ri], [-TF, Ri]);
    v33.hatch([[[XL3, Ri], [-TF, Ri], [-TF, R], [XL3, R]]], "AR-CONC");
    v33.line([XL3, Y_PC], [-TF, Y_PC], L_THEP);
    if (HAS_GC) v33.line([XL3, Y_GC], [-TF, Y_GC], L_THEP);
    v33.line([-TF, -R], [-TF, 0], L_PHU);
    v33.rect(0, -RF, TM, 2 * RF);
    v33.hatch([[[0, -RF], [TM, -RF], [TM, RF], [0, RF]]], "ANSI31");
    v33.polyline([[TM, RF], [H_MUI, 0], [TM, -RF]]);
    v33.break_line([XL3, -R - sS], [XL3, R + sS], { amp: 1.0, waves: 2 });
    v33.centerline([XL3, 0], [H_MUI, 0]);
    v33.dim([XL3, -R], [XL3, R], { offset: -5 });
    v33.dim([0, R], [H_MUI, R], { offset: 4, text: "Do/5=<>" });
    v33.leader([[TM / 2, -RF + sS], [3.5 * sS, -R - 2.75 * sS], [10 * sS, -R - 2.75 * sS]], [`Tm=${num(TM)}`]);
    v33.leader([[TM + 0.3 * (H_MUI - TM), RF * 0.6], [10 * sS, 0.76 * R], [22.5 * sS, 0.76 * R]],
      [`CÁNH / FIN Tg=${num(TG)}`]);
    v33.leader([[TM, -RF * 0.4], [10 * sS, -0.76 * R], [27.5 * sS, -0.76 * R]],
      ["HÀN GÓC / FILLET WELD", `hw2=${num(HW2)}`]);
  }

  // MẶT CẮT 1-1 và 4-4
  const R_GC = Rp - D_PC / 2 - D_GC / 2 - 4;

  const section_ring = (v, withGc) => {
    v.circle([0, 0], R);
    v.circle([0, 0], Ri);
    for (const q of ring_points(Rp, N1)) v.rebar(q, D_PC);
    v.circle([0, 0], Rp + D_PC / 2 + FS / 2, L_THEP);
    if (withGc) for (const q of ring_points(R_GC, N2, 90 + 180 / N2)) v.rebar(q, D_GC);
    v.center_mark([0, 0], R);
    v.dim([0, -Ri], [0, Ri], { offset: D0 });
    v.dim([0, -Rp], [0, Rp], { offset: D0 - 5 });
    v.dim([0, -R], [0, R], { offset: D0 - 10 });
    const q = ring_points(Rp, N1)[N1 - Math.max(1, pyRound((N1 * 5) / 44))];
    const yl = R + 4 * sS;
    v.leader([q, [q[0] + 4 * sS, yl], [q[0] + 22.5 * sS, yl]], [`N1 = ${N1}Ø${num(D_PC)}`]);
    if (withGc) {
      const g = ring_points(R_GC, N2, 90 + 180 / N2)[1];
      v.leader([g, [-3.75 * sS, yl], [-22.5 * sS, yl]], [`N2 = ${N2}Ø${num(D_GC)}, L=${num(L2)}`]);
    }
  };

  const v11 = bv.view(sS);
  section_ring(v11, false);
  const v44 = bv.view(sS);
  section_ring(v44, HAS_GC);

  // ------------------------------------------------------------------ HÀN NỐI VÀ BẢN TÁP
  const DA = deg(BT[1] / (R + BT[0] / 2)) / 2;
  const vHN = bv.view(sH);
  const YH = Math.max(HC + 5 * sH, 20 * sH);
  const HEP = Ri / sH < 16;   // lòng cọc hẹp: ghi chú đặt ra ngoài bên trái
  vHN.line([-R, -YH], [-R, YH]);
  vHN.line([R, -YH], [R, YH]);
  vHN.line([-Ri, -YH], [-Ri, YH]);
  vHN.centerline([0, -YH], [0, YH], { extend: 1.5 });
  for (const sg of [1, -1]) {
    const plate = [[-R + H, 0], [-Ri, 0], [-Ri, sg * TF], [-R, sg * TF], [-R, sg * W]];
    vHN.polyline(plate, { closed: true });
    vHN.hatch([plate], "ANSI31");
    vHN.line([-R + TC, sg * TF], [-R + TC, sg * HC]);
    vHN.line([-R, sg * HC], [-R + TC, sg * HC]);
    const conc = [[-R + TC, sg * TF], [-Ri, sg * TF], [-Ri, sg * YH], [-R, sg * YH], [-R, sg * HC], [-R + TC, sg * HC]];
    vHN.hatch([conc], "AR-CONC");
    const bars = [[-Rp, D_PC], ...(HAS_GC ? [[-R_GC, D_GC]] : [])];
    for (const [xc, d] of bars) {
      vHN.line([xc - d / 2, sg * TF], [xc - d / 2, sg * YH], L_THEP);
      vHN.line([xc + d / 2, sg * TF], [xc + d / 2, sg * YH], L_THEP);
    }
    const xs = -(Rp + D_PC / 2 + FS / 2);
    const ys = [];
    for (let k = 0; k < N_SYM; k++) ys.push(TF + 30 + k * 50);
    for (let k = 0; k < 2; k++) ys.push(YH - 3 * sH - k * 50);
    for (const y of ys) for (const dy of [0, 15]) if (y + dy < YH - sH) vHN.rebar([xs, sg * (y + dy)], FS);
    vHN.line([0, sg * HC], [R, sg * HC], L_PHU);
    vHN.break_line([-R - 2 * sH, sg * YH], [R + 2 * sH, sg * YH], { amp: 1.0, waves: 3 });
  }
  for (const x0 of [-R - BT[0], R]) {
    const pc = [[x0, -BT[2] / 2], [x0 + BT[0], -BT[2] / 2], [x0 + BT[0], BT[2] / 2], [x0, BT[2] / 2]];
    vHN.polyline(pc, { closed: true });
    vHN.hatch([pc], "ANSI31", { scale: 0.1 * sH });
  }
  const bw = R * Math.sin(rad(DA));
  const pfl = [[0, -BT[2] / 2], [bw, -BT[2] / 2], [bw, BT[2] / 2], [0, BT[2] / 2]];
  vHN.polyline(pfl);
  vHN.hatch([pfl], "ANSI31");
  const HF = sH;
  const weld = (pts) => {
    vHN.polyline(pts, { closed: true, layer: L_PHU });
    vHN.hatch([pts], "ANSI37", { scale: 0.06 * vHN.scale });
  };
  const yb = BT[2] / 2;
  weld([[0, yb], [bw + HF, yb], [bw + HF, yb + HF], [0, yb + HF]]);
  weld([[0, -yb], [bw + HF, -yb], [bw + HF, -yb - HF], [0, -yb - HF]]);
  weld([[bw, -yb], [bw + HF, -yb], [bw + HF, yb], [bw, yb]]);
  for (const sx of [-1, 1]) {
    for (const sg of [1, -1]) weld([[sx * R, sg * yb], [sx * (R + BT[0]), sg * yb], [sx * R, sg * (yb + BT[0] + 8)]]);
  }
  weld([[-R, W], [-R + H, 0], [-R, -W]]);
  weld([[bw + HF, -W], [R, -W], [R, W], [bw + HF, W]]);
  const ylw = -(yb + 6.75 * sH);
  vHN.leader([[bw + HF / 2, -2 * sH], [bw + HF / 2 + 0.5 * sH, ylw], [bw + HF / 2 + 0.55 * sH, ylw]],
    ["HÀN GÓC", "FILLET WELD"]);
  for (const sg of [1, -1]) {
    vHN.line([0, sg * W], [bw, sg * W], L_KHUAT);
    vHN.line([bw, sg * W], [R, sg * W]);
  }
  const [xt, al] = HEP ? [R + BT[0] + 2 * sH, "ML"] : [-Ri / 2, "MC"];
  vHN.text("ĐOẠN TRÊN", [xt, YH - 3.25 * sH], H_NHO, S_ITAL, al);
  vHN.text("UPPER SEG.", [xt, YH - 5.25 * sH], H_NHO, S_ITAL, al);
  vHN.text("ĐOẠN DƯỚI", [xt, -YH + 5.25 * sH], H_NHO, S_ITAL, al);
  vHN.text("LOWER SEG.", [xt, -YH + 3.25 * sH], H_NHO, S_ITAL, al);
  const t_bw = ["HÀN ĐỐI ĐẦU", "BUTT WELD", `h=2w+2=${num(2 * W + 2)}`];
  if (HEP) vHN.leader([[-R + H / 2, W / 2], [-R - BT[0] - 2 * sH, yb + 5 * sH], [-R - 20 * sH, yb + 5 * sH]], t_bw);
  else vHN.leader([[-R + H / 2, 0], [-Ri + 2 * sH, 3 * sH], [-2 * sH, 3 * sH]], t_bw);
  vHN.dim([R + BT[0], -BT[2] / 2], [R + BT[0], BT[2] / 2], { offset: 4 });
  const ylb = -(yb + 5.75 * sH);
  const t_bt = ["BẢN TÁP", "SPLICE PLATE", `4-${num(BT[0])}x${num(BT[1])}x${num(BT[2])}`];
  if (HEP) vHN.leader([[-R - BT[0] / 2, -3.5 * sH], [-R - BT[0] - 2 * sH, ylb], [-R - 20 * sH, ylb]], t_bt);
  else vHN.leader([[-R - BT[0] / 2, -3.5 * sH], [-Ri + 2.5 * sH, ylb], [-Ri + 2.55 * sH, ylb]], t_bt);

  // BỐ TRÍ BẢN TÁP
  const vBT = bv.view(sS);
  vBT.circle([0, 0], R);
  vBT.circle([0, 0], Ri);
  for (const q of ring_points(Rp, N1)) vBT.circle(q, 0.91 * D_PC, L_THEP);
  for (const ac of [0, 90, 180, 270]) {
    const pts = [...arc_pts(R + BT[0], ac - DA, ac + DA), ...arc_pts(R, ac - DA, ac + DA).reverse()];
    vBT.polyline(pts, { closed: true });
    vBT.hatch([pts], "SOLID", { layer: L_CHINH });
  }
  vBT.center_mark([0, 0], R + BT[0]);
  vBT.dim([0, -R], [0, R], { offset: -((R + BT[0]) / sS + 4) });
  const pa = [Math.cos(rad(90 - DA / 2)) * (R + 6), Math.sin(rad(90 - DA / 2)) * (R + 6)];
  vBT.leader([pa, [pa[0] + 5 * sS, R + 5 * sS], [pa[0] + 22.5 * sS, R + 5 * sS]],
    ["BẢN TÁP / SPLICE PLATE", `Hh=${num(BT[0])}, L=${num(BT[1])}`]);

  // ------------------------------------------------------------------ CHI TIẾT A (1:2)
  const vA = bv.view(2);
  const YB = -Math.max(36, H + 18), XR = TF + 30;
  for (const pl of flange_pieces(YB)) {
    vA.polyline(pl, { closed: true });
    vA.hatch([pl], "ANSI31");
  }
  const sk = [[XS, 0], [XR, 0], [XR, -TC], [XS, -TC]];
  vA.polyline(sk, { closed: true });
  vA.hatch([sk], "ANSI31", { scale: 0.25 });
  weld_hatch(vA, FW1);
  vA.line([TF, YB], [XR, YB]);
  vA.hatch([[[TF, YB], [XR, YB], [XR, -TC], [TF + HW1, -TC], [TF, -TC - HW1]]], "AR-CONC");
  vA.break_line([-3, YB], [XR + 3, YB], { amp: 0.8, waves: 2 });
  vA.break_line([XR, YB], [XR, 3], { amp: 0.8, waves: 2 });
  vA.dim([0, -H], [0, 0], { offset: -5, text: "h=<>" });
  vA.dim([1, 0], [1 + W, 0], { offset: 6, text: "w=<>" });
  vA.dim([0, -H], [1, -H], { offset: H / vA.scale + 2.5, text: "1", text_at: [-4, 5 + 3.4] });
  vA.dim([0, YB], [TF, YB], { offset: -5, text: "Tf=<>" });
  const yA = (YB - H) / 2 - 1;
  vA.leader([[XR - 15, -TC / 2], [XR + 6, 16], [XR + 40, 16]], [`MĂNG XÔNG tc=${TC_TXT}`, "SKIRT"]);
  vA.leader([[TF + 1.2, -TC - 1.2], [XR + 6, -6], [XR + 40, -6]], [`HÀN GÓC hw1=${num(HW1)}`, "FILLET WELD"]);
  vA.leader([[TF / 2 + 2, yA], [XR + 6, YB + 10], [XR + 40, YB + 10]], [`MẶT BÍCH Tf=${num(TF)}`, "END PLATE"]);

  // ------------------------------------------------------------------ CHI TIẾT 1
  const v1 = bv.view(s1);
  const k1 = s1 / 5;
  const XR1 = XS + HC + 15;
  const yp = -(R - Rp);
  const CB_R = Math.max(D_PC * 0.95, D_PC / 2 + 3);
  const CB_D = Math.min(10, TF * 0.4);
  const dh = D_PC / 2 + 0.5;
  const up = [[0, yp + CB_R], [0, -H], [1, -H], [1 + W, 0], [XS, 0], [XS, -TC], [TF, -TC],
    [TF, yp + dh], [CB_D, yp + dh], [CB_D, yp + CB_R]];
  const lo = [[0, -T], [TF, -T], [TF, yp - dh], [CB_D, yp - dh], [CB_D, yp - CB_R], [0, yp - CB_R]];
  for (const pl of [up, lo]) {
    v1.polyline(pl, { closed: true });
    v1.hatch([pl], "ANSI31");
  }
  v1.rect(1.5, yp - CB_R + 2, CB_D - 2.5, 2 * CB_R - 4, L_THEP);
  const skr = [[XS, 0], [XS + HC, 0], [XS + HC, -TC], [XS, -TC]];
  v1.polyline(skr, { closed: true });
  v1.hatch([skr], "ANSI31", { scale: 0.12 * s1 });
  weld_hatch(v1, FW1);
  v1.line([XS + HC, 0], [XR1, 0]);
  v1.line([TF, -T], [XR1, -T]);
  v1.line([CB_D - 1, yp + D_PC / 2], [XR1, yp + D_PC / 2], L_THEP);
  v1.line([CB_D - 1, yp - D_PC / 2], [XR1, yp - D_PC / 2], L_THEP);
  const yg = yp - D_PC / 2 - D_GC / 2 - 6;
  const ypt = yp + D_PC / 2, ypb = yp - D_PC / 2;
  const regs = [[[TF, -TC - HW1], [TF + HW1, -TC], [XS + HC, -TC], [XS + HC, 0], [XR1, 0], [XR1, ypt], [TF, ypt]]];
  const ygt = yg + D_GC / 2, ygb = yg - D_GC / 2;
  if (HAS_GC) {
    v1.line([TF, yg + D_GC / 2], [XR1, yg + D_GC / 2], L_THEP);
    v1.line([TF, yg - D_GC / 2], [XR1, yg - D_GC / 2], L_THEP);
    for (const sg of [1, -1]) {
      weld_hatch(v1, [[TF, yg + sg * D_GC / 2], [TF + 5, yg + sg * D_GC / 2], [TF, yg + sg * (D_GC / 2 + 5)]]);
    }
    regs.push([[TF, ypb], [XR1, ypb], [XR1, ygt], [TF, ygt]], [[TF, ygb], [XR1, ygb], [XR1, -T], [TF, -T]]);
  } else {
    regs.push([[TF, ypb], [XR1, ypb], [XR1, -T], [TF, -T]]);
  }
  for (const reg of regs) v1.hatch([reg], "AR-CONC");
  v1.hatch([[[CB_D - 1, ypt], [XR1, ypt], [XR1, ypb], [CB_D - 1, ypb]]], "SOLID");
  v1.hatch([[[1.5, yp - CB_R + 2], [CB_D - 1, yp - CB_R + 2], [CB_D - 1, yp + CB_R - 2], [1.5, yp + CB_R - 2]]], "SOLID");
  if (HAS_GC) v1.hatch([[[TF, ygt], [XR1, ygt], [XR1, ygb], [TF, ygb]]], "SOLID");
  for (let x = TF + 30; x < XR1 - 10; x += 50) v1.line([x, yp + D_PC / 2 + FS], [x + 12, -T + 15], L_THEP);
  v1.break_line([XR1, -T - 3 * k1 * 5], [XR1, 3 * k1 * 5], { amp: 1.0, waves: 2 });
  v1.detail_callout([TF / 2 + 2, -8], 5.2 * s1, "A");
  v1.dim([XS, 0], [XS + HC, 0], { offset: 7, text: "hc=<>" });
  v1.dim([0, -T], [0, 0], { offset: -6, text: "T=<>" });
  const yl1 = -T - 4.4 * s1;
  v1.leader([[0.76 * XR1, yp], [0.69 * XR1, yl1], [0.9 * XR1, yl1]], [`N1 Ø${num(D_PC)}`]);
  if (HAS_GC) v1.leader([[0.6 * XR1, yg], [0.51 * XR1, yl1], [0.18 * XR1, yl1]], [`N2 Ø${num(D_GC)}, L=${num(L2)}`]);
  v1.leader([[TF + 1.2, -TC - 1.2], [TF + 7 * s1, 3.2 * s1], [TF + 27 * s1, 3.2 * s1]],
    [`HÀN GÓC / FILLET WELD hw1=${num(HW1)}`]);

  // ------------------------------------------------------------------ CHI TIẾT ĐẦU ĐOẠN CỌC
  const vD = bv.view(sE);
  const XD = Math.max(56 * sE, (END_FULL ? 0 : Z_END) + 6 * sE);
  vD.line([0, R], [XD, R]);
  vD.line([0, -R], [XD, -R]);
  vD.line([0, -R], [0, R]);
  vD.break_line([XD, -R - sE], [XD, R + sE], { amp: 1.0, waves: 3 });
  vD.centerline([0, 0], [XD, 0]);
  vD.line([TF, Y_PC], [XD, Y_PC], L_THEP);
  if (HAS_GC) vD.line([TF, Y_GC], [Math.min(L2, XD), Y_GC], L_THEP);
  const ZD_ZONES = END_FULL ? [[0, XD + 40 * sE, P_END, END2]]
    : [[0, Z_END, P_END, END2], [Z_END, XD + 40 * sE, P_MID, DBL === "full"]];
  for (const x of spiral_symbolic(ZD_ZONES, TF + 15, XD - 0.8 * sE)) {
    vD.line([x, 0], [x, Y_PC], L_THEP);
  }
  for (const xe of [TF, HC]) vD.line([xe, -R], [xe, 0], L_PHU);
  vD.detail_callout([1.2 * sE, R - 0.8 * sE], 2.8 * sE, "1");
  vD.dim([0, 0], [0, Rp], { offset: -5, text: "Dp/2=<>" });
  vD.dim([0, -R], [0, R], { offset: -11 });
  if (END_FULL) vD.dim([0, -R], [XD, -R], { offset: -6, text: T_END });
  else {
    vD.dim([0, -R], [Z_END, -R], { offset: -6, text: T_END });
    vD.dim([Z_END, -R], [XD, -R], { offset: -6, text: DBL === "full" ? T_DBL : T_A80 });
  }
  const yD = R + 5.2 * sE;
  vD.leader([[XD - 18 * sE, Y_PC], [XD - 15 * sE, yD], [XD - 2 * sE, yD]], [`N1 Ø${num(D_PC)}`]);
  if (HAS_GC) {
    const xg = Math.min(14 * sE, 0.7 * L2);
    vD.leader([[xg, Y_GC], [xg + 3 * sE, yD], [xg + 21 * sE, yD]], [`N2 Ø${num(D_GC)}, L=${num(L2)}`]);
  }

  // ------------------------------------------------------------------ BỐ TRÍ
  const MARGIN = 1.0;
  const size = (v) => { const e = v.extents(); return [e.w / v.scale + 2 * MARGIN, e.h / v.scale + 2 * MARGIN]; };

  const place_row = (items, y_top, x0, x1) => {
    const ws = items.map(([v]) => size(v)[0]);
    const gap = (x1 - x0 - ws.reduce((a, b) => a + b, 0)) / (items.length + 1);
    let x = x0 + gap;
    items.forEach(([v, t, te], i) => {
      const w = ws[i], h = size(v)[1];
      bv.place(v, [x + w / 2, y_top - h / 2], t, te, { margin: MARGIN });
      x += w + gap;
    });
  };

  const row2 = [vE, v22, vF, v33, v11, v44].filter(Boolean);
  const Y_ROW3 = 58.5 + 7.8 + Math.max(...[vHN, vBT, vA, v1, vD].map((v) => size(v)[1]));
  const need = size(v_tren)[1] + size(v_mui)[1] + Math.max(...row2.map((v) => size(v)[1])) + 7.8;
  const GAP_ROW = 7.7;
  if (285.5 - Y_ROW3 - need - 2 * GAP_ROW < 0 && !force) throw new ThieuCho();
  let y = 285.5;
  for (const [v, t, te] of [[v_tren, "ĐOẠN TRÊN", "UPPER SEGMENT"], [v_mui, "ĐOẠN MŨI", "TIP SEGMENT"]]) {
    const [w, h] = size(v);
    bv.place(v, [23 + 1 + w / 2, y - h / 2], t, te, { margin: MARGIN });
    y -= h + GAP_ROW;
  }
  place_row([[vE, "HƯỚNG NHÌN E", "VIEW E"], [v22, "MẶT CẮT 2-2", "SECTION 2-2"],
    ...(TIP ? [[vF, "HƯỚNG NHÌN F", "VIEW F"], [v33, "MẶT CẮT 3-3", "SECTION 3-3"]] : []),
    [v11, "MẶT CẮT 1-1", "SECTION 1-1"], [v44, "MẶT CẮT 4-4", "SECTION 4-4"]], y, 22, 408);
  place_row([[vHN, "HÀN NỐI CỌC VÀ BẢN TÁP", "PILE SPLICE & SPLICE PLATES"],
    [vBT, "BỐ TRÍ BẢN TÁP", "SPLICE PLATE LAYOUT"],
    [vA, "CHI TIẾT A", "DETAIL A"], [v1, "CHI TIẾT 1", "DETAIL 1"],
    [vD, "CHI TIẾT ĐẦU ĐOẠN CỌC", "PILE END DETAIL"]], Y_ROW3, 22, 408);

  // ------------------------------------------------------------------ GHI CHÚ, BẢNG, KHUNG TÊN
  const l_max = p.L_MAX || ".........";
  const P1 = num(P_END), P2 = num(P_MID);
  const noteEnd = END_FULL ? [`9. (*) ĐAI a${P1} SUỐT CHIỀU DÀI ĐOẠN CỌC`, `   SPIRAL a${P1} OVER FULL SEGMENT LENGTH`]
    : ZE.kind === "do" ? [`9. (*) VÙNG ĐAI DÀY ${ZE.txt} = ${f0(ZE.mm)} TỪ MỖI ĐẦU ĐOẠN CỌC`,
      `   DENSE SPIRAL ZONE ${ZE.txt} = ${f0(ZE.mm)} FROM EACH PILE END`]
      : [`9. (*) VÙNG ĐAI DÀY DÀI ${ZE.txt} TỪ MỖI ĐẦU ĐOẠN CỌC`, `   DENSE SPIRAL ZONE ${ZE.txt} LONG FROM EACH PILE END`];
  const hz = ZD.kind === "do" ? `${num(ZD.k / 2)}Do` : ZD.kind === "mm" ? num(ZD.mm / 2) : `${num(+(ZD.frac / 2).toFixed(4))}L`;
  const noteDbl = DBL === "part" ? [`10. (**) ĐAI ĐÔI a${P2} TỪ L/5 - ${hz} ĐẾN L/5 + ${hz} TÍNH TỪ MỖI ĐẦU`,
    `   DOUBLE SPIRAL a${P2} AT L/5 ± ${hz} FROM EACH END`]
    : DBL === "full" ? [`10. (**) ĐAI ĐÔI a${P2} GIỮA HAI VÙNG ĐAI DÀY`, `   DOUBLE SPIRAL a${P2} BETWEEN DENSE ZONES`]
      : ["10. KHÔNG BỐ TRÍ ĐAI ĐÔI", "   NO DOUBLE SPIRAL ZONE"];
  const notes = [
    "1. BÊ TÔNG / CONCRETE:",
    `- CƯỜNG ĐỘ / STRENGTH: ${num(p.BE_TONG)} MPa`,
    "- MẪU / SPECIMEN: D150 x H300",
    "- XI MĂNG / CEMENT: PCB40 / PCB50 (TCVN 6260)",
    "  HOẶC / OR OPC40 / OPC50 (TCVN 2682)",
    "- BÊ TÔNG BỀN SULFAT, PHỤ GIA SILICAFUME 3% (TCVN 6067)",
    "  SULFATE RESISTANT CONCRETE, 3% SILICA FUME",
    "2. THÉP DỰ ỨNG LỰC / PC BAR:",
    "- TIÊU CHUẨN / STANDARD: TCVN 6284-3:1997 (JIS G3137:2020)",
    "  HOẶC TƯƠNG ĐƯƠNG / OR EQUIVALENT",
    "- GIỚI HẠN BỀN KÉO / TENSILE STRENGTH: 1420 MPa",
    "- GIỚI HẠN DẺO / YIELD STRENGTH: 1275 MPa",
    "3. THÉP THƯỜNG / REBAR: CB300-V (TCVN 1651-2)",
    "  HOẶC TƯƠNG ĐƯƠNG / OR EQUIVALENT",
    "4. THÉP ĐAI / SPIRAL: SWM-C (JIS G3532:2011)",
    "  HOẶC TƯƠNG ĐƯƠNG / OR EQUIVALENT",
    "5. THÉP TẤM / STEEL PLATE:",
    "- DÀY / THK. < 3 mm: HR235 - TCVN 6522:2018 / SPHC - JIS G3131",
    "- DÀY / THK. ≥ 3 mm: CT3 / SS400 - JIS G3101:2024",
    "  GB/T 3274 Q235 HOẶC TƯƠNG ĐƯƠNG / OR EQUIVALENT",
    "6. TIÊU CHUẨN NGHIỆM THU / ACCEPTANCE: TCVN 7888:2014",
    `7. CHIỀU DÀI ĐOẠN DÀI NHẤT / MAX. SEGMENT LENGTH: ${l_max} m`,
    "8. L: CHIỀU DÀI ĐOẠN CỌC / PILE SEGMENT LENGTH",
    ...noteEnd, ...noteDbl,
    "11. VỊ TRÍ VÙNG ĐAI TRÊN HÌNH CHIẾU CHỈ LÀ SƠ ĐỒ",
    "   SPIRAL ZONES ON ELEVATIONS ARE SCHEMATIC",
    "12. SỨC CHỊU TẢI (Mcr, Mu) THEO JIS A5373:2016",
    "   LOAD CAPACITY (Mcr, Mu) PER JIS A5373:2016",
    "13. SỐ TRONG NGOẶC ÁP DỤNG KHI HÀN NỐI CÓ BẢN TÁP",
    "   VALUES IN BRACKETS: SPLICE-PLATE JOINT",
    "14. BẢN VẼ CHỈ PHỤC VỤ VIỆC ĐẦU TƯ KHUÔN",
    "   FOR MOULD INVESTMENT ONLY",
    "15. KÍCH THƯỚC TÍNH BẰNG mm / ALL DIMENSIONS IN mm",
  ];
  if (!VENT_ON) {
    notes.push(`16. CỌC D${num(Do)} KHÔNG BỐ TRÍ LỖ THÔNG HƠI`);
    notes.push("   NO VENT HOLES");
  }
  bv.notes("GHI CHÚ VẬT LIỆU / MATERIAL NOTES", notes, { x: 307, y_top: 285.5, pitch: VENT_ON ? 2.65 : 2.55 });

  bv.table([
    { vn: "KÍCH THƯỚC", en: "DIMENSION", cols: [["Do", "(mm)", Do, 12], ["Dp", "(mm)", Dp, 12],
      ["Di", "(mm)", Di, 12], ["Dei", "(mm)", Dei, 12], ["Tbt", "(mm)", Tbt, 12]] },
    { vn: "LOẠI", en: "CLASS", value: LOAI, width: 14 },
    { vn: "THÉP DỰ ỨNG LỰC", en: "PC BAR", cols: [["ØPC", "(mm)", D_PC, 20], ["N1", "(thanh/nos)", N1, 20]] },
    { vn: "MOMENT UỐN TIÊU CHUẨN", en: "STANDARD BENDING MOMENT",
      cols: [["Mcr - gây nứt", "(kN.m)", MCR ?? "......", 21], ["Mu - phá hủy", "(kN.m)", MU ?? "......", 21]] },
    { vn: "THÉP GIA CƯỜNG GC", en: "REINFORCED BAR GC",
      cols: [["ØGC", "(mm)", HAS_GC ? D_GC : "-", 16], ["N2", "(thanh/nos)", HAS_GC ? N2 : "-", 16],
        ["L2", "(mm)", HAS_GC ? L2 : "-", 16]] },
    { vn: "THÉP ĐAI", en: "SPIRAL", cols: [["ØFs", "(mm)", FS, 23]] },
    { vn: "MẶT BÍCH", en: "END FLANGE", cols: [["Tf", "(mm)", TF, 14], ["T", "(mm)", T, 14]] },
    { vn: "MĂNG XÔNG", en: "COLLAR", cols: [["hc", "(mm)", HC, 14], ["tc", "(mm)", TC_TXT, 14]] },
    { vn: "CHI TIẾT A", en: "DETAIL A", cols: [["w", "(mm)", W, 13], ["h", "(mm)", H, 13], ["hw1", "(mm)", HW1, 13]] },
    TIP ? { vn: "MŨI CỌC 6 CÁNH", en: "6-FIN PILE TIP", cols: [["Tm", "(mm)", TM, 9.75], ["Tg", "(mm)", TG, 9.75],
      ["H", "(mm)", f0(H_MUI), 9.75], ["hw2", "(mm)", HW2, 9.75]] }
      : { vn: "MŨI CỌC", en: "PILE TIP", value: "BẰNG / FLAT", width: 39 },
    { vn: "TẢI THI CÔNG (T)", en: "INSTALL. LOAD (T)", value: p.TAI_TC || "......" },
  ]);

  const tb = {};
  for (const k of ["DON_VI_AP_DUNG", "DON_VI_AP_DUNG_EN", "TEN_DU_AN", "TEN_DU_AN_EN", "HANG_MUC",
    "HANG_MUC_EN", "TEN_BAN_VE", "TEN_BAN_VE_EN", "NGUOI_TK", "NGUOI_KT", "NGUOI_PD",
    "PHIEN_BAN", "SO_TO", "SO_HIEU_BV"]) tb[k] = p[k];
  if (p.NGAY_PH) tb.NGAY_PH = p.NGAY_PH;
  bv.title_block(tb);
  bv.finalize();

  return {
    bv, warnings: bv.check(), params: p, name: fileName(p.SO_HIEU_BV),
    scales: { hinh_chieu: sE, mat_cat: sS, han_noi: sH, chi_tiet_1: s1 },
  };
}
