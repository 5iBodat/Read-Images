import { createWorker, OEM, PSM, type Worker } from "tesseract.js";
import { preprocessWithOpenCv } from "./opencv-preprocess";

export interface OcrLanguageOption {
  code: string;
  label: string;
}

export const OCR_LANGUAGES: OcrLanguageOption[] = [
  { code: "ind+eng", label: "Indonesia + English (Rekomendasi)" },
  { code: "ind", label: "Bahasa Indonesia" },
  { code: "eng", label: "English" },
  { code: "jpn", label: "Japanese (日本語)" },
  { code: "kor", label: "Korean (한국어)" },
  { code: "chi_sim", label: "Chinese Simplified (简体中文)" },
  { code: "ara", label: "Arabic (العربية)" },
];

export type ExtractionMode = "all_text" | "items_only";

export type PreprocessPreset = "adaptive" | "bright_text" | "document" | "none";

export interface PreprocessOptions {
  preset: PreprocessPreset;
  sharpen: boolean;
  deslant: boolean;
  useOpenCv?: boolean;
  roiLineMode?: boolean;
  scaleMultiplier?: number; // 2..4
}

export interface OcrProgress {
  status: string;
  progress: number; // 0..100
}

export interface OcrResult {
  text: string;
  confidence: number;
  durationMs: number;
}

const STATUS_LABELS: Record<string, string> = {
  "loading tesseract core": "Memuat engine OCR...",
  "initializing tesseract": "Menyiapkan worker OCR...",
  "loading language traineddata": "Mengunduh model bahasa...",
  "initializing api": "Menginisialisasi pengenalan teks...",
  "recognizing text": "Mengubah gambar menjadi teks...",
};

function formatStatus(rawStatus: string): string {
  const normalized = rawStatus.toLowerCase();
  return STATUS_LABELS[normalized] ?? "Memproses gambar...";
}

function clampByte(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : v;
}

/**
 * Applies a 3x3 unsharp-style sharpening filter on a grayscale buffer.
 */
function sharpenGrayscale(
  src: Uint8Array,
  width: number,
  height: number
): Uint8Array {
  const dst = new Uint8Array(src.length);
  dst.set(src);

  for (let y = 1; y < height - 1; y++) {
    const row = y * width;
    for (let x = 1; x < width - 1; x++) {
      const idx = row + x;
      const val =
        1.6 * src[idx] -
        0.15 * (src[idx - 1] + src[idx + 1] + src[idx - width] + src[idx + width]);
      dst[idx] = clampByte(Math.round(val));
    }
  }
  return dst;
}

/**
 * Computes Otsu's optimal binary threshold for grayscale values [0..255].
 */
function computeOtsuThreshold(
  histogram: Uint32Array,
  totalPixels: number
): number {
  let sum = 0;
  for (let i = 0; i < 256; i++) {
    sum += i * histogram[i];
  }

  let sumB = 0;
  let wB = 0;
  let maxVariance = 0;
  let threshold = 128;

  for (let t = 0; t < 256; t++) {
    wB += histogram[t];
    if (wB === 0) continue;
    const wF = totalPixels - wB;
    if (wF === 0) break;

    sumB += t * histogram[t];
    const mB = sumB / wB;
    const mF = (sum - sumB) / wF;
    const betweenVariance = wB * wF * (mB - mF) * (mB - mF);

    if (betweenVariance > maxVariance) {
      maxVariance = betweenVariance;
      threshold = t;
    }
  }

  return threshold;
}

/**
 * Bradley-Roth local adaptive thresholding using a 2D integral image (O(W*H)).
 * Handles gradient backgrounds and uneven lighting far better than a global cutoff.
 */
