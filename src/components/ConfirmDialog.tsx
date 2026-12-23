import React from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { AlertTriangle } from 'lucide-react';
import { LoadingSpinner } from './LoadingSpinner';

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: 'danger' | 'warning' | 'primary';
  loading?: boolean;
  onConfirm: () => void | Promise<void>;
  onCancel: () => void;
}

export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
  open,
  title,
  message,
  confirmLabel = 'כן, אני בטוח',
  cancelLabel = 'ביטול',
  tone = 'danger',
  loading = false,
  onConfirm,
  onCancel,
}) => {
  const toneStyles = {
    danger: {
      iconBg: 'bg-rose-500/15 text-rose-500',
      btn: 'bg-rose-600 hover:bg-rose-500 text-white',
    },
    warning: {
      iconBg: 'bg-amber-500/15 text-amber-500',
      btn: 'bg-amber-500 hover:bg-amber-400 text-stone-950',
    },
    primary: {
      iconBg: 'bg-violet-500/15 text-violet-500',
      btn: 'bg-violet-600 hover:bg-violet-500 text-white',
    },
  }[tone];

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={() => !loading && onCancel()}
          className="fixed inset-0 z-[70] bg-black/65 backdrop-blur-sm overflow-y-auto flex items-center justify-center p-4"
        >
          <motion.div
            initial={{ y: 36, opacity: 0, scale: 0.96 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            exit={{ y: 24, opacity: 0, scale: 0.96 }}
            transition={{ type: 'spring', stiffness: 280, damping: 24 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm glass-panel rounded-3xl p-6 safe-modal-bottom space-y-4 shadow-2xl text-center"
          >
            <div className={`w-12 h-12 rounded-2xl ${toneStyles.iconBg} flex items-center justify-center mx-auto`}>
              <AlertTriangle className="w-6 h-6" />
            </div>

            <div className="space-y-1.5">
              <h3 className="text-lg font-black">{title}</h3>
              <p className="text-xs text-stone-600 dark:text-stone-300 leading-relaxed">{message}</p>
            </div>

            <div className="flex gap-2 pt-1">
              <button
                type="button"
                disabled={loading}
                onClick={onConfirm}
                className={`flex-1 min-h-12 rounded-2xl font-black text-sm transition-all flex items-center justify-center gap-2 disabled:opacity-60 ${toneStyles.btn}`}
              >
                {loading ? <LoadingSpinner inline size="sm" label="מבצע..." /> : confirmLabel}
              </button>
              <button
                type="button"
                disabled={loading}
                onClick={onCancel}
                className="min-h-12 px-5 rounded-2xl bg-stone-200 dark:bg-stone-800 hover:bg-stone-300 dark:hover:bg-stone-700 text-xs font-bold disabled:opacity-50"
              >
                {cancelLabel}
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
