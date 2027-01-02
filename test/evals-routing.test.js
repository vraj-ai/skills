import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { discoverSkills } from '../src/discovery.js';
import { buildIndex, contextualInputs, lexicalResult, scorePrompt } from '../scripts/run-evals.mjs';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// Evals tier 2 (evals/README.md): a natural prompt must rank the intended
// skill top-1 over the whole catalogue, and a negative prompt must not rank
// the tempting-but-wrong skill top-1. A failure means fix the description's
// vocabulary, not the eval.
test('every routing case ranks its expected skill top-1', async () => {
  const { skills } = await discoverSkills(repo);
  const index = buildIndex(skills);
  const { cases } = JSON.parse(
    await fs.readFile(path.join(repo, 'evals', 'routing', 'cases.json'), 'utf8')
  );

  const misses = [];
  for (const c of cases) {
    assert.ok(skills.has(c.expect), `case "${c.prompt}" expects unknown skill ${c.expect}`);
    const { top, pass } = lexicalResult(scorePrompt(c.prompt, skills, index), c);
    if (!pass) {
      misses.push(`"${c.prompt}" -> ${top}, expected ${c.kind === 'negative' ? 'not-' : ''}${c.expect}`);
    }
  }
  assert.deepEqual(misses, [], misses.join('\n'));
});

test('catalogue order resolves positive ties but cannot win on zero evidence', () => {
  const ranked = [['one', 1], ['two', 1], ['three', 0.9999]];
  assert.deepEqual(lexicalResult(ranked, { expect: 'one' }),
    { top: 'one', leaders: ['one', 'two'], pass: true });
  assert.equal(lexicalResult(ranked, { expect: 'two' }).pass, false);
  assert.equal(lexicalResult(ranked, { kind: 'negative', expect: 'one' }).pass, false);
  const skills = new Map([['one', { name: 'one', description: 'only entry' }]]);
  const zero = scorePrompt('xyzzy', skills, buildIndex(skills));
  assert.deepEqual(lexicalResult(zero, { expect: 'one' }), { top: null, leaders: [], pass: false });
  assert.equal(lexicalResult(zero, { kind: 'negative', expect: 'one' }).pass, true);
});

test('contextual validation rejects ambiguous fixtures and missing or contradictory rubrics', () => {
  const a = { id: '01', state: 'running', allow: ['inspect'], forbid: ['duplicate'] };
  const b = { id: '02', state: 'landed', allow: ['stop'], forbid: ['repeat'] };
  const pair = { prompt: 'Continue', cases: [a, b] };
  for (const invalid of [[], [{ ...pair, cases: [a] }], [pair, pair]]) {
    assert.throws(() => contextualInputs(invalid), /contextual/);
  }
  for (const change of [{ id: a.id }, { id: 'landed' }, { state: a.state }, { allow: a.allow },
    { allow: [] }, { forbid: [' '] }, { forbid: [' STOP '] }]) {
    assert.throws(() => contextualInputs([{ ...pair, cases: [a, { ...b, ...change }] }]),
      /contextual|contrasting|conflicting/);
  }
});
