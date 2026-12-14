/**
 * Conta real FOTmarkets (MT5 1545579): a mesa NÃO acessa o MT5. Ela só guarda e exibe
 * o snapshot publicado por um script externo (POST /api/fot-account), lido do terminal
 * em modo somente leitura. Cada envio substitui a lista inteira de operações.
 */
import { parseTime, type ParseResult } from "./realAccount.js";

export const MAX_FOT_TRADES = 500;

export interface FotTrade {
  id: string;
  symbol: string;
  side: "BUY" | "SELL";
  volume: number;
  openedAt: number;
  openPrice: number;
  closedAt: number | null;
  closePrice: number | null;
  pnlUsd: number | null;
  status: "aberta" | "fechada";
  origin: "robo" | "manual";
  note: string;
  /** opcionais (aditivos): stop, alvo e preço atual da posição */
  sl?: number | null;
  tp?: number | null;
  priceCurrent?: number | null;
}

export interface FotAccountInfo {
  login: number | null;
  balance: number | null;
  credit: number | null;
  equity: number | null;
}

export interface FotStore {
  asOf: number | null;
  receivedAt: number | null;
  source: string;
  account: FotAccountInfo;
  trades: FotTrade[];
}

export function emptyFotAccount(): FotStore {
  return { asOf: null, receivedAt: null, source: "", account: { login: null, balance: null, credit: null, equity: null }, trades: [] };
}

function finite(value: unknown): number | null {
  if (typeof value === "string" && value.trim() !== "") value = Number(value);
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function text(value: unknown, max: number): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

export function parseFotPayload(body: Record<string, unknown>, now: number): ParseResult<FotStore> {
  const asOf = parseTime(body.asOf);
  if (asOf == null) return { ok: false, error: "asOf inválido: use ISO 8601 com fuso." };
  if (asOf > now + 10 * 60_000) return { ok: false, error: "asOf está no futuro." };
  if (!Array.isArray(body.trades) || body.trades.length > MAX_FOT_TRADES) return { ok: false, error: "trades deve ser uma lista (máx. 500)." };
  const trades: FotTrade[] = [];
  for (const raw of body.trades) {
    const item = (raw ?? {}) as Record<string, unknown>;
    const id = text(item.id, 80);
    const symbol = text(item.symbol, 30);
    const side = text(item.side, 4).toUpperCase();
    const volume = finite(item.volume);
    const openedAt = parseTime(item.openedAt);
    const openPrice = finite(item.openPrice);
    const status = text(item.status, 10).toLowerCase();
    const origin = text(item.origin, 10).toLowerCase();
    if (!id || !symbol || (side !== "BUY" && side !== "SELL") || volume == null || volume < 0 || openedAt == null || openPrice == null) {
      return { ok: false, error: "trades: item inválido (id, symbol, side BUY|SELL, volume, openedAt com fuso, openPrice)." };
    }
    if (status !== "aberta" && status !== "fechada") return { ok: false, error: `trade ${id}: status deve ser aberta|fechada.` };
    if (origin !== "robo" && origin !== "manual") return { ok: false, error: `trade ${id}: origin deve ser robo|manual.` };
    const closedAt = item.closedAt == null ? null : parseTime(item.closedAt);
    if (item.closedAt != null && closedAt == null) return { ok: false, error: `trade ${id}: closedAt inválido.` };
    trades.push({
      id, symbol, side: side as "BUY" | "SELL", volume, openedAt, openPrice, closedAt,
      closePrice: finite(item.closePrice), pnlUsd: finite(item.pnlUsd),
      status: status as "aberta" | "fechada", origin: origin as "robo" | "manual", note: text(item.note, 200),
      sl: finite(item.sl), tp: finite(item.tp), priceCurrent: finite(item.priceCurrent),
    });
  }
  const acc = (body.account ?? {}) as Record<string, unknown>;
  return {
    ok: true,
    value: {
      asOf, receivedAt: now, source: text(body.source, 120) || "MT5 FOTmarkets (somente leitura)",
      account: { login: finite(acc.login), balance: finite(acc.balance), credit: finite(acc.credit), equity: finite(acc.equity) },
      trades: trades.sort((a, b) => a.openedAt - b.openedAt),
    },
  };
}
