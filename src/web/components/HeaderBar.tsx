/**
 * Slim 48px Editorial Top Header Bar (fits 1280x800+ with zero wrapping/clipping).
 * @author zallfm <16577717+zallfm@users.noreply.github.com>
 */

import {
  BookOpen,
  Coins,
  Download,
  Moon,
  Plus,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Trash2,
} from 'lucide-react';
import type { ScenarioName } from '../../domain/types.js';
import type { ModelSummaryDto } from '../api.js';
import { formatCompactMoney, getCurrencyDisplaySymbol } from '../utils/format.js';
import { type BadgeTone, EditorialSelect, type SelectOption } from './ui/EditorialSelect.js';

function gradeToTone(grade?: string): BadgeTone {
  switch (grade?.toUpperCase()) {
    case 'A':
    case 'B':
      return 'emerald';
    case 'C':
      return 'amber';
    case 'D':
    case 'F':
      return 'crimson';
    default:
      return 'neutral';
  }
}

export type ThemeMode = 'light' | 'dark';

export interface HeaderBarProps {
  models: readonly ModelSummaryDto[];
  selectedModelId: string;
  onSelectModel: (id: string) => void;
  canDeleteModel: boolean;
  onDeleteModel: () => void;
  scenario: ScenarioName;
  onChangeScenario: (scenario: ScenarioName) => void;
  activeCurrency?: string | undefined;
  onOpenCurrency?: (() => void) | undefined;
  driverRailOpen: boolean;
  onToggleDriverRail: () => void;
  onOpenNewModel: () => void;
  activeSkillCount: number;
  onOpenSkills: () => void;
  onOpenAiCfo: () => void;
  onJumpToExport: () => void;
  theme: ThemeMode;
  onToggleTheme: () => void;
}

const SCENARIOS: { id: ScenarioName; label: string }[] = [
  { id: 'bear', label: 'Bear' },
  { id: 'base', label: 'Base' },
  { id: 'bull', label: 'Bull' },
];

