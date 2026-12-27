import type { PurchaseOrder, Sku, Supplier } from "../types/domain.ts";

export type VoiceMode = "simulator" | "callkaro" | "bolna" | "retell" | "webhook";

export function getVoiceMode(): VoiceMode {
  const provider = process.env.VOICE_PROVIDER?.trim().toLowerCase();
  const apiKey = process.env.VOICE_API_KEY?.trim();
  const agentId = process.env.VOICE_AGENT_ID?.trim();
  const webhookUrl = process.env.VOICE_WEBHOOK_URL?.trim();

  if (provider === "callkaro" && apiKey && agentId) {
    return "callkaro";
  }
  if (provider === "bolna" && apiKey && agentId) {
    return "bolna";
  }
  if (provider === "retell" && apiKey && agentId) {
    return "retell";
  }
  if (provider === "webhook" && webhookUrl) {
    return "webhook";
  }
  return "simulator";
}

function normalizePhoneNumber(raw: string): string {
  const trimmed = raw.trim();
  const digits = trimmed.replace(/[^\d]/g, "");
  if (trimmed.startsWith("+") && digits.length >= 10) {
    return `+${digits}`;
  }
  if (digits.length === 10) {
    return `+91${digits}`;
  }
  if (digits.length === 12 && digits.startsWith("91")) {
    return `+${digits}`;
  }
  return trimmed;
}

async function readErrorDetail(res: Response): Promise<string> {
  try {
    const raw = (await res.text()).trim();
    if (!raw) return "";
    try {
      const json = JSON.parse(raw) as {
        message?: string;
        error?: string | { message?: string };
        detail?: string;
      };
      if (typeof json.error === "string") return json.error;
      if (json.error && typeof json.error === "object" && json.error.message) {
        return json.error.message;
      }
      return json.message ?? json.detail ?? raw.slice(0, 220);
    } catch {
      return raw.slice(0, 220);
    }
  } catch {
    return "";
  }
}

