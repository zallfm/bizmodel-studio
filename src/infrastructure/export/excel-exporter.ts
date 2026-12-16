/**
 * Styled 7-Sheet Live-Formula Excel Workbook Exporter using ExcelJS.
 * Sheets: Summary, 36Mo_PnL, Cohorts, Cap_Table, Business_Case, Balance_Sheet, Cash_Flow_Schedules.
 * @author zallfm <16577717+zallfm@users.noreply.github.com>
 */

import ExcelJS from 'exceljs';
import type { ExcelExportInput, ExcelWorkbookExporterPort } from '../../application/index.js';
import { roundCents } from '../../domain/index.js';

const HEADER_FILL: ExcelJS.Fill = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: 'FF0E1512' },
};

const HEADER_FONT: Partial<ExcelJS.Font> = {
  bold: true,
  color: { argb: 'FFFAF8F4' },
  size: 11,
};

const TOTAL_FILL: ExcelJS.Fill = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: 'FFE8EFEA' },
};

const ZEBRA_FILL: ExcelJS.Fill = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: 'FFF7F5F0' },
};

const THIN_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: 'thin', color: { argb: 'FFD6D3CD' } },
  left: { style: 'thin', color: { argb: 'FFD6D3CD' } },
  bottom: { style: 'thin', color: { argb: 'FFD6D3CD' } },
  right: { style: 'thin', color: { argb: 'FFD6D3CD' } },
};

function getCurrencyFormat(currency: string): string {
  switch (currency.trim().toUpperCase()) {
    case 'EUR':
      return '€#,##0.00;(€#,##0.00);"-"';
    case 'GBP':
      return '£#,##0.00;(£#,##0.00);"-"';
    case 'IDR':
      return '"Rp "#,##0;("Rp "#,##0);"-"';
    case 'SGD':
      return '"S$"#,##0.00;("S$"#,##0.00);"-"';
    case 'AUD':
      return '"A$"#,##0.00;("A$"#,##0.00);"-"';
    case 'JPY':
      return '¥#,##0;(¥#,##0);"-"';
    case 'USD':
    default:
      return '$#,##0.00;($#,##0.00);"-"';
  }
}

function styleHeaderRow(row: ExcelJS.Row, colCount: number): void {
  row.height = 24;
  for (let c = 1; c <= colCount; c += 1) {
    const cell = row.getCell(c);
    cell.fill = HEADER_FILL;
    cell.font = HEADER_FONT;
    cell.alignment = { vertical: 'middle', horizontal: c === 1 ? 'left' : 'right' };
    cell.border = THIN_BORDER;
  }
}

function styleDataRow(row: ExcelJS.Row, colCount: number, isEven: boolean): void {
  for (let c = 1; c <= colCount; c += 1) {
    const cell = row.getCell(c);
    if (isEven) {
      cell.fill = ZEBRA_FILL;
    }
    cell.border = THIN_BORDER;
    cell.alignment = { vertical: 'middle', horizontal: c === 1 ? 'left' : 'right' };
  }
}

function styleTotalRow(row: ExcelJS.Row, colCount: number): void {
  row.height = 22;
  for (let c = 1; c <= colCount; c += 1) {
    const cell = row.getCell(c);
    cell.fill = TOTAL_FILL;
    cell.font = { bold: true };
    cell.border = {
      ...THIN_BORDER,
      top: { style: 'medium', color: { argb: 'FF0E1512' } },
      bottom: { style: 'double', color: { argb: 'FF0E1512' } },
    };
    cell.alignment = { vertical: 'middle', horizontal: c === 1 ? 'left' : 'right' };
  }
}

function autoFitColumns(sheet: ExcelJS.Worksheet, minWidth = 12, maxWidth = 38): void {
  sheet.columns.forEach((col) => {
    let maxLen = minWidth;
    col.eachCell?.({ includeEmpty: false }, (cell) => {
      const val = cell.value;
      let text = '';
      if (val && typeof val === 'object' && 'formula' in val) {
        const res = (val as ExcelJS.CellFormulaValue).result;
        text = res !== undefined ? String(res) : String((val as ExcelJS.CellFormulaValue).formula);
      } else if (val !== null && val !== undefined) {
        text = String(val);
      }
      if (text.length + 3 > maxLen) {
        maxLen = text.length + 3;
      }
    });
    col.width = Math.min(maxWidth, Math.max(minWidth, maxLen));
  });
}

