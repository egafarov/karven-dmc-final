/**
 * F6.1 — PURE guard for the hidden QA harness (testable, no env access here;
 * pages pass server-side env values in). TWO independent blocks (F6.0 §2):
 *   1) HARD PRODUCTION BLOCK — if the Supabase URL/ref is the production
 *      project, the harness is dead even if accidentally deployed;
 *   2) EXPLICIT FLAG — server-side QA_HARNESS=on required (never NEXT_PUBLIC).
 * Auth/RLS stay the normal user-session behavior (no service role, no bypass).
 */

/** Production project ref — the harness must NEVER run against it. */
export const PRODUCTION_REF = "urlwatjtibfloefdbizd";

export interface HarnessEnv {
  /** Server-side NEXT_PUBLIC_SUPABASE_URL (target project URL). */
  supabaseUrl: string | undefined;
  /** Server-side QA_HARNESS flag value. */
  qaFlag: string | undefined;
}

export type HarnessDecision =
  | { allowed: true }
  | { allowed: false; reason: "production_ref" | "flag_missing" | "no_supabase_url" };

export function qaHarnessDecision(env: HarnessEnv): HarnessDecision {
  if (!env.supabaseUrl) return { allowed: false, reason: "no_supabase_url" };
  if (env.supabaseUrl.includes(PRODUCTION_REF)) return { allowed: false, reason: "production_ref" };
  if (env.qaFlag !== "on") return { allowed: false, reason: "flag_missing" };
  return { allowed: true };
}

export function qaHarnessAllowed(env: HarnessEnv): boolean {
  return qaHarnessDecision(env).allowed;
}
