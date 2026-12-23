import {
  collection,
  doc,
  getDoc,
  increment,
  limit,
  onSnapshot,
  orderBy,
  query,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { db, isFirebaseConfigured } from './firebase';
import { getLevelById } from '../data/levels';
import { getTodayDateKey } from './economyService';
import {
  ECONOMY_COSTS,
  type CustomPuzzle,
  type DailyChallengeEntry,
  type DeductionEntry,
  type LeaderboardEntry,
  type Level,
  type UserProfile,
} from '../types/game';

const LOCAL_PUZZLES_KEY = 'ikaron_custom_puzzles_v1';
const LOCAL_DAILY_KEY = 'ikaron_daily_entries_v1';
const LOCAL_LEADERBOARD_KEY = 'ikaron_leaderboard_v1';

// ============================================================================
// 1. DAILY CHALLENGE
// ============================================================================

export function getDailyChallengeLevel(dateKey = getTodayDateKey()): Level {
  // Deterministic hash of YYYY-MM-DD into curated levels 1..200
  let hash = 0;
  for (let i = 0; i < dateKey.length; i++) {
    hash = (hash * 31 + dateKey.charCodeAt(i)) % 100000;
  }
  const levelId = (hash % 180) + 1;
  const base = getLevelById(levelId);
  return {
    ...base,
    id: 90000 + (hash % 9000),
    title: `אתגר יומי · ${dateKey}`,
  };
}

function loadLocalDailyEntries(dateKey: string): DailyChallengeEntry[] {
  try {
    const raw = localStorage.getItem(LOCAL_DAILY_KEY);
    const all = raw ? (JSON.parse(raw) as Record<string, DailyChallengeEntry[]>) : {};
    return (all[dateKey] ?? []).sort((a, b) => a.turnsUsed - b.turnsUsed || a.solvedAt - b.solvedAt);
  } catch {
    return [];
  }
}

export function subscribeToDailyChallengeLeaderboard(
  dateKey: string,
  callback: (entries: DailyChallengeEntry[]) => void
): () => void {
  if (isFirebaseConfigured && db) {
    const q = query(
      collection(db, 'dailyChallenges', dateKey, 'entries'),
      orderBy('turnsUsed', 'asc'),
      limit(20)
    );
    return onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => d.data() as DailyChallengeEntry)
          .sort((a, b) => a.turnsUsed - b.turnsUsed || a.solvedAt - b.solvedAt);
        callback(list);
      },
      () => {
        callback(loadLocalDailyEntries(dateKey));
      }
    );
  }

  const emit = () => callback(loadLocalDailyEntries(dateKey));
  emit();
  const timer = setInterval(emit, 3000);
  return () => clearInterval(timer);
}

export async function saveDailyChallengeEntry(
  user: UserProfile,
  dateKey: string,
  turnsUsed: number
): Promise<void> {
  const entry: DailyChallengeEntry = {
    uid: user.uid,
    displayName: user.displayName,
    avatar: user.avatar,
    turnsUsed: Math.max(1, Math.min(50, Math.floor(turnsUsed))),
    solvedAt: Date.now(),
  };

  if (isFirebaseConfigured && db && !user.uid.startsWith('local_')) {
    try {
      await setDoc(doc(db, 'dailyChallenges', dateKey, 'entries', user.uid), entry);
    } catch (err) {
      console.warn('Failed saving daily challenge entry:', err);
    }
    return;
  }

  try {
    const raw = localStorage.getItem(LOCAL_DAILY_KEY);
    const all = raw ? (JSON.parse(raw) as Record<string, DailyChallengeEntry[]>) : {};
    const list = (all[dateKey] ?? []).filter((e) => e.uid !== user.uid);
    all[dateKey] = [...list, entry];
    localStorage.setItem(LOCAL_DAILY_KEY, JSON.stringify(all));
  } catch {
    // Ignore localStorage quota errors
  }
}

