/**
 * Multi-Format Exporters:
 * - Board Memo Markdown
 * - Standalone HTML Report
 * - CSV Pack (P&L, Cohorts, Pricing, Summary)
 * - SpecForge Bridge (business-case.md + kpi-context.yaml)
 * - Driver Mermaid Flowchart
 * Zero external dependencies — pure TypeScript only.
 * @author zallfm <16577717+zallfm@users.noreply.github.com>
 */

import { evaluateBusinessCase } from './business-case-engine.js';
import { CURRENCY_META, type SupportedCurrency, isZeroDecimalCurrency } from './currency.js';
import { evaluateLeanAccounting } from './lean-accounting-engine.js';
import { lintModel } from './model-linter.js';
import { analyzePricing } from './pricing-engine.js';
import { runTornadoSensitivity } from './simulation-engine.js';
import type {
  BusinessCaseResult,
  BusinessModel,
  LeanAccountingResult,
  ModelLintReport,
  PricingAnalysisResult,
  ProjectionResult,
  TornadoItem,
} from './types.js';

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function fmtMoney(val: number, currency: string): string {
  const sign = val < 0 ? '-' : '';
  const code = currency.trim().toUpperCase();
  const meta = CURRENCY_META[code as SupportedCurrency];
  const prefix = meta ? meta.symbol : `${code || currency} `;
  const maxDigits = isZeroDecimalCurrency(code) ? 0 : 2;
  return `${sign}${prefix}${Math.abs(val).toLocaleString('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: maxDigits,
  })}`;
}

/**
 * Generates an executive Board Memo in Markdown format.
 */
