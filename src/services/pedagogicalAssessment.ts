import { ExamResult, TaskKey } from '../types/exam.js';
import { countFrenchWords } from '../utils/wordCount.js';
import type { DimensionScore, MistakeItem } from '../types/aiEvaluation.js';

export const LEVELS = ['A1 not achieved', 'A1', 'A2', 'B1', 'B2', 'C1', 'C2'] as const;
/** The example targets one level above the learner's estimate (B2 when withheld). */
export function modelAnswerTarget(best?: string | null): string {
  const index = LEVELS.indexOf(best as typeof LEVELS[number]);
  return index < 0 ? 'B2' : LEVELS[Math.min(index + 1, LEVELS.length - 1)];
}

/** Normalize an error_type label so minor casing/diacritic/punctuation differences still match. */
export function normalizeErrorType(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

/** Find the first occurrence of excerpt in text that does not overlap occupied spans. */
export function findFreeSpan(text: string, excerpt: string, occupied: { start: number; end: number }[]): { start: number; end: number } | null {
  if (!excerpt) return null;
  let pos = 0;
  while (pos <= text.length - excerpt.length) {
    const start = text.indexOf(excerpt, pos);
    if (start < 0) return null;
    const end = start + excerpt.length;
    if (!occupied.some(span => start < span.end && span.start < end)) return { start, end };
    pos = start + 1;
  }
  return null;
}

function sourceOverlapPercent(answer: string, documents: string[]): number {
  const tokenize = (text: string) =>
    Array.from(text.matchAll(/[\p{L}\p{M}\p{N}]+(?:['’\-][\p{L}\p{M}\p{N}]+)*/gu), m =>
      m[0].normalize('NFC').toLowerCase().replace(/’/g, "'"));
  const words = tokenize(answer);
  if (words.length < 4) return 0;
  const windows = new Set<string>();
  for (const doc of documents) {
    const src = tokenize(doc);
    for (let i = 0; i + 4 <= src.length; i++) windows.add(src.slice(i, i + 4).join(' '));
  }
  const covered = new Uint8Array(words.length);
  for (let i = 0; i + 4 <= words.length; i++) {
    if (windows.has(words.slice(i, i + 4).join(' '))) covered.fill(1, i, i + 4);
  }
  const matched = covered.reduce((total, n) => total + n, 0);
  return Math.round((100 * matched) / words.length);
}

export interface PedagogicalTask {
  task_fulfilment_audit?: { requirement: string; met: boolean; finding: string }[];
  syntactic_and_lexical_inventory?: { structures: string[]; recurrent_errors: string[] };
  range: { lower: string; upper: string } | null;
  best_estimate?: string | null;
  priority_evidence?: { quote: string; error_type: string; drill: string }[];
  withholding_reason: string;
  off_topic?: boolean;
  communication_pass?: string; // Legacy summaries, now covered by domains.
  language_pass?: string;
  domains: { linguistic: string; pragmatic: string; sociolinguistic: string };
  domain_levels?: { pragmatic: string; sociolinguistic: string; linguistic: string } | null;
  limiting_evidence: string[];
  priorities: string[];
  risks: string[];
  source_evidence?: Partial<Record<"document1" | "document2", { source: string; answer: string }>>;
  source_checks: { document1: string; document2: string; comparison: string; reformulation: string } | null;
  feedback: string;
  strengths: string[];
  dimension_scores: DimensionScore[];
  indicative_score: number | null; // /20 indicative score
  model_answer: string;
  model_answer_warning?: string;
  model_answer_level?: string;
  validation_warnings?: string[];
  omitted_corrections?: number;
  corrections_incomplete?: boolean;
  corrections_checked?: boolean;
  suggested_corrections?: MistakeItem[];
  level_evidence?: { quote:string; domain:'linguistic'|'pragmatic'|'sociolinguistic'; explanation:string }[];
  mistakes: MistakeItem[];
}

export interface PedagogicalAssessment {
  feedback_language: 'en' | 'fr';
  mock_projection?: { lower: number; upper: number; rationale: string } | null;
  projection_withholding_reason?: string;
  overall_indicative_score?: number | null;
  tasks: Partial<Record<TaskKey, PedagogicalTask>>;
}

/** Resolve harmless quote/hyphen/spacing changes back to an exact original excerpt. */
export function findOriginalExcerpt(original:string,quote:string):string|null {
  return createExcerptLookup(original)(quote);
}

// Build the Unicode offset map at most once per answer, only for nonliteral evidence.
export function createExcerptLookup(original: string) {
  const canonical=(text:string)=>{
    let normalized='';const starts:number[]=[];const ends:number[]=[];
    for(const match of text.matchAll(/(?:\P{M}\p{M}*|\p{M}+)/gu)) {
      const char=match[0];const start=match.index!;
      const c=/\s/u.test(char)?' ':char.normalize('NFC').replace(/[’‘ʼ＇]/g,"'").replace(/[“”„‟«»]/g,'"').replace(/[‐‑‒–]/g,'-');
      if(c===' ' && normalized.endsWith(' ')) {ends[ends.length-1]=start+char.length;continue;}
      normalized+=c;for(let i=0;i<c.length;i++){starts.push(start);ends.push(start+char.length);}
    }
    return{normalized,starts,ends};
  };
  let source: ReturnType<typeof canonical> | undefined;
  return (quote: string): string | null => {
    if (!quote.trim()) return null;
    // Prefer literal evidence. Avoid allocating a Unicode offset map for every correction.
    const exact = original.indexOf(quote);
    if (exact >= 0 && !/^\p{M}/u.test(quote) && !/^\p{M}/u.test(original.slice(exact + quote.length))) {
      return quote;
    }
    source ??= canonical(original);
    const target = canonical(quote).normalized;
    if (!target.trim()) return null;
    const index = source.normalized.indexOf(target);
    return index < 0 ? null : original.slice(source.starts[index], source.ends[index + target.length - 1]);
  };
}

// Compare whole words, allowing French typographic and punctuation differences.
function comparisonWords(text: string): string {
  return (text.normalize('NFC').toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) ?? []).join(' ');
}

function normalizeStringList(value: unknown, fieldName: string): string[] {
  if (value == null) return [];
  if (typeof value === 'string') return value.trim() ? [value.trim()] : [];
  if (!Array.isArray(value)) throw new Error(`Invalid ${fieldName}`);
  const out: string[] = [];
  for (const item of value) {
    if (item == null) continue;
    if (typeof item === 'string') {
      if (item.trim()) out.push(item.trim());
      continue;
    }
    if (typeof item === 'object') {
      const obj = item as Record<string, unknown>;
      const quote = typeof obj.quote === 'string' ? obj.quote.trim() : '';
      const detail =
        ['explanation', 'text', 'description', 'reason', 'priority', 'risk', 'point', 'message', 'summary']
          .map(k => (typeof obj[k] === 'string' ? (obj[k] as string).trim() : ''))
          .find(Boolean) ||
        Object.values(obj)
          .filter((v): v is string => typeof v === 'string' && Boolean(v.trim()))
          .map(v => v.trim())
          .join(' — ');
      if (quote && detail && detail !== quote) {
        out.push(`« ${quote} » — ${detail}`);
      } else if (detail) {
        out.push(detail);
      } else if (quote) {
        out.push(quote);
      }
      continue;
    }
    throw new Error(`Invalid ${fieldName}`);
  }
  return out;
}

export function validatePedagogicalAssessment(raw: any, keys: TaskKey[], result: ExamResult, requireDiagnostic = false, model = ''): PedagogicalAssessment {
  if (!raw || !['en', 'fr'].includes(raw.feedback_language) || !raw.tasks || typeof raw.tasks !== 'object') throw new Error('Incomplete AI assessment.');
  for (const k of Object.keys(raw.tasks)) {
    if (!keys.includes(k as TaskKey) && raw.tasks[k] == null) delete raw.tasks[k];
  }
  if (Object.keys(raw.tasks).some(k => !keys.includes(k as TaskKey))) throw new Error('AI assessed an unrequested task.');
  if (['overall_score', 'clb_level', 'nclc_level', 'official_score', 'overall_indicative_score'].some(k => raw[k] != null)) throw new Error('AI must not return official or numerical results.');

  for (const key of keys) {
    const task = raw.tasks[key]; const req = result.combination.tasks[key];
    if (task) { delete task.source_evidence; delete task.suggested_corrections; task.validation_warnings=[]; task.omitted_corrections=0; task.corrections_incomplete=false; }
    if (task && ['score', 'clb_level', 'nclc_level', 'official_score'].some(k => task[k] != null)) throw new Error('Task scores and NCLC estimates are not allowed.');
    if (!task || typeof task.feedback !== 'string' || !task.feedback.trim()) throw new Error(`Missing feedback: ${key}`);
    if (requireDiagnostic) {
      const audit = task.task_fulfilment_audit;
      const inventory = task.syntactic_and_lexical_inventory;
      const hasText = (value: unknown) => typeof value === 'string' && !!value.trim();
      if (!Array.isArray(audit) || (req.instruction?.trim() && !audit.length) ||
        !audit.every(item => item && hasText(item.requirement) && typeof item.met === 'boolean' && hasText(item.finding))) {
        throw new Error(`Missing task fulfilment audit: ${key}`);
      }
      if (inventory === undefined) {
        task.syntactic_and_lexical_inventory = { structures: [], recurrent_errors: [] };
      } else if (![inventory?.structures, inventory?.recurrent_errors].every(list => Array.isArray(list) && list.every(hasText))) {
        throw new Error(`Missing language inventory: ${key}`);
      }
    }
    for (const name of ['communication_pass', 'language_pass']) {
      if (typeof task[name] !== 'string') delete task[name];
    }
    if (typeof task.off_topic !== 'boolean') delete task.off_topic;
    for (const name of ['linguistic', 'pragmatic', 'sociolinguistic']) if (typeof task.domains?.[name] !== 'string' || !task.domains[name].trim()) throw new Error(`Missing domain: ${name}`);
    if (task.domain_levels != null) {
      const dl = task.domain_levels;
      if (typeof dl === 'object' && ['pragmatic', 'sociolinguistic', 'linguistic'].every(k => LEVELS.includes(dl[k]))) {
        task.domain_levels = { pragmatic: dl.pragmatic, sociolinguistic: dl.sociolinguistic, linguistic: dl.linguistic };
      } else {
        task.domain_levels = null;
      }
    } else {
      task.domain_levels = null;
    }
    const proposedPriorities = task.priorities;
    for (const name of ['limiting_evidence', 'priorities', 'risks'] as const) {
      task[name] = normalizeStringList(task[name], name);
    }
    if (task.priorities.length > 5) throw new Error('At most five priorities are allowed.');

    // Validate strengths (new field, graceful fallback)
    task.strengths = normalizeStringList(task.strengths, 'strengths');

    // Legacy display fields remain readable, but new assessments cannot invent points.
    if ((Array.isArray(task.dimension_scores) && task.dimension_scores.length) || task.indicative_score != null) throw new Error('Numerical domain scoring is not allowed.');
    task.dimension_scores = [];
    task.indicative_score = null;

    // Validate model answer (new field, graceful fallback)
    if (typeof task.model_answer !== 'string') task.model_answer = '';

    const hasRange = task.range !== null;
    if (hasRange && (!task.range || !LEVELS.includes(task.range.lower) || !LEVELS.includes(task.range.upper) || LEVELS.indexOf(task.range.lower) > LEVELS.indexOf(task.range.upper))) throw new Error('Invalid pedagogical range.');
    // Enforce limitations even when a model ignores the instruction.
    const missingPrompt = !req.instruction?.trim();
    const missingSource = key === 'task3' && (!req.document1?.trim() || !req.document2?.trim() || !(req.title || req.instruction)?.trim());
    const answer = result.answers[key] || '';
    const lookup = createExcerptLookup(answer);
    const blank = countFrenchWords(answer) === 0;
    if (blank || missingPrompt || missingSource) delete task.off_topic;
    if (task.off_topic) task.risks.push(raw.feedback_language === 'en'
      ? 'Possible off-topic response. Check the requested subject before rewriting.'
      : 'Hors-sujet possible. Relisez le sujet demandé avant de réécrire.');
    if (missingPrompt || missingSource || blank) {
      task.range = null;
      task.indicative_score = null;
      task.dimension_scores = [];
      task.withholding_reason = raw.feedback_language === 'en'
        ? (blank ? 'No response provided; a level cannot be assessed.' : missingPrompt ? 'The original task instructions are required to assess task fulfilment.' : 'The prompt and both documents are required to assess source fidelity and comparison.')
        : (blank ? 'Aucune réponse fournie : le niveau ne peut pas être évalué.' : missingPrompt ? 'La consigne originale est nécessaire pour évaluer la réalisation de la tâche.' : 'La consigne et les deux documents sont nécessaires pour évaluer la fidélité et la comparaison.');
    }
    if (task.range) {
      const lower = LEVELS.indexOf(task.range.lower);
      const upper = LEVELS.indexOf(task.range.upper);
      const best = LEVELS.indexOf(task.best_estimate);
      if (model.includes('flash-lite') || upper - lower > 1 || (requireDiagnostic && (best < lower || best > upper))) {
        task.range = null;
        task.withholding_reason = model.includes('flash-lite')
          ? (raw.feedback_language === 'en' ? 'Level withheld because a Flash-Lite model supplied this review.' : 'Niveau suspendu car le bilan provient d’un modèle Flash-Lite.')
          : (raw.feedback_language === 'en' ? 'The review could not narrow the estimate to a supported level within two adjacent levels.' : 'Le bilan ne permet pas de retenir un niveau parmi deux niveaux adjacents.');
      } else if (task.domain_levels) {
        const p = LEVELS.indexOf(task.domain_levels.pragmatic);
        const s = LEVELS.indexOf(task.domain_levels.sociolinguistic);
        const l = LEVELS.indexOf(task.domain_levels.linguistic);
        const feiCeiling = Math.min(Math.max(p, s, l), Math.min(p, l) + 1);
        if (upper > feiCeiling) {
          const clampedUpper = Math.max(0, feiCeiling);
          const clampedLower = Math.min(lower, clampedUpper);
          task.range = { lower: LEVELS[clampedLower], upper: LEVELS[clampedUpper] };
          if (task.best_estimate) {
            task.best_estimate = LEVELS[Math.max(clampedLower, Math.min(best, clampedUpper))];
          }
        }
      }
    }
    if (task.range === null) task.level_evidence = [];
    if (task.range !== null) {
      const suppliedTexts = [req.instruction, ...(key === 'task3' ? [req.document1, req.document2] : [])]
        .filter((text): text is string => Boolean(text)).map(text => ` ${comparisonWords(text)} `);
      const appearsInSource = (words: string) => Boolean(words) && suppliedTexts.some(text => text.includes(` ${words} `));
      const answerWords = comparisonWords(answer);
      const sourceOnlyAnswer = appearsInSource(answerWords);
      // Mask substantial verbatim runs so even a short quotation from inside one
      // cannot establish a level unless it also occurs in the learner's own prose.
      const words = answerWords.split(' ');
      const borrowed = new Uint8Array(words.length);
      for (let i = 0; i + 8 <= words.length; i++) {
        if (appearsInSource(words.slice(i, i + 8).join(' '))) borrowed.fill(1, i, i + 8);
      }
      const independentText = ' ' + words.map((word, i) => borrowed[i] ? '|' : word).join(' ') + ' ';
      let sourceEvidenceExcluded = false;
      const verifiedEvidence = (Array.isArray(task.level_evidence) ? task.level_evidence : []).flatMap((evidence:any) => {
        if (!evidence || typeof evidence.quote !== 'string' || !['linguistic','pragmatic','sociolinguistic'].includes(evidence.domain) || typeof evidence.explanation !== 'string' || !evidence.explanation.trim()) return [];
        const quote=lookup(evidence.quote);
        if (!quote) return [];
        const quoteWords = comparisonWords(quote);
        if (!quoteWords) return [];
        if (sourceOnlyAnswer || (appearsInSource(quoteWords) && !independentText.includes(` ${quoteWords} `))) {
          sourceEvidenceExcluded = true;
          return [];
        }
        return [{...evidence,quote}];
      });
      const seen=new Set<string>();
      task.level_evidence = verifiedEvidence.filter((e: { quote: string }) => {
        const identity = comparisonWords(e.quote);
        if (seen.has(identity)) return false;
        seen.add(identity);
        return true;
      });
      // Two fragments of a single passage cannot independently support a grade.
      if (requireDiagnostic) {
        const passages = task.level_evidence.filter((item: { quote: string }) =>
          comparisonWords(item.quote).includes(' '));
        const independent = passages.some(({ quote }: { quote: string }) => {
          const end = answer.indexOf(quote) + quote.length;
          return passages.some((other: { quote: string }) =>
            other.quote !== quote && answer.lastIndexOf(other.quote) >= end);
        });
        if (!independent) task.level_evidence = [];
      }
      if (task.level_evidence.length < 2) {
        task.range=null;
        task.withholding_reason=raw.feedback_language==='en' ? 'Level withheld: two distinct supporting passages could not be verified in your response.' : 'Niveau suspendu : deux passages justificatifs distincts n’ont pas pu être vérifiés dans votre réponse.';
        if (sourceEvidenceExcluded) {
          task.withholding_reason = raw.feedback_language === 'en'
            ? 'Level withheld because fewer than two independent examples remain after excluding supplied wording. Use your own words to explain the ideas.'
            : 'Niveau suspendu faute de deux exemples personnels après exclusion des passages repris du sujet. Expliquez les idées avec vos propres mots.';
        }
        task.validation_warnings.push(task.withholding_reason);
      }
    }
    if (task.range === null) { task.best_estimate = null; task.domain_levels = null; }
    if (blank) { task.strengths=[]; task.level_evidence=[]; task.model_answer=''; }
    if (task.model_answer) {
      const count=countFrenchWords(task.model_answer);
      if (count < req.minWords || count > req.maxWords) {
        task.model_answer='';
        task.model_answer_warning=raw.feedback_language === 'en' ? 'Illustrative answer omitted: it did not meet the requested word range.' : 'Exemple omis : il ne respectait pas la plage de mots demandée.';
      }
    }
    if (task.model_answer) task.model_answer_level = modelAnswerTarget(task.best_estimate);
    else delete task.model_answer_level;
    if (task.range === null && (typeof task.withholding_reason !== 'string' || !task.withholding_reason.trim())) throw new Error('A withheld range requires a reason.');
    if (key === 'task3' && !missingSource && !blank && (!task.source_checks || ['document1', 'document2', 'comparison', 'reformulation'].some(k => typeof task.source_checks[k] !== 'string' || !task.source_checks[k].trim()))) throw new Error('Missing Task 3 source checks.');
    if (key !== 'task3' || missingSource || blank) task.source_checks = null;
    else task.source_checks = Object.fromEntries(['document1','document2','comparison','reformulation'].map(k => [k, task.source_checks[k]]));
    // A bad correction must not discard independently supported feedback.
    const corrections=Array.isArray(task.mistakes)?task.mistakes:[];
    task.corrections_incomplete=!Array.isArray(task.mistakes);
    const verifiedCorrections: MistakeItem[]=[];
    const seenCorrections=new Set<string>();
    const spans: { start: number; end: number }[] = [];
    for (const m of (blank ? [] : corrections)) {
      if (!m || ['category','original_text','corrected_text','explanation'].some(k=>typeof m[k]!=='string' || !m[k].trim())) {task.omitted_corrections++;continue;}
      const excerpt=lookup(m.original_text);
      if (excerpt===null) {task.omitted_corrections++;continue;}
      const identity=JSON.stringify([excerpt,m.corrected_text]);
      if(seenCorrections.has(identity))continue;
      const span = findFreeSpan(answer, excerpt, spans);
      if (excerpt.trim().normalize('NFC') === m.corrected_text.trim().normalize('NFC') ||
          !span ||
          (requireDiagnostic && (!['error','improvement'].includes(m.kind) || !['minor','major'].includes(m.severity) ||
            typeof m.error_type !== 'string' || !m.error_type.trim()))) {
        task.omitted_corrections++;
        continue;
      }
      spans.push(span);
      seenCorrections.add(identity);
      verifiedCorrections.push({...m,original_text:excerpt});
    }
    task.mistakes=verifiedCorrections;
    if (requireDiagnostic) {
      task.priority_evidence = (Array.isArray(proposedPriorities) ? proposedPriorities : []).flatMap(item => {
        if (typeof item?.quote !== 'string' || typeof item?.error_type !== 'string' || !item.error_type.trim() ||
            typeof item?.drill !== 'string' || !item.drill.trim()) return [];
        const quote = lookup(item.quote);
        if (!quote) return [];
        const normType = normalizeErrorType(item.error_type);
        const match = verifiedCorrections.find(m => m.original_text === quote && normalizeErrorType(m.error_type ?? '') === normType)
          ?? verifiedCorrections.find(m => m.original_text === quote);
        if (!match) return [];
        return [{ quote, error_type: match.error_type || item.error_type, drill: item.drill }];
      });
      task.priorities = task.priority_evidence.map((item: { drill: string }) => item.drill);
    }
    if(task.omitted_corrections || task.corrections_incomplete) {
      task.corrections_incomplete=true;
      task.validation_warnings.push(raw.feedback_language==='en'
        ? `${task.omitted_corrections} unverified or incomplete correction(s) omitted. Only verified corrections were retained; this is not a complete error count.`
        : `${task.omitted_corrections} correction(s) non vérifiée(s) ou incomplète(s) omise(s). Seules les corrections vérifiées sont conservées ; ce total ne représente pas toutes vos erreurs.`);
    }
    // Deterministic word-limit & source-copying risks, never an invented official penalty.
    const words = countFrenchWords(result.answers[key] || '');
    if (words < req.minWords || words > req.maxWords) {
      const severe = words > 0 && words < Math.ceil(req.minWords * 0.5);
      task.risks.push(raw.feedback_language === 'en'
        ? `Word count ${words}; requested range ${req.minWords}–${req.maxWords}.${severe ? ' Severely under minimum length.' : ''} In the exam this puts the script at risk of A1 non atteint.`
        : `${words} mots ; plage demandée ${req.minWords}–${req.maxWords}.${severe ? ' Longueur très inférieure au minimum.' : ''} À l’examen, la copie risque la mention « A1 non atteint ».`);
    }
    if (key === 'task3' && !missingSource && !blank) {
      const overlap = sourceOverlapPercent(answer, [req.document1!, req.document2!]);
      if (overlap >= 30) {
        task.risks.push(raw.feedback_language === 'en'
          ? `High source overlap (${overlap}% copied from the documents). In TCF Canada, excessive copying risks « A1 non atteint »; paraphrase both views in your own words.`
          : `Forte reprise des documents (${overlap} % recopié). Au TCF Canada, un recopiage excessif expose à la mention « A1 non atteint » ; reformulez les deux points de vue.`);
      }
    }
  }

  raw.overall_indicative_score = null;

  const eligibility = mockProjectionEligibility(result, keys);
  if (!eligibility.eligible) {
    raw.mock_projection = null;
    raw.projection_withholding_reason = raw.feedback_language === 'en' ? eligibility.reason_en : eligibility.reason_fr;
  } else {
    const p = raw.mock_projection;
    if (!p || !Number.isInteger(p.lower) || !Number.isInteger(p.upper) ||
        p.lower < 3 || p.upper > 10 || p.lower >= p.upper || p.upper - p.lower > 2 ||
        typeof p.rationale !== 'string' || !p.rationale.trim()) {
      throw new Error('Invalid NCLC mock-exam projection: a justified range is required.');
    }
    raw.projection_withholding_reason = '';
  }
  return raw;
}

/** These checks establish enough input for an estimate, not official admissibility. */
export function mockProjectionEligibility(result: ExamResult, keys: TaskKey[]) {
  const allKeys: TaskKey[] = ['task1', 'task2', 'task3'];
  if (result.isPracticeMode || !allKeys.every(key => keys.includes(key))) return {
    eligible: false, reason_en: 'A complete three-task mock exam is required for an estimated NCLC range.',
    reason_fr: 'Un examen blanc complet de trois tâches est nécessaire pour estimer une plage NCLC.'
  };
  for (const key of allKeys) {
    const req = result.combination.tasks[key]; const words = countFrenchWords(result.answers[key] || '');
    if (!req.instruction?.trim() || words === 0) return {
      eligible: false, reason_en: 'All three tasks must have a prompt and a nonempty response.',
      reason_fr: 'Chaque tâche doit comporter une consigne et une réponse non vide.'
    };
  }
  const task3 = result.combination.tasks.task3;
  if (!task3.document1?.trim() || !task3.document2?.trim()) return {
    eligible: false, reason_en: 'Both Task 3 documents are required for a full-exam estimate.',
    reason_fr: 'Les deux documents de la tâche 3 sont nécessaires pour une estimation globale.'
  };
  return { eligible: true, reason_en: '', reason_fr: '' };
}
