import { runFeaturePage } from './feature';
import { initPeopleDemo } from '../ui/demos/people';

runFeaturePage((reduce) => initPeopleDemo(document.querySelector('[data-people-demo]'), reduce));
