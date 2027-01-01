import { STAGES } from '../stages/index.js';
import { waiting } from './update.testing.js';

waiting(...STAGES.slice(0, -1).map(s => s.id));
