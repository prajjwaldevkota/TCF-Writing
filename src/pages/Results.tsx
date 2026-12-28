import { useOnline } from "../utils/offline";
import { SavePhrase } from "../components/PhraseBank";
import { taskGrade } from "../utils/taskGrade";
import { CorrectionPassage } from "../components/CorrectionPassage";
import { useWorkspace } from "../context/WorkspaceContext";
import { Suspense, lazy, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Check,
  ChevronDown,
  Copy,
  AlertCircle,
  FilePenLine,
  Loader2,
  Lock,
  RotateCcw,
  Sparkles,
} from "lucide-react";
import type { ExamResult, TaskKey } from "../types/exam";
import type { MistakeItem } from "../types/aiEvaluation";
import { useLanguage } from "../context/LanguageContext";
import { useAuth } from "../context/AuthContext";

import { taskWordCount, formatTime } from "../utils/wordCount";
import { normalizeParagraphText } from "../utils/cleanText";
import { practicedKeys, TASK_INFO, TASK_KEYS } from "../utils/practice";
import { withGeminiReview } from "../utils/reviewState";
import { reviewSubmission, resumeSubmissionReview } from "../services/reviewWorkflow";
import { hasPendingEvaluationJob } from "../services/evaluationJobs";
import { mockProjectionEligibility } from "../services/pedagogicalAssessment";
import { LEVEL_UP_DATA } from "../data/levelUpPhrases";
import { ExamPacingCard } from "../components/ExamPacingCard";
import { FeiGradeCard } from "../components/FeiGradeCard";
import { RewriteDeltaCard } from "../components/RewriteDeltaCard";
import { RevisionComparison } from "../components/RevisionComparison";
import { AnnotatedAnswer } from "../components/AnnotatedAnswer";
import { FrenchAudioButton } from "../components/FrenchAudioButton";
import { SubmissionExport } from "../components/SubmissionExport";
import { EvaluationStepper } from "../components/EvaluationStepper";

