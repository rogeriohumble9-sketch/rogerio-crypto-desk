import { useEffect, useState } from "react";
import type { RealAccountView } from "../../src/domain/realAccount";
import { formatBrt, pct, px, signClass, usd } from "./format";
import { FotSection } from "./FotAccount";

/** Lê o snapshot publicado pela rotina. A mesa não fala com a Coinbase. */
function useReal(): { data: RealAccountView | null; error: boolean } {
  const [data, setData] = useState<RealAccountView | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    let stopped = false;
    const load = async () => {
      try {
        const res = await fetch("/api/real-account", { cache: "no-store" });
        if (!res.ok) throw new Error(String(res.status));
        const json = (await res.json()) as RealAccountView;
        if (!stopped) {
          setData(json);
          setError(false);
        }
      } catch {
        if (!stopped) setError(true);
      }
    };
    void load();
    const timer = window.setInterval(() => void load(), 30_000);
    return () => {
      stopped = true;
      window.clearInterval(timer);
    };
  }, []);
  return { data, error };
}

function signedUsd(value: number | null): string {
  if (value == null) return "—";
  return `${value > 0 ? "+" : ""}${usd(value)}`;
}

export function RealBanner({ onOpen }: { onOpen: () => void }) {
  const { data } = useReal();
  const snap = data?.snapshot;
  return (
    <button className="symbol-btn real-chip" onClick={onOpen}>
      <b>CONTA REAL COINBASE</b>
      <span className="mono px">{snap ? usd(snap.totalUsd) : data ? "sem dado ainda" : "carregando…"}</span>
      <span className={signClass(data?.totalPnlUsd ?? null)}>{snap ? `${signedUsd(data?.totalPnlUsd ?? null)} (${pct(data?.totalPnlPct ?? null)})` : "toque para abrir"}</span>
      <span>dinheiro real</span>
    </button>
  );
}

function HistoryChart({ points, base }: { points: { t: number; totalUsd: number }[]; base: number }) {
  if (points.length < 2) {
    return <div className="real-chart empty">{points.length === 1 ? `Um ponto: ${usd(points[0].totalUsd)}. O gráfico aparece a partir da próxima atualização.` : "Sem histórico ainda."}</div>;
  }
  const values = [...points.map((p) => p.totalUsd), base];
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const pad = (hi - lo || 0.1) * 0.15;
  const min = lo - pad;
  const span = hi + pad - min;
  const t0 = points[0].t;
  const tSpan = points[points.length - 1].t - t0 || 1;
  const X = (t: number) => ((t - t0) / tSpan) * 100;
  const Y = (v: number) => 100 - ((v - min) / span) * 100;
  const d = points.map((p, i) => `${i === 0 ? "M" : "L"} ${X(p.t).toFixed(2)} ${Y(p.totalUsd).toFixed(2)}`).join(" ");
  const last = points[points.length - 1];
  const up = last.totalUsd >= base;
  return (
    <div className="real-chart">
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" role="img" aria-label="Valor da conta real ao longo do tempo">
        <line x1="0" x2="100" y1={Y(base)} y2={Y(base)} stroke="#8b97a8" strokeWidth="1" strokeDasharray="4 4" vectorEffect="non-scaling-stroke" />
        <path d={d} fill="none" stroke={up ? "#3ddc97" : "#ff5d73"} strokeWidth="2" vectorEffect="non-scaling-stroke" />
      </svg>
      <div className="real-axis">
        <span>{formatBrt(points[0].t, false)}</span>
        <span>base {usd(base)} (tracejado)</span>
        <span>{formatBrt(last.t, false)}</span>
      </div>
    </div>
  );
}

