// "The app" (/app/): the eleven tools in four acts (look3d/app-page.ts).
import { frame } from '../core/frame';
import '../look/app.css';
import '../look/live.css';

const f = frame();
void f.motion(() => import('../look3d/app-page')).then((m) => m?.start(f));
