import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  approvePo,
  computeKpis,
  EngineError,
  receiveGrn,
  rejectPo,
  switchPoSupplier,
  updatePoTerms,
} from "@/lib/engine";
import { mutateStore } from "@/lib/store";
import type { IncomingOrder } from "@/types/domain";

export const dynamic = "force-dynamic";

const PatchPoSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("approve"),
    sendNow: z.boolean().optional(),
  }),
  z.object({
    action: z.literal("switch-supplier"),
    supplierId: z.string().trim().min(1),
  }),
  z.object({
    action: z.literal("update-terms"),
    qty: z.number().finite().int().min(1).optional(),
    unitCost: z.number().finite().min(0).optional(),
    etaHours: z.number().finite().int().min(1).optional(),
    negotiatedNote: z.string().optional(),
  }),
  z.object({
    action: z.literal("reject"),
    reason: z.string().optional(),
  }),
  z.object({
    action: z.literal("receive"),
  }),
]);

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
    const parsed = PatchPoSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid purchase order action" },
        { status: 400 }
      );
    }

    const payload = parsed.data;
    const { state, result } = await mutateStore((current) => {
      if (payload.action === "approve") {
        const res = approvePo(current, id, payload.sendNow ?? true);
        return {
          state: res.state,
          result: {
            purchaseOrder: res.purchaseOrder,
            unblockedOrders: undefined as IncomingOrder[] | undefined,
          },
        };
      }

      if (payload.action === "switch-supplier") {
        const res = switchPoSupplier(current, id, payload.supplierId);
        return {
          state: res.state,
          result: {
            purchaseOrder: res.purchaseOrder,
            unblockedOrders: undefined as IncomingOrder[] | undefined,
          },
        };
      }

      if (payload.action === "update-terms") {
        const res = updatePoTerms(current, id, {
          qty: payload.qty,
          unitCost: payload.unitCost,
          etaHours: payload.etaHours,
          negotiatedNote: payload.negotiatedNote,
        });
        return {
          state: res.state,
          result: {
            purchaseOrder: res.purchaseOrder,
            unblockedOrders: undefined as IncomingOrder[] | undefined,
          },
        };
      }

      if (payload.action === "reject") {
        const res = rejectPo(current, id, payload.reason);
        return {
          state: res.state,
          result: {
            purchaseOrder: res.purchaseOrder,
            unblockedOrders: undefined as IncomingOrder[] | undefined,
          },
        };
      }

      const res = receiveGrn(current, id);
      return {
        state: res.state,
        result: {
          purchaseOrder: res.purchaseOrder,
          unblockedOrders: res.unblockedOrders as IncomingOrder[] | undefined,
        },
      };
    });

    return NextResponse.json({
      state,
      kpis: computeKpis(state),
      purchaseOrder: result.purchaseOrder,
      ...(result.unblockedOrders !== undefined
        ? { unblockedOrders: result.unblockedOrders }
        : {}),
    });
  } catch (err) {
    if (err instanceof EngineError) {
      return NextResponse.json({ error: err.message }, { status: err.statusCode });
    }
    return NextResponse.json(
      { error: "Failed to update purchase order" },
      { status: 500 }
    );
  }
}
