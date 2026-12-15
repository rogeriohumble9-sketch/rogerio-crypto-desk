/**
 * Sinais para o robô das baleias na FOT (MT5). A mesa só guarda e entrega os sinais
 * publicados pela rotina das baleias (POST /api/fot-signal, Bearer). Quem decide e
 * envia ordens é o robô no notebook do Rogerio, com as próprias travas de risco.
 */
import { parseTime, type ParseResult } from "./realAccount.js";

export const MAX_FOT_SIGNALS = 50;
export const MAX_SIGNAL_VALIDITY_MS = 24 * 60 * 60_000;

export interface FotSignal {
  id: string;
  symbol: "BTCUSD";
  side: "buy" | "sell";
  source: string;
  whaleNote: string;
  createdAt: string;
  validUntil: string;
  receivedAt: string;
}

export interface FotSignalStore {
  signals: FotSignal[];
}

export function emptyFotSignals(): FotSignalStore {
  return { signals: [] };
}

function text(value: unknown, max: number): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

export function parseFotSignal(body: Record<string, unknown>, now: number): ParseResult<FotSignal> {
  const id = text(body.id, 80);
  if (!id || !/^[A-Za-z0-9_.:-]+$/.test(id)) return { ok: false, error: "id inválido (letras, números, _ . : -)." };
  const symbol = text(body.symbol, 20).toUpperCase();
  if (symbol !== "BTCUSD") return { ok: false, error: "symbol deve ser BTCUSD." };
  const side = text(body.side, 4).toLowerCase();
  if (side !== "buy" && side !== "sell") return { ok: false, error: "side deve ser buy|sell." };
  const createdAt = parseTime(body.createdAt);
  const validUntil = parseTime(body.validUntil);
  if (createdAt == null || validUntil == null) return { ok: false, error: "createdAt e validUntil devem ser ISO 8601 com fuso." };
  if (createdAt > now + 10 * 60_000) return { ok: false, error: "createdAt está no futuro." };
  if (validUntil <= createdAt || validUntil - createdAt > MAX_SIGNAL_VALIDITY_MS) return { ok: false, error: "validUntil deve ser depois de createdAt e no máximo 24 h depois." };
  return {
    ok: true,
    value: {
      id, symbol: "BTCUSD", side, source: text(body.source, 40) || "baleia", whaleNote: text(body.whaleNote, 300),
      createdAt: new Date(createdAt).toISOString(), validUntil: new Date(validUntil).toISOString(), receivedAt: new Date(now).toISOString(),
    },
  };
}

/** Acrescenta o sinal; id repetido é ignorado (o primeiro vale). Mantém os 50 mais recentes. */
export function addFotSignal(store: FotSignalStore, signal: FotSignal): { store: FotSignalStore; added: boolean } {
  if (store.signals.some((s) => s.id === signal.id)) return { store, added: false };
  const signals = [...store.signals, signal].sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt)).slice(-MAX_FOT_SIGNALS);
  return { store: { signals }, added: true };
}
