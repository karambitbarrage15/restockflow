import type { OrderChannel, Sku } from "../types/domain.ts";

export interface ParsedCsvOrderRow {
  externalOrderId: string;
  channel: OrderChannel;
  skuCode: string;
  qty: number;
  slaHours: number;
  customerRef?: string;
}

export interface ParseCsvResult {
  rows: ParsedCsvOrderRow[];
  errors: string[];
}

const VALID_CHANNELS: Record<string, OrderChannel> = {
  amazon: "Amazon",
  blinkit: "Blinkit",
  flipkart: "Flipkart",
  shopify: "Shopify",
  whatsapp: "WhatsApp",
  email: "Email",
  csv: "CSV",
  manual: "Manual",
  webhook: "Webhook",
};

function parseCsvLine(line: string): string[] {
  const fields: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"') {
        if (i + 1 < line.length && line[i + 1] === '"') {
          current += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        current += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      fields.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  fields.push(current.trim());
  return fields;
}

function splitCsvLines(csvText: string): string[] {
  const cleaned = csvText.replace(/^\uFEFF/, "");
  const lines: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < cleaned.length; i += 1) {
    const ch = cleaned[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
      current += ch;
    } else if ((ch === "\n" || ch === "\r") && !inQuotes) {
      if (ch === "\r" && i + 1 < cleaned.length && cleaned[i + 1] === "\n") {
        i += 1;
      }
      if (current.trim().length > 0) {
        lines.push(current);
      }
      current = "";
    } else {
      current += ch;
    }
  }
  if (current.trim().length > 0) {
    lines.push(current);
  }
  return lines;
}

export function parseOrdersCsv(csvText: string): ParseCsvResult {
  const rows: ParsedCsvOrderRow[] = [];
  const errors: string[] = [];

  if (!csvText || !csvText.trim()) {
    errors.push("CSV input is empty.");
    return { rows, errors };
  }

  const lines = splitCsvLines(csvText);
  if (lines.length === 0) {
    errors.push("CSV contains no readable lines.");
    return { rows, errors };
  }

  const headerFields = parseCsvLine(lines[0]).map((h) => h.toLowerCase().trim());
  const hasHeader =
    headerFields.includes("skucode") ||
    headerFields.includes("sku_code") ||
    headerFields.includes("qty") ||
    headerFields.includes("channel");

  let colIndex: {
    externalOrderId: number;
    channel: number;
    skuCode: number;
    qty: number;
    slaHours: number;
    customerRef: number;
  };
  let startIndex = 0;

  if (hasHeader) {
    startIndex = 1;
    colIndex = {
      externalOrderId: headerFields.findIndex(
        (h) => h === "externalorderid" || h === "external_order_id" || h === "orderid"
      ),
      channel: headerFields.findIndex((h) => h === "channel"),
      skuCode: headerFields.findIndex(
        (h) => h === "skucode" || h === "sku_code" || h === "sku"
      ),
      qty: headerFields.findIndex((h) => h === "qty" || h === "quantity"),
      slaHours: headerFields.findIndex(
        (h) => h === "slahours" || h === "sla_hours" || h === "sla"
      ),
      customerRef: headerFields.findIndex(
        (h) => h === "customerref" || h === "customer_ref" || h === "customer"
      ),
    };

    if (colIndex.skuCode === -1 || colIndex.qty === -1) {
      errors.push("CSV header must include at least 'skuCode' and 'qty' columns.");
      return { rows, errors };
    }
  } else {
    // Positional fallback: externalOrderId,channel,skuCode,qty,slaHours,customerRef
    colIndex = {
      externalOrderId: 0,
      channel: 1,
      skuCode: 2,
      qty: 3,
      slaHours: 4,
      customerRef: 5,
    };
  }

  const batchTag = Date.now();
  for (let i = startIndex; i < lines.length; i += 1) {
    const lineNum = i + 1;
    const cols = parseCsvLine(lines[i]);
    if (cols.every((c) => c === "")) continue;

    const rawExternalId =
      colIndex.externalOrderId >= 0 ? (cols[colIndex.externalOrderId] ?? "").trim() : "";
    const rawChannel =
      colIndex.channel >= 0 ? (cols[colIndex.channel] ?? "").trim() : "";
    const rawSku =
      colIndex.skuCode >= 0 ? (cols[colIndex.skuCode] ?? "").trim() : "";
    const rawQty =
      colIndex.qty >= 0 ? (cols[colIndex.qty] ?? "").trim() : "";
    const rawSla =
      colIndex.slaHours >= 0 ? (cols[colIndex.slaHours] ?? "").trim() : "";
    const rawRef =
      colIndex.customerRef >= 0 ? (cols[colIndex.customerRef] ?? "").trim() : "";

    if (!rawSku) {
      errors.push(`Row ${lineNum}: Missing skuCode.`);
      continue;
    }

    const qty = Number(rawQty);
    if (!Number.isFinite(qty) || qty < 1 || !Number.isInteger(qty)) {
      errors.push(`Row ${lineNum} (${rawSku}): Invalid qty "${rawQty}". Must be a positive integer.`);
      continue;
    }

    let channel: OrderChannel = "CSV";
    if (rawChannel) {
      const normalized = VALID_CHANNELS[rawChannel.toLowerCase()];
      if (!normalized) {
        errors.push(`Row ${lineNum} (${rawSku}): Unsupported channel "${rawChannel}".`);
        continue;
      }
      channel = normalized;
    }

    let slaHours = 48;
    if (rawSla) {
      const parsedSla = Number(rawSla);
      if (!Number.isFinite(parsedSla) || parsedSla < 1) {
        errors.push(`Row ${lineNum} (${rawSku}): Invalid slaHours "${rawSla}". Must be >= 1.`);
        continue;
      }
      slaHours = Math.round(parsedSla);
    }

    rows.push({
      externalOrderId: rawExternalId || `CSV-${batchTag}-${lineNum}`,
      channel,
      skuCode: rawSku.toUpperCase(),
      qty,
      slaHours,
      ...(rawRef ? { customerRef: rawRef } : {}),
    });
  }

  return { rows, errors };
}

export function generateSampleOrdersCsv(skus: Sku[]): string {
  const findOrFallback = (code: string, fallbackIndex: number): string => {
    const match = skus.find((s) => s.code === code);
    if (match) return match.code;
    return skus[fallbackIndex]?.code ?? code;
  };

  const btl = findOrFallback("RF-BTL-1000", 0);
  const mug = findOrFallback("RF-MUG-350", 1);
  const pwr = findOrFallback("RF-PWR-10K", 2);

  const lines = [
    "externalOrderId,channel,skuCode,qty,slaHours,customerRef",
    `AMZ-CSV-2001,Amazon,${btl},50,6,"Bengaluru Prime 2PM Batch"`,
    `BLK-CSV-2002,Blinkit,${mug},18,12,"Indiranagar Dark Store"`,
    `FLK-CSV-2003,Flipkart,${pwr},15,24,"Koramangala Hub Refill"`,
  ];

  return lines.join("\n");
}