function buildPnlSheet(
  workbook: ExcelJS.Workbook,
  input: ExcelExportInput,
  currFmt: string,
): { lastPnlRow: number; sumRow: number; totalGrossProfit: number; totalEbitda: number; totalNetIncome: number } {
  const sheet = workbook.addWorksheet('36Mo_PnL', {
    views: [{ state: 'frozen', ySplit: 1 }],
  });

  const headers = [
    'Month',
    'Customers',
    'MRR',
    'ARR',
    'Recognized Revenue',
    'Cash Collected',
    'COGS',
    'Gross Profit',
    'Gross Margin %',
    'R&D OpEx',
    'S&M OpEx',
    'G&A OpEx',
    'Total OpEx',
    'EBITDA',
    'Taxes',
    'Net Income',
    'Operating Cash Flow',
    'Fundraising Inflow',
    'Beginning Cash',
    'Ending Cash',
    'D&A',
    'EBIT',
    'Net Interest',
    'EBT',
    'Corporate Net Income',
    'Headcount (FTE)',
    'Ending Deferred Revenue',
  ];
  const headerRow = sheet.addRow(headers);
  styleHeaderRow(headerRow, headers.length);

  const rows = input.projection.monthlyRows;
  let totalCogs = 0;
  let totalGrossProfit = 0;
  let totalRd = 0;
  let totalSm = 0;
  let totalGa = 0;
  let totalOpexSum = 0;
  let totalEbitda = 0;
  let totalTaxes = 0;
  let totalPnlNetIncome = 0;
  let totalOcf = 0;
  let totalDepreciation = 0;
  let totalEbit = 0;
  let totalNetInterest = 0;
  let totalEbt = 0;
  let totalCorpNetIncome = 0;

  for (let idx = 0; idx < rows.length; idx += 1) {
    const m = rows[idx]!;
    const r = idx + 2;
    const pnlNetIncome = roundCents(m.ebitda - m.taxes);
    const pnlEndingCash = roundCents(m.beginningCash + m.operatingCashFlow + m.fundraisingInflow);
    const netInterest = roundCents(m.interestExpense - m.interestIncome);

    totalCogs = roundCents(totalCogs + m.cogs);
    totalGrossProfit = roundCents(totalGrossProfit + m.grossProfit);
    totalRd = roundCents(totalRd + m.rdOpex);
    totalSm = roundCents(totalSm + m.smOpex);
    totalGa = roundCents(totalGa + m.gaOpex);
    totalOpexSum = roundCents(totalOpexSum + m.totalOpex);
    totalEbitda = roundCents(totalEbitda + m.ebitda);
    totalTaxes = roundCents(totalTaxes + m.taxes);
    totalPnlNetIncome = roundCents(totalPnlNetIncome + pnlNetIncome);
    totalOcf = roundCents(totalOcf + m.operatingCashFlow);
    totalDepreciation = roundCents(totalDepreciation + m.depreciation);
    totalEbit = roundCents(totalEbit + m.ebit);
    totalNetInterest = roundCents(totalNetInterest + netInterest);
    totalEbt = roundCents(totalEbt + m.ebt);
    totalCorpNetIncome = roundCents(totalCorpNetIncome + m.netIncome);

    const row = sheet.addRow([
      `M${m.month}`,
      m.customers,
      m.mrr,
      { formula: `C${r}*12`, result: m.arr },
      m.revenue,
      m.cashCollected,
      m.cogs,
      { formula: `E${r}-G${r}`, result: m.grossProfit },
      {
        formula: `IF(E${r}>0,H${r}/E${r},0)`,
        result: m.revenue > 0 ? roundCents((m.grossProfit / m.revenue) * 100) / 100 : 0,
      },
      m.rdOpex,
      m.smOpex,
      m.gaOpex,
      { formula: `J${r}+K${r}+L${r}`, result: m.totalOpex },
      { formula: `H${r}-M${r}`, result: m.ebitda },
      m.taxes,
      { formula: `N${r}-O${r}`, result: pnlNetIncome },
      m.operatingCashFlow,
      m.fundraisingInflow,
      idx === 0 ? m.beginningCash : { formula: `T${r - 1}`, result: m.beginningCash },
      { formula: `S${r}+Q${r}+R${r}`, result: pnlEndingCash },
      m.depreciation,
      { formula: `N${r}-U${r}`, result: m.ebit },
      netInterest,
      { formula: `V${r}-W${r}`, result: m.ebt },
      { formula: `X${r}-O${r}`, result: m.netIncome },
      m.headcount,
      m.endingDeferredRevenue,
    ]);
    styleDataRow(row, headers.length, idx % 2 === 1);

    row.getCell(2).numFmt = '#,##0.0';
    for (const c of [3, 4, 5, 6, 7, 8, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 27]) {
      row.getCell(c).numFmt = currFmt;
    }
    row.getCell(9).numFmt = '0.0%';
    row.getCell(26).numFmt = '#,##0';
  }

  const lastPnlRow = 1 + rows.length;
  const sumRow = lastPnlRow + 1;
  const firstRow = 2;
  const blendedGm =
    input.projection.totalRevenue > 0 ? totalGrossProfit / input.projection.totalRevenue : 0;

  const totalRow = sheet.addRow([
    'Total / Ending',
    { formula: `B${lastPnlRow}`, result: input.projection.metrics.endingCustomers },
    { formula: `C${lastPnlRow}`, result: input.projection.metrics.endingMrr },
    { formula: `D${lastPnlRow}`, result: input.projection.metrics.endingArr },
    { formula: `SUM(E${firstRow}:E${lastPnlRow})`, result: input.projection.totalRevenue },
    { formula: `SUM(F${firstRow}:F${lastPnlRow})`, result: input.projection.totalCashCollected },
    { formula: `SUM(G${firstRow}:G${lastPnlRow})`, result: totalCogs },
    { formula: `SUM(H${firstRow}:H${lastPnlRow})`, result: totalGrossProfit },
    { formula: `IF(E${sumRow}>0,H${sumRow}/E${sumRow},0)`, result: blendedGm },
    { formula: `SUM(J${firstRow}:J${lastPnlRow})`, result: totalRd },
    { formula: `SUM(K${firstRow}:K${lastPnlRow})`, result: totalSm },
    { formula: `SUM(L${firstRow}:L${lastPnlRow})`, result: totalGa },
    { formula: `SUM(M${firstRow}:M${lastPnlRow})`, result: totalOpexSum },
    { formula: `SUM(N${firstRow}:N${lastPnlRow})`, result: totalEbitda },
    { formula: `SUM(O${firstRow}:O${lastPnlRow})`, result: totalTaxes },
    { formula: `SUM(P${firstRow}:P${lastPnlRow})`, result: totalPnlNetIncome },
    { formula: `SUM(Q${firstRow}:Q${lastPnlRow})`, result: totalOcf },
    { formula: `SUM(R${firstRow}:R${lastPnlRow})`, result: input.projection.totalFundraising },
    { formula: `S${firstRow}`, result: rows[0]?.beginningCash ?? 0 },
    { formula: `T${lastPnlRow}`, result: roundCents((rows[0]?.beginningCash ?? 0) + totalOcf + input.projection.totalFundraising) },
    { formula: `SUM(U${firstRow}:U${lastPnlRow})`, result: totalDepreciation },
    { formula: `SUM(V${firstRow}:V${lastPnlRow})`, result: totalEbit },
    { formula: `SUM(W${firstRow}:W${lastPnlRow})`, result: totalNetInterest },
    { formula: `SUM(X${firstRow}:X${lastPnlRow})`, result: totalEbt },
    { formula: `SUM(Y${firstRow}:Y${lastPnlRow})`, result: totalCorpNetIncome },
    { formula: `MAX(Z${firstRow}:Z${lastPnlRow})`, result: input.projection.peakHeadcount },
    { formula: `AA${lastPnlRow}`, result: input.projection.endingDeferredRevenue },
  ]);
  styleTotalRow(totalRow, headers.length);
  totalRow.getCell(2).numFmt = '#,##0.0';
  for (const c of [3, 4, 5, 6, 7, 8, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 27]) {
    totalRow.getCell(c).numFmt = currFmt;
  }
  totalRow.getCell(9).numFmt = '0.0%';
  totalRow.getCell(26).numFmt = '#,##0';

  autoFitColumns(sheet, 13, 24);
  return { lastPnlRow, sumRow, totalGrossProfit, totalEbitda, totalNetIncome: totalPnlNetIncome };
}

