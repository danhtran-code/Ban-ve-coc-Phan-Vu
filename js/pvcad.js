// pvcad.js — mô hình bản vẽ A3 chuẩn Phan Vũ (chuyển từ pvcad.py).
// Model space vẽ 1:1 (mm). Mỗi hình (View) có gốc riêng trong model và một viewport khoá tỷ lệ
// trên Layout1. Cỡ chữ, mũi tên, khoảng cách ký hiệu tính theo mm GIẤY, thư viện nhân tỷ lệ.

export const L_CHINH = "01_NET_CHINH";
export const L_THEP = "02_NET_THEP";
export const L_PHU = "03_NET_PHU";
export const L_KHUAT = "04_NET_KHUAT";
export const L_HATCH = "05_HATCH";
export const L_TRUC = "06_TRUC_CAT";
export const L_DIM = "07_DIM";
export const L_TEXT = "08_TEXT";
export const L_VP = "10_VIEWPORT";

export const S_REG = "STANDARD_VN";
export const S_BOLD = "STANDARD_VN_BOLD";
export const S_ITAL = "STANDARD_VN_ITALIC";
export const H_NHO = 1.8;
export const H_VUA = 2.5;
export const H_LON = 3.5;

export const PAPER = [420, 297];
export const DRAW_AREA = [22, 38, 408, 286];

// thuộc tính khung tên: tag -> bề rộng ô (mm)
export const TB_TAGS = {
  DON_VI_AP_DUNG: 63, DON_VI_AP_DUNG_EN: 63, TEN_DU_AN: 63, TEN_DU_AN_EN: 63,
  HANG_MUC: 63, HANG_MUC_EN: 63, TEN_BAN_VE: 85, TEN_BAN_VE_EN: 85, NGAY_PH: 50,
  NGUOI_TK: 33, NGUOI_KT: 33, NGUOI_PD: 33, TY_LE: 24, PHIEN_BAN: 24, SO_TO: 24, SO_HIEU_BV: 48,
};

// kiểu kích thước DIM_1-n (giống DIM_1-10 của template), mm giấy
export const DIMSTYLE = { asz: 2.0, txt: 2.2, exo: 1.5, exe: 1.2, gap: 0.8 };

const ALIGN = {
  BL: [0, 1], BC: [1, 1], BR: [2, 1], ML: [0, 2], MC: [1, 2], MR: [2, 2],
  TL: [0, 3], TC: [1, 3], TR: [2, 3], L: [0, 0], C: [1, 0], R: [2, 0],
};

let FONTS = null; // {STANDARD_VN: FontMetrics, ...}
export function setFonts(f) { FONTS = f; }

export function textWidth(s, h, style = S_REG) {
  const f = FONTS && (FONTS[style] || FONTS[S_REG]);
  return f ? f.width(s, h) : 0.62 * h * String(s).length;
}

export function fmtScale(s) { return Number.isInteger(s) ? String(s) : String(s); }

const unit = (dx, dy) => { const n = Math.hypot(dx, dy); return [dx / n, dy / n]; };
const isCircleLoop = (lp) => Array.isArray(lp) && lp[0] === "circle";

// ---------------------------------------------------------------- hộp bao
export class BBox {
  constructor() { this.x0 = Infinity; this.y0 = Infinity; this.x1 = -Infinity; this.y1 = -Infinity; }
  add(x, y) {
    if (x < this.x0) this.x0 = x; if (x > this.x1) this.x1 = x;
    if (y < this.y0) this.y0 = y; if (y > this.y1) this.y1 = y;
  }
  get has() { return this.x1 >= this.x0; }
  get w() { return this.x1 - this.x0; }
  get h() { return this.y1 - this.y0; }
  get cx() { return (this.x0 + this.x1) / 2; }
  get cy() { return (this.y0 + this.y1) / 2; }
}

/** Hộp bao của chữ một dòng (TEXT/MTEXT): trả 4 góc. */
export function textCorners(s, p, h, style, ha, va, rot = 0, wf = 1) {
  const w = textWidth(s, h, style) * wf;
  const x0 = ha === 0 ? 0 : ha === 1 ? -w / 2 : -w;
  let y0, y1;
  if (va === 0) { y0 = -0.25 * h; y1 = h; }
  else if (va === 1) { y0 = 0; y1 = 1.25 * h; }
  else if (va === 2) { y0 = -0.75 * h; y1 = 0.5 * h; }
  else { y0 = -1.25 * h; y1 = 0; }
  const a = (rot * Math.PI) / 180, ca = Math.cos(a), sa = Math.sin(a);
  return [[x0, y0], [x0 + w, y0], [x0 + w, y1], [x0, y1]].map(([x, y]) => [p[0] + x * ca - y * sa, p[1] + x * sa + y * ca]);
}

