/**
 * Pure CSV Parsers (Actuals & Van Westendorp Survey) and Actuals-vs-Plan Variance Engine.
 * Zero external dependencies — pure TypeScript only.
 * @author zallfm <16577717+zallfm@users.noreply.github.com>
 */

import { ModelValidationError } from './errors.js';
import { roundCents } from './financial-math.js';
import type {
  ActualsVarianceMetric,
  ActualsVarianceReport,
  ActualsVarianceRow,
  MonthlyActual,
  ProjectionResult,
  VanWestendorpPoint,
} from './types.js';

function parseCsvRows(csvText: string): { headers: string[]; rows: string[][] } {
  const normalized = csvText.replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
  if (!normalized) {
    throw new ModelValidationError('CSV input is empty');
  }

  const parsedLines: string[][] = [];
  let currentField = '';
  let currentRow: string[] = [];
  let inQuotes = false;

  for (let i = 0; i < normalized.length; i += 1) {
    const ch = normalized[i] ?? '';
    const next = normalized[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        currentField += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        currentField += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      currentRow.push(currentField.trim());
      currentField = '';
    } else if (ch === '\n') {
      currentRow.push(currentField.trim());
      if (currentRow.some((cell) => cell.length > 0)) {
        parsedLines.push(currentRow);
      }
      currentRow = [];
      currentField = '';
    } else {
      currentField += ch;
    }
  }

  currentRow.push(currentField.trim());
  if (currentRow.some((cell) => cell.length > 0)) {
    parsedLines.push(currentRow);
  }

  const headers = parsedLines[0];
  if (!headers || headers.length === 0) {
    throw new ModelValidationError('CSV header row is missing');
  }

  return {
    headers: headers.map((h) => h.trim().toLowerCase().replace(/[^a-z0-9]/g, '')),
    rows: parsedLines.slice(1),
  };
}

function findColumnIndex(headers: readonly string[], aliases: readonly string[]): number {
  for (const alias of aliases) {
    const norm = alias.toLowerCase().replace(/[^a-z0-9]/g, '');
    const idx = headers.indexOf(norm);
    if (idx !== -1) return idx;
  }
  return -1;
}

function parseRequiredNumber(
  row: readonly string[],
  idx: number,
  colName: string,
  rowIndex: number,
): number {
  const raw = row[idx];
  if (raw === undefined || raw.trim() === '') {
    throw new ModelValidationError(`Missing value for '${colName}' at CSV row ${rowIndex + 2}`);
  }

  const isIdrOrRp = /\b(?:rp|idr)\b|rp(?=\s*[-+\d])/i.test(raw);
  let cleaned = raw
    .replace(/\b(?:IDR|USD|EUR|GBP|SGD|AUD|JPY)\b/gi, '')
    .replace(/rp/gi, '')
    .replace(/S\$|A\$/g, '')
    .replace(/[$€£¥%\s]/g, '');

  if (cleaned === '') {
    throw new ModelValidationError(
      `Invalid numeric value '${raw}' for '${colName}' at CSV row ${rowIndex + 2}`,
    );
  }

  const hasDot = cleaned.includes('.');
  const hasComma = cleaned.includes(',');

  if (hasDot && hasComma) {
    const lastDot = cleaned.lastIndexOf('.');
    const lastComma = cleaned.lastIndexOf(',');
    if (lastComma > lastDot) {
      // Indonesian / European style: 1.500.000,50
      cleaned = cleaned.replace(/\./g, '').replace(/,/g, '.');
    } else {
      // US style: 1,500,000.50
      cleaned = cleaned.replace(/,/g, '');
    }
  } else if (hasDot) {
    const dotCount = (cleaned.match(/\./g) ?? []).length;
    if (dotCount >= 2) {
      if (/^[+-]?\d{1,3}(\.\d{3})+$/.test(cleaned)) {
        cleaned = cleaned.replace(/\./g, '');
      }
    } else if (isIdrOrRp && /^[+-]?[1-9]\d{0,2}\.\d{3}$/.test(cleaned)) {
      // Indonesian single thousand-dot notation with Rp/IDR prefix (e.g. Rp 500.000)
      cleaned = cleaned.replace(/\./g, '');
    }
  } else if (hasComma) {
    // US thousand-comma formatting (e.g. Rp 1,500,000 or $8,000)
    cleaned = cleaned.replace(/,/g, '');
  }

  const num = Number(cleaned);
  if (!Number.isFinite(num)) {
    throw new ModelValidationError(
      `Invalid numeric value '${raw}' for '${colName}' at CSV row ${rowIndex + 2}`,
    );
  }
  return num;
}

