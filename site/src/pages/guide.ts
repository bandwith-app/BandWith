// The pages that answer a search (/band-management-app/, /compare/, /guides/): content/guides/.
// Everything is in the page; this adds the two calculators at once, and the pads and the motion after the first paint.
import { frame } from '../core/frame';
import '../look/qa.css';
import '../look/guide.css';
import { initCalculators } from '../ui/guideCalc';
import { initKeyCalc } from '../ui/keyCalc';

const f = frame();
initCalculators();
initKeyCalc();
void f.motion(() => import('../look3d/guides')).then((m) => m?.start(f));
