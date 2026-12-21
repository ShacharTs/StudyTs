# Contributing to StudyTs

Thanks for wanting to help. StudyTs is a desktop study app (React, Express, Prisma/SQLite, Electron) and contributions of any size are welcome: a typo fix, a translation, a bug fix or a new feature.

This guide tells you how to run the code, where things live, the house rules, and what happens to your pull request.

- [Ways to contribute](#ways-to-contribute)
- [Set up in 5 commands](#set-up-in-5-commands)
- [Repository map](#repository-map)
- [House rules](#house-rules)
- [Making and sending a change](#making-and-sending-a-change)
- [How your pull request is checked](#how-your-pull-request-is-checked)
- [Help for AI-assisted work](#help-for-ai-assisted-work)

## Ways to contribute

| I want to… | Start here |
| --- | --- |
| Report a bug or ask for a feature | [Open an issue](https://github.com/ShacharTs/StudyTs/issues/new/choose) and pick a form |
| Report a security problem | Read [SECURITY.md](SECURITY.md), then open an issue |
| Add a language | Run `npm run i18n:new <code>`, translate the values, run `npm run i18n:check`, send a PR. Full steps in [docs/translating.md](docs/translating.md) |
| Add a canvas shape, an MCP tool or a Settings option | [How-to guides](docs/how-to/README.md), one page per feature with the files to touch and how to check |
| Fix a typo or improve the docs | Edit the file and send a PR, no setup needed |
| Fix a bug or add a feature | Follow this guide. For anything bigger than a small fix, open an issue first so we agree on the approach before you spend time |

Questions are welcome as issues too. Label them "question" if you can.

## Set up in 5 commands

You need **Node.js 22.12 or newer** and npm. Nothing else is installed globally.

```bash
git clone https://github.com/<your-username>/StudyTs.git   # your fork
cd StudyTs
ELECTRON_SKIP_BINARY_DOWNLOAD=1 npm install                # skips the ~100 MB Electron download
npm run dev                                                # creates .env, prepares the database, starts everything
# open http://localhost:7300  (the API runs on 7301)
```

- `ELECTRON_SKIP_BINARY_DOWNLOAD=1` is only a shortcut. You do not need the Electron binary to work on the web UI or the server. Drop it if you want to run the desktop shell with `npm run desktop:dev`.
- On first run the app creates a `.env` file from `.env.example`. You do not need an AI key to develop. Add one in Settings only if you work on the AI assistant.
- Stop with `Ctrl+C` or `npm run stop:dev`.
- Your own courses live in `data/` (JSON files, created on first run) and in the local SQLite database. Both are ignored by git.

Useful commands in a fresh clone:

| Command | What it does |
| --- | --- |
| `npm run dev` | Vite (7300) and the server (7301) with hot reload |
| `npm run typecheck` | `tsc --noEmit`. Run this before every commit |
| `npm run build` | Type-check, build the UI and bundle the server and MCP server |
| `npm run i18n:check` | Check a language pack for missing keys and broken placeholders |
| `npm run prod:smoke` | Start the built app and check that it answers. Run `npm run setup` once first |
| `npm run desktop:dev` | Run the Electron desktop shell from source |

## Repository map

| Path | What is in it |
| --- | --- |
| `src/components/` | Screens, and the shared UI kit in `src/components/designNext/ui/` (Button, TextField, Menu, AppDialog…) |
| `src/canvasEditor/` and `src/canvasStore/` | The lecture canvas: editor UI, and the document model, commands and autosave (Zustand) |
| `src/engine/` | Animated lesson player, LaTeX, video export |
| `src/ai/` | The in-app AI assistant: chat loop, tools, prompts |
| `src/core/` | Shared types, validation, API client, theme. `src/core/shared/` holds small helpers used everywhere |
| `src/i18n/` and `locales/` | Built-in English and Hebrew strings, and drop-in language packs |
| `server/routes/` | REST endpoints under `/api` |
| `server/mcp/servers/` | The MCP server that lets AI apps read and write your courses. Tool schemas are defined in `*Tools.ts` |
| `server/utils/` | Content store (writes both JSON and SQLite), file watcher, atomic writes |
| `prisma/` | Database schema, migrations, import from `data/` to SQLite, seed |
| `electron/` | Desktop shell: main process, preload, updater |
| `docs/` | Install guide, MCP guide, how-to guides |

See the [MCP connection guide](docs/CONNECT-AI-APP.md) for the local server and client setup.

## House rules

These rules keep the code small and consistent. A pull request that breaks one will be asked to change, so it is faster to follow them from the start.

1. **Files stay under 500 lines.** If a file grows past that, split it by responsibility (a hook, a helper, a sub-component) instead of squeezing lines.
2. **One component, one folder entry, one CSS Module.** Style with `*.module.css` next to the component. Do not use inline `style={{…}}` or hard-coded colors, spacing or font sizes. Use the design tokens (CSS variables) instead.
3. **Use the shared UI kit.** Buttons, fields, menus, toggles and pills come from `src/components/designNext/ui/`. Do not write a raw `<button>` styled by hand.
4. **There is exactly one dialog.** Use `AppDialog` (with `AppDialogTitle`) for every modal. Do not add a second modal shell or a motion library. Animate with CSS.
5. **Reuse the shared helpers, do not copy them.** `errorMessage`, `isRecord`, `clamp` and `textOf` live in `src/core/shared/valueHelpers.ts`. Atomic file writes use `server/utils/atomicWrite.ts`. PDF.js loads through `src/core/loadPdfjs.ts`. If you need a new tiny helper that two places share, add it to the shared module.
6. **Define each MCP tool schema once**, in the matching `server/mcp/servers/*Tools.ts` file. Never copy a schema into a server or handler file.
7. **Canvas components subscribe narrowly.** Select only the fields you need with a small selector (or `useShallow`). Never subscribe to the whole store or to the whole `doc`, because every change would re-render the canvas.
8. **Keep the startup bundle small.** The canvas editor, lesson player, side panels, TipTap, MathLive and anime.js load lazily. Do not import them statically from code that runs at startup.
9. **Every user-visible string is translated.** Add the key to the English and Hebrew dictionaries in `src/i18n/`. No text hard-coded in components.
10. **Scene saves go through the canvas commands.** Do not write to the saved lecture from an effect. Opening a lecture must never save it.
11. **Comments explain why, not history.** Do not leave commented-out code, `console.log`, or TODOs without an issue.
12. **Never read or write user data from the front end directly.** Go through the server API.

If you are unsure where something belongs, look for the closest existing feature and copy its shape.

## Making and sending a change

1. **Fork** the repository and create a branch from `main`, for example `fix/table-resize` or `feat/spanish-pack`.
2. Make your change. Keep it focused: one topic per pull request.
3. Run `npm run typecheck` and `npm run build`. If you touched the server, also run `npm run setup` once and then `npm run prod:smoke`.
4. Try it in the app yourself, in light and dark theme, and in English and Hebrew (right to left) if you changed any UI.
5. Commit with a [Conventional Commits](https://www.conventionalcommits.org) subject: `type(scope): what and why`, where type is one of `feat`, `fix`, `refactor`, `chore`, `docs`, `test`, `perf`, `style`. Example: `fix(canvas): keep table width after undo`.
6. Push to your fork and open a pull request against `main`. Fill in the template: what changed, why, and how you checked it. Add screenshots for UI changes.

## How your pull request is checked

This public repository contains the release source only. The full test suite (over 6,000 tests), the linter and the code-health audits live in the maintainer's development repository, so you will not find a `test/` folder here and `npm test` is not available.

What that means for you:

- **You** run `typecheck`, `build` and your own manual check, and describe them in the PR.
- **The maintainer** brings your change into the development repository and runs the full gates there: type check, lint, import cycles, file-size and hard-coded-value audits, tests and the production build. If something fails, you get a comment saying exactly what to change, or the maintainer fixes it and tells you.
- Your authorship is kept. Accepted changes come back to this repository in the next release.
- If your change needs tests, say what behavior should be covered. The maintainer will add the tests, or help you write them.

Reviews usually take a few days. A small, focused PR with a clear description is the fastest way to a merge.

## Help for AI-assisted work

If you use an AI coding tool, these files explain the project to it:

- `.mcp.json` registers the StudyTs MCP server for AI apps that read it.
- [docs/INSTALL.md](docs/INSTALL.md) and [docs/CONNECT-AI-APP.md](docs/CONNECT-AI-APP.md) explain installing and connecting an AI app to StudyTs.

You are responsible for AI-generated changes in the same way as hand-written ones: read the diff, run the checks, and follow the house rules above.

## Code of conduct

By taking part you agree to follow the [Code of Conduct](CODE_OF_CONDUCT.md).

## License

Contributions are released under the project's [MIT license](LICENSE).
