import type { PreprocessOptions } from "./ocr";

type CvRuntime = typeof import("@techstark/opencv-js") & {
  connectedComponentsWithStats: (
    image: unknown,
    labels: unknown,
    stats: unknown,
    centroids: unknown,
    connectivity: number,
    ltype: number
  ) => number;
  CC_STAT_LEFT: number;
  CC_STAT_TOP: number;
  CC_STAT_AREA: number;
  CC_STAT_WIDTH: number;
  CC_STAT_HEIGHT: number;
  INTER_CUBIC: number;
  INTER_LANCZOS4: number;
  MORPH_CLOSE: number;
  MORPH_OPEN: number;
  MORPH_DILATE: number;
  MORPH_RECT: number;
  BORDER_CONSTANT: number;
  BORDER_REPLICATE: number;
};

interface RoiBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface OpenCvPreprocessResult {
  blob: Blob;
  previewUrl: string;
  lineCrops: Blob[];
}

let cvPromise: Promise<CvRuntime> | null = null;

/**
 * Lazily loads and initializes OpenCV.js WASM runtime once per browser session.
 */
export async function getOpenCv(): Promise<CvRuntime> {
  if (!cvPromise) {
    cvPromise = (async () => {
      const mod = (await import("@techstark/opencv-js")) as unknown as {
        default?: unknown;
        Mat?: unknown;
        onRuntimeInitialized?: () => void;
      };
      const raw = (mod.default ?? mod) as unknown;

      let cvObj: CvRuntime;
      if (raw instanceof Promise) {
        cvObj = (await raw) as CvRuntime;
      } else {
        const candidate = raw as CvRuntime & {
          onRuntimeInitialized?: () => void;
        };
        if (candidate.Mat) {
          cvObj = candidate;
        } else {
          await new Promise<void>((resolve) => {
            candidate.onRuntimeInitialized = () => resolve();
          });
          cvObj = candidate;
        }
      }
      return cvObj;
    })().catch((err) => {
      cvPromise = null;
      throw err;
    });
  }

  return cvPromise;
}

function clampByte(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : v;
}

function createMatTracker() {
  const tracked: Array<{ delete: () => void }> = [];
  return {
    track<T extends { delete: () => void }>(mat: T): T {
      tracked.push(mat);
      return mat;
    },
    disposeAll() {
      for (const mat of tracked) {
        try {
          mat.delete();
        } catch {
          // Ignore already-deleted Mat instances
        }
      }
    },
  };
}

function matToCanvasAndBlob(
  cv: CvRuntime,
  mat: unknown
): Promise<{ canvas: HTMLCanvasElement; blob: Blob }> {
  const canvas = document.createElement("canvas");
  cv.imshow(canvas, mat as Parameters<CvRuntime["imshow"]>[1]);
  return new Promise((resolve) => {
    canvas.toBlob(
      (b) => resolve({ canvas, blob: b ?? new Blob() }),
      "image/png"
    );
  });
}

/**
 * Merges nearby boxes on the same text baseline (e.g. "Batu Be..." + "x700")
 * while keeping adjacent grid columns separate, then sorts top-to-bottom, left-to-right.
 */
