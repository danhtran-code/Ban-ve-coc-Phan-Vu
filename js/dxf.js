// dxf.js — ghi bản vẽ ra DXF R2010 bằng cách chèn đối tượng vào assets/template_base.dxf.
// Template đã có sẵn layer, kiểu chữ, kiểu kích thước DIM_1-n, khung tên, logo (tạo bởi
// python/tools/prep_web.py). Ở đây chỉ thêm: đối tượng model, viewport, chữ/nét trên Layout1,
// block hình kích thước *Dn, và điền thuộc tính khung tên.

const MODEL_BR = "17";   // BLOCK_RECORD *Model_Space
const PAPER_BR = "1B";   // BLOCK_RECORD *Paper_Space (Layout1)

const fmt = (x) => {
  if (typeof x !== "number") return String(x);
  if (Math.abs(x) < 1e-10) return "0.0";
  const s = (Math.round(x * 1e6) / 1e6).toString();
  return s.includes(".") || s.includes("e") ? s : s + ".0";
};

class Handles {
  constructor(seed) { this.n = seed; }
  next() { return (this.n++).toString(16).toUpperCase(); }
}

function parse(text) {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const tags = [];
  for (let i = 0; i + 1 < lines.length; i += 2) tags.push([parseInt(lines[i], 10), lines[i + 1]]);
  return tags;
}

function serialize(tags) {
  let out = "";
  for (const [c, v] of tags) out += `${String(c).padStart(3)}\n${v}\n`;
  return out;
}

/** Chỉ số tag (0, name) đầu tiên từ vị trí from. */
function findTag(tags, code, value, from = 0) {
  for (let i = from; i < tags.length; i++) if (tags[i][0] === code && tags[i][1] === value) return i;
  return -1;
}

/** Vị trí ENDSEC của section tên name. */
function sectionEnd(tags, name) {
  const s = findTag(tags, 2, name);
  if (s < 0) throw new Error(`Template thiếu section ${name}`);
  return findTag(tags, 0, "ENDSEC", s);
}

// ---------------------------------------------------------------- đối tượng
const xyz = (c, p) => [[c, fmt(p[0])], [c + 10, fmt(p[1])], [c + 20, "0.0"]];

function entityTags(e, h, owner, paper) {
  const head = (type) => {
    const t = [[0, type], [5, h.next()], [330, owner], [100, "AcDbEntity"]];
    if (paper) t.push([67, "1"]);
    t.push([8, e.layer || "0"]);
    return t;
  };
  switch (e.t) {
    case "line":
      return [...head("LINE"), [100, "AcDbLine"], ...xyz(10, e.a), ...xyz(11, e.b)];
    case "pline": {
      const t = [...head("LWPOLYLINE"), [100, "AcDbPolyline"], [90, String(e.pts.length)], [70, e.closed ? "1" : "0"]];
      for (const p of e.pts) t.push([10, fmt(p[0])], [20, fmt(p[1])]);
      return t;
    }
    case "circle":
      return [...head("CIRCLE"), [100, "AcDbCircle"], ...xyz(10, e.c), [40, fmt(e.r)]];
    case "arc":
      return [...head("ARC"), [100, "AcDbCircle"], ...xyz(10, e.c), [40, fmt(e.r)],
        [100, "AcDbArc"], [50, fmt(e.a0)], [51, fmt(e.a1)]];
    case "solid": {
      const t = [...head("SOLID"), [100, "AcDbTrace"]];
      e.pts.forEach((p, i) => t.push(...xyz(10 + i, p)));
      return t;
    }
    case "point":
      return [...head("POINT"), [100, "AcDbPoint"], ...xyz(10, e.p)];
    case "text": {
      const t = [...head("TEXT"), [100, "AcDbText"], ...xyz(10, e.p), [40, fmt(e.h)], [1, e.s]];
      if (e.rot) t.push([50, fmt(e.rot)]);
      t.push([7, e.style]);
      if (e.wf && Math.abs(e.wf - 1) > 1e-9) t.push([41, fmt(e.wf)]);
      const aligned = e.ha !== 0 || e.va !== 0;
      if (e.ha) t.push([72, String(e.ha)]);
      if (aligned) t.push(...xyz(11, e.p));
      t.push([100, "AcDbText"]);
      if (e.va) t.push([73, String(e.va)]);
      return t;
    }
    case "mtext": {
      const t = [...head("MTEXT"), [100, "AcDbMText"], ...xyz(10, e.p), [40, fmt(e.h)], [71, "5"], [1, e.s], [7, e.style]];
      if (e.rot) {
        const a = (e.rot * Math.PI) / 180;
        t.push([11, fmt(Math.cos(a))], [21, fmt(Math.sin(a))], [31, "0.0"]);
      }
      return t;
    }
    case "hatch":
      return hatchTags(e, head("HATCH"));
    default:
      throw new Error(`Không ghi được đối tượng ${e.t}`);
  }
}

