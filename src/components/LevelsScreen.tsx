import React, { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { CheckCircle2, Eye, Lock, Search, Sparkles, Star } from 'lucide-react';
import { getLevelsRange, getUnlockedLevelWindow } from '../data/levels';
import { CYCLE_CONFIG, type Tier } from '../types/game';
import { useAuth } from '../context/AuthContext';
import { sfx } from '../utils/sound';

interface LevelsScreenProps {
  onSelectLevel: (levelId: number) => void;
}

const TIER_FILTERS: { id: 'all' | Tier; label: string }[] = [
  { id: 'all', label: 'כל הדרגות' },
  { id: 'easy', label: 'קל' },
  { id: 'medium', label: 'בינוני' },
  { id: 'hard', label: 'קשה' },
  { id: 'master', label: 'מומחה' },
];

export const LevelsScreen: React.FC<LevelsScreenProps> = ({ onSelectLevel }) => {
  const { user } = useAuth();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'unsolved' | 'solved'>('all');
  const [tierFilter, setTierFilter] = useState<'all' | Tier>('all');

  const completed = user?.completedLevels ?? {};
  const completedCount = Object.keys(completed).length;
  const currentLevel = user?.currentLevel ?? 1;

  // Progressive unlock window: 50 initially, +50 every 10 levels progressed
  const unlockedWindow = getUnlockedLevelWindow(completedCount, currentLevel);
  const nextUnlockIn = 10 - (Math.max(completedCount, Math.max(0, currentLevel - 1)) % 10);

  const visibleLevels = useMemo(() => getLevelsRange(1, unlockedWindow), [unlockedWindow]);

  const filteredLevels = useMemo(() => {
    const q = search.trim();
    return visibleLevels.filter((lvl) => {
      const isSolved = Boolean(completed[lvl.id]);
      if (statusFilter === 'solved' && !isSolved) return false;
      if (statusFilter === 'unsolved' && isSolved) return false;
      if (tierFilter !== 'all' && lvl.tier !== tierFilter) return false;
      if (!q) return true;
      return String(lvl.id).includes(q);
    });
  }, [visibleLevels, search, statusFilter, tierFilter, completed]);

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      className="space-y-4 pb-32"
    >
      <div>
        <h1 className="text-2xl font-black tracking-tight">מפת השלבים</h1>
        <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
          מוצגים שלבים 1 עד {unlockedWindow} · סננו לפי סטטוס או דרגת קושי
        </p>
      </div>

      {/* Search & Status Filter */}
      <div className="flex gap-2">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-stone-400 absolute right-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="חיפוש לפי מספר שלב..."
            className="w-full min-h-12 pr-10 pl-3 rounded-2xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 text-xs focus:outline-none focus:ring-2 focus:ring-orange-500"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as 'all' | 'unsolved' | 'solved')}
          className="min-h-12 px-3 rounded-2xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 text-xs font-bold focus:outline-none focus:ring-2 focus:ring-orange-500"
        >
          <option value="all">הכל</option>
          <option value="unsolved">טרם נפתרו</option>
          <option value="solved">בוצעו</option>
        </select>
      </div>

      {/* Difficulty Tier Filter Pills */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
        {TIER_FILTERS.map((f) => {
          const active = tierFilter === f.id;
          return (
            <button
              key={f.id}
              type="button"
              onClick={() => {
                if (user) sfx.click(user.soundEnabled);
                setTierFilter(f.id);
              }}
              className={`min-h-9 px-3.5 rounded-xl text-xs font-black whitespace-nowrap transition-all active:scale-95 ${
                active
                  ? 'bg-orange-500 text-white shadow-md shadow-orange-500/25'
                  : 'bg-white/80 dark:bg-stone-900/80 text-stone-600 dark:text-stone-300 border border-stone-200 dark:border-stone-800 hover:border-orange-500/40'
              }`}
            >
              {f.label}
            </button>
          );
        })}
      </div>

      {/* Levels Grid */}
      {filteredLevels.length === 0 ? (
        <div className="glass-card rounded-2xl p-8 text-center text-xs text-stone-500">
          לא נמצאו שלבים התואמים לסינון.
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
          {filteredLevels.map((lvl) => {
            const record = completed[lvl.id];
            const isCurrent = currentLevel === lvl.id;
            const cfg = CYCLE_CONFIG[lvl.tier];
            const wasRevealed = Boolean(record?.skipped && record?.stars === 0);
            return (
              <motion.button
                key={lvl.id}
                type="button"
                whileHover={{ y: -2 }}
                whileTap={{ scale: 0.96 }}
                transition={{ type: 'spring', stiffness: 420, damping: 26 }}
                onClick={() => {
                  if (user) sfx.click(user.soundEnabled);
                  onSelectLevel(lvl.id);
                }}
                className={`min-h-24 rounded-2xl p-3.5 text-right transition-colors flex flex-col justify-between border ${
                  record
                    ? 'bg-emerald-500/14 dark:bg-emerald-500/16 border-emerald-500/40 shadow-sm'
                    : 'glass-card hover:border-orange-500/50'
                } ${isCurrent ? 'ring-2 ring-orange-500 border-orange-500/60' : ''}`}
              >
                <div className="flex items-center justify-between gap-1 mb-1">
                  <span className="text-xs font-black text-orange-500">#{lvl.id}</span>
                  <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${cfg.badge}`}>
                    {cfg.label}
                  </span>
                </div>

                <div className="font-black text-base">שלב {lvl.id}</div>

                <div className="flex items-center justify-between mt-2">
                  {record ? (
                    wasRevealed ? (
                      <span className="text-[10px] font-bold text-emerald-700 dark:text-emerald-300 flex items-center gap-1">
                        <Eye className="w-3 h-3" />
                        נחשף
                      </span>
                    ) : (
                      <div className="flex items-center gap-0.5">
                        {[1, 2, 3].map((s) => (
                          <Star
                            key={s}
                            className={`w-3.5 h-3.5 ${
                              s <= record.stars ? 'text-amber-400 fill-amber-400' : 'text-stone-300 dark:text-stone-700'
                            }`}
                          />
                        ))}
                      </div>
                    )
                  ) : (
                    <span className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
                      +{cfg.rewardCoins} 🪙
                    </span>
                  )}

                  {record ? (
                    <span className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400 flex items-center gap-0.5">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      בוצע
                    </span>
                  ) : isCurrent ? (
                    <span className="text-[10px] font-black text-orange-500">הבא</span>
                  ) : null}
                </div>
              </motion.button>
            );
          })}
        </div>
      )}

      {/* Mysterious Horizon Banner */}
      <div className="glass-card rounded-3xl p-5 text-center space-y-2 border-dashed border-2 border-orange-500/30">
        <div className="inline-flex items-center justify-center w-10 h-10 rounded-2xl bg-orange-500/15 text-orange-500 mx-auto">
          <Lock className="w-5 h-5" />
        </div>
        <h3 className="font-black text-sm flex items-center justify-center gap-1.5">
          <Sparkles className="w-4 h-4 text-amber-500" />
          ועוד שלבים מסתוריים מחכים בהמשך...
        </h3>
        <p className="text-xs text-stone-500 dark:text-stone-400">
          התקדמו עוד {nextUnlockIn} שלבים כדי לפתוח אוטומטית את 50 השלבים הבאים ({unlockedWindow + 1} עד {unlockedWindow + 50}).
        </p>
      </div>
    </motion.div>
  );
};
