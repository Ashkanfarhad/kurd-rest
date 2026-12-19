import React, { useState, useEffect, useMemo } from 'react';
import { useAuth } from '../context/AuthContext.tsx';
import { 
  Smile, 
  Zap, 
  Target, 
  Moon, 
  ShieldCheck, 
  TrendingUp, 
  TrendingDown, 
  Minus, 
  Calendar,
  MessageSquare
} from 'lucide-react';
import { DailyCheckIn, ProgressMetricType } from '../types/index.ts';
import { api, setStoredToken } from '../services/api.ts';
import { triggerHaptic } from '../utils/telegram.ts';
import { TabType } from '../components/BottomNav.tsx';
import { getBaghdadDateStr } from '../utils/date.ts';

interface ProgressTabProps {
  onNavigateTab?: (tab: TabType) => void;
  onOpenCheckin?: () => void;
}

export const ProgressTab: React.FC<ProgressTabProps> = ({ onNavigateTab }) => {
  const { user, isDemoMode } = useAuth();
  const [selectedMetric, setSelectedMetric] = useState<ProgressMetricType>('mood');
  const [timeframe, setTimeframe] = useState<'7d' | '30d' | '90d'>('7d');
  const [checkins, setCheckins] = useState<DailyCheckIn[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [activePointIndex, setActivePointIndex] = useState<number | null>(null);

  // Load checkins
  useEffect(() => {
    let isMounted = true;

    const loadCheckins = async () => {
      setIsLoading(true);
      try {
        let list: DailyCheckIn[] = [];
        try {
          const res = await api.getCheckins();
          list = res.checkins || [];
        } catch {
          try {
            const role = user?.role === 'admin' ? 'admin' : 'user';
            const demo = await api.authDemo(role);
            if (demo?.token) {
              setStoredToken(demo.token);
              const retryRes = await api.getCheckins();
              list = retryRes.checkins || [];
            }
          } catch {
            list = [];
          }
        }

        if (!isMounted) return;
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

  // Metric metadata
  const metricOptions: { id: ProgressMetricType; labelKu: string; icon: any; subKu: string }[] = [
    { id: 'mood', labelKu: 'مۆد', icon: Smile, subKu: 'دۆخی دەروونی' },
    { id: 'energy', labelKu: 'وزە', icon: Zap, subKu: 'چالاکی ڕۆژانە' },
    { id: 'focus', labelKu: 'سەرنج', icon: Target, subKu: 'تەرکیز لە کاردا' },
    { id: 'sleep', labelKu: 'خەو', icon: Moon, subKu: 'ئاسوودەیی خەو' },
    { id: 'control', labelKu: 'کۆنترۆڵ', icon: ShieldCheck, subKu: 'بەڕێوەبردنی خووەکان' }
  ];

  const currentMetricConfig = metricOptions.find(m => m.id === selectedMetric) || metricOptions[0];

  // Helper to extract score from checkin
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

  // Filter checkins by timeframe and sort chronologically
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

  // Compute averages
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

  // Trend determination: improved, stable, or decreased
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

  // SVG Line Chart coordinates calculation
  // ViewBox: 0 0 380 200
  // plot area: left: 24, right: 356 (width: 332), top: 20, bottom: 165 (height: 145)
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

      // Format Kurdish compact date label (e.g. 10/28)
      const d = new Date(item.date);
      const month = d.getMonth() + 1;
      const day = d.getDate();
      const dateLabel = `${month}/${day}`;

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

  // SVG Path generation (smooth cubic bezier curve)
  const { pathD, areaD } = useMemo(() => {
    if (chartPoints.length === 0) return { pathD: '', areaD: '' };
    if (chartPoints.length === 1) {
      const p = chartPoints[0];
      return {
        pathD: `M ${p.x - 12} ${p.y} L ${p.x + 12} ${p.y}`,
        areaD: `M ${p.x - 12} 165 L ${p.x - 12} ${p.y} L ${p.x + 12} ${p.y} L ${p.x + 12} 165 Z`
      };
    }

    let d = `M ${chartPoints[0].x} ${chartPoints[0].y}`;
    for (let i = 0; i < chartPoints.length - 1; i++) {
      const p0 = chartPoints[i];
      const p1 = chartPoints[i + 1];
      const cx1 = p0.x + (p1.x - p0.x) / 2;
      const cy1 = p0.y;
      const cx2 = p0.x + (p1.x - p0.x) / 2;
      const cy2 = p1.y;
      d += ` C ${cx1} ${cy1}, ${cx2} ${cy2}, ${p1.x} ${p1.y}`;
    }

    const firstX = chartPoints[0].x;
    const lastX = chartPoints[chartPoints.length - 1].x;
    const a = `${d} L ${lastX} 165 L ${firstX} 165 Z`;

    return { pathD: d, areaD: a };
  }, [chartPoints]);

  const activePoint = (activePointIndex !== null && chartPoints[activePointIndex])
    ? chartPoints[activePointIndex] 
    : chartPoints[chartPoints.length - 1] || null;

  return (
    <div className="space-y-4 text-right">
      
      {/* A. Page Title */}
      <div className="pt-1 px-0.5 flex items-center justify-between">
        <h1 className="font-display text-lg font-semibold text-[#F2F4F7] tracking-tight">پێشکەوتنم</h1>

        {isDemoMode && (
          <span className="text-[11px] font-medium text-amber-300">
            داتای تاقیکاری
          </span>
        )}
      </div>

      {/* B. Metric Selector */}
      <div className="grid grid-cols-5 gap-1 p-1 bg-[#151921] border border-white/[0.07] rounded-xl select-none">
        {metricOptions.map((opt) => {
          const Icon = opt.icon;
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
              className={`flex flex-col items-center justify-center py-2 px-1 rounded-lg transition-colors cursor-pointer ${
                isSelected
                  ? 'bg-[#1F2632] text-[#25B889]'
                  : 'text-[#8B93A1] hover:text-[#F2F4F7]'
              }`}
            >
              <Icon className={`w-4 h-4 mb-1 ${isSelected ? 'stroke-[2.2]' : 'stroke-[1.7]'}`} />
              <span className={`text-[11px] ${isSelected ? 'font-semibold text-[#F2F4F7]' : 'font-medium'}`}>
                {opt.labelKu}
              </span>
            </button>
          );
        })}
      </div>

      {/* D. Time Filters */}
      <div className="grid grid-cols-3 gap-1 p-1 bg-[#151921] border border-white/[0.07] rounded-xl text-center">
        {(['7d', '30d', '90d'] as const).map((tf) => (
          <button
            key={tf}
            type="button"
            onClick={() => {
              triggerHaptic('selection');
              setTimeframe(tf);
            }}
            className={`py-1.5 font-num text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
              timeframe === tf
                ? 'bg-[#1F2632] text-[#25B889]'
                : 'text-[#8B93A1] hover:text-[#F2F4F7]'
            }`}
          >
            {tf === '7d' ? '٧ ڕۆژ' : tf === '30d' ? '٣٠ ڕۆژ' : '٩٠ ڕۆژ'}
          </button>
        ))}
      </div>

      {/* Chart Container */}
      <div className="bg-[#151921] border border-white/[0.07] rounded-2xl p-4 space-y-3.5">
        
        {/* Metric Header & Active Point Readout */}
        <div className="flex items-center justify-between pb-3 border-b border-white/[0.06]">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-[#0E1115] border border-white/[0.07] text-[#25B889] flex items-center justify-center">
              <currentMetricConfig.icon className="w-4 h-4" />
            </div>
            <div>
              <span className="font-display text-[13px] font-semibold text-[#F2F4F7] block">
                هێڵکاری {currentMetricConfig.labelKu}
              </span>
              <span className="text-[11px] text-[#8B93A1]">
                {currentMetricConfig.subKu} · پێوەری ١ تا ٥
              </span>
            </div>
          </div>

          {activePoint && (
            <div className="text-left">
              <span className="font-num text-lg font-bold text-[#25B889] block leading-none">
                {activePoint.score} <span className="text-[11px] font-medium text-[#8B93A1]">/ ٥</span>
              </span>
              <span className="font-num text-[10px] text-[#8B93A1] mt-0.5 block">
                {activePoint.date}
              </span>
            </div>
          )}
        </div>

        {/* Chart Body or Empty State */}
        {chartPoints.length > 0 ? (
          <div className="relative w-full pt-1">
            <svg 
              className="w-full h-auto max-h-[195px] overflow-visible select-none" 
              viewBox="0 0 380 200"
            >
              <defs>
                <linearGradient id="staticJadeGradient" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#25B889" stopOpacity="0.16" />
                  <stop offset="100%" stopColor="#25B889" stopOpacity="0.0" />
                </linearGradient>
              </defs>

              {/* Subtle Horizontal Grid Lines (1 to 5) */}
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
                    stroke="#232934"
                    strokeWidth="1"
                    strokeDasharray={grid.val === 1 || grid.val === 5 ? 'none' : '3 3'}
                  />
                  <text
                    x="12"
                    y={grid.y + 3.5}
                    fill="#6B7280"
                    fontSize="10"
                    fontFamily="Readex Pro, Vazirmatn, sans-serif"
                    fontWeight="500"
                    textAnchor="middle"
                  >
                    {grid.val}
                  </text>
                </g>
              ))}

              {areaD && (
                <path
                  d={areaD}
                  fill="url(#staticJadeGradient)"
                />
              )}

              {pathD && (
                <path
                  d={pathD}
                  fill="none"
                  stroke="#25B889"
                  strokeWidth="1.75"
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
                    <circle
                      cx={pt.x}
                      cy={pt.y}
                      r="18"
                      fill="transparent"
                    />
                    <circle
                      cx={pt.x}
                      cy={pt.y}
                      r={isActive ? "4.5" : "3"}
                      fill={isActive ? "#25B889" : "#151921"}
                      stroke={isActive ? "#0E1115" : "#25B889"}
                      strokeWidth={isActive ? "2" : "1.5"}
                    />
                  </g>
                );
              })}

              {chartPoints.length <= 7 ? (
                chartPoints.map((pt) => (
                  <text
                    key={`lbl-${pt.date}`}
                    x={pt.x}
                    y="185"
                    fill="#6B7280"
                    fontSize="10"
                    fontFamily="Readex Pro, Vazirmatn, sans-serif"
                    fontWeight="500"
                    textAnchor="middle"
                  >
                    {pt.dateLabel}
                  </text>
                ))
              ) : (
                [
                  chartPoints[0],
                  chartPoints[Math.floor(chartPoints.length / 2)],
                  chartPoints[chartPoints.length - 1]
                ].map((pt, i) => (
                  <text
                    key={`sparse-${pt.date}-${i}`}
                    x={pt.x}
                    y="185"
                    fill="#6B7280"
                    fontSize="10"
                    fontFamily="Readex Pro, Vazirmatn, sans-serif"
                    fontWeight="500"
                    textAnchor="middle"
                  >
                    {pt.dateLabel}
                  </text>
                ))
              )}
            </svg>

            {/* Selected Point Readout */}
            {activePoint && (
              <div className="mt-2 pt-3 border-t border-white/[0.06] flex items-center justify-between text-xs">
                <div className="flex items-center gap-2">
                  <span className="font-num text-[#F2F4F7] font-semibold">
                    {activePoint.date}
                  </span>
                  <span className="text-[#6B7280]" aria-hidden="true">·</span>
                  <span className="text-[#8B93A1]">
                    {currentMetricConfig.labelKu} <strong className="font-num text-[#25B889]">{activePoint.score}</strong> لە <span className="font-num">٥</span>
                  </span>
                </div>

                {activePoint.notes ? (
                  <div className="flex items-center gap-1 text-[11px] text-[#8B93A1] truncate max-w-[150px]">
                    <MessageSquare className="w-3 h-3 text-[#6B7280] shrink-0" />
                    <span className="truncate">«{activePoint.notes}»</span>
                  </div>
                ) : (
                  <span className="text-[11px] text-[#6B7280]">
                    بێ تێبینی
                  </span>
                )}
              </div>
            )}
          </div>
        ) : (
          <div className="py-6 px-3 text-center space-y-3">
            <div className="w-10 h-10 rounded-xl bg-[#0E1115] border border-white/[0.07] text-[#25B889] mx-auto flex items-center justify-center">
              <Calendar className="w-5 h-5" />
            </div>
            <div className="space-y-1">
              <h3 className="text-[13px] font-semibold text-[#F2F4F7]">تا ئێستا پشکنینت تۆمار نەکردووە</h3>
              <p className="text-xs text-[#8B93A1] leading-relaxed max-w-xs mx-auto">
                بۆ بینینی هێڵکاری گۆڕانکاری، پشکنینی خێرای ئەمڕۆت لە بەشی سەرەتا تۆمار بکە.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                triggerHaptic('selection');
                if (onNavigateTab) onNavigateTab('home');
              }}
              className="py-2.5 px-4 rounded-xl bg-[#25B889] hover:bg-[#1FA479] text-[#06130E] font-bold text-xs transition-colors cursor-pointer"
            >
              تۆمارکردنی پشکنینی ئەمڕۆ
            </button>
          </div>
        )}

      </div>

      {/* E. Statistical Summary */}
      <div className="bg-[#151921] border border-white/[0.07] rounded-2xl p-4 space-y-3">
        <div className="flex items-center justify-between text-xs pb-2.5 border-b border-white/[0.06]">
          <span className="font-display font-semibold text-[#F2F4F7]">کورتەی ئاماری {currentMetricConfig.labelKu}</span>
          <span className="font-num text-[11px] text-[#8B93A1]">
            ماوەی {timeframe === '7d' ? '٧ ڕۆژ' : timeframe === '30d' ? '٣٠ ڕۆژ' : '٩٠ ڕۆژ'}
          </span>
        </div>

        {currentAvg !== null ? (
          <div className="grid grid-cols-3 divide-x divide-x-reverse divide-white/[0.07] text-center">
            <div className="px-2">
              <span className="text-[10.5px] text-[#8B93A1] block">تێکڕای ئەم ماوەیە</span>
              <span className="font-num text-base font-bold text-[#25B889] block mt-1">
                {currentAvg.toFixed(1)} <span className="text-[11px] font-normal text-[#8B93A1]">/ ٥</span>
              </span>
            </div>

            <div className="px-2">
              <span className="text-[10.5px] text-[#8B93A1] block">ماوەی پێشوو</span>
              <span className="font-num text-base font-bold text-[#F2F4F7] block mt-1">
                {prevAvg !== null ? `${prevAvg.toFixed(1)} / ٥` : '—'}
              </span>
            </div>

            <div className="px-2 flex flex-col items-center justify-center">
              <span className="text-[10.5px] text-[#8B93A1] block">ئاڕاستە</span>
              {trendInfo ? (
                <div className="flex items-center gap-1 mt-1">
                  {trendInfo.type === 'up' && <TrendingUp className="w-3.5 h-3.5 text-[#25B889]" />}
                  {trendInfo.type === 'down' && <TrendingDown className="w-3.5 h-3.5 text-amber-400" />}
                  {trendInfo.type === 'neutral' && <Minus className="w-3.5 h-3.5 text-[#8B93A1]" />}
                  <span className={`text-xs font-semibold ${
                    trendInfo.type === 'up' ? 'text-[#25B889]' : trendInfo.type === 'down' ? 'text-amber-400' : 'text-[#8B93A1]'
                  }`}>
                    {trendInfo.label}
                  </span>
                </div>
              ) : (
                <span className="text-[11px] text-[#6B7280] mt-1">زانیاری کەمە</span>
              )}
            </div>
          </div>
        ) : (
          <p className="text-xs text-[#8B93A1] text-center py-1">
            پشکنینی زیاتر ئەنجام بدە بۆ هەژمارکردنی تێکڕا و ئاڕاستەی گۆڕانکاری.
          </p>
        )}
      </div>

      {/* Privacy & Clinical Boundary Note */}
      <p className="px-1 text-right text-[11px] text-[#6B7280] leading-relaxed">
        تێبینی: ئەم پێوەرانە هەڵسەنگاندنی ڕۆژانەی کەسیی خۆتن و جێگرەوەی پشکنینی پزیشکی نین.
      </p>

    </div>
  );
};
