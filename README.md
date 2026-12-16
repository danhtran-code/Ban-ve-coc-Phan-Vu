# Bản vẽ chuẩn cọc đóng ly tâm – Phan Vũ

Nhập thông số cọc PHC/PC trên trình duyệt. Trang dựng ngay bản vẽ A3 theo template Phan Vũ
và cho tải DXF (mở bằng AutoCAD), PDF và PNG.

**Dùng ngay:** https://danhtran-code.github.io/Ban-ve-coc-Phan-Vu/

Không cần cài gì. Bản vẽ được dựng ngay trong trình duyệt, thông số không gửi lên máy chủ nào.

## Cách dùng

1. Chọn mẫu có sẵn (PHC-C1100, PHC-C1200) hoặc nhập thông số: kích thước, thép, mặt bích,
   măng xông, mũi cọc, bản táp.
2. Lỗ thông hơi: mặc định **tự động**, cọc từ D700 trở lên mới có. Có thể chọn Có hoặc Không.
3. Nhập số hiệu bản vẽ (nút **Gợi ý** điền theo mẫu `PHC-C1100-D-CO11260000`) và khung tên.
4. Ảnh xem trước tự cập nhật khi sửa thông số. Bấm vào ảnh để phóng to.
5. Tải **DXF**, **PDF** hoặc **PNG**. Khi in từ AutoCAD, dùng bảng nét `PhanVu.ctb` (nút cạnh đó).

Thông số nhập gần nhất được lưu trong trình duyệt, lần sau mở lại vẫn còn.

Tỷ lệ các hình tự chọn theo Do để tờ A3 giữ bố cục của bản mẫu (D1100: hình chiếu 1:50,
mặt cắt 1:40, hàn nối 1:20). Nếu bố cục không vừa, trang hiện cảnh báo để xem lại.

## Danh mục tham khảo

Khung **Danh mục tham khảo** liệt kê 1.384 loại cọc thống kê từ bảng tổng hợp các loại cọc (1.527 dòng
dùng được, D300–D1000). Lọc theo đường kính, kiểu mũi, có/không thép gia cường; cột *Lần* là số lần
loại đó xuất hiện trong bảng. Bấm một dòng để điền thông số vào form.

Bảng tổng hợp không có chi tiết A (w, h, hw1), mũi thép (Tm, Tg, hw2), bản táp, L2, tc khi có bản táp,
số lớp đai đầu, Mcr/Mu. Các ô này được **suy ra theo tỷ lệ bản PHC-C1100** và tô vàng để kiểm tra lại;
Mcr, Mu để trống (bảng ghi "......"). Thống kê chi tiết: `assets/danh_muc_coc_bao_cao.md`.

Sinh lại danh mục khi bảng tổng hợp thay đổi (file `.ods` đặt ở thư mục gốc repo):

```bash
uv run --script python/tools/prep_catalog.py "tong hop cac loai coc.ods"
node tools/test_catalog.mjs        # dựng thử mọi loại cọc trong danh mục
```

## Thép đai và mũi cọc

- **Vùng đai đầu / vùng đai đôi** nhập số mm, `2Do`, hoặc theo chiều dài đoạn cọc `L`, `L/4`, `0.1L`.
  Vùng đai đôi đặt quanh L/5 tính từ mỗi đầu; nhập `0` nếu không có. Vùng đai đầu `L` là đai dày suốt
  đoạn cọc. Trên hình chiếu các vùng chỉ là sơ đồ, chiều dài thật ghi trên kích thước và ghi chú.
- **Kiểu mũi**: mũi thép 6 cánh (có hướng nhìn F, mặt cắt 3-3) hoặc mũi bằng (đoạn mũi có mặt bích
  như đầu trên).

## Font

File DXF ghi kiểu chữ Segoe UI như template, nên AutoCAD trên Windows hiện đúng font.
Ảnh xem trước và PDF dùng font Open Sans (giấy phép Apache 2.0) thay cho Segoe UI, vì Segoe UI
không được phép đóng kèm.

## Chạy trên máy (không có mạng)

Trình duyệt không cho trang mở trực tiếp từ file (`file://`) tải font và template, nên cần một
máy chủ web tĩnh bất kỳ. Ví dụ, trong thư mục repo:

```bash
npx serve .                                    # cần Node.js
uv run --project python python -m http.server  # hoặc dùng Python qua uv
```

rồi mở địa chỉ máy chủ in ra.

## Cấu trúc

| Đường dẫn | Nội dung |
|---|---|
| `index.html` | Giao diện |
| `js/coc.js` | Bộ dựng bản vẽ cọc từ thông số (tỷ lệ, các hình, ghi chú, bảng, khung tên) |
| `js/pvcad.js` | Thư viện vẽ theo chuẩn Phan Vũ: layer, kích thước, ký hiệu, viewport, khung tên |
| `js/dxf.js` | Ghi DXF R2010 bằng cách chèn đối tượng vào `assets/template_base.dxf` |
| `js/paint.js` | Vẽ ảnh xem trước / PNG (Canvas) và PDF (jsPDF) |
| `js/font.js` | Đo bề rộng chữ từ file TTF |
| `js/catalog.js` | Danh mục tham khảo: đọc `assets/danh_muc_coc.json`, suy các ô thiếu |
| `assets/` | Template DXF đã chuẩn bị, `sheet.json` (khung tên, logo, mẫu hatch), `PhanVu.ctb` |
| `fonts/`, `vendor/` | Open Sans, jsPDF 2.5.2 (giấy phép MIT) |
| `python/` | Bản Python gốc (FastAPI + ezdxf) và công cụ sinh lại `assets/` |

Kiểm tra nhanh bằng Node: `node tools/test_node.mjs` (dựng PHC-C1100, PHC-C1200, ghi DXF vào
`output/node/`), hoặc `node tools/test_node.mjs 600 800 1000` để thử theo đường kính.

Khi đổi template DXF gốc (`python/assets/Template_PhanVu_A3.dxf`), chạy lại:

```bash
uv run --project python python -I python/tools/prep_web.py
```
