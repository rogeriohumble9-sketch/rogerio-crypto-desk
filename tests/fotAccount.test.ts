import { describe, expect, it } from "vitest";
import { parseFotPayload } from "../src/domain/fotAccount.js";

const NOW = Date.parse("2026-12-12T11:30:00-03:00");
const ok = {
  asOf: "2026-12-12T11:20:00-03:00",
  account: { login: 1545579, balance: 80.08, credit: 10.36, equity: 93.83 },
  trades: [
    { id: "fot-1", symbol: "GOLD", side: "BUY", volume: 0.01, openedAt: "2026-12-11T18:38:53-03:00", openPrice: 3729.39, status: "aberta", origin: "manual", pnlUsd: 1.07 },
  ],
};

describe("conta real FOTmarkets (snapshot publicado)", () => {
  it("aceita operações válidas", () => {
    const r = parseFotPayload(ok, NOW);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value.trades[0].symbol).toBe("GOLD");
  });
  it("rejeita horário sem fuso e origem inválida", () => {
    expect(parseFotPayload({ ...ok, asOf: "2026-12-12T11:20:00" }, NOW).ok).toBe(false);
    expect(parseFotPayload({ ...ok, trades: [{ ...ok.trades[0], origin: "x" }] }, NOW).ok).toBe(false);
  });
});
