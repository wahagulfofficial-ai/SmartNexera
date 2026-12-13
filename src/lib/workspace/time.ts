/**
 * Converts a wall-clock "YYYY-MM-DDTHH:mm" (from <input type="datetime-local">)
 * in the given IANA time zone to a UTC Date. Returns null for invalid input.
 */
export function zonedLocalToUtc(local: string, timeZone: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(local);
  if (!m) return null;
  const asUtc = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
  if (Number.isNaN(asUtc)) return null;
  const offset = (t: number) => {
    try {
      const parts = Object.fromEntries(
        new Intl.DateTimeFormat("en-US", {
          timeZone,
          hourCycle: "h23",
          year: "numeric",
          month: "2-digit",
          day: "2-digit",
          hour: "2-digit",
          minute: "2-digit",
        })
          .formatToParts(new Date(t))
          .map((p) => [p.type, p.value]),
      );
      return Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute) - t;
    } catch {
      return 0;
    }
  };
  // Two passes handle DST boundaries.
  let utc = asUtc - offset(asUtc);
  utc = asUtc - offset(utc);
  return new Date(utc);
}

/** ISO timestamp offset from now by the given milliseconds (negative for the past). */
export function isoFromNow(ms: number): string {
  return new Date(Date.now() + ms).toISOString();
}
