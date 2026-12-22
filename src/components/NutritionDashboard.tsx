import React, { useEffect, useState } from 'react';
import { collection, query, where, onSnapshot } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { DailyFoodLog, WellnessPlan } from '../types';
import { startOfWeek, addDays, format, parseISO } from 'date-fns';
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer,
  CartesianGrid, ReferenceLine, LineChart, Line, Legend
} from 'recharts';
import { Flame, Beef, Droplets, Wheat, TrendingUp, ChevronLeft, ChevronRight } from 'lucide-react';

// Monochrome: macros are told apart by ink shade, not hue.
const TSD = {
  ink:       'var(--text-primary)',
  inkSecondary: 'var(--text-secondary)',
  muted:     'var(--text-muted)',
  subtle:    'var(--surface-subtle)',
  hairline:  'var(--border)',
  surface:   'var(--surface)',
  text:      'var(--text-primary)',
  textDim:   'var(--text-secondary)',
  danger:    'var(--danger)',
};

const MACRO_CONFIG = [
  { key: 'calories',  label: 'Calories',  unit: 'kcal', color: TSD.ink,       targetKey: 'targetCalories',  icon: Flame   },
  { key: 'protein',   label: 'Protein',   unit: 'g',    color: TSD.ink,        targetKey: 'targetProtein',   icon: Beef    },
  { key: 'fat',       label: 'Fat',       unit: 'g',    color: TSD.inkSecondary, targetKey: 'targetFat',       icon: Droplets },
  { key: 'netCarbs',  label: 'Net Carbs', unit: 'g',    color: TSD.muted,      targetKey: 'targetNetCarbs',  icon: Wheat   },
] as const;

const SEED_FOOD_LOGS = (userId: string, weekStart: Date): DailyFoodLog[] =>
  Array.from({ length: 7 }).map((_, i) => {
    const day = addDays(weekStart, i);
    const isThursday = i === 3;
    const isWeekend = i >= 5;
    const base = isThursday ? 0.7 : isWeekend ? 0.9 : 1;
    return {
      date: format(day, 'yyyy-MM-dd'),
      userId,
      meals: [],
      totals: {
        calories: Math.round(1900 * base + (Math.random() - 0.5) * 200),
        protein:  Math.round(155  * base + (Math.random() - 0.5) * 20),
        fat:      Math.round(78   * base + (Math.random() - 0.5) * 15),
        netCarbs: Math.round(45   * base + (Math.random() - 0.5) * 10),
      },
    };
  });

