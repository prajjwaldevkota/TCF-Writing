import React, { useState, useEffect } from "react";
import {
  ArrowRight,
  Check,
  Eye,
  EyeOff,
  Feather,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  Moon,
  Sun,
  User as UserIcon,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useLanguage } from "../context/LanguageContext";
import { useTheme } from "../context/ThemeContext";

interface SplashScreenProps {
  onSuccess: () => void;
  onContinueGuest: () => void;
}

type AuthTab = "login" | "magic" | "register" | "forgot" | "recovery";

export const SplashScreen: React.FC<SplashScreenProps> = ({
  onSuccess,
  onContinueGuest,
}) => {
  const { language, setLanguage } = useLanguage();
  const { theme, toggleTheme } = useTheme();
  const en = language === "en";
  const {
    signIn,
    signInWithOtp,
    verifyEmailOtp,
    signInWithPasskey,
    passkeySupported,
    signUp,
    resetPassword,
    updatePassword,
    resendVerification,
    isPasswordRecovery,
    clearPasswordRecovery,
  } = useAuth();

  const [tab, setTab] = useState<AuthTab>("login");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [otpCode, setOtpCode] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [rememberMe, setRememberMe] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [showResend, setShowResend] = useState(false);

  useEffect(() => {
    try {
      const saved = localStorage.getItem("tcf_remembered_email");
      if (saved) setEmail(saved);
    } catch {}
  }, []);

  useEffect(() => {
    if (isPasswordRecovery) {
      setTab("recovery");
      setErrorMsg(null);
      setInfoMsg(
        en
          ? "Choose a new password below to restore access to your account."
          : "Choisissez votre nouveau mot de passe ci-dessous pour réactiver votre accès.",
      );
    }
  }, [isPasswordRecovery, en]);

  const switchTab = (next: AuthTab) => {
    setTab(next);
    setErrorMsg(null);
    setInfoMsg(null);
    setShowResend(false);
    setOtpCode("");
    setOtpSent(false);
  };

  const handlePasskeyLogin = async () => {
    setErrorMsg(null);
    setInfoMsg(null);
    setLoading(true);
    try {
      const res = await signInWithPasskey();
      if (res.error) {
        const msg = res.error.message.toLowerCase();
        if (msg.includes("abort") || msg.includes("cancel") || msg.includes("notallowed")) {
          setErrorMsg(
            en
              ? "Passkey prompt was cancelled."
              : "La demande de clé d’accès a été annulée.",
          );
        } else {
          setErrorMsg(res.error.message);
        }
      } else {
        onSuccess();
      }
    } catch (err: any) {
      setErrorMsg(
        err.message || (en ? "Passkey sign-in failed." : "Connexion par clé d’accès impossible."),
      );
    } finally {
      setLoading(false);
    }
  };

  const handleSendMagicLink = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    if (!email.trim()) {
      setErrorMsg(
        en ? "Enter your email address first." : "Saisissez d’abord votre adresse e-mail.",
      );
      return;
    }
    setLoading(true);
    try {
      const cleanEmail = email.trim().toLowerCase();
      const res = await signInWithOtp(cleanEmail);
      if (res.error) {
        setErrorMsg(res.error.message);
      } else {
        setOtpSent(true);
        setInfoMsg(
          en
            ? `Sign-in link sent to ${cleanEmail}. Click the link in your email, or enter the 6-digit code below.`
            : `Lien de connexion envoyé à ${cleanEmail}. Cliquez sur le lien reçu ou saisissez le code à 6 chiffres ci-dessous.`,
        );
      }
    } catch (err: any) {
      setErrorMsg(
        err.message || (en ? "Unable to send sign-in link." : "Impossible d’envoyer le lien."),
      );
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!email.trim() || otpCode.trim().length < 6) {
      setErrorMsg(
        en ? "Enter the 6-digit code from your email." : "Saisissez le code à 6 chiffres reçu par e-mail.",
      );
      return;
    }
    setLoading(true);
    try {
      const res = await verifyEmailOtp(email.trim().toLowerCase(), otpCode.trim());
      if (res.error) {
        setErrorMsg(
          en ? "Invalid or expired code. Request a new link." : "Code invalide ou expiré. Demandez un nouveau lien.",
        );
      } else {
        onSuccess();
      }
    } catch (err: any) {
      setErrorMsg(
        err.message || (en ? "Verification failed." : "La vérification a échoué."),
      );
    } finally {
      setLoading(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    setShowResend(false);

    if (!email || !password) {
      setErrorMsg(
        en
          ? "Enter your email address and password."
          : "Saisissez votre adresse e-mail et votre mot de passe.",
      );
      return;
    }

    setLoading(true);
    try {
      const cleanEmail = email.trim().toLowerCase();
      const res = await signIn(cleanEmail, password);
      if (res.error) {
        const msg = res.error.message.toLowerCase();
        if (msg.includes("email not confirmed") || msg.includes("not confirmed")) {
          setErrorMsg(
            en
              ? "Your email has not been confirmed yet. Open the activation link sent to your inbox."
              : "Votre adresse e-mail n’a pas encore été confirmée. Cliquez sur le lien reçu dans votre messagerie.",
          );
          setShowResend(true);
        } else if (
          msg.includes("invalid login credentials") ||
          msg.includes("invalid credentials")
        ) {
          setErrorMsg(
            en
              ? "Incorrect email or password."
              : "Adresse e-mail ou mot de passe incorrect.",
          );
        } else {
          setErrorMsg(res.error.message);
        }
      } else {
        try {
          if (rememberMe) localStorage.setItem("tcf_remembered_email", cleanEmail);
          else localStorage.removeItem("tcf_remembered_email");
        } catch {}
        onSuccess();
      }
    } catch (err: any) {
      setErrorMsg(
        err.message ||
          (en ? "Unable to sign in right now." : "Connexion impossible pour le moment."),
      );
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    setShowResend(false);

    if (!fullName.trim() || !email || !password || !confirmPassword) {
      setErrorMsg(
        en
          ? "Complete all required fields."
          : "Renseignez tous les champs demandés.",
      );
      return;
    }

    if (password.length < 6) {
      setErrorMsg(
        en
          ? "Use at least 6 characters for your password."
          : "Votre mot de passe doit contenir au moins 6 caractères.",
      );
      return;
    }

    if (password !== confirmPassword) {
      setErrorMsg(
        en
          ? "Passwords do not match."
          : "Les deux mots de passe ne correspondent pas.",
      );
      return;
    }

    setLoading(true);
    try {
      const cleanEmail = email.trim().toLowerCase();
      const res = await signUp(cleanEmail, password, fullName.trim());
      if (res.error) {
        if (res.alreadyExists) {
          setErrorMsg(
            en
              ? "An account already exists for this email. Sign in below."
              : "Un compte existe déjà pour cette adresse. Connectez-vous ci-dessous.",
          );
          setTab("login");
        } else {
          setErrorMsg(res.error.message);
        }
      } else if (res.needsVerification) {
        setInfoMsg(
          en
            ? `Confirmation link sent to ${cleanEmail}. Verify your email before signing in.`
            : `Lien de validation envoyé à ${cleanEmail}. Confirmez votre adresse avant de vous connecter.`,
        );
        setShowResend(true);
        setTab("login");
        setPassword("");
        setConfirmPassword("");
      } else {
        onSuccess();
      }
    } catch (err: any) {
      setErrorMsg(
        err.message ||
          (en ? "Account creation failed." : "La création du compte a échoué."),
      );
    } finally {
      setLoading(false);
    }
  };

  const handleForgot = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);

    if (!email) {
      setErrorMsg(
        en
          ? "Enter your email address first."
          : "Saisissez d’abord votre adresse e-mail.",
      );
      return;
    }

    setLoading(true);
    try {
      const res = await resetPassword(email.trim().toLowerCase());
      if (res.error) {
        setErrorMsg(res.error.message);
      } else {
        setInfoMsg(
          en
            ? "If an account matches this email, a reset link is on its way."
            : "Si un compte correspond à cette adresse, un lien de réinitialisation vient d’être envoyé.",
        );
      }
    } catch (err: any) {
      setErrorMsg(
        err.message || (en ? "Request failed." : "La demande n’a pas abouti."),
      );
    } finally {
      setLoading(false);
    }
  };

  const handleRecovery = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);

    if (!password || !confirmPassword) {
      setErrorMsg(
        en
          ? "Enter and confirm your new password."
          : "Saisissez et confirmez votre nouveau mot de passe.",
      );
      return;
    }

    if (password.length < 6) {
      setErrorMsg(
        en
          ? "Use at least 6 characters for your new password."
          : "Le nouveau mot de passe doit contenir au moins 6 caractères.",
      );
      return;
    }

    if (password !== confirmPassword) {
      setErrorMsg(
        en
          ? "Passwords do not match."
          : "Les deux mots de passe ne correspondent pas.",
      );
      return;
    }

    setLoading(true);
    try {
      const res = await updatePassword(password);
      if (res.error) {
        setErrorMsg(res.error.message);
      } else {
        clearPasswordRecovery();
        onSuccess();
      }
    } catch (err: any) {
      setErrorMsg(
        err.message ||
          (en ? "Password update failed." : "La mise à jour du mot de passe a échoué."),
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="splash-shell">
      <section className="login-intro flex flex-col justify-center items-start gap-6">
        <img src="/exam-paper.svg" alt="" width="250" height="146"/>
        <h1>{en ? "TCF Canada writing practice" : "Expression écrite du TCF Canada"}</h1>
        <p>{en ? "Save your writing, review corrections and follow your progress across devices." : "Retrouvez vos rédactions, révisez vos corrections et suivez vos progrès sur tous vos appareils."}</p>
      </section>
      <main className="splash-auth-pane">
        <header className="splash-auth-topbar">
          <span className="masthead-brand mr-auto"><Feather size={22}/> écriture</span>
          <button
            type="button"
            className="theme-toggle"
            onClick={toggleTheme}
            aria-pressed={theme === "dark"}
            aria-label={
              theme === "dark"
                ? en
                  ? "Switch to light mode"
                  : "Activer le mode clair"
                : en
                  ? "Switch to dark mode"
                  : "Activer le mode sombre"
            }
          >
            {theme === "dark" ? <Sun size={16} /> : <Moon size={16} />}
            <span>
              {theme === "dark"
                ? en
                  ? "Light"
                  : "Clair"
                : en
                  ? "Dark"
                  : "Sombre"}
            </span>
          </button>

          <div
            className="language-switch"
            aria-label={en ? "Interface language" : "Langue de l’interface"}
          >
            {(["fr", "en"] as const).map((l) => (
              <button
                key={l}
                type="button"
                onClick={() => setLanguage(l)}
                aria-pressed={language === l}
              >
                {l.toUpperCase()}
              </button>
            ))}
          </div>
        </header>

        <div className="splash-auth-card-wrap">
          <div className="splash-auth-card panel">
            <div className="splash-auth-header">
              <h2>
                {tab === "register"
                  ? en
                    ? "Create your account"
                    : "Créer votre compte"
                  : tab === "forgot"
                    ? en
                      ? "Reset your password"
                      : "Réinitialiser le mot de passe"
                    : tab === "recovery"
                      ? en
                        ? "Set a new password"
                        : "Choisir un nouveau mot de passe"
                      : en
                        ? "Sign in"
                        : "Connexion"}
              </h2>
              <p>
                {tab === "register"
                  ? en
                    ? "Get AI feedback and keep your completed writing in one place."
                    : "Obtenez des corrections IA et retrouvez toutes vos rédactions."
                  : tab === "magic"
                    ? en
                      ? "Enter your email to get a one-click sign-in link or 6-digit code — no password needed."
                      : "Saisissez votre e-mail pour recevoir un lien de connexion ou un code à 6 chiffres — sans mot de passe."
                    : tab === "forgot"
                      ? en
                        ? "Enter your email address to receive a password reset link."
                        : "Saisissez votre adresse e-mail pour recevoir un lien de réinitialisation."
                      : tab === "recovery"
                        ? en
                          ? "Enter a new password of at least 6 characters."
                          : "Saisissez un nouveau mot de passe d’au moins 6 caractères."
                        : en
                          ? "Sign in to generate AI reviews and sync your saved writing."
                          : "Connectez-vous pour obtenir vos bilans IA et synchroniser vos rédactions."}
              </p>
            </div>

            {tab !== "forgot" && tab !== "recovery" && (
              <div className="segmented splash-tabs" role="tablist">
                <button
                  type="button"
                  role="tab"
                  aria-selected={tab === "login" || tab === "magic"}
                  aria-pressed={tab === "login" || tab === "magic"}
                  onClick={() => switchTab("login")}
                >
                  {en ? "Sign in" : "Connexion"}
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={tab === "register"}
                  aria-pressed={tab === "register"}
                  onClick={() => switchTab("register")}
                >
                  {en ? "Create account" : "Créer un compte"}
                </button>
              </div>
            )}

            {errorMsg && (
              <div className="notice warning splash-feedback" role="alert">
                <div>
                  <p>{errorMsg}</p>
                  {showResend && (
                    <button
                      type="button"
                      className="text-button"
                      onClick={async () => {
                        if (!email) return;
                        await resendVerification(email.trim().toLowerCase());
                        setInfoMsg(
                          en
                            ? "Confirmation email sent again."
                            : "E-mail de confirmation renvoyé.",
                        );
                      }}
                    >
                      {en
                        ? "Resend confirmation email"
                        : "Renvoyer l’e-mail de confirmation"}
                    </button>
                  )}
                </div>
              </div>
            )}

            {infoMsg && (
              <div className="notice success splash-feedback" role="status">
                <Check size={17} />
                <p>{infoMsg}</p>
              </div>
            )}

            {tab === "login" && (
              <form onSubmit={handleLogin} className="splash-form">
                <label className="splash-field">
                  <span>{en ? "Email address" : "Adresse e-mail"}</span>
                  <div className="splash-input-wrap">
                    <Mail size={16} aria-hidden="true" />
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="nom@exemple.com"
                      autoComplete="username webauthn"
                      required
                    />
                  </div>
                </label>

                <div className="splash-field">
                  <div className="row between">
                    <label htmlFor="splash-login-password">
                      {en ? "Password" : "Mot de passe"}
                    </label>
                    <button
                      type="button"
                      className="splash-inline-link"
                      onClick={() => switchTab("forgot")}
                    >
                      {en ? "Forgot password?" : "Mot de passe oublié ?"}
                    </button>
                  </div>
                  <div className="splash-input-wrap">
                    <Lock size={16} aria-hidden="true" />
                    <input
                      id="splash-login-password"
                      type={showPassword ? "text" : "password"}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      autoComplete="current-password"
                      required
                    />
                    <button
                      type="button"
                      className="splash-eye-btn"
                      onClick={() => setShowPassword(!showPassword)}
                      aria-label={
                        showPassword
                          ? en
                            ? "Hide password"
                            : "Masquer le mot de passe"
                          : en
                            ? "Show password"
                            : "Afficher le mot de passe"
                      }
                    >
                      {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </div>
                </div>

                <label className="checkbox-inline">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                  />
                  <span>
                    {en ? "Remember my email on this device" : "Mémoriser mon adresse sur cet appareil"}
                  </span>
                </label>

                <button
                  type="submit"
                  disabled={loading}
                  className="button primary full-width"
                >
                  {loading && <Loader2 size={16} className="spin" />}
                  <span>{en ? "Sign in" : "Se connecter"}</span>
                </button>

                {passkeySupported && (
                  <button
                    type="button"
                    disabled={loading}
                    className="button secondary full-width"
                    onClick={() => void handlePasskeyLogin()}
                  >
                    <KeyRound size={15} aria-hidden="true" />
                    <span>
                      {en ? "Sign in with passkey" : "Se connecter avec une clé d’accès"}
                    </span>
                  </button>
                )}

                <button
                  type="button"
                  disabled={loading}
                  className="button secondary full-width"
                  onClick={() => switchTab("magic")}
                >
                  <Mail size={15} aria-hidden="true" />
                  <span>
                    {en ? "Sign in with email link (no password)" : "Connexion par lien e-mail (sans mot de passe)"}
                  </span>
                </button>
              </form>
            )}

            {tab === "magic" && (
              <div className="splash-form">
                <form onSubmit={handleSendMagicLink} className="splash-form">
                  <label className="splash-field">
                    <span>{en ? "Email address" : "Adresse e-mail"}</span>
                    <div className="splash-input-wrap">
                      <Mail size={16} aria-hidden="true" />
                      <input
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="nom@exemple.com"
                        autoComplete="email"
                        required
                      />
                    </div>
                  </label>
                  <button
                    type="submit"
                    disabled={loading}
                    className="button primary full-width"
                  >
                    {loading && <Loader2 size={16} className="spin" />}
                    <span>
                      {otpSent
                        ? en ? "Resend sign-in link" : "Renvoyer le lien"
                        : en ? "Send one-click sign-in link" : "Envoyer un lien de connexion"}
                    </span>
                  </button>
                </form>

                {otpSent && (
                  <form onSubmit={handleVerifyOtp} className="splash-form">
                    <label className="splash-field">
                      <span>{en ? "Or enter the 6-digit code" : "Ou saisissez le code à 6 chiffres"}</span>
                      <div className="splash-input-wrap">
                        <Lock size={16} aria-hidden="true" />
                        <input
                          type="text"
                          inputMode="numeric"
                          pattern="[0-9]*"
                          maxLength={8}
                          value={otpCode}
                          onChange={(e) => setOtpCode(e.target.value.replace(/\s+/g, ""))}
                          placeholder="123456"
                          autoComplete="one-time-code"
                        />
                      </div>
                    </label>
                    <button
                      type="submit"
                      disabled={loading || otpCode.trim().length < 6}
                      className="button secondary full-width"
                    >
                      {loading && <Loader2 size={16} className="spin" />}
                      <span>{en ? "Verify code" : "Valider le code"}</span>
                    </button>
                  </form>
                )}

                <button
                  type="button"
                  className="text-button"
                  onClick={() => switchTab("login")}
                >
                  {en ? "Back to password sign-in" : "Retour à la connexion par mot de passe"}
                </button>
              </div>
            )}

            {tab === "register" && (
              <form onSubmit={handleRegister} className="splash-form">
                <label className="splash-field">
                  <span>{en ? "Full name" : "Nom complet"}</span>
                  <div className="splash-input-wrap">
                    <UserIcon size={16} aria-hidden="true" />
                    <input
                      type="text"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder={en ? "Camille Tremblay" : "Camille Tremblay"}
                      autoComplete="name"
                      required
                    />
                  </div>
                </label>

                <label className="splash-field">
                  <span>{en ? "Email address" : "Adresse e-mail"}</span>
                  <div className="splash-input-wrap">
                    <Mail size={16} aria-hidden="true" />
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="nom@exemple.com"
                      autoComplete="username webauthn"
                      required
                    />
                  </div>
                </label>

                <label className="splash-field">
                  <span>
                    {en
                      ? "Password (6 characters minimum)"
                      : "Mot de passe (6 caractères minimum)"}
                  </span>
                  <div className="splash-input-wrap">
                    <Lock size={16} aria-hidden="true" />
                    <input
                      type={showPassword ? "text" : "password"}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      autoComplete="new-password"
                      required
                    />
                    <button
                      type="button"
                      className="splash-eye-btn"
                      onClick={() => setShowPassword(!showPassword)}
                      aria-label={
                        showPassword
                          ? en
                            ? "Hide password"
                            : "Masquer le mot de passe"
                          : en
                            ? "Show password"
                            : "Afficher le mot de passe"
                      }
                    >
                      {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </div>
                </label>

                <label className="splash-field">
                  <span>{en ? "Confirm password" : "Confirmer le mot de passe"}</span>
                  <div className="splash-input-wrap">
                    <Lock size={16} aria-hidden="true" />
                    <input
                      type={showPassword ? "text" : "password"}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="••••••••"
                      autoComplete="new-password"
                      required
                    />
                  </div>
                </label>

                <button
                  type="submit"
                  disabled={loading}
                  className="button primary full-width"
                >
                  {loading && <Loader2 size={16} className="spin" />}
                  <span>{en ? "Create account" : "Créer mon compte"}</span>
                </button>
              </form>
            )}

            {tab === "forgot" && (
              <form onSubmit={handleForgot} className="splash-form">
                <label className="splash-field">
                  <span>{en ? "Email address" : "Adresse e-mail"}</span>
                  <div className="splash-input-wrap">
                    <Mail size={16} aria-hidden="true" />
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="nom@exemple.com"
                      autoComplete="username webauthn"
                      required
                    />
                  </div>
                </label>

                <button
                  type="submit"
                  disabled={loading}
                  className="button primary full-width"
                >
                  {loading && <Loader2 size={16} className="spin" />}
                  <span>{en ? "Send reset link" : "Envoyer le lien"}</span>
                </button>

                <button
                  type="button"
                  className="button secondary full-width"
                  onClick={() => switchTab("login")}
                >
                  {en ? "Back to sign in" : "Retour à la connexion"}
                </button>
              </form>
            )}

            {tab === "recovery" && (
              <form onSubmit={handleRecovery} className="splash-form">
                <label className="splash-field">
                  <span>{en ? "New password" : "Nouveau mot de passe"}</span>
                  <div className="splash-input-wrap">
                    <Lock size={16} aria-hidden="true" />
                    <input
                      type={showPassword ? "text" : "password"}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      autoComplete="new-password"
                      required
                    />
                    <button
                      type="button"
                      className="splash-eye-btn"
                      onClick={() => setShowPassword(!showPassword)}
                      aria-label={
                        showPassword
                          ? en
                            ? "Hide password"
                            : "Masquer le mot de passe"
                          : en
                            ? "Show password"
                            : "Afficher le mot de passe"
                      }
                    >
                      {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </div>
                </label>

                <label className="splash-field">
                  <span>{en ? "Confirm new password" : "Confirmer le nouveau mot de passe"}</span>
                  <div className="splash-input-wrap">
                    <Lock size={16} aria-hidden="true" />
                    <input
                      type={showPassword ? "text" : "password"}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="••••••••"
                      autoComplete="new-password"
                      required
                    />
                  </div>
                </label>

                <button
                  type="submit"
                  disabled={loading}
                  className="button primary full-width"
                >
                  {loading && <Loader2 size={16} className="spin" />}
                  <span>{en ? "Save new password" : "Enregistrer le mot de passe"}</span>
                </button>
              </form>
            )}

            {tab !== "recovery" && (
              <div className="splash-guest-block">
                <div className="splash-divider">
                  <span>{en ? "or practise without signing in" : "ou pratiquer sans compte"}</span>
                </div>

                <button
                  type="button"
                  onClick={onContinueGuest}
                  className="button secondary full-width"
                >
                  <span>
                    {en ? "Continue in guest mode" : "Continuer en mode invité"}
                  </span>
                  <ArrowRight size={16} />
                </button>

              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  );
};
