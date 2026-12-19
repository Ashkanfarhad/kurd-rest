/**
 * Standard Asia/Baghdad calendar date utilities for KURD RESET.
 * Ensures consistent daily streak and check-in boundaries across time zones.
 */

export function getBaghdadDateStr(d: Date = new Date()): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Baghdad',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).format(d);
  } catch {
    // Fallback if Intl fails
    return d.toISOString().split('T')[0];
  }
}

/**
 * Calculates consecutive daily streak based on Asia/Baghdad dates.
 * A streak increments when cleanDay is true on consecutive Baghdad calendar days.
 */
export function calculateConsecutiveStreak(checkins: { date: string; cleanDay?: boolean; controlScore?: number }[]): number {
  if (!checkins || checkins.length === 0) return 0;

  // Sort checkins descending (latest first)
  const sorted = [...checkins].sort((a, b) => b.date.localeCompare(a.date));
  const today = getBaghdadDateStr();
  
  // Yesterday in Baghdad
  const yDate = new Date();
  yDate.setDate(yDate.getDate() - 1);
  const yesterday = getBaghdadDateStr(yDate);

  let streak = 0;
  const latest = sorted[0];

  // If latest checkin is neither today nor yesterday, streak is broken
  if (latest.date !== today && latest.date !== yesterday) {
    return 0;
  }

  // Iterate backwards day-by-day
  let expectedDate = latest.date;

  for (const c of sorted) {
    if (c.date === expectedDate) {
      const isClean = c.cleanDay !== undefined ? c.cleanDay : (c.controlScore ?? 3) >= 3;
      if (isClean) {
        streak++;
        // Calculate the previous expected date
        const curD = new Date(expectedDate + 'T12:00:00Z');
        curD.setUTCDate(curD.getUTCDate() - 1);
        expectedDate = curD.toISOString().split('T')[0];
      } else {
        break; // Streak ends at the setback point
      }
    }
  }

  return streak;
}

/**
 * Returns inclusive remaining membership days from Baghdad today through validUntil (YYYY-MM-DD).
 * Returns 0 if expired, or null if validUntil is missing/invalid.
 */
export function getRemainingMembershipDays(validUntil?: string): number | null {
  if (!validUntil || !/^\d{4}-\d{2}-\d{2}$/.test(validUntil)) return null;
  const today = getBaghdadDateStr();
  const todayMs = Date.parse(`${today}T00:00:00Z`);
  const endMs = Date.parse(`${validUntil}T00:00:00Z`);
  if (Number.isNaN(todayMs) || Number.isNaN(endMs)) return null;
  if (endMs < todayMs) return 0;
  return Math.round((endMs - todayMs) / 86400000) + 1;
}

