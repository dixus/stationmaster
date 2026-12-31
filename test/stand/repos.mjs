// Repositories for the tests, as a plugin would describe them.
const kinds = () => [{ key: 'bau', image: 'node:22', install: 'npm ci', check: 'npm test' }];
export default [
  { name: 'produkt', base: 'main', about: 'Das Produkt', app: 'Pd', tags: ['Produkt'], guarded: /^api\/src\/lib\/auth\w*\.ts$/i, kinds },
  { name: 'Dienst Zwei', base: 'master', about: 'Der Dienst', app: t => (t.tags.includes('Shop') ? 'Shop' : 'Shared'), tags: [], standard: true, changelog: true, guarded: /\.sql$/, kinds: files => files.map(f => ({ key: f })) },
];
