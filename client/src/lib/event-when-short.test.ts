/**
 * The one-line "when" on a phone's compact event row (owner, 2026-11-22):
 * weekday, date and start time only. The end time, and the year when it is
 * this year, are a tap away on the event itself.
 */
import { describe, it, expect } from "vitest";
import { formatEventWhen, formatEventWhenShort } from "./event-when-short";

const at = (y: number, m: number, d: number, h = 0, min = 0) => Math.floor(new Date(y, m - 1, d, h, min).getTime() / 1000);
const now = new Date(2026, 10, 20);
const fmt = (ce: Record<string, unknown>) => formatEventWhenShort(ce as never, now, "en-US");

describe("formatEventWhenShort", () => {
  it("a timed event: weekday, date, start time; no end time, no year this year", () => {
    expect(fmt({ startTime: at(2026, 11, 22, 8), endTime: at(2026, 11, 22, 12) })).toBe("Sun, Nov 22 · 8:00 AM");
  });
  it("another year carries the year", () => {
    expect(fmt({ startTime: at(2027, 1, 3, 19, 30) })).toBe("Sun, Jan 3, 2027 · 7:30 PM");
  });
  it("an all-day event has no time", () => {
    expect(fmt({ startDate: "2026-11-22" })).toBe("Sun, Nov 22");
  });
  it("several days: first and last day", () => {
    expect(fmt({ startDate: "2026-11-22", endDate: "2026-11-24" })).toBe("Nov 22 – Nov 24");
  });
  it("no date at all says so", () => {
    expect(fmt({})).toBe("No date");
  });
});

describe("formatEventWhenShort: a timed event that runs across days", () => {
  it("shows its first and last day, like an all-day one that does", () => {
    expect(fmt({ startTime: at(2026, 12, 3, 0), endTime: at(2026, 12, 7, 2) })).toBe("Dec 3 – Dec 7");
  });
  it("one that ends after midnight the same night keeps its start time", () => {
    expect(fmt({ startTime: at(2026, 12, 3, 22), endTime: at(2026, 12, 4, 1) })).toBe("Thu, Dec 3 · 10:00 PM");
  });
});

const full = (ce: Record<string, unknown>) => formatEventWhen(ce as never, "en-US");
describe("formatEventWhen: the full form", () => {
  it("a timed event: date, start and end time", () => {
    expect(full({ startTime: at(2026, 12, 8, 8), endTime: at(2026, 12, 8, 9, 30) })).toBe("Dec 8, 2026 · 8:00 AM – 9:30 AM");
  });
  it("an event that runs across days says which day it ends (it used to read as two hours)", () => {
    expect(full({ startTime: at(2026, 12, 3, 0), endTime: at(2026, 12, 7, 2) })).toBe("Dec 3, 2026 · 12:00 AM – Dec 7 · 2:00 AM");
  });
  it("an end that crosses into another year carries the year", () => {
    expect(full({ startTime: at(2026, 12, 31, 22), endTime: at(2027, 1, 1, 2) })).toBe("Dec 31, 2026 · 10:00 PM – Jan 1, 2027 · 2:00 AM");
  });
  it("an end equal to the start is no range", () => {
    expect(full({ startTime: at(2026, 12, 5, 19), endTime: at(2026, 12, 5, 19) })).toBe("Dec 5, 2026 · 7:00 PM");
  });
  it("an end before the start is ignored", () => {
    expect(full({ startTime: at(2026, 12, 5, 19), endTime: at(2026, 12, 5, 18) })).toBe("Dec 5, 2026 · 7:00 PM");
  });
  it("all-day events: one day, or first and last", () => {
    expect(full({ startDate: "2026-11-22" })).toBe("Nov 22, 2026");
    expect(full({ startDate: "2026-11-22", endDate: "2026-11-24" })).toBe("Nov 22, 2026 – Nov 24");
  });
  it("no date at all says so", () => {
    expect(full({})).toBe("No date");
  });
});