function buildCohortsSheet(
  workbook: ExcelJS.Workbook,
  input: ExcelExportInput,
  currFmt: string,
): { lastCohortRow: number } {
  const sheet = workbook.addWorksheet('Cohorts', {
    views: [{ state: 'frozen', ySplit: 1 }],
  });

  const headers = [
    'Month',
    'Beginning MRR',
    'New MRR',
    'Expansion MRR',
    'Contraction MRR',
    'Churned MRR',
    'Ending MRR',
    'Ending ARR',
    'GRR %',
    'NRR %',
    'New Customers',
    'Churned Customers',
    'Ending Customers',
  ];
  const headerRow = sheet.addRow(headers);
  styleHeaderRow(headerRow, headers.length);

  const cohorts = input.projection.cohortRows;
  let sumNewMrr = 0;
  let sumExpMrr = 0;
  let sumConMrr = 0;
  let sumChuMrr = 0;
  let sumNewCust = 0;
  let sumChuCust = 0;

  for (let idx = 0; idx < cohorts.length; idx += 1) {
    const c = cohorts[idx]!;
    const r = idx + 2;
    sumNewMrr = roundCents(sumNewMrr + c.newMrr);
    sumExpMrr = roundCents(sumExpMrr + c.expansionMrr);
    sumConMrr = roundCents(sumConMrr + c.contractionMrr);
    sumChuMrr = roundCents(sumChuMrr + c.churnedMrr);
    sumNewCust = roundCents(sumNewCust + c.newCustomers);
    sumChuCust = roundCents(sumChuCust + c.churnedCustomers);

    const row = sheet.addRow([
      `M${c.month}`,
      c.beginningMrr,
      c.newMrr,
      c.expansionMrr,
      c.contractionMrr,
      c.churnedMrr,
      { formula: `B${r}+C${r}+D${r}-E${r}-F${r}`, result: c.endingMrr },
      { formula: `G${r}*12`, result: c.endingArr },
      {
        formula: `IF(B${r}>0,MIN(1,MAX(0,(B${r}-E${r}-F${r})/B${r})),1)`,
        result: c.grrPct / 100,
      },
      {
        formula: `IF(B${r}>0,MAX(0,(B${r}+D${r}-E${r}-F${r})/B${r}),1)`,
        result: c.nrrPct / 100,
      },
      c.newCustomers,
      c.churnedCustomers,
      c.endingCustomers,
    ]);
    styleDataRow(row, headers.length, idx % 2 === 1);
    for (const colIdx of [2, 3, 4, 5, 6, 7, 8]) {
      row.getCell(colIdx).numFmt = currFmt;
    }
    row.getCell(9).numFmt = '0.0%';
    row.getCell(10).numFmt = '0.0%';
    for (const colIdx of [11, 12, 13]) {
      row.getCell(colIdx).numFmt = '#,##0.0';
    }
  }

  const lastCohortRow = 1 + cohorts.length;
  const lastC = cohorts[cohorts.length - 1];
  const totalRow = sheet.addRow([
    'Total / Ending',
    { formula: 'B2', result: cohorts[0]?.beginningMrr ?? 0 },
    { formula: `SUM(C2:C${lastCohortRow})`, result: sumNewMrr },
    { formula: `SUM(D2:D${lastCohortRow})`, result: sumExpMrr },
    { formula: `SUM(E2:E${lastCohortRow})`, result: sumConMrr },
    { formula: `SUM(F2:F${lastCohortRow})`, result: sumChuMrr },
    { formula: `G${lastCohortRow}`, result: lastC?.endingMrr ?? 0 },
    { formula: `H${lastCohortRow}`, result: lastC?.endingArr ?? 0 },
    { formula: `I${lastCohortRow}`, result: (lastC?.grrPct ?? 100) / 100 },
    { formula: `J${lastCohortRow}`, result: (lastC?.nrrPct ?? 100) / 100 },
    { formula: `SUM(K2:K${lastCohortRow})`, result: sumNewCust },
    { formula: `SUM(L2:L${lastCohortRow})`, result: sumChuCust },
    { formula: `M${lastCohortRow}`, result: lastC?.endingCustomers ?? 0 },
  ]);
  styleTotalRow(totalRow, headers.length);
  for (const colIdx of [2, 3, 4, 5, 6, 7, 8]) {
    totalRow.getCell(colIdx).numFmt = currFmt;
  }
  totalRow.getCell(9).numFmt = '0.0%';
  totalRow.getCell(10).numFmt = '0.0%';
  for (const colIdx of [11, 12, 13]) {
    totalRow.getCell(colIdx).numFmt = '#,##0.0';
  }

  autoFitColumns(sheet, 13, 22);
  return { lastCohortRow };
}

function buildCapTableSheet(
  workbook: ExcelJS.Workbook,
  input: ExcelExportInput,
  currFmt: string,
): { lastCapRow: number } {
  const sheet = workbook.addWorksheet('Cap_Table', {
    views: [{ state: 'frozen', ySplit: 1 }],
  });

  const headers = [
    'Round / Milestone',
    'Founders %',
    'Option Pool %',
    'SAFE Holders %',
    'Investors %',
    'Total %',
    'Month',
    'Instrument',
    'Amount Raised',
    'Effective Valuation',
    'Post-Money Valuation',
    'Round Dilution %',
    'Cumulative Founder Dilution %',
  ];
  const headerRow = sheet.addRow(headers);
  styleHeaderRow(headerRow, headers.length);

  const snapshots = input.capTable.snapshots;
  for (let idx = 0; idx < snapshots.length; idx += 1) {
    const s = snapshots[idx]!;
    const r = idx + 2;
    const totalPct =
      (s.foundersPct + s.optionPoolPct + s.safeHoldersPct + s.investorsPct) / 100;

    const row = sheet.addRow([
      s.name,
      s.foundersPct / 100,
      s.optionPoolPct / 100,
      s.safeHoldersPct / 100,
      s.investorsPct / 100,
      { formula: `SUM(B${r}:E${r})`, result: totalPct },
      s.month,
      s.instrument,
      s.amount,
      s.effectiveValuation,
      s.postMoneyValuation,
      s.roundDilutionPct / 100,
      s.cumulativeFounderDilutionPct / 100,
    ]);
    styleDataRow(row, headers.length, idx % 2 === 1);
    for (const colIdx of [2, 3, 4, 5, 6, 12, 13]) {
      row.getCell(colIdx).numFmt = '0.00%';
    }
    row.getCell(7).numFmt = '#,##0';
    row.getCell(8).alignment = { vertical: 'middle', horizontal: 'center' };
    for (const colIdx of [9, 10, 11]) {
      row.getCell(colIdx).numFmt = currFmt;
    }
  }

  const lastCapRow = 1 + snapshots.length;
  const sumRowIdx = lastCapRow + 1;
  const latest = snapshots[snapshots.length - 1];
  const totalRow = sheet.addRow([
    'Final / Total',
    { formula: `B${lastCapRow}`, result: (latest?.foundersPct ?? 0) / 100 },
    { formula: `C${lastCapRow}`, result: (latest?.optionPoolPct ?? 0) / 100 },
    { formula: `D${lastCapRow}`, result: (latest?.safeHoldersPct ?? 0) / 100 },
    { formula: `E${lastCapRow}`, result: (latest?.investorsPct ?? 0) / 100 },
    { formula: `SUM(B${sumRowIdx}:E${sumRowIdx})`, result: 1 },
    '',
    '',
    { formula: `SUM(I2:I${lastCapRow})`, result: input.capTable.totalRaised },
    '',
    { formula: `K${lastCapRow}`, result: latest?.postMoneyValuation ?? 0 },
    '',
    {
      formula: `M${lastCapRow}`,
      result: input.capTable.totalFounderDilutionPct / 100,
    },
  ]);
  styleTotalRow(totalRow, headers.length);
  for (const colIdx of [2, 3, 4, 5, 6, 13]) {
    totalRow.getCell(colIdx).numFmt = '0.00%';
  }
  for (const colIdx of [9, 11]) {
    totalRow.getCell(colIdx).numFmt = currFmt;
  }

  // Final Stakeholder Breakdown section
  sheet.addRow([]);
  const bdHeader = sheet.addRow(['Final Stakeholder Breakdown', 'Category', 'Ownership %', 'Implied Value']);
  styleHeaderRow(bdHeader, 4);
  for (let i = 0; i < input.capTable.finalBreakdown.length; i += 1) {
    const b = input.capTable.finalBreakdown[i]!;
    const r = sheet.addRow([b.stakeholder, b.category, b.ownershipPct / 100, b.impliedValue]);
    styleDataRow(r, 4, i % 2 === 1);
    r.getCell(2).alignment = { vertical: 'middle', horizontal: 'center' };
    r.getCell(3).numFmt = '0.00%';
    r.getCell(4).numFmt = currFmt;
  }

  autoFitColumns(sheet, 14, 28);
  return { lastCapRow };
}