export async function triggerOutboundVoiceCall(input: {
  supplier: Supplier;
  po?: PurchaseOrder | null;
  sku: Sku;
  script: string;
  phoneOverride?: string;
  warehouseName?: string;
  quoteUnitCost?: number;
}): Promise<{
  mode: VoiceMode;
  dispatched: boolean;
  externalCallId?: string;
  message: string;
}> {
  const mode = getVoiceMode();
  const targetPhone = normalizePhoneNumber(
    input.phoneOverride?.trim() || input.supplier.phone
  );

  if (mode === "simulator") {
    return {
      mode: "simulator",
      dispatched: false,
      message:
        "No production voice provider configured; use Browser Voice Call Simulator.",
    };
  }

  const apiKey = process.env.VOICE_API_KEY?.trim() ?? "";
  const agentId = process.env.VOICE_AGENT_ID?.trim() ?? "";
  const webhookUrl = process.env.VOICE_WEBHOOK_URL?.trim() ?? "";
  const fromNumber = process.env.VOICE_FROM_NUMBER?.trim();

  try {
    if (mode === "callkaro") {
      const neededQty =
        input.po?.qty ?? Math.max(1, input.sku.targetStock - input.sku.stockOnHand);
      const unitCost = input.po?.unitCost ?? input.quoteUnitCost ?? 0;
      const etaHours = input.po?.etaHours ?? input.sku.defaultSlaHours;
      const slaHours = input.po?.slaHours ?? input.sku.defaultSlaHours;
      const warehouseName = input.warehouseName ?? "Yeshwanthpur Hub, Bangalore";

      const payload: Record<string, unknown> = {
        to_number: targetPhone,
        agent_id: agentId,
        ...(fromNumber ? { from_number: normalizePhoneNumber(fromNumber) } : {}),
        metadata: {
          supplier_name: input.supplier.name,
          contact_person: input.supplier.contactPerson ?? input.supplier.name,
          sku_code: input.sku.code,
          sku_name: input.sku.name,
          qty: String(neededQty),
          unit: input.sku.unit,
          po_number: input.po?.poNumber ?? "URGENT-RESTOCK",
          unit_cost: String(unitCost),
          eta_hours: String(etaHours),
          sla_hours: String(slaHours),
          warehouse_name: warehouseName,
          script: input.script,
        },
      };

      const res = await fetch("https://api.callkaro.ai/call/outbound", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-API-KEY": apiKey,
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(10000),
      });

      if (!res.ok) {
        const detail = await readErrorDetail(res);
        return {
          mode,
          dispatched: false,
          message: detail
            ? `CallKaro API HTTP ${res.status}: ${detail}`
            : `CallKaro API returned HTTP ${res.status}`,
        };
      }
      let externalCallId: string | undefined;
      try {
        const data = (await res.json()) as {
          call_id?: string;
          execution_id?: string;
          id?: string;
        };
        externalCallId = data.call_id ?? data.execution_id ?? data.id;
      } catch {
        // Non-JSON 2xx response is still valid
      }
      return {
        mode,
        dispatched: true,
        externalCallId,
        message: `CallKaro AI is dialing ${targetPhone}${
          externalCallId ? ` (Call ID: ${externalCallId})` : ""
        }.`,
      };
    }

    if (mode === "bolna") {
      const res = await fetch("https://api.bolna.ai/call", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          agent_id: agentId,
          recipient_phone_number: targetPhone,
          ...(fromNumber ? { from_phone_number: fromNumber } : {}),
          user_data: {
            supplier_id: input.supplier.id,
            supplier_name: input.supplier.name,
            sku_code: input.sku.code,
            sku_name: input.sku.name,
            po_number: input.po?.poNumber ?? "",
            qty: input.po?.qty ?? 0,
            script: input.script,
          },
        }),
        signal: AbortSignal.timeout(8000),
      });

      if (!res.ok) {
        return {
          mode,
          dispatched: false,
          message: `Bolna API returned HTTP ${res.status}`,
        };
      }
      const data = (await res.json()) as {
        execution_id?: string;
        call_id?: string;
        id?: string;
      };
      const externalCallId = data.execution_id ?? data.call_id ?? data.id;
      return {
        mode,
        dispatched: true,
        externalCallId,
        message: `Bolna outbound call dispatched to ${targetPhone}.`,
      };
    }

    if (mode === "retell") {
      const res = await fetch("https://api.retellai.com/v2/create-phone-call", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          from_number: fromNumber || targetPhone,
          to_number: targetPhone,
          override_agent_id: agentId,
          retell_llm_dynamic_variables: {
            supplier_name: input.supplier.name,
            sku_code: input.sku.code,
            sku_name: input.sku.name,
            po_number: input.po?.poNumber ?? "",
            script: input.script,
          },
        }),
        signal: AbortSignal.timeout(8000),
      });

      if (!res.ok) {
        return {
          mode,
          dispatched: false,
          message: `Retell API returned HTTP ${res.status}`,
        };
      }
      const data = (await res.json()) as { call_id?: string; id?: string };
      return {
        mode,
        dispatched: true,
        externalCallId: data.call_id ?? data.id,
        message: `Retell outbound call dispatched to ${targetPhone}.`,
      };
    }

    // mode === "webhook"
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };
    if (apiKey) {
      headers.Authorization = `Bearer ${apiKey}`;
    }

    const res = await fetch(webhookUrl, {
      method: "POST",
      headers,
      body: JSON.stringify({
        supplierId: input.supplier.id,
        supplierName: input.supplier.name,
        phone: targetPhone,
        skuCode: input.sku.code,
        skuName: input.sku.name,
        poId: input.po?.id,
        poNumber: input.po?.poNumber,
        qty: input.po?.qty,
        script: input.script,
      }),
      signal: AbortSignal.timeout(8000),
    });

    if (!res.ok) {
      return {
        mode,
        dispatched: false,
        message: `Voice webhook returned HTTP ${res.status}`,
      };
    }
    let externalCallId: string | undefined;
    try {
      const data = (await res.json()) as { callId?: string; id?: string; externalCallId?: string };
      externalCallId = data.externalCallId ?? data.callId ?? data.id;
    } catch {
      // Non-JSON 2xx webhook response is still valid
    }
    return {
      mode,
      dispatched: true,
      externalCallId,
      message: `Webhook voice call dispatched to ${targetPhone}.`,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Unknown network error";
    return {
      mode,
      dispatched: false,
      message: `Outbound voice dispatch failed: ${msg}`,
    };
  }
}
