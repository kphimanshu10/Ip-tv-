import React, { useState } from 'react';

interface ChannelLogoProps {
  src?: string;
  name: string;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

export const ChannelLogo: React.FC<ChannelLogoProps> = ({
  src,
  name,
  size = 'md',
  className = '',
}) => {
  const [failed, setFailed] = useState(false);

  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? '')
    .join('') || 'TV';

  const dims =
    size === 'sm'
      ? 'w-9 h-9 text-xs'
      : size === 'lg'
        ? 'w-14 h-14 text-base'
        : 'w-11 h-11 text-sm';

  if (!src || failed) {
    return (
      <div
        className={`${dims} shrink-0 rounded-md bg-gradient-to-br from-[#0F2347] to-[#081226] border border-cyan-400/20 flex items-center justify-center font-display font-bold tracking-tight text-cyan-300 select-none ${className}`}
        aria-label={name}
      >
        {initials}
      </div>
    );
  }

  return (
    <div
      className={`${dims} shrink-0 rounded-md bg-[#091326] border border-slate-700/60 flex items-center justify-center overflow-hidden p-1 ${className}`}
    >
      <img
        src={src}
        alt={`${name} logo`}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className="w-full h-full object-contain"
        loading="lazy"
      />
    </div>
  );
};
