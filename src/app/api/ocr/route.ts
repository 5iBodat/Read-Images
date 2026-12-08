import { NextResponse } from "next/server";

const ALLOWED_MODELS = new Set([
  "gemini-3.8-flash",
  "gemini-4-hydrogen",
  "gemini-3.5-flash-lite",
]);

const ALLOWED_MIME_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
  "image/bmp",
]);

const MAX_BASE64_LENGTH = 5_600_000; // ~4.2 MB binary, safe under Vercel body limit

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

function buildPrompt(mode: "all_text" | "items_only", languageHint?: string): string {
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

export async function GET() {
  const configured = Boolean(process.env.GEMINI_API_KEY?.trim());
  return NextResponse.json({ configured });
}

export async function POST(request: Request) {
  const startedAt = performance.now();

  const apiKey = process.env.GEMINI_API_KEY?.trim() ?? "";
  if (!apiKey) {
    return NextResponse.json(
      {
        error:
          "GEMINI_API_KEY belum diset di environment (.env.local atau Vercel Environment Variables).",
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

  let geminiRes: Response;
  try {
    geminiRes = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey,
        },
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
    return NextResponse.json(
      { error: "Gagal menghubungi Gemini API. Periksa koneksi internet." },
      { status: 502 }
    );
  }

  const payload = (await geminiRes.json().catch(() => ({}))) as GeminiApiResponse;

  if (!geminiRes.ok) {
    const apiMessage = payload.error?.message || `HTTP ${geminiRes.status}`;
    if (geminiRes.status === 400 || geminiRes.status === 401 || geminiRes.status === 403) {
      return NextResponse.json(
        { error: `API Key Gemini ditolak atau tidak valid (${apiMessage}).` },
        { status: 400 }
      );
    }
    if (geminiRes.status === 429) {
      return NextResponse.json(
        {
          error:
            "Batas request gratis Gemini tercapai sementara. Tunggu sebentar atau ganti ke model ringan (Gemini 3.5 Flash-Lite).",
        },
        { status: 429 }
      );
    }
    return NextResponse.json(
      { error: `Gemini API error: ${apiMessage}` },
      { status: 502 }
    );
  }

  const textParts =
    payload.candidates?.[0]?.content?.parts
      ?.map((part) => part.text ?? "")
      .join("") ?? "";

  const cleaned = textParts
    .replace(/^```(?:text|plaintext)?\s*\n?/i, "")
    .replace(/\n?```\s*$/i, "")
    .trim();

  return NextResponse.json({
    text: cleaned,
    model,
    durationMs: Math.round(performance.now() - startedAt),
  });
}
