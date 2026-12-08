import { NextResponse } from "next/server";

const DISCORD_WEBHOOK_REGEX =
  /^https:\/\/(?:discord\.com|discordapp\.com)\/api\/webhooks\/\d+\/[A-Za-z0-9._-]+$/;

const DISCORD_SAFE_CONTENT_LIMIT = 1900;

interface DiscordJsonBody {
  text?: string;
  fileName?: string;
  rawCodeBlock?: boolean;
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

  let text = "";
  let fileName = "ocr-result";
  let rawCodeBlock = false;
  let imageFile: File | null = null;

  const contentType = request.headers.get("content-type") || "";
  if (contentType.includes("multipart/form-data")) {
    let incoming: FormData;
    try {
      incoming = await request.formData();
    } catch {
      return NextResponse.json(
        { error: "FormData tidak valid." },
        { status: 400 }
      );
    }

    const rawText = incoming.get("text");
    text = typeof rawText === "string" ? rawText.trim() : "";

    const rawName = incoming.get("fileName");
    if (typeof rawName === "string" && rawName.trim()) {
      fileName = rawName.trim();
    }

    rawCodeBlock = incoming.get("rawCodeBlock") === "true";

    const maybeImage = incoming.get("image");
    if (maybeImage instanceof File && maybeImage.size > 0) {
      imageFile = maybeImage;
    }
  } else {
    let body: DiscordJsonBody;
    try {
      body = (await request.json()) as DiscordJsonBody;
    } catch {
      return NextResponse.json(
        { error: "Body JSON tidak valid." },
        { status: 400 }
      );
    }

    text = typeof body.text === "string" ? body.text.trim() : "";
    if (typeof body.fileName === "string" && body.fileName.trim()) {
      fileName = body.fileName.trim();
    }
    rawCodeBlock = Boolean(body.rawCodeBlock);
  }

  if (!text) {
    return NextResponse.json(
      { error: "Teks hasil OCR masih kosong." },
      { status: 400 }
    );
  }

  const safeName = fileName.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 80);
  const escapedBody = text.replace(/```/g, "'''");

  const formattedMessage = rawCodeBlock
    ? `\`\`\`\n${escapedBody}\n\`\`\``
    : `**Hasil OCR (${safeName})**\n\`\`\`\n${escapedBody}\n\`\`\``;

  let discordResponse: Response;

  if (formattedMessage.length <= 2000 && !imageFile) {
    discordResponse = await fetch(webhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content: formattedMessage }),
    });
  } else {
    const formData = new FormData();
    let fileIndex = 0;

    if (imageFile) {
      formData.append("files[0]", imageFile, imageFile.name || "inventory.png");
      fileIndex = 1;
    }

    if (formattedMessage.length <= 2000) {
      formData.append(
        "payload_json",
        JSON.stringify({ content: formattedMessage })
      );
    } else {
      const preview = text.slice(0, DISCORD_SAFE_CONTENT_LIMIT - 400).replace(/```/g, "'''");
      const prefix = rawCodeBlock ? "" : `**Hasil OCR (${safeName})** — `;
      formData.append(
        "payload_json",
        JSON.stringify({
          content: `${prefix}teks panjang dilampirkan sebagai file \`.txt\`:\n\`\`\`\n${preview}\n...\n\`\`\``,
        })
      );
      formData.append(
        `files[${fileIndex}]`,
        new Blob([text], { type: "text/plain;charset=utf-8" }),
        `${safeName}.txt`
      );
    }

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
