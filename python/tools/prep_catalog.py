# /// script
# requires-python = ">=3.10"
# dependencies = ["pandas", "odfpy"]
# ///
"""Thống kê bảng tổng hợp các loại cọc thành danh mục tham khảo cho app web.

    uv run --script python/tools/prep_catalog.py ["tong hop cac loai coc.ods"]

Đọc sheet "Thong so coc", bỏ dòng trống và cọc côn (D600-450, D800-600...), chuẩn hoá giá trị,
gộp các dòng trùng thông số và đếm số lần xuất hiện. Ghi:
- assets/danh_muc_coc.json: danh mục cho app (mỗi loại cọc một dòng, kèm số lần dùng)
- assets/danh_muc_coc_bao_cao.md: thống kê theo đường kính và các dòng bị loại
"""
import json
import re
import sys
from collections import Counter
from pathlib import Path

import pandas as pd

ROOT = Path(__file__).resolve().parents[2]
SRC = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / "tong hop cac loai coc.ods"
OUT = ROOT / "assets" / "danh_muc_coc.json"
REPORT = ROOT / "assets" / "danh_muc_coc_bao_cao.md"

COLS = ["TT", "DK", "BE_TONG", "Tbt", "N1", "D_PC", "FS", "N2", "D_GC", "TF", "Dei", "T", "HC", "TC",
        "MUI", "Z_END", "P_END", "P_MID", "Z_DBL", "Dp"]
KEY = ["Do", "BE_TONG", "Tbt", "Dp", "Dei", "N1", "D_PC", "FS", "N2", "D_GC", "TF", "T", "HC", "TC",
       "MUI", "Z_END", "P_END", "P_MID", "Z_DBL"]


def num(x):
    """Số gọn: 12.0 -> 12, 7.1 -> 7.1; không phải số -> None."""
    try:
        v = float(str(x).replace(",", "."))
    except (TypeError, ValueError):
        return None
    if v != v:
        return None
    return int(v) if v.is_integer() else round(v, 3)


def zone(x):
    """Chiều dài vùng đai: số (mm) hoặc biểu thức theo chiều dài đoạn cọc L: 'L', 'L/4', '0.1L'."""
    if x is None or (isinstance(x, float) and x != x):
        return None
    v = num(x)
    if v is not None:
        return v
    s = str(x).strip().replace(" ", "").replace(",", ".").upper()
    if s == "L":
        return "L"
    m = re.fullmatch(r"L/(\d+)", s)
    if m:
        return f"L/{m.group(1)}"
    m = re.fullmatch(r"(\d*\.?\d+)\*?L|LX(\d*\.?\d+)", s)
    if m:
        k = float(m.group(1) or m.group(2))
        return f"{k:g}L"
    raise ValueError(f"Không hiểu vùng đai '{x}'")


