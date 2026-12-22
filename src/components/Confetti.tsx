import React, { useMemo } from 'react';
import { motion } from 'framer-motion';

const COLORS = ['#6366f1', '#10b981', '#f59e0b', '#ec4899', '#06b6d4', '#a855f7'];

export const Confetti: React.FC = () => {
  const pieces = useMemo(
    () =>
      Array.from({ length: 38 }).map((_, i) => ({
        id: i,
        left: `${Math.random() * 100}%`,
        delay: Math.random() * 0.4,
        duration: 1.8 + Math.random() * 1.4,
        color: COLORS[i % COLORS.length],
        size: 7 + Math.floor(Math.random() * 7),
        rotate: Math.random() * 360,
        xDrift: (Math.random() - 0.5) * 140,
      })),
    []
  );

  return (
    <div className="pointer-events-none fixed inset-0 z-50 overflow-hidden" aria-hidden="true">
      {pieces.map((p) => (
        <motion.div
          key={p.id}
          initial={{ y: -24, x: 0, opacity: 1, rotate: p.rotate }}
          animate={{ y: '105vh', x: p.xDrift, opacity: [1, 1, 0], rotate: p.rotate + 540 }}
          transition={{ duration: p.duration, delay: p.delay, ease: 'easeIn' }}
          style={{
            position: 'absolute',
            left: p.left,
            width: p.size,
            height: p.size * 0.65,
            backgroundColor: p.color,
            borderRadius: 2,
          }}
        />
      ))}
    </div>
  );
};
