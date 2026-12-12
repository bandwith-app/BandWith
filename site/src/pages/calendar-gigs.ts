import { runFeaturePage } from './feature';
import { initCalendarGigsDemo } from '../ui/demos/calendar-gigs';

runFeaturePage((reduce) => initCalendarGigsDemo(document.querySelector('[data-cg-demo]'), reduce));
