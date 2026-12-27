import { useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { supabase } from "../lib/supabase";
import "./AdminUsage.css";

type Row = {
  day: string;
  model: string;
  stage: string;
  key_source: string;
  calls: number;
  failed: number;
  throttled: number;
  measured: number;
  input_tokens: number;
  output_tokens: number;
  thinking_tokens: number;
  total_tokens: number;
};

const day = (time: number) => new Date(time).toISOString().slice(0, 10);
const sum = (rows: Row[], key: keyof Row) =>
  rows.reduce((n, row) => n + Number(row[key]), 0);

export default function AdminUsage({ en }: { en: boolean; owner: string }) {
  const [days, setDays] = useState(7);
  const [refresh, setRefresh] = useState(0);
  const [state, setState] = useState<"loading" | "ready" | "error" | "setup">("loading");
  const [data, setData] = useState<Row[]>([]);
  const [now, setNow] = useState(Date.now);

  useEffect(() => {
    let active = true;
    const time = Date.now();
    async function load() {
      setState("loading");
      if (!supabase) return setState("error");
      const { data, error } = await supabase
        .from("ai_usage_daily")
        .select("*")
        .gte("day", day(time - 29 * 86400000))
        .lte("day", day(time))
        .abortSignal(AbortSignal.timeout(8000));
      if (!active) return;
      if (error) return setState(["PGRST205", "42P01"].includes(error.code) ? "setup" : "error");
      setNow(time);
      setData(data || []);
      setState("ready");
    }
    load().catch(() => {
      if (active) setState("error");
    });
    return () => {
      active = false;
    };
  }, [refresh]);

  const rows = data.filter((row) => row.day >= day(now - (days - 1) * 86400000));
  const total = sum(rows, "total_tokens");
  const calls = sum(rows, "calls");
  const measured = sum(rows, "measured");
  const throttled = sum(rows, "throttled");
  const failed = sum(rows, "failed");
  const inputTokens = sum(rows, "input_tokens");
  const outputTokens = sum(rows, "output_tokens");
  const thinkingTokens = sum(rows, "thinking_tokens");
  const verificationTokens = sum(rows.filter((r) => r.stage === "verification"), "total_tokens");
  const backupCalls = sum(rows.filter((r) => r.key_source === "backup"), "calls");
  const fmt = new Intl.NumberFormat(en ? "en-CA" : "fr-CA").format;

  const models = [...new Set(rows.map((r) => r.model))]
    .map((model) => {
      const group = rows.filter((r) => r.model === model);
      return {
        model,
        calls: sum(group, "calls"),
        failed: sum(group, "failed"),
        tokens: sum(group, "total_tokens"),
      };
    })
    .sort((a, b) => b.tokens - a.tokens);

  const maxModelTokens = Math.max(1, ...models.map((m) => m.tokens));

  return (
    <section className="panel admin-usage-panel" aria-label={en ? "Admin AI usage" : "Consommation IA admin"}>
      <div className="usage-toolbar">
        <div>
          <h2>{en ? "AI token usage" : "Consommation IA"}</h2>
          <p className="muted text-small" style={{ margin: ".15rem 0 0" }}>
            {en ? "All users combined · UTC days" : "Tous utilisateurs confondus · jours UTC"}
          </p>
        </div>
        <div className="row wrap">
          <div className="segmented" role="group" aria-label={en ? "Period" : "Période"}>
            {[
              { n: 1, label: en ? "Today" : "Aujourd’hui" },
              { n: 7, label: en ? "7 days" : "7 jours" },
              { n: 30, label: en ? "30 days" : "30 jours" },
            ].map((item) => (
              <button
                key={item.n}
                type="button"
                aria-pressed={days === item.n}
                onClick={() => setDays(item.n)}
              >
                {item.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            className="button secondary"
            disabled={state === "loading"}
            onClick={() => setRefresh((n) => n + 1)}
          >
            <RefreshCw size={15} className={state === "loading" ? "spin" : ""} />
            {en ? "Refresh" : "Actualiser"}
          </button>
        </div>
      </div>

      {state !== "ready" ? (
        <p className="muted" role="status">
          {state === "loading"
            ? en ? "Loading usage…" : "Chargement…"
            : state === "setup"
              ? en ? "Run supabase/ai-usage.sql in Supabase, then refresh." : "Exécutez supabase/ai-usage.sql dans Supabase, puis actualisez."
              : en ? "Usage unavailable. Check your connection and refresh." : "Données indisponibles. Vérifiez la connexion et actualisez."}
        </p>
      ) : calls === 0 ? (
        <p className="muted">
          {en ? "No AI calls recorded for this period." : "Aucun appel IA enregistré sur cette période."}
        </p>
      ) : (
        <>
          <div className="usage-kpi-grid">
            <div className="usage-kpi">
              <span className="muted">{en ? "Total tokens" : "Tokens totaux"}</span>
              <strong>{measured ? fmt(total) : "—"}</strong>
              <small className="muted">
                {calls > 0 && measured ? `${fmt(Math.round(total / measured))} / ${en ? "call" : "appel"}` : ""}
              </small>
            </div>
            <div className="usage-kpi">
              <span className="muted">{en ? "API calls" : "Appels API"}</span>
              <strong>{fmt(calls)}</strong>
              <small className="muted">
                {en ? "Backup key" : "Clé secours"}: {fmt(backupCalls)}
              </small>
            </div>
            <div className="usage-kpi">
              <span className="muted">{en ? "Rate limited (429)" : "Limités (429)"}</span>
              <strong className={throttled > 0 ? "is-warn" : ""}>{fmt(throttled)}</strong>
              <small className="muted">
                {en ? "Verification" : "Vérification"}: {fmt(verificationTokens)} tok
              </small>
            </div>
            <div className="usage-kpi">
              <span className="muted">{en ? "Failed calls" : "Échecs"}</span>
              <strong className={failed > 0 ? "is-danger" : ""}>{fmt(failed)}</strong>
              <small className="muted">
                {calls > 0 ? `${Math.round(((calls - failed) / calls) * 100)}% ${en ? "success" : "succès"}` : ""}
              </small>
            </div>
          </div>

          <div className="usage-token-split">
            <span>
              {en ? "Input" : "Entrée"} <strong>{fmt(inputTokens)}</strong>
            </span>
            <span>
              {en ? "Output" : "Sortie"} <strong>{fmt(outputTokens)}</strong>
            </span>
            <span>
              {en ? "Thinking" : "Réflexion"} <strong>{fmt(thinkingTokens)}</strong>
            </span>
            {measured < calls && (
              <span className="muted">
                ({fmt(measured)}/{fmt(calls)} {en ? "measured" : "mesurés"})
              </span>
            )}
          </div>

          <div className="usage-models">
            <h3>{en ? "Usage by model" : "Répartition par modèle"}</h3>
            <div className="usage-model-list">
              {models.map((m) => (
                <div className="usage-model-row" key={m.model}>
                  <div className="usage-model-meta">
                    <code>{m.model}</code>
                    <span className="muted">
                      {fmt(m.calls)} {en ? "calls" : "appels"}
                      {m.failed > 0 ? ` · ${fmt(m.failed)} ${en ? "failed" : "échecs"}` : ""}
                    </span>
                    <strong>{fmt(m.tokens)} tok</strong>
                  </div>
                  <div className="usage-bar-track" aria-hidden="true">
                    <div
                      className="usage-bar-fill"
                      style={{ width: `${Math.max(2, Math.round((m.tokens / maxModelTokens) * 100))}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </>
      )}
    </section>
  );
}