function arcExtents(bb, c, r, a0, a1) {
  const pt = (a) => [c[0] + r * Math.cos((a * Math.PI) / 180), c[1] + r * Math.sin((a * Math.PI) / 180)];
  let e = a1; while (e <= a0) e += 360;
  bb.add(...pt(a0)); bb.add(...pt(e));
  for (let k = Math.ceil(a0 / 90) * 90; k < e; k += 90) bb.add(...pt(k));
}

export function entityExtents(e, bb) {
  switch (e.t) {
    case "line": bb.add(...e.a); bb.add(...e.b); break;
    case "pline": for (const p of e.pts) bb.add(p[0], p[1]); break;
    case "circle": bb.add(e.c[0] - e.r, e.c[1] - e.r); bb.add(e.c[0] + e.r, e.c[1] + e.r); break;
    case "arc": arcExtents(bb, e.c, e.r, e.a0, e.a1); break;
    case "solid": for (const p of e.pts) bb.add(...p); break;
    case "hatch":
      for (const lp of e.loops) {
        if (lp.circle) { const [c, r] = lp.circle; bb.add(c[0] - r, c[1] - r); bb.add(c[0] + r, c[1] + r); }
        else for (const p of lp.poly) bb.add(...p);
      }
      break;
    case "text": for (const q of textCorners(e.s, e.p, e.h, e.style, e.ha, e.va, e.rot, e.wf || 1)) bb.add(...q); break;
    case "mtext": for (const q of textCorners(e.s, e.p, e.h, e.style, 1, 2, e.rot)) bb.add(...q); break;
    case "dim": for (const q of e.parts) entityExtents(q, bb); for (const q of [e.def, e.p1, e.p2]) bb.add(...q); break;
  }
  return bb;
}

// =============================================================================
export class View {
  constructor(bv, scale, origin) {
    this.bv = bv; this.scale = scale; this.ox = origin[0]; this.oy = origin[1];
    this.ents = [];
    this.dimstyle = bv.ensureDimstyle(scale);
  }

  P(p) { return [this.ox + p[0], this.oy + p[1]]; }
  mm(v) { return v * this.scale; }
  _add(e) { this.ents.push(e); return e; }

  _arrow(tip, d, layer, length = 2.0, width = 1.2) {
    const L = this.mm(length), W = this.mm(width) / 2;
    const bx = tip[0] - d[0] * L, by = tip[1] - d[1] * L, nx = -d[1] * W, ny = d[0] * W;
    return this._add({ t: "solid", layer, pts: [tip, [bx + nx, by + ny], [bx - nx, by - ny], [bx - nx, by - ny]] });
  }

  // --- hình học cơ bản ---
  line(p1, p2, layer = L_CHINH) { return this._add({ t: "line", layer, a: this.P(p1), b: this.P(p2) }); }

  polyline(pts, { layer = L_CHINH, closed = false } = {}) {
    return this._add({ t: "pline", layer, closed, pts: pts.map((p) => this.P(p)) });
  }

  rect(x, y, w, h, layer = L_CHINH) {
    return this.polyline([[x, y], [x + w, y], [x + w, y + h], [x, y + h]], { layer, closed: true });
  }

  circle(c, r, layer = L_CHINH) { return this._add({ t: "circle", layer, c: this.P(c), r }); }
  arc(c, r, a0, a1, layer = L_CHINH) { return this._add({ t: "arc", layer, c: this.P(c), r, a0, a1 }); }

  centerline(p1, p2, { extend = 2.0 } = {}) {
    const d = unit(p2[0] - p1[0], p2[1] - p1[1]), e = this.mm(extend);
    return this.line([p1[0] - d[0] * e, p1[1] - d[1] * e], [p2[0] + d[0] * e, p2[1] + d[1] * e], L_TRUC);
  }

