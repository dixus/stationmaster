// What a night agent asks Stationmaster: may I start, and is the graphics card free? Agents in other folders load this file; without it they work on alone.
import { costIssue, costs } from '../server/kosten.mjs';
export { card } from './schlange.mjs';
/** null if the agent may start, else the reason */
export function refused() { const c = costs(); return c.state === 'full' ? costIssue(c).text : null; }
