// core/boot first: its base CSS must come before the page's own styles.
import { boot, finish } from '../core/boot';
import { watchStuck } from '../ui/stuck';
import '../styles/answers.css';
import '../styles/pricing.css';

/** /pricing/: Free, Pro and Bandleader (content/pricing.ts). The shared boot, and the switch's stuck band. */
const ctx = boot();
watchStuck(document.querySelector<HTMLElement>('.prswitch'));
finish(ctx);
