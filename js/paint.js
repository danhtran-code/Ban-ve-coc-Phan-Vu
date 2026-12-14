// paint.js — vẽ tờ A3 (ảnh xem trước, PNG, PDF) từ mô hình BanVe, không cần đọc lại DXF.
// Bước 1 flatten(): quy mọi đối tượng (model qua viewport, Layout1, khung tên) về mm giấy,
// thành danh sách nét / vùng tô / chữ. Bước 2: paintCanvas() hoặc paintPdf().
// In theo bảng nét PhanVu.ctb: tất cả màu đen, riêng ACI 9 (layer 05_HATCH) xám 170.

const STYLE_KEY = { r: "STANDARD_VN", b: "STANDARD_VN_BOLD", i: "STANDARD_VN_ITALIC" };
const PAPER_H = 297;

/** Độ lệch đường chân chữ so với điểm chèn (theo chiều dọc chữ), như hộp bao ở pvcad.textCorners. */
function baselineOffset(va, h) {
  if (va === 1) return 0.25 * h;     // bottom
  if (va === 2) return -0.5 * h;     // middle
  if (va === 3) return -h;           // top
  return 0;                          // baseline
}

function circlePts(c, r, a0 = 0, a1 = 360, seg = 0.25) {
  let span = a1 - a0;
  while (span <= 0) span += 360;
  const n = Math.max(12, Math.min(720, Math.ceil(((2 * Math.PI * r * span) / 360) / seg)));
  const out = [];
  for (let i = 0; i <= n; i++) {
    const a = ((a0 + (span * i) / n) * Math.PI) / 180;
    out.push([c[0] + r * Math.cos(a), c[1] + r * Math.sin(a)]);
  }
  return out;
}

// ---------------------------------------------------------------- hatch theo mẫu
/** Cắt họ đường mẫu bởi các vòng biên (chẵn–lẻ). Mọi toạ độ là mm giấy. */
function patternSegments(loops, lines, base, k) {
  const edges = [];
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const lp of loops) {
    for (let i = 0; i < lp.length; i++) {
      const a = lp[i], b = lp[(i + 1) % lp.length];
      edges.push([a[0], a[1], b[0], b[1]]);
      x0 = Math.min(x0, a[0]); x1 = Math.max(x1, a[0]); y0 = Math.min(y0, a[1]); y1 = Math.max(y1, a[1]);
    }
  }
  const segs = [];
  const corners = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
  for (const L of lines) {
    const ang = (L.a * Math.PI) / 180, u = [Math.cos(ang), Math.sin(ang)], nv = [-u[1], u[0]];
    const B = [base[0] + L.b[0] * k, base[1] + L.b[1] * k];
    const O = [L.o[0] * k, L.o[1] * k];
    const step = O[0] * nv[0] + O[1] * nv[1];
    if (Math.abs(step) < 1e-6) continue;
    const dist = corners.map((c) => (c[0] - B[0]) * nv[0] + (c[1] - B[1]) * nv[1]);
    let n0 = Math.ceil(Math.min(...dist) / step), n1 = Math.floor(Math.max(...dist) / step);
    if (n0 > n1) [n0, n1] = [n1, n0];
    if (n1 - n0 > 20000) continue;
    const dash = L.d.map((d) => d * k);
    const period = dash.reduce((s, d) => s + Math.abs(d), 0);
    for (let n = n0; n <= n1; n++) {
      const P = [B[0] + n * O[0], B[1] + n * O[1]];
      // giao điểm với biên: tham số t dọc u
      const ts = [];
      for (const [ax, ay, bx, by] of edges) {
        const ex = bx - ax, ey = by - ay;
        const den = u[0] * ey - u[1] * ex;
        if (Math.abs(den) < 1e-12) continue;
        const wx = ax - P[0], wy = ay - P[1];
        const s = (wx * u[1] - wy * u[0]) / den;      // vị trí trên cạnh
        if (s < 0 || s >= 1) continue;
        ts.push((wx * ey - wy * ex) / den);
      }
      if (ts.length < 2) continue;
      ts.sort((a, b) => a - b);
      for (let i = 0; i + 1 < ts.length; i += 2) {
        const ta = ts[i], tb = ts[i + 1];
        if (!dash.length || period < 1e-9) { segs.push([P[0] + u[0] * ta, P[1] + u[1] * ta, P[0] + u[0] * tb, P[1] + u[1] * tb]); continue; }
        let t = Math.floor(ta / period) * period;
        while (t < tb) {
          for (const d of dash) {
            const len = Math.abs(d);
            if (d === 0) {
              if (t >= ta && t <= tb) segs.push([P[0] + u[0] * t, P[1] + u[1] * t, P[0] + u[0] * (t + 0.12), P[1] + u[1] * (t + 0.12)]);
            } else if (d > 0) {
              const a = Math.max(t, ta), b = Math.min(t + len, tb);
              if (b > a) segs.push([P[0] + u[0] * a, P[1] + u[1] * a, P[0] + u[0] * b, P[1] + u[1] * b]);
            }
            t += len;
            if (t >= tb) break;
          }
        }
      }
    }
  }
  return segs;
}

