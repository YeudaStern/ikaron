export type Tier = 'easy' | 'medium' | 'hard' | 'master';

export interface CycleTierConfig {
  tier: Tier;
  cyclePosition: 1 | 2 | 3 | 4;
  label: string;
  maxTurns: number;
  entryFeeCoins: number;
  rewardCoins: number;
  rewardGems: number;
  gradient: string;
  badge: string;
  description: string;
}

/**
 * Fixed 4-Level Difficulty Cycle (non-selectable by player):
 * Level 1 of cycle -> Easy (קל)
 * Level 2 of cycle -> Medium (בינוני)
 * Level 3 of cycle -> Hard (קשה)
 * Level 4 of cycle -> Master (מומחה)
 */
export const CYCLE_CONFIG: Record<Tier, CycleTierConfig> = {
  easy: {
    tier: 'easy',
    cyclePosition: 1,
    label: 'קל',
    maxTurns: 14,
    entryFeeCoins: 0,
    rewardCoins: 45,
    rewardGems: 0,
    gradient: 'from-emerald-500 via-teal-500 to-lime-500',
    badge: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 border-emerald-500/35',
    description: 'חימום חד · 14 ניסיונות ואפשרות להימור לפני השלב',
  },
  medium: {
    tier: 'medium',
    cyclePosition: 2,
    label: 'בינוני',
    maxTurns: 16,
    entryFeeCoins: 0,
    rewardCoins: 70,
    rewardGems: 0,
    gradient: 'from-cyan-500 via-teal-500 to-emerald-600',
    badge: 'bg-cyan-500/15 text-cyan-700 dark:text-cyan-300 border-cyan-500/35',
    description: 'מבנה לשוני וזיקות חשיבה · 16 ניסיונות',
  },
  hard: {
    tier: 'hard',
    cyclePosition: 3,
    label: 'קשה',
    maxTurns: 18,
    entryFeeCoins: 0,
    rewardCoins: 100,
    rewardGems: 0,
    gradient: 'from-orange-500 via-amber-500 to-yellow-500',
    badge: 'bg-orange-500/15 text-orange-600 dark:text-orange-300 border-orange-500/35',
    description: 'תנאים משולבים ודיוק גבוה · 18 ניסיונות',
  },
  master: {
    tier: 'master',
    cyclePosition: 4,
    label: 'מומחה',
    maxTurns: 20,
    entryFeeCoins: 0,
    rewardCoins: 140,
    rewardGems: 2,
    gradient: 'from-rose-600 via-orange-600 to-amber-500',
    badge: 'bg-rose-500/15 text-rose-600 dark:text-rose-300 border-rose-500/35',
    description: 'פסגת האתגר · 20 ניסיונות ופרס גבישים!',
  },
};

export const ECONOMY_COSTS = {
  STARTING_COINS: 500,
  STARTING_GEMS: 5,
  STAGE_BET_OPTIONS: [0, 25, 50, 100, 200] as const,
  HEAT_MODE_COINS: 15,
  HINT_COSTS: [10, 15, 25] as const,
  EXTEND_TURNS_COSTS: [30, 50, 80] as const,
  EXTEND_TURNS_AMOUNT: 3,
  ELIMINATE_THEORY_GEMS: 1,
  SKIP_LEVEL_GEMS: 2,
  STREAK_FREEZE_GEMS: 1,
  TRANSFER_MIN_LEVEL: 20,
  TRANSFER_DAILY_CAP: 500,
  TRANSFER_FEE_RATE: 0.05,
  TRANSFER_MIN_FEE: 5,
  PVP_SYSTEM_FEE_RATE: 0.1,
  DAILY_CLAIM_COINS_CAP: 150,
  DAILY_CLAIM_GEMS_CAP: 2,
  DONATION_MIN_COINS: 20,
  DONATION_MAX_COINS: 1000,
  DONATION_MIN_GEMS: 1,
  DONATION_MAX_GEMS: 20,
  DONATION_COINS_PER_BONUS_GEM: 100,
  DONATION_COINS_BONUS_PER_GEM: 40,
  DAILY_CHALLENGE_REWARD_COINS: 100,
  DAILY_CHALLENGE_REWARD_GEMS: 1,
  CREATE_PUZZLE_REWARD_COINS: 60,
  CREATE_PUZZLE_REWARD_GEMS: 1,
  CREATE_PUZZLE_DAILY_REWARD_CAP: 2,
  SHARE_REWARD_COINS: 25,
  REFERRAL_JOIN_REWARD_COINS: 50,
  CUSTOM_PUZZLE_SOLVE_COINS: 50,
  QUEST_SOLVE_COINS: 40,
  QUEST_SHARE_COINS: 50,
  QUEST_SHARE_GEMS: 1,
  QUEST_COMMUNITY_GEMS: 1,
};

export interface Level {
  id: number;
  tier: Tier;
  title: string;
  secretRule: string;
  validExamples: [string, string, string];
  invalidExamples: [string, string, string];
  hints: [string, string, string];
  preserveFinalLetters?: boolean;
}

export type InputType = 'word' | 'question';

export type Verdict = 'yes' | 'no' | 'ambiguous' | 'invalid_input';

export interface EvaluationResult {
  verdict: Verdict;
  shortReply: string;
  proximity?: number; // 0 to 100 closeness to fitting the rule
}

export interface RuleJudgeResult {
  isCorrect: boolean;
  confidence: number;
  feedback: string;
}

export type HeatLabel = 'קפוא' | 'קר' | 'פושר' | 'חם' | 'רותח';

