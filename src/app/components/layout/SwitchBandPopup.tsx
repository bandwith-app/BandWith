import React from 'react';
import { createPortal } from 'react-dom';
import { useRailLayout } from '@/lib/deviceRegions';
import { motion } from 'motion/react';
import { Link, Plus } from '@/app/components/icons';
import { cn } from '@/app/components/ui/utils';
import { Band, bandInitials } from '@/app/data/bands';
import { BwSheet, Tag } from '@/app/components/bw/Screen';
import { BandAvatar } from '@/app/components/bw/BandAvatar';
import { useT } from '@/lib/i18n';
import { parseInviteCode } from '@/lib/services/invitations';
import { openInviteToken } from '@/lib/inviteOpen';

interface SwitchBandPopupProps {
  isOpen: boolean;
  onClose: () => void;
  bands: Band[];
  selectedBand: Band;
  onSelectBand: (band: Band) => void;
  onAddNewBand: () => void;
}

/** Figma: Home / Switch band (dark sheet, lime row for the active band). */
export const SwitchBandPopup: React.FC<SwitchBandPopupProps> = ({
  isOpen,
  onClose,
  bands,
  selectedBand,
  onSelectBand,
  onAddNewBand,
}) => {
  // iPhone Duo open (Figma "Open · Home / Admin | Home / Switch band"): the
  // sheet opens on the trailing page next to the home. Creating a band moves
  // it to the leading page so the list stays in view while the new band is
  // set up on the right ("Open · Home / Switch band | Band / Create band").
  const { twoPane } = useRailLayout();
  const t = useT();
  const [docked, setDocked] = React.useState(false);
  React.useEffect(() => {
    if (!isOpen || !twoPane) setDocked(false);
  }, [isOpen, twoPane]);
  // A-13: an invite code from another band, pasted here (it opens like the link).
  const [joining, setJoining] = React.useState(false);
  const [code, setCode] = React.useState('');
  const [codeError, setCodeError] = React.useState<string | null>(null);
  React.useEffect(() => {
    if (!isOpen) {
      setJoining(false);
      setCode('');
      setCodeError(null);
    }
  }, [isOpen]);
  const joinWithCode = () => {
    const token = parseInviteCode(code);
    if (!token) {
      setCodeError(t('That doesn’t look like an invite code. Paste the full code or the invite link.'));
      return;
    }
    openInviteToken(token);
    onClose();
  };

  // Rendered at the top level: the home scroller it is declared in keeps
  // fixed layers on the leading page in iOS WebKit. Above a detail on the
  // trailing page (z 90), which it covers like the Figma frame.
  const sheet = (
    <BwSheet open={isOpen} onClose={onClose} zIndex={95} overline={t('Select band')} title={t('Your bands')} leading={docked}>
      <div className="flex flex-col gap-3 pb-2">
        <ul className="flex flex-col gap-3 max-h-[50vh] overflow-y-auto">
          {bands.map((band) => {
            const isActive = selectedBand.id === band.id;
            const isAdmin = band.role === 'ADMIN';
            const initials = band.initials || bandInitials(band.name);

            return (
              <li key={band.id}>
                <motion.button
                  type="button"
                  aria-pressed={isActive}
                  onClick={() => {
                    onSelectBand(band);
                    onClose();
                  }}
                  whileTap={{ scale: 0.98 }}
                  className={cn(
                    'w-full text-left p-4 rounded-[16px] flex items-center gap-3',
                    isActive ? 'bg-sheet-foreground text-sheet' : 'bg-sheet-foreground/[0.08] text-sheet-foreground',
                  )}
                >
                  <BandAvatar logoUrl={band.logoUrl} initials={initials} className="w-11 h-11 bw-h3" />
                  <span className="flex-1 min-w-0 flex flex-col gap-1">
                    {/* E-10: the role in words; no dot that means something else in the hub. */}
                    <span className="bw-label-xs">{isAdmin ? t('Admin') : t('Member')}</span>
                    <span className="bw-h3 truncate">{band.name}</span>
                    <span className={cn('bw-body-sm', !isActive && 'text-sheet-foreground/70')}>
                      {band.members === 1 ? t('{count} member', { count: band.members }) : t('{count} members', { count: band.members })}
                    </span>
                  </span>
                  {isActive && (
                    <Tag variant="subtle" className="bg-sheet text-sheet-foreground">
                      {t('Active')}
                    </Tag>
                  )}
                </motion.button>
              </li>
            );
          })}
        </ul>

        {joining ? (
          <form
            className="flex flex-col gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              joinWithCode();
            }}
          >
            <input
              type="text"
              autoFocus
              value={code}
              onChange={(e) => {
                setCode(e.target.value);
                setCodeError(null);
              }}
              aria-label={t('Paste invite code or link')}
              placeholder={t('Paste invite code or link')}
              autoCapitalize="off"
              autoCorrect="off"
              spellCheck={false}
              className="w-full h-[52px] px-5 rounded-full bg-sheet-foreground/[0.08] text-sheet-foreground placeholder:text-sheet-foreground/60 bw-body-md outline-none focus-visible:ring-2 focus-visible:ring-sheet-foreground/60"
            />
            {codeError && (
              <p role="alert" className="bw-body-sm text-sheet-foreground/80 px-2">
                {codeError}
              </p>
            )}
            <button
              type="submit"
              disabled={!code.trim()}
              className="w-full h-[52px] rounded-full bg-sheet-foreground text-sheet bw-button-md active:scale-[0.98] transition-transform disabled:opacity-50"
            >
              {t('Join')}
            </button>
          </form>
        ) : (
          <div className="grid grid-cols-2 gap-3">
        <button
            type="button"
            onClick={() => {
              onAddNewBand();
              if (twoPane) setDocked(true);
              else onClose();
            }}
            className="w-full h-[52px] px-3 rounded-full border-[1.5px] border-dashed border-sheet-foreground/70 flex items-center justify-center gap-2 text-sheet-foreground bw-button-md active:scale-[0.98] transition-transform"
          >
            <Plus className="w-[18px] h-[18px]" />
            {t('New band')}
          </button>
            <button
              type="button"
              onClick={() => setJoining(true)}
              className="w-full h-[52px] px-3 rounded-full border-[1.5px] border-sheet-foreground/70 flex items-center justify-center gap-2 text-sheet-foreground bw-button-md active:scale-[0.98] transition-transform"
            >
              <Link className="w-[18px] h-[18px]" />
              {t('Join with a code')}
            </button>
          </div>
        )}
      </div>
    </BwSheet>
  );
  return typeof document === 'undefined' ? sheet : createPortal(sheet, document.body);
};
