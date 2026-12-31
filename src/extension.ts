import { randomUUID } from 'node:crypto';
import { mkdir, realpath } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, join } from 'node:path';
import * as vscode from 'vscode';
import { bundledBinary, prepareHome, writeLauncher } from './launcher';

const codexId = 'openai.chatgpt';
const executableSetting = 'chatgpt.cliExecutable';
const syncSetting = 'settingsSync.ignoredSettings';
const stateKey = 'profiles';
const launcherPrefix = 'codex-profile-launcher-';

interface Profile {
  id: string;
  name: string;
  home: string;
}

interface SavedSetting {
  value?: string | null;
}

interface State {
  profiles: Profile[];
  original?: SavedSetting;
}

export function activate(context: vscode.ExtensionContext): void {
  const storage = context.globalStorageUri.fsPath;
  const state = () => context.globalState.get<State>(stateKey, { profiles: [] });
  const save = (value: State) => context.globalState.update(stateKey, value);
  const configuration = () => vscode.workspace.getConfiguration();
  const launcher = (profile: Profile) => join(storage, launcherPrefix + profile.id);
  const userExecutable = () => configuration().inspect<string | null>(executableSetting)?.globalValue;
  const selected = (current: State, value: string | null | undefined) =>
    current.profiles.find(profile => launcher(profile) === value);

  function requireLocal(): void {
    const supportedEditor = ['Visual Studio Code', 'Visual Studio Code - Insiders'];
    if (vscode.env.remoteName || !supportedEditor.includes(vscode.env.appName)) {
      throw new Error('Open a local Visual Studio Code window to manage Codex profiles.');
    }
    if (process.platform !== 'darwin' || !['arm64', 'x64'].includes(process.arch)) {
      throw new Error('This release supports macOS on Apple silicon and Intel.');
    }
  }

  async function prepareLauncher(profile: Profile): Promise<void> {
    const codex = vscode.extensions.getExtension(codexId);
    if (!codex) {
      throw new Error('Install and enable the OpenAI Codex extension in VS Code first.');
    }
    const binary = await bundledBinary(codex.extensionPath);
    await mkdir(storage, { recursive: true, mode: 0o700 });
    await writeLauncher(launcher(profile), profile.home, binary);
  }

  async function pickProfile(profiles: Profile[], placeholder: string): Promise<Profile | undefined> {
    if (!profiles.length) {
      void vscode.window.showInformationMessage('Add a Codex profile first.');
      return;
    }
    const choice = await vscode.window.showQuickPick(
      profiles.map(profile => ({ label: profile.name, description: profile.home, profile })),
      { placeHolder: placeholder },
    );
    return choice?.profile;
  }

  async function offerReload(message: string): Promise<void> {
    const reload = await vscode.window.showInformationMessage(message, 'Reload Window');
    if (reload) {
      await vscode.commands.executeCommand('workbench.action.reloadWindow');
    }
  }

  async function addProfile(): Promise<void> {
    const current = state();
    const id = randomUUID();
    const name = (await vscode.window.showInputBox({
      prompt: 'Enter a name for this Codex profile',
      validateInput: value => {
        if (!value.trim()) {
          return 'Enter a profile name.';
        }
        if (current.profiles.some(profile => profile.name.toLowerCase() === value.trim().toLowerCase())) {
          return 'A profile already has this name.';
        }
        return undefined;
      },
    }))?.trim();
    if (!name) {
      return;
    }
    const input = await vscode.window.showInputBox({
      prompt: 'Choose a dedicated CODEX_HOME directory',
      value: join(homedir(), '.codex-profiles', id),
    });
    if (!input?.trim()) {
      return;
    }
    const home = await prepareHome(input.trim());
    const defaultHome = join(homedir(), '.codex');
    const resolvedDefault = await realpath(defaultHome).catch(() => defaultHome);
    if (home === resolvedDefault || home === defaultHome ||
        current.profiles.some(profile => profile.home === home)) {
      throw new Error('Choose a different directory for each profile, separate from ~/.codex.');
    }
    await save({ ...current, profiles: [...current.profiles, { id, name, home }] });
    void vscode.window.showInformationMessage(`Added Codex profile “${name}”. Use Codex Profiles: Switch Profile to activate it.`);
  }

  async function switchProfile(): Promise<void> {
    const current = state();
    const profile = await pickProfile(current.profiles, 'Select a Codex profile to use');
    if (!profile) {
      return;
    }
    const previous = userExecutable();
    if (previous && basename(previous).startsWith(launcherPrefix) && !selected(current, previous)) {
      throw new Error('Restore the original configuration from the VS Code Profile that selected the current Codex profile first.');
    }
    await prepareLauncher(profile);
    const settings = configuration();
    const ignored = settings.get<string[]>(syncSetting, []);
    const exclusions = ignored.filter(key => key !== `-${executableSetting}`);
    if (!exclusions.includes(executableSetting)) {
      exclusions.push(executableSetting);
    }
    if (ignored.length !== exclusions.length || ignored.some((key, index) => key !== exclusions[index])) {
      await settings.update(syncSetting, exclusions, vscode.ConfigurationTarget.Global);
    }
    if (!current.original || !selected(current, previous)) {
      await save({ ...current, original: { value: previous } });
    }
    if (previous !== launcher(profile)) {
      await settings.update(executableSetting, launcher(profile), vscode.ConfigurationTarget.Global);
    }
    const effective = configuration().get<string | null>(executableSetting);
    if (effective !== launcher(profile)) {
      throw new Error(`VS Code reports a different effective value for ${executableSetting}. Check the setting before reloading.`);
    }
    await offerReload(`Reload VS Code to start Codex with “${profile.name}”.`);
  }

  async function restore(): Promise<void> {
    const current = state();
    if (!current.original || !selected(current, userExecutable())) {
      void vscode.window.showInformationMessage('The current user setting is outside Codex Profile Manager.');
      return;
    }
    await configuration().update(
      executableSetting, current.original.value, vscode.ConfigurationTarget.Global,
    );
    await save({ profiles: current.profiles });
    await offerReload('Reload VS Code to use the original Codex executable setting.');
  }

  async function removeProfile(): Promise<void> {
    const current = state();
    const profile = await pickProfile(current.profiles, 'Select a Codex profile to remove');
    if (!profile) {
      return;
    }
    if (userExecutable() === launcher(profile) || configuration().get(executableSetting) === launcher(profile)) {
      throw new Error('Switch to another profile or restore the original configuration first.');
    }
    await save({ ...current, profiles: current.profiles.filter(item => item.id !== profile.id) });
    void vscode.window.showInformationMessage(`Removed “${profile.name}” from the profile list. Its files are still at ${profile.home}.`);
  }

  async function showStatus(): Promise<void> {
    const current = state();
    const effective = configuration().get<string | null>(executableSetting);
    const profile = selected(current, effective);
    const details = [
      'Configured profile: ' + (profile?.name ?? 'None'),
      'CODEX_HOME: ' + (profile?.home ?? 'Managed by Codex'),
      'Effective executable: ' + (effective ?? 'Bundled default'),
      'User executable setting: ' + (userExecutable() ?? 'Unset or null'),
      'Saved profiles: ' + current.profiles.length,
      'Reload VS Code after switching to apply the configured profile.',
    ];
    await vscode.window.showInformationMessage('Codex Profile Manager', { modal: true, detail: details.join('\n') });
  }

  async function refreshLauncher(): Promise<void> {
    if (vscode.env.remoteName) {
      return;
    }
    const profile = selected(state(), userExecutable());
    if (profile) {
      await prepareLauncher(profile);
    }
  }

  // Serialize local commands and refreshes so they cannot overwrite each other's state.
  let running = Promise.resolve();
  const run = (action: () => Promise<void>) => {
    running = running.then(async () => {
      requireLocal();
      await action();
    }).catch((error: unknown) => {
      void vscode.window.showErrorMessage(`Codex Profile Manager: ${error instanceof Error ? error.message : String(error)}`);
    });
    return running;
  };

  const commands = { add: addProfile, switch: switchProfile, restore, remove: removeProfile, status: showStatus };
  for (const [name, action] of Object.entries(commands)) {
    context.subscriptions.push(vscode.commands.registerCommand(`codexProfiles.${name}`, () => run(action)));
  }
  const refresh = () => {
    if (!vscode.env.remoteName && selected(state(), userExecutable())) {
      void run(refreshLauncher);
    }
  };
  context.subscriptions.push(vscode.extensions.onDidChange(refresh));
  refresh();
}
