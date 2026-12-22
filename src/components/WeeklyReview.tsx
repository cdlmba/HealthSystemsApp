import React, { useEffect, useState, useMemo } from 'react';
import { collection, query, where, onSnapshot, doc, getDoc } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { DailyLog, WellnessPlan, WeeklyRecommendation } from '../types';
import { startOfWeek, addDays, parseISO, format } from 'date-fns';
import { Progress } from './ui/progress';
import { calculateRecommendation } from '../lib/recommendation';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
  Legend,
  LineChart,
  Line,
  ReferenceLine
} from 'recharts';
import {
  Activity,
  Moon,
  Dumbbell,
  Utensils,
  Weight,
  Target,
  ArrowRight,
  TrendingUp,
  TrendingDown,
  Minus,
  AlertTriangle,
  Flame,
  Footprints,
  CalendarDays,
  Sparkles,
  Loader2,
  Printer
} from 'lucide-react';
import { Button } from './ui/button';
import { toast } from 'sonner';

export default function WeeklyReview({ user, plan }: { user: any, plan: WellnessPlan | null }) {
  const [logs, setLogs] = useState<DailyLog[]>([]);
  const [currentWeekStart] = useState(startOfWeek(new Date(), { weekStartsOn: 1 }));
  const [aiSummary, setAiSummary] = useState<string | null>(null);
  const [aiLoading, setAiLoading] = useState(false);

  useEffect(() => {
    if (!user) return;

    // Listen to logs
    if (user.isMock) {
      const storageKey = `dean_tracker_logs_v2_${user.uid}`;
      const savedLogs = localStorage.getItem(storageKey);
      if (savedLogs) setLogs(JSON.parse(savedLogs));
    } else {
      const q = query(collection(db, 'healthLogs'), where('userId', '==', user.uid));
      const unsubscribe = onSnapshot(q, (snapshot) => {
        setLogs(snapshot.docs.map(doc => doc.data() as DailyLog));
      });
      return () => unsubscribe();
    }
  }, [user]);

  const weekLogs = logs.filter(log => {
    const logDate = parseISO(log.date);
    return logDate >= currentWeekStart && logDate < addDays(currentWeekStart, 7);
  });

  const getAvg = (field: keyof DailyLog) => {
    const values = weekLogs.map(log => log[field]).filter(v => typeof v === 'number') as number[];
    if (values.length === 0) return 0;
    return values.reduce((a, b) => a + b, 0) / values.length;
  };

  const getSum = (field: keyof DailyLog) => {
    const values = weekLogs.map(log => log[field]).filter(v => typeof v === 'number') as number[];
    return values.reduce((a, b) => a + b, 0);
  };

  const avgWeight = getAvg('morningWeight');
  const avgCalories = getAvg('caloriesLogged');
  const avgProtein = getAvg('proteinLogged');
  const avgSteps = getAvg('stepCount');
  const avgSleep = getAvg('sleepQuality');
  
  const gymSessionsCount = weekLogs.filter(log => log.gymCompleted || log.workoutSessionName).length;
  const zone2Count = weekLogs.filter(log => log.zone2Cardio).length;

  const currentRate = plan ? (avgWeight - (plan.bodyWeightLbs || avgWeight)) : 0;
  
  let recommendation: WeeklyRecommendation | null = null;
  if (plan) {
    recommendation = calculateRecommendation({
      weekStart: format(currentWeekStart, 'yyyy-MM-dd'),
      userId: user.uid,
      avgWeight,
      avgCalories,
      avgProtein,
      avgSteps,
      trainingSessions: gymSessionsCount,
      zone2Sessions: zone2Count,
      avgSleepHours: avgSleep,
      avgStressLevel: 0
    } as any, plan);
  }

  // 2A: AI Weekly Brief generator
  const generateAISummary = async () => {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
      toast.error('No Gemini API key configured.');
      return;
    }
    setAiLoading(true);
    try {
      const prompt = `You are a precision health coach. Generate a concise, direct 3-paragraph weekly brief for this athlete.

Week of: ${format(currentWeekStart, 'MMM d, yyyy')}

KEY METRICS:
- Avg Weight: ${avgWeight.toFixed(1)} lbs (target: ${plan?.bodyWeightLbs} lbs, goal: ${plan?.targetWeightLbs} lbs, phase: ${plan?.phase})
- Avg Calories: ${Math.round(avgCalories)} kcal (target: ${plan?.targetCalories} kcal)
- Avg Protein: ${Math.round(avgProtein)}g (target: ${plan?.targetProtein}g)
- Avg Steps: ${Math.round(avgSteps)} (target: ${plan?.targetSteps})
- Training Sessions: ${gymSessionsCount}/${plan?.targetGymDaysPerWeek}
- Avg Sleep Quality: ${avgSleep.toFixed(1)}/10

Algorithmic recommendation: ${recommendation?.rationale}

Paragraph 1: What went well this week (be specific, reference actual numbers).
Paragraph 2: The key constraint or weakness that limited results.
Paragraph 3: The single highest-priority action for the next 7 days. Be direct, tactical, no corporate speak.`;

      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ role: 'user', parts: [{ text: prompt }] }],
            generationConfig: { maxOutputTokens: 400, temperature: 0.3 }
          })
        }
      );
      if (!res.ok) throw new Error('API error');
      const data = await res.json();
      const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
      if (text) setAiSummary(text);
      else toast.error('No response from AI.');
    } catch (err: any) {
      toast.error('AI summary failed: ' + err.message);
    } finally {
      setAiLoading(false);
    }
  };

  // 2C: Weight trend intelligence
  const weightTrend = useMemo(() => {
    const sorted = logs
      .filter(l => l.morningWeight)
      .sort((a, b) => a.date.localeCompare(b.date));
    if (sorted.length < 2) return null;
    const recent = sorted.slice(-7);
    const older = sorted.slice(-14, -7);
    if (!older.length) return null;
    const recentAvg = recent.reduce((s, l) => s + (l.morningWeight || 0), 0) / recent.length;
    const olderAvg = older.reduce((s, l) => s + (l.morningWeight || 0), 0) / older.length;
    const delta = recentAvg - olderAvg;
    const targetRate = plan?.weeklyRateTarget || 0;
    const phase = plan?.phase || 'maintain';
    let status: 'on-track' | 'fast' | 'slow' | 'plateau' = 'on-track';
    if (Math.abs(delta) < 0.2) status = 'plateau';
    else if (phase === 'cut' && delta < targetRate - 0.5) status = 'fast';
    else if (phase === 'cut' && delta > targetRate + 0.3) status = 'slow';
    else if (phase === 'bulk' && delta > targetRate + 0.5) status = 'fast';
    else if (phase === 'bulk' && delta < targetRate - 0.3) status = 'slow';
    return { delta, status };
  }, [logs, plan]);

  // Compile daily trend data for charts (e.g. Calories)
  const trendData = Array.from({ length: 7 }).map((_, i) => {
    const date = addDays(currentWeekStart, i);
    const dateStr = format(date, 'yyyy-MM-dd');
    const log = weekLogs.find(l => l.date === dateStr);
    
    return {
      name: format(date, 'EEE'),
      'Calories': log?.caloriesLogged || 0,
      'Steps': log?.steps || 0
    };
  });

  // Compile long-term weekly trend data for Weight
  const weeklyAverages = React.useMemo(() => {
    if (!logs.length) return [];
    
    const groups: Record<string, number[]> = {};
    logs.forEach(log => {
      const w = (log as any).morningWeightLbs || log.weight || log.morningWeight;
      if (!w) return;
      
      const d = parseISO(log.date);
      const start = startOfWeek(d, { weekStartsOn: 1 });
      const key = format(start, 'yyyy-MM-dd');
      
      if (!groups[key]) groups[key] = [];
      groups[key].push(w);
    });
    
    const sortedKeys = Object.keys(groups).sort();
    if (sortedKeys.length === 0) return [];
    
    const firstWeekDate = parseISO(sortedKeys[0]);

    return sortedKeys.map(key => {
      const vals = groups[key];
      const avg = vals.reduce((a, b) => a + b, 0) / vals.length;
      
      let projected = undefined;
      if (plan?.bodyWeightLbs && plan?.weeklyRateTarget && plan?.phase) {
        const currentWeekDate = parseISO(key);
        const weeksDiff = Math.round((currentWeekDate.getTime() - firstWeekDate.getTime()) / (1000 * 60 * 60 * 24 * 7));
        
        const rateLbs = plan.bodyWeightLbs * (plan.weeklyRateTarget / 100);
        const direction = plan.phase === 'bulk' ? 1 : (plan.phase === 'cut' ? -1 : 0);
        projected = plan.bodyWeightLbs + (direction * rateLbs * weeksDiff);
      }

      return {
        name: format(parseISO(key), 'MMM d'),
        Weight: Number(avg.toFixed(1)),
        Projected: projected ? Number(projected.toFixed(1)) : undefined
      };
    });
  }, [logs, plan]);

  // Projected Weight Loss Calculations
  let projectedWeeks = 0;
  let projectedDate: Date | null = null;
  let lbsToGoal = 0;
  let weeklyRateLbs = 0;

  if (plan?.targetWeightLbs && avgWeight && plan.weeklyRateTarget && plan.bodyWeightLbs && plan.phase) {
    const isCut = plan.phase === 'cut';
    lbsToGoal = isCut ? avgWeight - plan.targetWeightLbs : plan.targetWeightLbs - avgWeight;
    weeklyRateLbs = plan.bodyWeightLbs * (plan.weeklyRateTarget / 100);

    if (lbsToGoal > 0 && weeklyRateLbs > 0) {
      projectedWeeks = lbsToGoal / weeklyRateLbs;
      projectedDate = addDays(new Date(), Math.round(projectedWeeks * 7));
    }
  }

  if (!plan) return <div className="p-8 text-center text-[var(--text-muted)]">Loading plan...</div>;

  return (
    <div className="flex flex-col gap-6" id="weekly-review-report">
      <div className="flex justify-end mb-2 no-print">
        <Button variant="outline" size="sm" onClick={() => window.print()} className="gap-2">
          <Printer className="w-4 h-4" />
          Export PDF Report
        </Button>
      </div>

      <div className="geometric-card p-6 flex flex-col md:flex-row justify-between gap-6">
        <div className="flex flex-col justify-center md:w-1/2">
          <h2 className="text-[30px] font-semibold tracking-tight text-[var(--text-primary)]">The ONE Adjustment</h2>
          <p className="text-[15px] mt-2 leading-relaxed text-[var(--text-secondary)]">
            Based on your 7-day averages, here is the single most effective adjustment to your protocol for the upcoming week.
          </p>
        </div>

        {recommendation && (
          <div className="md:w-1/2 bg-[var(--surface-subtle)] rounded-2xl p-5 flex flex-col gap-3 border border-[var(--border)]">
            <div className="flex items-center gap-2">
              <Target className="w-4 h-4 text-[var(--text-muted)]" />
              <span className="text-[13px] text-[var(--text-muted)]">Coach's Directive</span>
            </div>
            
            <p className="text-sm font-semibold text-[var(--text-primary)]">
              {recommendation.rationale}
            </p>

            <div className="flex items-center justify-between border-t border-[var(--border)] pt-3 mt-1">
              <div>
                <div className="text-[12px] text-[var(--text-muted)]">Lever</div>
                <div className="font-semibold text-[var(--text-primary)] capitalize">{recommendation.lever}</div>
              </div>
              <div>
                <div className="text-[12px] text-[var(--text-muted)]">Action</div>
                <div className="font-semibold text-[var(--text-primary)] capitalize flex items-center gap-1">
                  {recommendation.direction === 'increase' ? <TrendingUp className="w-3 h-3 text-[var(--success)]" /> : recommendation.direction === 'decrease' ? <TrendingUp className="w-3 h-3 text-[var(--danger)] transform rotate-180" /> : '-'} 
                  {recommendation.direction}
                </div>
              </div>
              <div>
                <div className="text-[12px] text-[var(--text-muted)]">Amount</div>
                <div className="font-semibold text-[var(--text-primary)]">{recommendation.amount > 0 ? recommendation.amount : 'Hold Steady'}</div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Primary KPI Grid (7-Day Averages) */}
      <div>
        <h4 className="text-[10px] font-bold text-[var(--text-muted)] uppercase tracking-[0.15em] mb-3">7-Day Averages</h4>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          
          <div className="geometric-card p-5 flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold text-[var(--text-secondary)] uppercase tracking-wider leading-none">Weight</span>
              <div className="p-1.5 rounded text-[var(--text-muted)] bg-[var(--surface-subtle)]">
                <Weight className="h-3.5 w-3.5 leading-none" />
              </div>
            </div>
            <div>
              <div className="flex items-baseline gap-1.5">
                <span className="text-2xl font-bold text-[var(--text-primary)] tracking-tight">{avgWeight.toFixed(1)}</span>
                <span className="text-xs text-[var(--text-muted)] font-semibold">lbs</span>
              </div>
              {/* 2C: Trend Intelligence Badge */}
              {weightTrend && (
                <div className={`mt-2 inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full ${
                  weightTrend.status === 'on-track' ? 'text-[var(--success)]' :
                  weightTrend.status === 'fast' ? 'text-[var(--warning)]' :
                  weightTrend.status === 'slow' ? 'text-[var(--danger)]' :
                  'bg-[var(--surface-subtle)] text-[var(--text-secondary)]'
                }`}>
                  {weightTrend.status === 'on-track' && <TrendingUp className="w-3 h-3" />}
                  {weightTrend.status === 'fast' && <TrendingDown className="w-3 h-3" />}
                  {weightTrend.status === 'slow' && <TrendingUp className="w-3 h-3" />}
                  {weightTrend.status === 'plateau' && <Minus className="w-3 h-3" />}
                  {weightTrend.delta > 0 ? '+' : ''}{weightTrend.delta.toFixed(1)} lbs &bull;
                  {weightTrend.status === 'on-track' ? ' On Track' :
                   weightTrend.status === 'fast' ? ' Moving Fast' :
                   weightTrend.status === 'slow' ? ' Behind Pace' : ' Plateau'}
                </div>
              )}
              <div className="flex justify-between items-center mt-2 pt-2 border-t border-[var(--border)] text-[10px]">
                <span className="font-bold text-[var(--text-muted)] uppercase tracking-widest">Rate</span>
                <span className="font-bold text-[var(--text-primary)]">{currentRate > 0 ? '+' : ''}{currentRate.toFixed(2)} lbs</span>
              </div>
            </div>
          </div>

          <div className="geometric-card p-5 flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold text-[var(--text-secondary)] uppercase tracking-wider leading-none">Calories</span>
              <div className="p-1.5 rounded text-[var(--text-muted)] bg-[var(--surface-subtle)]">
                <Flame className="h-3.5 w-3.5 leading-none" />
              </div>
            </div>
            <div>
              <div className="flex items-baseline gap-1.5">
                <span className="text-2xl font-bold text-[var(--text-primary)] tracking-tight">{Math.round(avgCalories)}</span>
                <span className="text-xs text-[var(--text-muted)] font-semibold">kcal</span>
              </div>
              <div className="flex justify-between items-center mt-2 pt-2 border-t border-[var(--border)] text-[10px]">
                <span className="font-bold text-[var(--text-muted)] uppercase tracking-widest">Target</span>
                <span className="font-bold text-[var(--text-primary)] bg-[var(--surface-subtle)] px-1.5 py-0.5 rounded">{plan.currentWeekCalorieTarget || plan.targetCalories}</span>
              </div>
            </div>
          </div>

          <div className="geometric-card p-5 flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold text-[var(--text-secondary)] uppercase tracking-wider leading-none">Steps</span>
              <div className="p-1.5 rounded text-[var(--text-muted)] bg-[var(--surface-subtle)]">
                <Footprints className="h-3.5 w-3.5 leading-none" />
              </div>
            </div>
            <div>
              <div className="flex items-baseline gap-1.5">
                <span className="text-2xl font-bold text-[var(--text-primary)] tracking-tight">{Math.round(avgSteps)}</span>
              </div>
              <div className="flex justify-between items-center mt-2 pt-2 border-t border-[var(--border)] text-[10px]">
                <span className="font-bold text-[var(--text-muted)] uppercase tracking-widest">Target</span>
                <span className="font-bold text-[var(--text-primary)] bg-[var(--surface-subtle)] px-1.5 py-0.5 rounded">{plan.currentWeekStepTarget || plan.targetSteps}</span>
              </div>
            </div>
          </div>

          <div className="geometric-card p-5 flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold text-[var(--text-secondary)] uppercase tracking-wider leading-none">Training</span>
              <div className="p-1.5 rounded text-[var(--text-muted)] bg-[var(--surface-subtle)]">
                <Dumbbell className="h-3.5 w-3.5 leading-none" />
              </div>
            </div>
            <div>
              <div className="flex items-baseline gap-1.5">
                <span className="text-2xl font-bold text-[var(--text-primary)] tracking-tight">{gymSessionsCount}</span>
                <span className="text-xs text-[var(--text-muted)] font-semibold">sessions</span>
              </div>
              <div className="flex justify-between items-center mt-2 pt-2 border-t border-[var(--border)] text-[10px]">
                <span className="font-bold text-[var(--text-muted)] uppercase tracking-widest">Target</span>
                <span className="font-bold text-[var(--text-primary)] bg-[var(--surface-subtle)] px-1.5 py-0.5 rounded">{plan.targetGymDaysPerWeek}</span>
              </div>
            </div>
          </div>
          
        </div>
      </div>

      {projectedDate && (
        <div className="geometric-card p-5 border-l-4" style={{ borderColor: 'var(--text-primary)', background: 'var(--surface-subtle)' }}>
          <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <div className="p-3 rounded-full" style={{ background: 'var(--surface)', color: 'var(--text-primary)' }}>
                <CalendarDays className="w-6 h-6" />
              </div>
              <div>
                <h4 className="text-[10px] font-bold uppercase tracking-widest" style={{ color: 'var(--text-muted)' }}>Projected Goal Date</h4>
                <div className="flex items-baseline gap-2 mt-0.5">
                  <span className="text-2xl font-bold" style={{ color: 'var(--cta-bg)' }}>
                    {format(projectedDate, 'MMMM do, yyyy')}
                  </span>
                </div>
                <p className="text-xs font-semibold mt-1" style={{ color: 'var(--text-muted)' }}>
                  {projectedWeeks < 2 ? 'Almost there!' : `Based on your target rate of ${weeklyRateLbs.toFixed(1)} lbs/week`}
                </p>
              </div>
            </div>
            <div className="text-right sm:border-l sm:pl-6 border-[var(--border)]">
              <span className="block text-[10px] font-bold uppercase tracking-widest mb-1" style={{ color: 'var(--text-muted)' }}>Remaining</span>
              <span className="text-xl font-bold" style={{ color: 'var(--cta-bg)' }}>{lbsToGoal.toFixed(1)} <span className="text-sm font-semibold" style={{ color: 'var(--text-muted)' }}>lbs</span></span>
            </div>
          </div>
        </div>
      )}

      {/* MarginReset Heat Map */}
      <div className="geometric-card p-6 flex flex-col gap-4">
        <div className="flex items-center justify-between mb-2">
          <h3 className="text-[10px] font-bold text-[var(--cta-bg)] uppercase tracking-widest">MarginReset Heat Map</h3>
          <span className="text-[10px] text-[var(--text-secondary)] uppercase tracking-widest font-bold">Ghost Dad Framework</span>
        </div>
        <div className="grid grid-cols-8 gap-2 w-full text-center text-[10px] font-bold uppercase tracking-widest text-[var(--text-secondary)]">
          <div className="text-left flex items-end">Pillar</div>
          {Array.from({ length: 7 }).map((_, i) => (
            <div key={i} className="flex justify-center items-end pb-1">{format(addDays(currentWeekStart, i), 'EEE')}</div>
          ))}
          
          <div className="text-left text-xs font-semibold text-[var(--text-primary)] mt-2">Spiritual</div>
          {Array.from({ length: 7 }).map((_, i) => {
            const dateStr = format(addDays(currentWeekStart, i), 'yyyy-MM-dd');
            const log = weekLogs.find(l => l.date === dateStr);
            const active = log?.spiritualRhythm;
            return (
              <div key={i} className={`mt-2 rounded-sm aspect-square ${active ? 'bg-[var(--cta-bg)]' : 'bg-[var(--border)] opacity-30'}`} />
            );
          })}

          <div className="text-left text-xs font-semibold text-[var(--text-primary)] mt-2">Writing</div>
          {Array.from({ length: 7 }).map((_, i) => {
            const dateStr = format(addDays(currentWeekStart, i), 'yyyy-MM-dd');
            const log = weekLogs.find(l => l.date === dateStr);
            const active = log?.writingOutput && log.writingOutput > 0;
            return (
              <div key={i} className={`mt-2 rounded-sm aspect-square ${active ? 'bg-[var(--text-primary)]' : 'bg-[var(--border)] opacity-30'}`} />
            );
          })}

          <div className="text-left text-xs font-semibold text-[var(--text-primary)] mt-2">Finances</div>
          {Array.from({ length: 7 }).map((_, i) => {
            const dateStr = format(addDays(currentWeekStart, i), 'yyyy-MM-dd');
            const log = weekLogs.find(l => l.date === dateStr);
            const active = log?.finances801010;
            return (
              <div key={i} className={`mt-2 rounded-sm aspect-square ${active ? 'bg-[var(--text-muted)]' : 'bg-[var(--border)] opacity-30'}`} />
            );
          })}
        </div>
      </div>

      {/* 2A: AI Weekly Brief */}
      <div className="geometric-card p-6 flex flex-col gap-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-[var(--text-primary)]" />
            <h3 className="text-[10px] font-bold text-[var(--text-muted)] uppercase tracking-widest">AI Weekly Brief</h3>
          </div>
          <Button
            onClick={generateAISummary}
            disabled={aiLoading}
            size="sm"
            className="h-8 text-xs gap-1.5 bg-[var(--cta-bg)] text-[var(--cta-fg)] hover:bg-[var(--cta-bg)]/90"
          >
            {aiLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
            {aiSummary ? 'Regenerate' : 'Generate Brief'}
          </Button>
        </div>
        {aiSummary ? (
          <div className="text-sm text-[var(--text-primary)] leading-relaxed whitespace-pre-wrap border-l-2 border-[var(--text-primary)] pl-4">
            {aiSummary}
          </div>
        ) : (
          <div className="text-sm text-[var(--text-muted)] italic py-4 text-center">
            Click "Generate Brief" for an AI-powered narrative summary of your week.
          </div>
        )}
      </div>

      {/* Trends */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="geometric-card p-6 flex flex-col gap-4">
          <div className="flex items-center justify-between mb-2">
            <div className="flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-[var(--text-muted)]" />
              <h3 className="text-[10px] font-bold text-[var(--text-muted)] uppercase tracking-widest">Weight Trend</h3>
            </div>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={weeklyAverages} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--border)" />
                <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fontSize: 10, fill: 'var(--text-muted)', fontWeight: 600 }} dy={10} />
                <YAxis domain={['dataMin - 5', 'dataMax + 5']} axisLine={false} tickLine={false} tick={{ fontSize: 10, fill: 'var(--text-muted)' }} />
                <Tooltip contentStyle={{ borderRadius: '8px', border: '1px solid var(--border)', boxShadow: 'none', fontSize: '12px' }} />
                <Line type="monotone" dataKey="Weight" name="Actual" stroke="var(--text-primary)" strokeWidth={3} dot={{ r: 4 }} activeDot={{ r: 6 }} />
                <Line type="monotone" dataKey="Projected" name="Projected" stroke="var(--text-muted)" strokeDasharray="4 4" strokeWidth={2} dot={false} />
                {plan?.bodyWeightLbs && <ReferenceLine y={plan.bodyWeightLbs} stroke="var(--text-primary)" strokeDasharray="3 3" />}
                {plan?.targetWeightLbs && <ReferenceLine y={plan.targetWeightLbs} stroke="var(--cta-bg-hover)" strokeDasharray="3 3" />}
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="geometric-card p-6 flex flex-col gap-4">
          <div className="flex items-center justify-between mb-2">
            <div className="flex items-center gap-2">
              <Flame className="w-4 h-4 text-[var(--text-muted)]" />
              <h3 className="text-[10px] font-bold text-[var(--text-muted)] uppercase tracking-widest">Caloric Intake</h3>
            </div>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={trendData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--border)" />
                <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fontSize: 10, fill: 'var(--text-muted)', fontWeight: 600 }} dy={10} />
                <YAxis axisLine={false} tickLine={false} tick={{ fontSize: 10, fill: 'var(--text-muted)' }} />
                <Tooltip cursor={{ fill: 'var(--surface-subtle)' }} contentStyle={{ borderRadius: '8px', border: '1px solid var(--border)', boxShadow: 'none', fontSize: '12px' }} />
                <Bar name="Calories" dataKey="Calories" fill="var(--text-primary)" radius={[4, 4, 0, 0]} barSize={24} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
      
    </div>
  );
}
