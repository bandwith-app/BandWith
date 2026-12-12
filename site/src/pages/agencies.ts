// Agencies (/agencies/): the agency mode as a design preview. The words are in the page (content/agencies.ts);
// look3d/agencies.ts adds the board, the deal, the money and the live night once the page has painted.
import { frame } from '../core/frame';
import '../look/preview.css';
import '../look/agencies.css';

const f = frame();
void f.motion(() => import('../look3d/agencies')).then((m) => m?.start(f));
