/**
 * A computer with no graphics acceleration draws WebGL on its processor (SwiftShader, llvmpipe): the pads at
 * full size kept seven processor cores busy and left the page itself waiting. Such a machine gets the same
 * scene at a sixth of the pixels, with no smoothing, a few times a second (look3d/stage.ts): about one core.
 * A browser driven by a program (a test, a crawler measuring the page) gets the same: nobody is watching,
 * and those machines have no graphics card either, whatever name their renderer gives.
 */
export const isSoftRenderer = (name: string) => /swiftshader|llvmpipe|softpipe|software|basic render/i.test(name);

let known: boolean | null = null;
export function softGL(): boolean {
  if (known != null) return known;
  try {
    const gl = document.createElement('canvas').getContext('webgl');
    const info = gl?.getExtension('WEBGL_debug_renderer_info');
    known = navigator.webdriver === true || (!!gl && !!info && isSoftRenderer(String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL))));
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
  } catch { known = false; }
  return known;
}
