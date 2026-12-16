# Bản vẽ chuẩn cọc đóng ly tâm – bản Python (máy chủ FastAPI)

Đây là bản gốc chạy bằng Python, giữ lại để tham khảo và để sinh lại dữ liệu cho bản web.
Bản dùng hằng ngày là bản JavaScript ở thư mục gốc repo, chạy thẳng trên GitHub Pages.
Bản Python không có danh mục tham khảo, ô nhập thép đai và tuỳ chọn mũi bằng (chỉ có ở bản JS).
Các lệnh dưới đây chạy trong thư mục `python/`.

Nhập thông số cọc trên trình duyệt, app dựng bản vẽ A3 theo template Phan Vũ và cho tải
DXF (mở bằng AutoCAD), PDF, PNG hoặc trọn bộ .zip (kèm bảng nét in `PhanVu.ctb`).

## Cài đặt và chạy

Cần [uv](https://docs.astral.sh/uv/getting-started/installation/), trình quản lý Python.
Lần chạy đầu, uv tự tải Python 3.10+ và các thư viện vào thư mục `.venv` riêng của app.

**Windows**

1. Cài uv: mở PowerShell và chạy
   `powershell -ExecutionPolicy ByPass -c "irm https://astral.sh/uv/install.ps1 | iex"`
2. Tải mã nguồn: nút **Code → Download ZIP** trên GitHub rồi giải nén, hoặc `git clone`.
3. Nháy đúp `run.bat`. Trình duyệt tự mở http://127.0.0.1:8000

**Linux / macOS**

```bash
curl -LsSf https://astral.sh/uv/install.sh | sh
git clone <địa chỉ repo> && cd Ban-ve-coc-Phan-Vu/python
./run.sh                    # http://127.0.0.1:8000
```

Muốn máy khác trong mạng nội bộ dùng chung: `HOST=0.0.0.0 ./run.sh` (Windows: `set HOST=0.0.0.0`
rồi chạy `run.bat`), sau đó mở `http://<IP máy chạy app>:8000`. Đổi cổng bằng biến `PORT`.

Bản vẽ dùng font Segoe UI (có sẵn trên Windows). Trên Linux, ảnh xem trước dùng font thay thế,
còn file DXF mở bằng AutoCAD vẫn hiện đúng font.

## Chạy bằng Docker / đưa lên máy chủ

```bash
podman build -t ban-ve-coc .        # hoặc docker build
podman run -p 8000:7860 ban-ve-coc  # mở http://127.0.0.1:8000
```

Container dùng font Open Sans thay cho Segoe UI để vẽ ảnh xem trước và PDF, vì Segoe UI không được
phép đóng kèm. File DXF vẫn ghi font Segoe UI nên AutoCAD hiện đúng. Cùng Dockerfile này chạy được
trên Hugging Face Spaces (Docker), Render hoặc máy chủ của công ty.

## Cấu trúc

- `coc.py`: bộ dựng bản vẽ, tham số hoá từ bản vẽ PHC-C1100-D-CO11260000. Hàm `build(params, out_dir)`.
  Dùng được không cần web: `uv run python coc.py thong_so.json -o output/x`.
- `app.py`: máy chủ FastAPI (`/api/config`, `/api/build`, `/out/<id>/<file>`).
- `static/index.html`: trang nhập liệu.
- `cad/`, `assets/`: bản sao thư viện pvcad, render và template từ skill `phanvu-ban-ve-cad`.
  Khi sửa skill thì chép lại hai thư mục này.
- `output/`: bản vẽ đã xuất, tự xoá sau 24 giờ.

## Quy tắc

- Lỗ thông hơi: mặc định tự động, cọc từ D700 trở lên mới có (`VENT_MIN_DO` trong `coc.py`).
  Người dùng có thể chọn Có / Không.
- `N2 = 0`: cọc không có thép gia cường, bảng ghi "-".
- Tỷ lệ các hình tự chọn theo Do để tờ A3 giữ bố cục của bản mẫu (D1100: hình chiếu 1:50,
  mặt cắt 1:40, hàn nối 1:20). Thiếu chỗ thì app tự thu nhỏ một bậc. Nếu bố cục vẫn chồng,
  trang web hiện cảnh báo.
- Số hiệu bản vẽ bắt buộc nhập. Nút "Gợi ý" đưa ra số theo mẫu `PHC-C1100-D-CO11260000`.
