import { useBrowseScroll, useBrowseState } from "../utils/browseState";
import { PracticeModes } from "../components/PracticeModes";
import { useWorkspace } from "../context/WorkspaceContext";
import React, { useMemo, useState } from "react";
import {
  ArrowRight,
  Bookmark,
  Briefcase,
  Clock3,
  Compass,
  Cpu,
  GraduationCap,
  Layers,
  Leaf,
  type LucideIcon,
  Search,
  SlidersHorizontal,
  Shuffle,
  Users,
} from "lucide-react";
import type { TaskKey } from "../types/exam";
import { type CombinationProgress, QuestionEntry, TASK_INFO, TOPIC_THEMES, type TopicTheme, type TopicThemeKey } from "../utils/practice";
import { topicAvailable } from "../utils/topicEligibility";
import { getTopicMeta, useQuestions } from "../utils/questionsLoader";
import { useLanguage } from "../context/LanguageContext";
import { drawPracticeCombination } from "../utils/randomCombination";
import { normalizeParagraphText } from "../utils/cleanText";

import { CombinationStatus } from "../components/CombinationStatus";

const THEME_ICONS: Record<TopicThemeKey, LucideIcon> = {
  all: Layers,
  work: Briefcase,
  ecology: Leaf,
  education: GraduationCap,
  tech: Cpu,
  society: Users,
  culture: Compass,
};
const THEME_MAP = Object.fromEntries(
  TOPIC_THEMES.map((t) => [t.key, t]),
) as Record<TopicThemeKey, TopicTheme>;

type LibraryProps = {
  task: TaskKey | "exam";
  setTask: (task: TaskKey | "exam") => void;
  onStart: (entry: QuestionEntry, task: TaskKey | "exam") => void;
  progressBySet: Map<string, CombinationProgress>;
};

export function PracticeLibrary(props: LibraryProps) {
  const { task, setTask } = props;
  const en = useLanguage().language === "en";
  const [lastTask, remember] = useBrowseState<TaskKey>("last-task", "task1");
  React.useLayoutEffect(() => {
    if (task !== "exam") remember(task);
  }, [task, remember]);
  return <div className="page-enter browse-page">
    <div className="page-heading">
      <h1>{en ? "Topic library" : "Bibliothèque de sujets"}</h1>
    </div>
    <div className="browse-bar">
      <PracticeModes exam={task === "exam"} onChange={exam => {
        if (exam !== (task === "exam")) setTask(exam ? "exam" : lastTask);
      }} />
      {task === "exam" ? <span className="exam-summary">
        {en ? "3 tasks · 60 minutes · No writing aids" : "3 tâches · 60 minutes · Sans aide à la rédaction"}
      </span> : <div className="task-switch" role="group" aria-label={en ? "Task" : "Tâche"}>
        {(["task1", "task2", "task3"] as const).map(k =>
          <button key={k} aria-pressed={task === k} onClick={() => setTask(k)}>
            {en ? "Task" : "Tâche"} {TASK_INFO[k].number}
          </button>)}
      </div>}
    </div>
    <TopicList key={task} {...props} />
  </div>;
}

