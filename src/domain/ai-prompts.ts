/**
 * AI CFO / Advisory Prompt Builders (4 modes) + Deterministic Offline Fallbacks.
 * Zero external dependencies — pure TypeScript only.
 * @author zallfm <16577717+zallfm@users.noreply.github.com>
 */

import { composeSkillsPromptBlock } from './skill-registry.js';
import type {
  AiAdvisoryMode,
  AiAdvisoryRequest,
  AiAdvisoryResponse,
  BusinessCaseResult,
  BusinessModel,
  LeanAccountingResult,
  ModelLintReport,
  PricingAnalysisResult,
  ProjectionResult,
  SkillDefinition,
  TornadoItem,
} from './types.js';

export interface AiModelContext {
  model: BusinessModel;
  projection: ProjectionResult;
  lint: ModelLintReport;
  pricing: PricingAnalysisResult;
  businessCase: BusinessCaseResult;
  leanAccounting: LeanAccountingResult;
  tornado: TornadoItem[];
}

const MODE_SYSTEM_ROLES: Record<AiAdvisoryMode, string> = {
  'vc-red-team':
    'You are a skeptical Tier-1 SaaS Venture Capital Partner performing an institutional investment committee red-team diligence review. Challenge fragile assumptions, unit economics, burn efficiency, and cash runway.',
  'pricing-advisor':
    'You are a B2B SaaS Pricing & Monetization Strategist. Evaluate tier packaging, blended ARPA, Van Westendorp Price Sensitivity Meter bounds (PMC/OPP/IPP/PME), and annual upfront working capital impact.',
  'board-memo':
    'You are a Fractional CFO preparing a concise, high-signal quarterly Board Memo covering ARR trajectory, retention (NRR/GRR), Rule of 40, Burn Multiple, cash runway, and key execution priorities.',
  'pivot-advisor':
    'You are a Lean Startup & Innovation Accounting Coach. Analyze Leap-of-Faith Assumptions, Validation Ladder evidence, Build-Measure-Learn experiments, and recommend whether to Persevere, Tune the Engine, or execute a specific Eric Ries Pivot.',
};

/**
 * Builds system and user prompts for BYOK LLM providers with optional SKILL.md injection.
 */
export function buildAiAdvisoryPrompt(
  req: AiAdvisoryRequest,
  ctx: AiModelContext,
  skills: readonly SkillDefinition[] = [],
): { systemPrompt: string; userPrompt: string } {
  const skillsBlock = composeSkillsPromptBlock(skills, 2400);
  const systemParts = [
    MODE_SYSTEM_ROLES[req.mode],
    'Ground every claim strictly in the provided quantitative financial metrics. Cite exact numbers and rule IDs.',
    'Keep the response crisp and executive-ready (under 350 words) using concise Markdown headings and bullet points; focus directly on the highest-impact risks, numbers, and actions.',
  ];
  if (skillsBlock) {
    systemParts.push(skillsBlock);
  }

  const m = ctx.projection.metrics;
  const topTornado = ctx.tornado.slice(0, 3);
  const topRisks = ctx.leanAccounting.topRisks.slice(0, 3);

  const contextLines = [
    `Model: ${ctx.model.metadata.name} (${ctx.model.metadata.id}) | Stage: ${ctx.model.metadata.stage} | Currency: ${ctx.model.metadata.currency}`,
    `Scenario: ${ctx.projection.scenario.toUpperCase()} (${ctx.projection.horizonMonths} months)`,
    `Ending ARR: ${m.endingArr} | Ending MRR: ${m.endingMrr} | Ending Customers: ${m.endingCustomers} | Blended ARPA: ${m.blendedArpa}`,
    `Gross Margin: ${m.grossMarginPct}% | LTV: ${m.ltv} | CAC: ${m.cac} | LTV:CAC: ${m.ltvToCac}x | CAC Payback: ${m.cacPaybackMonths} mo`,
    `NRR: ${m.nrrPct}% | GRR: ${m.grrPct}% | Rule of 40: ${m.ruleOf40}% | Burn Multiple: ${m.burnMultiple}x | Magic Number: ${m.magicNumber}`,
    `Ending Cash: ${ctx.projection.endingCash} | Cash-Out Month: ${ctx.projection.cashOutMonth ?? 'None'} | Runway: ${ctx.projection.runwayMonths ?? 'Self-sustaining'} mo | Break-Even Month: ${ctx.projection.breakEvenMonth ?? 'None'}`,
    `Equity Dilution: ${m.totalEquityDilutionPct}% | Fundraising Total: ${ctx.projection.totalFundraising}`,
    `Lint Score: ${ctx.lint.score}/100 (Grade ${ctx.lint.grade}, ${ctx.lint.status}) | Failed Rules: ${ctx.lint.findings.map((f) => `${f.ruleId}:${f.title}`).join('; ') || 'None'}`,
    `Pricing Status: ${ctx.pricing.pricePositionStatus} | Van Westendorp: ${ctx.pricing.vanWestendorp ? `PMC=${ctx.pricing.vanWestendorp.pmc}, OPP=${ctx.pricing.vanWestendorp.opp}, IPP=${ctx.pricing.vanWestendorp.ipp}, PME=${ctx.pricing.vanWestendorp.pme}` : 'No survey'}`,
    `Business Case Decision: ${ctx.businessCase.decision} | Base NPV: ${ctx.businessCase.base.npv} | Base IRR: ${ctx.businessCase.base.irrPct ?? 'N/A'}% | PI: ${ctx.businessCase.base.profitabilityIndex}`,
    `Top Sensitivity Drivers: ${topTornado.map((t) => `${t.label} (swing=${t.absSwing})`).join(', ')}`,
    `Lean Accounting Decision: ${ctx.leanAccounting.pivotRecommendation.decision} | Top Risks: ${topRisks.map((r) => `${r.title} [risk=${r.riskScore}, L${r.validationLevel}]`).join('; ')}`,
  ];

  if (req.question) {
    contextLines.push('', `User Question: ${req.question}`);
  }

  return {
    systemPrompt: systemParts.join('\n\n'),
    userPrompt: contextLines.join('\n'),
  };
}

