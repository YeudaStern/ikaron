import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, MotionConfig } from 'framer-motion';
import { Sparkles, WifiOff } from 'lucide-react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { AuthScreen } from './components/AuthScreen';
import { HomeScreen } from './components/HomeScreen';
import { LevelsScreen } from './components/LevelsScreen';
import { CommunityBankScreen } from './components/CommunityBankScreen';
import { GameScreen } from './components/GameScreen';
import { OnlineScreen } from './components/OnlineScreen';
import { ProfileScreen } from './components/ProfileScreen';
import { SpeedRunScreen } from './components/SpeedRunScreen';
import { OnboardingModal } from './components/OnboardingModal';
import { BottomNav } from './components/BottomNav';
import { LoadingSpinner } from './components/LoadingSpinner';
import { getLevelById } from './data/levels';
import {
  customPuzzleToLevel,
  getCustomPuzzleById,
  getDailyChallengeLevel,
} from './services/communityFeaturesService';
import type { AppTab, CustomPuzzle } from './types/game';

interface NavState {
  tab: AppTab;
  levelId: number | null;
}

const ONBOARDING_KEY = 'ikaron_onboarding_seen_v1';

const AppShell: React.FC = () => {
  const { user, loading, claimReferralBonus } = useAuth();
  const [activeTab, setActiveTab] = useState<AppTab>('home');
  const [activeLevelId, setActiveLevelId] = useState<number | null>(null);
  const [playingDaily, setPlayingDaily] = useState(false);
  const [playingSpeedRun, setPlayingSpeedRun] = useState(false);
  const [activeCustomPuzzle, setActiveCustomPuzzle] = useState<CustomPuzzle | null>(null);
  const [showOnboarding, setShowOnboarding] = useState<boolean>(() => {
    try {
      return localStorage.getItem(ONBOARDING_KEY) !== '1';
    } catch {
      return false;
    }
  });
  const [inviteRoomCode, setInviteRoomCode] = useState<string | null>(null);
  const [emailPasswordCode, setEmailPasswordCode] = useState<string | null>(null);
  const [referralBanner, setReferralBanner] = useState<string | null>(null);
  const [isOffline, setIsOffline] = useState(!navigator.onLine);
  const navRef = useRef<NavState>({ tab: 'home', levelId: null });
  const pendingRefCode = useRef<string | null>(null);
  const pendingPuzzleId = useRef<string | null>(null);

  const navigateTo = useCallback((nextTab: AppTab, nextLevelId: number | null = null) => {
    setPlayingDaily(false);
    setPlayingSpeedRun(false);
    setActiveCustomPuzzle(null);
    const prev = navRef.current;
    if (prev.tab === nextTab && prev.levelId === nextLevelId) return;
    navRef.current = { tab: nextTab, levelId: nextLevelId };
    setActiveTab(nextTab);
    setActiveLevelId(nextLevelId);
    try {
      window.history.pushState({ tab: nextTab, levelId: nextLevelId }, '');
    } catch {
      // Ignore history API restrictions
    }
  }, []);

  const openDailyChallenge = useCallback(() => {
    setActiveLevelId(null);
    setPlayingSpeedRun(false);
    setActiveCustomPuzzle(null);
    setPlayingDaily(true);
    try {
      window.history.pushState({ tab: 'home', levelId: -1 }, '');
    } catch {
      // Ignore
    }
  }, []);

  const openSpeedRun = useCallback(() => {
    setActiveLevelId(null);
    setPlayingDaily(false);
    setActiveCustomPuzzle(null);
    setPlayingSpeedRun(true);
    try {
      window.history.pushState({ tab: 'home', levelId: -3 }, '');
    } catch {
      // Ignore
    }
  }, []);

  const openCustomPuzzle = useCallback((puzzle: CustomPuzzle) => {
    setActiveLevelId(null);
    setPlayingDaily(false);
    setPlayingSpeedRun(false);
    setActiveCustomPuzzle(puzzle);
    try {
      window.history.pushState({ tab: 'community', levelId: -2 }, '');
    } catch {
      // Ignore
    }
  }, []);

  // Phone / browser Back button navigates back inside the app instead of exiting
  useEffect(() => {
    try {
      window.history.replaceState({ tab: 'home', levelId: null }, '');
    } catch {
      // Ignore
    }

    const onPopState = (ev: PopStateEvent) => {
      setPlayingDaily(false);
      setPlayingSpeedRun(false);
      setActiveCustomPuzzle(null);
      const state = ev.state as NavState | null;
      if (state && typeof state.tab === 'string') {
        const lid = state.levelId && state.levelId > 0 ? state.levelId : null;
        navRef.current = { tab: state.tab, levelId: lid };
        setActiveTab(state.tab);
        setActiveLevelId(lid);
        return;
      }
      const cur = navRef.current;
      if (cur.levelId !== null) {
        navRef.current = { tab: cur.tab, levelId: null };
        setActiveLevelId(null);
      } else if (cur.tab !== 'home') {
        navRef.current = { tab: 'home', levelId: null };
        setActiveTab('home');
      }
    };

    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  // Detect deep-links: ?room=CODE, ?action=change-password&code=XXXXXX, ?ref=CODE, ?puzzle=ID
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const code = params.get('room');
    if (code && code.trim().length >= 4) {
      setInviteRoomCode(code.trim().toUpperCase());
      navigateTo('online', null);
    }
    const action = params.get('action');
    const pwdCode = params.get('code');
    if (action === 'change-password') {
      if (pwdCode && /^\d{6}$/.test(pwdCode)) {
        setEmailPasswordCode(pwdCode);
      }
      navigateTo('profile', null);
    }
    const ref = params.get('ref');
    if (ref && ref.trim().length >= 4) {
      pendingRefCode.current = ref.trim().toUpperCase();
    }
    const puzId = params.get('puzzle');
    if (puzId && puzId.trim().length >= 4) {
      pendingPuzzleId.current = puzId.trim();
    }
  }, [navigateTo]);

  // Process pending referral bonus & shared puzzle once user is authenticated
  useEffect(() => {
    if (!user) return;
    if (pendingRefCode.current) {
      const code = pendingRefCode.current;
      pendingRefCode.current = null;
      claimReferralBonus(code)
        .then((bonus) => {
          if (bonus > 0) {
            setReferralBanner(`ברוכים הבאים דרך שיתוף של חבר! קיבלתם +${bonus} מטבעות 🪙 בונוס!`);
            setTimeout(() => setReferralBanner(null), 6500);
          }
        })
        .catch(() => {});
    }
    if (pendingPuzzleId.current) {
      const pid = pendingPuzzleId.current;
      pendingPuzzleId.current = null;
      getCustomPuzzleById(pid)
        .then((puz) => {
          if (puz) openCustomPuzzle(puz);
        })
        .catch(() => {});
    }
  }, [user, claimReferralBonus, openCustomPuzzle]);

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

  const activeLevel = playingDaily
    ? getDailyChallengeLevel()
    : activeCustomPuzzle
    ? customPuzzleToLevel(activeCustomPuzzle)
    : activeLevelId
    ? getLevelById(activeLevelId)
    : null;
  const gameMode: 'normal' | 'daily' | 'custom' = playingDaily
    ? 'daily'
    : activeCustomPuzzle
    ? 'custom'
    : 'normal';

  const handleTabChange = (tab: AppTab) => {
    navigateTo(tab, null);
  };

  return (
    <MotionConfig reducedMotion={user.reduceMotion ? 'always' : 'user'}>
      <div className="relative min-h-dvh overflow-x-hidden studio-canvas text-stone-900 dark:text-[#f4f2f9] transition-colors">
        {/* Kinetic Ambient Studio Blobs (Dynamic per selected theme) */}
        <div
          aria-hidden="true"
          style={{ backgroundColor: 'var(--blob-1)' }}
          className="pointer-events-none fixed -top-28 -right-24 w-72 h-72 rounded-full blur-3xl animate-drift"
        />
        <div
          aria-hidden="true"
          style={{ backgroundColor: 'var(--blob-2)' }}
          className="pointer-events-none fixed bottom-20 -left-28 w-80 h-80 rounded-full blur-3xl animate-drift-reverse"
        />

        {isOffline && (
          <div className="relative z-20 bg-amber-500 text-stone-950 text-xs font-bold py-2 px-4 text-center flex items-center justify-center gap-2 safe-top">
            <WifiOff className="w-3.5 h-3.5" />
            אין חיבור לאינטרנט: המשחק ממשיך לעבוד במצב מקומי.
          </div>
        )}

        {referralBanner && (
          <div className="relative z-20 bg-emerald-500 text-white text-xs font-black py-2.5 px-4 text-center flex items-center justify-center gap-2">
            <Sparkles className="w-4 h-4 shrink-0" />
            <span>{referralBanner}</span>
          </div>
        )}

        <main className="relative max-w-lg mx-auto px-4 safe-top pt-4">
          <AnimatePresence mode="wait">
            {playingSpeedRun ? (
              <motion.div
                key="speed-run"
                initial={{ opacity: 0, scale: 0.96, y: 12 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.96, y: -12 }}
                transition={{ type: 'spring', stiffness: 380, damping: 30 }}
              >
                <SpeedRunScreen onBack={() => navigateTo('home', null)} />
              </motion.div>
            ) : activeLevel ? (
              <motion.div
                key={`game-${gameMode}-${activeLevel.id}`}
                initial={{ opacity: 0, scale: 0.97, x: -18 }}
                animate={{ opacity: 1, scale: 1, x: 0 }}
                exit={{ opacity: 0, scale: 0.97, x: 18 }}
                transition={{ type: 'spring', stiffness: 380, damping: 30 }}
              >
                <GameScreen
                  key={`${gameMode}-${activeLevel.id}`}
                  level={activeLevel}
                  mode={gameMode}
                  customPuzzle={activeCustomPuzzle}
                  onBack={() => navigateTo(activeTab, null)}
                  onNextLevel={(nextId) => navigateTo(activeTab, nextId)}
                  onGoToCommunity={() => navigateTo('community', null)}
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
                    onPlayLevel={(id) => navigateTo('home', id)}
                    onPlayDailyChallenge={openDailyChallenge}
                    onPlaySpeedRun={openSpeedRun}
                    onOpenGuide={() => setShowOnboarding(true)}
                    onGoToOnline={() => navigateTo('online', null)}
                    onGoToLevels={() => navigateTo('levels', null)}
                    onGoToProfile={() => navigateTo('profile', null)}
                    onGoToCommunity={() => navigateTo('community', null)}
                  />
                )}
                {activeTab === 'levels' && (
                  <LevelsScreen
                    onSelectLevel={(id) => navigateTo('levels', id)}
                    onPlayCustomPuzzle={openCustomPuzzle}
                  />
                )}
                {activeTab === 'community' && (
                  <CommunityBankScreen onPlayCustomPuzzle={openCustomPuzzle} />
                )}
                {activeTab === 'online' && (
                  <OnlineScreen
                    initialRoomCode={inviteRoomCode}
                    onGoToCommunity={() => navigateTo('community', null)}
                  />
                )}
                {activeTab === 'profile' && (
                  <ProfileScreen
                    initialPasswordCode={emailPasswordCode}
                    onGoToCommunity={() => navigateTo('community', null)}
                    onPlayCustomPuzzle={openCustomPuzzle}
                  />
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </main>

        <OnboardingModal
          open={showOnboarding}
          onClose={() => {
            try {
              localStorage.setItem(ONBOARDING_KEY, '1');
            } catch {
              // ignore
            }
            setShowOnboarding(false);
          }}
        />

        {!activeLevel && !playingSpeedRun && (
          <BottomNav activeTab={activeTab} onChangeTab={handleTabChange} />
        )}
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