function hatchTags(e, t, patterns) {
  const solid = e.pattern === "SOLID";
  t.push([100, "AcDbHatch"], [10, "0.0"], [20, "0.0"], [30, "0.0"], [210, "0.0"], [220, "0.0"], [230, "1.0"],
    [2, e.pattern], [70, solid ? "1" : "0"], [71, "0"], [91, String(e.loops.length)]);
  e.loops.forEach((lp, i) => {
    const ext = i === 0 ? 1 : 0;
    if (lp.circle) {
      const [c, r] = lp.circle;
      t.push([92, String(ext)], [93, "1"], [72, "2"], [10, fmt(c[0])], [20, fmt(c[1])], [40, fmt(r)],
        [50, "0.0"], [51, "360.0"], [73, "1"], [97, "0"]);
    } else {
      t.push([92, String(2 + ext)], [72, "0"], [73, "1"], [93, String(lp.poly.length)]);
      for (const p of lp.poly) t.push([10, fmt(p[0])], [20, fmt(p[1])]);
      t.push([97, "0"]);
    }
  });
  t.push([75, "1"], [76, "1"]);
  if (!solid) {
    const lines = (hatchTags.patterns || {})[e.pattern] || [];
    const s = e.scale;
    t.push([52, "0.0"], [41, fmt(s)], [77, "0"], [78, String(lines.length)]);
    for (const L of lines) {
      t.push([53, fmt(L.a)], [43, fmt(L.b[0] * s)], [44, fmt(L.b[1] * s)], [45, fmt(L.o[0] * s)], [46, fmt(L.o[1] * s)],
        [79, String(L.d.length)]);
      for (const d of L.d) t.push([49, fmt(d * s)]);
    }
  }
  t.push([98, "0"]);
  return t;
}

// ---------------------------------------------------------------- kích thước
function dimTags(d, h, blockName) {
  const t = [[0, "DIMENSION"], [5, h.next()], [330, MODEL_BR], [100, "AcDbEntity"], [8, d.layer],
    [100, "AcDbDimension"], [280, "0"], [2, blockName], [3, d.style], ...xyz(10, d.def), ...xyz(11, d.tm),
    [70, d.userText ? "160" : "32"], [71, "5"], [1, d.text],
    [100, "AcDbAlignedDimension"], ...xyz(13, d.p1), ...xyz(14, d.p2), [50, fmt(d.angle)],
    [100, "AcDbRotatedDimension"]];
  if (d.userText) t.push([1001, "ACAD"], [1000, "DSTYLE"], [1002, "{"], [1070, "279"], [1070, "2"], [1002, "}"]);
  return t;
}

function blockTags(name, ents, h) {
  const br = h.next();
  const rec = [[0, "BLOCK_RECORD"], [5, br], [330, "9"], [100, "AcDbSymbolTableRecord"], [100, "AcDbBlockTableRecord"],
    [2, name], [340, "0"], [70, "0"], [280, "1"], [281, "0"]];
  const blk = [[0, "BLOCK"], [5, h.next()], [330, br], [100, "AcDbEntity"], [8, "0"], [100, "AcDbBlockBegin"],
    [2, name], [70, "1"], [10, "0.0"], [20, "0.0"], [30, "0.0"], [3, name], [1, ""]];
  for (const e of ents) blk.push(...entityTags(e, h, br, false));
  blk.push([0, "ENDBLK"], [5, h.next()], [330, br], [100, "AcDbEntity"], [8, "0"], [100, "AcDbBlockEnd"]);
  return { rec, blk };
}

