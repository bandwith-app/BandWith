// The community page (/community/): what opens next, as a preview. The words are in the page (content/community.ts);
// look3d/community.ts adds the search, the map and the two stories once the page has painted.
import { frame } from '../core/frame';
import '../look/preview.css';
import '../look/community.css';

const f = frame();
void f.motion(() => import('../look3d/community')).then((m) => m?.start(f));
