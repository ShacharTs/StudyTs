# How to add things to StudyTs

Short guides for the most common contributions. Each one names the files to touch, shows a minimal example, and says how to check the result. Read [CONTRIBUTING.md](../../CONTRIBUTING.md) first for the house rules and the setup.

| I want to add… | Guide |
| --- | --- |
| A shape to the lecture canvas | [Canvas shape](add-canvas-shape.md) |
| A tool that AI apps can call through MCP | [MCP tool](add-mcp-tool.md) |
| An option in Settings | [Settings option](add-setting.md) |
| A language | [Translating StudyTs](../translating.md). Run `npm run i18n:new <code>`, translate, then `npm run i18n:check` |

## Checks you can run in the public repository

The public repository has no `test/` folder, so `npm test` does not exist here. Use these checks instead:

1. `npm run typecheck`: must print nothing.
2. `npm run dev`, then open http://localhost:7300 and try the change in light and dark theme, and in English and Hebrew (right to left).
3. For a server or MCP change: `npm run setup` once, then `npm run build` and `npm run prod:smoke`. The smoke test starts the built app and checks that the built MCP server lists its tools.

The maintainer runs the full gates (lint, tests, audits) when your pull request is brought into the development repository.
