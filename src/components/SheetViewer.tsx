"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Download,
  ExternalLink,
  LayoutGrid,
  Loader2,
  RefreshCw,
  Search,
  Table2,
  X,
} from "lucide-react";
import AppHeader from "@/components/AppHeader";
import type {
  SheetCell,
  SheetColumn,
  SheetSectionItem,
  SheetSummaryItem,
} from "@/app/api/sheets/route";

interface SheetsApiResponse {
  configured?: boolean;
  sheetUrl?: string;
  sections?: SheetSectionItem[];
  activeSectionId?: string;
  activeSection?: SheetSectionItem;
  summary?: SheetSummaryItem[];
  columns?: SheetColumn[];
  rows?: SheetCell[][];
  fetchedAt?: string;
  error?: string;
}

type SortDirection = "asc" | "desc";

interface SortState {
  colIndex: number;
  direction: SortDirection;
}

function escapeCsvField(value: string): string {
  if (/[",\n\r]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

export default function SheetViewer() {
  const [sections, setSections] = useState<SheetSectionItem[]>([]);
  const [activeSectionId, setActiveSectionId] = useState<string>("");
  const [activeSection, setActiveSection] = useState<SheetSectionItem | null>(
    null
  );
  const [summary, setSummary] = useState<SheetSummaryItem[]>([]);
  const [columns, setColumns] = useState<SheetColumn[]>([]);
  const [rows, setRows] = useState<SheetCell[][]>([]);
  const [sheetUrl, setSheetUrl] = useState<string>("");
  const [fetchedAt, setFetchedAt] = useState<string>("");

  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState<string>("");
  const [selectedCategory, setSelectedCategory] = useState<string>("all");
  const [hideZeroStock, setHideZeroStock] = useState<boolean>(false);
  const [sort, setSort] = useState<SortState | null>(null);
  const [mobileViewMode, setMobileViewMode] = useState<"cards" | "table">(
    "cards"
  );

  const applySheetResponse = useCallback(
    (resOk: boolean, status: number, data: SheetsApiResponse) => {
      if (!resOk || data.error) {
        setError(data.error || `Gagal memuat data (HTTP ${status}).`);
        return;
      }

      setSections(data.sections ?? []);
      setActiveSectionId(data.activeSectionId ?? "");
      setActiveSection(data.activeSection ?? null);
      setSummary(data.summary ?? []);
      setColumns(data.columns ?? []);
      setRows(data.rows ?? []);
      setSheetUrl(data.sheetUrl ?? "");
      setFetchedAt(data.fetchedAt ?? "");
    },
    []
  );

  const fetchSection = useCallback(
    async (sectionId?: string, refresh = false) => {
      setIsLoading(true);
      setError(null);

      try {
        const params = new URLSearchParams();
        if (sectionId) params.set("section", sectionId);
        if (refresh) params.set("refresh", "1");

        const query = params.toString();
        const res = await fetch(`/api/sheets${query ? `?${query}` : ""}`);
        const data = (await res.json()) as SheetsApiResponse;
        applySheetResponse(res.ok, res.status, data);
      } catch {
        setError(
          "Terjadi kesalahan jaringan saat mengambil data Google Sheets."
        );
      } finally {
        setIsLoading(false);
      }
    },
    [applySheetResponse]
  );

  useEffect(() => {
    let cancelled = false;

    fetch("/api/sheets")
      .then(async (res) => {
        const data = (await res.json()) as SheetsApiResponse;
        if (!cancelled) {
          applySheetResponse(res.ok, res.status, data);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setError(
            "Terjadi kesalahan jaringan saat mengambil data Google Sheets."
          );
        }
      })
      .finally(() => {
        if (!cancelled) {
          setIsLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [applySheetResponse]);

  const handleSelectSection = (sectionId: string) => {
    setSearchQuery("");
    setSelectedCategory("all");
    setHideZeroStock(false);
    setSort(null);
    void fetchSection(sectionId);
  };

  const categoryColIdx = useMemo(
    () =>
      columns.findIndex((c) => c.label.trim().toLowerCase() === "kategori"),
    [columns]
  );

  const stockColIdx = useMemo(
    () =>
      columns.findIndex((c) =>
        /^(stok\s*sekarang|total\s*bungkusan|supply\s*masuk)$/i.test(
          c.label.trim()
        )
      ),
    [columns]
  );

  const statusColIdx = useMemo(
    () =>
      columns.findIndex((c) =>
        /^(status|keterangan)$/i.test(c.label.trim())
      ),
    [columns]
  );

  const rankColIdx = useMemo(
    () =>
      columns.findIndex((c) => c.label.trim().toLowerCase() === "peringkat"),
    [columns]
  );

  const enrichedRows = useMemo(() => {
    if (categoryColIdx === -1) {
      return rows.map((cells, idx) => ({
        id: idx,
        cells,
        resolvedCategory: "",
      }));
    }

    let currentCategory = "";
    return rows.map((cells, idx) => {
      const rawCat = cells[categoryColIdx]?.formatted.trim() ?? "";
      if (rawCat) {
        currentCategory = rawCat;
      }
      const nextColVal = cells[categoryColIdx + 1]?.formatted.trim() ?? "";
      const resolvedCategory =
        rawCat || (nextColVal ? currentCategory : "");

      return {
        id: idx,
        cells,
        resolvedCategory,
      };
    });
  }, [categoryColIdx, rows]);

  const categories = useMemo(() => {
    if (categoryColIdx === -1) return [];
    const unique = new Set<string>();
    for (const row of enrichedRows) {
      if (row.resolvedCategory) unique.add(row.resolvedCategory);
    }
    return Array.from(unique);
  }, [categoryColIdx, enrichedRows]);

  const filteredAndSortedRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    const filtered = enrichedRows.filter((row) => {
      if (
        selectedCategory !== "all" &&
        row.resolvedCategory !== selectedCategory
      ) {
        return false;
      }

      if (hideZeroStock && stockColIdx !== -1) {
        const stockCell = row.cells[stockColIdx];
        const num =
          typeof stockCell?.value === "number" ? stockCell.value : Number.NaN;
        if (Number.isNaN(num) || num <= 0) {
          return false;
        }
      }

      if (q) {
        const matchesCell = row.cells.some((cell) =>
          cell.formatted.toLowerCase().includes(q)
        );
        const matchesCat = row.resolvedCategory.toLowerCase().includes(q);
        if (!matchesCell && !matchesCat) return false;
      }

      return true;
    });

    if (!sort) return filtered;

    const { colIndex, direction } = sort;
    const factor = direction === "asc" ? 1 : -1;

    return [...filtered].sort((a, b) => {
      const cellA = a.cells[colIndex];
      const cellB = b.cells[colIndex];

      const valA =
        colIndex === categoryColIdx
          ? a.resolvedCategory || (cellA?.formatted ?? "")
          : cellA?.value;
      const valB =
        colIndex === categoryColIdx
          ? b.resolvedCategory || (cellB?.formatted ?? "")
          : cellB?.value;

      if (typeof valA === "number" && typeof valB === "number") {
        return (valA - valB) * factor;
      }

      const strA = (cellA?.formatted ?? String(valA ?? "")).toLowerCase();
      const strB = (cellB?.formatted ?? String(valB ?? "")).toLowerCase();
      return strA.localeCompare(strB, "id") * factor;
    });
  }, [
    categoryColIdx,
    enrichedRows,
    hideZeroStock,
    searchQuery,
    selectedCategory,
    sort,
    stockColIdx,
  ]);

  const handleSort = (colIndex: number) => {
    setSort((prev) => {
      if (!prev || prev.colIndex !== colIndex) {
        return { colIndex, direction: "asc" };
      }
      if (prev.direction === "asc") {
        return { colIndex, direction: "desc" };
      }
      return null;
    });
  };

  const handleExportCsv = () => {
    if (columns.length === 0) return;

    const headerLine = columns
      .map((c) => escapeCsvField(c.label))
      .join(",");
    const dataLines = filteredAndSortedRows.map((row) =>
      row.cells
        .map((cell, idx) =>
          escapeCsvField(
            idx === categoryColIdx && !cell.formatted && row.resolvedCategory
              ? row.resolvedCategory
              : cell.formatted
          )
        )
        .join(",")
    );

    const csv = [headerLine, ...dataLines].join("\r\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const safeName = (activeSectionId || "spreadsheet").toLowerCase();

    const link = document.createElement("a");
    link.href = url;
    link.download = `rockfeller-${safeName}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const formattedTime = fetchedAt
    ? new Date(fetchedAt).toLocaleTimeString("id-ID", {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      })
    : "";

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <AppHeader
        activeTab="gudang"
        maxWidthClass="max-w-7xl"
        subtitle={
          activeSection
            ? `${activeSection.title} — ${activeSection.subtitle}`
            : "Data gudang Rockfeller per judul"
        }
      />

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-8">
        {error && (
          <div className="mb-5 flex items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
            <span>{error}</span>
            <button
              type="button"
              onClick={() => setError(null)}
              className="rounded p-1 hover:bg-red-100 dark:hover:bg-red-900/50"
              aria-label="Tutup error"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* Judul Selector + Filters */}
        <section className="mb-4 flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          {sections.length > 0 && (
            <div className="border-b border-slate-200/80 pb-3 dark:border-slate-800">
              <span className="mb-2 block text-[11px] font-semibold tracking-wide text-slate-400 uppercase">
                Pilih Judul Data
              </span>
              <div className="flex flex-nowrap items-center gap-1.5 overflow-x-auto pb-1 sm:flex-wrap sm:overflow-visible sm:pb-0">
                {sections.map((sec) => {
                  const isActive = sec.id === activeSectionId;
                  return (
                    <button
                      key={sec.id}
                      type="button"
                      disabled={isLoading}
                      onClick={() => handleSelectSection(sec.id)}
                      className={`shrink-0 rounded-lg px-3 py-2 text-xs font-semibold transition sm:py-1.5 ${
                        isActive
                          ? "bg-indigo-600 text-white shadow-xs"
                          : "border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                      }`}
                    >
                      {sec.title}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {summary.length > 0 && (
            <div className="grid grid-cols-2 gap-2 border-b border-slate-200/80 pb-3 lg:grid-cols-5 dark:border-slate-800">
              {summary.map((item) => (
                <div
                  key={item.label}
                  className="rounded-xl border border-slate-200/80 bg-slate-50/70 px-3 py-2 dark:border-slate-800 dark:bg-slate-950/60"
                >
                  <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    {item.label}
                  </div>
                  <div className="mt-0.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {item.value}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Filters & Actions */}
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-1 flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:gap-2.5">
              <div className="relative w-full sm:min-w-[220px] sm:flex-1 sm:max-w-xs">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari di tabel ini..."
                  className="min-h-[40px] w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pr-8 pl-8 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none sm:min-h-0 sm:text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery("")}
                    aria-label="Hapus pencarian"
                    className="absolute top-1/2 right-2.5 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              {categories.length > 0 && (
                <select
                  value={selectedCategory}
                  onChange={(e) => setSelectedCategory(e.target.value)}
                  className="min-h-[40px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-medium text-slate-800 focus:border-indigo-500 focus:outline-none sm:min-h-0 sm:w-auto sm:text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                >
                  <option value="all">
                    Semua Kategori ({categories.length})
                  </option>
                  {categories.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              )}

              {stockColIdx !== -1 && (
                <label className="flex min-h-[38px] cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 sm:min-h-0 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200">
                  <input
                    type="checkbox"
                    checked={hideZeroStock}
                    onChange={(e) => setHideZeroStock(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 sm:h-3.5 sm:w-3.5"
                  />
                  Hanya &gt; 0
                </label>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-0.5 text-xs font-medium md:hidden dark:border-slate-700 dark:bg-slate-800">
                <button
                  type="button"
                  onClick={() => setMobileViewMode("cards")}
                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 transition ${
                    mobileViewMode === "cards"
                      ? "bg-white text-indigo-600 shadow-xs dark:bg-slate-900 dark:text-indigo-400"
                      : "text-slate-600 dark:text-slate-300"
                  }`}
                >
                  <LayoutGrid className="h-3.5 w-3.5" />
                  Kartu
                </button>
                <button
                  type="button"
                  onClick={() => setMobileViewMode("table")}
                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 transition ${
                    mobileViewMode === "table"
                      ? "bg-white text-indigo-600 shadow-xs dark:bg-slate-900 dark:text-indigo-400"
                      : "text-slate-600 dark:text-slate-300"
                  }`}
                >
                  <Table2 className="h-3.5 w-3.5" />
                  Tabel
                </button>
              </div>

              <button
                type="button"
                disabled={isLoading}
                onClick={() => void fetchSection(activeSectionId, true)}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition hover:bg-slate-100 disabled:opacity-50 sm:min-h-0 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${isLoading ? "animate-spin" : ""}`}
                />
                Refresh
              </button>

              <button
                type="button"
                disabled={columns.length === 0 || isLoading}
                onClick={handleExportCsv}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition hover:bg-slate-100 disabled:opacity-50 sm:min-h-0 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                <Download className="h-3.5 w-3.5" />
                CSV
              </button>

              {sheetUrl && (
                <a
                  href={sheetUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-semibold text-white transition hover:bg-emerald-700 sm:min-h-0"
                >
                  Buka Sheets
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span>
              Menampilkan{" "}
              <strong className="text-slate-800 dark:text-slate-200">
                {filteredAndSortedRows.length}
              </strong>{" "}
              dari {rows.length} baris
            </span>
            {formattedTime && <span>Terakhir sinkron: {formattedTime}</span>}
          </div>
        </section>

        {/* Data Table */}
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
          {isLoading && rows.length === 0 ? (
            <div className="flex min-h-[320px] flex-col items-center justify-center gap-2 p-8 text-sm text-slate-500">
              <Loader2 className="h-6 w-6 animate-spin text-indigo-600" />
              <span>Memuat data gudang...</span>
            </div>
          ) : columns.length === 0 ? (
            <div className="flex min-h-[260px] flex-col items-center justify-center p-8 text-sm text-slate-500">
              Tidak ada data yang bisa ditampilkan.
            </div>
          ) : (
            <>
              {/* Mobile Card View */}
              <div
                className={
                  mobileViewMode === "cards"
                    ? "divide-y divide-slate-100 md:hidden dark:divide-slate-800"
                    : "hidden"
                }
              >
                {filteredAndSortedRows.length === 0 ? (
                  <div className="px-4 py-12 text-center text-sm text-slate-500">
                    Tidak ada baris yang cocok dengan filter pencarian.
                  </div>
                ) : (
                  filteredAndSortedRows.map((row, displayIdx) => {
                    const primaryIdx =
                      categoryColIdx === 0 && columns.length > 1 ? 1 : 0;
                    const primaryLabel =
                      row.cells[primaryIdx]?.formatted ||
                      `Baris #${displayIdx + 1}`;

                    return (
                      <div key={row.id} className="space-y-2.5 p-4">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              {rankColIdx !== -1 &&
                                row.cells[rankColIdx]?.formatted && (
                                  <span className="rounded-md bg-amber-100 px-1.5 py-0.5 font-mono text-[11px] font-bold text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                                    #{row.cells[rankColIdx].formatted}
                                  </span>
                                )}
                              <span className="text-sm font-bold text-slate-900 dark:text-white">
                                {primaryLabel}
                              </span>
                            </div>
                            {row.resolvedCategory && (
                              <span className="mt-1 inline-block rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                                {row.resolvedCategory}
                              </span>
                            )}
                          </div>

                          {stockColIdx !== -1 &&
                            row.cells[stockColIdx]?.formatted && (
                              <span
                                className={`shrink-0 rounded-lg px-2.5 py-1 font-mono text-xs font-bold ${
                                  typeof row.cells[stockColIdx]?.value ===
                                    "number" &&
                                  Number(row.cells[stockColIdx].value) > 0
                                    ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300"
                                    : "bg-slate-100 text-slate-500 dark:bg-slate-800"
                                }`}
                              >
                                {columns[stockColIdx]?.label}:{" "}
                                {row.cells[stockColIdx].formatted}
                              </span>
                            )}
                        </div>

                        <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-50 p-2.5 text-xs dark:bg-slate-950/60">
                          {columns.map((col, colIdx) => {
                            if (
                              colIdx === primaryIdx ||
                              colIdx === categoryColIdx ||
                              colIdx === stockColIdx ||
                              colIdx === rankColIdx
                            ) {
                              return null;
                            }
                            const val = row.cells[colIdx]?.formatted;
                            if (!val) return null;

                            return (
                              <div key={col.id} className="min-w-0">
                                <div className="truncate text-[10px] font-medium text-slate-500 dark:text-slate-400">
                                  {col.label}
                                </div>
                                <div className="truncate font-mono text-xs font-semibold text-slate-800 dark:text-slate-100">
                                  {val}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              {/* Desktop (and Mobile Table Toggle) View */}
              <div
                className={`max-h-[70vh] overflow-auto ${
                  mobileViewMode === "cards" ? "hidden md:block" : "block"
                }`}
              >
                <table className="w-full border-collapse text-left text-xs">
                <thead className="sticky top-0 z-10 border-b border-slate-200 bg-slate-100/95 backdrop-blur-xs dark:border-slate-800 dark:bg-slate-800/95">
                  <tr>
                    <th className="w-10 px-3 py-3 text-center font-semibold text-slate-500 dark:text-slate-400">
                      #
                    </th>
                    {columns.map((col, idx) => {
                      const isNumeric = col.type === "number";
                      const isSorted = sort?.colIndex === idx;

                      return (
                        <th
                          key={`${col.id}-${idx}`}
                          className={`whitespace-nowrap px-3 py-3 font-semibold text-slate-700 dark:text-slate-200 ${
                            isNumeric ? "text-right" : "text-left"
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => handleSort(idx)}
                            className={`inline-flex items-center gap-1 hover:text-indigo-600 dark:hover:text-indigo-400 ${
                              isNumeric ? "flex-row-reverse" : ""
                            }`}
                          >
                            <span>{col.label}</span>
                            {isSorted ? (
                              sort.direction === "asc" ? (
                                <ArrowUp className="h-3 w-3 text-indigo-600" />
                              ) : (
                                <ArrowDown className="h-3 w-3 text-indigo-600" />
                              )
                            ) : (
                              <ArrowUpDown className="h-3 w-3 opacity-35" />
                            )}
                          </button>
                        </th>
                      );
                    })}
                  </tr>
                </thead>

                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {filteredAndSortedRows.length === 0 ? (
                    <tr>
                      <td
                        colSpan={columns.length + 1}
                        className="px-4 py-12 text-center text-sm text-slate-500"
                      >
                        Tidak ada baris yang cocok dengan filter pencarian.
                      </td>
                    </tr>
                  ) : (
                    filteredAndSortedRows.map((row, displayIdx) => (
                      <tr
                        key={row.id}
                        className="transition hover:bg-indigo-50/40 dark:hover:bg-indigo-950/20"
                      >
                        <td className="px-3 py-2.5 text-center font-mono text-[11px] text-slate-400">
                          {displayIdx + 1}
                        </td>
                        {row.cells.map((cell, colIdx) => {
                          const col = columns[colIdx];
                          const isNumeric = col?.type === "number";
                          const isCatCol = colIdx === categoryColIdx;
                          const isStockCol = colIdx === stockColIdx;
                          const isStatusCol = colIdx === statusColIdx;
                          const isRankCol = colIdx === rankColIdx;

                          if (isCatCol) {
                            const catLabel =
                              cell.formatted || row.resolvedCategory;
                            return (
                              <td
                                key={colIdx}
                                className="whitespace-nowrap px-3 py-2.5"
                              >
                                {catLabel ? (
                                  <span className="inline-block rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                                    {catLabel}
                                  </span>
                                ) : (
                                  <span className="text-slate-300 dark:text-slate-700">
                                    —
                                  </span>
                                )}
                              </td>
                            );
                          }

                          if (isStockCol) {
                            const num =
                              typeof cell.value === "number" ? cell.value : 0;
                            return (
                              <td
                                key={colIdx}
                                className="whitespace-nowrap px-3 py-2.5 text-right font-mono font-semibold"
                              >
                                <span
                                  className={`inline-block rounded-md px-2 py-0.5 ${
                                    num > 0
                                      ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300"
                                      : "text-slate-400"
                                  }`}
                                >
                                  {cell.formatted || "0"}
                                </span>
                              </td>
                            );
                          }

                          if (isRankCol && cell.formatted) {
                            const rankNum =
                              typeof cell.value === "number" ? cell.value : 99;
                            return (
                              <td
                                key={colIdx}
                                className="whitespace-nowrap px-3 py-2.5 text-right font-mono font-semibold"
                              >
                                <span
                                  className={`inline-block rounded-md px-2 py-0.5 text-[11px] ${
                                    rankNum === 1
                                      ? "bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300"
                                      : rankNum <= 3
                                        ? "bg-indigo-50 text-indigo-700 dark:bg-indigo-950/50 dark:text-indigo-300"
                                        : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                                  }`}
                                >
                                  #{cell.formatted}
                                </span>
                              </td>
                            );
                          }

                          if (isStatusCol && cell.formatted) {
                            const isGood =
                              /tercapai|cukup|aman|lunas|selesai|reward/i.test(
                                cell.formatted
                              );
                            return (
                              <td
                                key={colIdx}
                                className="whitespace-nowrap px-3 py-2.5"
                              >
                                <span
                                  className={`inline-block rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                                    isGood
                                      ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300"
                                      : "bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300"
                                  }`}
                                >
                                  {cell.formatted}
                                </span>
                              </td>
                            );
                          }

                          return (
                            <td
                              key={colIdx}
                              className={`whitespace-nowrap px-3 py-2.5 ${
                                isNumeric
                                  ? "text-right font-mono text-slate-700 dark:text-slate-200"
                                  : "font-medium text-slate-800 dark:text-slate-100"
                              }`}
                            >
                              {cell.formatted || (
                                <span className="text-slate-300 dark:text-slate-700">
                                  —
                                </span>
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
              </div>
            </>
          )}
        </section>
      </main>
    </div>
  );
}
