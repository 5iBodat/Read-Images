import { NextResponse } from "next/server";

const ALLOWED_MODELS = new Set([
  "gemini-3.8-flash",
  "gemini-4-hydrogen",
  "gemini-3.5-flash-lite",
]);

const OPENROUTER_MODEL_MAP: Record<string, string> = {
  "gemini-3.8-flash": "google/gemini-3.8-flash",
  "gemini-4-hydrogen": "google/gemini-4-hydrogen",
  "gemini-3.5-flash-lite": "google/gemini-3.5-flash-lite",
};

const ALLOWED_MIME_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
  "image/bmp",
]);

const MAX_BASE64_LENGTH = 5_600_000; // ~4.2 MB binary, safe under Vercel body limit
const PROVIDER_TIMEOUT_MS = 25_000;

type OcrProvider = "gemini" | "openrouter";

interface GeminiOcrRequest {
  imageBase64?: string;
  mimeType?: string;
  mode?: "all_text" | "items_only";
  languageHint?: string;
  model?: string;
}

interface GeminiApiResponse {
  candidates?: Array<{
    content?: {
      parts?: Array<{ text?: string }>;
    };
  }>;
  error?: {
    message?: string;
    code?: number;
  };
}

interface OpenRouterApiResponse {
  choices?: Array<{
    message?: {
      content?: string | Array<{ type?: string; text?: string }>;
    };
  }>;
  error?: {
    message?: string;
    code?: number | string;
  };
}

interface ProviderAttemptResult {
  ok: boolean;
  text: string;
  status: number;
  retryable: boolean;
  errorMessage: string;
}

function buildPrompt(
  mode: "all_text" | "items_only",
  languageHint?: string
): string {
  const langClause = languageHint
    ? ` Expected language context: ${languageHint}.`
    : "";

  if (mode === "items_only") {
    return (
      "Extract ONLY the item/material names and their numeric quantities from this image." +
      " Read in natural grid/reading order (top-to-bottom, left-to-right)." +
      " Format each entry on a separate line strictly as: Name: Number" +
      " (for example, if an item says 'Batu Be... x700', output 'Batu Be...: 700';" +
      " omit the 'x' prefix before numbers, keep '...' if the name is visibly truncated)." +
      " If a truncated meat item starts with 'Daging', check the item icon above it and label it 'Daging Ayam' (chicken/poultry) or 'Daging Sapi' (red beef/steak) when visually clear." +
      " Ignore all icons, illustrations, borders, headers, and empty slots." +
      " Output ONLY plain text lines—no markdown, no bullets, no code fences, and no explanation." +
      langClause
    );
  }

  return (
    "Transcribe all visible text from this image accurately as plain text in natural reading order." +
    " Preserve line breaks cleanly." +
    " Output ONLY the extracted plain text—no markdown formatting, no code fences, and no extra commentary." +
    langClause
  );
}

function cleanExtractedText(raw: string): string {
  return raw
    .replace(/^```(?:text|plaintext)?\s*\n?/i, "")
    .replace(/\n?```\s*$/i, "")
    .trim();
}

function isHighDemandOrTransient(status: number, message: string): boolean {
  if (
    status === 408 ||
    status === 429 ||
    status === 500 ||
    status === 502 ||
    status === 503 ||
    status === 504
  ) {
    return true;
  }

  return /high demand|overload|rate[- ]?limit|quota|resource_exhausted|unavailable|too many requests|capacity|try again|timeout/i.test(
    message
  );
}

async function callGeminiDirect(params: {
  apiKey: string;
  model: string;
  prompt: string;
  mimeType: string;
  imageBase64: string;
}): Promise<ProviderAttemptResult> {
  const { apiKey, model, prompt, mimeType, imageBase64 } = params;

  let res: Response;
  try {
    res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey,
        },
        signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
        body: JSON.stringify({
          contents: [
            {
              parts: [
                { text: prompt },
                {
                  inline_data: {
                    mime_type: mimeType,
                    data: imageBase64,
                  },
                },
              ],
            },
          ],
          generationConfig: {
            temperature: 0,
          },
        }),
      }
    );
  } catch {
    return {
      ok: false,
      text: "",
      status: 502,
      retryable: true,
      errorMessage: "Koneksi ke layanan OCR gagal atau timeout.",
    };
  }

  const payload = (await res.json().catch(() => ({}))) as GeminiApiResponse;
  if (!res.ok) {
    const apiMessage = payload.error?.message || `HTTP ${res.status}`;
    return {
      ok: false,
      text: "",
      status: res.status,
      retryable: isHighDemandOrTransient(res.status, apiMessage),
      errorMessage: apiMessage,
    };
  }

  const textParts =
    payload.candidates?.[0]?.content?.parts
      ?.map((part) => part.text ?? "")
      .join("") ?? "";

  return {
    ok: true,
    text: cleanExtractedText(textParts),
    status: 200,
    retryable: false,
    errorMessage: "",
  };
}

