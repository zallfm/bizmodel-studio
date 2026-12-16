/**
 * YAML Editor, Bear/Base/Bull Scenario Comparison, & Multi-Format Export Center Workbench.
 * @author zallfm <16577717+zallfm@users.noreply.github.com>
 */

import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  FileCode2,
  FileSpreadsheet,
  RefreshCw,
  Save,
} from 'lucide-react';
import type {
  BusinessModel,
  ProjectionResult,
  ScenarioComparison,
  ScenarioName,
} from '../../../domain/types.js';
import { api } from '../../api.js';
import {
  downloadBinaryBlob,
  downloadTextFile,
  formatMoney,
  formatMultiple,
  formatPct,
} from '../../utils/format.js';
import { getCached, setCached } from '../../utils/view-cache.js';
import {
  DataTable,
  type DataTableColumn,
  type DataTableFilterGroup,
} from '../ui/DataTable.js';
import { MermaidDiagramViewer } from '../ui/MermaidDiagramViewer.js';

export interface YamlScenariosWorkbenchProps {
  model: BusinessModel;
  scenario: ScenarioName;
  blendActuals?: boolean | undefined;
  onModelRefreshed: (nextModel: BusinessModel) => void;
}

type ExportFormatKey = 'memo' | 'html' | 'csv' | 'specforge' | 'mermaid';

type ScenarioMetricCategory = 'Growth & Scale' | 'Unit Economics' | 'Cash & Runway';

interface ScenarioMatrixRow {
  id: string;
  metric: string;
  category: ScenarioMetricCategory;
  bearDisplay: string;
  baseDisplay: string;
  bullDisplay: string;
  bearSort: number;
  baseSort: number;
  bullSort: number;
}

function formatRunwayCell(p: ProjectionResult): string {
  if (p.cashOutMonth !== null) return `Cliff M${p.cashOutMonth}`;
  if (p.runwayMonths !== null) return `${p.runwayMonths} mo`;
  return 'Self-sustaining';
}

function getRunwaySortValue(p: ProjectionResult): number {
  if (p.cashOutMonth !== null) return p.cashOutMonth;
  if (p.runwayMonths !== null) return p.runwayMonths;
  return p.horizonMonths + 100;
}

