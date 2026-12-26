// The tool owns the verdict header, its separator and one row per PR.
// Prose and other tables in the section belong to the author.
const HEADER = '| PR | By | At | Base | Patch-id |';
const RULE = '|---|---|---|---|---|';

function cellsOf(line) {
  return line.trim().split('|').slice(1, -1).map(cell => cell.trim());
}

const columns = cellsOf(HEADER).join('|').toLowerCase();

function verdictSection(lines) {
  const section = lines.findIndex(line => /^##\s+Verdicts\s*$/.test(line.trim()));
  if (section === -1) return null;
  const owned = new Set();
  const rows = [];
  let header = -1;
  let start = section + 1;
  while (start < lines.length && !lines[start].trim()) start++;
  for (let i = start; i < lines.length; i++) {
    const line = lines[i].trim();
    if (/^##\s/.test(line)) break;
    if (!line.startsWith('|')) continue;
    const cells = cellsOf(line);
    if (cells.join('|').toLowerCase() === columns) {
      if (header === -1) header = i;
      owned.add(i);
    } else if (i === header + 1 && cells.length === 5 && cells.every(cell => /^:?-{3,}:?$/.test(cell))) {
      owned.add(i);
    } else {
      const [number, by, at, base, patchId] = cells;
      const pr = Number(number);
      if (cells.length !== 5 || !Number.isInteger(pr) || pr <= 0) continue;
      // Older writers could leave a generated row below prose or another table.
      if (!owned.has(i - 1) && !(/^(agent|human|bot):/.test(by) && /^v\d+:[a-f0-9]+$/.test(patchId))) continue;
      owned.add(i);
      rows.push({ index: i, verdict: { pr, by, at, base, patchId } });
    }
  }
  return { start: header === -1 ? start : header, owned, rows };
}

export function parseVerdicts(text) {
  return verdictSection(text.split(/\r?\n/))?.rows.map(row => row.verdict) ?? [];
}

export function findVerdict(text, pr) {
  return parseVerdicts(text).find((row) => row.pr === Number(pr)) || null;
}

export function upsertVerdict(text, verdict) {
  const row = `| ${verdict.pr} | ${verdict.by} | ${verdict.at} | ${verdict.base} | ${verdict.patchId} |`;
  const newline = text.includes('\r\n') ? '\r\n' : '\n';
  const lines = text.split(/\r?\n/);
  const section = verdictSection(lines);
  if (!section) {
    return [text.replace(/(\r?\n)*$/, ''), '', '## Verdicts', HEADER, RULE, row, ''].join(newline);
  }

  const { start, owned, rows } = section;
  const kept = rows.filter(item => item.verdict.pr !== Number(verdict.pr)).map(item => lines[item.index]);
  const before = lines.slice(0, start).filter((_, i) => !owned.has(i));
  const after = lines.slice(start).filter((_, i) => !owned.has(start + i));
  if (!after.length || after[0].trim()) after.unshift('');
  return [...before, HEADER, RULE, ...kept, row, ...after].join(newline);
}
