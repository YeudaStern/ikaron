import React from 'react';
import { motion } from 'framer-motion';
import { Sparkles } from 'lucide-react';

interface LoadingSpinnerProps {
  label?: string;
  size?: 'sm' | 'md' | 'lg';
  inline?: boolean;
}

export const LoadingSpinner: React.FC<LoadingSpinnerProps> = ({
  label,
  size = 'md',
  inline = false,
}) => {
  const ringSizes = {
    sm: 'w-4 h-4 border-2',
    md: 'w-7 h-7 border-[3px]',
    lg: 'w-12 h-12 border-4',
  };

  if (inline) {
    return (
      <span className="inline-flex items-center gap-2">
        <span
          className={`${ringSizes[size]} rounded-full border-current/25 border-t-current animate-spin inline-block`}
        />
        {label && <span>{label}</span>}
      </span>
    );
  }

  return (
    <div className="flex flex-col items-center justify-center gap-3 py-4">
      <div className="relative flex items-center justify-center">
        <motion.div
          animate={{ rotate: 360 }}
          transition={{ repeat: Infinity, duration: 1.1, ease: 'linear' }}
          className={`${ringSizes[size]} rounded-full border-indigo-500/20 border-t-indigo-500 border-r-violet-500`}
        />
        {size === 'lg' && (
          <motion.div
            animate={{ scale: [0.9, 1.12, 0.9], opacity: [0.7, 1, 0.7] }}
            transition={{ repeat: Infinity, duration: 1.6, ease: 'easeInOut' }}
            className="absolute"
          >
            <Sparkles className="w-5 h-5 text-indigo-400" />
          </motion.div>
        )}
      </div>
      {label && (
        <motion.p
          initial={{ opacity: 0.6 }}
          animate={{ opacity: [0.6, 1, 0.6] }}
          transition={{ repeat: Infinity, duration: 1.5 }}
          className="text-xs font-bold text-slate-500 dark:text-slate-400"
        >
          {label}
        </motion.p>
      )}
    </div>
  );
};
