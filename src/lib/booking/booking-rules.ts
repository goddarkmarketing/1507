/** Booking / voucher rules for Krabi Links Taxi (Asia/Bangkok). */

export const BANGKOK_OFFSET = "+07:00";
/** Night window ends at this hour (exclusive). Kept for reference; surcharge is off. */
export const NIGHT_WINDOW_END_HOUR = 5;
export const ADVANCE_BOOKING_HOURS = 24;
/** Disabled — night / off-hour extras are handled privately, not in checkout. */
export const NIGHT_DRIVER_SURCHARGE_THB = 0;

export type PickupLegLike = { date: string; time: string };

/** Pickup datetime in Asia/Bangkok (no DST). */
export function legPickupInstant(date: string, time: string): Date | null {
  if (!date || !time) return null;
  const normalized = time.length === 5 ? `${time}:00` : time;
  const d = new Date(`${date}T${normalized}${BANGKOK_OFFSET}`);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function getBangkokHour(now: Date = new Date()): number {
  const hour = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Bangkok",
    hour: "numeric",
    hourCycle: "h23",
  }).formatToParts(now).find((p) => p.type === "hour")?.value;
  const n = Number(hour);
  return Number.isFinite(n) ? n % 24 : 0;
}

/** Current clock is between midnight and 08:00 Bangkok. */
export function isNightClockWindow(now: Date = new Date()): boolean {
  return getBangkokHour(now) < NIGHT_WINDOW_END_HOUR;
}

/** Pickup time-of-day is in the night window (00:00–07:59). */
export function isNightPickupTime(time: string): boolean {
  const hour = Number((time || "").split(":")[0]);
  return Number.isFinite(hour) && hour >= 0 && hour < NIGHT_WINDOW_END_HOUR;
}

/** Night surcharge disabled — always 0 (staff may adjust offline). */
export function getNightDriverSurcharge(_legs: PickupLegLike[]): number {
  return 0;
}

export function earliestPickupInstant(
  legs: PickupLegLike[]
): Date | null {
  let earliest: Date | null = null;
  for (const leg of legs) {
    const at = legPickupInstant(leg.date, leg.time);
    if (!at) continue;
    if (!earliest || at.getTime() < earliest.getTime()) earliest = at;
  }
  return earliest;
}

/** Pickup must be at least 24 hours from now. */
export function hasAdvanceBooking(
  legs: PickupLegLike[],
  now: Date = new Date()
): boolean {
  const earliest = earliestPickupInstant(legs);
  if (!earliest) return false;
  return (
    earliest.getTime() - now.getTime() >=
    ADVANCE_BOOKING_HOURS * 60 * 60 * 1000
  );
}

export function minPickupInstant(now: Date = new Date()): Date {
  return new Date(
    now.getTime() + ADVANCE_BOOKING_HOURS * 60 * 60 * 1000
  );
}

/** YYYY-MM-DD in Asia/Bangkok for <input type="date" min>. */
export function toBangkokDateInput(date: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Bangkok",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

/** HH:MM in Asia/Bangkok for <input type="time" min>. */
export function toBangkokTimeInput(date: Date): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Bangkok",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(date);
}

/** Pickup is missing, unparseable, or not after `now`. */
export function isPickupInPast(
  date: string,
  time: string,
  now: Date = new Date()
): boolean {
  const at = legPickupInstant(date, time);
  return !at || at.getTime() <= now.getTime();
}

/** Each leg is in the future and no leg starts before the previous one. */
export function hasValidPickupSequence(
  legs: PickupLegLike[],
  now: Date = new Date()
): boolean {
  let previous = now.getTime();
  for (const leg of legs) {
    const at = legPickupInstant(leg.date, leg.time);
    if (!at || at.getTime() <= now.getTime() || at.getTime() < previous) {
      return false;
    }
    previous = at.getTime();
  }
  return true;
}

export type VoucherHoldReason =
  | "pay-driver"
  | "night-hours"
  | "short-notice"
  | "awaiting-staff"
  | null;

/** The e-voucher is issued only after staff confirm the booking. */
export function getVoucherHoldReason(
  booking: {
    status: string;
    paymentPlan?: string | null;
    payment?: { method?: string } | null;
    legs: PickupLegLike[];
  },
  _now: Date = new Date()
): VoucherHoldReason {
  return booking.status === "confirmed" ? null : "awaiting-staff";
}
