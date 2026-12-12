import { runFeaturePage } from './feature';
import { initStageDemo } from '../ui/stageDemo';

runFeaturePage((reduce) => initStageDemo(document.querySelector('[data-stage-demo]'), reduce));
