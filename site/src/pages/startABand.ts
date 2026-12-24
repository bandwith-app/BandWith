// /guides/how-to-start-a-band/: everything is in the page; this adds the checklist's PDF, then the pads and the motion.
import { frame } from '../core/frame';
import '../look/qa.css';
import '../look/guide.css';
import { initChecklist } from '../ui/checklist';

const f = frame();
initChecklist();
void f.motion(() => import('../look3d/guides')).then((m) => m?.start(f));
