// Read companion metadata as text. Never import a pack's code or change an install.
import { readFile, readdir } from 'node:fs/promises';
import { homedir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PACKS } from '../standalone/setup-vskills/scripts/install-packs.mjs';
import { discoverSkills } from '../src/discovery.js';
import { buildIndex, scorePrompt } from './run-evals.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const core = new Set(['setup-vskills', 'ship', 'ship-record', 'land', 'snapshot', 'resume-work']);

async function addPack(dir, skills, skip) {
  const entries = await readdir(dir, { withFileTypes: true });
  if (entries.some((e) => e.isFile() && e.name === 'SKILL.md')) {
    const file = path.join(dir, 'SKILL.md');
    const header =
      (await readFile(file, 'utf8')).replaceAll('\r', '').match(/^---\n([\s\S]*?)\n---/u)?.[1] ?? '';
    // Only the name and scalar description are needed. Other YAML is opaque.
    const name = header.match(/^name: *["']?([\w-]+)["']? *$/m)?.[1];
    const raw = header.match(/^description: *(.+(?:\n[ \t]+.*)*)/m)?.[1];
    const description = raw
      ?.replace(/^[>|][-+]?\s*/, '')
      .replace(/\s+/g, ' ')
      .replace(/^["']|["']$/g, '');
    if (!name || !description) throw Error('Unsupported companion metadata: ' + file);
    if (!skills.has(name)) skills.set(name, { name, description });
    return 1;
  }
  let count = 0;
  for (const entry of entries) {
    if (entry.isDirectory() && !entry.name.startsWith('.') && !skip.includes(entry.name)) {
      count += await addPack(path.join(dir, entry.name), skills, skip);
    }
  }
  return count;
}

const { skills, warnings } = await discoverSkills(root);
if (warnings.length) throw Error(warnings.join('\n'));
const dir = process.argv[2] || path.join(homedir(), '.agents/packs');
const { cases } = JSON.parse(await readFile(path.join(root, 'evals/routing/cases.json')));
const { counts, allowed, reverse } = JSON.parse(
  await readFile(path.join(root, 'evals/routing/companions.json')),
);
for (const pack of PACKS.filter((p) => Object.hasOwn(counts, p.id))) {
  const n = await addPack(path.join(dir, pack.id, pack.skills), skills, pack.skip || []);
  if (n !== counts[pack.id])
    throw Error(pack.id + ' catalogue changed (' + n + '). Review coverage before updating counts.');
}
const index = buildIndex(skills);
const remaining = new Set(allowed);
let misses = 0,
  coreMisses = 0;
for (const c of [...cases, ...reverse]) {
  const [[top]] = scorePrompt(c.prompt, skills, index);
  if (!skills.has(c.expect)) throw Error('Unknown routing target ' + c.expect);
  if ((top === c.expect) !== (c.kind === 'negative')) continue;
  misses++;
  if (core.has(c.expect)) coreMisses++;
  const known = allowed.find(
    ([prompt, expected, actual]) => prompt === c.prompt && expected === c.expect && top === actual,
  );
  console.log(known ? 'known' : 'NEW', JSON.stringify([c.prompt, c.expect, top]));
  if (!known) process.exitCode = 1;
  else remaining.delete(known);
}
for (const row of remaining) {
  console.error('Remove stale exception', JSON.stringify(row));
  process.exitCode = 1;
}
const total = cases.length + reverse.length;
console.log(
  'Combined lexical routing: ' +
    (total - misses) +
    '/' +
    total +
    ' passed, ' +
    coreMisses +
    ' core miss(es), ' +
    skills.size +
    ' skills',
);
