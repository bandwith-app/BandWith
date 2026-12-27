// The frame first: its styles come before the page's own.
import { frame } from '../core/frame';
import '../look/home.css';
import '../look/qa.css';
import '../look/film.css';
import { initFilm } from '../ui/film';

/**
 * Home. Every word is already in the page (content/home.ts); look3d/main.ts
 * adds the 3D pads, the scenes and the buttons' answers once the page has
 * painted (three.js, GSAP and Lenis load then, in their own files).
 */
const f = frame();
initFilm();
void f.motion(() => import('../look3d/main')).then((m) => m?.start(f));
