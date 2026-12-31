// What the page shows of the agents. Runs inside Stationmaster: only read here, be quick, and change nothing.
import { join } from 'node:path';

export default ({ runs }) => ({
  disk: p => { const episodes = runs.recorded(join(p.paths.home, 'laeufe')); return { episodes, stats: [{ label: 'Latest', value: episodes.at(-1)?.text ?? 'not measured yet' }] }; },
});
