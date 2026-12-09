export interface SetorBahanFields {
  penyetor: string;
  penerima: string;
  kategori: string;
  hargaBeli: string;
}

export interface ParsedItem {
  name: string;
  qty: number;
}

const KNOWN_ITEM_PREFIXES: Array<[RegExp, string]> = [
  [/^jahe(\s|$)/i, "jahe"],
  [/^cabe(\s|$)/i, "cabe"],
  [/^tomat(\s|$)/i, "tomat"],
  [/^mangga(\s|$)/i, "mangga"],
  [/^(gabah|padi)(\s|$)/i, "padi"],
  [/^daun\s*teh?(\.{2,}|\s|$)/i, "daun teh"],
  [/^daun\s*te(\.{2,}|\s|$)/i, "daun teh"],
  [/^batu\s*be(\.{2,}|\s|$)/i, "batu bersih"],
  [/^batu\s*bersih/i, "batu bersih"],
  [/^baut(\s|$)/i, "baut"],
  [/^alumu?nium(\s|$)/i, "alumunium"],
  [/^metal(\s|$)/i, "metal"],
  [/^plast[ik]c?(\s|$)/i, "plastic"],
  [/^karet(\s|$)/i, "karet"],
  [/^daging\s+a/i, "daging ayam"],
  [/^daging\s+s/i, "daging sapi"],
  [/^daging$/i, "daging"],
  [/^kulit(\s|$)/i, "kulit"],
];

export function normalizeItemName(rawName: string): string {
  const cleaned = rawName
    .replace(/\.{2,}/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();

  for (const [pattern, canonical] of KNOWN_ITEM_PREFIXES) {
    if (pattern.test(cleaned)) {
      return canonical;
    }
  }

  return cleaned;
}

const NON_MERGEABLE_AMBIGUOUS_NAMES = new Set(["daging"]);

/**
 * Parses lines like "Batu Be...: 700", "1. jahe : 231", or "Gabah P... x1,070".
 */
export function parseItemLines(
  rawText: string,
  options: { normalizeNames?: boolean; mergeDuplicates?: boolean } = {}
): ParsedItem[] {
  const { normalizeNames = false, mergeDuplicates = false } = options;
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const items: ParsedItem[] = [];

  for (const line of lines) {
    // Strip optional leading numbering like "1. " or "12) "
    const withoutIndex = line.replace(/^\d+\s*[.)]\s*/, "");
    const match = withoutIndex.match(
      /^(.+?)\s*(?:[:\-|]|x(?=\d)|×(?=\d))?\s*x?\s*(\d[\d.,]*)$/i
    );
    if (!match) continue;

    const rawName = match[1].replace(/[:\-|]+$/, "").trim();
    const digitsOnly = match[2].replace(/[.,]/g, "");
    const qty = Number.parseInt(digitsOnly, 10);
    if (!rawName || Number.isNaN(qty)) continue;

    const name = normalizeNames ? normalizeItemName(rawName) : rawName;
    const lowerName = name.toLowerCase();

    if (mergeDuplicates && !NON_MERGEABLE_AMBIGUOUS_NAMES.has(lowerName)) {
      const existing = items.find(
        (item) => item.name.toLowerCase() === lowerName
      );
      if (existing) {
        existing.qty += qty;
        continue;
      }
    }

    items.push({ name, qty });
  }

  return items;
}

export function formatSetorBahanMessage(
  rawItemsText: string,
  fields: SetorBahanFields,
  options: { normalizeNames?: boolean; mergeDuplicates?: boolean } = {}
): string {
  const parsed = parseItemLines(rawItemsText, options);

  const headerLines = [
    `Nama penyetor        : ${fields.penyetor.trim() || "-"}`,
    `Nama penerima bahan  : ${fields.penerima.trim() || "-"}`,
    "Barang yg disetor    : ",
    fields.kategori.trim() || "-",
    `Harga Beli           : ${fields.hargaBeli.trim() || "-"}`,
    "SCREENSHOT INVENTORY WAJIB DILAMPIRKAN",
  ];

  const bodyLines =
    parsed.length > 0
      ? parsed.map((item, idx) => `${idx + 1}. ${item.name} : ${item.qty}`)
      : rawItemsText
          .split(/\r?\n/)
          .map((l) => l.trim())
          .filter(Boolean)
          .map((l, idx) => `${idx + 1}. ${l}`);

  return `${headerLines.join("\n")}\n\n${bodyLines.join("\n")}`;
}
