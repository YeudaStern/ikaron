import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ArrowRight,
  Ban,
  Brain,
  ChevronDown,
  ChevronLeft,
  ChevronUp,
  Coins,
  Eye,
  FastForward,
  Flame,
  Gem,
  Heart,
  HelpCircle,
  Lightbulb,
  MessageSquare,
  NotebookPen,
  Play,
  PlusCircle,
  RotateCcw,
  Send,
  Share2,
  ShieldCheck,
  Sparkles,
  Star,
  Thermometer,
  Trophy,
  XCircle,
} from 'lucide-react';
import {
  CYCLE_CONFIG,
  ECONOMY_COSTS,
  type CustomPuzzle,
  type DeductionEntry,
  type HeatModeResult,
  type InputType,
  type Level,
} from '../types/game';
import {
  eliminateOneTheory,
  evaluateHeatMode,
  evaluatePlayerInput,
  judgeFinalRuleGuess,
} from '../services/aiService';
import {
  buildWordleResultShareText,
  hasLikedCustomPuzzle,
  likeCustomPuzzle,
  recordCustomPuzzleSolve,
} from '../services/communityFeaturesService';
import { useAuth } from '../context/AuthContext';
import { DeductionBoard } from './DeductionBoard';
import { Confetti } from './Confetti';
import { ConfirmDialog } from './ConfirmDialog';
import { LoadingSpinner } from './LoadingSpinner';
import { sfx } from '../utils/sound';

interface GameScreenProps {
  level: Level;
  mode?: 'normal' | 'daily' | 'custom';
  customPuzzle?: CustomPuzzle | null;
  onBack: () => void;
  onNextLevel: (nextId: number) => void;
  onGoToCommunity?: () => void;
}

