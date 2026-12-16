/**
 * Root Application Shell: Editorial Fintech Workbench.
 * Manages active model, Bear/Base/Bull scenario, 150ms debounced Driver Rail overrides,
 * 7 segmented workbench pills, theme persistence, and modals/drawers.
 * @author zallfm <16577717+zallfm@users.noreply.github.com>
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  BarChart3,
  Briefcase,
  Compass,
  FileCode2,
  Layers,
  Tag,
} from 'lucide-react';
import type {
  BusinessCaseResult,
  BusinessModel,
  DriverOverrides,
  ModelLintReport,
  ProjectionResult,
  ScenarioName,
  SkillDefinition,
  TornadoDriverKey,
} from '../domain/types.js';
import { api, type ModelSummaryDto } from './api.js';
import { clearModelCache } from './utils/view-cache.js';
import {
  DriverRail,
  extractDriverValues,
  type DriverRailValues,
} from './components/DriverRail.js';
import { HeaderBar, type ThemeMode } from './components/HeaderBar.js';
import { AiCfoDrawer } from './components/modals/AiCfoDrawer.js';
import { CurrencyModal } from './components/modals/CurrencyModal.js';
import { NewModelModal } from './components/modals/NewModelModal.js';
import { SkillsStudioModal } from './components/modals/SkillsStudioModal.js';
import { BusinessCaseWorkbench } from './components/workbenches/BusinessCaseWorkbench.js';
import { LeanAccountingWorkbench } from './components/workbenches/LeanAccountingWorkbench.js';
import { OverviewWorkbench } from './components/workbenches/OverviewWorkbench.js';
import { PnlCohortsWorkbench } from './components/workbenches/PnlCohortsWorkbench.js';
import { PricingWorkbench } from './components/workbenches/PricingWorkbench.js';
import { RiskSimulationWorkbench } from './components/workbenches/RiskSimulationWorkbench.js';
import { YamlScenariosWorkbench } from './components/workbenches/YamlScenariosWorkbench.js';

type WorkbenchTab =
  | 'overview'
  | 'pnl'
  | 'pricing'
  | 'risk'
  | 'business-case'
  | 'lean'
  | 'yaml';

const WORKBENCH_TABS: { id: WorkbenchTab; label: string; Icon: typeof BarChart3 }[] = [
  { id: 'overview', label: 'Overview', Icon: BarChart3 },
  { id: 'pnl', label: 'P&L & Cohorts', Icon: Layers },
  { id: 'pricing', label: 'Pricing & PSM', Icon: Tag },
  { id: 'risk', label: 'Risk & Goal-Seek', Icon: Activity },
  { id: 'business-case', label: 'Business Case', Icon: Briefcase },
  { id: 'lean', label: 'Lean Accounting', Icon: Compass },
  { id: 'yaml', label: 'YAML & Exports', Icon: FileCode2 },
];

const THEME_STORAGE_KEY = 'bizmodel:theme';

function loadInitialTheme(): ThemeMode {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'dark' || saved === 'light') return saved;
  } catch {
    // ignore
  }
  return 'light';
}

function areDriversEqual(a: DriverRailValues, b: DriverRailValues): boolean {
  return (
    Math.abs(a.monthlyNewCustomers - b.monthlyNewCustomers) < 1e-6 &&
    Math.abs(a.monthlyAcquisitionGrowthPct - b.monthlyAcquisitionGrowthPct) < 1e-6 &&
    Math.abs(a.monthlyLogoChurnPct - b.monthlyLogoChurnPct) < 1e-6 &&
    Math.abs(a.monthlyExpansionPct - b.monthlyExpansionPct) < 1e-6 &&
    Math.abs(a.priceMultiplier - b.priceMultiplier) < 1e-6 &&
    Math.abs(a.cacPerCustomer - b.cacPerCustomer) < 1e-6 &&
    Math.abs(a.startingCash - b.startingCash) < 1e-6 &&
    Math.abs(a.discountRatePct - b.discountRatePct) < 1e-6
  );
}

function toDriverOverrides(v: DriverRailValues, blendActuals: boolean): DriverOverrides {
  return {
    monthlyNewCustomers: v.monthlyNewCustomers,
    monthlyCustomerGrowthRatePct: v.monthlyAcquisitionGrowthPct,
    monthlyLogoChurnRatePct: v.monthlyLogoChurnPct,
    monthlyExpansionRatePct: v.monthlyExpansionPct,
    priceMultiplier: v.priceMultiplier,
    cac: v.cacPerCustomer,
    initialCash: v.startingCash,
    discountRatePct: v.discountRatePct,
    ...(blendActuals ? { blendActuals: true } : {}),
  };
}

export function App() {
  const [theme, setTheme] = useState<ThemeMode>(loadInitialTheme);
  const [models, setModels] = useState<ModelSummaryDto[]>([]);
  const [selectedModelId, setSelectedModelId] = useState<string>('');
  const [model, setModel] = useState<BusinessModel | null>(null);
  const [scenario, setScenario] = useState<ScenarioName>('base');
  const [activeTab, setActiveTab] = useState<WorkbenchTab>('overview');

  const [driverRailOpen, setDriverRailOpen] = useState(true);
  const [driverValues, setDriverValues] = useState<DriverRailValues | null>(null);
  const [blendActuals, setBlendActuals] = useState(false);
  const [projection, setProjection] = useState<ProjectionResult | null>(null);
  const [lint, setLint] = useState<ModelLintReport | null>(null);
  const [businessCase, setBusinessCase] = useState<BusinessCaseResult | null>(null);

  const [loading, setLoading] = useState(true);
  const [evaluating, setEvaluating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [skills, setSkills] = useState<SkillDefinition[]>([]);
  const [newModelOpen, setNewModelOpen] = useState(false);
  const [currencyModalOpen, setCurrencyModalOpen] = useState(false);
  const [skillsOpen, setSkillsOpen] = useState(false);
  const [aiCfoOpen, setAiCfoOpen] = useState(false);

  const debounceRef = useRef<number | null>(null);
  const evalSeqRef = useRef(0);
  const evalAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // ignore
    }
  }, [theme]);

  const refreshModelsList = useCallback(async (preferId?: string) => {
    const list = await api.listModels();
    setModels(list);
    if (preferId) {
      setSelectedModelId(preferId);
    } else {
      const preferredDefault = list.find((m) => m.id === 'b2b-saas-plg') ?? list[0];
      if (preferredDefault) {
        setSelectedModelId((prev) =>
          prev && list.some((m) => m.id === prev) ? prev : preferredDefault.id,
        );
      } else {
        setSelectedModelId('');
      }
    }
    return list;
  }, []);

  // Initial load: models + skills
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    Promise.all([api.listModels(), api.listSkills()])
      .then(([modelList, skillList]) => {
        if (cancelled) return;
        setModels(modelList);
        setSkills(skillList);
        const preferred = modelList.find((m) => m.id === 'b2b-saas-plg') ?? modelList[0];
        if (preferred) {
          setSelectedModelId(preferred.id);
        } else {
          setLoading(false);
        }
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : 'Failed to connect to BizModel Studio API');
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Load full BusinessModel + initial evaluation when selectedModelId changes
  useEffect(() => {
    if (!selectedModelId) return;
    let cancelled = false;
    if (debounceRef.current !== null) {
      window.clearTimeout(debounceRef.current);
      debounceRef.current = null;
    }
    evalAbortRef.current?.abort();
    evalAbortRef.current = null;
    evalSeqRef.current += 1;
    setBlendActuals(false);
    setLoading(true);
    setError(null);

    Promise.all([
      api.getModel(selectedModelId),
      api.evaluateModel(selectedModelId, { scenario }),
    ])
      .then(([loadedModel, evalRes]) => {
        if (cancelled) return;
        setModel(loadedModel);
        setDriverValues(extractDriverValues(loadedModel));
        setProjection(evalRes.projection);
        setLint(evalRes.lint);
        setBusinessCase(evalRes.businessCase ?? null);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : 'Failed to load financial model');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
      if (debounceRef.current !== null) {
        window.clearTimeout(debounceRef.current);
        debounceRef.current = null;
      }
      evalAbortRef.current?.abort();
      evalAbortRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedModelId]);

  // Debounced 150ms live evaluation whenever driverValues, scenario, or blendActuals changes
  const scheduleEvaluate = useCallback(
    (
      modelId: string,
      nextScenario: ScenarioName,
      nextDrivers: DriverRailValues,
      nextBlendActuals: boolean,
    ) => {
      if (debounceRef.current !== null) {
        window.clearTimeout(debounceRef.current);
      }
      evalAbortRef.current?.abort();
      const seq = ++evalSeqRef.current;
      setEvaluating(true);

      debounceRef.current = window.setTimeout(() => {
        const controller = new AbortController();
        evalAbortRef.current = controller;
        api
          .evaluateModel(
            modelId,
            {
              scenario: nextScenario,
              overrides: toDriverOverrides(nextDrivers, nextBlendActuals),
            },
            controller.signal,
          )
          .then((res) => {
            if (seq !== evalSeqRef.current || controller.signal.aborted) return;
            setError(null);
            setProjection(res.projection);
            setLint(res.lint);
            setBusinessCase(res.businessCase ?? null);
          })
          .catch((err) => {
            if (seq !== evalSeqRef.current || controller.signal.aborted) return;
            if (err instanceof Error && err.name === 'AbortError') return;
            setError(err instanceof Error ? err.message : 'Live evaluation failed');
          })
          .finally(() => {
            if (seq === evalSeqRef.current) {
              setEvaluating(false);
            }
          });
      }, 150);
    },
    [],
  );

  const handleChangeScenario = (nextScenario: ScenarioName) => {
    setScenario(nextScenario);
    if (model && driverValues) {
      scheduleEvaluate(model.metadata.id, nextScenario, driverValues, blendActuals);
    }
  };

  const handleDriverChange = (nextDrivers: DriverRailValues) => {
    setDriverValues(nextDrivers);
    if (model) {
      scheduleEvaluate(model.metadata.id, scenario, nextDrivers, blendActuals);
    }
  };

  const handleToggleBlendActuals = (nextBlend: boolean) => {
    setBlendActuals(nextBlend);
    if (model && driverValues) {
      scheduleEvaluate(model.metadata.id, scenario, driverValues, nextBlend);
    }
  };

  const savedDrivers = useMemo(
    () => (model ? extractDriverValues(model) : null),
    [model],
  );

  const isDirty = useMemo(() => {
    if (!savedDrivers || !driverValues) return false;
    return !areDriversEqual(savedDrivers, driverValues);
  }, [savedDrivers, driverValues]);

  const handleSaveModel = async (nextModel: BusinessModel) => {
    setSaving(true);
    setError(null);
    try {
      const updated = await api.updateModel(nextModel.metadata.id, nextModel);
      clearModelCache(updated.metadata.id);
      setModel(updated);
      const freshDrivers = extractDriverValues(updated);
      setDriverValues(freshDrivers);
      const evalRes = await api.evaluateModel(updated.metadata.id, {
        scenario,
        ...(blendActuals ? { overrides: { blendActuals: true } } : {}),
      });
      setProjection(evalRes.projection);
      setLint(evalRes.lint);
      setBusinessCase(evalRes.businessCase ?? null);
      await refreshModelsList(updated.metadata.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save model');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveDriversToYaml = async () => {
    if (!model || !driverValues) return;
    await handleSaveModel({
      ...model,
      financials: {
        ...model.financials,
        monthlyNewCustomers: driverValues.monthlyNewCustomers,
        monthlyCustomerGrowthRatePct: driverValues.monthlyAcquisitionGrowthPct,
        monthlyLogoChurnRatePct: driverValues.monthlyLogoChurnPct,
        monthlyExpansionRatePct: driverValues.monthlyExpansionPct,
        cac: driverValues.cacPerCustomer,
        initialCash: driverValues.startingCash,
        waccPct: driverValues.discountRatePct,
      },
      pricing: {
        ...model.pricing,
        priceMultiplier: driverValues.priceMultiplier,
      },
      businessCase: {
        ...model.businessCase,
        discountRatePct: driverValues.discountRatePct,
      },
    });
  };

  const handleResetDrivers = () => {
    if (!model) return;
    const base = extractDriverValues(model);
    setDriverValues(base);
    scheduleEvaluate(model.metadata.id, scenario, base, blendActuals);
  };

  const handleModelRefreshed = async (updated: BusinessModel) => {
    clearModelCache(updated.metadata.id);
    setModel(updated);
    const freshDrivers = extractDriverValues(updated);
    setDriverValues(freshDrivers);
    const evalRes = await api.evaluateModel(updated.metadata.id, {
      scenario,
      ...(blendActuals ? { overrides: { blendActuals: true } } : {}),
    });
    setProjection(evalRes.projection);
    setLint(evalRes.lint);
    setBusinessCase(evalRes.businessCase ?? null);
    await refreshModelsList(updated.metadata.id);
  };

  const handleConvertCurrency = async (
    currency: string,
    fxRate: number | undefined,
    scaleValues: boolean,
  ) => {
    if (!model) return;
    const updated = await api.convertModelCurrency(model.metadata.id, {
      currency,
      fxRate,
      scaleValues,
    });
    await handleModelRefreshed(updated);
  };

  const handleApplyGoalSeekDriver = (driver: TornadoDriverKey, value: number) => {
    if (!model || !driverValues) return;
    const nextDrivers: DriverRailValues = { ...driverValues };
    if (driver === 'monthlyNewCustomers') nextDrivers.monthlyNewCustomers = Math.round(value);
    if (driver === 'monthlyCustomerGrowthRatePct') nextDrivers.monthlyAcquisitionGrowthPct = Number(value.toFixed(2));
    if (driver === 'monthlyLogoChurnRatePct') nextDrivers.monthlyLogoChurnPct = Number(value.toFixed(2));
    if (driver === 'monthlyExpansionRatePct') nextDrivers.monthlyExpansionPct = Number(value.toFixed(2));
    if (driver === 'priceMultiplier') nextDrivers.priceMultiplier = Number(value.toFixed(3));
    if (driver === 'cac') nextDrivers.cacPerCustomer = Number(value.toFixed(2));

    if (driver === 'cogsPctOfRevenue') {
      void handleSaveModel({
        ...model,
        financials: { ...model.financials, cogsPctOfRevenue: Number(value.toFixed(2)) },
      });
      return;
    }

    handleDriverChange(nextDrivers);
    setDriverRailOpen(true);
  };

  const handleDeleteCurrentModel = async () => {
    if (!model || models.length <= 1) return;
    const confirmed = window.confirm(
      `Delete model "${model.metadata.name}" (${model.metadata.id})? This cannot be undone.`,
    );
    if (!confirmed) return;
    setError(null);
    try {
      await api.deleteModel(model.metadata.id);
      clearModelCache(model.metadata.id);
      const remaining = await api.listModels();
      setModels(remaining);
      const next = remaining.find((m) => m.id === 'b2b-saas-plg') ?? remaining[0];
      setSelectedModelId(next ? next.id : '');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete model');
    }
  };

  const activeSkillCount = skills.filter((s) => s.enabled).length;

  return (
    <div className="h-screen w-screen flex flex-col overflow-hidden" style={{ backgroundColor: 'var(--bg-canvas)', color: 'var(--text-primary)' }}>
      <HeaderBar
        models={models}
        selectedModelId={selectedModelId}
        onSelectModel={setSelectedModelId}
        canDeleteModel={models.length > 1 && Boolean(model)}
        onDeleteModel={handleDeleteCurrentModel}
        scenario={scenario}
        onChangeScenario={handleChangeScenario}
        activeCurrency={model?.metadata.currency}
        onOpenCurrency={model ? () => setCurrencyModalOpen(true) : undefined}
        driverRailOpen={driverRailOpen}
        onToggleDriverRail={() => setDriverRailOpen((p) => !p)}
        onOpenNewModel={() => setNewModelOpen(true)}
        activeSkillCount={activeSkillCount}
        onOpenSkills={() => setSkillsOpen(true)}
        onOpenAiCfo={() => setAiCfoOpen(true)}
        onJumpToExport={() => setActiveTab('yaml')}
        theme={theme}
        onToggleTheme={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
      />

      <div className="flex-1 min-h-0 flex overflow-hidden">
        {/* Left Collapsible 290px Live Interactive Driver Rail */}
        {driverRailOpen && model && driverValues && (
          <DriverRail
            model={model}
            values={driverValues}
            dirty={isDirty}
            saving={saving}
            evaluating={evaluating}
            onChange={handleDriverChange}
            onSaveToYaml={handleSaveDriversToYaml}
            onReset={handleResetDrivers}
          />
        )}

        {/* Main Workbench Canvas */}
        <main className="flex-1 min-w-0 overflow-y-auto p-4 md:p-5 space-y-4">
          {/* Editorial Title Strip & 7 Segmented Workbench Pills */}
          <div className="flex flex-wrap items-end justify-between gap-3 pb-3 border-b" style={{ borderColor: 'var(--border)' }}>
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-widest" style={{ color: 'var(--accent)' }}>
                {model ? `${model.metadata.industry} • ${model.metadata.stage.toUpperCase()} • ${model.metadata.currency}` : 'Financial Modeling Workbench'}
              </div>
              <h1 className="font-serif-editorial text-3xl leading-tight mt-0.5">
                {model ? model.metadata.name : 'BizModel Studio'}
              </h1>
              {model?.metadata.description && (
                <p className="text-xs mt-0.5 max-w-2xl" style={{ color: 'var(--text-muted)' }}>
                  {model.metadata.description}
                </p>
              )}
            </div>

            {/* 7 Segmented Workbench Pills */}
            <nav
              aria-label="Workbench Views"
              className="flex flex-wrap items-center gap-1 p-1 rounded-lg border"
              style={{ backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border)' }}
            >
              {WORKBENCH_TABS.map(({ id, label, Icon }) => {
                const active = activeTab === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setActiveTab(id)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap"
                    style={{
                      backgroundColor: active ? 'var(--bg-surface)' : 'transparent',
                      color: active ? 'var(--accent)' : 'var(--text-muted)',
                      boxShadow: active ? 'var(--shadow-card)' : 'none',
                    }}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{label}</span>
                  </button>
                );
              })}
            </nav>
          </div>

          {error && (
            <div
              className="text-xs px-3.5 py-2.5 rounded-lg border"
              style={{ backgroundColor: 'var(--crimson-soft)', color: 'var(--crimson)', borderColor: 'var(--crimson)' }}
            >
              {error}
            </div>
          )}

          {loading ? (
            <div className="editorial-card p-10 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
              Loading financial model &amp; deterministic 36-month cohort engine...
            </div>
          ) : !model || !projection || !lint ? (
            <div className="editorial-card p-10 text-center space-y-3">
              <div className="font-serif-editorial text-2xl">No Financial Model Selected</div>
              <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                Create a model from one of the 4 built-in vertical templates to begin.
              </p>
              <button
                type="button"
                onClick={() => setNewModelOpen(true)}
                className="editorial-btn editorial-btn-primary h-8 text-xs"
              >
                + New Model
              </button>
            </div>
          ) : (
            <>
              {activeTab === 'overview' && (
                <OverviewWorkbench model={model} projection={projection} lint={lint} />
              )}
              {activeTab === 'pnl' && (
                <PnlCohortsWorkbench
                  model={model}
                  projection={projection}
                  scenario={scenario}
                  blendActuals={blendActuals}
                  onToggleBlendActuals={handleToggleBlendActuals}
                  onSaveModel={handleSaveModel}
                  onModelRefreshed={handleModelRefreshed}
                />
              )}
              {activeTab === 'pricing' && (
                <PricingWorkbench
                  model={model}
                  activePriceMultiplier={driverValues?.priceMultiplier ?? model.pricing.priceMultiplier ?? 1}
                  onSaveModel={handleSaveModel}
                  onModelRefreshed={handleModelRefreshed}
                />
              )}
              {activeTab === 'risk' && (
                <RiskSimulationWorkbench
                  model={model}
                  projection={projection}
                  scenario={scenario}
                  onApplyGoalSeekDriver={handleApplyGoalSeekDriver}
                />
              )}
              {activeTab === 'business-case' && (
                <BusinessCaseWorkbench
                  model={model}
                  liveBusinessCase={businessCase}
                  liveDiscountRatePct={driverValues?.discountRatePct}
                  onSaveModel={handleSaveModel}
                />
              )}
              {activeTab === 'lean' && (
                <LeanAccountingWorkbench model={model} onSaveModel={handleSaveModel} />
              )}
              {activeTab === 'yaml' && (
                <YamlScenariosWorkbench
                  model={model}
                  scenario={scenario}
                  blendActuals={blendActuals}
                  onModelRefreshed={handleModelRefreshed}
                />
              )}
            </>
          )}
        </main>
      </div>

      <NewModelModal
        open={newModelOpen}
        currentModelId={model?.metadata.id ?? ''}
        currentModelName={model?.metadata.name ?? ''}
        onClose={() => setNewModelOpen(false)}
        onCreated={async (created) => {
          await refreshModelsList(created.metadata.id);
        }}
      />

      <CurrencyModal
        open={currencyModalOpen}
        modelId={model?.metadata.id ?? ''}
        modelName={model?.metadata.name ?? ''}
        currentCurrency={model?.metadata.currency ?? 'USD'}
        currentEndingArr={projection?.metrics.endingArr}
        onClose={() => setCurrencyModalOpen(false)}
        onConvert={handleConvertCurrency}
      />

      <SkillsStudioModal
        open={skillsOpen}
        skills={skills}
        onClose={() => setSkillsOpen(false)}
        onSkillsChanged={setSkills}
      />

      <AiCfoDrawer
        open={aiCfoOpen}
        modelId={model?.metadata.id ?? ''}
        modelName={model?.metadata.name ?? ''}
        scenario={scenario}
        skills={skills}
        onClose={() => setAiCfoOpen(false)}
      />
    </div>
  );
}
