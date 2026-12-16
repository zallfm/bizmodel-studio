/**
 * AI CFO Slide-Over Drawer: 5-Provider BYOK (localStorage `bizmodel:byok-llm`),
 * 4 Advisory Modes, Active Skill Badges, & Offline Deterministic Analysis.
 * @author zallfm <16577717+zallfm@users.noreply.github.com>
 */

import { type ReactNode, useEffect, useState } from 'react';
import { ChevronDown, ChevronUp, KeyRound, Play, Sparkles, Trash2, X } from 'lucide-react';
import type {
  AiAdvisoryMode,
  AiAdvisoryResponse,
  ScenarioName,
  SkillDefinition,
} from '../../../domain/types.js';
import { api, type ByokProvider } from '../../api.js';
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
    baseUrl: 'https://api.anthropic.com',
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

function renderFormattedMarkdown(content: string): ReactNode[] {
  const lines = content.replace(/\r\n/g, '\n').split('\n');
  const blocks: ReactNode[] = [];
  let listItems: string[] = [];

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

  lines.forEach((rawLine, idx) => {
    const line = rawLine.trim();
    if (!line) {
      flushList(`list-empty-${idx}`);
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

  const handleProviderChange = (nextProvider: ByokProvider) => {
    const def = PROVIDER_DEFAULTS[nextProvider];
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
    localStorage.removeItem(STORAGE_KEY);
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

                  <label className="space-y-1">
                    <span className="block font-medium" style={{ color: 'var(--text-muted)' }}>Model</span>
                    <input
                      type="text"
                      value={byok.model}
                      onChange={(e) => setByok((p) => ({ ...p, model: e.target.value }))}
                      className="editorial-input font-mono-num w-full h-8 text-xs"
                    />
                  </label>
                </div>

                {providerMeta.needsKey && (
                  <label className="block space-y-1">
                    <span className="block font-medium" style={{ color: 'var(--text-muted)' }}>
                      API Key (stored locally in browser only)
                    </span>
                    <input
                      type="password"
                      value={byok.apiKey}
                      onChange={(e) => setByok((p) => ({ ...p, apiKey: e.target.value }))}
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
                      onChange={(e) => setByok((p) => ({ ...p, baseUrl: e.target.value }))}
                      placeholder="http://localhost:11434"
                      className="editorial-input font-mono-num w-full h-8 text-xs"
                    />
                  </label>
                )}

                <div className="flex justify-end">
                  <button type="button" onClick={handleClearByok} className="editorial-btn h-7 text-xs" style={{ color: 'var(--crimson)' }}>
                    <Trash2 className="w-3 h-3" />
                    <span>Clear Credentials</span>
                  </button>
                </div>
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
