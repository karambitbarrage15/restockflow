import { z } from "zod";
import type {
  CallExtraction,
  OrderChannel,
  PurchaseOrder,
  Sku,
  Supplier,
  SupplierMessage,
  SupplierQuote,
  WarehouseLocation,
} from "../types/domain.ts";

export type AiMode = "gemini" | "fallback";

export interface ParsedOrderItem {
  skuCode: string;
  skuName: string;
  qty: number;
  channel: OrderChannel;
  slaHours: number;
  customerRef?: string;
  confidence: number;
}

export interface ParseUnstructuredOrderResult {
  mode: AiMode;
  orders: ParsedOrderItem[];
  notes: string;
}

export interface SupplierChatContext {
  supplier: Supplier;
  sku: Sku;
  quote?: SupplierQuote;
  po?: PurchaseOrder | null;
  slaHours?: number;
}

export interface GenerateSupplierReplyResult {
  mode: AiMode;
  replyText: string;
  extraction: CallExtraction;
}

export interface DraftOutreachScriptsResult {
  mode: AiMode;
  whatsappScript: string;
  callScript: string;
}

const VALID_CHANNELS: OrderChannel[] = [
  "Amazon",
  "Blinkit",
  "Flipkart",
  "Shopify",
  "WhatsApp",
  "Email",
  "CSV",
  "Manual",
  "Webhook",
];

const GeminiParseSchema = z.object({
  orders: z
    .array(
      z.object({
        skuCode: z.string().min(1),
        qty: z.number().finite().positive(),
        channel: z.string().nullable().optional(),
        slaHours: z.number().finite().positive().nullable().optional(),
        customerRef: z.string().nullable().optional(),
        confidence: z.number().min(0).max(1).nullable().optional(),
      })
    )
    .min(1),
  notes: z.string().nullable().optional(),
});

const GeminiReplySchema = z.object({
  replyText: z.string().min(1),
  extraction: z.object({
    confirmed: z.boolean(),
    unitPrice: z.number().finite().positive().nullable().optional(),
    qty: z.number().finite().positive().nullable().optional(),
    etaHours: z.number().finite().positive().nullable().optional(),
    summary: z.string().min(1),
  }),
});

const GeminiScriptsSchema = z.object({
  whatsappScript: z.string().min(1),
  callScript: z.string().min(1),
});

export function getAiMode(): AiMode {
  return process.env.GEMINI_API_KEY?.trim() ? "gemini" : "fallback";
}

function getGeminiModel(): string {
  return process.env.GEMINI_MODEL?.trim() || "gemini-flash-lite-latest";
}

function stripJsonFences(raw: string): string {
  const trimmed = raw.trim();
  const fenceMatch = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed);
  return fenceMatch ? fenceMatch[1].trim() : trimmed;
}

async function callGeminiJson(prompt: string): Promise<unknown> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY not configured");
  }
  const model = encodeURIComponent(getGeminiModel());
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      generationConfig: {
        temperature: 0.1,
        responseMimeType: "application/json",
      },
    }),
    signal: AbortSignal.timeout(10000),
  });

  if (!res.ok) {
    throw new Error(`Gemini HTTP ${res.status}`);
  }

  const payload = (await res.json()) as {
    candidates?: Array<{
      content?: { parts?: Array<{ text?: string }> };
    }>;
  };
  const text = payload.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) {
    throw new Error("Empty Gemini response");
  }

  return JSON.parse(stripJsonFences(text)) as unknown;
}

function normalizeChannel(raw?: string): OrderChannel {
  if (!raw) return "Manual";
  const lower = raw.trim().toLowerCase();
  const match = VALID_CHANNELS.find((c) => c.toLowerCase() === lower);
  return match ?? "Manual";
}

