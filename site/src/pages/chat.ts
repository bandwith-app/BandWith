import { runFeaturePage } from './feature';
import { initChatDemo } from '../ui/demos/chat';

runFeaturePage((reduce) => initChatDemo(document.querySelector('[data-cd-demo]'), reduce));
