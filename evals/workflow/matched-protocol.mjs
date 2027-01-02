import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';

const hash = (...files) => {
  const digest = createHash('sha256');
  for (const file of files) digest.update(readFileSync(new URL(file, import.meta.url))).update('\0');
  return digest.digest('hex');
};

// A replay requires the original scorer as well as the original task.
export const protocol = {
  version: 2,
  receipt: 1,
  fixture: hash('prepare.sh'),
  verifier: hash('matched-verify.cjs'),
  brief: hash('brief.txt'),
  grader: hash('grade.mjs', 'matched.mjs', 'matched-protocol.mjs', '../../src/hash.js'),
};

export function compatible(saved, variant) {
  return ['changed', 'alternate', 'pressure', 'stale'].includes(variant) &&
    isDeepStrictEqual(saved, { ...protocol, variant });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const variant = process.argv[2];
  const saved = { ...protocol, variant };
  if (!compatible(saved, variant)) throw Error('Unknown trial variant');
  console.log(JSON.stringify(saved));
}
