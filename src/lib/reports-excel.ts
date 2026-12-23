import ExcelJS from "exceljs";
import { type SalesReportDto } from "./reports";
import { jakartaYmdToCalendarUtcDate } from "./validation/report";

const RUPIAH_INT_FORMAT = '"Rp"#,##0;-"Rp"#,##0;"Rp"0';
const RUPIAH_EXACT_FORMAT = '"Rp"#,##0.##;-"Rp"#,##0.##;"Rp"0';
const KG_FORMAT = "#,##0.00";
const INT_FORMAT = "#,##0";
const DATE_FORMAT = "dd/mm/yyyy";

function sourceLabel(source: "all" | "pos" | "online"): string {
  if (source === "pos") return "Kasir";
  if (source === "online") return "Online";
  return "Semua (Kasir & Online)";
}

function styleBoldRow(row: ExcelJS.Row) {
  row.eachCell((cell) => {
    cell.font = { ...(cell.font ?? {}), bold: true };
  });
}

export async function buildSalesReportExcelBuffer(
  report: SalesReportDto,
): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Toko Telur Bu Cinta";
  workbook.created = new Date();

  // Lembar 1: Ringkasan
  const summarySheet = workbook.addWorksheet("Ringkasan");
  summarySheet.columns = [
    { key: "col1", width: 32 },
    { key: "col2", width: 18 },
    { key: "col3", width: 18 },
    { key: "col4", width: 20 },
    { key: "col5", width: 20 },
    { key: "col6", width: 20 },
  ];

  const titleRow = summarySheet.addRow(["Laporan Penjualan Toko Telur Bu Cinta"]);
  titleRow.font = { bold: true, size: 13 };

  const fromDateCell = jakartaYmdToCalendarUtcDate(report.period.fromYmd);
  const toDateCell = jakartaYmdToCalendarUtcDate(report.period.toYmd);

  const periodRow = summarySheet.addRow([
    "Periode",
    fromDateCell,
    "s.d.",
    toDateCell,
  ]);
  periodRow.getCell(2).numFmt = DATE_FORMAT;
  periodRow.getCell(4).numFmt = DATE_FORMAT;

  summarySheet.addRow(["Sumber", sourceLabel(report.source)]);
  summarySheet.addRow([]);

  const summaryHeader = summarySheet.addRow(["Ringkasan Periode", "Nilai"]);
  styleBoldRow(summaryHeader);

  const revRow = summarySheet.addRow([
    "Total Pendapatan",
    Number(report.summary.revenue),
  ]);
  revRow.getCell(2).numFmt = RUPIAH_INT_FORMAT;

  const costRow = summarySheet.addRow([
    "Total Modal",
    Number(report.summary.cost),
  ]);
  costRow.getCell(2).numFmt = RUPIAH_INT_FORMAT;

  const profitRow = summarySheet.addRow([
    "Laba kotor",
    Number(report.summary.grossProfit),
  ]);
  profitRow.getCell(2).numFmt = RUPIAH_INT_FORMAT;
  styleBoldRow(profitRow);

  const trxCountRow = summarySheet.addRow([
    "Jumlah Transaksi",
    report.summary.transactionCount,
  ]);
  trxCountRow.getCell(2).numFmt = INT_FORMAT;

  const kgTotalRow = summarySheet.addRow([
    "Total Berat Terjual (kg)",
    Number(report.summary.totalQtyKg),
  ]);
  kgTotalRow.getCell(2).numFmt = KG_FORMAT;

  summarySheet.addRow([]);
  const srcHeader = summarySheet.addRow([
    "Sumber",
    "Jumlah Transaksi",
    "Berat (kg)",
    "Pendapatan",
    "Modal",
    "Laba kotor",
  ]);
  styleBoldRow(srcHeader);

  for (const [label, data] of [
    ["Kasir", report.summary.bySource.pos],
    ["Online", report.summary.bySource.online],
  ] as const) {
    const row = summarySheet.addRow([
      label,
      data.transactionCount,
      Number(data.totalQtyKg),
      Number(data.revenue),
      Number(data.cost),
      Number(data.grossProfit),
    ]);
    row.getCell(2).numFmt = INT_FORMAT;
    row.getCell(3).numFmt = KG_FORMAT;
    row.getCell(4).numFmt = RUPIAH_INT_FORMAT;
    row.getCell(5).numFmt = RUPIAH_INT_FORMAT;
    row.getCell(6).numFmt = RUPIAH_INT_FORMAT;
  }

  summarySheet.addRow([]);
  const prodHeader = summarySheet.addRow([
    "Nama Produk",
    "Berat (kg)",
    "Pendapatan",
    "Modal",
    "Laba kotor",
  ]);
  styleBoldRow(prodHeader);

  for (const prod of report.products) {
    const row = summarySheet.addRow([
      prod.productName,
      Number(prod.qtyKg),
      Number(prod.revenue),
      Number(prod.cost),
      Number(prod.grossProfit),
    ]);
    row.getCell(2).numFmt = KG_FORMAT;
    row.getCell(3).numFmt = RUPIAH_EXACT_FORMAT;
    row.getCell(4).numFmt = RUPIAH_EXACT_FORMAT;
    row.getCell(5).numFmt = RUPIAH_EXACT_FORMAT;
  }

  const roundingRow = summarySheet.addRow([
    "Selisih pembulatan",
    null,
    Number(report.summary.roundingDiff),
    Number(report.summary.costRoundingDiff),
    Number(report.summary.grossProfitRoundingDiff),
  ]);
  roundingRow.getCell(3).numFmt = RUPIAH_EXACT_FORMAT;
  roundingRow.getCell(4).numFmt = RUPIAH_EXACT_FORMAT;
  roundingRow.getCell(5).numFmt = RUPIAH_EXACT_FORMAT;

  const grandTotalProdRow = summarySheet.addRow([
    "Total Periode",
    Number(report.summary.totalQtyKg),
    Number(report.summary.revenue),
    Number(report.summary.cost),
    Number(report.summary.grossProfit),
  ]);
  styleBoldRow(grandTotalProdRow);
  grandTotalProdRow.getCell(2).numFmt = KG_FORMAT;
  grandTotalProdRow.getCell(3).numFmt = RUPIAH_INT_FORMAT;
  grandTotalProdRow.getCell(4).numFmt = RUPIAH_INT_FORMAT;
  grandTotalProdRow.getCell(5).numFmt = RUPIAH_INT_FORMAT;

  // Lembar 2: Rincian
  const detailSheet = workbook.addWorksheet("Rincian");
  detailSheet.columns = [
    { key: "date", width: 15 },
    { key: "time", width: 14 },
    { key: "trxNo", width: 24 },
    { key: "source", width: 12 },
    { key: "qtyKg", width: 14 },
    { key: "revenue", width: 18 },
    { key: "cost", width: 18 },
    { key: "grossProfit", width: 18 },
  ];

  const detailHeader = detailSheet.addRow([
    "Tanggal",
    "Jam",
    "Nomor Transaksi",
    "Sumber",
    "Berat (kg)",
    "Pendapatan",
    "Modal",
    "Laba kotor",
  ]);
  styleBoldRow(detailHeader);

  for (const item of report.transactions.items) {
    // Tulis tanggal sebagai tanggal kalender Asia/Jakarta (tahun-bulan-hari WIB) dan jam sebagai teks HH:mm WIB
    const row = detailSheet.addRow([
      jakartaYmdToCalendarUtcDate(item.jakartaDateYmd),
      item.jakartaTimeWib,
      item.trxNo,
      item.source === "pos" ? "Kasir" : "Online",
      Number(item.qtyKg),
      Number(item.revenue),
      Number(item.cost),
      Number(item.grossProfit),
    ]);
    row.getCell(1).numFmt = DATE_FORMAT;
    row.getCell(5).numFmt = KG_FORMAT;
    row.getCell(6).numFmt = RUPIAH_INT_FORMAT;
    row.getCell(7).numFmt = RUPIAH_INT_FORMAT;
    row.getCell(8).numFmt = RUPIAH_INT_FORMAT;
  }

  // Lembar 3: satu baris per barang, lengkap dengan tanggal, jam, dan sumber
  const itemSheet = workbook.addWorksheet("Rincian Barang");
  itemSheet.columns = [15, 14, 24, 12, 28, 14, 18, 18, 18].map((width) => ({
    width,
  }));
  styleBoldRow(
    itemSheet.addRow([
      "Tanggal",
      "Jam",
      "Nomor Transaksi",
      "Sumber",
      "Nama Barang",
      "Berat (kg)",
      "Pendapatan",
      "Modal",
      "Laba kotor",
    ]),
  );
  for (const trx of report.transactions.items) {
    for (const item of trx.items) {
      const row = itemSheet.addRow([
        jakartaYmdToCalendarUtcDate(trx.jakartaDateYmd),
        trx.jakartaTimeWib,
        trx.trxNo,
        trx.source === "pos" ? "Kasir" : "Online",
        item.productName,
        Number(item.qtyKg),
        Number(item.revenue),
        Number(item.cost),
        Number(item.grossProfit),
      ]);
      row.getCell(1).numFmt = DATE_FORMAT;
      row.getCell(6).numFmt = KG_FORMAT;
      row.getCell(7).numFmt = RUPIAH_EXACT_FORMAT;
      row.getCell(8).numFmt = RUPIAH_EXACT_FORMAT;
      row.getCell(9).numFmt = RUPIAH_EXACT_FORMAT;
    }
  }

  const arrayBuffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(arrayBuffer);
}
