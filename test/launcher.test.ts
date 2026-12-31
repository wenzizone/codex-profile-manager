import { strict as assert } from 'node:assert';
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, realpath, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { bundledBinary, prepareHome, writeLauncher } from '../src/launcher';

test('launcher sets the dedicated home, requests file credentials, and preserves arguments', async t => {
  const directory = await mkdtemp(join(tmpdir(), "codex test '"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const home = join(directory, 'home $name');
  const launcher = join(directory, 'launcher');
  const binary = join(directory, "fake 'codex'");
  await writeFile(binary, '#!/bin/sh\nprintf "%s\\n" "$CODEX_HOME" "$@"\n', { mode: 0o700 });

  await writeLauncher(launcher, home, binary);

  assert.equal((await stat(launcher)).mode & 0o777, 0o700);
  assert.deepEqual(execFileSync(launcher, ['app-server', 'two words', '$literal'], { encoding: 'utf8' }), [
    home,
    '-c',
    'cli_auth_credentials_store="file"',
    'app-server',
    'two words',
    '$literal',
    '',
  ].join('\n'));
});

test('launcher refresh replaces the executable without changing the launcher path', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'codex-launcher-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const launcher = join(directory, 'launcher');
  await writeLauncher(launcher, '/profile', '/old-binary');
  await writeLauncher(launcher, '/profile', '/new-binary');
  assert.match(await readFile(launcher, 'utf8'), /exec '\/new-binary'/);
});

test('profile homes are private when created and reject relative paths', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'codex-home-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const home = join(directory, 'profile');
  assert.equal(await prepareHome(home), await realpath(home));
  assert.equal((await stat(home)).mode & 0o777, 0o700);
  await assert.rejects(prepareHome('relative/profile'), /absolute path/);
});

test('resolves the bundled Codex binary for Intel and Apple silicon', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'codex-bundle-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  for (const [architecture, folder] of [['x64', 'macos-x86_64'], ['arm64', 'macos-aarch64']] as const) {
    const bin = join(directory, 'bin', folder);
    const executable = join(bin, 'codex');
    await mkdir(bin, { recursive: true });
    await writeFile(executable, '#!/bin/sh\n', { mode: 0o700 });
    assert.equal(await bundledBinary(directory, architecture), executable);
  }
});