function buildScenarioMatrixRows(
  comparison: ScenarioComparison,
  cur: string,
): ScenarioMatrixRow[] {
  const { bear, base, bull } = comparison;
  return [
    {
      id: 'ending-arr',
      metric: 'Ending ARR',
      category: 'Growth & Scale',
      bearDisplay: formatMoney(bear.metrics.endingArr, cur),
      baseDisplay: formatMoney(base.metrics.endingArr, cur),
      bullDisplay: formatMoney(bull.metrics.endingArr, cur),
      bearSort: bear.metrics.endingArr,
      baseSort: base.metrics.endingArr,
      bullSort: bull.metrics.endingArr,
    },
    {
      id: 'ending-mrr',
      metric: 'Ending MRR',
      category: 'Growth & Scale',
      bearDisplay: formatMoney(bear.metrics.endingMrr, cur),
      baseDisplay: formatMoney(base.metrics.endingMrr, cur),
      bullDisplay: formatMoney(bull.metrics.endingMrr, cur),
      bearSort: bear.metrics.endingMrr,
      baseSort: base.metrics.endingMrr,
      bullSort: bull.metrics.endingMrr,
    },
    {
      id: 'ending-customers',
      metric: 'Ending Customers',
      category: 'Growth & Scale',
      bearDisplay: String(Math.round(bear.metrics.endingCustomers)),
      baseDisplay: String(Math.round(base.metrics.endingCustomers)),
      bullDisplay: String(Math.round(bull.metrics.endingCustomers)),
      bearSort: Math.round(bear.metrics.endingCustomers),
      baseSort: Math.round(base.metrics.endingCustomers),
      bullSort: Math.round(bull.metrics.endingCustomers),
    },
    {
      id: 'nrr-grr',
      metric: 'Annualized NRR / GRR',
      category: 'Growth & Scale',
      bearDisplay: `${bear.metrics.nrrPct.toFixed(1)}% / ${bear.metrics.grrPct.toFixed(1)}%`,
      baseDisplay: `${base.metrics.nrrPct.toFixed(1)}% / ${base.metrics.grrPct.toFixed(1)}%`,
      bullDisplay: `${bull.metrics.nrrPct.toFixed(1)}% / ${bull.metrics.grrPct.toFixed(1)}%`,
      bearSort: bear.metrics.nrrPct,
      baseSort: base.metrics.nrrPct,
      bullSort: bull.metrics.nrrPct,
    },
    {
      id: 'gross-margin',
      metric: 'Gross Margin %',
      category: 'Unit Economics',
      bearDisplay: formatPct(bear.metrics.grossMarginPct, 1),
      baseDisplay: formatPct(base.metrics.grossMarginPct, 1),
      bullDisplay: formatPct(bull.metrics.grossMarginPct, 1),
      bearSort: bear.metrics.grossMarginPct,
      baseSort: base.metrics.grossMarginPct,
      bullSort: bull.metrics.grossMarginPct,
    },
    {
      id: 'ltv-to-cac',
      metric: 'LTV : CAC',
      category: 'Unit Economics',
      bearDisplay: formatMultiple(bear.metrics.ltvToCac, 'x', 2),
      baseDisplay: formatMultiple(base.metrics.ltvToCac, 'x', 2),
      bullDisplay: formatMultiple(bull.metrics.ltvToCac, 'x', 2),
      bearSort: bear.metrics.ltvToCac,
      baseSort: base.metrics.ltvToCac,
      bullSort: bull.metrics.ltvToCac,
    },
    {
      id: 'cac-payback',
      metric: 'CAC Payback',
      category: 'Unit Economics',
      bearDisplay:
        bear.metrics.cac > 0 && bear.metrics.grossMarginPct <= 0
          ? 'N/A'
          : bear.metrics.endingArr === 0 && bear.metrics.cac === 0
            ? '—'
            : `${bear.metrics.cacPaybackMonths.toFixed(1)} mo`,
      baseDisplay:
        base.metrics.cac > 0 && base.metrics.grossMarginPct <= 0
          ? 'N/A'
          : base.metrics.endingArr === 0 && base.metrics.cac === 0
            ? '—'
            : `${base.metrics.cacPaybackMonths.toFixed(1)} mo`,
      bullDisplay:
        bull.metrics.cac > 0 && bull.metrics.grossMarginPct <= 0
          ? 'N/A'
          : bull.metrics.endingArr === 0 && bull.metrics.cac === 0
            ? '—'
            : `${bull.metrics.cacPaybackMonths.toFixed(1)} mo`,
      bearSort: bear.metrics.cacPaybackMonths,
      baseSort: base.metrics.cacPaybackMonths,
      bullSort: bull.metrics.cacPaybackMonths,
    },
    {
      id: 'rule-of-40',
      metric: 'Rule of 40',
      category: 'Unit Economics',
      bearDisplay: formatPct(bear.metrics.ruleOf40, 1),
      baseDisplay: formatPct(base.metrics.ruleOf40, 1),
      bullDisplay: formatPct(bull.metrics.ruleOf40, 1),
      bearSort: bear.metrics.ruleOf40,
      baseSort: base.metrics.ruleOf40,
      bullSort: bull.metrics.ruleOf40,
    },
    {
      id: 'burn-multiple',
      metric: 'Burn Multiple',
      category: 'Cash & Runway',
      bearDisplay: formatMultiple(bear.metrics.burnMultiple, 'x', 2),
      baseDisplay: formatMultiple(base.metrics.burnMultiple, 'x', 2),
      bullDisplay: formatMultiple(bull.metrics.burnMultiple, 'x', 2),
      bearSort: bear.metrics.burnMultiple,
      baseSort: base.metrics.burnMultiple,
      bullSort: bull.metrics.burnMultiple,
    },
    {
      id: 'ending-cash',
      metric: 'Ending Cash',
      category: 'Cash & Runway',
      bearDisplay: formatMoney(bear.endingCash, cur),
      baseDisplay: formatMoney(base.endingCash, cur),
      bullDisplay: formatMoney(bull.endingCash, cur),
      bearSort: bear.endingCash,
      baseSort: base.endingCash,
      bullSort: bull.endingCash,
    },
    {
      id: 'runway',
      metric: 'Runway / Cash-Out',
      category: 'Cash & Runway',
      bearDisplay: formatRunwayCell(bear),
      baseDisplay: formatRunwayCell(base),
      bullDisplay: formatRunwayCell(bull),
      bearSort: getRunwaySortValue(bear),
      baseSort: getRunwaySortValue(base),
      bullSort: getRunwaySortValue(bull),
    },
    {
      id: 'break-even-month',
      metric: 'Break-Even Month',
      category: 'Cash & Runway',
      bearDisplay: bear.breakEvenMonth ? `M${bear.breakEvenMonth}` : 'Beyond',
      baseDisplay: base.breakEvenMonth ? `M${base.breakEvenMonth}` : 'Beyond',
      bullDisplay: bull.breakEvenMonth ? `M${bull.breakEvenMonth}` : 'Beyond',
      bearSort: bear.breakEvenMonth ?? bear.horizonMonths + 100,
      baseSort: base.breakEvenMonth ?? base.horizonMonths + 100,
      bullSort: bull.breakEvenMonth ?? bull.horizonMonths + 100,
    },
  ];
}