function buildBusinessCaseSheet(
  workbook: ExcelJS.Workbook,
  input: ExcelExportInput,
  currFmt: string,
): { npvRow: number; irrRow: number } {
  const sheet = workbook.addWorksheet('Business_Case', {
    views: [{ state: 'frozen', ySplit: 1 }],
  });

  const bc = input.businessCase;
  const residualVal = input.model.businessCase.oneTimeResidualValue ?? 0;
  const horizonYears = bc.base.yearlyFlows.length;
  const lastCfRow = 2 + horizonYears;
  const waccRow = lastCfRow + 2;
  const npvRow = waccRow + 1;
  const irrRow = waccRow + 2;

  const headers = [
    'Year',
    'CapEx',
    'Benefit',
    'OpEx',
    'Residual Value',
    'Net Cash Flow',
    'Cumulative Cash Flow',
    'Discounted Cash Flow',
  ];
  const headerRow = sheet.addRow(headers);
  styleHeaderRow(headerRow, headers.length);

  // Year 0
  const y0 = sheet.addRow([
    0,
    bc.initialInvestment,
    0,
    0,
    0,
    { formula: 'C2-B2-D2+E2', result: -bc.initialInvestment },
    { formula: 'F2', result: -bc.initialInvestment },
    { formula: 'F2', result: -bc.initialInvestment },
  ]);
  styleDataRow(y0, headers.length, false);
  y0.getCell(1).numFmt = '0';
  for (let c = 2; c <= 8; c += 1) {
    y0.getCell(c).numFmt = currFmt;
  }

  // Years 1..N
  for (let i = 0; i < horizonYears; i += 1) {
    const flow = bc.base.yearlyFlows[i]!;
    const r = i + 3;
    const isFinal = i === horizonYears - 1;
    const rowResidual = isFinal ? residualVal : 0;

    const row = sheet.addRow([
      flow.year,
      0,
      flow.benefit,
      flow.cost,
      rowResidual,
      { formula: `C${r}-B${r}-D${r}+E${r}`, result: flow.netFlow },
      { formula: `G${r - 1}+F${r}`, result: flow.cumulativeFlow },
      { formula: `F${r}/((1+$B$${waccRow})^A${r})`, result: flow.discountedFlow },
    ]);
    styleDataRow(row, headers.length, i % 2 === 0);
    row.getCell(1).numFmt = '0';
    for (let c = 2; c <= 8; c += 1) {
      row.getCell(c).numFmt = currFmt;
    }
  }

  sheet.addRow([]);

  const rWacc = sheet.addRow(['Discount Rate (WACC)', bc.discountRatePct / 100]);
  styleDataRow(rWacc, 2, false);
  rWacc.getCell(1).font = { bold: true };
  rWacc.getCell(2).numFmt = '0.00%';

  const rNpv = sheet.addRow([
    'Base NPV',
    { formula: `NPV(B${waccRow},F3:F${lastCfRow})+F2`, result: bc.base.npv },
  ]);
  styleDataRow(rNpv, 2, true);
  rNpv.getCell(1).font = { bold: true };
  rNpv.getCell(2).numFmt = currFmt;
  rNpv.getCell(2).font = { bold: true };

  const rIrr = sheet.addRow([
    'Base IRR',
    {
      formula: `IFERROR(IRR(F2:F${lastCfRow}),0)`,
      result: bc.base.irrPct !== null ? bc.base.irrPct / 100 : 0,
    },
  ]);
  styleDataRow(rIrr, 2, false);
  rIrr.getCell(1).font = { bold: true };
  rIrr.getCell(2).numFmt = '0.00%';
  rIrr.getCell(2).font = { bold: true };

  const rPi = sheet.addRow([
    'Profitability Index',
    { formula: `IF(B2>0,(B${npvRow}+B2)/B2,0)`, result: bc.base.profitabilityIndex },
  ]);
  styleDataRow(rPi, 2, true);
  rPi.getCell(2).numFmt = '0.00"x"';

  const rPayback = sheet.addRow([
    'Simple Payback (Years)',
    bc.base.simplePaybackYears ?? 'N/A',
  ]);
  styleDataRow(rPayback, 2, false);
  if (typeof bc.base.simplePaybackYears === 'number') {
    rPayback.getCell(2).numFmt = '0.00';
  }

  const rDecision = sheet.addRow(['Decision Gate', bc.decision]);
  styleTotalRow(rDecision, 2);

  sheet.addRow([]);
  const scenHdr = sheet.addRow(['Scenario Comparison', 'NPV', 'IRR %', 'Profitability Index', 'Payback (Yrs)', 'ROI %']);
  styleHeaderRow(scenHdr, 6);
  const scenarios = [bc.bear, bc.base, bc.bull];
  for (let i = 0; i < scenarios.length; i += 1) {
    const s = scenarios[i]!;
    const sr = sheet.addRow([
      s.scenario.toUpperCase(),
      s.npv,
      s.irrPct !== null ? s.irrPct / 100 : 0,
      s.profitabilityIndex,
      s.simplePaybackYears ?? 'N/A',
      s.roiPct / 100,
    ]);
    styleDataRow(sr, 6, i % 2 === 1);
    sr.getCell(2).numFmt = currFmt;
    sr.getCell(3).numFmt = '0.00%';
    sr.getCell(4).numFmt = '0.00"x"';
    if (typeof s.simplePaybackYears === 'number') {
      sr.getCell(5).numFmt = '0.00';
    }
    sr.getCell(6).numFmt = '0.0%';
  }

  autoFitColumns(sheet, 14, 30);
  return { npvRow, irrRow };
}

