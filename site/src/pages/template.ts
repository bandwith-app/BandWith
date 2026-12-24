// /templates/tech-rider/, /band-contract/, /band-invoice/: the form first, at once; the pads and the motion of the page after the first paint.
import { frame } from '../core/frame';
import '../look/qa.css';
import '../look/guide.css';
import '../look/maker.css';
import '../look/paper.css';
import { initPaper } from '../ui/paper';

const f = frame();
initPaper(document.querySelector<HTMLElement>('[data-paper]'));
void f.motion(() => import('../look3d/guides')).then((m) => m?.start(f));
