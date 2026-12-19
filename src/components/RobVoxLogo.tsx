import { useId, useRef, type KeyboardEvent, type MouseEvent, type TouchEvent } from 'react';
import { useAboutModal } from '../contexts/AboutModalContext';

interface RobVoxLogoProps {
  className?: string;
  size?: number;
  /**
   * - "badge" (default): Official RobVox dark (#0E1117) rounded app-icon tile with the
   *   #0F766E -> #38BDF8 gradient bookmark-R and vertical soundwave bars.
   * - "mark": Transparent background displaying only the #0F766E -> #38BDF8 vector emblem.
   */
  variant?: 'badge' | 'mark';
  animateWaves?: boolean;
  /**
   * Makes the logo directly interactive (mouse click, single touch tap without delay,
   * and keyboard Enter/Space) to open the "Sobre o RobVox" modal (or a custom handler).
   */
  interactive?: boolean;
  onActivate?: () => void;
  ariaLabel?: string;
  testId?: string;
}

/**
 * Official RobVox vector SVG emblem:
 * Split bookmark-ribbon "R" paired with 5 rounded vertical soundwave bars
 * in the signature teal (#0F766E) to cyan (#38BDF8) gradient over dark #0E1117.
 */
export function RobVoxLogo({
  className = '',
  size = 32,
  variant = 'badge',
  animateWaves = false,
  interactive = false,
  onActivate,
  ariaLabel = 'Sobre o RobVox',
  testId,
}: RobVoxLogoProps) {
  const uid = useId().replace(/:/g, '');
  const { openAboutModal } = useAboutModal();
  const lastTouchActivationRef = useRef<number>(0);

  const brandGradId = `rv-brand-grad-${uid}`;
  const bgGradId = `rv-bg-grad-${uid}`;
  const borderGradId = `rv-border-grad-${uid}`;

  const viewBox = variant === 'badge' ? '0 0 512 512' : '88 116 336 282';

  const triggerAbout = () => {
    if (onActivate) {
      onActivate();
    } else {
      openAboutModal();
    }
  };

  const handleTouchEnd = (e: TouchEvent<HTMLSpanElement>) => {
    if (!interactive) return;
    e.stopPropagation();
    lastTouchActivationRef.current = Date.now();
    triggerAbout();
  };

  const handleClick = (e: MouseEvent<HTMLSpanElement>) => {
    if (!interactive) return;
    e.stopPropagation();
    // Avoid synthetic click double-fire right after touchEnd on touchscreens
    if (Date.now() - lastTouchActivationRef.current < 450) {
      return;
    }
    triggerAbout();
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLSpanElement>) => {
    if (!interactive) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      e.stopPropagation();
      triggerAbout();
    }
  };

  const svgElement = (
    <svg
      width={size}
      height={size}
      viewBox={viewBox}
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={interactive ? 'block' : className}
    >
      <defs>
        <radialGradient
          id={bgGradId}
          cx="50%"
          cy="28%"
          r="76%"
          gradientUnits="objectBoundingBox"
        >
          <stop offset="0%" stopColor="#161C27" />
          <stop offset="100%" stopColor="#0E1117" />
        </radialGradient>

        <linearGradient
          id={brandGradId}
          x1="100"
          y1="392"
          x2="412"
          y2="132"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#0F766E" />
          <stop offset="44%" stopColor="#0E9AA7" />
          <stop offset="78%" stopColor="#22D3EE" />
          <stop offset="100%" stopColor="#38BDF8" />
        </linearGradient>

        <linearGradient
          id={borderGradId}
          x1="0"
          y1="512"
          x2="512"
          y2="0"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#0F766E" stopOpacity="0.45" />
          <stop offset="100%" stopColor="#38BDF8" stopOpacity="0.45" />
        </linearGradient>
      </defs>

      {variant === 'badge' && (
        <>
          <rect width="512" height="512" rx="116" fill={`url(#${bgGradId})`} />
          <rect
            x="6"
            y="6"
            width="500"
            height="500"
            rx="110"
            stroke={`url(#${borderGradId})`}
            strokeWidth="8"
          />
        </>
      )}

      {/* Left Bookmark Ribbon Stem of the "R" */}
      <path
        d="M100 128H156V386L128 361L100 386V128Z"
        fill={`url(#${brandGradId})`}
      />

      {/* Split "R" Bowl & Diagonal Leg */}
      <path
        d="M170 128H206A82 82 0 0 1 245.2 282L312 386H256L197 294H170V245H204A35 35 0 0 0 204 175H170V128Z"
        fill={`url(#${brandGradId})`}
      />

      {/* 5 Vertical Rounded Soundwave Bars */}
      <rect
        x="300"
        y="229"
        width="15"
        height="54"
        rx="7.5"
        fill={`url(#${brandGradId})`}
        className={animateWaves ? 'rv-logo-wave-bar rv-logo-wave-1' : undefined}
      />
      <rect
        x="324"
        y="183"
        width="15"
        height="146"
        rx="7.5"
        fill={`url(#${brandGradId})`}
        className={animateWaves ? 'rv-logo-wave-bar rv-logo-wave-2' : undefined}
      />
      <rect
        x="348"
        y="207"
        width="15"
        height="98"
        rx="7.5"
        fill={`url(#${brandGradId})`}
        className={animateWaves ? 'rv-logo-wave-bar rv-logo-wave-3' : undefined}
      />
      <rect
        x="372"
        y="154"
        width="15"
        height="204"
        rx="7.5"
        fill={`url(#${brandGradId})`}
        className={animateWaves ? 'rv-logo-wave-bar rv-logo-wave-4' : undefined}
      />
      <rect
        x="396"
        y="218"
        width="15"
        height="76"
        rx="7.5"
        fill={`url(#${brandGradId})`}
        className={animateWaves ? 'rv-logo-wave-bar rv-logo-wave-5' : undefined}
      />
    </svg>
  );

  if (!interactive) {
    return svgElement;
  }

  return (
    <span
      role="button"
      tabIndex={0}
      aria-label={ariaLabel}
      title={ariaLabel}
      data-testid={testId}
      onClick={handleClick}
      onTouchEnd={handleTouchEnd}
      onKeyDown={handleKeyDown}
      className={`inline-flex items-center justify-center cursor-pointer touch-manipulation select-none hover:scale-105 active:scale-95 transition-transform focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rv-accent ${className}`}
    >
      {svgElement}
    </span>
  );
}
