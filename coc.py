"""Bộ dựng bản vẽ chuẩn cọc đóng ly tâm PHC/PC theo template Phan Vũ (A3).

Dựng từ script bản vẽ PHC-C1100-D-CO11260000, tham số hoá toàn bộ thông số cọc. Tỷ lệ các hình
tự chọn theo đường kính Do để tờ A3 giữ đúng bố cục của bản mẫu; các khoảng đặt chữ, leader,
ký hiệu được quy ra mm giấy rồi nhân với tỷ lệ của từng hình.

    from coc import build, DEFAULTS
    kq = build({**DEFAULTS, "Do": 1000, ...}, "output/abc")
"""
from __future__ import annotations

import math
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent / "cad"))
from pvcad import *  # noqa: E402,F403

# Thông số mặc định = bản vẽ PHC-C1100 đã duyệt
DEFAULTS = dict(
    TIEN_TO="PHC", LOAI="C",
    Do=1100, Dp=980, Di=820, Dei=820,
    D_PC=12.6, N1=44, D_GC=16, N2=10, L2=1000,
    MCR=1521, MU=3042, FS=8,
    TF=25, T=140, HC=300, TC=6, TC_BT=12,
    W=8, H=18, HW1=4,
    TM=18, TG=20, HW2=18,
    BT_T=12, BT_L=450, BT_H=200,
    VENT=None, VENT_D=21, VENT_K=1.5,     # VENT=None: tự động theo Do (>= 700 mới có lỗ thông hơi)
    BE_TONG=80, L_MAX="", TAI_TC="......",
    TEN_BAN_VE="", TEN_BAN_VE_EN="", SO_HIEU_BV="",
    DON_VI_AP_DUNG="NHÀ MÁY SẢN XUẤT THUỘC PVI", DON_VI_AP_DUNG_EN="PVI MANUFACTURING PLANT",
    TEN_DU_AN="BẢN VẼ CHUẨN - TCVN 7888:2014", TEN_DU_AN_EN="STANDARD DESIGN - TCVN 7888:2014",
    HANG_MUC="CỌC LY TÂM ỨNG SUẤT TRƯỚC", HANG_MUC_EN="PRESTRESSED CONCRETE SPUN PILE",
    NGUOI_TK="HUỲNH MINH PHÚC", NGUOI_KT="TRẦN NGUYỄN CÔNG DANH", NGUOI_PD="LỮ TRIỀU DƯƠNG",
    PHIEN_BAN="R00", SO_TO="01/01", NGAY_PH="",
)

DEBUG = False
VENT_MIN_DO = 700          # cọc đóng: từ D700 trở lên mới cần lỗ thông hơi

# Thông số mẫu các cọc đã dựng bản vẽ
PRESETS = {
    "PHC-C1100": dict(DEFAULTS),
    "PHC-C1200": {**DEFAULTS, "Do": 1200, "Dp": 1080, "Di": 900, "Dei": 900, "N1": 52,
                  "MCR": 1962, "MU": 3924, "TF": 25, "T": 150, "W": 9, "H": 20, "HW1": 4},
}

_STD_SCALES = (5, 10, 15, 20, 25, 30, 40, 50, 100)


def _scale_for(size_real, target_paper):
    """Tỷ lệ nhỏ nhất trong dãy chuẩn để size_real / tỷ lệ <= target_paper (mm giấy)."""
    for s in _STD_SCALES:
        if size_real / s <= target_paper:
            return s
    return _STD_SCALES[-1]


def _num(v):
    """Ghi số gọn: 12.6 -> '12.6', 16.0 -> '16'."""
    if isinstance(v, float) and v.is_integer():
        return str(int(v))
    return str(v)


class LoiThongSo(ValueError):
    pass


def normalize(p: dict) -> dict:
    """Ép kiểu, điền giá trị suy ra, kiểm tra hợp lệ. Trả dict thông số đầy đủ."""
    q = {**DEFAULTS, **{k: v for k, v in p.items() if v is not None and v != ""}}
    if "VENT" in p:
        q["VENT"] = p["VENT"]
    floats = ("Do", "Dp", "Di", "Dei", "D_PC", "D_GC", "L2", "MCR", "MU", "FS", "TF", "T", "HC", "TC", "TC_BT",
              "W", "H", "HW1", "TM", "TG", "HW2", "BT_T", "BT_L", "BT_H", "VENT_D", "VENT_K", "BE_TONG")
    errs = []
    for k in floats:
        try:
            x = float(q[k])
            q[k] = int(x) if x.is_integer() else x
        except (TypeError, ValueError):
            errs.append(f"{k}: '{q[k]}' không phải là số")
    for k in ("N1", "N2"):
        try:
            q[k] = int(float(q[k]))
        except (TypeError, ValueError):
            errs.append(f"{k}: '{q[k]}' không phải là số nguyên")
    if errs:
        raise LoiThongSo("; ".join(errs))
    Do, Dp, Di = q["Do"], q["Dp"], q["Di"]
    chk = [
        (300 <= Do <= 1500, "Do phải trong khoảng 300 – 1500 mm"),
        (Di < Dp < Do, "Phải có Di < Dp < Do"),
        (q["Dei"] <= Dp, "Dei phải nhỏ hơn Dp"),
        (4 <= q["N1"] <= 120, "N1 phải từ 4 đến 120 thanh"),
        (0 <= q["N2"] <= 60, "N2 phải từ 0 đến 60 thanh"),
        ((Do - Dp) / 2 > q["D_PC"], "Lớp bê tông bảo vệ quá mỏng: (Do - Dp)/2 phải lớn hơn ØPC"),
        (q["TC"] < q["H"] < q["T"], "Phải có tc < h < T"),
        (1 + q["W"] < q["TF"] - 5, "Phải có 1 + w < Tf - 5 (mép vát nằm trên mặt bích)"),
        (q["T"] <= (Do - Di) / 2 + 1e-6, "Bề rộng mặt bích T không được lớn hơn thành cọc (Do - Di)/2"),
        (q["HC"] > q["TF"] + 20, "Chiều cao măng xông hc phải lớn hơn Tf + 20"),
        (q["L2"] > q["TF"], "L2 phải lớn hơn Tf"),
        (q["TM"] < Do / 5, "Tm phải nhỏ hơn chiều cao mũi Do/5"),
    ]
    bad = [m for ok, m in chk if not ok]
    if bad:
        raise LoiThongSo("; ".join(bad))
    if q["VENT"] in (None, "", "auto"):
        q["VENT"] = Do >= VENT_MIN_DO
    else:
        q["VENT"] = q["VENT"] in (True, 1, "1", "true", "True", "on", "yes")
    ten = f"{q['TIEN_TO']}-{q['LOAI']}{_num(Do)}"
    q["TEN_BAN_VE"] = q["TEN_BAN_VE"] or f"CỌC ĐÓNG {ten}"
    q["TEN_BAN_VE_EN"] = q["TEN_BAN_VE_EN"] or f"DRIVEN SPUN PILE {ten}"
    if not q["SO_HIEU_BV"]:
        raise LoiThongSo("Chưa nhập số hiệu bản vẽ")
    return q


