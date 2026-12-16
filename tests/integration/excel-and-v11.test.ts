import { execFile } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import ExcelJS from 'exceljs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createHttpServer } from '../../src/interfaces/http/server.js';

const execFileAsync = promisify(execFile);
const PROJECT_ROOT = resolve(import.meta.dirname, '../..');
const CLI_ENTRY = join(PROJECT_ROOT, 'src/interfaces/cli/index.ts');

async function runCli(
  args: string[],
  modelsDir: string,
  skillsDir: string,
): Promise<{ stdout: string; stderr: string; exitCode: number }> {
  try {
    const { stdout, stderr } = await execFileAsync(
      process.execPath,
      ['--import', 'tsx', CLI_ENTRY, '--models-dir', modelsDir, '--skills-dir', skillsDir, ...args],
      { cwd: PROJECT_ROOT, timeout: 15_000 },
    );
    return { stdout, stderr, exitCode: 0 };
  } catch (err: unknown) {
    const execErr = err as { stdout?: string; stderr?: string; code?: number };
    return {
      stdout: execErr.stdout ?? '',
      stderr: execErr.stderr ?? '',
      exitCode: typeof execErr.code === 'number' ? execErr.code : 1,
    };
  }
}

describe('v1.1 Excel Export, Cap Table, Rolling Reforecast & CLI Integration Tests', () => {
  let workDir: string;
  let modelsDir: string;
  let skillsDir: string;
  let exportDir: string;
  let app: Awaited<ReturnType<typeof createHttpServer>>['app'];

  beforeAll(async () => {
    workDir = mkdtempSync(join(tmpdir(), 'bizmodel-v11-test-'));
    modelsDir = join(workDir, 'models');
    skillsDir = join(workDir, 'skills');
    exportDir = join(workDir, 'exports');
    cpSync(join(PROJECT_ROOT, 'models'), modelsDir, { recursive: true });
    cpSync(join(PROJECT_ROOT, 'skills'), skillsDir, { recursive: true });

    const server = await createHttpServer({ modelsDir, skillsDir });
    app = server.app;
  });

  afterAll(async () => {
    await app.close();
    rmSync(workDir, { recursive: true, force: true });
  });

  it('exports a valid 7-sheet live-formula .xlsx workbook via GET /export/xlsx', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/models/b2b-saas-plg/export/xlsx?scenario=base',
    });
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toBe(
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    expect(res.headers['content-disposition']).toContain('b2b-saas-plg-base.xlsx');

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(Uint8Array.from(res.rawPayload).buffer);

    const sheetNames = wb.worksheets.map((s) => s.name);
    expect(sheetNames).toEqual([
      'Summary',
      '36Mo_PnL',
      'Cohorts',
      'Cap_Table',
      'Business_Case',
      'Balance_Sheet',
      'Cash_Flow_Schedules',
    ]);

    const summary = wb.getWorksheet('Summary')!;
    const pnl = wb.getWorksheet('36Mo_PnL')!;
    const cohorts = wb.getWorksheet('Cohorts')!;
    const capTable = wb.getWorksheet('Cap_Table')!;
    const businessCase = wb.getWorksheet('Business_Case')!;
    const balanceSheet = wb.getWorksheet('Balance_Sheet')!;
    const cashFlowSchedules = wb.getWorksheet('Cash_Flow_Schedules')!;

    // Summary cross-sheet & Unit Economics live formulas
    const summaryArrFormula = (summary.getCell('B5').value as ExcelJS.CellFormulaValue).formula;
    expect(summaryArrFormula).toBe("'36Mo_PnL'!D37");
    const summaryRevFormula = (summary.getCell('B8').value as ExcelJS.CellFormulaValue).formula;
    expect(summaryRevFormula).toBe("SUM('36Mo_PnL'!E2:E37)");
    const summaryFormulas: string[] = [];
    summary.eachRow((row) => {
      row.eachCell((cell) => {
        if (cell.value && typeof cell.value === 'object' && 'formula' in cell.value) {
          summaryFormulas.push((cell.value as ExcelJS.CellFormulaValue).formula);
        }
      });
    });
    expect(summaryFormulas.some((f) => f.includes('Cohorts!J'))).toBe(true); // Annualized NRR formula
    expect(summaryFormulas.some((f) => f.includes("'36Mo_PnL'!C37/'36Mo_PnL'!B37"))).toBe(true); // Blended ARPA formula
    expect(summaryFormulas.some((f) => f.includes("'Balance_Sheet'!H37"))).toBe(true);
    expect(summaryFormulas.some((f) => f.includes("'Cash_Flow_Schedules'!F2:F37"))).toBe(true);

    // 36Mo_PnL live formulas + Total row (A..T backward compatible + U..Y 3-statement bridge)
    expect((pnl.getCell('D2').value as ExcelJS.CellFormulaValue).formula).toBe('C2*12');
    expect((pnl.getCell('H2').value as ExcelJS.CellFormulaValue).formula).toBe('E2-G2');
    expect((pnl.getCell('I2').value as ExcelJS.CellFormulaValue).formula).toBe('IF(E2>0,H2/E2,0)');
    expect((pnl.getCell('M2').value as ExcelJS.CellFormulaValue).formula).toBe('J2+K2+L2');
    expect((pnl.getCell('N2').value as ExcelJS.CellFormulaValue).formula).toBe('H2-M2');
    expect((pnl.getCell('P2').value as ExcelJS.CellFormulaValue).formula).toBe('N2-O2');
    expect((pnl.getCell('T2').value as ExcelJS.CellFormulaValue).formula).toBe('S2+Q2+R2');
    expect((pnl.getCell('V2').value as ExcelJS.CellFormulaValue).formula).toBe('N2-U2');
    expect((pnl.getCell('X2').value as ExcelJS.CellFormulaValue).formula).toBe('V2-W2');
    expect((pnl.getCell('Y2').value as ExcelJS.CellFormulaValue).formula).toBe('X2-O2');
    expect((pnl.getCell('E38').value as ExcelJS.CellFormulaValue).formula).toBe('SUM(E2:E37)');

    // Balance_Sheet & Cash_Flow_Schedules live formulas
    expect((balanceSheet.getCell('F2').value as ExcelJS.CellFormulaValue).formula).toBe('SUM(B2:E2)');
    expect((balanceSheet.getCell('H2').value as ExcelJS.CellFormulaValue).formula).toBe('F2+G2');
    expect((balanceSheet.getCell('L2').value as ExcelJS.CellFormulaValue).formula).toBe('SUM(I2:K2)');
    expect((balanceSheet.getCell('N2').value as ExcelJS.CellFormulaValue).formula).toBe('L2+M2');
    expect((balanceSheet.getCell('Q2').value as ExcelJS.CellFormulaValue).formula).toBe('O2+P2');
    expect((balanceSheet.getCell('R2').value as ExcelJS.CellFormulaValue).formula).toBe('N2+Q2');
    expect((balanceSheet.getCell('S2').value as ExcelJS.CellFormulaValue).formula).toBe('H2-R2');
    expect((cashFlowSchedules.getCell('E2').value as ExcelJS.CellFormulaValue).formula).toBe(
      'B2+C2+D2',
    );

    // Cohorts MRR bridge live formulas
    expect((cohorts.getCell('G2').value as ExcelJS.CellFormulaValue).formula).toBe(
      'B2+C2+D2-E2-F2',
    );
    expect((cohorts.getCell('I2').value as ExcelJS.CellFormulaValue).formula).toContain('B2-E2-F2');
    expect((cohorts.getCell('J2').value as ExcelJS.CellFormulaValue).formula).toContain(
      'B2+D2-E2-F2',
    );

    // Cap_Table live total formula
    expect((capTable.getCell('F2').value as ExcelJS.CellFormulaValue).formula).toBe('SUM(B2:E2)');

    // Business_Case live NPV & IRR formulas
    const bcFormulas: string[] = [];
    businessCase.eachRow((row) => {
      row.eachCell((cell) => {
        if (cell.value && typeof cell.value === 'object' && 'formula' in cell.value) {
          bcFormulas.push((cell.value as ExcelJS.CellFormulaValue).formula);
        }
      });
    });
    expect(bcFormulas.some((f) => f.includes('NPV('))).toBe(true);
    expect(bcFormulas.some((f) => f.includes('IRR('))).toBe(true);

    // Create manufacturing-plant-idr and verify 7-sheet IDR 3-statement workbook
    const mfgCreate = await app.inject({
      method: 'POST',
      url: '/api/v1/models',
      payload: {
        id: 'excel-mfg-idr',
        templateId: 'manufacturing-plant-idr',
      },
    });
    expect(mfgCreate.statusCode).toBe(201);

    const mfgXlsx = await app.inject({
      method: 'GET',
      url: '/api/v1/models/excel-mfg-idr/export/xlsx?scenario=base',
    });
    expect(mfgXlsx.statusCode).toBe(200);
    const mfgWb = new ExcelJS.Workbook();
    await mfgWb.xlsx.load(Uint8Array.from(mfgXlsx.rawPayload).buffer);
    expect(mfgWb.worksheets.map((s) => s.name)).toEqual([
      'Summary',
      '36Mo_PnL',
      'Cohorts',
      'Cap_Table',
      'Business_Case',
      'Balance_Sheet',
      'Cash_Flow_Schedules',
    ]);
    const mfgBs = mfgWb.getWorksheet('Balance_Sheet')!;
    expect((mfgBs.getCell('G37').value as number)).toBeGreaterThan(0); // Ending Net PP&E
    const s37 = mfgBs.getCell('S37').value as ExcelJS.CellFormulaValue;
    expect(s37.formula).toBe('H37-R37');
    expect(s37.result ?? 0).toBe(0); // Balance check === 0
    expect((mfgBs.getCell('H37').value as ExcelJS.CellFormulaValue).result).toBe(
      (mfgBs.getCell('R37').value as ExcelJS.CellFormulaValue).result,
    );
    expect(mfgBs.getCell('B2').numFmt).toContain('Rp ');

    await app.inject({ method: 'DELETE', url: '/api/v1/models/excel-mfg-idr' });
  });

  it('serves /actuals-variance, /cap-table, slug guard on GET /models/:id, and authoritative /evaluate overrides', async () => {
    // Bug #10 slug guard on GET /api/v1/models/:id
    const badSlug = await app.inject({
      method: 'GET',
      url: '/api/v1/models/Bad..Slug',
    });
    expect(badSlug.statusCode).toBe(400);

    // Pre-loaded actuals-variance
    const varRes = await app.inject({
      method: 'GET',
      url: '/api/v1/models/b2b-saas-plg/actuals-variance?scenario=base',
    });
    expect(varRes.statusCode).toBe(200);
    expect(varRes.json().monthsCompared).toBe(6);

    // Cap table waterfall with SAFE + priced Series A & pool refresh
    const capRes = await app.inject({
      method: 'GET',
      url: '/api/v1/models/enterprise-saas-sales/cap-table',
    });
    expect(capRes.statusCode).toBe(200);
    const capBody = capRes.json();
    expect(capBody.snapshots).toHaveLength(3);
    expect(capBody.snapshots[1].instrument).toBe('safe_post_money');
    expect(capBody.snapshots[2].instrument).toBe('priced');
    expect(capBody.snapshots[2].optionPoolPct).toBeCloseTo(12, 1);
    expect(capBody.totalFounderDilutionPct).toBeLessThanOrEqual(45);

    // Evaluate with low initialCash trips FM06 and returns updated businessCase for discountRatePct
    const lowCashEval = await app.inject({
      method: 'POST',
      url: '/api/v1/models/b2b-saas-plg/evaluate',
      payload: {
        scenario: 'base',
        overrides: {
          initialCash: 10000,
          discountRatePct: 18,
        },
      },
    });
    expect(lowCashEval.statusCode).toBe(200);
    const lowCashJson = lowCashEval.json();
    expect(lowCashJson.projection.cashOutMonth).not.toBeNull();
    expect(
      lowCashJson.lint.findings.some((f: { ruleId: string }) => f.ruleId === 'FM06'),
    ).toBe(true);
    expect(lowCashJson.businessCase.discountRatePct).toBe(18);

    // Evaluate with blendActuals: true
    const blendEval = await app.inject({
      method: 'POST',
      url: '/api/v1/models/b2b-saas-plg/evaluate',
      payload: {
        scenario: 'base',
        overrides: { blendActuals: true },
      },
    });
    expect(blendEval.statusCode).toBe(200);
    expect(blendEval.json().projection.actualsBlendedMonths).toBe(6);
  });

  it('runs CLI captable, export --format xlsx, eval --blend-actuals, and simulate --runs', async () => {
    const capCli = await runCli(
      ['captable', 'enterprise-saas-sales', '--json'],
      modelsDir,
      skillsDir,
    );
    expect(capCli.exitCode).toBe(0);
    const capJson = JSON.parse(capCli.stdout);
    expect(capJson.snapshots).toHaveLength(3);
    expect(capJson.totalFounderDilutionPct).toBeLessThanOrEqual(45);

    const xlsxCli = await runCli(
      ['export', 'b2b-saas-plg', '--format', 'xlsx', '--scenario', 'bull', '--out', exportDir],
      modelsDir,
      skillsDir,
    );
    expect(xlsxCli.exitCode).toBe(0);
    const xlsxPath = join(exportDir, 'b2b-saas-plg-bull.xlsx');
    expect(existsSync(xlsxPath)).toBe(true);

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(Uint8Array.from(readFileSync(xlsxPath)).buffer);
    expect(wb.worksheets.map((w) => w.name)).toEqual([
      'Summary',
      '36Mo_PnL',
      'Cohorts',
      'Cap_Table',
      'Business_Case',
      'Balance_Sheet',
      'Cash_Flow_Schedules',
    ]);

    const blendCli = await runCli(
      ['eval', 'b2b-saas-plg', '--blend-actuals', '--json'],
      modelsDir,
      skillsDir,
    );
    expect(blendCli.exitCode).toBe(0);
    expect(JSON.parse(blendCli.stdout).actualsBlendedMonths).toBe(6);

    const simRunsCli = await runCli(
      ['simulate', 'b2b-saas-plg', '--runs', '60', '--seed', '9', '--json'],
      modelsDir,
      skillsDir,
    );
    expect(simRunsCli.exitCode).toBe(0);
    const simJson = JSON.parse(simRunsCli.stdout);
    expect(simJson.iterations).toBe(60);
    expect(simJson.monthlyFan).toHaveLength(36);
  });
});
