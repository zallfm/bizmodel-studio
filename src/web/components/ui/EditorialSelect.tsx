/**
 * Accessible Portal-Based Editorial Dropdown Select (Paper Light & Pine Dark).
 * Features smart viewport auto-flip, collision clamping, keyboard navigation, and optional inline search.
 * @author zallfm <16577717+zallfm@users.noreply.github.com>
 */

import {
  type CSSProperties,
  type KeyboardEvent,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, Search } from 'lucide-react';

export type BadgeTone = 'emerald' | 'amber' | 'crimson' | 'neutral';

export interface SelectOption<T extends string | number = string> {
  value: T;
  label: string;
  description?: string | undefined;
  badge?: string | undefined;
  badgeTone?: BadgeTone | undefined;
  dotColor?: string | undefined;
}

export interface EditorialSelectProps<T extends string | number = string> {
  value: T;
  options: readonly SelectOption<T>[];
  onChange: (value: T) => void;
  ariaLabel: string;
  placeholder?: string | undefined;
  size?: 'sm' | 'md' | undefined;
  className?: string | undefined;
  menuWidth?: 'trigger' | 'auto' | number | undefined;
  searchable?: boolean | undefined;
  disabled?: boolean | undefined;
  align?: 'left' | 'right' | undefined;
}

interface MenuPosition {
  left: number;
  top?: number | undefined;
  bottom?: number | undefined;
  width?: number | undefined;
  minWidth?: number | undefined;
  maxWidth: number;
  maxHeight: number;
}

