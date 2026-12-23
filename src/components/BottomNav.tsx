import React from 'react';
import { motion } from 'framer-motion';
import { HeartHandshake, Home, Map, Swords, User } from 'lucide-react';
import type { AppTab } from '../types/game';

interface BottomNavProps {
  activeTab: AppTab;
  onChangeTab: (tab: AppTab) => void;
}

const NAV_ITEMS: { id: AppTab; label: string; icon: React.FC<{ className?: string }> }[] = [
  { id: 'home', label: 'בית', icon: Home },
  { id: 'levels', label: 'שלבים', icon: Map },
  { id: 'community', label: 'תרומות', icon: HeartHandshake },
  { id: 'online', label: 'אונליין', icon: Swords },
  { id: 'profile', label: 'פרופיל', icon: User },
];

export const BottomNav: React.FC<BottomNavProps> = ({ activeTab, onChangeTab }) => {
  return (
    <nav
      aria-label="ניווט ראשי"
      className="fixed bottom-0 inset-x-0 z-40 glass-panel border-t border-stone-200/90 dark:border-stone-800/90 safe-bottom"
    >
      <div className="max-w-lg mx-auto grid grid-cols-5 px-2 pt-2">
        {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
          const active = activeTab === id;
          return (
            <motion.button
              key={id}
              type="button"
              whileTap={{ scale: 0.88 }}
              onClick={() => onChangeTab(id)}
              className={`relative min-h-13 flex flex-col items-center justify-center gap-1 py-1.5 rounded-2xl transition-colors ${
                active
                  ? 'text-orange-600 dark:text-orange-400'
                  : 'text-stone-500 dark:text-stone-400 hover:text-stone-800 dark:hover:text-stone-200'
              }`}
            >
              {active && (
                <motion.div
                  layoutId="ikaronNavPill"
                  transition={{ type: 'spring', stiffness: 460, damping: 32 }}
                  className="absolute inset-x-1.5 inset-y-1 rounded-2xl bg-orange-500/14 dark:bg-orange-500/18 border border-orange-500/25"
                />
              )}
              <motion.div
                animate={{ scale: active ? 1.12 : 1, y: active ? -1 : 0 }}
                transition={{ type: 'spring', stiffness: 450, damping: 24 }}
                className="relative z-10 p-1"
              >
                <Icon className="w-5 h-5" />
              </motion.div>
              <span className={`relative z-10 text-[11px] ${active ? 'font-black' : 'font-medium'}`}>
                {label}
              </span>
            </motion.button>
          );
        })}
      </div>
    </nav>
  );
};
