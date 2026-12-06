// core/boot first: its base CSS must come before the page's own styles.
import { boot, finish } from '../core/boot';
import '../styles/answers.css';
import '../styles/pricing.css';

/** /pricing/: Free, Pro and Bandleader (content/pricing.ts). Static: only the shared boot. */
const ctx = boot();
finish(ctx);