function mergeAndSortLineBoxes(boxes: RoiBox[]): RoiBox[] {
  if (boxes.length === 0) return [];

  const heights = boxes.map((b) => b.h).sort((a, b) => a - b);
  const medianH = heights[Math.floor(heights.length / 2)] || 20;
  const rowTol = Math.max(8, medianH * 0.65);

  // Group into horizontal rows by centerY
  const sortedByY = [...boxes].sort(
    (a, b) => a.y + a.h / 2 - (b.y + b.h / 2)
  );
  const rows: RoiBox[][] = [];

  for (const box of sortedByY) {
    const cy = box.y + box.h / 2;
    const targetRow = rows.find((row) => {
      const refCy = row[0].y + row[0].h / 2;
      return Math.abs(cy - refCy) <= rowTol;
    });
    if (targetRow) {
      targetRow.push(box);
    } else {
      rows.push([box]);
    }
  }

  const mergedAll: RoiBox[] = [];

  for (const row of rows) {
    row.sort((a, b) => a.x - b.x);
    const mergedRow: RoiBox[] = [];

    for (const box of row) {
      const prev = mergedRow[mergedRow.length - 1];
      if (!prev) {
        mergedRow.push({ ...box });
        continue;
      }

      const gap = box.x - (prev.x + prev.w);
      const maxInternalWordGap = Math.max(18, medianH * 1.65);
      if (gap <= maxInternalWordGap) {
        const right = Math.max(prev.x + prev.w, box.x + box.w);
        const bottom = Math.max(prev.y + prev.h, box.y + box.h);
        prev.x = Math.min(prev.x, box.x);
        prev.y = Math.min(prev.y, box.y);
        prev.w = right - prev.x;
        prev.h = bottom - prev.y;
      } else {
        mergedRow.push({ ...box });
      }
    }

    mergedAll.push(...mergedRow);
  }

  return mergedAll;
}

/**
 * Produces a clean grayscale/score single-channel Mat and binary black-on-white Mat
 * according to the chosen preset.
 */
function buildBinaryBlackOnWhite(
  cv: CvRuntime,
  smoothRgb: InstanceType<CvRuntime["Mat"]>,
  options: PreprocessOptions,
  track: <T extends { delete: () => void }>(mat: T) => T
): InstanceType<CvRuntime["Mat"]> {
  const rows = smoothRgb.rows;
  const cols = smoothRgb.cols;
  const totalPixels = rows * cols;

  if (options.preset === "bright_text") {
    const textScore = track(new cv.Mat(rows, cols, cv.CV_8UC1));
    const rgbData = smoothRgb.data;
    const scoreData = textScore.data;

    for (let p = 0, i = 0; p < totalPixels; p++, i += 3) {
      const r = rgbData[i];
      const g = rgbData[i + 1];
      const b = rgbData[i + 2];
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      const sat = Math.max(r, g, b) - Math.min(r, g, b);
      scoreData[p] = clampByte(Math.round(lum - 0.65 * sat));
    }

    let baseMat = textScore;
    if (options.sharpen) {
      const blurred = track(new cv.Mat());
      cv.GaussianBlur(textScore, blurred, new cv.Size(0, 0), 1.4);
      const sharp = track(new cv.Mat());
      cv.addWeighted(textScore, 1.75, blurred, -0.75, 0, sharp);
      baseMat = sharp;
    }

    const fgMask = track(new cv.Mat());
    cv.threshold(baseMat, fgMask, 0, 255, cv.THRESH_BINARY | cv.THRESH_OTSU);

    const closeKernel = track(
      cv.getStructuringElement(cv.MORPH_RECT, new cv.Size(2, 2))
    );
    const closed = track(new cv.Mat());
    cv.morphologyEx(fgMask, closed, cv.MORPH_CLOSE, closeKernel);

    const labels = track(new cv.Mat());
    const stats = track(new cv.Mat());
    const centroids = track(new cv.Mat());
    const numLabels = cv.connectedComponentsWithStats(
      closed,
      labels,
      stats,
      centroids,
      8,
      cv.CV_32S
    );

    const keep = new Uint8Array(numLabels);
    for (let lbl = 1; lbl < numLabels; lbl++) {
      const area = stats.intAt(lbl, cv.CC_STAT_AREA);
      const w = stats.intAt(lbl, cv.CC_STAT_WIDTH);
      const h = stats.intAt(lbl, cv.CC_STAT_HEIGHT);

      const isTinyNoise = area < 10;
      const isGiantBlob = area > totalPixels * 0.03 && h > rows * 0.18;
      const isBorderLine = w > cols * 0.45 && h <= 14;

      if (!isTinyNoise && !isGiantBlob && !isBorderLine) {
        keep[lbl] = 1;
      }
    }

    const cleanBlackOnWhite = track(new cv.Mat(rows, cols, cv.CV_8UC1));
    const labelData = labels.data32S;
    const outData = cleanBlackOnWhite.data;
    for (let p = 0; p < totalPixels; p++) {
      outData[p] = keep[labelData[p]] ? 0 : 255;
    }

    return cleanBlackOnWhite;
  }

  const gray = track(new cv.Mat());
  cv.cvtColor(smoothRgb, gray, cv.COLOR_RGB2GRAY);
  if (cv.mean(gray)[0] < 135) {
    cv.bitwise_not(gray, gray);
  }

  let baseGray = gray;
  if (options.sharpen) {
    const blurred = track(new cv.Mat());
    cv.GaussianBlur(gray, blurred, new cv.Size(0, 0), 1.4);
    const sharp = track(new cv.Mat());
    cv.addWeighted(gray, 1.65, blurred, -0.65, 0, sharp);
    baseGray = sharp;
  }

  if (options.preset === "adaptive") {
    const adaptive = track(new cv.Mat());
    cv.adaptiveThreshold(
      baseGray,
      adaptive,
      255,
      cv.ADAPTIVE_THRESH_GAUSSIAN_C,
      cv.THRESH_BINARY,
      31,
      10
    );
    const closeKernel = track(
      cv.getStructuringElement(cv.MORPH_RECT, new cv.Size(2, 2))
    );
    const clean = track(new cv.Mat());
    cv.morphologyEx(adaptive, clean, cv.MORPH_CLOSE, closeKernel);
    return clean;
  }

  return baseGray;
}