def goi_y_so_hieu(tien_to, loai, Do, nam=26):
    """Gợi ý số hiệu theo mẫu đã dùng: PHC-C1100-D-CO11260000."""
    return f"{tien_to}-{loai}{_num(Do)}-D-CO{int(Do) // 100:02d}{nam:02d}0000"


# ---------------------------------------------------------------------------
class _ThieuCho(Exception):
    """Bố cục thiếu chiều cao: dựng lại với tỷ lệ mặt cắt lớn hơn một bậc."""


def build(params: dict, out_dir, dpi=200) -> dict:
    """Dựng bản vẽ. Trả về {'dxf', 'pdf', 'png': Path, 'warnings': [...], 'params': dict}."""
    p = normalize(params)
    # thiếu chỗ thì thu nhỏ dần: hình chiếu trước, rồi mặt cắt (eb, sb = số bậc tỷ lệ tăng thêm)
    for bump in ((0, 0), (1, 0), (0, 1), (1, 1), (0, 2), (1, 2)):
        try:
            return _build(p, out_dir, dpi, bump)
        except _ThieuCho:
            continue
    return _build(p, out_dir, dpi, (2, 2), force=True)


def _build(p: dict, out_dir, dpi, bump, force=False) -> dict:
    out_dir = Path(out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)

    Do, Dp, Di, Dei = p["Do"], p["Dp"], p["Di"], p["Dei"]
    Tbt = (Do - Di) / 2
    Tbt = int(Tbt) if float(Tbt).is_integer() else Tbt
    LOAI = p["LOAI"]
    D_PC, N1 = p["D_PC"], p["N1"]
    D_GC, N2, L2 = p["D_GC"], p["N2"], p["L2"]
    MCR, MU, FS = p["MCR"], p["MU"], p["FS"]
    TF, T = p["TF"], p["T"]
    HC, TC, TC_BT = p["HC"], p["TC"], p["TC_BT"]
    W, H, HW1 = p["W"], p["H"], p["HW1"]
    TM, TG, HW2 = p["TM"], p["TG"], p["HW2"]
    BT = (p["BT_T"], p["BT_L"], p["BT_H"])
    H_MUI = Do / 5
    VENT_ON = p["VENT"]
    VENT_D = p["VENT_D"]
    VENT = p["VENT_K"] * Do
    HAS_GC = N2 > 0

    R, Rp, Ri = Do / 2, Dp / 2, Di / 2
    Y_PC = Rp
    Y_GC = Rp - D_PC / 2 - D_GC / 2 - 4

    # --- tỷ lệ theo Do (bản mẫu D1100: hình chiếu 1:50, mặt cắt 1:40, hàn nối 1:20) ---
    # hình chiếu đoạn cọc: chọn tỷ lệ cho Do trên giấy gần 24 mm nhất (D1100 -> 1:50 như bản mẫu)
    ES = (10, 15, 20, 25, 30, 40, 50, 100)
    sE = min(ES, key=lambda s: (abs(Do / s - 24), s))
    sE = ES[min(ES.index(sE) + bump[0], len(ES) - 1)]
    sS = _STD_SCALES[min(_STD_SCALES.index(_scale_for(Do, 30)) + bump[1], len(_STD_SCALES) - 1)]                       # mặt cắt / hướng nhìn: Ø ~ 25–30 mm giấy
    sH = max(_scale_for(2 * R, 60), _scale_for(2 * (HC + 100), 45))   # hàn nối cọc
    s1 = max(5, _scale_for(TF + HC + 15, 70))     # chi tiết 1
    kE, kS, kH = sE / 50, sS / 40, sH / 20        # hệ số quy đổi khoảng chữ so với bản mẫu

    # hình chiếu: chiều dài sơ đồ cố định trên giấy (248 mm như bản mẫu)
    LD = 248 * sE
    XB = LD / 2
    GAP = 1.5 * sE
    Z_END = 2 * Do
    X_L5 = math.ceil(max(0.306 * LD, 3 * Do + 6 * sE) / 50) * 50
    Z_DBL = (X_L5 - Do, X_L5 + Do)
    if Z_DBL[1] > XB - GAP - 2 * sE:
        LD = 2 * (Z_DBL[1] + GAP + 4 * sE)
        XB = LD / 2

    FS_TXT = f"Ø{_num(FS)}"
    T_END = f"2{FS_TXT} a50, L=2Do={Z_END:.0f} (*)"
    T_A80 = f"{FS_TXT} a80"
    T_DBL = f"2{FS_TXT} a80, L=2Do (**)"
    TC_TXT = f"{_num(TC)}({_num(TC_BT)})"

    bv = BanVe()

    XS = TF - 5
    FW1 = [(TF, -TC), (TF + HW1, -TC), (TF, -TC - HW1)]

    def flange_pieces(yb):
        return [[(0, yb), (0, -H), (1, -H), (1 + W, 0), (XS, 0), (XS, -TC), (TF, -TC), (TF, yb)]]

    def weld_hatch(v, pts):
        v.polyline(pts, closed=True, layer=L_PHU)
        v.hatch([pts], "ANSI37", scale=0.06 * v.scale)

    D0 = -(R / sS + 4)
    SM = (1.5 if Do / sS <= 28 else 0.625) * sS     # ký hiệu mặt cắt E/F: hình lớn thì kéo sát lại

    def ring_points(r, n, start=90.0):
        return [(r * math.cos(math.radians(start + 360 * i / n)), r * math.sin(math.radians(start + 360 * i / n)))
                for i in range(n)]

    def arc_pts(r, a0, a1, n=24):
        return [(r * math.cos(math.radians(a0 + (a1 - a0) * i / n)),
                 r * math.sin(math.radians(a0 + (a1 - a0) * i / n))) for i in range(n + 1)]

    PAIR = 0.3 * sE
    N_SYM = 3
    ZONES = [(0, Z_END, 50, True), (Z_END, Z_DBL[0], 80, False), (Z_DBL[0], Z_DBL[1], 80, True),
             (Z_DBL[1], LD - Z_DBL[1], 80, False), (LD - Z_DBL[1], LD - Z_DBL[0], 80, True),
             (LD - Z_DBL[0], LD - Z_END, 80, False), (LD - Z_END, LD, 50, True)]

    def spiral_symbolic(zones, lo, hi, gap=None, pair=PAIR):
        xs = []
        for a, b, pitch, dbl in zones:
            for k in range(N_SYM):
                for x in (a + pitch / 2 + k * pitch, b - pitch / 2 - k * pitch - (pair if dbl else 0)):
                    if a < x < b:
                        xs += [x, x + pair] if dbl else [x]
        xs = sorted(set(round(x, 1) for x in xs))
        return [x for x in xs if lo <= x <= hi and not (gap and gap[0] <= x <= gap[1])]

    # ------------------------------------------------------------------ hình chiếu
    def elevation(tip: bool):
        v = bv.view(scale=sE)
        left, right = (0, XB - GAP), (XB + GAP, LD)
        for a, b in (left, right):
            v.line((a, R), (b, R))
            v.line((a, -R), (b, -R))
        v.line((0, -R), (0, R))
        v.line((LD, -R), (LD, R))
        for xg in (XB - GAP, XB + GAP):
            v.break_line((xg, -R - 1.2 * sE), (xg, R + 1.2 * sE), amp=1.0, waves=3)
        v.centerline((0, 0), (LD + (H_MUI if tip else 0), 0))
        for a, b in (left, right):
            v.line((max(a, TF), Y_PC), (min(b, LD - TF), Y_PC), L_THEP)
        if HAS_GC:
            for a, b in ((TF, L2), (LD - L2, LD - TF)):
                v.line((a, Y_GC), (b, Y_GC), L_THEP)
        for x in spiral_symbolic(ZONES, TF + 15, LD - TF - 15, gap=(XB - GAP - 0.6 * sE, XB + GAP + 0.6 * sE)):
            v.line((x, 0), (x, Y_PC), L_THEP)
        for xe in (TF, HC, LD - TF, LD - HC):
            v.line((xe, -R), (xe, 0), L_PHU)
        if tip:
            v.rect(LD, -(R - H), TM, 2 * (R - H))
            v.polyline([(LD + TM, R - H), (LD + H_MUI, 0), (LD + TM, -(R - H))])
            v.view_arrow((LD + H_MUI + 2.4 * sE, 0), "F", look=(-1, 0))
        else:
            v.view_arrow((LD + 2.4 * sE, 0), "E", look=(-1, 0))
            if VENT_ON:
                v.rect(VENT - VENT_D / 2, -R, VENT_D, Tbt, L_KHUAT)
                yv = -R + 3 * sE
                v.leader([(VENT, -R + 1.4 * sE), (VENT + 5 * sE, yv), (VENT + 41 * sE, yv)],
                         [f"2 LỖ THÔNG HƠI D{_num(VENT_D)}, CÁCH ĐẦU {_num(p['VENT_K'])}Do",
                          f"2 VENT HOLES D{_num(VENT_D)} @{_num(p['VENT_K'])}Do"])
        v.view_arrow((-2.4 * sE, 0), "E", look=(1, 0))
        x4, x1 = 0.27 * Z_END, Z_DBL[0] - 0.15 * (Z_DBL[0] - Z_END)
        for xs, lab, lk in ((x4, "4", (-1, 0)), (x1, "1", (-1, 0)), (LD - x4, "4", (1, 0))):
            v.section_pair((xs, R + 0.8 * sE), (xs, -R - 0.8 * sE), lab, look=lk)
        pts = [0, Z_END, Z_DBL[0], Z_DBL[1], LD - Z_DBL[1], LD - Z_DBL[0], LD - Z_END, LD]
        v.dim_chain([(q, R) for q in pts], offset=7,
                    texts=[T_END, T_A80, T_DBL, T_A80, T_DBL, T_A80, T_END])
        yt = -R - 6.4 * sE                         # chữ L/5 lệch về phía đầu cọc, tránh ký hiệu mặt cắt 1
        v.dim((0, -R), (X_L5, -R), offset=-8, text="L/5", text_at=(0.35 * X_L5, yt))
        v.dim((LD - X_L5, -R), (LD, -R), offset=-8, text="L/5", text_at=(LD - 0.35 * X_L5, yt))
        v.dim((0, -R), (LD, -R), offset=-13, text="L")
        if HAS_GC:
            xg = LD - 0.75 * L2
            yg = -R + 5.8 * sE
            v.leader([(xg, Y_GC), (xg - 4 * sE, yg), (xg - 39 * sE, yg)], [f"N2 = {N2}Ø{_num(D_GC)}, L={_num(L2)}"])
        return v

    v_tren = elevation(tip=False)
    v_mui = elevation(tip=True)

    # ------------------------------------------------------------------ HƯỚNG NHÌN E
    vE = bv.view(scale=sS)
    vE.circle((0, 0), R)
    vE.circle((0, 0), Ri)
    for q in ring_points(Rp, N1):
        vE.circle(q, 0.91 * D_PC, L_CHINH)
        vE.circle(q, D_PC / 2 + 0.7, L_CHINH)
    vE.center_mark((0, 0), R)
    vE.dim((0, -Dei / 2), (0, Dei / 2), offset=D0)
    vE.dim((0, -Rp), (0, Rp), offset=D0 - 5)
    vE.dim((0, -R), (0, R), offset=D0 - 10)
    vE.section_pair((0, R + SM), (0, -R - SM), "2", look=(1, 0))
    hp = ring_points(Rp, N1)[int(N1 * 0.62)]
    vE.leader([hp, (0.69 * R, -R - 3 * sS), (0.69 * R + 13 * sS, -R - 3 * sS)], [f"N1 = {N1} LỖ / HOLES"])

    # MẶT CẮT 2-2
    v22 = bv.view(scale=sS)
    XL = HC + 3.75 * sS
    v22.polyline([(0, -R), (XL, -R)])
    v22.polyline([(0, R), (XL, R)])
    v22.line((0, -R), (0, R))
    v22.rect(0, Ri, TF, R - Ri)
    v22.hatch([[(0, Ri), (TF, Ri), (TF, R), (0, R)]], "ANSI31")
    v22.line((0, R - TC), (HC, R - TC))
    v22.line((TF, Ri), (XL, Ri))
    v22.hatch([[(TF, Ri), (XL, Ri), (XL, R - TC), (TF, R - TC)]], "AR-CONC")
    v22.line((TF, Y_PC), (XL, Y_PC), L_THEP)
    if HAS_GC:
        v22.line((TF, Y_GC), (XL, Y_GC), L_THEP)
    for xe in (TF, HC):
        v22.line((xe, -R), (xe, 0), L_PHU)
    v22.break_line((XL, -R - sS), (XL, R + sS), amp=1.0, waves=2)
    v22.centerline((0, 0), (XL, 0))
    v22.dim((0, 0), (0, Rp), offset=-5)
    v22.dim((0, 0), (0, R), offset=-10)
    v22.dim((XL, Ri), (XL, R), offset=6)
    v22.leader([(HC * 0.8, R - TC / 2), (HC * 0.8 + 3 * sS, R + 5.5 * sS), (HC * 0.8 + 11.5 * sS, R + 5.5 * sS)],
               [f"tc={TC_TXT}"])

    # HƯỚNG NHÌN F
    vF = bv.view(scale=sS)
    vF.circle((0, 0), R)
    vF.circle((0, 0), Ri, L_KHUAT)
    RF = R - H
    for ang in (30, 90, 150):
        c, s = math.cos(math.radians(ang)), math.sin(math.radians(ang))
        n = (-s * TG / 2, c * TG / 2)
        for sg in (1, -1):
            vF.line((-RF * c + sg * n[0], -RF * s + sg * n[1]), (RF * c + sg * n[0], RF * s + sg * n[1]))
        k = 1.5 * sS
        while k < RF:
            for sd in (1, -1):
                for sg in (1, -1):
                    bx, by = sd * k * c + sg * n[0], sd * k * s + sg * n[1]
                    vF.line((bx, by), (bx + sg * n[0] * 1.6, by + sg * n[1] * 1.6), L_PHU)
            k += 1.125 * sS
    vF.dim((0, -RF), (0, RF), offset=D0, text="Do-2h=<>")
    vF.dim((0, -R), (0, R), offset=D0 - 5)
    vF.section_pair((0, R + SM), (0, -R - SM), "3", look=(1, 0))
    pw = (RF * 0.75 * math.cos(math.radians(30)), RF * 0.75 * math.sin(math.radians(30)) + TG / 2)
    yw = R + (2.25 if Do / sS <= 28 else 0.9) * sS
    vF.leader([pw, (0.87 * R, yw), (0.87 * R + 10.5 * sS, yw)], ["HÀN GÓC / FILLET WELD", f"hw2={_num(HW2)}"])
    pf = (RF * 0.6 * math.cos(math.radians(-30)), RF * 0.6 * math.sin(math.radians(-30)))
    vF.leader([pf, (R + 1.25 * sS, -R - 0.25 * sS), (R + 8.75 * sS, -R - 0.25 * sS)],
              [f"6 CÁNH @60°, Tg={_num(TG)}", "6 FINS @60°"])

    # MẶT CẮT 3-3
    v33 = bv.view(scale=sS)
    XL3 = -10 * sS
    v33.line((XL3, R), (0, R))
    v33.line((XL3, -R), (0, -R))
    v33.line((0, -R), (0, R))
    v33.rect(-TF, Ri, TF, R - Ri)
    v33.hatch([[(-TF, Ri), (0, Ri), (0, R), (-TF, R)]], "ANSI31")
    v33.line((XL3, Ri), (-TF, Ri))
    v33.hatch([[(XL3, Ri), (-TF, Ri), (-TF, R), (XL3, R)]], "AR-CONC")
    v33.line((XL3, Y_PC), (-TF, Y_PC), L_THEP)
    if HAS_GC:
        v33.line((XL3, Y_GC), (-TF, Y_GC), L_THEP)
    v33.line((-TF, -R), (-TF, 0), L_PHU)
    v33.rect(0, -RF, TM, 2 * RF)
    v33.hatch([[(0, -RF), (TM, -RF), (TM, RF), (0, RF)]], "ANSI31")
    v33.polyline([(TM, RF), (H_MUI, 0), (TM, -RF)])
    v33.break_line((XL3, -R - sS), (XL3, R + sS), amp=1.0, waves=2)
    v33.centerline((XL3, 0), (H_MUI, 0))
    v33.dim((XL3, -R), (XL3, R), offset=-5)
    v33.dim((0, R), (H_MUI, R), offset=4, text="Do/5=<>")
    v33.leader([(TM / 2, -RF + sS), (3.5 * sS, -R - 2.75 * sS), (10 * sS, -R - 2.75 * sS)], [f"Tm={_num(TM)}"])
    v33.leader([(TM + 0.3 * (H_MUI - TM), RF * 0.6), (10 * sS, 0.76 * R), (22.5 * sS, 0.76 * R)],
               [f"CÁNH / FIN Tg={_num(TG)}"])
    v33.leader([(TM, -RF * 0.4), (10 * sS, -0.76 * R), (27.5 * sS, -0.76 * R)],
               ["HÀN GÓC / FILLET WELD", f"hw2={_num(HW2)}"])

    # MẶT CẮT 1-1 và 4-4
    R_GC = Rp - D_PC / 2 - D_GC / 2 - 4

    def section_ring(v, with_gc):
        v.circle((0, 0), R)
        v.circle((0, 0), Ri)
        for q in ring_points(Rp, N1):
            v.rebar(q, D_PC)
        v.circle((0, 0), Rp + D_PC / 2 + FS / 2, L_THEP)
        if with_gc:
            for q in ring_points(R_GC, N2, start=90 + 180 / N2):
                v.rebar(q, D_GC)
        v.center_mark((0, 0), R)
        v.dim((0, -Ri), (0, Ri), offset=D0)
        v.dim((0, -Rp), (0, Rp), offset=D0 - 5)
        v.dim((0, -R), (0, R), offset=D0 - 10)
        q = ring_points(Rp, N1)[N1 - max(1, round(N1 * 5 / 44))]
        yl = R + 4 * sS
        v.leader([q, (q[0] + 4 * sS, yl), (q[0] + 22.5 * sS, yl)], [f"N1 = {N1}Ø{_num(D_PC)}"])
        if with_gc:
            g = ring_points(R_GC, N2, start=90 + 180 / N2)[1]
            v.leader([g, (-3.75 * sS, yl), (-22.5 * sS, yl)], [f"N2 = {N2}Ø{_num(D_GC)}, L={_num(L2)}"])

    v11 = bv.view(scale=sS)
    section_ring(v11, False)
    v44 = bv.view(scale=sS)
    section_ring(v44, HAS_GC)

    # ------------------------------------------------------------------ HÀN NỐI VÀ BẢN TÁP
    DA = math.degrees(BT[1] / (R + BT[0] / 2)) / 2
    vHN = bv.view(scale=sH)
    YH = max(HC + 5 * sH, 20 * sH)
    HEP = Ri / sH < 16                            # lòng cọc hẹp: ghi chú đặt ra ngoài bên trái
    vHN.line((-R, -YH), (-R, YH))
    vHN.line((R, -YH), (R, YH))
    vHN.line((-Ri, -YH), (-Ri, YH))
    vHN.centerline((0, -YH), (0, YH), extend=1.5)
    for sg in (1, -1):
        plate = [(-R + H, 0), (-Ri, 0), (-Ri, sg * TF), (-R, sg * TF), (-R, sg * W)]
        vHN.polyline(plate, closed=True)
        vHN.hatch([plate], "ANSI31")
        vHN.line((-R + TC, sg * TF), (-R + TC, sg * HC))
        vHN.line((-R, sg * HC), (-R + TC, sg * HC))
        conc = [(-R + TC, sg * TF), (-Ri, sg * TF), (-Ri, sg * YH), (-R, sg * YH), (-R, sg * HC), (-R + TC, sg * HC)]
        vHN.hatch([conc], "AR-CONC")
        bars = [(-Rp, D_PC)] + ([(-R_GC, D_GC)] if HAS_GC else [])
        for xc, d in bars:
            vHN.line((xc - d / 2, sg * TF), (xc - d / 2, sg * YH), L_THEP)
            vHN.line((xc + d / 2, sg * TF), (xc + d / 2, sg * YH), L_THEP)
        xs = -(Rp + D_PC / 2 + FS / 2)
        for y in [TF + 30 + k * 50 for k in range(N_SYM)] + [YH - 3 * sH - k * 50 for k in range(2)]:
            for dy in (0, 15):
                if y + dy < YH - sH:
                    vHN.rebar((xs, sg * (y + dy)), FS)
        vHN.line((0, sg * HC), (R, sg * HC), L_PHU)
        vHN.break_line((-R - 2 * sH, sg * YH), (R + 2 * sH, sg * YH), amp=1.0, waves=3)
    for x0 in (-R - BT[0], R):
        pc = [(x0, -BT[2] / 2), (x0 + BT[0], -BT[2] / 2), (x0 + BT[0], BT[2] / 2), (x0, BT[2] / 2)]
        vHN.polyline(pc, closed=True)
        vHN.hatch([pc], "ANSI31", scale=0.1 * sH)
    bw = R * math.sin(math.radians(DA))
    pf = [(0, -BT[2] / 2), (bw, -BT[2] / 2), (bw, BT[2] / 2), (0, BT[2] / 2)]
    vHN.polyline(pf)
    vHN.hatch([pf], "ANSI31")
    HF = sH

    def weld(pts):
        vHN.polyline(pts, closed=True, layer=L_PHU)
        vHN.hatch([pts], "ANSI37", scale=0.06 * vHN.scale)

    yb = BT[2] / 2
    weld([(0, yb), (bw + HF, yb), (bw + HF, yb + HF), (0, yb + HF)])
    weld([(0, -yb), (bw + HF, -yb), (bw + HF, -yb - HF), (0, -yb - HF)])
    weld([(bw, -yb), (bw + HF, -yb), (bw + HF, yb), (bw, yb)])
    for sx in (-1, 1):
        for sg in (1, -1):
            weld([(sx * R, sg * yb), (sx * (R + BT[0]), sg * yb), (sx * R, sg * (yb + BT[0] + 8))])
    weld([(-R, W), (-R + H, 0), (-R, -W)])
    weld([(bw + HF, -W), (R, -W), (R, W), (bw + HF, W)])
    yl = -(yb + 6.75 * sH)
    vHN.leader([(bw + HF / 2, -2 * sH), (bw + HF / 2 + 0.5 * sH, yl), (bw + HF / 2 + 0.55 * sH, yl)],
               ["HÀN GÓC", "FILLET WELD"])
    for sg in (1, -1):
        vHN.line((0, sg * W), (bw, sg * W), L_KHUAT)
        vHN.line((bw, sg * W), (R, sg * W))
    xt, al = (R + BT[0] + 2 * sH, "ML") if HEP else (-Ri / 2, "MC")
    vHN.text("ĐOẠN TRÊN", (xt, YH - 3.25 * sH), H_NHO, S_ITAL, al)
    vHN.text("UPPER SEG.", (xt, YH - 5.25 * sH), H_NHO, S_ITAL, al)
    vHN.text("ĐOẠN DƯỚI", (xt, -YH + 5.25 * sH), H_NHO, S_ITAL, al)
    vHN.text("LOWER SEG.", (xt, -YH + 3.25 * sH), H_NHO, S_ITAL, al)
    t_bw = ["HÀN ĐỐI ĐẦU", "BUTT WELD", f"h=2w+2={_num(2 * W + 2)}"]
    if HEP:
        vHN.leader([(-R + H / 2, W / 2), (-R - BT[0] - 2 * sH, yb + 5 * sH), (-R - 20 * sH, yb + 5 * sH)], t_bw)
    else:
        vHN.leader([(-R + H / 2, 0), (-Ri + 2 * sH, 3 * sH), (-2 * sH, 3 * sH)], t_bw)
    vHN.dim((R + BT[0], -BT[2] / 2), (R + BT[0], BT[2] / 2), offset=4)
    ylb = -(yb + 5.75 * sH)
    t_bt = ["BẢN TÁP", "SPLICE PLATE", f"4-{_num(BT[0])}x{_num(BT[1])}x{_num(BT[2])}"]
    if HEP:
        vHN.leader([(-R - BT[0] / 2, -3.5 * sH), (-R - BT[0] - 2 * sH, ylb), (-R - 20 * sH, ylb)], t_bt)
    else:
        vHN.leader([(-R - BT[0] / 2, -3.5 * sH), (-Ri + 2.5 * sH, ylb), (-Ri + 2.55 * sH, ylb)], t_bt)

    # BỐ TRÍ BẢN TÁP
    vBT = bv.view(scale=sS)
    vBT.circle((0, 0), R)
    vBT.circle((0, 0), Ri)
    for q in ring_points(Rp, N1):
        vBT.circle(q, 0.91 * D_PC, L_THEP)
    for ac in (0, 90, 180, 270):
        pts = arc_pts(R + BT[0], ac - DA, ac + DA) + list(reversed(arc_pts(R, ac - DA, ac + DA)))
        vBT.polyline(pts, closed=True)
        vBT.hatch([pts], "SOLID", layer=L_CHINH)
    vBT.center_mark((0, 0), R + BT[0])
    vBT.dim((0, -R), (0, R), offset=-((R + BT[0]) / sS + 4))
    pa = (math.cos(math.radians(90 - DA / 2)) * (R + 6), math.sin(math.radians(90 - DA / 2)) * (R + 6))
    vBT.leader([pa, (pa[0] + 5 * sS, R + 5 * sS), (pa[0] + 22.5 * sS, R + 5 * sS)],
               ["BẢN TÁP / SPLICE PLATE", f"Hh={_num(BT[0])}, L={_num(BT[1])}"])

    # ------------------------------------------------------------------ CHI TIẾT A (1:2)
    vA = bv.view(scale=2)
    YB, XR = -max(36, H + 18), TF + 30
    for pl in flange_pieces(YB):
        vA.polyline(pl, closed=True)
        vA.hatch([pl], "ANSI31")
    sk = [(XS, 0), (XR, 0), (XR, -TC), (XS, -TC)]
    vA.polyline(sk, closed=True)
    vA.hatch([sk], "ANSI31", scale=0.25)
    weld_hatch(vA, FW1)
    vA.line((TF, YB), (XR, YB))
    vA.hatch([[(TF, YB), (XR, YB), (XR, -TC), (TF + HW1, -TC), (TF, -TC - HW1)]], "AR-CONC")
    vA.break_line((-3, YB), (XR + 3, YB), amp=0.8, waves=2)
    vA.break_line((XR, YB), (XR, 3), amp=0.8, waves=2)
    vA.dim((0, -H), (0, 0), offset=-5, text="h=<>")
    vA.dim((1, 0), (1 + W, 0), offset=6, text="w=<>")
    vA.dim((0, -H), (1, -H), offset=H / vA.scale + 2.5, text="1", text_at=(-4, 5 + 3.4))
    vA.dim((0, YB), (TF, YB), offset=-5, text="Tf=<>")
    yA = (YB - H) / 2 - 1
    vA.leader([(XR - 15, -TC / 2), (XR + 6, 16), (XR + 40, 16)], [f"MĂNG XÔNG tc={TC_TXT}", "SKIRT"])
    vA.leader([(TF + 1.2, -TC - 1.2), (XR + 6, -6), (XR + 40, -6)], [f"HÀN GÓC hw1={_num(HW1)}", "FILLET WELD"])
    vA.leader([(TF / 2 + 2, yA), (XR + 6, YB + 10), (XR + 40, YB + 10)], [f"MẶT BÍCH Tf={_num(TF)}", "END PLATE"])

    # ------------------------------------------------------------------ CHI TIẾT 1
    v1 = bv.view(scale=s1)
    k1 = s1 / 5
    XR1 = XS + HC + 15
    yp = -(R - Rp)
    CB_R = max(D_PC * 0.95, D_PC / 2 + 3)
    CB_D = min(10, TF * 0.4)
    dh = D_PC / 2 + 0.5
    up = [(0, yp + CB_R), (0, -H), (1, -H), (1 + W, 0), (XS, 0), (XS, -TC), (TF, -TC),
          (TF, yp + dh), (CB_D, yp + dh), (CB_D, yp + CB_R)]
    lo = [(0, -T), (TF, -T), (TF, yp - dh), (CB_D, yp - dh), (CB_D, yp - CB_R), (0, yp - CB_R)]
    for pl in (up, lo):
        v1.polyline(pl, closed=True)
        v1.hatch([pl], "ANSI31")
    v1.rect(1.5, yp - CB_R + 2, CB_D - 2.5, 2 * CB_R - 4, L_THEP)
    skr = [(XS, 0), (XS + HC, 0), (XS + HC, -TC), (XS, -TC)]
    v1.polyline(skr, closed=True)
    v1.hatch([skr], "ANSI31", scale=0.12 * s1)
    weld_hatch(v1, FW1)
    v1.line((XS + HC, 0), (XR1, 0))
    v1.line((TF, -T), (XR1, -T))
    v1.line((CB_D - 1, yp + D_PC / 2), (XR1, yp + D_PC / 2), L_THEP)
    v1.line((CB_D - 1, yp - D_PC / 2), (XR1, yp - D_PC / 2), L_THEP)
    yg = yp - D_PC / 2 - D_GC / 2 - 6
    ypt, ypb = yp + D_PC / 2, yp - D_PC / 2
    regs = [[(TF, -TC - HW1), (TF + HW1, -TC), (XS + HC, -TC), (XS + HC, 0), (XR1, 0), (XR1, ypt), (TF, ypt)]]
    if HAS_GC:
        v1.line((TF, yg + D_GC / 2), (XR1, yg + D_GC / 2), L_THEP)
        v1.line((TF, yg - D_GC / 2), (XR1, yg - D_GC / 2), L_THEP)
        for sg in (1, -1):
            weld_hatch(v1, [(TF, yg + sg * D_GC / 2), (TF + 5, yg + sg * D_GC / 2),
                            (TF, yg + sg * (D_GC / 2 + 5))])
        ygt, ygb = yg + D_GC / 2, yg - D_GC / 2
        regs += [[(TF, ypb), (XR1, ypb), (XR1, ygt), (TF, ygt)], [(TF, ygb), (XR1, ygb), (XR1, -T), (TF, -T)]]
    else:
        regs += [[(TF, ypb), (XR1, ypb), (XR1, -T), (TF, -T)]]
    for reg in regs:
        v1.hatch([reg], "AR-CONC")
    v1.hatch([[(CB_D - 1, ypt), (XR1, ypt), (XR1, ypb), (CB_D - 1, ypb)]], "SOLID")
    v1.hatch([[(1.5, yp - CB_R + 2), (CB_D - 1, yp - CB_R + 2), (CB_D - 1, yp + CB_R - 2),
               (1.5, yp + CB_R - 2)]], "SOLID")
    if HAS_GC:
        v1.hatch([[(TF, ygt), (XR1, ygt), (XR1, ygb), (TF, ygb)]], "SOLID")
    x = TF + 30
    while x < XR1 - 10:
        v1.line((x, yp + D_PC / 2 + FS), (x + 12, -T + 15), L_THEP)
        x += 50
    v1.break_line((XR1, -T - 3 * k1 * 5), (XR1, 3 * k1 * 5), amp=1.0, waves=2)
    v1.detail_callout((TF / 2 + 2, -8), 5.2 * s1, "A")
    v1.dim((XS, 0), (XS + HC, 0), offset=7, text="hc=<>")
    v1.dim((0, -T), (0, 0), offset=-6, text="T=<>")
    yl1 = -T - 4.4 * s1
    v1.leader([(0.76 * XR1, yp), (0.69 * XR1, yl1), (0.9 * XR1, yl1)], [f"N1 Ø{_num(D_PC)}"])
    if HAS_GC:
        v1.leader([(0.6 * XR1, yg), (0.51 * XR1, yl1), (0.18 * XR1, yl1)], [f"N2 Ø{_num(D_GC)}, L={_num(L2)}"])
    v1.leader([(TF + 1.2, -TC - 1.2), (TF + 7 * s1, 3.2 * s1), (TF + 27 * s1, 3.2 * s1)],
              [f"HÀN GÓC / FILLET WELD hw1={_num(HW1)}"])

    # ------------------------------------------------------------------ CHI TIẾT ĐẦU ĐOẠN CỌC
    vD = bv.view(scale=sE)
    XD = max(56 * sE, Z_END + 6 * sE)
    vD.line((0, R), (XD, R))
    vD.line((0, -R), (XD, -R))
    vD.line((0, -R), (0, R))
    vD.break_line((XD, -R - sE), (XD, R + sE), amp=1.0, waves=3)
    vD.centerline((0, 0), (XD, 0))
    vD.line((TF, Y_PC), (XD, Y_PC), L_THEP)
    if HAS_GC:
        vD.line((TF, Y_GC), (min(L2, XD), Y_GC), L_THEP)
    for x in spiral_symbolic([(0, Z_END, 50, True), (Z_END, XD + 40 * sE, 80, False)], TF + 15, XD - 0.8 * sE):
        vD.line((x, 0), (x, Y_PC), L_THEP)
    for xe in (TF, HC):
        vD.line((xe, -R), (xe, 0), L_PHU)
    vD.detail_callout((1.2 * sE, R - 0.8 * sE), 2.8 * sE, "1")
    vD.dim((0, 0), (0, Rp), offset=-5, text="Dp/2=<>")
    vD.dim((0, -R), (0, R), offset=-11)
    vD.dim((0, -R), (Z_END, -R), offset=-6, text=T_END)
    vD.dim((Z_END, -R), (XD, -R), offset=-6, text=T_A80)
    yD = R + 5.2 * sE
    vD.leader([(XD - 18 * sE, Y_PC), (XD - 15 * sE, yD), (XD - 2 * sE, yD)], [f"N1 Ø{_num(D_PC)}"])
    if HAS_GC:
        xg = min(14 * sE, 0.7 * L2)
        vD.leader([(xg, Y_GC), (xg + 3 * sE, yD), (xg + 21 * sE, yD)], [f"N2 Ø{_num(D_GC)}, L={_num(L2)}"])

    # ------------------------------------------------------------------ BỐ TRÍ
    MARGIN = 1.0

    def size(v):
        e = v.extents()
        return (e.size.x / v.scale + 2 * MARGIN, e.size.y / v.scale + 2 * MARGIN)

    def place_row(items, y_top, x0, x1):
        ws = [size(v)[0] for v, *_ in items]
        gap = (x1 - x0 - sum(ws)) / (len(items) + 1)
        x = x0 + gap
        for (v, t, te), w in zip(items, ws):
            h = size(v)[1]
            bv.place(v, center=(x + w / 2, y_top - h / 2), title=t, title_en=te, margin=MARGIN)
            x += w + gap

    row2 = (vE, v22, vF, v33, v11, v44)
    Y_ROW3 = 58.5 + 7.8 + max(size(v)[1] for v in (vHN, vBT, vA, v1, vD))
    # khoảng cách giữa các hàng: 7.7 mm như bản mẫu, thu bớt nếu thiếu chiều cao
    need = size(v_tren)[1] + size(v_mui)[1] + max(size(v)[1] for v in row2) + 7.8
    GAP_ROW = 7.7
    if 285.5 - Y_ROW3 - need - 2 * GAP_ROW < 0 and not force:
        raise _ThieuCho
    if DEBUG:
        print("H", {n: round(size(v)[1], 1) for n, v in dict(tren=v_tren, mui=v_mui, E=vE, s22=v22, F=vF, s33=v33, s11=v11, s44=v44, HN=vHN, BT=vBT, A=vA, d1=v1, D=vD).items()}, "Y3", round(Y_ROW3, 1), "du", round(285.5 - Y_ROW3 - need - 2 * 7.7, 1))
    y = 285.5
    for v, t, te in ((v_tren, "ĐOẠN TRÊN", "UPPER SEGMENT"), (v_mui, "ĐOẠN MŨI", "TIP SEGMENT")):
        w, h = size(v)
        bv.place(v, center=(23 + 1 + w / 2, y - h / 2), title=t, title_en=te, margin=MARGIN)
        y -= h + GAP_ROW
    place_row([(vE, "HƯỚNG NHÌN E", "VIEW E"), (v22, "MẶT CẮT 2-2", "SECTION 2-2"),
               (vF, "HƯỚNG NHÌN F", "VIEW F"), (v33, "MẶT CẮT 3-3", "SECTION 3-3"),
               (v11, "MẶT CẮT 1-1", "SECTION 1-1"), (v44, "MẶT CẮT 4-4", "SECTION 4-4")],
              y, 22, 408)
    place_row([(vHN, "HÀN NỐI CỌC VÀ BẢN TÁP", "PILE SPLICE & SPLICE PLATES"),
               (vBT, "BỐ TRÍ BẢN TÁP", "SPLICE PLATE LAYOUT"),
               (vA, "CHI TIẾT A", "DETAIL A"), (v1, "CHI TIẾT 1", "DETAIL 1"),
               (vD, "CHI TIẾT ĐẦU ĐOẠN CỌC", "PILE END DETAIL")],
              Y_ROW3, 22, 408)

    # ------------------------------------------------------------------ GHI CHÚ, BẢNG, KHUNG TÊN
    l_max = p["L_MAX"] or "........."
    notes = [
        "1. BÊ TÔNG / CONCRETE:",
        f"- CƯỜNG ĐỘ / STRENGTH: {_num(p['BE_TONG'])} MPa",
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
        f"7. CHIỀU DÀI ĐOẠN DÀI NHẤT / MAX. SEGMENT LENGTH: {l_max} m",
        "8. L: CHIỀU DÀI ĐOẠN CỌC / PILE SEGMENT LENGTH",
        f"9. (*) VÙNG ĐAI DÀY 2Do = {Z_END:.0f} TỪ MỖI ĐẦU ĐOẠN CỌC",
        f"   DENSE SPIRAL ZONE 2Do = {Z_END:.0f} FROM EACH PILE END",
        "10. (**) ĐAI ĐÔI a80 TỪ L/5 - 1Do ĐẾN L/5 + 1Do TÍNH TỪ MỖI ĐẦU",
        "   DOUBLE SPIRAL a80 AT L/5 ± 1Do FROM EACH END",
        "11. VỊ TRÍ VÙNG ĐAI TRÊN HÌNH CHIẾU CHỈ LÀ SƠ ĐỒ",
        "   SPIRAL ZONES ON ELEVATIONS ARE SCHEMATIC",
        "12. SỨC CHỊU TẢI (Mcr, Mu) THEO JIS A5373:2016",
        "   LOAD CAPACITY (Mcr, Mu) PER JIS A5373:2016",
        "13. SỐ TRONG NGOẶC ÁP DỤNG KHI HÀN NỐI CÓ BẢN TÁP",
        "   VALUES IN BRACKETS: SPLICE-PLATE JOINT",
        "14. BẢN VẼ CHỈ PHỤC VỤ VIỆC ĐẦU TƯ KHUÔN",
        "   FOR MOULD INVESTMENT ONLY",
        "15. KÍCH THƯỚC TÍNH BẰNG mm / ALL DIMENSIONS IN mm",
    ]
    if not VENT_ON:
        notes.append(f"16. CỌC D{_num(Do)} KHÔNG BỐ TRÍ LỖ THÔNG HƠI")
        notes.append("   NO VENT HOLES")
    bv.notes("GHI CHÚ VẬT LIỆU / MATERIAL NOTES", notes, x=307, y_top=285.5, pitch=2.65 if VENT_ON else 2.55)

    bv.table([
        {"vn": "KÍCH THƯỚC", "en": "DIMENSION", "cols": [("Do", "(mm)", Do, 12), ("Dp", "(mm)", Dp, 12),
                                                          ("Di", "(mm)", Di, 12), ("Dei", "(mm)", Dei, 12),
                                                          ("Tbt", "(mm)", Tbt, 12)]},
        {"vn": "LOẠI", "en": "CLASS", "value": LOAI, "width": 14},
        {"vn": "THÉP DỰ ỨNG LỰC", "en": "PC BAR", "cols": [("ØPC", "(mm)", D_PC, 20), ("N1", "(thanh/nos)", N1, 20)]},
        {"vn": "MOMENT UỐN TIÊU CHUẨN", "en": "STANDARD BENDING MOMENT",
         "cols": [("Mcr - gây nứt", "(kN.m)", MCR, 21), ("Mu - phá hủy", "(kN.m)", MU, 21)]},
        {"vn": "THÉP GIA CƯỜNG GC", "en": "REINFORCED BAR GC",
         "cols": [("ØGC", "(mm)", D_GC if HAS_GC else "-", 16), ("N2", "(thanh/nos)", N2 if HAS_GC else "-", 16),
                  ("L2", "(mm)", L2 if HAS_GC else "-", 16)]},
        {"vn": "THÉP ĐAI", "en": "SPIRAL", "cols": [("ØFs", "(mm)", FS, 23)]},
        {"vn": "MẶT BÍCH", "en": "END FLANGE", "cols": [("Tf", "(mm)", TF, 14), ("T", "(mm)", T, 14)]},
        {"vn": "MĂNG XÔNG", "en": "COLLAR", "cols": [("hc", "(mm)", HC, 14), ("tc", "(mm)", TC_TXT, 14)]},
        {"vn": "CHI TIẾT A", "en": "DETAIL A", "cols": [("w", "(mm)", W, 13), ("h", "(mm)", H, 13),
                                                         ("hw1", "(mm)", HW1, 13)]},
        {"vn": "MŨI CỌC 6 CÁNH", "en": "6-FIN PILE TIP", "cols": [("Tm", "(mm)", TM, 9.75), ("Tg", "(mm)", TG, 9.75),
                                                                  ("H", "(mm)", f"{H_MUI:.0f}", 9.75),
                                                                  ("hw2", "(mm)", HW2, 9.75)]},
        {"vn": "TẢI THI CÔNG (T)", "en": "INSTALL. LOAD (T)", "value": p["TAI_TC"] or "......"},
    ])

    tb = {k: p[k] for k in ("DON_VI_AP_DUNG", "DON_VI_AP_DUNG_EN", "TEN_DU_AN", "TEN_DU_AN_EN", "HANG_MUC",
                            "HANG_MUC_EN", "TEN_BAN_VE", "TEN_BAN_VE_EN", "NGUOI_TK", "NGUOI_KT", "NGUOI_PD",
                            "PHIEN_BAN", "SO_TO", "SO_HIEU_BV")}
    if p["NGAY_PH"]:
        tb["NGAY_PH"] = p["NGAY_PH"]
    bv.title_block(**tb)

    name = "".join(c if c.isalnum() or c in "-_." else "_" for c in p["SO_HIEU_BV"])
    dxf = out_dir / f"{name}.dxf"
    bv.save(dxf, preview=True, dpi=dpi)
    return {"dxf": dxf, "pdf": dxf.with_suffix(".pdf"), "png": dxf.with_suffix(".png"),
            "ctb": out_dir / "PhanVu.ctb", "warnings": bv.check(), "params": p,
            "scales": {"hinh_chieu": sE, "mat_cat": sS, "han_noi": sH, "chi_tiet_1": s1}}


if __name__ == "__main__":
    import argparse
    import json
    ap = argparse.ArgumentParser(description="Dựng bản vẽ cọc từ file JSON thông số")
    ap.add_argument("params", help="file JSON thông số (khoá như DEFAULTS)")
    ap.add_argument("-o", "--out", default="output/cli")
    a = ap.parse_args()
    kq = build(json.loads(Path(a.params).read_text(encoding="utf-8")), a.out)
    print({k: str(v) for k, v in kq.items() if k != "params"})
