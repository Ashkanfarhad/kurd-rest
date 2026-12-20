import React, { useState, useEffect, useMemo } from 'react';
import { useAuth } from '../context/AuthContext.tsx';
import {
  TrendingUp,
  TrendingDown,
  Minus,
  Calendar
} from 'lucide-react';
import { DailyCheckIn, ProgressMetricType } from '../types/index.ts';
import { api } from '../services/api.ts';
import { dbService } from '../services/supabaseService.ts';
import { isSupabaseConfigured } from '../lib/supabase.ts';
import { triggerHaptic } from '../utils/telegram.ts';
import { TabType } from '../components/BottomNav.tsx';

interface ProgressTabProps {
  onNavigateTab?: (tab: TabType) => void;
  onOpenCheckin?: () => void;
}

export const ProgressTab: React.FC<ProgressTabProps> = ({ onNavigateTab }) => {
  const { user } = useAuth();
  const [selectedMetric, setSelectedMetric] = useState<ProgressMetricType>('mood');
  const [timeframe, setTimeframe] = useState<'7d' | '30d' | '90d'>('7d');
  const [checkins, setCheckins] = useState<DailyCheckIn[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [activePointIndex, setActivePointIndex] = useState<number | null>(null);

  useEffect(() => {
    let isMounted = true;

    const loadCheckins = async () => {
      setIsLoading(true);
      try {
        let list: DailyCheckIn[] = [];
        if (isSupabaseConfigured() && user?.id) {
          list = await dbService.fetchCheckins(user.id);
        } else if (user?.id) {
          try {
            const res = await api.getCheckins();
            list = res.checkins || [];
          } catch {
            list = await dbService.fetchCheckins(user.id);
          }
        }

        if (!isMounted) return;

        if (user?.id) {
          const fillRes = await dbService.autoFillMissedCheckins(
            user.id,
            list,
            user,
            user.timerStartedAt || user.joinedDate
          );
          if (!isMounted) return;
          list = fillRes.updatedCheckins;
        }

        setCheckins(list);
        if (list.length > 0) {
          setActivePointIndex(list.length - 1);
        }
      } catch (err) {
        console.warn('Could not load checkins for progress tab:', err);
      } finally {
        if (isMounted) setIsLoading(false);
      }
    };

    loadCheckins();

    return () => {
      isMounted = false;
    };
  }, [user?.id]);

  const metricOptions: { id: ProgressMetricType; labelKu: string }[] = [
    { id: 'mood', labelKu: 'مۆد' },
    { id: 'energy', labelKu: 'وزە' },
    { id: 'focus', labelKu: 'سەرنج' },
    { id: 'sleep', labelKu: 'خەو' },
    { id: 'control', labelKu: 'کۆنترۆڵ' }
  ];

  const currentMetricConfig = metricOptions.find(m => m.id === selectedMetric) || metricOptions[0];

  const getScore = (c: DailyCheckIn, metric: ProgressMetricType): number => {
    switch (metric) {
      case 'mood': return c.moodScore || (c.mood === 'great' ? 5 : c.mood === 'good' ? 4 : c.mood === 'neutral' ? 3 : 2);
      case 'energy': return c.energyScore || 3;
      case 'focus': return c.focusScore || 3;
      case 'sleep': return c.sleepScore || 3;
      case 'control': return c.controlScore || (c.cleanDay ? 5 : 2);
      default: return 3;
    }
  };

  const daysLimit = timeframe === '7d' ? 7 : timeframe === '30d' ? 30 : 90;
  const nowMs = Date.now();
  const currentCutoff = new Date(nowMs - daysLimit * 86400000).toISOString().split('T')[0];
  const prevCutoff = new Date(nowMs - daysLimit * 2 * 86400000).toISOString().split('T')[0];

  const filteredCurrentCheckins = useMemo(() => {
    return [...checkins]
      .filter(c => c.date >= currentCutoff)
      .sort((a, b) => a.date.localeCompare(b.date));
  }, [checkins, currentCutoff]);

  const filteredPrevCheckins = useMemo(() => {
    return [...checkins]
      .filter(c => c.date >= prevCutoff && c.date < currentCutoff)
      .sort((a, b) => a.date.localeCompare(b.date));
  }, [checkins, prevCutoff, currentCutoff]);

  const currentAvg = useMemo(() => {
    if (filteredCurrentCheckins.length === 0) return null;
    const sum = filteredCurrentCheckins.reduce((acc, c) => acc + getScore(c, selectedMetric), 0);
    return sum / filteredCurrentCheckins.length;
  }, [filteredCurrentCheckins, selectedMetric]);

  const prevAvg = useMemo(() => {
    if (filteredPrevCheckins.length === 0) return null;
    const sum = filteredPrevCheckins.reduce((acc, c) => acc + getScore(c, selectedMetric), 0);
    return sum / filteredPrevCheckins.length;
  }, [filteredPrevCheckins, selectedMetric]);

  const trendInfo = useMemo(() => {
    if (currentAvg === null) return null;
    if (prevAvg === null) {
      if (filteredCurrentCheckins.length >= 2) {
        const first = getScore(filteredCurrentCheckins[0], selectedMetric);
        const last = getScore(filteredCurrentCheckins[filteredCurrentCheckins.length - 1], selectedMetric);
        const diff = last - first;
        if (diff >= 0.2) return { label: 'باشتر بووە', type: 'up' };
        if (diff <= -0.2) return { label: 'کەمتر بووە', type: 'down' };
        return { label: 'جێگیرە', type: 'neutral' };
      }
      return null;
    }

    const diff = currentAvg - prevAvg;
    if (diff >= 0.2) return { label: 'باشتر بووە', type: 'up' };
    if (diff <= -0.2) return { label: 'کەمتر بووە', type: 'down' };
    return { label: 'جێگیرە', type: 'neutral' };
  }, [currentAvg, prevAvg, filteredCurrentCheckins, selectedMetric]);

  const chartPoints = useMemo(() => {
    const data = filteredCurrentCheckins;
    if (data.length === 0) return [];

    const left = 24;
    const right = 356;
    const top = 20;
    const bottom = 165;
    const width = right - left;
    const height = bottom - top;

    return data.map((item, idx) => {
      const score = Math.max(1, Math.min(5, getScore(item, selectedMetric)));
      const x = data.length === 1 ? left + width / 2 : left + (idx / (data.length - 1)) * width;
      const y = bottom - ((score - 1) / 4) * height;

      const d = new Date(item.date);
      const dateLabel = `${d.getMonth() + 1}/${d.getDate()}`;

      return {
        x,
        y,
        score,
        date: item.date,
        dateLabel,
        notes: item.notes || item.reflection || ''
      };
    });
  }, [filteredCurrentCheckins, selectedMetric]);

  const { pathD, areaD } = useMemo(() => {
    if (chartPoints.length === 0) return { pathD: '', areaD: '' };
    if (chartPoints.length === 1) {
      const p = chartPoints[0];
      return {
        pathD: `M ${p.x - 14} ${p.y} L ${p.x + 14} ${p.y}`,
        areaD: `M ${p.x - 14} 165 L ${p.x - 14} ${p.y} L ${p.x + 14} ${p.y} L ${p.x + 14} 165 Z`
      };
    }

    let d = `M ${chartPoints[0].x} ${chartPoints[0].y}`;
    for (let i = 0; i < chartPoints.length - 1; i++) {
      const p0 = chartPoints[i];
      const p1 = chartPoints[i + 1];
      const cx = p0.x + (p1.x - p0.x) / 2;
      d += ` C ${cx} ${p0.y}, ${cx} ${p1.y}, ${p1.x} ${p1.y}`;
    }

    const firstX = chartPoints[0].x;
    const lastX = chartPoints[chartPoints.length - 1].x;
    return { pathD: d, areaD: `${d} L ${lastX} 165 L ${firstX} 165 Z` };
  }, [chartPoints]);

  const activePoint = (activePointIndex !== null && chartPoints[activePointIndex])
    ? chartPoints[activePointIndex]
    : chartPoints[chartPoints.length - 1] || null;

  return (
    <div className="space-y-5 text-right pb-4">

      <div className="pt-2 px-1 flex items-center justify-between gap-2">
        <h1 className="text-[22px] font-bold text-[#F2F4F7]">پێشکەوتن</h1>

        <div className="flex items-center gap-1 bg-[#131720] p-1 rounded-xl">
          {(['7d', '30d', '90d'] as const).map((tf) => (
            <button
              key={tf}
              type="button"
              onClick={() => {
                triggerHaptic('selection');
                setTimeframe(tf);
              }}
              className={`px-2.5 h-8 font-num text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                timeframe === tf
                  ? 'bg-[#25B889] text-[#06130E]'
                  : 'text-[#8B93A1] hover:text-[#F2F4F7]'
              }`}
            >
              {tf === '7d' ? '٧ ڕۆژ' : tf === '30d' ? '٣٠ ڕۆژ' : '٩٠ ڕۆژ'}
            </button>
          ))}
        </div>
      </div>

      {/* Simple single-line metric tabs */}
      <div className="grid grid-cols-5 gap-1 border-b border-white/[0.06]">
        {metricOptions.map((opt) => {
          const isSelected = selectedMetric === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => {
                triggerHaptic('selection');
                setSelectedMetric(opt.id);
                if (chartPoints.length > 0) {
                  setActivePointIndex(chartPoints.length - 1);
                }
              }}
              className={`pb-3 pt-1 text-[13px] transition-colors cursor-pointer relative whitespace-nowrap ${
                isSelected ? 'text-[#25B889] font-bold' : 'text-[#8B93A1] font-medium hover:text-[#F2F4F7]'
              }`}
            >
              {opt.labelKu}
              {isSelected && (
                <span className="absolute bottom-0 right-2 left-2 h-[2px] rounded-full bg-[#25B889]" />
              )}
            </button>
          );
        })}
      </div>

      {/* Chart Card */}
      <div className="bg-[#131720] rounded-2xl p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <span className="text-xs text-[#8B93A1] block">تێکڕای {currentMetricConfig.labelKu}</span>
            <span className="font-num text-3xl font-bold text-[#F2F4F7] leading-tight">
              {currentAvg !== null ? currentAvg.toFixed(1) : '—'}
              <span className="text-sm font-normal text-[#8B93A1] mr-1">/ ٥</span>
            </span>
          </div>

          {trendInfo && (
            <div className="flex items-center gap-1.5 text-xs font-semibold">
              {trendInfo.type === 'up' && <TrendingUp className="w-4 h-4 text-[#25B889]" />}
              {trendInfo.type === 'down' && <TrendingDown className="w-4 h-4 text-amber-400" />}
              {trendInfo.type === 'neutral' && <Minus className="w-4 h-4 text-[#8B93A1]" />}
              <span className={
                trendInfo.type === 'up' ? 'text-[#25B889]' : trendInfo.type === 'down' ? 'text-amber-400' : 'text-[#8B93A1]'
              }>
                {trendInfo.label}
              </span>
            </div>
          )}
        </div>

        {isLoading ? (
          <div className="py-12 text-center text-sm text-[#8B93A1]">بارکردن...</div>
        ) : chartPoints.length > 0 ? (
          <div className="space-y-3">
            <svg className="w-full h-auto max-h-[200px] overflow-visible select-none" viewBox="0 0 380 200">
              <defs>
                <linearGradient id="cleanJadeArea" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#25B889" stopOpacity="0.18" />
                  <stop offset="100%" stopColor="#25B889" stopOpacity="0" />
                </linearGradient>
              </defs>

              {[
                { val: 5, y: 20 },
                { val: 4, y: 56.25 },
                { val: 3, y: 92.5 },
                { val: 2, y: 128.75 },
                { val: 1, y: 165 }
              ].map((grid) => (
                <g key={grid.val}>
                  <line
                    x1="24"
                    y1={grid.y}
                    x2="356"
                    y2={grid.y}
                    stroke="rgba(255,255,255,0.06)"
                    strokeWidth="1"
                  />
                  <text
                    x="11"
                    y={grid.y + 4}
                    fill="#7B8494"
                    fontSize="11"
                    fontFamily="Vazirmatn, Noto Sans Arabic, sans-serif"
                    fontWeight="500"
                    textAnchor="middle"
                  >
                    {grid.val}
                  </text>
                </g>
              ))}

              {areaD && <path d={areaD} fill="url(#cleanJadeArea)" />}
              {pathD && (
                <path
                  d={pathD}
                  fill="none"
                  stroke="#25B889"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              )}

              {chartPoints.map((pt, idx) => {
                const isActive = (activePointIndex === idx) || (activePointIndex === null && idx === chartPoints.length - 1);
                return (
                  <g
                    key={pt.date}
                    className="cursor-pointer"
                    onClick={() => {
                      triggerHaptic('selection');
                      setActivePointIndex(idx);
                    }}
                  >
                    <circle cx={pt.x} cy={pt.y} r="18" fill="transparent" />
                    <circle
                      cx={pt.x}
                      cy={pt.y}
                      r={isActive ? '5' : '3.5'}
                      fill={isActive ? '#25B889' : '#131720'}
                      stroke="#25B889"
                      strokeWidth="2"
                    />
                  </g>
                );
              })}

              {(chartPoints.length <= 7
                ? chartPoints
                : [chartPoints[0], chartPoints[Math.floor(chartPoints.length / 2)], chartPoints[chartPoints.length - 1]]
              ).map((pt, i) => (
                <text
                  key={`${pt.date}-${i}`}
                  x={pt.x}
                  y="186"
                  fill="#7B8494"
                  fontSize="11"
                  fontFamily="Vazirmatn, Noto Sans Arabic, sans-serif"
                  fontWeight="500"
                  textAnchor="middle"
                >
                  {pt.dateLabel}
                </text>
              ))}
            </svg>

            {activePoint && (
              <div className="pt-3 border-t border-white/[0.06] flex items-center justify-between gap-2 text-xs text-[#8B93A1]">
                <span className="font-num text-[#E5E7EB] font-medium">{activePoint.date}</span>
                <span>
                  نمرە: <strong className="font-num text-[#25B889]">{activePoint.score} / ٥</strong>
                </span>
              </div>
            )}

            {activePoint?.notes && (
              <p className="text-xs text-[#9CA3AF] leading-relaxed">
                «{activePoint.notes}»
              </p>
            )}
          </div>
        ) : (
          <div className="py-8 text-center space-y-4">
            <div className="w-11 h-11 rounded-2xl bg-[#0B0E13] text-[#25B889] mx-auto flex items-center justify-center">
              <Calendar className="w-5 h-5" />
            </div>
            <div className="space-y-1">
              <h3 className="text-sm font-bold text-[#F2F4F7]">هێشتا هیچ تۆمارێکت نییە</h3>
              <p className="text-[13px] text-[#8B93A1] max-w-[260px] mx-auto">
                لە بەشی سەرەتا پشکنینی ئەمڕۆت تۆمار بکە تا گۆڕانکارییەکانت لێرە ببینی.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                triggerHaptic('selection');
                if (onNavigateTab) onNavigateTab('home');
              }}
              className="h-11 px-6 rounded-xl bg-[#25B889] hover:bg-[#1FA479] text-[#06130E] font-bold text-sm transition-colors cursor-pointer"
            >
              تۆمارکردنی ئەمڕۆ
            </button>
          </div>
        )}
      </div>

      {/* Simple Comparison Row */}
      {currentAvg !== null && prevAvg !== null && (
        <div className="bg-[#131720] rounded-2xl px-5 py-4 flex items-center justify-between text-sm">
          <span className="text-[#8B93A1]">ماوەی پێشوو</span>
          <span className="font-num font-bold text-[#F2F4F7]">{prevAvg.toFixed(1)} / ٥</span>
        </div>
      )}

    </div>
  );
};
