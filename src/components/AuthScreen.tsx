import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  KeyRound,
  Lock,
  Mail,
  Sparkles,
  User,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { LoadingSpinner } from './LoadingSpinner';

type AuthMode = 'login' | 'signup' | 'reset';

export const AuthScreen: React.FC = () => {
  const { login, signUp, loginWithGoogle, resetPassword, loginAsDemo, isLocalMode } = useAuth();
  const [mode, setMode] = useState<AuthMode>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);

    if (mode === 'signup') {
      if (password.length < 6) {
        setError('הסיסמה חייבת להכיל לפחות 6 תווים.');
        return;
      }
      if (password !== confirmPassword) {
        setError('הסיסמאות אינן תואמות: יש להזין את אותה סיסמה פעמיים.');
        return;
      }
    }

    setSubmitting(true);
    try {
      if (mode === 'login') {
        await login(email, password);
      } else if (mode === 'signup') {
        await signUp(email, password, displayName);
      } else {
        await resetPassword(email);
        setInfo(
          isLocalMode
            ? 'במצב המקומי החשבון זוהה. ניתן להתחבר או ליצור חשבון חדש.'
            : 'קישור לאיפוס סיסמה נשלח לכתובת האימייל שלך.'
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'אירעה שגיאה. נסו שוב.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setError(null);
    setInfo(null);
    setGoogleLoading(true);
    try {
      await loginWithGoogle();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'שגיאה בהתחברות עם Google.');
    } finally {
      setGoogleLoading(false);
    }
  };

  return (
    <div className="min-h-dvh flex flex-col items-center justify-center p-4 safe-top safe-bottom bg-gradient-to-b from-stone-100 via-orange-50/40 to-stone-100 dark:from-stone-950 dark:via-orange-950/30 dark:to-stone-950">
      <motion.div initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} className="w-full max-w-md">
        {/* Brand Header */}
        <div className="text-center mb-6">
          <div className="inline-flex items-center justify-center w-16 h-16 rounded-3xl bg-gradient-to-br from-orange-500 via-amber-500 to-cyan-500 shadow-xl shadow-orange-500/30 mb-3">
            <Sparkles className="w-8 h-8 text-white" />
          </div>
          <h1 className="text-4xl font-black tracking-tight bg-gradient-to-l from-orange-500 via-amber-500 to-cyan-500 bg-clip-text text-transparent">
            עיקרון
          </h1>
          <p className="text-stone-600 dark:text-stone-400 mt-1 text-sm">
            משחק חשיבה אינדוקטיבי · גלו את הכלל הנסתר בעברית
          </p>
        </div>

        {/* Glass Card */}
        <div className="glass-card rounded-3xl p-6 space-y-5">
          {/* Google Sign-In Button */}
          {mode !== 'reset' && (
            <>
              <button
                type="button"
                disabled={googleLoading || submitting}
                onClick={handleGoogleSignIn}
                className="w-full min-h-12 py-3 px-4 rounded-2xl bg-white dark:bg-stone-800 hover:bg-stone-50 dark:hover:bg-stone-700 border border-stone-200 dark:border-stone-700 text-stone-800 dark:text-stone-100 font-bold text-sm shadow-sm active:scale-[0.98] transition-all flex items-center justify-center gap-2.5 disabled:opacity-60"
              >
                {googleLoading ? (
                  <LoadingSpinner inline size="sm" label="מתחבר עם Google..." />
                ) : (
                  <>
                    <svg className="w-5 h-5" viewBox="0 0 24 24" aria-hidden="true">
                      <path
                        fill="#4285F4"
                        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                      />
                      <path
                        fill="#34A853"
                        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                      />
                      <path
                        fill="#EA4335"
                        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                      />
                    </svg>
                    <span>המשך עם Google</span>
                  </>
                )}
              </button>

              <div className="flex items-center gap-3 text-[11px] text-stone-400">
                <div className="flex-1 h-px bg-stone-200 dark:bg-stone-800" />
                <span>או באמצעות אימייל וסיסמה</span>
                <div className="flex-1 h-px bg-stone-200 dark:bg-stone-800" />
              </div>

              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-stone-200/70 dark:bg-stone-800/80">
                <button
                  type="button"
                  onClick={() => {
                    setMode('login');
                    setError(null);
                    setInfo(null);
                  }}
                  className={`min-h-11 text-sm font-bold rounded-xl transition-all ${
                    mode === 'login'
                      ? 'bg-white dark:bg-stone-900 text-orange-600 dark:text-orange-400 shadow-sm'
                      : 'text-stone-600 dark:text-stone-400'
                  }`}
                >
                  התחברות
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('signup');
                    setError(null);
                    setInfo(null);
                  }}
                  className={`min-h-11 text-sm font-bold rounded-xl transition-all ${
                    mode === 'signup'
                      ? 'bg-white dark:bg-stone-900 text-orange-600 dark:text-orange-400 shadow-sm'
                      : 'text-stone-600 dark:text-stone-400'
                  }`}
                >
                  הרשמה
                </button>
              </div>
            </>
          )}

          {mode === 'reset' && (
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold flex items-center gap-2">
                <KeyRound className="w-5 h-5 text-orange-500" />
                איפוס סיסמה
              </h2>
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError(null);
                  setInfo(null);
                }}
                className="text-xs font-semibold text-orange-500 hover:underline"
              >
                חזרה להתחברות
              </button>
            </div>
          )}

          <AnimatePresence mode="wait">
            {error && (
              <motion.div
                key="error"
                initial={{ opacity: 0, y: -6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                className="p-3 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-rose-600 dark:text-rose-400 text-xs font-medium flex items-center gap-2"
              >
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{error}</span>
              </motion.div>
            )}
            {info && (
              <motion.div
                key="info"
                initial={{ opacity: 0, y: -6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                className="p-3 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-600 dark:text-emerald-400 text-xs font-medium flex items-center gap-2"
              >
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{info}</span>
              </motion.div>
            )}
          </AnimatePresence>

          <form onSubmit={handleSubmit} className="space-y-3.5">
            {mode === 'signup' && (
              <div>
                <label className="block text-xs font-semibold text-stone-600 dark:text-stone-400 mb-1.5">
                  שם תצוגה
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-stone-400 absolute right-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    required
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="למשל: דניאל"
                    className="w-full min-h-12 pr-10 pl-4 rounded-2xl bg-stone-100 dark:bg-stone-800/80 border border-stone-200 dark:border-stone-700 focus:outline-none focus:ring-2 focus:ring-orange-500 text-sm"
                  />
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-stone-600 dark:text-stone-400 mb-1.5">
                אימייל
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-stone-400 absolute right-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="email"
                  required
                  dir="ltr"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@example.com"
                  className="w-full min-h-12 pr-10 pl-4 rounded-2xl bg-stone-100 dark:bg-stone-800/80 border border-stone-200 dark:border-stone-700 focus:outline-none focus:ring-2 focus:ring-orange-500 text-sm text-left"
                />
              </div>
            </div>

            {mode !== 'reset' && (
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-semibold text-stone-600 dark:text-stone-400">
                    סיסמה
                  </label>
                  {mode === 'login' && (
                    <button
                      type="button"
                      onClick={() => {
                        setMode('reset');
                        setError(null);
                        setInfo(null);
                      }}
                      className="text-xs text-orange-500 hover:underline font-medium"
                    >
                      שכחתי סיסמה
                    </button>
                  )}
                </div>
                <div className="relative">
                  <Lock className="w-4 h-4 text-stone-400 absolute right-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="password"
                    required
                    minLength={6}
                    dir="ltr"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="לפחות 6 תווים"
                    className="w-full min-h-12 pr-10 pl-4 rounded-2xl bg-stone-100 dark:bg-stone-800/80 border border-stone-200 dark:border-stone-700 focus:outline-none focus:ring-2 focus:ring-orange-500 text-sm text-left"
                  />
                </div>
              </div>
            )}

            {/* Double Password Confirmation on Initial Sign Up */}
            {mode === 'signup' && (
              <div>
                <label className="block text-xs font-semibold text-stone-600 dark:text-stone-400 mb-1.5">
                  אימות סיסמה (הזינו שוב)
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-stone-400 absolute right-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="password"
                    required
                    minLength={6}
                    dir="ltr"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="הקלידו שוב את הסיסמה"
                    className={`w-full min-h-12 pr-10 pl-4 rounded-2xl bg-stone-100 dark:bg-stone-800/80 border text-sm text-left focus:outline-none focus:ring-2 ${
                      confirmPassword && confirmPassword !== password
                        ? 'border-rose-500 focus:ring-rose-500'
                        : 'border-stone-200 dark:border-stone-700 focus:ring-orange-500'
                    }`}
                  />
                </div>
                {confirmPassword && confirmPassword !== password && (
                  <p className="text-[11px] text-rose-500 font-semibold mt-1">הסיסמאות אינן תואמות</p>
                )}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting || googleLoading}
              className="w-full min-h-12 py-3.5 rounded-2xl bg-gradient-to-l from-orange-600 to-amber-600 hover:from-orange-500 hover:to-amber-500 text-white font-bold text-sm shadow-lg shadow-orange-600/25 active:scale-[0.98] transition-all flex items-center justify-center gap-2 disabled:opacity-60"
            >
              {submitting ? (
                <LoadingSpinner inline size="sm" label="מתחבר..." />
              ) : (
                <>
                  <span>
                    {mode === 'login'
                      ? 'כניסה למשחק'
                      : mode === 'signup'
                      ? 'יצירת חשבון (+500 מטבעות מתנה)'
                      : 'שלח קישור לאיפוס'}
                  </span>
                  <ArrowLeft className="w-4 h-4" />
                </>
              )}
            </button>
          </form>

          {/* Instant Demo Entry */}
          <div className="pt-4 border-t border-stone-200 dark:border-stone-800">
            <button
              type="button"
              onClick={() => loginAsDemo()}
              className="w-full min-h-12 rounded-2xl bg-stone-200/70 dark:bg-stone-800/80 hover:bg-stone-200 dark:hover:bg-stone-800 text-stone-700 dark:text-stone-200 font-semibold text-xs transition-all flex items-center justify-center gap-2"
            >
              <Sparkles className="w-4 h-4 text-amber-500" />
              כניסה מהירה כשחקן אורח / דמו
            </button>
          </div>
        </div>
      </motion.div>
    </div>
  );
};