export default function NutritionDashboard({ user, plan }: { user: any, plan: any }) {
  const [logs, setLogs]         = useState<DailyFoodLog[]>([]);
  const [weekOffset, setWeekOffset] = useState(0);

  const weekStart = addDays(startOfWeek(new Date(), { weekStartsOn: 1 }), weekOffset * 7);
  const weekEnd   = addDays(weekStart, 6);
  const weekLabel = `${format(weekStart, 'MMM d')} – ${format(weekEnd, 'MMM d, yyyy')}`;



  useEffect(() => {
    if (!user) return;
    if (user.isMock) {
      const key = `dean_tracker_food_logs_${user.uid}`;
      const loadLogs = () => {
        const raw = localStorage.getItem(key);
        if (raw) {
          setLogs(JSON.parse(raw));
        } else {
          const seed = SEED_FOOD_LOGS(user.uid, weekStart);
          localStorage.setItem(key, JSON.stringify(seed));
          setLogs(seed);
        }
      };
      loadLogs();
      const interval = setInterval(loadLogs, 1500);
      return () => clearInterval(interval);
    }
    const q = query(collection(db, 'foodLogs'), where('userId', '==', user.uid));
    const unsub = onSnapshot(q, snap => {
      setLogs(snap.docs.map(d => ({ id: d.id, ...d.data() } as DailyFoodLog)));
    });
    return () => unsub();
  }, [user, weekOffset]);

  const weekLogs = logs.filter(l => {
    const d = parseISO(l.date);
    return d >= weekStart && d <= weekEnd;
  });

  const chartData = Array.from({ length: 7 }).map((_, i) => {
    const day = addDays(weekStart, i);
    const log = weekLogs.find(l => l.date === format(day, 'yyyy-MM-dd'));
    return {
      name: format(day, 'EEE'),
      Calories: log?.totals.calories || 0,
      Protein:  log?.totals.protein  || 0,
      Fat:      log?.totals.fat      || 0,
      'Net Carbs': log?.totals.netCarbs || 0,
    };
  });

  const getAvg = (key: keyof DailyFoodLog['totals']) => {
    const vals = weekLogs.filter(l => l.totals[key] > 0).map(l => l.totals[key]);
    if (!vals.length) return 0;
    return Math.round(vals.reduce((a, b) => a + b, 0) / vals.length);
  };

  const getDaysOnTarget = (key: keyof DailyFoodLog['totals'], targetKey: keyof WellnessPlan) => {
    const target = (plan as any)[targetKey] as number | undefined;
    if (!target) return null;
    const days = weekLogs.filter(l => {
      const val = l.totals[key];
      return val >= target * 0.85 && val <= target * 1.15;
    }).length;
    return { days, total: weekLogs.length };
  };

  const tooltipStyle = {
    borderRadius: '12px',
    border: `1px solid ${TSD.hairline}`,
    backgroundColor: 'var(--surface-elevated)',
    boxShadow: 'var(--shadow-elevated-value)',
    fontSize: '12px',
    color: 'var(--text-primary)',
  };

  return (
    <div className="flex flex-col gap-6">
      {/* ── Header ─────────────────────────────────────────────── */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h2 className="text-[30px] leading-tight font-semibold text-ink">Macro Performance</h2>
          <p className="text-sm mt-1 text-ink-secondary">
            Weekly breakdown vs targets
          </p>
        </div>

        {/* Week nav */}
        <div className="flex items-center gap-1 shrink-0 bg-surface-subtle border border-hairline p-1 rounded-xl">
          <button
            onClick={() => setWeekOffset(v => v - 1)}
            className="w-8 h-8 rounded-lg flex items-center justify-center transition-colors hover:bg-surface-hover text-ink-secondary hover:text-ink"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <span className="text-xs font-semibold min-w-[130px] text-center text-ink">{weekLabel}</span>
          <button
            onClick={() => setWeekOffset(v => Math.min(v + 1, 0))}
            disabled={weekOffset === 0}
            className="w-8 h-8 rounded-lg flex items-center justify-center transition-colors disabled:opacity-30 hover:bg-surface-hover text-ink-secondary hover:text-ink"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* ── KPI Cards ─────────────────────────────────────────── */}
      <div className="grid grid-cols-2 gap-4">
        {MACRO_CONFIG.map(({ key, label, unit, color, targetKey, icon: Icon }) => {
          const avg    = getAvg(key as any);
          const target = (plan as any)[targetKey] as number | undefined;
          const pct    = target ? Math.min(Math.round((avg / target) * 100), 150) : null;
          const onTarget = getDaysOnTarget(key as any, targetKey as any);
          const variance = target && avg ? Math.round(((avg - target) / target) * 100) : null;

          return (
            <div key={key} className="metric-card">
              {/* Label + icon */}
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold" style={{ color: TSD.textDim }}>
                  {label}
                </span>
                <div className="p-1.5 rounded-lg border border-hairline" style={{ background: 'var(--bg)' }}>
                  <Icon className="h-4 w-4" style={{ color }} />
                </div>
              </div>

              {/* Value */}
              <div className="mt-1">
                <div className="flex items-baseline gap-1.5">
                  <span className="text-3xl font-semibold" style={{ color: TSD.text }}>
                    {avg || '—'}
                  </span>
                  <span className="text-xs font-semibold" style={{ color: TSD.textDim }}>{unit}</span>
                </div>
                {target && (
                  <div className="text-xs mt-1 flex flex-wrap items-center gap-1.5 font-semibold" style={{ color: TSD.textDim }}>
                    Tgt:
                    <span style={{ color: TSD.text }}>
                      {target} {unit}
                    </span>
                    {variance !== null && (
                      <span className="text-ink tabular-nums">
                        {variance > 0 ? '+' : ''}{variance}%
                      </span>
                    )}
                  </div>
                )}
              </div>

              {/* Gold progress bar */}
              {pct !== null && (
                <div className="space-y-1 mt-2">
                  <div className="tsd-progress-track">
                    <div className="tsd-progress-fill" style={{ width: `${Math.min(pct, 100)}%`, background: color }} />
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* ── Charts row ─────────────────────────────────────────── */}
      <div className="grid lg:grid-cols-2 gap-4">
        {/* Calorie bar chart */}
        <div className="metric-card">
          <div className="flex items-center gap-2 mb-4">
            <Flame className="w-4 h-4" style={{ color: TSD.muted }} />
            <h3 className="text-xs font-semibold" style={{ color: TSD.textDim }}>
              Daily Calories
            </h3>
          </div>
          <div className="h-56 w-full -ml-4">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={TSD.hairline} />
                <XAxis dataKey="name" axisLine={false} tickLine={false}
                  tick={{ fontSize: 12, fill: TSD.textDim, fontWeight: 500 }} dy={10} />
                <YAxis axisLine={false} tickLine={false} tick={{ fontSize: 12, fill: TSD.textDim }} width={40} />
                <Tooltip cursor={{ fill: 'var(--surface-subtle)' }} contentStyle={tooltipStyle} />
                <Bar name="Calories" dataKey="Calories" fill={TSD.ink} radius={[4, 4, 0, 0]} barSize={20} />
                {plan.targetCalories && (
                  <ReferenceLine
                    y={plan.targetCalories}
                    stroke={TSD.inkSecondary}
                    strokeDasharray="4 4"
                    strokeWidth={2}
                  />
                )}
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Macro trend chart */}
        <div className="metric-card">
          <div className="flex items-center gap-2 mb-4">
            <TrendingUp className="w-4 h-4" style={{ color: TSD.muted }} />
            <h3 className="text-xs font-semibold" style={{ color: TSD.textDim }}>
              Macro Trend
            </h3>
          </div>
          <div className="h-56 w-full -ml-4">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chartData} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={TSD.hairline} />
                <XAxis dataKey="name" axisLine={false} tickLine={false}
                  tick={{ fontSize: 12, fill: TSD.textDim, fontWeight: 500 }} dy={10} />
                <YAxis axisLine={false} tickLine={false} tick={{ fontSize: 12, fill: TSD.textDim }} width={40} />
                <Tooltip contentStyle={tooltipStyle} />
                <Legend verticalAlign="top" align="right" iconType="circle"
                  wrapperStyle={{ fontSize: '12px', fontWeight: 600, paddingBottom: '10px', color: TSD.textDim }} />
                <Line name="Protein"   type="monotone" dataKey="Protein"   stroke={TSD.ink}    strokeWidth={3} dot={{ r: 4 }} activeDot={{ r: 6 }} />
                <Line name="Fat"       type="monotone" dataKey="Fat"       stroke={TSD.inkSecondary} strokeWidth={3} dot={{ r: 4 }} activeDot={{ r: 6 }} />
                <Line name="Net Carbs" type="monotone" dataKey="Net Carbs" stroke={TSD.muted} strokeWidth={3} dot={{ r: 4 }} activeDot={{ r: 6 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* ── Day-by-Day Summary ─────────────────────────────────── */}
      <div className="metric-card mb-4">
        <h3 className="text-xs font-semibold mb-4" style={{ color: TSD.textDim }}>
          Daily Log Summary
        </h3>
        <div className="flex justify-between gap-1 overflow-x-auto pb-2">
          {Array.from({ length: 7 }).map((_, i) => {
            const day      = addDays(weekStart, i);
            const log      = weekLogs.find(l => l.date === format(day, 'yyyy-MM-dd'));
            const mealCount = log?.meals.length || 0;
            const cal      = log?.totals.calories || 0;
            const targetCal = plan.targetCalories;
            const pct      = targetCal && cal ? Math.min((cal / targetCal) * 100, 100) : 0;
            const isOver   = targetCal && cal > targetCal * 1.1;
            const isEmpty  = cal === 0;

            return (
              <div key={i} className="flex flex-col gap-1 items-center min-w-[45px]">
                <span className="text-xs font-semibold" style={{ color: TSD.textDim }}>
                  {format(day, 'EEE')}
                </span>
                <div
                  className="w-full rounded-lg py-2 flex flex-col items-center border"
                  style={{
                    background: isEmpty ? 'transparent' : 'var(--surface-subtle)',
                    borderColor: 'var(--border)'
                  }}
                >
                  <span className="text-xs font-semibold" style={{ color: isOver ? 'var(--danger)' : 'var(--text-primary)' }}>
                    {cal || '—'}
                  </span>
                </div>
                {cal > 0 && (
                  <div className="w-full h-1 rounded-full overflow-hidden" style={{ background: TSD.subtle }}>
                    <div
                      className="h-full rounded-full transition-all"
                      style={{ width: `${pct}%`, background: isOver ? 'var(--danger)' : TSD.ink }}
                    />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