// ============================================================================
// 2. LEADERBOARD (PII-FREE)
// ============================================================================

export async function syncLeaderboardEntry(user: UserProfile): Promise<void> {
  const entry: LeaderboardEntry = {
    uid: user.uid,
    displayName: user.displayName,
    avatar: user.avatar,
    generosityPoints: user.generosityPoints ?? 0,
    totalWins: user.totalWins ?? 0,
    bestStreak: user.bestStreak ?? 0,
    currentLevel: user.currentLevel ?? 1,
    updatedAt: Date.now(),
  };

  if (isFirebaseConfigured && db && !user.uid.startsWith('local_')) {
    try {
      await setDoc(doc(db, 'leaderboard', user.uid), entry, { merge: true });
    } catch (err) {
      console.warn('Failed syncing leaderboard:', err);
    }
    return;
  }

  try {
    const raw = localStorage.getItem(LOCAL_LEADERBOARD_KEY);
    const all = raw ? (JSON.parse(raw) as Record<string, LeaderboardEntry>) : {};
    all[user.uid] = entry;
    localStorage.setItem(LOCAL_LEADERBOARD_KEY, JSON.stringify(all));
  } catch {
    // Ignore
  }
}

export function subscribeToLeaderboard(
  sortBy: 'generosityPoints' | 'totalWins',
  callback: (entries: LeaderboardEntry[]) => void
): () => void {
  if (isFirebaseConfigured && db) {
    const q = query(collection(db, 'leaderboard'), orderBy(sortBy, 'desc'), limit(20));
    return onSnapshot(
      q,
      (snap) => {
        callback(snap.docs.map((d) => d.data() as LeaderboardEntry));
      },
      () => {
        const raw = localStorage.getItem(LOCAL_LEADERBOARD_KEY);
        const all = raw ? (JSON.parse(raw) as Record<string, LeaderboardEntry>) : {};
        callback(Object.values(all).sort((a, b) => b[sortBy] - a[sortBy]).slice(0, 20));
      }
    );
  }

  const emit = () => {
    try {
      const raw = localStorage.getItem(LOCAL_LEADERBOARD_KEY);
      const all = raw ? (JSON.parse(raw) as Record<string, LeaderboardEntry>) : {};
      callback(Object.values(all).sort((a, b) => b[sortBy] - a[sortBy]).slice(0, 20));
    } catch {
      callback([]);
    }
  };
  emit();
  const timer = setInterval(emit, 3000);
  return () => clearInterval(timer);
}

// ============================================================================
// 3. CUSTOM USER-CREATED PUZZLES + SHARE LINKS
// ============================================================================

function loadLocalPuzzles(): CustomPuzzle[] {
  try {
    const raw = localStorage.getItem(LOCAL_PUZZLES_KEY);
    return raw ? (JSON.parse(raw) as CustomPuzzle[]) : [];
  } catch {
    return [];
  }
}

function saveLocalPuzzles(list: CustomPuzzle[]) {
  localStorage.setItem(LOCAL_PUZZLES_KEY, JSON.stringify(list.slice(0, 50)));
}

export function subscribeToCommunityPuzzles(
  callback: (puzzles: CustomPuzzle[]) => void
): () => void {
  if (isFirebaseConfigured && db) {
    const q = query(collection(db, 'customPuzzles'), orderBy('createdAt', 'desc'), limit(25));
    return onSnapshot(
      q,
      (snap) => {
        callback(snap.docs.map((d) => d.data() as CustomPuzzle));
      },
      () => {
        callback(loadLocalPuzzles());
      }
    );
  }

  const emit = () => callback(loadLocalPuzzles());
  emit();
  const timer = setInterval(emit, 2500);
  return () => clearInterval(timer);
}

