/**
 * Pages whose body is not redrawn yet (/pricing/, /faq/, /get/, 404): the new
 * frame around them (core/frame.ts), their own styles inside <main class="old">
 * (tools/oldCss.ts), and the few things their old boot did for them.
 */
import { frame, type Frame } from './frame';
import 'virtual:bw-old.css';
import '../look/old-page.css';
import { initCrops } from '../ui/crop';

export function oldPage(): Frame & { scrollTo: (el: HTMLElement) => void } {
  const f = frame();
  initCrops();
  const nav = document.querySelector<HTMLElement>('.nav');
  const scrollTo = (el: HTMLElement) => {
    const y = el.getBoundingClientRect().top + scrollY - (nav?.offsetHeight ?? 72) - 24;
    window.scrollTo({ top: y, behavior: f.still ? 'auto' : 'smooth' });
  };
  return { ...f, scrollTo };
}
