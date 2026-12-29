import { STAGES } from '../stages/index.js';
import { clearing } from './update.testing.js';

clearing(...STAGES.slice(0, -1).map(s => s.id));
