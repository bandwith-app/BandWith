import { runFeaturePage } from './feature';
import { initRoles } from '../ui/roles';

runFeaturePage((reduce) => initRoles(document.querySelector('[data-roles]'), reduce));
