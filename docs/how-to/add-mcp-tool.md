# How to add an MCP tool

StudyTs runs an MCP server (stdio) so AI apps such as Claude Code and Codex can read and write your courses. The in-app assistant calls the same handlers, so a tool you add works in both places.

Keep tools few. Each tool's schema is sent to the AI with every request, so a long description costs tokens for every user. Prefer one new value in an existing tool over a new tool, and keep descriptions to one or two short sentences.

## Files to touch

| File | What to change |
| --- | --- |
| `server/mcp/servers/<name>Tools.ts` | Define the schema once: an exported array of `McpToolDefinition` with `name`, `description` and `inputSchema`. Create the file for a new group of tools |
| `server/mcp/servers/studyTsHandlers.ts` | Spread your array into `STUDYTS_TOOLS`, and add a handler under the tool's name in the object returned by `createStudyTsHandlers` |

Never copy a schema into a handler or server file. The schema lives in the `*Tools.ts` file, and the handler lives in `studyTsHandlers.ts`.

To add a value to the existing read tool instead, extend the `what` enum and its description in `READ_TOOLS` in `server/mcp/servers/readTools.ts`, then add the matching source to the object passed to `createReadTool`.

## Minimal example

A new tool `count_courses` in `server/mcp/servers/statsTools.ts`:

```ts
import type { McpToolDefinition } from './BaseMcpServer.js';

export const STATS_TOOLS: McpToolDefinition[] = [
  {
    name: 'count_courses',
    description: 'Counts the courses in the database. No arguments.',
    inputSchema: { type: 'object', properties: {} },
  },
];
```

In `studyTsHandlers.ts`, import it, add it to `STUDYTS_TOOLS`, and add a handler in the object that `createStudyTsHandlers` returns. The handler gets the Prisma client as `prisma`:

```ts
import { STATS_TOOLS } from './statsTools.js';

export const STUDYTS_TOOLS: McpToolDefinition[] = [
  ...READ_TOOLS,
  ...EXAM_TOOLS,
  ...NOTEBOOK_TOOLS,
  ...COURSE_AUTHOR_TOOLS,
  ...STATS_TOOLS,
];

// inside the object returned by createStudyTsHandlers:
count_courses: async () => ({ count: await prisma.course.count() }),
```

Check the model names in `prisma/schema.prisma` before you write a query. `Course` is a model there, and a lecture (`Topic`) is linked to its course through `Week`.

## How to check it

1. `npm run typecheck`.
2. `npm run build`, then `npm run setup` once and `npm run prod:smoke`. The smoke test checks that the built MCP server lists the tools.
3. Connect an AI app (see [CONNECT-AI-APP.md](../CONNECT-AI-APP.md)), or run the server directly with `npx tsx server/mcp/servers/studyTsServer.ts` and ask for `tools/list`. Your tool must appear with its description.
4. Call the tool with valid and invalid arguments. An invalid call must return an error message, not crash the server.
5. Note the new schema size. A tool description over a few sentences is a sign to shorten it.
