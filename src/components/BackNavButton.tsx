/**
 * RobVox — Standardized Discreet Back Navigation Button
 * Designed for top-left headers across modals, sheets, secondary tabs, and full-screen pages.
 * Enforces >= 40x40px touch target on mobile/tablet and aligns with RobVox visual themes.
 */

import type { MouseEvent } from 'react';
import { ArrowLeft } from 'lucide-react';

interface BackNavButtonProps {
  onClick?: (event: MouseEvent<HTMLButtonElement | HTMLAnchorElement>) => void;
  href?: string;
  label?: string;
  ariaLabel?: string;
  hideLabelOnXs?: boolean;
  variant?: 'default' | 'dark-overlay';
  testId?: string;
  className?: string;
}

export function BackNavButton({
  onClick,
  href,
  label = 'Voltar',
  ariaLabel = 'Voltar para a página inicial',
  hideLabelOnXs = true,
  variant = 'default',
  testId = 'back-nav-btn',
  className = '',
}: BackNavButtonProps) {
  const paletteClasses =
    variant === 'dark-overlay'
      ? 'border border-white/15 bg-white/8 text-white/90 hover:text-white hover:bg-white/15 focus-visible:ring-rv-brand-accent'
      : 'border border-rv-border/80 bg-rv-surface/80 text-rv-muted hover:text-rv-text hover:bg-rv-hover focus-visible:ring-rv-accent';

  const baseClasses = `inline-flex items-center justify-center gap-1.5 min-h-[40px] min-w-[40px] ${
    hideLabelOnXs ? 'px-2.5 sm:px-3' : 'px-3'
  } rounded-xl text-xs font-semibold active:scale-95 transition-all cursor-pointer shrink-0 select-none focus-visible:outline-none focus-visible:ring-2 ${paletteClasses} ${className}`;

  const content = (
    <>
      <ArrowLeft className="w-4 h-4 shrink-0" aria-hidden="true" />
      <span className={hideLabelOnXs ? 'hidden sm:inline' : 'inline'}>{label}</span>
    </>
  );

  if (href) {
    return (
      <a
        href={href}
        onClick={onClick}
        aria-label={ariaLabel}
        title={ariaLabel}
        data-testid={testId}
        className={baseClasses}
      >
        {content}
      </a>
    );
  }

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={ariaLabel}
      title={ariaLabel}
      data-testid={testId}
      className={baseClasses}
    >
      {content}
    </button>
  );
}