export function HeaderBar({
  models,
  selectedModelId,
  onSelectModel,
  canDeleteModel,
  onDeleteModel,
  scenario,
  onChangeScenario,
  activeCurrency,
  onOpenCurrency,
  driverRailOpen,
  onToggleDriverRail,
  onOpenNewModel,
  activeSkillCount,
  onOpenSkills,
  onOpenAiCfo,
  onJumpToExport,
  theme,
  onToggleTheme,
}: HeaderBarProps) {
  const modelOptions: SelectOption<string>[] = models.map((m) => ({
    value: m.id,
    label: m.name,
    badge: m.lintGrade ? `[${m.lintGrade}]` : undefined,
    badgeTone: gradeToTone(m.lintGrade),
    description:
      m.endingArr !== undefined
        ? `${m.industry} • ${formatCompactMoney(m.endingArr, m.currency)} ARR`
        : m.industry,
  }));

  return (
    <header
      className="h-12 w-full border-b px-3 flex items-center justify-between gap-2 shrink-0 select-none overflow-x-auto"
      style={{
        backgroundColor: 'var(--bg-surface)',
        borderColor: 'var(--border)',
      }}
    >
      {/* Left: Brand + Model Selector + Global Scenario Pill */}
      <div className="flex items-center gap-2.5 min-w-0 shrink-0">
        <div className="flex items-center gap-2 shrink-0">
          <span
            className="inline-flex h-6 w-6 items-center justify-center rounded text-xs font-semibold tracking-tight font-serif-editorial"
            style={{
              backgroundColor: 'var(--accent)',
              color: 'var(--accent-contrast)',
            }}
          >
            B
          </span>
          <span className="font-serif-editorial text-lg leading-none tracking-tight whitespace-nowrap">
            BizModel Studio
          </span>
        </div>

        <span
          className="h-4 w-px shrink-0"
          style={{ backgroundColor: 'var(--border-strong)' }}
        />

        <div className="flex items-center gap-1 shrink-0">
          <EditorialSelect
            ariaLabel="Active Financial Model"
            value={selectedModelId}
            options={modelOptions}
            onChange={onSelectModel}
            placeholder="No models"
            size="sm"
            className="w-[210px]"
            menuWidth={310}
            searchable
            disabled={models.length === 0}
          />
          {canDeleteModel && (
            <button
              type="button"
              onClick={onDeleteModel}
              className="editorial-btn h-7 w-7 p-0 shrink-0"
              style={{ color: 'var(--crimson)' }}
              title="Delete Selected Model"
              aria-label="Delete Selected Model"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Global Scenario Pill (Bear | Base | Bull) */}
        <div
          role="group"
          aria-label="Scenario Selector"
          className="inline-flex items-center rounded-md p-0.5 border shrink-0"
          style={{
            backgroundColor: 'var(--bg-subtle)',
            borderColor: 'var(--border)',
          }}
        >
          {SCENARIOS.map((s) => {
            const active = scenario === s.id;
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => onChangeScenario(s.id)}
                className="px-2 py-0.5 text-[11px] font-semibold rounded transition-colors cursor-pointer whitespace-nowrap"
                style={{
                  backgroundColor: active ? 'var(--accent)' : 'transparent',
                  color: active ? 'var(--accent-contrast)' : 'var(--text-muted)',
                }}
              >
                {s.label}
              </button>
            );
          })}
        </div>

        {/* Model Currency / FX Pill */}
        {onOpenCurrency && (
          <button
            type="button"
            onClick={onOpenCurrency}
            className="editorial-btn h-7 px-2 text-[11px] font-mono-num font-semibold whitespace-nowrap shrink-0"
            aria-label="Model Currency"
            title="Switch Model Currency / FX Scale"
          >
            <Coins className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
            <span>
              {getCurrencyDisplaySymbol(activeCurrency ?? 'USD')}{' '}
              {(activeCurrency ?? 'USD').toUpperCase()}
            </span>
          </button>
        )}
      </div>

      {/* Right: Workbench Controls */}
      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={onToggleDriverRail}
          aria-pressed={driverRailOpen}
          className="editorial-btn h-7 px-2 text-xs whitespace-nowrap"
          style={
            driverRailOpen
              ? {
                  backgroundColor: 'var(--accent-soft)',
                  borderColor: 'var(--accent)',
                  color: 'var(--accent)',
                }
              : undefined
          }
          title="Toggle Live Assumptions Driver Rail"
        >
          <SlidersHorizontal className="w-3.5 h-3.5" />
          <span>Drivers</span>
        </button>

        <button
          type="button"
          onClick={onOpenNewModel}
          className="editorial-btn h-7 px-2 text-xs whitespace-nowrap"
          title="Create New Financial Model"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>New Model</span>
        </button>

        <button
          type="button"
          onClick={onOpenSkills}
          className="editorial-btn h-7 px-2 text-xs whitespace-nowrap"
          title="Manage SKILL.md Prompt Registry"
        >
          <BookOpen className="w-3.5 h-3.5" />
          <span>Skills ({activeSkillCount})</span>
        </button>

        <button
          type="button"
          onClick={onOpenAiCfo}
          className="editorial-btn editorial-btn-primary h-7 px-2.5 text-xs whitespace-nowrap"
          title="Open AI CFO BYOK Advisory Drawer"
        >
          <Sparkles className="w-3.5 h-3.5" />
          <span>AI CFO</span>
        </button>

        <button
          type="button"
          onClick={onJumpToExport}
          className="editorial-btn h-7 px-2 text-xs whitespace-nowrap"
          title={`Jump to Export Center (${scenario.toUpperCase()})`}
        >
          <Download className="w-3.5 h-3.5" />
          <span>Export</span>
        </button>

        <button
          type="button"
          onClick={onToggleTheme}
          className="editorial-btn h-7 px-2 text-xs whitespace-nowrap"
          title="Switch between Warm Editorial Paper and Pine Terminal Dark"
        >
          {theme === 'light' ? (
            <>
              <Sun className="w-3.5 h-3.5" />
              <span>Paper</span>
            </>
          ) : (
            <>
              <Moon className="w-3.5 h-3.5" />
              <span>Pine</span>
            </>
          )}
        </button>
      </div>
    </header>
  );
}
