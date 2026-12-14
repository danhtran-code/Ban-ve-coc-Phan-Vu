"""pvcad — dựng bản vẽ DXF theo chuẩn Phan Vũ (khổ A3, Template_PhanVu_A3.dxf).

Quy ước rút ra từ template và bản vẽ mẫu PHC-C1200-D-CO12260000.dxf:
- Model space vẽ 1:1, đơn vị mm. Mỗi hình (hình chiếu, mặt cắt, chi tiết) đặt ở một
  vùng riêng trong model, được nhìn qua một viewport khóa tỷ lệ trên Layout1.
- Chữ trong model cao = chữ trên giấy (1.8 / 2.5 / 3.5 mm) x mẫu số tỷ lệ của hình.
- Tên hình, ghi chú, bảng thông số, khung tên nằm ở paper space (Layout1).

Dùng:
    import sys; sys.path.insert(0, "<skill>/scripts")
    from pvcad import *
    bv = BanVe()
    v = bv.view(scale=40)
    v.circle((0, 0), 600)
    ...
    bv.place(v, center=(80, 150), title="MẶT CẮT 1-1", title_en="SECTION 1-1")
    bv.title_block(TEN_BAN_VE="...", ...)
    bv.save("out/PV-XX-001.dxf")      # kèm .png và .pdf để soát
"""
from __future__ import annotations

import datetime as _dt
import math
from pathlib import Path

import ezdxf
from ezdxf import bbox
from ezdxf.enums import TextEntityAlignment as TA

SKILL_DIR = Path(__file__).resolve().parent.parent
TEMPLATE = SKILL_DIR / "assets" / "Template_PhanVu_A3.dxf"
CTB = SKILL_DIR / "assets" / "PhanVu.ctb"     # bảng nét in: đen theo layer, hatch xám nhạt

# ---- Layer -----------------------------------------------------------------
L_CHINH = "01_NET_CHINH"   # nét chính: đường bao bê tông, thép tấm (0.35)
L_THEP = "02_NET_THEP"     # cốt thép, thép đai, chấm thép (0.30)
L_PHU = "03_NET_PHU"       # nét phụ: đường gãy, kẻ bảng, đường chi tiết (0.18)
L_KHUAT = "04_NET_KHUAT"   # nét khuất HIDDEN2 (0.18)
L_HATCH = "05_HATCH"       # mặt cắt vật liệu (0.09)
L_TRUC = "06_TRUC_CAT"     # trục, tâm CENTER2 (0.13)
L_DIM = "07_DIM"           # kích thước (0.13)
L_TEXT = "08_TEXT"         # chữ, leader, gạch chân tên hình (0.18)
L_KHUNG = "09_KHUNG_TEN"   # khung, khung tên — đã có sẵn, không vẽ thêm
L_VP = "10_VIEWPORT"       # viewport

# ---- Kiểu chữ & cỡ chữ (mm trên giấy) ---------------------------------------
S_REG = "STANDARD_VN"
S_BOLD = "STANDARD_VN_BOLD"
S_ITAL = "STANDARD_VN_ITALIC"
H_NHO = 1.8    # chữ thường, ghi chú, leader, tiếng Anh
H_VUA = 2.5    # tên hình, giá trị trong bảng, tiêu đề ghi chú
H_LON = 3.5    # ký hiệu mặt cắt / hướng nhìn / chi tiết

_FONT = {S_REG: "segoeui.ttf", S_BOLD: "segoeuib.ttf", S_ITAL: "segoeuii.ttf"}

# ---- Khổ giấy A3 --------------------------------------------------------------
PAPER = (420.0, 297.0)
FRAME = (20.0, 10.0, 410.0, 287.0)          # khung trong (nét 0.50)
TITLE_BLOCK = (20.0, 10.0, 410.0, 37.0)     # khung tên 390 x 27
DRAW_AREA = (22.0, 38.0, 408.0, 286.0)      # vùng được phép đặt nội dung

