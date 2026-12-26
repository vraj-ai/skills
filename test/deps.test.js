import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolveClosure } from '../src/deps.js';

test('only complete roots contribute dependencies, including shared branches in either order', () => {
  const skills = new Map([
    ['broken', { dependencies: ['private', 'shared', 'ghost'] }],
    ['valid', { dependencies: ['shared'] }],
    ['private', { dependencies: [] }],
    ['shared', { dependencies: ['leaf'] }],
    ['leaf', { dependencies: [] }],
  ]);
  for (const roots of [['broken', 'valid'], ['valid', 'broken']]) {
    assert.deepEqual(resolveClosure(skills, roots), {
      order: ['leaf', 'shared', 'valid'], errors: [{ missing: 'ghost' }],
    });
  }
});

test('cycles exclude their whole branch and report the loop once', () => {
  const skills = new Map([
    ['root', { dependencies: ['leaf', 'a'] }],
    ['leaf', { dependencies: [] }],
    ['a', { dependencies: ['b'] }],
    ['b', { dependencies: ['a'] }],
  ]);
  assert.deepEqual(resolveClosure(skills, ['root', 'b']), {
    order: [], errors: [{ cycle: ['a', 'b', 'a'] }],
  });
});