/**
 * Parses monthly actuals CSV into MonthlyActual[].
 */
export function parseActualsCsv(csvText: string): MonthlyActual[] {
  const { headers, rows } = parseCsvRows(csvText);
  if (rows.length === 0) {
    throw new ModelValidationError('Actuals CSV must contain at least one data row');
  }

  const colMonth = findColumnIndex(headers, ['month', 'm']);
  const colPeriod = findColumnIndex(headers, ['period', 'date']);
  const colNewCust = findColumnIndex(headers, ['newcustomers', 'new_customers', 'newcust']);
  const colChurnedCust = findColumnIndex(headers, [
    'churnedcustomers',
    'churned_customers',
    'churned',
  ]);
  const colEndCust = findColumnIndex(headers, [
    'endingcustomers',
    'ending_customers',
    'customers',
  ]);
  const colMrr = findColumnIndex(headers, ['mrr', 'endingmrr']);
  const colRevenue = findColumnIndex(headers, ['revenue', 'recognizedrevenue']);
  const colCogs = findColumnIndex(headers, ['cogs']);
  const colOpex = findColumnIndex(headers, ['opex', 'totalopex']);
  const colCash = findColumnIndex(headers, ['endingcash', 'ending_cash', 'cash']);

  const requiredCols: [number, string][] = [
    [colMonth, 'month'],
    [colNewCust, 'newCustomers'],
    [colChurnedCust, 'churnedCustomers'],
    [colEndCust, 'endingCustomers'],
    [colMrr, 'mrr'],
    [colRevenue, 'revenue'],
    [colCogs, 'cogs'],
    [colOpex, 'opex'],
    [colCash, 'endingCash'],
  ];

  for (const [idx, name] of requiredCols) {
    if (idx === -1) {
      throw new ModelValidationError(`Actuals CSV is missing required column '${name}'`);
    }
  }

  return rows.map((row, rIdx) => {
    const month = Math.floor(parseRequiredNumber(row, colMonth, 'month', rIdx));
    if (month < 1) {
      throw new ModelValidationError(`Invalid month '${month}' at CSV row ${rIdx + 2}`);
    }
    const period = colPeriod !== -1 && row[colPeriod] ? row[colPeriod] : `M${month}`;
    return {
      month,
      period,
      newCustomers: parseRequiredNumber(row, colNewCust, 'newCustomers', rIdx),
      churnedCustomers: parseRequiredNumber(row, colChurnedCust, 'churnedCustomers', rIdx),
      endingCustomers: parseRequiredNumber(row, colEndCust, 'endingCustomers', rIdx),
      mrr: parseRequiredNumber(row, colMrr, 'mrr', rIdx),
      revenue: parseRequiredNumber(row, colRevenue, 'revenue', rIdx),
      cogs: parseRequiredNumber(row, colCogs, 'cogs', rIdx),
      opex: parseRequiredNumber(row, colOpex, 'opex', rIdx),
      endingCash: parseRequiredNumber(row, colCash, 'endingCash', rIdx),
    };
  });
}

/**
 * Parses Van Westendorp Price Sensitivity Meter CSV responses into VanWestendorpPoint[].
 */
