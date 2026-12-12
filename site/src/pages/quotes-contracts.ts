import { runFeaturePage } from './feature';
import { initQuotesDemo } from '../ui/demos/quotes-contracts';

runFeaturePage((reduce) => initQuotesDemo(document.querySelector('[data-qd-demo]'), reduce));
