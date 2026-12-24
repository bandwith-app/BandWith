// /bring-your-band/: everything is in the page; this adds the button that copies the address, then the pads and the motion.
import { frame } from '../core/frame';
import '../look/qa.css';
import '../look/guide.css';
import { initCopyAddress } from '../ui/copyAddress';

const f = frame();
initCopyAddress();
void f.motion(() => import('../look3d/guides')).then((m) => m?.start(f));
