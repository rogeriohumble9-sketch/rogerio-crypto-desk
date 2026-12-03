/**
 * Conta real (Coinbase): a mesa NÃO tem acesso à Coinbase. Ela só guarda e exibe
 * snapshots publicados por uma rotina externa (POST /api/real-account).
 * Nenhuma chave ou credencial da Coinbase entra aqui.
 */
import { sessionDate } from "../shared/time.js";

export const DEFAULT_REAL_BASE_USD = 60.58;
export const MAX_HISTORY = 1500;
export const MAX_OPERATIONS = 300;

export interface RealAsset {
  symbol: string;
  qty: number;
  priceUsd: number;
  valueUsd: number;
}

export interface RealPoint {
  t: number;
  totalUsd: number;
}

export interface RealOperation {
  id: string;
  t: number;
  pair: string;
  side: "BUY" | "SELL";
  qty: number | null;
  priceUsd: number | null;
  feeUsd: number | null;
  pnlUsd: number | null;
  status: string;
  note: string;
}

export interface RealSnapshot {
  asOf: number;
  receivedAt: number;
  source: string;
  totalUsd: number;
  assets: RealAsset[];
}

export interface RealAccountStore {
  snapshot: RealSnapshot | null;
  baseUsd: number;
  history: RealPoint[];
  operations: RealOperation[];
}

export interface RealAccountView extends RealAccountStore {
  dayStartUsd: number | null;
  dayPnlUsd: number | null;
  totalPnlUsd: number | null;
  totalPnlPct: number | null;
  dayPnlPct: number | null;
}

export function emptyRealAccount(): RealAccountStore {
  return { snapshot: null, baseUsd: DEFAULT_REAL_BASE_USD, history: [], operations: [] };
}

function finite(value: unknown): number | null {
  if (typeof value === "string" && value.trim() !== "") value = Number(value);
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function text(value: unknown, max: number): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

/** Aceita ISO 8601 (com fuso) ou epoch em ms. Rejeita datas sem fuso para não errar o horário. */
export function parseTime(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) && value > 1e11 ? value : null;
  if (typeof value !== "string") return null;
  const v = value.trim();
  if (!/(Z|[+-]\d{2}:?\d{2})$/i.test(v)) return null;
  const ms = Date.parse(v);
  return Number.isFinite(ms) ? ms : null;
}

export type ParseResult<T> = { ok: true; value: T } | { ok: false; error: string };

export interface ParsedPayload {
  asOf: number;
  source: string;
  baseUsd: number | null;
  assets: RealAsset[];
  totalUsd: number;
  history: RealPoint[];
  operations: RealOperation[];
}