export interface HeatModeResult {
  heatScore: number; // 0 to 100
  temperatureLabel: HeatLabel;
  shortNudge: string;
}

export interface DeductionEntry {
  id: string;
  inputType: InputType;
  input: string;
  verdict: Verdict;
  shortReply: string;
  proximity?: number; // 0 to 100 closeness score for visual sorting & coloring
  timestamp: number;
}

export interface CompletedLevelRecord {
  stars: number; // 1 to 3
  bestTurnsUsed: number;
  skipped?: boolean;
  completedAt: number;
}

export interface CoinTransferRecord {
  id: string;
  fromUid: string;
  fromName: string;
  toUid: string;
  toName: string;
  toCode: string;
  amount: number;
  fee: number;
  timestamp: number;
}

export type DonationCurrency = 'coins' | 'gems';

export interface CommunityDonation {
  id: string;
  donorUid: string;
  donorName: string;
  donorAvatar: string;
  donorRankLabel: string;
  currency: DonationCurrency;
  originalAmount: number;
  remainingAmount: number;
  note?: string;
  status: 'open' | 'empty';
  claimsCount: number;
  createdAt: number;
  updatedAt: number;
}

export interface CustomPuzzle {
  id: string;
  creatorUid: string;
  creatorName: string;
  creatorAvatar: string;
  secretRule: string;
  validExamples: [string, string, string];
  invalidExamples: [string, string, string];
  hints: [string, string, string];
  solvesCount: number;
  likesCount?: number;
  createdAt: number;
  updatedAt: number;
}

export interface LeaderboardEntry {
  uid: string;
  displayName: string;
  avatar: string;
  generosityPoints: number;
  totalWins: number;
  bestStreak: number;
  currentLevel: number;
  updatedAt: number;
}

export interface DailyChallengeEntry {
  uid: string;
  displayName: string;
  avatar: string;
  turnsUsed: number;
  solvedAt: number;
}

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  avatar: string;
  transferCode: string;
  coins: number;
  gems: number;
  dailyTransferredAmount: number;
  dailyTransferDate: string; // YYYY-MM-DD
  dailyTransferDay?: number; // UTC day index Math.floor(ms / 86400000)
  lastTransferTargetUid?: string;
  lastTransferAmount?: number;
  generosityPoints?: number;
  totalCoinsDonated?: number;
  totalGemsDonated?: number;
  dailyClaimedCoins?: number;
  dailyClaimedGems?: number;
  dailyClaimDate?: string; // YYYY-MM-DD
  dailyClaimDay?: number; // UTC day index Math.floor(ms / 86400000)
  lastDonationId?: string;
  lastClaimDonationId?: string;
  dailyQuestsDate?: string; // YYYY-MM-DD
  dailySolvedCount?: number;
  dailySharedCount?: number;
  dailyCreatedPuzzles?: number;
  dailyDonatedCount?: number;
  dailyQuestsClaimed?: string[];
  dailyChallengeCompletedDate?: string; // YYYY-MM-DD
  totalPuzzlesCreated?: number;
  totalSharesRewarded?: number;
  claimedReferralCodes?: string[];
  currentLevel: number;
  completedLevels: Record<number, CompletedLevelRecord>;
  totalWins: number;
  totalLosses: number;
  hintsUsed: number;
  currentStreak: number;
  bestStreak: number;
  theme: 'dark' | 'light';
  soundEnabled: boolean;
  reduceMotion: boolean;
  createdAt: number;
  updatedAt: number;
}

export type RoomStatus = 'waiting' | 'playing' | 'pending_outcome' | 'finished';

export interface RoomPlayer {
  uid: string;
  displayName: string;
  avatar: string;
  turnsUsed: number;
  solved: boolean;
  solvedAt?: number;
  lastActiveAt: number;
  timedOut?: boolean;
}

export interface MultiplayerRoom {
  code: string;
  status: RoomStatus;
  levelId: number;
  secretRule?: string;
  validExamples: string[];
  invalidExamples: string[];
  buyInCoins: number;
  potCoins: number;
  maxPlayers: number;
  maxTurns: number;
  hostUid: string;
  players: RoomPlayer[];
  spectators: { uid: string; displayName: string }[];
  rankings: { uid: string; displayName: string; place: number; payoutCoins: number; payoutGems: number }[];
  outcomeClaimedByUid?: string;
  outcomeClaimedAt?: number;
  startedAt?: number;
  createdAt: number;
  updatedAt: number;
}

export type AppTab = 'home' | 'levels' | 'community' | 'online' | 'profile';

export const PRESET_AVATARS: { id: string; emoji: string; label: string; bg: string }[] = [
  { id: 'owl', emoji: '🦉', label: 'ינשוף חכם', bg: 'from-orange-500 to-amber-600' },
  { id: 'fox', emoji: '🦊', label: 'שועל חד', bg: 'from-orange-500 to-amber-500' },
  { id: 'cat', emoji: '🐱', label: 'חתול סקרן', bg: 'from-pink-500 to-rose-500' },
  { id: 'lion', emoji: '🦁', label: 'אריה אמיץ', bg: 'from-amber-500 to-yellow-500' },
  { id: 'octopus', emoji: '🐙', label: 'תמנון אסטרטג', bg: 'from-teal-500 to-rose-600' },
  { id: 'robot', emoji: '🤖', label: 'בוט לוגי', bg: 'from-cyan-500 to-blue-600' },
  { id: 'brain', emoji: '🧠', label: 'מוח מבריק', bg: 'from-emerald-500 to-teal-500' },
  { id: 'detective', emoji: '🕵️', label: 'בלש עיקרון', bg: 'from-stone-600 to-stone-800' },
];
