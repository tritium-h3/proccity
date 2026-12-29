import { STAGES } from '../stages/index.js';
import { arriving } from './update.testing.js';

arriving(...STAGES.slice(1).map(s => s.id));
