import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseReviewConfig } from '../standalone/pr-review/scripts/parse-review-config.mjs';

const read = path => readFileSync(path, 'utf8');
const workflow = read('.github/workflows/pr-review.yml');
const defaults = parseReviewConfig(read('standalone/pr-review/templates/review.yml'));
const clean = { summary: 'Reviewed', confidence: 5, risk: 'Low', findings: [] };
const patch = 'diff --git a/a.js b/a.js\n+++ b/a.js\n+export const n = 1;\n';
const shell = { skip: process.platform === 'win32' && 'Workflow requires bash' };
const jq = { skip: shell.skip || (spawnSync('jq', ['--version']).status !== 0 && 'Workflow requires jq') };

function fixture(t) {
  const cwd = mkdtempSync(join(tmpdir(), 'review-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const write = (name, value) => writeFileSync(join(cwd, name), value);
  const file = name => read(join(cwd, name));
  write('review-config.json', JSON.stringify({ ...defaults, model: { secretName: 'OPENROUTER_API_KEY', model: 'test', baseUrl: 'https://example.invalid' } }));
  write('diff.patch', patch);
  write('context-trunc.md', '');
  write('symbols.txt', '');
  write('system.md', 'Review');
  write('calls', '');

  // Execute the deployed run block with isolated files and no live API clients.
  function run(name, env = {}, fails = false) {
    const step = workflow.split('      - name: ').find(block => block.startsWith(name));
    const script = step.split('        run: |\n')[1].split(/^ {0,9}\S/m)[0]
      .replace(/^          /gm, '').replaceAll('/tmp/vskills-pr-review/', './')
      .replaceAll('/tmp/', './').replace(/\$\{\{[^}]+}}/g, '42');
    write('output', '');
    const result = spawnSync('bash', ['-e', '-c', `
      gh() { echo "$*" >> calls; echo "$GRAPHQL"; }
      curl() { echo called >> calls; echo "$RESPONSE" > llm-raw.json; }
      ${script}
    `], { cwd, encoding: 'utf8', env: { PATH: process.env.PATH, GITHUB_OUTPUT: 'output', GITHUB_STEP_SUMMARY: 'summary', ...env } });
    assert.equal(result.status === 0, !fails, name + result.stderr);
    return Object.fromEntries(file('output').trim().split('\n').map(line => line.split('=')));
  }
  return { run, write, file, cwd };
}

test('distributed workflow matches deployment and explicitly gates approvals', () => {
  assert.equal(workflow, read('standalone/pr-review/templates/pr-review.yml'));
  assert.equal(defaults.statusChecks.autoApprovePrs.enabled, false);
  assert.match(workflow, /Auto-approve gate\n +if: .*steps.config.outputs.auto_approve == 'true'/);
  assert.match(workflow, /GH_REPO: \$\{\{ github.repository }}/);
});

test('rerun dispatch needs no checkout or comment write access', shell, t => {
  const { run, file } = fixture(t);
  const command = { COMMENT_BODY: '@vskills review' };
  run('Rerun', { ...command, COMMENT_AUTHOR_ASSOCIATION: 'NONE' });
  assert.equal(file('calls'), '');
  run('Rerun', { ...command, COMMENT_AUTHOR_ASSOCIATION: 'MEMBER' });
  assert.equal(file('calls').trim(), 'workflow run pr-review.yml -f pr_number=42');
});

test('limits reject invalid input and skip overages before scoring', shell, t => {
  const { run } = fixture(t);
  for (const [COUNT, LIMIT] of [['', '10'], ['null', '10'], ['1', '1.5']]) {
    run('Check file-change', { COUNT, LIMIT }, true);
  }
  assert.equal(run('Check file-change', { COUNT: '11', LIMIT: '10' }).skip, 'true');
  assert.equal(run('Check file-change', { COUNT: '10', LIMIT: '10' }).skip, 'false');
});

test('failed and empty local diffs stop the workflow', shell, t => {
  const { run, write, cwd } = fixture(t);
  const git = (...args) => execFileSync('git', args, { cwd });
  git('init', '-q');
  for (const value of ['old', 'new']) {
    write('a.js', value);
    git('add', 'a.js');
    git('-c', 'user.name=Test', '-c', 'user.email=test@example.org', 'commit', '--no-gpg-sign', '-qm', value);
  }
  run('Prepare diff', { BASE_SHA: 'HEAD', HEAD_SHA: 'HEAD' }, true);
  run('Prepare diff', { BASE_SHA: 'HEAD', HEAD_SHA: 'missing-commit' }, true);
  assert.ok(Number(run('Prepare diff', { BASE_SHA: 'HEAD^', HEAD_SHA: 'HEAD' }).lines) > 0);
});

test('model validation rejects malformed findings before rendering', jq, t => {
  const { run, file, write } = fixture(t);
  for (const [finding, limited] of [[null, true], [{ message: 1 }, true], [{ suggestion: {} }, true], [{ severity: 'P3' }, true], [{}, false]]) {
    const findings = finding && [{ severity: 'P1', message: 'Issue', ...finding }];
    const content = JSON.stringify({ ...clean, findings: findings || [null] });
    const RESPONSE = JSON.stringify({ choices: [{ message: { content } }] });
    const result = run('Call LLM', { RESPONSE, OPENROUTER_API_KEY: 'stub' });
    assert.equal(result.limited, String(limited));
    run('Render', { LIMITED: result.limited });
    assert.deepEqual(JSON.parse(file('visible-findings.json')), result.limited === 'true' ? [] : findings);
  }
});

test('scanner, verdict, summary, check and approval agree on review evidence', jq, t => {
  const { run, file, write } = fixture(t);
  function review(model, options = {}) {
    write('llm.json', JSON.stringify({ ...clean, ...model }));
    const { secret } = run('Deterministic scanners');
    const result = run('Finalize', { SECRET: secret, CONFLICT: 'false', LIMITED: 'false', REQUIRED: '2', MAXIMUM_RISK: 'Low', ...options });
    const env = { VERDICT: result.verdict, CONFIDENCE: result.confidence, RISK: result.risk };
    run('Render', env);
    run('Post review check', env);
    const check = JSON.parse(file('check-payload.json'));
    assert.equal(check.output.summary.includes('✅ **Safe**'), check.conclusion === 'success');
    return [check.conclusion, result.approvable];
  }
  const fail = ['failure', 'false'];
  assert.deepEqual(review({ confidence: 4 }), ['success', 'false']);
  assert.deepEqual(review({ confidence: 4 }, { REQUIRED: '5' }), fail);
  assert.deepEqual(review({}, { LIMITED: 'true', REQUIRED: '0' }), fail);
  assert.deepEqual(review({}, { CONFLICT: 'true' }), fail);
  assert.deepEqual(review({ risk: 'High' }), fail);
  assert.deepEqual(review({ risk: 'Medium' }), ['success', 'false']);
  assert.deepEqual(review({ risk: 'Medium' }, { MAXIMUM_RISK: 'Medium' }), ['success', 'true']);
  assert.deepEqual(review({ findings: [{ severity: 'P1', message: 'bug' }] }), fail);
  assert.deepEqual(review({ findings: [{ severity: 'P2', message: 'nit' }] }), ['success', 'false']);
  assert.deepEqual(review({}), ['success', 'true']);
  write('diff.patch', patch + 'x'.repeat(50001));
  assert.deepEqual(review({}), fail);
  write('diff.patch', patch + 'Binary files a/image.png and b/image.png differ');
  assert.deepEqual(review({}), fail);
  write('diff.patch', patch + '+-----BEGIN PRIVATE KEY-----');
  assert.deepEqual(review({}), fail);
});

test('approval requires current head and complete resolved thread data', jq, t => {
  const { run, file } = fixture(t);
  const RESPONSE = JSON.stringify({ choices: [{ message: { content: JSON.stringify(clean) } }] });
  const { limited } = run('Call LLM', { RESPONSE, OPENROUTER_API_KEY: 'stub' });
  const { secret } = run('Deterministic scanners');
  const { approvable } = run('Finalize', { SECRET: secret, CONFLICT: 'false', LIMITED: limited, REQUIRED: '5', MAXIMUM_RISK: 'Low' });
  function approve(isResolved, hasNextPage = false, headRefOid = 'abc', APPROVABLE = approvable) {
    const reviewThreads = { pageInfo: { hasNextPage }, nodes: [{ isResolved }] };
    const GRAPHQL = JSON.stringify({ data: { repository: { pullRequest: { headRefOid, reviewThreads } } } });
    run('Auto-approve', { GRAPHQL, HEAD_SHA: 'abc', APPROVABLE });
  }
  approve(false);
  approve(true, true);
  approve(true, false, 'def');
  approve(true, false, 'abc', 'false');
  assert.doesNotMatch(file('calls'), /event=APPROVE/);
  approve(true);
  assert.match(file('calls'), /event=APPROVE -f commit_id=abc/);
});

test('renderer honors shipped sections, strictness and custom headers', shell, t => {
  const { run, file, write } = fixture(t);
  const headings = ['Summary', 'Confidence Score', 'Important Files Changed', 'Sequence Diagram', 'Comments Outside Diff'];
  const findings = [{ severity: 'P1' }, { severity: 'P2', confidence: 'high' }, { severity: 'P2', confidence: 'low' }]
    .map((finding, i) => ({ ...finding, message: 'issue ' + i }));
  write('llm.json', JSON.stringify({ ...clean, findings }));
  run('Render');
  for (const heading of headings) assert.ok(file('review.md').includes('## ' + heading), heading);
  assert.match(file('review.md'), /Heads up/);
  assert.match(file('review.md'), /```mermaid/);
  for (const [strictness, count] of [['Low', 3], ['Medium', 2], ['High', 1]]) {
    const config = structuredClone(defaults);
    for (const section of Object.values(config.summary)) section.enabled = false;
    config.comments = { strictness, header: 'Custom header' };
    write('review-config.json', JSON.stringify(config));
    run('Render');
    assert.deepEqual(JSON.parse(file('visible-findings.json')), findings.slice(0, count));
    assert.match(file('review.md'), /Custom header/);
    for (const heading of headings) assert.ok(!file('review.md').includes('## ' + heading), heading);
  }
});

test('a disabled model or mismatched key never sends the diff', jq, t => {
  const { run, file, write } = fixture(t);
  for (const model of [null, { secretName: 'OPENAI_API_KEY', baseUrl: 'https://example.invalid', model: 'test' }]) {
    write('review-config.json', JSON.stringify({ model }));
    assert.equal(run('Call LLM', { OPENROUTER_API_KEY: 'stub' }).limited, 'true');
    assert.equal(file('calls'), '');
  }
});