function buildBalanceSheet(
  workbook: ExcelJS.Workbook,
  input: ExcelExportInput,
  currFmt: string,
): { lastBsRow: number } {
  const sheet = workbook.addWorksheet('Balance_Sheet', {
    views: [{ state: 'frozen', ySplit: 1 }],
  });

  const headers = [
    'Month',
    'Cash',
    'AR',
    'Inventory',
    'DTA',
    'Total Current Assets',
    'Net PP&E',
    'Total Assets',
    'AP',
    'Deferred Revenue',
    'Short-Term Debt',
    'Total Current Liabilities',
    'Long-Term Debt',
    'Total Liabilities',
    'Paid-In Capital',
    'Retained Earnings',
    'Total Equity',
    'Total L+E',
    'Balance Check',
  ];
  const headerRow = sheet.addRow(headers);
  styleHeaderRow(headerRow, headers.length);

  const rows = input.projection.monthlyRows;
  for (let idx = 0; idx < rows.length; idx += 1) {
    const m = rows[idx]!;
    const bs = m.balanceSheet;
    const r = idx + 2;

    const row = sheet.addRow([
      `M${m.month}`,
      bs.cash,
      bs.accountsReceivable,
      bs.inventory,
      bs.deferredTaxAsset,
      { formula: `SUM(B${r}:E${r})`, result: bs.totalCurrentAssets },
      bs.netPpe,
      { formula: `F${r}+G${r}`, result: bs.totalAssets },
      bs.accountsPayable,
      bs.deferredRevenue,
      bs.shortTermDebt,
      { formula: `SUM(I${r}:K${r})`, result: bs.totalCurrentLiabilities },
      bs.longTermDebt,
      { formula: `L${r}+M${r}`, result: bs.totalLiabilities },
      bs.paidInCapital,
      bs.retainedEarnings,
      { formula: `O${r}+P${r}`, result: bs.totalEquity },
      { formula: `N${r}+Q${r}`, result: bs.totalLiabilitiesAndEquity },
      { formula: `H${r}-R${r}`, result: bs.balanceCheck },
    ]);
    styleDataRow(row, headers.length, idx % 2 === 1);
    for (let c = 2; c <= headers.length; c += 1) {
      row.getCell(c).numFmt = currFmt;
    }
  }

  const lastBsRow = 1 + rows.length;
  const lastBs = rows[rows.length - 1]?.balanceSheet;
  const totalRow = sheet.addRow([
    'Ending Balance',
    { formula: `B${lastBsRow}`, result: lastBs?.cash ?? 0 },
    { formula: `C${lastBsRow}`, result: lastBs?.accountsReceivable ?? 0 },
    { formula: `D${lastBsRow}`, result: lastBs?.inventory ?? 0 },
    { formula: `E${lastBsRow}`, result: lastBs?.deferredTaxAsset ?? 0 },
    { formula: `F${lastBsRow}`, result: lastBs?.totalCurrentAssets ?? 0 },
    { formula: `G${lastBsRow}`, result: lastBs?.netPpe ?? 0 },
    { formula: `H${lastBsRow}`, result: lastBs?.totalAssets ?? 0 },
    { formula: `I${lastBsRow}`, result: lastBs?.accountsPayable ?? 0 },
    { formula: `J${lastBsRow}`, result: lastBs?.deferredRevenue ?? 0 },
    { formula: `K${lastBsRow}`, result: lastBs?.shortTermDebt ?? 0 },
    { formula: `L${lastBsRow}`, result: lastBs?.totalCurrentLiabilities ?? 0 },
    { formula: `M${lastBsRow}`, result: lastBs?.longTermDebt ?? 0 },
    { formula: `N${lastBsRow}`, result: lastBs?.totalLiabilities ?? 0 },
    { formula: `O${lastBsRow}`, result: lastBs?.paidInCapital ?? 0 },
    { formula: `P${lastBsRow}`, result: lastBs?.retainedEarnings ?? 0 },
    { formula: `Q${lastBsRow}`, result: lastBs?.totalEquity ?? 0 },
    { formula: `R${lastBsRow}`, result: lastBs?.totalLiabilitiesAndEquity ?? 0 },
    { formula: `H${lastBsRow + 1}-R${lastBsRow + 1}`, result: lastBs?.balanceCheck ?? 0 },
  ]);
  styleTotalRow(totalRow, headers.length);
  for (let c = 2; c <= headers.length; c += 1) {
    totalRow.getCell(c).numFmt = currFmt;
  }

  autoFitColumns(sheet, 13, 24);
  return { lastBsRow };
}

