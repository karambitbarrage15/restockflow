import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getAiMode } from "@/lib/ai";
import { computeKpis, EngineError } from "@/lib/engine";
import { readStore, resetStore } from "@/lib/store";
import { getVoiceMode } from "@/lib/voice";
import type { IntegrationStatus } from "@/types/domain";

export const dynamic = "force-dynamic";

const ResetBodySchema = z.object({
  action: z.literal("reset"),
});

function getIntegrationStatus(): IntegrationStatus {
  return {
    aiMode: getAiMode(),
    mapProvider: "osm-leaflet-free",
    voiceMode: getVoiceMode(),
    telegramEnabled: Boolean(
      process.env.TELEGRAM_BOT_TOKEN?.trim() &&
        process.env.TELEGRAM_CHAT_ID?.trim()
    ),
    discordEnabled: Boolean(process.env.DISCORD_WEBHOOK_URL?.trim()),
  };
}

export async function GET() {
  try {
    const state = await readStore();
    const kpis = computeKpis(state);
    return NextResponse.json({
      state,
      kpis,
      integrationStatus: getIntegrationStatus(),
    });
  } catch (err) {
    if (err instanceof EngineError) {
      return NextResponse.json({ error: err.message }, { status: err.statusCode });
    }
    return NextResponse.json(
      { error: "Failed to read application state" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON request body" },
      { status: 400 }
    );
  }

  try {
    const parsed = ResetBodySchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid request body" },
        { status: 400 }
      );
    }

    const state = await resetStore();
    const kpis = computeKpis(state);
    return NextResponse.json({
      state,
      kpis,
      integrationStatus: getIntegrationStatus(),
    });
  } catch (err) {
    if (err instanceof EngineError) {
      return NextResponse.json({ error: err.message }, { status: err.statusCode });
    }
    return NextResponse.json(
      { error: "Failed to reset application state" },
      { status: 500 }
    );
  }
}
