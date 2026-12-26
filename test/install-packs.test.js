import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { cleanup, makeTmpDir, skillPath, writeSkill } from './helpers.js';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { installPacks, packStatus, readLockfile, PACKS } = await import(
  pathToFileURL(skillPath(repo, 'setup-vskills', 'scripts', 'install-packs.mjs')).href
);

beforeEach(t => {
  for (const { id } of PACKS) {
    const key = `VSKILLS_PACK_${id.toUpperCase()}`;
    const previous = process.env[key];
    delete process.env[key];
    t.after(() => {
      if (previous === undefined) delete process.env[key];
      else process.env[key] = previous;
    });
  }
});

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
    assert.equal(out.match(/no matching skills/g)?.length, PACKS.length);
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
    const rows = await packStatus({
      installRoot,
      packs: [{ id: 'pstack', repo: 'https://example.com/p.git' }],
      packsDir: tmp,
      remote: async () => 'aaa',
    });
    // tmp/pstack does not exist, so the lockfile is the evidence: current.
    assert.equal(rows[0].state, 'current');
    process.env.VSKILLS_PACK_PSTACK = live;
    const rescued = await packStatus({
      installRoot,
      packs: [{ id: 'pstack', repo: 'https://example.com/p.git' }],
      remote: async () => 'aaa',
    });
    assert.equal(rescued[0].state, 'unresolved', 'an unreadable live checkout must not inherit the lockfile head');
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
    const lock = await readLockfile(installRoot);
    assert.equal(lock.packs.pstack, undefined, 'debris is not provenance');
    const rows = await packStatus({ installRoot, packs: [{ id: 'pstack', repo: 'https://example.com/p.git' }], packsDir, remote: async () => 'aaa' });
    assert.ok(rows[0].state === 'never-installed' || rows[0].state === 'unresolved', `got ${rows[0].state}`);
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

test('pack --check validates sources and targets without fetching, rewriting or repairing', async t => {
  const home = await makeTmpDir('vskills-check-packs-');
  t.after(() => cleanup(home));
  const root = path.join(home, '.agents', 'skills');
  await fs.mkdir(root, { recursive: true });
  await fs.writeFile(path.join(root, '.vskills-manifest.json'), '{"skills":{"ship":{}}}');
  const source = path.join(home, 'local');
  const env = { ...process.env, HOME: home, USERPROFILE: home };
  for (const id of ['PSTACK', 'ADDYOSMANI', 'MATTPOCOCK', 'CALDOAI']) env['VSKILLS_PACK_' + id] = source;
  const run = (...args) => execFileSync(process.execPath, [
    skillPath(repo, 'setup-vskills', 'scripts', 'install-packs.mjs'), ...args,
  ], { encoding: 'utf8', env, stdio: 'pipe' });

  assert.throws(() => run('--check'), /no matching skills/);
  assert.throws(() => run('--check', '--force'), /usage/);
  assert.throws(() => run('--chek'), /usage/);
  assert.deepEqual(await fs.readdir(root), ['.vskills-manifest.json']);
  await writeSkill(source, 'pstack/skills/teach', { name: 'teach' });
  await writeSkill(source, 'skills/ship', { name: 'ship' });
  await writeSkill(source, 'skills/untangle-codebase', { name: 'untangle-codebase' });
  run();
  const lock = path.join(root, '.vskills-packs.lock.json');
  const before = await fs.readFile(lock, 'utf8');
  assert.match(run('--check'), /4 links verified, 0 issues/);
  const link = path.join(home, '.claude', 'skills', 'teach');
  await fs.unlink(link);
  assert.throws(() => run('--check'), /teach: missing or conflicting/);
  await assert.rejects(fs.lstat(link), { code: 'ENOENT' });
  assert.match(run('--repair-links'), /1 missing links restored/);
  assert.match(run('--check'), /4 links verified, 0 issues/);
  await fs.unlink(link);
  await fs.mkdir(link);
  await fs.writeFile(path.join(link, 'SKILL.md'), 'user');
  assert.throws(() => run('--repair-links'), /teach: missing or conflicting/);
  assert.equal(await fs.readFile(path.join(link, 'SKILL.md'), 'utf8'), 'user');
  await fs.unlink(path.join(root, 'teach'));
  assert.throws(() => run('--repair-links'), /teach: missing or conflicting/);
  await assert.rejects(fs.lstat(path.join(root, 'teach')), { code: 'ENOENT' });
  assert.equal(await fs.readFile(lock, 'utf8'), before);
});

test('offline inspection catches a skill removed from a still populated pack', async t => {
  const home = await makeTmpDir('vskills-stale-pack-');
  t.after(() => cleanup(home));
  const installRoot = path.join(home, 'installed');
  const targets = [path.join(home, 'agent')];
  await fs.mkdir(installRoot);
  await fs.writeFile(path.join(installRoot, '.vskills-manifest.json'), '{"skills":{}}');
  const pack = { id: 'fixture', dir: path.join(home, 'local'), skills: 'skills' };
  for (const name of ['keep', 'gone']) await writeSkill(pack.dir, 'skills/' + name, { name });
  const options = { installRoot, targets, packs: [pack] };
  await installPacks(options);
  await fs.rm(path.join(pack.dir, 'skills/gone'), { recursive: true });
  const result = await installPacks({ ...options, check: true });
  assert.ok(result.issues.some(issue => issue.includes('gone: stale pack link')));
  assert.ok((await fs.lstat(path.join(installRoot, 'gone'))).isSymbolicLink());
});

