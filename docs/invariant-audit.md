# Writing simulator regression audit

Run `npm test` for the regression suite and `node scripts/benchmark-excerpts.mjs` for the local comparison against 074f227. The benchmark times 20 queries per 151-word answer, including creation of one lookup per answer. Four queries in each mixed batch have altered spacing. It checks that both versions return identical results for the benchmark inputs. When an earlier typographic variant and a later literal match coexist, the new lookup prefers the literal match.

## Counterexamples found in the previous implementation

| Assumption | Witness | Expected behavior |
| --- | --- | --- |
| Recovering malformed JSON preserves text | `{"text":",}",}` | Only the outer trailing comma disappears |
| Clearing favorites cannot remove a new remote favorite | Base A, local key removed, remote A and B | Keep B |
| Saved elapsed time is a lower bound | 10 seconds saved, clock now 2 seconds before start | Keep 10 seconds |
| Zero is a valid start timestamp | Start at 0 ms, read at 1000 ms | Add one second |
| Combining cached grades leaves inputs untouched | Frozen primary record without a grade and identical graded secondary | Return a graded copy |
| Residual errors must be observable | Both edits accepted, only residual quote absent from revised text | Ignore that quote when deciding completeness |

## Proofs under stated assumptions

**Revision reconstruction.** Let P discard added spans, and Q discard removed spans, concatenating the rest. The tokenizer partitions each string because the alternatives cover words, whitespace and every remaining code point. After each alignment step P and Q equal the consumed prefixes. This holds initially for the common prefix. A removal extends P by the next old token only, an addition extends Q by the next new token only, and a shared token extends both equally. Each step decreases the total unconsumed token count. Copying remaining tails and the shared suffix establishes both equalities. The large-input fallback copies both middle sections separately, preserving the same equalities. Coalescing adjacent spans of one kind preserves both projections.

**Three-way list membership.** Assume valid lists of distinct string IDs. For one ID let B, L, R denote membership in base, local and remote. The merge starts at R, removes B ∧ ¬L, and adds L ∧ ¬B. Therefore M = (B ∧ L ∧ R) ∨ (¬B ∧ (L ∨ R)). With B true the operation is intersection, otherwise union. Both are idempotent when the same local edit is reapplied. Since each ID is independent, this proves membership and replay stability for arbitrary finite sets. This claim excludes ordering and conflicting object payloads.

**Elapsed time.** For finite, nonnegative saved seconds S and finite timestamps with representable differences, the running increment is max(0, floor((now − start)/1000)). The paused increment is zero. In either case the result is at least S. A clock rollback can still decrease the displayed value between two unsaved readings.

## Executable checks and limits

The commit IDs in tests/invariants.mjs link behaviors to relevant local history. Each bounded check enumerates its stated domain.

| History | Domain checked |
| --- | --- |
| 1abd342, 8e28531, d58939d | 7,381 strings in valid and malformed objects, 961 revision pairs, 512 snapshot triples |
| 6d4fad6, 3a934bd, c33df89 | 80 timer cases, 259 typography samples, every byte split of a multilingual request at three limits |
| 124da40, 2bc1678 | 216 optional-list combinations and 80 task, role and opt-in combinations |
| dc91bdd, 2732c80 | Public status fields across ten cases and cache behavior across 40 strings |
| 763eba4, 72b1a33, b685175 | Attempt bounds, model migration and credential deduplication for the enumerated configurations |
| 21d2563, 92997d0 | 24 queue response combinations and a deployment configuration assertion |
| f0f2b01, 56794d1 | 33 verifier scenarios including outages, invalid indices and unsupported residual errors |

These checks do not establish grading accuracy, provider latency, actual deployment packaging, arbitrary concurrency behavior or coverage of every historical defect. The proofs above are mathematical arguments reviewed against the code, without a proof assistant.
