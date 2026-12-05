import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { cleanup, makeTmpDir, skillPath, writeSkill } from './helpers.js';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { installPacks } = await import(
  pathToFileURL(skillPath(repo, 'setup-vskills', 'scripts', 'install-packs.mjs')).href
);

test('packs link by priority, never shadow vskills, and only replace under --force', async () => {
  const tmp = await makeTmpDir('vskills-packs-');
  try {
    const installRoot = path.join(tmp, 'agents');
    const target = path.join(tmp, 'claude');
    await fs.mkdir(installRoot, { recursive: true });
    await fs.writeFile(
      path.join(installRoot, '.vskills-manifest.json'),
      JSON.stringify({ skills: { ship: {} } }),
    );
    await writeSkill(tmp, 'pst/skills/teach', { name: 'teach', body: 'pstack teach' });
    await writeSkill(tmp, 'pst/skills/ship', { name: 'ship', body: 'pstack ship' });
    await writeSkill(tmp, 'matt/skills/productivity/teach', { name: 'teach', body: 'matt teach' });
    await writeSkill(tmp, 'matt/skills/engineering/wayfinder', { name: 'wayfinder' });
    await writeSkill(tmp, 'matt/skills/deprecated/old', { name: 'old' });
    await writeSkill(tmp, 'stale/grill-me', { name: 'grill-me', body: 'hand-installed copy' });
    await fs.cp(path.join(tmp, 'stale/grill-me'), path.join(installRoot, 'grill-me'), { recursive: true });
    await writeSkill(tmp, 'matt/skills/productivity/grill-me', { name: 'grill-me', body: 'upstream' });

    const packs = [
      { id: 'pstack', dir: path.join(tmp, 'pst'), skills: 'skills' },
      { id: 'mattpocock', dir: path.join(tmp, 'matt'), skills: 'skills', skip: ['deprecated'] },
    ];
    const run = (force = false) => installPacks({ installRoot, targets: [target], packs, force });

    const first = await run();
    assert.equal(first.owner.get('teach'), 'pstack');
    assert.equal(first.owner.get('ship'), 'vskills');
    assert.equal(first.owner.has('old'), false);
    assert.match(await fs.readFile(path.join(target, 'teach', 'SKILL.md'), 'utf8'), /pstack teach/);
    assert.ok(first.log.some((line) => /mattpocock\/teach: skipped, pstack owns/.test(line)));
    assert.ok(first.log.some((line) => /grill-me: something else is there/.test(line)));
    assert.match(await fs.readFile(path.join(installRoot, 'grill-me', 'SKILL.md'), 'utf8'), /hand-installed/);

    const again = await run();
    assert.equal(again.counts.linked, 0, 'a re-run links nothing new');
    assert.ok(again.counts['up-to-date'] >= 4, 'a re-run recognises its own links');
    assert.equal(await fs.lstat(path.join(target, 'grill-me')).catch(() => null), null,
      'a blocked install root slot is not linked into agent targets');

    const forced = await run(true);
    assert.equal(forced.counts.replaced, 1);
    assert.match(await fs.readFile(path.join(target, 'grill-me', 'SKILL.md'), 'utf8'), /upstream/);
    const backups = await fs.readdir(path.join(installRoot, '.vskills-backup'));
    assert.equal(backups.length, 1);
    assert.match(backups[0], /^grill-me-/);
    assert.match(await fs.readFile(path.join(installRoot, '.vskills-backup', backups[0], 'SKILL.md'), 'utf8'),
      /hand-installed/, 'the backup keeps the replaced content');
  } finally {
    await cleanup(tmp);
  }
});

test('install-packs runs when invoked through a linked install root', async () => {
  const tmp = await makeTmpDir('vskills-packs-link-');
  try {
    const scripts = path.dirname(skillPath(repo, 'setup-vskills', 'scripts', 'install-packs.mjs'));
    const linked = path.join(tmp, 'scripts');
    await fs.symlink(scripts, linked, process.platform === 'win32' ? 'junction' : 'dir');
    const home = path.join(tmp, 'home');
    await fs.mkdir(path.join(home, '.agents', 'skills'), { recursive: true });
    const empty = path.join(tmp, 'empty');
    await fs.mkdir(empty);
    const out = execFileSync(process.execPath, [path.join(linked, 'install-packs.mjs')], {
      encoding: 'utf8',
      env: {
        ...process.env, HOME: home, USERPROFILE: home,
        VSKILLS_PACK_PSTACK: empty, VSKILLS_PACK_ADDYOSMANI: empty, VSKILLS_PACK_MATTPOCOCK: empty, VSKILLS_PACK_CALDOAI: empty,
      },
    });
    assert.match(out, /install-packs: 0 linked/);
  } finally {
    await cleanup(tmp);
  }
});

