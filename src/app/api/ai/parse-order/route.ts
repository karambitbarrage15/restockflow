import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { parseUnstructuredOrder } from "@/lib/ai";
import { EngineError } from "@/lib/engine";
import { readStore } from "@/lib/store";

export const dynamic = "force-dynamic";

const ParseOrderSchema = z.object({
  text: z.string().trim().min(1, "Order text is required"),
});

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
    const parsed = ParseOrderSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid order text payload" },
        { status: 400 }
      );
    }

    const state = await readStore();
    const result = await parseUnstructuredOrder(parsed.data.text, state.skus);

    return NextResponse.json({
      mode: result.mode,
      orders: result.orders,
      notes: result.notes,
    });
  } catch (err) {
    if (err instanceof EngineError) {
      return NextResponse.json({ error: err.message }, { status: err.statusCode });
    }
    return NextResponse.json(
      { error: "Failed to parse order text" },
      { status: 500 }
    );
  }
}
