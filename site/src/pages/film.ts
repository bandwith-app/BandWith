// The film's own page: the player works at once; the headlines move after the first paint.
import { frame } from '../core/frame';
import '../look/guide.css';
import '../look/film.css';
import { initFilm } from '../ui/film';

const f = frame();
initFilm();
void f.motion(() => import('../look3d/kit')).then((k) => { k?.menu(f); k?.splitHeads(); });