// ---------------------------------------------------------------- flatten
/** Trả {items: [...]} với item: {k:'S', pts, closed, w, g, dash} | {k:'H', segs, w, g} | {k:'F', loops, g} | {k:'T', ...} */
export function flatten(bv, sheet) {
  const items = [];
  const layerOf = (name) => sheet.layers[name] || sheet.layers["0"];
  const gray = (layer) => (layerOf(layer).color === 9 ? 170 : 0);
  const dashOf = (layer) => {
    const lt = layerOf(layer).lt;
    const pat = sheet.ltypes[lt];
    if (!pat) return null;
    const d = pat.filter((x, i) => !(i === pat.length - 1 && x === 0));
    return d.length % 2 ? [...d, d[d.length - 1]] : d;
  };

  const emit = (e, T, s, inherit) => {
    const layer = e.layer === "0" && inherit ? inherit : e.layer;
    const L = layerOf(layer);
    const w = L.lw, g = gray(layer), dash = dashOf(layer);
    switch (e.t) {
      case "line": items.push({ k: "S", pts: [T(e.a), T(e.b)], closed: false, w, g, dash }); break;
      case "pline": items.push({ k: "S", pts: e.pts.map(T), closed: e.closed, w, g, dash }); break;
      case "circle": items.push({ k: "S", pts: circlePts(e.c, e.r, 0, 360, 0.25 * s).map(T), closed: true, w, g, dash }); break;
      case "arc": items.push({ k: "S", pts: circlePts(e.c, e.r, e.a0, e.a1, 0.25 * s).map(T), closed: false, w, g, dash }); break;
      case "solid": {
        const p = e.pts.map(T);
        items.push({ k: "F", loops: [[p[0], p[1], p[3], p[2]]], g });
        break;
      }
      case "hatch": {
        const loops = e.loops.map((lp) => (lp.circle ? circlePts(lp.circle[0], lp.circle[1], 0, 360, 0.2 * s).slice(0, -1) : lp.poly).map(T));
        if (e.pattern === "SOLID") items.push({ k: "F", loops, g });
        else {
          const lines = sheet.patterns[e.pattern] || [];
          items.push({ k: "H", segs: patternSegments(loops, lines, T([0, 0]), e.scale / s), w, g });
        }
        break;
      }
      case "text":
        items.push({ k: "T", s: e.s, p: T(e.p), h: e.h / s, style: e.style, ha: e.ha, va: e.va, rot: e.rot || 0, wf: e.wf || 1, g });
        break;
      case "mtext":
        items.push({ k: "T", s: e.s, p: T(e.p), h: e.h / s, style: e.style, ha: 1, va: 2, rot: e.rot || 0, wf: 1, g });
        break;
      case "dim":
        for (const q of e.parts) emit(q, T, s, e.layer);
        break;
    }
  };

  // khung, khung tên, logo vẽ sẵn
  for (const b of sheet.base) {
    if (b.t === "L") items.push({ k: "S", pts: [[b.p[0], b.p[1]], [b.p[2], b.p[3]]], closed: false, w: b.w, g: 0, dash: null });
    else if (b.t === "P") items.push({ k: "S", pts: b.pts, closed: !!b.c, w: b.w, g: 0, dash: null });
    else if (b.t === "F") items.push({ k: "F", loops: b.loops, g: 0 });
    else if (b.t === "T") items.push({ k: "T", s: b.s, p: [b.x, b.y], h: b.h, style: STYLE_KEY[b.st], ha: b.ha, va: b.va, rot: b.rot || 0, wf: b.wf || 1, g: 0 });
  }
  for (const [tag, a] of Object.entries(sheet.attribs)) {
    const t = bv.tb[tag];
    if (!t || !t.text) continue;
    items.push({ k: "T", s: t.text, p: [a.x, a.y], h: t.h, style: a.style, ha: a.ha, va: a.va, rot: 0, wf: t.wf || 1, g: 0 });
  }
  // hình trong viewport
  for (const vp of bv.viewports) {
    const s = vp.view.scale, [mx, my] = vp.mc;
    const T = (p) => [vp.cx + (p[0] - mx) / s, vp.cy + (p[1] - my) / s];
    for (const e of vp.view.ents) emit(e, T, s, null);
  }
  // chữ, nét trên Layout1
  const I = (p) => p;
  for (const e of bv.paper) emit(e, I, 1, null);
  return items;
}

/** Điểm đầu đường chân chữ (mm giấy) cho chữ một dòng. */
function textOrigin(it, fonts) {
  const f = fonts[it.style] || fonts.STANDARD_VN;
  const w = f.width(it.s, it.h) * it.wf;
  const lx = it.ha === 1 ? -w / 2 : it.ha === 2 ? -w : 0;
  const ly = baselineOffset(it.va, it.h);
  const a = (it.rot * Math.PI) / 180, c = Math.cos(a), sn = Math.sin(a);
  return [it.p[0] + lx * c - ly * sn, it.p[1] + lx * sn + ly * c];
}

// ---------------------------------------------------------------- Canvas
/**
 * Vẽ lên canvas 2D. k = px/mm. fonts: {style: FontMetrics}; families: {style: tên font CSS đã nạp}.
 */
