import path from 'node:path';

// Shared with the catalogue CLI. The installed pack script also runs on its own.
export function validateTargets(targets, installRoot) {
  function valid(target) {
    if (typeof target !== 'string' || !path.isAbsolute(target) || target.includes('\0')) return false;
    const relative = path.relative(installRoot, target);
    return path.isAbsolute(relative) || relative === '..' || relative.startsWith('..' + path.sep);
  }
  if (!Array.isArray(targets) || !targets.every(valid)) {
    throw new Error('targets must be an array of absolute harness paths outside the install root');
  }
}

// Both the standalone pack installer and the CLI rely on these files for
// ownership. Only a genuinely absent file can use first-install defaults.
function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function parseInstallConfig(raw) {
  const config = JSON.parse(raw);
  if (!isObject(config)) throw new Error('expected an object in .vskills-config.json');
  return config;
}

export function parseInstallManifest(raw) {
  const skills = JSON.parse(raw)?.skills;
  if (!isObject(skills) || !Object.values(skills).every(isObject)) {
    throw new Error('expected a skill ownership map in .vskills-manifest.json');
  }
  return { skills };
}
