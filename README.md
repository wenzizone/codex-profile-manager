# Codex Profile Manager

Manage and switch between Codex profiles in VS Code, each with its own `CODEX_HOME`.

## Requirements

- Local VS Code 1.96 or later on macOS (Apple silicon or Intel)
- The OpenAI Codex extension (`openai.chatgpt`)

## Install the VSIX

1. Install **OpenAI Codex** (`openai.chatgpt`) in VS Code and make sure it is enabled.
2. Open the Extensions view in VS Code with **⌘⇧X**, click **…** at the top of the view, and select **Install from VSIX…**.
3. Select `codex-profile-manager-0.1.1.vsix`. Both Apple silicon and Intel Macs use this file.

You can also run the following command from the folder containing the VSIX if the `code` command is on your PATH.

```sh
code --install-extension codex-profile-manager-0.1.1.vsix
```

## Set up and switch profiles

Open the Command Palette with **⌘⇧P** to run the commands below.

1. Run **Codex Profiles: Add Profile**. Enter a name such as `Personal`, then accept the suggested directory for a fresh profile. To reuse an existing dedicated home, enter its path, for example `~/.codex_person`. The home must be unique and separate from `~/.codex`.
2. To put a second account under the manager, run **Add Profile** again with a name such as `Work` and a different directory.
3. Run **Codex Profiles: Switch Profile**, select `Personal`, and click **Reload Window**. Open the Codex sidebar and sign in to the personal account if prompted.
4. To use the other managed account, run **Switch Profile**, select `Work`, and reload. Sign in to the work account if prompted. Subsequent switches reuse each home's saved sign-in while it is valid.

If your work account already uses the original Codex configuration, you can manage just `Personal`. Use **Codex Profiles: Restore Original Configuration** and reload to return to your work account. Use **Switch Profile** and reload to go back to `Personal`.

## Check, remove, or restore

- **Codex Profiles: Show Status** shows the configured profile, its `CODEX_HOME`, and the effective executable setting. After switching, reload to apply the selection to the running Codex process.
- **Codex Profiles: Remove Profile** removes an inactive profile from the list and preserves its home directory and credentials.
- **Codex Profiles: Restore Original Configuration** restores the executable setting that was in place before switching. Run this command and reload before uninstalling. If the manager is already uninstalled, open **Preferences: Open User Settings (JSON)** and remove the manager's path from `chatgpt.cliExecutable` or replace it with your previous path, then reload.

If Codex opens with the prior account after switching, use **Show Status** to check the selected home and run **Developer: Reload Window** if you skipped the reload prompt. If Codex fails to start after an update, run **Switch Profile** again and reload to regenerate the launcher.

## Behavior

The manager uses Codex's development-only `chatgpt.cliExecutable` setting to launch the bundled CLI with the selected home and file-based credential storage. Codex manages the credential files. The manager does not read or copy them and makes no network requests.

VS Code shares the executable setting at the application level. A switch applies to local VS Code windows as their Codex processes restart. The manager adds the setting to Settings Sync exclusions so its absolute path stays on this machine. Manage the selection from one VS Code Profile and restore it there before switching to a different VS Code Profile.

Existing homes keep their current permissions and configuration files. Use a private directory for each account. Managed Codex authentication policy may affect credential storage or sign-in.

The launcher is refreshed at startup and when VS Code reports changes to installed extensions. Remote windows, Windows, and Linux are outside this release's supported scope.

## Build from source

```sh
npm ci
npm test
npm run package
```

Install the resulting VSIX using the steps above.

Press **F5** in the source checkout to open an Extension Development Host with isolated user data. Install the OpenAI Codex extension into the test host if needed.
