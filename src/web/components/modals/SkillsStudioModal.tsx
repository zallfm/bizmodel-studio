/**
 * Skills Studio Modal: Search, Role Filter, Toggle Active, Inspect Markdown, Clone, Create, & Import .md.
 * @author zallfm <16577717+zallfm@users.noreply.github.com>
 */

import { useMemo, useState } from 'react';
import { Copy, Plus, Save, Search, Trash2, Upload, X } from 'lucide-react';
import type { SkillDefinition } from '../../../domain/types.js';
import { api, type SkillDraft } from '../../api.js';
import { EditorialSelect, type SelectOption } from '../ui/EditorialSelect.js';

const ROLE_ACRONYMS: Record<string, string> = {
  cfo: 'CFO',
  vc: 'VC',
  revops: 'RevOps',
  fpna: 'FP&A',
  saas: 'SaaS',
  gtm: 'GTM',
  ai: 'AI',
};

function formatRoleLabel(role: string): string {
  return role
    .split(/[-_]/g)
    .filter(Boolean)
    .map((part) => {
      const lower = part.toLowerCase();
      return ROLE_ACRONYMS[lower] ?? lower.charAt(0).toUpperCase() + lower.slice(1);
    })
    .join(' ');
}

export interface SkillsStudioModalProps {
  open: boolean;
  skills: readonly SkillDefinition[];
  onClose: () => void;
  onSkillsChanged: (skills: SkillDefinition[]) => void;
}