test('an only-filtered pack links just the named skills', async () => {
  const tmp = await makeTmpDir('vskills-packs-only-');
  try {
    const installRoot = path.join(tmp, 'agents');
    const target = path.join(tmp, 'claude');
    await fs.mkdir(installRoot, { recursive: true });
    await fs.writeFile(path.join(installRoot, '.vskills-manifest.json'), JSON.stringify({ skills: {} }));
    await writeSkill(tmp, 'cal/skills/untangle-codebase', { name: 'untangle-codebase', body: 'untangle' });
    await writeSkill(tmp, 'cal/skills/prune-tests', { name: 'prune-tests', body: 'prune' });

    const packs = [{ id: 'caldoai', dir: path.join(tmp, 'cal'), skills: 'skills', only: ['untangle-codebase'] }];
    const result = await installPacks({ installRoot, targets: [target], packs });
    assert.equal(result.owner.get('untangle-codebase'), 'caldoai');
    assert.equal(result.owner.has('prune-tests'), false, 'prune-tests is outside the only filter');
    assert.match(await fs.readFile(path.join(target, 'untangle-codebase', 'SKILL.md'), 'utf8'), /untangle/);
    assert.equal(await fs.lstat(path.join(target, 'prune-tests')).catch(() => null), null);
  } finally {
    await cleanup(tmp);
  }
});