function detectChannelFromText(text: string): OrderChannel {
  const lower = text.toLowerCase();
  const checks: Array<[RegExp, OrderChannel]> = [
    [/\bamazon\b/i, "Amazon"],
    [/\bblinkit\b/i, "Blinkit"],
    [/\bflipkart\b/i, "Flipkart"],
    [/\bshopify\b/i, "Shopify"],
    [/\bwhatsapp\b|\bwa\b/i, "WhatsApp"],
    [/\bemail\b|\bmail\b/i, "Email"],
    [/\bwebhook\b/i, "Webhook"],
    [/\bcsv\b/i, "CSV"],
  ];
  for (const [re, ch] of checks) {
    if (re.test(lower)) return ch;
  }
  return "Manual";
}

function detectSlaHoursFromText(text: string): number {
  const patterns = [
    /(?:within|under|in|sla\s*[:=-]?)\s*(\d+)\s*(?:h|hr|hrs|hour|hours)\b/i,
    /\b(\d+)\s*(?:h|hr|hrs|hour|hours)\s*(?:sla|delivery|dispatch)\b/i,
    /\b(\d+)\s*(?:hr|hrs|hour|hours)\b/i,
  ];
  for (const re of patterns) {
    const m = re.exec(text);
    if (m) {
      const n = Number(m[1]);
      if (Number.isFinite(n) && n >= 1 && n <= 720) {
        return Math.round(n);
      }
    }
  }
  if (/\b(?:urgent|asap|immediately|same[- ]?day|express|rush)\b/i.test(text)) {
    return 6;
  }
  return 48;
}

function detectCustomerRefFromText(text: string): string | undefined {
  const m =
    /\b(?:ref|reference|order\s*(?:id|no|#)?|po)\s*[:#=-]\s*([A-Za-z0-9_-]{3,32})\b/i.exec(
      text
    );
  return m ? m[1] : undefined;
}

const STOPWORDS = new Set([
  "urgent",
  "asap",
  "order",
  "orders",
  "amazon",
  "blinkit",
  "flipkart",
  "shopify",
  "whatsapp",
  "email",
  "deliver",
  "delivery",
  "dispatch",
  "within",
  "under",
  "hours",
  "hour",
  "hrs",
  "hr",
  "pcs",
  "pc",
  "piece",
  "pieces",
  "unit",
  "units",
  "set",
  "sets",
  "nos",
  "pkts",
  "need",
  "want",
  "send",
  "please",
  "pls",
  "for",
  "of",
  "the",
  "a",
  "an",
  "to",
  "in",
  "and",
  "with",
  "by",
  "at",
  "pm",
  "am",
  "sla",
  "today",
  "fast",
  "hi",
  "hello",
  "team",
]);

function singularizeToken(token: string): string {
  if (token.length <= 3) return token;
  if (token.endsWith("ches") || token.endsWith("shes") || token.endsWith("xes") || token.endsWith("ses")) {
    return token.slice(0, -2);
  }
  if (token.endsWith("s") && !token.endsWith("ss")) {
    return token.slice(0, -1);
  }
  return token;
}

function expandAliases(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/\bpower\s*bank(s)?\b/g, "powerbank")
    .replace(/\b10k\b/g, "10000mah")
    .replace(/\blunch\s*box(es)?\b/g, "lunchbox")
    .replace(/\bwater\s*bottle(s)?\b/g, "waterbottle")
    .replace(/\bcoffee\s*mug(s)?\b/g, "coffeemug")
    .replace(/\busb[\s-]*c\b/g, "usbc")
    .replace(/\bdesk\s*lamp(s)?\b/g, "desklamp")
    .replace(/\byoga\s*mat(s)?\b/g, "yogamat")
    .replace(/\bsoap\s*dispenser(s)?\b/g, "soapdispenser")
    .replace(/\btote\s*bag(s)?\b/g, "totebag")
    .replace(/\bchopping\s*board(s)?\b/g, "choppingboard")
    .replace(/\bextension\s*strip(s)?\b/g, "extensionstrip")
    .replace(/\bfolding\s*umbrella(s)?\b/g, "foldingumbrella")
    .replace(/\bvacuum\s*flask\b/g, "vacuumflask");
}

