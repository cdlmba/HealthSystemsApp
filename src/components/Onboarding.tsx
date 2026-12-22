import React, { useState } from 'react';
import { doc, setDoc } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { WellnessPlan } from '../types';
import { generatePlan } from '../lib/planGenerator';
import { Button } from './ui/button';
import { Target, Activity, Dumbbell, CheckCircle2 } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';

interface OnboardingProps {
  user: any;
  onComplete: (plan: Partial<WellnessPlan>) => void;
}

export default function Onboarding({ user, onComplete }: OnboardingProps) {
  const [step, setStep] = useState(1);
  const [loading, setLoading] = useState(false);
  
  const [weight, setWeight] = useState(185);
  const [bodyFat, setBodyFat] = useState(18);
  const [activity, setActivity] = useState<'sedentary' | 'light' | 'active' | 'very_active'>('light');
  const [phase, setPhase] = useState<'cut' | 'maintain' | 'bulk'>('cut');

  const generatedPlan = generatePlan('male', 30, weight, bodyFat, activity, phase);

  const handleSave = async () => {
    setLoading(true);
    const fullPlan = {
      ...generatedPlan,
      userId: user.uid,
      updatedAt: new Date().toISOString(),
    };
    
    if (user.isMock) {
      localStorage.setItem(`dean_tracker_wellness_plan_${user.uid}`, JSON.stringify(fullPlan));
    } else {
      await setDoc(doc(db, 'wellnessPlans', user.uid), fullPlan, { merge: true });
    }
    
    onComplete(fullPlan);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ background: 'var(--bg)' }}>
      <div className="max-w-md w-full tsd-card p-8 relative overflow-hidden">
        <h2 className="text-[30px] leading-tight font-semibold mb-2 text-ink">
          Initialize Protocol
        </h2>
        <p className="text-base mb-6 text-ink-secondary">
          Let's establish your baseline targets.
        </p>

        <AnimatePresence mode="wait">
          {step === 1 && (
            <motion.div key="step1" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }}>
              <div className="flex flex-col gap-4">
                <div className="flex flex-col gap-1.5">
                  <label className="text-[13px] font-medium text-ink-secondary">Body Weight (lbs)</label>
                  <input
                    type="number"
                    value={weight}
                    onChange={e => setWeight(Number(e.target.value))}
                    className="h-11 px-3 text-base rounded-xl bg-field border border-hairline-strong text-ink focus:outline-none focus:border-ink-muted focus:ring-2 focus:ring-hairline transition-colors w-full"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-[13px] font-medium text-ink-secondary">Estimated Body Fat %</label>
                  <input
                    type="number"
                    value={bodyFat}
                    onChange={e => setBodyFat(Number(e.target.value))}
                    className="h-11 px-3 text-base rounded-xl bg-field border border-hairline-strong text-ink focus:outline-none focus:border-ink-muted focus:ring-2 focus:ring-hairline transition-colors w-full"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-[13px] font-medium text-ink-secondary">Daily Activity Level (excluding workouts)</label>
                  <select
                    value={activity}
                    onChange={e => setActivity(e.target.value as any)}
                    className="h-11 px-3 text-base rounded-xl bg-field border border-hairline-strong text-ink focus:outline-none focus:border-ink-muted focus:ring-2 focus:ring-hairline transition-colors w-full"
                  >
                    <option value="sedentary">Sedentary (Desk Job)</option>
                    <option value="light">Lightly Active (Walking 5k+ steps)</option>
                    <option value="active">Active (On feet all day)</option>
                    <option value="very_active">Very Active (Manual Labor)</option>
                  </select>
                </div>
                <Button size="lg" onClick={() => setStep(2)} className="mt-4 w-full">
                  Next Step
                </Button>
              </div>
            </motion.div>
          )}

          {step === 2 && (
            <motion.div key="step2" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }}>
              <div className="flex flex-col gap-4">
                <div className="flex flex-col gap-3">
                  <label className="text-[13px] font-medium text-ink-secondary">Select Your Goal</label>
                  
                  {[
                    { val: 'cut', label: 'Fat Loss (Cut)', desc: 'Caloric deficit, preserve muscle.' },
                    { val: 'maintain', label: 'Maintenance', desc: 'Hold current composition.' },
                    { val: 'bulk', label: 'Muscle Gain (Bulk)', desc: 'Slight surplus, maximize growth.' }
                  ].map(p => (
                    <button
                      key={p.val}
                      onClick={() => setPhase(p.val as any)}
                      className={`text-left p-4 min-h-[52px] rounded-xl border transition-[background-color,border-color,transform] active:scale-[0.98] ${phase === p.val ? 'border-ink bg-surface-subtle' : 'border-hairline-strong hover:bg-surface-subtle'}`}
                    >
                      <div className="font-semibold text-[15px] text-ink">{p.label}</div>
                      <div className="text-[13px] mt-1 text-ink-secondary">{p.desc}</div>
                    </button>
                  ))}
                </div>
                
                <div className="flex gap-3 mt-4">
                  <Button variant="outline" size="lg" onClick={() => setStep(1)} className="flex-1">Back</Button>
                  <Button size="lg" onClick={() => setStep(3)} className="flex-1">Generate Plan</Button>
                </div>
              </div>
            </motion.div>
          )}

          {step === 3 && (
            <motion.div key="step3" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }}>
              <div className="flex flex-col gap-6">
                <div className="grid grid-cols-2 gap-4">
                  <div className="p-4 rounded-xl bg-surface-subtle border border-hairline">
                    <div className="text-[13px] mb-1 text-ink-muted">Daily Calories</div>
                    <div className="text-xl font-semibold text-ink tabular-nums">{generatedPlan.targetCalories}</div>
                  </div>
                  <div className="p-4 rounded-xl bg-surface-subtle border border-hairline">
                    <div className="text-[13px] mb-1 text-ink-muted">Daily Protein</div>
                    <div className="text-xl font-semibold text-ink tabular-nums">{generatedPlan.targetProtein}g</div>
                  </div>
                  <div className="p-4 rounded-xl bg-surface-subtle border border-hairline">
                    <div className="text-[13px] mb-1 text-ink-muted">Training Split</div>
                    <div className="text-xl font-semibold text-ink tabular-nums">{generatedPlan.targetGymDaysPerWeek} Days</div>
                  </div>
                  <div className="p-4 rounded-xl bg-surface-subtle border border-hairline">
                    <div className="text-[13px] mb-1 text-ink-muted">Zone 2 Cardio</div>
                    <div className="text-xl font-semibold text-ink tabular-nums">{generatedPlan.zone2DaysPerWeek} Days</div>
                  </div>
                </div>

                <div className="flex gap-3">
                  <Button variant="outline" size="lg" onClick={() => setStep(2)} className="flex-1" disabled={loading}>Back</Button>
                  <Button size="lg" onClick={handleSave} disabled={loading} className="flex-1">
                    {loading ? 'Saving...' : 'Accept Protocol'}
                  </Button>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
