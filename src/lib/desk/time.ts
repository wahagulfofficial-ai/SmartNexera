/** Opening hours and calendar days for the salon front desk. No server imports, so it can be tested directly. */
export type Hours = { weekday: number; closed: boolean; open: number; close: number };
export type BookingDay = { value: string; times: string[] };

export const SLOT_MINUTES = 30;
export const BOOKING_DAYS = 30;

const pad = (n: number) => String(n).padStart(2, "0");
export const minutesToTime = (m: number) => `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;

/** "09:30" -> 570. "24:00" is allowed as a closing time. */
export function timeToMinutes(v: string): number | null {
  const m = /^(\d{2}):(\d{2})$/.exec(v);
  if (!m) return null;
  const n = Number(m[1]) * 60 + Number(m[2]);
  return Number(m[2]) < 60 && n <= 1440 ? n : null;
}

/** The calendar day and minute of an instant in a time zone. */
export function localParts(at: Date, timeZone: string): { day: string; minutes: number } {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit",
    }).formatToParts(at).map((x) => [x.type, x.value]),
  );
  return { day: `${p.year}-${p.month}-${p.day}`, minutes: Number(p.hour) * 60 + Number(p.minute) };
}

export function addDays(day: string, n: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** 0 = Sunday, the same as Postgres "dow". */
export const weekdayOf = (day: string) => new Date(`${day}T00:00:00Z`).getUTCDay();

/** Days and start times a customer can ask for. Past times today are left out. */
export function bookingDays(hours: Hours[], timeZone: string, now = new Date()): BookingDay[] {
  const { day: today, minutes: nowMin } = localParts(now, timeZone);
  const out: BookingDay[] = [];
  for (let i = 0; i < BOOKING_DAYS; i++) {
    const value = addDays(today, i);
    const h = hours.find((x) => x.weekday === weekdayOf(value));
    if (!h || h.closed) continue;
    const times: string[] = [];
    for (let m = h.open; m < h.close; m += SLOT_MINUTES) if (i > 0 || m > nowMin) times.push(minutesToTime(m));
    if (times.length) out.push({ value, times });
  }
  return out;
}
