import React, { useEffect, useState, useRef } from 'react';
import { collection, query, where, onSnapshot } from 'firebase/firestore';
import { db, auth } from '../lib/firebase';
import { HealthLog } from '../types';
import { startOfWeek, addDays, parseISO, format } from 'date-fns';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { ScrollArea } from './ui/scroll-area';
import { 
  Activity, 
  Terminal, 
  Send, 
  Sparkles, 
  ShieldAlert, 
  CheckCircle2, 
  TrendingUp, 
  Flame, 
  MessageSquare,
  ArrowRight,
  RefreshCw
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';

// Systems Coach Persona Instruction
const COACH_SYSTEM_INSTRUCTION = `You are a disciplined systems coach helping Christopher execute his Dean Tracker vision (Health + MarginReset). You are direct, encouraging, and data-driven. Always reference his goals: 14/10 eating window, gym days, chair stand progress, writing output, 80/10/10 finances, spiritual rhythm, daily calls, etc. Keep your tone direct, punchy, tactical, and highly disciplined. Do not use corporate speak.`;

interface Message {
  role: 'user' | 'coach';
  text: string;
  timestamp: Date;
}

export default function SystemsCoach({ user }: { user: any }) {
  const [logs, setLogs] = useState<HealthLog[]>([]);
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [isTyping, setIsTyping] = useState(false);
  const [currentWeekStart] = useState(startOfWeek(new Date(), { weekStartsOn: 1 }));
  const scrollContainerRef = useRef<HTMLDivElement>(null);

  // Fetch Christopher's health logs
  useEffect(() => {
    if (!user) return;

    if (user.isMock) {
      const storageKey = `dean_tracker_logs_v2_${user.uid}`;
      const loadLogs = () => {
        const savedLogs = localStorage.getItem(storageKey);
        if (savedLogs) {
          setLogs(JSON.parse(savedLogs));
        }
      };

      loadLogs();

      // Listen for local changes to keep tabs synchronized in real-time
      const handleStorageChange = () => {
        loadLogs();
      };
      window.addEventListener('storage', handleStorageChange);
      const interval = setInterval(loadLogs, 1000);

      return () => {
        window.removeEventListener('storage', handleStorageChange);
        clearInterval(interval);
      };
    }

    const q = query(
      collection(db, 'healthLogs'),
      where('userId', '==', user.uid)
    );
    const unsubscribe = onSnapshot(q, (snapshot) => {
      setLogs(snapshot.docs.map(doc => doc.data() as HealthLog));
    });
    return () => unsubscribe();
  }, [user, currentWeekStart]);

  const weekLogs = logs.filter(log => {
    const logDate = parseISO(log.date);
    return logDate >= currentWeekStart && logDate < addDays(currentWeekStart, 7);
  });

  // Calculate metrics for current week
  const getSum = (field: keyof HealthLog) => {
    return weekLogs.filter(log => log[field] === true).length;
  };

  const getAvg = (field: keyof HealthLog) => {
    const values = weekLogs.map(log => log[field]).filter(v => typeof v === 'number') as number[];
    if (values.length === 0) return 0;
    return values.reduce((a, b) => a + b, 0) / values.length;
  };

  const getNumberSum = (field: keyof HealthLog) => {
    const values = weekLogs.map(log => log[field]).filter(v => typeof v === 'number') as number[];
    return values.reduce((a, b) => a + b, 0);
  };

  const gymDays = getSum('gymCompleted');
  const eatingWindowCount = getSum('eatingWindowAdherence');
  const writingOutput = getNumberSum('writingOutput');
  const spiritualDays = getSum('spiritualRhythm');
  const financialDays = getSum('finances801010');
  const relationalCalls = getNumberSum('dailyCalls');
  const chairStandEase = getAvg('chairStandEase');
  const sleepAvg = getAvg('sleepQuality');

  // Trigger welcome message on load
  useEffect(() => {
    if (messages.length === 0) {
      setMessages([
        {
          role: 'coach',
          text: `Systems Coach active, Christopher. Dean Tracker protocol: Health + MarginReset is loaded.\n\nI have compiled your performance telemetry. Gym sessions completed: ${gymDays}/3, Eating window adherence: ${eatingWindowCount}/7 days, Writing output: ${writingOutput} words, 80/10/10 financial alignment: ${financialDays}/7 check-ins. Daily relational calls: ${relationalCalls}.\n\nState your system variance or request a diagnostic below. Measure → Adjust → Improve. Let's go.`,
          timestamp: new Date()
        }
      ]);
    }
  }, [logs]);

  // Autoscroll chat
  useEffect(() => {
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, isTyping]);

  // Generate automated systems coaching response
  const generateSimulatedCoachResponse = (queryText: string): string => {
    const query = queryText.toLowerCase();

    // 14/10 Eating Window
    if (query.includes('eat') || query.includes('fast') || query.includes('window') || query.includes('diet') || query.includes('eggs')) {
      const windowPercent = Math.round((eatingWindowCount / 7) * 100);
      let feedback = `Your 14/10 eating window adherence is at ${eatingWindowCount}/7 days (${windowPercent}%). `;
      if (windowPercent < 80) {
        feedback += `Christopher, this is a system leak. Fasting for 14 hours and feeding for 10 is your biological baseline. Close the kitchen by 7:30 PM tonight, and wait until 9:30 AM for your egg meal. No exceptions.`;
      } else {
        feedback += `Excellent control on the eating window. You are defending the biological perimeter. Keep the 9:30 AM Egg meal structured, and eat until you are 80% full.`;
      }
      return feedback;
    }

    // Gym / Training / Chair Stand
    if (query.includes('gym') || query.includes('workout') || query.includes('train') || query.includes('chair') || query.includes('stand') || query.includes('mobility')) {
      let feedback = `Gym sessions logged: ${gymDays}/3 days. Chair stand ease: ${chairStandEase.toFixed(1)}/10. `;
      if (gymDays < 3) {
        feedback += `You are below threshold. Gym day protocol is 3-4 days a week. Building physical resilience directly fuels cognitive margin. Get the sit-to-stands done, and focus on fast, explosive mobility drills today.`;
      } else {
        feedback += `Strength protocols are on track. Daily mobility checks show active maintenance. If you did fasted training, review your fasted gym energy logs. Keep executing.`;
      }
      return feedback;
    }

    // Writing / Focus / MarginReset
    if (query.includes('write') || query.includes('output') || query.includes('word') || query.includes('focus') || query.includes('margin')) {
      let feedback = `Total writing output tracked: ${writingOutput} words. `;
      if (writingOutput < 2500) {
        feedback += `You are lagging on your core writing margin. Christopher, writing is the manifest of your intellectual leverage. Block 45 minutes of quiet time at the desk. Shut down notifications. Put the words on the screen. Let's go.`;
      } else {
        feedback += `Good volume. Output of ${writingOutput} words is solid. Ensure this writing margin translates directly to high-authority communication assets. Don't slow down.`;
      }
      return feedback;
    }

    // Finances / 80/10/10
    if (query.includes('finance') || query.includes('money') || query.includes('budget') || query.includes('80/10/10') || query.includes('allocation')) {
      let feedback = `80/10/10 budget check-ins: ${financialDays}/7. `;
      if (financialDays < 7) {
        feedback += `Daily financial alignment check is missing or incomplete. You must protect the margins: 80% expenses, 10% saving/investing, 10% tithing/giving. Treat this with extreme accounting discipline. Log it today.`;
      } else {
        feedback += `100% adherence to 80/10/10 framework this week. Excellent job defending capital structural boundaries.`;
      }
      return feedback;
    }

    // Spiritual / Spiritual Rhythm
    if (query.includes('spirit') || query.includes('meditation') || query.includes('quiet') || query.includes('prayer')) {
      let feedback = `Spiritual rhythm adherence: ${spiritualDays}/7 days. `;
      if (spiritualDays < 6) {
        feedback += `Your alignment window is slipping. Relational, intellectual, and physical stamina requires quiet, grounded meditation or scripture study. Lock in a 15-minute quiet margin tomorrow before checking any emails.`;
      } else {
        feedback += `Spiritual rhythm is intact. This is the root of your presence. Keep executing.`;
      }
      return feedback;
    }

    // Daily Calls
    if (query.includes('call') || query.includes('relation') || query.includes('phone')) {
      let feedback = `Total check-in calls logged: ${relationalCalls} calls. `;
      if (relationalCalls < 5) {
        feedback += `Relational check-ins are under-target. Christopher, a high-performance system coach does not isolate. Pick up the phone. Keep up the daily connection call with your family, friends, or high-intent clients.`;
      } else {
        feedback += `Active relational stewardship. Good check-in cadence.`;
      }
      return feedback;
    }

    // Sleep
    if (query.includes('sleep') || query.includes('wake') || query.includes('rest')) {
      let feedback = `Sleep quality averages ${sleepAvg.toFixed(1)}/10. `;
      if (sleepAvg < 8.0) {
        feedback += `Rest depth is suboptimal. Limit blue light exposure, shut down all screens by 8:30 PM, and defend your sleep room as a high-performance regeneration chamber.`;
      } else {
        feedback += `Regeneration protocol is excellent. Highly restorative sleep metrics.`;
      }
      return feedback;
    }

    // Default System Diagnostic
    return `Christopher, let's run a complete system audit:
1. **Health Focus**: 14/10 window adherence is ${eatingWindowCount}/7. Gym: ${gymDays}/3 days. Sleep: ${sleepAvg.toFixed(1)}/10.
2. **MarginReset**: Writing: ${writingOutput} words. Finances: ${financialDays}/7. Spiritual: ${spiritualDays}/7. Calls: ${relationalCalls}.

**Diagnostic**: ${
      eatingWindowCount >= 5 && gymDays >= 3 && writingOutput >= 2000
        ? "Systems are in green status. The Dean Tracker is stable. Double down on writing output and increase relational call cadence."
        : "Operational variance detected. Review the system alerts. Tighten your eating windows, defend your quiet hour for writing, and execute the protocol with complete discipline."
    }

What specific protocol adjustments do you need help with?`;
  };

  // Call actual Gemini API or fallback
  const sendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim()) return;

    const userMessage: Message = {
      role: 'user',
      text: input,
      timestamp: new Date()
    };

    setMessages(prev => [...prev, userMessage]);
    const currentInput = input;
    setInput('');
    setIsTyping(true);

    // Call Gemini API if Key is present
    const apiKey = process.env.GEMINI_API_KEY;
    const hasKey = apiKey && apiKey !== 'MY_GEMINI_API_KEY' && apiKey.trim().length > 0;

    if (hasKey) {
      try {
        const response = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              contents: [
                {
                  role: 'user',
                  parts: [
                    {
                      text: `${COACH_SYSTEM_INSTRUCTION}\n\nHere is Christopher's current weekly log data:\n- 14/10 eating window adherence: ${eatingWindowCount}/7 days\n- Gym sessions completed: ${gymDays}/3 days\n- Fasted gym energy avg: ${getAvg('fastedGymEnergy').toFixed(1)}/10\n- Chair stand ease avg: ${chairStandEase.toFixed(1)}/10\n- Sleep quality avg: ${sleepAvg.toFixed(1)}/10\n- Writing output total: ${writingOutput} words\n- 80/10/10 financial checks: ${financialDays}/7\n- Spiritual rhythm rate: ${spiritualDays}/7\n- Daily relational calls: ${relationalCalls}\n\nChristopher's query: "${currentInput}"`
                    }
                  ]
                }
              ],
              generationConfig: {
                maxOutputTokens: 500,
                temperature: 0.2,
              }
            })
          }
        );

        if (!response.ok) {
          throw new Error('API request failed');
        }

        const data = await response.json();
        const responseText = data.candidates?.[0]?.content?.parts?.[0]?.text;

        if (responseText) {
          setMessages(prev => [
            ...prev,
            {
              role: 'coach',
              text: responseText,
              timestamp: new Date()
            }
          ]);
          setIsTyping(false);
          return;
        }
      } catch (err) {
        console.error('Gemini API Error, falling back to local diagnostic engine:', err);
      }
    }

    // Simulate response delay for organic feel
    setTimeout(() => {
      const coachText = generateSimulatedCoachResponse(currentInput);
      setMessages(prev => [
        ...prev,
        {
          role: 'coach',
          text: coachText,
          timestamp: new Date()
        }
      ]);
      setIsTyping(false);
    }, 800);
  };

  // Compile active system alerts based on metric adherence
  const systemAlerts = [];
  if (eatingWindowCount < 5) {
    systemAlerts.push({
      pillar: 'Health',
      issue: 'Eating Window Leak',
      detail: `Only ${eatingWindowCount} days adhering to 14/10. Block dinner eating by 7:30 PM.`,
      severity: 'critical'
    });
  }
  if (gymDays < 3) {
    systemAlerts.push({
      pillar: 'Health',
      issue: 'Strength Under-Volume',
      detail: `Logged ${gymDays} gym sessions. Target is 3-4 days. Schedule your next workout now.`,
      severity: 'high'
    });
  }
  if (writingOutput < 2500) {
    systemAlerts.push({
      pillar: 'MarginReset',
      issue: 'Writing Deficit',
      detail: `Total output is ${writingOutput} words. Target is 2500w. Execute a 45m block.`,
      severity: 'high'
    });
  }
  if (spiritualDays < 6) {
    systemAlerts.push({
      pillar: 'MarginReset',
      issue: 'Spiritual De-alignment',
      detail: `Quiet time rate is ${spiritualDays}/7. Defend the early morning silence.`,
      severity: 'moderate'
    });
  }
  if (relationalCalls < 5) {
    systemAlerts.push({
      pillar: 'MarginReset',
      issue: 'Relational Presence Deficit',
      detail: `Only ${relationalCalls} check-in calls. Connect with 1 client/friend today.`,
      severity: 'moderate'
    });
  }

  return (
    <div className="grid gap-6 lg:grid-cols-3">
      {/* Sidebar Command Console */}
      <div className="lg:col-span-1 flex flex-col gap-6">
        {/* Coach Header Emblem */}
        <div className="tsd-card p-6 flex flex-col gap-4">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-xl flex items-center justify-center shrink-0 bg-surface-subtle border border-hairline">
              <span className="font-semibold text-ink text-xl">Ω</span>
            </div>
            <div>
              <h3 className="font-semibold text-[17px] leading-tight text-ink">Systems Coach</h3>
              <p className="text-[13px] text-ink-muted mt-0.5"><span className="text-success">Online</span> · Direct diagnostics</p>
            </div>
          </div>
          <p className="text-sm italic border-l-2 border-hairline-strong pl-3 py-1 text-ink-secondary leading-relaxed">
            "Measure → Adjust → Improve. No-BS accountability for Christopher's Dean Tracker."
          </p>
        </div>

        {/* Real-time System Alerts */}
        <div className="geometric-card p-5 flex flex-col gap-4">
          <div className="flex items-center justify-between border-b border-hairline pb-2">
            <span className="text-xs font-semibold text-ink-secondary flex items-center gap-2">
              <ShieldAlert className="w-3.5 h-3.5 text-ink-secondary" />
              Active System Variances
            </span>
            <span className="text-xs text-ink-muted tabular-nums">
              {systemAlerts.length} Warnings
            </span>
          </div>

          <div className="flex flex-col gap-3 min-h-[120px]">
            {systemAlerts.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-6 text-center">
                <CheckCircle2 className="w-8 h-8 text-success mb-2" strokeWidth={1.75} />
                <span className="text-xs font-semibold text-success">Perfect Execution Mode</span>
                <span className="text-xs text-ink-muted mt-1">Zero leaks detected in your Dean Tracker.</span>
              </div>
            ) : (
              systemAlerts.map((alert, idx) => (
                <div key={idx} className="p-3 rounded-xl border border-hairline bg-surface-subtle flex items-start gap-2.5">
                  <div className="flex-1">
                    <div className="flex justify-between items-center gap-2 text-[15px] font-semibold text-ink">
                      <span>{alert.issue}</span>
                      <span className="text-xs font-normal text-ink-muted">
                        <span className={alert.severity === 'moderate' ? 'text-warning' : 'text-danger'}>{alert.severity}</span> · {alert.pillar}
                      </span>
                    </div>
                    <p className="text-[13px] text-ink-secondary mt-1 leading-normal">{alert.detail}</p>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Accountability Milestones */}
        <div className="geometric-card p-5 flex flex-col gap-4">
          <div className="flex items-center justify-between border-b border-hairline pb-2">
            <span className="text-xs font-semibold text-ink-secondary flex items-center gap-2">
              <TrendingUp className="w-3.5 h-3.5 text-ink-secondary" />
              Target Checklist Metrics
            </span>
            <span className="text-xs font-semibold text-ink-muted">Active Cycle</span>
          </div>
          
          <div className="flex flex-col gap-2.5">
            <div className="flex justify-between items-center text-xs">
              <span className="font-semibold text-ink-secondary">Eating Window (5+ days)</span>
              <span className={`font-semibold text-xs tabular-nums ${eatingWindowCount >= 5 ? 'text-success' : 'text-ink-secondary'}`}>{eatingWindowCount}/7</span>
            </div>
            <div className="flex justify-between items-center text-xs">
              <span className="font-semibold text-ink-secondary">Gym Cadence (3 days)</span>
              <span className={`font-semibold text-xs tabular-nums ${gymDays >= 3 ? 'text-success' : 'text-ink-secondary'}`}>{gymDays}/3</span>
            </div>
            <div className="flex justify-between items-center text-xs">
              <span className="font-semibold text-ink-secondary">Writing Margin (2.5kw)</span>
              <span className={`font-semibold text-xs tabular-nums ${writingOutput >= 2500 ? 'text-success' : 'text-ink-secondary'}`}>{writingOutput}w</span>
            </div>
            <div className="flex justify-between items-center text-xs">
              <span className="font-semibold text-ink-secondary">80/10/10 Audit Check (7)</span>
              <span className={`font-semibold text-xs tabular-nums ${financialDays >= 7 ? 'text-success' : 'text-ink-secondary'}`}>{financialDays}/7</span>
            </div>
            <div className="flex justify-between items-center text-xs">
              <span className="font-semibold text-ink-secondary">Spiritual Rhythm (7 days)</span>
              <span className={`font-semibold text-xs tabular-nums ${spiritualDays >= 7 ? 'text-success' : 'text-ink-secondary'}`}>{spiritualDays}/7</span>
            </div>
          </div>
        </div>
      </div>

      {/* Main Interactive AI Terminal */}
      <div className="lg:col-span-2 geometric-card flex flex-col h-[580px] relative">
        {/* Terminal Header */}
        <div className="h-14 border-b border-hairline px-4 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2">
            <Terminal className="text-ink-muted w-4 h-4" strokeWidth={1.75} />
            <span className="text-[17px] font-semibold text-ink">Coach</span>
          </div>
          <span className="text-xs text-success">Online</span>
        </div>

        {/* Message Log */}
        <div className="flex-1 p-4 overflow-y-auto text-[15px] flex flex-col gap-4">
          <AnimatePresence initial={false}>
            {messages.map((msg, i) => (
              <motion.div
                key={i}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                className={`flex flex-col max-w-[85%] ${msg.role === 'user' ? 'self-end items-end' : 'self-start items-start'}`}
              >
                <div className="text-xs text-ink-muted mb-1 flex gap-1.5 tabular-nums">
                  <span>{msg.role === 'user' ? 'You' : 'Coach'}</span>
                  <span>·</span>
                  <span>{format(msg.timestamp, 'HH:mm:ss')}</span>
                </div>
                <div
                  className={`px-4 py-3 rounded-2xl leading-relaxed whitespace-pre-wrap ${
                    msg.role === 'user'
                      ? 'bg-cta text-cta-fg rounded-tr-md'
                      : 'bg-surface-elevated text-ink border border-hairline rounded-tl-md'
                  }`}
                >
                  {msg.text}
                </div>
              </motion.div>
            ))}

            {isTyping && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                className="self-start flex flex-col items-start max-w-[80%]"
              >
                <div className="text-xs text-ink-muted mb-1">Coach is thinking…</div>
                <div className="bg-surface-elevated border border-hairline rounded-2xl rounded-tl-md px-4 py-3 flex gap-1.5">
                  <span className="w-1.5 h-1.5 bg-ink-muted rounded-full animate-bounce"></span>
                  <span className="w-1.5 h-1.5 bg-ink-muted rounded-full animate-bounce delay-75"></span>
                  <span className="w-1.5 h-1.5 bg-ink-muted rounded-full animate-bounce delay-150"></span>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
          <div ref={scrollContainerRef} />
        </div>

        {/* Terminal Input Box */}
        <form onSubmit={sendMessage} className="border-t border-hairline flex items-center gap-2 p-3 shrink-0">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask about window adherence or gym advice…"
            className="flex-1 h-11 px-4 rounded-xl bg-field border border-hairline-strong text-base text-ink placeholder:text-ink-muted focus:outline-none focus:border-ink-muted focus:ring-2 focus:ring-hairline transition-colors"
          />
          <Button type="submit" size="lg" className="gap-1.5 px-4">
            <Send className="w-4 h-4" />
            Send
          </Button>
        </form>
      </div>
    </div>
  );
}