function buildCashFlowSchedulesSheet(
  workbook: ExcelJS.Workbook,
  input: ExcelExportInput,
  currFmt: string,
): { lastCfSchedRow: number } {
  const sheet = workbook.addWorksheet('Cash_Flow_Schedules', {
    views: [{ state: 'frozen', ySplit: 1 }],
  });

  const headers = [
    'Month',
    'Operating CF (CFO)',
    'Investing CF (-CapEx)',
    'Financing CF',
    'Net Cash Flow',
    'FCFF',
    'FCFE',
    'Ending Net PP&E',
    'Ending Total Debt',
    'Ending NOL Balance',
    'NOL Utilized',
  ];
  const headerRow = sheet.addRow(headers);
  styleHeaderRow(headerRow, headers.length);

  const rows = input.projection.monthlyRows;
  let sumOcf = 0;
  let sumCfi = 0;
  let sumCff = 0;
  let sumNetCf = 0;
  let sumFcff = 0;
  let sumFcfe = 0;
  let sumNolUtilized = 0;

  for (let idx = 0; idx < rows.length; idx += 1) {
    const m = rows[idx]!;
    const r = idx + 2;
    sumOcf = roundCents(sumOcf + m.operatingCashFlow);
    sumCfi = roundCents(sumCfi + m.investingCashFlow);
    sumCff = roundCents(sumCff + m.financingCashFlow);
    sumNetCf = roundCents(sumNetCf + m.netCashFlow);
    sumFcff = roundCents(sumFcff + m.fcff);
    sumFcfe = roundCents(sumFcfe + m.fcfe);
    sumNolUtilized = roundCents(sumNolUtilized + m.nolUtilized);

    const row = sheet.addRow([
      `M${m.month}`,
      m.operatingCashFlow,
      m.investingCashFlow,
      m.financingCashFlow,
      { formula: `B${r}+C${r}+D${r}`, result: m.netCashFlow },
      m.fcff,
      m.fcfe,
      m.balanceSheet.netPpe,
      m.balanceSheet.totalDebt,
      m.nolEndingBalance,
      m.nolUtilized,
    ]);
    styleDataRow(row, headers.length, idx % 2 === 1);
    for (let c = 2; c <= headers.length; c += 1) {
      row.getCell(c).numFmt = currFmt;
    }
  }

  const lastCfSchedRow = 1 + rows.length;
  const lastRow = rows[rows.length - 1];
  const totalRow = sheet.addRow([
    'Total / Ending',
    { formula: `SUM(B2:B${lastCfSchedRow})`, result: sumOcf },
    { formula: `SUM(C2:C${lastCfSchedRow})`, result: sumCfi },
    { formula: `SUM(D2:D${lastCfSchedRow})`, result: sumCff },
    { formula: `SUM(E2:E${lastCfSchedRow})`, result: sumNetCf },
    { formula: `SUM(F2:F${lastCfSchedRow})`, result: sumFcff },
    { formula: `SUM(G2:G${lastCfSchedRow})`, result: sumFcfe },
    { formula: `H${lastCfSchedRow}`, result: lastRow?.balanceSheet.netPpe ?? 0 },
    { formula: `I${lastCfSchedRow}`, result: lastRow?.balanceSheet.totalDebt ?? 0 },
    { formula: `J${lastCfSchedRow}`, result: lastRow?.nolEndingBalance ?? 0 },
    { formula: `SUM(K2:K${lastCfSchedRow})`, result: sumNolUtilized },
  ]);
  styleTotalRow(totalRow, headers.length);
  for (let c = 2; c <= headers.length; c += 1) {
    totalRow.getCell(c).numFmt = currFmt;
  }

  autoFitColumns(sheet, 14, 24);
  return { lastCfSchedRow };
}