  /** Trục chữ thập: gạch ngắn qua tâm, khe 3.2 mm, rồi gạch dài vẽ từ đầu ngoài vào. */
  center_mark(c, r, { extend = 2.0 } = {}) {
    const g = this.mm(1.6), gap = this.mm(3.2), e = r + this.mm(extend);
    this.line([c[0] - g, c[1]], [c[0] + g, c[1]], L_TRUC);
    this.line([c[0], c[1] - g], [c[0], c[1] + g], L_TRUC);
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      if (e > g + gap) this.line([c[0] + dx * e, c[1] + dy * e], [c[0] + dx * (g + gap), c[1] + dy * (g + gap)], L_TRUC);
    }
  }

  /** loops: [ [[x,y],...] | ["circle", [cx,cy], r] ]; vòng đầu là biên ngoài. */
  hatch(loops, pattern = "ANSI31", { scale = null, layer = L_HATCH } = {}) {
    const pat = pattern.toUpperCase();
    if (pat !== "SOLID" && scale === null) scale = (pat.startsWith("AR-CONC") ? 0.03 : 0.25) * this.scale;
    return this._add({
      t: "hatch", layer, pattern: pat, scale: pat === "SOLID" ? 1 : scale,
      loops: loops.map((lp) => (isCircleLoop(lp) ? { circle: [this.P(lp[1]), lp[2]] } : { poly: lp.map((p) => this.P(p)) })),
    });
  }

  rebar(c, d, layer = L_THEP) {
    this.circle(c, d / 2, layer);
    return this.hatch([["circle", c, d / 2]], "SOLID", { layer });
  }

  // --- chữ ---
  text(s, p, h = H_NHO, style = S_REG, align = "BL", rot = 0, layer = L_TEXT) {
    const [ha, va] = ALIGN[align];
    return this._add({ t: "text", layer, s: String(s), p: this.P(p), h: this.mm(h), style, ha, va, rot, wf: 1 });
  }

  _textModel(s, P, h, style, align) {   // P: toạ độ model
    const [ha, va] = ALIGN[align];
    return this._add({ t: "text", layer: L_TEXT, s: String(s), p: P, h, style, ha, va, rot: 0, wf: 1 });
  }

  // --- kích thước ---
  dim(p1, p2, { offset = 8.0, angle = null, text = null, text_at = null } = {}) {
    const dx = p2[0] - p1[0], dy = p2[1] - p1[1];
    if (angle === null) angle = Math.abs(dx) >= Math.abs(dy) ? 0 : 90;
    let line;
    if (angle === 0) {
      const ref = offset >= 0 ? Math.max(p1[1], p2[1]) : Math.min(p1[1], p2[1]);
      line = ref + this.mm(offset);
    } else {
      const ref = offset >= 0 ? Math.max(p1[0], p2[0]) : Math.min(p1[0], p2[0]);
      line = ref + this.mm(offset);
    }
    return this._dim(this.P(p1), this.P(p2), angle, angle === 0 ? this.oy + line : this.ox + line,
      text === null ? "<>" : text, text_at ? this.P(text_at) : null);
  }

  dim_chain(pts, { offset = 8.0, angle = null, texts = null } = {}) {
    texts = texts || pts.slice(1).map(() => null);
    if (angle === null) {
      const dx = pts[pts.length - 1][0] - pts[0][0], dy = pts[pts.length - 1][1] - pts[0][1];
      angle = Math.abs(dx) >= Math.abs(dy) ? 0 : 90;
    }
    const k = angle === 0 ? 1 : 0;
    const vals = pts.map((p) => p[k]);
    const ref = offset >= 0 ? Math.max(...vals) : Math.min(...vals);
    const line = ref + this.mm(offset) + (angle === 0 ? this.oy : this.ox);
    const out = [];
    for (let i = 0; i < pts.length - 1; i++) {
      out.push(this._dim(this.P(pts[i]), this.P(pts[i + 1]), angle, line, texts[i] === null ? "<>" : texts[i], null));
    }
    return out;
  }

  /** Dựng hình học kích thước thẳng như ezdxf (DIM_1-n: mũi tên đặc 2, chữ 2.2 trên đường). */
  _dim(P1, P2, angle, lineAt, text, textAt) {
    const s = this.scale, st = DIMSTYLE;
    const asz = st.asz * s, exo = st.exo * s, exe = st.exe * s;
    const H = angle === 0;
    // trục đo u: x (ngang) hoặc y (dọc); toạ độ trên trục và vị trí đường kích thước
    const u = (p) => (H ? p[0] : p[1]);
    const v = (p) => (H ? p[1] : p[0]);
    const pt = (uu, vv) => (H ? [uu, vv] : [vv, uu]);
    const parts = [];
    for (const P of [P1, P2]) {
      const sg = lineAt >= v(P) ? 1 : -1;
      parts.push({ t: "line", layer: "0", a: pt(u(P), v(P) + sg * exo), b: pt(u(P), lineAt + sg * exe) });
    }
    const a = Math.min(u(P1), u(P2)), b = Math.max(u(P1), u(P2));
    const span = b - a;
    const arrow = (tipU, dir) => {     // dir: +1 mũi chĩa theo +u
      const tip = pt(tipU, lineAt), back = pt(tipU - dir * asz, lineAt);
      const w = asz / 6;
      const n = H ? [0, w] : [w, 0];
      parts.push({ t: "solid", layer: "0", pts: [tip, [back[0] + n[0], back[1] + n[1]], [back[0] - n[0], back[1] - n[1]], [back[0] - n[0], back[1] - n[1]]] });
    };
    if (span / s > 2 * st.asz + 0.5 + 1e-9) {
      arrow(a, -1); arrow(b, 1);
      parts.push({ t: "line", layer: "0", a: pt(a + asz, lineAt), b: pt(b - asz, lineAt) });
    } else {
      arrow(a, 1); arrow(b, -1);
      parts.push({ t: "line", layer: "0", a: pt(a - asz, lineAt), b: pt(a - 2 * asz, lineAt) });
      parts.push({ t: "line", layer: "0", a: pt(b + asz, lineAt), b: pt(b + 2 * asz, lineAt) });
      parts.push({ t: "line", layer: "0", a: pt(a, lineAt), b: pt(b, lineAt) });
    }
    const meas = String(Math.round(span));
    const shown = text.includes("<>") ? text.replace("<>", meas) : text;
    const th = st.txt * s;
    let tm;
    if (textAt) tm = textAt;
    else {
      const fits = text === "<>" || textWidth(shown, th) + 2 * asz <= span;
      const off = (fits ? st.gap + st.txt / 2 : 3.1) * s;
      tm = H ? [(a + b) / 2, lineAt + off] : [lineAt - off, (a + b) / 2];
    }
    parts.push({ t: "mtext", layer: L_DIM, s: shown, p: tm, h: th, style: S_REG, rot: H ? 0 : 90 });
    return this._add({
      t: "dim", layer: L_DIM, style: this.dimstyle, def: pt(u(P1), lineAt), tm, p1: P1, p2: P2,
      angle, text, meas: span, parts, userText: !!textAt,
    });
  }

  // --- ký hiệu ---
  section_mark(p, label, look, stub = null) {
    const lk = unit(...look);
    if (stub === null) stub = Math.abs(lk[0]) > Math.abs(lk[1]) ? [0, p[1] < 0 ? -1 : 1] : [p[0] < 0 ? -1 : 1, 0];
    const st = unit(...stub);
    const P0 = this.P(p);
    const q = [P0[0] + st[0] * this.mm(4.0), P0[1] + st[1] * this.mm(4.0)];
    this._add({ t: "line", layer: L_CHINH, a: P0, b: q });
    const r = [q[0] + lk[0] * this.mm(2.5), q[1] + lk[1] * this.mm(2.5)];
    this._add({ t: "line", layer: L_CHINH, a: q, b: r });
    const tip = [r[0] + lk[0] * this.mm(2.0), r[1] + lk[1] * this.mm(2.0)];
    this._arrow(tip, lk, L_CHINH);
    const g = this.mm(0.8);
    const tp = [tip[0] + lk[0] * g, tip[1] + lk[1] * g];
    const al = lk[0] > 0.5 ? "ML" : lk[0] < -0.5 ? "MR" : lk[1] > 0 ? "BC" : "TC";
    this._textModel(label, tp, this.mm(H_LON), S_REG, al);
  }

  section_pair(p1, p2, label, look) {
    const d = unit(p2[0] - p1[0], p2[1] - p1[1]);
    this.section_mark(p1, label, look, [-d[0], -d[1]]);
    this.section_mark(p2, label, look, d);
  }

  view_arrow(tip, label, look) {
    const lk = unit(...look), T = this.P(tip);
    const tail = [T[0] - lk[0] * this.mm(6.0), T[1] - lk[1] * this.mm(6.0)];
    this._add({ t: "line", layer: L_CHINH, a: tail, b: [T[0] - lk[0] * this.mm(2.0), T[1] - lk[1] * this.mm(2.0)] });
    this._arrow(T, lk, L_CHINH);
    const mid = [(tail[0] + T[0]) / 2 - lk[0] * this.mm(1.0), (tail[1] + T[1]) / 2 - lk[1] * this.mm(1.0)];
    if (Math.abs(lk[0]) > 0.5) this._textModel(label, [mid[0], mid[1] + this.mm(1.0)], this.mm(H_LON), S_REG, "BC");
    else this._textModel(label, [mid[0] - this.mm(1.0), mid[1]], this.mm(H_LON), S_REG, "MR");
  }

  /** Ghi chú có mũi tên tại pts[0]; vai ngang cuối dài bằng bề rộng chữ + 1 mm. */
  leader(pts, rows, { h = H_NHO, style = S_REG } = {}) {
    rows = Array.isArray(rows) ? rows : [rows];
    const P = pts.map((p) => this.P(p));
    const wmax = Math.max(...rows.map((r) => textWidth(r, this.mm(h), style))) + this.mm(1.0);
    let a = P[P.length - 2];
    P[P.length - 1] = [a[0] + (P[P.length - 1][0] >= a[0] ? wmax : -wmax), a[1]];
    this._add({ t: "pline", layer: L_TEXT, closed: false, pts: P });
    this._arrow(P[0], unit(P[0][0] - P[1][0], P[0][1] - P[1][1]), L_TEXT, 1.5, 0.8);
    a = P[P.length - 2];
    const b = P[P.length - 1];
    const right = b[0] >= a[0];
    let x = right ? Math.min(a[0], b[0]) : Math.max(a[0], b[0]);
    x += right ? this.mm(0.5) : -this.mm(0.5);
    const y = b[1] + this.mm(0.6);
    [...rows].reverse().forEach((r, i) => {
      this._textModel(r, [x, y + i * this.mm(h * 1.5)], this.mm(h), style, right ? "BL" : "BR");
    });
  }

  break_line(p1, p2, { amp = 1.2, waves = 3 } = {}) {
    const dx = p2[0] - p1[0], dy = p2[1] - p1[1], L = Math.hypot(dx, dy);
    const n = [-dy / L, dx / L], A = this.mm(amp), N = 16 * waves, pts = [];
    for (let i = 0; i <= N; i++) {
      const t = i / N, s = A * Math.sin(2 * Math.PI * waves * t);
      pts.push([p1[0] + dx * t + n[0] * s, p1[1] + dy * t + n[1] * s]);
    }
    return this.polyline(pts, { layer: L_PHU });
  }

  detail_callout(c, r, label) {
    this.circle(c, r, L_PHU);
    const k = r / Math.SQRT2;
    this.text(label, [c[0] - k - this.mm(0.5), c[1] + k + this.mm(0.5)], H_LON, S_BOLD, "BR");
  }

  extents() {
    const bb = new BBox();
    for (const e of this.ents) entityExtents(e, bb);
    return bb;
  }
}

