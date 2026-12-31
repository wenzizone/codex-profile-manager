import { constants } from 'node:fs';
import { access, mkdir, realpath, rename, rm, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { homedir } from 'node:os';
import { isAbsolute, join } from 'node:path';

export async function prepareHome(input: string): Promise<string> {
  const path = input.startsWith('~/') ? join(homedir(), input.slice(2)) : input;
  if (!isAbsolute(path)) {
    throw new Error('Enter an absolute path or a path starting with ~/.');
  }
  await mkdir(path, { recursive: true, mode: 0o700 });
  return realpath(path);
}

export async function bundledBinary(
  extensionPath: string,
  architecture = process.arch,
): Promise<string> {
  const folder = architecture === 'arm64' ? 'macos-aarch64' : 'macos-x86_64';
  const binary = join(extensionPath, 'bin', folder, 'codex');
  await access(binary, constants.X_OK).catch(() => {
    throw new Error(`The Codex executable is missing or not executable at ${binary}.`);
  });
  return binary;
}

function shellQuote(value: string): string {
  return "'" + value.replaceAll("'", "'\\''") + "'";
}

export async function writeLauncher(path: string, home: string, binary: string): Promise<void> {
  const temporaryPath = `${path}.${randomUUID()}.tmp`;
  const script = `#!/bin/sh
export CODEX_HOME=${shellQuote(home)}
exec ${shellQuote(binary)} -c 'cli_auth_credentials_store="file"' "$@"
`;
  try {
    await writeFile(temporaryPath, script, { mode: 0o700, flag: 'wx' });
    await rename(temporaryPath, path);
  } finally {
    await rm(temporaryPath, { force: true });
  }
}
