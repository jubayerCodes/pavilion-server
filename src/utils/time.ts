/**
 * Shared Asia/Dhaka (+06:00, no DST) date and slot-time utilities.
 * Reused across Turfs slot availability (M3) and transactional Bookings (M4).
 */

export const DHAKA_OFFSET_HOURS = 6;
export const LEAD_TIME_MINUTES = 30;
export const HOLD_DURATION_MINUTES = 10;

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

/** Converts an Asia/Dhaka date string ("YYYY-MM-DD") + hour (0..24) into a UTC Date (TIMESTAMPTZ). */
export const dhakaHourToDate = (dateStr: string, hour: number): Date => {
  const base = new Date(`${dateStr}T00:00:00+06:00`);
  return new Date(base.getTime() + hour * HOUR_MS);
};

/** Returns the inclusive start and exclusive end UTC timestamps for a full Asia/Dhaka calendar day. */
export const dhakaDayBounds = (dateStr: string): { start: Date; end: Date } => {
  const start = new Date(`${dateStr}T00:00:00+06:00`);
  return { start, end: new Date(start.getTime() + DAY_MS) };
};

/** Returns today's date string ("YYYY-MM-DD") in Asia/Dhaka timezone. */
export const todayInDhaka = (): string => {
  const shifted = new Date(Date.now() + DHAKA_OFFSET_HOURS * HOUR_MS);
  return shifted.toISOString().slice(0, 10);
};

/** Formats any Date as an Asia/Dhaka calendar key ("YYYY-MM-DD"). */
export const toDhakaDateKey = (date: Date): string => {
  const shifted = new Date(date.getTime() + DHAKA_OFFSET_HOURS * HOUR_MS);
  return shifted.toISOString().slice(0, 10);
};

/** Returns the UTC start timestamp of the current Asia/Dhaka calendar month. */
export const startOfDhakaMonth = (): Date => {
  const [year, month] = todayInDhaka().split("-");
  return new Date(`${year}-${month}-01T00:00:00+06:00`);
};

const SHORT_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Builds the last `days` Asia/Dhaka calendar days (oldest → today) with ISO keys and short labels ("Dec 23"). */
export const lastNDhakaDays = (days: number): { key: string; label: string; startUtc: Date }[] => {
  const todayStr = todayInDhaka();
  const todayStart = new Date(`${todayStr}T00:00:00+06:00`);
  const result: { key: string; label: string; startUtc: Date }[] = [];

  for (let i = days - 1; i >= 0; i--) {
    const startUtc = new Date(todayStart.getTime() - i * DAY_MS);
    const key = toDhakaDateKey(startUtc);
    const [, m, d] = key.split("-");
    const label = `${SHORT_MONTHS[Number(m) - 1]} ${Number(d)}`;
    result.push({ key, label, startUtc });
  }
  return result;
};
