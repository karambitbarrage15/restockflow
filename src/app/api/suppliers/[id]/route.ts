import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  computeKpis,
  EngineError,
  updateSupplierDetails,
} from "@/lib/engine";
import { mutateStore } from "@/lib/store";

export const dynamic = "force-dynamic";

const PatchSupplierSchema = z
  .object({
    phone: z.string().trim().min(1).optional(),
    name: z.string().trim().min(1).optional(),
    contactPerson: z.string().optional(),
    email: z.string().optional(),
    notes: z.string().optional(),
  })
  .refine(
    (v) =>
      v.phone !== undefined ||
      v.name !== undefined ||
      v.contactPerson !== undefined ||
      v.email !== undefined ||
      v.notes !== undefined,
    { message: "Provide at least one supplier field to update" }
  );

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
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
    const { id } = await context.params;
    const parsed = PatchSupplierSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid supplier update payload" },
        { status: 400 }
      );
    }

    const { state, result } = await mutateStore((current) => {
      const updated = updateSupplierDetails(current, id, parsed.data);
      return {
        state: updated.state,
        result: updated.supplier,
      };
    });

    return NextResponse.json({
      state,
      kpis: computeKpis(state),
      supplier: result,
    });
  } catch (err) {
    if (err instanceof EngineError) {
      return NextResponse.json({ error: err.message }, { status: err.statusCode });
    }
    return NextResponse.json(
      { error: "Failed to update supplier details" },
      { status: 500 }
    );
  }
}