export function SkillsStudioModal({
  open,
  skills,
  onClose,
  onSkillsChanged,
}: SkillsStudioModalProps) {
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('all');
  const [selectedId, setSelectedId] = useState<string>(skills[0]?.id ?? '');
  const [isCreating, setIsCreating] = useState(false);

  const [draft, setDraft] = useState<SkillDraft>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const roles = useMemo(
    () => Array.from(new Set(skills.map((s) => s.role))).sort(),
    [skills],
  );

  const roleOptions: SelectOption<string>[] = useMemo(
    () => [
      { value: 'all', label: `All Roles (${skills.length})` },
      ...roles.map((r) => ({ value: r, label: formatRoleLabel(r) })),
    ],
    [roles, skills.length],
  );

  const filteredSkills = useMemo(() => {
    const q = search.trim().toLowerCase();
    return skills.filter((s) => {
      if (roleFilter !== 'all' && s.role !== roleFilter) return false;
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        s.description.toLowerCase().includes(q) ||
        s.tags.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [skills, search, roleFilter]);

  const selectedSkill = useMemo(
    () => skills.find((s) => s.id === selectedId) ?? filteredSkills[0] ?? null,
    [skills, selectedId, filteredSkills],
  );

  if (!open) return null;

  const refreshSkills = async (nextSelectedId?: string) => {
    const list = await api.listSkills();
    onSkillsChanged(list);
    if (nextSelectedId) {
      setSelectedId(nextSelectedId);
    }
  };

  const handleToggleEnabled = async (skill: SkillDefinition) => {
    setError(null);
    setNotice(null);
    try {
      await api.updateSkill(skill.id, {
        id: skill.id,
        name: skill.name,
        role: skill.role,
        description: skill.description,
        tags: skill.tags,
        enabled: !skill.enabled,
        priority: skill.priority,
        instructions: skill.instructions,
      });
      await refreshSkills(skill.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not toggle skill state');
    }
  };

  const startNewSkill = () => {
    setIsCreating(true);
    setError(null);
    setNotice(null);
    setDraft({
      id: `custom-skill-${Date.now().toString(36).slice(-4)}`,
      name: 'Custom Financial Reviewer',
      role: 'financial-advisor',
      description: 'Specialized FP&A rubric injected into AI CFO prompts.',
      tags: ['custom', 'fpna'],
      enabled: true,
      priority: 50,
      instructions: '## Evaluation Checklist\n- Challenge customer concentration and gross margin assumptions.\n- Verify cash runway buffer of at least 18 months.',
    });
  };

  const startCloneSkill = (src: SkillDefinition) => {
    setIsCreating(true);
    setError(null);
    setNotice(null);
    setDraft({
      id: `${src.id}-custom`,
      name: `${src.name} (Custom)`,
      role: src.role,
      description: src.description,
      tags: [...src.tags, 'custom'],
      enabled: true,
      priority: src.priority,
      instructions: src.instructions,
    });
  };

  const startEditSkill = (src: SkillDefinition) => {
    setIsCreating(false);
    setSelectedId(src.id);
    setError(null);
    setNotice(null);
    setDraft({
      id: src.id,
      name: src.name,
      role: src.role,
      description: src.description,
      tags: src.tags,
      enabled: src.enabled,
      priority: src.priority,
      instructions: src.instructions,
    });
  };

  const handleSaveDraft = async () => {
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const saved = isCreating
        ? await api.createSkill(draft)
        : await api.updateSkill(draft.id ?? selectedSkill?.id ?? '', draft);
      setIsCreating(false);
      await refreshSkills(saved.id);
      setNotice(`Saved skill '${saved.name}'`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save skill');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    setError(null);
    setNotice(null);
    try {
      await api.deleteSkill(id);
      await refreshSkills();
      setDraft({});
      setNotice(`Deleted skill '${id}'`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Built-in skills cannot be deleted (clone & customize instead).');
    }
  };

  const handleImportMarkdown = (file: File | undefined) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      if (typeof reader.result !== 'string') return;
      setError(null);
      setNotice(null);
      try {
        const created = await api.createSkill({ rawMarkdown: reader.result });
        await refreshSkills(created.id);
        setIsCreating(false);
        setNotice(`Imported SKILL.md '${created.name}'`);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Invalid SKILL.md frontmatter');
      }
    };
    reader.readAsText(file);
  };

  const activeEditor = isCreating ? draft : draft.id === selectedSkill?.id ? draft : null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ backgroundColor: 'rgba(14, 21, 18, 0.55)' }}
      role="dialog"
      aria-modal="true"
      aria-label="Skills Studio"
    >
      <div
        className="editorial-card w-full max-w-5xl h-[85vh] overflow-hidden flex flex-col"
        style={{ boxShadow: 'var(--shadow-modal)' }}
      >
        {/* Modal Header */}
        <div
          className="px-5 py-3 border-b flex flex-wrap items-center justify-between gap-2 shrink-0"
          style={{ borderColor: 'var(--border)' }}
        >
          <div>
            <h2 className="font-serif-editorial text-2xl leading-none">
              SKILL.md Prompt Registry Studio
            </h2>
            <p className="text-xs mt-1" style={{ color: 'var(--text-muted)' }}>
              {skills.filter((s) => s.enabled).length} of {skills.length} skills active for AI CFO prompt injection
            </p>
          </div>
          <div className="flex items-center gap-2">
            <label className="editorial-btn h-7 text-xs cursor-pointer">
              <Upload className="w-3.5 h-3.5" />
              <span>Import .md</span>
              <input
                type="file"
                accept=".md,text/markdown"
                className="hidden"
                onChange={(e) => handleImportMarkdown(e.target.files?.[0])}
              />
            </label>
            <button type="button" onClick={startNewSkill} className="editorial-btn editorial-btn-primary h-7 text-xs">
              <Plus className="w-3.5 h-3.5" />
              <span>Create Skill</span>
            </button>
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
        </div>

        {/* Body Split */}
        <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-12">
          {/* Left Skill List */}
          <div className="md:col-span-5 border-r flex flex-col min-h-0" style={{ borderColor: 'var(--border)' }}>
            <div className="p-3 border-b space-y-2 shrink-0" style={{ borderColor: 'var(--border)' }}>
              <div className="relative">
                <Search className="w-3.5 h-3.5 absolute left-2.5 top-2" style={{ color: 'var(--text-faint)' }} />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search skills or tags..."
                  className="editorial-input w-full h-7 pl-8 text-xs"
                />
              </div>
              <EditorialSelect
                ariaLabel="Filter skills by role"
                value={roleFilter}
                options={roleOptions}
                onChange={setRoleFilter}
                size="sm"
                className="w-full"
              />
            </div>

            <div className="flex-1 overflow-y-auto divide-y" style={{ borderColor: 'var(--border)' }}>
              {filteredSkills.map((sk) => {
                const isSelected = !isCreating && selectedSkill?.id === sk.id;
                return (
                  <div
                    key={sk.id}
                    onClick={() => {
                      setIsCreating(false);
                      setSelectedId(sk.id);
                      setDraft({});
                    }}
                    className="p-3 cursor-pointer transition-colors"
                    style={{
                      backgroundColor: isSelected ? 'var(--accent-soft)' : 'transparent',
                    }}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-semibold text-xs truncate">{sk.name}</div>
                        <div className="text-[11px] font-mono-num" style={{ color: 'var(--text-muted)' }}>
                          {sk.id} • {sk.role}
                        </div>
                      </div>
                      <label
                        className="inline-flex items-center gap-1 text-[11px] shrink-0 cursor-pointer"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <input
                          type="checkbox"
                          checked={sk.enabled}
                          onChange={() => handleToggleEnabled(sk)}
                        />
                        <span>Active</span>
                      </label>
                    </div>
                    <p className="text-[11px] mt-1 line-clamp-2" style={{ color: 'var(--text-muted)' }}>
                      {sk.description}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Right Inspector / Editor */}
          <div className="md:col-span-7 p-4 overflow-y-auto space-y-3">
            {error && (
              <div
                className="text-xs px-3 py-2 rounded border"
                style={{ backgroundColor: 'var(--crimson-soft)', color: 'var(--crimson)', borderColor: 'var(--crimson)' }}
              >
                {error}
              </div>
            )}
            {notice && (
              <div
                className="text-xs px-3 py-2 rounded border"
                style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)', borderColor: 'var(--accent)' }}
              >
                {notice}
              </div>
            )}

            {activeEditor ? (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="font-serif-editorial text-xl">
                    {isCreating ? 'Create / Clone Skill' : `Edit ${activeEditor.name}`}
                  </h3>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setIsCreating(false);
                        setDraft({});
                      }}
                      className="editorial-btn h-7 text-xs"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={handleSaveDraft}
                      disabled={saving}
                      className="editorial-btn editorial-btn-primary h-7 text-xs"
                    >
                      <Save className="w-3.5 h-3.5" />
                      <span>{saving ? 'Saving...' : 'Save SKILL.md'}</span>
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5 text-xs">
                  <label className="space-y-1">
                    <span className="block font-medium" style={{ color: 'var(--text-muted)' }}>Slug ID</span>
                    <input
                      type="text"
                      value={activeEditor.id ?? ''}
                      disabled={!isCreating}
                      onChange={(e) => setDraft((p) => ({ ...p, id: e.target.value }))}
                      className="editorial-input font-mono-num w-full h-8 text-xs"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="block font-medium" style={{ color: 'var(--text-muted)' }}>Name</span>
                    <input
                      type="text"
                      value={activeEditor.name ?? ''}
                      onChange={(e) => setDraft((p) => ({ ...p, name: e.target.value }))}
                      className="editorial-input w-full h-8 text-xs"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="block font-medium" style={{ color: 'var(--text-muted)' }}>Role</span>
                    <input
                      type="text"
                      value={activeEditor.role ?? ''}
                      onChange={(e) => setDraft((p) => ({ ...p, role: e.target.value }))}
                      className="editorial-input w-full h-8 text-xs"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="block font-medium" style={{ color: 'var(--text-muted)' }}>Priority</span>
                    <input
                      type="number"
                      step="1"
                      value={activeEditor.priority ?? 50}
                      onChange={(e) => setDraft((p) => ({ ...p, priority: Math.round(Number(e.target.value) || 50) }))}
                      className="editorial-input font-mono-num w-full h-8 text-right text-xs"
                    />
                  </label>
                </div>

                <label className="block text-xs space-y-1">
                  <span className="block font-medium" style={{ color: 'var(--text-muted)' }}>Description</span>
                  <input
                    type="text"
                    value={activeEditor.description ?? ''}
                    onChange={(e) => setDraft((p) => ({ ...p, description: e.target.value }))}
                    className="editorial-input w-full h-8 text-xs"
                  />
                </label>

                <label className="block text-xs space-y-1">
                  <span className="block font-medium" style={{ color: 'var(--text-muted)' }}>Instructions (Markdown Body)</span>
                  <textarea
                    rows={11}
                    value={activeEditor.instructions ?? ''}
                    onChange={(e) => setDraft((p) => ({ ...p, instructions: e.target.value }))}
                    className="editorial-input font-mono-num w-full text-xs p-2.5"
                  />
                </label>
              </div>
            ) : selectedSkill ? (
              <div className="space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h3 className="font-serif-editorial text-2xl leading-tight">{selectedSkill.name}</h3>
                    <div className="text-xs font-mono-num" style={{ color: 'var(--text-muted)' }}>
                      {selectedSkill.id} • Role: {selectedSkill.role} • Priority: {selectedSkill.priority}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => startCloneSkill(selectedSkill)}
                      className="editorial-btn h-7 text-xs"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      <span>Clone &amp; Customize</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => startEditSkill(selectedSkill)}
                      className="editorial-btn h-7 text-xs"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(selectedSkill.id)}
                      className="editorial-btn h-7 px-2 text-xs"
                      style={{ color: 'var(--crimson)' }}
                      title="Delete custom skill"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <p className="text-xs">{selectedSkill.description}</p>

                <div className="flex flex-wrap gap-1.5">
                  {selectedSkill.tags.map((tag) => (
                    <span
                      key={tag}
                      className="text-[11px] px-2 py-0.5 rounded-full border"
                      style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg-subtle)' }}
                    >
                      #{tag}
                    </span>
                  ))}
                </div>

                <div className="space-y-1">
                  <div className="text-[11px] font-semibold uppercase" style={{ color: 'var(--text-muted)' }}>
                    SKILL.md Prompt Body
                  </div>
                  <pre
                    className="editorial-input font-mono-num p-3 text-xs whitespace-pre-wrap max-h-[360px] overflow-y-auto"
                    style={{ backgroundColor: 'var(--bg-subtle)' }}
                  >
                    {selectedSkill.instructions}
                  </pre>
                </div>
              </div>
            ) : (
              <div className="text-xs py-10 text-center" style={{ color: 'var(--text-muted)' }}>
                Select a skill from the left panel or create a new one.
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
