// /stage-plot-maker/: the tool first, at once; the pads and the motion of the page after the first paint.
import { frame } from '../core/frame';
import '../look/qa.css';
import '../look/guide.css';
import '../look/maker.css';
import '../look/plotMaker.css';
import { initPlotMaker } from '../ui/plotMaker';

const f = frame();
initPlotMaker(document.querySelector<HTMLElement>('[data-pm]'));
void f.motion(() => import('../look3d/guides')).then((m) => m?.start(f));