function applyAdaptiveThreshold(
  gray: Uint8Array,
  width: number,
  height: number,
  sensitivity = 0.12
): Uint8Array {
  const total = width * height;
  const integral = new Float64Array(total);

  for (let y = 0; y < height; y++) {
    let rowSum = 0;
    const rowOffset = y * width;
    for (let x = 0; x < width; x++) {
      rowSum += gray[rowOffset + x];
      integral[rowOffset + x] =
        y === 0 ? rowSum : integral[rowOffset - width + x] + rowSum;
    }
  }

  const radius = Math.max(10, Math.min(36, Math.round(Math.min(width, height) * 0.025)));
  const out = new Uint8Array(total);

  for (let y = 0; y < height; y++) {
    const y1 = Math.max(0, y - radius);
    const y2 = Math.min(height - 1, y + radius);
    const rowOffset = y * width;

    for (let x = 0; x < width; x++) {
      const x1 = Math.max(0, x - radius);
      const x2 = Math.min(width - 1, x + radius);
      const count = (x2 - x1 + 1) * (y2 - y1 + 1);

      let sum = integral[y2 * width + x2];
      if (y1 > 0) sum -= integral[(y1 - 1) * width + x2];
      if (x1 > 0) sum -= integral[y2 * width + (x1 - 1)];
      if (y1 > 0 && x1 > 0) sum += integral[(y1 - 1) * width + (x1 - 1)];

      const localMean = sum / count;
      out[rowOffset + x] =
        gray[rowOffset + x] < localMean * (1 - sensitivity) ? 0 : 255;
    }
  }

  return out;
}

/**
 * Removes isolated single-pixel black speckles in a binary (0/255) image.
 */
function despeckleBinary(
  bin: Uint8Array,
  width: number,
  height: number
): Uint8Array {
  const out = new Uint8Array(bin);
  for (let y = 1; y < height - 1; y++) {
    const row = y * width;
    for (let x = 1; x < width - 1; x++) {
      const idx = row + x;
      if (bin[idx] !== 0) continue;

      let blackNeighbors = 0;
      for (let dy = -1; dy <= 1; dy++) {
        const nRow = (y + dy) * width;
        for (let dx = -1; dx <= 1; dx++) {
          if (dy === 0 && dx === 0) continue;
          if (bin[nRow + x + dx] === 0) blackNeighbors++;
        }
      }

      if (blackNeighbors <= 1) {
        out[idx] = 255;
      }
    }
  }
  return out;
}

/**
 * Runs multi-stage Canvas preprocessing so Tesseract receives crisp, upscaled,
 * high-contrast black-on-white text, and returns both Blob and preview Data URL.
 */