export function exportBoardMemoMarkdown(
  model: BusinessModel,
  projection: ProjectionResult,
  lint?: ModelLintReport,
): string {
  const report = lint ?? lintModel(model, { projection });
  const m = projection.metrics;
  const cur = model.metadata.currency;

  const lines: string[] = [
    `# Board Financial Memo: ${model.metadata.name}`,
    '',
    `- **Model ID**: \`${model.metadata.id}\``,
    `- **Stage**: ${model.metadata.stage} | **Industry**: ${model.metadata.industry} | **Currency**: ${cur} | **Scenario**: ${projection.scenario.toUpperCase()}`,
    `- **Lint Health**: **${report.score}/100 (Grade ${report.grade} — ${report.status})**`,
    '',
    '## Executive Summary & Board KPIs',
    '',
    '| Metric | Value | Benchmark / Note |',
    '|---|---:|---|',
    `| Ending ARR (M${projection.horizonMonths}) | ${fmtMoney(m.endingArr, cur)} | MRR: ${fmtMoney(m.endingMrr, cur)} |`,
    `| Ending Customers | ${m.endingCustomers} | Blended ARPA: ${fmtMoney(m.blendedArpa, cur)}/mo |`,
    `| Gross Margin | ${m.grossMarginPct}% | SaaS target >= 75% |`,
    `| LTV : CAC | ${m.ltvToCac}x | Target >= 3.0x (LTV ${fmtMoney(m.ltv, cur)}, CAC ${fmtMoney(m.cac, cur)}) |`,
    `| CAC Payback | ${m.cacPaybackMonths} months | Target <= 24 months |`,
    `| Annualized NRR / GRR | ${m.nrrPct}% / ${m.grrPct}% | Retention health |`,
    `| Rule of 40 | ${m.ruleOf40}% | Target >= 40% |`,
    `| Burn Multiple | ${m.burnMultiple}x | Target <= 2.5x |`,
    `| Magic Number | ${m.magicNumber} | S&M efficiency |`,
    `| Ending Cash | ${fmtMoney(projection.endingCash, cur)} | Runway: ${projection.runwayMonths !== null ? `${projection.runwayMonths} mo` : 'Self-sustaining'} |`,
    `| Break-Even Month | ${projection.breakEvenMonth ?? 'Not in horizon'} | Cash-out cliff: ${projection.cashOutMonth ?? 'None'} |`,
    `| Cumulative Dilution | ${m.totalEquityDilutionPct}% | Fundraising: ${fmtMoney(projection.totalFundraising, cur)} |`,
    '',
    '## Model Lint Findings',
    '',
  ];

  if (report.findings.length === 0) {
    lines.push('All 22 deterministic financial, pricing, risk, lean, and 3-statement checks passed.');
  } else {
    for (const f of report.findings) {
      lines.push(`- **[${f.ruleId}] (${f.severity.toUpperCase()}) ${f.title}**: ${f.message}`);
      lines.push(`  - *Action*: ${f.recommendation}`);
    }
  }

  const cm = projection.corporateMetrics;
  const lastRow = projection.monthlyRows[projection.monthlyRows.length - 1];
  const bs = lastRow?.balanceSheet;

  lines.push('');
  lines.push('## 3-Statement Balance Sheet Check & Credit Ratios');
  lines.push('');
  lines.push('| Metric | Value | Note |');
  lines.push('|---|---:|---|');
  lines.push(
    `| Balance Sheet Identity | ${cm.isBalanced ? 'BALANCED' : 'UNBALANCED'} | Max variance: ${cm.maxBalanceSheetVariance} |`,
  );
  if (bs) {
    lines.push(`| Ending Total Assets | ${fmtMoney(bs.totalAssets, cur)} | Cash + AR + Inv + DTA + Net PP&E |`);
    lines.push(`| Ending Total Liabilities | ${fmtMoney(bs.totalLiabilities, cur)} | AP + DefRev + Debt (${fmtMoney(bs.totalDebt, cur)}) |`);
    lines.push(`| Ending Total Equity | ${fmtMoney(bs.totalEquity, cur)} | Paid-In + Retained Earnings |`);
  }
  lines.push(`| Ending Net PP&E | ${fmtMoney(cm.endingNetPpe, cur)} | Total CapEx: ${fmtMoney(cm.totalCapex, cur)}, D&A: ${fmtMoney(cm.totalDepreciation, cur)} |`);
  lines.push(`| Ending Debt / NOL / DTA | ${fmtMoney(cm.endingTotalDebt, cur)} | NOL: ${fmtMoney(cm.endingNolBalance, cur)}, DTA: ${fmtMoney(cm.endingDta, cur)} |`);
  lines.push(`| DSCR (LTM) | ${cm.dscr !== null ? `${cm.dscr}x` : 'N/A'} | Target >= 1.25x |`);
  lines.push(`| Interest Coverage (LTM) | ${cm.interestCoverage !== null ? `${cm.interestCoverage}x` : 'N/A'} | Target >= 2.0x |`);
  lines.push(`| Gross / Net Debt to EBITDA | ${cm.grossDebtToEbitda !== null ? `${cm.grossDebtToEbitda}x` : 'N/A'} / ${cm.netDebtToEbitda !== null ? `${cm.netDebtToEbitda}x` : 'N/A'} | Leverage ratios |`);
  lines.push(`| Current / Quick Ratio | ${cm.currentRatio !== null ? `${cm.currentRatio}x` : 'N/A'} / ${cm.quickRatio !== null ? `${cm.quickRatio}x` : 'N/A'} | Target Current >= 1.0x |`);
  lines.push(`| Cash Conversion Cycle | ${cm.cashConversionCycleDays} days | DSO + DIO - DPO |`);
  lines.push(`| ROIC / ROE | ${cm.roicPct !== null ? `${cm.roicPct}%` : 'N/A'} / ${cm.roePct !== null ? `${cm.roePct}%` : 'N/A'} | Annualized LTM returns |`);
  lines.push(`| Cumulative FCFF / FCFE | ${fmtMoney(cm.totalFcff, cur)} / ${fmtMoney(cm.totalFcfe, cur)} | Unlevered / Levered FCF |`);

  return lines.join('\n');
}

