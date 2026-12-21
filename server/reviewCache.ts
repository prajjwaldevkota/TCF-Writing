import { randomUUID } from "node:crypto";
import { cachedJob, cacheFingerprint, database, gradingOutput, hash, type EvaluationJob } from "./evaluationJobs.js";
import type { prepareReview } from "./reviewSubmission.js";

type Review = NonNullable<ReturnType<typeof prepareReview>>;
type Verification = { key: string; verdict: unknown };

export function verificationKey(model: string, request: Record<string, unknown>, version: string) {
  // JSONB can reorder object keys in queued prompt snapshots. Compare the actual
  // verification data, keeping every character in the original answers intact.
  const contents = request.contents as { parts: { text: string }[] }[];
  return cacheFingerprint(model, { ...request, contents: JSON.parse(contents[0].parts[0].text) }, version);
}

export async function readDirectCache(owner: string, review: Review) {
  try {
    return await cachedJob("user:" + owner, cacheFingerprint(review.model, review.request, review.rubricVersion));
  } catch {
    // Direct grading remains available without the optional Supabase job store.
    return undefined;
  }
}

export async function saveReviewCache(
  owner: string, review: Review, existing: EvaluationJob | undefined, payload: unknown,
  model: string, keySource: string, verification?: Verification,
) {
  const response = { ...gradingOutput(payload), verification };
  try {
    if (existing) {
      // Upgrade a first-pass hit in place. Never renew the original expiry.
      if (!verification || !(existing.response as { serverReview?: boolean } | null)?.serverReview) return;
      await database("evaluation_jobs?id=eq." + existing.id + "&status=eq.completed&user_id=eq." + encodeURIComponent(owner), {
        method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ response }),
      });
      return;
    }
    // No browser capability or queue delivery is needed for a direct cache row.
    await database("evaluation_jobs", {
      method: "POST", headers: { Prefer: "return=minimal" },
      body: JSON.stringify({
        id: randomUUID(), user_id: owner, token_hash: hash(randomUUID()),
        input_hash: hash(JSON.stringify(review.submission)), input: { model: review.model },
        status: "completed", response, model, key_source: keySource,
        cache_scope: "user:" + owner,
        cache_key: cacheFingerprint(review.model, review.request, review.rubricVersion),
        cache_expires_at: new Date(Date.now() + 7 * 86400_000).toISOString(),
      }),
    });
  } catch {
    // A cache write failure must never discard a completed assessment.
  }
}
