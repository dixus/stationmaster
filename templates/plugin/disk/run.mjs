// Started by the core: node runner/plugin.mjs disk-space [--probe]. Everything it needs is handed over, so there is no path to the core in here.
import { statfsSync } from 'node:fs';
import { free, scarce, words } from './rules.mjs';

export default async function ({ begin, repos }) {
  const { step, say, finish, go } = begin();
  await go('Disk space', async () => {
    const share = await step('measure', async s => { const x = free(statfsSync(repos)); s.text = words(x); return x; });
    if (scarce(share)) await step('report', async s => { await say(`Disk space is getting scarce. ${words(share)}`); s.text = 'Message sent.'; });
    // (good: worth a line in the record, empty: nothing happened. A failure is thrown)
    finish(scarce(share) ? 'good' : 'empty', words(share));
  });
}
