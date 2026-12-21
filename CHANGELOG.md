# Changelog

## 1.0.0

First stable release.

- Retired the standalone Studio. Animated lessons are authored through the assistant or MCP and played from the syllabus.
- Improved step playback and restart, equation rendering and MP4 export. Export supports 30 and 60 fps and follows real-time playback.
- Added MCP setup for Antigravity and Gemini CLI, and improved discovery of the Codex Desktop CLI on Windows.
- Removed the course Files tab. Document lessons support PDF and PowerPoint, and MCP can import a local file and attach it to a syllabus lesson.
- Defaulted course pages to the syllabus, added weekly progress indicators and improved exam answer reveal and answer-key source tracking.
- New look: every screen (lobby, course hub, canvas editor, Study for exams, AI assistant, settings) rebuilt on one design system with shared tokens, one button system and one dialog.
- Faster start: the canvas editor, Step Player, MathLive, TipTap and KaTeX load only when needed. Startup JavaScript and CSS went from about 2.3 MB to 0.6 MB.
- Smaller installers: unused native binaries and database engines are left out (Linux unpacked size 617 MB to 400 MB).
- Opening a lecture no longer saves it again, and canvas panels no longer re-render while you drag.
- Settings, Storage and data: "Clear AI history" and "Reset all" really clear the chat and the stored API keys.
- Database layer upgraded to Prisma 7 with the libSQL driver, and the SQLite settings (WAL, busy timeout, cache) now all apply.
- MCP server: 7 tools instead of 20 (one read tool, six typed write tools), one set of tool schemas, one content store that writes the JSON file and SQLite together (no separate reseed), per-course re-import for hand edits, folder mode (`npm start`) runs the bundled server, a stuck server process is now stopped for sure, and errors come back to the AI app as tool errors.
- 17 interface bugs from the first desktop test fixed.
- Installed app opens no network port: the window loads `app://studyts/` and talks to the local server over a private pipe with a per-launch token, under a strict Content Security Policy and sandbox. Your settings carry over from earlier versions. Running from a folder (`npm start`, `npx studyts`) still uses `127.0.0.1:7301`.
- Docs: new README with architecture diagrams, screenshots and short demo GIFs.

## 0.9.9

Last release before 1.0.

- Course hub: a visible "New course" button, hints for empty courses, centered add and edit dialogs, and a delete confirm that waits for you.
- Studio: free resize with Shift to lock the ratio, narration that never shortens a lesson, MP4 and JSON export with progress, a clean first frame and subtitles in the viewer.
- Canvas editor: reliable focus and caret on pages, and text formatting in the Home ribbon.
- AI assistant: a clear setup message when no key is configured.
- Hebrew: translated canvas tooltips and consistent section wording.
- Known gaps: long canvas pages do not paginate yet, and the sample Anime.js and C++ step lessons are hidden until they are converted.
