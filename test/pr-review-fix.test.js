import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { cleanup, makeTmpDir } from './helpers.js';

test('pr-fix requires a PR comment and stages trusted assets', async () => {
  const yml = await fs.readFile('standalone/pr-review/templates/pr-fix.yml', 'utf8');
  assert.ok(yml.includes("    if: contains(github.event.comment.body, '/fix') && github.event.issue.pull_request"));
  assert.ok(yml.includes('COMMENT_AUTHOR_ASSOCIATION: ${{ github.event.comment.author_association }}'));
  assert.ok(yml.includes('COMMENT_BODY: ${{ github.event.comment.body }}'));
  assert.match(yml, /group: pr-fix-/);
  assert.match(yml, /REMOTE_SHA/);
  assert.match(yml, /Stage trusted fix assets/);
  assert.match(yml, /PARSER=\/tmp\/vskills-pr-review\/parse-fix-response\.mjs/);
  assert.doesNotMatch(yml, /COMMENT_BODY='\$\{\{/);
});

test('pr-fix applies only clean patches to files already changed by the PR', async () => {
  const yml = await fs.readFile(path.join(process.cwd(), 'standalone/pr-review/templates/pr-fix.yml'), 'utf8');
  assert.match(yml, /fix-allowed-files\.txt/);
  assert.match(yml, /git apply --check/);
  assert.doesNotMatch(yml, /patch -p1/);
  assert.doesNotMatch(yml, /git push[^\n]*\|\| true/);
});

test('run the workflow guard with offline PR metadata', async (t) => {
  const dir = await makeTmpDir();
  t.after(() => cleanup(dir));
  const workflow = await fs.readFile('standalone/pr-review/templates/pr-fix.yml', 'utf8');
  assert.equal(workflow, await fs.readFile('.github/workflows/pr-fix.yml', 'utf8'));
  const guard = workflow.split('        id: guard\n')[1].split('        run: |\n')[1]
    .split('\n      - name:')[0].replace(/^          /gm, '')
    .replaceAll('${{ github.event.issue.number }}', '42')
    .replaceAll('${{ github.event.comment.id }}', '17')
    .replaceAll('${{ github.repository }}', 'test/repo')
    .replaceAll('/tmp/', './');
  const stub = `
    gh() {
      echo "$*" >> calls
      case "$*" in
        "pr view 42 --json isCrossRepository,labels") printf '%s' "$META"; return "$PR_STATUS" ;;
        "api --paginate repos/test/repo/issues/42/comments") printf '%s' "$COMMENTS"; return "$API_STATUS" ;;
        *) return 1 ;;
      esac
    }
  `;
  const meta = (count) => JSON.stringify({
    isCrossRepository: false,
    labels: [{ name: 'other' }, ...Array.from({ length: count }, (_, i) => ({ name: 'vskills-fix-' + (i + 1) }))],
  });
  async function run(env, expected) {
    await fs.writeFile(path.join(dir, 'output'), '');
    await fs.writeFile(path.join(dir, 'calls'), '');
    execFileSync('bash', ['-e', '-c', stub + guard], {
      cwd: dir,
      env: {
        GITHUB_OUTPUT: 'output', COMMENT_BODY: '/fix please', COMMENT_AUTHOR_ASSOCIATION: 'MEMBER',
        META: meta(2), COMMENTS: '[]', PR_STATUS: '0', API_STATUS: '0', ...env,
      },
    });
    assert.equal((await fs.readFile(path.join(dir, 'output'), 'utf8')).trim(), 'skip=' + expected, JSON.stringify(env));
    return fs.readFile(path.join(dir, 'calls'), 'utf8');
  }
  assert.equal(await run({ COMMENT_BODY: 'mention /fix' }, 'no-command'), '');
  assert.equal(await run({ COMMENT_AUTHOR_ASSOCIATION: 'NONE' }, 'unauthorized'), '');
  await run({ META: '{"isCrossRepository":true}' }, 'fork');
  for (const role of ['OWNER', 'MEMBER', 'COLLABORATOR']) {
    await run({ COMMENT_AUTHOR_ASSOCIATION: role }, 'false\ncount=2');
  }
  await run({ META: meta(0) }, 'false\ncount=0');
  assert.match(await run({ META: meta(3) }, 'cap'), /issues\/42\/labels -f labels\[\]=needs-human/);
  await run({ COMMENTS: '[{"body":"other"}]\n[{"body":"<!-- fix:17 -->"}]' }, 'dedupe');
  for (const env of [
    { PR_STATUS: '1' }, { META: '{"labels":[]}' }, { META: '{"isCrossRepository":false}' },
    { META: '' }, { COMMENTS: '' }, { COMMENTS: 'null' }, { API_STATUS: '1', COMMENTS: '[{"body":"partial"}]' },
  ]) await run(env, 'metadata-error');
});