# Thuộc tính khung tên: tag -> (mô tả, bề rộng ô mm, giá trị mẫu)
TB_TAGS = {
    "DON_VI_AP_DUNG": ("Nhà máy (VN)", 63, "NHÀ MÁY SẢN XUẤT THUỘC PVI"),
    "DON_VI_AP_DUNG_EN": ("Nhà máy (EN)", 63, "PVI MANUFACTURING PLANT"),
    "TEN_DU_AN": ("Dự án (VN)", 63, "BẢN VẼ CHUẨN - TCVN 7888:2014"),
    "TEN_DU_AN_EN": ("Dự án (EN)", 63, "STANDARD DESIGN - TCVN 7888:2014"),
    "HANG_MUC": ("Hạng mục (VN)", 63, "CỌC LY TÂM ỨNG SUẤT TRƯỚC"),
    "HANG_MUC_EN": ("Hạng mục (EN)", 63, "PRESTRESSED CONCRETE SPUN PILE"),
    "TEN_BAN_VE": ("Tên bản vẽ (VN)", 85, "CỌC ĐÓNG PHC-C1200"),
    "TEN_BAN_VE_EN": ("Tên bản vẽ (EN)", 85, "DRIVEN SPUN PILE PHC-C1200"),
    "NGAY_PH": ("Ngày phát hành dd/mm/yyyy", 50, "10/12/2026"),
    "NGUOI_TK": ("Người thiết kế", 33, "HUỲNH MINH PHÚC"),
    "NGUOI_KT": ("Người kiểm tra", 33, "TRẦN NGUYỄN CÔNG DANH"),
    "NGUOI_PD": ("Người phê duyệt", 33, "LỮ TRIỀU DƯƠNG"),
    "TY_LE": ("Tỷ lệ; nhiều tỷ lệ -> NHƯ HÌNH / AS SHOWN", 24, "NHƯ HÌNH / AS SHOWN"),
    "PHIEN_BAN": ("Phiên bản", 24, "R00"),
    "SO_TO": ("Tờ số / tổng số tờ", 24, "01/01"),
    "SO_HIEU_BV": ("Số hiệu bản vẽ", 48, "PHC-C1200-D-CO12260000"),
}


def text_width(text: str, h: float, style: str = S_REG) -> float:
    """Bề rộng ước lượng của dòng chữ (cùng đơn vị với h)."""
    try:
        from ezdxf.fonts import fonts
        return fonts.make_font(_FONT.get(style, "segoeui.ttf"), h).text_width(text)
    except Exception:
        return 0.62 * h * len(text)


def _fmt_scale(s: float) -> str:
    return str(int(s)) if float(s).is_integer() else str(s)


def _unit(dx, dy):
    n = math.hypot(dx, dy)
    return (dx / n, dy / n)


_ALIGN = {
    "BL": TA.BOTTOM_LEFT, "BC": TA.BOTTOM_CENTER, "BR": TA.BOTTOM_RIGHT,
    "ML": TA.MIDDLE_LEFT, "MC": TA.MIDDLE_CENTER, "MR": TA.MIDDLE_RIGHT,
    "TL": TA.TOP_LEFT, "TC": TA.TOP_CENTER, "TR": TA.TOP_RIGHT,
    "L": TA.LEFT, "C": TA.CENTER, "R": TA.RIGHT,
}