/**
 * Generates a rich, deterministic, data-grounded advisory report when no LLM key is configured.
 */
export function generateOfflineAdvisory(
  req: AiAdvisoryRequest,
  ctx: AiModelContext,
  skillsApplied: readonly string[] = [],
): AiAdvisoryResponse {
  const m = ctx.projection.metrics;
  const cur = ctx.model.metadata.currency;
  const topDriver = ctx.tornado[0];
  const highlights: string[] = [];
  const sections: string[] = [];

  if (req.mode === 'vc-red-team') {
    sections.push(`# VC Red-Team Diligence: ${ctx.model.metadata.name}`);
    sections.push(
      `Model health stands at **${ctx.lint.score}/100 (Grade ${ctx.lint.grade} — ${ctx.lint.status})** in the ${ctx.projection.scenario.toUpperCase()} scenario.`,
    );
    sections.push('## Key Diligence Challenges');
    if (m.ltvToCac < 3) {
      highlights.push(`LTV:CAC is ${m.ltvToCac}x (< 3.0x benchmark)`);
      sections.push(`- **Unit Economics Pressure**: LTV:CAC of **${m.ltvToCac}x** and CAC payback of **${m.cacPaybackMonths} months** indicate acquisition efficiency needs tightening before scaling spend.`);
    } else {
      highlights.push(`LTV:CAC is healthy at ${m.ltvToCac}x`);
      sections.push(`- **Unit Economics**: LTV:CAC of **${m.ltvToCac}x** with **${m.cacPaybackMonths} mo** payback supports scalable GTM investment.`);
    }
    if (ctx.projection.cashOutMonth !== null) {
      highlights.push(`Cash-out cliff at Month ${ctx.projection.cashOutMonth}`);
      sections.push(`- **Runway Risk**: Cash exhausts at **Month ${ctx.projection.cashOutMonth}**. Financing or burn reduction is mandatory prior to that cliff.`);
    }
    if (topDriver) {
      highlights.push(`Top sensitivity driver: ${topDriver.label}`);
      sections.push(`- **Sensitivity Concentration**: **${topDriver.label}** drives the largest ARR swing (**${cur} ${topDriver.absSwing}**). Expect IC scrutiny on empirical backing for this lever.`);
    }
    if (ctx.lint.findings.length > 0) {
      sections.push('## Lint Findings to Resolve Before Data Room');
      for (const f of ctx.lint.findings.slice(0, 5)) {
        sections.push(`- **[${f.ruleId}] ${f.title}**: ${f.message}`);
      }
    }
  } else if (req.mode === 'pricing-advisor') {
    sections.push(`# Pricing & Monetization Advisory: ${ctx.model.metadata.name}`);
    sections.push(
      `Current blended ARPA is **${cur} ${m.blendedArpa}/mo** across ${ctx.pricing.tierBreakdown.length} tier(s) (Mix total: ${ctx.pricing.tierMixTotalPct}%).`,
    );
    highlights.push(`Blended ARPA: ${cur} ${m.blendedArpa}/mo`);
    if (ctx.pricing.vanWestendorp) {
      const vw = ctx.pricing.vanWestendorp;
      highlights.push(`Van Westendorp acceptable range: [${vw.pmc}, ${vw.pme}], OPP=${vw.opp}`);
      sections.push(
        `## Van Westendorp PSM Positioning (**${ctx.pricing.pricePositionStatus.toUpperCase()}**)`,
        `- **PMC (Too Cheap Floor)**: ${cur} ${vw.pmc}`,
        `- **OPP (Optimal Price Point)**: ${cur} ${vw.opp}`,
        `- **IPP (Indifference Point)**: ${cur} ${vw.ipp}`,
        `- **PME (Too Expensive Ceiling)**: ${cur} ${vw.pme}`,
        `- **Recommendation**: Target blended ARPA near **${cur} ${vw.opp}** while ensuring tier mix sums to 100%.`,
      );
    } else {
      highlights.push('No Van Westendorp survey data loaded');
      sections.push('- Upload Van Westendorp survey responses to benchmark willingness-to-pay bounds (PMC/OPP/PME).');
    }
    sections.push(
      `## Deferred Revenue & Annual Upfront Impact`,
      `- Annual billing share is **${ctx.model.financials.annualBillingSharePct}%**, generating **${cur} ${ctx.projection.endingDeferredRevenue}** in ending deferred revenue working capital.`,
    );
  } else if (req.mode === 'board-memo') {
    sections.push(`# Executive Board Memo: ${ctx.model.metadata.name}`);
    sections.push(
      `At Month ${ctx.projection.horizonMonths} (${ctx.projection.scenario.toUpperCase()}), projected ARR reaches **${cur} ${m.endingArr}** across **${m.endingCustomers}** customers, with **${cur} ${ctx.projection.endingCash}** ending cash.`,
    );
    highlights.push(`M${ctx.projection.horizonMonths} ARR: ${cur} ${m.endingArr}`);
    highlights.push(`Rule of 40: ${m.ruleOf40}% | Burn Multiple: ${m.burnMultiple}x`);
    sections.push(
      '## Key Performance Metrics',
      `- **Growth & Retention**: NRR **${m.nrrPct}%**, GRR **${m.grrPct}%**, Gross Margin **${m.grossMarginPct}%**.`,
      `- **Efficiency**: Rule of 40 **${m.ruleOf40}%**, Burn Multiple **${m.burnMultiple}x**, Magic Number **${m.magicNumber}**.`,
      `- **Capital & Runway**: Break-even at **Month ${ctx.projection.breakEvenMonth ?? 'N/A'}**, Equity Dilution **${m.totalEquityDilutionPct}%**.`,
      `- **Business Case Gate**: **${ctx.businessCase.decision}** (Base NPV ${cur} ${ctx.businessCase.base.npv}, IRR ${ctx.businessCase.base.irrPct ?? 'N/A'}%).`,
    );
  } else {
    const rec = ctx.leanAccounting.pivotRecommendation;
    sections.push(`# Lean Startup Pivot-or-Persevere Advisory: ${ctx.model.metadata.name}`);
    sections.push(
      `Recommendation: **${rec.decision}** (Confidence: **${rec.confidenceScore}%**) | Engine of Growth: **${ctx.leanAccounting.engineOfGrowth.toUpperCase()}**.`,
    );
    highlights.push(`Decision: ${rec.decision}`);
    if (rec.recommendedPivots.length > 0) {
      highlights.push(`Pivot candidates: ${rec.recommendedPivots.join(', ')}`);
    }
    sections.push('## Rationale', ...rec.reasons.map((r) => `- ${r}`));
    sections.push('## Next Build-Measure-Learn Actions', ...rec.nextActions.map((a) => `- ${a}`));
    if (ctx.leanAccounting.topRisks.length > 0) {
      sections.push(
        '## Top Leap-of-Faith Risks',
        ...ctx.leanAccounting.topRisks.map(
          (r) => `- **${r.title}** (Risk ${r.riskScore}, Level ${r.validationLevel}/5): ${r.statement}`,
        ),
      );
    }
  }

  if (req.question) {
    sections.push('', '## Response to Specific Question', `Regarding "${req.question}": prioritize ${topDriver?.label ?? 'core retention & acquisition levers'} while maintaining Model Lint Score >= 80.`);
  }

  return {
    modelId: ctx.model.metadata.id,
    mode: req.mode,
    provider: 'deterministic-offline',
    model: 'bizmodel-rule-engine-v1',
    offlineFallback: true,
    skillsApplied: [...skillsApplied],
    content: sections.join('\n'),
    keyHighlights: highlights,
    generatedAt: new Date().toISOString(),
  };
}
