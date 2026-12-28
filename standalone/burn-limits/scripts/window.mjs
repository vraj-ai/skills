// Pure sizing estimate for one quota window. No account access or dispatch.
const usage = 'node window.mjs --reset ISO_WITH_ZONE --remaining PERCENT --slots N --jobs N --minutes N [--reserve PERCENT] [--review CHILDREN] [--cost POINTS_PER_CHILD]';
const args = process.argv.slice(2);
if (!args.length || (args.length === 1 && args[0] === '--help')) {
  console.log(usage);
  process.exit(0);
}

function invalid() {
  console.error('Invalid or missing input. ' + usage);
  process.exit(1);
}

const fields = new Map();
for (let i = 0; i < args.length; i += 2) {
  const name = args[i];
  if (!/^--(reset|remaining|slots|jobs|minutes|reserve|review|cost)$/.test(name)
    || fields.has(name) || !args[i + 1]) invalid();
  fields.set(name, args[i + 1]);
}
function number(name, min, max, integer = false) {
  const raw = fields.get('--' + name);
  const value = Number(raw);
  if (!/^\d+(?:\.\d+)?$/.test(raw) || !(value >= min && value <= max)
    || (integer && !Number.isSafeInteger(value))) invalid();
  return value;
}

const iso = fields.get('--reset');
const reset = Date.parse(iso);
if (!/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d+)?)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/.test(iso)
  || !Number.isFinite(reset) || new Date(iso.slice(0,10)).toISOString().slice(0,10) !== iso.slice(0,10)) invalid();

const slots = number('slots', 0, Number.MAX_SAFE_INTEGER, true);
const jobs = number('jobs', 0, Number.MAX_SAFE_INTEGER, true);
const minutes = number('minutes', 1, Number.MAX_SAFE_INTEGER, true);
const remaining = number('remaining', 0, 100);
const reserve = fields.has('--reserve') ? number('reserve', 0, 100) : 20;
const review = fields.has('--review') ? number('review', 0, Number.MAX_SAFE_INTEGER, true) : 0;
const cost = fields.has('--cost') ? number('cost', Number.EPSILON, 100) : null;
const available = Math.max(0, remaining - reserve);
const minutesLeft = Math.max(0, Math.floor((reset - Date.now()) / 60000));
// Hold review capacity back from slots and quota, never from the ready jobs.
// With an unknown cost there is no way to confirm that the review still fits.
const quotaCap = cost === null ? Number(available > 0 && review === 0) : Math.floor(available / cost) - review;
const maxChildren = minutesLeft < minutes ? 0 : Math.max(0, Math.min(slots - review, jobs, quotaCap));
console.log(JSON.stringify({ maxChildren, minutesLeft, reserve, review, cost, sampleOnly: cost === null }));
