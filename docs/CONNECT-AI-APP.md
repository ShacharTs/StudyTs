# Connect an AI app (MCP)

Back to the [README](../README.md).

StudyTs includes an MCP server named `studyts`. The app provides setup for **Claude Code**, **Codex**, **Antigravity** and **Gemini CLI**. The MCP server runs locally. Connected clients can read and edit StudyTs data through the tools you allow them to call. Open StudyTs while using its tools so the MCP client can reach the database broker.

How you connect depends on how you run StudyTs. The easiest way works for both: open StudyTs, then **Settings → MCP integrations**.

## The easy way (both ways of running)

**Claude Code** has its own row. It shows **Connected globally**, **Not registered**, or **Claude Code not found**. **Connect to Claude Code** registers `studyts` for your user (`claude mcp add --scope user`), so it works in every folder; **Disconnect** removes it. Claude Code loads servers when a session starts, so open a new `claude` session afterwards and run `/mcp` (or `claude mcp list` in a terminal) to check.

**Codex** has the row below it. **Add to Codex** runs `codex mcp add`, which writes the `studyts` entry into `~/.codex/config.toml`. Start a new Codex session and type `/mcp` to check. On Windows, StudyTs also searches the Codex Desktop installation for the CLI when it is missing from `PATH`.

**Antigravity** and **Gemini CLI** have their own buttons. With your confirmation, StudyTs adds the `studyts` entry to the corresponding config file. Restart the client or reload its MCP servers and check for `studyts`.

On Windows and macOS there is also an experimental **Claude Desktop** row. It is not tested yet, so it is not a supported app; see [Claude Desktop (experimental)](MCP-MANUAL-SETUP.md).

The connection buttons test the server before they write anything, and show **Fix: point to this app** when a saved entry starts another copy of StudyTs or opens another data folder.

**If Connect does not work**, open **Set it up by hand** at the bottom of the same panel. Choose your client for steps and config examples with your local paths filled in. See [manual setup](MCP-MANUAL-SETUP.md) for client-specific config files and connection checks.

## If you run StudyTs from its folder

You have the source folder, so there are two more options.

**Claude Code, in the StudyTs folder.** The folder contains a `.mcp.json` file. Open a terminal in the StudyTs folder and start `claude`. It offers to enable the `studyts-mcp` server. Approve it, and run `/mcp` to check that it is connected. This needs no setup beyond `npm install` (`npm install` does this once).

**Codex, or Claude Code outside the folder.** Build once (`npm run build`), then point the app at the built server. Replace the folder with the real location of StudyTs:

```json
{
  "mcpServers": {
    "studyts": {
      "command": "node",
      "args": ["C:\\StudyTs\\dist-server\\mcp\\servers\\studyTsServer.mjs"],
      "env": {
        "STUDYTS_HOME": "C:\\StudyTs",
        "DATABASE_URL": "file:C:/StudyTs/prisma/studyts.db"
      }
    }
  }
}
```

On macOS and Linux use forward slashes, for example `/home/you/StudyTs/dist-server/mcp/servers/studyTsServer.mjs`.

## If you use the installer

The installed app has no separate Node.js, so it starts the server with its own program and one extra setting, `ELECTRON_RUN_AS_NODE`. The easy way above writes this for you. If it fails, or you want to write it yourself, follow **[Connect Claude Code or Codex by hand](MCP-MANUAL-SETUP.md)**: it has the paths for Windows, macOS and Linux, ready-made config files in [`mcp-config-examples/`](mcp-config-examples/), how to test the connection, and a prompt that lets Claude or Codex set it up for you.

On Windows, with `<you>` replaced by your user name:

```json
{
  "mcpServers": {
    "studyts": {
      "command": "C:\\Users\\<you>\\AppData\\Local\\Programs\\StudyTs\\StudyTs.exe",
      "args": ["C:\\Users\\<you>\\AppData\\Local\\Programs\\StudyTs\\resources\\app.asar.unpacked\\dist-server\\mcp\\servers\\studyTsServer.mjs"],
      "env": {
        "ELECTRON_RUN_AS_NODE": "1",
        "STUDYTS_HOME": "C:\\Users\\<you>\\AppData\\Roaming\\StudyTs",
        "DATABASE_URL": "file:C:/Users/<you>/AppData/Roaming/StudyTs/studyts.db"
      }
    }
  }
}
```

If you reinstall the app in a different place, or move it, open the panel again and re-copy the config, because the paths change. **Open MCP server folder** in the same panel shows where the script is now.

## Tools the AI gets

- `studyts_read`: the one read tool. Pass `what`: `courses`, `course_files`, `attachment`, `lectures`, `tables`, `sql` (read-only `SELECT`), `exam_banks`, `unanswered_questions`, `exam_source`, `notebooks`, `search_notes`, or `guide` (how to write an animated lecture)
- `upsert_course`: creates a course, or (with a `lecture` entry) adds a lecture to its list
- `upsert_lecture`: creates or updates a lecture: its `content` and/or canvas `scene`, a `patch` (scene ops that change specific blocks without resending the page), and/or a network `topology` diagram
- `upsert_animated_lecture`: writes a step-player lecture
- `import_course_file`: imports a file from a local path into the course and returns its asset path
- `add_lesson`: creates or updates a syllabus entry and can attach the imported file
- `upsert_note`: saves a note to a notebook
- `add_exam_questions`: saves a new question bank (`filename` + `subject`), or appends questions to a course (study for exams)
- `update_question`: sets an AI answer, attaches a figure, or sets the student's marks on one question

