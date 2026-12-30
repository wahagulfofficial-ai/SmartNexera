import { describe, expect, it } from "vitest";
import { bookingDays, minutesToTime, timeToMinutes, weekdayOf } from "@/lib/desk/time";
import { replyText, waUrl } from "@/lib/desk/messages";
import { getDeskDictionary } from "@/lib/desk/i18n";

const week = [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, closed: weekday === 5, open: 540, close: 600 }));

describe("booking days", () => {
  // Thursday 31 December 2026, 09:10 in Qatar
  const now = new Date("2026-12-31T06:10:00Z");
  it("leaves out closed days and times that have passed", () => {
    const days = bookingDays(week, "Asia/Qatar", now);
    expect(days[0]).toEqual({ value: "2026-12-31", times: ["09:30"] });
    expect(days[1].value).toBe("2027-01-02"); // Friday is closed
    expect(days[1].times).toEqual(["09:00", "09:30"]);
    expect(days.some((d) => weekdayOf(d.value) === 5)).toBe(false);
  });
  it("uses the salon's day, not the server's", () => {
    // 22:30 UTC on 1 January is already 2 January in Qatar.
    expect(bookingDays(week, "Asia/Qatar", new Date("2027-01-01T22:30:00Z"))[0].value).toBe("2027-01-02");
  });
  it("gives nothing without opening hours", () => expect(bookingDays([], "Asia/Qatar", now)).toEqual([]));
});

it("reads and writes clock times", () => {
  expect(timeToMinutes("09:30")).toBe(570);
  expect(timeToMinutes("25:00")).toBeNull();
  expect(timeToMinutes("09:75")).toBeNull();
  expect(minutesToTime(570)).toBe("09:30");
});

describe("WhatsApp replies", () => {
  const r = { name: "Sara", salon: "Rose", service: "Haircut", when: "Monday at 10:00", suggested: "Monday at 12:00" };
  it("matches the status", () => {
    expect(replyText({ ...r, status: "confirmed" }, "en")).toContain("confirmed: Haircut, Monday at 10:00");
    expect(replyText({ ...r, status: "suggested" }, "en")).toContain("Would Monday at 12:00 suit you?");
    expect(replyText({ ...r, status: "declined" }, "en")).toContain("Sorry");
    expect(replyText({ ...r, status: "confirmed" }, "ar")).toContain("تم تأكيد موعدك");
  });
  it("keeps names with & and # inside the message", () => {
    expect(waUrl("97450000001", "A & B #1")).toBe("https://wa.me/97450000001?text=A%20%26%20B%20%231");
  });
});

it("Arabic has every English string", () => {
  const keys = (o: object, p = ""): string[] => Object.entries(o).flatMap(([k, v]) => (v && typeof v === "object" ? keys(v, `${p}${k}.`) : [`${p}${k}`])).sort();
  expect(keys(getDeskDictionary("ar"))).toEqual(keys(getDeskDictionary("en")));
});
