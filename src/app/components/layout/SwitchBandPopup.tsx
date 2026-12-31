import React from 'react';
import { createPortal } from 'react-dom';
import { useRailLayout } from '@/lib/deviceRegions';
import { Link, Plus } from '@/app/components/icons';
import { Band, bandInitials } from '@/app/data/bands';
import { BwSheet } from '@/app/components/bw/Screen';
import { BandRow } from '@/app/components/layout/BandRow';
import { useT } from '@/lib/i18n';
import { parseInviteCode } from '@/lib/services/invitations';
import { openInviteToken } from '@/lib/inviteOpen';
import { useLeavesWithList } from '@/app/nav/useLeavesWithList';

interface SwitchBandPopupProps {
  isOpen: boolean;
  onClose: () => void;
  bands: Band[];
  selectedBand: Band;
  onSelectBand: (band: Band) => void;
  onAddNewBand: () => void;
  /** Asked to join one: only the code's field, nothing to choose first. */
  join?: boolean;
}

/** Figma: Home / Switch band. */
export const SwitchBandPopup: React.FC<SwitchBandPopupProps> = ({
  isOpen,
  onClose,
  bands,
  selectedBand,
  onSelectBand,
  onAddNewBand,
  join = false,
}) => {
  // iPhone Duo open (Figma "Open · Home / Admin | Home / Switch band"): the
  // sheet opens on the trailing page next to the home. Creating a band moves
  // it to the leading page so the list stays in view while the new band is
  // set up on the right ("Open · Home / Switch band | Band / Create band").
  const { twoPane, wide, rail } = useRailLayout();
  // A tablet or a computer shows one card for the whole window: there is no leading page to move it to.
  const docks = twoPane && !(wide && !rail);
  const t = useT();
  const [docked, setDocked] = React.useState(false);
  React.useEffect(() => {
    if (!isOpen || !docks) setDocked(false);
  }, [isOpen, docks]);
  // A-13: an invite code from another band, pasted here (it opens like the link).
  const [codeAsked, setJoining] = React.useState(false);
  const joining = join || codeAsked;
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

  // On the Duo as a book the list on the left stays in reach: a page picked there takes this away.
  useLeavesWithList(isOpen, onClose);

  // Rendered at the top level: the home scroller it is declared in keeps
  // fixed layers on the leading page in iOS WebKit. Above whatever is open on
  // the trailing page, which it covers like the Figma frame: Band opens beside
  // Edit profile (z 100), or Prices & quotes (z 130). The new band's page
  // (z 140) is above it, docked or not: a Duo folded half way keeps the form in front.
  const sheet = (
    <BwSheet tone="light" open={isOpen} onClose={onClose} zIndex={135} overline={join ? undefined : t('Select band')} title={join ? t('Join a band') : t('Your bands')} leading={docked}>
      <div className="flex flex-col gap-3 pb-2">
        {join ? <p className="bw-body-md text-muted-foreground">{t('With the code or the link they sent you')}</p> : (
        <ul className="flex flex-col gap-3 max-h-[50vh] overflow-y-auto">
          {bands.map((band) => {
            const isActive = selectedBand.id === band.id;
            const isAdmin = band.role === 'ADMIN';
            const initials = band.initials || bandInitials(band.name);

            return (
              <li key={band.id}>
                <BandRow
                  name={band.name}
                  logoUrl={band.logoUrl}
                  initials={initials}
                  isAdmin={isAdmin}
                  members={band.members}
                  active={isActive}
                  onClick={() => {
                    onSelectBand(band);
                    onClose();
                  }}
                />
              </li>
            );
          })}
        </ul>
        )}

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
              className="w-full h-[52px] px-5 rounded-full bg-card text-foreground placeholder:text-muted-foreground bw-body-md outline-none focus-visible:ring-2 focus-visible:ring-foreground/60"
            />
            {codeError && (
              <p role="alert" className="bw-body-sm text-muted-foreground px-2">
                {codeError}
              </p>
            )}
            <button
              type="submit"
              disabled={!code.trim()}
              className="w-full h-[52px] rounded-full bg-foreground text-background bw-button-md active:scale-[0.98] transition-transform disabled:opacity-50"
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
              if (docks) setDocked(true);
              else onClose();
            }}
            className="w-full h-[52px] px-3 rounded-full border-[1.5px] border-dashed border-foreground/60 flex items-center justify-center gap-2 text-foreground bw-button-md active:scale-[0.98] transition-transform"
          >
            <Plus className="w-[18px] h-[18px]" />
            {t('New band')}
          </button>
            <button
              type="button"
              onClick={() => setJoining(true)}
              className="w-full h-[52px] px-3 rounded-full border-[1.5px] border-foreground flex items-center justify-center gap-2 text-foreground bw-button-md active:scale-[0.98] transition-transform"
            >
              <Link className="w-[18px] h-[18px]" />
              {t('Join a band')}
            </button>
          </div>
        )}
      </div>
    </BwSheet>
  );
  return typeof document === 'undefined' ? sheet : createPortal(sheet, document.body);
};
