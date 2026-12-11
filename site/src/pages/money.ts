import { runFeaturePage } from './feature';
import { initMoneyDemo } from '../ui/demos/money';

runFeaturePage((reduce) => initMoneyDemo(document.querySelector('[data-money-demo]'), reduce));
