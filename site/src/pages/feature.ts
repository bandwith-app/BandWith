/**
 * Shared script of the feature pages (/features/<slug>/): the frame, the demo
 * (it works before and without the motion), then the motion (look3d/features.ts).
 * The demos keep their own styles inside .old (tools/oldCss.ts).
 */
import { frame } from '../core/frame';
import 'virtual:bw-old.css';
import '../look/qa.css';
import '../look/features.css';

export function runFeaturePage(initDemo?: (reduce: boolean) => void) {
  const f = frame();
  try { initDemo?.(f.still); } catch (e) { console.error('demo', e); }
  void f.motion(() => import('../look3d/features')).then((m) => m?.start(f));
}