// =============================================================================
export class BanVe {
  /** sheet: dữ liệu assets/sheet.json (vị trí thuộc tính khung tên...). */
  constructor(sheet) {
    this.sheet = sheet;
    this.views = [];
    this.paper = [];        // chữ, nét trên Layout1
    this.viewports = [];    // {view, cx, cy, w, h, mc, viewH}
    this.placed = [];
    this.warnings = [];
    this.dimstyles = new Set();
    this.tb = {};           // tag -> {text, h, wf}
    for (const [tag, a] of Object.entries(sheet.attribs)) this.tb[tag] = { text: a.text, h: a.h, wf: 1, h0: a.h, style: a.style };
    this._tbSet = new Set();
  }

  ensureDimstyle(scale) {
    const name = `DIM_1-${fmtScale(scale)}`;
    this.dimstyles.add(name);
    return name;
  }

  view(scale, origin = null) {
    if (origin === null) origin = [0, -100000 * this.views.length];
    const v = new View(this, scale, origin);
    this.views.push(v);
    return v;
  }

  place(v, center, title, title_en = "", { size = null, margin = 3.0, show_scale = true } = {}) {
    const s = v.scale, ext = v.extents();
    if (!ext.has) throw new Error(`Hình '${title}' chưa có nét nào`);
    const mc = [ext.cx, ext.cy];
    if (size === null) size = [ext.w / s + 2 * margin, ext.h / s + 2 * margin];
    const [w, h] = size, [cx, cy] = center;
    this.viewports.push({ view: v, cx, cy, w, h, mc, viewH: h * s });
    const y0 = cy - h / 2;
    let bottom = y0;
    if (title) {
      const top = y0 - 1.5;
      this._ptext(title, [cx, top], H_VUA, S_BOLD, "TC");
      const wt = textWidth(title, H_VUA, S_BOLD), uy = top - 3.1;
      this.paper.push({ t: "line", layer: L_TEXT, a: [cx - wt / 2 - 0.5, uy], b: [cx + wt / 2 + 0.5, uy] });
      let sub = title_en;
      if (show_scale) sub = title_en ? `${title_en}  –  TL/SCALE 1:${fmtScale(s)}` : `TL/SCALE 1:${fmtScale(s)}`;
      if (sub) this._ptext(sub, [cx, top - 3.9], H_NHO, S_ITAL, "TC");
      bottom = top - 3.9 - H_NHO - 0.5;
    }
    this.placed.push([title || "viewport", [cx - w / 2, bottom, cx + w / 2, cy + h / 2]]);
  }

