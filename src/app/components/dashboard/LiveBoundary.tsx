import React from 'react';
import { ErrorState } from '@/app/components/ui/ErrorState';
import { useSystemBack } from '@/lib/backStack';
import { lockGate } from '@/lib/liveLock';
import { reportClientError } from '@/lib/crashReports';
import { useT } from '@/lib/i18n';
import { useBeOnStage } from '@/lib/onStage';
import { useLiveOwnsScreen } from '@/lib/stageChrome';
import { isReloadingForNewBuild } from '@/lib/staleBuildReload';
import { useAtRehearsal } from '@/lib/atRehearsal';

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

  /** Locked: leaving waits for the device's own unlock, here too. */
  private leave = () => {
    if (!lockGate(this.props.onLeave)) this.props.onLeave();
  };

  private reopen = () => {
    this.reopened = [];
    this.open();
  };

  render() {
    if (!this.state.failed) return <React.Fragment key={this.state.opening}>{this.props.children}</React.Fragment>;
    if (isReloadingForNewBuild()) return null;
    if (this.state.card) return <LiveStopped onReopen={this.reopen} onLeave={this.leave} runs={this.props.runs} />;
    return <LiveOpening />;
  }
}

/** The moment between a broken screen and the next one: dark, and as wide as Live (never the calendar's light beside it). */
const LiveOpening: React.FC = () => {
  useLiveOwnsScreen(true);
  return <div data-bw-live-root="" data-bw-lock-ok="" className="bw-stage bw-stage-full bw-pane-detail fixed inset-0 z-[120] bg-black" />;
};

const LiveStopped: React.FC<{ onReopen: () => void; onLeave: () => void; runs: boolean }> = ({ onReopen, onLeave, runs }) => {
  const t = useT();
  const atRehearsal = useAtRehearsal();
  // Still on stage: calls and notices stay quiet, and Back is Live's, not the gig's beneath.
  useBeOnStage();
  useLiveOwnsScreen(true);
  useSystemBack(true, () => {
    if (!runs) onLeave();
    return true;
  });
  // A pedal or a keyboard is on this page, not on what was under it.
  const page = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => page.current?.focus(), []);
  const title = atRehearsal ? t('Rehearsal stopped on this screen') : t('Live stopped on this screen');
  return (
    <div
      ref={page}
      tabIndex={-1}
      role="alertdialog"
      aria-modal="true"
      aria-label={title}
      data-live-stopped=""
      data-bw-live-root=""
      data-bw-lock-ok=""
      className="dark bw-stage bw-stage-full bw-pane-detail bw-fold-message fixed inset-0 z-[120] flex flex-col overflow-y-auto bg-black text-white select-none outline-none"
      style={{ paddingTop: 'var(--safe-top)', paddingBottom: 'var(--safe-bottom)' }}
    >
      <ErrorState
        anySignal
        title={title}
        body={runs ? t('The band goes on. If you leave, the music stops for everyone.') : t('The band goes on. Reopen it to be back on the song.')}
        retryLabel={atRehearsal ? t('Reopen rehearsal') : t('Reopen Live')}
        onRetry={onReopen}
        backLabel={runs ? t('Stop and leave') : t('Leave')}
        onBack={onLeave}
        className="my-auto"
      />
    </div>
  );
};