async function callOpenRouter(params: {
  apiKey: string;
  model: string;
  prompt: string;
  mimeType: string;
  imageBase64: string;
}): Promise<ProviderAttemptResult> {
  const { apiKey, model, prompt, mimeType, imageBase64 } = params;
  const openRouterModel =
    process.env.OPENROUTER_MODEL?.trim() ||
    OPENROUTER_MODEL_MAP[model] ||
    "google/gemini-3.8-flash";

  let res: Response;
  try {
    res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        "X-Title": "Rockfeller Deposit",
      },
      signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
      body: JSON.stringify({
        model: openRouterModel,
        temperature: 0,
        messages: [
          {
            role: "user",
            content: [
              { type: "text", text: prompt },
              {
                type: "image_url",
                image_url: {
                  url: `data:${mimeType};base64,${imageBase64}`,
                },
              },
            ],
          },
        ],
      }),
    });
  } catch {
    return {
      ok: false,
      text: "",
      status: 502,
      retryable: true,
      errorMessage: "Koneksi ke layanan OCR cadangan gagal atau timeout.",
    };
  }

  const payload = (await res.json().catch(() => ({}))) as OpenRouterApiResponse;
  if (!res.ok) {
    const apiMessage = payload.error?.message || `HTTP ${res.status}`;
    return {
      ok: false,
      text: "",
      status: res.status,
      retryable: isHighDemandOrTransient(res.status, apiMessage),
      errorMessage: apiMessage,
    };
  }

  const rawContent = payload.choices?.[0]?.message?.content;
  const contentText =
    typeof rawContent === "string"
      ? rawContent
      : Array.isArray(rawContent)
        ? rawContent.map((part) => part.text ?? "").join("")
        : "";

  return {
    ok: true,
    text: cleanExtractedText(contentText),
    status: 200,
    retryable: false,
    errorMessage: "",
  };
}

function getProviderOrder(
  geminiKey: string,
  openRouterKey: string
): OcrProvider[] {
  const primary = process.env.OCR_PRIMARY_PROVIDER?.trim().toLowerCase();
  const preferredOrder: OcrProvider[] =
    primary === "openrouter"
      ? ["openrouter", "gemini"]
      : ["gemini", "openrouter"];

  return preferredOrder.filter((provider) =>
    provider === "gemini" ? Boolean(geminiKey) : Boolean(openRouterKey)
  );
}

export async function GET() {
  const configured = Boolean(
    process.env.GEMINI_API_KEY?.trim() ||
      process.env.OPENROUTER_API_KEY?.trim()
  );
  return NextResponse.json({ configured });
}

export async function POST(request: Request) {
  const startedAt = performance.now();

  const geminiKey = process.env.GEMINI_API_KEY?.trim() ?? "";
  const openRouterKey = process.env.OPENROUTER_API_KEY?.trim() ?? "";
  const providers = getProviderOrder(geminiKey, openRouterKey);

  if (providers.length === 0) {
    return NextResponse.json(
      {
        error:
          "API key AI Vision belum diset di environment (.env.local atau Vercel Environment Variables).",
      },
      { status: 503 }
    );
  }

  let body: GeminiOcrRequest;
  try {
    body = (await request.json()) as GeminiOcrRequest;
  } catch {
    return NextResponse.json(
      { error: "Request JSON tidak valid." },
      { status: 400 }
    );
  }

  const mimeType =
    typeof body.mimeType === "string" ? body.mimeType.trim().toLowerCase() : "";
  if (!ALLOWED_MIME_TYPES.has(mimeType)) {
    return NextResponse.json(
      { error: `Format gambar "${mimeType || "unknown"}" tidak didukung.` },
      { status: 400 }
    );
  }

  const imageBase64 =
    typeof body.imageBase64 === "string" ? body.imageBase64.trim() : "";
  if (!imageBase64 || imageBase64.length > MAX_BASE64_LENGTH) {
    return NextResponse.json(
      {
        error:
          "Ukuran gambar kosong atau terlalu besar (maksimal ~4 MB untuk mode AI Vision).",
      },
      { status: 400 }
    );
  }

  const model =
    typeof body.model === "string" && ALLOWED_MODELS.has(body.model)
      ? body.model
      : "gemini-3.8-flash";

  const mode = body.mode === "items_only" ? "items_only" : "all_text";
  const prompt = buildPrompt(mode, body.languageHint);

  let lastFailure: ProviderAttemptResult | null = null;

  for (let i = 0; i < providers.length; i++) {
    const provider = providers[i];
    const hasFallback = i < providers.length - 1;

    const attempt =
      provider === "gemini"
        ? await callGeminiDirect({
            apiKey: geminiKey,
            model,
            prompt,
            mimeType,
            imageBase64,
          })
        : await callOpenRouter({
            apiKey: openRouterKey,
            model,
            prompt,
            mimeType,
            imageBase64,
          });

    if (attempt.ok) {
      return NextResponse.json({
        text: attempt.text,
        durationMs: Math.round(performance.now() - startedAt),
      });
    }

    lastFailure = attempt;

    // Silently continue to the fallback provider on high demand or provider errors
    if (hasFallback && (attempt.retryable || attempt.status !== 400)) {
      continue;
    }

    break;
  }

  const status = lastFailure?.status ?? 502;
  if (lastFailure?.retryable || status === 429 || status === 503) {
    return NextResponse.json(
      {
        error:
          "Layanan AI Vision sedang sibuk (high demand). Silakan coba beberapa saat lagi.",
      },
      { status: status === 429 ? 429 : 503 }
    );
  }

  return NextResponse.json(
    {
      error: "Gagal memproses gambar dengan AI Vision. Silakan coba lagi.",
    },
    { status: status >= 400 && status < 500 ? status : 502 }
  );
}
