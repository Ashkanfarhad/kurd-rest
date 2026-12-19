import React, { useMemo } from 'react';
import { Flame } from 'lucide-react';

interface StreakProgressProps {
  currentStreak: number;
  bestStreak?: number;
  goalDays?: number;
  isDemoMode?: boolean;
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

  // SVG Geometry for pure 188px circular progress ring
  // Center: (94, 94), Radius: 83, Diameter = 166px + stroke 8px = 174px (within 180-195px outer container)
  const radius = 83;
  const circumference = 2 * Math.PI * radius; // ≈ 521.504
  const strokeDashoffset = circumference - (progressPercent / 100) * circumference;

  return (
    <div className="w-full flex items-center justify-center py-2 select-none text-center">
      <div className="relative w-[184px] h-[184px] flex items-center justify-center">
        <svg
          className="w-full h-full transform -rotate-90 select-none overflow-visible"
          viewBox="0 0 188 188"
        >
          <defs>
            <linearGradient id="sageJadeRingGradient" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#25B889" />
              <stop offset="100%" stopColor="#1B946D" />
            </linearGradient>
          </defs>

          {/* Matte Charcoal Disc and Track */}
          <circle
            cx="94"
            cy="94"
            r={radius}
            stroke="#1F2530"
            strokeWidth="7"
            fill="#151921"
          />

          {/* Clean Sage-Jade Progress Arc */}
          <circle
            cx="94"
            cy="94"
            r={radius}
            stroke="url(#sageJadeRingGradient)"
            strokeWidth="7"
            strokeLinecap="round"
            fill="none"
            strokeDasharray={circumference}
            strokeDashoffset={strokeDashoffset}
            className="transition-all duration-700 ease-out"
          />
        </svg>

        <div className="absolute inset-0 flex flex-col items-center justify-center text-center select-none pointer-events-none px-2">
          <Flame className="w-4 h-4 text-[#25B889] stroke-[2] mb-1" />

          <span className="font-num text-[50px] font-bold text-[#F2F4F7] tracking-tight leading-none">
            {currentStreak}
          </span>

          <span className="text-[11px] font-medium text-[#8B93A1] mt-2">
            ڕۆژی بەردەوامی
          </span>
        </div>
      </div>
    </div>
  );
};
