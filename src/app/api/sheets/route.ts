import { NextResponse } from "next/server";

export interface SheetSectionItem {
  id: string;
  title: string;
  subtitle: string;
  gid: string;
}

export interface SheetColumn {
  id: string;
  label: string;
  type: string;
}

export interface SheetCell {
  value: string | number | boolean | null;
  formatted: string;
}

export interface SheetSummaryItem {
  label: string;
  value: string;
}

interface SectionSpec {
  id: string;
  title: string;
  subtitle: string;
  tabMatch: RegExp;
  startCol: number;
  endCol: number;
  /** Optional title banner that must appear above this sub-table's header */
  afterBanner?: RegExp;
  headerFirstCell: RegExp;
  headerSecondCell?: RegExp;
  /** Stop collecting rows when a row's first cell matches this pattern */
  stopRowPattern?: RegExp;
  /** Stop collecting rows on the first completely empty slice after data started */
  stopOnEmptyAfterData?: boolean;
  /** Require a specific cell index (relative to slice) to be non-empty */
  requireNonEmptyCol?: number;
  extractSummary?: (grid: string[][]) => SheetSummaryItem[];
}

const SECTION_SPECS: SectionSpec[] = [
  {
    id: "kartu-stok",
    title: "Stok Bahan",
    subtitle: "Stok bahan, harga beli/jual, setoran, dan olahan",
    tabMatch: /kartu\s*stok/i,
    startCol: 0,
    endCol: 11,
    headerFirstCell: /^Kategori$/i,
    headerSecondCell: /^Item$/i,
  },
  {
    id: "setoran-komisi",
    title: "Setoran Komisi 2026",
    subtitle: "Catatan seluruh setoran anggota per periode",
    tabMatch: /komisi/i,
    startCol: 0,
    endCol: 10,
    headerFirstCell: /^Tanggal$/i,
    headerSecondCell: /^Bulan$/i,
    extractSummary: (grid) => extractKeyValuePairs(grid[3] ?? [], 0, 9),
  },
  {
    id: "rekap-anggota",
    title: "Rekap Anggota",
    subtitle: "Total setoran, komisi akhir minggu, selisih dicairkan, dan upah",
    tabMatch: /komisi/i,
    startCol: 12,
    endCol: 17,
    headerFirstCell: /^Anggota$/i,
    stopRowPattern: /peringkat\s*komisi/i,
    stopOnEmptyAfterData: true,
    extractSummary: (grid) => extractKeyValuePairs(grid[3] ?? [], 0, 9),
  },
  {
    id: "peringkat-komisi",
    title: "Peringkat Komisi",
    subtitle: "Peringkat komisi anggota & penentuan reward otomatis",
    tabMatch: /komisi/i,
    startCol: 12,
    endCol: 15,
    afterBanner: /peringkat\s*komisi/i,
    headerFirstCell: /^Peringkat$/i,
    headerSecondCell: /^Anggota$/i,
    requireNonEmptyCol: 1,
    stopOnEmptyAfterData: true,
    extractSummary: (grid) => extractKeyValuePairs(grid[3] ?? [], 0, 9),
  },
  {
    id: "target-supply",
    title: "Target Supply Mingguan",
    subtitle: "Target standar vs supply masuk dan kekurangan bahan",
    tabMatch: /target\s*supply/i,
    startCol: 0,
    endCol: 7,
    headerFirstCell: /^Kategori$/i,
    headerSecondCell: /^Item$/i,
    extractSummary: (grid) => extractKeyValuePairs(grid[1] ?? [], 0, 3),
  },
  {
    id: "target-per-kategori",
    title: "Target Per Kategori",
    subtitle: "Ringkasan target, supply masuk, dan capaian per kategori",
    tabMatch: /target\s*supply/i,
    startCol: 9,
    endCol: 13,
    afterBanner: /target\s*per\s*kategori/i,
    headerFirstCell: /^Kategori$/i,
    headerSecondCell: /^Target$/i,
    stopOnEmptyAfterData: true,
    extractSummary: (grid) => extractKeyValuePairs(grid[1] ?? [], 0, 3),
  },
  {
    id: "riwayat-target",
    title: "Riwayat Target",
    subtitle: "Rekap target supply semua bahan per bulan & minggu",
    tabMatch: /target\s*supply/i,
    startCol: 9,
    endCol: 14,
    afterBanner: /riwayat\s*target/i,
    headerFirstCell: /^Bulan$/i,
    headerSecondCell: /^Minggu\s*1$/i,
    stopRowPattern: /riwayat\s*capaian/i,
    stopOnEmptyAfterData: true,
  },
  {
    id: "riwayat-capaian",
    title: "Riwayat Capaian",
    subtitle: "Persentase capaian supply masuk dibanding target per minggu",
    tabMatch: /target\s*supply/i,
    startCol: 9,
    endCol: 14,
    afterBanner: /riwayat\s*capaian/i,
    headerFirstCell: /^Bulan$/i,
    headerSecondCell: /^Minggu\s*1$/i,
    stopRowPattern: /target\s*per\s*kategori/i,
    stopOnEmptyAfterData: true,
  },
  {
    id: "penyesuaian-target",
    title: "Penyesuaian Target",
    subtitle: "Override target khusus per bahan pada periode tertentu",
    tabMatch: /target\s*supply/i,
    startCol: 16,
    endCol: 19,
    headerFirstCell: /^Bulan$/i,
    headerSecondCell: /^Minggu$/i,
  },
  {
    id: "penjualan-bahan",
    title: "Penjualan Bahan",
    subtitle: "Transaksi penjualan bahan, penjual, pembeli, dan total Rp",
    tabMatch: /penjualan/i,
    startCol: 0,
    endCol: 8,
    headerFirstCell: /^Tanggal$/i,
    headerSecondCell: /^Bahan$/i,
    extractSummary: (grid) => [
      ...extractKeyValuePairs(grid[3] ?? [], 0, 1),
      ...extractKeyValuePairs(grid[4] ?? [], 0, 5),
    ],
  },
  {
    id: "riwayat-penjualan",
    title: "Riwayat Penjualan",
    subtitle: "Akumulasi penjualan (Rp) per bulan dan minggu",
    tabMatch: /penjualan/i,
    startCol: 10,
    endCol: 16,
    headerFirstCell: /^Bulan$/i,
    headerSecondCell: /^Minggu\s*1$/i,
  },
  {
    id: "olahan-bungkusan",
    title: "Olahan Bungkusan",
    subtitle: "Log pengolahan bahan mentah menjadi bungkusan",
    tabMatch: /olahan/i,
    startCol: 0,
    endCol: 5,
    headerFirstCell: /^Tanggal$/i,
    headerSecondCell: /^Bahan$/i,
  },
  {
    id: "faktor-olahan",
    title: "Faktor Olahan & Total Hasil",
    subtitle: "Rasio pembagi olahan dan total bungkusan per bahan",
    tabMatch: /olahan/i,
    startCol: 7,
    endCol: 11,
    headerFirstCell: /^Bahan$/i,
    headerSecondCell: /^Item\s*Bungkusan$/i,
    stopRowPattern: /^angka\s+biru\/kuning/i,
    stopOnEmptyAfterData: true,
  },
];