function getBadgeStyle(tone: BadgeTone = 'neutral'): CSSProperties {
  switch (tone) {
    case 'emerald':
      return { backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' };
    case 'amber':
      return { backgroundColor: 'var(--amber-soft)', color: 'var(--amber)' };
    case 'crimson':
      return { backgroundColor: 'var(--crimson-soft)', color: 'var(--crimson)' };
    case 'neutral':
      return { backgroundColor: 'var(--bg-subtle)', color: 'var(--text-muted)' };
  }
}

export function EditorialSelect<T extends string | number = string>({
  value,
  options,
  onChange,
  ariaLabel,
  placeholder = 'Select...',
  size = 'md',
  className = '',
  menuWidth = 'trigger',
  searchable = false,
  disabled = false,
  align = 'left',
}: EditorialSelectProps<T>) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const [position, setPosition] = useState<MenuPosition | null>(null);

  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const baseId = useId();
  const listboxId = `${baseId}-listbox`;

  const selectedOption = useMemo(
    () => options.find((opt) => opt.value === value) ?? null,
    [options, value],
  );

  const filteredOptions = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!searchable || !q) return options;
    return options.filter((opt) => {
      return (
        opt.label.toLowerCase().includes(q) ||
        (opt.description?.toLowerCase().includes(q) ?? false) ||
        (opt.badge?.toLowerCase().includes(q) ?? false) ||
        String(opt.value).toLowerCase().includes(q)
      );
    });
  }, [options, query, searchable]);

  const computePosition = useCallback(
    (measuredHeight?: number): MenuPosition | null => {
      const triggerEl = triggerRef.current;
      if (!triggerEl) return null;

      const rect = triggerEl.getBoundingClientRect();
      const viewportW = window.innerWidth;
      const viewportH = window.innerHeight;
      const edgeMargin = 8;
      const triggerGap = 4;
      const maxAllowedWidth = Math.max(120, viewportW - edgeMargin * 2);

      const hasDescriptions = options.some((opt) => Boolean(opt.description));
      const itemHeight = hasDescriptions ? 46 : 32;
      const searchChrome = searchable ? 42 : 0;
      const estimatedHeight = Math.min(
        260,
        searchChrome + Math.max(1, filteredOptions.length) * itemHeight + 10,
      );
      const effectiveHeight =
        measuredHeight !== undefined && measuredHeight > 0
          ? Math.min(260, Math.max(measuredHeight, estimatedHeight))
          : estimatedHeight;

      const spaceBelow = Math.max(0, viewportH - rect.bottom - edgeMargin - triggerGap);
      const spaceAbove = Math.max(0, rect.top - edgeMargin - triggerGap);
      const openUpward =
        (spaceBelow < effectiveHeight || spaceBelow < 76) && spaceAbove > spaceBelow;

      let resolvedWidth: number;
      let widthProp: number | undefined;
      let minWidthProp: number | undefined;

      if (typeof menuWidth === 'number') {
        resolvedWidth = Math.min(menuWidth, maxAllowedWidth);
        widthProp = resolvedWidth;
      } else if (menuWidth === 'auto') {
        const measured = menuRef.current?.offsetWidth ?? 0;
        resolvedWidth = Math.min(Math.max(rect.width, measured || 180), maxAllowedWidth);
        minWidthProp = Math.min(rect.width, maxAllowedWidth);
      } else {
        resolvedWidth = Math.min(rect.width, maxAllowedWidth);
        widthProp = resolvedWidth;
      }

      const rawLeft = align === 'right' ? rect.right - resolvedWidth : rect.left;
      const clampedLeft = Math.max(
        edgeMargin,
        Math.min(rawLeft, viewportW - resolvedWidth - edgeMargin),
      );

      const maxHeight = Math.min(256, Math.max(76, openUpward ? spaceAbove : spaceBelow));

      const anchoredBottom = Math.min(rect.top - triggerGap, viewportH - edgeMargin);
      const clampedTop = Math.max(edgeMargin, rect.bottom + triggerGap);

      return {
        left: clampedLeft,
        top: openUpward ? undefined : clampedTop,
        bottom: openUpward ? viewportH - anchoredBottom : undefined,
        width: widthProp,
        minWidth: minWidthProp,
        maxWidth: maxAllowedWidth,
        maxHeight,
      };
    },
    [align, filteredOptions.length, menuWidth, options, searchable],
  );

  const updatePosition = useCallback(
    (measuredHeight?: number) => {
      const next = computePosition(measuredHeight);
      if (!next) return;
      setPosition((prev) => {
        if (
          prev &&
          prev.left === next.left &&
          prev.top === next.top &&
          prev.bottom === next.bottom &&
          prev.width === next.width &&
          prev.minWidth === next.minWidth &&
          prev.maxWidth === next.maxWidth &&
          prev.maxHeight === next.maxHeight
        ) {
          return prev;
        }
        return next;
      });
    },
    [computePosition],
  );

  const openMenu = useCallback(() => {
    if (disabled) return;
    const selectedIdx = options.findIndex((opt) => opt.value === value);
    setQuery('');
    setActiveIndex(selectedIdx >= 0 ? selectedIdx : 0);
    const initialPos = computePosition();
    if (initialPos) {
      setPosition(initialPos);
    }
    setOpen(true);
  }, [computePosition, disabled, options, value]);

  const closeMenu = useCallback((restoreFocus = false) => {
    setOpen(false);
    setQuery('');
    if (restoreFocus) {
      requestAnimationFrame(() => {
        triggerRef.current?.focus({ preventScroll: true });
      });
    }
  }, []);

  const commitSelection = useCallback(
    (opt: SelectOption<T>) => {
      onChange(opt.value);
      closeMenu(true);
    },
    [closeMenu, onChange],
  );

  const measureMenuHeight = useCallback((): number | undefined => {
    const menuEl = menuRef.current;
    if (!menuEl) return undefined;
    const rectHeight = menuEl.getBoundingClientRect().height;
    const listboxEl = menuEl.querySelector<HTMLElement>('[role="listbox"]');
    if (listboxEl && listboxEl.scrollHeight > listboxEl.clientHeight + 1) {
      return rectHeight + (listboxEl.scrollHeight - listboxEl.clientHeight);
    }
    return rectHeight;
  }, []);

  // Refine position after mount by measuring actual menu height and when filtered list changes
  useLayoutEffect(() => {
    if (!open) return;
    updatePosition(measureMenuHeight());
  }, [
    open,
    filteredOptions.length,
    position?.top,
    position?.bottom,
    position?.maxHeight,
    measureMenuHeight,
    updatePosition,
  ]);

  // Focus search input when opening searchable menu
  useEffect(() => {
    if (!open || !searchable) return;
    const raf = requestAnimationFrame(() => {
      searchInputRef.current?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(raf);
  }, [open, searchable]);

  // Keep activeIndex within filtered bounds
  useEffect(() => {
    if (!open) return;
    if (filteredOptions.length === 0) {
      setActiveIndex(-1);
      return;
    }
    setActiveIndex((prev) => {
      if (prev < 0) return 0;
      if (prev >= filteredOptions.length) return filteredOptions.length - 1;
      return prev;
    });
  }, [filteredOptions.length, open]);

  // Scroll active item into view on keyboard navigation
  useEffect(() => {
    if (!open || activeIndex < 0) return;
    const el = optionRefs.current[activeIndex];
    el?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex, open]);

  // Outside click, capture-phase scroll tracking, and viewport resize tracking
  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (event: MouseEvent) => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (triggerRef.current?.contains(target) || menuRef.current?.contains(target)) {
        return;
      }
      setOpen(false);
      setQuery('');
    };

    const handleScroll = (event: Event) => {
      const target = event.target;
      if (target instanceof Node && menuRef.current?.contains(target)) {
        return;
      }
      const rect = triggerRef.current?.getBoundingClientRect();
      if (
        !rect ||
        rect.bottom < 0 ||
        rect.top > window.innerHeight ||
        rect.right < 0 ||
        rect.left > window.innerWidth
      ) {
        setOpen(false);
        setQuery('');
        return;
      }
      updatePosition(measureMenuHeight());
    };

    const handleResize = () => {
      updatePosition(measureMenuHeight());
    };

    document.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('scroll', handleScroll, true);
    window.addEventListener('resize', handleResize);

    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('scroll', handleScroll, true);
      window.removeEventListener('resize', handleResize);
    };
  }, [open, updatePosition]);

  const handleNavigationKeyDown = (
    event: KeyboardEvent<HTMLElement>,
    allowSpaceSelect: boolean,
  ) => {
    if (!open) {
      if (
        event.key === 'ArrowDown' ||
        event.key === 'ArrowUp' ||
        event.key === 'Enter' ||
        event.key === ' '
      ) {
        event.preventDefault();
        openMenu();
      }
      return;
    }

    switch (event.key) {
      case 'ArrowDown': {
        event.preventDefault();
        if (filteredOptions.length === 0) return;
        setActiveIndex((prev) => (prev + 1) % filteredOptions.length);
        break;
      }
      case 'ArrowUp': {
        event.preventDefault();
        if (filteredOptions.length === 0) return;
        setActiveIndex((prev) => (prev <= 0 ? filteredOptions.length - 1 : prev - 1));
        break;
      }
      case 'Home': {
        event.preventDefault();
        if (filteredOptions.length > 0) setActiveIndex(0);
        break;
      }
      case 'End': {
        event.preventDefault();
        if (filteredOptions.length > 0) setActiveIndex(filteredOptions.length - 1);
        break;
      }
      case 'Enter': {
        event.preventDefault();
        const opt = filteredOptions[activeIndex];
        if (opt) commitSelection(opt);
        break;
      }
      case ' ': {
        if (!allowSpaceSelect) return;
        event.preventDefault();
        const opt = filteredOptions[activeIndex];
        if (opt) commitSelection(opt);
        break;
      }
      case 'Escape': {
        event.preventDefault();
        event.stopPropagation();
        closeMenu(true);
        break;
      }
      case 'Tab': {
        closeMenu(false);
        break;
      }
    }
  };

  const sizeClass = size === 'sm' ? 'h-7' : 'h-8';
  const activeOptionId =
    open && activeIndex >= 0 && filteredOptions[activeIndex]
      ? `${baseId}-opt-${activeIndex}`
      : undefined;

  const menuPortal =
    open && position && typeof document !== 'undefined'
      ? createPortal(
          <div
            ref={menuRef}
            className="fixed z-[120] editorial-select-menu flex flex-col overflow-hidden"
            style={{
              left: position.left,
              ...(position.top !== undefined ? { top: position.top } : {}),
              ...(position.bottom !== undefined ? { bottom: position.bottom } : {}),
              ...(position.width !== undefined ? { width: position.width } : {}),
              ...(position.minWidth !== undefined ? { minWidth: position.minWidth } : {}),
              maxWidth: position.maxWidth,
              maxHeight: position.maxHeight,
            }}
          >
            {searchable && (
              <div
                className="flex items-center gap-1.5 px-2.5 py-1.5 border-b shrink-0"
                style={{ borderColor: 'var(--border)' }}
              >
                <Search className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--text-faint)' }} />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setActiveIndex(0);
                  }}
                  onKeyDown={(e) => handleNavigationKeyDown(e, false)}
                  placeholder="Filter options..."
                  aria-label={`Search ${ariaLabel}`}
                  className="w-full bg-transparent text-xs outline-none placeholder:text-[var(--text-faint)]"
                  style={{ color: 'var(--text-primary)' }}
                />
              </div>
            )}

            <div
              id={listboxId}
              role="listbox"
              aria-label={ariaLabel}
              className="flex-1 min-h-0 max-h-64 overflow-y-auto p-1 space-y-0.5"
            >
              {filteredOptions.length === 0 ? (
                <div
                  className="px-2.5 py-2 text-xs text-center"
                  style={{ color: 'var(--text-faint)' }}
                >
                  No matching options
                </div>
              ) : (
                filteredOptions.map((opt, idx) => {
                  const isSelected = opt.value === value;
                  const isActive = idx === activeIndex;
                  return (
                    <button
                      key={`${String(opt.value)}-${idx}`}
                      ref={(el) => {
                        optionRefs.current[idx] = el;
                      }}
                      id={`${baseId}-opt-${idx}`}
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      onMouseEnter={() => setActiveIndex(idx)}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => commitSelection(opt)}
                      className="w-full text-left px-2.5 py-1.5 rounded-md text-xs flex items-start justify-between gap-2 cursor-pointer transition-colors"
                      style={{
                        backgroundColor: isSelected
                          ? 'var(--accent-soft)'
                          : isActive
                            ? 'var(--bg-subtle)'
                            : 'transparent',
                        color: isSelected ? 'var(--accent)' : 'var(--text-primary)',
                      }}
                    >
                      <span className="flex items-start gap-2 min-w-0 flex-1">
                        {opt.dotColor && (
                          <span
                            className="w-2 h-2 rounded-full shrink-0 mt-[5px]"
                            style={{ backgroundColor: opt.dotColor }}
                          />
                        )}
                        <span className="min-w-0 flex-1">
                          <span className="flex items-center gap-1.5 min-w-0">
                            <span className={`truncate ${isSelected ? 'font-semibold' : 'font-medium'}`}>
                              {opt.label}
                            </span>
                            {opt.badge && (
                              <span
                                className="text-[10px] font-mono-num font-semibold px-1.5 py-0 rounded shrink-0"
                                style={getBadgeStyle(opt.badgeTone)}
                              >
                                {opt.badge}
                              </span>
                            )}
                          </span>
                          {opt.description && (
                            <span
                              className="block text-[11px] truncate mt-0.5"
                              style={{
                                color: isSelected ? 'var(--accent)' : 'var(--text-muted)',
                                opacity: isSelected ? 0.88 : 1,
                              }}
                            >
                              {opt.description}
                            </span>
                          )}
                        </span>
                      </span>

                      {isSelected && (
                        <Check
                          className="w-3.5 h-3.5 shrink-0 mt-0.5"
                          style={{ color: 'var(--accent)' }}
                        />
                      )}
                    </button>
                  );
                })
              )}
            </div>
          </div>,
          document.body,
        )
      : null;

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        role="combobox"
        aria-label={ariaLabel}
        aria-expanded={open}
        aria-haspopup="listbox"
        aria-controls={open ? listboxId : undefined}
        aria-activedescendant={activeOptionId}
        disabled={disabled}
        data-open={open ? 'true' : 'false'}
        onClick={() => (open ? closeMenu(false) : openMenu())}
        onKeyDown={(e) => handleNavigationKeyDown(e, true)}
        className={`editorial-select-trigger ${sizeClass} ${className}`}
      >
        <span className="flex items-center gap-1.5 min-w-0 flex-1">
          {selectedOption?.dotColor && (
            <span
              className="w-2 h-2 rounded-full shrink-0"
              style={{ backgroundColor: selectedOption.dotColor }}
            />
          )}
          <span
            className="truncate font-medium"
            style={!selectedOption ? { color: 'var(--text-faint)' } : undefined}
          >
            {selectedOption ? selectedOption.label : placeholder}
          </span>
          {selectedOption?.badge && (
            <span
              className="text-[10px] font-mono-num font-semibold px-1 py-0 rounded shrink-0"
              style={getBadgeStyle(selectedOption.badgeTone)}
            >
              {selectedOption.badge}
            </span>
          )}
        </span>
        <ChevronDown
          className={`w-3.5 h-3.5 shrink-0 ml-1.5 transition-transform duration-150 ${
            open ? 'rotate-180' : ''
          }`}
          style={{ color: 'var(--text-muted)' }}
        />
      </button>
      {menuPortal}
    </>
  );
}