export async function preprocessImage(
  file: Blob,
  options: PreprocessOptions
): Promise<{
  blob: Blob;
  previewUrl: string;
  usedOpenCv: boolean;
  lineCrops: Blob[];
}> {
  if (options.preset === "none") {
    const previewUrl = URL.createObjectURL(file);
    return { blob: file, previewUrl, usedOpenCv: false, lineCrops: [] };
  }

  if (options.useOpenCv !== false) {
    try {
      const result = await preprocessWithOpenCv(file, options);
      return { ...result, usedOpenCv: true };
    } catch {
      // Fall back to pure Canvas preprocessing if OpenCV WASM fails to load
    }
  }

  const bitmap = await createImageBitmap(file);
  try {
    const desiredScale = options.scaleMultiplier ?? 3;
    const minTargetWidth = Math.max(1400, bitmap.width * desiredScale);
    const rawScale =
      bitmap.width < minTargetWidth ? minTargetWidth / bitmap.width : 1;
    const maxScaleByDim = Math.min(
      3600 / Math.max(1, bitmap.width),
      3600 / Math.max(1, bitmap.height)
    );
    const scale = Math.max(1, Math.min(desiredScale, rawScale, maxScaleByDim));

    const innerWidth = Math.round(bitmap.width * scale);
    const innerHeight = Math.round(bitmap.height * scale);
    const pad = 28;
    const shearFactor = options.deslant ? -0.22 : 0;
    const shearExtraWidth = options.deslant
      ? Math.ceil(Math.abs(shearFactor) * innerHeight)
      : 0;
    const width = innerWidth + pad * 2 + shearExtraWidth;
    const height = innerHeight + pad * 2;

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      return {
        blob: file,
        previewUrl: URL.createObjectURL(file),
        usedOpenCv: false,
        lineCrops: [],
      };
    }

    // Fill background matching image mood before drawing
    ctx.fillStyle = options.preset === "bright_text" ? "#000000" : "#ffffff";
    ctx.fillRect(0, 0, width, height);

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";

    if (options.deslant) {
      ctx.save();
      ctx.transform(1, 0, shearFactor, 1, pad + shearExtraWidth, pad);
      ctx.drawImage(bitmap, 0, 0, innerWidth, innerHeight);
      ctx.restore();
    } else {
      ctx.drawImage(bitmap, pad, pad, innerWidth, innerHeight);
    }

    const imageData = ctx.getImageData(0, 0, width, height);
    const data = imageData.data;
    const totalPixels = width * height;
    let grays: Uint8Array = new Uint8Array(totalPixels);

    if (options.preset === "bright_text") {
      // Suppress colorful icons (high saturation) and keep bright low-saturation text,
      // then invert so text becomes dark strokes on pure white background.
      for (let p = 0, i = 0; p < totalPixels; p++, i += 4) {
        const r = data[i];
        const g = data[i + 1];
        const b = data[i + 2];
        const lum = 0.299 * r + 0.587 * g + 0.114 * b;
        const sat = Math.max(r, g, b) - Math.min(r, g, b);
        const textLikeness = clampByte(Math.round(lum - 0.6 * sat));
        grays[p] = 255 - textLikeness;
      }
    } else {
      let lumSum = 0;
      for (let p = 0, i = 0; p < totalPixels; p++, i += 4) {
        const lum = Math.round(
          0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]
        );
        grays[p] = lum;
        lumSum += lum;
      }

      // Auto-invert dark backgrounds for adaptive/document presets
      const avgLum = lumSum / Math.max(1, totalPixels);
      if (avgLum < 135) {
        for (let p = 0; p < totalPixels; p++) {
          grays[p] = 255 - grays[p];
        }
      }
    }

    if (options.sharpen) {
      grays = sharpenGrayscale(grays, width, height);
    }

    let outputPixels: Uint8Array;
    if (options.preset === "adaptive") {
      outputPixels = despeckleBinary(
        applyAdaptiveThreshold(grays, width, height, 0.11),
        width,
        height
      );
    } else if (options.preset === "bright_text") {
      const histogram = new Uint32Array(256);
      for (let p = 0; p < totalPixels; p++) {
        histogram[grays[p]]++;
      }
      const threshold = Math.min(185, computeOtsuThreshold(histogram, totalPixels));
      const bin = new Uint8Array(totalPixels);
      for (let p = 0; p < totalPixels; p++) {
        bin[p] = grays[p] <= threshold ? 0 : 255;
      }
      outputPixels = despeckleBinary(bin, width, height);
    } else {
      // Document preset: crisp contrast stretch without hard binarization
      outputPixels = new Uint8Array(totalPixels);
      const contrast = 1.45;
      for (let p = 0; p < totalPixels; p++) {
        outputPixels[p] = clampByte(
          Math.round((grays[p] - 128) * contrast + 128)
        );
      }
    }

    for (let p = 0, i = 0; p < totalPixels; p++, i += 4) {
      const v = outputPixels[p];
      data[i] = v;
      data[i + 1] = v;
      data[i + 2] = v;
      data[i + 3] = 255;
    }

    ctx.putImageData(imageData, 0, 0);

    const blob = await new Promise<Blob>((resolve) => {
      canvas.toBlob((b) => resolve(b ?? file), "image/png");
    });

    return {
      blob,
      previewUrl: URL.createObjectURL(blob),
      usedOpenCv: false,
      lineCrops: [],
    };
  } finally {
    bitmap.close();
  }
}

/**
 * Extracts item names + numbers from noisy OCR text (e.g. "Batu Be... x700").
 */
