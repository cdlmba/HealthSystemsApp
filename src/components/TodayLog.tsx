import React, { useEffect, useState } from 'react';
import { collection, query, where, onSnapshot, doc, setDoc } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { HealthLog, DailyFoodLog, WellnessPlan } from '../types';
import { format, startOfWeek, addDays, isSameDay, parseISO } from 'date-fns';
import { HealthLogSchema } from '../lib/schemas';
import { toast } from 'sonner';
import { Checkbox } from './ui/checkbox';
import { UtensilsCrossed, ChevronLeft, ChevronRight, LayoutGrid, Calendar1, Flame, Droplets, Beef, Wheat, Sun, Moon } from 'lucide-react';
import MealLogModal from './MealLogModal';
import QuickLogModal from './QuickLogModal';
import { motion, AnimatePresence } from 'motion/react';

const METRIC_GROUPS = [
  {
    category: 'Body',
    metrics: [
      { id: 'morningWeight', label: 'Morning Weight (lbs)', type: 'number', aggregation: 'avg', target: 'Monitor' },
    ]
  },
  {
    category: 'Nutrition',
    metrics: [
      { id: '__food_calories', label: 'Calories', type: 'food', aggregation: 'avg', target: 'vs Plan' },
      { id: '__food_protein', label: 'Protein (g)', type: 'food', aggregation: 'avg', target: 'vs Plan' },
      { id: '__food_fat', label: 'Fat (g)', type: 'food', aggregation: 'avg', target: 'vs Plan' },
      { id: '__food_netCarbs', label: 'Net Carbs (g)', type: 'food', aggregation: 'avg', target: 'vs Plan' },
      { id: 'waterOz', label: 'Water (oz)', type: 'number', aggregation: 'avg', target: '80+' },
    ]
  },
  {
    category: 'Activity',
    metrics: [
      { id: 'stepCount', label: 'Daily Steps', type: 'number', aggregation: 'avg', target: '8,000+' },
      { id: 'zone2Minutes', label: 'Zone 2 Cardio (min)', type: 'number', aggregation: 'sum', target: '30+' },
    ]
  },
  {
    category: 'Recovery',
    metrics: [
      { id: 'sleepQuality', label: 'Sleep Quality (1-10)', type: 'number', aggregation: 'avg', target: '8+' },
      { id: 'bedtime', label: 'Bedtime', type: 'time', aggregation: 'none', target: 'Protocol' },
      { id: 'wakeTime', label: 'Wake Time', type: 'time', aggregation: 'none', target: 'Protocol' },
      { id: 'stressLevel', label: 'Stress Level (1-5)', type: 'number', aggregation: 'avg', target: '< 3' },
    ]
  },
  {
    category: 'Training',
    metrics: [
      { id: 'gymCompleted', label: 'Workout Completed', type: 'boolean', aggregation: 'sum', target: '3-4/wk' },
      { id: 'workoutSessionId', label: 'Session Logged', type: 'boolean', aggregation: 'sum', target: 'Tracked' },
    ]
  },
  {
    category: 'MarginReset (Ghost Dad)',
    metrics: [
      { id: 'homeBy515', label: 'Home by 5:15', type: 'boolean', aggregation: 'sum', target: 'Daily' },
      { id: 'eatingWindowAdherence', label: '14/10 Window', type: 'boolean', aggregation: 'sum', target: 'Daily' },
      { id: 'spiritualRhythm', label: 'Spiritual Rhythm', type: 'boolean', aggregation: 'sum', target: 'Daily' },
      { id: 'finances801010', label: '80/10/10 Budget', type: 'boolean', aggregation: 'sum', target: 'Daily' },
      { id: 'writingOutput', label: 'Writing Output (words)', type: 'number', aggregation: 'sum', target: '2500/wk' },
      { id: 'dailyCalls', label: 'Relational Calls', type: 'number', aggregation: 'sum', target: 'Daily' },
    ]
  }
];