test('every run records pack provenance in the lockfile and merges across runs', async () => {
  const tmp = await makeTmpDir('vskills-packs-lock-');
  try {
    const installRoot = path.join(tmp, 'agents');
    await fs.mkdir(installRoot, { recursive: true });
    await fs.writeFile(path.join(installRoot, '.vskills-manifest.json'), JSON.stringify({ skills: {} }));

    // A real git checkout as the pack source, so rev-parse resolves a head.
    const packRepo = path.join(tmp, 'packrepo');
    await writeSkill(tmp, 'packrepo/skills/one', { name: 'one', body: 'one' });
    execFileSync('git', ['init', '-q', packRepo]);
    execFileSync('git', ['-C', packRepo, 'add', '.']);
    execFileSync('git', ['-C', packRepo, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'init']);
    const head = execFileSync('git', ['-C', packRepo, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();

    const first = { id: 'pstack', dir: packRepo, skills: 'skills', repo: 'https://example.com/p.git' };
    await installPacks({ installRoot, targets: [], packs: [first] });

    const { readLockfile } = await import(
      pathToFileURL(skillPath(repo, 'setup-vskills', 'scripts', 'install-packs.mjs')).href
    );
    const lock = await readLockfile(installRoot);
    assert.equal(lock.packs.pstack.head, head, 'the resolved HEAD is recorded');
    assert.equal(lock.packs.pstack.repo, 'https://example.com/p.git');
    assert.equal(lock.packs.pstack.override, true, 'a dir override is marked');
    assert.ok(Date.parse(lock.packs.pstack.updated), 'updated is a timestamp');

    // A second run over a different pack merges rather than dropping the first entry.
    await writeSkill(tmp, 'other/skills/two', { name: 'two', body: 'two' });
    const second = { id: 'caldoai', dir: path.join(tmp, 'other'), skills: 'skills' };
    await installPacks({ installRoot, targets: [], packs: [second] });
    const merged = await readLockfile(installRoot);
    assert.equal(merged.packs.pstack.head, head, 'the earlier pack survives a later run');
    assert.equal(merged.packs.caldoai.head, null, 'a non-git override records a null head');
  } finally {
    await cleanup(tmp);
  }
});

test('packStatus compares the lockfile against upstream without network when injected', async () => {
  const tmp = await makeTmpDir('vskills-packs-status-');
  try {
    const installRoot = path.join(tmp, 'agents');
    await fs.mkdir(installRoot, { recursive: true });
    await fs.writeFile(
      path.join(installRoot, '.vskills-packs.lock.json'),
      JSON.stringify({
        version: 1,
        packs: {
          pstack: { repo: 'https://example.com/p.git', head: 'aaa', updated: '2026-01-01T00:00:00Z' },
          addyosmani: { repo: 'https://example.com/a.git', head: 'bbb', updated: '2026-01-01T00:00:00Z' },
          mattpocock: { repo: 'https://example.com/m.git', head: null, updated: '2026-01-01T00:00:00Z' },
        },
      }),
    );
    const { packStatus } = await import(
      pathToFileURL(skillPath(repo, 'setup-vskills', 'scripts', 'install-packs.mjs')).href
    );
    const upstreams = { 'https://example.com/p.git': 'aaa', 'https://example.com/a.git': 'ccc' };
    const rows = await packStatus({
      installRoot,
      packs: [
        { id: 'pstack', repo: 'https://example.com/p.git' },
        { id: 'addyosmani', repo: 'https://example.com/a.git' },
        { id: 'mattpocock', repo: 'https://example.com/m.git' },
        { id: 'caldoai', repo: 'https://example.com/c.git' },
      ],
      remote: async (repo) => upstreams[repo] ?? null,
    });
    const byId = Object.fromEntries(rows.map((row) => [row.id, row.state]));
    assert.equal(byId.pstack, 'current');
    assert.equal(byId.addyosmani, 'differs');
    assert.equal(byId.mattpocock, 'unresolved', 'a null installed head is unresolved, never current');
    assert.equal(byId.caldoai, 'never-installed');
  } finally {
    await cleanup(tmp);
  }
});

test('packStatus treats an unreadable upstream as unknown, not current', async () => {
  const tmp = await makeTmpDir('vskills-packs-offline-');
  try {
    const installRoot = path.join(tmp, 'agents');
    await fs.mkdir(installRoot, { recursive: true });
    await fs.writeFile(
      path.join(installRoot, '.vskills-packs.lock.json'),
      JSON.stringify({ version: 1, packs: { pstack: { repo: 'https://example.com/p.git', head: 'aaa', updated: '2026-01-01T00:00:00Z' } } }),
    );
    const { packStatus } = await import(
      pathToFileURL(skillPath(repo, 'setup-vskills', 'scripts', 'install-packs.mjs')).href
    );
    const rows = await packStatus({ installRoot, packs: [{ id: 'pstack', repo: 'https://example.com/p.git' }], remote: async () => null });
    assert.equal(rows[0].state, 'upstream-unknown');
  } finally {
    await cleanup(tmp);
  }
});

test('a present but unreadable live checkout is unresolved, never rescued by the lockfile', async () => {
  const tmp = await makeTmpDir('vskills-packs-rescue-');
  try {
    const installRoot = path.join(tmp, 'agents');
    const live = path.join(tmp, 'not-a-repo');
    await fs.mkdir(installRoot, { recursive: true });
    await fs.mkdir(live, { recursive: true });
    await fs.writeFile(
      path.join(installRoot, '.vskills-packs.lock.json'),
      JSON.stringify({ version: 1, packs: { pstack: { repo: 'https://example.com/p.git', head: 'aaa', updated: '2026-01-01T00:00:00Z' } } }),
    );
    const { packStatus } = await import(
      pathToFileURL(skillPath(repo, 'setup-vskills', 'scripts', 'install-packs.mjs')).href
    );
    const rows = await packStatus({
      installRoot,
      packs: [{ id: 'pstack', repo: 'https://example.com/p.git' }],
      packsDir: tmp,
      remote: async () => 'aaa',
    });
    // tmp/pstack does not exist, so the lockfile is the evidence: current.
    assert.equal(rows[0].state, 'current');
    process.env.VSKILLS_PACK_PSTACK = live;
    try {
      const rescued = await packStatus({
        installRoot,
        packs: [{ id: 'pstack', repo: 'https://example.com/p.git' }],
        remote: async () => 'aaa',
      });
      assert.equal(rescued[0].state, 'unresolved', 'an unreadable live checkout must not inherit the lockfile head');
    } finally {
      delete process.env.VSKILLS_PACK_PSTACK;
    }
  } finally {
    await cleanup(tmp);
  }
});

test('a failed first install writes no lockfile entry, so status stays never-installed', async () => {
  const tmp = await makeTmpDir('vskills-packs-failed-');
  try {
    const installRoot = path.join(tmp, 'agents');
    await fs.mkdir(installRoot, { recursive: true });
    await fs.writeFile(path.join(installRoot, '.vskills-manifest.json'), JSON.stringify({ skills: {} }));
    // A pack whose source directory does not exist at all: the clone target
    // that never materialised.
    const missing = { id: 'pstack', dir: path.join(tmp, 'missing'), skills: 'skills' };
    await installPacks({ installRoot, targets: [], packs: [missing] });
    const { readLockfile, packStatus } = await import(
      pathToFileURL(skillPath(repo, 'setup-vskills', 'scripts', 'install-packs.mjs')).href
    );
    const lock = await readLockfile(installRoot);
    assert.equal(lock.packs.pstack, undefined, 'no entry for a source that does not exist');
    const rows = await packStatus({ installRoot, packs: [{ id: 'pstack', repo: 'https://example.com/p.git' }], remote: async () => 'aaa' });
    assert.equal(rows[0].state, 'never-installed');
  } finally {
    await cleanup(tmp);
  }
});

test('a checkout from a different upstream is repo-mismatch, not current', async () => {
  const tmp = await makeTmpDir('vskills-packs-mismatch-');
  try {
    const installRoot = path.join(tmp, 'agents');
    await fs.mkdir(installRoot, { recursive: true });
    const packRepo = path.join(tmp, 'pstack');
    await writeSkill(tmp, 'pstack/skills/one', { name: 'one', body: 'one' });
    execFileSync('git', ['init', '-q', packRepo]);
    execFileSync('git', ['-C', packRepo, 'add', '.']);
    execFileSync('git', ['-C', packRepo, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'init']);
    execFileSync('git', ['-C', packRepo, 'remote', 'add', 'origin', 'https://example.com/UNRELATED.git']);
    const head = execFileSync('git', ['-C', packRepo, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
    const { packStatus } = await import(
      pathToFileURL(skillPath(repo, 'setup-vskills', 'scripts', 'install-packs.mjs')).href
    );
    const rows = await packStatus({
      installRoot,
      packs: [{ id: 'pstack', repo: 'https://example.com/p.git' }],
      packsDir: tmp,
      remote: async () => head,
    });
    assert.equal(rows[0].state, 'repo-mismatch', 'even SHA equality must not launder the wrong upstream');
  } finally {
    await cleanup(tmp);
  }
});

test('a failed clone into a pre-existing empty target writes no lockfile entry', async () => {
  const tmp = await makeTmpDir('vskills-packs-debris-');
  try {
    const installRoot = path.join(tmp, 'agents');
    await fs.mkdir(installRoot, { recursive: true });
    await fs.writeFile(path.join(installRoot, '.vskills-manifest.json'), JSON.stringify({ skills: {} }));
    const packsDir = path.join(tmp, 'packs');
    await fs.mkdir(path.join(packsDir, 'pstack'), { recursive: true }); // debris: empty target
    await installPacks({
      installRoot,
      targets: [],
      packsDir,
      packs: [{ id: 'pstack', repo: 'https://127.0.0.1:1/x.git', skills: 'skills' }],
    });
    const { readLockfile, packStatus } = await import(
      pathToFileURL(skillPath(repo, 'setup-vskills', 'scripts', 'install-packs.mjs')).href
    );
    const lock = await readLockfile(installRoot);
    assert.equal(lock.packs.pstack, undefined, 'debris is not provenance');
    const rows = await packStatus({ installRoot, packs: [{ id: 'pstack', repo: 'https://example.com/p.git' }], packsDir, remote: async () => 'aaa' });
    assert.ok(rows[0].state === 'never-installed' || rows[0].state === 'unresolved', `got ${rows[0].state}`);
    assert.notEqual(rows[0].state, 'current');
  } finally {
    await cleanup(tmp);
  }
});

test('a checkout whose origin was renamed away is not pulled', async () => {
  const tmp = await makeTmpDir('vskills-packs-renamed-');
  try {
    const installRoot = path.join(tmp, 'agents');
    await fs.mkdir(installRoot, { recursive: true });
    await fs.writeFile(path.join(installRoot, '.vskills-manifest.json'), JSON.stringify({ skills: {} }));
    const packsDir = path.join(tmp, 'packs');
    const packRepo = path.join(packsDir, 'pstack');
    await writeSkill(tmp, 'seed/skills/one', { name: 'one', body: 'one' });
    execFileSync('git', ['init', '-q', packRepo]);
    execFileSync('git', ['-C', packRepo, 'add', '.']);
    execFileSync('git', ['-C', packRepo, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'init', '--allow-empty']);
    execFileSync('git', ['-C', packRepo, 'remote', 'add', 'upstream', 'https://example.com/WRONG.git']);
    // No 'origin' remote at all: a bare pull would follow the branch's tracking
    // remote; the installer must refuse instead.
    const { log } = await installPacks({
      installRoot,
      targets: [],
      packsDir,
      packs: [{ id: 'pstack', repo: 'https://example.com/p.git', skills: 'skills' }],
    });
    assert.ok((log ?? []).some((line) => line.includes('left untouched')), `expected refusal, log: ${JSON.stringify(log)}`);
  } finally {
    await cleanup(tmp);
  }
});
