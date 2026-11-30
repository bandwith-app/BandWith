import { runChannelPage } from './channel';
import '../styles/demos/rehearsals-polls.css';
import { initRehearsalsPollsDemo } from '../ui/demos/rehearsals-polls';
import { refreshPollDays } from '../ui/pollDays';

// The hero was drawn with the days of the week the site was built: show next week's.
refreshPollDays();
runChannelPage(({ reduce }) => initRehearsalsPollsDemo(document.querySelector('[data-rp-demo]'), reduce));