export function RealAccountPage() {
  const { data, error } = useReal();
  const snap = data?.snapshot ?? null;
  const usdc = snap?.assets.find((a) => a.symbol === "USDC") ?? null;
  const ageMin = snap ? Math.max(0, Math.round((Date.now() - snap.asOf) / 60_000)) : null;
  const stale = ageMin != null && ageMin > 150;
  return (
    <div className="page real-page">
      <h2>Conta real Coinbase</h2>
      <p className="banner real-warn">
        DINHEIRO REAL — não é simulação. A mesa só mostra o que a rotina leu na Coinbase; ela não tem acesso à conta e não envia ordem. O saldo simulado de US$ 1.000 fica na aba “Mesa (simulada)”.
      </p>
      {!data && !error && <p className="sub">Carregando…</p>}
      {error && <p className="banner">Não consegui carregar os dados agora. Tente de novo em instantes.</p>}
      {data && !snap && <p className="banner">Ainda não há snapshot publicado. A rotina publica a cada hora.</p>}
      {data && snap && (
        <>
          <section className="real-top">
            <article className="glass pad real-total">
              <p className="kicker">Valor total da conta real</p>
              <p className="hero mono">{usd(snap.totalUsd)}</p>
              <p className="sub">base {usd(data.baseUsd)} · atualizado em {formatBrt(snap.asOf, false)}{ageMin != null ? ` (há ${ageMin < 60 ? `${ageMin} min` : `${Math.floor(ageMin / 60)} h ${ageMin % 60} min`})` : ""}</p>
              {stale && <p className="banner">Atenção: o último dado tem mais de 2h30. A rotina pode estar atrasada.</p>}
              <p className="sub">Fonte: {snap.source}</p>
            </article>
            <article className="glass pad">
              <p className="kicker">Resultado do dia</p>
              <p className={`hero mono ${signClass(data.dayPnlUsd)}`}>{signedUsd(data.dayPnlUsd)}</p>
              <p className={`sub ${signClass(data.dayPnlPct)}`}>{pct(data.dayPnlPct)} · início do dia {usd(data.dayStartUsd)}</p>
            </article>
            <article className="glass pad">
              <p className="kicker">Resultado acumulado</p>
              <p className={`hero mono ${signClass(data.totalPnlUsd)}`}>{signedUsd(data.totalPnlUsd)}</p>
              <p className={`sub ${signClass(data.totalPnlPct)}`}>{pct(data.totalPnlPct)} sobre a base de {usd(data.baseUsd)}</p>
            </article>
            <article className="glass pad">
              <p className="kicker">USDC (caixa)</p>
              <p className="hero mono">{usd(usdc?.valueUsd ?? 0)}</p>
              <p className="sub">{usdc ? `${usdc.qty.toLocaleString("pt-BR", { maximumFractionDigits: 6 })} USDC` : "sem USDC"}</p>
            </article>
          </section>

          <section className="glass pad">
            <h3 className="real-h">Valor da conta ao longo do tempo</h3>
            <HistoryChart points={data.history} base={data.baseUsd} />
          </section>

          <section className="glass pad">
            <h3 className="real-h">Ativos</h3>
            <div className="table-wrap assets">
              <table>
                <thead>
                  <tr><th>Ativo</th><th className="r">Quantidade</th><th className="r">Preço (US$)</th><th className="r">Valor</th></tr>
                </thead>
                <tbody>
                  {snap.assets.map((a) => (
                    <tr key={a.symbol}>
                      <td><b>{a.symbol}</b></td>
                      <td className="r mono">{a.qty.toLocaleString("pt-BR", { maximumFractionDigits: 6 })}</td>
                      <td className="r mono">{px(a.priceUsd)}</td>
                      <td className="r mono">{usd(a.valueUsd)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="glass pad">
            <h3 className="real-h">Operações</h3>
            {data.operations.length === 0 ? (
              <p className="sub">Nenhuma operação até agora. A rotina só entra quando há sinal dentro das regras.</p>
            ) : (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr><th>Quando</th><th>Par</th><th>Lado</th><th className="r">Qtd</th><th className="r">Preço</th><th className="r">Taxa</th><th className="r">Resultado</th><th>Status</th></tr>
                  </thead>
                  <tbody>
                    {[...data.operations].reverse().map((op) => (
                      <tr key={op.id}>
                        <td>{formatBrt(op.t, false)}</td>
                        <td>{op.pair}</td>
                        <td className={op.side === "BUY" ? "up" : "down"}>{op.side === "BUY" ? "COMPRA" : "VENDA"}</td>
                        <td className="r mono">{op.qty == null ? "—" : op.qty.toLocaleString("pt-BR", { maximumFractionDigits: 6 })}</td>
                        <td className="r mono">{op.priceUsd == null ? "—" : px(op.priceUsd)}</td>
                        <td className="r mono">{op.feeUsd == null ? "—" : usd(op.feeUsd)}</td>
                        <td className={`r mono ${signClass(op.pnlUsd)}`}>{signedUsd(op.pnlUsd)}</td>
                        <td>{op.status}{op.note ? ` · ${op.note}` : ""}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
          <p className="sub">Depósitos e saques mudam o saldo e não são lucro: a base é ajustada pela rotina quando isso acontecer. Isto não é garantia de resultado.</p>
        </>
      )}
      <FotSection />
    </div>
  );
}
