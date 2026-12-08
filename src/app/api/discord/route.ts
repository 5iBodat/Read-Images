import { NextResponse } from "next/server";

const DISCORD_WEBHOOK_REGEX =
  /^https:\/\/(?:discord\.com|discordapp\.com)\/api\/webhooks\/\d+\/[A-Za-z0-9._-]+$/;

const DISCORD_SAFE_CONTENT_LIMIT = 1900;

interface DiscordRequestBody {
  text?: string;
  fileName?: string;
}

export async function GET() {
  const configured = Boolean(
    process.env.DISCORD_WEBHOOK_URL &&
      DISCORD_WEBHOOK_REGEX.test(process.env.DISCORD_WEBHOOK_URL.trim())
  );

  return NextResponse.json({ configured });
}

export async function POST(request: Request) {
  const webhookUrl = process.env.DISCORD_WEBHOOK_URL?.trim() ?? "";
  if (!webhookUrl) {
    return NextResponse.json(
      {
        error:
          "DISCORD_WEBHOOK_URL belum diset di environment (.env.local atau Vercel Environment Variables).",
      },
      { status: 503 }
    );
  }

  if (!DISCORD_WEBHOOK_REGEX.test(webhookUrl)) {
    return NextResponse.json(
      {
        error:
          "DISCORD_WEBHOOK_URL di environment tidak valid. Gunakan URL resmi https://discord.com/api/webhooks/...",
      },
      { status: 500 }
    );
  }

  let body: DiscordRequestBody;
  try {
    body = (await request.json()) as DiscordRequestBody;
  } catch {
    return NextResponse.json(
      { error: "Body JSON tidak valid." },
      { status: 400 }
    );
  }

  const text = typeof body.text === "string" ? body.text.trim() : "";
  if (!text) {
    return NextResponse.json(
      { error: "Teks hasil OCR masih kosong." },
      { status: 400 }
    );
  }

  const safeName = (body.fileName || "ocr-result")
    .replace(/[^a-zA-Z0-9._-]/g, "_")
    .slice(0, 80);

  let discordResponse: Response;

  if (text.length <= DISCORD_SAFE_CONTENT_LIMIT) {
    discordResponse = await fetch(webhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        content: `**Hasil OCR (${safeName})**\n\`\`\`\n${text.replace(/```/g, "'''")}\n\`\`\``,
      }),
    });
  } else {
    // Discord messages cap at 2000 chars; send preview + full .txt file attachment
    const formData = new FormData();
    const preview = text.slice(0, 1400).replace(/```/g, "'''");
    formData.append(
      "payload_json",
      JSON.stringify({
        content: `**Hasil OCR (${safeName})** — teks panjang dilampirkan sebagai file \`.txt\`:\n\`\`\`\n${preview}\n...\n\`\`\``,
      })
    );
    formData.append(
      "files[0]",
      new Blob([text], { type: "text/plain;charset=utf-8" }),
      `${safeName}.txt`
    );

    discordResponse = await fetch(webhookUrl, {
      method: "POST",
      body: formData,
    });
  }

  if (!discordResponse.ok) {
    const errText = await discordResponse.text().catch(() => "");
    return NextResponse.json(
      {
        error: `Discord menolak request (HTTP ${discordResponse.status}). ${errText.slice(0, 200)}`,
      },
      { status: 502 }
    );
  }

  return NextResponse.json({ ok: true });
}
