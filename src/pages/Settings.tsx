import { useOfflineStatus } from "../utils/offline";
import { useWorkspace } from "../context/WorkspaceContext";
import { ErrorLogPanel } from "../components/ErrorLogPanel";
import React, { useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  Check,
  Download,
  KeyRound,
  ShieldCheck,
  Trash2,
  Upload,
} from "lucide-react";
import { useLanguage } from "../context/LanguageContext";
import { useAuth, type PasskeySummary } from "../context/AuthContext";
import { getGeminiModel } from "../utils/geminiSettings";

const AdminUsage = React.lazy(() => import("../components/AdminUsage"));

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
  const { user, isConfigured, signOut, isAdmin, passkeySupported, registerPasskey, listPasskeys, deletePasskey } = useAuth();
  const en = language === "en";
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
    return () => { active = false; };
  }, [user?.id, isConfigured, passkeySupported]);

  const handleAddPasskey = async () => {
    setPasskeyBusy(true);
    try {
      const res = await registerPasskey();
      if (res.error) {
        setError(true);
        setNotice(res.error.message);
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
  const exportData = () => {
    try {
      downloadBackup();
    } catch {
      setError(true);
      setNotice(en ? "Backup failed. Keep your data on this device and try again." : "Échec de la sauvegarde. Conservez vos données sur cet appareil et réessayez.");
    }
  };
  const downloadBackup = () => {
    const blob = new Blob([JSON.stringify(createBackup())], {
      type: "application/json",
    });
    if (blob.size > 15_000_000) {
      setError(true);
      setNotice(en ? "This file exceeds the 15 MB import limit. Keep a copy of your data here." : "Ce fichier dépasse la limite d’import de 15 Mo. Gardez une copie de vos données ici.");
    }
    const href = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = href;
    a.download = `ecriture-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    try { store.setItem("backup_prompt_after", String(Date.now() + 7 * 86400000)); } catch { /* Download is independent of reminder storage. */ }
    setTimeout(() => URL.revokeObjectURL(href), 1000);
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
    <div className="page-enter settings-page">
      <div className="page-heading">
        <div>
          <h1>{en ? "Settings" : "Réglages"}</h1>
        </div>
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
      <section className="panel settings-section">
        <div className="section-head">
          <h2>{en ? "Language & account" : "Langue et compte"}</h2>
        </div>
        <label className="field-label">
          {en
            ? "Interface and new feedback language"
            : "Langue de l’interface et des nouveaux bilans"}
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
            {user?.email || (en ? "Local workspace" : "Espace local")}
          </strong>
          <p>
            {user
              ? en
                ? "Your writing and learning progress sync with your account. Drafts stay on this device."
                : "Vos rédactions et votre progression sont synchronisées avec votre compte. Les brouillons restent sur cet appareil."
              : en
                ? "An account is optional. You can practise and save your work on this device."
                : "Le compte est facultatif. Vous pouvez vous entraîner et conserver votre travail sur cet appareil."}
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
                  ? en
                    ? "Syncing…"
                    : "Synchronisation…"
                  : en
                    ? "Sync my account"
                    : "Synchroniser mon compte"}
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
              {en ? "Sign in to my account" : "Me connecter à mon compte"}
              <ArrowRight size={15} />
            </button>
          ) : null}
          {syncStatus && (
            <p className="footnote" role="status">
              {syncStatus}
            </p>
          )}
          {user && isConfigured && passkeySupported && (
            <div className="passkey-settings" style={{ marginTop: "1rem", paddingTop: "1rem", borderTop: "1px solid var(--line)", display: "grid", gap: ".65rem" }}>
              <div className="row between wrap">
                <strong>
                  <KeyRound size={15} style={{ verticalAlign: "-2px", marginRight: 6 }} aria-hidden="true" />
                  {en ? "Passkeys (Touch ID / Face ID)" : "Clés d’accès (Touch ID / Face ID)"}
                </strong>
                <button
                  type="button"
                  className="button secondary"
                  disabled={passkeyBusy}
                  onClick={() => void handleAddPasskey()}
                >
                  <KeyRound size={15} aria-hidden="true" />
                  {passkeyBusy
                    ? en ? "Working…" : "En cours…"
                    : en ? "Add passkey" : "Ajouter une clé d’accès"}
                </button>
              </div>
              {passkeys.length > 0 ? (
                <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gap: ".4rem" }}>
                  {passkeys.map((pk) => (
                    <li key={pk.id} className="row between wrap" style={{ padding: ".45rem .65rem", borderRadius: 8, background: "var(--surface-muted)" }}>
                      <span>
                        <strong>{pk.friendly_name || (en ? "Device passkey" : "Clé d’accès")}</strong>
                        {pk.created_at && (
                          <small className="muted" style={{ marginLeft: 8 }}>
                            {new Date(pk.created_at).toLocaleDateString(en ? "en-CA" : "fr-CA")}
                          </small>
                        )}
                      </span>
                      <button
                        type="button"
                        className="text-button"
                        disabled={passkeyBusy}
                        onClick={() => void handleDeletePasskey(pk.id)}
                        aria-label={en ? "Remove passkey" : "Supprimer la clé d’accès"}
                      >
                        <Trash2 size={14} aria-hidden="true" />
                        {en ? "Remove" : "Supprimer"}
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="muted" style={{ margin: 0, fontSize: ".9rem" }}>
                  {en
                    ? "Register a passkey on this device to sign in with one tap — no password or email code needed."
                    : "Enregistrez une clé d’accès sur cet appareil pour vous connecter en un geste — sans mot de passe ni code."}
                </p>
              )}
            </div>
          )}
        </div>
      </section>
      <section className="panel settings-section">
        <div className="section-head">
          <h2>{en ? "Offline practice" : "Pratique hors ligne"}</h2>
        </div>
        <p role="status">{({
          ready: en ? "Ready offline on this device." : "Prêt pour la pratique hors ligne sur cet appareil.",
          preparing: en ? "Downloading the writing library…" : "Téléchargement des sujets…",
          update: en ? "Update ready. Close all app tabs and reopen to update." : "Mise à jour prête. Fermez tous les onglets puis rouvrez l’application.",
          unavailable: en ? "Offline installation is unavailable here." : "Installation hors ligne indisponible ici.",
          failed: en ? "Download failed. Reconnect and reload to try again." : "Échec du téléchargement. Reconnectez-vous et rechargez la page."
        })[offline.status]}</p>
        {offline.canInstall ? <button className="button secondary" onClick={offline.prompt}>{en ? "Install Écriture" : "Installer Écriture"}</button>
          : offline.status === "ready" && <p className="footnote">{en ? "Use Install or Add to Home Screen in your browser menu if available." : "Dans le menu du navigateur, choisissez Installer ou Sur l’écran d’accueil si disponible."}</p>}
        <p>{en ? "Writing, topics and saved reviews work offline. Sign-in, sync and AI feedback need an internet connection. Keep a backup before clearing site data." : "Rédactions, sujets et bilans enregistrés restent accessibles hors ligne. La connexion au compte, la synchronisation et les bilans IA nécessitent Internet. Exportez une sauvegarde avant d’effacer les données du site."}</p>
      </section>
      <section className="panel settings-section">
        <div className="section-head">
          <h2>{en ? "Your practice data" : "Vos données de pratique"}</h2>
          <ShieldCheck size={21} />
        </div>
        <p>
          {en
            ? "Backups include writing, your draft, phrases, study plan and review history. Imports keep your current draft, settings and existing phrase cues."
            : "Les sauvegardes incluent rédactions, brouillon, expressions, programme et progression. L’import conserve votre brouillon actuel, vos réglages et les indices déjà enregistrés."}
        </p>
        <div className="row wrap">
          <button className="button secondary" onClick={exportData}>
            <Download size={16} />
            {en ? "Export my writing" : "Exporter mes rédactions"}
          </button>
          <button
            className="button secondary"
            onClick={() => inputRef.current?.click()}
          >
            <Upload size={16} />
            {en ? "Import a backup" : "Importer une sauvegarde"}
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
      <details className="study-details">
        <summary>{en ? "AI review settings" : "Réglages de la correction IA"}</summary>
        <div className="gemini-model-setting">
          <strong>
            {en ? "Writing review models" : "Modèles de correction"}
          </strong>
          <p>{en ? "Mock exams" : "Examens blancs"} · Gemini Helium</p>
          <p>{en ? "Practice" : "Entraînement"} · {getGeminiModel()}</p>
          <a
            className="text-button"
            href="https://ai.google.dev/gemini-api/docs/pricing"
            target="_blank"
            rel="noreferrer"
          >
            {en ? "Check free tiers" : "Consulter les quotas gratuits"}
            <ArrowRight size={13} />
          </a>
        </div>
        <p className="notice">
          {en
            ? "Gemini quotas apply per Google project. Backup keys from the same project share its quota."
            : "Les quotas Gemini s’appliquent par projet Google. Les clés de secours du même projet partagent ce quota."}
        </p>
      </details>
      {isAdmin && user && (
        <React.Suspense fallback={null}>
          <AdminUsage key={user.id} owner={user.id} en={en} />
        </React.Suspense>
      )}
      {isAdmin && <ErrorLogPanel />}
    </div>
  );
}