export function parsePayload(body: Record<string, unknown>, now: number): ParseResult<ParsedPayload> {
  const asOf = parseTime(body.asOf);
  if (asOf == null) return { ok: false, error: "asOf inválido: use ISO 8601 com fuso, ex.: 2026-12-02T22:55:00-03:00." };
  if (asOf > now + 10 * 60_000) return { ok: false, error: "asOf está no futuro." };
  if (!Array.isArray(body.assets) || body.assets.length === 0 || body.assets.length > 50) return { ok: false, error: "assets deve ser uma lista com 1 a 50 itens." };
  const assets: RealAsset[] = [];
  for (const raw of body.assets) {
    const item = (raw ?? {}) as Record<string, unknown>;
    const symbol = text(item.symbol, 20).toUpperCase();
    const qty = finite(item.qty);
    const priceUsd = finite(item.priceUsd);
    if (!/^[A-Z0-9]{2,20}$/.test(symbol)) return { ok: false, error: "asset.symbol inválido." };
    if (qty == null || qty < 0) return { ok: false, error: `asset ${symbol}: qty inválida.` };
    if (priceUsd == null || priceUsd < 0) return { ok: false, error: `asset ${symbol}: priceUsd inválido.` };
    assets.push({ symbol, qty, priceUsd, valueUsd: qty * priceUsd });
  }
  const totalUsd = assets.reduce((sum, a) => sum + a.valueUsd, 0);
  const baseRaw = body.baseUsd == null ? null : finite(body.baseUsd);
  if (body.baseUsd != null && (baseRaw == null || baseRaw <= 0)) return { ok: false, error: "baseUsd inválido." };

  const history: RealPoint[] = [];
  if (body.history != null) {
    if (!Array.isArray(body.history)) return { ok: false, error: "history deve ser uma lista." };
    for (const raw of body.history.slice(-MAX_HISTORY)) {
      const item = (raw ?? {}) as Record<string, unknown>;
      const t = parseTime(item.t);
      const v = finite(item.totalUsd);
      if (t == null || v == null || v < 0) return { ok: false, error: "history: ponto inválido (t ISO com fuso, totalUsd número)." };
      history.push({ t, totalUsd: v });
    }
  }

  const operations: RealOperation[] = [];
  if (body.operations != null) {
    if (!Array.isArray(body.operations)) return { ok: false, error: "operations deve ser uma lista." };
    for (const raw of body.operations.slice(-MAX_OPERATIONS)) {
      const item = (raw ?? {}) as Record<string, unknown>;
      const t = parseTime(item.t);
      const side = text(item.side, 4).toUpperCase();
      const id = text(item.id, 80);
      const pair = text(item.pair, 20).toUpperCase();
      if (t == null || !id || !pair || (side !== "BUY" && side !== "SELL")) return { ok: false, error: "operations: item inválido (id, t, pair, side BUY|SELL)." };
      operations.push({
        id,
        t,
        pair,
        side,
        qty: finite(item.qty),
        priceUsd: finite(item.priceUsd),
        feeUsd: finite(item.feeUsd),
        pnlUsd: finite(item.pnlUsd),
        status: text(item.status, 30) || "executada",
        note: text(item.note, 300),
      });
    }
  }
  return {
    ok: true,
    value: { asOf, source: text(body.source, 120) || "Conector Coinbase", baseUsd: baseRaw, assets, totalUsd, history, operations },
  };
}

function mergeHistory(current: RealPoint[], incoming: RealPoint[]): RealPoint[] {
  const byT = new Map<number, RealPoint>();
  for (const p of current) byT.set(p.t, p);
  for (const p of incoming) byT.set(p.t, p);
  return [...byT.values()].sort((a, b) => a.t - b.t).slice(-MAX_HISTORY);
}

function mergeOps(current: RealOperation[], incoming: RealOperation[]): RealOperation[] {
  const byId = new Map<string, RealOperation>();
  for (const op of current) byId.set(op.id, op);
  for (const op of incoming) byId.set(op.id, op);
  return [...byId.values()].sort((a, b) => a.t - b.t).slice(-MAX_OPERATIONS);
}

/** Aplica um snapshot ao armazenamento. Snapshots mais antigos que o atual não trocam o saldo exibido. */
export function applyPayload(store: RealAccountStore, payload: ParsedPayload, now: number): RealAccountStore {
  const history = mergeHistory(store.history, [...payload.history, { t: payload.asOf, totalUsd: payload.totalUsd }]);
  const operations = mergeOps(store.operations, payload.operations);
  const newer = !store.snapshot || payload.asOf >= store.snapshot.asOf;
  return {
    snapshot: newer
      ? { asOf: payload.asOf, receivedAt: now, source: payload.source, totalUsd: payload.totalUsd, assets: payload.assets }
      : store.snapshot,
    baseUsd: payload.baseUsd ?? store.baseUsd,
    history,
    operations,
  };
}

export function buildRealView(store: RealAccountStore): RealAccountView {
  const snap = store.snapshot;
  if (!snap) return { ...store, dayStartUsd: null, dayPnlUsd: null, totalPnlUsd: null, totalPnlPct: null, dayPnlPct: null };
  const today = sessionDate(snap.asOf);
  const before = store.history.filter((p) => sessionDate(p.t) < today);
  const dayStartUsd = before.length ? before[before.length - 1].totalUsd : store.baseUsd;
  const totalPnlUsd = snap.totalUsd - store.baseUsd;
  const dayPnlUsd = snap.totalUsd - dayStartUsd;
  return {
    ...store,
    dayStartUsd,
    dayPnlUsd,
    totalPnlUsd,
    totalPnlPct: store.baseUsd > 0 ? (totalPnlUsd / store.baseUsd) * 100 : null,
    dayPnlPct: dayStartUsd > 0 ? (dayPnlUsd / dayStartUsd) * 100 : null,
  };
}