export function filterItemsAndNumbers(rawText: string): string {
  const lines = rawText
    .split(/\r?\n/)
    .map((line) => line.replace(/[|[\]{}~`^_]/g, " ").replace(/\s+/g, " ").trim())
    .filter(Boolean);

  const extracted: string[] = [];

  for (const line of lines) {
    const match = line.match(
      /([A-Za-z][A-Za-z0-9\s.'-]{1,40}?)\s*[x×*:]?\s*(\d{1,7})\b/g
    );
    if (match) {
      for (const segment of match) {
        const parts = segment.match(
          /^([A-Za-z][A-Za-z0-9\s.'-]{1,40}?)\s*[x×*:]?\s*(\d{1,7})$/
        );
        if (parts) {
          const name = parts[1].replace(/\s+/g, " ").trim();
          const qty = parts[2];
          if (name.length >= 2) {
            extracted.push(`${name}: ${qty}`);
          }
        }
      }
    }
  }

  return extracted.length > 0 ? extracted.join("\n") : rawText.trim();
}

export async function extractTextFromImage(
  file: Blob,
  lang: string,
  options: {
    preprocess?: PreprocessOptions;
    extractionMode?: ExtractionMode;
    onPreprocessedPreview?: (previewUrl: string) => void;
    onProgress?: (progress: OcrProgress) => void;
    signal?: AbortSignal;
  } = {}
): Promise<OcrResult> {
  const {
    preprocess = { preset: "adaptive", sharpen: true, deslant: false },
    extractionMode = "all_text",
    onPreprocessedPreview,
    onProgress,
    signal,
  } = options;
  const startedAt = performance.now();

  let worker: Worker | null = null;
  let aborted = false;

  const onAbort = () => {
    aborted = true;
    if (worker) {
      void worker.terminate();
      worker = null;
    }
  };

  if (signal?.aborted) {
    throw new DOMException("OCR dibatalkan", "AbortError");
  }
  signal?.addEventListener("abort", onAbort, { once: true });

  try {
    onProgress?.({
      status:
        preprocess.useOpenCv !== false && preprocess.preset !== "none"
          ? "Memuat OpenCV.js & memproses gambar..."
          : "Memproses & menajamkan gambar...",
      progress: 8,
    });
    const {
      blob: sourceBlob,
      previewUrl,
      lineCrops,
    } = await preprocessImage(file, preprocess);

    if (aborted) {
      URL.revokeObjectURL(previewUrl);
      throw new DOMException("OCR dibatalkan", "AbortError");
    }

    onPreprocessedPreview?.(previewUrl);

    const isPerLine = lineCrops.length > 0;
    let recognizingLines = false;
    worker = await createWorker(lang, OEM.LSTM_ONLY, {
      logger: (msg) => {
        if (aborted || recognizingLines) return;
        const pct = Math.max(
          0,
          Math.min(100, Math.round((msg.progress ?? 0) * 100))
        );
        onProgress?.({
          status: formatStatus(msg.status ?? ""),
          progress: pct,
        });
      },
    });

    if (aborted) {
      await worker.terminate();
      worker = null;
      throw new DOMException("OCR dibatalkan", "AbortError");
    }

    let rawText = "";
    let confidence = 0;

    if (isPerLine) {
      recognizingLines = true;
      await worker.setParameters({
        tessedit_pageseg_mode: PSM.SINGLE_LINE,
        preserve_interword_spaces: "1",
      });

      const lineTexts: string[] = [];
      let confSum = 0;
      let confCount = 0;

      for (let i = 0; i < lineCrops.length; i++) {
        if (aborted) {
          throw new DOMException("OCR dibatalkan", "AbortError");
        }
        onProgress?.({
          status: `Membaca potongan baris ${i + 1} dari ${lineCrops.length}...`,
          progress: Math.round(20 + ((i + 1) / lineCrops.length) * 78),
        });

        const { data } = await worker.recognize(lineCrops[i]);
        const lineText = (data.text ?? "").replace(/\s+/g, " ").trim();
        if (lineText) {
          lineTexts.push(lineText);
          confSum += data.confidence ?? 0;
          confCount++;
        }
      }

      rawText = lineTexts.join("\n");
      confidence = confCount > 0 ? Math.round(confSum / confCount) : 0;
    } else {
      if (
        preprocess.preset === "bright_text" ||
        preprocess.preset === "adaptive" ||
        extractionMode === "items_only"
      ) {
        await worker.setParameters({
          tessedit_pageseg_mode: PSM.SPARSE_TEXT,
          preserve_interword_spaces: "1",
        });
      }

      const { data } = await worker.recognize(sourceBlob);
      rawText = (data.text ?? "").trim();
      confidence = Math.round(data.confidence ?? 0);
    }

    const finalText =
      extractionMode === "items_only"
        ? filterItemsAndNumbers(rawText)
        : rawText;

    return {
      text: finalText,
      confidence,
      durationMs: Math.round(performance.now() - startedAt),
    };
  } finally {
    signal?.removeEventListener("abort", onAbort);
    if (worker) {
      await worker.terminate();
    }
  }
}
