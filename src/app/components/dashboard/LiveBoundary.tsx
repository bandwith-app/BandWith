import React from 'react';
import { AlertTriangle } from '@/app/components/icons';
import { PillButton } from '@/app/components/bw/Form';
import { useSystemBack } from '@/lib/backStack';
import { reportClientError } from '@/lib/crashReports';
import { useT } from '@/lib/i18n';
import { useBeOnStage } from '@/lib/onStage';
import { isReloadingForNewBuild } from '@/lib/staleBuildReload';

/** Live opens again by itself this many times... */
export const REOPENS = 2;
/** ...in this long. */
export const REOPENS_MS = 60_000;

interface Props {
  children: React.ReactNode;
  onLeave: () => void;
  /** The band's music runs from this device: leaving Live stops it for everyone, and it is said. */
  runs: boolean;
}
interface State {
  failed: boolean;
  card: boolean;
  /** Each opening is a new one: nothing of the broken screen is kept. */
  opening: number;
}

/**
 * Live's own screen fails to draw, mid-song: it opens again by itself, on the same song and in the same place (N2).
 * What the band hears of this device (the song, the lead, the playhead, the stage manager's audio) lives above, in
 * useStageLive and useStageRegia, and goes on meanwhile: nobody else notices. A screen that keeps failing stops
 * trying, and asks.
 */
export class LiveBoundary extends React.Component<Props, State> {
  state: State = { failed: false, card: false, opening: 0 };
  private reopened: number[] = [];

  static getDerivedStateFromError(): Partial<State> {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    console.error('[BandWith] Live failed to draw', error);
    void reportClientError('render', error);
    const now = Date.now();
    this.reopened = this.reopened.filter((at) => now - at < REOPENS_MS);
    if (this.reopened.length >= REOPENS) {
      this.setState({ card: true });
      return;
    }
    this.reopened.push(now);
    this.open();
  }

  private open = () => this.setState((s) => ({ failed: false, card: false, opening: s.opening + 1 }));

  private reopen = () => {
    this.reopened = [];
    this.open();
  };

  render() {
    if (!this.state.failed) return <React.Fragment key={this.state.opening}>{this.props.children}</React.Fragment>;
    if (isReloadingForNewBuild()) return null;
    if (this.state.card) return <LiveStopped onReopen={this.reopen} onLeave={this.props.onLeave} runs={this.props.runs} />;
    return <div className="bw-pane-detail fixed inset-0 z-[120] bg-black" />;
  }
}

const LiveStopped: React.FC<{ onReopen: () => void; onLeave: () => void; runs: boolean }> = ({ onReopen, onLeave, runs }) => {
  const t = useT();
  // Still on stage: calls and notices stay quiet, and Back is Live's, not the gig's beneath.
  useBeOnStage();
  useSystemBack(true, () => {
    if (!runs) onLeave();
    return true;
  });
  return (
    <div
      role="alertdialog"
      aria-labelledby="live-stopped"
      aria-describedby="live-stopped-why"
      data-live-stopped=""
      className="dark bw-stage bw-pane-detail bw-fold-message fixed inset-0 z-[120] flex flex-col overflow-y-auto bg-black text-white select-none"
      style={{ paddingTop: 'var(--safe-top)', paddingBottom: 'var(--safe-bottom)' }}
    >
      <div className="my-auto mx-auto w-full max-w-[400px] px-6 py-8 flex flex-col items-center gap-8 text-center">
        <div className="flex flex-col items-center gap-3">
          <AlertTriangle className="w-8 h-8 text-white/70" aria-hidden />
          <h2 id="live-stopped" className="bw-h2">{t('Live stopped on this screen')}</h2>
          <p id="live-stopped-why" className="bw-body-lg text-white/70">
            {runs ? t('The band goes on. If you leave, the music stops for everyone.') : t('The band goes on. Reopen it to be back on the song.')}
          </p>
        </div>
        <div className="w-full flex flex-col gap-3">
          <PillButton autoFocus onClick={onReopen}>{t('Reopen Live')}</PillButton>
          <PillButton variant="outline" className="border-white/40 text-white" onClick={onLeave}>{runs ? t('Stop and leave') : t('Leave')}</PillButton>
        </div>
      </div>
    </div>
  );
};
