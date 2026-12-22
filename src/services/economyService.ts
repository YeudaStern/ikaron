import {
  collection,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  orderBy,
  query,
  runTransaction,
  where,
} from 'firebase/firestore';
import { db, isFirebaseConfigured } from './firebase';
import {
  ECONOMY_COSTS,
  type CoinTransferRecord,
  type UserProfile,
} from '../types/game';

const LOCAL_TRANSFERS_KEY = 'ikaron_transfers_ledger_v1';
const LOCAL_USERS_KEY = 'ikaron_local_users_v1';

export function getTodayDateKey(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

export function generateTransferCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  for (let i = 0; i < 5; i++) {
    suffix += chars[Math.floor(Math.random() * chars.length)];
  }
  return `IKR-${suffix}`;
}

export function computeTransferFee(amount: number): number {
  return Math.max(
    ECONOMY_COSTS.TRANSFER_MIN_FEE,
    Math.ceil(amount * ECONOMY_COSTS.TRANSFER_FEE_RATE)
  );
}

export function validateTransferEligibility(
  sender: UserProfile,
  toCode: string,
  amount: number
): { valid: boolean; error?: string; fee: number; totalCost: number; remainingDailyCap: number } {
  const today = getTodayDateKey();
  const usedToday = sender.dailyTransferDate === today ? sender.dailyTransferredAmount : 0;
  const remainingDailyCap = Math.max(0, ECONOMY_COSTS.TRANSFER_DAILY_CAP - usedToday);
  const fee = computeTransferFee(Math.max(0, amount));
  const totalCost = amount + fee;

  if (sender.currentLevel < ECONOMY_COSTS.TRANSFER_MIN_LEVEL) {
    return {
      valid: false,
      error: `העברת מטבעות נפתחת החל משלב ${ECONOMY_COSTS.TRANSFER_MIN_LEVEL} (אתם בשלב ${sender.currentLevel}).`,
      fee,
      totalCost,
      remainingDailyCap,
    };
  }

  const normalizedCode = toCode.trim().toUpperCase();
  if (!normalizedCode || normalizedCode.length < 5) {
    return { valid: false, error: 'יש להזין קוד העברה תקין.', fee, totalCost, remainingDailyCap };
  }
  if (normalizedCode === sender.transferCode.toUpperCase()) {
    return { valid: false, error: 'לא ניתן להעביר מטבעות לעצמך.', fee, totalCost, remainingDailyCap };
  }
  if (!Number.isInteger(amount) || amount < 10) {
    return { valid: false, error: 'סכום ההעברה המינימלי הוא 10 מטבעות.', fee, totalCost, remainingDailyCap };
  }
  if (amount > remainingDailyCap) {
    return {
      valid: false,
      error: `חריגה ממגבלה יומית. נותרו להעברה היום: ${remainingDailyCap} מטבעות.`,
      fee,
      totalCost,
      remainingDailyCap,
    };
  }
  if (sender.coins < totalCost) {
    return {
      valid: false,
      error: `אין מספיק מטבעות (נדרשים ${totalCost} כולל עמלה של ${fee}).`,
      fee,
      totalCost,
      remainingDailyCap,
    };
  }

  return { valid: true, fee, totalCost, remainingDailyCap };
}

function loadLocalTransfers(): CoinTransferRecord[] {
  try {
    const raw = localStorage.getItem(LOCAL_TRANSFERS_KEY);
    return raw ? (JSON.parse(raw) as CoinTransferRecord[]) : [];
  } catch {
    return [];
  }
}

function saveLocalTransfers(records: CoinTransferRecord[]) {
  localStorage.setItem(LOCAL_TRANSFERS_KEY, JSON.stringify(records.slice(0, 50)));
}

export async function getTransferHistory(uid: string): Promise<CoinTransferRecord[]> {
  if (isFirebaseConfigured && db) {
    try {
      const q = query(
        collection(db, 'transfers'),
        where('fromUid', '==', uid),
        orderBy('timestamp', 'desc'),
        limit(15)
      );
      const snap = await getDocs(q);
      return snap.docs.map((d) => d.data() as CoinTransferRecord);
    } catch {
      return [];
    }
  }
  return loadLocalTransfers().filter((t) => t.fromUid === uid || t.toUid === uid);
}