  _ptext(s, p, h = H_NHO, style = S_REG, align = "BL", layer = L_TEXT) {
    const [ha, va] = ALIGN[align];
    const e = { t: "text", layer, s: String(s), p, h, style, ha, va, rot: 0, wf: 1 };
    this.paper.push(e);
    return e;
  }

  notes(title, items, { x = 307.0, y_top = 286.0, pitch = 2.9 } = {}) {
    this._ptext(title, [x, y_top], H_VUA, S_BOLD, "TL");
    const wt = textWidth(title, H_VUA, S_BOLD);
    this.paper.push({ t: "line", layer: L_TEXT, a: [x, y_top - 3.3], b: [x + wt, y_top - 3.3] });
    let y = y_top - 5.6, wmax = wt;
    for (const it of items) {
      const sub = it[0] === "-" || it[0] === " ";
      const xi = sub ? x + 2.5 : x;
      this._ptext(it, [xi, y], H_NHO, sub ? S_REG : S_BOLD, "TL");
      wmax = Math.max(wmax, xi - x + textWidth(it, H_NHO, sub ? S_REG : S_BOLD));
      y -= pitch;
    }
    const bottom = y + pitch - H_NHO;
    this.placed.push(["ghi chú", [x, bottom, x + wmax, y_top]]);
    return bottom;
  }