const SCENARIO_COLUMNS: DataTableColumn<ScenarioMatrixRow>[] = [
  {
    id: 'metric',
    header: 'Metric',
    sortable: true,
    sortValue: (row) => row.metric,
    searchValue: (row) => `${row.metric} ${row.category}`,
    render: (row) => <span className="font-medium">{row.metric}</span>,
  },
  {
    id: 'category',
    header: 'Category',
    sortable: true,
    sortValue: (row) => row.category,
    render: (row) => (
      <span
        className="text-[11px] font-medium px-2 py-0.5 rounded-full whitespace-nowrap"
        style={{ backgroundColor: 'var(--bg-subtle)', color: 'var(--text-muted)' }}
      >
        {row.category}
      </span>
    ),
  },
  {
    id: 'bear',
    header: 'Bear',
    align: 'right',
    sortable: true,
    sortValue: (row) => row.bearSort,
    cellClassName: 'font-mono-num',
    render: (row) => <span style={{ color: 'var(--amber)' }}>{row.bearDisplay}</span>,
  },
  {
    id: 'base',
    header: 'Base',
    align: 'right',
    sortable: true,
    sortValue: (row) => row.baseSort,
    cellClassName: 'font-mono-num font-semibold',
    render: (row) => row.baseDisplay,
  },
  {
    id: 'bull',
    header: 'Bull',
    align: 'right',
    sortable: true,
    sortValue: (row) => row.bullSort,
    cellClassName: 'font-mono-num',
    render: (row) => <span style={{ color: 'var(--accent)' }}>{row.bullDisplay}</span>,
  },
];

const SCENARIO_FILTER_GROUPS: DataTableFilterGroup<ScenarioMatrixRow>[] = [
  {
    id: 'category',
    label: 'Category',
    kind: 'pills',
    defaultValue: 'all',
    options: [
      { value: 'all', label: 'All' },
      { value: 'Growth & Scale', label: 'Growth & Scale' },
      { value: 'Unit Economics', label: 'Unit Economics' },
      { value: 'Cash & Runway', label: 'Cash & Runway' },
    ],
    predicate: (row, selected) => selected === 'all' || row.category === selected,
  },
];

