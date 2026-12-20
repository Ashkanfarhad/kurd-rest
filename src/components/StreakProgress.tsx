import React, { useMemo, useState, useEffect } from 'react';

interface StreakProgressProps {
  currentStreak: number;
  bestStreak?: number;
  goalDays?: number;
  startedAt?: string;
  userId?: string;
}

export function computeStreakProgress(streak: number, goalDays: number = 30) {
  const currentStreak = Math.max(0, streak);
  const targetGoal = Math.max(1, goalDays);
  const progressPercent = Math.min(100, Math.max(0, (currentStreak / targetGoal) * 100));

  return {
    currentStreak,
    targetGoal,
    progressPercent
  };
}

export function computeElapsedTimer(startMs: number, nowMs: number = Date.now()) {
  const totalSeconds = Math.max(0, Math.floor((nowMs - startMs) / 1000));
  const days = Math.floor(totalSeconds / 86400);
  const totalHours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const pad = (n: number) => String(n).padStart(2, '0');

  return {
    totalSeconds,
    days,
    totalHours,
    minutes,
    seconds,
    clockText: `${pad(totalHours)}:${pad(minutes)}:${pad(seconds)}`
  };
}

function resolveStartTimestampMs(userId?: string, serverIso?: string): number {
  const storageKey = userId ? `kurd_reset_timer_start_${userId}` : 'kurd_reset_timer_start_default';

  if (serverIso) {
    const parsed = Date.parse(serverIso);
    if (Number.isFinite(parsed) && parsed > 0) {
      try {
        localStorage.setItem(storageKey, String(parsed));
      } catch {
        // Ignore storage quota errors
      }
      return parsed;
    }
  }

  try {
    const saved = localStorage.getItem(storageKey);
    if (saved) {
      const parsedSaved = Number(saved);
      if (Number.isFinite(parsedSaved) && parsedSaved > 0) {
        return parsedSaved;
      }
    }
    const now = Date.now();
    localStorage.setItem(storageKey, String(now));
    return now;
  } catch {
    return Date.now();
  }
}

// Retained for backwards compatibility with tests
export function computeStreakMilestones(streak: number) {
  const milestoneValues = [7, 14, 30, 60, 90];
  const s = Math.max(0, streak);

  let prev = 0;
  let next = milestoneValues[0];

  for (let i = 0; i < milestoneValues.length; i++) {
    const m = milestoneValues[i];
    if (s < m) {
      next = m;
      prev = i > 0 ? milestoneValues[i - 1] : 0;
      break;
    } else {
      prev = m;
      next = i < milestoneValues.length - 1 ? milestoneValues[i + 1] : milestoneValues[milestoneValues.length - 1];
    }
  }

  const isAllCompleted = s >= 90;
  const bracketSpan = next - prev;
  const bracketProgressPercent = isAllCompleted
    ? 100
    : bracketSpan > 0
      ? Math.min(100, Math.max(0, Math.round(((s - prev) / bracketSpan) * 100)))
      : 0;

  const remainingDays = isAllCompleted ? 0 : Math.max(0, next - s);
  const overall90ProgressPercent = Math.min(100, Math.max(0, Math.round((s / 90) * 100)));

  const milestones = milestoneValues.map(m => ({
    days: m,
    labelKu: `${m}`,
    isAchieved: s >= m,
    isCurrentTarget: !isAllCompleted && m === next
  }));

  return {
    currentStreak: s,
    nextMilestone: next,
    prevMilestone: prev,
    remainingDays,
    bracketProgressPercent,
    overall90ProgressPercent,
    isAllCompleted,
    milestones
  };
}

export const StreakProgress: React.FC<StreakProgressProps> = ({
  currentStreak,
  goalDays = 30,
  startedAt,
  userId
}) => {
  const startMs = useMemo(
    () => resolveStartTimestampMs(userId, startedAt),
    [userId, startedAt]
  );

  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    const interval = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(interval);
  }, []);

  const elapsed = useMemo(
    () => computeElapsedTimer(startMs, nowMs),
    [startMs, nowMs]
  );

  const displayedDays = Math.max(currentStreak, elapsed.days);

  // Smooth continuous ring progress including partial day fraction
  const continuousDays = Math.max(currentStreak, elapsed.totalSeconds / 86400);
  const { progressPercent } = useMemo(
    () => computeStreakProgress(continuousDays, goalDays),
    [continuousDays, goalDays]
  );

  const radius = 84;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - (progressPercent / 100) * circumference;

  return (
    <div className="w-full flex flex-col items-center justify-center py-4 select-none text-center">
      <div className="relative w-[216px] h-[216px] flex items-center justify-center">
        <svg
          className="w-full h-full transform -rotate-90 overflow-visible"
          viewBox="0 0 188 188"
        >
          <circle
            cx="94"
            cy="94"
            r={radius}
            stroke="rgba(255, 255, 255, 0.06)"
            strokeWidth="7.5"
            fill="none"
          />

          <circle
            cx="94"
            cy="94"
            r={radius}
            stroke="#25B889"
            strokeWidth="7.5"
            strokeLinecap="round"
            fill="none"
            strokeDasharray={circumference}
            strokeDashoffset={strokeDashoffset}
            className="transition-all duration-700 ease-out"
          />
        </svg>

        <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none px-4">
          <span className="font-num text-[58px] font-bold text-[#F2F4F7] tracking-tight leading-none">
            {displayedDays}
          </span>
          <span className="text-[13px] font-medium text-[#8B93A1] mt-2">
            ڕۆژی بەردەوامی
          </span>
          <span
            dir="ltr"
            className="font-num text-[14px] font-semibold text-[#25B889] tracking-wider mt-1.5"
          >
            {elapsed.clockText}
          </span>
        </div>
      </div>
    </div>
  );
};