function viewportTags(vp, id, h) {
  return [[0, "VIEWPORT"], [5, h.next()], [330, PAPER_BR], [100, "AcDbEntity"], [67, "1"], [8, "10_VIEWPORT"],
    [100, "AcDbViewport"], [10, fmt(vp.cx)], [20, fmt(vp.cy)], [30, "0.0"], [40, fmt(vp.w)], [41, fmt(vp.h)],
    [68, String(id)], [69, String(id)], [12, fmt(vp.mc[0])], [22, fmt(vp.mc[1])],
    [13, "0.0"], [23, "0.0"], [14, "10.0"], [24, "10.0"], [15, "10.0"], [25, "10.0"], [16, "0.0"], [26, "0.0"],
    [36, "1.0"], [17, "0.0"], [27, "0.0"], [37, "0.0"], [42, "50.0"], [43, "0.0"], [44, "0.0"],
    [45, fmt(vp.viewH)], [50, "0.0"], [51, "0.0"], [72, "100"], [90, "16384"], [1, ""], [281, "0"], [71, "0"],
    [74, "0"], [110, "0.0"], [120, "0.0"], [130, "0.0"], [111, "1.0"], [121, "0.0"], [131, "0.0"],
    [112, "0.0"], [122, "1.0"], [132, "0.0"], [79, "0"], [146, "0.0"], [282, "0"]];
}

// ---------------------------------------------------------------- thuộc tính khung tên
function setAttribs(tags, tb) {
  for (let i = 0; i < tags.length; i++) {
    if (!(tags[i][0] === 0 && tags[i][1] === "ATTRIB")) continue;
    let j = i + 1;
    while (j < tags.length && tags[j][0] !== 0) j++;
    const ent = tags.slice(i, j);
    const tagIdx = ent.findIndex(([c], k) => c === 2 && k > 0);
    const name = tagIdx >= 0 ? ent[tagIdx][1] : null;
    const a = name && tb[name];
    if (!a) continue;
    const out = [];
    for (const [c, v] of ent) {
      if (c === 41) continue;
      if (c === 1) out.push([1, a.text]);
      else if (c === 7) {
        out.push([7, v]);
        if (Math.abs(a.wf - 1) > 1e-9) out.push([41, fmt(a.wf)]);
      } else if (c === 40) out.push([40, fmt(a.h)]);
      else out.push([c, v]);
    }
    tags.splice(i, j - i, ...out);
  }
}

// ---------------------------------------------------------------- ghi file
/**
 * templateText: nội dung assets/template_base.dxf; bv: BanVe đã finalize(); patterns: sheet.patterns.
 * Trả chuỗi DXF.
 */
export function writeDxf(templateText, bv, patterns) {
  hatchTags.patterns = patterns;
  const tags = parse(templateText);
  let maxH = 0;
  for (const [c, v] of tags) if (c === 5 || c === 105) maxH = Math.max(maxH, parseInt(v, 16) || 0);
  const hs = findTag(tags, 9, "$HANDSEED");
  const seed = Math.max(maxH + 1, parseInt(tags[hs + 1][1], 16));
  const h = new Handles(seed);

  const records = [], blocks = [], model = [], paper = [];
  let nDim = 1;
  for (const v of bv.views) {
    for (const e of v.ents) {
      if (e.t === "dim") {
        const name = `*D${nDim++}`;
        const parts = [...e.parts, ...[e.p1, e.p2, e.def].map((p) => ({ t: "point", layer: "Defpoints", p }))];
        const { rec, blk } = blockTags(name, parts, h);
        records.push(...rec);
        blocks.push(...blk);
        model.push(...dimTags(e, h, name));
      } else model.push(...entityTags(e, h, MODEL_BR, false));
    }
  }
  bv.viewports.forEach((vp, i) => paper.push(...viewportTags(vp, i + 2, h)));
  for (const e of bv.paper) paper.push(...entityTags(e, h, PAPER_BR, true));

  setAttribs(tags, bv.tb);

  // chèn từ cuối file lên để chỉ số phía trước không đổi
  const entEnd = sectionEnd(tags, "ENTITIES");
  tags.splice(entEnd, 0, ...paper, ...model);
  const blkEnd = sectionEnd(tags, "BLOCKS");
  tags.splice(blkEnd, 0, ...blocks);
  const brStart = findTag(tags, 2, "BLOCK_RECORD");
  const brEnd = findTag(tags, 0, "ENDTAB", brStart);
  tags.splice(brEnd, 0, ...records);
  for (let i = brStart; i < brEnd; i++) {
    if (tags[i][0] === 70) { tags[i][1] = String(parseInt(tags[i][1], 10) + records.filter((t) => t[0] === 0).length); break; }
  }
  const hs2 = findTag(tags, 9, "$HANDSEED");
  tags[hs2 + 1][1] = h.next();
  return serialize(tags);
}
