/**
 * Timezone-safe helpers using native Intl APIs so all attendance & leave dates
 * align with the configured company timezone (default: Asia/Kolkata).
 */

export const DEFAULT_TIMEZONE = process.env.DEFAULT_TIMEZONE || "Asia/Kolkata";

export interface ZonedDateParts {
  year: number;
  month: number; // 1-12
  day: number; // 1-31
  hour: number; // 0-23
  minute: number; // 0-59
  second: number; // 0-59
  weekday: number; // 0 (Sun) - 6 (Sat)
  isoDate: string; // YYYY-MM-DD
}

const WEEKDAY_MAP: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

export function getZonedParts(
  date: Date,
  timeZone: string = DEFAULT_TIMEZONE
): ZonedDateParts {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    weekday: "short",
    hour12: false,
  });

  const parts = formatter.formatToParts(date);
  const lookup = Object.fromEntries(parts.map((p) => [p.type, p.value]));

  const year = Number(lookup.year);
  const month = Number(lookup.month);
  const day = Number(lookup.day);
  // Intl hour12:false can emit "24" for midnight in some locales
  const rawHour = Number(lookup.hour);
  const hour = rawHour === 24 ? 0 : rawHour;
  const minute = Number(lookup.minute);
  const second = Number(lookup.second);
  const weekday = WEEKDAY_MAP[lookup.weekday] ?? 0;

  const isoDate = `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;

  return { year, month, day, hour, minute, second, weekday, isoDate };
}

/**
 * Converts a YYYY-MM-DD calendar date string into a UTC midnight Date
 * suitable for PostgreSQL @db.Date columns.
 */
export function toDateOnly(isoDate: string): Date {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim());
  if (!match) {
    throw new Error(`Invalid ISO date string: ${isoDate}`);
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  return new Date(Date.UTC(year, month - 1, day, 0, 0, 0, 0));
}

export function formatDateOnly(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/**
 * Parses "HH:mm" into minutes since 00:00.
 */
export function parseTimeToMinutes(hhmm: string): number {
  const match = /^(\d{2}):(\d{2})$/.exec(hhmm.trim());
  if (!match) {
    throw new Error(`Invalid HH:mm time: ${hhmm}`);
  }
  const hours = Number(match[1]);
  const mins = Number(match[2]);
  if (hours > 23 || mins > 59) {
    throw new Error(`Out-of-range HH:mm time: ${hhmm}`);
  }
  return hours * 60 + mins;
}

export function enumerateDateStrings(startIso: string, endIso: string): string[] {
  const start = toDateOnly(startIso);
  const end = toDateOnly(endIso);
  if (end < start) {
    throw new Error("End date must be on or after start date");
  }
  const result: string[] = [];
  const cursor = new Date(start.getTime());
  while (cursor <= end) {
    result.push(formatDateOnly(cursor));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return result;
}

/**
 * Converts a local calendar date (YYYY-MM-DD) + HH:mm in the given IANA timezone
 * into a UTC Date instance.
 */
export function zonedDateTimeToUtc(
  isoDate: string,
  hhmm: string,
  timeZone: string = DEFAULT_TIMEZONE
): Date {
  const baseUtc = new Date(`${isoDate}T${hhmm}:00.000Z`);
  const zoned = getZonedParts(baseUtc, timeZone);
  const zonedAsUtc = Date.UTC(
    zoned.year,
    zoned.month - 1,
    zoned.day,
    zoned.hour,
    zoned.minute,
    zoned.second
  );
  const offsetMs = zonedAsUtc - baseUtc.getTime();
  return new Date(baseUtc.getTime() - offsetMs);
}
