# Install StudyTs

Back to the [README](../README.md).

There are two ways to run StudyTs. Pick one.

| | Way 1: Installer | Way 2: Run from a folder |
| --- | --- | --- |
| Best for | Most people. Works like any other app. | Developers, or a quick try on a PC you do not want to install on. |
| Needs | Nothing. No Node.js, Git or terminal. | Node.js 22.12 or newer ([nodejs.org](https://nodejs.org)). Windows users need it installed first. |
| Start | Desktop shortcut or app menu | `studyts.cmd` (Windows), `./studyts`, or `npm start` |
| Updates | Built in (see [Updates](#updates)) | Built in when started with `studyts` or `npm start` |
| Remove | Uninstall like any app | Delete the folder |

## Way 1: Installer

Download the installer for your system from the [latest release](https://github.com/ShacharTs/StudyTs/releases/latest).

| System | File to download |
| --- | --- |
| Windows 10 or 11 | `StudyTs-Setup-<version>-x64.exe` (or `StudyTs-Portable-<version>-x64.exe`, no install) |
| macOS, Apple Silicon (M1 or newer) | `StudyTs-<version>-mac-arm64.dmg` |
| macOS, Intel | `StudyTs-<version>-mac-x64.dmg` |
| Linux | `StudyTs-<version>-linux-x86_64.AppImage`, or the `.deb` for Debian and Ubuntu |

The app is not code-signed yet (a signing certificate costs money), so each system asks you to confirm once. The steps below show how.

### Windows

1. Download `StudyTs-Setup-<version>-x64.exe`.
2. Double-click it. If Windows shows a blue **Windows protected your PC** screen, click **More info**, then **Run anyway**.
3. The installer needs no administrator rights. It installs for your user only, adds a desktop shortcut and a Start menu entry, and starts StudyTs.
4. Open StudyTs from the shortcut at any time.

The **Portable** exe runs without installing. Put it anywhere, double-click it, and use the same **More info**, **Run anyway** step. Before the first launch and after replacing it with a newer version, run the portable executable with `--migrate-db` from a terminal. This is the easiest way to try StudyTs on a PC temporarily: delete the exe when you are done. Your courses stay in `%APPDATA%\StudyTs` until you delete that folder too.

To remove the installed app, open **Settings, Apps**, find StudyTs and click **Uninstall**. Your data stays in `%APPDATA%\StudyTs` by default. You can independently delete logs, cache, courses and study data, or settings and AI keys. The uninstaller can save a ZIP first and remove StudyTs entries from AI apps. Close StudyTs and any AI apps using its MCP server before backing up or deleting courses.

### macOS

1. Check your chip: Apple menu, **About This Mac**. **Apple M1, M2, M3 or newer** needs the `arm64` file. **Intel** needs the `x64` file.
2. Open the `.dmg` and drag **StudyTs** into **Applications**.
3. The first time, do not double-click. Right-click (or Control-click) **StudyTs** in Applications, choose **Open**, then **Open** again.
4. If macOS says the app is **damaged** or cannot be opened, open Terminal and run this once, then try step 3 again:

   ```bash
   xattr -dr com.apple.quarantine /Applications/StudyTs.app
   ```

Before the first launch and after replacing the app with a newer version, close StudyTs and connected AI apps and run:

```bash
/Applications/StudyTs.app/Contents/MacOS/StudyTs --migrate-db
```

To remove the app, drag it from Applications to the Bin. Your courses stay in `~/Library/Application Support/StudyTs`.

### Linux

**AppImage** (works on most distributions):

```bash
chmod +x StudyTs-*-linux-x86_64.AppImage
./StudyTs-*-linux-x86_64.AppImage --migrate-db
./StudyTs-*-linux-x86_64.AppImage
```

On Ubuntu 22.04 and newer the AppImage needs FUSE 2: `sudo apt install libfuse2`. You can also double-click the file after allowing it to run as a program in your file manager.

**Debian and Ubuntu package:**

```bash
sudo apt install ./StudyTs-*-linux.deb
/opt/StudyTs/studyts --migrate-db
```

Run the AppImage or installed binary with `--migrate-db` again after upgrading, with StudyTs and connected AI apps closed. Then start **StudyTs** from your application menu. To remove it: `sudo apt remove studyts`.

Your courses live in `~/.local/share/studyts` (or `$XDG_DATA_HOME/studyts`).

## Way 2: Run from a folder

Download the code once: [Download ZIP](https://github.com/ShacharTs/StudyTs/archive/refs/heads/main.zip) and unzip it, or use Git:

```bash
git clone https://github.com/ShacharTs/StudyTs.git
cd StudyTs
```

Run `npm install` and `npm run setup` once in the checkout. Then start it:

| System | Command |
| --- | --- |
| Windows | Install Node.js 22.12 or newer from [nodejs.org](https://nodejs.org). Then double-click **`studyts.cmd`** in the folder, or run `studyts` in a terminal. It builds the app if needed, starts it and opens your browser. |
| macOS and Linux | `./studyts` in a terminal. Install [Node.js](https://nodejs.org) 22.12 or newer first. |
| Any system, step by step | `npm install`, then `npm run setup`, then `npm start` |

The app opens at `http://127.0.0.1:7301`. Stop it with `npm stop`, or close the terminal window.

The first start takes a few minutes while it installs and builds. Later starts are faster.

**Your data stays in the folder.** Courses are in `data/`, API keys in `.secrets/`, and the database in `prisma/studyts.db`. Nothing is installed on the PC except Node.js, so deleting the folder removes StudyTs. Set `STUDYTS_HOME` to keep the data somewhere else.

## First start

StudyTs checks that the database already exists and has the required migrations before opening. For `npx studyts`, run `npx studyts --migrate-db` once and after upgrading. A fresh install has no courses: create one with **Edit, Add course**, or use **Import archive**.

## Updates

| How you run it | How it updates |
| --- | --- |
| Windows installer, Linux AppImage | The app checks for new versions, shows a banner, and **Update and restart** installs it. Your data is kept. |
| macOS, Windows portable, Linux `.deb` | The app shows a banner with **Download update**. Download the new file from the releases page and install it over the old one. Your data is kept. |
| Folder (`studyts.cmd`, `./studyts`, `npm start`) | The banner's **Update and restart** downloads the new version into the folder and restarts. With a Git clone you can also run `git pull`. |

If a release was published without its update files, the installed app still shows the banner, with a link to download the new version by hand.

The Windows installer and folder updater apply database migrations during the upgrade. After a manual Git update, close StudyTs and connected AI apps and run `npm run db:migrate`. Uninstalling keeps data by default.

Use **Settings, Updates, Check for updates** to check at any time. If a check fails, the reason is shown there. The installed app also writes it to `desktop.log` in the logs folder (Settings → Logs → Desktop app).

## Where your data is

| How you run it | Folder |
| --- | --- |
| Installer on Windows | `%APPDATA%\StudyTs` |
| Installer on macOS | `~/Library/Application Support/StudyTs` |
| Installer on Linux | `~/.local/share/studyts` |
| Folder (`studyts.cmd` and others) | The StudyTs folder itself |

It holds your courses (`data/`), the database, saved API keys (`.secrets/`) and logs (`.logs/`). Back up that folder to back up everything.

## Troubleshooting

- **The window does not open.** Look at `.logs` in the data folder above. `desktop.log` shows how far the start got; the newest `run-*.log` file shows what the server did.
- **Reporting a bug.** Open **Settings, Logs & diagnostics** and press **Copy diagnostics**, then paste it into the report. Keys and your home folder are hidden.
- **A course disappears after you create it.** Update to 0.9.5 or newer. Older builds could drop a new course on the next automatic reload.
- **Port 7301 is busy** (running from a folder with `npm start` or `npx studyts`). Close the other StudyTs window or the program using that port. The installed app uses a private pipe for the UI and an ephemeral loopback port for MCP.
- **Update check failed.** Open **Settings, Updates**. It shows the reason, for example no internet or no installer files on the latest release.