export const GameScreen: React.FC<GameScreenProps> = ({
  level,
  mode = 'normal',
  customPuzzle = null,
  onBack,
  onNextLevel,
  onGoToCommunity,
}) => {
  const {
    user,
    adjustBalances,
    skipLevel,
    recordGameWin,
    recordGameLoss,
    completeDailyChallenge,
    recordShareReward,
  } = useAuth();
  const [sharedResultMsg, setSharedResultMsg] = useState<string | null>(null);
  const soundOn = user?.soundEnabled ?? true;
  const cfg = CYCLE_CONFIG[level.tier];
  const isMasterCycle4 = cfg.cyclePosition === 4;

  // Game lifecycle
  const [phase, setPhase] = useState<'briefing' | 'playing' | 'out_of_turns' | 'won' | 'lost'>('briefing');
  const [selectedBet, setSelectedBet] = useState<number>(0);
  const [activeBet, setActiveBet] = useState<number>(0);
  const [betWonCoins, setBetWonCoins] = useState<number>(0);
  const [betLostCoins, setBetLostCoins] = useState<number>(0);

  // Gameplay state
  const [inputType, setInputType] = useState<InputType>('word');
  const [inputText, setInputText] = useState('');
  const [entries, setEntries] = useState<DeductionEntry[]>([]);
  const [turnsLeft, setTurnsLeft] = useState(cfg.maxTurns);
  const [totalTurnsUsed, setTotalTurnsUsed] = useState(0);
  const [extensionsUsed, setExtensionsUsed] = useState(0);
  const [hintsRevealed, setHintsRevealed] = useState(0);
  const [eliminatedTheories, setEliminatedTheories] = useState<string[]>([]);
  const [loadingAI, setLoadingAI] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [highlightedEntryId, setHighlightedEntryId] = useState<string | null>(null);
  const [likedCustom, setLikedCustom] = useState<boolean>(() =>
    customPuzzle ? hasLikedCustomPuzzle(customPuzzle.id) : false
  );

  // Collapsible Scratchpad
  const [scratchpadOpen, setScratchpadOpen] = useState(false);
  const [scratchpadText, setScratchpadText] = useState('');

  // Heat Mode Modal
  const [showHeatModal, setShowHeatModal] = useState(false);
  const [heatInput, setHeatInput] = useState('');
  const [heatResult, setHeatResult] = useState<HeatModeResult | null>(null);
  const [checkingHeat, setCheckingHeat] = useState(false);

  // Guess / All-In Modal
  const [showGuessModal, setShowGuessModal] = useState(false);
  const [isAllInShot, setIsAllInShot] = useState(false);
  const [guessText, setGuessText] = useState('');
  const [guessFeedback, setGuessFeedback] = useState<string | null>(null);
  const [shakeGuess, setShakeGuess] = useState(false);
  const [judging, setJudging] = useState(false);

  // End-state rewards
  const [earnedStars, setEarnedStars] = useState(3);
  const [earnedCoins, setEarnedCoins] = useState(0);
  const [earnedGems, setEarnedGems] = useState(0);
  const [streakFrozen, setStreakFrozen] = useState(false);

  // Critical action confirmation modal
  const [confirmAction, setConfirmAction] = useState<null | 'restart' | 'skip' | 'giveup'>(null);

  const [startingLevel, setStartingLevel] = useState(false);

  if (!user) return null;

  const isReplay = mode === 'normal' && Boolean(user.completedLevels[level.id]);
  const isOwnCustomPuzzle = mode === 'custom' && customPuzzle?.creatorUid === user.uid;
  const canBet = !isReplay && !isOwnCustomPuzzle;
  const maxTurnCap = cfg.maxTurns + extensionsUsed * ECONOMY_COSTS.EXTEND_TURNS_AMOUNT;
  const progressPct = Math.max(0, Math.round((turnsLeft / maxTurnCap) * 100));
  const nextHintCost = hintsRevealed < 3 ? ECONOMY_COSTS.HINT_COSTS[hintsRevealed] : 0;
  const nextExtendCost =
    ECONOMY_COSTS.EXTEND_TURNS_COSTS[Math.min(extensionsUsed, ECONOMY_COSTS.EXTEND_TURNS_COSTS.length - 1)];

  const settleBetLossIfNeeded = async () => {
    if (activeBet <= 0) return 0;
    const penalty = Math.min(user.coins, activeBet * 2);
    setActiveBet(0);
    setBetLostCoins(penalty);
    if (penalty > 0) {
      await adjustBalances(-penalty, 0);
    }
    return penalty;
  };

  const handleStartLevel = async () => {
    if (startingLevel) return;
    setErrorMsg(null);
    const betToLock = canBet ? selectedBet : 0;
    if (betToLock > 0 && user.coins < betToLock * 2) {
      setErrorMsg(`כדי להמר על ${betToLock} 🪙 נדרשים לפחות ${betToLock * 2} 🪙 ביתרה (במקרה של הפסד כפול).`);
      sfx.miss(soundOn);
      return;
    }
    setStartingLevel(true);
    try {
      sfx.click(soundOn);
      setActiveBet(betToLock);
      setBetWonCoins(0);
      setBetLostCoins(0);
      setPhase('playing');
    } catch (err) {
      console.error('Failed to start level:', err);
      setErrorMsg('אירעה שגיאה בהתחלת השלב. נסו שוב.');
      sfx.miss(soundOn);
    } finally {
      setStartingLevel(false);
    }
  };

  /**
   * Restart Level: resets board and question counter. If an active bet is running mid-game, settles double loss.
   */
  const handleRestartWithoutRefund = async () => {
    sfx.click(soundOn);
    if (phase === 'playing' || phase === 'out_of_turns') {
      await settleBetLossIfNeeded();
    }
    setEntries([]);
    setTurnsLeft(cfg.maxTurns);
    setTotalTurnsUsed(0);
    setExtensionsUsed(0);
    setHintsRevealed(0);
    setEliminatedTheories([]);
    setHeatResult(null);
    setInputText('');
    setGuessText('');
    setGuessFeedback(null);
    setErrorMsg(null);
    setActiveBet(0);
    setBetWonCoins(0);
    setBetLostCoins(0);
    setPhase('playing');
  };

  const handleSkipLevel = async () => {
    if (user.gems < ECONOMY_COSTS.SKIP_LEVEL_GEMS) {
      setErrorMsg(`נדרשים ${ECONOMY_COSTS.SKIP_LEVEL_GEMS} גבישים כדי לדלג על שלב.`);
      sfx.miss(soundOn);
      return;
    }
    const ok = await skipLevel(level.id);
    if (ok) {
      sfx.match(soundOn);
      onNextLevel(level.id + 1);
    }
  };

  const handleSubmitInput = async (e: React.FormEvent) => {
    e.preventDefault();
    if (phase !== 'playing' || loadingAI) return;
    const trimmed = inputText.trim();
    if (!trimmed) {
      setErrorMsg('יש להזין מילה או שאלה בעברית.');
      return;
    }

    // If the player accidentally typed a rule hypothesis into "בדיקת מילה",
    // route it straight to the "פיצחתי את הכלל!" modal without burning a turn.
    const wordTokens = trimmed.split(/\s+/).filter(Boolean);
    const looksLikeRuleHypothesis =
      inputType === 'word' &&
      wordTokens.length >= 3 &&
      /(אות|אותיות|מתחיל|מסתיימ|נגמר|ראשונ|אחרונ|גימטריה|פלינדרום|אלפבית|סופית|סופיות|הכלל|המילה|מילים|שורש)/.test(
        trimmed
      );
    if (looksLikeRuleHypothesis) {
      setErrorMsg(null);
      setIsAllInShot(false);
      setGuessText(trimmed);
      setGuessFeedback('זיהינו שניסיתם לנחש את הכלל: לחצו "אמת את הכלל" כדי להגיש!');
      setShowGuessModal(true);
      return;
    }

    // Smart duplicate guard: if already checked on the board, highlight it without burning a turn.
    const normalizeKey = (s: string) =>
      s
        .trim()
        .replace(/[^\u0590-\u05FFa-zA-Z0-9\s]/g, '')
        .replace(/\s+/g, ' ')
        .toLowerCase();
    const normInput = normalizeKey(trimmed);
    const duplicate = entries.find(
      (entry) => entry.inputType === inputType && normalizeKey(entry.input) === normInput
    );
    if (duplicate) {
      sfx.hint(soundOn);
      setHighlightedEntryId(duplicate.id);
      setErrorMsg('כבר בדקתם את הקלט הזה! הוא מודגש כעת בלוח (לא ירד תור).');
      setInputText('');
      setTimeout(() => {
        setHighlightedEntryId((cur) => (cur === duplicate.id ? null : cur));
      }, 2600);
      return;
    }

    setErrorMsg(null);
    setLoadingAI(true);
    try {
      const result = await evaluatePlayerInput({
        secretRule: level.secretRule,
        validExamples: level.validExamples,
        invalidExamples: level.invalidExamples,
        inputType,
        userInput: trimmed,
        preserveFinalLetters: level.preserveFinalLetters,
      });

      if (result.verdict === 'invalid_input') {
        setErrorMsg(result.shortReply);
        sfx.miss(soundOn);
        return;
      }

      const newEntry: DeductionEntry = {
        id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        inputType,
        input: trimmed,
        verdict: result.verdict,
        shortReply: result.shortReply,
        proximity: result.proximity,
        timestamp: Date.now(),
      };

      setEntries((prev) => [newEntry, ...prev]);
      setInputText('');
      setTotalTurnsUsed((t) => t + 1);

      if (result.verdict === 'yes') sfx.match(soundOn);
      else sfx.miss(soundOn);

      const nextTurns = turnsLeft - 1;
      setTurnsLeft(nextTurns);

      if (nextTurns <= 0) {
        setPhase('out_of_turns');
        sfx.lose(soundOn);
      }
    } catch {
      setErrorMsg('אירעה שגיאת תקשורת. נסו שוב.');
    } finally {
      setLoadingAI(false);
    }
  };

  const handleBuyHint = async () => {
    if (hintsRevealed >= 3 || phase !== 'playing') return;
    if (user.coins < nextHintCost) {
      setErrorMsg(`נדרשים ${nextHintCost} מטבעות לרמז הבא.`);
      sfx.miss(soundOn);
      return;
    }
    const ok = await adjustBalances(-nextHintCost, 0);
    if (!ok) return;
    sfx.hint(soundOn);
    setHintsRevealed((h) => h + 1);
  };

  const handleEliminateTheory = async () => {
    if (phase !== 'playing') return;
    if (user.gems < ECONOMY_COSTS.ELIMINATE_THEORY_GEMS) {
      setErrorMsg(`נדרש ${ECONOMY_COSTS.ELIMINATE_THEORY_GEMS} גביש לשלילת כיוון.`);
      sfx.miss(soundOn);
      return;
    }
    const ok = await adjustBalances(0, -ECONOMY_COSTS.ELIMINATE_THEORY_GEMS);
    if (!ok) return;
    const eliminated = await eliminateOneTheory(level.secretRule, eliminatedTheories);
    sfx.hint(soundOn);
    setEliminatedTheories((prev) => [...prev, eliminated]);
  };

  const handleCheckHeat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!heatInput.trim() || checkingHeat) return;
    if (user.coins < ECONOMY_COSTS.HEAT_MODE_COINS) {
      setErrorMsg(`נדרשים ${ECONOMY_COSTS.HEAT_MODE_COINS} מטבעות לבדיקת מצב חום.`);
      sfx.miss(soundOn);
      return;
    }
    setCheckingHeat(true);
    try {
      const ok = await adjustBalances(-ECONOMY_COSTS.HEAT_MODE_COINS, 0);
      if (!ok) return;
      const res = await evaluateHeatMode({
        secretRule: level.secretRule,
        userHypothesis: heatInput.trim(),
      });
      setHeatResult(res);
      if (res.heatScore >= 60) sfx.match(soundOn);
      else sfx.hint(soundOn);
    } finally {
      setCheckingHeat(false);
    }
  };

  const handleExtendTurns = async () => {
    if (user.coins < nextExtendCost) {
      setErrorMsg(`נדרשים ${nextExtendCost} מטבעות להארכת תורות.`);
      sfx.miss(soundOn);
      return;
    }
    const ok = await adjustBalances(-nextExtendCost, 0);
    if (!ok) return;
    sfx.match(soundOn);
    setExtensionsUsed((e) => e + 1);
    setTurnsLeft(ECONOMY_COSTS.EXTEND_TURNS_AMOUNT);
    setPhase('playing');
  };

  const handleGiveUp = async (freezeStreak = false) => {
    sfx.lose(soundOn);
    await settleBetLossIfNeeded();
    setStreakFrozen(freezeStreak);
    setPhase('lost');
    await recordGameLoss({ hintsUsedInGame: hintsRevealed, freezeStreak });
  };

  const handleSubmitGuess = async (e: React.FormEvent) => {
    e.preventDefault();
    if (judging) return;
    if (!guessText.trim()) {
      setGuessFeedback('יש לנסח את הכלל בעברית.');
      return;
    }

    setJudging(true);
    setGuessFeedback(null);
    try {
      const result = await judgeFinalRuleGuess({
        secretRule: level.secretRule,
        userGuess: guessText.trim(),
      });

      if (result.isCorrect) {
        const used = Math.max(1, totalTurnsUsed);
        const stars = Math.max(1, Math.min(3, (turnsLeft >= 3 ? 3 : 2) - Math.floor(hintsRevealed / 2)));
        const betBonus = activeBet;
        setActiveBet(0);
        setBetWonCoins(betBonus);

        if (mode === 'daily') {
          const dailyRes = await completeDailyChallenge(used);
          if (betBonus > 0) {
            await adjustBalances(betBonus, 0);
          }
          setEarnedStars(stars);
          setEarnedCoins(dailyRes.coins + betBonus);
          setEarnedGems(dailyRes.gems);
          setShowGuessModal(false);
          setPhase('won');
          sfx.win(soundOn);
        } else if (mode === 'custom' && customPuzzle) {
          const isOwnPuzzle = customPuzzle.creatorUid === user.uid;
          const baseReward = isOwnPuzzle ? 0 : ECONOMY_COSTS.CUSTOM_PUZZLE_SOLVE_COINS;
          const totalReward = baseReward + (isOwnPuzzle ? 0 : betBonus);
          if (!isOwnPuzzle) {
            await recordCustomPuzzleSolve(customPuzzle.id);
            if (totalReward > 0) {
              await adjustBalances(totalReward, 0);
            }
          }
          setEarnedStars(stars);
          setEarnedCoins(totalReward);
          setEarnedGems(0);
          setShowGuessModal(false);
          setPhase('won');
          sfx.win(soundOn);
        } else {
          const baseReward = isReplay
            ? 0
            : isAllInShot
            ? Math.round(cfg.rewardCoins * 0.5)
            : cfg.rewardCoins;
          const coinsReward = isReplay ? 0 : baseReward + betBonus;
          const gemsReward = isReplay || isAllInShot ? 0 : cfg.rewardGems;

          setEarnedStars(stars);
          setEarnedCoins(coinsReward);
          setEarnedGems(gemsReward);
          setShowGuessModal(false);
          setPhase('won');
          sfx.win(soundOn);

          await recordGameWin({
            levelId: level.id,
            stars,
            turnsUsed: used,
            hintsUsedInGame: hintsRevealed,
            coinsEarned: coinsReward,
            gemsEarned: gemsReward,
          });
        }
      } else {
        sfx.miss(soundOn);
        setGuessFeedback(result.feedback);
        setShakeGuess(true);
        setTimeout(() => setShakeGuess(false), 450);

        if (isAllInShot) {
          // Missed the free All-In shot -> Loss
          await settleBetLossIfNeeded();
          setShowGuessModal(false);
          setPhase('lost');
          await recordGameLoss({ hintsUsedInGame: hintsRevealed, freezeStreak: false });
          return;
        }

        const nextTurns = turnsLeft - 1;
        setTurnsLeft(nextTurns);
        setTotalTurnsUsed((t) => t + 1);
        if (nextTurns <= 0) {
          setShowGuessModal(false);
          setPhase('out_of_turns');
        }
      }
    } catch {
      setGuessFeedback('שגיאת תקשורת. נסו שוב.');
    } finally {
      setJudging(false);
    }
  };

  return (
    <div className="space-y-4 pb-32">
      {phase === 'won' && <Confetti />}

      {/* Sticky Top Game Header */}
      <div className="glass-card rounded-3xl p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onBack}
            className="tap-target rounded-2xl bg-slate-200/70 dark:bg-slate-800 hover:bg-slate-300/70 dark:hover:bg-slate-700 flex items-center justify-center transition-colors"
            aria-label="חזרה"
          >
            <ArrowRight className="w-5 h-5" />
          </button>

          <div className="text-center flex-1 min-w-0">
            <div className="flex items-center justify-center gap-1.5">
              <span className="text-base font-black text-indigo-500">שלב {level.id}</span>
              <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${cfg.badge}`}>
                {cfg.label}
              </span>
              {isReplay && (
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-300">
                  חזרה חינם
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            {phase === 'playing' && (
              <button
                type="button"
                onClick={() => setConfirmAction('restart')}
                className="tap-target rounded-2xl bg-slate-200/70 dark:bg-slate-800 hover:bg-slate-300/70 dark:hover:bg-slate-700 flex items-center justify-center transition-colors"
                aria-label="התחל שלב מחדש"
                title="התחל מחדש"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
            )}
            {phase !== 'won' && (
              <button
                type="button"
                onClick={() => {
                  sfx.click(soundOn);
                  if (isReplay) {
                    onNextLevel(level.id + 1);
                  } else {
                    setConfirmAction('skip');
                  }
                }}
                className="tap-target px-2.5 rounded-2xl bg-fuchsia-500/15 hover:bg-fuchsia-500/25 text-fuchsia-600 dark:text-fuchsia-300 border border-fuchsia-500/30 flex items-center justify-center gap-1 text-[11px] font-black transition-colors"
                aria-label="דלג לשלב הבא"
                title={isReplay ? 'לשלב הבא (חינם)' : `דלג לשלב הבא (${ECONOMY_COSTS.SKIP_LEVEL_GEMS} גבישים)`}
              >
                <FastForward className="w-4 h-4" />
                <span className="hidden xs:inline">דלג</span>
              </button>
            )}
          </div>
        </div>

        {/* Live Wallet (Clickable -> Community Bank) + Turns Strip */}
        <div className="flex items-center justify-between text-xs font-bold pt-1">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                sfx.click(soundOn);
                onGoToCommunity?.();
              }}
              className="text-amber-500 flex items-center gap-1 px-2 py-0.5 rounded-xl bg-amber-500/10 hover:bg-amber-500/20 transition-colors"
              title="בנק הקהילה · הוספת מטבעות"
            >
              <Coins className="w-3.5 h-3.5" /> {user.coins}
            </button>
            <button
              type="button"
              onClick={() => {
                sfx.click(soundOn);
                onGoToCommunity?.();
              }}
              className="text-fuchsia-500 flex items-center gap-1 px-2 py-0.5 rounded-xl bg-fuchsia-500/10 hover:bg-fuchsia-500/20 transition-colors"
              title="בנק הקהילה · הוספת גבישים"
            >
              <Gem className="w-3.5 h-3.5" /> {user.gems}
            </button>
          </div>
          {phase !== 'briefing' && (
            <span className={turnsLeft <= 2 ? 'text-rose-500 animate-pulse' : 'text-indigo-500'}>
              תורות שנותרו: {turnsLeft} / {maxTurnCap}
            </span>
          )}
        </div>

        {phase !== 'briefing' && (
          <div className="w-full h-2.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
            <motion.div
              animate={{ width: `${progressPct}%` }}
              transition={{ duration: 0.35 }}
              className={`h-full rounded-full ${
                turnsLeft <= 2
                  ? 'bg-rose-500'
                  : turnsLeft <= 4
                  ? 'bg-amber-500'
                  : `bg-gradient-to-l ${cfg.gradient}`
              }`}
            />
          </div>
        )}
      </div>

      {/* PRE-GAME BRIEFING (Free Entry + Optional Pre-Game Bet) */}
      {phase === 'briefing' && (
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          className="glass-card rounded-3xl p-6 space-y-5 text-center"
        >
          <div className={`w-14 h-14 rounded-3xl bg-gradient-to-br ${cfg.gradient} text-white flex items-center justify-center mx-auto shadow-lg`}>
            <Sparkles className="w-7 h-7" />
          </div>

          <div>
            <h2 className="text-xl font-black">
              {mode === 'daily'
                ? 'מוכנים לאתגר היומי?'
                : mode === 'custom' && customPuzzle
                ? `מוכנים לחידה של ${customPuzzle.creatorName}?`
                : `מוכנים לפצח את שלב ${level.id}?`}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              {isReplay
                ? 'שלב שכבר הושלם · משחק חופשי לחיזוק וללא עלות או פרס'
                : 'הכניסה לכל השלבים היא חינם! ניתן להוסיף הימור לפני שמתחילים.'}
            </p>
          </div>

          <div className="grid grid-cols-3 gap-2 text-xs">
            <div className="p-3 rounded-2xl bg-slate-100 dark:bg-slate-800/80">
              <div className="text-slate-500 text-[10px]">כניסה</div>
              <div className="font-black text-emerald-500 text-sm mt-0.5">חינם</div>
            </div>
            <div className="p-3 rounded-2xl bg-slate-100 dark:bg-slate-800/80">
              <div className="text-slate-500 text-[10px]">פרס ניצחון</div>
              <div className="font-black text-emerald-500 text-sm mt-0.5">
                {isReplay || isOwnCustomPuzzle
                  ? 'ללא פרס'
                  : mode === 'daily'
                  ? `+${ECONOMY_COSTS.DAILY_CHALLENGE_REWARD_COINS + selectedBet} 🪙 +${ECONOMY_COSTS.DAILY_CHALLENGE_REWARD_GEMS}💎`
                  : mode === 'custom'
                  ? `+${ECONOMY_COSTS.CUSTOM_PUZZLE_SOLVE_COINS + selectedBet} 🪙`
                  : `+${cfg.rewardCoins + selectedBet} 🪙${cfg.rewardGems > 0 ? ` +${cfg.rewardGems}💎` : ''}`}
              </div>
            </div>
            <div className="p-3 rounded-2xl bg-slate-100 dark:bg-slate-800/80">
              <div className="text-slate-500 text-[10px]">תורות</div>
              <div className="font-black text-indigo-500 text-sm mt-0.5">{cfg.maxTurns}</div>
            </div>
          </div>

          {/* Optional Pre-Game Bet Selector (Offline Stages Only) */}
          {canBet && (
            <div className="p-4 rounded-2xl border border-amber-500/30 bg-amber-500/8 text-right space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="text-sm font-black flex items-center gap-1.5">
                  <Flame className="w-4 h-4 text-amber-500" />
                  הימור לפני השלב (רשות)
                </div>
                <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                  יתרה: {user.coins} 🪙
                </span>
              </div>

              <div className="grid grid-cols-5 gap-1.5">
                {ECONOMY_COSTS.STAGE_BET_OPTIONS.map((amt) => {
                  const canAfford = amt === 0 || user.coins >= amt * 2;
                  const active = selectedBet === amt;
                  return (
                    <button
                      key={amt}
                      type="button"
                      disabled={!canAfford}
                      onClick={() => {
                        sfx.click(soundOn);
                        setSelectedBet(amt);
                      }}
                      className={`min-h-10 rounded-xl text-xs font-black transition-all ${
                        active
                          ? 'bg-amber-500 text-slate-950 shadow'
                          : canAfford
                          ? 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:border-amber-500/50'
                          : 'bg-slate-200/60 dark:bg-slate-800/40 text-slate-400 opacity-50 cursor-not-allowed'
                      }`}
                    >
                      {amt === 0 ? 'ללא' : `${amt} 🪙`}
                    </button>
                  );
                })}
              </div>

              <div className="text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">
                {selectedBet === 0 ? (
                  <span>משחק רגיל בחינם ללא סיכון מטבעות.</span>
                ) : (
                  <div className="flex flex-wrap items-center justify-between gap-1 font-bold">
                    <span className="text-emerald-600 dark:text-emerald-400">
                      בניצחון: +{selectedBet} 🪙 בונוס נוסף
                    </span>
                    <span className="text-rose-600 dark:text-rose-400">
                      בהפסד: -{selectedBet * 2} 🪙 (הפסד כפול!)
                    </span>
                  </div>
                )}
              </div>
            </div>
          )}

          {errorMsg && <p className="text-xs text-rose-500 font-bold">{errorMsg}</p>}

          <div className="space-y-2.5">
            <button
              type="button"
              onClick={handleStartLevel}
              disabled={startingLevel}
              className={`w-full min-h-13 py-3.5 rounded-2xl bg-gradient-to-l ${cfg.gradient} text-white font-black text-sm shadow-lg active:scale-[0.98] transition-all flex items-center justify-center gap-2 disabled:opacity-60 disabled:cursor-not-allowed`}
            >
              <Play className="w-4 h-4 fill-white" />
              {startingLevel
                ? 'מתחיל שלב...'
                : isReplay
                ? 'התחל חזרה חינם'
                : selectedBet > 0
                ? `התחל חינם עם הימור של ${selectedBet} 🪙`
                : 'התחל שלב חינם'}
            </button>

            <button
              type="button"
              onClick={() => setConfirmAction('skip')}
              className="w-full min-h-12 rounded-2xl bg-fuchsia-500/12 hover:bg-fuchsia-500/20 text-fuchsia-600 dark:text-fuchsia-400 border border-fuchsia-500/30 font-bold text-xs flex items-center justify-center gap-1.5"
            >
              <FastForward className="w-4 h-4" />
              דלג על השלב ({ECONOMY_COSTS.SKIP_LEVEL_GEMS} גבישים 💎)
            </button>
          </div>
        </motion.div>
      )}

      {/* WIN BANNER */}
      {phase === 'won' && (
        <motion.div
          initial={{ opacity: 0, rotateX: -65, scale: 0.92 }}
          animate={{ opacity: 1, rotateX: 0, scale: 1 }}
          transition={{ type: 'spring', stiffness: 200, damping: 18 }}
          className="rounded-3xl p-6 bg-gradient-to-bl from-emerald-500 via-teal-600 to-cyan-600 text-white shadow-xl space-y-4 text-center"
        >
          <div className="flex items-center justify-center gap-1.5">
            {[1, 2, 3].map((s) => (
              <Star
                key={s}
                className={`w-8 h-8 ${s <= earnedStars ? 'text-amber-300 fill-amber-300' : 'text-white/30'}`}
              />
            ))}
          </div>

          <div>
            <div className="inline-flex items-center gap-1.5 text-xs font-bold bg-white/20 px-3 py-1 rounded-full mb-2">
              <Trophy className="w-3.5 h-3.5" />
              פיצחת את הכלל!
            </div>
            <h2 className="text-xl font-black">{level.secretRule}</h2>
            <p className="text-xs text-white/90 mt-1.5 font-bold">
              {earnedCoins > 0 || earnedGems > 0
                ? `זכית ב-+${earnedCoins} 🪙${earnedGems > 0 ? ` וגם +${earnedGems} 💎` : ''}${betWonCoins > 0 ? ` (כולל בונוס הימור +${betWonCoins} 🪙!)` : ''}`
                : isReplay
                ? 'כל הכבוד! הושלם במצב חזרה (ללא פרס)'
                : 'פיצוח מבריק!'}
            </p>
          </div>

          {mode === 'custom' && customPuzzle && customPuzzle.creatorUid !== user.uid && (
            <button
              type="button"
              disabled={likedCustom}
              onClick={async () => {
                const ok = await likeCustomPuzzle(customPuzzle.id);
                if (ok) {
                  sfx.match(soundOn);
                  setLikedCustom(true);
                }
              }}
              className={`w-full min-h-11 rounded-2xl font-black text-xs flex items-center justify-center gap-1.5 transition-colors ${
                likedCustom
                  ? 'bg-rose-500/35 text-white cursor-default'
                  : 'bg-white/20 hover:bg-white/30 text-white'
              }`}
            >
              <Heart className={`w-4 h-4 ${likedCustom ? 'fill-rose-300 text-rose-200' : ''}`} />
              {likedCustom ? 'אהבת את החידה הזו!' : `אהבתי את החידה של ${customPuzzle.creatorName}`}
            </button>
          )}

          <button
            type="button"
            onClick={async () => {
              const label =
                mode === 'daily'
                  ? 'האתגר היומי'
                  : mode === 'custom' && customPuzzle
                  ? `החידה של ${customPuzzle.creatorName}`
                  : `שלב ${level.id}`;
              const text = buildWordleResultShareText({
                levelLabel: label,
                turnsUsed: Math.max(1, totalTurnsUsed),
                entries,
                transferCode: user.transferCode,
              });
              window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener,noreferrer');
              const { rewardedCoins } = await recordShareReward();
              sfx.match(soundOn);
              setSharedResultMsg(
                rewardedCoins > 0
                  ? `תודה על השיתוף! קיבלת +${rewardedCoins} 🪙 בונוס!`
                  : 'התוצאה שותפה בהצלחה!'
              );
            }}
            className="w-full min-h-11 rounded-2xl bg-black/20 hover:bg-black/30 text-white font-black text-xs flex items-center justify-center gap-1.5 transition-colors"
          >
            <Share2 className="w-4 h-4" />
            שתף תוצאה בווטסאפ (+{ECONOMY_COSTS.SHARE_REWARD_COINS} 🪙)
          </button>
          {sharedResultMsg && (
            <p className="text-[11px] font-bold text-amber-200">{sharedResultMsg}</p>
          )}

          <div className="flex gap-2">
            {mode === 'normal' && (
              <button
                type="button"
                onClick={() => {
                  sfx.click(soundOn);
                  onNextLevel(level.id + 1);
                }}
                className="flex-1 min-h-12 rounded-2xl bg-white text-emerald-700 font-black text-sm shadow flex items-center justify-center gap-1.5"
              >
                לשלב הבא ({level.id + 1})
                <ChevronLeft className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={onBack}
              className={`${mode === 'normal' ? 'px-4' : 'flex-1'} min-h-12 rounded-2xl bg-white/20 hover:bg-white/30 font-bold text-sm`}
            >
              חזרה
            </button>
          </div>
        </motion.div>
      )}

      {/* OUT-OF-TURNS ACTION SHEET (3 Options + Master Streak Freeze) */}
      {phase === 'out_of_turns' && (
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          className="glass-card rounded-3xl p-5 border-amber-500/40 space-y-3.5 text-center"
        >
          <XCircle className="w-10 h-10 text-amber-500 mx-auto" />
          <div>
            <h2 className="text-lg font-black">נגמרו התורות! מה תבחרו?</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {activeBet > 0
                ? `זהירות: יש הימור פעיל של ${activeBet} 🪙 (הפסד יוריד ${activeBet * 2} 🪙)`
                : 'עדיין יש לכם הזדמנות להציל את השלב'}
            </p>
          </div>

          {errorMsg && <p className="text-xs text-rose-500 font-bold">{errorMsg}</p>}

          <div className="space-y-2.5">
            {/* Option 1: Extend Turns */}
            <button
              type="button"
              onClick={handleExtendTurns}
              className="w-full min-h-12 px-4 rounded-2xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs flex items-center justify-center gap-2"
            >
              <PlusCircle className="w-4 h-4" />
              הארכת תורות: +{ECONOMY_COSTS.EXTEND_TURNS_AMOUNT} תורות ({nextExtendCost} 🪙)
            </button>

            {/* Option 2: Final All-In Guess */}
            <button
              type="button"
              onClick={() => {
                sfx.click(soundOn);
                setIsAllInShot(true);
                setGuessFeedback(null);
                setShowGuessModal(true);
              }}
              className="w-full min-h-12 px-4 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs flex items-center justify-center gap-2"
            >
              <Brain className="w-4 h-4" />
              ניחוש אחרון חינם (All-In): הזדמנות אחרונה לפיצוח!
            </button>

            {/* Option 3: Give Up & Reveal (with optional Master Streak Freeze) */}
            {isMasterCycle4 && user.currentStreak > 0 && user.gems >= ECONOMY_COSTS.STREAK_FREEZE_GEMS && (
              <button
                type="button"
                onClick={() => handleGiveUp(true)}
                className="w-full min-h-12 px-4 rounded-2xl bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-600 dark:text-cyan-400 border border-cyan-500/30 font-bold text-xs flex items-center justify-center gap-2"
              >
                <ShieldCheck className="w-4 h-4" />
                ויתור + הקפאת רצף ({ECONOMY_COSTS.STREAK_FREEZE_GEMS} 💎)
              </button>
            )}

            <button
              type="button"
              onClick={() => setConfirmAction('giveup')}
              className="w-full min-h-12 px-4 rounded-2xl bg-rose-500/12 hover:bg-rose-500/20 text-rose-500 border border-rose-500/30 font-bold text-xs flex items-center justify-center gap-2"
            >
              <Eye className="w-4 h-4" />
              {activeBet > 0
                ? `ויתור וחשיפת הכלל (הפסד כפול: -${activeBet * 2} 🪙)`
                : 'ויתור וחשיפת הכלל'}
            </button>
          </div>
        </motion.div>
      )}

      {/* LOST & REVEALED BANNER */}
      {phase === 'lost' && (
        <motion.div
          initial={{ opacity: 0, rotateX: -50 }}
          animate={{ opacity: 1, rotateX: 0 }}
          className="glass-card rounded-3xl p-6 border-rose-500/40 text-center space-y-4"
        >
          <div className="text-xs font-bold text-rose-500">השלב הסתיים</div>
          {betLostCoins > 0 && (
            <div className="p-2.5 rounded-2xl bg-rose-500/15 border border-rose-500/30 text-xs font-black text-rose-500">
              הפסד הימור כפול: -{betLostCoins} 🪙
            </div>
          )}
          <div className="p-4 rounded-2xl bg-indigo-500/15 border border-indigo-500/30">
            <div className="text-[11px] font-bold text-indigo-500 mb-1">הכלל הנסתר היה:</div>
            <div className="font-black text-base">{level.secretRule}</div>
            <div className="text-xs text-slate-500 dark:text-slate-400 mt-2">
              דוגמאות: {level.validExamples.join(' · ')}
            </div>
          </div>
          {streakFrozen && (
            <div className="text-xs font-bold text-cyan-500">🛡️ הרצף שלך נשמר בזכות הקפאת הרצף!</div>
          )}
          <div className="flex gap-2">
            <button
              type="button"
              onClick={handleRestartWithoutRefund}
              className="flex-1 min-h-12 rounded-2xl bg-indigo-600 hover:bg-indigo-500 text-white font-black text-xs flex items-center justify-center gap-1.5"
            >
              <RotateCcw className="w-4 h-4" />
              שחק שוב חינם
            </button>
            <button
              type="button"
              onClick={onBack}
              className="min-h-12 px-4 rounded-2xl bg-slate-200 dark:bg-slate-800 text-xs font-bold"
            >
              חזרה
            </button>
          </div>
        </motion.div>
      )}

      {/* ACTIVE GAMEPLAY CONTROLS */}
      {phase === 'playing' && (
        <>
          {/* Compact Collapsible Scratchpad */}
          <div className="glass-card rounded-2xl px-3.5 py-2">
            <button
              type="button"
              onClick={() => setScratchpadOpen((o) => !o)}
              className="w-full min-h-10 flex items-center justify-between text-xs font-bold text-slate-600 dark:text-slate-300"
            >
              <span className="flex items-center gap-1.5">
                <NotebookPen className="w-4 h-4 text-indigo-500" />
                טיוטת חשיבה {scratchpadText ? `(${scratchpadText.slice(0, 18)}...)` : ''}
              </span>
              {scratchpadOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </button>
            <AnimatePresence>
              {scratchpadOpen && (
                <motion.div
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: 'auto', opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  className="overflow-hidden"
                >
                  <input
                    type="text"
                    value={scratchpadText}
                    onChange={(e) => setScratchpadText(e.target.value)}
                    placeholder="רשמו כאן השערות קצרות תוך כדי משחק..."
                    className="w-full mt-1 mb-1.5 px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          <div className="glass-card rounded-3xl p-4 space-y-3.5">
            {/* Dual Input Mode Toggle */}
            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-slate-200/70 dark:bg-slate-800/80">
              <button
                type="button"
                onClick={() => {
                  sfx.click(soundOn);
                  setInputType('word');
                  setErrorMsg(null);
                }}
                className={`min-h-11 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all ${
                  inputType === 'word'
                    ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                <MessageSquare className="w-4 h-4" />
                בדיקת מילה
              </button>
              <button
                type="button"
                onClick={() => {
                  sfx.click(soundOn);
                  setInputType('question');
                  setErrorMsg(null);
                }}
                className={`min-h-11 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all ${
                  inputType === 'question'
                    ? 'bg-white dark:bg-slate-900 text-sky-600 dark:text-sky-400 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                <HelpCircle className="w-4 h-4" />
                שאלת כן/לא
              </button>
            </div>

            {/* Input Form */}
            <form onSubmit={handleSubmitInput} className="flex gap-2">
              <input
                type="text"
                value={inputText}
                onChange={(e) => {
                  setInputText(e.target.value);
                  if (errorMsg) setErrorMsg(null);
                }}
                placeholder={
                  inputType === 'word'
                    ? 'הקלידו מילה בעברית (למשל: אבטיח)...'
                    : 'שאלו שאלת כן/לא (למשל: האם קשור לאורך?)'
                }
                className="flex-1 min-h-12 px-4 rounded-2xl bg-slate-100 dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
              <button
                type="submit"
                disabled={loadingAI}
                className="tap-target px-4 rounded-2xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold shadow-md disabled:opacity-50 flex items-center justify-center"
                aria-label="שלח"
              >
                {loadingAI ? <LoadingSpinner inline size="sm" /> : <Send className="w-4 h-4 rotate-180" />}
              </button>
            </form>

            {errorMsg && <p className="text-xs text-rose-500 font-semibold px-1">{errorMsg}</p>}

            {/* Paid Aids Row */}
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => {
                  sfx.click(soundOn);
                  setShowHeatModal(true);
                }}
                className="min-h-12 px-2 rounded-2xl bg-orange-500/12 hover:bg-orange-500/20 text-orange-600 dark:text-orange-400 border border-orange-500/30 text-[11px] font-bold flex flex-col items-center justify-center"
              >
                <span className="flex items-center gap-1">
                  <Thermometer className="w-3.5 h-3.5" /> מצב חום
                </span>
                <span className="text-[10px] opacity-80">{ECONOMY_COSTS.HEAT_MODE_COINS} 🪙</span>
              </button>

              <button
                type="button"
                onClick={handleBuyHint}
                disabled={hintsRevealed >= 3}
                className="min-h-12 px-2 rounded-2xl bg-amber-500/12 hover:bg-amber-500/20 text-amber-600 dark:text-amber-400 border border-amber-500/30 text-[11px] font-bold flex flex-col items-center justify-center disabled:opacity-40"
              >
                <span className="flex items-center gap-1">
                  <Lightbulb className="w-3.5 h-3.5" /> רמז ({hintsRevealed}/3)
                </span>
                <span className="text-[10px] opacity-80">{hintsRevealed < 3 ? `${nextHintCost} 🪙` : 'נחשפו'}</span>
              </button>

              <button
                type="button"
                onClick={handleEliminateTheory}
                className="min-h-12 px-2 rounded-2xl bg-fuchsia-500/12 hover:bg-fuchsia-500/20 text-fuchsia-600 dark:text-fuchsia-400 border border-fuchsia-500/30 text-[11px] font-bold flex flex-col items-center justify-center"
              >
                <span className="flex items-center gap-1">
                  <Ban className="w-3.5 h-3.5" /> שלול כיוון
                </span>
                <span className="text-[10px] opacity-80">{ECONOMY_COSTS.ELIMINATE_THEORY_GEMS} 💎</span>
              </button>
            </div>

            {/* Primary Solve CTA */}
            <button
              type="button"
              onClick={() => {
                sfx.click(soundOn);
                setIsAllInShot(false);
                setGuessFeedback(null);
                setShowGuessModal(true);
              }}
              className="w-full min-h-12 rounded-2xl bg-gradient-to-l from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white text-sm font-black shadow-md flex items-center justify-center gap-2 active:scale-[0.98] transition-all"
            >
              <Brain className="w-5 h-5" />
              פיצחתי את הכלל!
            </button>
          </div>
        </>
      )}

      {/* Revealed Hints & Eliminated Theories */}
      {(hintsRevealed > 0 || eliminatedTheories.length > 0) && (
        <div className="space-y-2">
          {level.hints.slice(0, hintsRevealed).map((hint, idx) => (
            <motion.div
              key={`h-${idx}`}
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              className="rounded-2xl p-3.5 bg-amber-500/10 border border-amber-500/30 flex items-start gap-2.5 text-xs"
            >
              <Sparkles className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
              <div>
                <span className="font-black text-amber-600 dark:text-amber-400 ml-1">רמז {idx + 1}:</span>
                <span>{hint}</span>
              </div>
            </motion.div>
          ))}
          {eliminatedTheories.map((text, idx) => (
            <motion.div
              key={`e-${idx}`}
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              className="rounded-2xl p-3.5 bg-fuchsia-500/10 border border-fuchsia-500/30 flex items-start gap-2.5 text-xs"
            >
              <Ban className="w-4 h-4 text-fuchsia-500 shrink-0 mt-0.5" />
              <div>
                <span className="font-black text-fuchsia-600 dark:text-fuchsia-400 ml-1">נשלל:</span>
                <span>{text}</span>
              </div>
            </motion.div>
          ))}
        </div>
      )}

      {/* Deduction Board */}
      {phase !== 'briefing' && (
        <div className="space-y-2">
          <h3 className="text-xs font-bold text-slate-500 dark:text-slate-400 px-1">
            לוח הסקת המסקנות ({entries.length})
          </h3>
          <DeductionBoard entries={entries} highlightedEntryId={highlightedEntryId} />
        </div>
      )}

      {/* HEAT MODE MODAL */}
      <AnimatePresence>
        {showHeatModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-4"
            onClick={() => setShowHeatModal(false)}
          >
            <motion.div
              initial={{ y: 40, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: 40, opacity: 0 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md glass-panel rounded-3xl p-6 safe-modal-bottom space-y-4 shadow-2xl"
            >
              <div className="flex items-center gap-2.5">
                <div className="w-11 h-11 rounded-2xl bg-orange-500/15 text-orange-500 flex items-center justify-center">
                  <Thermometer className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="font-black text-base">מצב חום (Heat Mode)</h3>
                  <p className="text-xs text-slate-500">
                    קבלו ציון קרבה 0 עד 100% להשערה שלכם ({ECONOMY_COSTS.HEAT_MODE_COINS} 🪙 לבדיקה)
                  </p>
                </div>
              </div>

              <form onSubmit={handleCheckHeat} className="space-y-3">
                <input
                  type="text"
                  value={heatInput}
                  onChange={(e) => setHeatInput(e.target.value)}
                  placeholder="הזינו השערה לבדיקת קרבה..."
                  className="w-full min-h-12 px-4 rounded-2xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500"
                />

                {heatResult && (
                  <div className="p-4 rounded-2xl bg-slate-100 dark:bg-slate-800/90 space-y-2.5">
                    <div className="flex items-center justify-between text-sm font-black">
                      <span>{heatResult.temperatureLabel}</span>
                      <span className="text-orange-500">{heatResult.heatScore}%</span>
                    </div>
                    <div className="w-full h-3.5 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                      <motion.div
                        initial={{ width: 0 }}
                        animate={{ width: `${heatResult.heatScore}%` }}
                        transition={{ type: 'spring', stiffness: 120, damping: 16 }}
                        className="h-full rounded-full bg-gradient-to-l from-rose-500 via-orange-500 to-sky-400"
                      />
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-300 font-semibold">
                      {heatResult.shortNudge}
                    </p>
                  </div>
                )}

                <div className="flex gap-2">
                  <button
                    type="submit"
                    disabled={checkingHeat || !heatInput.trim()}
                    className="flex-1 min-h-12 rounded-2xl bg-orange-500 hover:bg-orange-400 text-white font-black text-sm disabled:opacity-50 flex items-center justify-center"
                  >
                    {checkingHeat ? (
                      <LoadingSpinner inline size="sm" label="מודד חום..." />
                    ) : (
                      `בדוק חום (${ECONOMY_COSTS.HEAT_MODE_COINS} 🪙)`
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowHeatModal(false)}
                    className="min-h-12 px-4 rounded-2xl bg-slate-200 dark:bg-slate-800 text-xs font-bold"
                  >
                    סגור
                  </button>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* FINAL RULE HYPOTHESIS MODAL */}
      <AnimatePresence>
        {showGuessModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-4"
            onClick={() => setShowGuessModal(false)}
          >
            <motion.div
              initial={{ y: 40, opacity: 0 }}
              animate={{ y: 0, opacity: 1, x: shakeGuess ? [0, -10, 10, -8, 8, 0] : 0 }}
              exit={{ y: 40, opacity: 0 }}
              transition={{ duration: 0.25 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md glass-panel rounded-3xl p-6 safe-modal-bottom space-y-4 shadow-2xl"
            >
              <div className="flex items-center gap-2.5">
                <div className="w-11 h-11 rounded-2xl bg-emerald-500/15 text-emerald-500 flex items-center justify-center">
                  <Brain className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="font-black text-base">
                    {isAllInShot ? 'ניחוש אחרון חינם (All-In)' : 'הגשת השערה לכלל הנסתר'}
                  </h3>
                  <p className="text-xs text-slate-500">
                    {isAllInShot
                      ? activeBet > 0
                        ? `הזדמנות אחרונה! הצלחה תזכה בפרס ובבונוס ההימור, ופספוס יוריד ${activeBet * 2} 🪙.`
                        : 'הזדמנות אחרונה לפיצוח השלב!'
                      : 'ניחוש שגוי יוריד תור אחד. נסחו בבירור בעברית.'}
                  </p>
                </div>
              </div>

              <form onSubmit={handleSubmitGuess} className="space-y-3">
                <textarea
                  rows={3}
                  value={guessText}
                  onChange={(e) => setGuessText(e.target.value)}
                  placeholder="למשל: מילים שמתחילות באות א / שמות של צבעים..."
                  className="w-full p-3.5 rounded-2xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 resize-none"
                />

                {guessFeedback && (
                  <div className="p-3 rounded-2xl bg-rose-500/15 border border-rose-500/30 text-rose-600 dark:text-rose-400 text-xs font-semibold">
                    {guessFeedback}
                  </div>
                )}

                <div className="flex gap-2">
                  <button
                    type="submit"
                    disabled={judging}
                    className="flex-1 min-h-12 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-sm disabled:opacity-50 flex items-center justify-center"
                  >
                    {judging ? <LoadingSpinner inline size="sm" label="בודק השערה..." /> : 'בדוק את הכלל'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowGuessModal(false)}
                    className="min-h-12 px-4 rounded-2xl bg-slate-200 dark:bg-slate-800 text-xs font-bold"
                  >
                    ביטול
                  </button>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
      {/* Critical Action Confirmation Dialog */}
      <ConfirmDialog
        open={confirmAction !== null}
        tone={confirmAction === 'giveup' ? 'danger' : 'warning'}
        title={
          confirmAction === 'restart'
            ? 'להתחיל את השלב מחדש?'
            : confirmAction === 'skip'
            ? 'לדלג על השלב?'
            : 'לוותר ולחשוף את הכלל?'
        }
        message={
          confirmAction === 'restart'
            ? activeBet > 0
              ? `הלוח והתורות יתאפסו והימור השלב הפעיל יחויב בהפסד כפול (-${activeBet * 2} 🪙). האם אתה בטוח?`
              : 'הלוח והתורות יתאפסו בחינם. האם אתה בטוח?'
            : confirmAction === 'skip'
            ? `הדילוג יעלה ${ECONOMY_COSTS.SKIP_LEVEL_GEMS} גבישים 💎 ויעביר אותך מיד לשלב הבא. האם אתה בטוח?`
            : activeBet > 0
            ? `ויתור יסיים את השלב, יחייב הפסד כפול של -${activeBet * 2} 🪙 על ההימור, ויאפס את הרצף הנוכחי. האם אתה בטוח?`
            : 'ויתור יסיים את השלב ויאפס את הרצף הנוכחי. האם אתה בטוח?'
        }
        confirmLabel={
          confirmAction === 'restart'
            ? 'כן, התחל מחדש'
            : confirmAction === 'skip'
            ? 'כן, דלג שלב'
            : 'כן, וותר וחשוף'
        }
        onConfirm={async () => {
          const action = confirmAction;
          setConfirmAction(null);
          if (action === 'restart') await handleRestartWithoutRefund();
          else if (action === 'skip') await handleSkipLevel();
          else if (action === 'giveup') await handleGiveUp(false);
        }}
        onCancel={() => setConfirmAction(null)}
      />
    </div>
  );
};