  /** groups: {vn, en, cols: [[ký hiệu, đơn vị, giá trị, rộng]]} | {vn, en, value, width} */
  table(groups, { x0 = 23.0, x1 = 407.0, y_top = 57.0, y_bot = 39.5 } = {}) {
    const y1 = y_top - 6.0, y2 = y_top - 12.0;
    const P = this.paper;
    P.push({ t: "pline", layer: L_CHINH, closed: true, pts: [[x0, y_top], [x1, y_top], [x1, y_bot], [x0, y_bot]] });
    P.push({ t: "line", layer: L_PHU, a: [x0, y2], b: [x1, y2] });
    let x = x0;
    const yv = (y2 + y_bot) / 2;
    groups.forEach((g, gi) => {
      const last = gi === groups.length - 1;
      let gw;
      if (g.cols) {
        let widths = g.cols.map((c) => c[3] || null);
        if (widths.includes(null)) {
          if (!last) throw new Error("Chỉ nhóm cuối được bỏ bề rộng cột");
          const known = widths.reduce((s, w) => s + (w || 0), 0);
          const free = (x1 - x - known) / widths.filter((w) => w === null).length;
          widths = widths.map((w) => w || free);
        }
        gw = widths.reduce((s, w) => s + w, 0);
        P.push({ t: "line", layer: L_PHU, a: [x, y1], b: [x + gw, y1] });
        this._ptext(g.vn, [x + gw / 2, y_top - 1.8], H_NHO, S_BOLD, "MC");
        if (g.en) this._ptext(g.en, [x + gw / 2, y_top - 4.4], H_NHO, S_ITAL, "MC");
        let cx = x;
        g.cols.forEach(([sym, un, val], i) => {
          const w = widths[i];
          this._ptext(sym, [cx + w / 2, y1 - 2.0], H_NHO, S_REG, "MC");
          if (un) this._ptext(un, [cx + w / 2, y1 - 4.3], H_NHO, S_REG, "MC");
          this._ptext(String(val), [cx + w / 2, yv], H_VUA, S_BOLD, "MC");
          cx += w;
          if (cx < x + gw - 1e-6) P.push({ t: "line", layer: L_PHU, a: [cx, y1], b: [cx, y_bot] });
        });
      } else {
        gw = g.width || x1 - x;
        const yt = (y_top + y2) / 2;
        this._ptext(g.vn, [x + gw / 2, yt + 1.3], H_NHO, S_BOLD, "MC");
        if (g.en) this._ptext(g.en, [x + gw / 2, yt - 1.3], H_NHO, S_ITAL, "MC");
        this._ptext(String(g.value ?? ""), [x + gw / 2, yv], H_VUA, S_BOLD, "MC");
      }
      x += gw;
      if (x < x1 - 1e-6) P.push({ t: "line", layer: L_PHU, a: [x, y_top], b: [x, y_bot] });
    });
    if (x > x1 + 0.01) this.warnings.push(`Bảng rộng ${(x - x0).toFixed(1)} mm, vượt quá ${(x1 - x0).toFixed(1)} mm`);
    this.placed.push(["bảng thông số", [x0, y_bot, x1, y_top]]);
  }

