import { runFeaturePage } from './feature';
import { initStagePlotRiderDemo } from '../ui/demos/stage-plot-rider';

runFeaturePage((reduce) => initStagePlotRiderDemo(document.querySelector('[data-sp-demo]'), reduce));
