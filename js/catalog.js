// catalog.js — danh mục cọc tham khảo (assets/danh_muc_coc.json, thống kê từ bảng tổng hợp các loại cọc).
// Mỗi dòng danh mục chỉ có các thông số bảng tổng hợp ghi; các ô còn lại được SUY RA theo tỷ lệ của
// bản vẽ PHC-C1100 đã duyệt và đánh dấu để người dùng kiểm tra lại.

const STD_PLATE = [6, 8, 10, 12, 14, 16, 18, 20, 22, 25, 30];
const plate = (x) => STD_PLATE.reduce((b, t) => (Math.abs(t - x) < Math.abs(b - x) ? t : b));
const round = (x, step) => Math.round(x / step) * step;

/** Các ô suy ra (không có trong bảng tổng hợp), kèm cách tính để hiện cho người dùng. */
export const DERIVED_NOTE = {
  W: "w ≈ 0.32·Tf", H: "h ≈ 0.72·Tf, lớn hơn tc", HW1: "hw1 ≈ 0.16·Tf, tối thiểu 3",
  TM: "Tm ≈ 18·Do/1100, làm tròn theo thép tấm", TG: "Tg ≈ 20·Do/1100", HW2: "hw2 = Tm",
  BT_T: "dày ≈ 12·Do/1100", BT_L: "dài ≈ 450·Do/1100", BT_H: "cao ≈ 200·Do/1100, tối thiểu 100",
  L2: "L2 ≈ 0.9·Do, tối thiểu 500", TC_BT: "tc khi có bản táp = 2·tc", N_DAI_DAU: "bảng không ghi đai đầu đơn hay kép",
  TIEN_TO: "PHC khi mác ≥ 80 MPa, PC khi thấp hơn",
};

/** Đọc JSON danh mục thành mảng object {Do, BE_TONG, ..., n, tt}. */
export function loadCatalog(json) {
  const cols = json.columns;
  return json.rows.map((r, i) => {
    const o = { id: i };
    cols.forEach((c, j) => { o[c] = r[j]; });
    return o;
  });
}

/** Thông số cho form từ một dòng danh mục. Trả {params, derived: [khoá ô suy ra]}. */
export function entryParams(e) {
  const { Do, TF, TC } = e;
  const params = {
    Do, Dp: e.Dp, Di: Do - 2 * e.Tbt, Dei: e.Dei,
    D_PC: e.D_PC, N1: e.N1, FS: e.FS, N2: e.N2, D_GC: e.N2 > 0 ? e.D_GC : 0,
    TF, T: e.T, HC: e.HC, TC, BE_TONG: e.BE_TONG, MUI: e.MUI,
    Z_END: e.Z_END, P_END: e.P_END, P_MID: e.P_MID, Z_DBL: e.Z_DBL,
    MCR: "", MU: "",
  };
  const k = Do / 1100;
  const derived = {
    TIEN_TO: e.BE_TONG >= 80 ? "PHC" : "PC",
    W: Math.max(1, Math.min(Math.round(0.32 * TF), TF - 7)),
    H: Math.max(Math.round(0.72 * TF), Math.ceil(TC) + 2),
    HW1: Math.max(3, Math.round(0.16 * TF)),
    TM: plate(18 * k), TG: plate(20 * k),
    BT_T: plate(12 * k), BT_L: round(450 * k, 10), BT_H: Math.max(100, round(200 * k, 10)),
    L2: Math.max(500, round(0.9 * Do, 100)),
    TC_BT: 2 * TC,
    N_DAI_DAU: 1,
  };
  derived.HW2 = derived.TM;
  return { params: { ...params, ...derived }, derived: Object.keys(derived) };
}

/** Mô tả ngắn một dòng danh mục (để hiện trong danh sách). */
export function entryLabel(e) {
  const gc = e.N2 > 0 ? `${e.N2}Ø${e.D_GC}` : "–";
  return { pc: `${e.N1}Ø${e.D_PC}`, gc, dai: `Ø${e.FS} a${e.P_END}/a${e.P_MID}` };
}
