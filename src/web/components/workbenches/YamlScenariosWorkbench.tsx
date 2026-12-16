/**
 * YAML Editor, Bear/Base/Bull Scenario Comparison, & Multi-Format Export Center Workbench.
 * @author zallfm <16577717+zallfm@users.noreply.github.com>
 */

import { useEffect, useState } from 'react';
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

export interface YamlScenariosWorkbenchProps {
  model: BusinessModel;
  scenario: ScenarioName;
  blendActuals?: boolean | undefined;
  onModelRefreshed: (nextModel: BusinessModel) => void;
}

type ExportFormatKey = 'memo' | 'html' | 'csv' | 'specforge' | 'mermaid';

function formatRunwayCell(p: ProjectionResult): string {
  if (p.cashOutMonth !== null) return `Cliff M${p.cashOutMonth}`;
  if (p.runwayMonths !== null) return `${p.runwayMonths} mo`;
  return 'Self-sustaining';
}

export function YamlScenariosWorkbench({
  model,
  scenario,
  blendActuals,
  onModelRefreshed,
}: YamlScenariosWorkbenchProps) {
  const cur = model.metadata.currency;
  const [yamlText, setYamlText] = useState('');
  const [yamlError, setYamlError] = useState<string | null>(null);
  const [yamlSavedMsg, setYamlSavedMsg] = useState<string | null>(null);
  const [yamlSaving, setYamlSaving] = useState(false);

  const [comparison, setComparison] = useState<ScenarioComparison | null>(null);

  const [exportFormat, setExportFormat] = useState<ExportFormatKey>('memo');
  const [exportFiles, setExportFiles] = useState<Record<string, string>>({});
  const [activeExportFile, setActiveExportFile] = useState<string>('');
  const [exportLoading, setExportLoading] = useState(false);
  const [xlsxLoading, setXlsxLoading] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const loadYamlAndScenarios = () => {
    api
      .getModelYaml(model.metadata.id)
      .then((res) => {
        setYamlText(res.yaml);
        setYamlError(null);
      })
      .catch((err) => {
        setYamlError(err instanceof Error ? err.message : 'Failed to load model.yaml');
      });

    api
      .compareScenarios(model.metadata.id)
      .then((res) => setComparison(res))
      .catch(() => setComparison(null));
  };

  useEffect(() => {
    loadYamlAndScenarios();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [model.metadata.id, model.metadata.updatedAt]);

  const loadExport = async (fmt: ExportFormatKey, targetScenario: ScenarioName = scenario) => {
    setExportFormat(fmt);
    setExportLoading(true);
    setExportError(null);
    try {
      const res = await api.exportModel(model.metadata.id, fmt, targetScenario);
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
    loadExport(exportFormat, scenario).catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [model.metadata.id, model.metadata.updatedAt, scenario]);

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
      {/* 1. Bear vs Base vs Bull Side-by-Side Comparison */}
      {comparison && (
        <section className="editorial-card overflow-hidden">
          <div className="px-4 py-3 border-b" style={{ borderColor: 'var(--border)' }}>
            <h2 className="font-serif-editorial text-xl leading-tight">
              Bear vs. Base vs. Bull Scenario Matrix
            </h2>
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
              Side-by-side M{comparison.base.horizonMonths} outcomes across configured scenario multipliers
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="editorial-table">
              <thead>
                <tr>
                  <th>Metric</th>
                  <th className="text-right">Bear</th>
                  <th className="text-right">Base</th>
                  <th className="text-right">Bull</th>
                </tr>
              </thead>
              <tbody>
                {[
                  ['Ending ARR', formatMoney(comparison.bear.metrics.endingArr, cur), formatMoney(comparison.base.metrics.endingArr, cur), formatMoney(comparison.bull.metrics.endingArr, cur)],
                  ['Ending MRR', formatMoney(comparison.bear.metrics.endingMrr, cur), formatMoney(comparison.base.metrics.endingMrr, cur), formatMoney(comparison.bull.metrics.endingMrr, cur)],
                  ['Ending Customers', Math.round(comparison.bear.metrics.endingCustomers), Math.round(comparison.base.metrics.endingCustomers), Math.round(comparison.bull.metrics.endingCustomers)],
                  ['Gross Margin %', formatPct(comparison.bear.metrics.grossMarginPct, 1), formatPct(comparison.base.metrics.grossMarginPct, 1), formatPct(comparison.bull.metrics.grossMarginPct, 1)],
                  ['LTV : CAC', formatMultiple(comparison.bear.metrics.ltvToCac, 'x', 2), formatMultiple(comparison.base.metrics.ltvToCac, 'x', 2), formatMultiple(comparison.bull.metrics.ltvToCac, 'x', 2)],
                  ['CAC Payback', `${comparison.bear.metrics.cacPaybackMonths.toFixed(1)} mo`, `${comparison.base.metrics.cacPaybackMonths.toFixed(1)} mo`, `${comparison.bull.metrics.cacPaybackMonths.toFixed(1)} mo`],
                  ['Annualized NRR / GRR', `${comparison.bear.metrics.nrrPct.toFixed(1)}% / ${comparison.bear.metrics.grrPct.toFixed(1)}%`, `${comparison.base.metrics.nrrPct.toFixed(1)}% / ${comparison.base.metrics.grrPct.toFixed(1)}%`, `${comparison.bull.metrics.nrrPct.toFixed(1)}% / ${comparison.bull.metrics.grrPct.toFixed(1)}%`],
                  ['Rule of 40', formatPct(comparison.bear.metrics.ruleOf40, 1), formatPct(comparison.base.metrics.ruleOf40, 1), formatPct(comparison.bull.metrics.ruleOf40, 1)],
                  ['Burn Multiple', formatMultiple(comparison.bear.metrics.burnMultiple, 'x', 2), formatMultiple(comparison.base.metrics.burnMultiple, 'x', 2), formatMultiple(comparison.bull.metrics.burnMultiple, 'x', 2)],
                  ['Ending Cash', formatMoney(comparison.bear.endingCash, cur), formatMoney(comparison.base.endingCash, cur), formatMoney(comparison.bull.endingCash, cur)],
                  ['Runway / Cash-Out', formatRunwayCell(comparison.bear), formatRunwayCell(comparison.base), formatRunwayCell(comparison.bull)],
                  ['Break-Even Month', comparison.bear.breakEvenMonth ? `M${comparison.bear.breakEvenMonth}` : 'Beyond', comparison.base.breakEvenMonth ? `M${comparison.base.breakEvenMonth}` : 'Beyond', comparison.bull.breakEvenMonth ? `M${comparison.bull.breakEvenMonth}` : 'Beyond'],
                ].map(([label, bearVal, baseVal, bullVal]) => (
                  <tr key={String(label)}>
                    <td className="font-medium">{label}</td>
                    <td className="text-right font-mono-num" style={{ color: 'var(--amber)' }}>{bearVal}</td>
                    <td className="text-right font-mono-num font-semibold">{baseVal}</td>
                    <td className="text-right font-mono-num" style={{ color: 'var(--accent)' }}>{bullVal}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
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
              <button type="button" onClick={loadYamlAndScenarios} className="editorial-btn h-7 text-xs">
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

          <pre
            className="editorial-input font-mono-num flex-1 min-h-[340px] max-h-[420px] overflow-auto p-3 text-xs whitespace-pre-wrap"
            style={{ backgroundColor: 'var(--bg-subtle)' }}
          >
            {exportLoading ? 'Generating export...' : activeContent || 'Select an export format above.'}
          </pre>
        </div>
      </section>
    </div>
  );
}
