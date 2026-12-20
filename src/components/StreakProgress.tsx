import React, { useMemo } from 'react';

interface StreakProgressProps {
  currentStreak: number;
  bestStreak?: number;
  goalDays?: number;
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
  goalDays = 30
}) => {
  const { progressPercent } = useMemo(
    () => computeStreakProgress(currentStreak, goalDays),
    [currentStreak, goalDays]
  );

  const radius = 84;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - (progressPercent / 100) * circumference;

  return (
    <div className="w-full flex flex-col items-center justify-center py-4 select-none text-center">
      <div className="relative w-[196px] h-[196px] flex items-center justify-center">
        <svg
          className="w-full h-full transform -rotate-90 overflow-visible"
          viewBox="0 0 188 188"
        >
          <circle
            cx="94"
            cy="94"
            r={radius}
            stroke="rgba(255, 255, 255, 0.06)"
            strokeWidth="8"
            fill="none"
          />

          <circle
            cx="94"
            cy="94"
            r={radius}
            stroke="#25B889"
            strokeWidth="8"
            strokeLinecap="round"
            fill="none"
            strokeDasharray={circumference}
            strokeDashoffset={strokeDashoffset}
            className="transition-all duration-700 ease-out"
          />
        </svg>

        <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none">
          <span className="font-num text-[58px] font-bold text-[#F2F4F7] tracking-tight leading-none">
            {currentStreak}
          </span>
          <span className="text-[13px] font-medium text-[#8B93A1] mt-2">
            ڕۆژی بەردەوامی
          </span>
        </div>
      </div>
    </div>
  );
};
