import type { TaskKey } from '../types/exam.js';
import { LEVELS } from './pedagogicalAssessment.js';

const string = { type: 'STRING' };
const array = (items: object) => ({ type: 'ARRAY', items });
const strings = array(string);
const object = (properties: Record<string, object>) => ({
  type: 'OBJECT', properties, required: Object.keys(properties), propertyOrdering: Object.keys(properties),
});
const level = { ...string, enum: [...LEVELS] };
const diagnostic = (key: TaskKey) => object({
  task_fulfilment_audit: array(object({ requirement: string, met: { type: 'BOOLEAN' }, finding: string })),
  syntactic_and_lexical_inventory: object({ structures: strings, recurrent_errors: strings }),
  off_topic: { type: 'BOOLEAN' },
  domains: object({ linguistic: string, pragmatic: string, sociolinguistic: string }),
  limiting_evidence: strings,
  level_evidence: array(object({ quote: string, domain: { ...string, enum: ['linguistic','pragmatic','sociolinguistic'] }, explanation: string })),
  ...(key === 'task3' && { source_checks: { ...object({ document1: string, document2: string, comparison: string, reformulation: string }), nullable: true } }),
  strengths: strings, priorities: array(object({ quote: string, error_type: string, drill: string })), risks: strings, feedback: string,
  mistakes: array(object({ kind: { ...string, enum: ['error','improvement'] }, severity: { ...string, enum: ['minor','major'] }, error_type: string, category: string, original_text: string, corrected_text: string, explanation: string })),
  withholding_reason: string,
  best_estimate: { ...level, nullable: true },
  // Written after best_estimate so the example can target the next level up.
  model_answer: string,
  range: { ...object({ lower: level, upper: level }), nullable: true },
});

export function evaluationSchema(keys: TaskKey[], eligible: boolean) {
  return object({
    feedback_language: { ...string, enum: ['en','fr'] },
    tasks: object(Object.fromEntries(keys.map(key => [key, diagnostic(key)]))),
    ...(eligible && {
      mock_projection: object({ lower: { type: 'INTEGER' }, upper: { type: 'INTEGER' }, rationale: string }),
    }),
  });
}
