/**
 * AI CFO Slide-Over Drawer: 5-Provider BYOK (localStorage `bizmodel:byok-llm`),
 * 4 Advisory Modes, Active Skill Badges, & Offline Deterministic Analysis.
 * @author zallfm <16577717+zallfm@users.noreply.github.com>
 */

import { type ReactNode, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  KeyRound,
  Play,
  PlugZap,
  RefreshCw,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type {
  AiAdvisoryMode,
  AiAdvisoryResponse,
  ScenarioName,
  SkillDefinition,
} from '../../../domain/types.js';
import {
  api,
  type AiConnectionTestResponse,
  type ByokProvider,
} from '../../api.js';
import { EditorialSelect, type SelectOption } from '../ui/EditorialSelect.js';

const STORAGE_KEY = 'bizmodel:byok-llm';

interface StoredByokConfig {
  provider: ByokProvider;
  apiKey: string;
  model: string;
  baseUrl: string;
}

const PROVIDER_DEFAULTS: Record<
  ByokProvider,
  { label: string; model: string; baseUrl: string; needsKey: boolean; subtext: string }
> = {
  openai: {
    label: 'OpenAI',
    model: 'gpt-4o-mini',
    baseUrl: 'https://api.openai.com/v1',
    needsKey: true,
    subtext: 'API key required • gpt-4o-mini',
  },
  anthropic: {
    label: 'Anthropic Claude',
    model: 'claude-3-5-sonnet-latest',
    baseUrl: 'https://api.anthropic.com/v1',
    needsKey: true,
    subtext: 'API key required • Claude 3.5 Sonnet',
  },
  gemini: {
    label: 'Google Gemini',
    model: 'gemini-2.5-flash',
    baseUrl: '',
    needsKey: true,
    subtext: 'API key required • Gemini 2.5 Flash',
  },
  ollama: {
    label: 'Local Ollama',
    model: 'llama3.1',
    baseUrl: 'http://localhost:11434',
    needsKey: false,
    subtext: 'Local server • No API key needed',
  },
  'openai-compatible': {
    label: 'OpenAI-Compatible / OpenRouter',
    model: 'openai/gpt-4o-mini',
    baseUrl: 'https://openrouter.ai/api/v1',
    needsKey: true,
    subtext: 'Custom base URL • OpenRouter / vLLM',
  },
};

const PROVIDER_OPTIONS: SelectOption<ByokProvider>[] = (
  Object.keys(PROVIDER_DEFAULTS) as ByokProvider[]
).map((key) => ({
  value: key,
  label: PROVIDER_DEFAULTS[key].label,
  description: PROVIDER_DEFAULTS[key].subtext,
}));

const MODES: { id: AiAdvisoryMode; label: string; desc: string }[] = [
  { id: 'vc-red-team', label: 'VC Red-Team', desc: 'Institutional diligence critique' },
  { id: 'pricing-advisor', label: 'Pricing Optimizer', desc: 'Tiers, ARPA & Van Westendorp' },
  { id: 'board-memo', label: 'Board Narrative', desc: 'Executive quarterly memo' },
  { id: 'pivot-advisor', label: 'Pivot-or-Persevere Coach', desc: 'LOFA & Lean experiments' },
];

function loadByokConfig(): StoredByokConfig {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<StoredByokConfig>;
      const provider = parsed.provider ?? 'ollama';
      const def = PROVIDER_DEFAULTS[provider] ?? PROVIDER_DEFAULTS.ollama;
      return {
        provider,
        apiKey: parsed.apiKey ?? '',
        model: parsed.model ?? def.model,
        baseUrl: parsed.baseUrl ?? def.baseUrl,
      };
    }
  } catch {
    // ignore storage errors
  }
  return {
    provider: 'ollama',
    apiKey: '',
    model: PROVIDER_DEFAULTS.ollama.model,
    baseUrl: 'http://localhost:11434',
  };
}

function renderInlineMarkdown(text: string): ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold" style={{ color: 'var(--text-primary)' }}>
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code
          key={idx}
          className="font-mono-num text-[11px] px-1 py-0.5 rounded"
          style={{ backgroundColor: 'var(--bg-surface)' }}
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return <span key={idx}>{part}</span>;
  });
}

function isPipeTableRow(line: string): boolean {
  return line.startsWith('|') && line.includes('|', 1);
}

function isPipeSeparatorRow(line: string): boolean {
  return /^\|(?:\s*:?-{3,}:?\s*\|)+\s*$/.test(line);
}

