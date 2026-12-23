import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  ArrowRight,
  Brain,
  CheckCircle2,
  Clock,
  Flame,
  Play,
  Send,
  SkipForward,
  Trophy,
  XCircle,
  Zap,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { getLevelById } from '../data/levels';
import { evaluatePlayerInput, judgeFinalRuleGuess } from '../services/aiService';
import type { Level } from '../types/game';
import { Confetti } from './Confetti';
import { sfx } from '../utils/sound';

interface SpeedRunScreenProps {
  onBack: () => void;
}

interface SpeedRunBestRecord {
  weekKey: string;
  bestScore: number;
  updatedAt: number;
}

const SPEED_RUN_DURATION_SEC = 90;
const COINS_PER_SOLVE = 25;
const MAX_COINS_PER_RUN = 500;
const SPEED_BEST_KEY = 'ikaron_speed_run_best_v1';

function getCurrentWeekKey(): string {
  const now = new Date();
  const startOfYear = new Date(now.getFullYear(), 0, 1);
  const days = Math.floor((now.getTime() - startOfYear.getTime()) / 86400000);
  const week = Math.ceil((days + startOfYear.getDay() + 1) / 7);
  return `${now.getFullYear()}-W${String(week).padStart(2, '0')}`;
}

function loadWeeklyBest(): SpeedRunBestRecord {
  const weekKey = getCurrentWeekKey();
  try {
    const raw = localStorage.getItem(SPEED_BEST_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as SpeedRunBestRecord;
      if (parsed.weekKey === weekKey) return parsed;
    }
  } catch {
    // ignore
  }
  return { weekKey, bestScore: 0, updatedAt: Date.now() };
}

function saveWeeklyBest(score: number): SpeedRunBestRecord {
  const current = loadWeeklyBest();
  const next: SpeedRunBestRecord = {
    weekKey: current.weekKey,
    bestScore: Math.max(current.bestScore, score),
    updatedAt: Date.now(),
  };
  localStorage.setItem(SPEED_BEST_KEY, JSON.stringify(next));
  return next;
}

function pickRandomSpeedLevel(excludeIds: number[]): Level {
  // Easy & Medium curated pool (levels 1..100, tier easy or medium)
  const candidates: number[] = [];
  for (let id = 1; id <= 100; id++) {
    const pos = ((id - 1) % 4) + 1;
    if ((pos === 1 || pos === 2) && !excludeIds.includes(id)) {
      candidates.push(id);
    }
  }
  const pool = candidates.length > 0 ? candidates : [1, 2, 5, 6, 9, 10];
  const chosen = pool[Math.floor(Math.random() * pool.length)];
  return getLevelById(chosen);
}

