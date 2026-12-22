import {
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  where,
} from 'firebase/firestore';
import { db, isFirebaseConfigured } from './firebase';
import { getTodayDateKey } from './economyService';
import {
  ECONOMY_COSTS,
  type CommunityDonation,
  type DonationCurrency,
  type UserProfile,
} from '../types/game';

const LOCAL_DONATIONS_KEY = 'ikaron_community_donations_v1';

export interface GenerosityRank {
  label: string;
  minPoints: number;
  nextPoints: number | null;
  badgeClass: string;
}

export const GENEROSITY_RANKS: GenerosityRank[] = [
  {
    label: 'תורם מתחיל',
    minPoints: 0,
    nextPoints: 50,
    badgeClass: 'bg-slate-500/15 text-slate-600 dark:text-slate-300 border-slate-500/30',
  },
  {
    label: 'לב רחב',
    minPoints: 50,
    nextPoints: 150,
    badgeClass: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 border-emerald-500/30',
  },
  {
    label: 'שומר הקהילה',
    minPoints: 150,
    nextPoints: 400,
    badgeClass: 'bg-indigo-500/15 text-indigo-600 dark:text-indigo-300 border-indigo-500/30',
  },
  {
    label: 'אגדת הנדיבות',
    minPoints: 400,
    nextPoints: null,
    badgeClass: 'bg-amber-500/20 text-amber-600 dark:text-amber-300 border-amber-500/40',
  },
];

export function getGenerosityRank(points: number): GenerosityRank {
  let rank = GENEROSITY_RANKS[0];
  for (const r of GENEROSITY_RANKS) {
    if (points >= r.minPoints) rank = r;
  }
  return rank;
}

/**
 * Smart Donor Reward Formula:
 * - Donating Coins -> earns Bonus Gems (1 gem per 100 coins, min 1 gem for >= 100) + Generosity Points (10 pts / 100 coins, min 5)
 * - Donating Gems  -> earns Bonus Coins (40 coins per gem) + Generosity Points (25 pts / gem)
 */
export function computeDonationRewards(currency: DonationCurrency, amount: number): {
  bonusCoins: number;
  bonusGems: number;
  generosityPoints: number;
} {
  if (currency === 'coins') {
    const bonusGems = Math.floor(amount / ECONOMY_COSTS.DONATION_COINS_PER_BONUS_GEM);
    const generosityPoints = Math.max(5, Math.round(amount / 10));
    return { bonusCoins: 0, bonusGems, generosityPoints };
  }
  const bonusCoins = amount * ECONOMY_COSTS.DONATION_COINS_BONUS_PER_GEM;
  const generosityPoints = amount * 25;
  return { bonusCoins, bonusGems: 0, generosityPoints };
}

export function getRemainingDailyClaims(user: UserProfile): {
  remainingCoins: number;
  remainingGems: number;
  usedCoins: number;
  usedGems: number;
} {
  const today = getTodayDateKey();
  const todayDay = Math.floor(Date.now() / 86400000);
  const sameDay =
    user.dailyClaimDay != null
      ? user.dailyClaimDay === todayDay
      : user.dailyClaimDate === today;
  const usedCoins = sameDay ? user.dailyClaimedCoins ?? 0 : 0;
  const usedGems = sameDay ? user.dailyClaimedGems ?? 0 : 0;
  return {
    usedCoins,
    usedGems,
    remainingCoins: Math.max(0, ECONOMY_COSTS.DAILY_CLAIM_COINS_CAP - usedCoins),
    remainingGems: Math.max(0, ECONOMY_COSTS.DAILY_CLAIM_GEMS_CAP - usedGems),
  };
}

function loadLocalDonations(): CommunityDonation[] {
  try {
    const raw = localStorage.getItem(LOCAL_DONATIONS_KEY);
    return raw ? (JSON.parse(raw) as CommunityDonation[]) : [];
  } catch {
    return [];
  }
}