test('reject malformed targets before attempting any pack repair', async t => {
  const home = await makeTmpDir('vskills-invalid-target-');
  t.after(() => cleanup(home));
  const root = path.join(home, '.agents', 'skills');
  await fs.mkdir(root, { recursive: true });
  await fs.writeFile(path.join(root, '.vskills-manifest.json'), '{"skills":{}}');
  const script = skillPath(repo, 'setup-vskills', 'scripts', 'install-packs.mjs');
  const target = path.join(home, 'first');
  for (const targets of ['xy', [target, 'relative'], [target, null], [root]]) {
    await fs.writeFile(path.join(root, '.vskills-config.json'), JSON.stringify({ targets }));
    assert.throws(() => execFileSync(process.execPath, [script, '--repair-links'], {
      cwd: home, env: { ...process.env, HOME: home, USERPROFILE: home }, stdio: 'pipe',
    }), /absolute harness paths/);
  }
  await fs.writeFile(path.join(root, '.vskills-config.json'), '[]');
  assert.throws(() => execFileSync(process.execPath, [script, '--repair-links'], {
    cwd: home, env: { ...process.env, HOME: home, USERPROFILE: home }, stdio: 'pipe',
  }), /expected an object/);
  await fs.writeFile(path.join(root, '.vskills-manifest.json'), '{"skills":null}');
  for (const mode of [{ check: true }, { repair: true }, {}]) {
    await assert.rejects(installPacks({ installRoot: root, targets: [target], packs: [], ...mode }),
      /cannot check pack ownership/);
  }
  assert.deepEqual(await fs.readdir(home), ['.agents']);
});

test('global URL rewrites survive reruns but checkout-local redirects are refused', async t => {
  const tmp = await makeTmpDir('vskills-rewrite-');
  t.after(() => cleanup(tmp));
  const previous = process.env.GIT_CONFIG_GLOBAL;
  process.env.GIT_CONFIG_GLOBAL = path.join(tmp, 'gitconfig');
  t.after(() => {
    if (previous === undefined) delete process.env.GIT_CONFIG_GLOBAL;
    else process.env.GIT_CONFIG_GLOBAL = previous;
  });
  const source = path.join(tmp, 'source');
  const git = (...args) => execFileSync('git', ['-C', source, ...args], { encoding: 'utf8' }).trim();
  await writeSkill(source, 'skills/one', { name: 'one' });
  git('init', '-q');
  git('add', '.');
  git('-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'init');
  const repo = 'https://example.invalid/source';
  git('config', '--global', `url.${pathToFileURL(tmp).href}/.insteadOf`, 'https://example.invalid/');
  const options = {
    installRoot: path.join(tmp, 'installed'), targets: [], packsDir: path.join(tmp, 'cache'),
    packs: [{ id: 'pstack', repo, skills: 'skills' }], remote: () => git('rev-parse', 'HEAD'),
  };
  assert.equal((await installPacks(options)).counts.linked, 1);
  assert.equal((await installPacks(options)).counts['up-to-date'], 1);
  assert.equal((await packStatus(options))[0].state, 'current');
  const cached = path.join(options.packsDir, 'pstack');
  git('-C', cached, 'config', 'url.file:///unexpected.insteadOf', repo);
  assert.ok((await installPacks(options)).log.some(line => line.includes('left untouched')));
  assert.equal((await packStatus(options))[0].state, 'repo-mismatch');
});

test('nested overrides link without recording the parent repo and forks get override advice', async t => {
  const tmp = await makeTmpDir('vskills-nested-');
  t.after(() => cleanup(tmp));
  const nested = path.join(tmp, 'nested');
  await writeSkill(nested, 'skills/one', { name: 'one' });
  const git = (...args) => execFileSync('git', ['-C', tmp, ...args]);
  git('init', '-q');
  git('add', '.');
  git('-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'init');
  git('remote', 'add', 'origin', 'https://example.invalid/fork.git');
  const installRoot = path.join(tmp, 'installed');
  const packs = [{ id: 'pstack', dir: nested, skills: 'skills' }];
  assert.equal((await installPacks({ installRoot, targets: [], packs })).counts.linked, 1);
  const entry = (await readLockfile(installRoot)).packs.pstack;
  assert.equal(entry.head, null);
  assert.equal(entry.origin, undefined);
  assert.equal((await packStatus({ installRoot, packs }))[0].state, 'unresolved');
  const env = { ...process.env, HOME: tmp, USERPROFILE: tmp };
  for (const { id } of PACKS) env[`VSKILLS_PACK_${id.toUpperCase()}`] = tmp;
  const script = skillPath(repo, 'setup-vskills', 'scripts', 'install-packs.mjs');
  const out = execFileSync(process.execPath, [script, '--status'], { env, encoding: 'utf8' });
  assert.match(out, /verify the override checkout/);
  assert.doesNotMatch(out, /pack cache/);
});