function extractSheetId(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const match = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  if (match) return match[1];
  if (/^[a-zA-Z0-9-_]{20,}$/.test(trimmed)) return trimmed;
  return null;
}

function extractKeyValuePairs(
  row: string[],
  startIdx: number,
  endIdx: number
): SheetSummaryItem[] {
  const items: SheetSummaryItem[] = [];
  for (let i = startIdx; i < endIdx; i += 2) {
    const label = (row[i] ?? "").replace(/:$/, "").trim();
    const value = (row[i + 1] ?? "").trim();
    if (label && value) {
      items.push({ label, value });
    }
  }
  return items;
}

function extractTabsFromHtml(
  html: string
): Array<{ name: string; gid: string }> {
  const tabs: Array<{ name: string; gid: string }> = [];
  const regex =
    /name:\s*"([^"]+)",\s*pageUrl:[^,]+,\s*gid:\s*"(\d+)"/g;

  let match: RegExpExecArray | null;
  while ((match = regex.exec(html)) !== null) {
    const name = match[1]
      .replace(/\\u([0-9a-fA-F]{4})/g, (_, hex) =>
        String.fromCharCode(Number.parseInt(hex, 16))
      )
      .trim();
    const gid = match[2];
    if (!tabs.some((t) => t.gid === gid)) {
      tabs.push({ name, gid });
    }
  }

  return tabs;
}

/**
 * RFC-4180 CSV parser supporting quoted fields, embedded commas, and newlines.
 */
