import { describe, expect, it } from "vitest";
import { addFotSignal, emptyFotSignals, parseFotSignal } from "../src/domain/fotSignal.js";

const NOW = Date.parse("2026-12-15T21:00:00-03:00");
const ok = { id: "S010", symbol: "BTCUSD", side: "buy", source: "baleia", whaleNote: "saída de exchange", createdAt: "2026-12-15T21:00:00-03:00", validUntil: "2026-12-15T22:00:00-03:00" };

describe("sinais do robô das baleias (FOT)", () => {
  it("aceita sinal válido", () => {
    const r = parseFotSignal(ok, NOW);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value.side).toBe("buy");
  });
  it("rejeita símbolo, lado e horários inválidos", () => {
    expect(parseFotSignal({ ...ok, symbol: "ETHUSD" }, NOW).ok).toBe(false);
    expect(parseFotSignal({ ...ok, side: "long" }, NOW).ok).toBe(false);
    expect(parseFotSignal({ ...ok, createdAt: "2026-12-15T21:00:00" }, NOW).ok).toBe(false);
    expect(parseFotSignal({ ...ok, validUntil: "2026-12-15T20:00:00-03:00" }, NOW).ok).toBe(false);
  });
  it("ignora id repetido", () => {
    const r = parseFotSignal(ok, NOW);
    if (!r.ok) throw new Error("x");
    const a = addFotSignal(emptyFotSignals(), r.value);
    const b = addFotSignal(a.store, r.value);
    expect(a.added).toBe(true);
    expect(b.added).toBe(false);
    expect(b.store.signals.length).toBe(1);
  });
});