export default function TodayLog({ user, plan }: { user: any, plan: any }) {
  const [logs, setLogs] = useState<HealthLog[]>([]);
  const [foodLogs, setFoodLogs] = useState<DailyFoodLog[]>([]);
  // Week view vs Day view state
  const [viewMode, setViewMode] = useState<'day' | 'week'>('day');
  const [currentWeekStart, setCurrentWeekStart] = useState(startOfWeek(new Date(), { weekStartsOn: 1 }));
  const [selectedDate, setSelectedDate] = useState<Date>(new Date());
  const [mealModalDate, setMealModalDate] = useState<Date | null>(null);
  const [quickLogMode, setQuickLogMode] = useState<'morning' | 'evening' | null>(null);

  // Load health logs
  useEffect(() => {
    if (!user) return;
    if (user.isMock) {
      const storageKey = `dean_tracker_logs_v2_${user.uid}`;
      const savedLogs = localStorage.getItem(storageKey);
      if (savedLogs) setLogs(JSON.parse(savedLogs));
      return;
    }
    const q = query(collection(db, 'healthLogs'), where('userId', '==', user.uid));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      setLogs(snapshot.docs.map(d => ({ id: d.id, ...d.data() } as HealthLog)));
    });
    return () => unsubscribe();
  }, [user, currentWeekStart]);

  // Load food logs
  useEffect(() => {
    if (!user) return;
    if (user.isMock) {
      const key = `dean_tracker_food_logs_${user.uid}`;
      const loadFood = () => {
        const raw = localStorage.getItem(key);
        if (raw) setFoodLogs(JSON.parse(raw));
      };
      loadFood();
      const interval = setInterval(loadFood, 1500);
      return () => clearInterval(interval);
    }
    const q = query(collection(db, 'foodLogs'), where('userId', '==', user.uid));
    const unsub = onSnapshot(q, snap => {
      setFoodLogs(snap.docs.map(d => ({ id: d.id, ...d.data() } as DailyFoodLog)));
    });
    return () => unsub();
  }, [user, currentWeekStart]);

  const days = Array.from({ length: 7 }).map((_, i) => addDays(currentWeekStart, i));

  const getLogForDay = (date: Date) =>
    logs.find(log => isSameDay(parseISO(log.date), date));

  const getFoodLogForDay = (date: Date) =>
    foodLogs.find(l => l.date === format(date, 'yyyy-MM-dd'));

  const updateLog = async (date: Date, field: string, value: any) => {
    if (!user) return;
    const dateStr = format(date, 'yyyy-MM-dd');
    const existingLog = getLogForDay(date);
    const docId = existingLog?.id || `${user.uid}_${dateStr}`;
    const updatedData = { 
      notes: null,
      ...existingLog, 
      [field]: value, 
      date: dateStr, 
      userId: user.uid 
    };

    try {
      HealthLogSchema.parse(updatedData);
    } catch (error: any) {
      toast.error('Validation failed: ' + error.message);
      return;
    }

    if (user.isMock) {
      const storageKey = `dean_tracker_logs_v2_${user.uid}`;
      const savedLogs = localStorage.getItem(storageKey);
      let list: HealthLog[] = savedLogs ? JSON.parse(savedLogs) : [];
      const idx = list.findIndex(l => l.date === dateStr);
      if (idx >= 0) {
        list[idx] = { ...list[idx], ...updatedData };
      } else {
        list.push(updatedData);
      }
      localStorage.setItem(storageKey, JSON.stringify(list));
      setLogs(list);
      return;
    }
    try {
      await setDoc(doc(db, 'healthLogs', docId), updatedData, { merge: true });
      toast.success('Log updated');
    } catch (error: any) {
      toast.error('Failed to update log: ' + error.message);
    }
  };

  const saveFoodLog = (foodLog: DailyFoodLog) => {
    if (!user) return;
    const key = `dean_tracker_food_logs_${user.uid}`;
    const raw = localStorage.getItem(key);
    let list: DailyFoodLog[] = raw ? JSON.parse(raw) : [];
    const idx = list.findIndex(l => l.date === foodLog.date);
    if (idx >= 0) list[idx] = foodLog;
    else list.push(foodLog);
    
    localStorage.setItem(key, JSON.stringify(list));
    setFoodLogs(list);
    if (!user.isMock) {
      const docId = `${user.uid}_${foodLog.date}`;
      setDoc(doc(db, 'foodLogs', docId), foodLog, { merge: true });
    }
  };

  const calculateAggregation = (metricId: string, aggregation: string) => {
    if (metricId.startsWith('__food_')) return '—';
    const weekLogs = days.map(d => getLogForDay(d)).filter(Boolean) as HealthLog[];
    if (!weekLogs.length) return '—';
    const values = weekLogs.map(log => (log as any)[metricId]).filter(v => v !== undefined && v !== null);
    if (!values.length) return '—';
    if (aggregation === 'avg') {
      const sum = values.reduce((a, b) => a + Number(b), 0);
      return (sum / values.length).toFixed(1);
    } else if (aggregation === 'sum') {
      return values.reduce((a, b) => a + (typeof b === 'boolean' ? (b ? 1 : 0) : Number(b)), 0);
    }
    return '—';
  };

  const getFoodAggregation = (subKey: 'calories' | 'protein' | 'fat' | 'netCarbs') => {
    const vals = days.map(d => getFoodLogForDay(d)?.totals[subKey] || 0).filter(v => v > 0);
    if (!vals.length) return '—';
    return Math.round(vals.reduce((a, b) => a + b, 0) / vals.length);
  };

  const DAY_KEYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;

  // Render Day View
  const renderDayView = () => {
    const log = getLogForDay(selectedDate);
    const foodLog = getFoodLogForDay(selectedDate);
    const dayKey = DAY_KEYS[selectedDate.getDay() === 0 ? 6 : selectedDate.getDay() - 1];
    const plannedWorkout = plan.workoutSplit?.[dayKey];

    // Compute eating window countdown
    let eatingWindowCountdown = null;
    if (plan.eatingWindowEnd && isSameDay(selectedDate, new Date())) {
      const now = new Date();
      const [endHour, endMin] = plan.eatingWindowEnd.split(':').map(Number);
      const endTime = new Date();
      endTime.setHours(endHour, endMin, 0, 0);
      
      const diffMs = endTime.getTime() - now.getTime();
      if (diffMs > 0 && diffMs < 14 * 60 * 60 * 1000) { // arbitrary threshold to only show when window is open
        const hours = Math.floor(diffMs / (1000 * 60 * 60));
        const mins = Math.floor((diffMs % (1000 * 60 * 60)) / (1000 * 60));
        eatingWindowCountdown = `${hours}h ${mins}m remaining`;
      } else if (diffMs <= 0) {
        eatingWindowCountdown = 'Window Closed (Fasting)';
      }
    }

    return (
      <div className="flex flex-col gap-5 animate-in fade-in slide-in-from-bottom-2 duration-300">

        {/* Eating Window Countdown */}
        {eatingWindowCountdown && (
          <div className="flex items-center justify-between min-h-[52px] px-4 rounded-2xl border border-hairline bg-surface">
            <span className="text-[15px] font-semibold text-ink">
              Eating Window
            </span>
            <span className="text-[13px] text-ink-secondary tabular-nums">{eatingWindowCountdown}</span>
          </div>
        )}

        {/* Quick Log Buttons */}
        <div className="grid grid-cols-2 gap-2">
          <button
            onClick={() => setQuickLogMode('morning')}
            className="flex items-center justify-center gap-2 h-11 rounded-xl border border-hairline-strong hover:bg-surface-subtle active:scale-[0.98] transition-[background-color,transform] text-sm font-medium text-ink"
          >
            <Sun className="w-4 h-4 text-ink-muted" strokeWidth={1.75} />
            Morning Log
          </button>
          <button
            onClick={() => setQuickLogMode('evening')}
            className="flex items-center justify-center gap-2 h-11 rounded-xl border border-hairline-strong hover:bg-surface-subtle active:scale-[0.98] transition-[background-color,transform] text-sm font-medium text-ink"
          >
            <Moon className="w-4 h-4 text-ink-muted" strokeWidth={1.75} />
            Evening Log
          </button>
        </div>
        
        {/* Date Strip */}
        <div className="flex items-center justify-between overflow-x-auto pb-2 -mx-4 px-4 sticky top-0 z-20 bg-canvas border-b border-hairline pt-2">
          {days.map((day) => (
            <button
              key={day.toISOString()}
              onClick={() => setSelectedDate(day)}
              className={`day-chip ${isSameDay(day, new Date()) ? 'today-chip' : ''} ${isSameDay(day, selectedDate) ? 'selected-chip' : ''}`}
            >
              <span className="text-xs">{format(day, 'EEE')}</span>
              <span className="text-sm font-semibold">{format(day, 'd')}</span>
            </button>
          ))}
        </div>

        {/* Highlight if there's a workout planned */}
        {plannedWorkout && plannedWorkout !== 'Rest' && (
          <div className="bg-surface border border-hairline rounded-2xl min-h-[52px] px-4 flex justify-between items-center">
            <span className="text-[13px] text-ink-muted">Today's Workout</span>
            <span className="text-sm font-semibold text-ink">{plannedWorkout}</span>
          </div>
        )}

        {/* Metric Cards */}
        {METRIC_GROUPS.map((group) => (
          <div key={group.category} className="metric-card">
            <div className="section-header">
              <div className="section-header-dot" />
              {group.category}
            </div>

            <div className="flex flex-col gap-3 mt-1">
              {group.metrics.map(metric => {
                const val = log ? (log as any)[metric.id] : undefined;
                
                // Nutrition (Food logs)
                if (metric.type === 'food') {
                  if (metric.id === '__food_calories') {
                    // special card for food log button
                    const macros = foodLog?.totals || { calories: 0, protein: 0, fat: 0, netCarbs: 0 };
                    return (
                      <div key={metric.id} className="bg-surface rounded-xl border border-hairline p-4 flex flex-col gap-4 mt-2">
                        <div className="flex justify-between items-center">
                          <span className="text-xs font-semibold text-ink-secondary">Nutrition Progress</span>
                          <span className="text-xl font-semibold">{macros.calories} <span className="text-xs font-semibold text-ink-secondary">/ {plan.targetCalories || 2000} kcal</span></span>
                        </div>
                        
                        <div className="w-full bg-surface-subtle h-2 rounded-full overflow-hidden -mt-2 mb-2">
                          <div className={`h-full transition-all ${macros.calories > (plan.targetCalories || 2000) ? 'bg-danger' : 'bg-cta'}`} style={{ width: `${Math.min(100, (macros.calories / (plan.targetCalories || 2000)) * 100)}%` }} />
                        </div>

                        <div className="grid gap-3">
                          <div className="flex flex-col gap-1.5">
                            <div className="flex justify-between items-center text-xs font-semibold">
                              <span className="text-ink">Protein</span>
                              <span className="text-ink-secondary">{macros.protein} / {plan.targetProtein || 150}g</span>
                            </div>
                            <div className="w-full bg-surface-subtle h-1.5 rounded-full overflow-hidden">
                              <div className="h-full bg-cta transition-all" style={{ width: `${Math.min(100, (macros.protein / (plan.targetProtein || 150)) * 100)}%` }} />
                            </div>
                          </div>
                          
                          <div className="flex flex-col gap-1.5">
                            <div className="flex justify-between items-center text-xs font-semibold">
                              <span className="text-ink">Fat</span>
                              <span className="text-ink-secondary">{macros.fat} / {plan.targetFat || 70}g</span>
                            </div>
                            <div className="w-full bg-surface-subtle h-1.5 rounded-full overflow-hidden">
                              <div className="h-full bg-cta transition-all" style={{ width: `${Math.min(100, (macros.fat / (plan.targetFat || 70)) * 100)}%` }} />
                            </div>
                          </div>
                          
                          <div className="flex flex-col gap-1.5">
                            <div className="flex justify-between items-center text-xs font-semibold">
                              <span className="text-ink-secondary">Net Carbs</span>
                              <span className="text-ink-secondary">{macros.netCarbs} / {plan.targetNetCarbs || 100}g</span>
                            </div>
                            <div className="w-full bg-surface-subtle h-1.5 rounded-full overflow-hidden">
                              <div className="h-full bg-ink-secondary transition-all" style={{ width: `${Math.min(100, (macros.netCarbs / (plan.targetNetCarbs || 100)) * 100)}%` }} />
                            </div>
                          </div>
                        </div>
                        <button
                          onClick={() => setMealModalDate(selectedDate)}
                          className="mt-2 w-full flex items-center justify-center gap-2 bg-cta hover:bg-cta-hover text-cta-fg h-11 rounded-xl font-semibold text-sm transition-[background-color,transform] active:scale-[0.98]"
                        >
                          <UtensilsCrossed className="w-4 h-4" /> Log Food
                        </button>
                      </div>
                    );
                  }
                  return null; // hide the other food metrics since they are grouped above
                }

                // Boolean toggle
                if (metric.type === 'boolean') {
                  return (
                    <button
                      key={metric.id}
                      onClick={() => updateLog(selectedDate, metric.id, !val)}
                      className={`bool-btn ${val ? 'bool-on' : ''}`}
                    >
                      <div className={`w-5 h-5 rounded flex items-center justify-center border ${val ? 'bg-cta border-cta text-cta-fg' : 'border-hairline-strong'}`}>
                        {val && <svg width="12" height="12" viewBox="0 0 12 12" fill="none"><path d="M10 3L4.5 8.5L2 6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/></svg>}
                      </div>
                      {metric.label}
                    </button>
                  );
                }

                // Time input
                if (metric.type === 'time') {
                  return (
                    <div key={metric.id} className="flex flex-col gap-1.5">
                      <label className="text-xs font-semibold text-ink">{metric.label}</label>
                      <input
                        type="time"
                        value={val || ''}
                        onChange={e => updateLog(selectedDate, metric.id, e.target.value || null)}
                        className="gym-input"
                      />
                    </div>
                  );
                }

                if (metric.id === 'stressLevel' || metric.id === 'sleepQuality') {
                  const maxVal = metric.id === 'stressLevel' ? 5 : 10;
                  const options = Array.from({ length: maxVal }, (_, i) => i + 1);
                  return (
                    <div key={metric.id} className="flex flex-col gap-2 mt-1">
                      <label className="text-xs font-semibold text-ink">{metric.label}</label>
                      <div className="flex gap-2 items-center overflow-x-auto pb-2 -mx-1 px-1 snap-x">
                        {options.map(opt => (
                          <button
                            key={opt}
                            className={`rir-btn shrink-0 w-12 h-12 snap-center ${val === opt ? 'selected' : ''}`}
                            onClick={() => updateLog(selectedDate, metric.id, opt)}
                          >
                            {opt}
                          </button>
                        ))}
                        <input
                          type="number"
                          inputMode="decimal"
                          className="rir-btn shrink-0 w-16 h-12 text-center bg-surface text-sm font-semibold snap-center"
                          placeholder="+"
                          value={(val !== undefined && val !== null && !options.includes(val)) ? val : ''}
                          onChange={e => updateLog(selectedDate, metric.id, e.target.value === '' ? null : Number(e.target.value))}
                        />
                      </div>
                    </div>
                  );
                }

                // Default Number Input
                return (
                  <div key={metric.id} className="flex flex-col gap-1.5 mt-1">
                    <label className="text-xs font-semibold text-ink">{metric.label}</label>
                    <input
                      type="number"
                      inputMode="decimal"
                      value={val !== undefined && val !== null ? val : ''}
                      onChange={e => updateLog(selectedDate, metric.id, e.target.value === '' ? null : Number(e.target.value))}
                      placeholder="—"
                      className="gym-input"
                    />
                  </div>
                );
              })}
            </div>
          </div>
        ))}
        
        {/* Notes */}
        <div className="metric-card mb-4">
          <div className="section-header">
            <div className="section-header-dot" />
            Daily Notes
          </div>
          <textarea
            placeholder="Record exceptions, high energy, crashes..."
            value={log?.notes || ''}
            onChange={e => updateLog(selectedDate, 'notes', e.target.value)}
            className="w-full min-h-[100px] p-3 rounded-xl bg-surface border border-hairline focus:border-ink-muted focus:outline-none resize-y text-sm font-medium transition-colors"
          />
        </div>
      </div>
    );
  };

  // Render Week View (Desktop style spreadsheet)
  const renderWeekView = () => {
    return (
      <div className="tsd-card flex flex-col overflow-x-auto min-w-[800px] animate-in fade-in">
        {/* Grid Header */}
        <div className="grid grid-cols-[200px_repeat(7,1fr)_80px] grid-header border-b border-hairline">
          <div className="p-3 border-r border-hairline flex items-center text-xs font-semibold">Metric</div>
          {days.map((day, idx) => {
            const dayKey = DAY_KEYS[idx];
            const plannedWorkout = plan.workoutSplit?.[dayKey];
            return (
              <div key={day.toISOString()} className={`p-2 text-center border-r border-hairline ${idx === 6 ? 'bg-transparent text-danger' : ''}`}>
                <span className="font-semibold text-xs block">{format(day, 'EEE')}</span>
                <div className="text-xs font-medium opacity-60 mt-0.5">{format(day, 'MMM d')}</div>
                {plannedWorkout && (
                  <div className="mt-1 text-xs font-semibold text-ink-secondary truncate leading-tight mx-auto max-w-[80%]">
                    {plannedWorkout}
                  </div>
                )}
              </div>
            );
          })}
          <div className="p-3 text-center bg-surface-subtle text-ink font-semibold flex items-center justify-center text-xs">Wk Avg</div>
        </div>

        {/* Metric Rows */}
        <div className="flex-1 flex flex-col divide-y divide-hairline text-sm">
          {METRIC_GROUPS.map((group) => (
            <React.Fragment key={group.category}>
              <div className="bg-surface px-4 py-2 text-xs font-semibold text-ink border-y border-hairline">
                {group.category}
              </div>

              {group.metrics.map((metric) => (
                <div key={metric.id} className="grid grid-cols-[200px_repeat(7,1fr)_80px] items-stretch min-h-[44px] hover:bg-surface-hover transition-colors">
                  <div className="px-4 py-2 font-medium flex flex-col justify-center border-r border-hairline text-xs">
                    {metric.label}
                  </div>

                  {days.map((day) => {
                    const log = getLogForDay(day);
                    const foodLog = getFoodLogForDay(day);
                    const val = log ? (log as any)[metric.id] : undefined;

                    if (metric.type === 'food') {
                      const subKey = metric.id.replace('__food_', '') as 'calories' | 'protein' | 'fat' | 'netCarbs';
                      const foodVal = foodLog?.totals[subKey];
                      return (
                        <div key={day.toISOString()} className="flex flex-col items-center justify-center border-r border-hairline gap-0.5 py-1 px-1">
                          {foodVal !== undefined && foodVal > 0 ? (
                            <span className="text-xs font-semibold text-ink">{foodVal}</span>
                          ) : (
                            <span className="text-xs opacity-30">—</span>
                          )}
                        </div>
                      );
                    }

                    if (metric.type === 'boolean') {
                      return (
                        <div key={day.toISOString()} className="flex justify-center items-center border-r border-hairline">
                          <Checkbox checked={val || false} onCheckedChange={checked => updateLog(day, metric.id, checked)} className="h-4 w-4" />
                        </div>
                      );
                    }

                    if (metric.type === 'time') {
                      return (
                        <div key={day.toISOString()} className="flex justify-center items-center border-r border-hairline">
                          <input
                            type="time"
                            value={val || ''}
                            onChange={e => updateLog(day, metric.id, e.target.value || null)}
                            className="w-full text-center text-xs bg-transparent focus:outline-none"
                          />
                        </div>
                      );
                    }

                    return (
                      <div key={day.toISOString()} className="flex justify-center items-center border-r border-hairline">
                        <input
                          type="number"
                          value={val !== undefined && val !== null ? val : ''}
                          onChange={e => updateLog(day, metric.id, e.target.value === '' ? null : Number(e.target.value))}
                          placeholder="–"
                          className="w-full text-center text-xs bg-transparent focus:outline-none"
                        />
                      </div>
                    );
                  })}

                  <div className="text-center font-semibold bg-surface flex items-center justify-center text-xs border-l border-hairline">
                    {metric.type === 'food'
                      ? getFoodAggregation(metric.id.replace('__food_', '') as any)
                      : metric.aggregation === 'none'
                      ? '—'
                      : calculateAggregation(metric.id, metric.aggregation)}
                  </div>
                </div>
              ))}
            </React.Fragment>
          ))}
        </div>
      </div>
    );
  };

  return (
    <div className="flex flex-col h-full relative">
      {/* Top Header - View Toggle & Week Nav */}
      <div className="flex items-center justify-between pb-4 mb-2">
        <div className="flex bg-surface-subtle border border-hairline p-1 rounded-xl">
          <button
            onClick={() => setViewMode('day')}
            className={`flex items-center justify-center px-4 h-9 rounded-lg text-[13px] font-medium transition-colors ${viewMode === 'day' ? 'bg-segment-active text-ink shadow-[0_0_0_1px_var(--border)]' : 'text-ink-muted hover:text-ink'}`}
          >
            <Calendar1 className="w-3.5 h-3.5 mr-1.5" /> Day
          </button>
          <button
            onClick={() => setViewMode('week')}
            className={`flex items-center justify-center px-4 h-9 rounded-lg text-[13px] font-medium transition-colors ${viewMode === 'week' ? 'bg-segment-active text-ink shadow-[0_0_0_1px_var(--border)]' : 'text-ink-muted hover:text-ink'}`}
          >
            <LayoutGrid className="w-3.5 h-3.5 mr-1.5" /> Week
          </button>
        </div>

        {viewMode === 'week' && (
          <div className="flex items-center gap-2 bg-surface p-1 rounded-xl border border-hairline">
            <button onClick={() => setCurrentWeekStart(prev => addDays(prev, -7))} className="w-9 h-9 flex items-center justify-center rounded-full text-ink-secondary hover:bg-surface-hover transition-colors"><ChevronLeft className="w-4 h-4" /></button>
            <span className="text-[13px] font-medium px-2 tabular-nums">{format(currentWeekStart, 'MMM d')} – {format(addDays(currentWeekStart, 6), 'd')}</span>
            <button onClick={() => setCurrentWeekStart(prev => addDays(prev, 7))} className="w-9 h-9 flex items-center justify-center rounded-full text-ink-secondary hover:bg-surface-hover transition-colors"><ChevronRight className="w-4 h-4" /></button>
          </div>
        )}
      </div>

      <AnimatePresence mode="wait">
        {viewMode === 'day' ? renderDayView() : renderWeekView()}
      </AnimatePresence>

      {/* Meal Log Modal */}
      {mealModalDate && (
        <MealLogModal
          open={!!mealModalDate}
          onOpenChange={open => !open && setMealModalDate(null)}
          date={mealModalDate}
          existingLog={getFoodLogForDay(mealModalDate) || null}
          onSave={saveFoodLog}
          userId={user.uid}
          targets={{
            calories: plan.targetCalories || 2000,
            protein: plan.targetProtein || 160,
            fat: plan.targetFat || 80,
            netCarbs: plan.targetNetCarbs || 50,
          }}
        />
      )}

      {/* Quick Log Modal */}
      <AnimatePresence>
        {quickLogMode && (
          <QuickLogModal
            mode={quickLogMode}
            onClose={() => setQuickLogMode(null)}
            onSave={async (data) => {
              // Merge all quick-log fields into today's log
              for (const [field, value] of Object.entries(data)) {
                if (value !== undefined) {
                  await updateLog(selectedDate, field, value);
                }
              }
              toast.success(`${quickLogMode === 'morning' ? 'Morning' : 'Evening'} log saved!`);
              setQuickLogMode(null);
            }}
          />
        )}
      </AnimatePresence>
    </div>
  );
}
