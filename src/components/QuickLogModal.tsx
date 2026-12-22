import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { X, ChevronRight, Check } from 'lucide-react';
import { Button } from './ui/button';

interface QuickLogData {
  morningWeight?: number;
  sleepQuality?: number;
  gymCompleted?: boolean;
  stepCount?: number;
  waterOz?: number;
  stressLevel?: number;
}

interface QuickLogModalProps {
  mode: 'morning' | 'evening';
  onClose: () => void;
  onSave: (data: QuickLogData) => void;
}

const MORNING_STEPS = [
  {
    id: 'morningWeight',
    label: 'Morning Weight',
    sub: 'Step on scale first thing, before eating',
    unit: 'lbs',
    type: 'number',
    inputMode: 'decimal' as const,
    min: 50, max: 500, step: 0.1,
  },
  {
    id: 'sleepQuality',
    label: 'Sleep Quality',
    sub: 'How did you sleep? (1 = terrible, 10 = perfect)',
    type: 'scale',
    max: 10,
  },
  {
    id: 'gymCompleted',
    label: 'Workout Planned Today?',
    sub: 'Did you hit the gym / will you today?',
    type: 'boolean',
  },
];

const EVENING_STEPS = [
  {
    id: 'stepCount',
    label: "Today's Steps",
    sub: 'Total steps from your phone or watch',
    unit: 'steps',
    type: 'number',
    inputMode: 'numeric' as const,
    min: 0, max: 100000, step: 100,
  },
  {
    id: 'waterOz',
    label: 'Water Intake',
    sub: 'Total ounces of water consumed today',
    unit: 'oz',
    type: 'number',
    inputMode: 'numeric' as const,
    min: 0, max: 300, step: 8,
  },
  {
    id: 'stressLevel',
    label: 'Stress Level',
    sub: 'How was your stress today? (1 = calm, 5 = overwhelmed)',
    type: 'scale',
    max: 5,
  },
];

export default function QuickLogModal({ mode, onClose, onSave }: QuickLogModalProps) {
  const steps = mode === 'morning' ? MORNING_STEPS : EVENING_STEPS;
  const [currentStep, setCurrentStep] = useState(0);
  const [data, setData] = useState<QuickLogData>({});
  const [done, setDone] = useState(false);

  const step = steps[currentStep];
  const isLast = currentStep === steps.length - 1;
  const progress = ((currentStep) / steps.length) * 100;

  const handleNext = () => {
    if (isLast) {
      setDone(true);
      onSave(data);
    } else {
      setCurrentStep(s => s + 1);
    }
  };

  const updateValue = (val: any) => {
    setData(prev => ({ ...prev, [step.id]: val }));
  };

  const currentVal = (data as any)[step?.id];

  return (
    <div className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center p-4" onClick={onClose}>
      <div className="absolute inset-0 bg-scrim" />
      <motion.div
        initial={{ opacity: 0, y: 60 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: 60 }}
        transition={{ duration: 0.2, ease: 'easeOut' }}
        className="relative w-full max-w-sm bg-surface-elevated border border-hairline shadow-elevated rounded-3xl p-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))] sm:pb-6"
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between mb-4">
          <div>
            <span className="text-[17px] font-semibold text-ink">
              {mode === 'morning' ? '🌅 Morning Check-In' : '🌙 Evening Check-In'}
            </span>
            <div className="w-48 h-1 bg-surface-subtle rounded-full mt-1.5 overflow-hidden">
              <motion.div
                className="h-full rounded-full bg-cta"
                animate={{ width: `${progress}%` }}
                transition={{ duration: 0.3 }}
              />
            </div>
          </div>
          <button onClick={onClose} aria-label="Close" className="w-9 h-9 flex items-center justify-center rounded-full hover:bg-surface-hover transition-colors">
            <X className="w-4 h-4 text-ink-secondary" />
          </button>
        </div>

        <AnimatePresence mode="wait">
          {done ? (
            <motion.div
              key="done"
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              className="flex flex-col items-center justify-center py-8 gap-3"
            >
              <div className="w-16 h-16 rounded-full bg-surface-subtle border border-hairline flex items-center justify-center">
                <Check className="w-8 h-8 text-success" />
              </div>
              <h3 className="text-xl font-semibold text-ink">Logged.</h3>
              <p className="text-sm text-ink-muted text-center">Protocol updated. Keep executing.</p>
              <Button onClick={onClose} size="lg" className="mt-2 px-6">
                Close
              </Button>
            </motion.div>
          ) : (
            <motion.div
              key={currentStep}
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -20 }}
              transition={{ duration: 0.15 }}
              className="flex flex-col gap-5"
            >
              <div>
                <h3 className="text-lg font-semibold text-ink">{step.label}</h3>
                <p className="text-xs text-ink-muted mt-0.5">{step.sub}</p>
              </div>

              {/* Number Input */}
              {step.type === 'number' && (
                <div className="flex flex-col gap-2">
                  <input
                    type="number"
                    inputMode={step.inputMode}
                    value={currentVal ?? ''}
                    onChange={e => updateValue(e.target.value === '' ? undefined : Number(e.target.value))}
                    placeholder="—"
                    className="gym-input text-2xl h-16"
                    autoFocus
                  />
                  {step.unit && (
                    <span className="text-center text-xs font-semibold text-ink-muted">{step.unit}</span>
                  )}
                </div>
              )}

              {/* Scale (1–N) */}
              {step.type === 'scale' && (
                <div className="grid grid-cols-5 gap-2">
                  {Array.from({ length: step.max! }, (_, i) => i + 1).map(n => (
                    <button
                      key={n}
                      onClick={() => updateValue(n)}
                      className={`h-12 rounded-xl text-sm font-semibold border transition-[background-color,border-color,transform] active:scale-[0.98] ${
                        currentVal === n
                          ? 'bg-cta text-cta-fg border-cta'
                          : 'text-ink border-hairline-strong hover:bg-surface-subtle'
                      }`}
                    >
                      {n}
                    </button>
                  ))}
                </div>
              )}

              {/* Boolean */}
              {step.type === 'boolean' && (
                <div className="grid grid-cols-2 gap-3">
                  {[{ val: true, label: '✅ Yes' }, { val: false, label: '⏭ Skip' }].map(({ val, label }) => (
                    <button
                      key={String(val)}
                      onClick={() => updateValue(val)}
                      className={`h-14 rounded-xl text-sm font-semibold border transition-[background-color,border-color,transform] active:scale-[0.98] ${
                        currentVal === val
                          ? 'bg-cta text-cta-fg border-cta'
                          : 'text-ink border-hairline-strong hover:bg-surface-subtle'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              )}

              <div className="flex gap-3 mt-2">
                {currentStep > 0 && (
                  <Button variant="outline" size="lg" onClick={() => setCurrentStep(s => s - 1)} className="flex-1">
                    Back
                  </Button>
                )}
                <Button
                  onClick={handleNext}
                  size="lg"
                  className="flex-1 gap-2"
                >
                  {isLast ? 'Save Log' : (
                    <>Next <ChevronRight className="w-4 h-4" /></>
                  )}
                </Button>
              </div>

              <div className="text-center text-xs text-ink-muted">
                {currentStep + 1} of {steps.length}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>
    </div>
  );
}