function populateSummarySheet(
  sheet: ExcelJS.Worksheet,
  input: ExcelExportInput,
  refs: {
    lastPnlRow: number;
    totalGrossProfit: number;
    totalEbitda: number;
    totalNetIncome: number;
    lastCohortRow: number;
    lastCapRow: number;
    npvRow: number;
    irrRow: number;
    lastBsRow: number;
    lastCfSchedRow: number;
  },
  currFmt: string,
): void {
  const { model, projection, scenarioComparison, capTable, businessCase } = input;
  const horizon = projection.horizonMonths;
  const lastCohort = projection.cohortRows[projection.cohortRows.length - 1];

  const titleRow = sheet.addRow([`${model.metadata.name} (${model.metadata.id}) — Board Financial Summary`]);
  titleRow.font = { bold: true, size: 14, color: { argb: 'FF0E1512' } };
  titleRow.height = 26;

  const subRow = sheet.addRow([
    `Scenario: ${projection.scenario.toUpperCase()} | Currency: ${model.metadata.currency} | Stage: ${model.metadata.stage} | Horizon: ${horizon}M | Actuals Blended: ${projection.actualsBlendedMonths}M`,
  ]);
  subRow.font = { italic: true, size: 10, color: { argb: 'FF4B5563' } };
  sheet.addRow([]);

  const kpiHdr = sheet.addRow(['Executive Board KPI (Live Formula)', 'Value', 'Cross-Sheet Reference']);
  styleHeaderRow(kpiHdr, 3);

  const liveKpis: Array<{
    label: string;
    formula: string;
    result: number;
    fmt: string;
    note: string;
  }> = [
    {
      label: `Ending ARR (M${horizon})`,
      formula: `'36Mo_PnL'!D${refs.lastPnlRow}`,
      result: projection.metrics.endingArr,
      fmt: currFmt,
      note: '36Mo_PnL Ending ARR',
    },
    {
      label: `Ending MRR (M${horizon})`,
      formula: `'36Mo_PnL'!C${refs.lastPnlRow}`,
      result: projection.metrics.endingMrr,
      fmt: currFmt,
      note: '36Mo_PnL Ending MRR',
    },
    {
      label: `Ending Customers (M${horizon})`,
      formula: `'36Mo_PnL'!B${refs.lastPnlRow}`,
      result: projection.metrics.endingCustomers,
      fmt: '#,##0.0',
      note: '36Mo_PnL Ending Customers',
    },
    {
      label: `Total ${horizon}-Month Revenue`,
      formula: `SUM('36Mo_PnL'!E2:E${refs.lastPnlRow})`,
      result: projection.totalRevenue,
      fmt: currFmt,
      note: 'Cumulative Recognized Revenue',
    },
    {
      label: `Total ${horizon}-Month Cash Collected`,
      formula: `SUM('36Mo_PnL'!F2:F${refs.lastPnlRow})`,
      result: projection.totalCashCollected,
      fmt: currFmt,
      note: 'Cumulative Cash Collected',
    },
    {
      label: `Total ${horizon}-Month Gross Profit`,
      formula: `SUM('36Mo_PnL'!H2:H${refs.lastPnlRow})`,
      result: refs.totalGrossProfit,
      fmt: currFmt,
      note: 'Cumulative Gross Profit',
    },
    {
      label: 'Ending Gross Margin %',
      formula: `'36Mo_PnL'!I${refs.lastPnlRow}`,
      result: projection.metrics.grossMarginPct / 100,
      fmt: '0.0%',
      note: '36Mo_PnL Ending Gross Margin',
    },
    {
      label: `Total ${horizon}-Month EBITDA`,
      formula: `SUM('36Mo_PnL'!N2:N${refs.lastPnlRow})`,
      result: refs.totalEbitda,
      fmt: currFmt,
      note: 'Cumulative EBITDA',
    },
    {
      label: `Total ${horizon}-Month Net Income`,
      formula: `SUM('36Mo_PnL'!P2:P${refs.lastPnlRow})`,
      result: refs.totalNetIncome,
      fmt: currFmt,
      note: 'Cumulative Net Income',
    },
    {
      label: `Ending Cash (M${horizon})`,
      formula: `'36Mo_PnL'!T${refs.lastPnlRow}`,
      result: projection.endingCash,
      fmt: currFmt,
      note: '36Mo_PnL Ending Cash Balance',
    },
    {
      label: 'Total Fundraising Raised',
      formula: `SUM('36Mo_PnL'!R2:R${refs.lastPnlRow})`,
      result: projection.totalFundraising,
      fmt: currFmt,
      note: 'Cumulative Equity & SAFE Inflows',
    },
    {
      label: 'Ending Monthly NRR %',
      formula: `'Cohorts'!J${refs.lastCohortRow}`,
      result: (lastCohort?.nrrPct ?? 100) / 100,
      fmt: '0.0%',
      note: 'Cohorts Ending Monthly NRR',
    },
    {
      label: 'Ending Monthly GRR %',
      formula: `'Cohorts'!I${refs.lastCohortRow}`,
      result: (lastCohort?.grrPct ?? 100) / 100,
      fmt: '0.0%',
      note: 'Cohorts Ending Monthly GRR',
    },
    {
      label: 'Total Founder Dilution %',
      formula: `'Cap_Table'!M${refs.lastCapRow}`,
      result: capTable.totalFounderDilutionPct / 100,
      fmt: '0.00%',
      note: 'Cap_Table Cumulative Founder Dilution',
    },
    {
      label: 'Business Case Base NPV',
      formula: `'Business_Case'!B${refs.npvRow}`,
      result: businessCase.base.npv,
      fmt: currFmt,
      note: 'Business_Case Live =NPV(...) Formula',
    },
    {
      label: 'Business Case Base IRR',
      formula: `'Business_Case'!B${refs.irrRow}`,
      result: businessCase.base.irrPct !== null ? businessCase.base.irrPct / 100 : 0,
      fmt: '0.00%',
      note: 'Business_Case Live =IRR(...) Formula',
    },
  ];

  for (let i = 0; i < liveKpis.length; i += 1) {
    const item = liveKpis[i]!;
    const row = sheet.addRow([
      item.label,
      { formula: item.formula, result: item.result },
      item.note,
    ]);
    styleDataRow(row, 3, i % 2 === 1);
    row.getCell(1).font = { bold: true };
    row.getCell(2).numFmt = item.fmt;
    row.getCell(3).alignment = { vertical: 'middle', horizontal: 'left' };
  }

  sheet.addRow([]);
  const unitHdr = sheet.addRow(['Unit Economics & Efficiency', 'Value', 'Benchmark / Notes']);
  styleHeaderRow(unitHdr, 3);

  const unitStartRow = unitHdr.number + 1;
  // Exact Summary row indices derived dynamically from unitStartRow:
  // +0 Blended ARPA | +1 Paid CAC | +2 Fully Loaded CAC | +3 LTV | +4 LTV:CAC | +5 Payback | +6 Ann. NRR | +7 Ann. GRR
  const arpaRow = unitStartRow;
  const loadedCacRow = unitStartRow + 2;
  const ltvRow = unitStartRow + 3;
  // Executive KPI row references from liveKpis above (rows 5..20): row 11 is Ending Gross Margin % (`'36Mo_PnL'!I{lastPnlRow}`)
  const gmKpiRow = kpiHdr.number + 7;

  const unitRows: Array<{
    label: string;
    value: ExcelJS.CellValue;
    fmt: string;
    note: string;
  }> = [
    {
      label: 'Blended ARPA',
      value: {
        formula: `IF('36Mo_PnL'!B${refs.lastPnlRow}>0,'36Mo_PnL'!C${refs.lastPnlRow}/'36Mo_PnL'!B${refs.lastPnlRow},0)`,
        result: projection.metrics.blendedArpa,
      },
      fmt: currFmt,
      note: '36Mo_PnL Ending MRR / Ending Customers',
    },
    {
      label: 'Paid / Variable CAC',
      value: projection.metrics.paidCac,
      fmt: currFmt,
      note: 'Variable marketing & onboarding CAC input',
    },
    {
      label: 'Fully Loaded CAC (Trailing 3M)',
      value: projection.metrics.cac,
      fmt: currFmt,
      note: 'Trailing 3M Total S&M Spend / New Customers',
    },
    {
      label: 'Customer Lifetime Value (LTV)',
      value: projection.metrics.ltv,
      fmt: currFmt,
      note: 'Gross-margin adjusted LTV',
    },
    {
      label: 'LTV : CAC Ratio',
      value: {
        formula: `IF(B${loadedCacRow}>0,B${ltvRow}/B${loadedCacRow},0)`,
        result: projection.metrics.ltvToCac,
      },
      fmt: '0.00"x"',
      note: 'Target >= 3.0x (LTV / Fully Loaded CAC)',
    },
    {
      label: 'CAC Payback (Months)',
      value: {
        formula: `IF(B${arpaRow}*B${gmKpiRow}>0,B${loadedCacRow}/(B${arpaRow}*B${gmKpiRow}),0)`,
        result: projection.metrics.cacPaybackMonths,
      },
      fmt: '0.0',
      note: 'Target <= 24 months (Loaded CAC / Gross Profit/Mo)',
    },
    {
      label: 'Annualized NRR %',
      value: {
        formula: `(Cohorts!J${refs.lastCohortRow})^12`,
        result: projection.metrics.nrrPct / 100,
      },
      fmt: '0.0%',
      note: 'Compounded 12-month NRR from Cohorts',
    },
    {
      label: 'Annualized GRR %',
      value: {
        formula: `MIN(1,(Cohorts!I${refs.lastCohortRow})^12)`,
        result: projection.metrics.grrPct / 100,
      },
      fmt: '0.0%',
      note: 'Compounded 12-month GRR from Cohorts',
    },
    {
      label: 'Rule of 40 (LTM)',
      value: projection.metrics.ruleOf40 / 100,
      fmt: '0.0%',
      note: 'YoY ARR Growth + LTM EBITDA Margin >= 40%',
    },
    {
      label: 'Burn Multiple',
      value: projection.metrics.burnMultiple,
      fmt: '0.00"x"',
      note: 'Target <= 2.5x',
    },
    {
      label: 'Magic Number',
      value: projection.metrics.magicNumber,
      fmt: '0.00"x"',
      note: 'Target >= 0.75x',
    },
    {
      label: 'Trailing 12M Monthly Burn',
      value: projection.trailingMonthlyBurn,
      fmt: currFmt,
      note: 'Smoothed operating cash burn',
    },
    {
      label: 'Runway (Months)',
      value: projection.runwayMonths ?? 'Self-Sustaining',
      fmt: typeof projection.runwayMonths === 'number' ? '0.0' : '@',
      note: projection.cashOutMonth ? `Cash-Out Cliff at M${projection.cashOutMonth}` : 'No cash-out within horizon',
    },
    {
      label: 'EBITDA Break-Even Month',
      value: projection.breakEvenMonth ?? 'Beyond Horizon',
      fmt: typeof projection.breakEvenMonth === 'number' ? '0' : '@',
      note: 'First month with EBITDA >= 0',
    },
  ];

  for (let i = 0; i < unitRows.length; i += 1) {
    const item = unitRows[i]!;
    const row = sheet.addRow([item.label, item.value, item.note]);
    styleDataRow(row, 3, i % 2 === 1);
    row.getCell(2).numFmt = item.fmt;
    row.getCell(3).alignment = { vertical: 'middle', horizontal: 'left' };
  }

  sheet.addRow([]);
  const scenHdr = sheet.addRow([
    'Scenario Comparison',
    'Ending ARR',
    'Total Revenue',
    'Ending Cash',
    'LTV:CAC',
    'Rule of 40',
  ]);
  styleHeaderRow(scenHdr, 6);
  const scenarios = [scenarioComparison.bear, scenarioComparison.base, scenarioComparison.bull];
  for (let i = 0; i < scenarios.length; i += 1) {
    const s = scenarios[i]!;
    const row = sheet.addRow([
      s.scenario.toUpperCase(),
      s.metrics.endingArr,
      s.totalRevenue,
      s.endingCash,
      s.metrics.ltvToCac,
      s.metrics.ruleOf40 / 100,
    ]);
    styleDataRow(row, 6, i % 2 === 1);
    row.getCell(2).numFmt = currFmt;
    row.getCell(3).numFmt = currFmt;
    row.getCell(4).numFmt = currFmt;
    row.getCell(5).numFmt = '0.00"x"';
    row.getCell(6).numFmt = '0.0%';
  }

  sheet.addRow([]);
  const corpHdr = sheet.addRow([
    'Corporate & Credit KPIs (3-Statement)',
    'Value',
    'Cross-Sheet Reference / Benchmark',
  ]);
  styleHeaderRow(corpHdr, 3);

  const cm = projection.corporateMetrics;
  const lastBs = projection.monthlyRows[projection.monthlyRows.length - 1]?.balanceSheet;
  const corpRows: Array<{
    label: string;
    value: ExcelJS.CellValue;
    fmt: string;
    note: string;
  }> = [
    {
      label: 'Ending Total Assets',
      value: {
        formula: `'Balance_Sheet'!H${refs.lastBsRow}`,
        result: lastBs?.totalAssets ?? 0,
      },
      fmt: currFmt,
      note: 'Balance_Sheet Ending Total Assets',
    },
    {
      label: 'Ending Total Debt',
      value: {
        formula: `'Balance_Sheet'!K${refs.lastBsRow}+'Balance_Sheet'!M${refs.lastBsRow}`,
        result: cm.endingTotalDebt,
      },
      fmt: currFmt,
      note: 'Balance_Sheet Short-Term + Long-Term Debt',
    },
    {
      label: 'Ending Equity',
      value: {
        formula: `'Balance_Sheet'!Q${refs.lastBsRow}`,
        result: lastBs?.totalEquity ?? 0,
      },
      fmt: currFmt,
      note: 'Balance_Sheet Ending Total Equity',
    },
    {
      label: 'Balance Sheet Variance',
      value: {
        formula: `MAX('Balance_Sheet'!S2:S${refs.lastBsRow})`,
        result: cm.maxBalanceSheetVariance,
      },
      fmt: currFmt,
      note: 'Max |Assets - (Liabilities + Equity)| across horizon (Target 0.00)',
    },
    {
      label: 'Total CapEx',
      value: {
        formula: `-SUM('Cash_Flow_Schedules'!C2:C${refs.lastCfSchedRow})`,
        result: cm.totalCapex,
      },
      fmt: currFmt,
      note: 'Cash_Flow_Schedules Cumulative Maintenance + Growth CapEx',
    },
    {
      label: 'Total FCFF',
      value: {
        formula: `SUM('Cash_Flow_Schedules'!F2:F${refs.lastCfSchedRow})`,
        result: cm.totalFcff,
      },
      fmt: currFmt,
      note: 'Cash_Flow_Schedules Cumulative Free Cash Flow to Firm',
    },
    {
      label: 'DSCR (LTM)',
      value: cm.dscr ?? 'N/A',
      fmt: typeof cm.dscr === 'number' ? '0.00"x"' : '@',
      note: 'Debt Service Coverage Ratio (Target >= 1.25x)',
    },
    {
      label: 'Interest Coverage (LTM)',
      value: cm.interestCoverage ?? 'N/A',
      fmt: typeof cm.interestCoverage === 'number' ? '0.00"x"' : '@',
      note: 'EBIT / Interest Expense (Target >= 2.00x)',
    },
    {
      label: 'Current Ratio (Ending)',
      value: cm.currentRatio ?? 'N/A',
      fmt: typeof cm.currentRatio === 'number' ? '0.00"x"' : '@',
      note: 'Current Assets / Current Liabilities (Target >= 1.00x)',
    },
    {
      label: 'Cash Conversion Cycle (Days)',
      value: cm.cashConversionCycleDays,
      fmt: '#,##0.0',
      note: 'DSO + DIO - DPO',
    },
  ];

  for (let i = 0; i < corpRows.length; i += 1) {
    const item = corpRows[i]!;
    const row = sheet.addRow([item.label, item.value, item.note]);
    styleDataRow(row, 3, i % 2 === 1);
    row.getCell(1).font = { bold: true };
    row.getCell(2).numFmt = item.fmt;
    row.getCell(3).alignment = { vertical: 'middle', horizontal: 'left' };
  }

  autoFitColumns(sheet, 16, 40);
}

