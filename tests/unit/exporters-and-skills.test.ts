import { describe, expect, it } from 'vitest';
import {
  SkillValidationError,
  analyzePricing,
  buildAiAdvisoryPrompt,
  composeSkillsPromptBlock,
  evaluateBusinessCase,
  evaluateLeanAccounting,
  evaluateModel,
  exportBoardMemoMarkdown,
  exportCsvPack,
  exportDriverMermaidGraph,
  exportSpecForgeBridge,
  exportStandaloneHtmlReport,
  generateOfflineAdvisory,
  lintModel,
  parseSkillMarkdown,
  runTornadoSensitivity,
  serializeSkillMarkdown,
} from '../../src/domain/index.js';
import { createHealthySaasModel, createSampleSkill } from './fixtures.js';

describe('Exporters, SKILL.md Registry, and AI Prompts', () => {
  it('exports Board Memo Markdown, Standalone HTML, 4-file CSV Pack, SpecForge Bridge, and Mermaid DAG', () => {
    const model = createHealthySaasModel();
    const proj = evaluateModel(model);
    const lint = lintModel(model, { projection: proj, monteCarloIterations: 100 });
    const pricing = analyzePricing(model.pricing);
    const bc = evaluateBusinessCase(model);
    const tornado = runTornadoSensitivity(model);
    const lean = evaluateLeanAccounting(model, tornado, proj);

    const md = exportBoardMemoMarkdown(model, proj, lint);
    expect(md).toContain('# Board Financial Memo: Healthy B2B SaaS Co');
    expect(md).toContain('Rule of 40');
    expect(md).toContain('$');

    const html = exportStandaloneHtmlReport(model, proj, lint);
    expect(html).toContain('<!DOCTYPE html>');
    expect(html).toContain('Annual Milestone Snapshot');
    expect(html).toContain('Runway:');

    // Multi-currency symbols
    const eurModel = createHealthySaasModel();
    eurModel.metadata.currency = 'EUR';
    expect(exportBoardMemoMarkdown(eurModel, proj, lint)).toContain('€');

    const idrModel = createHealthySaasModel();
    idrModel.metadata.currency = 'IDR';
    expect(exportBoardMemoMarkdown(idrModel, proj, lint)).toContain('Rp ');

    const jpyModel = createHealthySaasModel();
    jpyModel.metadata.currency = 'JPY';
    expect(exportStandaloneHtmlReport(jpyModel, proj, lint)).toContain('¥');

    const csvPack = exportCsvPack(model, proj, pricing);
    expect(csvPack.pnlCsv.split('\n')).toHaveLength(37); // header + 36 rows
    expect(csvPack.cohortsCsv.split('\n')).toHaveLength(37);
    expect(csvPack.pricingCsv.split('\n')).toHaveLength(4);
    expect(csvPack.summaryCsv).toContain('endingArr,');

    const bridge = exportSpecForgeBridge(model, proj, bc, lean);
    expect(bridge.businessCaseMd).toContain('# Business Case & Unit Economics');
    expect(bridge.kpiContextYaml).toContain('endingArr:');

    const mermaid = exportDriverMermaidGraph(model, tornado);
    expect(mermaid).toContain('flowchart LR');
    expect(mermaid).toContain('36-Month Cohort Engine');
    expect(mermaid).toContain('$');

    const mermaidIdr = exportDriverMermaidGraph(idrModel, tornado);
    expect(mermaidIdr).toContain('Rp ');
    expect(mermaidIdr).not.toContain('$');
  });

  it('round-trips SKILL.md YAML frontmatter and enforces composeSkillsPromptBlock char budget', () => {
    const skill = createSampleSkill();
    const md = serializeSkillMarkdown(skill);
    const parsed = parseSkillMarkdown(md);
    expect(parsed).toEqual(skill);

    expect(() => parseSkillMarkdown('No frontmatter here')).toThrow(SkillValidationError);

    const block = composeSkillsPromptBlock(
      [
        skill,
        { ...skill, id: 'low-prio', name: 'Low', priority: 10, instructions: 'A'.repeat(500) },
        { ...skill, id: 'disabled', name: 'Disabled', enabled: false, instructions: 'Hidden' },
      ],
      350,
    );
    expect(block.length).toBeLessThanOrEqual(350);
    expect(block).toContain('Tier-1 VC Diligence');
    expect(block).not.toContain('Hidden');
  });

  it('builds AI prompts with skill injection and produces deterministic offline fallbacks for all 4 modes', () => {
    const model = createHealthySaasModel();
    const proj = evaluateModel(model);
    const pricing = analyzePricing(model.pricing);
    const bc = evaluateBusinessCase(model);
    const tornado = runTornadoSensitivity(model);
    const lean = evaluateLeanAccounting(model, tornado, proj);
    const lint = lintModel(model, {
      projection: proj,
      pricing,
      businessCase: bc,
      tornado,
      leanAccounting: lean,
      monteCarloIterations: 100,
    });
    const ctx = { model, projection: proj, lint, pricing, businessCase: bc, leanAccounting: lean, tornado };
    const skill = createSampleSkill();

    const prompt = buildAiAdvisoryPrompt(
      { modelId: model.metadata.id, mode: 'vc-red-team', question: 'Is burn safe?' },
      ctx,
      [skill],
    );
    expect(prompt.systemPrompt).toContain('Tier-1 VC Diligence');
    expect(prompt.userPrompt).toContain('Is burn safe?');

    for (const mode of ['vc-red-team', 'pricing-advisor', 'board-memo', 'pivot-advisor'] as const) {
      const offline = generateOfflineAdvisory({ modelId: model.metadata.id, mode }, ctx, [skill.id]);
      expect(offline.offlineFallback).toBe(true);
      expect(offline.skillsApplied).toEqual([skill.id]);
      expect(offline.content.length).toBeGreaterThan(100);
    }
  });
});
