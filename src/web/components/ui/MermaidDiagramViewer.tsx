/**
 * Live Mermaid Flowchart SVG Renderer + Source Code Viewer (Paper Light & Pine Dark).
 * Lazy-loads `mermaid` so it code-splits cleanly into its own Vite bundle chunk.
 * @author zallfm <16577717+zallfm@users.noreply.github.com>
 */

import { useCallback, useEffect, useId, useState } from 'react';
import {
  Code2,
  Download,
  GitBranch,
  Maximize2,
  RotateCcw,
  SplitSquareVertical,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { downloadTextFile } from '../../utils/format.js';

export type MermaidViewMode = 'split' | 'graph' | 'code';

export interface MermaidDiagramViewerProps {
  code: string;
  filename?: string | undefined;
}

function readIsDarkTheme(): boolean {
  if (typeof document === 'undefined') return false;
  return document.documentElement.getAttribute('data-theme') === 'dark';
}

function buildThemeVariables(dark: boolean): Record<string, string> {
  if (dark) {
    return {
      background: '#121A17',
      primaryColor: '#192621',
      primaryTextColor: '#EDE9DF',
      primaryBorderColor: '#34D399',
      secondaryColor: '#1D2C26',
      secondaryTextColor: '#EDE9DF',
      secondaryBorderColor: '#2E433B',
      tertiaryColor: '#17221E',
      tertiaryTextColor: '#D6D3CD',
      lineColor: '#34D399',
      textColor: '#EDE9DF',
      edgeLabelBackground: '#121A17',
      fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
      fontSize: '12px',
    };
  }
  return {
    background: '#FAF8F3',
    primaryColor: '#E9F2EC',
    primaryTextColor: '#1C1917',
    primaryBorderColor: '#14532D',
    secondaryColor: '#F3EFE6',
    secondaryTextColor: '#1C1917',
    secondaryBorderColor: '#D6D3CD',
    tertiaryColor: '#FAF8F3',
    tertiaryTextColor: '#44403C',
    lineColor: '#14532D',
    textColor: '#1C1917',
    edgeLabelBackground: '#FAF8F3',
    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
    fontSize: '12px',
  };
}

export function MermaidDiagramViewer({ code, filename = 'driver-graph.svg' }: MermaidDiagramViewerProps) {
  const rawId = useId();
  const safeDomId = `mmd-${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`;

  const [viewMode, setViewMode] = useState<MermaidViewMode>('split');
  const [dark, setDark] = useState<boolean>(readIsDarkTheme);
  const [svg, setSvg] = useState<string>('');
  const [renderError, setRenderError] = useState<string | null>(null);
  const [rendering, setRendering] = useState<boolean>(false);
  const [zoom, setZoom] = useState<number>(1);
  const [expanded, setExpanded] = useState<boolean>(false);

  // Sync automatically with Paper Light / Pine Dark theme switches
  useEffect(() => {
    if (typeof document === 'undefined' || typeof MutationObserver === 'undefined') return;
    const observer = new MutationObserver(() => {
      setDark(readIsDarkTheme());
    });
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme'],
    });
    return () => observer.disconnect();
  }, []);

  // Close fullscreen modal on Escape
  useEffect(() => {
    if (!expanded) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setExpanded(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [expanded]);

  const renderGraph = useCallback(async () => {
    const trimmed = code.trim();
    if (!trimmed) {
      setSvg('');
      setRenderError(null);
      return;
    }

    setRendering(true);
    setRenderError(null);
    try {
      const { default: mermaid } = await import('mermaid');
      mermaid.initialize({
        startOnLoad: false,
        securityLevel: 'strict',
        theme: 'base',
        themeVariables: buildThemeVariables(dark),
        flowchart: {
          useMaxWidth: false,
          htmlLabels: true,
          curve: 'basis',
          nodeSpacing: 34,
          rankSpacing: 44,
        },
      });
      const renderId = `${safeDomId}-${dark ? 'd' : 'l'}-${Date.now().toString(36)}`;
      const result = await mermaid.render(renderId, trimmed);
      setSvg(result.svg);
    } catch (err) {
      setRenderError(err instanceof Error ? err.message : 'Failed to render Mermaid diagram');
      setSvg('');
    } finally {
      setRendering(false);
    }
  }, [code, dark, safeDomId]);

  useEffect(() => {
    void renderGraph();
  }, [renderGraph]);

  const adjustZoom = (delta: number) => {
    setZoom((prev) => Math.min(2, Math.max(0.5, Number((prev + delta).toFixed(2)))));
  };

  const handleDownloadSvg = () => {
    if (!svg) return;
    downloadTextFile(filename, svg, 'image/svg+xml');
  };

  return (
    <div className="flex flex-col gap-2.5 flex-1 min-h-0">
      {/* Toolbar: Graph+Code | Graph | Code + Zoom + Expand + SVG Download */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div
          role="group"
          aria-label="Mermaid View Mode"
          className="inline-flex items-center rounded-md p-0.5 border text-[11px]"
          style={{ backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border)' }}
        >
          {(
            [
              ['split', 'Graph + Code', SplitSquareVertical],
              ['graph', 'Graph Only', GitBranch],
              ['code', 'Code Only', Code2],
            ] as [MermaidViewMode, string, typeof SplitSquareVertical][]
          ).map(([id, label, Icon]) => {
            const active = viewMode === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setViewMode(id)}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded font-medium cursor-pointer transition-colors"
                style={{
                  backgroundColor: active ? 'var(--accent)' : 'transparent',
                  color: active ? 'var(--accent-contrast)' : 'var(--text-muted)',
                }}
              >
                <Icon className="w-3 h-3" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>

        {viewMode !== 'code' && (
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => adjustZoom(-0.15)}
              disabled={zoom <= 0.5}
              className="editorial-btn h-6 w-6 p-0"
              aria-label="Zoom out Mermaid graph"
              title="Zoom out"
            >
              <ZoomOut className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={() => setZoom(1)}
              className="editorial-btn h-6 px-1.5 text-[10px] font-mono-num"
              title="Reset zoom to 100%"
            >
              <RotateCcw className="w-2.5 h-2.5" />
              <span>{Math.round(zoom * 100)}%</span>
            </button>
            <button
              type="button"
              onClick={() => adjustZoom(0.15)}
              disabled={zoom >= 2}
              className="editorial-btn h-6 w-6 p-0"
              aria-label="Zoom in Mermaid graph"
              title="Zoom in"
            >
              <ZoomIn className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={() => setExpanded(true)}
              disabled={!svg}
              className="editorial-btn h-6 px-2 text-[11px]"
              aria-label="Expand Mermaid graph"
              title="Open fullscreen diagram view"
            >
              <Maximize2 className="w-3 h-3" />
              <span>Expand</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadSvg}
              disabled={!svg}
              className="editorial-btn h-6 px-2 text-[11px]"
              title="Download rendered SVG image"
            >
              <Download className="w-3 h-3" />
              <span>SVG</span>
            </button>
          </div>
        )}
      </div>

      {/* Real Rendered Mermaid SVG Canvas */}
      {viewMode !== 'code' && (
        <div
          aria-label="Rendered Mermaid Driver Graph"
          className={`rounded-md border overflow-auto p-3 ${
            viewMode === 'split' ? 'min-h-[240px] max-h-[340px]' : 'min-h-[340px] max-h-[460px]'
          }`}
          style={{
            backgroundColor: 'var(--bg-subtle)',
            borderColor: 'var(--border)',
          }}
        >
          {renderError ? (
            <div
              className="text-xs px-3 py-2 rounded border"
              style={{
                backgroundColor: 'var(--crimson-soft)',
                color: 'var(--crimson)',
                borderColor: 'var(--crimson)',
              }}
            >
              Mermaid render error: {renderError}
            </div>
          ) : rendering && !svg ? (
            <div className="text-xs py-8 text-center" style={{ color: 'var(--text-muted)' }}>
              Rendering Mermaid DAG...
            </div>
          ) : svg ? (
            <div
              className="inline-block origin-top-left transition-transform duration-150"
              style={{ transform: `scale(${zoom})` }}
              // Strict SVG generated directly by mermaid with securityLevel: 'strict'
              dangerouslySetInnerHTML={{ __html: svg }}
            />
          ) : null}
        </div>
      )}

      {/* Mermaid DSL Source Code */}
      {viewMode !== 'graph' && (
        <pre
          aria-label="Mermaid Graph Source Code"
          className={`editorial-input font-mono-num overflow-auto p-3 text-xs whitespace-pre ${
            viewMode === 'split' ? 'min-h-[140px] max-h-[210px]' : 'min-h-[340px] max-h-[420px]'
          }`}
          style={{ backgroundColor: 'var(--bg-subtle)' }}
        >
          {code}
        </pre>
      )}

      {/* Fullscreen / Expanded Diagram Modal */}
      {expanded && svg && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ backgroundColor: 'rgba(14, 21, 18, 0.65)' }}
          role="dialog"
          aria-modal="true"
          aria-label="Expanded Mermaid Financial Driver Graph"
          onClick={() => setExpanded(false)}
        >
          <div
            className="editorial-card w-full max-w-6xl h-[85vh] flex flex-col overflow-hidden"
            style={{ boxShadow: 'var(--shadow-modal)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div
              className="px-4 py-3 border-b flex items-center justify-between gap-2 shrink-0"
              style={{ borderColor: 'var(--border)' }}
            >
              <div className="flex items-center gap-2">
                <GitBranch className="w-4 h-4" style={{ color: 'var(--accent)' }} />
                <div>
                  <h3 className="font-serif-editorial text-xl leading-none">
                    Financial Driver Causal DAG (Mermaid)
                  </h3>
                  <p className="text-[11px] mt-0.5 font-mono-num" style={{ color: 'var(--text-muted)' }}>
                    {filename}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => adjustZoom(-0.15)}
                  disabled={zoom <= 0.5}
                  className="editorial-btn h-7 w-7 p-0"
                  aria-label="Zoom out expanded graph"
                >
                  <ZoomOut className="w-3.5 h-3.5" />
                </button>
                <span className="text-xs font-mono-num px-1" style={{ color: 'var(--text-muted)' }}>
                  {Math.round(zoom * 100)}%
                </span>
                <button
                  type="button"
                  onClick={() => adjustZoom(0.15)}
                  disabled={zoom >= 2}
                  className="editorial-btn h-7 w-7 p-0"
                  aria-label="Zoom in expanded graph"
                >
                  <ZoomIn className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={handleDownloadSvg}
                  className="editorial-btn h-7 text-xs"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download SVG</span>
                </button>
                <button
                  type="button"
                  onClick={() => setExpanded(false)}
                  className="inline-flex items-center justify-center h-7 w-7 rounded-md border text-[var(--text-primary)] hover:opacity-80 cursor-pointer"
                  style={{ backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border-strong)' }}
                  aria-label="Close expanded diagram"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div
              className="flex-1 overflow-auto p-5"
              style={{ backgroundColor: 'var(--bg-subtle)' }}
            >
              <div
                className="inline-block origin-top-left transition-transform duration-150"
                style={{ transform: `scale(${zoom})` }}
                dangerouslySetInnerHTML={{ __html: svg }}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