function saveLocalDonations(items: CommunityDonation[]) {
  localStorage.setItem(LOCAL_DONATIONS_KEY, JSON.stringify(items.slice(0, 50)));
}

export function subscribeToOpenDonations(
  callback: (donations: CommunityDonation[]) => void
): () => void {
  if (isFirebaseConfigured && db) {
    const q = query(
      collection(db, 'donations'),
      where('status', '==', 'open'),
      orderBy('createdAt', 'desc'),
      limit(30)
    );
    return onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => d.data() as CommunityDonation)
          .filter((d) => d.remainingAmount > 0);
        callback(list);
      },
      (err) => {
        console.warn('Failed subscribing to donations:', err);
        callback(loadLocalDonations().filter((d) => d.status === 'open' && d.remainingAmount > 0));
      }
    );
  }

  const emit = () => {
    callback(loadLocalDonations().filter((d) => d.status === 'open' && d.remainingAmount > 0));
  };
  emit();
  const timer = setInterval(emit, 2000);
  return () => clearInterval(timer);
}

export async function createCommunityDonation(params: {
  donor: UserProfile;
  currency: DonationCurrency;
  amount: number;
  note?: string;
}): Promise<{
  donation: CommunityDonation;
  rewards: { bonusCoins: number; bonusGems: number; generosityPoints: number };
  updatedDonor: UserProfile;
}> {
  const { donor, currency, amount } = params;
  const cleanNote = (params.note ?? '').trim().slice(0, 80);

  if (!Number.isInteger(amount) || amount <= 0) {
    throw new Error('יש להזין כמות תקינה לתרומה.');
  }
  if (currency === 'coins') {
    if (amount < ECONOMY_COSTS.DONATION_MIN_COINS || amount > ECONOMY_COSTS.DONATION_MAX_COINS) {
      throw new Error(
        `ניתן לתרום בין ${ECONOMY_COSTS.DONATION_MIN_COINS} ל-${ECONOMY_COSTS.DONATION_MAX_COINS} מטבעות.`
      );
    }
    if (donor.coins < amount) {
      throw new Error('אין מספיק מטבעות ביתרה.');
    }
  } else {
    if (amount < ECONOMY_COSTS.DONATION_MIN_GEMS || amount > ECONOMY_COSTS.DONATION_MAX_GEMS) {
      throw new Error(
        `ניתן לתרום בין ${ECONOMY_COSTS.DONATION_MIN_GEMS} ל-${ECONOMY_COSTS.DONATION_MAX_GEMS} גבישים.`
      );
    }
    if (donor.gems < amount) {
      throw new Error('אין מספיק גבישים ביתרה.');
    }
  }

  const rewards = computeDonationRewards(currency, amount);
  const now = Date.now();
  const id = `don_${now}_${Math.random().toString(36).slice(2, 7)}`;

  const buildUpdatedDonor = (base: UserProfile): UserProfile => {
    const nextCoins = base.coins - (currency === 'coins' ? amount : 0) + rewards.bonusCoins;
    const nextGems = base.gems - (currency === 'gems' ? amount : 0) + rewards.bonusGems;
    return {
      ...base,
      coins: Math.max(0, nextCoins),
      gems: Math.max(0, nextGems),
      generosityPoints: (base.generosityPoints ?? 0) + rewards.generosityPoints,
      totalCoinsDonated: (base.totalCoinsDonated ?? 0) + (currency === 'coins' ? amount : 0),
      totalGemsDonated: (base.totalGemsDonated ?? 0) + (currency === 'gems' ? amount : 0),
      updatedAt: now,
    };
  };

  if (isFirebaseConfigured && db && !donor.uid.startsWith('local_')) {
    const donorRef = doc(db, 'users', donor.uid);
    const donationRef = doc(db, 'donations', id);
    let finalDonor!: UserProfile;
    let finalDonation!: CommunityDonation;

    await runTransaction(db, async (tx) => {
      const donorSnap = await tx.get(donorRef);
      if (!donorSnap.exists()) {
        throw new Error('שגיאת סנכרון חשבון.');
      }
      const dData = donorSnap.data() as UserProfile;
      if (currency === 'coins' && dData.coins < amount) {
        throw new Error('אין מספיק מטבעות ביתרה.');
      }
      if (currency === 'gems' && dData.gems < amount) {
        throw new Error('אין מספיק גבישים ביתרה.');
      }

      const nextDonor = buildUpdatedDonor(dData);
      const rank = getGenerosityRank(nextDonor.generosityPoints ?? 0);
      const donation: CommunityDonation = {
        id,
        donorUid: dData.uid,
        donorName: dData.displayName,
        donorAvatar: dData.avatar,
        donorRankLabel: rank.label,
        currency,
        originalAmount: amount,
        remainingAmount: amount,
        ...(cleanNote ? { note: cleanNote } : {}),
        status: 'open',
        claimsCount: 0,
        createdAt: now,
        updatedAt: now,
      };

      tx.update(donorRef, {
        coins: nextDonor.coins,
        gems: nextDonor.gems,
        generosityPoints: nextDonor.generosityPoints,
        totalCoinsDonated: nextDonor.totalCoinsDonated,
        totalGemsDonated: nextDonor.totalGemsDonated,
        lastDonationId: id,
        updatedAt: now,
      });
      tx.set(donationRef, donation);

      finalDonor = nextDonor;
      finalDonation = donation;
    });

    return { donation: finalDonation, rewards, updatedDonor: finalDonor };
  }

  // Local / Demo mode
  const updatedDonor = buildUpdatedDonor(donor);
  const rank = getGenerosityRank(updatedDonor.generosityPoints ?? 0);
  const donation: CommunityDonation = {
    id,
    donorUid: donor.uid,
    donorName: donor.displayName,
    donorAvatar: donor.avatar,
    donorRankLabel: rank.label,
    currency,
    originalAmount: amount,
    remainingAmount: amount,
    ...(cleanNote ? { note: cleanNote } : {}),
    status: 'open',
    claimsCount: 0,
    createdAt: now,
    updatedAt: now,
  };
  const existing = loadLocalDonations();
  saveLocalDonations([donation, ...existing]);
  return { donation, rewards, updatedDonor };
}