function TopicList({ task, onStart, progressBySet }: LibraryProps) {
  const { store } = useWorkspace();
  const { language } = useLanguage();
  const en = language === "en";
  const { questions: allQuestions, loading, error, retry } = useQuestions();
  const scope = "library-" + task;
  useBrowseScroll(scope, !loading && !error);
  const [query, setQuery] = useBrowseState(scope + "-query", "");
  const [year, setYear] = useBrowseState(scope + "-year", "all");
  const [selectedTheme, setSelectedTheme] = useBrowseState<TopicThemeKey>(scope + "-theme", "all");
  const [unstartedOnly, setUnstartedOnly] = useBrowseState(scope + "-new", false);
  const [savedOnly, setSavedOnly] = useBrowseState(scope + "-saved", false);
  const [requestedPage, setPage] = useBrowseState(scope + "-page", 1);
  const [saved, setSaved] = useState<string[]>(() => {
    try {
      const value = JSON.parse(
        store.getItem("tcf_favorite_topics") || "[]",
      );
      return Array.isArray(value) && value.every((id) => typeof id === "string")
        ? value
        : [];
    } catch {
      return [];
    }
  });
  const [notice, setNotice] = useState("");
  const [randomId, setRandomId] = useBrowseState<string | null>(scope + "-random", null);
  const savedSet = useMemo(() => new Set(saved), [saved]);
  const years = useMemo(
    () => [...new Set(allQuestions.map((q) => q.year))],
    [allQuestions],
  );
  const filtered = useMemo(() => {
    const normalizedQuery = query.trim().toLocaleLowerCase();
    return allQuestions.filter((entry) => {
      if (unstartedOnly && progressBySet.has(entry.id)) return false;
      if (year !== "all" && entry.year !== year) return false;
      if (savedOnly && !savedSet.has(entry.id)) return false;
      const meta = getTopicMeta(entry);
      if (selectedTheme !== "all" && meta.theme !== selectedTheme) return false;
      if (normalizedQuery && !meta.searchByTask[task].includes(normalizedQuery))
        return false;
      return true;
    });
  }, [allQuestions, year, savedOnly, savedSet, query, task, selectedTheme, unstartedOnly, progressBySet]);
  const randomSelection = filtered.find(entry => entry.id === randomId);
  const page = Math.min(requestedPage, Math.max(1, Math.ceil(filtered.length / 12)));
  const displayed = randomSelection ? [randomSelection] : filtered;
  const resultsRef = React.useRef<HTMLDivElement>(null);
  const changePage = (next: number) => {
    setPage(next);
    resultsRef.current?.scrollIntoView({ block: "start" });
  };
  const drawRandom = () => {
    const entry = drawPracticeCombination(filtered, progressBySet, store);
    setRandomId(entry?.id ?? null);
    setNotice(
      entry
        ? ""
        : en
          ? "No complete combination matches these filters."
          : "Aucune combinaison complète ne correspond à ces filtres.",
    );
  };
  const update = (action: () => void) => {
    if ((resultsRef.current?.getBoundingClientRect().top ?? 0) < 0) resultsRef.current?.scrollIntoView();
    setRandomId(null);
    action();
    setPage(1);
  };
  const bookmark = (id: string) => {
    const next = saved.includes(id)
      ? saved.filter((s) => s !== id)
      : [...saved, id];
    setSaved(next);
    try {
      store.setItem("tcf_favorite_topics", JSON.stringify(next));
    } catch {
      setNotice(
        en
          ? "Bookmark could not be saved. Browser storage is full."
          : "Favori non enregistré : stockage du navigateur indisponible.",
      );
    }
  };
  return (
    <div className="catalog-layout">
      <section className="catalog-tools" aria-label={en ? "Choose and filter topics" : "Choisir et filtrer les sujets"}>
      <div className="filter-bar">
        <button
          type="button"
          className="button secondary random-combination-button"
          onClick={drawRandom}
        >
          <Shuffle size={17} />
          {randomSelection ? (en ? "Draw another set" : "Tirer une autre série") : (en ? "Random combination" : "Combinaison au hasard")}
        </button>
        <label className="search-field">
          <Search size={18} />
          <input
            aria-label={en ? "Search topics" : "Rechercher un sujet"}
            value={query}
            onChange={(e) => update(() => setQuery(e.target.value))}
            placeholder={
              en
                ? "Travel, work, the environment…"
                : "Voyage, travail, environnement…"
            }
          />
        </label>
        <label className="select-field">
          <SlidersHorizontal size={16} />
          <select
            aria-label={en ? "Filter by year" : "Filtrer par année"}
            value={year}
            onChange={(e) => update(() => setYear(e.target.value))}
          >
            <option value="all">
              {en ? "All years" : "Toutes les années"}
            </option>
            {years.map((y) => (
              <option key={y}>{y}</option>
            ))}
          </select>
        </label>
        <button
          className={`button secondary ${savedOnly ? "selected" : ""}`}
          aria-pressed={savedOnly}
          onClick={() => update(() => setSavedOnly(!savedOnly))}
        >
          <Bookmark size={16} />
          {en ? "Saved" : "Favoris"}
        </button>
      </div>
      <div className="theme-filter-bar" role="group" aria-label={en ? "Filter by theme" : "Filtrer par thème"}>
        {TOPIC_THEMES.map((themeItem) => {
          const ThemeIcon = THEME_ICONS[themeItem.key];
          return (
            <button
              key={themeItem.key}
              type="button"
              className={`theme-pill ${selectedTheme === themeItem.key ? "active" : ""}`}
              aria-pressed={selectedTheme === themeItem.key}
              onClick={() => update(() => setSelectedTheme(themeItem.key))}
            >
              <ThemeIcon size={14} />
              <span>{en ? themeItem.en : themeItem.fr}</span>
            </button>
          );
        })}
      </div>
      <label className="select-field catalog-theme-select">
        <span>{en ? "Theme" : "Thème"}</span>
        <select value={selectedTheme} onChange={e => update(() => setSelectedTheme(e.target.value as TopicThemeKey))}>
          {TOPIC_THEMES.map(theme => <option key={theme.key} value={theme.key}>{en ? theme.en : theme.fr}</option>)}
        </select>
      </label>
      </section>
      <div className="catalog-results" ref={resultsRef}>
      <div className="row between library-count">
        <span className="muted text-small">
          {displayed.length} {en ? "sets found" : "séries disponibles"}
        </span>
        <label className="row gap-2 text-small">
          <input type="checkbox" checked={unstartedOnly} onChange={e => update(() => setUnstartedOnly(e.target.checked))} />
          {en ? "Unstarted sets only" : "Séries jamais travaillées"}
        </label>
      </div>
      {randomSelection && (
        <div
          className="library-random-selection"
          role="status"
          data-combination-id={randomSelection.id}
        >
          <span>
            {en ? "One combination selected" : "Une combinaison sélectionnée"} ·{" "}
            {randomSelection.month} {randomSelection.year} ·{" "}
            {en ? "Set" : "Série"}{" "}
            {randomSelection.combination.combinationNumber}
          </span>
          <button
            type="button"
            className="text-button"
            onClick={() => setRandomId(null)}
          >
            {en ? "Show all topics" : "Afficher tous les sujets"}
          </button>
        </div>
      )}
      {notice && (
        <p className="notice warning" role="status">
          {notice}
        </p>
      )}
      {error ? (
        <div className="empty-state panel" role="alert">
          <p>{en ? "The topics could not be loaded." : "Impossible de charger les sujets."}</p>
          <button className="button secondary" onClick={retry}>{en ? "Retry" : "Réessayer"}</button>
        </div>
      ) : loading && !displayed.length ? (
        <div className="empty-state panel" role="status" aria-live="polite">
          <p>{en ? "Loading topic collection…" : "Chargement de la collection de sujets…"}</p>
        </div>
      ) : displayed.length ? (
        <>
          <div className="topic-grid">
            {(randomSelection ? displayed : displayed.slice((page - 1) * 12, page * 12)).map((entry) => {
              const key = task === "exam" ? "task1" : task;
              const requirement = entry.combination.tasks[key];
              const meta = getTopicMeta(entry);
              const progress = progressBySet.get(entry.id);
              const completed = task === "exam" ? progress?.mockCompleted : progress?.tasks.has(task);
              const unavailable =
                !topicAvailable(entry.combination, task);
              const themeMeta = THEME_MAP[meta.theme];
              const isBookmarked = savedSet.has(entry.id);
              return (
                <article className="topic-card" key={entry.id}>
                  <div className="row between">
                    <div className="row gap-2 items-center">
                      <span
                        className={`badge ${task === "exam" ? "sand" : TASK_INFO[key].color}`}
                      >
                        {task === "exam"
                          ? en
                            ? "Full mock"
                            : "Examen blanc"
                          : `${en ? "Task" : "Tâche"} ${TASK_INFO[key].number}`}
                      </span>
                      {themeMeta && themeMeta.key !== "all" && (() => {
                        const BadgeIcon = THEME_ICONS[themeMeta.key];
                        return (
                          <span className="topic-theme-badge">
                            <BadgeIcon size={12} />
                            <span>{en ? themeMeta.en : themeMeta.fr}</span>
                          </span>
                        );
                      })()}
                    </div>
                    <button
                      className={`icon-button ${isBookmarked ? "bookmarked" : ""}`}
                      aria-label={
                        isBookmarked
                          ? en
                            ? "Remove bookmark"
                            : "Retirer des favoris"
                          : en
                            ? "Bookmark topic"
                            : "Ajouter aux favoris"
                      }
                      aria-pressed={isBookmarked}
                      onClick={() => bookmark(entry.id)}
                    >
                      <Bookmark
                        size={18}
                        fill={isBookmarked ? "currentColor" : "none"}
                      />
                    </button>
                  </div>
                  <span className="eyebrow topic-origin">
                    {entry.month} {entry.year} · {en ? "SET" : "SÉRIE"}{" "}
                    {entry.combination.combinationNumber}
                  </span>
                  {task === "exam" ? (
                    <ol className="exam-prompts">
                      {(["task1", "task2", "task3"] as const).map(k => {
                        const prompt = entry.combination.tasks[k];
                        return <li key={k}><span>{TASK_INFO[k].number}</span>
                          <p>{normalizeParagraphText(prompt?.title || prompt?.instruction || "—")}</p>
                        </li>;
                      })}
                    </ol>
                  ) : <h3>{normalizeParagraphText(requirement.title || requirement.instruction)}</h3>}
                  {unavailable && (
                    <p className="text-small error-text">
                      {en
                        ? "This topic is missing instructions or source documents. Choose another set."
                        : "Consigne ou documents manquants. Choisissez une autre série."}
                    </p>
                  )}
                  <div className="topic-meta">
                    <span>
                      <Clock3 size={13} />
                      {task === "exam" ? 60 : TASK_INFO[key].minutes} min
                    </span>
                    <span>
                      {task === "exam"
                        ? (en ? "3 tasks" : "3 tâches")
                        : `${requirement.minWords}–${requirement.maxWords} ${en ? "words" : "mots"}`}
                    </span>
                    <CombinationStatus progress={progress} en={en} />
                  </div>
                  <button
                    className="topic-start"
                    disabled={unavailable}
                    onClick={() => onStart(entry, task)}
                  >
                    {task === "exam" ? (completed ? (en ? "Retake exam" : "Refaire l’examen") : (en ? "Start exam" : "Commencer l’examen")) : completed ? (en ? "Practise again" : "Refaire cet exercice") : (en ? "Start writing" : "Commencer à écrire")}
                    <ArrowRight size={16} />
                  </button>
                </article>
              );
            })}
          </div>
          {!randomSelection && displayed.length > 12 && <div className="pagination">
            <button
              className="button secondary"
              disabled={page === 1}
              onClick={() => changePage(page - 1)}
            >
              {en ? "Previous" : "Précédent"}
            </button>
            <span>
              {page} / {Math.ceil(displayed.length / 12)}
            </span>
            <button
              className="button secondary"
              disabled={page >= Math.ceil(displayed.length / 12)}
              onClick={() => changePage(page + 1)}
            >
              {en ? "Next" : "Suivant"}
            </button>
          </div>}
        </>
      ) : (
        <div className="empty-state panel">
          <Search size={30} />
          <h2>{en ? "No matching topics" : "Aucun sujet correspondant"}</h2>
          <p>
            {en
              ? "Try a broader search or clear your filters."
              : "Essayez une recherche plus large ou réinitialisez les filtres."}
          </p>
          <button
            className="button secondary"
            onClick={() => {
              setQuery("");
              setYear("all");
              setSelectedTheme("all");
              setSavedOnly(false);
              setUnstartedOnly(false);
              setPage(1);
            }}
          >
            {en ? "Clear filters" : "Réinitialiser les filtres"}
          </button>
        </div>
      )}
      </div>
    </div>
  );
}
