import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createSeedState } from "../data/seed.ts";
import {
  draftOutreachScripts,
  generateSupplierReply,
  getAiMode,
  parseUnstructuredOrder,
} from "./ai.ts";
import { generateSampleOrdersCsv, parseOrdersCsv } from "./csv.ts";
import {
  buildWhatsAppLink,
  formatPoEmail,
  sendDiscordAlert,
  sendTelegramAlert,
} from "./notify.ts";
import { getVoiceMode, triggerOutboundVoiceCall } from "./voice.ts";

describe("RestockFlow AI, CSV, Notify & Voice Adapters", () => {
  it("parses messy urgent Amazon 2pm order text into structured SKUs in deterministic fallback mode", async () => {
    const state = createSeedState();
    const prevKey = process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_API_KEY;

    try {
      assert.equal(getAiMode(), "fallback");
      const result = await parseUnstructuredOrder(
        "Urgent Amazon 2pm order: 50 pcs steel water bottle 1L and 20 travel coffee mugs, deliver within 6 hours",
        state.skus
      );

      assert.equal(result.mode, "fallback");
      assert.equal(result.orders.length, 2);

      const bottle = result.orders.find((o) => o.skuCode === "RF-BTL-1000");
      assert.ok(bottle, "Expected RF-BTL-1000 to be matched");
      assert.equal(bottle.qty, 50);
      assert.equal(bottle.channel, "Amazon");
      assert.equal(bottle.slaHours, 6);
      assert.ok(bottle.confidence >= 0.65);

      const mug = result.orders.find((o) => o.skuCode === "RF-MUG-350");
      assert.ok(mug, "Expected RF-MUG-350 to be matched");
      assert.equal(mug.qty, 20);
      assert.equal(mug.channel, "Amazon");
      assert.equal(mug.slaHours, 6);
    } finally {
      if (prevKey !== undefined) {
        process.env.GEMINI_API_KEY = prevKey;
      } else {
        delete process.env.GEMINI_API_KEY;
      }
    }
  });

  it("handles fuzzy SKU aliases, exact SKU codes, customerRef, and empty input", async () => {
    const state = createSeedState();
    const prevKey = process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_API_KEY;

    try {
      const fuzzy = await parseUnstructuredOrder(
        "Blinkit ref: BLK-908 send 15 10k powerbanks and 30 braided usb-c cables; 10 x RF-LUNCH-3C ASAP",
        state.skus
      );
      assert.equal(fuzzy.mode, "fallback");
      assert.equal(fuzzy.orders.length, 3);
      assert.equal(fuzzy.orders[0].channel, "Blinkit");
      assert.equal(fuzzy.orders[0].slaHours, 6);
      assert.equal(fuzzy.orders[0].customerRef, "BLK-908");
      assert.equal(fuzzy.orders.find((o) => o.skuCode === "RF-PWR-10K")?.qty, 15);
      assert.equal(fuzzy.orders.find((o) => o.skuCode === "RF-USB-C100")?.qty, 30);
      assert.equal(fuzzy.orders.find((o) => o.skuCode === "RF-LUNCH-3C")?.qty, 10);

      const emptyRes = await parseUnstructuredOrder("   ", state.skus);
      assert.equal(emptyRes.orders.length, 0);
    } finally {
      if (prevKey !== undefined) {
        process.env.GEMINI_API_KEY = prevKey;
      } else {
        delete process.env.GEMINI_API_KEY;
      }
    }
  });

  it("generates grounded supplier replies for availability, negotiation, partial qty, and OOS", async () => {
    const state = createSeedState();
    const prevKey = process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_API_KEY;

    try {
      const chickpet = state.suppliers.find((s) => s.id === "sup-chickpet")!;
      const bottle = state.skus.find((s) => s.code === "RF-BTL-1000")!;
      const chickpetQuote = state.quotes.find(
        (q) => q.skuCode === "RF-BTL-1000" && q.supplierId === "sup-chickpet"
      )!;

      // 1. Standard availability & urgent ETA confirmation
      const avail = await generateSupplierReply(
        { supplier: chickpet, sku: bottle, quote: chickpetQuote, slaHours: 6 },
        [],
        "Need 50 pcs urgently within 2 hours, confirm rate and availability."
      );
      assert.equal(avail.mode, "fallback");
      assert.ok(avail.replyText.includes("Chickpet Wholesale Hub"));
      assert.equal(avail.extraction.confirmed, true);
      assert.equal(avail.extraction.qty, 50);
      assert.equal(avail.extraction.unitPrice, chickpetQuote.unitCost);
      assert.equal(avail.extraction.etaHours, chickpetQuote.leadTimeHours);

      // 2. Reasonable discount negotiation (within 6% floor)
      const acceptedNeg = await generateSupplierReply(
        { supplier: chickpet, sku: bottle, quote: chickpetQuote, slaHours: 6 },
        [],
        "Can you confirm 50 pcs at Rs 290 per unit?"
      );
      assert.equal(acceptedNeg.extraction.confirmed, true);
      assert.equal(acceptedNeg.extraction.unitPrice, 290);

      // 3. Aggressive lowball price -> counter-offer with confirmed: false
      const counterNeg = await generateSupplierReply(
        { supplier: chickpet, sku: bottle, quote: chickpetQuote, slaHours: 6 },
        [],
        "Will you supply 50 pcs at Rs 180 per unit?"
      );
      assert.equal(counterNeg.extraction.confirmed, false);
      assert.ok((counterNeg.extraction.unitPrice ?? 0) > 180);

      // 4. OOS quote
      const oosQuote = { ...chickpetQuote, inStock: false };
      const oosReply = await generateSupplierReply(
        { supplier: chickpet, sku: bottle, quote: oosQuote },
        [],
        "Do you have 50 pcs right now?"
      );
      assert.equal(oosReply.extraction.confirmed, false);
      assert.ok(oosReply.replyText.toLowerCase().includes("out of stock"));
    } finally {
      if (prevKey !== undefined) {
        process.env.GEMINI_API_KEY = prevKey;
      } else {
        delete process.env.GEMINI_API_KEY;
      }
    }
  });

  it("drafts grounded WhatsApp and Call scripts in fallback mode", async () => {
    const state = createSeedState();
    const prevKey = process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_API_KEY;

    try {
      const po = state.purchaseOrders[0];
      const sku = state.skus.find((s) => s.code === po.skuCode)!;
      const sup = state.suppliers.find((s) => s.id === po.supplierId)!;
      const scripts = await draftOutreachScripts(po, sku, sup, state.settings.warehouse);

      assert.equal(scripts.mode, "fallback");
      assert.ok(scripts.whatsappScript.includes(po.poNumber));
      assert.ok(scripts.whatsappScript.includes(sku.code));
      assert.ok(scripts.callScript.includes(sup.name));
      assert.ok(scripts.callScript.includes(state.settings.warehouse.name));
    } finally {
      if (prevKey !== undefined) {
        process.env.GEMINI_API_KEY = prevKey;
      } else {
        delete process.env.GEMINI_API_KEY;
      }
    }
  });

  it("supports Gemini REST when configured and safely falls back on malformed Gemini JSON or HTTP error", async () => {
    const state = createSeedState();
    const prevKey = process.env.GEMINI_API_KEY;
    const prevFetch = globalThis.fetch;

    try {
      process.env.GEMINI_API_KEY = "test-fake-gemini-key";
      assert.equal(getAiMode(), "gemini");

      // 1. Valid Gemini JSON response
      globalThis.fetch = (async () =>
        new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: JSON.stringify({
                        orders: [
                          {
                            skuCode: "RF-BTL-1000",
                            qty: 50,
                            channel: "Amazon",
                            slaHours: 6,
                            confidence: 0.98,
                          },
                        ],
                        notes: "Parsed by mocked Gemini",
                      }),
                    },
                  ],
                },
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        )) as typeof fetch;

      const geminiOk = await parseUnstructuredOrder("50 bottles amazon 6h", state.skus);
      assert.equal(geminiOk.mode, "gemini");
      assert.equal(geminiOk.orders.length, 1);
      assert.equal(geminiOk.orders[0].skuCode, "RF-BTL-1000");

      // 2. Malformed Gemini JSON -> graceful fallback without throwing
      globalThis.fetch = (async () =>
        new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [{ text: "not valid json {{{" }],
                },
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        )) as typeof fetch;

      const malformedFallback = await parseUnstructuredOrder(
        "Urgent Amazon order: 50 pcs steel water bottle 1L within 6 hours",
        state.skus
      );
      assert.equal(malformedFallback.mode, "fallback");
      assert.equal(malformedFallback.orders.length, 1);
      assert.equal(malformedFallback.orders[0].skuCode, "RF-BTL-1000");
      assert.equal(malformedFallback.orders[0].qty, 50);

      // 3. Gemini HTTP 500 on supplier reply -> graceful fallback
      globalThis.fetch = (async () =>
        new Response("Upstream error", { status: 500 })) as typeof fetch;

      const sup = state.suppliers[0];
      const sku = state.skus[0];
      const quote = state.quotes.find((q) => q.skuCode === sku.code && q.supplierId === sup.id)!;
      const replyFallback = await generateSupplierReply(
        { supplier: sup, sku, quote },
        [],
        "Need 50 pcs ASAP"
      );
      assert.equal(replyFallback.mode, "fallback");
      assert.equal(replyFallback.extraction.confirmed, true);
    } finally {
      globalThis.fetch = prevFetch;
      if (prevKey !== undefined) {
        process.env.GEMINI_API_KEY = prevKey;
      } else {
        delete process.env.GEMINI_API_KEY;
      }
    }
  });

  it("parses and generates CSV orders cleanly and formats WhatsApp/Email/Voice/Telegram adapters", async () => {
    const state = createSeedState();
    const sampleCsv = generateSampleOrdersCsv(state.skus);
    const parsedSample = parseOrdersCsv(sampleCsv);

    assert.equal(parsedSample.errors.length, 0);
    assert.equal(parsedSample.rows.length, 3);
    assert.equal(parsedSample.rows[0].skuCode, "RF-BTL-1000");
    assert.equal(parsedSample.rows[0].channel, "Amazon");
    assert.equal(parsedSample.rows[0].qty, 50);
    assert.equal(parsedSample.rows[0].slaHours, 6);

    const messyCsv = [
      "externalOrderId,channel,skuCode,qty,slaHours,customerRef",
      "",
      'ORD-1,blinkit,rf-mug-350,12,4,"Koramangala, BLR"',
      "ORD-2,InvalidChannel,RF-BTL-1000,10,6,BadRow",
      "ORD-3,Shopify,RF-PWR-10K,-5,12,BadQty",
    ].join("\n");
    const parsedMessy = parseOrdersCsv(messyCsv);
    assert.equal(parsedMessy.rows.length, 1);
    assert.equal(parsedMessy.rows[0].skuCode, "RF-MUG-350");
    assert.equal(parsedMessy.rows[0].customerRef, "Koramangala, BLR");
    assert.equal(parsedMessy.errors.length, 2);

    const wa = buildWhatsAppLink("+91 84678-46891", "Need 50 pcs");
    assert.equal(wa, "https://wa.me/918467846891?text=Need%2050%20pcs");

    const po = state.purchaseOrders[0];
    const sku = state.skus.find((s) => s.code === po.skuCode)!;
    const sup = state.suppliers.find((s) => s.id === po.supplierId)!;
    const email = formatPoEmail(po, sku, sup, state.settings.warehouse);
    assert.ok(email.subject.includes(po.poNumber));
    assert.ok(email.body.includes(sup.name));

    const prevToken = process.env.TELEGRAM_BOT_TOKEN;
    const prevChat = process.env.TELEGRAM_CHAT_ID;
    const prevDiscord = process.env.DISCORD_WEBHOOK_URL;
    const prevVoice = process.env.VOICE_PROVIDER;
    delete process.env.TELEGRAM_BOT_TOKEN;
    delete process.env.TELEGRAM_CHAT_ID;
    delete process.env.DISCORD_WEBHOOK_URL;
    delete process.env.VOICE_PROVIDER;

    try {
      const tg = await sendTelegramAlert(state.alerts[0], sup);
      assert.equal(tg.sent, false);

      const dcUnset = await sendDiscordAlert(state.alerts[0], sup);
      assert.equal(dcUnset.sent, false);

      process.env.DISCORD_WEBHOOK_URL = "https://example.com/not-discord";
      const dcInvalid = await sendDiscordAlert(state.alerts[0], sup);
      assert.equal(dcInvalid.sent, false);

      assert.equal(getVoiceMode(), "simulator");
      const voiceRes = await triggerOutboundVoiceCall({
        supplier: sup,
        po,
        sku,
        script: "Test script",
      });
      assert.equal(voiceRes.mode, "simulator");
      assert.equal(voiceRes.dispatched, false);

      // CallKaro native adapter: E.164 normalization, X-API-KEY header, dynamic metadata & error detail
      process.env.VOICE_PROVIDER = "callkaro";
      process.env.VOICE_API_KEY = "ck_api_test_key";
      process.env.VOICE_AGENT_ID = "agent_test_123";
      assert.equal(getVoiceMode(), "callkaro");

      const originalFetch = globalThis.fetch;
      let capturedUrl = "";
      let capturedHeaders: Record<string, string> = {};
      let capturedBody: Record<string, unknown> = {};
      try {
        globalThis.fetch = (async (input, init) => {
          capturedUrl = String(input);
          capturedHeaders = (init?.headers ?? {}) as Record<string, string>;
          capturedBody = JSON.parse(String(init?.body ?? "{}")) as Record<
            string,
            unknown
          >;
          return new Response(JSON.stringify({ call_id: "ck-call-99" }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }) as typeof fetch;

        const okCall = await triggerOutboundVoiceCall({
          supplier: sup,
          po,
          sku,
          script: "Hello from RestockFlow",
          phoneOverride: "8467846891",
          warehouseName: state.settings.warehouse.name,
        });
        assert.equal(okCall.dispatched, true);
        assert.equal(okCall.externalCallId, "ck-call-99");
        assert.equal(capturedUrl, "https://api.callkaro.ai/call/outbound");
        assert.equal(capturedHeaders["X-API-KEY"], "ck_api_test_key");
        assert.equal(capturedBody.to_number, "+918467846891");
        assert.equal(capturedBody.agent_id, "agent_test_123");
        const meta = capturedBody.metadata as Record<string, string>;
        assert.equal(meta.sku_code, sku.code);
        assert.equal(meta.po_number, po.poNumber);

        globalThis.fetch = (async () =>
          new Response(JSON.stringify({ message: "Outbound phone number required" }), {
            status: 400,
            headers: { "Content-Type": "application/json" },
          })) as typeof fetch;

        const errCall = await triggerOutboundVoiceCall({
          supplier: sup,
          po,
          sku,
          script: "Hello",
        });
        assert.equal(errCall.dispatched, false);
        assert.ok(errCall.message.includes("Outbound phone number required"));
      } finally {
        globalThis.fetch = originalFetch;
        delete process.env.VOICE_API_KEY;
        delete process.env.VOICE_AGENT_ID;
      }
    } finally {
      if (prevToken !== undefined) process.env.TELEGRAM_BOT_TOKEN = prevToken;
      if (prevChat !== undefined) process.env.TELEGRAM_CHAT_ID = prevChat;
      if (prevDiscord !== undefined) process.env.DISCORD_WEBHOOK_URL = prevDiscord;
      else delete process.env.DISCORD_WEBHOOK_URL;
      if (prevVoice !== undefined) process.env.VOICE_PROVIDER = prevVoice;
    }
  });
});