/**
 * Detects individual text-line ROIs via horizontal morphological dilation,
 * crops each strip from high-res upscaled image, upscales further with Lanczos4,
 * cleans & pads each line individually, and builds a stacked preview canvas.
 */
function extractSingleLineCrops(
  cv: CvRuntime,
  smoothRgb: InstanceType<CvRuntime["Mat"]>,
  cleanBlackOnWhite: InstanceType<CvRuntime["Mat"]>,
  options: PreprocessOptions,
  track: <T extends { delete: () => void }>(mat: T) => T
): Promise<{ crops: Blob[]; stackedPreview: Blob | null }> {
  return (async () => {
    const rows = cleanBlackOnWhite.rows;
    const cols = cleanBlackOnWhite.cols;

    // Invert to white foreground for dilation
    const fg = track(new cv.Mat());
    cv.bitwise_not(cleanBlackOnWhite, fg);

    const dilateW = Math.max(12, Math.min(34, Math.round(cols * 0.018)));
    const dilateKernel = track(
      cv.getStructuringElement(cv.MORPH_RECT, new cv.Size(dilateW, 3))
    );
    const dilated = track(new cv.Mat());
    cv.morphologyEx(fg, dilated, cv.MORPH_DILATE, dilateKernel);

    const labels = track(new cv.Mat());
    const stats = track(new cv.Mat());
    const centroids = track(new cv.Mat());
    const numLabels = cv.connectedComponentsWithStats(
      dilated,
      labels,
      stats,
      centroids,
      8,
      cv.CV_32S
    );

    const rawBoxes: RoiBox[] = [];
    const minH = Math.max(10, Math.round(rows * 0.012));
    const maxH = Math.round(rows * 0.16);

    for (let lbl = 1; lbl < numLabels; lbl++) {
      const x = stats.intAt(lbl, cv.CC_STAT_LEFT);
      const y = stats.intAt(lbl, cv.CC_STAT_TOP);
      const w = stats.intAt(lbl, cv.CC_STAT_WIDTH);
      const h = stats.intAt(lbl, cv.CC_STAT_HEIGHT);

      if (h < minH || h > maxH) continue;
      if (w < Math.max(20, h * 1.1)) continue;
      if (w > cols * 0.9 && h <= 14) continue;

      rawBoxes.push({ x, y, w, h });
    }

    const mergedBoxes = mergeAndSortLineBoxes(rawBoxes);
    if (mergedBoxes.length === 0 || mergedBoxes.length > 60) {
      return { crops: [], stackedPreview: null };
    }

    const crops: Blob[] = [];
    const previewCanvases: HTMLCanvasElement[] = [];

    for (const box of mergedBoxes) {
      const padX = Math.max(8, Math.round(box.h * 0.45));
      const padY = Math.max(6, Math.round(box.h * 0.35));
      const x1 = Math.max(0, box.x - padX);
      const y1 = Math.max(0, box.y - padY);
      const x2 = Math.min(cols, box.x + box.w + padX);
      const y2 = Math.min(rows, box.y + box.h + padY);
      const cropW = x2 - x1;
      const cropH = y2 - y1;
      if (cropW <= 4 || cropH <= 4) continue;

      const roiRect = new cv.Rect(x1, y1, cropW, cropH);
      const rgbCrop = track(smoothRgb.roi(roiRect));

      // Upscale each single-line crop with Lanczos4 so character height reaches ~76px
      const targetLineH = 76;
      const lineScale = Math.max(1.5, Math.min(4, targetLineH / box.h));
      const upW = Math.round(cropW * lineScale);
      const upH = Math.round(cropH * lineScale);

      const upCrop = track(new cv.Mat());
      cv.resize(rgbCrop, upCrop, new cv.Size(upW, upH), 0, 0, cv.INTER_LANCZOS4);

      let lineMat = upCrop;
      if (options.deslant) {
        const shear = -0.22;
        const extraW = Math.ceil(Math.abs(shear) * upH);
        const warped = track(new cv.Mat());
        const M = track(
          cv.matFromArray(2, 3, cv.CV_64FC1, [1, shear, extraW, 0, 1, 0])
        );
        cv.warpAffine(
          upCrop,
          warped,
          M,
          new cv.Size(upW + extraW, upH),
          cv.INTER_CUBIC,
          cv.BORDER_REPLICATE,
          new cv.Scalar()
        );
        lineMat = warped;
      }

      // Compute clean local black-on-white binary for just this cropped line
      const cleanLine = buildBinaryBlackOnWhite(
        cv,
        lineMat,
        { ...options, preset: options.preset === "document" ? "document" : "bright_text" === options.preset ? "bright_text" : "adaptive" },
        track
      );

      const paddedLine = track(new cv.Mat());
      cv.copyMakeBorder(
        cleanLine,
        paddedLine,
        24,
        24,
        28,
        28,
        cv.BORDER_CONSTANT,
        new cv.Scalar(255, 255, 255, 255)
      );

      const { canvas, blob } = await matToCanvasAndBlob(cv, paddedLine);
      crops.push(blob);
      previewCanvases.push(canvas);
    }

    if (previewCanvases.length === 0) {
      return { crops: [], stackedPreview: null };
    }

    // Build a clean stacked visual preview showing each detected & cleaned line
    const maxW = Math.max(...previewCanvases.map((c) => c.width));
    const dividerH = 2;
    const totalH =
      previewCanvases.reduce((acc, c) => acc + c.height, 0) +
      dividerH * (previewCanvases.length - 1);

    const stackCanvas = document.createElement("canvas");
    stackCanvas.width = maxW;
    stackCanvas.height = totalH;
    const stackCtx = stackCanvas.getContext("2d");

    if (stackCtx) {
      stackCtx.fillStyle = "#ffffff";
      stackCtx.fillRect(0, 0, maxW, totalH);
      let cursorY = 0;

      previewCanvases.forEach((c, idx) => {
        stackCtx.drawImage(c, 0, cursorY);
        cursorY += c.height;
        if (idx < previewCanvases.length - 1) {
          stackCtx.fillStyle = "#cbd5e1";
          stackCtx.fillRect(0, cursorY, maxW, dividerH);
          cursorY += dividerH;
        }
      });
    }

    const stackedPreview = await new Promise<Blob | null>((resolve) =>
      stackCanvas.toBlob(resolve, "image/png")
    );

    return { crops, stackedPreview };
  })();
}