export const SpeedRunScreen: React.FC<SpeedRunScreenProps> = ({ onBack }) => {
  const { user, adjustBalances } = useAuth();
  const soundOn = user?.soundEnabled ?? true;

  const [phase, setPhase] = useState<'ready' | 'playing' | 'finished'>('ready');
  const [secondsLeft, setSecondsLeft] = useState(SPEED_RUN_DURATION_SEC);
  const [solvedCount, setSolvedCount] = useState(0);
  const [usedIds, setUsedIds] = useState<number[]>([]);
  const [currentLevel, setCurrentLevel] = useState<Level>(() => pickRandomSpeedLevel([]));
  const [wordInput, setWordInput] = useState('');
  const [guessInput, setGuessInput] = useState('');
  const [wordLog, setWordLog] = useState<Array<{ word: string; ok: boolean; reply: string }>>([]);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [earnedCoins, setEarnedCoins] = useState(0);
  const [weeklyBest, setWeeklyBest] = useState<SpeedRunBestRecord>(() => loadWeeklyBest());
  const rewardedRef = useRef(false);

  useEffect(() => {
    if (phase !== 'playing') return;
    const timer = setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          setPhase('finished');
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [phase]);

  // Settle rewards once when Speed Run ends
  useEffect(() => {
    if (phase !== 'finished' || rewardedRef.current) return;
    rewardedRef.current = true;
    const reward = Math.min(MAX_COINS_PER_RUN, solvedCount * COINS_PER_SOLVE);
    setEarnedCoins(reward);
    const updatedBest = saveWeeklyBest(solvedCount);
    setWeeklyBest(updatedBest);
    if (reward > 0) {
      sfx.win(soundOn);
      adjustBalances(reward, 0);
    } else {
      sfx.lose(soundOn);
    }
  }, [phase, solvedCount, soundOn, adjustBalances]);

  const progressPct = useMemo(
    () => Math.max(0, Math.round((secondsLeft / SPEED_RUN_DURATION_SEC) * 100)),
    [secondsLeft]
  );

  const startRun = () => {
    sfx.click(soundOn);
    rewardedRef.current = false;
    const first = pickRandomSpeedLevel([]);
    setCurrentLevel(first);
    setUsedIds([first.id]);
    setSolvedCount(0);
    setSecondsLeft(SPEED_RUN_DURATION_SEC);
    setWordLog([]);
    setWordInput('');
    setGuessInput('');
    setFeedback(null);
    setEarnedCoins(0);
    setPhase('playing');
  };

  const advanceNextLevel = (nextUsed: number[]) => {
    const next = pickRandomSpeedLevel(nextUsed);
    setCurrentLevel(next);
    setUsedIds([...nextUsed, next.id]);
    setWordLog([]);
    setWordInput('');
    setGuessInput('');
    setFeedback(null);
  };

  const handleTestWord = async (e: React.FormEvent) => {
    e.preventDefault();
    if (phase !== 'playing' || busy || !wordInput.trim()) return;
    setBusy(true);
    try {
      const res = await evaluatePlayerInput({
        secretRule: currentLevel.secretRule,
        validExamples: currentLevel.validExamples,
        invalidExamples: currentLevel.invalidExamples,
        inputType: 'word',
        userInput: wordInput.trim(),
      });
      if (res.verdict !== 'invalid_input') {
        const ok = res.verdict === 'yes';
        if (ok) sfx.match(soundOn);
        else sfx.miss(soundOn);
        setWordLog((prev) => [{ word: wordInput.trim(), ok, reply: res.shortReply }, ...prev].slice(0, 6));
        setWordInput('');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleGuessRule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (phase !== 'playing' || busy || !guessInput.trim()) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await judgeFinalRuleGuess({
        secretRule: currentLevel.secretRule,
        userGuess: guessInput.trim(),
      });
      if (res.isCorrect) {
        sfx.win(soundOn);
        setSolvedCount((c) => c + 1);
        advanceNextLevel(usedIds);
      } else {
        sfx.miss(soundOn);
        setFeedback(res.feedback || 'לא בדיוק, נסו שוב מהר!');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleSkipCurrent = () => {
    if (phase !== 'playing' || busy) return;
    sfx.click(soundOn);
    advanceNextLevel(usedIds);
  };

  return (
    <div className="space-y-4 pb-28">
      {phase === 'finished' && solvedCount > 0 && <Confetti />}

      {/* Header */}
      <div className="glass-card rounded-3xl p-4 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onBack}
          className="tap-target rounded-2xl bg-slate-200/70 dark:bg-slate-800 hover:bg-slate-300/70 dark:hover:bg-slate-700 flex items-center justify-center"
          aria-label="חזרה"
        >
          <ArrowRight className="w-5 h-5" />
        </button>
        <div className="text-center flex-1">
          <div className="text-xs font-black text-amber-500 flex items-center justify-center gap-1">
            <Zap className="w-3.5 h-3.5" />
            אתגר מהירות (90 שניות)
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400">
            שיא שבועי אישי: {weeklyBest.bestScore} כללים
          </div>
        </div>
        <div className="px-3 py-1.5 rounded-2xl bg-amber-500/15 text-amber-500 font-black text-xs flex items-center gap-1">
          <Clock className="w-3.5 h-3.5" />
          {secondsLeft}ש׳
        </div>
      </div>

      {/* READY */}
      {phase === 'ready' && (
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          className="glass-card rounded-3xl p-6 text-center space-y-5"
        >
          <div className="w-16 h-16 rounded-3xl bg-gradient-to-br from-amber-500 to-rose-600 text-white flex items-center justify-center mx-auto shadow-lg">
            <Zap className="w-8 h-8" />
          </div>
          <div>
            <h2 className="text-2xl font-black">אתגר המהירות!</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              יש לכם 90 שניות לפצח כמה שיותר כללים ברצף. הכניסה חינם!
            </p>
          </div>
          <div className="grid grid-cols-3 gap-2 text-xs">
            <div className="p-3 rounded-2xl bg-slate-100 dark:bg-slate-800/80">
              <div className="text-slate-500 text-[10px]">זמן</div>
              <div className="font-black text-amber-500 text-sm mt-0.5">90 שניות</div>
            </div>
            <div className="p-3 rounded-2xl bg-slate-100 dark:bg-slate-800/80">
              <div className="text-slate-500 text-[10px]">פרס לכלל</div>
              <div className="font-black text-emerald-500 text-sm mt-0.5">+{COINS_PER_SOLVE} 🪙</div>
            </div>
            <div className="p-3 rounded-2xl bg-slate-100 dark:bg-slate-800/80">
              <div className="text-slate-500 text-[10px]">שיא שבועי</div>
              <div className="font-black text-indigo-500 text-sm mt-0.5">{weeklyBest.bestScore}</div>
            </div>
          </div>
          <button
            type="button"
            onClick={startRun}
            className="w-full min-h-13 rounded-2xl bg-gradient-to-l from-amber-500 via-orange-500 to-rose-600 text-white font-black text-sm shadow-lg flex items-center justify-center gap-2"
          >
            <Play className="w-4 h-4 fill-white" />
            התחל ריצת מהירות חינם!
          </button>
        </motion.div>
      )}

      {/* PLAYING */}
      {phase === 'playing' && (
        <div className="space-y-3.5">
          {/* Timer bar & Score */}
          <div className="glass-card rounded-3xl p-4 space-y-2.5">
            <div className="flex items-center justify-between text-xs font-black">
              <span className="flex items-center gap-1 text-emerald-500">
                <Flame className="w-4 h-4" />
                פוצחו: {solvedCount}
              </span>
              <span className={secondsLeft <= 15 ? 'text-rose-500 animate-pulse' : 'text-amber-500'}>
                {secondsLeft} שניות נותרו
              </span>
            </div>
            <div className="h-2.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
              <div
                className={`h-full transition-all duration-1000 ${
                  secondsLeft <= 15 ? 'bg-rose-500' : 'bg-gradient-to-l from-amber-500 to-emerald-500'
                }`}
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>

          {/* Examples */}
          <div className="glass-card rounded-3xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-black text-indigo-500">דוגמאות לכלל הנוכחי</span>
              <button
                type="button"
                onClick={handleSkipCurrent}
                className="text-[11px] font-bold text-slate-500 hover:text-indigo-500 flex items-center gap-1"
              >
                <SkipForward className="w-3.5 h-3.5" />
                דלג כלל
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="p-3 rounded-2xl bg-emerald-500/10 border border-emerald-500/25 space-y-1">
                <div className="text-[10px] font-black text-emerald-600 dark:text-emerald-400">מתאימות ✓</div>
                <div className="font-bold">{currentLevel.validExamples.join(' · ')}</div>
              </div>
              <div className="p-3 rounded-2xl bg-rose-500/10 border border-rose-500/25 space-y-1">
                <div className="text-[10px] font-black text-rose-600 dark:text-rose-400">לא מתאימות ✗</div>
                <div className="font-bold">{currentLevel.invalidExamples.join(' · ')}</div>
              </div>
            </div>
          </div>

          {/* Direct Rule Guess */}
          <form onSubmit={handleGuessRule} className="glass-card rounded-3xl p-4 space-y-2.5">
            <div className="text-xs font-black flex items-center gap-1.5 text-emerald-500">
              <Brain className="w-4 h-4" />
              ניחוש הכלל (ניקוד מיידי!)
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={guessInput}
                onChange={(e) => setGuessInput(e.target.value)}
                placeholder="מה הכלל? למשל: מילים בנות 4 אותיות..."
                className="flex-1 min-h-12 px-3.5 rounded-2xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
              <button
                type="submit"
                disabled={busy || !guessInput.trim()}
                className="min-h-12 px-4 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs disabled:opacity-50"
              >
                פצח!
              </button>
            </div>
            {feedback && <p className="text-xs font-bold text-rose-500">{feedback}</p>}
          </form>

          {/* Quick Word Test */}
          <form onSubmit={handleTestWord} className="glass-card rounded-3xl p-4 space-y-2.5">
            <div className="text-xs font-bold text-slate-500">בדיקת מילה מהירה</div>
            <div className="flex gap-2">
              <input
                type="text"
                value={wordInput}
                onChange={(e) => setWordInput(e.target.value)}
                placeholder="הקלידו מילה לבדיקה..."
                className="flex-1 min-h-11 px-3.5 rounded-2xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
              <button
                type="submit"
                disabled={busy || !wordInput.trim()}
                className="min-h-11 px-4 rounded-2xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs flex items-center gap-1 disabled:opacity-50"
              >
                <Send className="w-3.5 h-3.5" />
                בדוק
              </button>
            </div>
            {wordLog.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {wordLog.map((item, idx) => (
                  <span
                    key={idx}
                    className={`px-2.5 py-1 rounded-xl text-xs font-bold flex items-center gap-1 ${
                      item.ok
                        ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                        : 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                    }`}
                  >
                    {item.ok ? <CheckCircle2 className="w-3.5 h-3.5" /> : <XCircle className="w-3.5 h-3.5" />}
                    {item.word}
                  </span>
                ))}
              </div>
            )}
          </form>
        </div>
      )}

      {/* FINISHED */}
      {phase === 'finished' && (
        <motion.div
          initial={{ opacity: 0, scale: 0.94 }}
          animate={{ opacity: 1, scale: 1 }}
          className="rounded-3xl p-6 bg-gradient-to-bl from-amber-500 via-orange-600 to-rose-600 text-white text-center space-y-4 shadow-xl"
        >
          <Trophy className="w-12 h-12 text-amber-200 mx-auto" />
          <div>
            <h2 className="text-2xl font-black">הזמן נגמר!</h2>
            <p className="text-sm font-bold text-white/90 mt-1">
              פיצחת {solvedCount} כללים ב-90 שניות!
            </p>
            {earnedCoins > 0 && (
              <p className="text-xs font-black text-amber-200 mt-1">
                זכית ב-+{earnedCoins} 🪙 · שיא שבועי: {weeklyBest.bestScore}
              </p>
            )}
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={startRun}
              className="flex-1 min-h-12 rounded-2xl bg-white text-orange-700 font-black text-sm shadow"
            >
              שחק שוב!
            </button>
            <button
              type="button"
              onClick={onBack}
              className="px-5 min-h-12 rounded-2xl bg-white/20 hover:bg-white/30 font-bold text-sm"
            >
              חזרה
            </button>
          </div>
        </motion.div>
      )}
    </div>
  );
};
