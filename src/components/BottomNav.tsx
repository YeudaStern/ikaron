import React from 'react';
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
      className="fixed bottom-0 inset-x-0 z-40 glass-panel border-t border-slate-200/80 dark:border-slate-800/80 safe-bottom"
    >
      <div className="max-w-lg mx-auto grid grid-cols-5 px-2 pt-2">
        {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
          const active = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onChangeTab(id)}
              className={`min-h-13 flex flex-col items-center justify-center gap-1 py-1.5 rounded-2xl transition-all ${
                active
                  ? 'text-indigo-600 dark:text-indigo-400'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              <div className={`p-1.5 rounded-xl transition-all ${active ? 'bg-indigo-500/15 scale-105' : ''}`}>
                <Icon className="w-5 h-5" />
              </div>
              <span className={`text-[11px] ${active ? 'font-black' : 'font-medium'}`}>{label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};
