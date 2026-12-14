// Đo bề rộng chữ từ file TTF (bảng cmap định dạng 4, hmtx, OS/2).
// Chữ cao h = chiều cao chữ hoa (như AutoCAD/ezdxf với font TrueType).

export class FontMetrics {
  constructor(buffer) {
    const dv = new DataView(buffer);
    const n = dv.getUint16(4);
    const tables = {};
    for (let i = 0; i < n; i++) {
      const o = 12 + 16 * i;
      const tag = String.fromCharCode(dv.getUint8(o), dv.getUint8(o + 1), dv.getUint8(o + 2), dv.getUint8(o + 3));
      tables[tag] = dv.getUint32(o + 8);
    }
    this.upm = dv.getUint16(tables.head + 18);
    const nHM = dv.getUint16(tables.hhea + 34);
    this.ascender = dv.getInt16(tables.hhea + 4);
    this.descender = dv.getInt16(tables.hhea + 6);
    this.adv = new Uint16Array(nHM);
    for (let i = 0; i < nHM; i++) this.adv[i] = dv.getUint16(tables.hmtx + 4 * i);
    // chiều cao chữ hoa
    let cap = 0;
    if (tables["OS/2"] !== undefined) {
      const ver = dv.getUint16(tables["OS/2"]);
      if (ver >= 2) cap = dv.getInt16(tables["OS/2"] + 88);
    }
    this.cap = cap > 0 ? cap : Math.round(this.upm * 0.714);
    // cmap: Windows Unicode BMP (3,1) định dạng 4
    const cm = tables.cmap;
    const nSub = dv.getUint16(cm + 2);
    let sub = -1;
    for (let i = 0; i < nSub; i++) {
      const pid = dv.getUint16(cm + 4 + 8 * i), eid = dv.getUint16(cm + 6 + 8 * i);
      const off = dv.getUint32(cm + 8 + 8 * i);
      if (pid === 3 && (eid === 1 || eid === 10) && dv.getUint16(cm + off) === 4) { sub = cm + off; break; }
    }
    if (sub < 0) throw new Error("Font thiếu bảng cmap định dạng 4");
    const segX2 = dv.getUint16(sub + 6);
    const seg = segX2 / 2;
    const endO = sub + 14, startO = endO + segX2 + 2, deltaO = startO + segX2, rangeO = deltaO + segX2;
    this._seg = { dv, seg, endO, startO, deltaO, rangeO };
    this._cache = new Map();
  }

  glyph(cp) {
    if (this._cache.has(cp)) return this._cache.get(cp);
    const { dv, seg, endO, startO, deltaO, rangeO } = this._seg;
    let g = 0;
    if (cp <= 0xffff) {
      for (let i = 0; i < seg; i++) {
        const end = dv.getUint16(endO + 2 * i);
        if (cp > end) continue;
        const start = dv.getUint16(startO + 2 * i);
        if (cp < start) break;
        const delta = dv.getInt16(deltaO + 2 * i);
        const ro = dv.getUint16(rangeO + 2 * i);
        if (ro === 0) g = (cp + delta) & 0xffff;
        else {
          const gi = dv.getUint16(rangeO + 2 * i + ro + 2 * (cp - start));
          g = gi ? (gi + delta) & 0xffff : 0;
        }
        break;
      }
    }
    this._cache.set(cp, g);
    return g;
  }

  advance(cp) {
    const g = this.glyph(cp);
    return this.adv[Math.min(g, this.adv.length - 1)];
  }

  /** Bề rộng chuỗi khi chữ hoa cao h (cùng đơn vị với h). */
  width(text, h) {
    let sum = 0;
    for (const ch of String(text).normalize("NFC")) sum += this.advance(ch.codePointAt(0));
    return (sum * h) / this.cap;
  }

  /** Cỡ em (font-size) để chữ hoa cao h. */
  em(h) {
    return (h * this.upm) / this.cap;
  }
}
