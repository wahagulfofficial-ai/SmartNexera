/**
 * Error recovery for background jobs (spec §17.16).
 * A serverless function can be stopped at its time limit (300 s) in the middle of
 * an audit; the row would then stay "running" for ever and block the next run.
 * Anything still running after this window was interrupted.
 */
export const INTERRUPTED_AFTER_MS = 10 * 60 * 1000;

export const INTERRUPTED_MESSAGE = "Interrupted (the run hit the server time limit or the server restarted). No partial results were saved as final; run it again.";

/** Start times older than this are treated as interrupted. */
export function interruptedCutoff(now: Date, windowMs = INTERRUPTED_AFTER_MS): string {
  return new Date(now.getTime() - windowMs).toISOString();
}

export function isInterrupted(status: string, startedAt: string, now: Date, windowMs = INTERRUPTED_AFTER_MS): boolean {
  return status === "running" && Date.parse(startedAt) < now.getTime() - windowMs;
}
