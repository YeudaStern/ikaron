import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion, MotionConfig } from 'framer-motion';
import { WifiOff } from 'lucide-react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { AuthScreen } from './components/AuthScreen';
import { HomeScreen } from './components/HomeScreen';
import { LevelsScreen } from './components/LevelsScreen';
import { GameScreen } from './components/GameScreen';
import { OnlineScreen } from './components/OnlineScreen';
import { ProfileScreen } from './components/ProfileScreen';
import { BottomNav } from './components/BottomNav';
import { LoadingSpinner } from './components/LoadingSpinner';
import { getLevelById } from './data/levels';
import type { AppTab } from './types/game';

const AppShell: React.FC = () => {
  const { user, loading } = useAuth();
  const [activeTab, setActiveTab] = useState<AppTab>('home');
  const [activeLevelId, setActiveLevelId] = useState<number | null>(null);
  const [inviteRoomCode, setInviteRoomCode] = useState<string | null>(null);
  const [emailPasswordCode, setEmailPasswordCode] = useState<string | null>(null);
  const [isOffline, setIsOffline] = useState(!navigator.onLine);

  // Detect WhatsApp room deep-link (?room=CODE) & email password-change link (?action=change-password&code=XXXXXX)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const code = params.get('room');
    if (code && code.trim().length >= 4) {
      setInviteRoomCode(code.trim().toUpperCase());
      setActiveTab('online');
    }
    const action = params.get('action');
    const pwdCode = params.get('code');
    if (action === 'change-password') {
      if (pwdCode && /^\d{6}$/.test(pwdCode)) {
        setEmailPasswordCode(pwdCode);
      }
      setActiveTab('profile');
    }
  }, []);

  useEffect(() => {
    const goOffline = () => setIsOffline(true);
    const goOnline = () => setIsOffline(false);
    window.addEventListener('offline', goOffline);
    window.addEventListener('online', goOnline);
    return () => {
      window.removeEventListener('offline', goOffline);
      window.removeEventListener('online', goOnline);
    };
  }, []);

  if (loading) {
    return (
      <div className="min-h-dvh flex items-center justify-center bg-slate-950 text-slate-200">
        <LoadingSpinner size="lg" label="טוען את עיקרון..." />
      </div>
    );
  }

  if (!user) {
    return <AuthScreen />;
  }

  const activeLevel = activeLevelId ? getLevelById(activeLevelId) : null;

  const handleTabChange = (tab: AppTab) => {
    setActiveLevelId(null);
    setActiveTab(tab);
  };

  return (
    <MotionConfig reducedMotion={user.reduceMotion ? 'always' : 'user'}>
      <div className="min-h-dvh bg-gradient-to-b from-slate-100 via-slate-50 to-indigo-50/40 dark:from-slate-950 dark:via-slate-950 dark:to-indigo-950/25 text-slate-900 dark:text-slate-50 transition-colors">
        {isOffline && (
          <div className="bg-amber-500 text-slate-950 text-xs font-bold py-2 px-4 text-center flex items-center justify-center gap-2 safe-top">
            <WifiOff className="w-3.5 h-3.5" />
            אין חיבור לאינטרנט — המשחק ממשיך לעבוד במצב מקומי.
          </div>
        )}

        <main className="max-w-lg mx-auto px-4 safe-top pt-4">
          <AnimatePresence mode="wait">
            {activeLevel ? (
              <motion.div
                key={`game-${activeLevel.id}`}
                initial={{ opacity: 0, x: -16 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 16 }}
                transition={{ duration: 0.2 }}
              >
                <GameScreen
                  key={activeLevel.id}
                  level={activeLevel}
                  onBack={() => setActiveLevelId(null)}
                  onNextLevel={(nextId) => setActiveLevelId(nextId)}
                />
              </motion.div>
            ) : (
              <motion.div
                key={activeTab}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.18 }}
              >
                {activeTab === 'home' && (
                  <HomeScreen
                    onPlayLevel={(id) => setActiveLevelId(id)}
                    onGoToOnline={() => setActiveTab('online')}
                    onGoToLevels={() => setActiveTab('levels')}
                  />
                )}
                {activeTab === 'levels' && (
                  <LevelsScreen onSelectLevel={(id) => setActiveLevelId(id)} />
                )}
                {activeTab === 'online' && <OnlineScreen initialRoomCode={inviteRoomCode} />}
                {activeTab === 'profile' && <ProfileScreen initialPasswordCode={emailPasswordCode} />}
              </motion.div>
            )}
          </AnimatePresence>
        </main>

        <BottomNav activeTab={activeTab} onChangeTab={handleTabChange} />
      </div>
    </MotionConfig>
  );
};

export function App() {
  return (
    <AuthProvider>
      <AppShell />
    </AuthProvider>
  );
}

export default App;