# =============================================================================
class View:
    """Một hình trong model space. Toạ độ truyền vào là toạ độ CỤC BỘ của hình (mm,
    1:1), cộng với `origin` để ra toạ độ model. Kích thước chữ/mũi tên truyền theo mm
    TRÊN GIẤY; thư viện tự nhân với tỷ lệ."""

    def __init__(self, bv: "BanVe", scale: float, origin=(0.0, 0.0)):
        self.bv, self.msp, self.scale = bv, bv.msp, float(scale)
        self.ox, self.oy = origin
        self.entities = []
        self.dimstyle = bv.ensure_dimstyle(scale)

    # --- tiện ích ---
    def P(self, p):
        return (self.ox + p[0], self.oy + p[1])

    def mm(self, v: float) -> float:
        """mm trên giấy -> đơn vị model."""
        return v * self.scale

    def _add(self, e):
        self.entities.append(e)
        return e

    def _arrow(self, tip, d, layer, length=2.0, width=1.2):
        """Mũi tên đặc (SOLID), mũi tại `tip` (toạ độ model), hướng d (vector đơn vị)."""
        L, W = self.mm(length), self.mm(width) / 2
        bx, by = tip[0] - d[0] * L, tip[1] - d[1] * L
        nx, ny = -d[1] * W, d[0] * W
        return self._add(self.msp.add_solid(
            [tip, (bx + nx, by + ny), (bx - nx, by - ny), (bx - nx, by - ny)],
            dxfattribs={"layer": layer}))

    # --- hình học cơ bản ---
    def line(self, p1, p2, layer=L_CHINH, **attr):
        return self._add(self.msp.add_line(self.P(p1), self.P(p2), dxfattribs={"layer": layer, **attr}))

    def polyline(self, pts, layer=L_CHINH, closed=False, **attr):
        """pts: [(x, y)] hoặc [(x, y, bulge)]."""
        fmt = "xyb" if len(pts[0]) == 3 else "xy"
        pp = [(self.ox + p[0], self.oy + p[1], *p[2:]) for p in pts]
        return self._add(self.msp.add_lwpolyline(pp, format=fmt, close=closed, dxfattribs={"layer": layer, **attr}))

    def rect(self, x, y, w, h, layer=L_CHINH, **attr):
        return self.polyline([(x, y), (x + w, y), (x + w, y + h), (x, y + h)], layer, closed=True, **attr)

    def circle(self, c, r, layer=L_CHINH, **attr):
        return self._add(self.msp.add_circle(self.P(c), r, dxfattribs={"layer": layer, **attr}))

    def arc(self, c, r, a0, a1, layer=L_CHINH, **attr):
        return self._add(self.msp.add_arc(self.P(c), r, a0, a1, dxfattribs={"layer": layer, **attr}))

    def centerline(self, p1, p2, extend=2.0):
        """Đường trục/tâm, kéo dài mỗi đầu `extend` mm giấy."""
        d = _unit(p2[0] - p1[0], p2[1] - p1[1])
        e = self.mm(extend)
        a = (p1[0] - d[0] * e, p1[1] - d[1] * e)
        b = (p2[0] + d[0] * e, p2[1] + d[1] * e)
        return self.line(a, b, L_TRUC)

    def center_mark(self, c, r, extend=2.0):
        """Hai trục chữ thập qua tâm đường tròn bán kính r, đối xứng qua tâm:
        gạch ngắn 3.2 mm cắt nhau tại tâm, khe 3.2 mm, rồi gạch dài ra tới r + extend.
        Mẫu CENTER2 (gạch dài 19 mm giấy) bắt đầu ở điểm đầu đường nên vẽ một đường xuyên
        tâm thì tâm rơi vào chỗ bất kỳ của mẫu nét (tim trông lệch). Ở đây mỗi đoạn được
        vẽ riêng và bắt đầu từ đầu ngoài, nên AutoCAD và PDF in giống nhau."""
        g, gap = self.mm(1.6), self.mm(3.2)
        e = r + self.mm(extend)
        self.line((c[0] - g, c[1]), (c[0] + g, c[1]), L_TRUC)
        self.line((c[0], c[1] - g), (c[0], c[1] + g), L_TRUC)
        for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            if e > g + gap:
                self.line((c[0] + dx * e, c[1] + dy * e),
                          (c[0] + dx * (g + gap), c[1] + dy * (g + gap)), L_TRUC)

    def hatch(self, loops, pattern="ANSI31", scale=None, angle=0.0, layer=L_HATCH):
        """loops: danh sách vòng; mỗi vòng là list điểm [(x, y)] hoặc ("circle", (cx, cy), r).
        Vòng đầu là biên ngoài, các vòng sau là lỗ. pattern="SOLID" để tô đặc.
        Tỷ lệ mẫu mặc định theo tỷ lệ hình: ANSI* = 0.25 x tỷ lệ, AR-CONC = 0.03 x tỷ lệ."""
        h = self.msp.add_hatch(dxfattribs={"layer": layer})
        if pattern.upper() == "SOLID":
            h.set_solid_fill(color=256)
        else:
            if scale is None:
                scale = (0.03 if pattern.upper().startswith("AR-CONC") else 0.25) * self.scale
            h.set_pattern_fill(pattern, scale=scale, angle=angle, color=256)
        for i, lp in enumerate(loops):
            flags = 1 if i == 0 else 16  # external / outermost
            if isinstance(lp, tuple) and lp and lp[0] == "circle":
                ep = h.paths.add_edge_path(flags=flags)
                ep.add_arc(self.P(lp[1]), lp[2], 0, 360)
            else:
                h.paths.add_polyline_path([self.P(p) for p in lp], is_closed=True, flags=flags)
        return self._add(h)

    def rebar(self, c, d, layer=L_THEP):
        """Chấm thép tròn đường kính d (vòng tròn + tô đặc)."""
        self.circle(c, d / 2, layer)
        return self.hatch([("circle", c, d / 2)], "SOLID", layer=layer)

    # --- chữ ---
    def text(self, s, p, h=H_NHO, style=S_REG, align="BL", rot=0.0, layer=L_TEXT):
        t = self.msp.add_text(s, height=self.mm(h), rotation=rot, dxfattribs={"layer": layer, "style": style})
        t.set_placement(self.P(p), align=_ALIGN[align])
        return self._add(t)

    def lines(self, rows, p, h=H_NHO, style=S_REG, align="TL", pitch=1.6):
        """Nhiều dòng chữ xếp từ trên xuống; pitch = khoảng dòng / cỡ chữ."""
        for i, r in enumerate(rows):
            self.text(r, (p[0], p[1] - i * self.mm(h * pitch)), h, style, align)

    # --- kích thước ---
    def dim(self, p1, p2, offset=8.0, angle=None, text=None, text_at=None):
        """Kích thước thẳng. offset (mm giấy) dương = phía trên (ngang) / phía phải (dọc),
        âm = phía dưới / trái. angle None: tự chọn ngang hoặc dọc. text: chữ thay thế,
        "<>" là số đo, ví dụ "2Ø8 a50, L=<>". text_at: (x, y) toạ độ cục bộ đặt chữ, dùng cho
        kích thước rất nhỏ (ví dụ 1 mm) để ghi chữ ra ngoài, không chen giữa hai đường gióng;
        mũi tên tự quay ra ngoài khi khoảng đo hẹp."""
        dx, dy = p2[0] - p1[0], p2[1] - p1[1]
        if angle is None:
            angle = 0.0 if abs(dx) >= abs(dy) else 90.0
        a = math.radians(angle)
        n = (-math.sin(a), math.cos(a))   # pháp tuyến bên trái của hướng đo
        if angle == 90.0:
            n = (1.0, 0.0)
        mx, my = (p1[0] + p2[0]) / 2, (p1[1] + p2[1]) / 2
        if angle in (0.0, 90.0):
            # đặt đường kích thước cách điểm xa nhất `offset`
            if angle == 0.0:
                ref = max(p1[1], p2[1]) if offset >= 0 else min(p1[1], p2[1])
                base = (mx, ref + self.mm(offset))
            else:
                ref = max(p1[0], p2[0]) if offset >= 0 else min(p1[0], p2[0])
                base = (ref + self.mm(offset), my)
        else:
            base = (mx + n[0] * self.mm(offset), my + n[1] * self.mm(offset))
        kw = {}
        if text_at is not None:
            kw = {"location": self.P(text_at), "override": {"dimtmove": 2}}   # chữ tự do, không leader
        d = self.msp.add_linear_dim(base=self.P(base), p1=self.P(p1), p2=self.P(p2), angle=angle,
                                    text=text if text is not None else "<>",
                                    dimstyle=self.dimstyle, dxfattribs={"layer": L_DIM}, **kw)
        d.render()
        return self._add(d.dimension)

    def dim_chain(self, pts, offset=8.0, angle=None, texts=None):
        """Chuỗi kích thước liên tiếp qua các điểm pts (cùng một đường kích thước)."""
        texts = texts or [None] * (len(pts) - 1)
        if angle is None:
            dx, dy = pts[-1][0] - pts[0][0], pts[-1][1] - pts[0][1]
            angle = 0.0 if abs(dx) >= abs(dy) else 90.0
        if angle == 0.0:
            ref = max(p[1] for p in pts) if offset >= 0 else min(p[1] for p in pts)
            line_pos = ref + self.mm(offset)
        else:
            ref = max(p[0] for p in pts) if offset >= 0 else min(p[0] for p in pts)
            line_pos = ref + self.mm(offset)
        out = []
        for a, b, t in zip(pts, pts[1:], texts):
            if angle == 0.0:
                base = ((a[0] + b[0]) / 2, line_pos)
            else:
                base = (line_pos, (a[1] + b[1]) / 2)
            d = self.msp.add_linear_dim(base=self.P(base), p1=self.P(a), p2=self.P(b), angle=angle,
                                        text=t if t is not None else "<>", dimstyle=self.dimstyle,
                                        dxfattribs={"layer": L_DIM})
            d.render()
            out.append(self._add(d.dimension))
        return out

    def dim_diameter(self, c, r, angle=45.0, text=None):
        d = self.msp.add_diameter_dim(center=self.P(c), radius=r, angle=angle,
                                      text=text if text is not None else "<>",
                                      dimstyle=self.dimstyle, dxfattribs={"layer": L_DIM})
        d.render()
        return self._add(d.dimension)

    def dim_radius(self, c, r, angle=45.0, text=None):
        d = self.msp.add_radius_dim(center=self.P(c), radius=r, angle=angle,
                                    text=text if text is not None else "<>",
                                    dimstyle=self.dimstyle, dxfattribs={"layer": L_DIM})
        d.render()
        return self._add(d.dimension)

    # --- ký hiệu ---
    def section_mark(self, p, label, look, stub=None):
        """Ký hiệu mặt cắt kiểu Phan Vũ:  nét cắt ngắn 4mm + chân 2.5mm + mũi tên 2mm + số.
        p: đầu nét cắt (toạ độ cục bộ, thường nằm ngoài biên hình);
        look: hướng nhìn, ví dụ (1, 0) nhìn sang phải;  stub: hướng nét cắt ra ngoài hình.
        Mặc định stub vuông góc với look và chĩa ra xa gốc toạ độ cục bộ (0, 0) của hình,
        nên vẽ hình quanh gốc (0, 0) hoặc truyền stub rõ ràng. Cắt xuyên hình thì dùng section_pair."""
        lk = _unit(*look)
        if stub is None:
            if abs(lk[0]) > abs(lk[1]):
                stub = (0, -1 if p[1] < 0 else 1)
            else:
                stub = (-1 if p[0] < 0 else 1, 0)
        st = _unit(*stub)
        P0 = self.P(p)
        q = (P0[0] + st[0] * self.mm(4.0), P0[1] + st[1] * self.mm(4.0))
        self._add(self.msp.add_line(P0, q, dxfattribs={"layer": L_CHINH}))
        r = (q[0] + lk[0] * self.mm(2.5), q[1] + lk[1] * self.mm(2.5))
        self._add(self.msp.add_line(q, r, dxfattribs={"layer": L_CHINH}))
        tip = (r[0] + lk[0] * self.mm(2.0), r[1] + lk[1] * self.mm(2.0))
        self._arrow(tip, lk, L_CHINH)
        g = self.mm(0.8)
        tp = (tip[0] + lk[0] * g, tip[1] + lk[1] * g)
        al = "ML" if lk[0] > 0.5 else "MR" if lk[0] < -0.5 else ("BC" if lk[1] > 0 else "TC")
        t = self.msp.add_text(label, height=self.mm(H_LON), dxfattribs={"layer": L_TEXT, "style": S_REG})
        t.set_placement(tp, align=_ALIGN[al])
        self._add(t)

    def section_pair(self, p1, p2, label, look):
        """Hai ký hiệu mặt cắt ở hai đầu đường cắt p1-p2 (nét cắt chĩa ra ngoài)."""
        d = _unit(p2[0] - p1[0], p2[1] - p1[1])
        self.section_mark(p1, label, look, stub=(-d[0], -d[1]))
        self.section_mark(p2, label, look, stub=d)

    def view_arrow(self, tip, label, look):
        """Mũi tên hướng nhìn (ví dụ 'E →'): thân 4mm + mũi 2mm, chữ 3.5mm ở đuôi."""
        lk = _unit(*look)
        T = self.P(tip)
        tail = (T[0] - lk[0] * self.mm(6.0), T[1] - lk[1] * self.mm(6.0))
        self._add(self.msp.add_line(tail, (T[0] - lk[0] * self.mm(2.0), T[1] - lk[1] * self.mm(2.0)),
                                    dxfattribs={"layer": L_CHINH}))
        self._arrow(T, lk, L_CHINH)
        mid = ((tail[0] + T[0]) / 2 - lk[0] * self.mm(1.0), (tail[1] + T[1]) / 2 - lk[1] * self.mm(1.0))
        t = self.msp.add_text(label, height=self.mm(H_LON), dxfattribs={"layer": L_TEXT, "style": S_REG})
        if abs(lk[0]) > 0.5:   # mũi tên ngang: chữ phía trên thân
            t.set_placement((mid[0], mid[1] + self.mm(1.0)), align=TA.BOTTOM_CENTER)
        else:                  # mũi tên dọc: chữ bên trái thân
            t.set_placement((mid[0] - self.mm(1.0), mid[1]), align=TA.MIDDLE_RIGHT)
        self._add(t)

    def leader(self, pts, rows, h=H_NHO, style=S_REG):
        """Đường dẫn ghi chú: mũi tên tại pts[0], gãy qua các điểm, chữ đặt trên đoạn cuối.
        Đoạn cuối là vai ngang: điểm cuối chỉ cần cho biết hướng (trái/phải), độ dài vai
        được tự đặt bằng bề rộng chữ + 1 mm."""
        P = [self.P(p) for p in pts]
        rows = [rows] if isinstance(rows, str) else rows
        wmax = max(text_width(r, self.mm(h), style) for r in rows) + self.mm(1.0)
        a = P[-2]
        P[-1] = (a[0] + (wmax if P[-1][0] >= a[0] else -wmax), a[1])
        self._add(self.msp.add_lwpolyline(P, dxfattribs={"layer": L_TEXT}))
        self._arrow(P[0], _unit(P[0][0] - P[1][0], P[0][1] - P[1][1]), L_TEXT, length=1.5, width=0.8)
        a, b = P[-2], P[-1]
        right = b[0] >= a[0]
        x = min(a[0], b[0]) if right else max(a[0], b[0])
        x += self.mm(0.5) if right else -self.mm(0.5)
        y = b[1] + self.mm(0.6)
        rows = [rows] if isinstance(rows, str) else rows
        for i, r in enumerate(reversed(rows)):
            t = self.msp.add_text(r, height=self.mm(h), dxfattribs={"layer": L_TEXT, "style": style})
            t.set_placement((x, y + i * self.mm(h * 1.5)), align=TA.BOTTOM_LEFT if right else TA.BOTTOM_RIGHT)
            self._add(t)

    def break_line(self, p1, p2, amp=1.2, waves=3):
        """Đường cắt lượn sóng (gãy) từ p1 đến p2, biên độ amp mm giấy."""
        dx, dy = p2[0] - p1[0], p2[1] - p1[1]
        n = (-dy / math.hypot(dx, dy), dx / math.hypot(dx, dy))
        A = self.mm(amp)
        N = 16 * waves
        pts = []
        for i in range(N + 1):
            t = i / N
            s = A * math.sin(2 * math.pi * waves * t)
            pts.append((p1[0] + dx * t + n[0] * s, p1[1] + dy * t + n[1] * s))
        return self.polyline(pts, L_PHU)

    def detail_callout(self, c, r, label):
        """Vòng tròn khoanh chi tiết + chữ đậm 3.5mm (ví dụ 'A')."""
        self.circle(c, r, L_PHU)
        k = r / math.sqrt(2)
        self.text(label, (c[0] - k - self.mm(0.5), c[1] + k + self.mm(0.5)), H_LON, S_BOLD, "BR")

    def extents(self):
        """Phạm vi hình. Chữ MTEXT trong DIMENSION được tính lại theo bề rộng chữ thật
        (bbox của ezdxf phóng đại chiều cao loại chữ này, làm viewport to ra)."""
        bb = bbox.BoundingBox()
        for e in self.entities:
            if e.dxftype() != "DIMENSION":
                bb.extend(bbox.extents([e], fast=True))
                continue
            try:
                parts = list(e.virtual_entities())
            except Exception:          # ví dụ kích thước chữ trống: không có text_midpoint
                bb.extend([e.dxf.get(k) for k in ("defpoint", "defpoint2", "defpoint3")
                           if e.dxf.get(k) is not None])
                continue
            for ve in parts:
                if ve.dxftype() != "MTEXT":
                    bb.extend(bbox.extents([ve], fast=True))
                    continue
                h = ve.dxf.char_height
                w = text_width(ve.plain_text(), h)
                ap = ve.dxf.get("attachment_point", 5)
                col, row = (ap - 1) % 3, (ap - 1) // 3          # 0 trái/giữa/phải, 0 trên/giữa/dưới
                x0 = -w * col / 2
                y0 = -h * (2 - row) / 2 if row else -h
                a = math.radians(ve.get_rotation())
                ca, sa = math.cos(a), math.sin(a)
                ix, iy = ve.dxf.insert.x, ve.dxf.insert.y
                pts = [(ix + (x * ca - y * sa), iy + (x * sa + y * ca))
                       for x in (x0, x0 + w) for y in (y0, y0 + h)]
                bb.extend(pts)
        return bb


