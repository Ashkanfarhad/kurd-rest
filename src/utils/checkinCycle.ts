import { DailyCheckIn } from '../types/index.ts';
import { getBaghdadDateStr } from './date.ts';

export const DAY_MS = 86_400_000;
export const MODERATE_AUTO_NOTE_KU = 'تۆمارکردنی ئۆتۆماتیکی (مامناوەند)';
const MAX_AUTO_FILL_DAYS = 90;

const CHECKIN_CACHE_PREFIX = 'kurd_reset_checkins_cache_';
const CHECKIN_PENDING_PREFIX = 'kurd_reset_checkins_pending_';

export function addDaysToDateStr(dateStr: string, deltaDays: number): string {
  const d = new Date(`${dateStr}T12:00:00Z`);
  if (Number.isNaN(d.getTime())) return getBaghdadDateStr();
  d.setUTCDate(d.getUTCDate() + deltaDays);
  return d.toISOString().split('T')[0];
}

export function buildAutoModeratePayload(dateStr: string): Partial<DailyCheckIn> {
  return {
    date: dateStr,
    mood: 'neutral',
    moodScore: 3,
    energyScore: 3,
    focusScore: 3,
    sleepScore: 3,
    controlScore: 3,
    cleanDay: true,
    urgeIntensity: 0,
    completedHabits: [],
    reflection: MODERATE_AUTO_NOTE_KU,
    notes: MODERATE_AUTO_NOTE_KU
  };
}

export function isAutoModerateCheckin(c?: Partial<DailyCheckIn> | null): boolean {
  if (!c) return false;
  return (
    c.notes === MODERATE_AUTO_NOTE_KU ||
    c.reflection === MODERATE_AUTO_NOTE_KU
  );
}

/**
 * Returns every YYYY-MM-DD date strictly before `todayStr` (and >= earliest anchor date)
 * that does not yet have a check-in. Capped at `maxDays` to avoid runaway writes.
 */
export function getMissingPastDates(
  existingCheckins: Pick<DailyCheckIn, 'date'>[],
  startIso?: string,
  todayStr: string = getBaghdadDateStr(),
  maxDays: number = MAX_AUTO_FILL_DAYS
): string[] {
  const existingSet = new Set(existingCheckins.map(c => c.date));

  let anchorDate: string | null = null;

  if (existingCheckins.length > 0) {
    const earliest = existingCheckins
      .map(c => c.date)
      .filter(d => /^\d{4}-\d{2}-\d{2}$/.test(d))
      .sort()[0];
    if (earliest) anchorDate = earliest;
  }

  if (startIso) {
    const parsed = Date.parse(startIso);
    if (Number.isFinite(parsed) && parsed > 0) {
      const startBaghdad = getBaghdadDateStr(new Date(parsed));
      if (!anchorDate || startBaghdad < anchorDate) {
        anchorDate = startBaghdad;
      }
    }
  }

  if (!anchorDate || anchorDate >= todayStr) {
    return [];
  }

  // Clamp anchor so we never backfill more than maxDays
  const earliestAllowed = addDaysToDateStr(todayStr, -maxDays);
  let cursor = anchorDate < earliestAllowed ? earliestAllowed : anchorDate;

  const missing: string[] = [];
  while (cursor < todayStr) {
    if (!existingSet.has(cursor)) {
      missing.push(cursor);
    }
    cursor = addDaysToDateStr(cursor, 1);
  }

  return missing;
}

/**
 * Checks whether the user can submit a new check-in right now.
 * Unlocked when:
 * - No check-in exists for the current Baghdad day, OR
 * - The latest check-in is from a previous Baghdad date, OR
 * - At least 24 hours (DAY_MS) have elapsed since the check-in was saved.
 */
export function isCheckinUnlocked(
  latestCheckin: Pick<DailyCheckIn, 'date' | 'createdAt'> | null | undefined,
  nowMs: number = Date.now(),
  todayStr: string = getBaghdadDateStr(new Date(nowMs))
): boolean {
  if (!latestCheckin) return true;
  if (latestCheckin.date < todayStr) return true;

  const createdMs = Date.parse(latestCheckin.createdAt);
  if (Number.isFinite(createdMs) && nowMs - createdMs >= DAY_MS) {
    return true;
  }

  return false;
}

