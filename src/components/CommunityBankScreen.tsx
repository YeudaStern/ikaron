import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Award,
  Coins,
  Gem,
  Gift,
  HeartHandshake,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  computeDonationRewards,
  getGenerosityRank,
  getRemainingDailyClaims,
  subscribeToOpenDonations,
} from '../services/donationService';
import {
  ECONOMY_COSTS,
  type CommunityDonation,
  type DonationCurrency,
} from '../types/game';
import { Avatar } from './Avatar';
import { LoadingSpinner } from './LoadingSpinner';
import { sfx } from '../utils/sound';

const COIN_PRESETS = [50, 100, 200, 500];
const GEM_PRESETS = [1, 2, 5, 10];

export const CommunityBankScreen: React.FC = () => {
  const { user, donateToCommunity, claimCommunityDonation } = useAuth();
  const [subTab, setSubTab] = useState<'claim' | 'donate'>('claim');
  const [donations, setDonations] = useState<CommunityDonation[]>([]);
  const [currency, setCurrency] = useState<DonationCurrency>('coins');
  const [amountInput, setAmountInput] = useState('100');
  const [note, setNote] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [submittingDonate, setSubmittingDonate] = useState(false);
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    const unsub = subscribeToOpenDonations((list) => setDonations(list));
    return () => unsub();
  }, []);

  if (!user) return null;

  const soundOn = user.soundEnabled;
  const limits = getRemainingDailyClaims(user);
  const generosityPoints = user.generosityPoints ?? 0;
  const rank = getGenerosityRank(generosityPoints);
  const nextRankPct = rank.nextPoints
    ? Math.min(100, Math.round(((generosityPoints - rank.minPoints) / (rank.nextPoints - rank.minPoints)) * 100))
    : 100;

  const parsedAmount = Math.max(0, Math.floor(Number(amountInput) || 0));
  const previewRewards = computeDonationRewards(currency, parsedAmount);

  const handleSelectCurrency = (next: DonationCurrency) => {
    sfx.click(soundOn);
    setCurrency(next);
    setAmountInput(next === 'coins' ? '100' : '2');
    setNotice(null);
  };

  const handleDonate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingDonate) return;
    setNotice(null);
    setSubmittingDonate(true);
    try {
      const rewards = await donateToCommunity({
        currency,
        amount: parsedAmount,
        note,
      });
      sfx.win(soundOn);
      const rewardParts: string[] = [`+${rewards.generosityPoints} נקודות נדיבות`];
      if (rewards.bonusGems > 0) rewardParts.push(`+${rewards.bonusGems} 💎 בונוס`);
      if (rewards.bonusCoins > 0) rewardParts.push(`+${rewards.bonusCoins} 🪙 בונוס`);
      setNotice({
        type: 'ok',
        text: `תודה על התרומה! קיבלת ${rewardParts.join(' · ')}.`,
      });
      setNote('');
      setSubTab('claim');
    } catch (err) {
      sfx.miss(soundOn);
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'שגיאה בפרסום התרומה.',
      });
    } finally {
      setSubmittingDonate(false);
    }
  };

  const handleClaim = async (donation: CommunityDonation) => {
    if (busyId) return;
    setNotice(null);
    const maxCap = donation.currency === 'coins' ? limits.remainingCoins : limits.remainingGems;
    const desired = Math.min(donation.remainingAmount, maxCap);
    if (desired <= 0) {
      sfx.miss(soundOn);
      setNotice({
        type: 'err',
        text:
          donation.currency === 'coins'
            ? `הגעת למגבלת המשיכה היומית (${ECONOMY_COSTS.DAILY_CLAIM_COINS_CAP} מטבעות ליום).`
            : `הגעת למגבלת המשיכה היומית (${ECONOMY_COSTS.DAILY_CLAIM_GEMS_CAP} גבישים ליום).`,
      });
      return;
    }

    setBusyId(donation.id);
    try {
      const res = await claimCommunityDonation(donation, desired);
      sfx.match(soundOn);
      setNotice({
        type: 'ok',
        text:
          res.currency === 'coins'
            ? `משכת בהצלחה +${res.claimedAmount} מטבעות 🪙 מהתרומה של ${donation.donorName}!`
            : `משכת בהצלחה +${res.claimedAmount} גבישים 💎 מהתרומה של ${donation.donorName}!`,
      });
    } catch (err) {
      sfx.miss(soundOn);
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'לא ניתן למשוך מהתרומה כרגע.',
      });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      className="space-y-4 pb-32"
    >
      {/* Header + Wallet */}
      <div className="flex items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-black flex items-center gap-2">
            <HeartHandshake className="w-6 h-6 text-emerald-500" />
            בנק הקהילה · תרומות
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            משיכה ישירה ללא קוד · תרומה מזכה בבונוסים ונקודות נדיבות
          </p>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <div className="glass-card px-2.5 py-1.5 rounded-2xl flex items-center gap-1 text-xs font-black text-amber-500">
            <Coins className="w-4 h-4" />
            <span>{user.coins}</span>
          </div>
          <div className="glass-card px-2.5 py-1.5 rounded-2xl flex items-center gap-1 text-xs font-black text-fuchsia-500">
            <Gem className="w-4 h-4" />
            <span>{user.gems}</span>
          </div>
        </div>
      </div>

      {/* Daily Claim Allowance Banner */}
      <div className="glass-card rounded-3xl p-4 space-y-2 border border-emerald-500/25 bg-emerald-500/5">
        <div className="flex items-center justify-between text-xs font-black">
          <span className="flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400">
            <Gift className="w-4 h-4" />
            מכסת המשיכה היומית שלך
          </span>
          <span className="text-[11px] text-slate-500">מתאפס בכל יום</span>
        </div>
        <div className="grid grid-cols-2 gap-2 text-xs">
          <div className="p-2.5 rounded-2xl bg-white/70 dark:bg-slate-900/60 flex items-center justify-between">
            <span className="text-slate-500">מטבעות זמינים:</span>
            <span className="font-black text-amber-500">
              {limits.remainingCoins} / {ECONOMY_COSTS.DAILY_CLAIM_COINS_CAP} 🪙
            </span>
          </div>
          <div className="p-2.5 rounded-2xl bg-white/70 dark:bg-slate-900/60 flex items-center justify-between">
            <span className="text-slate-500">גבישים זמינים:</span>
            <span className="font-black text-fuchsia-500">
              {limits.remainingGems} / {ECONOMY_COSTS.DAILY_CLAIM_GEMS_CAP} 💎
            </span>
          </div>
        </div>
      </div>

      {/* Generosity Rank Card */}
      <div className="glass-card rounded-3xl p-4 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Award className="w-5 h-5 text-amber-500" />
            <div>
              <div className="text-xs font-black">דרגת הנדיבות שלך</div>
              <div className="text-[11px] text-slate-500">
                {generosityPoints} נקודות נדיבות · נתרמו {user.totalCoinsDonated ?? 0} 🪙 ו-{user.totalGemsDonated ?? 0} 💎
              </div>
            </div>
          </div>
          <span className={`text-[11px] font-black px-2.5 py-1 rounded-full border ${rank.badgeClass}`}>
            {rank.label}
          </span>
        </div>
        {rank.nextPoints && (
          <div className="space-y-1">
            <div className="w-full h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
              <div
                style={{ width: `${nextRankPct}%` }}
                className="h-full rounded-full bg-gradient-to-l from-amber-500 to-emerald-500 transition-all"
              />
            </div>
            <div className="text-[10px] text-slate-500 text-left">
              עוד {rank.nextPoints - generosityPoints} נקודות לדרגה הבאה
            </div>
          </div>
        )}
      </div>

      {notice && (
        <div
          className={`p-3.5 rounded-2xl border text-xs font-bold ${
            notice.type === 'ok'
              ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-600 dark:text-emerald-300'
              : 'bg-rose-500/15 border-rose-500/30 text-rose-500'
          }`}
        >
          {notice.text}
        </div>
      )}

      {/* Sub-Tabs */}
      <div className="grid grid-cols-2 gap-2 p-1 rounded-2xl bg-slate-200/70 dark:bg-slate-800/70">
        <button
          type="button"
          onClick={() => {
            sfx.click(soundOn);
            setSubTab('claim');
          }}
          className={`min-h-11 rounded-xl text-xs font-black transition-all flex items-center justify-center gap-1.5 ${
            subTab === 'claim'
              ? 'bg-white dark:bg-slate-900 text-emerald-600 dark:text-emerald-400 shadow'
              : 'text-slate-600 dark:text-slate-400'
          }`}
        >
          <Gift className="w-4 h-4" />
          תרומות פתוחות ({donations.length})
        </button>
        <button
          type="button"
          onClick={() => {
            sfx.click(soundOn);
            setSubTab('donate');
          }}
          className={`min-h-11 rounded-xl text-xs font-black transition-all flex items-center justify-center gap-1.5 ${
            subTab === 'donate'
              ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow'
              : 'text-slate-600 dark:text-slate-400'
          }`}
        >
          <Sparkles className="w-4 h-4" />
          תרום וקבל בונוס
        </button>
      </div>

      {/* TAB 1: CLAIM AVAILABLE DONATIONS */}
      {subTab === 'claim' && (
        <div className="space-y-2.5">
          {donations.length === 0 ? (
            <div className="glass-card rounded-3xl p-8 text-center space-y-2">
              <HeartHandshake className="w-10 h-10 text-slate-400 mx-auto" />
              <div className="font-black text-sm">אין כרגע תרומות פתוחות בקופה</div>
              <p className="text-xs text-slate-500">
                היו הראשונים לתרום לקהילה וקבלו בונוס מיידי של גבישים / מטבעות ונקודות נדיבות!
              </p>
              <button
                type="button"
                onClick={() => setSubTab('donate')}
                className="mt-2 px-4 py-2.5 rounded-2xl bg-indigo-500 text-white text-xs font-black"
              >
                תרום עכשיו
              </button>
            </div>
          ) : (
            donations.map((don) => {
              const isOwn = don.donorUid === user.uid;
              const maxAllowed = don.currency === 'coins' ? limits.remainingCoins : limits.remainingGems;
              const claimable = Math.min(don.remainingAmount, maxAllowed);
              const isCoins = don.currency === 'coins';

              return (
                <div
                  key={don.id}
                  className="glass-card rounded-3xl p-4 flex items-center justify-between gap-3"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <Avatar avatar={don.donorAvatar} name={don.donorName} size="sm" />
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-black text-sm truncate">{don.donorName}</span>
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-300">
                          {don.donorRankLabel}
                        </span>
                      </div>
                      <div className="text-xs font-bold flex items-center gap-1.5">
                        <span className={isCoins ? 'text-amber-500' : 'text-fuchsia-500'}>
                          נותרו {don.remainingAmount} מתוך {don.originalAmount}{' '}
                          {isCoins ? 'מטבעות 🪙' : 'גבישים 💎'}
                        </span>
                      </div>
                      {don.note && (
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">"{don.note}"</p>
                      )}
                    </div>
                  </div>

                  {isOwn ? (
                    <span className="shrink-0 text-[11px] font-bold px-3 py-1.5 rounded-xl bg-indigo-500/15 text-indigo-500">
                      התרומה שלך
                    </span>
                  ) : (
                    <button
                      type="button"
                      disabled={busyId === don.id || claimable <= 0}
                      onClick={() => handleClaim(don)}
                      className={`shrink-0 min-h-11 px-3.5 rounded-2xl text-xs font-black transition-all active:scale-95 disabled:opacity-50 ${
                        claimable > 0
                          ? isCoins
                            ? 'bg-gradient-to-l from-amber-500 to-orange-500 text-white shadow'
                            : 'bg-gradient-to-l from-fuchsia-500 to-violet-600 text-white shadow'
                          : 'bg-slate-200 dark:bg-slate-800 text-slate-500'
                      }`}
                    >
                      {busyId === don.id ? (
                        <LoadingSpinner inline size="sm" label="" />
                      ) : claimable > 0 ? (
                        `משוך +${claimable} ${isCoins ? '🪙' : '💎'}`
                      ) : (
                        'המכסה מלאה'
                      )}
                    </button>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {/* TAB 2: DONATE & SMART REWARDS */}
      {subTab === 'donate' && (
        <form onSubmit={handleDonate} className="glass-card rounded-3xl p-5 space-y-4">
          <div className="space-y-1.5">
            <label className="text-xs font-bold text-slate-500">מה תרצו לתרום לקהילה?</label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => handleSelectCurrency('coins')}
                className={`min-h-12 rounded-2xl border text-xs font-black flex items-center justify-center gap-1.5 transition-all ${
                  currency === 'coins'
                    ? 'border-amber-500 bg-amber-500/15 text-amber-500'
                    : 'border-slate-200 dark:border-slate-800 bg-slate-100/70 dark:bg-slate-800/50'
                }`}
              >
                <Coins className="w-4 h-4" />
                מטבעות ({user.coins})
              </button>
              <button
                type="button"
                onClick={() => handleSelectCurrency('gems')}
                className={`min-h-12 rounded-2xl border text-xs font-black flex items-center justify-center gap-1.5 transition-all ${
                  currency === 'gems'
                    ? 'border-fuchsia-500 bg-fuchsia-500/15 text-fuchsia-500'
                    : 'border-slate-200 dark:border-slate-800 bg-slate-100/70 dark:bg-slate-800/50'
                }`}
              >
                <Gem className="w-4 h-4" />
                גבישים ({user.gems})
              </button>
            </div>
          </div>

          {/* Presets */}
          <div className="space-y-1.5">
            <label className="text-xs font-bold text-slate-500">בחרו כמות</label>
            <div className="grid grid-cols-4 gap-2">
              {(currency === 'coins' ? COIN_PRESETS : GEM_PRESETS).map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => {
                    sfx.click(soundOn);
                    setAmountInput(String(preset));
                  }}
                  className={`min-h-11 rounded-2xl border text-xs font-black transition-all ${
                    parsedAmount === preset
                      ? 'border-indigo-500 bg-indigo-500/15 text-indigo-500'
                      : 'border-slate-200 dark:border-slate-800 bg-slate-100/70 dark:bg-slate-800/50'
                  }`}
                >
                  {preset} {currency === 'coins' ? '🪙' : '💎'}
                </button>
              ))}
            </div>
            <input
              type="number"
              min={currency === 'coins' ? ECONOMY_COSTS.DONATION_MIN_COINS : ECONOMY_COSTS.DONATION_MIN_GEMS}
              max={currency === 'coins' ? ECONOMY_COSTS.DONATION_MAX_COINS : ECONOMY_COSTS.DONATION_MAX_GEMS}
              value={amountInput}
              onChange={(e) => setAmountInput(e.target.value)}
              placeholder="כמות מותאמת אישית..."
              className="w-full min-h-12 px-4 rounded-2xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-sm font-bold focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          {/* Optional Note */}
          <div className="space-y-1.5">
            <label className="text-xs font-bold text-slate-500">הקדשה קצרה לשחקנים (אופציונלי)</label>
            <input
              type="text"
              maxLength={80}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="לדוגמה: בהצלחה בשלבים הקשים! 🧠"
              className="w-full min-h-12 px-4 rounded-2xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          {/* Smart Reward Preview */}
          <div className="p-4 rounded-2xl bg-gradient-to-l from-indigo-500/10 via-emerald-500/10 to-amber-500/10 border border-indigo-500/25 space-y-1.5">
            <div className="text-xs font-black flex items-center gap-1.5 text-indigo-600 dark:text-indigo-300">
              <TrendingUp className="w-4 h-4" />
              התגמול החכם שתקבלו מיד על התרומה:
            </div>
            <div className="text-xs font-bold flex flex-wrap gap-2 pt-0.5">
              <span className="px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-300">
                +{previewRewards.generosityPoints} נקודות נדיבות
              </span>
              {previewRewards.bonusGems > 0 && (
                <span className="px-2.5 py-1 rounded-full bg-fuchsia-500/15 text-fuchsia-600 dark:text-fuchsia-300">
                  +{previewRewards.bonusGems} גבישים 💎 בונוס
                </span>
              )}
              {previewRewards.bonusCoins > 0 && (
                <span className="px-2.5 py-1 rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-300">
                  +{previewRewards.bonusCoins} מטבעות 🪙 בונוס
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {currency === 'coins'
                ? `כל ${ECONOMY_COSTS.DONATION_COINS_PER_BONUS_GEM} מטבעות שתתרמו מזכים אתכם ב-1 גביש 💎 בונוס!`
                : `כל גביש שתתרמו מזכה אתכם ב-${ECONOMY_COSTS.DONATION_COINS_BONUS_PER_GEM} מטבעות 🪙 בונוס!`}
            </p>
          </div>

          <button
            type="submit"
            disabled={submittingDonate || parsedAmount <= 0}
            className="w-full min-h-13 py-3.5 rounded-2xl bg-gradient-to-l from-emerald-500 to-teal-600 hover:from-emerald-400 hover:to-teal-500 text-white font-black text-sm shadow-lg active:scale-[0.98] transition-all flex items-center justify-center gap-2 disabled:opacity-50"
          >
            {submittingDonate ? (
              <LoadingSpinner inline size="sm" label="מפרסם תרומה..." />
            ) : (
              <>
                <HeartHandshake className="w-5 h-5" />
                תרום {parsedAmount} {currency === 'coins' ? 'מטבעות 🪙' : 'גבישים 💎'} לקהילה
              </>
            )}
          </button>
        </form>
      )}
    </motion.div>
  );
};