export async function executeCoinTransfer(
  sender: UserProfile,
  rawToCode: string,
  amount: number
): Promise<{ updatedSender: UserProfile; record: CoinTransferRecord }> {
  const toCode = rawToCode.trim().toUpperCase();
  const check = validateTransferEligibility(sender, toCode, amount);
  if (!check.valid) {
    throw new Error(check.error || 'ההעברה נכשלה.');
  }

  const today = getTodayDateKey();
  const usedToday = sender.dailyTransferDate === today ? sender.dailyTransferredAmount : 0;

  if (isFirebaseConfigured && db && !sender.uid.startsWith('local_')) {
    const codeSnap = await getDoc(doc(db, 'transferCodes', toCode));
    if (!codeSnap.exists()) {
      throw new Error('לא נמצא שחקן עם קוד ההעברה הזה.');
    }
    const recipientInfo = codeSnap.data() as { uid: string; displayName: string };
    if (!recipientInfo.uid || recipientInfo.uid === sender.uid) {
      throw new Error('לא ניתן להעביר מטבעות לעצמך.');
    }
    const recipientRef = doc(db, 'users', recipientInfo.uid);
    const senderRef = doc(db, 'users', sender.uid);
    const ledgerRef = doc(collection(db, 'transfers'));

    let finalRecord!: CoinTransferRecord;
    let finalSender!: UserProfile;

    await runTransaction(db, async (tx) => {
      const sSnap = await tx.get(senderRef);
      if (!sSnap.exists()) {
        throw new Error('שגיאת סנכרון חשבונות.');
      }
      const sData = sSnap.data() as UserProfile;
      if (sData.coins < check.totalCost) {
        throw new Error('אין מספיק מטבעות ביתרה.');
      }

      const now = Date.now();
      const todayDay = Math.floor(now / 86400000);
      const isSameTransferDay =
        sData.dailyTransferDay != null
          ? sData.dailyTransferDay === todayDay
          : sData.dailyTransferDate === today;
      const usedTodayInTx = isSameTransferDay ? sData.dailyTransferredAmount : 0;
      const nextSender: UserProfile = {
        ...sData,
        coins: sData.coins - check.totalCost,
        dailyTransferredAmount: usedTodayInTx + amount,
        dailyTransferDate: today,
        dailyTransferDay: todayDay,
        lastTransferTargetUid: recipientInfo.uid,
        lastTransferAmount: amount,
        updatedAt: now,
      };
      const record: CoinTransferRecord = {
        id: ledgerRef.id,
        fromUid: sData.uid,
        fromName: sData.displayName,
        toUid: recipientInfo.uid,
        toName: recipientInfo.displayName || `שחקן (${toCode})`,
        toCode,
        amount,
        fee: check.fee,
        timestamp: now,
      };

      tx.update(senderRef, {
        coins: nextSender.coins,
        dailyTransferredAmount: nextSender.dailyTransferredAmount,
        dailyTransferDate: nextSender.dailyTransferDate,
        dailyTransferDay: nextSender.dailyTransferDay,
        lastTransferTargetUid: recipientInfo.uid,
        lastTransferAmount: amount,
        updatedAt: nextSender.updatedAt,
      });
      tx.update(recipientRef, {
        coins: increment(amount),
        updatedAt: now,
      });
      tx.set(ledgerRef, record);

      finalRecord = record;
      finalSender = nextSender;
    });

    return { updatedSender: finalSender, record: finalRecord };
  }

  // Local mode transaction
  const rawUsers = localStorage.getItem(LOCAL_USERS_KEY);
  const localUsers: Record<string, { password: string; profile: UserProfile }> = rawUsers
    ? JSON.parse(rawUsers)
    : {};

  const recipientKey = Object.keys(localUsers).find(
    (k) => localUsers[k].profile.transferCode?.toUpperCase() === toCode
  );
  const senderKey = Object.keys(localUsers).find((k) => localUsers[k].profile.uid === sender.uid);

  const recipientName = recipientKey ? localUsers[recipientKey].profile.displayName : `שחקן (${toCode})`;
  const recipientUid = recipientKey ? localUsers[recipientKey].profile.uid : `ext_${toCode}`;

  const updatedSender: UserProfile = {
    ...sender,
    coins: sender.coins - check.totalCost,
    dailyTransferredAmount: usedToday + amount,
    dailyTransferDate: today,
    updatedAt: Date.now(),
  };

  if (senderKey) {
    localUsers[senderKey].profile = updatedSender;
  }
  if (recipientKey) {
    localUsers[recipientKey].profile = {
      ...localUsers[recipientKey].profile,
      coins: (localUsers[recipientKey].profile.coins ?? 0) + amount,
      updatedAt: Date.now(),
    };
  }
  localStorage.setItem(LOCAL_USERS_KEY, JSON.stringify(localUsers));

  const record: CoinTransferRecord = {
    id: `tx_${Date.now()}`,
    fromUid: sender.uid,
    fromName: sender.displayName,
    toUid: recipientUid,
    toName: recipientName,
    toCode,
    amount,
    fee: check.fee,
    timestamp: Date.now(),
  };

  const history = loadLocalTransfers();
  saveLocalTransfers([record, ...history]);

  return { updatedSender, record };
}
