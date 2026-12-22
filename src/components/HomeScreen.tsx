import React from 'react';
import { motion } from 'framer-motion';
import {
  ChevronLeft,
  Coins,
  Crown,
  Flame,
  Gem,
  Map,
  Play,
  Sparkles,
  Swords,
  Zap,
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
  onGoToProfile: () => void;
  onGoToCommunity: () => void;
}

function TierBadgeIcon({ tier }: { tier: Tier }) {
  if (tier === 'easy') return <Sparkles className="w-6 h-6 text-emerald-100" />;
  if (tier === 'medium') return <Zap className="w-6 h-6 text-sky-100" />;
  if (tier === 'hard') return <Flame className="w-6 h-6 text-amber-100" />;
  return <Crown className="w-6 h-6 text-amber-200" />;
}

export const HomeScreen: React.FC<HomeScreenProps> = ({
  onPlayLevel,
  onGoToOnline,
  onGoToLevels,
  onGoToProfile,
  onGoToCommunity,
}) => {
  const { user } = useAuth();
  if (!user) return null;

  const currentLevel = getLevelById(user.currentLevel);
  const tierCfg = CYCLE_CONFIG[currentLevel.tier];
  const isCompleted = Boolean(user.completedLevels[currentLevel.id]);
  const completedCount = Object.keys(user.completedLevels).length;
  const unlockedWindow = getUnlockedLevelWindow(completedCount, user.currentLevel);
  const nextUnlockIn = 10 - (Math.max(completedCount, Math.max(0, user.currentLevel - 1)) % 10);

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      className="space-y-5 pb-32"
    >
      {/* Top Greeting (Clickable -> Profile) & Dual Currency Header (Clickable -> Community Bank) */}
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => {
            sfx.click(user.soundEnabled);
            onGoToProfile();
          }}
          className="flex items-center gap-3 min-w-0 text-right rounded-2xl p-1 -m-1 hover:bg-slate-200/50 dark:hover:bg-slate-800/50 active:scale-[0.98] transition-all"
          title="צפייה בפרטי הפרופיל"
        >
          <Avatar avatar={user.avatar} name={user.displayName} size="md" />
          <div className="min-w-0">
            <p className="text-xs text-slate-500 dark:text-slate-400">שלום חזרה,</p>
            <h1 className="text-lg font-black leading-tight truncate">{user.displayName}</h1>
          </div>
        </button>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              sfx.click(user.soundEnabled);
              onGoToCommunity();
            }}
            className="glass-card px-2.5 py-1.5 rounded-2xl flex items-center gap-1 text-xs font-black text-amber-500 hover:border-amber-500/50 active:scale-95 transition-all"
            title="בנק הקהילה · הוספת ומשיכת מטבעות"
          >
            <Coins className="w-4 h-4" />
            <span>{user.coins}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              sfx.click(user.soundEnabled);
              onGoToCommunity();
            }}
            className="glass-card px-2.5 py-1.5 rounded-2xl flex items-center gap-1 text-xs font-black text-fuchsia-500 hover:border-fuchsia-500/50 active:scale-95 transition-all"
            title="בנק הקהילה · הוספת ומשיכת גבישים"
          >
            <Gem className="w-4 h-4" />
            <span>{user.gems}</span>
          </button>
          <div className="glass-card px-2.5 py-1.5 rounded-2xl flex items-center gap-1 text-xs font-black text-orange-500">
            <Flame className="w-4 h-4" />
            <span>{user.currentStreak}</span>
          </div>
        </div>
      </div>

      {/* Main Play Hero Card (Tier-colored with dedicated icon, no spoiler title) */}
      <div className={`relative overflow-hidden rounded-3xl p-6 bg-gradient-to-bl ${tierCfg.gradient} text-white shadow-xl`}>
        <div className="absolute -left-10 -top-10 w-40 h-40 rounded-full bg-white/15 blur-2xl" />
        <div className="absolute -right-8 -bottom-10 w-36 h-36 rounded-full bg-black/15 blur-2xl" />

        <div className="relative z-10 space-y-4">
          <div className="flex items-center justify-between">
            <span className="px-3 py-1 rounded-full bg-white/20 backdrop-blur text-xs font-bold">
              רמת {tierCfg.label}
            </span>
            <div className="w-11 h-11 rounded-2xl bg-white/20 backdrop-blur flex items-center justify-center shadow-inner">
              <TierBadgeIcon tier={currentLevel.tier} />
            </div>
          </div>

          <div>
            <h2 className="text-3xl font-black">שלב {currentLevel.id}</h2>
            <p className="text-white/90 text-xs mt-1">
              גלו את הכלל הנסתר בעזרת מילים ושאלות כן/לא
            </p>
          </div>

          <div className="flex items-center gap-3 text-xs font-bold bg-black/20 rounded-2xl px-3.5 py-2.5">
            {isCompleted ? (
              <span>מצב חזרה · כניסה חינם (ללא פרס)</span>
            ) : (
              <>
                <span>כניסה: {tierCfg.entryFeeCoins} 🪙</span>
                <span className="opacity-50">|</span>
                <span>
                  פרס: +{tierCfg.rewardCoins} 🪙
                  {tierCfg.rewardGems > 0 ? ` + ${tierCfg.rewardGems} 💎` : ''}
                </span>
              </>
            )}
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

      {/* Unlocked Horizon Card — Entire Card Clickable */}
      <button
        type="button"
        onClick={() => {
          sfx.click(user.soundEnabled);
          onGoToLevels();
        }}
        className="w-full glass-card rounded-3xl p-5 text-right hover:border-indigo-500/50 transition-all active:scale-[0.98] space-y-3"
      >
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
        <div className="text-xs font-bold text-indigo-500 flex items-center gap-1">
          למפת השלבים הפתוחים
          <ChevronLeft className="w-4 h-4" />
        </div>
      </button>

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
              הצטרפו לחדרים פתוחים מיד או הזמינו חברים בווטסאפ
            </div>
          </div>
        </div>
        <ChevronLeft className="w-5 h-5 text-slate-400 shrink-0" />
      </button>
    </motion.div>
  );
};
