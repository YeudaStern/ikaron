import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Award,
  Coins,
  Gem,
  Gift,
  Heart,
  HeartHandshake,
  Play,
  PlusCircle,
  Share2,
  Sparkles,
  TrendingUp,
  Trophy,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  computeDonationRewards,
  getGenerosityRank,
  getRemainingDailyClaims,
  subscribeToOpenDonations,
} from '../services/donationService';
import {
  buildPuzzleWhatsAppShareUrl,
  createCustomPuzzle,
  getClaimableCreatorMilestone,
  hasLikedCustomPuzzle,
  likeCustomPuzzle,
  markCreatorMilestoneClaimed,
  subscribeToCommunityPuzzles,
  subscribeToLeaderboard,
} from '../services/communityFeaturesService';
import {
  ECONOMY_COSTS,
  type CommunityDonation,
  type CustomPuzzle,
  type DonationCurrency,
  type LeaderboardEntry,
} from '../types/game';
import { Avatar } from './Avatar';
import { LoadingSpinner } from './LoadingSpinner';
import { sfx } from '../utils/sound';

const COIN_PRESETS = [50, 100, 200, 500];
const GEM_PRESETS = [1, 2, 5, 10];

interface CommunityBankScreenProps {
  onPlayCustomPuzzle?: (puzzle: CustomPuzzle) => void;
}