function tokenizeForMatch(text: string): string[] {
  const expanded = expandAliases(text);
  const rawTokens = expanded
    .replace(/[^a-z0-9-]+/g, " ")
    .split(/\s+/)
    .filter(Boolean);

  const tokens: string[] = [];
  for (const tok of rawTokens) {
    const clean = singularizeToken(tok);
    if (!STOPWORDS.has(clean) && !/^\d+$/.test(clean)) {
      tokens.push(clean);
    }
    if (tok.includes("-")) {
      for (const sub of tok.split("-")) {
        const cleanSub = singularizeToken(sub);
        if (cleanSub && !STOPWORDS.has(cleanSub) && !/^\d+$/.test(cleanSub)) {
          tokens.push(cleanSub);
        }
      }
    }
  }
  return Array.from(new Set(tokens));
}

function extractQtyFromSegment(segment: string): number {
  // Prefer explicit quantity before unit or at start of segment
  const unitMatch =
    /\b(\d+)\s*(?:pcs|pieces|piece|units|unit|sets|set|nos|pkts|x)\b/i.exec(segment);
  if (unitMatch) {
    const n = Number(unitMatch[1]);
    if (Number.isFinite(n) && n >= 1) return Math.round(n);
  }

  // Strip reference IDs, SKU codes, and product spec numbers before looking for standalone qty
  const withoutSpecs = segment
    .replace(/\b(?:ref|reference|order\s*(?:id|no|#)?|po)\s*[:#=-]\s*[A-Za-z0-9_-]+/gi, " ")
    .replace(/\b[A-Za-z]{1,6}-[A-Za-z0-9-]+\b/g, " ")
    .replace(/\b\d+(?:\.\d+)?\s*(?:l|ml|mm|cm|m|mah|gb|w|k|pm|am|h|hr|hrs|hour|hours|pc)\b/gi, " ")
    .replace(/\b4-socket\b|\b3-compartment\b|\b6pc\b/gi, " ");

  const leadingNum = /(?:^|[:,\s])(\d{1,5})\b(?!-)/.exec(withoutSpecs);
  if (leadingNum) {
    const n = Number(leadingNum[1]);
    if (Number.isFinite(n) && n >= 1) return Math.round(n);
  }

  return 1;
}

function matchBestSku(
  segment: string,
  skus: Sku[]
): { sku: Sku; confidence: number } | null {
  const upperSeg = segment.toUpperCase();
  for (const sku of skus) {
    if (upperSeg.includes(sku.code.toUpperCase())) {
      return { sku, confidence: 0.99 };
    }
  }

  const segTokens = tokenizeForMatch(segment);
  if (segTokens.length === 0) return null;

  let bestSku: Sku | null = null;
  let bestScore = 0;

  for (const sku of skus) {
    const skuTokens = tokenizeForMatch(`${sku.name} ${sku.category} ${sku.code}`);
    const skuSet = new Set(skuTokens);

    let overlap = 0;
    for (const st of segTokens) {
      if (skuSet.has(st)) {
        overlap += 1;
        continue;
      }
      // Partial stem/prefix match for words >= 4 chars
      if (
        st.length >= 4 &&
        skuTokens.some((kt) => kt.startsWith(st) || st.startsWith(kt))
      ) {
        overlap += 0.8;
      }
    }

    if (overlap <= 0) continue;

    // Reward high coverage of segment tokens and sku tokens
    const segCoverage = overlap / segTokens.length;
    const skuCoverage = overlap / Math.max(1, skuTokens.length);
    const score = overlap * 2 + segCoverage * 1.5 + skuCoverage;

    if (score > bestScore) {
      bestScore = score;
      bestSku = sku;
    }
  }

  if (!bestSku || bestScore < 1.2) {
    return null;
  }

  const confidence = Math.min(0.95, Math.max(0.65, Math.round((0.6 + bestScore * 0.06) * 100) / 100));
  return { sku: bestSku, confidence };
}

function splitOrderSegments(text: string): string[] {
  // Strip preamble before ":" if preamble looks like channel/header metadata without SKU/qty
  let working = text.trim();
  const colonIdx = working.indexOf(":");
  if (colonIdx > 0 && colonIdx < 60) {
    const before = working.slice(0, colonIdx);
    const hasExplicitItemQty = /\b\d+\s*(?:pcs|pieces|units|sets|x)\b/i.test(before);
    const hasSkuCode = /\bRF-[A-Z0-9-]+\b/i.test(before);
    if (!hasExplicitItemQty && !hasSkuCode) {
      working = working.slice(colonIdx + 1).trim();
    }
  }

  const rawParts = working
    .split(/\n+|;\s*|,\s*|\s+\band\b\s+(?=\d|\s*[A-Za-z])|\s*&\s*(?=\d)/i)
    .map((s) => s.trim())
    .filter(Boolean);

  // Filter out pure delivery/SLA trailer segments like "deliver within 6 hours"
  const meaningful: string[] = [];
  for (const part of rawParts) {
    const isPureSlaClause =
      /^(?:deliver|delivery|dispatch|ship|send)?\s*(?:within|under|in)?\s*\d+\s*(?:h|hr|hrs|hour|hours)\b/i.test(
        part
      ) && !/\b(?:pcs|units|sets|bottle|mug|cable|power|lamp|mat|stand|soap|tote|board|umbrella|jar|pouch|lunch|tumbler|flask|rf-)\b/i.test(part);
    if (!isPureSlaClause) {
      meaningful.push(part);
    }
  }

  return meaningful.length > 0 ? meaningful : [working];
}

function parseUnstructuredOrderFallback(
  text: string,
  skus: Sku[]
): ParseUnstructuredOrderResult {
  const channel = detectChannelFromText(text);
  const slaHours = detectSlaHoursFromText(text);
  const customerRef = detectCustomerRefFromText(text);
  const segments = splitOrderSegments(text);

  const mergedBySku = new Map<string, ParsedOrderItem>();

  for (const seg of segments) {
    const match = matchBestSku(seg, skus);
    if (!match) continue;
    const qty = extractQtyFromSegment(seg);
    const existing = mergedBySku.get(match.sku.code);
    if (existing) {
      existing.qty += qty;
      existing.confidence = Math.max(existing.confidence, match.confidence);
    } else {
      mergedBySku.set(match.sku.code, {
        skuCode: match.sku.code,
        skuName: match.sku.name,
        qty,
        channel,
        slaHours,
        ...(customerRef ? { customerRef } : {}),
        confidence: match.confidence,
      });
    }
  }

  const orders = Array.from(mergedBySku.values());
  const notes =
    orders.length > 0
      ? `Parsed ${orders.length} order line(s) locally (${channel}, ${slaHours}h SLA).`
      : "No matching SKU found in text; please select SKU manually or include SKU code.";

  return {
    mode: "fallback",
    orders,
    notes,
  };
}

export async function parseUnstructuredOrder(
  text: string,
  skus: Sku[]
): Promise<ParseUnstructuredOrderResult> {
  const cleanText = text.trim();
  if (!cleanText) {
    return {
      mode: getAiMode(),
      orders: [],
      notes: "Input text is empty.",
    };
  }

  if (getAiMode() === "gemini") {
    try {
      const skuCatalog = skus
        .map((s) => `${s.code}: ${s.name} (${s.unit}, defaultSLA=${s.defaultSlaHours}h)`)
        .join("\n");

      const prompt = [
        "You extract structured warehouse replenishment/customer order lines from messy text (WhatsApp, email, Slack).",
        "Match ONLY against the provided SKU catalog. Valid channels: Amazon, Blinkit, Flipkart, Shopify, WhatsApp, Email, CSV, Manual, Webhook.",
        'Return strict JSON: {"orders":[{"skuCode":"...","qty":10,"channel":"Amazon","slaHours":6,"customerRef":"...","confidence":0.95}],"notes":"..."}',
        "",
        "SKU Catalog:",
        skuCatalog,
        "",
        `Input Text: ${JSON.stringify(cleanText)}`,
      ].join("\n");

      const raw = await callGeminiJson(prompt);
      const parsed = GeminiParseSchema.parse(raw);

      const skuMap = new Map(skus.map((s) => [s.code.toUpperCase(), s]));
      const validOrders: ParsedOrderItem[] = [];

      for (const item of parsed.orders) {
        const matchedSku = skuMap.get(item.skuCode.trim().toUpperCase());
        if (!matchedSku) continue;
        validOrders.push({
          skuCode: matchedSku.code,
          skuName: matchedSku.name,
          qty: Math.max(1, Math.round(item.qty)),
          channel: normalizeChannel(item.channel ?? undefined),
          slaHours: Math.max(1, Math.round(item.slaHours ?? detectSlaHoursFromText(cleanText))),
          ...(item.customerRef?.trim() ? { customerRef: item.customerRef.trim() } : {}),
          confidence: item.confidence ?? 0.9,
        });
      }

      if (validOrders.length > 0) {
        return {
          mode: "gemini",
          orders: validOrders,
          notes: parsed.notes?.trim() || `Extracted ${validOrders.length} order line(s) via Gemini.`,
        };
      }
    } catch {
      // Fall through to deterministic local fallback
    }
  }

  return parseUnstructuredOrderFallback(cleanText, skus);
}

function generateSupplierReplyFallback(
  context: SupplierChatContext,
  userMessage: string
): GenerateSupplierReplyResult {
  const { supplier, sku, quote, po } = context;
  const slaHours = context.slaHours ?? po?.slaHours ?? sku.defaultSlaHours;
  const lower = userMessage.trim().toLowerCase();
  const desk = supplier.contactPerson ?? "Dispatch Desk";

  // Simple greeting
  if (/^(?:hi|hello|hey|namaste|good\s*(?:morning|afternoon|evening))\b[!.,?\s]*$/.test(lower)) {
    return {
      mode: "fallback",
      replyText: `${desk} here from ${supplier.name}. What quantity and delivery time do you need for ${sku.name} (${sku.code})?`,
      extraction: {
        confirmed: false,
        summary: `Connected with ${supplier.name}; awaiting quantity & ETA request.`,
      },
    };
  }

  if (!quote || !quote.inStock) {
    return {
      mode: "fallback",
      replyText: `Hi, ${desk} at ${supplier.name}. Sorry, ${sku.name} (${sku.code}) is currently out of stock at our godown. Please switch to a backup Bangalore hub.`,
      extraction: {
        confirmed: false,
        summary: `${supplier.name} reported out of stock for ${sku.code}.`,
      },
    };
  }

  const baseQty = po?.qty ?? Math.max(quote.moq, 10);
  const reqQtyMatch =
    /\b(\d+)\s*(?:pcs|pieces|units|sets|nos|x)\b/i.exec(userMessage) ||
    /\bqty\s*[:=]?\s*(\d+)\b/i.exec(userMessage);
  const requestedQty = reqQtyMatch
    ? Math.max(1, Math.round(Number(reqQtyMatch[1])))
    : baseQty;

  const reqPriceMatch =
    /(?:rs\.?|inr|₹|@)\s*(\d+(?:\.\d+)?)/i.exec(userMessage) ||
    /(\d+(?:\.\d+)?)\s*(?:per\s*unit|\/unit|\/pc|each)/i.exec(userMessage);
  const requestedPrice = reqPriceMatch ? Number(reqPriceMatch[1]) : undefined;

  const reqEtaMatch =
    /(?:within|in|under)\s*(\d+)\s*(?:h|hr|hrs|hour|hours)\b/i.exec(userMessage) ||
    /\b(\d+)\s*(?:h|hr|hrs|hour|hours)\b/i.exec(userMessage);
  const requestedEta = reqEtaMatch
    ? Math.max(1, Math.round(Number(reqEtaMatch[1])))
    : undefined;

  const asksDiscount =
    /\b(?:discount|lower|best\s*(?:price|rate)|negotiate|reduce|cheaper|concession|less)\b/i.test(
      lower
    );
  const asksPartial = /\b(?:partial|half|split|minimum|moq)\b/i.test(lower);
  const asksUrgent = /\b(?:urgent|asap|rush|express|today|fast|2\s*h|2h)\b/i.test(
    lower
  );
  const isClosing =
    /^(?:ok|okay|done|great|thanks|thank you|send it|lock it|confirm|confirmed|approved)\b/.test(
      lower
    ) && !asksDiscount && !asksPartial && requestedPrice === undefined && requestedEta === undefined;

  if (isClosing) {
    return {
      mode: "fallback",
      replyText: `Done! Holding ${baseQty} ${sku.unit} of ${sku.code} at Rs ${quote.unitCost}/unit from ${supplier.area}. Send the PO on WhatsApp and we'll load dispatch in ${quote.leadTimeHours}h.`,
      extraction: {
        confirmed: true,
        unitPrice: quote.unitCost,
        qty: baseQty,
        etaHours: quote.leadTimeHours,
        summary: `${supplier.name} locked ${baseQty} ${sku.unit} @ Rs ${quote.unitCost}/unit, ETA ${quote.leadTimeHours}h.`,
      },
    };
  }

  const floorPrice = Math.max(1, Math.round(quote.unitCost * 0.94));
  let agreedPrice = quote.unitCost;
  let confirmed = true;
  const notes: string[] = [];

  if (
    requestedPrice !== undefined &&
    Number.isFinite(requestedPrice) &&
    requestedPrice > 0
  ) {
    if (requestedPrice >= quote.unitCost) {
      agreedPrice = Math.round(requestedPrice);
      notes.push(
        `Confirmed at Rs ${agreedPrice}/unit + ${quote.gstPct}% GST.`
      );
    } else if (requestedPrice >= floorPrice) {
      agreedPrice = Math.round(requestedPrice);
      notes.push(
        `We can accept your spot rate of Rs ${agreedPrice}/unit + ${quote.gstPct}% GST for quick dispatch.`
      );
    } else {
      agreedPrice = floorPrice;
      confirmed = false;
      notes.push(
        `Rs ${requestedPrice} is below our wholesale floor. Best we can do at ${supplier.name} is Rs ${floorPrice}/unit + ${quote.gstPct}% GST (vs list Rs ${quote.unitCost}). Confirm if okay.`
      );
    }
  } else if (asksDiscount) {
    agreedPrice = Math.max(1, Math.round(quote.unitCost * 0.96));
    notes.push(
      `For immediate PO confirmation, we can drop 4% to Rs ${agreedPrice}/unit + ${quote.gstPct}% GST.`
    );
  } else if (asksPartial) {
    const partialQty = Math.max(1, Math.round(requestedQty * 0.5));
    notes.push(
      `Yes, we can release a partial lot of ${partialQty} ${sku.unit} right away (standard MOQ ${quote.moq}) at Rs ${quote.unitCost}/unit + ${quote.gstPct}% GST, and send the rest tomorrow.`
    );
  } else if (asksUrgent) {
    notes.push(
      `We understand it's urgent. Rate stays Rs ${quote.unitCost}/unit + ${quote.gstPct}% GST (freight Rs ${quote.shippingCost}).`
    );
  } else {
    notes.push(
      `Yes, stock is ready at Rs ${quote.unitCost}/unit + ${quote.gstPct}% GST (freight Rs ${quote.shippingCost}).`
    );
  }

  let agreedEta = quote.leadTimeHours;
  if (requestedEta !== undefined) {
    if (requestedEta >= quote.leadTimeHours) {
      agreedEta = quote.leadTimeHours;
      notes.push(
        `Dispatch ready in ${agreedEta}h — inside your ${requestedEta}h window.`
      );
    } else if (quote.leadTimeHours - requestedEta <= 1 && quote.leadTimeHours > 1) {
      agreedEta = requestedEta;
      notes.push(`We can prioritize loading for ${agreedEta}h express dispatch.`);
    } else {
      notes.push(
        `Fastest realistic dispatch from ${supplier.area} is ${quote.leadTimeHours}h (you asked for ${requestedEta}h).`
      );
    }
  } else if (asksUrgent) {
    agreedEta = Math.max(1, quote.leadTimeHours <= 3 ? quote.leadTimeHours : quote.leadTimeHours - 1);
    notes.push(
      `I can prioritize packing for Porter/auto dispatch in about ${agreedEta}h from ${supplier.area}.`
    );
  } else {
    const slaNote =
      quote.leadTimeHours <= slaHours
        ? `meets your ${slaHours}h SLA`
        : `${slaHours}h SLA is tight`;
    notes.push(`Pickup/delivery ETA is ${quote.leadTimeHours}h (${slaNote}).`);
  }

  if (!asksPartial) {
    if (requestedQty < quote.moq) {
      notes.push(
        `Standard MOQ is ${quote.moq} ${sku.unit}, though we can release ${requestedQty} ${sku.unit} for this run.`
      );
    } else if (!asksDiscount && !asksUrgent) {
      notes.push(`Full ${requestedQty} ${sku.unit} can be packed today.`);
    }
  }

  const replyText = `${supplier.name} (${desk}): ${notes.join(" ")}`;
  const summary = confirmed
    ? `${supplier.name} confirmed ${requestedQty} ${sku.unit} at Rs ${agreedPrice}/unit, ETA ${agreedEta}h.`
    : `${supplier.name} countered at Rs ${agreedPrice}/unit for ${requestedQty} ${sku.unit}, ETA ${agreedEta}h (awaiting confirmation).`;

  return {
    mode: "fallback",
    replyText,
    extraction: {
      confirmed,
      unitPrice: agreedPrice,
      qty: requestedQty,
      etaHours: agreedEta,
      summary,
    },
  };
}

export async function generateSupplierReply(
  context: SupplierChatContext,
  history: SupplierMessage[],
  userMessage: string
): Promise<GenerateSupplierReplyResult> {
  if (getAiMode() === "gemini") {
    try {
      const historyLines = history
        .slice(-8)
        .map((m) => `${m.sender.toUpperCase()}: ${m.text}`)
        .join("\n");

      const prompt = [
        `You roleplay as ${context.supplier.name} (${context.supplier.area}, contact ${context.supplier.contactPerson ?? "Dispatch"}) responding to a RestockFlow warehouse buyer.`,
        "Stay strictly grounded in the wholesale quote facts below. Never invent products or unrealistic prices.",
        `SKU: ${context.sku.name} (${context.sku.code}), unit=${context.sku.unit} (note: buyer's retailSellingPrice is Rs ${context.sku.sellingPrice} — NEVER quote or extract retailSellingPrice as unitPrice).`,
        context.quote
          ? `Supplier Wholesale Quote: inStock=${context.quote.inStock}, unitCost=Rs ${context.quote.unitCost}, gst=${context.quote.gstPct}%, shipping=Rs ${context.quote.shippingCost}, moq=${context.quote.moq}, leadTimeHours=${context.quote.leadTimeHours}h`
          : "Supplier Wholesale Quote: unavailable / out of stock",
        context.po
          ? `Active PO: ${context.po.poNumber}, qty=${context.po.qty}, unitCost=Rs ${context.po.unitCost}, eta=${context.po.etaHours}h, sla=${context.po.slaHours}h`
          : `Target SLA: ${context.slaHours ?? context.sku.defaultSlaHours}h`,
        historyLines ? `Recent History:\n${historyLines}` : "",
        `Buyer Message: ${JSON.stringify(userMessage)}`,
        `IMPORTANT: extraction.unitPrice MUST be the supplier's wholesale price per unit excl. GST (e.g. ${context.quote?.unitCost ?? "null"}), never the buyer's retailSellingPrice.`,
        'Return strict JSON: {"replyText":"...","extraction":{"confirmed":false,"unitPrice":195,"qty":60,"etaHours":18,"summary":"..."}}',
      ]
        .filter(Boolean)
        .join("\n");

      const raw = await callGeminiJson(prompt);
      const parsed = GeminiReplySchema.parse(raw);

      return {
        mode: "gemini",
        replyText: parsed.replyText.trim(),
        extraction: {
          confirmed: parsed.extraction.confirmed,
          ...(parsed.extraction.unitPrice != null
            ? { unitPrice: Math.round(parsed.extraction.unitPrice * 100) / 100 }
            : {}),
          ...(parsed.extraction.qty != null
            ? { qty: Math.max(1, Math.round(parsed.extraction.qty)) }
            : {}),
          ...(parsed.extraction.etaHours != null
            ? { etaHours: Math.max(1, Math.round(parsed.extraction.etaHours)) }
            : {}),
          summary: parsed.extraction.summary.trim(),
        },
      };
    } catch {
      // Fall back to deterministic grounded supplier simulator
    }
  }

  return generateSupplierReplyFallback(context, userMessage);
}

export async function draftOutreachScripts(
  po: PurchaseOrder,
  sku: Sku,
  supplier: Supplier,
  warehouse?: WarehouseLocation
): Promise<DraftOutreachScriptsResult> {
  const hubName = warehouse?.name ?? "Yeshwanthpur Hub, Bangalore";
  const contact = supplier.contactPerson || supplier.name;

  const fallbackWhatsapp =
    `Hi ${supplier.name} team, RestockFlow here for ${hubName}. ` +
    `${po.poNumber}: ${po.qty} ${sku.unit} ${sku.name} (${sku.code}) ` +
    `@ Rs ${po.unitCost} + ${po.gstPct}% GST (Total Rs ${po.totalCost} incl. Rs ${po.shippingCost} freight). ` +
    `Need dispatch within ${po.etaHours}h (${po.slaHours}h SLA). Please confirm availability and pickup time.`;

  const fallbackCall =
    `Hello ${contact} at ${supplier.name}, this is RestockFlow calling for ${hubName}. ` +
    `We have ${po.poNumber} for ${po.qty} ${sku.unit} of ${sku.name} (${sku.code}) ` +
    `at Rs ${po.unitCost} per unit plus ${po.gstPct}% GST and Rs ${po.shippingCost} shipping, ` +
    `total Rs ${po.totalCost}. Can you confirm stock availability and dispatch within ${po.etaHours} hours?`;

  if (getAiMode() === "gemini") {
    try {
      const prompt = [
        "Draft two concise procurement outreach scripts (WhatsApp message and 30-second phone call script) using exact PO figures.",
        `Supplier: ${supplier.name} (${contact}, ${supplier.area})`,
        `Warehouse: ${hubName}`,
        `PO: ${po.poNumber}, SKU: ${sku.name} (${sku.code}), Qty: ${po.qty} ${sku.unit}, UnitCost: Rs ${po.unitCost}, GST: ${po.gstPct}%, Shipping: Rs ${po.shippingCost}, Total: Rs ${po.totalCost}, ETA: ${po.etaHours}h, SLA: ${po.slaHours}h`,
        'Return strict JSON: {"whatsappScript":"...","callScript":"..."}',
      ].join("\n");

      const raw = await callGeminiJson(prompt);
      const parsed = GeminiScriptsSchema.parse(raw);
      return {
        mode: "gemini",
        whatsappScript: parsed.whatsappScript.trim(),
        callScript: parsed.callScript.trim(),
      };
    } catch {
      // Fall back to deterministic scripts
    }
  }

  return {
    mode: "fallback",
    whatsappScript: fallbackWhatsapp,
    callScript: fallbackCall,
  };
}
