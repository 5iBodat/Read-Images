"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Check,
  ClipboardPaste,
  Copy,
  Cpu,
  Download,
  Eye,
  FileText,
  ImagePlus,
  ListFilter,
  Loader2,
  RefreshCw,
  Send,
  Sparkles,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import {
  extractTextFromImage,
  OCR_LANGUAGES,
  preprocessImage,
  type ExtractionMode,
  type OcrProgress,
  type OcrResult,
  type PreprocessOptions,
  type PreprocessPreset,
} from "@/lib/ocr";
import {
  formatSetorBahanMessage,
  type SetorBahanFields,
} from "@/lib/format-setor";

type OcrEngine = "gemini" | "tesseract";
type PreviewTab = "original" | "preprocessed";

const GEMINI_MODELS = [
  { id: "gemini-3.8-flash", label: "Gemini 3.8 Flash (Rekomendasi)" },
  { id: "gemini-4-hydrogen", label: "Gemini 4 Hydrogen" },
  { id: "gemini-3.5-flash-lite", label: "Gemini 3.5 Flash-Lite (Cepat)" },
] as const;

const PREPROCESS_PRESETS: Array<{ value: PreprocessPreset; label: string }> = [
  {
    value: "bright_text",
    label: "Isolasi Teks Putih (Game UI / Ikon Berwarna)",
  },
  {
    value: "adaptive",
    label: "Adaptif Lokal (UI Gelap / Foto Berbayang)",
  },
  {
    value: "document",
    label: "Dokumen Bersih (Grayscale + Kontras)",
  },
  {
    value: "none",
    label: "Tanpa Preprocess (Gambar Asli)",
  },
];

interface ImageMeta {
  name: string;
  sizeBytes: number;
  width?: number;
  height?: number;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function getBaseFileName(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot > 0 ? name.slice(0, dot) : name;
}

async function fileToBase64Payload(
  file: File
): Promise<{ base64: string; mimeType: string }> {
  let sourceBlob: Blob = file;
  let mimeType = file.type || "image/png";

  if (file.size > 3_500_000) {
    const bitmap = await createImageBitmap(file);
    try {
      const scale = Math.min(1, 2000 / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(bitmap.width * scale);
      canvas.height = Math.round(bitmap.height * scale);
      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
        const compressed = await new Promise<Blob | null>((resolve) =>
          canvas.toBlob(resolve, "image/jpeg", 0.9)
        );
        if (compressed) {
          sourceBlob = compressed;
          mimeType = "image/jpeg";
        }
      }
    } finally {
      bitmap.close();
    }
  }

  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(new Error("Gagal membaca file gambar."));
    reader.readAsDataURL(sourceBlob);
  });

  const commaIndex = dataUrl.indexOf(",");
  const base64 = commaIndex >= 0 ? dataUrl.slice(commaIndex + 1) : dataUrl;
  return { base64, mimeType };
}