export const CommunityBankScreen: React.FC<CommunityBankScreenProps> = ({
  onPlayCustomPuzzle,
}) => {
  const {
    user,
    adjustBalances,
    donateToCommunity,
    claimCommunityDonation,
    rewardPuzzleCreation,
    recordShareReward,
  } = useAuth();
  const [subTab, setSubTab] = useState<'claim' | 'donate' | 'puzzles' | 'leaderboard'>('claim');
  const [donations, setDonations] = useState<CommunityDonation[]>([]);
  const [puzzles, setPuzzles] = useState<CustomPuzzle[]>([]);
  const [leaderboardMode, setLeaderboardMode] = useState<'generosityPoints' | 'totalWins'>('generosityPoints');
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);

  // Donate form state
  const [currency, setCurrency] = useState<DonationCurrency>('coins');
  const [amountInput, setAmountInput] = useState('100');
  const [note, setNote] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [submittingDonate, setSubmittingDonate] = useState(false);

  // Create Puzzle form state
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [pRule, setPRule] = useState('');
  const [pValid1, setPValid1] = useState('');
  const [pValid2, setPValid2] = useState('');
  const [pValid3, setPValid3] = useState('');
  const [pInvalid1, setPInvalid1] = useState('');
  const [pInvalid2, setPInvalid2] = useState('');
  const [pInvalid3, setPInvalid3] = useState('');
  const [pHint, setPHint] = useState('');
  const [creatingPuzzle, setCreatingPuzzle] = useState(false);

  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    const unsub = subscribeToOpenDonations((list) => setDonations(list));
    return () => unsub();
  }, []);

  useEffect(() => {
    if (subTab !== 'puzzles') return;
    const unsub = subscribeToCommunityPuzzles((list) => setPuzzles(list));
    return () => unsub();
  }, [subTab]);

  useEffect(() => {
    if (subTab !== 'leaderboard') return;
    const unsub = subscribeToLeaderboard(leaderboardMode, (list) => setLeaderboard(list));
    return () => unsub();
  }, [subTab, leaderboardMode]);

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

  const handleCreatePuzzle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (creatingPuzzle) return;
    setNotice(null);
    setCreatingPuzzle(true);
    try {
      await createCustomPuzzle({
        creator: user,
        secretRule: pRule,
        validExamples: [pValid1, pValid2, pValid3],
        invalidExamples: [pInvalid1, pInvalid2, pInvalid3],
        hints: [pHint, '', ''],
      });
      const reward = await rewardPuzzleCreation();
      sfx.win(soundOn);
      const rewardText =
        reward.rewardedCoins > 0 || reward.rewardedGems > 0
          ? ` קיבלת +${reward.rewardedCoins} 🪙 ו-+${reward.rewardedGems} 💎 בונוס יצירה!`
          : ' החידה פורסמה לקהילה!';
      setNotice({ type: 'ok', text: `החידה שלך נוצרה בהצלחה!${rewardText}` });
      setPRule('');
      setPValid1('');
      setPValid2('');
      setPValid3('');
      setPInvalid1('');
      setPInvalid2('');
      setPInvalid3('');
      setPHint('');
      setShowCreateForm(false);
    } catch (err) {
      sfx.miss(soundOn);
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'שגיאה ביצירת החידה.',
      });
    } finally {
      setCreatingPuzzle(false);
    }
  };

  const handleSharePuzzle = async (puzzle: CustomPuzzle) => {
    const waUrl = buildPuzzleWhatsAppShareUrl(puzzle, user.transferCode);
    window.open(waUrl, '_blank', 'noopener,noreferrer');
    const { rewardedCoins } = await recordShareReward();
    sfx.match(soundOn);
    setNotice({
      type: 'ok',
      text:
        rewardedCoins > 0
          ? `החידה שותפה! קיבלת +${rewardedCoins} 🪙 בונוס שיתוף (והחבר שייכנס יקבל +50 🪙)!`
          : 'החידה שותפה בהצלחה! החבר שייכנס דרך הקישור יקבל +50 🪙 בונוס.',
    });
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
      <div className="grid grid-cols-4 gap-1.5 p-1 rounded-2xl bg-slate-200/70 dark:bg-slate-800/70">
        <button
          type="button"
          onClick={() => {
            sfx.click(soundOn);
            setSubTab('claim');
          }}
          className={`min-h-11 rounded-xl text-[11px] font-black transition-all flex flex-col items-center justify-center gap-0.5 ${
            subTab === 'claim'
              ? 'bg-white dark:bg-slate-900 text-emerald-600 dark:text-emerald-400 shadow'
              : 'text-slate-600 dark:text-slate-400'
          }`}
        >
          <Gift className="w-4 h-4" />
          תרומות ({donations.length})
        </button>
        <button
          type="button"
          onClick={() => {
            sfx.click(soundOn);
            setSubTab('donate');
          }}
          className={`min-h-11 rounded-xl text-[11px] font-black transition-all flex flex-col items-center justify-center gap-0.5 ${
            subTab === 'donate'
              ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow'
              : 'text-slate-600 dark:text-slate-400'
          }`}
        >
          <Sparkles className="w-4 h-4" />
          תרום
        </button>
        <button
          type="button"
          onClick={() => {
            sfx.click(soundOn);
            setSubTab('puzzles');
          }}
          className={`min-h-11 rounded-xl text-[11px] font-black transition-all flex flex-col items-center justify-center gap-0.5 ${
            subTab === 'puzzles'
              ? 'bg-white dark:bg-slate-900 text-violet-600 dark:text-violet-400 shadow'
              : 'text-slate-600 dark:text-slate-400'
          }`}
        >
          <PlusCircle className="w-4 h-4" />
          חידות
        </button>
        <button
          type="button"
          onClick={() => {
            sfx.click(soundOn);
            setSubTab('leaderboard');
          }}
          className={`min-h-11 rounded-xl text-[11px] font-black transition-all flex flex-col items-center justify-center gap-0.5 ${
            subTab === 'leaderboard'
              ? 'bg-white dark:bg-slate-900 text-amber-600 dark:text-amber-400 shadow'
              : 'text-slate-600 dark:text-slate-400'
          }`}
        >
          <Trophy className="w-4 h-4" />
          מובילים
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

      {/* TAB 3: COMMUNITY PUZZLES (CREATE + SHARE + PLAY) */}
      {subTab === 'puzzles' && (
        <div className="space-y-3">
          <div className="glass-card rounded-3xl p-4 space-y-3 border border-violet-500/25">
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="text-sm font-black">צור חידה משלך וקבל תגמול!</div>
                <div className="text-[11px] text-slate-500">
                  +{ECONOMY_COSTS.CREATE_PUZZLE_REWARD_COINS} 🪙 ו-+{ECONOMY_COSTS.CREATE_PUZZLE_REWARD_GEMS} 💎 על כל חידה (עד {ECONOMY_COSTS.CREATE_PUZZLE_DAILY_REWARD_CAP} ביום) + +{ECONOMY_COSTS.SHARE_REWARD_COINS} 🪙 על שיתוף!
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  sfx.click(soundOn);
                  setShowCreateForm((v) => !v);
                }}
                className="shrink-0 px-3.5 py-2 rounded-2xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-black"
              >
                {showCreateForm ? 'סגור' : '+ צור חידה'}
              </button>
            </div>

            {showCreateForm && (
              <form onSubmit={handleCreatePuzzle} className="space-y-3 pt-2 border-t border-slate-200 dark:border-slate-800">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-500">הכלל הנסתר שלך</label>
                  <input
                    type="text"
                    required
                    maxLength={160}
                    value={pRule}
                    onChange={(e) => setPRule(e.target.value)}
                    placeholder="לדוגמה: מילים שמסתיימות באות ה"
                    className="w-full min-h-11 px-3.5 rounded-2xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs focus:outline-none focus:ring-2 focus:ring-violet-500"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-bold text-emerald-600 dark:text-emerald-400">3 מילים שמתאימות לכלל</label>
                  <div className="grid grid-cols-3 gap-1.5">
                    <input
                      type="text"
                      required
                      value={pValid1}
                      onChange={(e) => setPValid1(e.target.value)}
                      placeholder="מילה 1"
                      className="min-h-10 px-2.5 rounded-xl bg-slate-100 dark:bg-slate-900 border border-emerald-500/30 text-xs"
                    />
                    <input
                      type="text"
                      required
                      value={pValid2}
                      onChange={(e) => setPValid2(e.target.value)}
                      placeholder="מילה 2"
                      className="min-h-10 px-2.5 rounded-xl bg-slate-100 dark:bg-slate-900 border border-emerald-500/30 text-xs"
                    />
                    <input
                      type="text"
                      required
                      value={pValid3}
                      onChange={(e) => setPValid3(e.target.value)}
                      placeholder="מילה 3"
                      className="min-h-10 px-2.5 rounded-xl bg-slate-100 dark:bg-slate-900 border border-emerald-500/30 text-xs"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-bold text-rose-500">3 מילים שלא מתאימות לכלל</label>
                  <div className="grid grid-cols-3 gap-1.5">
                    <input
                      type="text"
                      required
                      value={pInvalid1}
                      onChange={(e) => setPInvalid1(e.target.value)}
                      placeholder="מילה 1"
                      className="min-h-10 px-2.5 rounded-xl bg-slate-100 dark:bg-slate-900 border border-rose-500/30 text-xs"
                    />
                    <input
                      type="text"
                      required
                      value={pInvalid2}
                      onChange={(e) => setPInvalid2(e.target.value)}
                      placeholder="מילה 2"
                      className="min-h-10 px-2.5 rounded-xl bg-slate-100 dark:bg-slate-900 border border-rose-500/30 text-xs"
                    />
                    <input
                      type="text"
                      required
                      value={pInvalid3}
                      onChange={(e) => setPInvalid3(e.target.value)}
                      placeholder="מילה 3"
                      className="min-h-10 px-2.5 rounded-xl bg-slate-100 dark:bg-slate-900 border border-rose-500/30 text-xs"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-500">רמז ראשון (אופציונלי)</label>
                  <input
                    type="text"
                    maxLength={120}
                    value={pHint}
                    onChange={(e) => setPHint(e.target.value)}
                    placeholder="לדוגמה: שימו לב לסוף המילה..."
                    className="w-full min-h-10 px-3 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs"
                  />
                </div>

                <button
                  type="submit"
                  disabled={creatingPuzzle}
                  className="w-full min-h-12 rounded-2xl bg-gradient-to-l from-violet-600 to-indigo-600 text-white font-black text-xs shadow-lg flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  {creatingPuzzle ? (
                    <LoadingSpinner inline size="sm" label="מפרסם..." />
                  ) : (
                    <>
                      <Sparkles className="w-4 h-4" />
                      פרסם חידה וקבל +{ECONOMY_COSTS.CREATE_PUZZLE_REWARD_COINS} 🪙 + {ECONOMY_COSTS.CREATE_PUZZLE_REWARD_GEMS} 💎
                    </>
                  )}
                </button>
              </form>
            )}
          </div>

          {puzzles.length === 0 ? (
            <div className="glass-card rounded-3xl p-8 text-center text-xs text-slate-500">
              עדיין אין חידות קהילה. צרו את החידה הראשונה וקבלו בונוס מיידי!
            </div>
          ) : (
            puzzles.map((puz) => {
              const isMine = puz.creatorUid === user.uid;
              const alreadyLiked = hasLikedCustomPuzzle(puz.id);
              const milestone = isMine ? getClaimableCreatorMilestone(puz) : null;
              return (
                <div
                  key={puz.id}
                  className="glass-card rounded-3xl p-4 space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <Avatar avatar={puz.creatorAvatar} name={puz.creatorName} size="sm" />
                      <div className="min-w-0">
                        <div className="font-black text-sm truncate">חידה מאת {puz.creatorName}</div>
                        <div className="text-[11px] text-emerald-600 dark:text-emerald-400 font-bold truncate">
                          דוגמאות: {puz.validExamples.join(' · ')}
                        </div>
                        <div className="text-[10px] text-slate-500 mt-0.5">
                          נפתרה {puz.solvesCount} פעמים · ❤️ {puz.likesCount ?? 0} · פרס +{ECONOMY_COSTS.CUSTOM_PUZZLE_SOLVE_COINS} 🪙
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {!isMine && (
                        <button
                          type="button"
                          disabled={alreadyLiked}
                          onClick={async () => {
                            const ok = await likeCustomPuzzle(puz.id);
                            if (ok) {
                              sfx.match(soundOn);
                              setNotice({ type: 'ok', text: 'תודה! סימנת לייק לחידה.' });
                            }
                          }}
                          className={`min-h-10 px-2.5 rounded-xl text-[11px] font-black flex items-center gap-1 ${
                            alreadyLiked
                              ? 'bg-rose-500/20 text-rose-500 cursor-default'
                              : 'bg-rose-500/10 hover:bg-rose-500/20 text-rose-500'
                          }`}
                          title="לייק לחידה"
                        >
                          <Heart className={`w-3.5 h-3.5 ${alreadyLiked ? 'fill-rose-500' : ''}`} />
                          {puz.likesCount ?? 0}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleSharePuzzle(puz)}
                        className="min-h-10 px-2.5 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 text-[11px] font-black flex items-center gap-1"
                        title={`שתף וקבל +${ECONOMY_COSTS.SHARE_REWARD_COINS} 🪙`}
                      >
                        <Share2 className="w-3.5 h-3.5" />
                        שתף
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          sfx.click(soundOn);
                          onPlayCustomPuzzle?.(puz);
                        }}
                        className="min-h-10 px-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-black flex items-center gap-1"
                      >
                        <Play className="w-3.5 h-3.5 fill-white" />
                        שחק
                      </button>
                    </div>
                  </div>

                  {milestone && (
                    <button
                      type="button"
                      onClick={async () => {
                        markCreatorMilestoneClaimed(puz.id, milestone.milestone);
                        await adjustBalances(milestone.coins, milestone.gems);
                        sfx.win(soundOn);
                        setNotice({
                          type: 'ok',
                          text: `מזל טוב! חידתך הגיעה ל-${milestone.milestone} פותרים! קיבלת +${milestone.coins} 🪙${milestone.gems > 0 ? ` +${milestone.gems} 💎` : ''}!`,
                        });
                      }}
                      className="w-full min-h-10 rounded-2xl bg-gradient-to-l from-amber-500 to-orange-500 text-slate-950 font-black text-xs flex items-center justify-center gap-1.5 shadow"
                    >
                      <Sparkles className="w-4 h-4" />
                      בונוס יוצר ({milestone.milestone} פותרים!): אסוף +{milestone.coins} 🪙{milestone.gems > 0 ? ` +${milestone.gems} 💎` : ''}
                    </button>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {/* TAB 4: LEADERBOARD */}
      {subTab === 'leaderboard' && (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                sfx.click(soundOn);
                setLeaderboardMode('generosityPoints');
              }}
              className={`min-h-10 rounded-2xl text-xs font-black border transition-all ${
                leaderboardMode === 'generosityPoints'
                  ? 'border-amber-500 bg-amber-500/15 text-amber-500'
                  : 'border-slate-200 dark:border-slate-800 text-slate-500'
              }`}
            >
              💛 אגדות הנדיבות
            </button>
            <button
              type="button"
              onClick={() => {
                sfx.click(soundOn);
                setLeaderboardMode('totalWins');
              }}
              className={`min-h-10 rounded-2xl text-xs font-black border transition-all ${
                leaderboardMode === 'totalWins'
                  ? 'border-indigo-500 bg-indigo-500/15 text-indigo-500'
                  : 'border-slate-200 dark:border-slate-800 text-slate-500'
              }`}
            >
              🧠 מפצחי העל
            </button>
          </div>

          {leaderboard.length === 0 ? (
            <div className="glass-card rounded-3xl p-8 text-center text-xs text-slate-500">
              טבלת המובילים תתמלא ברגע ששחקנים יפתרו שלבים או יתרמו לקהילה!
            </div>
          ) : (
            <div className="space-y-2">
              {leaderboard.map((entry, idx) => {
                const isMe = entry.uid === user.uid;
                const medal = idx === 0 ? '🥇' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : `#${idx + 1}`;
                return (
                  <div
                    key={entry.uid}
                    className={`glass-card rounded-2xl p-3.5 flex items-center justify-between gap-3 ${
                      isMe ? 'ring-2 ring-indigo-500/50 border-indigo-500/40' : ''
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="w-7 text-center font-black text-sm">{medal}</span>
                      <Avatar avatar={entry.avatar} name={entry.displayName} size="sm" />
                      <div className="min-w-0">
                        <div className="font-black text-sm truncate">
                          {entry.displayName} {isMe && '(אתם)'}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          שלב {entry.currentLevel} · שיא רצף: {entry.bestStreak}
                        </div>
                      </div>
                    </div>
                    <div className="shrink-0 text-left">
                      <div className="font-black text-sm text-amber-500">
                        {leaderboardMode === 'generosityPoints'
                          ? `${entry.generosityPoints} נק'`
                          : `${entry.totalWins} נצחונות`}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </motion.div>
  );
};
