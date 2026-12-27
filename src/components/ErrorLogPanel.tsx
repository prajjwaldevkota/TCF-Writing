import { useEffect, useRef, useState } from "react";
import { Check, Copy, RefreshCw } from "lucide-react";
import { supabase } from "../lib/supabase";
import { useLanguage } from "../context/LanguageContext";
import type { StoredErrorLog } from "../types/errorLog";

const pageSize = 50;

export function ErrorLogPanel({ autoLoad = false }: { autoLoad?: boolean }) {
  const { language } = useLanguage();
  const en = language === "en";
  const [rows, setRows] = useState<StoredErrorLog[]>([]);
  const [page, setPage] = useState(0);
  const [source, setSource] = useState("");
  const [requestId, setRequestId] = useState("");
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [hasNext, setHasNext] = useState(false);
  const [error, setError] = useState("");
  const [storageWarning, setStorageWarning] = useState("");
  const [copiedId, setCopiedId] = useState("");
  const sequence = useRef(0);

  const load = async (nextPage = 0, sourceOverride?: string) => {
    const current = ++sequence.current;
    const activeSource = sourceOverride !== undefined ? sourceOverride : source;
    setBusy(true);
    setError("");
    setStorageWarning("");
    try {
      try {
        const token = (await supabase?.auth.getSession())?.data.session?.access_token;
        const response = await fetch("/api/error-logs", {
          cache: "no-store",
          headers: token ? { Authorization: `Bearer ${token}` } : {},
          signal: AbortSignal.timeout(8000),
        });
        const status = await response.json();
        if (sequence.current !== current) return;
        const warnings: Record<string, string> = {
          missing_database_url: en
            ? "Error logging is disabled: set SUPABASE_URL or VITE_SUPABASE_URL in Vercel, then redeploy."
            : "Journal désactivé : configurez SUPABASE_URL ou VITE_SUPABASE_URL dans Vercel, puis redéployez.",
          missing_server_key: en
            ? "Errors cannot be saved: SUPABASE_SERVICE_ROLE_KEY is missing on the Vercel server."
            : "Les erreurs ne peuvent pas être enregistrées : SUPABASE_SERVICE_ROLE_KEY manque sur le serveur Vercel.",
          database_access_denied: en
            ? "The server cannot access the error table. Check its Supabase service-role key."
            : "Le serveur ne peut pas accéder au journal. Vérifiez sa clé Supabase service-role.",
          missing_table: en
            ? "The server cannot find the error table. Apply supabase/error-logs.sql."
            : "Le serveur ne trouve pas le journal. Appliquez supabase/error-logs.sql.",
        };
        if (!response.ok || status.storage !== "ready")
          setStorageWarning(
            warnings[status.storage] ||
              (en
                ? "The server’s error storage is unavailable."
                : "Le stockage des erreurs est indisponible."),
          );
      } catch {
        if (sequence.current === current)
          setStorageWarning(
            en
              ? "The server’s error storage could not be checked."
              : "Impossible de vérifier le stockage des erreurs du serveur.",
          );
      }

      if (!supabase) throw new Error("not_configured");
      const id = requestId.trim();
      if (
        id &&
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)
      ) {
        throw new Error("invalid_reference");
      }
      let query = supabase
        .from("error_logs")
        .select("*")
        .order("created_at", { ascending: false })
        .order("id", { ascending: false });
      if (activeSource) query = query.eq("source", activeSource);
      if (id) query = query.eq("request_id", id);
      const result = await query.range(nextPage * pageSize, (nextPage + 1) * pageSize);
      if (result.error) throw result.error;
      if (sequence.current !== current) return;
      setHasNext((result.data || []).length > pageSize);
      setRows((result.data || []).slice(0, pageSize) as StoredErrorLog[]);
      setPage(nextPage);
      setLoaded(true);
    } catch (e) {
      if (sequence.current !== current) return;
      const code = (e as { code?: string })?.code;
      setError(
        e instanceof Error && e.message === "invalid_reference"
          ? en ? "Enter a full request reference (UUID)." : "Saisissez une référence complète (UUID)."
          : code === "42P01" || code === "PGRST205"
            ? en ? "The error log table is not installed yet. Apply supabase/error-logs.sql." : "La table des erreurs n’est pas installée. Appliquez supabase/error-logs.sql."
            : en ? "Logs could not be loaded. Check your connection and admin role." : "Impossible de charger les erreurs. Vérifiez la connexion et votre rôle admin.",
      );
      setRows([]);
      setHasNext(false);
    } finally {
      if (sequence.current === current) setBusy(false);
    }
  };

  useEffect(() => {
    if (autoLoad) void load(0);
  }, [autoLoad]);

  const copyRequestId = (id: string) => {
    navigator.clipboard?.writeText(id).then(() => {
      setCopiedId(id);
      setTimeout(() => setCopiedId((prev) => (prev === id ? "" : prev)), 1500);
    }).catch(() => {});
  };

  return (
    <section
      className="panel settings-section error-log-panel"
      aria-labelledby="error-log-title"
    >
      <div className="section-head">
        <h2 id="error-log-title">{en ? "Error logs" : "Journal des erreurs"}</h2>
        <span className="badge neutral">{en ? "Admin only" : "Admin"}</span>
      </div>

      <form
        className="error-log-filters"
        onSubmit={(e) => {
          e.preventDefault();
          void load(0);
        }}
      >
        <label className="field-label">
          {en ? "Source" : "Origine"}
          <select
            value={source}
            disabled={busy}
            onChange={(e) => {
              const nextSource = e.target.value;
              setSource(nextSource);
              void load(0, nextSource);
            }}
          >
            <option value="">{en ? "All" : "Toutes"}</option>
            <option value="server">{en ? "Server" : "Serveur"}</option>
            <option value="client">{en ? "Browser" : "Navigateur"}</option>
          </select>
        </label>
        <label className="field-label">
          {en ? "Request reference (UUID)" : "Référence (UUID)"}
          <input
            value={requestId}
            disabled={busy}
            onChange={(e) => setRequestId(e.target.value)}
            placeholder={en ? "Filter by request ID…" : "Filtrer par référence…"}
          />
        </label>
        <button className="button secondary" disabled={busy} type="submit">
          <RefreshCw size={15} className={busy ? "spin" : ""} />
          {busy ? (en ? "Loading…" : "Chargement…") : en ? "Refresh logs" : "Actualiser"}
        </button>
      </form>

      {error && (
        <p className="notice warning" role="alert">
          {error}
        </p>
      )}
      {storageWarning && (
        <p className="notice warning" role="alert">
          {storageWarning}
        </p>
      )}

      {loaded && !error && (
        <>
          <p role="status" className="muted text-small" style={{ margin: 0 }}>
            {rows.length
              ? en
                ? `Page ${page + 1} · ${rows.length} entries`
                : `Page ${page + 1} · ${rows.length} entrées`
              : en
                ? "No errors match these filters."
                : "Aucune erreur ne correspond à ces filtres."}
          </p>

          {!!rows.length && (
            <div className="log-entry-list">
              {rows.map((row) => {
                const isWarn = row.http_status === 429 || row.code === "timeout";
                return (
                  <article className="log-entry" key={row.id}>
                    <div className="log-entry-top">
                      <span className={`log-status-pill ${isWarn ? "is-warn" : ""}`}>
                        {row.http_status ? `HTTP ${row.http_status}` : row.code}
                      </span>
                      <strong>{row.code}</strong>
                      {row.model && <code>{row.model}</code>}
                      <span className="muted" style={{ marginLeft: "auto", fontSize: ".82rem" }}>
                        <time dateTime={row.created_at}>
                          {new Date(row.created_at).toLocaleString(en ? "en-CA" : "fr-CA")}
                        </time>
                      </span>
                    </div>

                    <div className="log-entry-meta">
                      <span>{row.source}</span>
                      {row.stage && <span>{row.stage}</span>}
                      {row.key_source && (
                        <span>
                          {row.key_source}
                          {row.attempt ? ` #${row.attempt}` : ""}
                        </span>
                      )}
                      <span>{(row.duration_ms / 1000).toFixed(1)}s</span>
                      {row.request_id && (
                        <button
                          type="button"
                          className="text-button"
                          style={{ padding: 0, fontSize: ".8rem" }}
                          onClick={() => copyRequestId(row.request_id)}
                        >
                          {copiedId === row.request_id ? <Check size={13} /> : <Copy size={13} />}
                          {copiedId === row.request_id
                            ? en ? "Copied" : "Copié"
                            : row.request_id.slice(0, 8)}
                        </button>
                      )}
                    </div>

                    <details>
                      <summary>{en ? "Technical details" : "Détails techniques"}</summary>
                      <dl className="log-detail-grid">
                        <div>
                          <dt>{en ? "Request ID" : "Référence"}</dt>
                          <dd><code>{row.request_id}</code></dd>
                        </div>
                        <div>
                          <dt>{en ? "Provider code" : "Code fournisseur"}</dt>
                          <dd>{row.provider_code || "—"}</dd>
                        </div>
                        <div>
                          <dt>{en ? "Error type" : "Type d’erreur"}</dt>
                          <dd>{row.error_type || "—"}</dd>
                        </div>
                        <div>
                          <dt>{en ? "Retry after" : "Délai de reprise"}</dt>
                          <dd>{row.retry_after_seconds === null ? "—" : `${row.retry_after_seconds} s`}</dd>
                        </div>
                        <div>
                          <dt>{en ? "Deployment / region" : "Déploiement / région"}</dt>
                          <dd>{row.deployment || "—"} / {row.region || "—"}</dd>
                        </div>
                        {row.client_context && (
                          <div>
                            <dt>{en ? "Browser" : "Navigateur"}</dt>
                            <dd>
                              {row.client_context.browser} / {row.client_context.platform} ·{" "}
                              {row.client_context.viewport_width}×{row.client_context.viewport_height}
                            </dd>
                          </div>
                        )}
                      </dl>
                    </details>
                  </article>
                );
              })}
            </div>
          )}

          <div className="row between">
            <button
              className="text-button"
              disabled={busy || page === 0}
              onClick={() => void load(page - 1)}
            >
              {en ? "Previous" : "Précédent"}
            </button>
            <button
              className="text-button"
              disabled={busy || !hasNext}
              onClick={() => void load(page + 1)}
            >
              {en ? "Next" : "Suivant"}
            </button>
          </div>
        </>
      )}

      <p className="footnote">
        {en
          ? "Logs contain technical diagnostics only — no API keys, essays, or prompts."
          : "Le journal contient uniquement des diagnostics techniques — aucune clé API, rédaction ou consigne."}
      </p>
    </section>
  );
}
