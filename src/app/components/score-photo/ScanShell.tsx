import React from 'react';
import { createPortal } from 'react-dom';
import { BackButton } from '@/app/components/bw';
import { cn } from '@/app/components/ui/utils';
import { useSystemBack } from '@/lib/backStack';
import { useFocusTrap } from '@/lib/focusTrap';
import './score-photo.css';

/** The page around every step: header, the photo when there is one, the content, the main button. */
export const ScanShell: React.FC<{
  title: React.ReactNode;
  overline?: React.ReactNode;
  /** Buttons at the end of the header. */
  actions?: React.ReactNode;
  onBack: () => void;
  backLabel?: string;
  picture?: React.ReactNode;
  footer?: React.ReactNode;
  look?: 'crop' | 'edit';
  /** Which step it is, for the tests. */
  step: string;
  children?: React.ReactNode;
}> = ({ title, overline, actions, onBack, backLabel, picture, footer, look, step, children }) => {
  const ref = React.useRef<HTMLDivElement | null>(null);
  const titleId = React.useId();
  useSystemBack(true, () => {
    onBack();
    return true;
  });
  useFocusTrap(ref, true);
  return createPortal(
    <div
      ref={ref}
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      tabIndex={-1}
      data-scan-step={step}
      className={cn('bw-scan bw-fold-form bw-safe-x fixed inset-0 z-[120] flex flex-col bg-background text-foreground outline-none', picture && 'bw-scan--picture', look && `bw-scan--${look}`)}
    >
      <div className={cn('bw-scan-top', picture && 'bw-scan-top--picture')}>
        <header className="bw-scan-head bw-status-clear shrink-0 px-4 pb-3 flex items-center gap-3" style={{ paddingTop: 'calc(var(--safe-top) + 12px)' }}>
          <BackButton onClick={onBack} label={backLabel} />
          <div className="flex-1 min-w-0 flex flex-col gap-1">
            {overline && (
              <p className="bw-label-sm text-muted-foreground" aria-live="polite">
                {overline}
              </p>
            )}
            <h2 id={titleId} className="bw-h2 truncate">
              {title}
            </h2>
          </div>
          {actions}
        </header>
        {picture && <div className="bw-scan-aside">{picture}</div>}
      </div>
      <div className="bw-scan-bottom">
        <div className="bw-scan-main">
          <div className="bw-scan-column h-full">{children}</div>
        </div>
        {footer && (
          <div className="bw-scan-foot">
            <div className="bw-scan-column">{footer}</div>
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
};