export async function claimFromDonation(params: {
  claimer: UserProfile;
  donation: CommunityDonation;
  requestedAmount: number;
}): Promise<{ claimedAmount: number; currency: DonationCurrency; updatedClaimer: UserProfile }> {
  const { claimer, donation, requestedAmount } = params;

  if (donation.donorUid === claimer.uid) {
    throw new Error('לא ניתן למשוך מהתרומה של עצמך.');
  }

  const limits = getRemainingDailyClaims(claimer);
  const maxAllowedByLimit =
    donation.currency === 'coins' ? limits.remainingCoins : limits.remainingGems;

  if (maxAllowedByLimit <= 0) {
    throw new Error(
      donation.currency === 'coins'
        ? `הגעת למגבלת המשיכה היומית (${ECONOMY_COSTS.DAILY_CLAIM_COINS_CAP} מטבעות ליום).`
        : `הגעת למגבלת המשיכה היומית (${ECONOMY_COSTS.DAILY_CLAIM_GEMS_CAP} גבישים ליום).`
    );
  }

  const desired = Math.min(Math.floor(requestedAmount), maxAllowedByLimit, donation.remainingAmount);
  if (desired <= 0) {
    throw new Error('התרומה הזו כבר אזלה.');
  }

  const now = Date.now();
  const today = getTodayDateKey();
  const todayDay = Math.floor(now / 86400000);

  const buildUpdatedClaimer = (base: UserProfile, claimed: number): UserProfile => {
    const baseLimits = getRemainingDailyClaims(base);
    return {
      ...base,
      coins: base.coins + (donation.currency === 'coins' ? claimed : 0),
      gems: base.gems + (donation.currency === 'gems' ? claimed : 0),
      dailyClaimedCoins: baseLimits.usedCoins + (donation.currency === 'coins' ? claimed : 0),
      dailyClaimedGems: baseLimits.usedGems + (donation.currency === 'gems' ? claimed : 0),
      dailyClaimDate: today,
      dailyClaimDay: todayDay,
      updatedAt: now,
    };
  };

  if (isFirebaseConfigured && db && !claimer.uid.startsWith('local_')) {
    const donationRef = doc(db, 'donations', donation.id);
    const claimerRef = doc(db, 'users', claimer.uid);
    let actualClaimed = 0;
    let finalClaimer!: UserProfile;

    await runTransaction(db, async (tx) => {
      const [snap, claimerSnap] = await Promise.all([tx.get(donationRef), tx.get(claimerRef)]);
      if (!snap.exists()) {
        throw new Error('התרומה כבר אינה זמינה.');
      }
      if (!claimerSnap.exists()) {
        throw new Error('שגיאת סנכרון חשבון.');
      }
      const data = snap.data() as CommunityDonation;
      const cData = claimerSnap.data() as UserProfile;
      if (data.status !== 'open' || data.remainingAmount <= 0) {
        throw new Error('התרומה הזו כבר אזלה.');
      }
      if (data.donorUid === claimer.uid) {
        throw new Error('לא ניתן למשוך מהתרומה של עצמך.');
      }

      const freshLimits = getRemainingDailyClaims(cData);
      const freshCap =
        data.currency === 'coins' ? freshLimits.remainingCoins : freshLimits.remainingGems;
      actualClaimed = Math.min(desired, freshCap, data.remainingAmount);
      if (actualClaimed <= 0) {
        throw new Error('הגעת למגבלת המשיכה היומית או שהתרומה אזלה.');
      }

      const nextRemaining = data.remainingAmount - actualClaimed;
      const nextClaimer = buildUpdatedClaimer(cData, actualClaimed);

      tx.update(donationRef, {
        remainingAmount: nextRemaining,
        status: nextRemaining <= 0 ? 'empty' : 'open',
        claimsCount: (data.claimsCount ?? 0) + 1,
        updatedAt: now,
      });
      tx.update(claimerRef, {
        coins: nextClaimer.coins,
        gems: nextClaimer.gems,
        dailyClaimedCoins: nextClaimer.dailyClaimedCoins,
        dailyClaimedGems: nextClaimer.dailyClaimedGems,
        dailyClaimDate: nextClaimer.dailyClaimDate,
        dailyClaimDay: nextClaimer.dailyClaimDay,
        lastClaimDonationId: donation.id,
        updatedAt: now,
      });

      finalClaimer = nextClaimer;
    });

    return { claimedAmount: actualClaimed, currency: donation.currency, updatedClaimer: finalClaimer };
  }

  // Local mode
  const all = loadLocalDonations();
  const idx = all.findIndex((d) => d.id === donation.id);
  if (idx === -1 || all[idx].remainingAmount <= 0) {
    throw new Error('התרומה הזו כבר אזלה.');
  }
  const actualClaimed = Math.min(desired, all[idx].remainingAmount);
  const nextRemaining = all[idx].remainingAmount - actualClaimed;
  all[idx] = {
    ...all[idx],
    remainingAmount: nextRemaining,
    status: nextRemaining <= 0 ? 'empty' : 'open',
    claimsCount: (all[idx].claimsCount ?? 0) + 1,
    updatedAt: now,
  };
  saveLocalDonations(all);
  const updatedClaimer = buildUpdatedClaimer(claimer, actualClaimed);
  return { claimedAmount: actualClaimed, currency: donation.currency, updatedClaimer };
}
