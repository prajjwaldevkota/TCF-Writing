import { useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { supabase } from "../lib/supabase";
import "./AdminUsage.css";

type Row = {
  day: string; model: string; stage: string; key_source: string;
  calls: number; failed: number; throttled: number; measured: number;
  input_tokens: number; output_tokens: number; thinking_tokens: number; total_tokens: number;
};
const day = (time: number) => new Date(time).toISOString().slice(0, 10);
const sum = (rows: Row[], key: keyof Row) => rows.reduce((n, row) => n + Number(row[key]), 0);

export default function AdminUsage({ en, owner }: { en: boolean; owner: string }) {
  const storageKey = "tcf_daily_target_" + owner;
  const [target, setTarget] = useState(() => {
    try { return localStorage.getItem(storageKey) || ""; } catch { return ""; }
  });
  const [days, setDays] = useState(1);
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
      const { data, error } = await supabase.from("ai_usage_daily").select("*")
        .gte("day", day(time - 29 * 86400000)).lte("day", day(time))
        .abortSignal(AbortSignal.timeout(8000));
      if (!active) return;
      if (error) return setState(["PGRST205","42P01"].includes(error.code) ? "setup" : "error");
      setNow(time);
      setData(data || []);
      setState("ready");
    }
    load().catch(() => { if (active) setState("error"); });
    return () => { active = false; };
  }, [refresh]);
  const rows = data.filter(row => row.day >= day(now - (days - 1) * 86400000));
  const total = sum(rows,"total_tokens");
  const calls = sum(rows,"calls");
  const measured = sum(rows,"measured");
  const budget = Number(target) * days;
  const fmt = new Intl.NumberFormat(en ? "en-CA" : "fr-CA").format;
  const models = [...new Set(rows.map(r => r.model))].map(model => {
    const group = rows.filter(r => r.model === model);
    return { model, calls: sum(group,"calls"), tokens: sum(group,"total_tokens") };
  }).sort((a,b) => b.tokens - a.tokens);
  return <section className="admin-usage" aria-label={en ? "Admin AI usage" : "Consommation IA admin"}>
    <div className="usage-head">
      <h2>{en ? "AI usage" : "Consommation IA"} <small>Admin</small></h2>
      <select aria-label={en ? "Period" : "Période"} value={days} onChange={e => setDays(Number(e.target.value))}>
        <option value={1}>{en ? "Today" : "Aujourd’hui"} · UTC</option>
        {[7,30].map(n => <option key={n} value={n}>{n} {en ? "days" : "jours"} · UTC</option>)}
      </select>
      <button className="text-button" disabled={state === "loading"} aria-label={en ? "Refresh usage" : "Actualiser"} onClick={() => setRefresh(n => n+1)}><RefreshCw size={16}/></button>
    </div>
    {state !== "ready" ? <p role="status">{state === "loading" ? (en ? "Loading usage…" : "Chargement…")
      : state === "setup" ? (en ? "Run supabase/ai-usage.sql in Supabase, then refresh." : "Exécutez supabase/ai-usage.sql dans Supabase, puis actualisez.")
      : (en ? "Usage unavailable. Check your connection and refresh." : "Données indisponibles. Vérifiez la connexion et actualisez.")}</p> : <>
      {calls === 0 ? <p>{en ? "No calls recorded for this period." : "Aucun appel enregistré sur cette période."}</p> : <>
        <div className="usage-total"><strong>{measured ? fmt(total) : "—"}</strong> tokens
          <span>{fmt(calls)} {en ? "calls" : "appels"} · {fmt(sum(rows,"throttled"))} {en ? "rate limited" : "limités (429)"}</span>
        </div>
        <div className="usage-split">
          {([["input_tokens",en ? "Input" : "Entrée"],["output_tokens",en ? "Output" : "Sortie"],["thinking_tokens",en ? "Thinking" : "Réflexion"]] as const).map(([key,label]) =>
            <span key={key}>{label} <b>{fmt(sum(rows,key))}</b></span>)}
        </div>
        {budget > 0 && measured > 0 && <div className="usage-meter">
          <progress max={budget} value={Math.min(total,budget)} aria-label={en ? "Target usage" : "Consommation cible"}/>
          <span>{fmt(Math.round(total / budget * 1000)/10)}% {en ? "of" : "sur"} {fmt(budget)}</span>
        </div>}
        {measured < calls && <p>{en ? "Token counts available for" : "Tokens connus pour"} {fmt(measured)}/{fmt(calls)} {en ? "calls" : "appels"}.</p>}
      </>}
      <details>
        <summary>{en ? "Models and daily target" : "Modèles et objectif quotidien"}</summary>
        {models.map(m => <div className="usage-row" key={m.model}>
          <span>{m.model}</span><span>{fmt(m.calls)} {en ? "calls" : "appels"}</span><b>{fmt(m.tokens)} tokens</b>
        </div>)}
        {calls > 0 && <p>{en ? "Verification" : "Vérification"} · {fmt(sum(rows.filter(r => r.stage === "verification"), "total_tokens"))} tokens
          {" · "}{en ? "Backup key" : "Clé de secours"} · {fmt(sum(rows.filter(r => r.key_source === "backup"),"calls"))} {en ? "calls" : "appels"}
          {" · "}{en ? "Failures including 429s" : "Échecs dont les 429"} · {fmt(sum(rows,"failed"))}</p>}
        <label>{en ? "Daily token target" : "Objectif quotidien de tokens"}
          <input inputMode="numeric" placeholder={en ? "Optional" : "Facultatif"} value={target} onChange={e => {
            const value = e.target.value;
            if (!/^\d{0,12}$/.test(value)) return;
            setTarget(value);
            try { localStorage.setItem(storageKey,value); } catch { /* Session only */ }
          }}/>
        </label>
        <p>{en ? "All users combined. This browser’s target is multiplied by the selected days. Provider quotas may differ." : "Tous utilisateurs confondus. L’objectif de ce navigateur est multiplié par le nombre de jours. Les quotas réels peuvent varier."}</p>
      </details>
    </>}
  </section>;
}