/**
 * Returns remaining ms until the next check-in opens (next Baghdad midnight OR +24h since last check-in,
 * whichever happens first).
 */
export function getNextCheckinCountdown(
  latestCheckin: Pick<DailyCheckIn, 'date' | 'createdAt'> | null | undefined,
  nowMs: number = Date.now()
): { remainingMs: number; clockText: string; isReady: boolean } {
  if (!latestCheckin) {
    return { remainingMs: 0, clockText: '00:00:00', isReady: true };
  }

  const todayStr = getBaghdadDateStr(new Date(nowMs));
  if (isCheckinUnlocked(latestCheckin, nowMs, todayStr)) {
    return { remainingMs: 0, clockText: '00:00:00', isReady: true };
  }

  // Next Baghdad midnight (Asia/Baghdad is UTC+3 with no DST)
  const tomorrowBaghdadStr = addDaysToDateStr(todayStr, 1);
  const nextMidnightMs = Date.parse(`${tomorrowBaghdadStr}T00:00:00+03:00`);

  const createdMs = Date.parse(latestCheckin.createdAt);
  const next24hMs = Number.isFinite(createdMs) ? createdMs + DAY_MS : nextMidnightMs;

  const targetMs = Math.min(
    Number.isFinite(nextMidnightMs) ? nextMidnightMs : next24hMs,
    next24hMs
  );

  const remainingMs = Math.max(0, targetMs - nowMs);
  if (remainingMs <= 0) {
    return { remainingMs: 0, clockText: '00:00:00', isReady: true };
  }

  const totalSec = Math.ceil(remainingMs / 1000);
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  const pad = (n: number) => String(n).padStart(2, '0');

  return {
    remainingMs,
    clockText: `${pad(hrs)}:${pad(mins)}:${pad(secs)}`,
    isReady: false
  };
}

export function mergeCheckins(remote: DailyCheckIn[], local: DailyCheckIn[]): DailyCheckIn[] {
  const byDate = new Map<string, DailyCheckIn>();

  for (const item of remote) {
    if (item?.date) byDate.set(item.date, item);
  }

  for (const item of local) {
    if (!item?.date) continue;
    const existing = byDate.get(item.date);
    if (!existing) {
      byDate.set(item.date, item);
    } else if (isAutoModerateCheckin(existing) && !isAutoModerateCheckin(item)) {
      // Preserve a manual entry over an auto-moderate placeholder
      byDate.set(item.date, item);
    }
  }

  return Array.from(byDate.values()).sort((a, b) => b.date.localeCompare(a.date));
}

export function readLocalCheckins(userId: string): DailyCheckIn[] {
  try {
    const raw = localStorage.getItem(CHECKIN_CACHE_PREFIX + userId);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function writeLocalCheckins(userId: string, checkins: DailyCheckIn[]): void {
  try {
    const sorted = [...checkins].sort((a, b) => b.date.localeCompare(a.date));
    localStorage.setItem(CHECKIN_CACHE_PREFIX + userId, JSON.stringify(sorted));
  } catch {
    // Ignore storage quota errors
  }
}

export function readPendingSyncDates(userId: string): string[] {
  try {
    const raw = localStorage.getItem(CHECKIN_PENDING_PREFIX + userId);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function markPendingSyncDate(userId: string, dateStr: string): void {
  try {
    const current = new Set(readPendingSyncDates(userId));
    current.add(dateStr);
    localStorage.setItem(CHECKIN_PENDING_PREFIX + userId, JSON.stringify(Array.from(current)));
  } catch {
    // Ignore
  }
}

export function clearPendingSyncDate(userId: string, dateStr: string): void {
  try {
    const filtered = readPendingSyncDates(userId).filter(d => d !== dateStr);
    localStorage.setItem(CHECKIN_PENDING_PREFIX + userId, JSON.stringify(filtered));
  } catch {
    // Ignore
  }
}
