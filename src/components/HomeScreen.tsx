import React from 'react';
import { motion } from 'framer-motion';
import {
  ChevronLeft,
  Coins,
  Flame,
  Gem,
  Map,
  Play,
  Sparkles,
  Swords,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { CYCLE_CONFIG, type Tier } from '../types/game';
import { getLevelById, getUnlockedLevelWindow } from '../data/levels';
import { Avatar } from './Avatar';
import { sfx } from '../utils/sound';

interface HomeScreenProps {
  onPlayLevel: (levelId: number) => void;
  onGoToOnline: () => void;
  onGoToLevels: () => void;
}

const CYCLE_ORDER: Tier[] = ['easy', 'medium', 'hard', 'master'];

export const HomeScreen: React.FC<HomeScreenProps> = ({
  onPlayLevel,
  onGoToOnline,
  onGoToLevels,
}) => {
  const { user } = useAuth();
  if (!user) return null;

  const currentLevel = getLevelById(user.currentLevel);
  const tierCfg = CYCLE_CONFIG[currentLevel.tier];
  const completedCount = Object.keys(user.completedLevels).length;
  const unlockedWindow = getUnlockedLevelWindow(completedCount, user.currentLevel);
  const nextUnlockIn = 10 - (Math.max(completedCount, Math.max(0, user.currentLevel - 1)) % 10);

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      className="space-y-5 pb-32"
    >
      {/* Top Greeting & Dual Currency Header */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-3 min-w-0">
          <Avatar avatar={user.avatar} name={user.displayName} size="md" />
          <div className="min-w-0">
            <p className="text-xs text-slate-500 dark:text-slate-400">שלום חזרה,</p>
            <h1 className="text-lg font-black leading-tight truncate">{user.displayName}</h1>
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <div className="glass-card px-2.5 py-1.5 rounded-2xl flex items-center gap-1 text-xs font-black text-amber-500">
            <Coins className="w-4 h-4" />
            <span>{user.coins}</span>
          </div>
          <div className="glass-card px-2.5 py-1.5 rounded-2xl flex items-center gap-1 text-xs font-black text-fuchsia-500">
            <Gem className="w-4 h-4" />
            <span>{user.gems}</span>
          </div>
          <div className="glass-card px-2.5 py-1.5 rounded-2xl flex items-center gap-1 text-xs font-black text-orange-500">
            <Flame className="w-4 h-4" />
            <span>{user.currentStreak}</span>
          </div>
        </div>
      </div>

      {/* Main Play Hero Card */}
      <div className={`relative overflow-hidden rounded-3xl p-6 bg-gradient-to-bl ${tierCfg.gradient} text-white shadow-xl`}>
        <div className="absolute -left-10 -top-10 w-40 h-40 rounded-full bg-white/15 blur-2xl" />
        <div className="absolute -right-8 -bottom-10 w-36 h-36 rounded-full bg-black/15 blur-2xl" />

        <div className="relative z-10 space-y-4">
          <div className="flex items-center justify-between">
            <span className="px-3 py-1 rounded-full bg-white/20 backdrop-blur text-xs font-bold">
              שלב {currentLevel.id} · רמת {tierCfg.label}
            </span>
            <Sparkles className="w-5 h-5 text-amber-200" />
          </div>

          <div>
            <h2 className="text-2xl font-black">{currentLevel.title}</h2>
            <p className="text-white/90 text-xs mt-1">{tierCfg.description}</p>
          </div>

          <div className="flex items-center gap-3 text-xs font-bold bg-black/20 rounded-2xl px-3.5 py-2.5">
            <span>כניסה: {tierCfg.entryFeeCoins} 🪙</span>
            <span className="opacity-50">|</span>
            <span>פרס: +{tierCfg.rewardCoins} 🪙{tierCfg.rewardGems > 0 ? ` + ${tierCfg.rewardGems} 💎` : ''}</span>
            <span className="opacity-50">|</span>
            <span>{tierCfg.maxTurns} תורות</span>
          </div>

          <button
            type="button"
            onClick={() => {
              sfx.click(user.soundEnabled);
              onPlayLevel(currentLevel.id);
            }}
            className="w-full min-h-12 py-3.5 rounded-2xl bg-white text-slate-900 font-black text-sm shadow-lg hover:bg-slate-50 active:scale-[0.98] transition-all flex items-center justify-center gap-2"
          >
            <Play className="w-4 h-4 fill-slate-900" />
            התחל שלב {currentLevel.id}
          </button>
        </div>
      </div>

      {/* Fixed 4-Level Difficulty Cycle Visualizer */}
      <div className="glass-card rounded-3xl p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-black">מחזור הקושי הקבוע (4 שלבים)</h3>
          <span className="text-[11px] text-slate-500">שלב {tierCfg.cyclePosition} מתוך 4</span>
        </div>
        <div className="grid grid-cols-4 gap-2">
          {CYCLE_ORDER.map((t) => {
            const cfg = CYCLE_CONFIG[t];
            const isCurrent = t === currentLevel.tier;
            return (
              <div
                key={t}
                className={`p-2.5 rounded-2xl border text-center transition-all ${
                  isCurrent
                    ? `bg-gradient-to-b ${cfg.gradient} text-white border-transparent shadow-md scale-[1.03]`
                    : 'border-slate-200 dark:border-slate-800 bg-slate-100/60 dark:bg-slate-800/50 text-slate-500'
                }`}
              >
                <div className="text-[10px] font-bold opacity-80">שלב {cfg.cyclePosition}</div>
                <div className="text-xs font-black mt-0.5">{cfg.label}</div>
                <div className="text-[10px] mt-0.5 opacity-85">{cfg.maxTurns} תורות</div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Unlocked Horizon Card (Never reveals total levels) */}
      <div className="glass-card rounded-3xl p-5 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Map className="w-5 h-5 text-indigo-500" />
            <h3 className="text-sm font-bold">האופק הפתוח שלך</h3>
          </div>
          <span className="text-xs font-black text-indigo-500">
            שלבים 1–{unlockedWindow} פתוחים
          </span>
        </div>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          נפתרו {completedCount} שלבים · עוד {nextUnlockIn} שלבים לחשיפת 50 השלבים הבאים...
        </p>
        <button
          type="button"
          onClick={() => {
            sfx.click(user.soundEnabled);
            onGoToLevels();
          }}
          className="min-h-10 text-xs font-bold text-indigo-500 hover:underline flex items-center gap-1"
        >
          למפת השלבים הפתוחים
          <ChevronLeft className="w-4 h-4" />
        </button>
      </div>

      {/* Online PvP Quick Banner */}
      <button
        type="button"
        onClick={() => {
          sfx.click(user.soundEnabled);
          onGoToOnline();
        }}
        className="w-full glass-card rounded-3xl p-5 text-right hover:border-rose-500/50 transition-all active:scale-[0.98] flex items-center justify-between gap-4"
      >
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-rose-500 to-orange-500 text-white flex items-center justify-center shadow-md shrink-0">
            <Swords className="w-6 h-6" />
          </div>
          <div>
            <div className="font-black text-base">זירת אונליין · קופת מטבעות</div>
            <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              הזמינו חברים בווטסאפ, היכנסו לקופה והתחרו בזמן אמת
            </div>
          </div>
        </div>
        <ChevronLeft className="w-5 h-5 text-slate-400 shrink-0" />
      </button>
    </motion.div>
  );
};
