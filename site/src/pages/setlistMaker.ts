// /setlist-maker/: the tool first, at once; the pads and the motion of the page after the first paint.
import { frame } from '../core/frame';
import '../look/qa.css';
import '../look/guide.css';
import '../look/maker.css';
import '../look/setlistMaker.css';
import { initSetlistMaker } from '../ui/setlistMaker';

const f = frame();
initSetlistMaker(document.querySelector<HTMLElement>('[data-sl]'));
void f.motion(() => import('../look3d/guides')).then((m) => m?.start(f));
