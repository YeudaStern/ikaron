import React, { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { CheckCircle2, Eye, Heart, Lock, Play, Search, Sparkles, Star, Users } from 'lucide-react';
import { getLevelsRange, getUnlockedLevelWindow } from '../data/levels';
import { subscribeToCommunityPuzzles } from '../services/communityFeaturesService';
import { CYCLE_CONFIG, ECONOMY_COSTS, type CustomPuzzle, type Tier } from '../types/game';
import { useAuth } from '../context/AuthContext';
import { sfx } from '../utils/sound';

interface LevelsScreenProps {
  onSelectLevel: (levelId: number) => void;
  onPlayCustomPuzzle?: (puzzle: CustomPuzzle) => void;
}

const TIER_FILTERS: { id: 'all' | Tier | 'community'; label: string }[] = [
  { id: 'all', label: 'כל הדרגות' },
  { id: 'easy', label: 'קל' },
  { id: 'medium', label: 'בינוני' },
  { id: 'hard', label: 'קשה' },
  { id: 'master', label: 'מומחה' },
  { id: 'community', label: 'חידות קהילה' },
];

export const LevelsScreen: React.FC<LevelsScreenProps> = ({
  onSelectLevel,
  onPlayCustomPuzzle,
}) => {
  const { user } = useAuth();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'unsolved' | 'solved'>('all');
  const [tierFilter, setTierFilter] = useState<'all' | Tier | 'community'>('all');
  const [communityPuzzles, setCommunityPuzzles] = useState<CustomPuzzle[]>([]);

  useEffect(() => {
    const unsub = subscribeToCommunityPuzzles((list) => setCommunityPuzzles(list));
    return () => unsub();
  }, []);

  const completed = user?.completedLevels ?? {};
  const completedCount = Object.keys(completed).length;
  const currentLevel = user?.currentLevel ?? 1;

  // Progressive unlock window: 50 initially, +50 every 10 levels progressed (up to 2200+)
  const unlockedWindow = getUnlockedLevelWindow(completedCount, currentLevel);
  const nextUnlockIn = 10 - (Math.max(completedCount, Math.max(0, currentLevel - 1)) % 10);

  const visibleLevels = useMemo(() => getLevelsRange(1, unlockedWindow), [unlockedWindow]);

  const filteredLevels = useMemo(() => {
    if (tierFilter === 'community') return [];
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

  const filteredCommunity = useMemo(() => {
    if (tierFilter !== 'all' && tierFilter !== 'community') return [];
    const q = search.trim().toLowerCase();
    if (!q) return communityPuzzles;
    return communityPuzzles.filter(
      (p) =>
        p.creatorName.toLowerCase().includes(q) ||
        p.validExamples.some((w) => w.toLowerCase().includes(q))
    );
  }, [communityPuzzles, search, tierFilter]);

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      className="space-y-4 pb-32"
    >
      <div>
        <h1 className="text-2xl font-black tracking-tight">מפת השלבים</h1>
        <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
          מוצגים שלבים 1 עד {unlockedWindow} (מתוך 2,200+ שלבים) + חידות שיצרו שחקנים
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
            placeholder="חיפוש מספר שלב או יוצר..."
            className="w-full min-h-12 pr-10 pl-3 rounded-2xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 text-xs focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as 'all' | 'unsolved' | 'solved')}
          className="min-h-12 px-3 rounded-2xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 text-xs font-bold focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
        >
          <option value="all">הכל</option>
          <option value="unsolved">טרם נפתרו</option>
          <option value="solved">בוצעו</option>
        </select>
      </div>

      {/* Difficulty Tier + Community Filter Pills */}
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
                  ? 'bg-accent text-white shadow-md'
                  : 'bg-white/80 dark:bg-stone-900/80 text-stone-600 dark:text-stone-300 border border-stone-200 dark:border-stone-800 hover:border-accent-soft'
              }`}
            >
              {f.label}
              {f.id === 'community' && communityPuzzles.length > 0 ? ` (${communityPuzzles.length})` : ''}
            </button>
          );
        })}
      </div>

      {/* Community User-Created Puzzles Section inside Levels */}
      {filteredCommunity.length > 0 && (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between px-1">
            <h2 className="text-xs font-black text-accent flex items-center gap-1.5">
              <Users className="w-4 h-4" />
              שלבים שנוצרו על ידי שחקנים ({filteredCommunity.length})
            </h2>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {filteredCommunity.slice(0, tierFilter === 'community' ? 50 : 4).map((puz) => (
              <motion.button
                key={puz.id}
                type="button"
                whileHover={{ y: -2 }}
                whileTap={{ scale: 0.97 }}
                onClick={() => {
                  if (user) sfx.click(user.soundEnabled);
                  onPlayCustomPuzzle?.(puz);
                }}
                className="glass-card rounded-2xl p-3.5 text-right border border-accent-soft hover:border-accent transition-all flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="font-black text-xs truncate">חידה מאת {puz.creatorName}</div>
                  <div className="text-[11px] text-emerald-600 dark:text-emerald-400 font-semibold truncate mt-0.5">
                    {puz.validExamples.join(' · ')}
                  </div>
                  <div className="text-[10px] text-stone-500 mt-1 flex items-center gap-2">
                    <span>נפתרה {puz.solvesCount}</span>
                    <span className="inline-flex items-center gap-0.5 text-rose-500">
                      <Heart className="w-3 h-3 fill-rose-500" />
                      {puz.likesCount ?? 0}
                    </span>
                    <span className="text-emerald-600 dark:text-emerald-400 font-bold">
                      +{ECONOMY_COSTS.CUSTOM_PUZZLE_SOLVE_COINS} 🪙
                    </span>
                  </div>
                </div>
                <div className="w-9 h-9 rounded-xl bg-accent text-white flex items-center justify-center shrink-0">
                  <Play className="w-4 h-4 fill-white" />
                </div>
              </motion.button>
            ))}
          </div>
        </div>
      )}

      {/* Built-in Levels Grid */}
      {tierFilter !== 'community' && (
        filteredLevels.length === 0 ? (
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
                      : 'glass-card hover:border-accent-soft'
                  } ${isCurrent ? 'ring-2 ring-[var(--accent)] border-accent-soft' : ''}`}
                >
                  <div className="flex items-center justify-between gap-1 mb-1">
                    <span className="text-xs font-black text-accent">#{lvl.id}</span>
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
                      <span className="text-[10px] font-black text-accent">הבא</span>
                    ) : null}
                  </div>
                </motion.button>
              );
            })}
          </div>
        )
      )}

      {/* Mysterious Horizon Banner */}
      <div className="glass-card rounded-3xl p-5 text-center space-y-2 border-dashed border-2 border-accent-soft">
        <div className="inline-flex items-center justify-center w-10 h-10 rounded-2xl bg-accent-soft text-accent mx-auto">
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
