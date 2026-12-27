import type {
  AlertEvent,
  PurchaseOrder,
  Sku,
  Supplier,
  WarehouseLocation,
} from "../types/domain.ts";

export function buildWhatsAppLink(phone: string, message: string): string {
  const digits = phone.replace(/[^\d]/g, "");
  const encoded = encodeURIComponent(message);
  return `https://wa.me/${digits}?text=${encoded}`;
}

export function formatPoEmail(
  po: PurchaseOrder,
  sku: Sku,
  supplier: Supplier,
  warehouse: WarehouseLocation
): { subject: string; body: string } {
  const contact = supplier.contactPerson || supplier.name;
  const subject = `[RestockFlow] ${po.poNumber}: ${po.qty} ${sku.unit} ${sku.name} (${sku.code}) — ${po.slaHours}h SLA`;

  const body = [
    `Dear ${contact} (${supplier.name}),`,
    "",
    `Please confirm and dispatch the following replenishment Purchase Order for ${warehouse.name}:`,
    "",
    `PO Number: ${po.poNumber}`,
    `SKU: ${sku.name} (${sku.code})`,
    `Quantity: ${po.qty} ${sku.unit}`,
    `Unit Rate (excl. GST): INR ${po.unitCost}`,
    `GST: ${po.gstPct}%`,
    `Shipping / Freight: INR ${po.shippingCost}`,
    `Total PO Value (incl. GST & freight): INR ${po.totalCost}`,
    `Expected Delivery / Pickup ETA: ${po.etaHours} hours (Target SLA: ${po.slaHours} hours)`,
    `Delivery Warehouse: ${warehouse.name} (${warehouse.area})`,
    po.negotiatedNote ? `Notes: ${po.negotiatedNote}` : "",
    "",
    "Kindly reply with dispatch confirmation and vehicle/AWB details.",
    "",
    "Regards,",
    `RestockFlow Ops Team — ${warehouse.name}`,
  ]
    .filter((line, idx, arr) => !(line === "" && arr[idx - 1] === ""))
    .join("\n");

  return { subject, body };
}

export async function sendTelegramAlert(
  alert: AlertEvent,
  supplier?: Supplier,
  purchaseOrder?: PurchaseOrder | null
): Promise<{ sent: boolean; reason?: string }> {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  const chatId = process.env.TELEGRAM_CHAT_ID?.trim();

  if (!token || !chatId) {
    return {
      sent: false,
      reason: "Telegram credentials not configured",
    };
  }

  const lines = [
    `[RestockFlow ${alert.type}] ${alert.title}`,
    alert.message,
  ];
  if (supplier) {
    lines.push(`Recommended Supplier: ${supplier.name} (${supplier.phone})`);
  }
  if (purchaseOrder?.whatsappScript) {
    lines.push(`Drafted Text: ${purchaseOrder.whatsappScript}`);
    if (supplier?.phone) {
      lines.push(
        `Send on WhatsApp: ${buildWhatsAppLink(supplier.phone, purchaseOrder.whatsappScript)}`
      );
    }
  }
  if (alert.b2bFallbacks && alert.b2bFallbacks.length > 0) {
    lines.push(
      `Tier 3 B2B Fallbacks: ${alert.b2bFallbacks.map((b) => `${b.platform}: ${b.url}`).join(" | ")}`
    );
  }

  try {
    const res = await fetch(
      `https://api.telegram.org/bot${encodeURIComponent(token)}/sendMessage`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chat_id: chatId,
          text: lines.join("\n"),
          disable_web_page_preview: true,
        }),
        signal: AbortSignal.timeout(5000),
      }
    );

    if (!res.ok) {
      return {
        sent: false,
        reason: `Telegram API returned HTTP ${res.status}`,
      };
    }

    return { sent: true };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown network error";
    return {
      sent: false,
      reason: `Telegram dispatch failed: ${message}`,
    };
  }
}

export async function sendDiscordAlert(
  alert: AlertEvent,
  supplier?: Supplier,
  purchaseOrder?: PurchaseOrder | null
): Promise<{ sent: boolean; reason?: string }> {
  const webhookUrl = process.env.DISCORD_WEBHOOK_URL?.trim();

  if (!webhookUrl) {
    return {
      sent: false,
      reason: "Discord webhook not configured",
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(webhookUrl);
  } catch {
    return { sent: false, reason: "Invalid Discord webhook URL" };
  }

  const allowedHosts = new Set([
    "discord.com",
    "discordapp.com",
    "canary.discord.com",
    "ptb.discord.com",
  ]);
  if (
    parsed.protocol !== "https:" ||
    !allowedHosts.has(parsed.hostname.toLowerCase()) ||
    !parsed.pathname.startsWith("/api/webhooks/")
  ) {
    return { sent: false, reason: "URL is not a valid Discord webhook endpoint" };
  }

  const color =
    alert.type === "PAUSE_CHANNEL"
      ? 0xdc2626
      : alert.type === "BUY_MORE"
        ? 0xea580c
        : 0x059669;

  const fields: Array<{ name: string; value: string; inline?: boolean }> = [];
  if (supplier) {
    fields.push({
      name: "Recommended Supplier",
      value: `${supplier.name} (${supplier.area})\n${supplier.phone}`,
      inline: false,
    });
  }
  if (purchaseOrder?.whatsappScript) {
    fields.push({
      name: `Auto-Drafted Text (${purchaseOrder.poNumber})`,
      value: purchaseOrder.whatsappScript.slice(0, 1024),
      inline: false,
    });
    if (supplier?.phone) {
      const waUrl = buildWhatsAppLink(supplier.phone, purchaseOrder.whatsappScript);
      if (waUrl.length <= 1000) {
        fields.push({
          name: "Reach Supplier Now",
          value: `[Send on WhatsApp (pre-filled text)](${waUrl}) · Call: ${supplier.phone}`,
          inline: false,
        });
      }
    }
    fields.push({
      name: "Automated Follow-up",
      value: "Auto-call scheduled in 6h if unanswered, then cascades P1 -> P2 -> P3.",
      inline: false,
    });
  }
  if (alert.b2bFallbacks && alert.b2bFallbacks.length > 0) {
    fields.push({
      name: "Tier 3 B2B Fallbacks",
      value: alert.b2bFallbacks.map((b) => `[${b.platform}](${b.url})`).join(" · "),
      inline: false,
    });
  }

  try {
    const res = await fetch(webhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        username: "RestockFlow Alerts",
        embeds: [
          {
            title: `[${alert.type}] ${alert.title}`.slice(0, 256),
            description: alert.message.slice(0, 4096),
            color,
            fields,
            timestamp: alert.createdAt || new Date().toISOString(),
          },
        ],
      }),
      signal: AbortSignal.timeout(5000),
    });

    if (!res.ok) {
      return {
        sent: false,
        reason: `Discord webhook returned HTTP ${res.status}`,
      };
    }

    return { sent: true };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown network error";
    return {
      sent: false,
      reason: `Discord dispatch failed: ${message}`,
    };
  }
}

export async function sendAlertNotifications(
  alert: AlertEvent,
  supplier?: Supplier,
  purchaseOrder?: PurchaseOrder | null
): Promise<{
  telegram: { sent: boolean; reason?: string };
  discord: { sent: boolean; reason?: string };
}> {
  const [telegram, discord] = await Promise.all([
    sendTelegramAlert(alert, supplier, purchaseOrder),
    sendDiscordAlert(alert, supplier, purchaseOrder),
  ]);
  return { telegram, discord };
}