export function parseVanWestendorpCsv(csvText: string): VanWestendorpPoint[] {
  const { headers, rows } = parseCsvRows(csvText);
  if (rows.length === 0) {
    throw new ModelValidationError('Van Westendorp CSV must contain at least one response row');
  }

  const colId = findColumnIndex(headers, ['respondentid', 'id', 'respondent']);
  const colTooCheap = findColumnIndex(headers, ['toocheap', 'too_cheap']);
  const colCheap = findColumnIndex(headers, ['cheap', 'bargain', 'goodvalue']);
  const colExpensive = findColumnIndex(headers, ['expensive', 'gettingexpensive']);
  const colTooExpensive = findColumnIndex(headers, ['tooexpensive', 'too_expensive']);

  if (colTooCheap === -1 || colCheap === -1 || colExpensive === -1 || colTooExpensive === -1) {
    throw new ModelValidationError(
      'Van Westendorp CSV must include columns: tooCheap, cheap (or bargain), expensive, tooExpensive',
    );
  }

  return rows.map((row, rIdx) => {
    const tooCheap = parseRequiredNumber(row, colTooCheap, 'tooCheap', rIdx);
    const cheap = parseRequiredNumber(row, colCheap, 'cheap', rIdx);
    const expensive = parseRequiredNumber(row, colExpensive, 'expensive', rIdx);
    const tooExpensive = parseRequiredNumber(row, colTooExpensive, 'tooExpensive', rIdx);

    if (tooCheap > cheap || cheap > expensive || expensive > tooExpensive) {
      throw new ModelValidationError(
        `Van Westendorp row ${rIdx + 2} violates monotonic ordering tooCheap <= cheap <= expensive <= tooExpensive`,
      );
    }

    return {
      respondentId: colId !== -1 && row[colId] ? row[colId] : `R${rIdx + 1}`,
      tooCheap,
      cheap,
      expensive,
      tooExpensive,
    };
  });
}

function buildVarianceMetric(
  planned: number,
  actual: number,
  higherIsFavorable: boolean,
): ActualsVarianceMetric {
  const variance = roundCents(actual - planned);
  const variancePct =
    Math.abs(planned) > 1e-6 ? roundCents((variance / Math.abs(planned)) * 100) : 0;
  const favorable = higherIsFavorable ? variance >= 0 : variance <= 0;
  return {
    planned: roundCents(planned),
    actual: roundCents(actual),
    variance,
    variancePct,
    favorable,
  };
}

/**
 * Compares recorded MonthlyActual[] against a model ProjectionResult.
 */
export function calculateActualsVariance(
  projection: ProjectionResult,
  actuals: readonly MonthlyActual[],
): ActualsVarianceReport {
  const planByMonth = new Map(projection.monthlyRows.map((r) => [r.month, r]));
  const sortedActuals = [...actuals].sort((a, b) => a.month - b.month);
  const rows: ActualsVarianceRow[] = [];

  let totalPlannedRevenue = 0;
  let totalActualRevenue = 0;

  for (const act of sortedActuals) {
    const plan = planByMonth.get(act.month);
    if (!plan) {
      continue;
    }
    totalPlannedRevenue = roundCents(totalPlannedRevenue + plan.revenue);
    totalActualRevenue = roundCents(totalActualRevenue + act.revenue);

    rows.push({
      month: act.month,
      period: act.period ?? `M${act.month}`,
      mrr: buildVarianceMetric(plan.mrr, act.mrr, true),
      revenue: buildVarianceMetric(plan.revenue, act.revenue, true),
      endingCustomers: buildVarianceMetric(plan.customers, act.endingCustomers, true),
      cogs: buildVarianceMetric(plan.cogs, act.cogs, false),
      opex: buildVarianceMetric(plan.totalOpex, act.opex, false),
      endingCash: buildVarianceMetric(plan.endingCash, act.endingCash, true),
    });
  }

  const totalRevenueVariance = roundCents(totalActualRevenue - totalPlannedRevenue);
  const totalRevenueVariancePct =
    totalPlannedRevenue > 0
      ? roundCents((totalRevenueVariance / totalPlannedRevenue) * 100)
      : 0;
  const latest = rows[rows.length - 1];

  return {
    modelId: projection.modelId,
    monthsCompared: rows.length,
    totalPlannedRevenue,
    totalActualRevenue,
    totalRevenueVariance,
    totalRevenueVariancePct,
    latestMrrVariancePct: latest?.mrr.variancePct ?? 0,
    latestCashVariance: latest?.endingCash.variance ?? 0,
    rows,
  };
}