function parsePipeCells(line: string): string[] {
  const trimmed = line.replace(/^\|/, '').replace(/\|$/, '');
  return trimmed.split('|').map((c) => c.trim());
}

function renderFormattedMarkdown(content: string): ReactNode[] {
  const lines = content.replace(/\r\n/g, '\n').split('\n');
  const blocks: ReactNode[] = [];
  let listItems: string[] = [];
  let tableRows: string[] = [];

  const flushList = (keyPrefix: string) => {
    if (listItems.length === 0) return;
    blocks.push(
      <ul key={keyPrefix} className="list-disc pl-5 space-y-1 text-xs leading-relaxed">
        {listItems.map((item, idx) => (
          <li key={idx}>{renderInlineMarkdown(item)}</li>
        ))}
      </ul>,
    );
    listItems = [];
  };

  const flushTable = (keyPrefix: string) => {
    if (tableRows.length === 0) return;
    const headerCells = parsePipeCells(tableRows[0] ?? '');
    const bodyStart = tableRows[1] && isPipeSeparatorRow(tableRows[1]) ? 2 : 1;
    const bodyRows = tableRows.slice(bodyStart).filter((r) => !isPipeSeparatorRow(r));
    blocks.push(
      <div key={keyPrefix} className="overflow-x-auto my-1.5 rounded border" style={{ borderColor: 'var(--border)' }}>
        <table className="w-full text-[11px] border-collapse">
          <thead>
            <tr style={{ backgroundColor: 'var(--bg-surface)', borderBottom: '1px solid var(--border)' }}>
              {headerCells.map((cell, i) => (
                <th key={i} className="text-left px-2 py-1.5 font-semibold" style={{ color: 'var(--text-primary)' }}>
                  {renderInlineMarkdown(cell)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {bodyRows.map((row, rIdx) => (
              <tr key={rIdx} className="border-t" style={{ borderColor: 'var(--border)' }}>
                {parsePipeCells(row).map((cell, cIdx) => (
                  <td key={cIdx} className="px-2 py-1 align-top">
                    {renderInlineMarkdown(cell)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>,
    );
    tableRows = [];
  };

  lines.forEach((rawLine, idx) => {
    const line = rawLine.trim();
    if (!line) {
      flushList(`list-empty-${idx}`);
      flushTable(`table-empty-${idx}`);
      return;
    }

    if (isPipeTableRow(line)) {
      flushList(`list-table-${idx}`);
      tableRows.push(line);
      return;
    }

    flushTable(`table-before-${idx}`);

    if (/^-{3,}$/.test(line)) {
      flushList(`list-hr-${idx}`);
      blocks.push(<hr key={`hr-${idx}`} className="my-1 border-t" style={{ borderColor: 'var(--border)' }} />);
      return;
    }

    if (line.startsWith('#### ')) {
      flushList(`list-h4-${idx}`);
      blocks.push(
        <h5 key={`h4-${idx}`} className="text-[11px] font-semibold uppercase tracking-wider pt-1.5" style={{ color: 'var(--text-muted)' }}>
          {renderInlineMarkdown(line.slice(5))}
        </h5>,
      );
      return;
    }

    if (line.startsWith('### ')) {
      flushList(`list-h3-${idx}`);
      blocks.push(
        <h4 key={`h3-${idx}`} className="text-xs font-semibold uppercase tracking-wider pt-2" style={{ color: 'var(--accent)' }}>
          {renderInlineMarkdown(line.slice(4))}
        </h4>,
      );
      return;
    }

    if (line.startsWith('## ')) {
      flushList(`list-h2-${idx}`);
      blocks.push(
        <h3 key={`h2-${idx}`} className="font-serif-editorial text-lg leading-snug pt-2 border-b pb-0.5" style={{ borderColor: 'var(--border)' }}>
          {renderInlineMarkdown(line.slice(3))}
        </h3>,
      );
      return;
    }

    if (line.startsWith('# ')) {
      flushList(`list-h1-${idx}`);
      blocks.push(
        <h2 key={`h1-${idx}`} className="font-serif-editorial text-xl leading-tight">
          {renderInlineMarkdown(line.slice(2))}
        </h2>,
      );
      return;
    }

    const bulletMatch = line.match(/^[-*]\s+(.*)$/) ?? line.match(/^\d+\.\s+(.*)$/);
    if (bulletMatch?.[1] !== undefined) {
      listItems.push(bulletMatch[1]);
      return;
    }

    flushList(`list-p-${idx}`);
    blocks.push(
      <p key={`p-${idx}`} className="text-xs leading-relaxed">
        {renderInlineMarkdown(line)}
      </p>,
    );
  });

  flushList('list-end');
  flushTable('table-end');
  return blocks;
}

export interface AiCfoDrawerProps {
  open: boolean;
  modelId: string;
  modelName: string;
  scenario: ScenarioName;
  skills: readonly SkillDefinition[];
  onClose: () => void;
}

export function AiCfoDrawer({
  open,
  modelId,
  modelName,
  scenario,
  skills,
  onClose,
}: AiCfoDrawerProps) {
  const [byok, setByok] = useState<StoredByokConfig>(() => loadByokConfig());
  const [configOpen, setConfigOpen] = useState(false);
  const [mode, setMode] = useState<AiAdvisoryMode>('vc-red-team');
  const [question, setQuestion] = useState('');
  const [selectedSkillIds, setSelectedSkillIds] = useState<string[]>(() =>
    skills.filter((s) => s.enabled).map((s) => s.id),
  );
  const [running, setRunning] = useState(false);
  const [testingConn, setTestingConn] = useState(false);
  const [fetchingModels, setFetchingModels] = useState(false);
  const [discoveredModels, setDiscoveredModels] = useState<string[]>([]);
  const [customModelInput, setCustomModelInput] = useState(false);
  const [connTest, setConnTest] = useState<AiConnectionTestResponse | null>(null);
  const [response, setResponse] = useState<AiAdvisoryResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setSelectedSkillIds(skills.filter((s) => s.enabled).map((s) => s.id));
  }, [skills]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(byok));
    } catch {
      // ignore storage errors
    }
  }, [byok]);

  if (!open) return null;

  const providerMeta = PROVIDER_DEFAULTS[byok.provider];
  const hasRemoteCredentials = !providerMeta.needsKey || byok.apiKey.trim().length > 0;

  const modelOptions: SelectOption<string>[] = (() => {
    const merged =
      byok.model.trim() && !discoveredModels.includes(byok.model.trim())
        ? [byok.model.trim(), ...discoveredModels]
        : discoveredModels;
    return merged.map((id) => ({
      value: id,
      label: id,
      ...(discoveredModels.includes(id)
        ? {}
        : { badge: 'custom', badgeTone: 'amber' as const }),
    }));
  })();

  const handleProviderChange = (nextProvider: ByokProvider) => {
    const def = PROVIDER_DEFAULTS[nextProvider];
    setConnTest(null);
    setDiscoveredModels([]);
    setCustomModelInput(false);
    setByok((prev) => ({
      ...prev,
      provider: nextProvider,
      model: def.model,
      baseUrl: def.baseUrl,
    }));
  };

  const handleClearByok = () => {
    const reset: StoredByokConfig = {
      provider: 'ollama',
      apiKey: '',
      model: PROVIDER_DEFAULTS.ollama.model,
      baseUrl: 'http://localhost:11434',
    };
    setByok(reset);
    setConnTest(null);
    setDiscoveredModels([]);
    setCustomModelInput(false);
    localStorage.removeItem(STORAGE_KEY);
  };

  const handleFetchModels = async () => {
    setFetchingModels(true);
    setConnTest(null);
    try {
      const result = await api.listAiModels({
        provider: byok.provider,
        apiKey: byok.apiKey.trim() || undefined,
        baseUrl: byok.baseUrl.trim() || undefined,
      });
      if (result.ok && result.models.length > 0) {
        setDiscoveredModels(result.models);
        setCustomModelInput(false);
        const current = byok.model.trim();
        const nextModel = result.models.includes(current) ? current : result.models[0]!;
        if (nextModel !== current) {
          setByok((prev) => ({ ...prev, model: nextModel }));
        }
        setConnTest({
          ok: true,
          provider: result.provider,
          model: nextModel,
          models: result.models,
          autoSelectedModel: nextModel !== current,
          latencyMs: result.latencyMs,
        });
      } else {
        setDiscoveredModels([]);
        setConnTest({
          ok: false,
          provider: result.provider,
          model: byok.model,
          models: [],
          latencyMs: result.latencyMs,
          error: result.error ?? 'Provider returned no models',
        });
      }
    } catch (err) {
      setConnTest({
        ok: false,
        provider: byok.provider,
        model: byok.model,
        models: [],
        latencyMs: 0,
        error: err instanceof Error ? err.message : 'Model discovery failed',
      });
    } finally {
      setFetchingModels(false);
    }
  };

  const handleTestConnection = async () => {
    setTestingConn(true);
    setConnTest(null);
    try {
      const result = await api.testAiConnection({
        provider: byok.provider,
        apiKey: byok.apiKey.trim() || undefined,
        model: byok.model.trim() || undefined,
        baseUrl: byok.baseUrl.trim() || undefined,
      });
      if (result.models && result.models.length > 0) {
        setDiscoveredModels(result.models);
        setCustomModelInput(false);
      }
      if (result.autoSelectedModel && result.model) {
        setByok((prev) => ({ ...prev, model: result.model }));
      }
      setConnTest(result);
    } catch (err) {
      setConnTest({
        ok: false,
        provider: byok.provider,
        model: byok.model,
        latencyMs: 0,
        error: err instanceof Error ? err.message : 'Connection test failed',
      });
    } finally {
      setTestingConn(false);
    }
  };

  const toggleSkill = (id: string) => {
    setSelectedSkillIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const runAdvice = async (forceOffline = false) => {
    if (!modelId) return;
    setRunning(true);
    setError(null);
    const offlineOnly = forceOffline || (providerMeta.needsKey && !byok.apiKey.trim());

    try {
      const res = await api.runAiAdvisory(modelId, {
        mode,
        scenario,
        question: question.trim() || undefined,
        skillIds: selectedSkillIds,
        offlineOnly,
        ...(offlineOnly
          ? {}
          : {
              provider: byok.provider,
              apiKey: byok.apiKey.trim() || undefined,
              model: byok.model.trim() || undefined,
              baseUrl: byok.baseUrl.trim() || undefined,
            }),
      });
      setResponse(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'AI Advisory request failed');
    } finally {
      setRunning(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end"
      style={{ backgroundColor: 'rgba(14, 21, 18, 0.5)' }}
      role="dialog"
      aria-modal="true"
      aria-label="AI CFO Advisory Drawer"
    >
      <div
        className="w-full max-w-xl h-full border-l flex flex-col overflow-hidden"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border)',
          boxShadow: 'var(--shadow-modal)',
        }}
      >
        {/* Header */}
        <div
          className="px-5 py-3.5 border-b flex items-center justify-between shrink-0"
          style={{ borderColor: 'var(--border)' }}
        >
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4" style={{ color: 'var(--accent)' }} />
            <div>
              <h2 className="font-serif-editorial text-2xl leading-none">AI CFO Workbench</h2>
              <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
                {modelName} • {scenario.toUpperCase()} scenario
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center justify-center h-8 w-8 rounded-md border text-[var(--text-primary)] hover:opacity-80 cursor-pointer shrink-0"
            style={{ backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border-strong)' }}
            aria-label="Close"
          >
            <X className="w-4 h-4" strokeWidth={2.2} />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {/* BYOK 5-Provider Panel */}
          <div className="rounded-lg border overflow-hidden" style={{ borderColor: 'var(--border)' }}>
            <button
              type="button"
              onClick={() => setConfigOpen((p) => !p)}
              className="w-full px-3.5 py-2.5 flex items-center justify-between text-xs cursor-pointer"
              style={{ backgroundColor: 'var(--bg-subtle)' }}
            >
              <span className="flex items-center gap-2 font-medium">
                <KeyRound className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
                <span>BYOK Provider: {providerMeta.label} ({byok.model})</span>
                <span
                  className="text-[10px] px-1.5 py-0.5 rounded font-semibold"
                  style={
                    hasRemoteCredentials
                      ? { backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }
                      : { backgroundColor: 'var(--amber-soft)', color: 'var(--amber)' }
                  }
                >
                  {hasRemoteCredentials ? 'Ready' : 'Offline Fallback'}
                </span>
              </span>
              {configOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>

            {configOpen && (
              <div className="p-3.5 space-y-2.5 border-t text-xs" style={{ borderColor: 'var(--border)' }}>
                <div className="grid grid-cols-2 gap-2.5">
                  <div className="space-y-1">
                    <span className="block font-medium" style={{ color: 'var(--text-muted)' }}>Provider</span>
                    <EditorialSelect
                      ariaLabel="BYOK Provider"
                      value={byok.provider}
                      options={PROVIDER_OPTIONS}
                      onChange={handleProviderChange}
                      size="md"
                      className="w-full"
                      menuWidth={260}
                    />
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-medium" style={{ color: 'var(--text-muted)' }}>Model</span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={handleFetchModels}
                          disabled={fetchingModels || testingConn || !hasRemoteCredentials}
                          className="inline-flex items-center gap-1 text-[10px] font-semibold cursor-pointer disabled:opacity-40"
                          style={{ color: 'var(--accent)' }}
                          title="Fetch available models from provider"
                        >
                          <RefreshCw className={`w-2.5 h-2.5 ${fetchingModels ? 'animate-spin' : ''}`} />
                          <span>{fetchingModels ? 'Fetching...' : 'Fetch'}</span>
                        </button>
                        {discoveredModels.length > 0 && (
                          <button
                            type="button"
                            onClick={() => setCustomModelInput((p) => !p)}
                            className="text-[10px] font-medium cursor-pointer underline"
                            style={{ color: 'var(--text-muted)' }}
                          >
                            {customModelInput ? `List (${discoveredModels.length})` : 'Custom'}
                          </button>
                        )}
                      </div>
                    </div>
                    {discoveredModels.length > 0 && !customModelInput ? (
                      <EditorialSelect
                        ariaLabel="BYOK Model"
                        value={byok.model}
                        options={modelOptions}
                        onChange={(nextModel) => {
                          setConnTest(null);
                          setByok((p) => ({ ...p, model: nextModel }));
                        }}
                        searchable
                        size="md"
                        className="w-full"
                        menuWidth={300}
                      />
                    ) : (
                      <input
                        type="text"
                        aria-label="BYOK Model"
                        value={byok.model}
                        onChange={(e) => {
                          setConnTest(null);
                          setByok((p) => ({ ...p, model: e.target.value }));
                        }}
                        className="editorial-input font-mono-num w-full h-8 text-xs"
                      />
                    )}
                  </div>
                </div>

                {providerMeta.needsKey && (
                  <label className="block space-y-1">
                    <span className="block font-medium" style={{ color: 'var(--text-muted)' }}>
                      API Key (stored locally in browser only)
                    </span>
                    <input
                      type="password"
                      value={byok.apiKey}
                      onChange={(e) => {
                        setConnTest(null);
                        setByok((p) => ({ ...p, apiKey: e.target.value }));
                      }}
                      placeholder="sk-... / AIza..."
                      className="editorial-input font-mono-num w-full h-8 text-xs"
                    />
                  </label>
                )}

                {(byok.provider === 'ollama' || byok.provider === 'openai-compatible') && (
                  <label className="block space-y-1">
                    <span className="block font-medium" style={{ color: 'var(--text-muted)' }}>
                      Base URL
                    </span>
                    <input
                      type="text"
                      value={byok.baseUrl}
                      onChange={(e) => {
                        setConnTest(null);
                        setDiscoveredModels([]);
                        setCustomModelInput(false);
                        setByok((p) => ({ ...p, baseUrl: e.target.value }));
                      }}
                      placeholder={byok.provider === 'ollama' ? 'http://localhost:11434' : 'https://api.example.com/v1'}
                      className="editorial-input font-mono-num w-full h-8 text-xs"
                    />
                  </label>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                  <button
                    type="button"
                    onClick={handleTestConnection}
                    disabled={testingConn || fetchingModels || !hasRemoteCredentials}
                    className="editorial-btn h-7 text-xs"
                    style={{ color: 'var(--accent)', borderColor: 'var(--accent)' }}
                  >
                    <PlugZap className="w-3 h-3" />
                    <span>{testingConn ? 'Discovering & Testing...' : 'Test Connection'}</span>
                  </button>
                  <button type="button" onClick={handleClearByok} className="editorial-btn h-7 text-xs" style={{ color: 'var(--crimson)' }}>
                    <Trash2 className="w-3 h-3" />
                    <span>Clear Credentials</span>
                  </button>
                </div>

                {connTest && (
                  <div
                    className="flex items-start gap-2 px-2.5 py-1.5 rounded border text-[11px]"
                    style={
                      connTest.ok
                        ? { backgroundColor: 'var(--accent-soft)', borderColor: 'var(--accent)', color: 'var(--accent)' }
                        : { backgroundColor: 'var(--crimson-soft)', borderColor: 'var(--crimson)', color: 'var(--crimson)' }
                    }
                  >
                    {connTest.ok ? (
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    ) : (
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    )}
                    <div className="min-w-0">
                      {connTest.ok ? (
                        <span className="font-mono-num font-semibold">
                          Connected • {connTest.model}
                          {connTest.autoSelectedModel ? ' (auto)' : ''}
                          {connTest.models?.length ? ` • ${connTest.models.length} models` : ''}
                          {' '}• {connTest.latencyMs}ms
                          {connTest.tokensUsed ? ` • ${connTest.tokensUsed} tok` : ''}
                        </span>
                      ) : (
                        <span className="break-words">{connTest.error ?? 'Connection check failed'}</span>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* 4 AI Modes */}
          <div className="space-y-1.5">
            <div className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
              Advisory Mode
            </div>
            <div className="grid grid-cols-2 gap-2">
              {MODES.map((m) => {
                const active = mode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setMode(m.id)}
                    className="text-left p-2.5 rounded-lg border transition-colors cursor-pointer"
                    style={{
                      borderColor: active ? 'var(--accent)' : 'var(--border)',
                      backgroundColor: active ? 'var(--accent-soft)' : 'var(--bg-subtle)',
                    }}
                  >
                    <div className="font-semibold text-xs" style={{ color: active ? 'var(--accent)' : 'var(--text-primary)' }}>
                      {m.label}
                    </div>
                    <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                      {m.desc}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Active Skill Badges */}
          <div className="space-y-1.5">
            <div className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
              Injected SKILL.md Context ({selectedSkillIds.length} active)
            </div>
            <div className="flex flex-wrap gap-1.5">
              {skills.map((sk) => {
                const active = selectedSkillIds.includes(sk.id);
                return (
                  <button
                    key={sk.id}
                    type="button"
                    onClick={() => toggleSkill(sk.id)}
                    className="px-2 py-0.5 rounded-full text-[11px] font-medium border cursor-pointer"
                    style={{
                      backgroundColor: active ? 'var(--accent-soft)' : 'var(--bg-subtle)',
                      borderColor: active ? 'var(--accent)' : 'var(--border)',
                      color: active ? 'var(--accent)' : 'var(--text-muted)',
                    }}
                  >
                    {sk.name}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Question Input & Actions */}
          <div className="space-y-2">
            <textarea
              rows={2}
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Optional focus question (e.g. How do we extend runway past M24 without raising CAC?)"
              className="editorial-input w-full text-xs p-2.5"
            />
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => runAdvice(false)}
                disabled={running}
                className="editorial-btn editorial-btn-primary flex-1 h-8 text-xs"
              >
                <Play className="w-3.5 h-3.5" />
                <span>{running ? 'Analyzing Model...' : hasRemoteCredentials ? `Run ${providerMeta.label}` : 'Run Offline Analysis'}</span>
              </button>
              <button
                type="button"
                onClick={() => runAdvice(true)}
                disabled={running}
                className="editorial-btn h-8 text-xs"
              >
                Deterministic Offline
              </button>
            </div>
          </div>

          {error && (
            <div
              className="text-xs px-3 py-2 rounded border"
              style={{ backgroundColor: 'var(--crimson-soft)', color: 'var(--crimson)', borderColor: 'var(--crimson)' }}
            >
              {error}
            </div>
          )}

          {/* Output */}
          {response && (
            <div
              className="p-3.5 rounded-lg border space-y-2.5"
              style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg-subtle)' }}
            >
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <span className="font-mono-num font-semibold" style={{ color: 'var(--accent)' }}>
                  {response.provider} • {response.model}
                  {response.tokensUsed !== undefined ? ` • ${response.tokensUsed} tok` : ''}
                </span>
                <span
                  className="px-2 py-0.5 rounded font-semibold"
                  style={
                    response.offlineFallback
                      ? { backgroundColor: 'var(--amber-soft)', color: 'var(--amber)' }
                      : { backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }
                  }
                >
                  {response.offlineFallback ? 'Deterministic Offline Engine' : 'Live LLM Advisory'}
                </span>
              </div>

              {response.offlineFallback && response.fallbackReason && (
                <div
                  className="flex items-start gap-2 text-[11px] px-2.5 py-1.5 rounded border"
                  style={{
                    backgroundColor: 'var(--amber-soft)',
                    borderColor: 'var(--amber)',
                    color: 'var(--amber)',
                  }}
                >
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span className="break-words">
                    Live BYOK fell back to offline engine: {response.fallbackReason}
                  </span>
                </div>
              )}

              {response.keyHighlights.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {response.keyHighlights.map((hl, i) => (
                    <span
                      key={i}
                      className="text-[11px] font-mono-num px-2 py-0.5 rounded border"
                      style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border)' }}
                    >
                      {hl}
                    </span>
                  ))}
                </div>
              )}

              <div className="space-y-2 pt-1">
                {renderFormattedMarkdown(response.content)}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
