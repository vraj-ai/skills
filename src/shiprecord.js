// Resolves the ship-record script the delivery skills drive. The install
// root's copy wins because it is the one the machine actually keeps current;
// the repo copy is the fallback for a checkout that has not been installed.
// Skills invoke it as `vskills record ...` rather than hardcoding
// `node ~/.agents/skills/...`, which Windows shells cannot expand and custom
// install roots cannot satisfy.
import { existsSync } from 'node:fs';
import path from 'node:path';

export function resolveShipRecordScript({ installRoot, repoRoot }) {
  const installed = path.join(installRoot, 'ship-record', 'scripts', 'ship-record.mjs');
  if (existsSync(installed)) return installed;
  const bundled = path.join(repoRoot, 'delivery', 'ship-record', 'scripts', 'ship-record.mjs');
  if (existsSync(bundled)) return bundled;
  return null;
}