function parseCsv(csvText: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < csvText.length; i++) {
    const ch = csvText[i];

    if (inQuotes) {
      if (ch === '"') {
        if (csvText[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(field.trim());
      field = "";
    } else if (ch === "\r") {
      if (csvText[i + 1] === "\n") i++;
      row.push(field.trim());
      rows.push(row);
      row = [];
      field = "";
    } else if (ch === "\n") {
      row.push(field.trim());
      rows.push(row);
      row = [];
      field = "";
    } else {
      field += ch;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field.trim());
    rows.push(row);
  }

  return rows;
}

function parseCell(raw: string): SheetCell {
  const formatted = raw.trim();
  if (!formatted) {
    return { value: null, formatted: "" };
  }

  const rpMatch = formatted.match(/^(-?)\s*Rp\s*(-?[\d.,]+)$/i);
  if (rpMatch) {
    const sign = rpMatch[1] || (rpMatch[2].startsWith("-") ? "-" : "");
    const numStr = rpMatch[2].replace(/^-/, "").replace(/,/g, "");
    const num = Number(`${sign}${numStr}`);
    if (!Number.isNaN(num)) {
      return { value: num, formatted };
    }
  }

  if (/^-?[\d.,]+%$/.test(formatted)) {
    const num = Number(formatted.replace(/%$/, "").replace(/,/g, ""));
    if (!Number.isNaN(num)) {
      return { value: num, formatted };
    }
  }

  if (
    /^-?\d{1,3}(?:,\d{3})+(?:\.\d+)?$/.test(formatted) ||
    /^-?\d+(?:\.\d+)?$/.test(formatted)
  ) {
    const num = Number(formatted.replace(/,/g, ""));
    if (!Number.isNaN(num)) {
      return { value: num, formatted };
    }
  }

  return { value: formatted, formatted };
}

function extractSectionFromGrid(
  grid: string[][],
  spec: SectionSpec
): {
  columns: SheetColumn[];
  rows: SheetCell[][];
  summary: SheetSummaryItem[];
} {
  let bannerSeen = !spec.afterBanner;
  let headerRowIdx = -1;

  for (let r = 0; r < Math.min(grid.length, 80); r++) {
    const row = grid[r] ?? [];
    const first = (row[spec.startCol] ?? "").trim();
    const second = (row[spec.startCol + 1] ?? "").trim();

    if (!bannerSeen && spec.afterBanner && spec.afterBanner.test(first)) {
      bannerSeen = true;
      continue;
    }

    if (
      bannerSeen &&
      spec.headerFirstCell.test(first) &&
      (!spec.headerSecondCell || spec.headerSecondCell.test(second))
    ) {
      headerRowIdx = r;
      break;
    }
  }

  const colCount = spec.endCol - spec.startCol + 1;
  if (headerRowIdx === -1) {
    return { columns: [], rows: [], summary: [] };
  }

  const headerRow = grid[headerRowIdx] ?? [];
  const rawSlice = Array.from({ length: colCount }, (_, i) =>
    (headerRow[spec.startCol + i] ?? "").trim()
  );

  const columns: SheetColumn[] = rawSlice.map((label, idx) => ({
    id: `col_${idx}`,
    label: label || `Kolom ${idx + 1}`,
    type: "string",
  }));

  const dataRows: SheetCell[][] = [];
  for (let r = headerRowIdx + 1; r < grid.length; r++) {
    const row = grid[r] ?? [];
    const firstRaw = (row[spec.startCol] ?? "").trim();

    if (spec.stopRowPattern && spec.stopRowPattern.test(firstRaw)) {
      break;
    }

    const slice = Array.from({ length: colCount }, (_, i) =>
      parseCell(row[spec.startCol + i] ?? "")
    );

    const hasAnyValue = slice.some((c) => c.formatted !== "");
    if (!hasAnyValue) {
      if (spec.stopOnEmptyAfterData && dataRows.length > 0) {
        break;
      }
      continue;
    }

    if (
      spec.requireNonEmptyCol !== undefined &&
      !slice[spec.requireNonEmptyCol]?.formatted
    ) {
      continue;
    }

    dataRows.push(slice);
  }

  for (let c = 0; c < columns.length; c++) {
    let numericCount = 0;
    let nonEmptyCount = 0;
    for (const row of dataRows) {
      const cell = row[c];
      if (cell.formatted !== "") {
        nonEmptyCount++;
        if (typeof cell.value === "number") numericCount++;
      }
    }
    if (nonEmptyCount > 0 && numericCount >= Math.ceil(nonEmptyCount * 0.6)) {
      columns[c].type = "number";
    }
  }

  const summary = spec.extractSummary ? spec.extractSummary(grid) : [];
  return { columns, rows: dataRows, summary };
}

export async function GET(request: Request) {
  const sheetUrl = process.env.GOOGLE_SHEET_URL?.trim() ?? "";
  const sheetId = extractSheetId(sheetUrl);

  if (!sheetId) {
    return NextResponse.json(
      {
        configured: false,
        error:
          "GOOGLE_SHEET_URL belum diset atau tidak valid di .env.local / Vercel Environment Variables.",
      },
      { status: 503 }
    );
  }

  const { searchParams } = new URL(request.url);
  const requestedSection = searchParams.get("section")?.trim() || "";
  const forceRefresh = searchParams.get("refresh") === "1";

  const fetchOpts: RequestInit & { next?: { revalidate?: number } } =
    forceRefresh ? { cache: "no-store" } : { next: { revalidate: 30 } };

  let tabs: Array<{ name: string; gid: string }> = [];
  try {
    const htmlRes = await fetch(
      `https://docs.google.com/spreadsheets/d/${sheetId}/htmlview`,
      { ...fetchOpts, signal: AbortSignal.timeout(12_000) }
    );
    if (htmlRes.ok) {
      tabs = extractTabsFromHtml(await htmlRes.text());
    }
  } catch {
    // Non-fatal
  }

  const sections: SheetSectionItem[] = [];
  for (const spec of SECTION_SPECS) {
    const matchedTab = tabs.find((t) => spec.tabMatch.test(t.name));
    if (matchedTab) {
      sections.push({
        id: spec.id,
        title: spec.title,
        subtitle: spec.subtitle,
        gid: matchedTab.gid,
      });
    }
  }

  if (sections.length === 0) {
    for (const tab of tabs) {
      sections.push({
        id: `tab-${tab.gid}`,
        title: tab.name,
        subtitle: "Sheet Google Spreadsheet",
        gid: tab.gid,
      });
    }
  }

  const activeSection =
    sections.find((s) => s.id === requestedSection) ?? sections[0];

  if (!activeSection) {
    return NextResponse.json(
      {
        configured: true,
        error: "Tidak ada tab/judul yang ditemukan di spreadsheet.",
      },
      { status: 404 }
    );
  }

  const csvUrl = `https://docs.google.com/spreadsheets/d/${sheetId}/export?format=csv&gid=${activeSection.gid}`;

  let csvRes: Response;
  try {
    csvRes = await fetch(csvUrl, {
      ...fetchOpts,
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    return NextResponse.json(
      {
        configured: true,
        error: "Gagal menghubungi Google Sheets. Periksa koneksi internet.",
      },
      { status: 502 }
    );
  }

  if (!csvRes.ok) {
    return NextResponse.json(
      {
        configured: true,
        error: `Google Sheets mengembalikan HTTP ${csvRes.status}. Pastikan akses share minimal "Anyone with the link -> Viewer".`,
      },
      { status: 502 }
    );
  }

  const csvText = await csvRes.text();
  if (csvText.trimStart().startsWith("<")) {
    return NextResponse.json(
      {
        configured: true,
        error:
          'Spreadsheet masih bersifat private. Ubah akses share menjadi "Anyone with the link -> Viewer".',
      },
      { status: 403 }
    );
  }

  const grid = parseCsv(csvText);
  const spec = SECTION_SPECS.find((s) => s.id === activeSection.id);

  let columns: SheetColumn[] = [];
  let rows: SheetCell[][] = [];
  let summary: SheetSummaryItem[] = [];

  if (spec) {
    const extracted = extractSectionFromGrid(grid, spec);
    columns = extracted.columns;
    rows = extracted.rows;
    summary = extracted.summary;
  } else if (grid.length > 0) {
    const header = grid[0];
    columns = header.map((label, idx) => ({
      id: `col_${idx}`,
      label: label || `Kolom ${idx + 1}`,
      type: "string",
    }));
    rows = grid
      .slice(1)
      .map((r) => columns.map((_, idx) => parseCell(r[idx] ?? "")))
      .filter((cells) => cells.some((c) => c.formatted !== ""));
  }

  return NextResponse.json({
    configured: true,
    sheetUrl: `https://docs.google.com/spreadsheets/d/${sheetId}/edit#gid=${activeSection.gid}`,
    sections,
    activeSectionId: activeSection.id,
    activeSection,
    summary,
    columns,
    rows,
    fetchedAt: new Date().toISOString(),
  });
}
