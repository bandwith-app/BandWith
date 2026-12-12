import { oldPage } from '../core/oldPage';
import { watchStuck } from '../ui/stuck';

/** /pricing/: Free, Pro and Bandleader (content/pricing.ts), and the switch's stuck band. */
oldPage();
watchStuck(document.querySelector<HTMLElement>('.prswitch'));
