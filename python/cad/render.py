"""Render một layout DXF ra PDF / PNG để soát và phát hành.

    uv run --project <skill> python -I <skill>/scripts/render.py ban-ve.dxf [out.pdf|out.png] [--layout Model] [--dpi 200]

Paper space dùng backend PyMuPDF của ezdxf: PDF vector đúng khổ giấy, mũi tên kích thước
đúng như AutoCAD. Nét in theo bảng assets/PhanVu.ctb: mọi màu in đen, bề dày theo layer,
layer hatch (màu 9) in xám nhạt — giống khi plot trong AutoCAD bằng PhanVu.ctb.
Model space (không có khổ giấy) dùng matplotlib.
"""
from __future__ import annotations

import argparse
import logging
from pathlib import Path

import ezdxf
from ezdxf.addons.drawing import Frontend, RenderContext, layout
from ezdxf.addons.drawing.config import (BackgroundPolicy, ColorPolicy, Configuration,
                                         LineweightPolicy)

CTB_PATH = Path(__file__).resolve().parent.parent / "assets" / "PhanVu.ctb"

logging.getLogger("fontTools").setLevel(logging.ERROR)
logging.getLogger("ezdxf").setLevel(logging.ERROR)


def _config(color: bool) -> Configuration:
    # màu do CTB quyết định (đen / xám cho hatch); --color: giữ màu layer để soát
    return Configuration(background_policy=BackgroundPolicy.WHITE,
                         color_policy=ColorPolicy.COLOR,
                         lineweight_policy=LineweightPolicy.ABSOLUTE)


def _ctx(doc, color: bool) -> RenderContext:
    if color:
        from ezdxf.addons import acadctb
        return RenderContext(doc, ctb=acadctb.new_ctb())      # màu theo đối tượng
    return RenderContext(doc, ctb=str(CTB_PATH))


def _fix_vp_linetype():
    """ezdxf 1.4 nhân mẫu nét (HIDDEN, CENTER...) trong viewport với mẫu số tỷ lệ, trong khi
    toạ độ đã đổi sang mm giấy, nên nét đứt dài gấp n lần và trông như nét liền. AutoCAD với
    PSLTSCALE=1 in mẫu nét theo mm giấy, tức hệ số 1."""
    from ezdxf.addons.drawing import pipeline
    pipeline.RenderPipeline2d.get_vp_ltype_scale = lambda self: 1.0


def render(dxf_path, out_path, layout_name="Layout1", dpi=200, color=False):
    out_path = Path(out_path)
    doc = ezdxf.readfile(str(dxf_path))
    lay = doc.layouts.get(layout_name)
    if layout_name == "Model":
        return _render_mpl(doc, lay, out_path, dpi, color)
    from ezdxf.addons.drawing.pymupdf import PyMuPdfBackend
    backend = PyMuPdfBackend()
    _fix_vp_linetype()
    ctx = _ctx(doc, color)
    ctx.set_current_layout(lay, ctb=ctx.override_ctb)
    Frontend(ctx, backend, config=_config(color)).draw_layout(lay, finalize=True)
    w = lay.dxf_layout.dxf.paper_width or 420
    h = lay.dxf_layout.dxf.paper_height or 297
    page = layout.Page(w, h, layout.Units.mm, margins=layout.Margins.all(0))
    # nét viền giấy (0,0)-(w,h) luôn có trong template -> fit_page khớp đúng 1:1
    settings = layout.Settings(fit_page=True, max_stroke_width=0.01, min_stroke_width=0.0003)
    if out_path.suffix.lower() == ".pdf":
        out_path.write_bytes(backend.get_pdf_bytes(page, settings=settings))
    else:
        out_path.write_bytes(backend.get_pixmap_bytes(page, fmt=out_path.suffix[1:].lower(),
                                                      settings=settings, dpi=dpi))
    return out_path


def _render_mpl(doc, lay, out_path, dpi, color):
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    from ezdxf.addons.drawing.matplotlib import MatplotlibBackend
    fig = plt.figure(figsize=(16.54, 11.69))
    ax = fig.add_axes([0, 0, 1, 1])
    Frontend(_ctx(doc, color), MatplotlibBackend(ax), config=_config(color)).draw_layout(lay, finalize=True)
    fig.savefig(str(out_path), dpi=dpi)
    plt.close(fig)
    return out_path


def crop(png, out, box_mm, paper=(420, 297)):
    """Cắt vùng (x0, y0, x1, y1) mm giấy từ ảnh PNG đã render, để phóng to soát chi tiết."""
    from PIL import Image
    im = Image.open(png)
    W, H = im.size
    sx, sy = W / paper[0], H / paper[1]
    x0, y0, x1, y1 = box_mm
    im.crop((int(x0 * sx), int(H - y1 * sy), int(x1 * sx), int(H - y0 * sy))).save(out)
    return out


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("dxf")
    ap.add_argument("out", nargs="?")
    ap.add_argument("--layout", default="Layout1")
    ap.add_argument("--dpi", type=int, default=200)
    ap.add_argument("--color", action="store_true", help="giữ màu layer thay vì đen trắng")
    a = ap.parse_args()
    out = a.out or str(Path(a.dxf).with_suffix(".pdf"))
    render(a.dxf, out, a.layout, a.dpi, a.color)
    print(out)
