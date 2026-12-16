import { execFile } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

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

describe('CLI Integration Tests', () => {
  let workDir: string;
  let modelsDir: string;
  let skillsDir: string;
  let exportDir: string;

  beforeAll(() => {
    workDir = mkdtempSync(join(tmpdir(), 'bizmodel-cli-test-'));
    modelsDir = join(workDir, 'models');
    skillsDir = join(workDir, 'skills');
    exportDir = join(workDir, 'exports');
    cpSync(join(PROJECT_ROOT, 'models'), modelsDir, { recursive: true });
    cpSync(join(PROJECT_ROOT, 'skills'), skillsDir, { recursive: true });
  });

  afterAll(() => {
    rmSync(workDir, { recursive: true, force: true });
  });

  it('runs init, list, eval, scenarios, and lint with --fail-under CI gate', async () => {
    const initRes = await runCli(
      ['init', 'cli-new-saas', '--template', 'b2b-saas-plg', '--name', 'CLI SaaS', '--json'],
      modelsDir,
      skillsDir,
    );
    expect(initRes.exitCode).toBe(0);
    expect(JSON.parse(initRes.stdout).metadata.id).toBe('cli-new-saas');

    const evalRes = await runCli(['eval', 'cli-new-saas', '--scenario', 'bull', '--json'], modelsDir, skillsDir);
    expect(evalRes.exitCode).toBe(0);
    expect(JSON.parse(evalRes.stdout).scenario).toBe('bull');

    const scenRes = await runCli(['scenarios', 'cli-new-saas', '--json'], modelsDir, skillsDir);
    expect(scenRes.exitCode).toBe(0);
    const scen = JSON.parse(scenRes.stdout);
    expect(scen.bull.metrics.endingArr).toBeGreaterThan(scen.bear.metrics.endingArr);

    const lintPass = await runCli(['lint', 'b2b-saas-plg', '--fail-under', '80', '--json'], modelsDir, skillsDir);
    expect(lintPass.exitCode).toBe(0);
    expect(JSON.parse(lintPass.stdout).score).toBeGreaterThanOrEqual(80);

    const lintFail = await runCli(['lint', 'b2b-saas-plg', '--fail-under', '101'], modelsDir, skillsDir);
    expect(lintFail.exitCode).toBe(1);

    const initIdr = await runCli(
      ['init', 'cli-idr-saas', '--template', 'b2b-saas-plg', '--currency', 'IDR', '--json'],
      modelsDir,
      skillsDir,
    );
    expect(initIdr.exitCode).toBe(0);
    expect(JSON.parse(initIdr.stdout).metadata.currency).toBe('IDR');
    expect(JSON.parse(initIdr.stdout).financials.cac).toBe(480 * 16_000);

    const convUsd = await runCli(['currency', 'cli-idr-saas', '--to', 'USD', '--json'], modelsDir, skillsDir);
    expect(convUsd.exitCode).toBe(0);
    expect(JSON.parse(convUsd.stdout).metadata.currency).toBe('USD');
    expect(JSON.parse(convUsd.stdout).financials.cac).toBe(480);
  });

  it('runs simulate, tornado, matrix, goalseek, pricing, case, lean, export, skills, and ai', async () => {
    const mc = await runCli(
      ['simulate', 'b2b-saas-plg', '--mode', 'mc', '--iterations', '50', '--seed', '7', '--json'],
      modelsDir,
      skillsDir,
    );
    expect(mc.exitCode).toBe(0);
    expect(JSON.parse(mc.stdout).iterations).toBe(50);

    const tornado = await runCli(['tornado', 'b2b-saas-plg', '--json'], modelsDir, skillsDir);
    expect(tornado.exitCode).toBe(0);
    expect(JSON.parse(tornado.stdout).items).toHaveLength(7);

    const matrix = await runCli(['matrix', 'b2b-saas-plg', '--steps', '3', '--json'], modelsDir, skillsDir);
    expect(matrix.exitCode).toBe(0);
    expect(JSON.parse(matrix.stdout).matrix).toHaveLength(3);

    const goalseek = await runCli(
      ['goalseek', 'b2b-saas-plg', '--driver', 'priceMultiplier', '--metric', 'endingArr', '--target', '4000000', '--json'],
      modelsDir,
      skillsDir,
    );
    expect(goalseek.exitCode).toBe(0);
    expect(JSON.parse(goalseek.stdout).converged).toBe(true);

    const pricing = await runCli(['pricing', 'b2b-saas-plg', '--json'], modelsDir, skillsDir);
    expect(pricing.exitCode).toBe(0);
    expect(JSON.parse(pricing.stdout).vanWestendorp.sampleSize).toBe(25);

    const bc = await runCli(['case', 'corporate-roi-case', '--json'], modelsDir, skillsDir);
    expect(bc.exitCode).toBe(0);
    expect(JSON.parse(bc.stdout).decision).toBe('APPROVE');

    const lean = await runCli(['lean', 'b2b-saas-plg', '--json'], modelsDir, skillsDir);
    expect(lean.exitCode).toBe(0);
    expect(JSON.parse(lean.stdout).pivotRecommendation.decision).toBe('PERSEVERE');

    const expSf = await runCli(
      ['export', 'b2b-saas-plg', '--format', 'specforge', '--out', exportDir],
      modelsDir,
      skillsDir,
    );
    expect(expSf.exitCode).toBe(0);
    expect(existsSync(join(exportDir, 'business-case.md'))).toBe(true);
    expect(existsSync(join(exportDir, 'kpi-context.yaml'))).toBe(true);
    expect(readFileSync(join(exportDir, 'kpi-context.yaml'), 'utf8')).toContain('endingArr:');

    const expCsv = await runCli(
      ['export', 'b2b-saas-plg', '--format', 'csv', '--out', join(exportDir, 'csv')],
      modelsDir,
      skillsDir,
    );
    expect(expCsv.exitCode).toBe(0);
    for (const fname of [
      'pnl.csv',
      'cohorts.csv',
      'pricing.csv',
      'summary.csv',
      'balance-sheet.csv',
      'cash-flow.csv',
    ]) {
      expect(existsSync(join(exportDir, 'csv', fname))).toBe(true);
    }

    const initMfg = await runCli(
      ['init', 'cli-mfg-idr', '--template', 'manufacturing-plant-idr', '--json'],
      modelsDir,
      skillsDir,
    );
    expect(initMfg.exitCode).toBe(0);

    const stmtJson = await runCli(
      ['statements', 'cli-mfg-idr', '--scenario', 'base', '--json'],
      modelsDir,
      skillsDir,
    );
    expect(stmtJson.exitCode).toBe(0);
    const parsedStmt = JSON.parse(stmtJson.stdout);
    expect(parsedStmt.corporateMetrics.isBalanced).toBe(true);
    expect(parsedStmt.corporateMetrics.cashConversionCycleDays).toBe(70);
    expect(parsedStmt.monthlyRows).toHaveLength(36);

    const stmtText = await runCli(['statements', 'cli-mfg-idr'], modelsDir, skillsDir);
    expect(stmtText.exitCode).toBe(0);
    expect(stmtText.stdout).toContain('BALANCED');
    expect(stmtText.stdout).toContain('DSCR:');

    const skillAdd = await runCli(
      ['skills', 'add', 'cli-custom-skill', '--name', 'CLI Skill', '--instructions', 'Audit burn.', '--json'],
      modelsDir,
      skillsDir,
    );
    expect(skillAdd.exitCode).toBe(0);

    const skillDel = await runCli(['skills', 'delete', 'cli-custom-skill', '--json'], modelsDir, skillsDir);
    expect(skillDel.exitCode).toBe(0);

    const ai = await runCli(
      ['ai', 'b2b-saas-plg', '--mode', 'board-memo', '--offline', '--json'],
      modelsDir,
      skillsDir,
    );
    expect(ai.exitCode).toBe(0);
    expect(JSON.parse(ai.stdout).offlineFallback).toBe(true);
  });
});