/**
 * Generates a self-contained HTML board report with inline styles.
 */
export function exportStandaloneHtmlReport(
  model: BusinessModel,
  projection: ProjectionResult,
  lint?: ModelLintReport,
): string {
  const report = lint ?? lintModel(model, { projection });
  const m = projection.metrics;
  const cur = model.metadata.currency;

  const yearEndRows = projection.monthlyRows.filter((r) => r.month % 12 === 0 || r.month === projection.horizonMonths);
  const tableRowsHtml = yearEndRows
    .map(
      (r) => `
      <tr>
        <td>M${r.month}</td>
        <td>${r.customers.toFixed(0)}</td>
        <td>${escapeHtml(fmtMoney(r.mrr, cur))}</td>
        <td>${escapeHtml(fmtMoney(r.arr, cur))}</td>
        <td>${r.grossMarginPct}%</td>
        <td>${escapeHtml(fmtMoney(r.ebitda, cur))}</td>
        <td>${escapeHtml(fmtMoney(r.endingCash, cur))}</td>
        <td>${r.headcount}</td>
      </tr>`,
    )
    .join('\n');

  const findingsHtml =
    report.findings.length === 0
      ? '<p class="ok">All 22 lint rules passed.</p>'
      : `<ul>${report.findings
          .map(
            (f) =>
              `<li><strong>[${escapeHtml(f.ruleId)}] ${escapeHtml(f.title)}</strong> (${escapeHtml(f.severity)}): ${escapeHtml(f.message)}</li>`,
          )
          .join('')}</ul>`;

  const cm = projection.corporateMetrics;
  const lastRow = projection.monthlyRows[projection.monthlyRows.length - 1];
  const bs = lastRow?.balanceSheet;
  const threeStatementHtml = `
  <h2>3-Statement Balance Sheet Check &amp; Credit Ratios</h2>
  <table>
    <thead><tr><th>Metric</th><th>Value</th><th>Note</th></tr></thead>
    <tbody>
      <tr><td>Balance Sheet Check</td><td>${cm.isBalanced ? 'BALANCED' : 'UNBALANCED'}</td><td>Max variance: ${cm.maxBalanceSheetVariance}</td></tr>
      ${bs ? `<tr><td>Ending Total Assets</td><td>${escapeHtml(fmtMoney(bs.totalAssets, cur))}</td><td>Net PP&amp;E: ${escapeHtml(fmtMoney(bs.netPpe, cur))}</td></tr>` : ''}
      ${bs ? `<tr><td>Ending Total Liabilities / Equity</td><td>${escapeHtml(fmtMoney(bs.totalLiabilities, cur))} / ${escapeHtml(fmtMoney(bs.totalEquity, cur))}</td><td>Total Debt: ${escapeHtml(fmtMoney(bs.totalDebt, cur))}</td></tr>` : ''}
      <tr><td>DSCR / Interest Coverage</td><td>${cm.dscr !== null ? `${cm.dscr}x` : 'N/A'} / ${cm.interestCoverage !== null ? `${cm.interestCoverage}x` : 'N/A'}</td><td>Covenant checks</td></tr>
      <tr><td>Current / Quick Ratio</td><td>${cm.currentRatio !== null ? `${cm.currentRatio}x` : 'N/A'} / ${cm.quickRatio !== null ? `${cm.quickRatio}x` : 'N/A'}</td><td>CCC: ${cm.cashConversionCycleDays} days</td></tr>
      <tr><td>ROIC / ROE</td><td>${cm.roicPct !== null ? `${cm.roicPct}%` : 'N/A'} / ${cm.roePct !== null ? `${cm.roePct}%` : 'N/A'}</td><td>NOL: ${escapeHtml(fmtMoney(cm.endingNolBalance, cur))}, DTA: ${escapeHtml(fmtMoney(cm.endingDta, cur))}</td></tr>
      <tr><td>Cumulative FCFF / FCFE</td><td>${escapeHtml(fmtMoney(cm.totalFcff, cur))} / ${escapeHtml(fmtMoney(cm.totalFcfe, cur))}</td><td>Total CapEx: ${escapeHtml(fmtMoney(cm.totalCapex, cur))}</td></tr>
    </tbody>
  </table>`;

  const runwayLabel =
    projection.runwayMonths !== null ? `${projection.runwayMonths} mo` : 'Self-sustaining';

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>${escapeHtml(model.metadata.name)} — Financial Report</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; margin: 2rem auto; max-width: 1000px; color: #0f172a; line-height: 1.5; padding: 0 1rem; }
    h1, h2 { color: #0f172a; }
    .meta { color: #475569; margin-bottom: 1.5rem; }
    .grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 1rem; margin: 1.5rem 0; }
    .card { border: 1px solid #e2e8f0; border-radius: 8px; padding: 1rem; background: #f8fafc; }
    .label { font-size: 0.75rem; text-transform: uppercase; color: #64748b; }
    .value { font-size: 1.35rem; font-weight: 700; margin-top: 0.25rem; }
    .sub { font-size: 0.78rem; color: #64748b; margin-top: 0.2rem; }
    table { width: 100%; border-collapse: collapse; margin: 1.5rem 0; }
    th, td { border-bottom: 1px solid #e2e8f0; padding: 0.6rem 0.75rem; text-align: right; font-size: 0.9rem; }
    th:first-child, td:first-child { text-align: left; }
    th { background: #f1f5f9; font-weight: 600; }
    .ok { color: #15803d; font-weight: 600; }
  </style>
</head>
<body>
  <h1>${escapeHtml(model.metadata.name)}</h1>
  <div class="meta">ID: ${escapeHtml(model.metadata.id)} | Currency: ${escapeHtml(cur)} | Scenario: ${escapeHtml(projection.scenario.toUpperCase())} | Lint: ${report.score}/100 (${report.grade} — ${report.status}) | Runway: ${escapeHtml(runwayLabel)}</div>
  <div class="grid">
    <div class="card"><div class="label">Ending ARR</div><div class="value">${escapeHtml(fmtMoney(m.endingArr, cur))}</div></div>
    <div class="card"><div class="label">Ending Cash</div><div class="value">${escapeHtml(fmtMoney(projection.endingCash, cur))}</div><div class="sub">Runway: ${escapeHtml(runwayLabel)}</div></div>
    <div class="card"><div class="label">LTV : CAC</div><div class="value">${m.ltvToCac}x</div></div>
    <div class="card"><div class="label">Rule of 40</div><div class="value">${m.ruleOf40}%</div></div>
  </div>
  <h2>Annual Milestone Snapshot</h2>
  <table>
    <thead><tr><th>Month</th><th>Customers</th><th>MRR</th><th>ARR</th><th>GM %</th><th>EBITDA</th><th>Ending Cash</th><th>FTE</th></tr></thead>
    <tbody>${tableRowsHtml}</tbody>
  </table>
  <h2>Model Health Findings</h2>
  ${findingsHtml}
  ${threeStatementHtml}
</body>
</html>`;
}

/**
 * Generates a complete CSV pack (P&L, Cohorts, Pricing, Summary, Balance Sheet, Cash Flow).
 */
export function exportCsvPack(
  model: BusinessModel,
  projection: ProjectionResult,
  pricing?: PricingAnalysisResult,
): {
  pnlCsv: string;
  cohortsCsv: string;
  pricingCsv: string;
  summaryCsv: string;
  balanceSheetCsv: string;
  cashFlowCsv: string;
} {
  const pricingRes = pricing ?? analyzePricing(model.pricing);

  const pnlHeader =
    'month,customers,newCustomers,churnedCustomers,mrr,arr,revenue,cashCollected,deferredRevenueDelta,endingDeferredRevenue,cogs,grossProfit,grossMarginPct,rdOpex,smOpex,gaOpex,totalOpex,payrollCost,headcount,ebitda,taxes,netIncome,operatingCashFlow,fundraisingInflow,endingCash';
  const pnlRows = projection.monthlyRows.map((r) =>
    [
      r.month,
      r.customers,
      r.newCustomers,
      r.churnedCustomers,
      r.mrr,
      r.arr,
      r.revenue,
      r.cashCollected,
      r.deferredRevenueDelta,
      r.endingDeferredRevenue,
      r.cogs,
      r.grossProfit,
      r.grossMarginPct,
      r.rdOpex,
      r.smOpex,
      r.gaOpex,
      r.totalOpex,
      r.payrollCost,
      r.headcount,
      r.ebitda,
      r.taxes,
      r.netIncome,
      r.operatingCashFlow,
      r.fundraisingInflow,
      r.endingCash,
    ].join(','),
  );

  const cohortsHeader =
    'month,beginningMrr,newMrr,expansionMrr,contractionMrr,churnedMrr,endingMrr,grrPct,nrrPct,annualizedGrrPct,annualizedNrrPct';
  const cohortsRows = projection.cohortRows.map((c) =>
    [
      c.month,
      c.beginningMrr,
      c.newMrr,
      c.expansionMrr,
      c.contractionMrr,
      c.churnedMrr,
      c.endingMrr,
      c.grrPct,
      c.nrrPct,
      c.annualizedGrrPct,
      c.annualizedNrrPct,
    ].join(','),
  );

  const pricingHeader =
    'tierId,name,baseMonthlyPrice,effectiveMonthlyPrice,customerMixPct,weightedArpaContribution,estimatedGrossMarginPct';
  const pricingRows = pricingRes.tierBreakdown.map((t) =>
    [
      `"${t.id}"`,
      `"${t.name}"`,
      t.baseMonthlyPrice,
      t.effectiveMonthlyPrice,
      t.customerMixPct,
      t.weightedArpaContribution,
      t.estimatedGrossMarginPct,
    ].join(','),
  );

  const m = projection.metrics;
  const summaryRows = [
    'metric,value',
    `modelId,${model.metadata.id}`,
    `currency,${model.metadata.currency}`,
    `scenario,${projection.scenario}`,
    `endingArr,${m.endingArr}`,
    `endingMrr,${m.endingMrr}`,
    `endingCustomers,${m.endingCustomers}`,
    `blendedArpa,${m.blendedArpa}`,
    `grossMarginPct,${m.grossMarginPct}`,
    `ltv,${m.ltv}`,
    `cac,${m.cac}`,
    `ltvToCac,${m.ltvToCac}`,
    `cacPaybackMonths,${m.cacPaybackMonths}`,
    `nrrPct,${m.nrrPct}`,
    `grrPct,${m.grrPct}`,
    `ruleOf40,${m.ruleOf40}`,
    `burnMultiple,${m.burnMultiple}`,
    `magicNumber,${m.magicNumber}`,
    `totalEquityDilutionPct,${m.totalEquityDilutionPct}`,
    `endingCash,${projection.endingCash}`,
    `endingDeferredRevenue,${projection.endingDeferredRevenue}`,
  ];

  const balanceSheetHeader =
    'month,cash,accountsReceivable,inventory,deferredTaxAsset,totalCurrentAssets,netPpe,totalAssets,accountsPayable,deferredRevenue,shortTermDebt,totalCurrentLiabilities,longTermDebt,totalDebt,totalLiabilities,paidInCapital,retainedEarnings,totalEquity,totalLiabilitiesAndEquity,balanceCheck';
  const balanceSheetRows = projection.monthlyRows.map((r) => {
    const b = r.balanceSheet;
    return [
      r.month,
      b.cash,
      b.accountsReceivable,
      b.inventory,
      b.deferredTaxAsset,
      b.totalCurrentAssets,
      b.netPpe,
      b.totalAssets,
      b.accountsPayable,
      b.deferredRevenue,
      b.shortTermDebt,
      b.totalCurrentLiabilities,
      b.longTermDebt,
      b.totalDebt,
      b.totalLiabilities,
      b.paidInCapital,
      b.retainedEarnings,
      b.totalEquity,
      b.totalLiabilitiesAndEquity,
      b.balanceCheck,
    ].join(',');
  });

  const cashFlowHeader =
    'month,netIncome,depreciation,deferredRevenueDelta,workingCapitalDelta,operatingCashFlow,capex,investingCashFlow,fundraisingInflow,debtDraw,debtPrincipalRepayment,financingCashFlow,netCashFlow,beginningCash,endingCash,fcff,fcfe';
  const cashFlowRows = projection.monthlyRows.map((r) =>
    [
      r.month,
      r.netIncome,
      r.depreciation,
      r.deferredRevenueDelta,
      r.workingCapitalDelta,
      r.operatingCashFlow,
      r.capex,
      r.investingCashFlow,
      r.fundraisingInflow,
      r.debtDraw,
      r.debtPrincipalRepayment,
      r.financingCashFlow,
      r.netCashFlow,
      r.beginningCash,
      r.endingCash,
      r.fcff,
      r.fcfe,
    ].join(','),
  );

  return {
    pnlCsv: [pnlHeader, ...pnlRows].join('\n'),
    cohortsCsv: [cohortsHeader, ...cohortsRows].join('\n'),
    pricingCsv: [pricingHeader, ...pricingRows].join('\n'),
    summaryCsv: summaryRows.join('\n'),
    balanceSheetCsv: [balanceSheetHeader, ...balanceSheetRows].join('\n'),
    cashFlowCsv: [cashFlowHeader, ...cashFlowRows].join('\n'),
  };
}

/**
 * Generates SpecForge Bridge artifacts (`business-case.md` + `kpi-context.yaml`)
 * for downstream product/architecture workflows.
 */
export function exportSpecForgeBridge(
  model: BusinessModel,
  projection: ProjectionResult,
  businessCase?: BusinessCaseResult,
  lean?: LeanAccountingResult,
): { businessCaseMd: string; kpiContextYaml: string } {
  const bc = businessCase ?? evaluateBusinessCase(model);
  const leanRes = lean ?? evaluateLeanAccounting(model, undefined, projection);
  const m = projection.metrics;

  const businessCaseMd = [
    `# Business Case & Unit Economics: ${model.metadata.name}`,
    '',
    `> Generated from \`bizmodel-studio\` model \`${model.metadata.id}\` (${projection.scenario.toUpperCase()} scenario).`,
    '',
    '## Investment Gate Summary',
    `- **Decision**: **${bc.decision}**`,
    `- **Base NPV**: ${bc.base.npv} ${model.metadata.currency} (Discount Rate: ${bc.discountRatePct}%)`,
    `- **Base IRR**: ${bc.base.irrPct ?? 'N/A'}%`,
    `- **Payback**: ${bc.base.simplePaybackYears ?? 'N/A'} years (Profitability Index: ${bc.base.profitabilityIndex})`,
    '',
    '## North Star & SaaS Unit Economics',
    `- **North Star Metric**: ${leanRes.northStarMetricName} (Target: ${leanRes.northStarTarget})`,
    `- **Engine of Growth**: ${leanRes.engineOfGrowth}`,
    `- **Ending ARR**: ${m.endingArr} ${model.metadata.currency}`,
    `- **LTV : CAC**: ${m.ltvToCac}x | **CAC Payback**: ${m.cacPaybackMonths} mo`,
    `- **NRR / GRR**: ${m.nrrPct}% / ${m.grrPct}%`,
    '',
    '## Top Leap-of-Faith Assumptions',
    ...leanRes.topRisks.map(
      (r) =>
        `- **${r.title}** (Risk ${r.riskScore}, Level ${r.validationLevel}/5): ${r.statement}`,
    ),
  ].join('\n');

  const kpiContextYaml = [
    `modelId: "${model.metadata.id}"`,
    `name: "${model.metadata.name}"`,
    `currency: "${model.metadata.currency}"`,
    `scenario: "${projection.scenario}"`,
    `northStarMetric:`,
    `  name: "${leanRes.northStarMetricName}"`,
    `  target: ${leanRes.northStarTarget}`,
    `  engineOfGrowth: "${leanRes.engineOfGrowth}"`,
    `saasKpis:`,
    `  endingArr: ${m.endingArr}`,
    `  endingMrr: ${m.endingMrr}`,
    `  blendedArpa: ${m.blendedArpa}`,
    `  grossMarginPct: ${m.grossMarginPct}`,
    `  ltvToCac: ${m.ltvToCac}`,
    `  cacPaybackMonths: ${m.cacPaybackMonths}`,
    `  nrrPct: ${m.nrrPct}`,
    `  grrPct: ${m.grrPct}`,
    `  ruleOf40: ${m.ruleOf40}`,
    `  burnMultiple: ${m.burnMultiple}`,
    `businessCase:`,
    `  decision: "${bc.decision}"`,
    `  baseNpv: ${bc.base.npv}`,
    `  baseIrrPct: ${bc.base.irrPct ?? 'null'}`,
    `  profitabilityIndex: ${bc.base.profitabilityIndex}`,
  ].join('\n');

  return { businessCaseMd, kpiContextYaml };
}

/**
 * Generates a Mermaid flowchart visualizing the financial driver causal DAG.
 */
export function exportDriverMermaidGraph(
  model: BusinessModel,
  tornado?: readonly TornadoItem[],
): string {
  const tornadoItems = tornado ?? runTornadoSensitivity(model);
  const topDriver = tornadoItems[0];
  const cur = model.metadata.currency;

  const lines: string[] = [
    'flowchart LR',
    `  P["Pricing Tiers (Mult: ${model.pricing.priceMultiplier ?? 1}x)"] --> ARPA["Blended ARPA"]`,
    `  ACQ["New Customers (${model.financials.monthlyNewCustomers}/mo, +${model.financials.monthlyCustomerGrowthRatePct}%/mo)"] --> COHORT["36-Month Cohort Engine"]`,
    `  CHURN["Logo Churn (${model.financials.monthlyLogoChurnRatePct}%/mo)"] --> COHORT`,
    `  EXP["Expansion (${model.financials.monthlyExpansionRatePct}%/mo)"] --> COHORT`,
    `  ARPA --> COHORT`,
    `  COHORT --> MRR["Ending MRR & ARR"]`,
    `  COHORT --> DEF["Deferred Revenue (${model.financials.annualBillingSharePct}% Annual)"]`,
    `  MRR --> GP["Gross Profit (${100 - model.financials.cogsPctOfRevenue}% Target Margin)"]`,
    `  HC["Headcount (${model.headcount.roles.length} Roles)"] --> OPEX["Department OpEx (R&D, S&M, G&A)"]`,
    `  CAC["CAC (${fmtMoney(model.financials.cac, cur)})"] --> OPEX`,
    `  GP --> EBITDA["EBITDA & Operating Cash Flow"]`,
    `  OPEX --> EBITDA`,
    `  DEF --> OCF["Operating Cash Flow"]`,
    `  EBITDA --> OCF`,
    `  FR["Fundraising (${model.fundraising.length} Rounds)"] --> CASH["Ending Cash & Runway"]`,
    `  OCF --> CASH`,
  ];

  if (topDriver) {
    lines.push(
      `  TOP["#1 Sensitivity: ${topDriver.label} (Swing ${fmtMoney(topDriver.absSwing, cur)})"] -.-> MRR`,
    );
  }

  return lines.join('\n');
}