  /** Điền khung tên; chữ rộng quá ô: nén ngang tới 0.7, chưa đủ thì hạ cỡ 5 → 3.5 → 2.5 → 1.8. */
  title_block(attrs) {
    for (let [tag, val] of Object.entries(attrs)) {
      tag = tag.toUpperCase();
      if (!(tag in TB_TAGS)) throw new Error(`Không có thuộc tính khung tên '${tag}'`);
      const a = this.tb[tag];
      val = String(val);
      a.text = val;
      this._tbSet.add(tag);
      const cell = TB_TAGS[tag];
      const steps = [5.0, 3.5, 2.5, 1.8].filter((h) => h <= a.h0 + 1e-6);
      a.h = a.h0; a.wf = 1;
      let need = 0, done = false;
      for (const h of steps) {
        need = textWidth(val, h, a.style);
        a.h = h;
        if (need <= cell) { a.wf = 1; done = true; break; }
        if (cell / need >= 0.7) { a.wf = Math.round((cell / need) * 100) / 100; done = true; break; }
      }
      if (!done) {
        a.wf = Math.round(Math.max(0.6, cell / need) * 100) / 100;
        if (cell / need < 0.6) this.warnings.push(`Khung tên ${tag}: '${val}' quá dài — rút gọn chữ`);
      }
    }
  }

  finalize() {
    if (!this._tbSet.has("NGAY_PH")) {
      const d = new Date(), z = (n) => String(n).padStart(2, "0");
      this.title_block({ NGAY_PH: `${z(d.getDate())}/${z(d.getMonth() + 1)}/${d.getFullYear()}` });
    }
    if (!this._tbSet.has("TY_LE") && this.views.length) {
      const sc = [...new Set(this.views.map((v) => v.scale))];
      this.title_block({ TY_LE: sc.length === 1 ? `1:${fmtScale(sc[0])}` : "NHƯ HÌNH / AS SHOWN" });
    }
  }

  check() {
    const w = [...this.warnings];
    const [X0, Y0, X1, Y1] = DRAW_AREA;
    for (const [name, [a, b, c, d]] of this.placed) {
      if (a < X0 || b < Y0 || c > X1 || d > Y1) w.push(`'${name}' ra ngoài vùng vẽ (${a.toFixed(1)},${b.toFixed(1)})-(${c.toFixed(1)},${d.toFixed(1)})`);
    }
    for (let i = 0; i < this.placed.length; i++) {
      for (let j = i + 1; j < this.placed.length; j++) {
        const [n1, r1] = this.placed[i], [n2, r2] = this.placed[j];
        if (r1[0] < r2[2] - 0.2 && r2[0] < r1[2] - 0.2 && r1[1] < r2[3] - 0.2 && r2[1] < r1[3] - 0.2) w.push(`'${n1}' chồng lên '${n2}'`);
      }
    }
    return w;
  }
}
