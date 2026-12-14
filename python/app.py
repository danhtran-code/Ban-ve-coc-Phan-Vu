"""Web app xuất bản vẽ chuẩn cọc đóng ly tâm theo template Phan Vũ.

    ./run.sh                  # mở http://127.0.0.1:8000
    HOST=0.0.0.0 ./run.sh     # cho máy khác trong mạng nội bộ truy cập
"""
from __future__ import annotations

import shutil
import threading
import time
import uuid
import zipfile
from pathlib import Path

from fastapi import FastAPI, HTTPException
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import FileResponse, HTMLResponse
from fastapi.staticfiles import StaticFiles

import coc

ROOT = Path(__file__).resolve().parent
OUT = ROOT / "output"
OUT.mkdir(exist_ok=True)
KEEP_HOURS = 24                       # bản vẽ đã xuất được giữ lại 24 giờ
_lock = threading.Lock()              # dựng tuần tự: ezdxf/PyMuPDF dùng chung bộ đệm font

app = FastAPI(title="Bản vẽ cọc Phan Vũ")
app.mount("/static", StaticFiles(directory=ROOT / "static"), name="static")


@app.get("/", response_class=HTMLResponse)
def index():
    return (ROOT / "static" / "index.html").read_text(encoding="utf-8")


@app.get("/api/config")
def config():
    return {"defaults": coc.DEFAULTS, "presets": coc.PRESETS, "vent_min_do": coc.VENT_MIN_DO}


@app.get("/api/goi-y-so-hieu")
def goi_y(tien_to: str = "PHC", loai: str = "C", Do: float = 1100):
    return {"so_hieu": coc.goi_y_so_hieu(tien_to, loai, Do)}


def _cleanup():
    han = time.time() - KEEP_HOURS * 3600
    for d in OUT.iterdir():
        if d.is_dir() and d.stat().st_mtime < han:
            shutil.rmtree(d, ignore_errors=True)


def _build(params: dict) -> dict:
    with _lock:
        _cleanup()
        job = uuid.uuid4().hex[:12]
        kq = coc.build(params, OUT / job)
    files = {k: kq[k] for k in ("dxf", "pdf", "png", "ctb")}
    z = files["dxf"].with_suffix(".zip")
    with zipfile.ZipFile(z, "w", zipfile.ZIP_DEFLATED) as zf:
        for f in files.values():
            zf.write(f, f.name)
    files["zip"] = z
    p = kq["params"]
    return {
        "id": job,
        "files": {k: f"/out/{job}/{f.name}" for k, f in files.items()},
        "warnings": kq["warnings"],
        "scales": kq["scales"],
        "vent": p["VENT"],
        "ten_ban_ve": p["TEN_BAN_VE"],
        "so_hieu": p["SO_HIEU_BV"],
    }


@app.post("/api/build")
async def build(params: dict):
    try:
        return await run_in_threadpool(_build, params)
    except coc.LoiThongSo as e:
        raise HTTPException(status_code=400, detail=str(e))


@app.get("/out/{job}/{name}")
def out_file(job: str, name: str):
    if not job.isalnum() or "/" in name or "\\" in name or name.startswith("."):
        raise HTTPException(status_code=404)
    f = OUT / job / name
    if not f.is_file():
        raise HTTPException(status_code=404, detail="File không còn (bản vẽ chỉ giữ 24 giờ)")
    inline = f.suffix in (".png", ".pdf")
    return FileResponse(f, filename=None if inline else name,
                        headers={"Cache-Control": "no-store"})
