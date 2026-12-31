// Tests never see the settings of this computer.
import { join } from 'node:path';
process.env.ZENTRALE_EINSTELLUNGEN = join(import.meta.dirname, 'einstellungen.json');
process.env.ZENTRALE_REPOLISTE = join(import.meta.dirname, 'repos.mjs');
