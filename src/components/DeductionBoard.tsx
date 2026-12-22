import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { CheckCircle2, HelpCircle, XCircle, Filter } from 'lucide-react';
import type { DeductionEntry } from '../types/game';

type BoardFilter = 'all' | 'match' | 'nomatch' | 'question';

interface DeductionBoardProps {
  entries: DeductionEntry[];
  emptyMessage?: string;
}

export const DeductionBoard: React.FC<DeductionBoardProps> = ({
  entries,
  emptyMessage = 'הלוח עדיין ריק. בדקו מילה ראשונה או שאלו שאלת כן/לא כדי להתחיל לחקור!',
}) => {
  const [filter, setFilter] = useState<BoardFilter>('all');

  const counts = {
    all: entries.length,
    match: entries.filter((e) => e.inputType === 'word' && e.verdict === 'yes').length,
    nomatch: entries.filter((e) => e.inputType === 'word' && e.verdict === 'no').length,
    question: entries.filter((e) => e.inputType === 'question').length,
  };

  const filtered = entries.filter((entry) => {
    if (filter === 'all') return true;
    if (filter === 'match') return entry.inputType === 'word' && entry.verdict === 'yes';
    if (filter === 'nomatch') return entry.inputType === 'word' && entry.verdict === 'no';
    return entry.inputType === 'question';
  });

  return (
    <div className="space-y-3">
      {/* Filter Pills */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
        <Filter className="w-3.5 h-3.5 text-slate-400 shrink-0 ml-1" />
        {(
          [
            { id: 'all', label: `הכל (${counts.all})`, activeClass: 'bg-slate-800 text-white dark:bg-white dark:text-slate-900' },
            { id: 'match', label: `מתאים (${counts.match})`, activeClass: 'bg-emerald-500 text-white' },
            { id: 'nomatch', label: `לא מתאים (${counts.nomatch})`, activeClass: 'bg-rose-500 text-white' },
            { id: 'question', label: `שאלות (${counts.question})`, activeClass: 'bg-sky-500 text-white' },
          ] as const
        ).map((pill) => (
          <button
            key={pill.id}
            type="button"
            onClick={() => setFilter(pill.id)}
            className={`px-3 py-1.5 rounded-full text-xs font-bold whitespace-nowrap transition-all ${
              filter === pill.id
                ? pill.activeClass
                : 'bg-slate-200/70 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 hover:bg-slate-300/60 dark:hover:bg-slate-700/70'
            }`}
          >
            {pill.label}
          </button>
        ))}
      </div>

      {/* Entries Feed */}
      {filtered.length === 0 ? (
        <div className="glass-card rounded-2xl p-6 text-center text-xs text-slate-500 dark:text-slate-400">
          {entries.length === 0 ? emptyMessage : 'אין רשומות בסינון הנוכחי.'}
        </div>
      ) : (
        <div className="space-y-2">
          <AnimatePresence initial={false}>
            {filtered.map((entry) => {
              const isQuestion = entry.inputType === 'question';
              const isMatch = !isQuestion && entry.verdict === 'yes';
              const isNoMatch = !isQuestion && entry.verdict === 'no';

              const cardStyle = isQuestion
                ? 'border-sky-500/30 bg-sky-500/8 dark:bg-sky-950/35'
                : isMatch
                ? 'border-emerald-500/35 bg-emerald-500/10 dark:bg-emerald-950/35'
                : isNoMatch
                ? 'border-rose-500/35 bg-rose-500/10 dark:bg-rose-950/35'
                : 'border-amber-500/35 bg-amber-500/10 dark:bg-amber-950/35';

              const badgeStyle = isQuestion
                ? 'bg-sky-500/20 text-sky-600 dark:text-sky-300'
                : isMatch
                ? 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300'
                : isNoMatch
                ? 'bg-rose-500/20 text-rose-700 dark:text-rose-300'
                : 'bg-amber-500/20 text-amber-700 dark:text-amber-300';

              const badgeLabel = isQuestion
                ? 'שאלת כן/לא'
                : isMatch
                ? 'מתאים לכלל'
                : isNoMatch
                ? 'לא מתאים'
                : 'קלט לא תקין';

              return (
                <motion.div
                  key={entry.id}
                  layout
                  initial={{ opacity: 0, y: -10, scale: 0.97 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.95 }}
                  transition={{ duration: 0.22 }}
                  className={`rounded-2xl border p-3.5 flex items-center justify-between gap-3 ${cardStyle}`}
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <div className="mt-0.5 shrink-0">
                      {isQuestion ? (
                        <HelpCircle className="w-5 h-5 text-sky-500" />
                      ) : isMatch ? (
                        <CheckCircle2 className="w-5 h-5 text-emerald-500" />
                      ) : (
                        <XCircle className="w-5 h-5 text-rose-500" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="font-bold text-sm break-words">{entry.input}</div>
                      <div className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                        {entry.shortReply}
                      </div>
                    </div>
                  </div>
                  <span
                    className={`text-[11px] font-bold px-2.5 py-1 rounded-full shrink-0 ${badgeStyle}`}
                  >
                    {badgeLabel}
                  </span>
                </motion.div>
              );
            })}
          </AnimatePresence>
        </div>
      )}
    </div>
  );
};
