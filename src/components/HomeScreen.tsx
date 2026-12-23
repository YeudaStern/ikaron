import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Calendar,
  CheckCircle2,
  ChevronLeft,
  Coins,
  Crown,
  Flame,
  Gem,
  Gift,
  HelpCircle,
  Map,
  Play,
  Sparkles,
  Swords,
  Zap,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { CYCLE_CONFIG, ECONOMY_COSTS, type DailyChallengeEntry, type Tier } from '../types/game';
import { getLevelById, getUnlockedLevelWindow } from '../data/levels';
import { getTodayDateKey } from '../services/economyService';
import {
  getDailyQuests,
  subscribeToDailyChallengeLeaderboard,
} from '../services/communityFeaturesService';
import { Avatar } from './Avatar';
import { PwaInstallBanner } from './PwaInstallBanner';
import { sfx } from '../utils/sound';

interface HomeScreenProps {
  onPlayLevel: (levelId: number) => void;
  onPlayDailyChallenge: () => void;
  onPlaySpeedRun: () => void;
  onOpenGuide: () => void;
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
  onPlayDailyChallenge,
  onPlaySpeedRun,
  onOpenGuide,
  onGoToOnline,
  onGoToLevels,
  onGoToProfile,
  onGoToCommunity,
}) => {
  const { user, claimDailyQuest } = useAuth();
  const [dailyEntries, setDailyEntries] = useState<DailyChallengeEntry[]>([]);
  const [claimingQuest, setClaimingQuest] = useState<string | null>(null);
  const todayKey = getTodayDateKey();

  useEffect(() => {
    const unsub = subscribeToDailyChallengeLeaderboard(todayKey, (list) => setDailyEntries(list));
    return () => unsub();
  }, [todayKey]);

  if (!user) return null;

  const currentLevel = getLevelById(user.currentLevel);
  const tierCfg = CYCLE_CONFIG[currentLevel.tier];
  const isCompleted = Boolean(user.completedLevels[currentLevel.id]);
  const completedCount = Object.keys(user.completedLevels).length;
  const unlockedWindow = getUnlockedLevelWindow(completedCount, user.currentLevel);
  const nextUnlockIn = 10 - (Math.max(completedCount, Math.max(0, user.currentLevel - 1)) % 10);
  const dailyDone = user.dailyChallengeCompletedDate === todayKey;
  const dailyQuests = getDailyQuests(user);

  const handleClaimQuest = async (questId: 'solve' | 'share' | 'community') => {
    if (claimingQuest) return;
    setClaimingQuest(questId);
    try {
      await claimDailyQuest(questId);
      sfx.win(user.soundEnabled);
    } catch {
      sfx.miss(user.soundEnabled);
    } finally {
      setClaimingQuest(null);
    }
  };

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
          className="flex items-center gap-3 min-w-0 text-right rounded-2xl p-1 -m-1 hover:bg-stone-200/50 dark:hover:bg-stone-800/50 active:scale-[0.98] transition-all"
          title="צפייה בפרטי הפרופיל"
        >
          <Avatar avatar={user.avatar} name={user.displayName} size="md" />
          <div className="min-w-0">
            <p className="text-xs text-stone-500 dark:text-stone-400">שלום חזרה,</p>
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
            className="glass-card px-2.5 py-1.5 rounded-2xl flex items-center gap-1 text-xs font-black text-rose-500 hover:border-rose-500/50 active:scale-95 transition-all"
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

      {/* Main Play Hero Card (Tier-colored with kinetic sheen and dedicated icon) */}
      <motion.div
        whileHover={{ y: -2 }}
        transition={{ type: 'spring', stiffness: 360, damping: 24 }}
        className={`relative overflow-hidden kinetic-sheen rounded-3xl p-6 bg-gradient-to-bl ${tierCfg.gradient} text-white shadow-xl`}
      >
        <div className="absolute -left-10 -top-10 w-40 h-40 rounded-full bg-white/15 blur-2xl animate-drift" />
        <div className="absolute -right-8 -bottom-10 w-36 h-36 rounded-full bg-black/15 blur-2xl animate-drift-reverse" />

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
              <span>מצב חזרה · ללא פרס</span>
            ) : (
              <span>
                פרס: +{tierCfg.rewardCoins} 🪙
                {tierCfg.rewardGems > 0 ? ` + ${tierCfg.rewardGems} 💎` : ''}
              </span>
            )}
            <span className="opacity-50">|</span>
            <span>{tierCfg.maxTurns} ניסיונות</span>
          </div>

          <button
            type="button"
            onClick={() => {
              sfx.click(user.soundEnabled);
              onPlayLevel(currentLevel.id);
            }}
            className="w-full min-h-12 py-3.5 rounded-2xl bg-white text-stone-900 font-black text-sm shadow-lg hover:bg-stone-50 active:scale-[0.98] transition-all flex items-center justify-center gap-2"
          >
            <Play className="w-4 h-4 fill-stone-900" />
            התחל שלב {currentLevel.id}
          </button>
        </div>
      </motion.div>

      {/* Daily Community Challenge Banner */}
      <button
        type="button"
        onClick={() => {
          sfx.click(user.soundEnabled);
          onPlayDailyChallenge();
        }}
        className="w-full glass-card rounded-3xl p-4 text-right border border-amber-500/30 bg-gradient-to-l from-amber-500/10 to-orange-500/5 hover:border-amber-500/60 transition-all active:scale-[0.98] flex items-center justify-between gap-3"
      >
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-amber-500 to-orange-500 text-white flex items-center justify-center shadow shrink-0">
            <Calendar className="w-5 h-5" />
          </div>
          <div>
            <div className="font-black text-sm flex items-center gap-1.5">
              אתגר יומי קהילתי
              {dailyDone && <CheckCircle2 className="w-4 h-4 text-emerald-500" />}
            </div>
            <div className="text-[11px] text-stone-500 dark:text-stone-400 mt-0.5">
              {dailyDone
                ? `הושלם היום! · ${dailyEntries.length} מפצחים היום`
                : `חינם · פרס +${ECONOMY_COSTS.DAILY_CHALLENGE_REWARD_COINS} 🪙 + ${ECONOMY_COSTS.DAILY_CHALLENGE_REWARD_GEMS} 💎 · ${dailyEntries.length} פתרו היום`}
            </div>
          </div>
        </div>
        <ChevronLeft className="w-5 h-5 text-amber-500 shrink-0" />
      </button>

      {/* Daily Quests Card */}
      <div className="glass-card rounded-3xl p-4 space-y-2.5">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-black flex items-center gap-1.5">
            <Gift className="w-4 h-4 text-orange-500" />
            משימות יומיות
          </h3>
          <span className="text-[11px] text-stone-500">
            {dailyQuests.filter((q) => q.claimed).length}/{dailyQuests.length} נאספו
          </span>
        </div>
        <div className="space-y-2">
          {dailyQuests.map((q) => (
            <div
              key={q.id}
              className="p-3 rounded-2xl bg-stone-100/70 dark:bg-stone-800/50 flex items-center justify-between gap-2"
            >
              <div className="min-w-0">
                <div className="text-xs font-black truncate">{q.title}</div>
                <div className="text-[10px] text-stone-500">
                  {q.subtitle} · פרס: {q.rewardCoins > 0 ? `+${q.rewardCoins} 🪙` : ''}{' '}
                  {q.rewardGems > 0 ? `+${q.rewardGems} 💎` : ''}
                </div>
              </div>
              {q.claimed ? (
                <span className="text-[11px] font-bold text-emerald-500 flex items-center gap-1 shrink-0">
                  <CheckCircle2 className="w-4 h-4" />
                  נאסף
                </span>
              ) : q.done ? (
                <button
                  type="button"
                  disabled={claimingQuest === q.id}
                  onClick={() => handleClaimQuest(q.id)}
                  className="shrink-0 px-3 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-white text-[11px] font-black shadow active:scale-95 transition-all"
                >
                  אסוף פרס
                </button>
              ) : (
                <span className="text-[10px] font-bold text-stone-400 shrink-0">בתהליך</span>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Unlocked Horizon Card - Entire Card Clickable */}
      <button
        type="button"
        onClick={() => {
          sfx.click(user.soundEnabled);
          onGoToLevels();
        }}
        className="w-full glass-card rounded-3xl p-5 text-right hover:border-orange-500/50 transition-all active:scale-[0.98] space-y-3"
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Map className="w-5 h-5 text-orange-500" />
            <h3 className="text-sm font-bold">האופק הפתוח שלך</h3>
          </div>
          <span className="text-xs font-black text-orange-500">
            שלבים 1 עד {unlockedWindow} פתוחים
          </span>
        </div>
        <p className="text-xs text-stone-500 dark:text-stone-400">
          נפתרו {completedCount} שלבים · עוד {nextUnlockIn} שלבים לחשיפת 50 השלבים הבאים...
        </p>
        <div className="text-xs font-bold text-orange-500 flex items-center gap-1">
          למפת השלבים הפתוחים
          <ChevronLeft className="w-4 h-4" />
        </div>
      </button>

      {/* Daily Streak Reminder (if active streak & hasn't solved yet today) */}
      {user.currentStreak > 0 && (user.dailyQuestsDate !== todayKey || (user.dailySolvedCount ?? 0) === 0) && (
        <div className="rounded-3xl p-3.5 bg-amber-500/12 border border-amber-500/35 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Flame className="w-5 h-5 text-amber-500 shrink-0" />
            <div className="text-xs font-bold text-amber-700 dark:text-amber-300">
              יש לך רצף של {user.currentStreak} ניצחונות! פתור שלב היום כדי לשמור על הרצף.
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              sfx.click(user.soundEnabled);
              onPlayLevel(currentLevel.id);
            }}
            className="px-3 py-1.5 rounded-xl bg-amber-500 text-stone-950 font-black text-[11px] shrink-0"
          >
            שמור רצף
          </button>
        </div>
      )}

      {/* PWA Install Banner */}
      <PwaInstallBanner />

      {/* Speed Run 90-Second Challenge Card */}
      <button
        type="button"
        onClick={() => {
          sfx.click(user.soundEnabled);
          onPlaySpeedRun();
        }}
        className="w-full glass-card rounded-3xl p-5 text-right hover:border-amber-500/50 transition-all active:scale-[0.98] flex items-center justify-between gap-4"
      >
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-amber-500 to-rose-600 text-white flex items-center justify-center shadow-md shrink-0">
            <Zap className="w-6 h-6" />
          </div>
          <div>
            <div className="font-black text-base">אתגר מהירות · 90 שניות</div>
            <div className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
              פצחו כמה שיותר כללים ברצף (+25 🪙 לכל כלל!)
            </div>
          </div>
        </div>
        <ChevronLeft className="w-5 h-5 text-stone-400 shrink-0" />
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
            <div className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
              הצטרפו לחדרים פתוחים מיד או הזמינו חברים בווטסאפ
            </div>
          </div>
        </div>
        <ChevronLeft className="w-5 h-5 text-stone-400 shrink-0" />
      </button>

      {/* Quick 15-Second Guide Reopen Button */}
      <button
        type="button"
        onClick={() => {
          sfx.click(user.soundEnabled);
          onOpenGuide();
        }}
        className="w-full min-h-11 rounded-2xl bg-stone-200/70 dark:bg-stone-800/70 hover:bg-stone-200 dark:hover:bg-stone-800 text-stone-600 dark:text-stone-300 text-xs font-bold flex items-center justify-center gap-1.5"
      >
        <HelpCircle className="w-4 h-4 text-orange-500" />
        איך משחקים? (מדריך מהיר של 15 שניות)
      </button>
    </motion.div>
  );
};
