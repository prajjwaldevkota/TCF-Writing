import React, { useEffect, useRef, useState } from "react";
import {
  BookOpen,
  BarChart3,
  Feather,
  Home,
  Library,
  Menu,
  NotebookPen,
  Settings2,
  X,
  Moon,
  Sun,
} from "lucide-react";
import { useTheme } from "../context/ThemeContext";
import { useLanguage } from "../context/LanguageContext";
import { useAuth } from "../context/AuthContext";
export type AppView =
  | "home"
  | "library"
  | "templates"
  | "simulator"
  | "results"
  | "analytics"
  | "dashboard"
  | "notebook"
  | "settings"
  | "login";
export const AppLayout: React.FC<{
  view: AppView;
  onNavigate: (view: AppView) => void;
  children: React.ReactNode;
  name: string;
  hasDraft: boolean;
}> = ({ view, onNavigate, children, name, hasDraft }) => {
  const { language, setLanguage } = useLanguage();
  const en = language === "en";
  const { theme, toggleTheme } = useTheme();
  const { user } = useAuth();
  const [mobile, setMobile] = useState(false);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const headerRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!mobile) return;
    const closeOutside = (event: Event) => {
      if (!headerRef.current?.contains(event.target as Node)) setMobile(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMobile(false);
        toggleRef.current?.focus();
      }
    };
    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("focusin", closeOutside);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOutside);
      document.removeEventListener("focusin", closeOutside);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [mobile]);

  const go = (next: AppView) => {
    onNavigate(next);
    setMobile(false);
  };
  const links = [
    { view: "home", icon: Home, label: en ? "Home" : "Accueil" },
    {
      view: "library",
      icon: Library,
      label: en ? "Topics" : "Sujets",
    },
    {
      view: "templates",
      icon: BookOpen,
      label: en ? "Templates" : "Modèles",
    },
    {
      view: "notebook",
      icon: NotebookPen,
      label: en ? "Notebook" : "Carnet",
    },
    {
      view: "dashboard",
      icon: BarChart3,
      label: en ? "Progress" : "Progrès",
    },
  ] as const;
  const navigationLinks = links.map(({ view: next, icon: Icon, label }) => {
    const isActive =
      view === next ||
      (view === "simulator" && next === "library") ||
      (view === "analytics" && next === "dashboard");
    return (
      <a
        key={next}
        className={`nav-item ${isActive ? "active" : ""}`}
        href={`#/${next}`}
        onClick={event => {
          if (!event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) setMobile(false);
        }}
        aria-current={view === next ? "page" : undefined}
      >
        <Icon size={19} />
        <span>{label}</span>
        {next === "library" && hasDraft && (
          <i aria-label={en ? "Draft saved" : "Brouillon sauvegardé"} />
        )}
      </a>
    );
  });
  return (
    <div className={`lab-shell ${view === "simulator" ? "is-writing" : ""}`}>
      <a
        href="#main-content"
        className="skip-link"
        onClick={(event) => {
          event.preventDefault();
          document.getElementById("main-content")?.focus();
        }}
      >
        {en ? "Skip to content" : "Aller au contenu"}
      </a>
      <div className="lab-body">
        <header ref={headerRef} className="lab-topbar">
          <button className="nav-toggle icon-button" ref={toggleRef} aria-controls="workspace-menu"
            aria-expanded={mobile} aria-label="Navigation"
            onClick={() => setMobile(!mobile)}>
            {mobile ? <X size={20} /> : <Menu size={20} />}
          </button>
          <button className="masthead-brand" onClick={() => go("home")} aria-label={en ? "Écriture home" : "Accueil Écriture"}>
            <Feather aria-hidden="true" size={22} /> écriture
          </button>
          <nav id="workspace-menu" className={`top-links ${mobile ? "open" : ""}`}
            aria-label={en ? "Main navigation" : "Navigation principale"}>
            {navigationLinks}
          </nav>
          <div className="nav-actions">
            {!user && view !== "simulator" &&
              <button className="text-button" onClick={() => go("login")}>{en ? "Sign in" : "Connexion"}</button>}
            <button className="icon-button" aria-label={en ? "Settings" : "Réglages"}
              title={user ? name : en ? "Settings" : "Réglages"} aria-current={view === "settings" ? "page" : undefined}
              onClick={() => go("settings")}><Settings2 size={18}/></button>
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
              title={
                theme === "dark"
                  ? en
                    ? "Light mode"
                    : "Mode clair"
                  : en
                    ? "Dark mode"
                    : "Mode sombre"
              }
            >
              {theme === "dark" ? <Sun size={17} /> : <Moon size={17} />}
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
                  onClick={() => setLanguage(l)}
                  aria-pressed={language === l}
                >
                  {l.toUpperCase()}
                </button>
              ))}
            </div>
          </div>
        </header>
        <main
          id="main-content"
          className={`lab-main ${view === "simulator" ? "lab-main-editor" : ""}`}
          tabIndex={-1}
        >
          {children}
        </main>
        <footer className="lab-footer">
          <span>
            Écriture · TCF Canada
          </span>
          <span>
            {en
              ? "Practice estimates. Official results come from the TCF."
              : "Estimations de pratique. Seul le TCF délivre un résultat officiel."}
          </span>
        </footer>
      </div>
    </div>
  );
};
