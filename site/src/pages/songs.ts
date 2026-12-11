import { runFeaturePage } from './feature';
import { initSongsDemo } from '../ui/demos/songs';

runFeaturePage((reduce) => initSongsDemo(document.querySelector('[data-songs-demo]'), reduce));
