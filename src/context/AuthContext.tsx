import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import {
  createUserWithEmailAndPassword,
  deleteUser,
  getRedirectResult,
  GoogleAuthProvider,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  updateEmail as fbUpdateEmail,
  updatePassword as fbUpdatePassword,
  updateProfile as fbUpdateProfile,
} from 'firebase/auth';
import { collection, deleteDoc, doc, getDoc, getDocs, query, setDoc, updateDoc, where } from 'firebase/firestore';
import { auth, db, isFirebaseConfigured } from '../services/firebase';
import {
  executeCoinTransfer,
  generateTransferCode,
  getTodayDateKey,
} from '../services/economyService';
import {
  claimFromDonation,
  createCommunityDonation,
} from '../services/donationService';
import {
  getDailyQuests,
  saveDailyChallengeEntry,
  syncLeaderboardEntry,
} from '../services/communityFeaturesService';
import {
  ECONOMY_COSTS,
  type CoinTransferRecord,
  type CommunityDonation,
  type CompletedLevelRecord,
  type DonationCurrency,
  type UserProfile,
} from '../types/game';

interface PendingCodeState {
  code: string;
  expiresAt: number;
}

interface AuthContextValue {
  user: UserProfile | null;
  loading: boolean;
  isLocalMode: boolean;
  signUp: (email: string, password: string, displayName: string) => Promise<void>;
  login: (email: string, password: string) => Promise<void>;
  loginWithGoogle: () => Promise<void>;
  loginAsDemo: () => Promise<void>;
  logout: () => Promise<void>;
  deleteAccount: () => Promise<void>;
  resetPassword: (email: string) => Promise<void>;
  updateUserProfile: (
    patch: Partial<Pick<UserProfile, 'displayName' | 'avatar' | 'theme' | 'soundEnabled' | 'reduceMotion'>>
  ) => Promise<void>;
  updateUserEmail: (newEmail: string) => Promise<void>;
  requestPasswordChangeCode: () => Promise<{ sentViaEmail: boolean; demoCode?: string; emailError?: string }>;
  verifyAndChangePassword: (code: string, newPassword: string, confirmPassword: string) => Promise<void>;
  adjustBalances: (deltaCoins: number, deltaGems?: number) => Promise<boolean>;
  skipLevel: (levelId: number) => Promise<boolean>;
  sendCoins: (toCode: string, amount: number) => Promise<CoinTransferRecord>;
  donateToCommunity: (params: {
    currency: DonationCurrency;
    amount: number;
    note?: string;
  }) => Promise<{ bonusCoins: number; bonusGems: number; generosityPoints: number }>;
  claimCommunityDonation: (
    donation: CommunityDonation,
    requestedAmount: number
  ) => Promise<{ claimedAmount: number; currency: DonationCurrency }>;
  recordShareReward: () => Promise<{ rewardedCoins: number }>;
  rewardPuzzleCreation: () => Promise<{ rewardedCoins: number; rewardedGems: number }>;
  claimDailyQuest: (questId: 'solve' | 'share' | 'community') => Promise<{ coins: number; gems: number }>;
  completeDailyChallenge: (turnsUsed: number) => Promise<{ coins: number; gems: number; alreadyCompleted: boolean }>;
  claimReferralBonus: (refCode: string) => Promise<number>;
  recordGameWin: (params: {
    levelId: number;
    stars: number;
    turnsUsed: number;
    hintsUsedInGame: number;
    coinsEarned: number;
    gemsEarned: number;
  }) => Promise<void>;
  recordGameLoss: (params: {
    hintsUsedInGame: number;
    freezeStreak?: boolean;
    levelId?: number;
    turnsUsed?: number;
  }) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const LOCAL_USERS_KEY = 'ikaron_local_users_v1';
const LOCAL_ACTIVE_UID_KEY = 'ikaron_active_uid_v1';
const PENDING_CODE_KEY = 'ikaron_pwd_code_v1';

interface LocalUserEntry {
  password: string;
  profile: UserProfile;
}

function loadLocalUsers(): Record<string, LocalUserEntry> {
  try {
    const raw = localStorage.getItem(LOCAL_USERS_KEY);
    return raw ? (JSON.parse(raw) as Record<string, LocalUserEntry>) : {};
  } catch {
    return {};
  }
}

function saveLocalUsers(users: Record<string, LocalUserEntry>) {
  localStorage.setItem(LOCAL_USERS_KEY, JSON.stringify(users));
}

function hydrateProfile(
  raw: Partial<UserProfile> & { uid: string; email: string; displayName: string }
): UserProfile {
  const now = Date.now();
  return {
    ...raw,
    uid: raw.uid,
    displayName: raw.displayName.trim() || 'שחקן עיקרון',
    email: raw.email.trim().toLowerCase(),
    avatar: raw.avatar || 'owl',
    transferCode: raw.transferCode || generateTransferCode(),
    coins: typeof raw.coins === 'number' ? raw.coins : ECONOMY_COSTS.STARTING_COINS,
    gems: typeof raw.gems === 'number' ? raw.gems : ECONOMY_COSTS.STARTING_GEMS,
    dailyTransferredAmount: raw.dailyTransferredAmount ?? 0,
    dailyTransferDate: raw.dailyTransferDate || getTodayDateKey(),
    currentLevel: raw.currentLevel ?? 1,
    completedLevels: raw.completedLevels ?? {},
    totalWins: raw.totalWins ?? 0,
    totalLosses: raw.totalLosses ?? 0,
    hintsUsed: raw.hintsUsed ?? 0,
    currentStreak: raw.currentStreak ?? 0,
    bestStreak: raw.bestStreak ?? 0,
    theme: raw.theme || 'dark',
    soundEnabled: raw.soundEnabled ?? true,
    reduceMotion: raw.reduceMotion ?? false,
    createdAt: raw.createdAt ?? now,
    updatedAt: raw.updatedAt ?? now,
  };
}

function mapFirebaseError(err: unknown): string {
  const code = (err as { code?: string })?.code || '';
  switch (code) {
    case 'auth/email-already-in-use':
      return 'כתובת האימייל כבר רשומה במערכת.';
    case 'auth/invalid-email':
      return 'כתובת אימייל לא תקינה.';
    case 'auth/weak-password':
      return 'הסיסמה חייבת להכיל לפחות 6 תווים.';
    case 'auth/user-not-found':
    case 'auth/wrong-password':
    case 'auth/invalid-credential':
      return 'אימייל או סיסמה שגויים.';
    case 'auth/popup-closed-by-user':
      return 'חלון ההתחברות עם Google נסגר לפני השלמת התהליך.';
    case 'auth/popup-blocked':
      return 'הדפדפן חסם חלונות קופצים: מעביר אוטומטית להתחברות במסך מלא...';
    case 'auth/unauthorized-domain':
      return 'הדומיין הנוכחי אינו מאושר ב-Firebase Authentication (הוסיפו אותו ב-Authorized Domains).';
    case 'auth/requires-recent-login':
      return 'למען האבטחה, יש להתנתק ולהתחבר מחדש לפני שינוי אימייל או סיסמה.';
    case 'auth/network-request-failed':
      return 'אין חיבור לרשת. בדקו את החיבור ונסו שוב.';
    default:
      return err instanceof Error ? err.message : 'אירעה שגיאה בלתי צפויה. נסו שוב.';
  }
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const isLocalMode = !isFirebaseConfigured || !auth || !db;

  useEffect(() => {
    const theme = user?.theme ?? 'dark';
    const root = document.documentElement;
    if (theme === 'dark') root.classList.add('dark');
    else root.classList.remove('dark');
  }, [user?.theme]);

  useEffect(() => {
    if (isLocalMode) {
      const activeUid = localStorage.getItem(LOCAL_ACTIVE_UID_KEY);
      if (activeUid) {
        const users = loadLocalUsers();
        const foundKey = Object.keys(users).find((k) => users[k].profile.uid === activeUid);
        if (foundKey) {
          const hydrated = hydrateProfile(users[foundKey].profile);
          users[foundKey].profile = hydrated;
          saveLocalUsers(users);
          setUser(hydrated);
        }
      }
      setLoading(false);
      return;
    }

    // Complete any pending Google redirect login seamlessly
    getRedirectResult(auth!).catch(() => {});

    const unsub = onAuthStateChanged(auth!, async (fbUser) => {
      if (!fbUser) {
        setUser(null);
        setLoading(false);
        return;
      }
      try {
        const ref = doc(db!, 'users', fbUser.uid);
        const snap = await getDoc(ref);
        if (snap.exists()) {
          const existing = snap.data() as UserProfile;
          const hydrated = hydrateProfile({
            ...existing,
            avatar: existing.avatar || fbUser.photoURL || 'owl',
            displayName: existing.displayName || fbUser.displayName || 'שחקן עיקרון',
          });
          setUser(hydrated);
        } else {
          const fresh = hydrateProfile({
            uid: fbUser.uid,
            email: fbUser.email || '',
            displayName: fbUser.displayName || 'שחקן עיקרון',
            avatar: fbUser.photoURL || 'owl',
          });
          await setDoc(ref, fresh);
          await setDoc(
            doc(db!, 'transferCodes', fresh.transferCode.toUpperCase()),
            { uid: fresh.uid, displayName: fresh.displayName, updatedAt: fresh.updatedAt },
            { merge: true }
          ).catch(() => {});
          setUser(fresh);
        }
      } catch (err) {
        console.error('Failed loading Firestore profile:', err);
        setUser(
          hydrateProfile({
            uid: fbUser.uid,
            email: fbUser.email || '',
            displayName: fbUser.displayName || 'שחקן עיקרון',
            avatar: fbUser.photoURL || 'owl',
          })
        );
      } finally {
        setLoading(false);
      }
    });

    return () => unsub();
  }, [isLocalMode]);

  const persistProfile = useCallback(
    async (updated: UserProfile) => {
      setUser(updated);
      const isDemoUser = updated.uid.startsWith('local_');
      if (isLocalMode || isDemoUser) {
        const users = loadLocalUsers();
        const entryKey = Object.keys(users).find((k) => users[k].profile.uid === updated.uid);
        if (entryKey) {
          users[entryKey].profile = updated;
          saveLocalUsers(users);
        }
        return;
      }
      if (db) {
        try {
          const cleanPayload = Object.fromEntries(
            Object.entries(updated).filter(([, v]) => v !== undefined)
          );
          await setDoc(doc(db, 'users', updated.uid), cleanPayload, { merge: true });
          if (updated.transferCode) {
            await setDoc(
              doc(db, 'transferCodes', updated.transferCode.toUpperCase()),
              {
                uid: updated.uid,
                displayName: updated.displayName,
                updatedAt: updated.updatedAt,
              },
              { merge: true }
            );
          }
          syncLeaderboardEntry(updated).catch(() => {});
        } catch (err) {
          console.error('Failed to persist profile to Firestore:', err);
        }
      }
    },
    [isLocalMode]
  );

  const signUp = useCallback(
    async (email: string, password: string, displayName: string) => {
      const normEmail = email.trim().toLowerCase();
      if (!normEmail || !normEmail.includes('@')) throw new Error('יש להזין כתובת אימייל תקינה.');
      if (password.length < 6) throw new Error('הסיסמה חייבת להכיל לפחות 6 תווים.');
      if (displayName.trim().length < 2) throw new Error('יש להזין שם תצוגה באורך 2 תווים לפחות.');

      if (isLocalMode) {
        const users = loadLocalUsers();
        if (users[normEmail]) throw new Error('כתובת האימייל כבר רשומה במערכת.');
        const uid = `local_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
        const profile = hydrateProfile({ uid, email: normEmail, displayName });
        users[normEmail] = { password, profile };
        saveLocalUsers(users);
        localStorage.setItem(LOCAL_ACTIVE_UID_KEY, uid);
        setUser(profile);
        return;
      }

      try {
        const cred = await createUserWithEmailAndPassword(auth!, normEmail, password);
        await fbUpdateProfile(cred.user, { displayName: displayName.trim() });
        const profile = hydrateProfile({ uid: cred.user.uid, email: normEmail, displayName });
        await setDoc(doc(db!, 'users', cred.user.uid), profile);
        await setDoc(
          doc(db!, 'transferCodes', profile.transferCode.toUpperCase()),
          { uid: profile.uid, displayName: profile.displayName, updatedAt: profile.updatedAt },
          { merge: true }
        ).catch(() => {});
        setUser(profile);
      } catch (err) {
        throw new Error(mapFirebaseError(err));
      }
    },
    [isLocalMode]
  );

  const login = useCallback(
    async (email: string, password: string) => {
      const normEmail = email.trim().toLowerCase();
      if (!normEmail || !password) throw new Error('יש למלא אימייל וסיסמה.');

      if (isLocalMode) {
        const users = loadLocalUsers();
        const entry = users[normEmail];
        if (!entry || entry.password !== password) {
          throw new Error('אימייל או סיסמה שגויים.');
        }
        const hydrated = hydrateProfile(entry.profile);
        entry.profile = hydrated;
        saveLocalUsers(users);
        localStorage.setItem(LOCAL_ACTIVE_UID_KEY, hydrated.uid);
        setUser(hydrated);
        return;
      }

      try {
        await signInWithEmailAndPassword(auth!, normEmail, password);
      } catch (err) {
        throw new Error(mapFirebaseError(err));
      }
    },
    [isLocalMode]
  );

  const loginWithGoogle = useCallback(async () => {
    if (isLocalMode) {
      throw new Error(
        'התחברות עם Google דורשת חיבור ל-Firebase (הגדרת מפתחות VITE_FIREBASE_* והפעלת Google Sign-In ב-Firebase Console).'
      );
    }

    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });

    try {
      const cred = await signInWithPopup(auth!, provider);
      const fbUser = cred.user;
      const ref = doc(db!, 'users', fbUser.uid);
      const snap = await getDoc(ref);

      if (snap.exists()) {
        const existing = snap.data() as UserProfile;
        const merged = hydrateProfile({
          ...existing,
          displayName: existing.displayName || fbUser.displayName || 'שחקן עיקרון',
          email: fbUser.email || existing.email,
          avatar: existing.avatar === 'owl' && fbUser.photoURL ? fbUser.photoURL : existing.avatar,
          updatedAt: Date.now(),
        });
        await setDoc(ref, merged, { merge: true });
        setUser(merged);
      } else {
        const fresh = hydrateProfile({
          uid: fbUser.uid,
          email: fbUser.email || '',
          displayName: fbUser.displayName || 'שחקן עיקרון',
          avatar: fbUser.photoURL || 'owl',
        });
        await setDoc(ref, fresh);
        await setDoc(
          doc(db!, 'transferCodes', fresh.transferCode.toUpperCase()),
          { uid: fresh.uid, displayName: fresh.displayName, updatedAt: fresh.updatedAt },
          { merge: true }
        ).catch(() => {});
        setUser(fresh);
      }
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      if (
        code === 'auth/popup-blocked' ||
        code === 'auth/operation-not-supported-in-this-environment' ||
        code === 'auth/cancelled-popup-request'
      ) {
        await signInWithRedirect(auth!, provider);
        return;
      }
      throw new Error(mapFirebaseError(err));
    }
  }, [isLocalMode]);

  const loginAsDemo = useCallback(async () => {
    const demoEmail = 'demo@ikaron.app';
    const users = loadLocalUsers();
    if (!users[demoEmail]) {
      const profile = hydrateProfile({
        uid: 'local_demo_player',
        email: demoEmail,
        displayName: 'בלש עיקרון',
        coins: ECONOMY_COSTS.STARTING_COINS,
        gems: ECONOMY_COSTS.STARTING_GEMS,
      });
      users[demoEmail] = { password: 'demo1234', profile };
      saveLocalUsers(users);
    }
    const hydrated = hydrateProfile(users[demoEmail].profile);
    users[demoEmail].profile = hydrated;
    saveLocalUsers(users);
    localStorage.setItem(LOCAL_ACTIVE_UID_KEY, hydrated.uid);
    setUser(hydrated);
  }, []);

  const logout = useCallback(async () => {
    localStorage.removeItem(LOCAL_ACTIVE_UID_KEY);
    if (!isLocalMode && auth?.currentUser) {
      await signOut(auth);
    }
    setUser(null);
  }, [isLocalMode]);

  const resetPassword = useCallback(
    async (email: string) => {
      const normEmail = email.trim().toLowerCase();
      if (!normEmail || !normEmail.includes('@')) throw new Error('יש להזין כתובת אימייל תקינה.');
      if (isLocalMode) {
        const users = loadLocalUsers();
        if (!users[normEmail]) throw new Error('לא נמצא חשבון עם כתובת האימייל הזו במצב המקומי.');
        return;
      }
      try {
        await sendPasswordResetEmail(auth!, normEmail);
      } catch (err) {
        throw new Error(mapFirebaseError(err));
      }
    },
    [isLocalMode]
  );

  const updateUserProfile = useCallback(
    async (
      patch: Partial<Pick<UserProfile, 'displayName' | 'avatar' | 'theme' | 'soundEnabled' | 'reduceMotion'>>
    ) => {
      if (!user) return;
      const updated: UserProfile = { ...user, ...patch, updatedAt: Date.now() };
      if (!isLocalMode && auth?.currentUser && patch.displayName) {
        await fbUpdateProfile(auth.currentUser, { displayName: patch.displayName }).catch(() => {});
      }
      await persistProfile(updated);
    },
    [user, isLocalMode, persistProfile]
  );

  const updateUserEmail = useCallback(
    async (newEmail: string) => {
      if (!user) return;
      const normEmail = newEmail.trim().toLowerCase();
      if (!normEmail.includes('@')) throw new Error('כתובת אימייל לא תקינה.');

      if (isLocalMode) {
        const users = loadLocalUsers();
        if (users[normEmail] && users[normEmail].profile.uid !== user.uid) {
          throw new Error('כתובת האימייל כבר בשימוש.');
        }
        const oldKey = Object.keys(users).find((k) => users[k].profile.uid === user.uid);
        if (oldKey) {
          const entry = users[oldKey];
          delete users[oldKey];
          entry.profile = { ...user, email: normEmail, updatedAt: Date.now() };
          users[normEmail] = entry;
          saveLocalUsers(users);
          setUser(entry.profile);
        }
        return;
      }

      try {
        if (auth?.currentUser) {
          await fbUpdateEmail(auth.currentUser, normEmail);
          await updateDoc(doc(db!, 'users', user.uid), { email: normEmail, updatedAt: Date.now() });
          setUser({ ...user, email: normEmail, updatedAt: Date.now() });
        }
      } catch (err) {
        throw new Error(mapFirebaseError(err));
      }
    },
    [user, isLocalMode]
  );

  const requestPasswordChangeCode = useCallback(async () => {
    if (!user) throw new Error('יש להתחבר לחשבון.');
    const code = String(Math.floor(100000 + Math.random() * 900000));
    const pending: PendingCodeState = {
      code,
      expiresAt: Date.now() + 10 * 60 * 1000, // 10 minutes
    };
    sessionStorage.setItem(PENDING_CODE_KEY, JSON.stringify(pending));

    if (!user.email || !user.email.includes('@')) {
      return {
        sentViaEmail: false,
        demoCode: code,
        emailError: 'לא מוגדרת כתובת אימייל בחשבון. הזינו ושמרו אימייל למעלה ונסו שוב.',
      };
    }

    let emailError: string | undefined;
    try {
      const res = await fetch('/api/send-code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: user.email,
          displayName: user.displayName,
          code,
          appUrl: window.location.origin,
        }),
      });
      if (res.ok) {
        return { sentViaEmail: true };
      }
      const errBody = (await res.json().catch(() => null)) as {
        error?: string;
        message?: string;
        detail?: string;
      } | null;
      if (errBody?.detail || errBody?.message || errBody?.error) {
        emailError = errBody.detail || errBody.message || errBody.error;
      } else {
        emailError = `HTTP ${res.status}`;
      }
    } catch (err) {
      emailError = err instanceof Error ? err.message : 'שגיאת רשת בשליחת המייל';
    }
    return { sentViaEmail: false, demoCode: code, emailError };
  }, [user]);

  const verifyAndChangePassword = useCallback(
    async (code: string, newPassword: string, confirmPassword: string) => {
      if (!user) throw new Error('יש להתחבר לחשבון.');
      const trimmedCode = code.trim();
      if (!/^\d{6}$/.test(trimmedCode)) {
        throw new Error('יש להזין קוד אימות בן 6 ספרות שנשלח למייל.');
      }

      const raw = sessionStorage.getItem(PENDING_CODE_KEY);
      if (!raw) {
        throw new Error('לא נמצא קוד אימות פעיל. לחצו תחילה על "שלח קוד אימות למייל".');
      }
      const pending = JSON.parse(raw) as PendingCodeState;
      if (Date.now() > pending.expiresAt) {
        sessionStorage.removeItem(PENDING_CODE_KEY);
        throw new Error('תוקף קוד האימות פג. שלחו קוד חדש.');
      }
      if (pending.code !== trimmedCode) {
        throw new Error('קוד האימות שגוי. בדקו במייל ונסו שוב.');
      }
      if (newPassword.length < 6) {
        throw new Error('הסיסמה החדשה חייבת להכיל לפחות 6 תווים.');
      }
      if (newPassword !== confirmPassword) {
        throw new Error('הסיסמאות אינן תואמות.');
      }

      if (isLocalMode) {
        const users = loadLocalUsers();
        const key = Object.keys(users).find((k) => users[k].profile.uid === user.uid);
        if (key) {
          users[key].password = newPassword;
          saveLocalUsers(users);
        }
        sessionStorage.removeItem(PENDING_CODE_KEY);
        return;
      }

      try {
        if (auth?.currentUser) {
          await fbUpdatePassword(auth.currentUser, newPassword);
          sessionStorage.removeItem(PENDING_CODE_KEY);
        }
      } catch (err) {
        throw new Error(mapFirebaseError(err));
      }
    },
    [user, isLocalMode]
  );

  const adjustBalances = useCallback(
    async (deltaCoins: number, deltaGems = 0): Promise<boolean> => {
      if (!user) return false;
      const nextCoins = user.coins + deltaCoins;
      const nextGems = user.gems + deltaGems;
      if (nextCoins < 0 || nextGems < 0) return false;
      await persistProfile({
        ...user,
        coins: nextCoins,
        gems: nextGems,
        updatedAt: Date.now(),
      });
      return true;
    },
    [user, persistProfile]
  );

  const skipLevel = useCallback(
    async (levelId: number): Promise<boolean> => {
      if (!user || user.gems < ECONOMY_COSTS.SKIP_LEVEL_GEMS) return false;
      const nextRecord: CompletedLevelRecord = {
        stars: 1,
        bestTurnsUsed: 0,
        skipped: true,
        completedAt: Date.now(),
      };
      await persistProfile({
        ...user,
        gems: user.gems - ECONOMY_COSTS.SKIP_LEVEL_GEMS,
        currentLevel: Math.max(user.currentLevel, levelId + 1),
        completedLevels: {
          ...user.completedLevels,
          [levelId]: user.completedLevels[levelId] ?? nextRecord,
        },
        updatedAt: Date.now(),
      });
      return true;
    },
    [user, persistProfile]
  );

  const sendCoins = useCallback(
    async (toCode: string, amount: number): Promise<CoinTransferRecord> => {
      if (!user) throw new Error('יש להתחבר לחשבון.');
      const { updatedSender, record } = await executeCoinTransfer(user, toCode, amount);
      setUser(updatedSender);
      return record;
    },
    [user]
  );

  const donateToCommunity = useCallback(
    async (params: { currency: DonationCurrency; amount: number; note?: string }) => {
      if (!user) throw new Error('יש להתחבר לחשבון.');
      const { rewards, updatedDonor } = await createCommunityDonation({
        donor: user,
        currency: params.currency,
        amount: params.amount,
        note: params.note,
      });
      const today = getTodayDateKey();
      const sameDay = updatedDonor.dailyQuestsDate === today;
      const withQuest: UserProfile = {
        ...updatedDonor,
        dailyQuestsDate: today,
        dailyDonatedCount: (sameDay ? updatedDonor.dailyDonatedCount ?? 0 : 0) + 1,
        dailySolvedCount: sameDay ? updatedDonor.dailySolvedCount ?? 0 : 0,
        dailySharedCount: sameDay ? updatedDonor.dailySharedCount ?? 0 : 0,
        dailyCreatedPuzzles: sameDay ? updatedDonor.dailyCreatedPuzzles ?? 0 : 0,
        dailyQuestsClaimed: sameDay ? updatedDonor.dailyQuestsClaimed ?? [] : [],
      };
      await persistProfile(withQuest);
      return rewards;
    },
    [user, persistProfile]
  );

  const claimCommunityDonation = useCallback(
    async (donation: CommunityDonation, requestedAmount: number) => {
      if (!user) throw new Error('יש להתחבר לחשבון.');
      const { claimedAmount, currency, updatedClaimer } = await claimFromDonation({
        claimer: user,
        donation,
        requestedAmount,
      });
      if (isLocalMode || updatedClaimer.uid.startsWith('local_')) {
        await persistProfile(updatedClaimer);
      } else {
        setUser(updatedClaimer);
      }
      return { claimedAmount, currency };
    },
    [user, isLocalMode, persistProfile]
  );

  const recordShareReward = useCallback(async () => {
    if (!user) return { rewardedCoins: 0 };
    const today = getTodayDateKey();
    const sameDay = user.dailyQuestsDate === today;
    const prevSharesToday = sameDay ? user.dailySharedCount ?? 0 : 0;
    const rewardedCoins = prevSharesToday < 3 ? ECONOMY_COSTS.SHARE_REWARD_COINS : 0;
    await persistProfile({
      ...user,
      coins: user.coins + rewardedCoins,
      dailyQuestsDate: today,
      dailySharedCount: prevSharesToday + 1,
      dailySolvedCount: sameDay ? user.dailySolvedCount ?? 0 : 0,
      dailyCreatedPuzzles: sameDay ? user.dailyCreatedPuzzles ?? 0 : 0,
      dailyDonatedCount: sameDay ? user.dailyDonatedCount ?? 0 : 0,
      dailyQuestsClaimed: sameDay ? user.dailyQuestsClaimed ?? [] : [],
      totalSharesRewarded: (user.totalSharesRewarded ?? 0) + (rewardedCoins > 0 ? 1 : 0),
      updatedAt: Date.now(),
    });
    return { rewardedCoins };
  }, [user, persistProfile]);

  const rewardPuzzleCreation = useCallback(async () => {
    if (!user) return { rewardedCoins: 0, rewardedGems: 0 };
    const today = getTodayDateKey();
    const sameDay = user.dailyQuestsDate === today;
    const prevCreated = sameDay ? user.dailyCreatedPuzzles ?? 0 : 0;
    const eligible = prevCreated < ECONOMY_COSTS.CREATE_PUZZLE_DAILY_REWARD_CAP;
    const rewardedCoins = eligible ? ECONOMY_COSTS.CREATE_PUZZLE_REWARD_COINS : 0;
    const rewardedGems = eligible ? ECONOMY_COSTS.CREATE_PUZZLE_REWARD_GEMS : 0;
    await persistProfile({
      ...user,
      coins: user.coins + rewardedCoins,
      gems: user.gems + rewardedGems,
      dailyQuestsDate: today,
      dailyCreatedPuzzles: prevCreated + 1,
      dailySolvedCount: sameDay ? user.dailySolvedCount ?? 0 : 0,
      dailySharedCount: sameDay ? user.dailySharedCount ?? 0 : 0,
      dailyDonatedCount: sameDay ? user.dailyDonatedCount ?? 0 : 0,
      dailyQuestsClaimed: sameDay ? user.dailyQuestsClaimed ?? [] : [],
      totalPuzzlesCreated: (user.totalPuzzlesCreated ?? 0) + 1,
      updatedAt: Date.now(),
    });
    return { rewardedCoins, rewardedGems };
  }, [user, persistProfile]);

  const claimDailyQuest = useCallback(
    async (questId: 'solve' | 'share' | 'community') => {
      if (!user) throw new Error('יש להתחבר לחשבון.');
      const quests = getDailyQuests(user);
      const q = quests.find((item) => item.id === questId);
      if (!q || !q.done || q.claimed) {
        throw new Error('המשימה עדיין לא הושלמה או שכבר נאספה.');
      }
      const today = getTodayDateKey();
      const sameDay = user.dailyQuestsDate === today;
      const prevClaimed = sameDay ? user.dailyQuestsClaimed ?? [] : [];
      await persistProfile({
        ...user,
        coins: user.coins + q.rewardCoins,
        gems: user.gems + q.rewardGems,
        dailyQuestsDate: today,
        dailyQuestsClaimed: [...prevClaimed, questId],
        updatedAt: Date.now(),
      });
      return { coins: q.rewardCoins, gems: q.rewardGems };
    },
    [user, persistProfile]
  );

  const completeDailyChallenge = useCallback(
    async (turnsUsed: number) => {
      if (!user) return { coins: 0, gems: 0, alreadyCompleted: true };
      const today = getTodayDateKey();
      const alreadyCompleted = user.dailyChallengeCompletedDate === today;
      await saveDailyChallengeEntry(user, today, turnsUsed);
      if (alreadyCompleted) {
        return { coins: 0, gems: 0, alreadyCompleted: true };
      }
      const sameDay = user.dailyQuestsDate === today;
      const coins = ECONOMY_COSTS.DAILY_CHALLENGE_REWARD_COINS;
      const gems = ECONOMY_COSTS.DAILY_CHALLENGE_REWARD_GEMS;
      await persistProfile({
        ...user,
        coins: user.coins + coins,
        gems: user.gems + gems,
        dailyChallengeCompletedDate: today,
        dailyQuestsDate: today,
        dailySolvedCount: (sameDay ? user.dailySolvedCount ?? 0 : 0) + 1,
        dailySharedCount: sameDay ? user.dailySharedCount ?? 0 : 0,
        dailyCreatedPuzzles: sameDay ? user.dailyCreatedPuzzles ?? 0 : 0,
        dailyDonatedCount: sameDay ? user.dailyDonatedCount ?? 0 : 0,
        dailyQuestsClaimed: sameDay ? user.dailyQuestsClaimed ?? [] : [],
        totalWins: user.totalWins + 1,
        updatedAt: Date.now(),
      });
      return { coins, gems, alreadyCompleted: false };
    },
    [user, persistProfile]
  );

  const claimReferralBonus = useCallback(
    async (refCode: string) => {
      if (!user) return 0;
      const norm = refCode.trim().toUpperCase();
      if (!norm || norm === user.transferCode.toUpperCase()) return 0;
      const claimed = user.claimedReferralCodes ?? [];
      if (claimed.includes(norm) || claimed.length >= 20) return 0;
      const bonus = ECONOMY_COSTS.REFERRAL_JOIN_REWARD_COINS;
      await persistProfile({
        ...user,
        coins: user.coins + bonus,
        claimedReferralCodes: [...claimed, norm],
        updatedAt: Date.now(),
      });
      return bonus;
    },
    [user, persistProfile]
  );

  const recordGameWin = useCallback(
    async (params: {
      levelId: number;
      stars: number;
      turnsUsed: number;
      hintsUsedInGame: number;
      coinsEarned: number;
      gemsEarned: number;
    }) => {
      if (!user) return;
      const today = getTodayDateKey();
      const sameDay = user.dailyQuestsDate === today;
      const prev = user.completedLevels[params.levelId];
      const nextRecord: CompletedLevelRecord = {
        stars: Math.max(prev?.stars ?? 0, params.stars),
        bestTurnsUsed:
          prev && !prev.skipped ? Math.min(prev.bestTurnsUsed, params.turnsUsed) : params.turnsUsed,
        skipped: false,
        completedAt: Date.now(),
      };
      const newStreak = user.currentStreak + 1;
      const nextCompleted = {
        ...user.completedLevels,
        [params.levelId]: nextRecord,
      };
      // Advance currentLevel by at most +1 per write to satisfy Firestore security rules
      const nextCurrentLevel =
        params.levelId === user.currentLevel || Boolean(nextCompleted[user.currentLevel])
          ? user.currentLevel + 1
          : user.currentLevel;

      await persistProfile({
        ...user,
        coins: Math.round(user.coins + params.coinsEarned),
        gems: Math.round(user.gems + params.gemsEarned),
        currentLevel: nextCurrentLevel,
        completedLevels: nextCompleted,
        dailyQuestsDate: today,
        dailySolvedCount: (sameDay ? user.dailySolvedCount ?? 0 : 0) + 1,
        dailySharedCount: sameDay ? user.dailySharedCount ?? 0 : 0,
        dailyCreatedPuzzles: sameDay ? user.dailyCreatedPuzzles ?? 0 : 0,
        dailyDonatedCount: sameDay ? user.dailyDonatedCount ?? 0 : 0,
        dailyQuestsClaimed: sameDay ? user.dailyQuestsClaimed ?? [] : [],
        totalWins: user.totalWins + 1,
        hintsUsed: user.hintsUsed + params.hintsUsedInGame,
        currentStreak: newStreak,
        bestStreak: Math.max(user.bestStreak, newStreak),
        updatedAt: Date.now(),
      });
    },
    [user, persistProfile]
  );

  const deleteAccount = useCallback(async () => {
    if (!user) return;
    const isDemoUser = user.uid.startsWith('local_');
    if (isLocalMode || isDemoUser) {
      const users = loadLocalUsers();
      for (const key of Object.keys(users)) {
        if (users[key].profile.uid === user.uid) {
          delete users[key];
        }
      }
      saveLocalUsers(users);
      localStorage.removeItem(LOCAL_ACTIVE_UID_KEY);
      setUser(null);
      return;
    }

    if (db) {
      // Delete user's published custom puzzles
      try {
        const puzSnap = await getDocs(
          query(collection(db, 'customPuzzles'), where('creatorUid', '==', user.uid))
        );
        await Promise.all(puzSnap.docs.map((d) => deleteDoc(d.ref).catch(() => {})));
      } catch {
        // ignore if none or offline
      }
      // Write permanent tombstone so this UID cannot recreate a profile or reset daily limits
      await setDoc(doc(db, 'deletedAccounts', user.uid), { deletedAt: Date.now() }).catch(() => {});
      // Delete leaderboard, transferCode, and user profile docs
      await deleteDoc(doc(db, 'leaderboard', user.uid)).catch(() => {});
      if (user.transferCode) {
        await deleteDoc(doc(db, 'transferCodes', user.transferCode.toUpperCase())).catch(() => {});
      }
      await deleteDoc(doc(db, 'users', user.uid)).catch(() => {});
    }

    if (auth?.currentUser) {
      try {
        await deleteUser(auth.currentUser);
      } catch (err) {
        const code = (err as { code?: string })?.code || '';
        if (code === 'auth/requires-recent-login') {
          await signOut(auth).catch(() => {});
          setUser(null);
          throw new Error('הנתונים נמחקו. כדי להשלים את מחיקת חשבון ההתחברות, יש להתחבר מחדש וללחוץ שוב על מחיקת חשבון.');
        }
        throw new Error(mapFirebaseError(err));
      }
    }

    localStorage.removeItem(LOCAL_ACTIVE_UID_KEY);
    setUser(null);
  }, [user, isLocalMode]);

  const recordGameLoss = useCallback(
    async (params: {
      hintsUsedInGame: number;
      freezeStreak?: boolean;
      levelId?: number;
      turnsUsed?: number;
    }) => {
      if (!user) return;
      const canFreeze = Boolean(params.freezeStreak && user.gems >= ECONOMY_COSTS.STREAK_FREEZE_GEMS);
      const nextCompleted = { ...user.completedLevels };
      let nextLevel = user.currentLevel;
      if (typeof params.levelId === 'number' && !nextCompleted[params.levelId]) {
        nextCompleted[params.levelId] = {
          stars: 0,
          bestTurnsUsed: Math.max(1, params.turnsUsed ?? 1),
          skipped: true,
          completedAt: Date.now(),
        };
        if (params.levelId === user.currentLevel) {
          nextLevel = user.currentLevel + 1;
        }
      }
      await persistProfile({
        ...user,
        gems: canFreeze ? user.gems - ECONOMY_COSTS.STREAK_FREEZE_GEMS : user.gems,
        currentLevel: nextLevel,
        completedLevels: nextCompleted,
        totalLosses: user.totalLosses + 1,
        hintsUsed: user.hintsUsed + params.hintsUsedInGame,
        currentStreak: canFreeze ? user.currentStreak : 0,
        updatedAt: Date.now(),
      });
    },
    [user, persistProfile]
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        isLocalMode,
        signUp,
        login,
        loginWithGoogle,
        loginAsDemo,
        logout,
        deleteAccount,
        resetPassword,
        updateUserProfile,
        updateUserEmail,
        requestPasswordChangeCode,
        verifyAndChangePassword,
        adjustBalances,
        skipLevel,
        sendCoins,
        donateToCommunity,
        claimCommunityDonation,
        recordShareReward,
        rewardPuzzleCreation,
        claimDailyQuest,
        completeDailyChallenge,
        claimReferralBonus,
        recordGameWin,
        recordGameLoss,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