export function paintCanvas(ctx, items, k, fonts, families) {
  const X = (p) => p[0] * k, Y = (p) => (PAPER_H - p[1]) * k;
  ctx.save();
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, 420 * k, PAPER_H * k);
  ctx.lineJoin = "round";
  const col = (g) => `rgb(${g},${g},${g})`;
  const minW = 0.6;   // px: nét mảnh vẫn thấy được
  for (const it of items) {
    if (it.k === "S") {
      ctx.beginPath();
      it.pts.forEach((p, i) => (i ? ctx.lineTo(X(p), Y(p)) : ctx.moveTo(X(p), Y(p))));
      if (it.closed) ctx.closePath();
      ctx.lineWidth = Math.max(minW, it.w * k);
      ctx.strokeStyle = col(it.g);
      ctx.lineCap = it.dash ? "butt" : "round";
      ctx.setLineDash(it.dash ? it.dash.map((d) => Math.max(d * k, 1)) : []);
      ctx.stroke();
    } else if (it.k === "H") {
      ctx.beginPath();
      for (const [ax, ay, bx, by] of it.segs) { ctx.moveTo(ax * k, (PAPER_H - ay) * k); ctx.lineTo(bx * k, (PAPER_H - by) * k); }
      ctx.lineWidth = Math.max(minW, it.w * k);
      ctx.strokeStyle = col(it.g);
      ctx.lineCap = "round";
      ctx.setLineDash([]);
      ctx.stroke();
    } else if (it.k === "F") {
      ctx.beginPath();
      for (const lp of it.loops) {
        lp.forEach((p, i) => (i ? ctx.lineTo(X(p), Y(p)) : ctx.moveTo(X(p), Y(p))));
        ctx.closePath();
      }
      ctx.fillStyle = col(it.g);
      ctx.fill("evenodd");
    } else if (it.k === "T") {
      const f = fonts[it.style] || fonts.STANDARD_VN;
      const o = textOrigin(it, fonts);
      ctx.save();
      ctx.translate(X(o), Y(o));
      if (it.rot) ctx.rotate((-it.rot * Math.PI) / 180);
      if (it.wf !== 1) ctx.scale(it.wf, 1);
      ctx.font = `${f.em(it.h) * k}px "${families[it.style] || families.STANDARD_VN}"`;
      ctx.textBaseline = "alphabetic";
      ctx.textAlign = "left";
      ctx.fillStyle = col(it.g);
      ctx.fillText(it.s, 0, 0);
      ctx.restore();
    }
  }
  ctx.restore();
}

// ---------------------------------------------------------------- PDF (jsPDF)
/** pdfFonts: {style: tên font đã addFont vào jsPDF}. */
export function paintPdf(doc, items, fonts, pdfFonts) {
  const Y = (y) => PAPER_H - y;
  let curW = -1, curG = -1, curDash = "x";
  const pen = (w, g, dash) => {
    if (w !== curW) { doc.setLineWidth(w); curW = w; }
    if (g !== curG) { doc.setDrawColor(g, g, g); doc.setFillColor(g, g, g); doc.setTextColor(g, g, g); curG = g; }
    const ds = dash ? dash.join(",") : "";
    if (ds !== curDash) { doc.setLineDashPattern(dash || [], 0); curDash = ds; }
  };
  doc.setLineCap("round");
  doc.setLineJoin("round");
  for (const it of items) {
    if (it.k === "S") {
      pen(Math.max(it.w, 0.05), it.g, it.dash);
      const p0 = it.pts[0];
      const d = [];
      for (let i = 1; i < it.pts.length; i++) d.push([it.pts[i][0] - it.pts[i - 1][0], -(it.pts[i][1] - it.pts[i - 1][1])]);
      doc.lines(d, p0[0], Y(p0[1]), [1, 1], "S", it.closed);
    } else if (it.k === "H") {
      pen(Math.max(it.w, 0.05), it.g, null);
      for (const [ax, ay, bx, by] of it.segs) doc.line(ax, Y(ay), bx, Y(by), "S");
    } else if (it.k === "F") {
      pen(curW < 0 ? 0.1 : curW, it.g, null);
      const ops = [];
      for (const lp of it.loops) {
        lp.forEach((p, i) => ops.push({ op: i ? "l" : "m", c: [p[0], Y(p[1])] }));
        ops.push({ op: "h", c: [] });
      }
      doc.path(ops);
      doc.fillEvenOdd();
    } else if (it.k === "T") {
      const f = fonts[it.style] || fonts.STANDARD_VN;
      const o = textOrigin(it, fonts);
      pen(curW < 0 ? 0.1 : curW, it.g, null);
      doc.setFont(pdfFonts[it.style] || pdfFonts.STANDARD_VN, "normal");
      doc.setFontSize((f.em(it.h) / 25.4) * 72);
      const opt = { baseline: "alphabetic", horizontalScale: it.wf };
      if (it.rot) opt.angle = it.rot;
      doc.text(it.s, o[0], Y(o[1]), opt);
    }
  }
}
