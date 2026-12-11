import { runFeaturePage } from './feature';
import { initDevicesDemo } from '../ui/demos/devices';

runFeaturePage((reduce) => initDevicesDemo(document.querySelector('[data-devices-demo]'), reduce));