def main():
    raw = pd.read_excel(SRC, engine="odf", sheet_name="Thong so coc", header=1)
    raw = raw.dropna(how="all").dropna(axis=1, how="all")
    raw.columns = COLS
    n_raw = len(raw)
    bo = Counter()
    rows = []
    for _, r in raw.iterrows():
        dk = str(r.DK).strip()
        if not re.fullmatch(r"D\d+", dk):
            bo["cọc côn / nhiều đường kính (" + dk + ")"] += 1
            continue
        if num(r.BE_TONG) is None or num(r.N1) is None:
            bo["dòng chưa có thông số"] += 1
            continue
        Do = int(dk[1:])
        q = {k: num(r[k]) for k in ("BE_TONG", "Tbt", "Dp", "Dei", "N1", "D_PC", "FS", "N2", "D_GC",
                                       "TF", "T", "HC", "TC", "P_END", "P_MID")}
        q["Do"] = Do
        if q["T"] is None and q["Dei"] is not None:          # thiếu rộng bích: suy từ ĐK trong bích
            q["T"] = num((Do - q["Dei"]) / 2)
        if q["N2"] == 0:                                       # không có thép gia cường
            q["D_GC"] = 0
        mui = str(r.MUI).strip().lower()
        q["MUI"] = "nhon" if mui.startswith("nh") else "bang" if mui.startswith("b") else None
        q["Z_END"], q["Z_DBL"] = zone(r.Z_END), zone(r.Z_DBL)
        miss = [k for k in KEY if q.get(k) is None]
        if miss:
            bo["thiếu " + ", ".join(miss)] += 1
            continue
        Di = Do - 2 * q["Tbt"]
        if not (Di < q["Dp"] < Do):
            bo[f"Dp ngoài khoảng (Di, Do): D{Do} Dp={q['Dp']} Tbt={q['Tbt']}"] += 1
            continue
        q["tt"] = num(r.TT)
        rows.append(q)

    groups = {}
    for q in rows:
        k = tuple(q[c] for c in KEY)
        g = groups.setdefault(k, {"n": 0, "tt": []})
        g["n"] += 1
        if q["tt"] is not None:
            g["tt"].append(q["tt"])
    cat = sorted(groups.items(), key=lambda kv: (kv[0][0], -kv[1]["n"], [str(x) for x in kv[0]]))
    data = {
        "source": SRC.name,
        "columns": KEY + ["n", "tt"],
        "rows": [list(k) + [g["n"], sorted(set(g["tt"]))[:8]] for k, g in cat],
    }
    OUT.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

    # ---- báo cáo
    df = pd.DataFrame([dict(zip(KEY, k), n=g["n"]) for k, g in cat])
    L = [f"# Thống kê danh mục cọc tham khảo\n",
         f"Nguồn: `{SRC.name}`, sheet *Thong so coc*: {n_raw} dòng. Dùng được {len(rows)} dòng, "
         f"gộp thành **{len(cat)} loại cọc** khác nhau (trùng mọi thông số thì tính là một loại).\n",
         "## Theo đường kính\n",
         "| Đường kính | Số dòng | Số loại | Mũi nhọn / bằng | Mác BT | Tbt (mm) | Dp (mm) | Thép chủ | Đai | Có GC |",
         "|---|---|---|---|---|---|---|---|---|---|"]
    rng = lambda s: f"{s.min():g}" if s.min() == s.max() else f"{s.min():g}–{s.max():g}"
    for Do, g in df.groupby("Do"):
        w = g.n
        nh = int(w[g.MUI == "nhon"].sum()); bg = int(w[g.MUI == "bang"].sum())
        pcs = ", ".join(f"Ø{d:g}" for d in sorted(g.D_PC.unique()))
        L.append(f"| D{Do} | {int(w.sum())} | {len(g)} | {nh} / {bg} | {rng(g.BE_TONG)} | {rng(g.Tbt)} | {rng(g.Dp)} | "
                 f"{rng(g.N1)} thanh {pcs} | Ø{rng(g.FS)} | {int(w[g.N2 > 0].sum())} |")
    L += ["\n## Loại dùng nhiều nhất mỗi đường kính\n",
          "| Đường kính | Số lần | Mác | Tbt | Dp | Thép chủ | Đai | GC | Tf × T | hc × tc | Mũi | Đai đầu | Bước đầu/giữa | Đai kép |",
          "|---|---|---|---|---|---|---|---|---|---|---|---|---|---|"]
    for Do, g in df.groupby("Do"):
        for _, r in g.sort_values("n", ascending=False).head(3).iterrows():
            gc = f"{r.N2:g}Ø{r.D_GC:g}" if r.N2 else "–"
            L.append(f"| D{Do} | {r.n} | {r.BE_TONG:g} | {r.Tbt:g} | {r.Dp:g} | {r.N1:g}Ø{r.D_PC:g} | Ø{r.FS:g} | {gc} | "
                     f"{r.TF:g} × {r['T']:g} | {r.HC:g} × {r.TC:g} | {'nhọn' if r.MUI == 'nhon' else 'bằng'} | "
                     f"{r.Z_END} | a{r.P_END:g} / a{r.P_MID:g} | {r.Z_DBL if r.Z_DBL else '–'} |")
    L += ["\n## Dòng không đưa vào danh mục\n", "| Lý do | Số dòng |", "|---|---|"]
    L += [f"| {k} | {v} |" for k, v in bo.most_common()]
    REPORT.write_text("\n".join(L) + "\n", encoding="utf-8")
    print(f"{n_raw} dòng -> {len(rows)} dùng được -> {len(cat)} loại; bỏ {sum(bo.values())}")
    for k, v in bo.most_common():
        print(f"  bỏ {v}: {k}")


if __name__ == "__main__":
    main()