const AIEvaluationView = lazy(() =>
  import("../components/AIEvaluationView").then((m) => ({
    default: m.AIEvaluationView,
  })),
);
export function Results({
  result,
  initialTask,
  onSave,
  onStartAttempt,
  onHomeClick,
  backLabel,
  onSettings,
  onNotebook,
  onLogin,
}: {
  result: ExamResult;
  initialTask?: TaskKey;
  onSave: (result: ExamResult) => boolean;
  onStartAttempt: (result: ExamResult, key: TaskKey | "exam", copyAnswers: boolean) => void;
  onHomeClick: () => void;
  backLabel?: string;
  onSettings: () => void;
  onNotebook: () => void;
  onLogin?: () => void;
}) {
  const { getStoredSubmissions } = useWorkspace();
  const { user, loading: authLoading } = useAuth();
  const { language } = useLanguage();
  const en = language === "en";
  const keys = result.isPracticeMode ? practicedKeys(result) : TASK_KEYS;
  const [active, setActive] = useState<TaskKey>(initialTask && keys.includes(initialTask) ? initialTask : keys[0] || "task1");
  const [section, setSection] = useState<"feedback" | "answer" | "corrections" | "examples" | null>(null);
  const online = useOnline();
  const [busy, setBusy] = useState(false);
  const [retryAttempt, setRetryAttempt] = useState(0);
  const [reviewStage, setReviewStage] = useState<"queued" | "grading" | "verifying" | undefined>(undefined);
  const [copiedExample, setCopiedExample] = useState(false);
  const [selectedMistake, setSelectedMistake] = useState<MistakeItem | null>(null);
  const [background, setBackground] = useState(() => hasPendingEvaluationJob(result.id, user?.id));
  const [error, setError] = useState("");
  const locked = useRef(false);
  const errorRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (error)
      errorRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [error]);
  const original = result.revisionOf
    ? getStoredSubmissions().find((s) => s.id === result.revisionOf)
    : null;
  const chosen = result.aiEvaluation;
  const gradingModel = chosen?.model?.trim();
  const gradedAt = Date.parse(chosen?.created_at || "");
  const unknown = en ? "Not recorded" : "Non renseigné";
  const assessment = chosen?.pedagogical;
  const feedback = assessment?.tasks[active];
  const suggestions = feedback?.suggested_corrections ?? [];
  const corrections = suggestions.length ? suggestions : feedback?.mistakes ?? [];
  const suggestionNote = en
    ? "These are the grader’s first-pass suggestions. The independent check was unavailable."
    : "Ces suggestions proviennent de la première lecture. La vérification indépendante était indisponible.";
  const hasFeedback = Boolean(feedback || (chosen && !assessment));
  const [wide, setWide] = useState(() => window.matchMedia("(min-width: 1024px)").matches);
  useEffect(() => {
    const layout = window.matchMedia("(min-width: 1024px)");
    const resize = () => setWide(layout.matches);
    resize();
    layout.addEventListener("change", resize);
    return () => layout.removeEventListener("change", resize);
  }, []);
  const visibleSection = !hasFeedback ? "answer"
    : section === "answer" && !wide ? "answer"
    : feedback && (section === "corrections" || section === "examples") ? section : "feedback";
  const assessmentLabels: Record<string, string> = {
    linguistic: en ? "Language" : "Langue",
    pragmatic: en ? "Structure and meaning" : "Structure et sens",
    sociolinguistic: en ? "Tone and register" : "Ton et registre",
    document1: "Document 1",
    document2: "Document 2",
    comparison: en ? "Comparison" : "Comparaison",
    reformulation: en ? "Paraphrasing" : "Reformulation",
  };
  const projection = result.aiEvaluation?.pedagogical?.mock_projection;
  const eligibility = mockProjectionEligibility(
    result,
    result.isPracticeMode ? keys : ["task1", "task2", "task3"],
  );
  const review = async (force = false, resume = false) => {
    if (!online) {
      setError(en ? "Reconnect to request feedback." : "Reconnectez-vous pour demander un bilan.");
      return;
    }
    if (!user) {
      setError(
        en
          ? "An account is required to generate AI reviews. Please sign in or create a free account."
          : "Un compte est requis pour générer un bilan par IA. Veuillez vous connecter ou créer un compte gratuit.",
      );
      if (onLogin) onLogin();
      return;
    }
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    setRetryAttempt(0);
    setReviewStage(undefined);
    setError("");
    try {
      const data = resume ? await resumeSubmissionReview(result, user.id) : await reviewSubmission(result, force, user.id);
      if (data && onSave(withGeminiReview(result, data.review))) void data.afterSave?.();
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : en
            ? "The review failed. Your writing is saved."
            : "La correction a échoué. Votre texte est sauvegardé.",
      );
    } finally {
      locked.current = false;
      setBusy(false);
    }
  };
  useEffect(() => {
    const queued = (event: Event) => {
      const detail = (event as CustomEvent).detail;
      if (detail?.submissionId === result.id && detail.owner === user?.id) {
        setBackground(true);
        setRetryAttempt(detail.retryAttempt || 0);
        if (detail.stage) setReviewStage(detail.stage);
      }
    };
    window.addEventListener("tcf-review-queued", queued);
    return () => window.removeEventListener("tcf-review-queued", queued);
  }, [result.id, user?.id]);
  useEffect(() => {
    if (authLoading || !user || !online) return;
    // Resuming a saved job reads its existing result; it never creates a new
    // evaluation just because the learner opened this page.
    if (hasPendingEvaluationJob(result.id, user?.id)) void review(true, true);
  }, [result.id, authLoading, user?.id, online]);
  const requirement = result.combination.tasks[active];
  const { word_count: words, whitespace_count, borderline } = taskWordCount(result.answers[active], requirement.minWords, requirement.maxWords);
  const fullMock = !result.isPracticeMode && TASK_KEYS.every(key => chosen?.evaluated_tasks?.includes(key));
  const projectionNote = en
    ? "This is an uncalibrated AI readiness projection. It is not an official result and not the product of an official scoring formula."
    : "Cette projection IA non calibrée estime votre préparation. Elle ne constitue ni un résultat officiel ni le produit d’une formule de notation officielle.";
  return (
    <div className="page-enter writing-report">
      <button className="text-button back-link" onClick={onHomeClick}>
        <ArrowLeft size={15} />
        {backLabel ?? (en ? "Back to my practice" : "Retour à mon entraînement")}
      </button>
      <div className="page-heading">
        <div>
          <h1>{en ? "Writing review" : "Bilan de rédaction"}</h1>
          <p>{result.revisionOf ? (en ? "Revision" : "Réécriture") : result.isPracticeMode ? (en ? "Guided practice" : "Pratique guidée") : (en ? "Full mock" : "Examen blanc")}{Number.isFinite(result.timeUsedSeconds) && " · " + formatTime(result.timeUsedSeconds)} · {result.month} {result.year} · {en ? "Set" : "Série"} {result.combination.combinationNumber}</p>
          {chosen && <details className="review-details">
            <summary>{en ? "Review details" : "Détails du bilan"}</summary>
            <p className="review-grader">
            {en ? "Grading model" : "Modèle de correction"} · <strong>{gradingModel || unknown}</strong>
            {" · "}{en ? "Graded on" : "Date de correction"} · {Number.isFinite(gradedAt)
              ? <time dateTime={chosen.created_at}>{new Intl.DateTimeFormat(en ? "en-CA" : "fr-CA", { dateStyle: "medium" }).format(gradedAt)}</time> : unknown}
            {" · "}{en ? "Rubric" : "Grille"} · {chosen.rubric_version?.trim() || unknown}
          </p></details>}
        </div>
        <span className="outline-badge">
          <Check size={15} />
          {en ? "Saved in this browser" : "Enregistré dans ce navigateur"}
        </span>
      </div>
      {(chosen || !result.isPracticeMode) && (
        <div className="submission-actions" role="group" aria-label={en ? "Submission actions" : "Actions sur la copie"}>
          {chosen && (
            <button className="button primary" disabled={!online || busy || authLoading}
              onClick={() => void review(true)}>
              {busy ? <Loader2 size={16} className="spin" /> : <Sparkles size={16} />}
              {busy ? (en ? "Reviewing…" : "Analyse en cours…")
                : !user ? (en ? "Sign in to regrade" : "Se connecter pour réévaluer")
                : result.isPracticeMode ? (en ? "Regrade my work" : "Réévaluer ma copie")
                : (en ? "Regrade all 3 tasks" : "Réévaluer les 3 tâches")}
            </button>
          )}
          {!result.isPracticeMode && <>
            <button className="button secondary" disabled={busy} onClick={() => onStartAttempt(result, "exam", true)}>
              <FilePenLine size={16} />{en ? "Edit all 3 answers" : "Modifier les 3 réponses"}
            </button>
            <button className="button secondary" disabled={busy} onClick={() => onStartAttempt(result, "exam", false)}>
              <RotateCcw size={16} />{en ? "Redo exam from scratch" : "Refaire l’examen à zéro"}
            </button>
            <small className="muted">{en
              ? "Editing or starting over creates a new 60-minute attempt. Your original answers stay saved."
              : "Modifier ou refaire l’examen ouvre une nouvelle session de 60 minutes. Votre copie initiale reste enregistrée."}</small>
          </>}
        </div>
      )}
      {fullMock && projection && (
        <section className="exam-estimate" aria-labelledby="estimate-heading">
          <div className="estimate-range">
            <h2 id="estimate-heading">{en ? "NCLC writing projection:" : "Projection NCLC en expression écrite :"}</h2>
            <div className="estimate-score"><span>NCLC</span> <strong>{projection.lower === 3 ? "<4" : projection.lower}–{projection.upper === 10 ? "10+" : projection.upper}</strong></div>
          </div>
          <div className="estimate-reading">
            <h3>{en ? "Basis for the estimate" : "Justification de l’estimation"}</h3>
            <p>{projection.rationale}</p>
            <div className="ircc-reference-bar" aria-label={en ? "Official IRCC TCF Canada /20 reference table" : "Table officielle IRCC /20 TCF Canada"}>
              <span><strong>IRCC /20:</strong></span>
              <span>4–5 → NCLC 4</span>
              <span>6 → NCLC 5</span>
              <span>7–9 → NCLC 6</span>
              <span className="is-target">10–11 → NCLC 7</span>
              <span>12–13 → NCLC 8</span>
              <span>14–15 → NCLC 9</span>
              <span>16–20 → NCLC 10+</span>
            </div>
            <small className="estimate-note">{projectionNote}</small>
          </div>
        </section>
      )}
      {!result.isPracticeMode && result.taskTimeSeconds && (
        <ExamPacingCard taskTimeSeconds={result.taskTimeSeconds} en={en} />
      )}
      {busy && (
        <EvaluationStepper en={en} isBackground={background} retryAttempt={retryAttempt} stage={reviewStage} />
      )}
      {error && (
        <div ref={errorRef} className="notice warning" role="alert">
          <AlertCircle size={20} />
          <div>
            <strong>
              {en
                ? "The AI review could not finish."
                : "La correction IA n’a pas pu aboutir."}
            </strong>
            <p>{error}</p>
            <p>
              {en
                ? "Your writing and any previous successful review remain saved."
                : "Votre rédaction et tout bilan déjà obtenu restent sauvegardés."}
            </p>
            <button className="text-button" onClick={onSettings}>
              {en ? "Check AI settings" : "Vérifier les réglages IA"}
              <ArrowRight size={14} />
            </button>
          </div>
        </div>
      )}
      <section className="task-report" aria-labelledby="task-report-title">
        <div className="task-report-heading">
          <div>
            {keys.length > 1 && <div className="review-task-picker" role="group" aria-label={en ? "Select a task" : "Choisir une tâche"}>
              {keys.map(k => {
                const prompt = result.combination.tasks[k];
                const count = taskWordCount(result.answers[k] || "", prompt.minWords, prompt.maxWords).word_count;
                const outside = count < prompt.minWords || count > prompt.maxWords;
                const range = assessment?.tasks[k]?.range;
                const grade = range && (range.lower === range.upper ? range.lower : range.lower + "–" + range.upper);
                return <button key={k} aria-pressed={active === k} onClick={() => setActive(k)}>
                  {en ? "Task" : "Tâche"} {TASK_INFO[k].number}
                  <span className={outside ? "count-warning" : ""}>
                    {outside && <AlertTriangle size={13} aria-label={en ? "Outside word limits" : "Hors limites"} />}
                    {count} {en ? "words" : "mots"}
                  </span>
                  {assessment && <small>{grade || (en ? "Withheld" : "Non estimé")}</small>}
                </button>;
              })}
            </div>}
            <h2 id="task-report-title">{en ? "Task" : "Tâche"} {TASK_INFO[active].number} · {en ? TASK_INFO[active].en : TASK_INFO[active].fr}</h2>
          </div>
          <button className="button secondary" onClick={() => onStartAttempt(result, active, true)} disabled={busy}>
            <FilePenLine size={16} />{en ? "Rewrite this task" : "Réécrire cette tâche"}
          </button>
        </div>
      <div className="task-report-panes" key={active}>
      {hasFeedback && <div className="report-sections" role="group" aria-label={en ? "Review sections" : "Rubriques du bilan"}>
        <button aria-pressed={visibleSection === "feedback"} onClick={() => setSection("feedback")}>{en ? "Assessment" : "Évaluation"}</button>
        {!wide && <button aria-pressed={visibleSection === "answer"} onClick={() => setSection("answer")}>{en ? "Your text" : "Votre texte"}</button>}
        {feedback && <button aria-pressed={visibleSection === "corrections"} onClick={() => setSection("corrections")}>Corrections <span>{!corrections.length && feedback.corrections_incomplete ? (en ? "Incomplete" : "Incomplet") : corrections.length}</span></button>}
        {feedback && <button aria-pressed={visibleSection === "examples"} onClick={() => setSection("examples")}>{en ? "Examples" : "Exemples"}</button>}
      </div>}

        {(wide || visibleSection === "answer") && <section className="review-original panel">
          <div className="section-head">
            <h2>{en ? "Your writing" : "Votre rédaction"}</h2>
            <span
              className={`badge ${words >= requirement.minWords && words <= requirement.maxWords ? "sage" : words < requirement.minWords ? "rose" : "sand"}`}
            >
              {words} / {requirement.minWords}–{requirement.maxWords} {en ? "words" : "mots"}
              {borderline && words !== whitespace_count && (en
                ? ` · Borderline count: ${words} excluding standalone signs, ${whitespace_count} including them.`
                : ` · Décompte proche de la limite : ${words} sans les signes isolés, ${whitespace_count} avec ces signes.`)}
            </span>
          </div>
          {words > requirement.maxWords && (
            <div className="length-check-banner is-under" role="note">
              <AlertTriangle size={15} aria-hidden="true" />
              <span>{en
                ? `Words to remove to meet the limit · ${words - requirement.maxWords}`
                : `Mots à retirer pour respecter la limite · ${words - requirement.maxWords}`}</span>
            </div>
          )}
          {words < requirement.minWords && (
            <div className="length-check-banner is-under" role="note">
              <AlertTriangle size={15} aria-hidden="true" />
              <span>
                {en
                  ? `Add ${requirement.minWords - words} ${requirement.minWords - words === 1 ? "word" : "words"} to reach the minimum.`
                  : `Il manque ${requirement.minWords - words} ${requirement.minWords - words === 1 ? "mot" : "mots"} pour atteindre le minimum.`}
              </span>
            </div>
          )}
          {original && (
            <RevisionComparison
              before={original.answers[active]}
              after={result.answers[active]}
              priorities={original.aiEvaluation?.pedagogical?.tasks[active]?.priorities}
              en={en}
            />
          )}
          {suggestions.length > 0 && <p className="notice">{suggestionNote}</p>}
          <AnnotatedAnswer
            key={active}
            answer={result.answers[active]}
            mistakes={feedback ? corrections : chosen?.tasks?.[active]?.mistakes}
            en={en}
            selectedMistake={selectedMistake}
            onSelectMistake={setSelectedMistake}
          />
          <details className="review-prompt">
            <summary>
              {en ? "See the prompt" : "Revoir la consigne"}
              <ChevronDown size={14} />
            </summary>
            <p>{requirement.instruction}</p>
            {active === "task3" &&
              [requirement.document1, requirement.document2].map((doc, i) => doc && (
                <div key={i}>
                  <strong>Document {i + 1}</strong>
                  <p>{doc}</p>
                </div>
              ))}
          </details>


        </section>}
        <div className="review-reading-pane">

      {!result.aiEvaluation && (
        <section className="review-intro panel">
          <span className="resource-icon">
            <Sparkles size={21} />
          </span>
          <div>
            <h2>
              {en
                ? "Get feedback on your writing"
                : "Obtenir un bilan de votre rédaction"}
            </h2>
            <p>
              {en
                ? "See which passages support your estimated level and what to work on in your next draft."
                : "Repérez les passages qui étayent votre niveau estimé et les points à travailler dans votre prochaine version."}
            </p>
            <small className="muted">{en
              ? "Google Gemini reviews your writing."
              : "Google Gemini évalue votre texte."}</small>
          </div>
          {user ? (
            <div className="review-provider-actions">
              <button
                className="button primary"
                disabled={!online || busy}
                onClick={() => void review()}
              >
                {busy ? (
                  <Loader2 className="spin" size={17} />
                ) : (
                  <Sparkles size={17} />
                )}{" "}
                {busy
                  ? en
                    ? "Reviewing…"
                    : "Analyse en cours…"
                  : en
                    ? "Get my feedback"
                    : "Obtenir mon bilan"}
              </button>
            </div>
          ) : (
              <button
                type="button"
                className="button primary"
                onClick={onLogin}
              >
                <Lock size={15} />
                <span>
                  {en
                    ? "Sign in for feedback"
                    : "Se connecter pour obtenir le bilan"}
                </span>
              </button>
          )}
        </section>
      )}
        {chosen && !hasFeedback && <p className="notice">{en ? "This saved review contains no assessment for this task." : "Le bilan enregistré ne contient pas d’évaluation pour cette tâche."}</p>}
        {visibleSection === "feedback" && <section className="feedback-column">
          {feedback ? (
            <>
              {original?.aiEvaluation?.pedagogical?.tasks[active] && (
                <RewriteDeltaCard
                  before={original.aiEvaluation.pedagogical.tasks[active]!}
                  after={feedback}
                  en={en}
                />
              )}
              <FeiGradeCard
                feedback={feedback}
                gradeLabel={taskGrade(chosen, active)}
                hasChosen={Boolean(chosen)}
                busy={busy}
                en={en}
                onRetry={() => void review(true)}
              />
              <div className="feedback-split-grid">
                {!!feedback.strengths?.length && (
                  <div className="feedback-box">
                    <span className="badge sage">
                      <Check size={13} />
                      {en ? "What worked well" : "Points forts"}
                    </span>
                    <ul className="clean-bullet-list">
                      {feedback.strengths.map((s, i) => (
                        <li key={i}>{s}</li>
                      ))}
                    </ul>
                  </div>
                )}
                <div className="feedback-box priorities">
                  <span className="badge sand">
                    {en
                      ? "Top priorities to fix"
                      : "Priorités pour progresser"}
                  </span>
                  {feedback.priorities.length ? (
                    <ol>
                      {feedback.priorities.map((p, i) => (
                        <li key={i}>
                          <span>{i + 1}</span>
                          <div>
                            {feedback.priority_evidence?.[i] && (
                              <strong className="priority-quote">
                                « {feedback.priority_evidence[i].quote} » · {feedback.priority_evidence[i].error_type}
                              </strong>
                            )}
                            <p>{p}</p>
                          </div>
                        </li>
                      ))}
                    </ol>
                  ) : (
                    <p>
                      {en
                        ? "No specific priority was returned. Read the evidence below."
                        : "Aucune priorité spécifique fournie. Consultez les observations ci-dessous."}
                    </p>
                  )}
                </div>
              </div>
              {!!feedback.risks.length && (
                <div className="notice warning">
                  <AlertCircle size={18} />
                  <div>
                    {feedback.risks.map((risk, i) => (
                      <p key={i}><strong>{en ? "Admissibility risk:" : "Risque de non-recevabilité :"}</strong> {risk}</p>
                    ))}
                  </div>
                </div>
              )}
              {!!feedback.validation_warnings?.length && (
                <div className="notice warning">
                  <div>
                    {feedback.validation_warnings.map((w, i) => (
                      <p key={i}>{w}</p>
                    ))}
                  </div>
                </div>
              )}
              <div className="panel feedback-evidence">
                <h3>{en ? "Evidence from your text" : "Observations sur votre texte"}</h3>
                {feedback.level_evidence?.map((e, i) => (
                  <div className="evidence-item" key={i}>
                    <blockquote>« {e.quote} »</blockquote>
                    <p>{e.explanation}</p>
                    <small>{assessmentLabels[e.domain] || e.domain}</small>
                  </div>
                ))}
                {feedback.source_checks && (
                  <details className="source-reading">
                    <summary>{en ? "Compare your text with the documents" : "Comparer votre texte aux documents"}<ChevronDown size={14} /></summary>
                    {(["document1", "document2"] as const).map(key => {
                      const pair = feedback.source_evidence?.[key];
                      return <section key={key}>
                        <h4>{assessmentLabels[key]}</h4>
                        {pair && <div className="source-pair">
                          <blockquote lang="fr">{pair.source}</blockquote>
                          <strong>{en ? "Your wording" : "Votre formulation"}</strong>
                          <blockquote lang="fr">{pair.answer}</blockquote>
                        </div>}
                        <p>{feedback.source_checks?.[key]}</p>
                      </section>;
                    })}
                    {(["comparison", "reformulation"] as const).map(key => feedback.source_checks?.[key] && (
                      <p key={key}><strong>{assessmentLabels[key]}</strong> · {feedback.source_checks[key]}</p>
                    ))}
                  </details>
                )}
                <details>
                  <summary>
                    {en
                      ? "Read the full assessment"
                      : "Lire les observations détaillées"}
                    <ChevronDown size={14} />
                  </summary>
                  {!!feedback.task_fulfilment_audit?.length && <div className="task-audit">
                    <h4>{en ? "Prompt requirements" : "Respect de la consigne"}</h4>
                    {feedback.task_fulfilment_audit.map((item, i) => <div key={i}>
                      <strong>{item.requirement}</strong>
                      <small>{item.met ? (en ? "Met" : "Respecté") : (en ? "To revisit" : "À revoir")}</small>
                      <p>{item.finding}</p>
                    </div>)}
                  </div>}
                  {feedback.communication_pass && <><h4>Communication</h4><p>{feedback.communication_pass}</p></>}
                  {feedback.language_pass && <><h4>{en ? "Language control" : "Maîtrise de la langue"}</h4><p>{feedback.language_pass}</p></>}
                  {Object.entries(feedback.domains).map(([domain, text]) => (
                    <div key={domain}>
                      <h4>{assessmentLabels[domain] || domain}</h4>
                      <p>{text}</p>
                    </div>
                  ))}
                  {!!feedback.limiting_evidence.length && (
                    <ul>
                      {feedback.limiting_evidence.map((item, i) => (
                        <li key={i}>{item}</li>
                      ))}
                    </ul>
                  )}
                </details>
              </div>
              <div className="panel review-next-steps">
                <h3>{en ? "Next steps for this task" : "Prochaines étapes pour cette tâche"}</h3>
                <div className="next-steps-actions">
                  {corrections.length > 0 && (
                    <button type="button" className="button secondary" onClick={() => setSection("corrections")}>
                      {en ? `Review ${corrections.length} correction${corrections.length === 1 ? "" : "s"}` : `Voir les ${corrections.length} correction${corrections.length === 1 ? "" : "s"}`}
                      <ArrowRight size={15} />
                    </button>
                  )}
                  {feedback.model_answer && (
                    <button type="button" className="button secondary" onClick={() => setSection("examples")}>
                      {feedback.model_answer_level
                        ? en ? `Read ${feedback.model_answer_level} example` : `Lire l’exemple ${feedback.model_answer_level}`
                        : en ? "Read study example" : "Lire l’exemple"}
                      <ArrowRight size={15} />
                    </button>
                  )}
                  <button type="button" className="button primary" disabled={busy} onClick={() => onStartAttempt(result, active, true)}>
                    <FilePenLine size={15} />
                    {en ? "Rewrite this task" : "Réécrire cette tâche"}
                  </button>
                </div>
              </div>
            </>
          ) : chosen && !chosen.pedagogical ? (
            <Suspense fallback={<p className="muted text-small" role="status">{en ? "Loading legacy review…" : "Chargement de l’ancien bilan…"}</p>}>
              <AIEvaluationView evaluation={chosen} />
            </Suspense>
          ) : null}
        </section>}
      {visibleSection === "corrections" && feedback && (
        <section className="panel corrections-section">
          <div className="section-head">
            <div>
              <h2>
                {en ? "Corrections to remember" : "Les corrections à retenir"}
              </h2>
            </div>
            {feedback.mistakes.length > 0 && <button className="text-button" onClick={onNotebook}>
              {en ? "Practise my corrections" : "Réviser mes corrections"}
              <ArrowRight size={15} />
            </button>}
          </div>
          {suggestions.length > 0 && <p className="notice">{suggestionNote}</p>}
          {corrections.length ? (
            <div className="correction-grid">
              {corrections.map((m, i) => {
                const isSelected = selectedMistake === m;
                return (
                  <article
                    className={`correction-card ${isSelected ? "is-selected" : ""}`}
                    key={i}
                    onClick={() => setSelectedMistake(isSelected ? null : m)}
                  >
                    <div className="row between">
                      <span className={`badge ${m.kind === "improvement" ? "sage" : "neutral"}`}>
                        {m.kind === "improvement"
                          ? en ? "Optional style tip" : "Conseil de style"
                          : m.category}
                      </span>
                      {wide && (
                        <button
                          type="button"
                          className="text-button locate-button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedMistake(isSelected ? null : m);
                          }}
                        >
                          {isSelected
                            ? en ? "Highlighted" : "Surligné"
                            : en ? "Locate in draft" : "Voir dans le texte"}
                        </button>
                      )}
                    </div>
                    <CorrectionPassage card={m} answer={result.answers[active]} />
                    <p className="after-text">
                      <ArrowRight size={14} />
                      {m.corrected_text}
                    </p>
                    <p>{m.explanation}</p>
                    <SavePhrase key={m.corrected_text} text={m.corrected_text} en={en} />
                  </article>
                );
              })}
            </div>
          ) : (
            <p className="muted text-small">
              {feedback.corrections_incomplete
                ? en
                  ? "This review has no saved corrections to show. Request a new review under Review options to check this answer again."
                  : "Ce bilan ne contient aucune correction enregistrée. Dans Options de correction, demandez une nouvelle correction pour faire relire ce texte."
                : en
                  ? "The reviewer returned no corrections for this task."
                  : "Le bilan ne contient pas de correction pour cette tâche."}
            </p>
          )}
        </section>
      )}
      {visibleSection === "examples" && feedback && (
        <section className="panel review-examples">
          <h3>{en ? "Examples for this task" : "Exemples pour cette tâche"}</h3>
          {feedback.model_answer && (() => {
            const exampleWords = taskWordCount(feedback.model_answer, requirement.minWords, requirement.maxWords).word_count;
            const paragraphs = normalizeParagraphText(feedback.model_answer).split(/\n\n+/).filter(Boolean);
            return (
              <details className="model-answer" open>
                <summary>
                  {feedback.model_answer_level
                    ? en
                      ? `See a ${feedback.model_answer_level} example, one level up`
                      : `Voir un exemple de niveau ${feedback.model_answer_level}, un cran au-dessus`
                    : en
                      ? "See an illustrative response"
                      : "Voir un exemple de réponse"}
                  <ChevronDown size={15} />
                </summary>
                <div className="model-answer-meta">
                  <div className="row">
                    {feedback.model_answer_level && (
                      <span className="badge sage">
                        {en ? `Target ${feedback.model_answer_level}` : `Cible ${feedback.model_answer_level}`}
                      </span>
                    )}
                    <span className="badge neutral">
                      {exampleWords} / {requirement.minWords}–{requirement.maxWords} {en ? "words" : "mots"}
                    </span>
                  </div>
                  <div className="row wrap">
                    <FrenchAudioButton
                      text={normalizeParagraphText(feedback.model_answer)}
                      en={en}
                      label={en ? "Listen" : "Écouter"}
                    />
                    <button
                      type="button"
                      className="text-button"
                      onClick={() => {
                        void navigator.clipboard?.writeText(normalizeParagraphText(feedback.model_answer));
                        setCopiedExample(true);
                        window.setTimeout(() => setCopiedExample(false), 2000);
                      }}
                    >
                      {copiedExample ? <Check size={14} /> : <Copy size={14} />}
                      {copiedExample
                        ? en ? "Copied" : "Copié"
                        : en ? "Copy example" : "Copier l’exemple"}
                    </button>
                  </div>
                </div>
                <p className="footnote">
                  {en
                    ? feedback.model_answer_level
                      ? `Your ideas rewritten at ${feedback.model_answer_level}, the next level above your estimate. A study example, not a certified exemplar. Try revising your own response first.`
                      : "A study example, not a certified level exemplar. Try revising your own response first."
                    : feedback.model_answer_level
                      ? `Vos idées reformulées au niveau ${feedback.model_answer_level}, juste au-dessus de votre estimation. Exemple de travail, sans niveau certifié. Essayez d’abord de réécrire votre propre texte.`
                      : "Exemple de travail, sans niveau certifié. Essayez d’abord de réécrire votre propre texte."}
                </p>
                <div className="model-answer-body">
                  {(paragraphs.length ? paragraphs : [feedback.model_answer]).map((para, idx) => (
                    <p key={idx}>{para}</p>
                  ))}
                </div>
                <SavePhrase key={feedback.model_answer} text={feedback.model_answer} en={en} />
              </details>
            );
          })()}
          {feedback.model_answer_warning && (
            <p className="footnote">{feedback.model_answer_warning}</p>
          )}
          {LEVEL_UP_DATA[active] && (
            <details className="level-up-drawer">
              <summary>
                <span className="row">
                  <ArrowUpRight size={16} aria-hidden="true" />
                  <span>
                    {en
                      ? "Phrasing upgrades (B1 → B2/C1)"
                      : "Tournures pour passer de B1 à B2/C1"}
                  </span>
                </span>
                <ChevronDown size={15} />
              </summary>
              <div className="level-up-grid">
                {LEVEL_UP_DATA[active].map((item, i) => (
                  <article className="level-up-card" key={i}>
                    <div className="row between">
                      <strong>{en ? item.category.en : item.category.fr}</strong>
                      <span className="badge sage">B1 → B2/C1</span>
                    </div>
                    <p className="level-up-b1">
                      <span>B1</span> {item.b1}
                    </p>
                    <p className="level-up-b2">
                      <span>B2/C1</span> {item.b2_c1}
                    </p>
                    <small>{en ? item.note.en : item.note.fr}</small>
                  </article>
                ))}
              </div>
            </details>
          )}
        </section>
      )}
      </div>
      </div>
      </section>
      {!result.isPracticeMode && practicedKeys(result).length > 1 && !projection && (
        <details className="review-options panel mock-estimate">
          <summary>{en ? "Full mock NCLC estimate" : "Estimation NCLC de l’examen blanc"} <ChevronDown size={16} /></summary>
          <div className="review-nclc">
              <p>
                {fullMock && (en ? "NCLC writing projection: withheld: " : "Projection NCLC en expression écrite suspendue : ")}
                {!eligibility.eligible
                    ? en
                      ? eligibility.reason_en
                      : eligibility.reason_fr
                    : result.aiEvaluation?.pedagogical
                        ?.projection_withholding_reason ||
                      (en
                        ? "Request a review of this mock exam to see its estimated range."
                        : "Demandez le bilan de cet examen blanc pour consulter sa plage estimée.")}
              </p>
            <p className="footnote">
              {projectionNote}
            </p>
          </div>
        </details>
      )}
      {result.aiEvaluation && (
        <details className="review-options panel">
          <summary>
            {en ? "Review options" : "Options de correction"}
            <ChevronDown size={16} />
          </summary>
                {gradingModel && chosen?.requested_model &&
                  gradingModel !== chosen.requested_model && (
                    <p className="notice">
                      {en
                        ? `Automatic fallback: ${chosen.model} produced this review.`
                        : `Relais automatique : ce bilan a été réalisé par ${chosen.model}.`}
                    </p>
                  )}
                {chosen?.key_source === "backup" && (
                  <p className="notice">
                    {en
                      ? "The backup Gemini key was used for this review."
                      : "La clé Gemini de secours a été utilisée pour ce bilan."}
                  </p>
                )}
                <span className="feedback-model">
                  {en
                    ? "Not an official assessment"
                    : "Évaluation non officielle"}
                </span>
          {user ? (
            <>
              <p>
                {en
                  ? "A new review uses the app’s automatic model selection and consumes API quota. Your saved feedback stays available if the request fails."
                  : "Un nouveau bilan utilise la sélection automatique du modèle et consomme du quota API. Votre bilan enregistré reste disponible si la demande échoue."}
              </p>
              <div className="row wrap">
                <button className="text-button" onClick={onSettings}>
                  {en ? "AI settings" : "Réglages IA"}
                </button>
              </div>
            </>
          ) : (
            <div className="review-options-guest">
              <p className="muted text-small">
                {en
                  ? "Sign in to request additional AI evaluations."
                  : "Connectez-vous pour demander de nouveaux bilans IA."}
              </p>
              <button className="button primary" onClick={onLogin}>
                <Lock size={14} />
                <span>{en ? "Sign in to review" : "Se connecter pour évaluer"}</span>
              </button>
            </div>
          )}
        </details>
      )}
      <SubmissionExport key={result.id} result={result} />
    </div>
  );
}
