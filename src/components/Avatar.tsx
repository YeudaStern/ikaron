import React from 'react';
import { PRESET_AVATARS } from '../types/game';

interface AvatarProps {
  avatar: string;
  name?: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}

const SIZE_MAP = {
  sm: 'w-9 h-9 text-lg',
  md: 'w-12 h-12 text-2xl',
  lg: 'w-16 h-16 text-3xl',
  xl: 'w-24 h-24 text-5xl',
};

export const Avatar: React.FC<AvatarProps> = ({ avatar, name = '', size = 'md', className = '' }) => {
  const isImage = avatar.startsWith('data:image') || avatar.startsWith('http');
  const preset = PRESET_AVATARS.find((p) => p.id === avatar) ?? PRESET_AVATARS[0];

  if (isImage) {
    return (
      <img
        src={avatar}
        alt={name || 'תמונת פרופיל'}
        className={`${SIZE_MAP[size]} rounded-2xl object-cover ring-2 ring-orange-500/40 shadow-md ${className}`}
      />
    );
  }

  return (
    <div
      className={`${SIZE_MAP[size]} rounded-2xl bg-gradient-to-br ${preset.bg} flex items-center justify-center shadow-md ring-2 ring-white/20 select-none ${className}`}
      aria-label={preset.label}
    >
      <span role="img" aria-hidden="true">
        {preset.emoji}
      </span>
    </div>
  );
};