# =============================================================================
class BanVe:
    """Một tờ bản vẽ A3 dựng từ template Phan Vũ."""

    def __init__(self, template: Path | str = TEMPLATE):
        self.doc = ezdxf.readfile(str(template))
        self.msp = self.doc.modelspace()
        self.ps = self.doc.layouts.get("Layout1")
        # bỏ viewport giữ chỗ của template (giữ viewport id 1 của chính layout)
        for vp in list(self.ps.query("VIEWPORT")):
            if vp.dxf.id != 1:
                self.ps.delete_entity(vp)
        self.tb = next(i for i in self.ps.query("INSERT") if i.dxf.name == "KHUNG_TEN_A3_ISO")
        self.ps.dxf_layout.dxf.current_style_sheet = CTB.name
        self.doc.header["$STYLESHEET"] = CTB.name
        self.views: list[View] = []
        self.placed: list[tuple[str, tuple]] = []   # (tên, (x0, y0, x1, y1)) trên giấy
        self.warnings: list[str] = []
        self._tb_set: set[str] = set()
        self._tb_h0: dict[str, float] = {}

    # ---- kiểu kích thước ----
    def ensure_dimstyle(self, scale: float) -> str:
        name = f"DIM_1-{_fmt_scale(scale)}"
        if name not in self.doc.dimstyles:
            ds = self.doc.dimstyles.duplicate_entry("DIM_1-10", name)
            ds.dxf.dimscale = float(scale)
        return name

    # ---- hình ----
    def view(self, scale: float, origin=None) -> View:
        """Tạo hình mới. Nếu không cho origin, các hình được xếp cách nhau 100 m theo -y
        trong model để không chồng nhau."""
        if origin is None:
            origin = (0.0, -100000.0 * len(self.views))
        v = View(self, scale, origin)
        self.views.append(v)
        return v

    def place(self, v: View, center, title: str, title_en: str = "", size=None, margin=3.0,
              show_scale=True, model_center=None):
        """Đặt viewport cho hình v tại `center` (mm giấy) + tên hình bên dưới.
        size=(w, h) mm giấy; mặc định tự tính từ phạm vi hình + margin."""
        s = v.scale
        ext = v.extents()
        if not ext.has_data:
            raise ValueError(f"Hình '{title}' chưa có nét nào")
        mc = model_center or (ext.center.x, ext.center.y)
        if size is None:
            size = (ext.size.x / s + 2 * margin, ext.size.y / s + 2 * margin)
        w, h = size
        vp = self.ps.add_viewport(center=center, size=(w, h), view_center_point=mc,
                                  view_height=h * s, dxfattribs={"layer": L_VP})
        vp.dxf.flags = vp.dxf.flags | 16384   # khoá tỷ lệ
        cx, cy = center
        y0 = cy - h / 2
        bottom = y0
        if title:
            top = y0 - 1.5
            self._ptext(title, (cx, top), H_VUA, S_BOLD, "TC")
            wt = text_width(title, H_VUA, S_BOLD)
            uy = top - 3.1
            self.ps.add_line((cx - wt / 2 - 0.5, uy), (cx + wt / 2 + 0.5, uy), dxfattribs={"layer": L_TEXT})
            sub = title_en
            if show_scale:
                sub = f"{title_en}  –  TL/SCALE 1:{_fmt_scale(s)}" if title_en else f"TL/SCALE 1:{_fmt_scale(s)}"
            if sub:
                self._ptext(sub, (cx, top - 3.9), H_NHO, S_ITAL, "TC")
            bottom = top - 3.9 - H_NHO - 0.5
        self.placed.append((title or "viewport", (cx - w / 2, bottom, cx + w / 2, cy + h / 2)))
        return vp

    def _ptext(self, s, p, h=H_NHO, style=S_REG, align="BL", layer=L_TEXT):
        t = self.ps.add_text(s, height=h, dxfattribs={"layer": layer, "style": style})
        t.set_placement(p, align=_ALIGN[align])
        return t

    # ---- ghi chú ----
    def notes(self, title: str, items: list[str], x=307.0, y_top=286.0, pitch=2.9):
        """Khối ghi chú ở paper space (mặc định góc trên phải như bản mẫu).
        Dòng bắt đầu bằng '-' hoặc khoảng trắng: chữ thường, thụt 2.5mm.
        Dòng khác (thường '1. ...'): chữ đậm. Trả về toạ độ y dưới cùng."""
        self._ptext(title, (x, y_top), H_VUA, S_BOLD, "TL")
        wt = text_width(title, H_VUA, S_BOLD)
        self.ps.add_line((x, y_top - 3.3), (x + wt, y_top - 3.3), dxfattribs={"layer": L_TEXT})
        y = y_top - 5.6
        wmax = wt
        for it in items:
            sub = it[:1] in ("-", " ")
            xi = x + 2.5 if sub else x
            self._ptext(it, (xi, y), H_NHO, S_REG if sub else S_BOLD, "TL")
            wmax = max(wmax, xi - x + text_width(it, H_NHO, S_REG if sub else S_BOLD))
            y -= pitch
        bottom = y + pitch - H_NHO
        self.placed.append(("ghi chú", (x, bottom, x + wmax, y_top)))
        return bottom

    # ---- bảng thông số ----
    def table(self, groups: list[dict], x0=23.0, x1=407.0, y_top=57.0, y_bot=39.5):
        """Bảng thông số kiểu bản mẫu (ngay trên khung tên).
        groups: danh sách nhóm, mỗi nhóm một trong hai dạng:
          {"vn": "THÉP ĐAI", "en": "SPIRAL", "cols": [("ØFs", "(mm)", "8", 23)]}
          {"vn": "LOẠI", "en": "CLASS", "value": "C", "width": 14}
        Bề rộng (mm) ở mỗi cột; nhóm cuối có thể bỏ width để lấp đầy tới x1.
        3 hàng: tiêu đề nhóm 6mm | ký hiệu + đơn vị 6mm | giá trị phần còn lại."""
        y1, y2 = y_top - 6.0, y_top - 12.0
        ps = self.ps
        ps.add_lwpolyline([(x0, y_top), (x1, y_top), (x1, y_bot), (x0, y_bot)], close=True,
                          dxfattribs={"layer": L_CHINH})
        ps.add_line((x0, y2), (x1, y2), dxfattribs={"layer": L_PHU})
        x = x0
        yv = (y2 + y_bot) / 2
        for gi, g in enumerate(groups):
            last = gi == len(groups) - 1
            if "cols" in g:
                widths = [c[3] if len(c) > 3 and c[3] else None for c in g["cols"]]
                if None in widths:
                    if not last:
                        raise ValueError("Chỉ nhóm cuối được bỏ bề rộng cột")
                    known = sum(w for w in widths if w)
                    free = (x1 - x - known) / widths.count(None)
                    widths = [w or free for w in widths]
                gw = sum(widths)
                ps.add_line((x, y1), (x + gw, y1), dxfattribs={"layer": L_PHU})
                self._ptext(g["vn"], (x + gw / 2, y_top - 1.8), H_NHO, S_BOLD, "MC")
                if g.get("en"):
                    self._ptext(g["en"], (x + gw / 2, y_top - 4.4), H_NHO, S_ITAL, "MC")
                cx = x
                for (sym, unit, val, *_), w in zip(g["cols"], widths):
                    self._ptext(sym, (cx + w / 2, y1 - 2.0), H_NHO, S_REG, "MC")
                    if unit:
                        self._ptext(unit, (cx + w / 2, y1 - 4.3), H_NHO, S_REG, "MC")
                    self._ptext(str(val), (cx + w / 2, yv), H_VUA, S_BOLD, "MC")
                    cx += w
                    if cx < x + gw - 1e-6:
                        ps.add_line((cx, y1), (cx, y_bot), dxfattribs={"layer": L_PHU})
            else:
                gw = g.get("width") or (x1 - x)
                yt = (y_top + y2) / 2
                self._ptext(g["vn"], (x + gw / 2, yt + 1.3), H_NHO, S_BOLD, "MC")
                if g.get("en"):
                    self._ptext(g["en"], (x + gw / 2, yt - 1.3), H_NHO, S_ITAL, "MC")
                self._ptext(str(g.get("value", "")), (x + gw / 2, yv), H_VUA, S_BOLD, "MC")
            x += gw
            if x < x1 - 1e-6:
                ps.add_line((x, y_top), (x, y_bot), dxfattribs={"layer": L_PHU})
        if x > x1 + 0.01:
            self.warnings.append(f"Bảng rộng {x - x0:.1f} mm, vượt quá {x1 - x0:.1f} mm")
        self.placed.append(("bảng thông số", (x0, y_bot, x1, y_top)))

    # ---- khung tên ----
    def title_block(self, **attrs):
        """Điền khung tên. Tag hợp lệ: xem TB_TAGS. Chữ quá rộng sẽ được nén ngang
        (width factor ≥ 0.6) và ghi cảnh báo."""
        for tag, val in attrs.items():
            tag = tag.upper()
            if tag not in TB_TAGS:
                raise KeyError(f"Không có thuộc tính khung tên '{tag}'. Hợp lệ: {', '.join(TB_TAGS)}")
            a = self.tb.get_attrib(tag)
            a.dxf.text = str(val)
            self._tb_set.add(tag)
            # như bản mẫu: nén ngang tới 0.7, chưa đủ thì hạ cỡ chữ 5.0 -> 3.5 -> 2.5 -> 1.8
            cell = TB_TAGS[tag][1]
            h0 = self._tb_h0.setdefault(tag, a.dxf.height)
            steps = [h for h in (5.0, 3.5, 2.5, 1.8) if h <= h0 + 1e-6]
            a.dxf.height, a.dxf.width = h0, 1.0
            for h in steps:
                need = text_width(str(val), h, a.dxf.style)
                a.dxf.height = h
                if need <= cell:
                    a.dxf.width = 1.0
                    break
                if cell / need >= 0.7:
                    a.dxf.width = round(cell / need, 2)
                    break
            else:
                a.dxf.width = round(max(0.6, cell / need), 2)
                if cell / need < 0.6:
                    self.warnings.append(f"Khung tên {tag}: '{val}' quá dài — rút gọn chữ")

    # ---- kiểm tra ----
    def check(self) -> list[str]:
        """Soát bố cục: hình vượt vùng vẽ, chồng lên nhau, khung tên chưa điền."""
        w = list(self.warnings)
        X0, Y0, X1, Y1 = DRAW_AREA
        for name, (a, b, c, d) in self.placed:
            if a < X0 or b < Y0 or c > X1 or d > Y1:
                w.append(f"'{name}' ra ngoài vùng vẽ ({a:.1f},{b:.1f})-({c:.1f},{d:.1f})")
        for i, (n1, r1) in enumerate(self.placed):
            for n2, r2 in self.placed[i + 1:]:
                if r1[0] < r2[2] - 0.2 and r2[0] < r1[2] - 0.2 and r1[1] < r2[3] - 0.2 and r2[1] < r1[3] - 0.2:
                    w.append(f"'{n1}' chồng lên '{n2}'")
        for tag in TB_TAGS:
            if tag not in self._tb_set and tag not in ("TY_LE", "NGAY_PH", "SO_TO", "PHIEN_BAN"):
                w.append(f"Khung tên chưa điền {tag} (đang là '{self.tb.get_attrib_text(tag)}')")
        return w

    # ---- lưu ----
    def save(self, path, preview=True, dpi=200):
        """Lưu DXF (R2010 như template). preview=True: xuất thêm .png và .pdf cùng tên."""
        path = Path(path)
        path.parent.mkdir(parents=True, exist_ok=True)
        if "NGAY_PH" not in self._tb_set:
            self.title_block(NGAY_PH=_dt.date.today().strftime("%d/%m/%Y"))
        if "TY_LE" not in self._tb_set and self.views:
            scales = {v.scale for v in self.views}
            self.title_block(TY_LE=f"1:{_fmt_scale(scales.pop())}" if len(scales) == 1 else "NHƯ HÌNH / AS SHOWN")
        self.doc.set_modelspace_vport(height=10000)
        self.doc.saveas(str(path))
        import shutil
        shutil.copy2(CTB, path.parent / CTB.name)     # bảng nét in đi kèm bản vẽ
        print(f"Đã lưu {path}  (+ {CTB.name})")
        for m in self.check():
            print("  ! " + m)
        if preview:
            from render import render
            render(path, path.with_suffix(".png"), dpi=dpi)
            render(path, path.with_suffix(".pdf"))
            print(f"Xem trước: {path.with_suffix('.png')}  |  {path.with_suffix('.pdf')}")
        return path


__all__ = [n for n in dir() if n.isupper() or n in ("BanVe", "View", "text_width")]
