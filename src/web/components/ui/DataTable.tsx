/**
 * Reusable Editorial DataTable Component (Paper Light & Pine Dark).
 * Supports search, pill/select filter groups, 3-state numeric-aware column sorting,
 * pagination with EditorialSelect page-size control, CSV export, and collapsible cards.
 * @author zallfm <16577717+zallfm@users.noreply.github.com>
 */

import { type ReactNode, useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Download,
  RotateCcw,
  Search,
  X,
} from 'lucide-react';
import { downloadTextFile } from '../../utils/format.js';
import { EditorialSelect, type SelectOption } from './EditorialSelect.js';

export interface DataTableColumn<T> {
  id: string;
  header: ReactNode;
  align?: 'left' | 'center' | 'right' | undefined;
  sortable?: boolean | undefined;
  sortValue?: ((row: T) => string | number | null | undefined) | undefined;
  searchValue?: ((row: T) => string) | undefined;
  render: (row: T, index: number) => ReactNode;
  headerClassName?: string | undefined;
  cellClassName?: string | undefined;
}

export interface DataTableFilterGroup<T> {
  id: string;
  label: string;
  options: readonly { value: string; label: string }[];
  predicate: (row: T, selectedValue: string) => boolean;
  defaultValue?: string | undefined;
  kind?: 'pills' | 'select' | undefined;
}

export interface DataTableProps<T> {
  rows: readonly T[];
  columns: readonly DataTableColumn<T>[];
  getRowId: (row: T) => string;
  title?: string | undefined;
  subtitle?: string | undefined;
  headerRight?: ReactNode | undefined;
  searchable?: boolean | undefined;
  searchPlaceholder?: string | undefined;
  filterGroups?: readonly DataTableFilterGroup<T>[] | undefined;
  defaultSortCol?: string | undefined;
  defaultSortDir?: 'asc' | 'desc' | undefined;
  pageSizeOptions?: readonly (number | 'all')[] | undefined;
  defaultPageSize?: number | 'all' | undefined;
  compact?: boolean | undefined;
  emptyMessage?: string | undefined;
  exportCsvFilename?: string | undefined;
  collapsible?: boolean | undefined;
  defaultExpanded?: boolean | undefined;
}

type SortDir = 'asc' | 'desc';

interface SortState {
  colId: string;
  dir: SortDir;
}

const DEFAULT_PAGE_SIZE_OPTIONS: readonly (number | 'all')[] = [10, 25, 50, 'all'];

function getAlignClass(align: 'left' | 'center' | 'right' | undefined): string {
  switch (align) {
    case 'right':
      return 'text-right';
    case 'center':
      return 'text-center';
    default:
      return 'text-left';
  }
}

function getFlexAlignClass(align: 'left' | 'center' | 'right' | undefined): string {
  switch (align) {
    case 'right':
      return 'justify-end';
    case 'center':
      return 'justify-center';
    default:
      return 'justify-start';
  }
}

function isMissingSortValue(value: string | number | null | undefined): boolean {
  if (value === null || value === undefined) return true;
  if (typeof value === 'number' && !Number.isFinite(value)) return true;
  return false;
}

function compareSortValues(
  a: string | number | null | undefined,
  b: string | number | null | undefined,
  dir: SortDir,
): number {
  const aMissing = isMissingSortValue(a);
  const bMissing = isMissingSortValue(b);
  if (aMissing && bMissing) return 0;
  if (aMissing) return 1;
  if (bMissing) return -1;

  const mult = dir === 'asc' ? 1 : -1;
  if (typeof a === 'number' && typeof b === 'number') {
    if (a === b) return 0;
    return (a - b) * mult;
  }

  return String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: 'base' }) * mult;
}