export async function getCustomPuzzleById(puzzleId: string): Promise<CustomPuzzle | null> {
  if (isFirebaseConfigured && db) {
    try {
      const snap = await getDoc(doc(db, 'customPuzzles', puzzleId));
      if (snap.exists()) return snap.data() as CustomPuzzle;
    } catch {
      // Fall through to local
    }
  }
  return loadLocalPuzzles().find((p) => p.id === puzzleId) ?? null;
}

export async function createCustomPuzzle(params: {
  creator: UserProfile;
  secretRule: string;
  validExamples: [string, string, string];
  invalidExamples: [string, string, string];
  hints: [string, string, string];
}): Promise<CustomPuzzle> {
  const secretRule = params.secretRule.trim();
  if (secretRule.length < 4 || secretRule.length > 160) {
    throw new Error('יש להזין כלל ברור באורך 4 עד 160 תווים.');
  }
  // Gentle, non-rigid validation: ensure Hebrew text, non-gibberish, and non-contradictory examples
  const hebrewLettersInRule = (secretRule.match(/[\u0590-\u05FF]/g) || []).length;
  if (hebrewLettersInRule < 3) {
    throw new Error('הכלל חייב להכיל תיאור ברור בעברית (לפחות 3 אותיות עבריות).');
  }
  if (/^(.)\1{3,}$/.test(secretRule.replace(/\s+/g, ''))) {
    throw new Error('נראה שהכלל אינו תקין. נסחו בקצרה את הכלל של החידה.');
  }

  const validExamples = params.validExamples.map((s) => s.trim()) as [string, string, string];
  const invalidExamples = params.invalidExamples.map((s) => s.trim()) as [string, string, string];
  if (validExamples.some((w) => w.length < 1) || invalidExamples.some((w) => w.length < 1)) {
    throw new Error('יש למלא 3 דוגמאות מתאימות ו-3 דוגמאות שאינן מתאימות.');
  }
  const hasHebrew = (w: string) => /[\u0590-\u05FF]/.test(w);
  if (!validExamples.every(hasHebrew) || !invalidExamples.every(hasHebrew)) {
    throw new Error('כל הדוגמאות חייבות להיות מילים בעברית.');
  }
  const norm = (w: string) => w.replace(/\s+/g, ' ').toLowerCase();
  const validSet = new Set(validExamples.map(norm));
  const invalidSet = new Set(invalidExamples.map(norm));
  if (validSet.size < 3 || invalidSet.size < 3) {
    throw new Error('יש להזין 3 דוגמאות שונות זו מזו בכל קבוצה (ללא כפילויות).');
  }
  for (const w of validSet) {
    if (invalidSet.has(w)) {
      throw new Error(`המילה "${w}" מופיעה גם כמתאימה וגם כלא מתאימה. תקנו ונסו שוב.`);
    }
  }
  const hints: [string, string, string] = [
    params.hints[0].trim() || 'התבוננו היטב בדוגמאות המתאימות והשוו ביניהן.',
    params.hints[1].trim() || 'נסו לשאול שאלות כן/לא על משמעות או מבנה המילים.',
    params.hints[2].trim() || 'חשבו על תכונה משותפת ייחודית שמופיעה בכל דוגמה מתאימה.',
  ];

  const now = Date.now();
  const id = `puz_${now.toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const puzzle: CustomPuzzle = {
    id,
    creatorUid: params.creator.uid,
    creatorName: params.creator.displayName,
    creatorAvatar: params.creator.avatar,
    secretRule,
    validExamples,
    invalidExamples,
    hints,
    solvesCount: 0,
    likesCount: 0,
    createdAt: now,
    updatedAt: now,
  };

  if (isFirebaseConfigured && db && !params.creator.uid.startsWith('local_')) {
    await setDoc(doc(db, 'customPuzzles', id), puzzle);
  } else {
    saveLocalPuzzles([puzzle, ...loadLocalPuzzles()]);
  }

  return puzzle;
}

export async function recordCustomPuzzleSolve(puzzleId: string): Promise<void> {
  if (isFirebaseConfigured && db) {
    try {
      await updateDoc(doc(db, 'customPuzzles', puzzleId), {
        solvesCount: increment(1),
        updatedAt: Date.now(),
      });
      return;
    } catch {
      // Fall back locally
    }
  }
  const all = loadLocalPuzzles();
  const idx = all.findIndex((p) => p.id === puzzleId);
  if (idx !== -1) {
    all[idx] = { ...all[idx], solvesCount: (all[idx].solvesCount ?? 0) + 1, updatedAt: Date.now() };
    saveLocalPuzzles(all);
  }
}

const LIKED_PUZZLES_KEY = 'ikaron_liked_puzzles_v1';
const CREATOR_MILESTONES_KEY = 'ikaron_creator_milestones_v1';

export function hasLikedCustomPuzzle(puzzleId: string): boolean {
  try {
    const raw = localStorage.getItem(LIKED_PUZZLES_KEY);
    const list = raw ? (JSON.parse(raw) as string[]) : [];
    return list.includes(puzzleId);
  } catch {
    return false;
  }
}

export async function likeCustomPuzzle(puzzleId: string): Promise<boolean> {
  if (hasLikedCustomPuzzle(puzzleId)) return false;
  try {
    const raw = localStorage.getItem(LIKED_PUZZLES_KEY);
    const list = raw ? (JSON.parse(raw) as string[]) : [];
    localStorage.setItem(LIKED_PUZZLES_KEY, JSON.stringify([...list, puzzleId].slice(-200)));
  } catch {
    // ignore
  }

  if (isFirebaseConfigured && db) {
    try {
      await updateDoc(doc(db, 'customPuzzles', puzzleId), {
        likesCount: increment(1),
        updatedAt: Date.now(),
      });
      return true;
    } catch {
      // fall through to local
    }
  }
  const all = loadLocalPuzzles();
  const idx = all.findIndex((p) => p.id === puzzleId);
  if (idx !== -1) {
    all[idx] = { ...all[idx], likesCount: (all[idx].likesCount ?? 0) + 1, updatedAt: Date.now() };
    saveLocalPuzzles(all);
  }
  return true;
}

export function getClaimableCreatorMilestone(
  puzzle: CustomPuzzle
): { milestone: 5 | 10; coins: number; gems: number } | null {
  try {
    const raw = localStorage.getItem(CREATOR_MILESTONES_KEY);
    const claimed = raw ? (JSON.parse(raw) as string[]) : [];
    if (puzzle.solvesCount >= 10 && !claimed.includes(`${puzzle.id}:10`)) {
      return { milestone: 10, coins: 200, gems: 1 };
    }
    if (puzzle.solvesCount >= 5 && !claimed.includes(`${puzzle.id}:5`)) {
      return { milestone: 5, coins: 100, gems: 0 };
    }
  } catch {
    // ignore
  }
  return null;
}

export function markCreatorMilestoneClaimed(puzzleId: string, milestone: 5 | 10): void {
  try {
    const raw = localStorage.getItem(CREATOR_MILESTONES_KEY);
    const claimed = raw ? (JSON.parse(raw) as string[]) : [];
    const key = `${puzzleId}:${milestone}`;
    if (!claimed.includes(key)) {
      localStorage.setItem(CREATOR_MILESTONES_KEY, JSON.stringify([...claimed, key].slice(-200)));
    }
  } catch {
    // ignore
  }
}

export function customPuzzleToLevel(puzzle: CustomPuzzle): Level {
  return {
    id: 80000,
    tier: 'medium',
    title: `חידה מאת ${puzzle.creatorName}`,
    secretRule: puzzle.secretRule,
    validExamples: puzzle.validExamples,
    invalidExamples: puzzle.invalidExamples,
    hints: puzzle.hints,
  };
}

// ============================================================================
// 4. WORDLE-STYLE SHARING & REFERRAL LINKS
// ============================================================================

export function buildAppReferralUrl(transferCode: string, puzzleId?: string): string {
  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://ikaron.vercel.app';
  const params = new URLSearchParams();
  if (puzzleId) params.set('puzzle', puzzleId);
  if (transferCode) params.set('ref', transferCode);
  return `${origin}/?${params.toString()}`;
}

export function buildPuzzleWhatsAppShareUrl(puzzle: CustomPuzzle, sharerCode: string): string {
  const url = buildAppReferralUrl(sharerCode, puzzle.id);
  const text = `יצרתי חידה חדשה במשחק "עיקרון"! 🧠✨\nהאם תצליחו לפצח את הכלל הנסתר שלי?\nדוגמאות מתאימות: ${puzzle.validExamples.join(' · ')}\nשחקו עכשיו וקבלו בונוס כניסה: ${url}`;
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

export function buildWordleResultShareText(params: {
  levelLabel: string;
  turnsUsed: number;
  entries: DeductionEntry[];
  transferCode: string;
}): string {
  const ordered = [...params.entries].reverse();
  const emojis = ordered
    .map((e) => {
      if (e.inputType === 'question') return '🟦';
      if (e.verdict === 'yes') return '🟩';
      if ((e.proximity ?? 0) >= 65) return '🟧';
      if ((e.proximity ?? 0) >= 45) return '🟨';
      return '🟥';
    })
    .join('');

  const url = buildAppReferralUrl(params.transferCode);
  return `פיצחתי את ${params.levelLabel} במשחק "עיקרון" ב-${params.turnsUsed} תורות! 🧠✨\n${emojis || '🟩'}\nבואו נראה אם תצליחו גם (כולל בונוס מטבעות): ${url}`;
}

// ============================================================================
// 5. DAILY QUESTS
// ============================================================================

export interface DailyQuestItem {
  id: 'solve' | 'share' | 'community';
  title: string;
  subtitle: string;
  done: boolean;
  claimed: boolean;
  rewardCoins: number;
  rewardGems: number;
}

export function getDailyQuests(user: UserProfile): DailyQuestItem[] {
  const today = getTodayDateKey();
  const sameDay = user.dailyQuestsDate === today;
  const solvedToday = sameDay ? user.dailySolvedCount ?? 0 : 0;
  const sharedToday = sameDay ? user.dailySharedCount ?? 0 : 0;
  const donatedToday = sameDay ? user.dailyDonatedCount ?? 0 : 0;
  const createdToday = sameDay ? user.dailyCreatedPuzzles ?? 0 : 0;
  const claimed = sameDay ? user.dailyQuestsClaimed ?? [] : [];

  return [
    {
      id: 'solve',
      title: 'פצח שלב אחד היום',
      subtitle: `${Math.min(1, solvedToday)}/1 הושלם`,
      done: solvedToday >= 1,
      claimed: claimed.includes('solve'),
      rewardCoins: ECONOMY_COSTS.QUEST_SOLVE_COINS,
      rewardGems: 0,
    },
    {
      id: 'share',
      title: 'שתף תוצאה או חידה עם חבר',
      subtitle: `${Math.min(1, sharedToday)}/1 הושלם`,
      done: sharedToday >= 1,
      claimed: claimed.includes('share'),
      rewardCoins: ECONOMY_COSTS.QUEST_SHARE_COINS,
      rewardGems: ECONOMY_COSTS.QUEST_SHARE_GEMS,
    },
    {
      id: 'community',
      title: 'תרום לקהילה או צור חידה חדשה',
      subtitle: `${Math.min(1, donatedToday + createdToday)}/1 הושלם`,
      done: donatedToday + createdToday >= 1,
      claimed: claimed.includes('community'),
      rewardCoins: 0,
      rewardGems: ECONOMY_COSTS.QUEST_COMMUNITY_GEMS,
    },
  ];
}
