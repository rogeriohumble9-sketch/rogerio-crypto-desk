import { useEffect, useState } from "react";
import type { FotStore } from "../../src/domain/fotAccount";
import { formatBrt, px, signClass, usd } from "./format";

function useFot(): { data: FotStore | null; error: boolean } {
  const [data, setData] = useState<FotStore | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    let stopped = false;
    const load = async () => {
      try {
        const res = await fetch("/api/fot-account", { cache: "no-store" });
        if (!res.ok) throw new Error(String(res.status));
        const json = (await res.json()) as FotStore;
        if (!stopped) {
          setData(json);
          setError(false);
        }
      } catch {
        if (!stopped) setError(true);
      }
    };
    void load();
    const timer = window.setInterval(() => void load(), 60_000);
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

function vol(v: number): string {
  return v.toLocaleString("pt-BR", { maximumFractionDigits: 4 });
}

/** Operações reais da conta FOTmarkets (MT5). Só leitura: a mesa não envia ordens. */
export function FotSection() {
  const { data, error } = useFot();
  const trades = data?.trades ?? [];
  const closed = trades.filter((t) => t.status === "fechada");
  const open = trades.filter((t) => t.status === "aberta");
  const realized = closed.reduce((s, t) => s + (t.pnlUsd ?? 0), 0);
  const floating = open.reduce((s, t) => s + (t.pnlUsd ?? 0), 0);
  const acc = data?.account;
  return (
    <>
      <section className="glass pad">
        <h3 className="real-h">Conta real FOTmarkets (MT5{acc?.login ? ` ${acc.login}` : ""}) — operações dos últimos 7 dias</h3>
        <p className="sub">
          DINHEIRO REAL — só leitura. A mesa mostra o que foi lido no MT5 e não envia, altera nem fecha ordens.
          {data?.asOf ? ` Atualizado em ${formatBrt(data.asOf, false)} (horário de Brasília).` : ""}
        </p>
        {error && <p className="banner">Não consegui carregar as operações da FOTmarkets agora.</p>}
        {data && !data.asOf && <p className="sub">Ainda não há dados da FOTmarkets publicados.</p>}
        {data?.asOf && (
          <>
            <p className="sub">
              Saldo {acc?.balance == null ? "—" : usd(acc.balance)} · crédito {acc?.credit == null ? "—" : usd(acc.credit)} · patrimônio {acc?.equity == null ? "—" : usd(acc.equity)}
              {" · "}fechadas: {closed.length}, resultado realizado <span className={signClass(realized)}>{signedUsd(realized)}</span>
              {" · "}abertas: {open.length}, resultado em aberto <span className={signClass(floating)}>{signedUsd(floating)}</span>
            </p>
            {trades.length === 0 ? (
              <p className="sub">Nenhuma operação nos últimos 7 dias.</p>
            ) : (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Abertura (BRT)</th><th>Fechamento (BRT)</th><th>Ativo</th><th>Lado</th><th className="r">Volume</th>
                      <th className="r">Preço entrada</th><th className="r">Preço saída/atual</th><th className="r">Resultado</th><th>Origem</th><th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[...trades].reverse().map((t) => (
                      <tr key={t.id}>
                        <td>{formatBrt(t.openedAt, false)}</td>
                        <td>{t.closedAt == null ? "—" : formatBrt(t.closedAt, false)}</td>
                        <td><b>{t.symbol}</b></td>
                        <td className={t.side === "BUY" ? "up" : "down"}>{t.side === "BUY" ? "COMPRA" : "VENDA"}</td>
                        <td className="r mono">{vol(t.volume)}</td>
                        <td className="r mono">{px(t.openPrice)}</td>
                        <td className="r mono">{t.closePrice == null ? "—" : px(t.closePrice)}</td>
                        <td className={`r mono ${signClass(t.pnlUsd)}`}>{signedUsd(t.pnlUsd)}{t.status === "aberta" ? " (aberto)" : ""}</td>
                        <td>{t.origin === "robo" ? "robô" : "manual"}</td>
                        <td>{t.status}{t.note ? ` · ${t.note}` : ""}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <p className="sub">Resultado das fechadas inclui lucro, comissão e swap do MT5. "manual" = magic 0 (operação feita por você); "robô" = FOT_TrendEA.</p>
          </>
        )}
      </section>
    </>
  );
}