function escapeCsvCell(raw: string): string {
  if (/[",\r\n]/.test(raw)) {
    return `"${raw.replace(/"/g, '""')}"`;
  }
  return raw;
}

function getColumnHeaderText<T>(col: DataTableColumn<T>): string {
  if (typeof col.header === 'string' || typeof col.header === 'number') {
    return String(col.header);
  }
  return col.id;
}

function getColumnCsvValue<T>(col: DataTableColumn<T>, row: T, index: number): string {
  if (col.sortValue) {
    const sv = col.sortValue(row);
    if (sv !== null && sv !== undefined) {
      return String(sv);
    }
  }
  if (col.searchValue) {
    return col.searchValue(row);
  }
  const rendered = col.render(row, index);
  if (typeof rendered === 'string' || typeof rendered === 'number') {
    return String(rendered);
  }
  return '';
}

function buildDefaultFilterMap<T>(
  filterGroups: readonly DataTableFilterGroup<T>[] | undefined,
): Record<string, string> {
  const map: Record<string, string> = {};
  if (!filterGroups) return map;
  for (const group of filterGroups) {
    map[group.id] = group.defaultValue ?? group.options[0]?.value ?? '';
  }
  return map;
}

export function DataTable<T>({
  rows,
  columns,
  getRowId,
  title,
  subtitle,
  headerRight,
  searchable = false,
  searchPlaceholder = 'Search rows...',
  filterGroups,
  defaultSortCol,
  defaultSortDir = 'asc',
  pageSizeOptions = DEFAULT_PAGE_SIZE_OPTIONS,
  defaultPageSize,
  compact = false,
  emptyMessage,
  exportCsvFilename,
  collapsible = false,
  defaultExpanded = true,
}: DataTableProps<T>) {
  const [expanded, setExpanded] = useState(defaultExpanded);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterValues, setFilterValues] = useState<Record<string, string>>(() =>
    buildDefaultFilterMap(filterGroups),
  );
  const [sortState, setSortState] = useState<SortState | null>(() =>
    defaultSortCol ? { colId: defaultSortCol, dir: defaultSortDir } : null,
  );

  const resolvedPageSizeOptions = useMemo(() => {
    const base = pageSizeOptions.length > 0 ? pageSizeOptions : DEFAULT_PAGE_SIZE_OPTIONS;
    if (defaultPageSize !== undefined && !base.includes(defaultPageSize)) {
      return [defaultPageSize, ...base];
    }
    return base;
  }, [defaultPageSize, pageSizeOptions]);

  const [pageSize, setPageSize] = useState<number | 'all'>(
    () => defaultPageSize ?? resolvedPageSizeOptions[0] ?? 10,
  );
  const [page, setPage] = useState(1);

  const getActiveFilterValue = (group: DataTableFilterGroup<T>): string => {
    return filterValues[group.id] ?? group.defaultValue ?? group.options[0]?.value ?? '';
  };

  const filteredRows = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    const searchCols = columns.filter((col) => typeof col.searchValue === 'function');
    const fallbackSortCols =
      searchCols.length === 0 ? columns.filter((col) => typeof col.sortValue === 'function') : [];

    return rows.filter((row) => {
      if (filterGroups && filterGroups.length > 0) {
        for (const group of filterGroups) {
          const selected = filterValues[group.id] ?? group.defaultValue ?? group.options[0]?.value ?? '';
          if (!group.predicate(row, selected)) {
            return false;
          }
        }
      }

      if (searchable && query.length > 0) {
        if (searchCols.length > 0) {
          return searchCols.some((col) => (col.searchValue?.(row) ?? '').toLowerCase().includes(query));
        }
        if (fallbackSortCols.length > 0) {
          return fallbackSortCols.some((col) => {
            const val = col.sortValue?.(row);
            return val !== null && val !== undefined && String(val).toLowerCase().includes(query);
          });
        }
        return Object.values(row as Record<string, unknown>).some((val) =>
          val !== null && val !== undefined ? String(val).toLowerCase().includes(query) : false,
        );
      }

      return true;
    });
  }, [columns, filterGroups, filterValues, rows, searchQuery, searchable]);

  const sortedRows = useMemo(() => {
    if (!sortState) return filteredRows;
    const sortCol = columns.find((col) => col.id === sortState.colId);
    if (!sortCol) return filteredRows;

    const getSortVal =
      sortCol.sortValue ??
      (sortCol.searchValue ? (row: T) => sortCol.searchValue?.(row) : undefined);
    if (!getSortVal) return filteredRows;

    return [...filteredRows].sort((a, b) =>
      compareSortValues(getSortVal(a), getSortVal(b), sortState.dir),
    );
  }, [columns, filteredRows, sortState]);

  const totalPages = useMemo(() => {
    if (pageSize === 'all') return 1;
    return Math.max(1, Math.ceil(sortedRows.length / pageSize));
  }, [pageSize, sortedRows.length]);

  const safePage = Math.min(Math.max(1, page), totalPages);

  useEffect(() => {
    if (page !== safePage) {
      setPage(safePage);
    }
  }, [page, safePage]);

  const { pagedRows, startIndex, endIndex } = useMemo(() => {
    if (pageSize === 'all') {
      return {
        pagedRows: sortedRows,
        startIndex: 0,
        endIndex: sortedRows.length,
      };
    }
    const start = (safePage - 1) * pageSize;
    const end = Math.min(start + pageSize, sortedRows.length);
    return {
      pagedRows: sortedRows.slice(start, end),
      startIndex: start,
      endIndex: end,
    };
  }, [pageSize, safePage, sortedRows]);

  const hasActiveFilters = useMemo(() => {
    if (searchQuery.trim().length > 0) return true;
    if (!filterGroups) return false;
    return filterGroups.some((group) => {
      const current = filterValues[group.id] ?? group.defaultValue ?? group.options[0]?.value ?? '';
      const resetTarget = group.defaultValue ?? group.options[0]?.value ?? '';
      return current !== resetTarget;
    });
  }, [filterGroups, filterValues, searchQuery]);

  const isFilteredOut = rows.length > 0 && sortedRows.length === 0;
  const canResetFilters = isFilteredOut && (hasActiveFilters || searchable || Boolean(filterGroups?.length));

  const handleSearchChange = (nextQuery: string) => {
    setSearchQuery(nextQuery);
    setPage(1);
  };

  const handleFilterChange = (groupId: string, nextValue: string) => {
    setFilterValues((prev) => ({ ...prev, [groupId]: nextValue }));
    setPage(1);
  };

  const handleResetFilters = () => {
    setSearchQuery('');
    if (filterGroups) {
      const resetMap: Record<string, string> = {};
      for (const group of filterGroups) {
        const current = getActiveFilterValue(group);
        const def = group.defaultValue ?? group.options[0]?.value ?? '';
        // If current is already equal to defaultValue yet rows were filtered out, fall back to first option.
        resetMap[group.id] = current === def && group.options[0] ? group.options[0].value : def;
      }
      setFilterValues(resetMap);
    } else {
      setFilterValues({});
    }
    setPage(1);
  };

  const handleToggleSort = (colId: string) => {
    setSortState((prev) => {
      if (!prev || prev.colId !== colId) {
        return { colId, dir: 'asc' };
      }
      if (prev.dir === 'asc') {
        return { colId, dir: 'desc' };
      }
      return null;
    });
  };

  const handleExportCsv = () => {
    if (!exportCsvFilename) return;
    const headerRow = columns.map((col) => escapeCsvCell(getColumnHeaderText(col))).join(',');
    const bodyRows = sortedRows.map((row, idx) =>
      columns.map((col) => escapeCsvCell(getColumnCsvValue(col, row, idx))).join(','),
    );
    const csv = [headerRow, ...bodyRows].join('\n');
    const filename = exportCsvFilename.toLowerCase().endsWith('.csv')
      ? exportCsvFilename
      : `${exportCsvFilename}.csv`;
    downloadTextFile(filename, csv, 'text/csv');
  };

  const pageSizeSelectOptions: SelectOption<number | 'all'>[] = useMemo(
    () =>
      resolvedPageSizeOptions.map((opt) => ({
        value: opt,
        label: opt === 'all' ? 'All' : String(opt),
      })),
    [resolvedPageSizeOptions],
  );

  const hasHeader = Boolean(title || subtitle || headerRight || collapsible);
  const hasToolbar = Boolean(
    searchable || (filterGroups && filterGroups.length > 0) || exportCsvFilename,
  );

  const showingLabel =
    sortedRows.length === 0
      ? 'Showing 0 of 0 rows'
      : `Showing ${startIndex + 1}–${endIndex} of ${sortedRows.length} rows`;
  const filteredSuffix =
    sortedRows.length !== rows.length ? ` (filtered from ${rows.length})` : '';

  return (
    <div className="editorial-card overflow-hidden">
      {hasHeader && (
        <div
          className={`flex flex-wrap items-center justify-between gap-3 ${
            compact ? 'px-3.5 py-2.5' : 'px-4 py-3'
          } ${expanded ? 'border-b' : ''}`}
          style={{ borderColor: 'var(--border)' }}
        >
          <div className="flex items-center gap-2 min-w-0">
            {collapsible && (
              <button
                type="button"
                onClick={() => setExpanded((prev) => !prev)}
                aria-expanded={expanded}
                aria-label={expanded ? `Collapse ${title ?? 'table'}` : `Expand ${title ?? 'table'}`}
                className="editorial-btn h-7 w-7 p-0 shrink-0"
              >
                {expanded ? (
                  <ChevronDown className="w-3.5 h-3.5" />
                ) : (
                  <ChevronRight className="w-3.5 h-3.5" />
                )}
              </button>
            )}
            <div className="min-w-0">
              {title && (
                <h3
                  className="text-sm font-semibold truncate"
                  style={{ color: 'var(--text-primary)' }}
                >
                  {title}
                </h3>
              )}
              {subtitle && (
                <p className="text-xs truncate mt-0.5" style={{ color: 'var(--text-muted)' }}>
                  {subtitle}
                </p>
              )}
            </div>
          </div>

          {headerRight && <div className="flex items-center gap-2 shrink-0">{headerRight}</div>}
        </div>
      )}

      {expanded && (
        <>
          {hasToolbar && (
            <div className="editorial-datatable-toolbar">
              <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-0">
                {searchable && (
                  <div className="relative flex items-center min-w-[200px] max-w-xs flex-1 sm:flex-initial">
                    <Search
                      className="w-3.5 h-3.5 absolute left-2.5 pointer-events-none"
                      style={{ color: 'var(--text-faint)' }}
                    />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => handleSearchChange(e.target.value)}
                      placeholder={searchPlaceholder}
                      aria-label={searchPlaceholder}
                      className="editorial-input h-7 w-full pl-8 pr-7 text-xs"
                    />
                    {searchQuery.length > 0 && (
                      <button
                        type="button"
                        onClick={() => handleSearchChange('')}
                        aria-label="Clear search"
                        className="absolute right-1.5 p-0.5 rounded hover:bg-[var(--bg-subtle)] cursor-pointer"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                )}

                {filterGroups?.map((group) => {
                  const selected = getActiveFilterValue(group);
                  if (group.kind === 'select') {
                    const selectOpts: SelectOption<string>[] = group.options.map((opt) => ({
                      value: opt.value,
                      label: opt.label,
                    }));
                    return (
                      <div key={group.id} className="flex items-center gap-1.5">
                        {group.label && (
                          <span
                            className="text-[11px] font-medium whitespace-nowrap"
                            style={{ color: 'var(--text-muted)' }}
                          >
                            {group.label}
                          </span>
                        )}
                        <EditorialSelect<string>
                          ariaLabel={group.label || group.id}
                          value={selected}
                          options={selectOpts}
                          onChange={(val) => handleFilterChange(group.id, val)}
                          size="sm"
                          menuWidth="auto"
                        />
                      </div>
                    );
                  }

                  return (
                    <div
                      key={group.id}
                      className="flex flex-wrap items-center gap-1"
                      role="group"
                      aria-label={group.label || group.id}
                    >
                      {group.label && (
                        <span
                          className="text-[11px] font-medium mr-0.5 whitespace-nowrap"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          {group.label}:
                        </span>
                      )}
                      {group.options.map((opt) => {
                        const isActive = selected === opt.value;
                        return (
                          <button
                            key={opt.value}
                            type="button"
                            aria-pressed={isActive}
                            onClick={() => handleFilterChange(group.id, opt.value)}
                            className={`editorial-datatable-pill ${
                              isActive ? 'editorial-datatable-pill-active' : ''
                            }`}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                  );
                })}
              </div>

              {exportCsvFilename && (
                <button
                  type="button"
                  onClick={handleExportCsv}
                  disabled={sortedRows.length === 0}
                  className="editorial-btn h-7 px-2.5 text-xs shrink-0"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Export CSV</span>
                </button>
              )}
            </div>
          )}

          <div className="overflow-x-auto">
            <table className={`editorial-table ${compact ? 'editorial-table-compact' : ''}`}>
              <thead>
                <tr>
                  {columns.map((col) => {
                    const isSortable = col.sortable ?? Boolean(col.sortValue);
                    const isSorted = sortState?.colId === col.id;
                    const alignClass = getAlignClass(col.align);
                    const flexAlignClass = getFlexAlignClass(col.align);

                    if (!isSortable) {
                      return (
                        <th key={col.id} className={`${alignClass} ${col.headerClassName ?? ''}`}>
                          {col.header}
                        </th>
                      );
                    }

                    return (
                      <th
                        key={col.id}
                        className={`${alignClass} editorial-th-sortable ${col.headerClassName ?? ''}`}
                        data-sorted={isSorted ? sortState.dir : undefined}
                        aria-sort={
                          isSorted
                            ? sortState.dir === 'asc'
                              ? 'ascending'
                              : 'descending'
                            : 'none'
                        }
                      >
                        <button
                          type="button"
                          onClick={() => handleToggleSort(col.id)}
                          className={`editorial-th-sort-btn ${flexAlignClass}`}
                        >
                          <span>{col.header}</span>
                          {isSorted && sortState.dir === 'asc' ? (
                            <ArrowUp className="w-3 h-3 shrink-0" />
                          ) : isSorted && sortState.dir === 'desc' ? (
                            <ArrowDown className="w-3 h-3 shrink-0" />
                          ) : (
                            <ArrowUpDown className="w-3 h-3 shrink-0 opacity-45" />
                          )}
                        </button>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {pagedRows.length === 0 ? (
                  <tr>
                    <td colSpan={Math.max(1, columns.length)} className="py-8 text-center">
                      <div className="flex flex-col items-center justify-center gap-2.5">
                        <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                          {emptyMessage ??
                            (isFilteredOut
                              ? 'No rows match the active search or filters.'
                              : 'No rows to display.')}
                        </p>
                        {canResetFilters && (
                          <button
                            type="button"
                            onClick={handleResetFilters}
                            className="editorial-btn h-7 px-2.5 text-xs"
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>Reset Filters</span>
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ) : (
                  pagedRows.map((row, idx) => {
                    const rowIndex = startIndex + idx;
                    return (
                      <tr key={getRowId(row)}>
                        {columns.map((col) => (
                          <td
                            key={col.id}
                            className={`${getAlignClass(col.align)} ${col.cellClassName ?? ''}`}
                          >
                            {col.render(row, rowIndex)}
                          </td>
                        ))}
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {rows.length > 0 && (
            <div className="editorial-datatable-footer">
              <div className="text-xs font-mono-num" style={{ color: 'var(--text-muted)' }}>
                {showingLabel}
                {filteredSuffix && (
                  <span style={{ color: 'var(--text-faint)' }}>{filteredSuffix}</span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <div className="flex items-center gap-1.5">
                  <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
                    Rows
                  </span>
                  <EditorialSelect<number | 'all'>
                    ariaLabel="Rows per page"
                    value={pageSize}
                    options={pageSizeSelectOptions}
                    onChange={(nextSize) => {
                      setPageSize(nextSize);
                      setPage(1);
                    }}
                    size="sm"
                    menuWidth={76}
                    align="right"
                  />
                </div>

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setPage(1)}
                    disabled={safePage <= 1}
                    aria-label="First page"
                    title="First"
                    className="editorial-btn h-7 w-7 p-0"
                  >
                    <ChevronsLeft className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setPage((prev) => Math.max(1, prev - 1))}
                    disabled={safePage <= 1}
                    aria-label="Previous page"
                    title="Prev"
                    className="editorial-btn h-7 w-7 p-0"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                  </button>
                  <span
                    className="px-2 text-xs font-mono-num whitespace-nowrap"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    Page {safePage} / {totalPages}
                  </span>
                  <button
                    type="button"
                    onClick={() => setPage((prev) => Math.min(totalPages, prev + 1))}
                    disabled={safePage >= totalPages}
                    aria-label="Next page"
                    title="Next"
                    className="editorial-btn h-7 w-7 p-0"
                  >
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setPage(totalPages)}
                    disabled={safePage >= totalPages}
                    aria-label="Last page"
                    title="Last"
                    className="editorial-btn h-7 w-7 p-0"
                  >
                    <ChevronsRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