export function YamlScenariosWorkbench({
  model,
  scenario,
  blendActuals,
  onModelRefreshed,
}: YamlScenariosWorkbenchProps) {
  const cur = model.metadata.currency;
  const yamlKey = `${model.metadata.id}:${model.metadata.updatedAt}:yaml`;
  const scenariosKey = `${model.metadata.id}:${model.metadata.updatedAt}:scenarios`;
  const getExportCacheKey = (fmt: ExportFormatKey, targetScenario: ScenarioName) =>
    `${model.metadata.id}:${model.metadata.updatedAt}:${targetScenario}:export:${fmt}`;

  const [yamlText, setYamlText] = useState(() => getCached<string>(yamlKey) ?? '');
  const [yamlError, setYamlError] = useState<string | null>(null);
  const [yamlSavedMsg, setYamlSavedMsg] = useState<string | null>(null);
  const [yamlSaving, setYamlSaving] = useState(false);

  const [comparison, setComparison] = useState<ScenarioComparison | null>(
    () => getCached<ScenarioComparison>(scenariosKey) ?? null,
  );

  const [exportFormat, setExportFormat] = useState<ExportFormatKey>('memo');
  const [exportFiles, setExportFiles] = useState<Record<string, string>>(
    () => getCached<Record<string, string>>(getExportCacheKey('memo', scenario)) ?? {},
  );
  const [activeExportFile, setActiveExportFile] = useState<string>(() => {
    const cached = getCached<Record<string, string>>(getExportCacheKey('memo', scenario));
    return cached ? Object.keys(cached)[0] ?? '' : '';
  });
  const [exportLoading, setExportLoading] = useState(false);
  const [xlsxLoading, setXlsxLoading] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const loadYamlAndScenarios = (force = false) => {
    const cachedYaml = !force ? getCached<string>(yamlKey) : undefined;
    if (cachedYaml !== undefined) {
      setYamlText(cachedYaml);
      setYamlError(null);
    } else {
      api
        .getModelYaml(model.metadata.id)
        .then((res) => {
          setCached(yamlKey, res.yaml);
          setYamlText(res.yaml);
          setYamlError(null);
        })
        .catch((err) => {
          setYamlError(err instanceof Error ? err.message : 'Failed to load model.yaml');
        });
    }

    const cachedScenarios = !force ? getCached<ScenarioComparison>(scenariosKey) : undefined;
    if (cachedScenarios !== undefined) {
      setComparison(cachedScenarios);
    } else {
      api
        .compareScenarios(model.metadata.id)
        .then((res) => {
          setCached(scenariosKey, res);
          setComparison(res);
        })
        .catch(() => setComparison(null));
    }
  };

  useEffect(() => {
    loadYamlAndScenarios(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [model.metadata.id, model.metadata.updatedAt]);

  const loadExport = async (
    fmt: ExportFormatKey,
    targetScenario: ScenarioName = scenario,
    force = false,
  ) => {
    setExportFormat(fmt);
    const cacheKey = getExportCacheKey(fmt, targetScenario);
    const cached = !force ? getCached<Record<string, string>>(cacheKey) : undefined;
    if (cached !== undefined) {
      setExportFiles(cached);
      setActiveExportFile((prev) => (prev && cached[prev] !== undefined ? prev : Object.keys(cached)[0] ?? ''));
      setExportError(null);
      setExportLoading(false);
      return;
    }

    setExportLoading(true);
    setExportError(null);
    try {
      const res = await api.exportModel(model.metadata.id, fmt, targetScenario);
      setCached(cacheKey, res.files);
      setExportFiles(res.files);
      const firstKey = Object.keys(res.files)[0] ?? '';
      setActiveExportFile(firstKey);
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'Failed to generate export');
    } finally {
      setExportLoading(false);
    }
  };

  useEffect(() => {
    loadExport(exportFormat, scenario, false).catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [model.metadata.id, model.metadata.updatedAt, scenario]);

  const scenarioMatrixRows = useMemo(
    () => (comparison ? buildScenarioMatrixRows(comparison, cur) : []),
    [comparison, cur],
  );

  const handleDownloadExcel = async () => {
    setXlsxLoading(true);
    setExportError(null);
    try {
      const blob = await api.downloadExcelWorkbook(model.metadata.id, scenario, blendActuals);
      downloadBinaryBlob(`${model.metadata.id}-${scenario}.xlsx`, blob);
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'Failed to download Excel workbook');
    } finally {
      setXlsxLoading(false);
    }
  };

  const handleSaveYaml = async () => {
    setYamlSaving(true);
    setYamlError(null);
    setYamlSavedMsg(null);
    try {
      const updated = await api.updateModelYaml(model.metadata.id, yamlText);
      onModelRefreshed(updated);
      setYamlSavedMsg('Validated & saved to model.yaml');
    } catch (err) {
      setYamlError(err instanceof Error ? err.message : 'YAML validation failed');
    } finally {
      setYamlSaving(false);
    }
  };

  const activeContent = exportFiles[activeExportFile] ?? '';

  const handleCopy = async () => {
    if (!activeContent) return;
    await navigator.clipboard.writeText(activeContent);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const handleDownloadAll = () => {
    for (const [name, content] of Object.entries(exportFiles)) {
      const mime = name.endsWith('.html')
        ? 'text/html'
        : name.endsWith('.csv')
          ? 'text/csv'
          : 'text/plain';
      downloadTextFile(name, content, mime);
    }
  };

  return (
    <div className="space-y-4">
      {/* 1. Bear vs Base vs Bull Side-by-Side Comparison DataTable */}
      {comparison && (
        <section>
          <DataTable<ScenarioMatrixRow>
            rows={scenarioMatrixRows}
            columns={SCENARIO_COLUMNS}
            getRowId={(row) => row.id}
            title="Bear vs. Base vs. Bull Scenario Matrix"
            subtitle={`Side-by-side M${comparison.base.horizonMonths} outcomes across configured scenario multipliers`}
            searchable
            searchPlaceholder="Search metrics or categories..."
            filterGroups={SCENARIO_FILTER_GROUPS}
            pageSizeOptions={[6, 12, 'all']}
            defaultPageSize={12}
            exportCsvFilename={`${model.metadata.id}-scenarios.csv`}
          />
        </section>
      )}

      {/* 2. Raw YAML Editor & Export Center */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Raw model.yaml Editor */}
        <div className="editorial-card p-4 flex flex-col space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <FileCode2 className="w-4 h-4" style={{ color: 'var(--accent)' }} />
              <div>
                <h2 className="font-serif-editorial text-xl leading-tight">
                  Git-Native <code className="text-base font-mono-num">model.yaml</code>
                </h2>
                <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                  Schema-validated YAML source of truth
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <button type="button" onClick={() => loadYamlAndScenarios(true)} className="editorial-btn h-7 text-xs">
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Reload</span>
              </button>
              <button
                type="button"
                onClick={handleSaveYaml}
                disabled={yamlSaving}
                className="editorial-btn editorial-btn-primary h-7 text-xs"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{yamlSaving ? 'Validating...' : 'Validate & Save YAML'}</span>
              </button>
            </div>
          </div>

          {yamlError && (
            <div
              className="text-xs px-3 py-2 rounded border"
              style={{ backgroundColor: 'var(--crimson-soft)', color: 'var(--crimson)', borderColor: 'var(--crimson)' }}
            >
              {yamlError}
            </div>
          )}
          {yamlSavedMsg && (
            <div
              className="text-xs px-3 py-2 rounded border"
              style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)', borderColor: 'var(--accent)' }}
            >
              {yamlSavedMsg}
            </div>
          )}

          <textarea
            value={yamlText}
            onChange={(e) => setYamlText(e.target.value)}
            spellCheck={false}
            className="editorial-input font-mono-num w-full flex-1 min-h-[380px] text-xs p-3 leading-relaxed"
          />
        </div>

        {/* Export Center */}
        <div className="editorial-card p-4 flex flex-col space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="flex items-center gap-2">
                <h2 className="font-serif-editorial text-xl leading-tight">
                  Export Center &amp; SpecForge Bridge
                </h2>
                <span
                  className="text-[10px] font-semibold px-2 py-0.5 rounded uppercase tracking-wider"
                  style={{
                    backgroundColor:
                      scenario === 'bear'
                        ? 'var(--amber-soft)'
                        : scenario === 'bull'
                          ? 'var(--accent-soft)'
                          : 'var(--bg-subtle)',
                    color:
                      scenario === 'bear'
                        ? 'var(--amber)'
                        : scenario === 'bull'
                          ? 'var(--accent)'
                          : 'var(--text-primary)',
                  }}
                >
                  {scenario.toUpperCase()}
                </span>
              </div>
              <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                Preview or download live Excel Workbooks, Board Memos, HTML Reports, CSV Packs, &amp; SpecForge artifacts
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleDownloadExcel}
                disabled={xlsxLoading}
                className="editorial-btn editorial-btn-primary h-7 text-xs"
                title={`Download ${model.metadata.id}-${scenario}.xlsx with live Excel formulas`}
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>{xlsxLoading ? 'Exporting...' : 'Download Excel (.xlsx)'}</span>
              </button>
              <a
                href="/docs"
                target="_blank"
                rel="noopener noreferrer"
                className="editorial-btn h-7 text-xs no-underline"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Swagger /docs</span>
              </a>
            </div>
          </div>

          {exportError && (
            <div
              className="text-xs px-3 py-2 rounded border"
              style={{ backgroundColor: 'var(--crimson-soft)', color: 'var(--crimson)', borderColor: 'var(--crimson)' }}
            >
              {exportError}
            </div>
          )}

          {/* Export Format Selector */}
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                ['memo', 'BOARD_MEMO.md'],
                ['html', 'HTML Report'],
                ['csv', '4-File CSV Pack'],
                ['specforge', 'SpecForge Bridge'],
                ['mermaid', 'Mermaid Graph'],
              ] as [ExportFormatKey, string][]
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => loadExport(key)}
                className="editorial-btn h-7 px-2.5 text-xs"
                style={
                  exportFormat === key
                    ? {
                        backgroundColor: 'var(--accent)',
                        borderColor: 'var(--accent)',
                        color: 'var(--accent-contrast)',
                      }
                    : undefined
                }
              >
                {label}
              </button>
            ))}
          </div>

          {/* File tabs inside selected bundle */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1">
              {Object.keys(exportFiles).map((fname) => (
                <button
                  key={fname}
                  type="button"
                  onClick={() => setActiveExportFile(fname)}
                  className="px-2 py-1 rounded text-xs font-mono-num border cursor-pointer"
                  style={{
                    backgroundColor: activeExportFile === fname ? 'var(--bg-subtle)' : 'transparent',
                    borderColor: activeExportFile === fname ? 'var(--accent)' : 'var(--border)',
                    color: activeExportFile === fname ? 'var(--accent)' : 'var(--text-muted)',
                  }}
                >
                  {fname}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1.5">
              <button type="button" onClick={handleCopy} disabled={!activeContent} className="editorial-btn h-7 text-xs">
                {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied ? 'Copied' : 'Copy'}</span>
              </button>
              <button
                type="button"
                onClick={handleDownloadAll}
                disabled={Object.keys(exportFiles).length === 0}
                className="editorial-btn editorial-btn-primary h-7 text-xs"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download {Object.keys(exportFiles).length > 1 ? 'All' : 'File'}</span>
              </button>
            </div>
          </div>

          {exportLoading ? (
            <div
              className="editorial-input font-mono-num flex-1 min-h-[340px] max-h-[420px] flex items-center justify-center p-3 text-xs"
              style={{ backgroundColor: 'var(--bg-subtle)', color: 'var(--text-muted)' }}
            >
              Generating export...
            </div>
          ) : exportFormat === 'mermaid' && activeContent ? (
            <MermaidDiagramViewer
              code={activeContent}
              filename={`${model.metadata.id}-${scenario}-driver-graph.svg`}
            />
          ) : (
            <pre
              className="editorial-input font-mono-num flex-1 min-h-[340px] max-h-[420px] overflow-auto p-3 text-xs whitespace-pre-wrap"
              style={{ backgroundColor: 'var(--bg-subtle)' }}
            >
              {activeContent || 'Select an export format above.'}
            </pre>
          )}
        </div>
      </section>
    </div>
  );
}