export default function OcrWorkspace() {
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [preprocessedUrl, setPreprocessedUrl] = useState<string | null>(null);
  const [previewTab, setPreviewTab] = useState<PreviewTab>("original");
  const [imageMeta, setImageMeta] = useState<ImageMeta | null>(null);

  const [engine, setEngine] = useState<OcrEngine>("tesseract");
  const [extractionMode, setExtractionMode] =
    useState<ExtractionMode>("items_only");
  const [language, setLanguage] = useState<string>("ind+eng");
  const [preprocessPreset, setPreprocessPreset] =
    useState<PreprocessPreset>("bright_text");
  const [useOpenCv, setUseOpenCv] = useState<boolean>(true);
  const [roiLineMode, setRoiLineMode] = useState<boolean>(true);
  const [sharpen, setSharpen] = useState<boolean>(true);
  const [deslant, setDeslant] = useState<boolean>(false);
  const [isGeneratingPreview, setIsGeneratingPreview] = useState<boolean>(false);
  const [geminiModel, setGeminiModel] = useState<string>("gemini-3.8-flash");

  const [isDragging, setIsDragging] = useState<boolean>(false);
  const [isProcessing, setIsProcessing] = useState<boolean>(false);
  const [progress, setProgress] = useState<OcrProgress | null>(null);
  const [ocrResult, setOcrResult] = useState<OcrResult | null>(null);
  const [rawOcrText, setRawOcrText] = useState<string>("");
  const [text, setText] = useState<string>("");
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState<boolean>(false);

  // Setor Bahan Discord template state
  const [useSetorTemplate, setUseSetorTemplate] = useState<boolean>(true);
  const [setorFields, setSetorFields] = useState<SetorBahanFields>({
    penyetor: "",
    penerima: "gudang rumah",
    kategori: "Peternakan,perkebunan,recycle",
    hargaBeli: "-",
  });
  const [normalizeItemNames, setNormalizeItemNames] = useState<boolean>(true);
  const [mergeDuplicateItems, setMergeDuplicateItems] = useState<boolean>(true);
  const [attachScreenshot, setAttachScreenshot] = useState<boolean>(true);

  const [geminiConfigured, setGeminiConfigured] = useState<boolean>(false);
  const [discordConfigured, setDiscordConfigured] = useState<boolean>(false);
  const [isSendingDiscord, setIsSendingDiscord] = useState<boolean>(false);
  const [discordStatus, setDiscordStatus] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    fetch("/api/ocr")
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { configured?: boolean } | null) => {
        if (data?.configured) {
          setGeminiConfigured(true);
          setEngine("gemini");
        }
      })
      .catch(() => {
        // Non-fatal check
      });

    fetch("/api/discord")
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { configured?: boolean } | null) => {
        if (data?.configured) {
          setDiscordConfigured(true);
        }
      })
      .catch(() => {
        // Non-fatal check
      });
  }, []);

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  useEffect(() => {
    return () => {
      if (preprocessedUrl) URL.revokeObjectURL(preprocessedUrl);
    };
  }, [preprocessedUrl]);

  const refreshPreprocessPreview = useCallback(
    async (file: File, options: PreprocessOptions) => {
      setIsGeneratingPreview(true);
      try {
        const { previewUrl: nextPreUrl } = await preprocessImage(file, options);
        setPreprocessedUrl(nextPreUrl);
      } catch {
        // Ignore preview error; OCR step reports actual issues
      } finally {
        setIsGeneratingPreview(false);
      }
    },
    []
  );

  const runOcr = useCallback(
    async (
      file: File,
      selectedEngine: OcrEngine,
      selectedMode: ExtractionMode,
      selectedLang: string,
      preprocessOpts: PreprocessOptions,
      selectedGeminiModel: string
    ) => {
      abortControllerRef.current?.abort();
      const controller = new AbortController();
      abortControllerRef.current = controller;

      setError(null);
      setDiscordStatus(null);
      setIsProcessing(true);

      try {
        if (selectedEngine === "gemini") {
          if (!geminiConfigured) {
            throw new Error(
              "GEMINI_API_KEY belum diset di .env.local atau Vercel Environment Variables."
            );
          }

          setProgress({ status: "Mengirim gambar ke AI Vision...", progress: 35 });
          const { base64, mimeType } = await fileToBase64Payload(file);
          if (controller.signal.aborted) return;

          setProgress({
            status: "AI Vision sedang membaca teks & angka...",
            progress: 70,
          });

          const res = await fetch("/api/ocr", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            signal: controller.signal,
            body: JSON.stringify({
              imageBase64: base64,
              mimeType,
              mode: selectedMode,
              languageHint: selectedLang,
              model: selectedGeminiModel,
            }),
          });

          const data = (await res.json()) as {
            text?: string;
            durationMs?: number;
            error?: string;
          };

          if (!res.ok) {
            throw new Error(
              data.error || `Gagal memproses gambar (HTTP ${res.status}).`
            );
          }

          if (controller.signal.aborted) return;
          const extracted = data.text ?? "";
          setOcrResult({
            text: extracted,
            confidence: 99,
            durationMs: data.durationMs ?? 0,
          });
          setRawOcrText(extracted);
          setText(
            useSetorTemplate
              ? formatSetorBahanMessage(extracted, setorFields, {
                  normalizeNames: normalizeItemNames,
                  mergeDuplicates: mergeDuplicateItems,
                })
              : extracted
          );
        } else {
          setProgress({ status: "Memulai proses OCR browser...", progress: 0 });
          const result = await extractTextFromImage(file, selectedLang, {
            preprocess: preprocessOpts,
            extractionMode: selectedMode,
            signal: controller.signal,
            onPreprocessedPreview: (url) => setPreprocessedUrl(url),
            onProgress: (p) => setProgress(p),
          });

          if (controller.signal.aborted) return;
          setOcrResult(result);
          setRawOcrText(result.text);
          setText(
            useSetorTemplate
              ? formatSetorBahanMessage(result.text, setorFields, {
                  normalizeNames: normalizeItemNames,
                  mergeDuplicates: mergeDuplicateItems,
                })
              : result.text
          );
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") {
          return;
        }
        const message =
          err instanceof Error
            ? err.message
            : "Gagal mengekstrak teks dari gambar.";
        setError(message);
      } finally {
        if (!controller.signal.aborted) {
          setIsProcessing(false);
          setProgress(null);
        }
      }
    },
    [
      geminiConfigured,
      mergeDuplicateItems,
      normalizeItemNames,
      setorFields,
      useSetorTemplate,
    ]
  );

  const handleSelectImage = useCallback(
    (file: File) => {
      if (!file.type.startsWith("image/")) {
        setError(
          `File "${file.name}" bukan gambar. Pilih PNG, JPG, WEBP, BMP, atau GIF.`
        );
        return;
      }

      const nextUrl = URL.createObjectURL(file);
      setImageFile(file);
      setPreviewUrl(nextUrl);
      setPreprocessedUrl(null);
      setImageMeta({
        name: file.name || `screenshot-${Date.now()}.png`,
        sizeBytes: file.size,
      });
      setOcrResult(null);
      setRawOcrText("");
      setText("");
      setCopied(false);

      const preprocessOpts: PreprocessOptions = {
        preset: preprocessPreset,
        sharpen,
        deslant,
        useOpenCv,
        roiLineMode,
      };

      if (engine === "tesseract") {
        setPreviewTab("preprocessed");
      } else {
        setPreviewTab("original");
      }

      void runOcr(
        file,
        engine,
        extractionMode,
        language,
        preprocessOpts,
        geminiModel
      );
    },
    [
      deslant,
      engine,
      extractionMode,
      geminiModel,
      language,
      preprocessPreset,
      roiLineMode,
      runOcr,
      sharpen,
      useOpenCv,
    ]
  );

  useEffect(() => {
    const onPaste = (event: ClipboardEvent) => {
      const items = event.clipboardData?.items;
      if (!items) return;

      for (const item of Array.from(items)) {
        if (item.type.startsWith("image/")) {
          const blob = item.getAsFile();
          if (blob) {
            event.preventDefault();
            const ext = item.type.split("/")[1]?.split(";")[0] || "png";
            const pastedFile = new File(
              [blob],
              blob.name && blob.name !== "image.png"
                ? blob.name
                : `clipboard-${Date.now()}.${ext}`,
              { type: item.type }
            );
            handleSelectImage(pastedFile);
            return;
          }
        }
      }
    };

    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [handleSelectImage]);

  const handlePasteFromClipboardButton = async () => {
    setError(null);
    if (!navigator.clipboard?.read) {
      setError(
        "Browser tidak mendukung tombol Paste Clipboard. Gunakan Ctrl+V langsung di halaman ini."
      );
      return;
    }

    try {
      const items = await navigator.clipboard.read();
      for (const item of items) {
        const imageType = item.types.find((t) => t.startsWith("image/"));
        if (imageType) {
          const blob = await item.getType(imageType);
          const ext = imageType.split("/")[1] || "png";
          const file = new File([blob], `clipboard-${Date.now()}.${ext}`, {
            type: imageType,
          });
          handleSelectImage(file);
          return;
        }
      }
      setError(
        "Tidak ada gambar di clipboard. Copy/screenshot gambar dulu lalu coba lagi."
      );
    } catch {
      setError(
        "Izin clipboard ditolak browser. Cukup tekan Ctrl+V (atau Cmd+V) langsung di halaman ini."
      );
    }
  };

  const handleDrop = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    setIsDragging(false);

    const file = event.dataTransfer.files?.[0];
    if (file) {
      handleSelectImage(file);
    }
  };

  const handleClear = () => {
    abortControllerRef.current?.abort();
    setImageFile(null);
    setPreviewUrl(null);
    setPreprocessedUrl(null);
    setPreviewTab("original");
    setImageMeta(null);
    setIsProcessing(false);
    setProgress(null);
    setOcrResult(null);
    setRawOcrText("");
    setText("");
    setError(null);
    setDiscordStatus(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const handlePreprocessSettingChange = (next: Partial<PreprocessOptions>) => {
    const nextPreset = next.preset ?? preprocessPreset;
    const nextSharpen = next.sharpen ?? sharpen;
    const nextDeslant = next.deslant ?? deslant;
    const nextOpenCv = next.useOpenCv ?? useOpenCv;
    const nextRoiLineMode = next.roiLineMode ?? roiLineMode;

    if (next.preset !== undefined) setPreprocessPreset(next.preset);
    if (next.sharpen !== undefined) setSharpen(next.sharpen);
    if (next.deslant !== undefined) setDeslant(next.deslant);
    if (next.useOpenCv !== undefined) setUseOpenCv(next.useOpenCv);
    if (next.roiLineMode !== undefined) setRoiLineMode(next.roiLineMode);

    if (imageFile) {
      setPreviewTab("preprocessed");
      void refreshPreprocessPreview(imageFile, {
        preset: nextPreset,
        sharpen: nextSharpen,
        deslant: nextDeslant,
        useOpenCv: nextOpenCv,
        roiLineMode: nextRoiLineMode,
      });
    }
  };

  const applyTemplateToText = (
    nextEnabled: boolean,
    nextFields: SetorBahanFields,
    nextNormalize: boolean,
    nextMerge: boolean
  ) => {
    if (!rawOcrText) return;
    setText(
      nextEnabled
        ? formatSetorBahanMessage(rawOcrText, nextFields, {
            normalizeNames: nextNormalize,
            mergeDuplicates: nextMerge,
          })
        : rawOcrText
    );
  };

  const handleSetorFieldChange = (
    field: keyof SetorBahanFields,
    value: string
  ) => {
    const nextFields = { ...setorFields, [field]: value };
    setSetorFields(nextFields);
    applyTemplateToText(
      useSetorTemplate,
      nextFields,
      normalizeItemNames,
      mergeDuplicateItems
    );
  };

  const handleCopy = async () => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError("Gagal menyalin ke clipboard.");
    }
  };

  const handleDownloadTxt = () => {
    if (!text) return;
    const baseName = imageMeta ? getBaseFileName(imageMeta.name) : "hasil-ocr";
    const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${baseName}.txt`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const handleSendToDiscord = async () => {
    if (!text.trim()) return;

    if (!discordConfigured) {
      setDiscordStatus({
        type: "error",
        message:
          "DISCORD_WEBHOOK_URL belum diset di .env.local atau Vercel Environment Variables.",
      });
      return;
    }

    setIsSendingDiscord(true);
    setDiscordStatus(null);

    try {
      const baseName = imageMeta
        ? getBaseFileName(imageMeta.name)
        : "ocr-result";

      let response: Response;
      if (attachScreenshot && imageFile) {
        const formData = new FormData();
        formData.append("text", text);
        formData.append("fileName", baseName);
        formData.append("rawCodeBlock", String(useSetorTemplate));
        formData.append("image", imageFile, imageFile.name || "inventory.png");

        response = await fetch("/api/discord", {
          method: "POST",
          body: formData,
        });
      } else {
        response = await fetch("/api/discord", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            text,
            fileName: baseName,
            rawCodeBlock: useSetorTemplate,
          }),
        });
      }

      const data = (await response.json()) as { ok?: boolean; error?: string };
      if (!response.ok) {
        setDiscordStatus({
          type: "error",
          message: data.error || "Gagal mengirim ke Discord.",
        });
        return;
      }

      setDiscordStatus({
        type: "success",
        message: "Teks berhasil dikirim ke channel Discord!",
      });
    } catch {
      setDiscordStatus({
        type: "error",
        message: "Terjadi kesalahan jaringan saat menghubungi API Discord.",
      });
    } finally {
      setIsSendingDiscord(false);
    }
  };

  const charCount = text.length;
  const wordCount = text.trim() ? text.trim().split(/\s+/).length : 0;
  const activePreviewSrc =
    previewTab === "preprocessed" && preprocessedUrl
      ? preprocessedUrl
      : previewUrl;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <header className="border-b border-slate-200/80 bg-white/80 backdrop-blur-md dark:border-slate-800/80 dark:bg-slate-900/80">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm">
              <FileText className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-lg font-semibold tracking-tight sm:text-xl">
                Image to Plain Text
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Ekstrak teks, daftar bahan, atau angka dari screenshot & gambar
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span
              className={`rounded-full border px-2.5 py-1 font-medium ${
                geminiConfigured
                  ? "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/60 dark:text-emerald-300"
                  : "border-slate-200 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
              }`}
            >
              AI Vision: {geminiConfigured ? "Aktif (.env)" : "Belum diset"}
            </span>
            <span
              className={`rounded-full border px-2.5 py-1 font-medium ${
                discordConfigured
                  ? "border-indigo-200 bg-indigo-50 text-indigo-700 dark:border-indigo-900/60 dark:bg-indigo-950/60 dark:text-indigo-300"
                  : "border-slate-200 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
              }`}
            >
              Discord: {discordConfigured ? "Aktif (.env)" : "Belum diset"}
            </span>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8">
        {error && (
          <div className="mb-6 flex items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
            <span>{error}</span>
            <button
              type="button"
              onClick={() => setError(null)}
              className="rounded p-1 hover:bg-red-100 dark:hover:bg-red-900/50"
              aria-label="Tutup pesan error"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        <div className="grid gap-6 lg:grid-cols-2">
          {/* Left column: Image input, engine & options */}
          <section className="flex flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                1. Sumber Gambar
              </h2>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handlePasteFromClipboardButton}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                >
                  <ClipboardPaste className="h-3.5 w-3.5" />
                  Paste Clipboard
                </button>
                {previewUrl && (
                  <button
                    type="button"
                    onClick={handleClear}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 transition hover:border-red-200 hover:bg-red-50 hover:text-red-600 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Reset
                  </button>
                )}
              </div>
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) handleSelectImage(file);
              }}
            />

            {!previewUrl ? (
              <div
                role="button"
                tabIndex={0}
                onClick={() => fileInputRef.current?.click()}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    fileInputRef.current?.click();
                  }
                }}
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={(e) => {
                  e.preventDefault();
                  setIsDragging(false);
                }}
                onDrop={handleDrop}
                className={`flex min-h-[280px] flex-1 cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed p-6 text-center transition ${
                  isDragging
                    ? "border-indigo-500 bg-indigo-50/70 dark:bg-indigo-950/30"
                    : "border-slate-300 bg-slate-50/60 hover:border-indigo-400 hover:bg-slate-100/60 dark:border-slate-700 dark:bg-slate-950/40 dark:hover:border-indigo-500"
                }`}
              >
                <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-indigo-100 text-indigo-600 dark:bg-indigo-950 dark:text-indigo-300">
                  <ImagePlus className="h-7 w-7" />
                </div>
                <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                  Seret & lepas gambar ke sini
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  atau klik untuk memilih file dari perangkat
                </p>
                <div className="mt-4 flex flex-wrap items-center justify-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <span className="inline-flex items-center gap-1 rounded-md bg-white px-2.5 py-1 font-medium shadow-xs ring-1 ring-slate-200 dark:bg-slate-800 dark:ring-slate-700">
                    <Upload className="h-3 w-3" /> PNG, JPG, WEBP
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-md bg-white px-2.5 py-1 font-medium shadow-xs ring-1 ring-slate-200 dark:bg-slate-800 dark:ring-slate-700">
                    <kbd className="font-mono">Ctrl+V</kbd> Paste Screenshot
                  </span>
                </div>
              </div>
            ) : (
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={(e) => {
                  e.preventDefault();
                  setIsDragging(false);
                }}
                onDrop={handleDrop}
                className={`relative flex min-h-[280px] flex-1 flex-col items-center justify-between overflow-hidden rounded-xl border p-3 transition ${
                  isDragging
                    ? "border-indigo-500 bg-indigo-50/50 dark:bg-indigo-950/30"
                    : "border-slate-200 bg-slate-100/70 dark:border-slate-800 dark:bg-slate-950"
                }`}
              >
                {engine === "tesseract" && (
                  <div className="mb-2 flex w-full items-center justify-between gap-2">
                    <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 text-[11px] font-medium dark:border-slate-700 dark:bg-slate-900">
                      <button
                        type="button"
                        onClick={() => setPreviewTab("original")}
                        className={`rounded-md px-2.5 py-1 transition ${
                          previewTab === "original"
                            ? "bg-indigo-600 text-white"
                            : "text-slate-600 hover:text-slate-900 dark:text-slate-300"
                        }`}
                      >
                        Gambar Asli
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setPreviewTab("preprocessed");
                          if (!preprocessedUrl && imageFile) {
                            void refreshPreprocessPreview(imageFile, {
                              preset: preprocessPreset,
                              sharpen,
                              deslant,
                              useOpenCv,
                              roiLineMode,
                            });
                          }
                        }}
                        className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 transition ${
                          previewTab === "preprocessed"
                            ? "bg-indigo-600 text-white"
                            : "text-slate-600 hover:text-slate-900 dark:text-slate-300"
                        }`}
                      >
                        <Eye className="h-3 w-3" />
                        Hasil Preprocess
                        {isGeneratingPreview && (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        )}
                      </button>
                    </div>
                  </div>
                )}

                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={activePreviewSrc ?? previewUrl}
                  alt={imageMeta?.name || "Preview gambar OCR"}
                  onLoad={(e) => {
                    if (previewTab !== "original") return;
                    const img = e.currentTarget;
                    setImageMeta((prev) =>
                      prev
                        ? {
                            ...prev,
                            width: img.naturalWidth,
                            height: img.naturalHeight,
                          }
                        : prev
                    );
                  }}
                  className="max-h-[300px] w-auto rounded-lg object-contain shadow-xs"
                />

                {imageMeta && (
                  <div className="mt-3 flex flex-wrap items-center justify-center gap-2 text-xs text-slate-600 dark:text-slate-400">
                    <span className="max-w-[200px] truncate font-medium">
                      {imageMeta.name}
                    </span>
                    <span>•</span>
                    <span>{formatBytes(imageMeta.sizeBytes)}</span>
                    {imageMeta.width && imageMeta.height && (
                      <>
                        <span>•</span>
                        <span>
                          {imageMeta.width}×{imageMeta.height} px
                        </span>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="ml-1 font-medium text-indigo-600 hover:underline dark:text-indigo-400"
                    >
                      Ganti gambar
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Engine & Extraction Settings */}
            <div className="mt-4 flex flex-col gap-3 rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950/60">
              <div>
                <span className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Engine Pembaca Teks
                </span>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={isProcessing}
                    onClick={() => {
                      setEngine("gemini");
                      setPreviewTab("original");
                    }}
                    className={`flex items-center justify-center gap-1.5 rounded-lg border px-2.5 py-2 text-xs font-semibold transition ${
                      engine === "gemini"
                        ? "border-indigo-600 bg-indigo-600 text-white shadow-xs"
                        : "border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                    }`}
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    AI Vision (Akurat)
                  </button>
                  <button
                    type="button"
                    disabled={isProcessing}
                    onClick={() => {
                      setEngine("tesseract");
                      if (imageFile && !preprocessedUrl) {
                        void refreshPreprocessPreview(imageFile, {
                          preset: preprocessPreset,
                          sharpen,
                          deslant,
                          useOpenCv,
                          roiLineMode,
                        });
                      }
                    }}
                    className={`flex items-center justify-center gap-1.5 rounded-lg border px-2.5 py-2 text-xs font-semibold transition ${
                      engine === "tesseract"
                        ? "border-indigo-600 bg-indigo-600 text-white shadow-xs"
                        : "border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                    }`}
                  >
                    <Cpu className="h-3.5 w-3.5" />
                    Tesseract (Tanpa Key)
                  </button>
                </div>
              </div>

              <div>
                <span className="mb-1.5 flex items-center gap-1 text-xs font-medium text-slate-600 dark:text-slate-300">
                  <ListFilter className="h-3.5 w-3.5" />
                  Format Output
                </span>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={isProcessing}
                    onClick={() => setExtractionMode("items_only")}
                    className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
                      extractionMode === "items_only"
                        ? "border-indigo-500 bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-200"
                        : "border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                    }`}
                  >
                    Nama Bahan & Angka
                  </button>
                  <button
                    type="button"
                    disabled={isProcessing}
                    onClick={() => setExtractionMode("all_text")}
                    className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
                      extractionMode === "all_text"
                        ? "border-indigo-500 bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-200"
                        : "border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                    }`}
                  >
                    Semua Teks Biasa
                  </button>
                </div>
              </div>

              {engine === "gemini" ? (
                <div className="space-y-2 border-t border-slate-200/80 pt-2.5 dark:border-slate-800">
                  <label className="flex flex-col gap-1 text-xs font-medium text-slate-600 dark:text-slate-300">
                    <span>Model Gemini (Free Tier)</span>
                    <select
                      value={geminiModel}
                      onChange={(e) => setGeminiModel(e.target.value)}
                      disabled={isProcessing}
                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                    >
                      {GEMINI_MODELS.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.label}
                        </option>
                      ))}
                    </select>
                  </label>

                  {!geminiConfigured && (
                    <p className="rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-2 text-xs text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
                      <code className="font-mono">GEMINI_API_KEY</code> belum diset di{" "}
                      <code className="font-mono">.env.local</code> (lokal) atau Vercel Environment Variables.
                    </p>
                  )}
                </div>
              ) : (
                <div className="space-y-2.5 border-t border-slate-200/80 pt-2.5 dark:border-slate-800">
                  <div className="grid gap-2.5 sm:grid-cols-2">
                    <label className="flex flex-col gap-1 text-xs font-medium text-slate-600 dark:text-slate-300">
                      <span>Preprocess Gambar</span>
                      <select
                        value={preprocessPreset}
                        onChange={(e) =>
                          handlePreprocessSettingChange({
                            preset: e.target.value as PreprocessPreset,
                          })
                        }
                        disabled={isProcessing}
                        className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-900 focus:border-indigo-500 focus:outline-none disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                      >
                        {PREPROCESS_PRESETS.map((p) => (
                          <option key={p.value} value={p.value}>
                            {p.label}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="flex flex-col gap-1 text-xs font-medium text-slate-600 dark:text-slate-300">
                      <span>Bahasa Teks</span>
                      <select
                        value={language}
                        onChange={(e) => setLanguage(e.target.value)}
                        disabled={isProcessing}
                        className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-900 focus:border-indigo-500 focus:outline-none disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                      >
                        {OCR_LANGUAGES.map((lang) => (
                          <option key={lang.code} value={lang.code}>
                            {lang.label}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>

                  <div className="flex flex-wrap gap-x-4 gap-y-2">
                    <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
                      <input
                        type="checkbox"
                        checked={useOpenCv}
                        onChange={(e) =>
                          handlePreprocessSettingChange({
                            useOpenCv: e.target.checked,
                          })
                        }
                        disabled={isProcessing || preprocessPreset === "none"}
                        className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                      />
                      <span className="font-medium">
                        Gunakan OpenCV.js (bicubic + denoise + hapus ikon)
                      </span>
                    </label>

                    <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
                      <input
                        type="checkbox"
                        checked={roiLineMode}
                        onChange={(e) =>
                          handlePreprocessSettingChange({
                            roiLineMode: e.target.checked,
                          })
                        }
                        disabled={
                          isProcessing ||
                          preprocessPreset === "none" ||
                          !useOpenCv
                        }
                        className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                      />
                      <span className="font-medium">
                        Crop per baris label (ROI + Single Line)
                      </span>
                    </label>

                    <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
                      <input
                        type="checkbox"
                        checked={sharpen}
                        onChange={(e) =>
                          handlePreprocessSettingChange({
                            sharpen: e.target.checked,
                          })
                        }
                        disabled={isProcessing || preprocessPreset === "none"}
                        className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                      />
                      <span className="font-medium">Tajamkan huruf</span>
                    </label>

                    <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
                      <input
                        type="checkbox"
                        checked={deslant}
                        onChange={(e) =>
                          handlePreprocessSettingChange({
                            deslant: e.target.checked,
                          })
                        }
                        disabled={isProcessing || preprocessPreset === "none"}
                        className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                      />
                      <span className="font-medium">
                        Luruskan teks miring (italic)
                      </span>
                    </label>
                  </div>
                </div>
              )}

              {imageFile && (
                <button
                  type="button"
                  disabled={
                    isProcessing || (engine === "gemini" && !geminiConfigured)
                  }
                  onClick={() =>
                    void runOcr(
                      imageFile,
                      engine,
                      extractionMode,
                      language,
                      {
                        preset: preprocessPreset,
                        sharpen,
                        deslant,
                        useOpenCv,
                        roiLineMode,
                      },
                      geminiModel
                    )
                  }
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {isProcessing ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      Sedang Memproses...
                    </>
                  ) : (
                    <>
                      <RefreshCw className="h-3.5 w-3.5" />
                      Ekstrak Teks Ulang
                    </>
                  )}
                </button>
              )}
            </div>
          </section>

          {/* Right column: Plain text output */}
          <section className="flex flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                  2. Hasil Plain Text
                </h2>
                {ocrResult && !isProcessing && (
                  <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                    {engine === "gemini"
                      ? "AI Vision"
                      : `Akurasi ~${ocrResult.confidence}%`}{" "}
                    • {(ocrResult.durationMs / 1000).toFixed(1)} dtk
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  disabled={!text}
                  onClick={handleCopy}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-45 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                >
                  {copied ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-600" />
                      Tersalin
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      Copy
                    </>
                  )}
                </button>

                <button
                  type="button"
                  disabled={!text}
                  onClick={handleDownloadTxt}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-45 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                >
                  <Download className="h-3.5 w-3.5" />
                  .TXT
                </button>

                <button
                  type="button"
                  disabled={!text.trim() || isSendingDiscord || !discordConfigured}
                  title={
                    discordConfigured
                      ? "Kirim hasil ke Discord"
                      : "Set DISCORD_WEBHOOK_URL di .env.local atau Vercel"
                  }
                  onClick={handleSendToDiscord}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#5865F2] px-2.5 py-1.5 text-xs font-medium text-white transition hover:bg-[#4752C4] disabled:cursor-not-allowed disabled:opacity-45"
                >
                  {isSendingDiscord ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Send className="h-3.5 w-3.5" />
                  )}
                  Kirim Discord
                </button>
              </div>
            </div>

            {isProcessing && progress && (
              <div className="mb-3 rounded-xl border border-indigo-200 bg-indigo-50/60 p-3 dark:border-indigo-900/60 dark:bg-indigo-950/30">
                <div className="mb-1.5 flex items-center justify-between text-xs font-medium text-indigo-900 dark:text-indigo-200">
                  <span className="flex items-center gap-1.5">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    {progress.status}
                  </span>
                  <span>{progress.progress}%</span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-indigo-200/70 dark:bg-indigo-900/50">
                  <div
                    className="h-full rounded-full bg-indigo-600 transition-all duration-200"
                    style={{ width: `${progress.progress}%` }}
                  />
                </div>
              </div>
            )}

            {discordStatus && (
              <div
                className={`mb-3 flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs ${
                  discordStatus.type === "success"
                    ? "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300"
                    : "border-red-200 bg-red-50 text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
                }`}
              >
                <span>{discordStatus.message}</span>
                <button
                  type="button"
                  onClick={() => setDiscordStatus(null)}
                  className="rounded p-0.5 hover:opacity-75"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            {/* Setor Bahan Discord Template */}
            <div className="mb-3 rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/60">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-100">
                  <input
                    type="checkbox"
                    checked={useSetorTemplate}
                    onChange={(e) => {
                      const next = e.target.checked;
                      setUseSetorTemplate(next);
                      applyTemplateToText(
                        next,
                        setorFields,
                        normalizeItemNames,
                        mergeDuplicateItems
                      );
                    }}
                    className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                  />
                  Format Setor Bahan (Discord)
                </label>

                <label className="flex cursor-pointer items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={attachScreenshot}
                    onChange={(e) => setAttachScreenshot(e.target.checked)}
                    className="h-3.5 w-3.5 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                  />
                  Lampirkan screenshot
                </label>
              </div>

              {useSetorTemplate && (
                <div className="mt-2.5 space-y-2 border-t border-slate-200/80 pt-2.5 dark:border-slate-800">
                  <div className="grid gap-2 sm:grid-cols-2">
                    <input
                      type="text"
                      value={setorFields.penyetor}
                      onChange={(e) =>
                        handleSetorFieldChange("penyetor", e.target.value)
                      }
                      placeholder="Nama penyetor (misal: steven)"
                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                    />
                    <input
                      type="text"
                      value={setorFields.penerima}
                      onChange={(e) =>
                        handleSetorFieldChange("penerima", e.target.value)
                      }
                      placeholder="Nama penerima (misal: gudang rumah)"
                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                    />
                    <input
                      type="text"
                      value={setorFields.kategori}
                      onChange={(e) =>
                        handleSetorFieldChange("kategori", e.target.value)
                      }
                      placeholder="Kategori (Peternakan,perkebunan,recycle)"
                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                    />
                    <input
                      type="text"
                      value={setorFields.hargaBeli}
                      onChange={(e) =>
                        handleSetorFieldChange("hargaBeli", e.target.value)
                      }
                      placeholder="Harga Beli (default: -)"
                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                    />
                  </div>

                  <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-slate-600 dark:text-slate-300">
                    <label className="flex cursor-pointer items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={normalizeItemNames}
                        onChange={(e) => {
                          const next = e.target.checked;
                          setNormalizeItemNames(next);
                          applyTemplateToText(
                            useSetorTemplate,
                            setorFields,
                            next,
                            mergeDuplicateItems
                          );
                        }}
                        className="h-3.5 w-3.5 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                      />
                      Rapikan nama bahan (jahe, padi, batu bersih, dll.)
                    </label>
                    <label className="flex cursor-pointer items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={mergeDuplicateItems}
                        onChange={(e) => {
                          const next = e.target.checked;
                          setMergeDuplicateItems(next);
                          applyTemplateToText(
                            useSetorTemplate,
                            setorFields,
                            normalizeItemNames,
                            next
                          );
                        }}
                        className="h-3.5 w-3.5 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                      />
                      Gabungkan item sama (mis. 2 slot mangga)
                    </label>
                  </div>
                </div>
              )}
            </div>

            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={
                isProcessing
                  ? "Sedang membaca teks dari gambar..."
                  : extractionMode === "items_only"
                    ? "Hasil nama bahan & angkanya akan muncul rapi per baris di sini (misal: Batu Be...: 700)."
                    : "Hasil plain text akan muncul di sini setelah gambar dimasukkan."
              }
              spellCheck={false}
              className="min-h-[380px] w-full flex-1 resize-y rounded-xl border border-slate-200 bg-slate-50/70 p-4 font-mono text-sm leading-relaxed text-slate-900 placeholder:font-sans placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none dark:border-slate-800 dark:bg-slate-950 dark:text-slate-100 dark:focus:bg-slate-950"
            />

            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span>
                {wordCount} kata • {charCount} karakter
              </span>
              <span>
                {engine === "gemini"
                  ? "Diproses via AI Vision (Gemini Free Tier)"
                  : "Diproses 100% lokal di browser"}
              </span>
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}
