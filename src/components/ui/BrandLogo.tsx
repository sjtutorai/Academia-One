import React, { useState } from 'react';

export const SJ_LOGO_URL = 'https://i.ibb.co/vtktYXX/Gradient-SJ-Logo-with-Curved-Swooshes.png';
export const SJ_LOGO_FALLBACK_URL = '/logo.png';

interface BrandLogoProps {
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  showWordmark?: boolean;
  subtitle?: string;
  tone?: 'light' | 'dark';
  className?: string;
}

const SIZE_CLASSES: Record<
  NonNullable<BrandLogoProps['size']>,
  { box: string; title: string; subtitle: string; fallbackText: string }
> = {
  xs: { box: 'h-7 w-7', title: 'text-sm', subtitle: 'text-[10px]', fallbackText: 'text-[10px]' },
  sm: { box: 'h-8 w-8', title: 'text-base', subtitle: 'text-[10px]', fallbackText: 'text-xs' },
  md: { box: 'h-9 w-9', title: 'text-lg', subtitle: 'text-[11px]', fallbackText: 'text-xs' },
  lg: { box: 'h-11 w-11', title: 'text-xl', subtitle: 'text-xs', fallbackText: 'text-sm' },
  xl: { box: 'h-14 w-14', title: 'text-2xl', subtitle: 'text-xs', fallbackText: 'text-base' },
};

export const BrandLogo: React.FC<BrandLogoProps> = ({
  size = 'md',
  showWordmark = true,
  subtitle,
  tone = 'light',
  className = '',
}) => {
  const [imgStage, setImgStage] = useState<'primary' | 'fallback' | 'text'>('primary');
  const s = SIZE_CLASSES[size];
  const isDark = tone === 'dark';
  const imgSrc = imgStage === 'primary' ? SJ_LOGO_URL : SJ_LOGO_FALLBACK_URL;

  return (
    <span className={`inline-flex items-center gap-2.5 select-none ${className}`}>
      <span className={`inline-flex shrink-0 items-center justify-center ${s.box}`}>
        {imgStage !== 'text' ? (
          <img
            src={imgSrc}
            alt="SJ Academia One"
            referrerPolicy="no-referrer"
            onError={() => setImgStage((prev) => (prev === 'primary' ? 'fallback' : 'text'))}
            className={`h-full w-full object-contain ${
              isDark
                ? 'drop-shadow-[0_2px_8px_rgba(0,212,255,0.22)]'
                : 'drop-shadow-[0_1px_3px_rgba(11,17,40,0.14)]'
            }`}
            draggable={false}
          />
        ) : (
          <span
            className={`h-full w-full rounded-lg bg-gradient-to-br from-cyan-500 via-blue-600 to-purple-600 text-white font-display font-extrabold flex items-center justify-center tracking-tight ${s.fallbackText}`}
          >
            SJ
          </span>
        )}
      </span>
      {showWordmark && (
        <span className="flex flex-col leading-tight min-w-0">
          <span
            className={`font-display font-bold tracking-tight truncate ${s.title} ${
              isDark ? 'text-white' : 'text-[#0B1128] dark:text-white'
            }`}
          >
            SJ Academia One
          </span>
          {subtitle && (
            <span
              className={`font-medium truncate ${s.subtitle} ${
                isDark ? 'text-slate-300' : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              {subtitle}
            </span>
          )}
        </span>
      )}
    </span>
  );
};
