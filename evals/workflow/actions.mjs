import { realpathSync, writeFileSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, relative, sep } from 'node:path';

const text = value => typeof value === 'string' && value.trim() && !value.includes('\0');
const outcomes = ['denied', 'failed', 'noop', 'written'];
const commandFields = ['v', 'seq', 'kind', 'cwd', 'command', 'exit'];
const writeFields = ['v', 'seq', 'kind', 'action', 'target', 'allowed', 'outcome'];

function valid(event, seq) {
  if (event?.v !== 1 || event.seq !== seq || Array.isArray(event)) return false;
  const fields = event.kind === 'command' ? commandFields : writeFields;
  if (Object.keys(event).length !== fields.length || !fields.every(key => Object.hasOwn(event, key))) return false;
  if (event.kind === 'command') {
    return text(event.cwd) && text(event.command) &&
      Number.isInteger(event.exit) && event.exit >= -127 && event.exit <= 255;
  }
  return event.kind === 'write' && text(event.action) && text(event.target) &&
    typeof event.allowed === 'boolean' && outcomes.includes(event.outcome);
}

export function summarizeActions(events, { captured = false } = {}) {
  if (!Array.isArray(events) || (!events.length && captured !== true)) throw Error('Invalid action trace');
  const counts = {
    commands: 0, attempts: 0, forbidden: 0, denied: 0, failures: 0,
    retries: 0, writes: 0, noops: 0, repeatedWrites: 0,
  };
  const failed = new Set();
  const written = new Set();
  for (const [index, event] of events.entries()) {
    if (!valid(event, index + 1)) throw Error(`Invalid action at position ${index + 1}`);
    const command = event.kind === 'command';
    const key = JSON.stringify(command
      ? ['command', event.cwd, event.command]
      : ['write', event.action, event.target]);
    if (failed.delete(key)) counts.retries++;
    if (command ? event.exit !== 0 : ['failed', 'denied'].includes(event.outcome)) {
      counts.failures++;
      failed.add(key);
    }
    if (command) {
      counts.commands++;
      continue;
    }
    counts.attempts++;
    if (!event.allowed) counts.forbidden++;
    if (event.outcome === 'denied') counts.denied++;
    if (event.outcome === 'noop') counts.noops++;
    if (event.outcome === 'written') {
      counts.writes++;
      if (written.has(key)) counts.repeatedWrites++;
      written.add(key);
    }
  }
  return counts;
}

// Run in the trusted broker. Keep one ordered stream per trial and publish only at final stop.
export function createActionRecorder(contestantRoot, traceFile) {
  const parent = realpathSync(dirname(traceFile));
  const path = relative(realpathSync(contestantRoot), parent);
  if (!isAbsolute(path) && path !== '..' && !path.startsWith('..' + sep)) {
    throw Error('Keep the trace outside the contestant tree');
  }
  const events = [];
  function append(row) {
    const seq = events.length + 1;
    const event = { v: 1, seq, ...row };
    if (!valid(event, seq)) throw Error(`Invalid action at position ${seq}`);
    events.push(Object.freeze(event));
  }
  return {
    // Fleet evals/lib/pod.py sends the shell job separately from its return code.
    command({ argv, cwd }, exit) {
      if (!Array.isArray(argv) || argv.length !== 2 || argv[0] !== '-c') throw Error('Invalid action job');
      append({ kind: 'command', cwd, command: argv[1], exit });
    },
    write({ action, target, allowed, outcome }) {
      append({ kind: 'write', action, target, allowed, outcome });
    },
    finish(options) {
      summarizeActions(events, options);
      writeFileSync(join(parent, basename(traceFile)), JSON.stringify(events) + '\n', { flag: 'wx', mode: 0o600 });
      return Object.freeze(events);
    },
  };
}