export class ExcelJsWorkbookExporter implements ExcelWorkbookExporterPort {
  async exportWorkbook(input: ExcelExportInput): Promise<Uint8Array> {
    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'bizmodel-studio (zallfm)';
    workbook.created = new Date();
    workbook.calcProperties.fullCalcOnLoad = true;

    const currFmt = getCurrencyFormat(input.model.metadata.currency);

    const summarySheet = workbook.addWorksheet('Summary');
    const pnlRefs = buildPnlSheet(workbook, input, currFmt);
    const cohortRefs = buildCohortsSheet(workbook, input, currFmt);
    const capRefs = buildCapTableSheet(workbook, input, currFmt);
    const bcRefs = buildBusinessCaseSheet(workbook, input, currFmt);
    const bsRefs = buildBalanceSheet(workbook, input, currFmt);
    const cfSchedRefs = buildCashFlowSchedulesSheet(workbook, input, currFmt);

    populateSummarySheet(
      summarySheet,
      input,
      {
        ...pnlRefs,
        ...cohortRefs,
        ...capRefs,
        ...bcRefs,
        ...bsRefs,
        ...cfSchedRefs,
      },
      currFmt,
    );

    const buffer = await workbook.xlsx.writeBuffer();
    return new Uint8Array(buffer);
  }
}
