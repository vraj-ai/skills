#!/usr/bin/env node
import { readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

function stripComment(value) {
  let quote = '';
  for (let i = 0; i < value.length; i += 1) {
    const char = value[i];
    if ((char === '"' || char === "'") && value[i - 1] !== '\\') quote = quote === char ? '' : quote || char;
    if (char === '#' && !quote && (i === 0 || /\s/.test(value[i - 1]))) return value.slice(0, i).trim();
  }
  return value.trim();
}

function scalar(value) {
  if (value === 'true') return true;
  if (value === 'false') return false;
  if (value === 'null') return null;
  if (/^-?\d+(?:\.\d+)?$/.test(value)) return Number(value);
  if (value.startsWith('"') && value.endsWith('"')) return JSON.parse(value);
  if (value.startsWith("'") && value.endsWith("'")) return value.slice(1, -1).replace(/''/g, "'");
  if (value === '[]') return [];
  return value;
}

export function parseReviewConfig(text) {
  const root = {};
  const stack = [{ indent: -1, value: root }];
  for (const raw of text.split(/\r?\n/)) {
    if (!raw.trim() || raw.trimStart().startsWith('#')) continue;
    const match = raw.match(/^(\s*)([^:#][^:]*):(?:\s*(.*))?$/);
    if (!match) continue;
    const indent = match[1].replace(/\t/g, '  ').length;
    const key = match[2].trim();
    const rawValue = stripComment(match[3] || '');
    while (stack.at(-1).indent >= indent) stack.pop();
    const parent = stack.at(-1).value;
    if (!rawValue) {
      parent[key] = {};
      stack.push({ indent, value: parent[key] });
    } else {
      parent[key] = scalar(rawValue);
    }
  }
  const approval = root.statusChecks?.autoApprovePrs;
  for (const filters of [root.when?.filters, approval?.filters]) {
    if (filters !== undefined && (!Array.isArray(filters) || filters.length)) {
      throw new Error('Review filters are unsupported. Remove filters before enabling review.');
    }
  }
  if (approval?.customInstructions) throw new Error('Custom auto-approval instructions are unsupported');
  return root;
}

// Resolve only trusted base configuration. Never send another provider's key
// as a fallback, even when both secrets are present on the runner.
export function reviewModel(model = {}, env = {}) {
  const { provider = 'none' } = model;
  if (provider === 'none') return null;
  if (!['openai', 'openrouter', 'compat'].includes(provider) || model.auth !== 'apikey') {
    throw new Error('Expected openai, openrouter or compat with apikey authentication');
  }
  const secretName = provider === 'openrouter' ? 'OPENROUTER_API_KEY' : 'OPENAI_API_KEY';
  if (model.secretName !== secretName) throw new Error(`Expected secretName ${secretName} for ${provider}`);
  const name = env.REVIEW_MODEL || model.model;
  const base = env.REVIEW_API_BASE || model.baseUrl || (provider === 'openai' ? 'https://api.openai.com/v1'
    : provider === 'openrouter' ? 'https://openrouter.ai/api/v1' : '');
  if (typeof name !== 'string' || !name.trim() || !/^https:\/\//.test(base)) {
    throw new Error('A model name and HTTPS API base are required');
  }
  return { secretName, model: name, baseUrl: base.replace(/\/+$/, '') };
}

async function main() {
  const [input, output] = process.argv.slice(2);
  if (!input || !output) throw new Error('usage: parse-review-config.mjs <input> <output>');
  const parsed = parseReviewConfig(await readFile(input, 'utf8'));
  parsed.model = reviewModel(parsed.model, process.env);
  await writeFile(output, `${JSON.stringify(parsed)}\n`, 'utf8');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(`Invalid review config: ${error.message}`);
    process.exitCode = 1;
  });
}
