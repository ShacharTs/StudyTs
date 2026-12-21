# Connect an AI app to StudyTs by hand

Back to [Connect an AI app](CONNECT-AI-APP.md) or the [README](../README.md).

**Settings, MCP integrations, Connect** sets this up for you. Use this page only when that button fails, or when you want to see and control every line yourself. It covers **Claude Code**, **Codex**, **Antigravity**, **Gemini CLI** and experimental **Claude Desktop** setup. The same steps, with your real paths already filled in and a **Save .mcp.json** button, are inside the app: **Settings, MCP integrations, Set it up by hand**.

You will do four things:

1. Find your StudyTs program and data folder.
2. Copy a ready-made config file from [`docs/mcp-config-examples/`](mcp-config-examples/) and put your user name in it.
3. Put it where your AI client reads it.
4. Test it.

If you would rather let the AI do it, skip to [Let Claude or Codex set it up for you](#let-claude-or-codex-set-it-up-for-you).

## 1. Find your paths

StudyTs has no separate Node.js. The AI app starts the StudyTs program itself and tells it to act as Node with `ELECTRON_RUN_AS_NODE=1`. So every config has the same four parts:

| Part | What it is |
| --- | --- |
| `command` | The StudyTs program |
| `args` | The MCP server script, in the `app.asar.unpacked` folder next to the program |
| `STUDYTS_HOME` | Your data folder (courses, database) |
| `DATABASE_URL` | `file:` and the full path to `studyts.db` in that folder, always with forward slashes |

Pick the row for how you installed StudyTs. Replace `YOUR_NAME` with your user name on that computer.

| Installed with | Program (`command`) | Server script (`args`) | Data folder (`STUDYTS_HOME`) | Example files |
| --- | --- | --- | --- | --- |
| Windows installer | `C:\Users\YOUR_NAME\AppData\Local\Programs\StudyTs\StudyTs.exe` | `C:\Users\YOUR_NAME\AppData\Local\Programs\StudyTs\resources\app.asar.unpacked\dist-server\mcp\servers\studyTsServer.mjs` | `C:\Users\YOUR_NAME\AppData\Roaming\StudyTs` | [windows.mcp.json](mcp-config-examples/windows.mcp.json), [windows.codex.toml](mcp-config-examples/windows.codex.toml) |
| macOS (.dmg, dragged to Applications) | `/Applications/StudyTs.app/Contents/MacOS/StudyTs` | `/Applications/StudyTs.app/Contents/Resources/app.asar.unpacked/dist-server/mcp/servers/studyTsServer.mjs` | `/Users/YOUR_NAME/Library/Application Support/StudyTs` | [macos.mcp.json](mcp-config-examples/macos.mcp.json), [macos.codex.toml](mcp-config-examples/macos.codex.toml) |
| Linux .deb | `/opt/StudyTs/studyts` | `/opt/StudyTs/resources/app.asar.unpacked/dist-server/mcp/servers/studyTsServer.mjs` | `/home/YOUR_NAME/.local/share/studyts` | [linux-deb.mcp.json](mcp-config-examples/linux-deb.mcp.json), [linux-deb.codex.toml](mcp-config-examples/linux-deb.codex.toml) |
| Linux AppImage | The full path of your `.AppImage` file, with the single argument `--mcp`. No env block: the app finds its own data folder. | | | [linux-appimage.mcp.json](mcp-config-examples/linux-appimage.mcp.json), [linux-appimage.codex.toml](mcp-config-examples/linux-appimage.codex.toml) |
| Source folder (`npm start`) | `node` (run `npm run build` once first) | `<StudyTs folder>/dist-server/mcp/servers/studyTsServer.mjs` | The StudyTs folder | [source-folder.mcp.json](mcp-config-examples/source-folder.mcp.json), [source-folder.codex.toml](mcp-config-examples/source-folder.codex.toml) |

Things that break the connection:

- **Pointing at `app.asar` instead of `app.asar.unpacked`.** Always use the `.unpacked` folder.
- **Leaving out `ELECTRON_RUN_AS_NODE=1`** (installed app only). Without it the AI app opens a StudyTs window instead of the server.
- **A relative `DATABASE_URL`** such as `file:./studyts.db`. The AI app starts in another folder, so the path must be complete.
- **The Windows portable `.exe`.** It unpacks itself to a new temporary folder on every start, so there is no stable path. Use the installer for AI apps.
- **`npx studyts`.** Its files live in npm's cache, whose path changes. Use **Connect** in that window, or install the app.

To check the paths on your computer, open **Settings, MCP integrations, Another app, or set it up by hand** in StudyTs. It shows the same config with your real paths filled in. On Windows you can also check that both files exist in PowerShell:

```powershell
Test-Path "$env:LOCALAPPDATA\Programs\StudyTs\StudyTs.exe"
Test-Path "$env:LOCALAPPDATA\Programs\StudyTs\resources\app.asar.unpacked\dist-server\mcp\servers\studyTsServer.mjs"
```

Both lines should print `True`.

## 2. Claude Code

Choose one of the two ways.

### Way A: a file in one folder

Claude Code reads a file called `.mcp.json` in the folder where you start `claude`.

1. Copy the example file for your system (for example `windows.mcp.json`) into the folder you work in.
2. Rename it to `.mcp.json`. If that folder already has a `.mcp.json`, add the `"studyts": { ... }` block inside its `mcpServers` instead.
3. Replace `YOUR_NAME` in the file.
4. Start `claude` in that folder. It asks whether to use the `studyts` server from `.mcp.json`. Approve it.

This works only in that folder.

### Way B: a command, for every folder

This is what the **Connect** button runs. It saves the server for your user, so it works in every folder.

Windows (PowerShell, one line, `YOUR_NAME` replaced):

```powershell
claude mcp add studyts --scope user -e ELECTRON_RUN_AS_NODE=1 -e "STUDYTS_HOME=C:\Users\YOUR_NAME\AppData\Roaming\StudyTs" -e "DATABASE_URL=file:C:/Users/YOUR_NAME/AppData/Roaming/StudyTs/studyts.db" -- "C:\Users\YOUR_NAME\AppData\Local\Programs\StudyTs\StudyTs.exe" "C:\Users\YOUR_NAME\AppData\Local\Programs\StudyTs\resources\app.asar.unpacked\dist-server\mcp\servers\studyTsServer.mjs"
```

macOS:

```bash
claude mcp add studyts --scope user \
  -e ELECTRON_RUN_AS_NODE=1 \
  -e "STUDYTS_HOME=$HOME/Library/Application Support/StudyTs" \
  -e "DATABASE_URL=file:$HOME/Library/Application Support/StudyTs/studyts.db" \
  -- /Applications/StudyTs.app/Contents/MacOS/StudyTs \
  /Applications/StudyTs.app/Contents/Resources/app.asar.unpacked/dist-server/mcp/servers/studyTsServer.mjs
```

Linux (.deb):

```bash
claude mcp add studyts --scope user \
  -e ELECTRON_RUN_AS_NODE=1 \
  -e "STUDYTS_HOME=$HOME/.local/share/studyts" \
  -e "DATABASE_URL=file:$HOME/.local/share/studyts/studyts.db" \
  -- /opt/StudyTs/studyts \
  /opt/StudyTs/resources/app.asar.unpacked/dist-server/mcp/servers/studyTsServer.mjs
```

Linux (AppImage), with your real file path:

```bash
claude mcp add studyts --scope user -- "$HOME/Applications/StudyTs-1.0.0-linux-x86_64.AppImage" --mcp
```

Keep the order: the name `studyts` comes right after `add`, before any `-e`, and `--` comes before the program. If Claude Code says the name already exists, remove the old one first with `claude mcp remove studyts --scope user`.

On macOS and Linux you can also load an example file directly (needs `jq`):

```bash
claude mcp add-json studyts "$(jq -c .mcpServers.studyts macos.mcp.json)" --scope user
```

### Test Claude Code

1. In a terminal run `claude mcp list`. The `studyts` line should end with **Connected**. If it says **Failed**, run `claude mcp get studyts` and compare the command, args and environment with the table above.
2. Start a **new** `claude` session (servers load when a session starts) and type `/mcp`. `studyts` should be listed with 9 tools.
3. Ask: *"Use the studyts_read tool with what: courses and list my StudyTs courses."* You should see your course names.

## 3. Codex

Codex keeps its servers in one file:

| System | File |
| --- | --- |
| Windows | `C:\Users\YOUR_NAME\.codex\config.toml` |
| macOS and Linux | `~/.codex/config.toml` |

If you set `CODEX_HOME`, the file is `config.toml` in that folder instead.

1. Open the file in a text editor (create the `.codex` folder and the file if they do not exist). Save a copy first.
2. If it already has a `[mcp_servers.studyts]` section, delete that section and its `[mcp_servers.studyts.env]` section.
3. Paste the whole content of the example for your system (for example `windows.codex.toml`) at the end of the file.
4. Replace `YOUR_NAME`. On Windows keep the doubled backslashes (`\\`): TOML needs them inside quotes.
5. Save, and start a new Codex session.

Or use the command, which writes the same section (Windows example, one line):

```powershell
codex mcp add studyts --env ELECTRON_RUN_AS_NODE=1 --env "STUDYTS_HOME=C:\Users\YOUR_NAME\AppData\Roaming\StudyTs" --env "DATABASE_URL=file:C:/Users/YOUR_NAME/AppData/Roaming/StudyTs/studyts.db" -- "C:\Users\YOUR_NAME\AppData\Local\Programs\StudyTs\StudyTs.exe" "C:\Users\YOUR_NAME\AppData\Local\Programs\StudyTs\resources\app.asar.unpacked\dist-server\mcp\servers\studyTsServer.mjs"
```

On macOS and Linux use the same command as Claude Code's Way B, with `codex` in place of `claude`, `--env` in place of `-e`, and no `--scope user`.

### Test Codex

1. Run `codex mcp list`. `studyts` should be listed with the StudyTs program as its command.
2. Start a new `codex` session and type `/mcp`. `studyts` should show its 9 tools.
3. Ask: *"Use the studyts_read tool with what: courses and list my StudyTs courses."*

## Antigravity

In **Settings → MCP integrations → Set it up by hand**, choose **Antigravity** and copy the JSON. Merge its `mcpServers.studyts` entry into `~/.gemini/config/mcp_config.json` (on Windows, `%USERPROFILE%\.gemini\config\mcp_config.json`) alongside existing entries. Restart Antigravity or refresh its MCP servers and ask it to list your StudyTs courses.

## Gemini CLI

In StudyTs, open Settings, then the MCP connection panel. Copy the JSON under **Another MCP app**. Merge its `mcpServers.studyts` entry into `~/.gemini/settings.json` (on Windows, `%USERPROFILE%\.gemini\settings.json`). Keep the existing settings and other servers. Start Gemini CLI again and use `/mcp list` to check the connection.

## Claude Desktop

StudyTs has not been tested with Claude Desktop, so it is not one of the supported apps. On Windows and macOS, **Settings, MCP integrations** has a **Claude Desktop (experimental)** row that writes the entry for you, and the guide has a **Claude Desktop** tab. If you want to try it by hand:

1. Quit Claude Desktop completely.
2. Open its config file (or **Settings, Developer, Edit Config** inside Claude Desktop): Windows `%APPDATA%\Claude\claude_desktop_config.json`, macOS `~/Library/Application Support/Claude/claude_desktop_config.json`. Save a copy first.
3. Add the `studyts` block from the **Claude Code, Way A** file above inside `mcpServers` (keep your other servers), save, and start Claude Desktop again.
4. In **Settings, Developer**, `studyts` should be listed as running. If it fails, the log of Claude Desktop (`mcp-server-studyts.log`) says why.

The Connect button keeps your other servers and settings and saves `claude_desktop_config.json.studyts.bak` next to the file. A Microsoft Store install of Claude Desktop may keep its config in a different folder; use **Edit Config** inside the app to open the right one.

## Let Claude or Codex set it up for you

Open Claude Code or Codex in any folder and paste this prompt. It tells the AI exactly what to write, so it does not have to guess.

```text
Connect the StudyTs MCP server to yourself, for my user (all folders).

1. Find which StudyTs I have, checking in this order, and tell me what you found:
   - Windows installer: %LOCALAPPDATA%\Programs\StudyTs\StudyTs.exe
   - macOS: /Applications/StudyTs.app/Contents/MacOS/StudyTs
   - Linux .deb: /opt/StudyTs/studyts
   - Linux AppImage: a StudyTs*.AppImage file (ask me where if you cannot find it)
   If none exists, stop and tell me.
2. The server script is <install folder>/resources/app.asar.unpacked/dist-server/mcp/servers/studyTsServer.mjs
   (macOS: /Applications/StudyTs.app/Contents/Resources/app.asar.unpacked/dist-server/mcp/servers/studyTsServer.mjs).
   Check that it exists. Never use a path inside app.asar itself, only app.asar.unpacked.
3. The data folder is: Windows %APPDATA%\StudyTs, macOS ~/Library/Application Support/StudyTs,
   Linux ~/.local/share/studyts. Use the full path, no ~ or %VARS%.
4. Register a stdio server named "studyts":
   - command: the StudyTs program
   - args: [the server script]
   - env: ELECTRON_RUN_AS_NODE=1, STUDYTS_HOME=<data folder>,
     DATABASE_URL=file:<data folder>/studyts.db written with forward slashes
   For an AppImage instead: command = the .AppImage path, args = ["--mcp"], no env.
   If you are Claude Code: remove any old entry with `claude mcp remove studyts --scope user`,
   then `claude mcp add studyts --scope user -e ... -- <program> <script>` (name before -e, -- before the program).
   If you are Codex: back up ~/.codex/config.toml, replace any [mcp_servers.studyts] and
   [mcp_servers.studyts.env] sections with the new ones (or use `codex mcp add studyts --env ... -- <program> <script>`).
   Do not change any other server or setting.
5. Show me the final entry, then run `claude mcp list` or `codex mcp list` and show me the studyts line.
6. Tell me to start a new session and ask "list my StudyTs courses" to finish the test.
```

The guide in this page and the example files are the reference the prompt is based on, so if the AI gets something wrong, compare its entry with them.

## Still not working

- **Look at the log.** The server writes `.logs/mcp.log` in your data folder. A line there means the server started; an error line says why it stopped.
- **The AI sees no courses but connects.** Its `STUDYTS_HOME` points at a different folder than the app uses. Compare it with **Data folder AI apps will use** in **Settings, MCP integrations**, or press **Fix: point to this app** in **Settings, MCP integrations**.
- **You moved or reinstalled StudyTs.** The paths changed; write the entry again.
- **StudyTs is open at the same time.** That is fine. The app and the AI share the same data folder safely.
