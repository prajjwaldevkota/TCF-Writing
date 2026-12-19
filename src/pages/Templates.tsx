import { useBrowseState, useBrowseScroll } from "../utils/browseState";
import { TASK_KEYS } from "../utils/practice";
import type { TaskKey } from "../types/exam";
import React, { useMemo } from "react";
import { BookOpen, Search, ArrowUpRight } from "lucide-react";
import source from "../data/writingTemplates.md?raw";
import {
  parseWritingTemplates,
  templateTitle,
  filterWritingTemplates,
} from "../utils/writingTemplates";
import { TemplateMarkdown } from "../components/WritingTemplatePanel";
import { useLanguage } from "../context/LanguageContext";
const entries = parseWritingTemplates(source);
export function Templates({ onPractice }: { onPractice: (task?: TaskKey) => void }) {
  const { language } = useLanguage();
  const en = language === "en";
  const [task, setTask] = useBrowseState("template-task", 1);
  const [query, setQuery] = useBrowseState("template-query", "");
  const [selected, setSelected] = useBrowseState("template-id", "");
  useBrowseScroll("templates");
  const matches = useMemo(
    () => filterWritingTemplates(entries, task, query)
      .sort((a, b) => Number(!a.task) - Number(!b.task)),
    [task, query],
  );
  const active = matches.find((t) => t.id === selected) || matches[0];
  return (
    <div className="page-enter">
      <div className="page-heading">
        <div>
          <h1>{en ? "Writing templates" : "Modèles de rédaction"}</h1>
          <p>
            {en
              ? "Pick a task, then choose a model to study."
              : "Sélectionnez une tâche, puis un exemple à étudier."}
          </p>
        </div>
        <button className="button secondary" onClick={() => onPractice(TASK_KEYS[(active?.task || task) - 1])}>
          {en ? "Choose a topic" : "Choisir un sujet"}
          <ArrowUpRight size={16} />
        </button>
      </div>
      <div className="template-library panel">
        <aside>
          <div className="segmented">
            {[1, 2, 3, 0].map((n) => (
              <button
                key={n}
                aria-pressed={task === n}
                onClick={() => {
                  setTask(n);
                  setSelected("");
                }}
              >
                {n === 0 ? (en ? "All" : "Tous") : `T${n}`}
              </button>
            ))}
          </div>
          <label className="search-field">
            <Search size={16} />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label={en ? "Search templates" : "Rechercher un modèle"}
              placeholder={en ? "Invitation, opinion…" : "Invitation, opinion…"}
            />
          </label>
          <p className="eyebrow template-count">
            {matches.length} {en ? "templates" : "modèles"}
          </p>
          <nav aria-label={en ? "Template list" : "Liste des modèles"}>
            {matches.map((entry) => (
              <button
                key={entry.id}
                className={active?.id === entry.id ? "active" : ""}
                aria-current={active?.id === entry.id ? "true" : undefined}
                onClick={() => {
                  setSelected(entry.id);
                  if (window.matchMedia("(max-width: 760px)").matches)
                    document.getElementById("template-example")?.scrollIntoView();
                }}
              >
                <BookOpen size={15} />
                <span>{templateTitle(entry.title, en)}</span>
              </button>
            ))}
          </nav>
        </aside>
        <article id="template-example">
          {active ? (
            <>
              <span className="badge sage">
                TCFFormation · {en ? "Study reference" : "Support de pratique"}
              </span>
              <h2>{templateTitle(active.title, en)}</h2>
              <div className="template-reading">
                <TemplateMarkdown
                  key={active.id}
                  body={active.body}
                  canCopy
                  en={en}
                />
              </div>
            </>
          ) : (
            <div className="empty-state">
              <h2>
                {en ? "No matching template" : "Aucun modèle correspondant"}
              </h2>
              <p>
                {en
                  ? "Try a different search."
                  : "Essayez une autre recherche."}
              </p>
            </div>
          )}
        </article>
      </div>
      <p className="footnote">
        {en
          ? "Adapt the structure to the actual prompt. Replace every [bracket] and use your own ideas. These references are not an official marking grid."
          : "Adaptez la structure à la consigne. Remplacez chaque [crochet] et développez vos propres idées. Ces références ne sont pas une grille de correction officielle."}
      </p>
    </div>
  );
}
