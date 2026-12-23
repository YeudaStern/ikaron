import React, { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Brain, Flame, Sparkles, Trophy, X } from 'lucide-react';

interface OnboardingModalProps {
  open: boolean;
  onClose: () => void;
}

const STEPS = [
  {
    icon: Sparkles,
    gradient: 'from-orange-500 to-rose-600',
    title: 'ברוכים הבאים לעיקרון!',
    subtitle: 'בכל שלב מסתתר כלל לוגי בעברית. המטרה שלכם היא לגלות אותו.',
    bullets: [
      'בדקו מילים בעברית או שאלו שאלות כן/לא כדי לקבל רמזים.',
      'ככל שהשלב מאתגר יותר, תקבלו יותר ניסיונות לפצח את הכלל.',
    ],
  },
  {
    icon: Flame,
    gradient: 'from-emerald-500 to-teal-600',
    title: 'קראו את צבעי הקרבה על הלוח',
    subtitle: 'הכרטיסיות מסתדרות אוטומטית מהקרוב ביותר לרחוק ביותר:',
    bullets: [
      'ירוק: המילה עומדת בכלל הנסתר!',
      'כתום / צהוב: לא מתאימה בדיוק, אבל קרובה ובכיוון הנכון.',
      'אדום: רחוקה מהכלל. שווה לנסות כיוון אחר.',
    ],
  },
  {
    icon: Trophy,
    gradient: 'from-amber-500 to-orange-600',
    title: 'פיצוח, הימורים ותגמולים',
    subtitle: 'חושבים שגיליתם? לחצו "פיצחתי את הכלל!" ונסחו במילים שלכם.',
    bullets: [
      'אפשר לבחור הימור לפני שלב: מרוויחים בונוס בניצחון, מפסידים כפול בכישלון.',
      'צרו חידות משלכם, שתפו בווטסאפ ושחקו באתגר היומי ובאתגר המהירות!',
    ],
  },
];

export const OnboardingModal: React.FC<OnboardingModalProps> = ({ open, onClose }) => {
  const [stepIdx, setStepIdx] = useState(0);
  const step = STEPS[stepIdx];
  const Icon = step.icon;
  const isLast = stepIdx === STEPS.length - 1;

  const handleClose = () => {
    setStepIdx(0);
    onClose();
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={handleClose}
        >
          <motion.div
            initial={{ scale: 0.92, opacity: 0, y: 16 }}
            animate={{ scale: 1, opacity: 1, y: 0 }}
            exit={{ scale: 0.92, opacity: 0, y: 16 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md glass-panel rounded-3xl p-6 space-y-5 shadow-2xl relative"
          >
            <button
              type="button"
              onClick={handleClose}
              aria-label="סגור מדריך"
              className="absolute top-4 left-4 w-9 h-9 rounded-xl bg-stone-200/70 dark:bg-stone-800 flex items-center justify-center text-stone-500 hover:text-stone-800 dark:hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="text-center space-y-2 pt-1">
              <div
                className={`w-14 h-14 rounded-3xl bg-gradient-to-br ${step.gradient} text-white flex items-center justify-center mx-auto shadow-lg`}
              >
                <Icon className="w-7 h-7" />
              </div>
              <div className="text-[11px] font-bold text-orange-500">
                מדריך מהיר · שלב {stepIdx + 1} מתוך {STEPS.length}
              </div>
              <h2 className="text-xl font-black">{step.title}</h2>
              <p className="text-xs text-stone-500 dark:text-stone-400">{step.subtitle}</p>
            </div>

            <div className="space-y-2 text-right">
              {step.bullets.map((b, i) => (
                <div
                  key={i}
                  className="p-3 rounded-2xl bg-stone-100/80 dark:bg-stone-800/70 text-xs font-semibold flex items-start gap-2"
                >
                  <Brain className="w-4 h-4 text-orange-500 shrink-0 mt-0.5" />
                  <span>{b}</span>
                </div>
              ))}
            </div>

            <div className="flex items-center justify-center gap-1.5">
              {STEPS.map((_, i) => (
                <span
                  key={i}
                  className={`h-1.5 rounded-full transition-all ${
                    i === stepIdx ? 'w-6 bg-orange-500' : 'w-1.5 bg-stone-300 dark:bg-stone-700'
                  }`}
                />
              ))}
            </div>

            <div className="flex gap-2">
              {stepIdx > 0 && (
                <button
                  type="button"
                  onClick={() => setStepIdx((s) => Math.max(0, s - 1))}
                  className="min-h-12 px-4 rounded-2xl bg-stone-200 dark:bg-stone-800 text-xs font-bold"
                >
                  הקודם
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  if (isLast) handleClose();
                  else setStepIdx((s) => s + 1);
                }}
                className={`flex-1 min-h-12 rounded-2xl bg-gradient-to-l ${step.gradient} text-white font-black text-sm shadow-lg`}
              >
                {isLast ? 'בואו נשחק!' : 'הבא'}
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
