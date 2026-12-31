// The user's tasks: from Microsoft Planner if the settings name a plan, else from the list of Stationmaster itself. Both offer the same functions.
import { PLAN } from './ort.mjs';
import { tr } from '../public/sprache.js';

const from = PLAN ? await import('./planner.mjs') : await import('./aufgabenliste.mjs');
export const { COLUMNS, addTask, change, finishTask, planner, readAll, readNote, readTasks, reopenTask, sync } = from;
/** where the tasks lie, for texts */
export const PLACE = PLAN ? 'Planner' : tr`Aufgaben`;
