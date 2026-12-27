import { useOfflineStatus } from "../utils/offline";
import { useWorkspace } from "../context/WorkspaceContext";
import { ErrorLogPanel } from "../components/ErrorLogPanel";
import React, { useEffect, useRef, useState } from "react";
import {
  Activity,
  AlertCircle,
  ArrowRight,
  Check,
  Download,
  KeyRound,
  ShieldCheck,
  Sliders,
  Trash2,
  Upload,
} from "lucide-react";
import { useLanguage } from "../context/LanguageContext";
import { useAuth, type PasskeySummary } from "../context/AuthContext";
import { getGeminiModel } from "../utils/geminiSettings";
import "../components/AdminUsage.css";

const AdminUsage = React.lazy(() => import("../components/AdminUsage"));

type SettingsTab = "account" | "usage" | "logs";

export function Settings({
  onLogin,
  onDataChange,
  onSync,
  syncStatus,
}: {
  onLogin: () => void;
  onDataChange: () => void;
  onSync: () => Promise<void>;
  syncStatus: string;
}) {
  const offline = useOfflineStatus();
  const { store, createBackup, importBackup } = useWorkspace();
  const { language, setLanguage } = useLanguage();
  const {
    user,
    isConfigured,
    signOut,
    isAdmin,
    passkeySupported,
    registerPasskey,
    listPasskeys,
    deletePasskey,
  } = useAuth();
  const en = language === "en";
  const [tab, setTab] = useState<SettingsTab>("account");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const [syncing, setSyncing] = useState(false);
  const [passkeys, setPasskeys] = useState<PasskeySummary[]>([]);
  const [passkeyBusy, setPasskeyBusy] = useState(false);

  useEffect(() => {
    if (!user || !isConfigured || !passkeySupported) {
      setPasskeys([]);
      return;
    }
    let active = true;
    void listPasskeys().then((items) => {
      if (active) setPasskeys(items);
    });
    return () => {
      active = false;
    };
  }, [user?.id, isConfigured, passkeySupported]);

  const handleAddPasskey = async () => {
    setPasskeyBusy(true);
    try {
      const res = await registerPasskey();
      if (res.error) {
        const msg = res.error.message.toLowerCase();
        setError(true);
        setNotice(
          msg.includes("abort") || msg.includes("cancel") || msg.includes("notallowed")
            ? en ? "Passkey setup was cancelled." : "Enregistrement de la clé d’accès annulé."
            : res.error.message,
        );
      } else {
        setError(false);
        setNotice(
          en
            ? "Passkey registered. You can now sign in with Touch ID, Face ID, or your device passkey."
            : "Clé d’accès enregistrée. Vous pouvez désormais vous connecter sans mot de passe.",
        );
        setPasskeys(await listPasskeys());
      }
    } finally {
      setPasskeyBusy(false);
    }
  };

  const handleDeletePasskey = async (id: string) => {
    setPasskeyBusy(true);
    try {
      const res = await deletePasskey(id);
      if (res.error) {
        setError(true);
        setNotice(res.error.message);
      } else {
        setError(false);
        setPasskeys((prev) => prev.filter((item) => item.id !== id));
        setNotice(en ? "Passkey removed." : "Clé d’accès supprimée.");
      }
    } finally {
      setPasskeyBusy(false);
    }
  };

  const downloadBackup = () => {
    const blob = new Blob([JSON.stringify(createBackup())], {
      type: "application/json",
    });
    if (blob.size > 15_000_000) {
      setError(true);
      setNotice(
        en
          ? "This file exceeds the 15 MB import limit. Keep a copy of your data here."
          : "Ce fichier dépasse la limite d’import de 15 Mo. Gardez une copie de vos données ici.",
      );
    }
    const href = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = href;
    a.download = `ecriture-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    try {
      store.setItem("backup_prompt_after", String(Date.now() + 7 * 86400000));
    } catch {
      /* Download is independent of reminder storage. */
    }
    setTimeout(() => URL.revokeObjectURL(href), 1000);
  };

  const exportData = () => {
    try {
      downloadBackup();
    } catch {
      setError(true);
      setNotice(
        en
          ? "Backup failed. Try again."
          : "Échec de la sauvegarde. Réessayez.",
      );
    }
  };

  const restore = async (file?: File) => {
    if (!file) return;
    try {
      if (file.size > 15_000_000)
        throw new Error(
          en
            ? "The backup is too large (15 MB maximum)."
            : "Sauvegarde trop volumineuse (15 Mo maximum).",
        );
      const count = importBackup(JSON.parse(await file.text()));
      onDataChange();
      setError(false);
      setNotice(
        en
          ? `Backup imported. ${count} saved sessions available.`
          : `Sauvegarde importée. ${count} séances disponibles.`,
      );
    } catch (e) {
      setError(true);
      setNotice(e instanceof Error ? e.message : "Import failed.");
    } finally {
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  return (
    <div className="page-enter settings-page settings-workspace">
      <div className="page-heading settings-topbar">
        <div>
          <h1>{en ? "Settings" : "Réglages"}</h1>
          {isAdmin && (
            <p className="muted text-small" style={{ margin: ".25rem 0 0" }}>
              {en
                ? "Manage your account, passkeys, AI token usage, and diagnostic logs."
                : "Gérez votre compte, vos clés d’accès, la consommation IA et les journaux."}
            </p>
          )}
        </div>
        {isAdmin && (
          <div className="segmented settings-tabs" role="tablist" aria-label={en ? "Settings sections" : "Sections des réglages"}>
            <button
              type="button"
              role="tab"
              aria-selected={tab === "account"}
              aria-pressed={tab === "account"}
              onClick={() => setTab("account")}
            >
              <Sliders size={15} aria-hidden="true" />
              {en ? "Account" : "Compte"}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === "usage"}
              aria-pressed={tab === "usage"}
              onClick={() => setTab("usage")}
            >
              <Activity size={15} aria-hidden="true" />
              {en ? "AI usage" : "Consommation IA"}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === "logs"}
              aria-pressed={tab === "logs"}
              onClick={() => setTab("logs")}
            >
              <AlertCircle size={15} aria-hidden="true" />
              {en ? "Error logs" : "Journaux"}
            </button>
          </div>
        )}
      </div>

      {notice && (
        <div
          className={`notice ${error ? "warning" : "success"}`}
          role="status"
        >
          {error ? null : <Check size={18} />}
          <span>{notice}</span>
        </div>
      )}

      {(!isAdmin || tab === "account") && (
        <div className="settings-grid">
          <section className="panel settings-section">
            <div className="section-head">
              <h2>{en ? "Account & language" : "Compte et langue"}</h2>
              {isAdmin && <span className="badge lavender">Admin</span>}
            </div>

            <label className="field-label">
              {en
                ? "Interface & AI feedback language"
                : "Langue de l’interface et des bilans IA"}
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value as "en" | "fr")}
              >
                <option value="fr">Français</option>
                <option value="en">English</option>
              </select>
            </label>

            <div className="account-settings">
              <strong>
                {user?.email || (en ? "Guest session" : "Session invitée")}
              </strong>
              <p className="muted text-small" style={{ margin: ".25rem 0 .75rem" }}>
                {user
                  ? en
                    ? "Writing history, mistakes, and progress sync directly with your database account."
                    : "Historique, erreurs et progression sont synchronisés directement avec votre compte."
                  : en
                    ? "Sign in to sync your essays and progress across devices."
                    : "Connectez-vous pour synchroniser vos textes et progrès."}
              </p>

              {user ? (
                <div className="row wrap">
                  <button
                    className="button secondary"
                    disabled={syncing}
                    onClick={async () => {
                      setSyncing(true);
                      try {
                        await onSync();
                      } finally {
                        setSyncing(false);
                      }
                    }}
                  >
                    {syncing
                      ? en ? "Syncing…" : "Synchronisation…"
                      : en ? "Sync now" : "Synchroniser"}
                  </button>
                  <button
                    className="text-button"
                    onClick={() => void signOut()}
                  >
                    {en ? "Sign out" : "Se déconnecter"}
                  </button>
                </div>
              ) : isConfigured ? (
                <button className="button secondary" onClick={onLogin}>
                  {en ? "Sign in" : "Se connecter"}
                  <ArrowRight size={15} />
                </button>
              ) : null}

              {syncStatus && (
                <p className="footnote" role="status" style={{ marginTop: ".6rem" }}>
                  {syncStatus}
                </p>
              )}

              {user && isConfigured && passkeySupported && (
                <div className="passkey-settings">
                  <div className="row between wrap">
                    <strong>
                      <KeyRound size={15} aria-hidden="true" />
                      {en ? "Passkeys (Touch ID / Face ID)" : "Clés d’accès (Touch ID / Face ID)"}
                    </strong>
                    <button
                      type="button"
                      className="button secondary"
                      disabled={passkeyBusy}
                      onClick={() => void handleAddPasskey()}
                    >
                      <KeyRound size={14} aria-hidden="true" />
                      {passkeyBusy
                        ? en ? "Working…" : "En cours…"
                        : en ? "Add passkey" : "Ajouter une clé"}
                    </button>
                  </div>
                  {passkeys.length > 0 ? (
                    <ul className="passkey-list">
                      {passkeys.map((pk) => (
                        <li key={pk.id} className="passkey-row">
                          <span>
                            <strong>{pk.friendly_name || (en ? "Device passkey" : "Clé d’accès")}</strong>
                            {pk.created_at && (
                              <small className="muted">
                                {new Date(pk.created_at).toLocaleDateString(en ? "en-CA" : "fr-CA")}
                              </small>
                            )}
                          </span>
                          <button
                            type="button"
                            className="text-button"
                            disabled={passkeyBusy}
                            onClick={() => void handleDeletePasskey(pk.id)}
                          >
                            <Trash2 size={14} aria-hidden="true" />
                            {en ? "Remove" : "Supprimer"}
                          </button>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="muted text-small" style={{ margin: 0 }}>
                      {en
                        ? "Register a passkey on this device for one-tap sign-in."
                        : "Enregistrez une clé d’accès sur cet appareil pour vous connecter en un geste."}
                    </p>
                  )}
                </div>
              )}
            </div>
          </section>

          <div className="settings-stack">
            <section className="panel settings-section">
              <div className="section-head">
                <h2>{en ? "Backup & portability" : "Sauvegarde et export"}</h2>
                <ShieldCheck size={19} aria-hidden="true" />
              </div>
              <p className="muted text-small">
                {en
                  ? "Export your essays, phrases, and progress as JSON, or restore from a previous backup."
                  : "Exportez vos rédactions, expressions et progrès en JSON, ou restaurez une sauvegarde."}
              </p>
              <div className="row wrap">
                <button className="button secondary" onClick={exportData}>
                  <Download size={15} />
                  {en ? "Export JSON" : "Exporter en JSON"}
                </button>
                <button
                  className="button secondary"
                  onClick={() => inputRef.current?.click()}
                >
                  <Upload size={15} />
                  {en ? "Import backup" : "Importer"}
                </button>
                <input
                  ref={inputRef}
                  type="file"
                  accept="application/json,.json"
                  hidden
                  onChange={(e) => void restore(e.target.files?.[0])}
                />
              </div>
            </section>

            <section className="panel settings-section">
              <div className="section-head">
                <h2>{en ? "AI grading & offline" : "Correction IA et hors ligne"}</h2>
              </div>
              <div className="settings-kv">
                <div>
                  <span className="muted">{en ? "Primary model" : "Modèle principal"}</span>
                  <strong>{getGeminiModel()}</strong>
                </div>
                <div>
                  <span className="muted">{en ? "Fallback chain" : "Secours"}</span>
                  <strong>Hydrogen → 3.6-flash → 3.8-flash</strong>
                </div>
                <div>
                  <span className="muted">{en ? "Offline library" : "Mode hors ligne"}</span>
                  <strong>
                    {({
                      ready: en ? "Ready" : "Prêt",
                      preparing: en ? "Downloading…" : "Téléchargement…",
                      update: en ? "Update ready" : "Mise à jour prête",
                      unavailable: en ? "Unavailable" : "Indisponible",
                      failed: en ? "Failed" : "Échec",
                    })[offline.status]}
                  </strong>
                </div>
              </div>
              <div className="row wrap" style={{ marginTop: ".5rem" }}>
                {offline.canInstall && (
                  <button className="button secondary" onClick={offline.prompt}>
                    {en ? "Install app" : "Installer l’application"}
                  </button>
                )}
                <a
                  className="text-button"
                  href="https://ai.google.dev/gemini-api/docs/pricing"
                  target="_blank"
                  rel="noreferrer"
                >
                  {en ? "Gemini API quotas" : "Quotas API Gemini"}
                  <ArrowRight size={13} />
                </a>
              </div>
            </section>
          </div>
        </div>
      )}

      {isAdmin && user && tab === "usage" && (
        <React.Suspense
          fallback={
            <section className="panel settings-section">
              <p className="muted">{en ? "Loading AI usage…" : "Chargement de la consommation IA…"}</p>
            </section>
          }
        >
          <AdminUsage key={user.id} owner={user.id} en={en} />
        </React.Suspense>
      )}

      {isAdmin && tab === "logs" && <ErrorLogPanel autoLoad />}
    </div>
  );
}
