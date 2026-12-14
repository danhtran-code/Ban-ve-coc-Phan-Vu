"""Chuẩn bị dữ liệu tĩnh cho bản web JavaScript (chạy lại khi đổi template).

    uv run --project python python -I python/tools/prep_web.py

Sinh ra (ở thư mục gốc repo):
- assets/template_base.dxf: template đã bỏ viewport giữ chỗ, gắn bảng nét PhanVu.ctb, đủ kiểu
  kích thước DIM_1-n cho mọi tỷ lệ app dùng. Bản JS chỉ chèn thêm đối tượng vào file này.
- assets/sheet.json: layer, kiểu nét, mẫu hatch, hình vẽ sẵn của tờ (khung, khung tên, logo)
  và vị trí các thuộc tính khung tên, để vẽ ảnh xem trước / PDF trong trình duyệt.
"""
import json
import sys
from pathlib import Path

import ezdxf
from ezdxf import path as ezpath

ROOT = Path(__file__).resolve().parents[2]
SRC = ROOT / "python" / "assets" / "Template_PhanVu_A3.dxf"
OUT_DXF = ROOT / "assets" / "template_base.dxf"
OUT_JSON = ROOT / "assets" / "sheet.json"
SCALES = (2, 5, 10, 15, 20, 25, 30, 40, 50, 75, 100)
STYLE = {"STANDARD_VN": "r", "STANDARD_VN_BOLD": "b", "STANDARD_VN_ITALIC": "i"}


def r(x, n=4):
    return round(float(x), n)


def main():
    doc = ezdxf.readfile(SRC)
    ps = doc.layouts.get("Layout1")
    for vp in list(ps.query("VIEWPORT")):
        if vp.dxf.id != 1:
            ps.delete_entity(vp)
    ps.dxf_layout.dxf.current_style_sheet = "PhanVu.ctb"
    doc.header["$STYLESHEET"] = "PhanVu.ctb"
    for s in SCALES:
        name = f"DIM_1-{s}"
        if name not in doc.dimstyles:
            ds = doc.dimstyles.duplicate_entry("DIM_1-10", name)
            ds.dxf.dimscale = float(s)
    doc.set_modelspace_vport(height=10000)
    OUT_DXF.parent.mkdir(exist_ok=True)
    doc.saveas(OUT_DXF)

    layers = {}
    for l in doc.layers:
        lw = l.dxf.get("lineweight", -3)
        layers[l.dxf.name] = {"lw": (25 if lw < 0 else lw) / 100, "color": l.dxf.color,
                              "lt": l.dxf.linetype.upper()}
    ltypes = {}
    for lt in doc.linetypes:
        try:
            pat = lt.simplified_line_pattern()
        except Exception:
            pat = []
        if pat:
            ltypes[lt.dxf.name.upper()] = [r(x, 4) for x in pat]

    def lw_of(e, ins=None):
        lw = e.dxf.get("lineweight", -1)
        if lw == -2 and ins is not None:
            lw = ins.dxf.get("lineweight", -1)
            if lw < 0:
                return layers.get(ins.dxf.layer, {"lw": 0.25})["lw"]
        if lw < 0:
            lay = e.dxf.layer
            if lay == "0" and ins is not None:
                lay = ins.dxf.layer
            return layers.get(lay, {"lw": 0.25})["lw"]
        return lw / 100

    prims = []

    def emit(e, ins=None):
        t = e.dxftype()
        if t == "LINE":
            s, en = e.dxf.start, e.dxf.end
            prims.append({"t": "L", "p": [r(s.x), r(s.y), r(en.x), r(en.y)], "w": lw_of(e, ins)})
        elif t == "LWPOLYLINE":
            prims.append({"t": "P", "pts": [[r(x), r(y)] for x, y in e.get_points("xy")],
                          "c": bool(e.closed), "w": lw_of(e, ins)})
        elif t == "TEXT":
            ha, va = e.dxf.get("halign", 0), e.dxf.get("valign", 0)
            p = e.dxf.align_point if (ha or va) and e.dxf.hasattr("align_point") else e.dxf.insert
            prims.append({"t": "T", "s": e.dxf.text, "x": r(p.x), "y": r(p.y), "h": r(e.dxf.height),
                          "st": STYLE.get(e.dxf.style, "r"), "wf": r(e.dxf.get("width", 1.0), 3),
                          "rot": r(e.dxf.get("rotation", 0.0), 3), "ha": ha, "va": va})
        elif t == "HATCH":
            loops = []
            for pth in ezpath.from_hatch(e):
                pts = [[r(v.x, 3), r(v.y, 3)] for v in pth.flattening(0.02)]
                if len(pts) > 2:
                    loops.append(pts)
            if loops:
                prims.append({"t": "F", "loops": loops})
        elif t == "INSERT":
            for ve in e.virtual_entities():
                if ve.dxftype() != "ATTDEF":
                    emit(ve, e)

    attribs = {}
    for e in ps:
        if e.dxftype() == "VIEWPORT":
            continue
        emit(e)
        if e.dxftype() == "INSERT" and e.dxf.name == "KHUNG_TEN_A3_ISO":
            for a in e.attribs:
                ha, va = a.dxf.get("halign", 0), a.dxf.get("valign", 0)
                p = a.dxf.align_point if (ha or va) else a.dxf.insert
                attribs[a.dxf.tag] = {"x": r(p.x), "y": r(p.y), "h": r(a.dxf.height),
                                      "st": STYLE.get(a.dxf.style, "r"), "style": a.dxf.style,
                                      "ha": ha, "va": va, "text": a.dxf.text}

    # mẫu hatch đúng như ezdxf ghi vào DXF ở tỷ lệ 1 (bản JS nhân với tỷ lệ của hatch)
    tmp = ezdxf.new("R2010")
    patterns = {}
    for name in ("ANSI31", "ANSI37", "AR-CONC"):
        h = tmp.modelspace().add_hatch()
        h.set_pattern_fill(name, scale=1.0)
        patterns[name] = [{"a": r(ln.angle, 8), "b": [r(ln.base_point.x, 8), r(ln.base_point.y, 8)],
                           "o": [r(ln.offset.x, 8), r(ln.offset.y, 8)], "d": [r(x, 8) for x in ln.dash_length_items]}
                          for ln in h.pattern.lines]

    data = {"source": SRC.name, "paper": [420, 297], "layers": layers, "ltypes": ltypes,
            "patterns": patterns, "base": prims, "attribs": attribs}
    OUT_JSON.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"{OUT_DXF.name}: seed {ezdxf.readfile(OUT_DXF).header['$HANDSEED']}")
    print(f"{OUT_JSON.name}: {len(prims)} hình, {len(attribs)} thuộc tính, ltypes {list(ltypes)}, "
          f"{OUT_JSON.stat().st_size // 1024} KB")


if __name__ == "__main__":
    sys.exit(main())