/**
 * Preprocesses an image using OpenCV.js (bicubic upscaling, bilateral denoising,
 * white-text or adaptive binarization, morphological closing, connected-component
 * icon removal, and optional per-line ROI cropping for PSM.SINGLE_LINE).
 */
export async function preprocessWithOpenCv(
  file: Blob,
  options: PreprocessOptions
): Promise<OpenCvPreprocessResult> {
  if (options.preset === "none") {
    return {
      blob: file,
      previewUrl: URL.createObjectURL(file),
      lineCrops: [],
    };
  }

  const cv = await getOpenCv();
  const bitmap = await createImageBitmap(file);
  const tracker = createMatTracker();

  try {
    const srcCanvas = document.createElement("canvas");
    srcCanvas.width = bitmap.width;
    srcCanvas.height = bitmap.height;
    const srcCtx = srcCanvas.getContext("2d");
    if (!srcCtx) {
      return {
        blob: file,
        previewUrl: URL.createObjectURL(file),
        lineCrops: [],
      };
    }
    srcCtx.drawImage(bitmap, 0, 0);
    const srcImageData = srcCtx.getImageData(0, 0, bitmap.width, bitmap.height);
    const srcRgba = tracker.track(cv.matFromImageData(srcImageData));

    const desiredScale = options.scaleMultiplier ?? 3.5;
    const targetMinWidth = Math.max(1600, bitmap.width * desiredScale);
    const rawScale =
      bitmap.width < targetMinWidth ? targetMinWidth / bitmap.width : 1;
    const maxScaleByDim = Math.min(
      3600 / Math.max(1, bitmap.width),
      3600 / Math.max(1, bitmap.height)
    );
    const scale = Math.max(1, Math.min(desiredScale, rawScale, maxScaleByDim));

    const upWidth = Math.round(bitmap.width * scale);
    const upHeight = Math.round(bitmap.height * scale);

    let workingRgba = srcRgba;
    if (scale > 1.01) {
      const resized = tracker.track(new cv.Mat());
      cv.resize(
        srcRgba,
        resized,
        new cv.Size(upWidth, upHeight),
        0,
        0,
        cv.INTER_CUBIC
      );
      workingRgba = resized;
    }

    const rgb = tracker.track(new cv.Mat());
    cv.cvtColor(workingRgba, rgb, cv.COLOR_RGBA2RGB);

    const smoothRgb = tracker.track(new cv.Mat());
    cv.bilateralFilter(rgb, smoothRgb, 5, 45, 45);

    const wholeClean = buildBinaryBlackOnWhite(
      cv,
      smoothRgb,
      options,
      tracker.track
    );

    if (options.roiLineMode) {
      const { crops, stackedPreview } = await extractSingleLineCrops(
        cv,
        smoothRgb,
        wholeClean,
        options,
        tracker.track
      );

      if (crops.length > 0 && stackedPreview) {
        return {
          blob: stackedPreview,
          previewUrl: URL.createObjectURL(stackedPreview),
          lineCrops: crops,
        };
      }
    }

    // Whole-image fallback (or when roiLineMode is disabled)
    let wholeTarget = wholeClean;
    if (options.deslant) {
      const shear = -0.22;
      const extraW = Math.ceil(Math.abs(shear) * wholeClean.rows);
      const warped = tracker.track(new cv.Mat());
      const M = tracker.track(
        cv.matFromArray(2, 3, cv.CV_64FC1, [1, shear, extraW, 0, 1, 0])
      );
      cv.warpAffine(
        wholeClean,
        warped,
        M,
        new cv.Size(wholeClean.cols + extraW, wholeClean.rows),
        cv.INTER_CUBIC,
        cv.BORDER_CONSTANT,
        new cv.Scalar(255, 255, 255, 255)
      );
      wholeTarget = warped;
    }

    const padded = tracker.track(new cv.Mat());
    cv.copyMakeBorder(
      wholeTarget,
      padded,
      28,
      28,
      28,
      28,
      cv.BORDER_CONSTANT,
      new cv.Scalar(255, 255, 255, 255)
    );

    const { blob } = await matToCanvasAndBlob(cv, padded);
    return {
      blob,
      previewUrl: URL.createObjectURL(blob),
      lineCrops: [],
    };
  } finally {
    bitmap.close();
    tracker.disposeAll();
  }
}
