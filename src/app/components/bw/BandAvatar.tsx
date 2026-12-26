import React from 'react';
import { cn } from '@/app/components/ui/utils';

export interface BandAvatarProps {
  /** The band's logo; without one, or when it fails to load, the initials show. */
  logoUrl?: string | null;
  initials: string;
  /** Size, type and border of the circle (`w-11 h-11 bw-h3`). */
  className?: string;
  /** The initials' own size in px: with the phone's large text they stop growing before they fill the circle. */
  heldSize?: number;
  /** Colors of the circle when it shows the initials. */
  fallbackClassName?: string;
  /** Empty by default: the band's name is written next to its avatar. */
  alt?: string;
}

/**
 * A band's round mark wherever bands are listed (switcher, identity hub,
 * band pickers): its logo, or its initials when it has none or the image
 * cannot be loaded (deleted file, offline).
 */
export const BandAvatar: React.FC<BandAvatarProps> = ({
  logoUrl,
  initials,
  className,
  heldSize,
  fallbackClassName = 'bg-white text-black',
  alt = '',
}) => {
  const [failedUrl, setFailedUrl] = React.useState<string | null>(null);
  const showLogo = !!logoUrl && failedUrl !== logoUrl;
  return (
    <span
      {...(heldSize && !showLogo ? { 'data-held-size': true, style: { '--held-size': `${heldSize}px` } as React.CSSProperties } : {})}
      className={cn(
        'rounded-full shrink-0 overflow-hidden flex items-center justify-center',
        // A logo with a transparent background stays readable on any surface.
        showLogo ? 'bg-white' : fallbackClassName,
        className,
      )}
    >
      {showLogo ? (
        <img
          src={logoUrl!}
          alt={alt}
          draggable={false}
          onError={() => setFailedUrl(logoUrl!)}
          className="w-full h-full object-cover"
        />
      ) : (
        initials
      )}
    </span>
  );
};
