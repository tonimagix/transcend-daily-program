// A spreadsheet the team downloads, in the Transcend look: the logo, a title in Georgia, Calibri everywhere else,
// Midnight Blue and Butter Yellow, nothing bold. The header stays in view, every column can be filtered and sorted,
// and it prints on landscape pages with the header on each one.
import ExcelJS from "exceljs";
import { logo } from "./report-assets.mjs";

const MIDNIGHT = "FF081A3D", BUTTER = "FFF8E092", WHITE = "FFFFFFFF", LINE = "FFD5D9E0";
const fill = argb => ({ type: "pattern", pattern: "solid", fgColor: { argb } });

export async function sheetFile({ title, sub, columns, rows }) {
  const wb = new ExcelJS.Workbook(); wb.creator = "Transcend Cruises"; wb.created = new Date();
  const n = columns.length, HEAD = 6;
  const ws = wb.addWorksheet(String(title).replace(/[\\/?*[\]:]/g, " ").slice(0, 31) || "Sheet", {
    views: [{ state: "frozen", ySplit: HEAD, showGridLines: false }],
    pageSetup: { orientation: "landscape", paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0, printTitlesRow: `${HEAD}:${HEAD}`, margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.6, header: 0.3, footer: 0.3 } },
    headerFooter: { oddFooter: "&L&\"Calibri,Italic\"&9&K081A3DTranscend Cruises&R&\"Calibri,Regular\"&9&K081A3DPage &P of &N" } });
  ws.columns = columns.map(c => ({ width: c.width }));
  // the top of the sheet: logo, title, one line that says what this is, and a thin Butter Yellow line
  [14, 40, 34, 20, 4].forEach((h, i) => { ws.getRow(i + 1).height = h; });
  ws.addImage(wb.addImage({ base64: logo, extension: "png" }), { tl: { col: 0.12, row: 1.05 }, ext: { width: 142, height: 38 }, editAs: "absolute" });
  for (const r of [3, 4]) ws.mergeCells(r, 1, r, n);
  Object.assign(ws.getCell(3, 1), { value: title, font: { name: "Georgia", size: 22, color: { argb: MIDNIGHT } }, alignment: { vertical: "middle", indent: 1 } });
  Object.assign(ws.getCell(4, 1), { value: sub, font: { name: "Calibri", size: 11, italic: true, color: { argb: MIDNIGHT } }, alignment: { vertical: "middle", indent: 1 } });
  for (let c = 1; c <= n; c++) ws.getCell(5, c).fill = fill(BUTTER);
  // the header of the table
  const head = ws.getRow(HEAD); head.height = 26;
  columns.forEach((c, i) => Object.assign(head.getCell(i + 1), { value: c.name, fill: fill(MIDNIGHT), font: { name: "Calibri", size: 11, color: { argb: WHITE } }, alignment: { vertical: "middle", horizontal: c.num ? "center" : "left", indent: c.num ? 0 : 1 } }));
  ws.autoFilter = { from: { row: HEAD, column: 1 }, to: { row: HEAD, column: n } };
  // the lines
  rows.forEach((r, k) => { const row = ws.getRow(HEAD + 1 + k);
    columns.forEach((c, i) => { const v = r[i], cell = row.getCell(i + 1);
      cell.value = c.num && v !== "" && v !== null && v !== undefined && Number.isFinite(+v) ? +v : String(v ?? "");      // a text is always stored as text, so a comment that starts with = is never run as a formula
      cell.font = { name: "Calibri", size: 11, color: { argb: MIDNIGHT } };
      cell.alignment = { vertical: "top", wrapText: !!c.wrap, horizontal: c.num ? "center" : "left", indent: c.num ? 0 : 1 };
      cell.border = { bottom: { style: "thin", color: { argb: LINE } } }; }); });
  if (!rows.length) { ws.mergeCells(HEAD + 1, 1, HEAD + 1, n); Object.assign(ws.getCell(HEAD + 1, 1), { value: "Nothing to show yet.", font: { name: "Calibri", size: 11, italic: true, color: { argb: MIDNIGHT } }, alignment: { indent: 1 } }); }
  return Buffer.from(await wb.xlsx.writeBuffer());
}
