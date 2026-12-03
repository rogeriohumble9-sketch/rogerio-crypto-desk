import { describe, expect, it } from "vitest";
import { applyPayload, buildRealView, emptyRealAccount, parsePayload } from "../src/domain/realAccount.js";

const NOW = Date.parse("2026-12-02T23:10:00-03:00");
const first = {
  asOf: "2026-12-02T22:55:00-03:00",
  source: "Conector Coinbase",
  baseUsd: 60.58,
  assets: [
    { symbol: "USDC", qty: 45.102905, priceUsd: 1 },
    { symbol: "XRP", qty: 16.599359, priceUsd: 0.9324 },
  ],
};

describe("conta real Coinbase (snapshot publicado)", () => {
  it("calcula valores e total no servidor", () => {
    const parsed = parsePayload(first, NOW);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.value.totalUsd).toBeCloseTo(60.58, 2);
    expect(parsed.value.assets[1].valueUsd).toBeCloseTo(15.4773, 3);
  });

  it("rejeita horário sem fuso, futuro e quantidade inválida", () => {
    expect(parsePayload({ ...first, asOf: "2026-12-02T22:55:00" }, NOW).ok).toBe(false);
    expect(parsePayload({ ...first, asOf: "2026-12-03T22:55:00-03:00" }, NOW).ok).toBe(false);
    expect(parsePayload({ ...first, assets: [{ symbol: "XRP", qty: -1, priceUsd: 1 }] }, NOW).ok).toBe(false);
    expect(parsePayload({ ...first, assets: [] }, NOW).ok).toBe(false);
  });

  it("acumula histórico, funde operações por id e calcula P&L do dia e acumulado", () => {
    const a = parsePayload(first, NOW);
    if (!a.ok) throw new Error("x");
    let store = applyPayload(emptyRealAccount(), a.value, NOW);
    const b = parsePayload(
      {
        asOf: "2026-12-03T01:10:00-03:00",
        assets: [{ symbol: "USDC", qty: 61.0, priceUsd: 1 }],
        operations: [{ id: "o1", t: "2026-12-03T00:40:00-03:00", pair: "xrp-usdc", side: "SELL", pnlUsd: 0.4 }],
      },
      Date.parse("2026-12-03T01:15:00-03:00"),
    );
    if (!b.ok) throw new Error(b.error);
    store = applyPayload(store, b.value, NOW);
    store = applyPayload(store, b.value, NOW);
    expect(store.history).toHaveLength(2);
    expect(store.operations).toHaveLength(1);
    expect(store.operations[0].pair).toBe("XRP-USDC");
    const view = buildRealView(store);
    expect(view.totalPnlUsd).toBeCloseTo(61 - 60.58, 4);
    expect(view.dayStartUsd).toBeCloseTo(60.58, 2);
    expect(view.dayPnlUsd).toBeCloseTo(61 - 60.58, 2);
  });

  it("snapshot antigo não troca o saldo exibido e o histórico reposto restaura após reinício", () => {
    const a = parsePayload(first, NOW);
    if (!a.ok) throw new Error("x");
    const restored = applyPayload(emptyRealAccount(), { ...a.value, history: [{ t: Date.parse("2026-12-02T21:55:00-03:00"), totalUsd: 60.1 }] }, NOW);
    expect(restored.history).toHaveLength(2);
    const older = parsePayload({ ...first, asOf: "2026-12-02T20:00:00-03:00" }, NOW);
    if (!older.ok) throw new Error("x");
    const kept = applyPayload(restored, older.value, NOW);
    expect(kept.snapshot?.asOf).toBe(Date.parse("2026-12-02T22:55:00-03:00"));
  });
});
