<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="asset/studyts-logo.svg">
    <source media="(prefers-color-scheme: light)" srcset="asset/studyts-logo-light.svg">
    <img src="asset/studyts-logo-light.svg" alt="StudyTs logo" width="300">
  </picture>
</p>

<h3 align="center">A desktop study app for computer science courses.<br/>Canvas lectures, animated step lessons, exam practice and a built-in MCP server for AI tools.</h3>

<p align="center">
  <a href="https://www.typescriptlang.org"><img src="https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white" alt="TypeScript" /></a>
  <a href="https://react.dev"><img src="https://img.shields.io/badge/React-18-61DAFB?logo=react&logoColor=black" alt="React 18" /></a>
  <a href="https://www.electronjs.org"><img src="https://img.shields.io/badge/Electron-45-47848F?logo=electron&logoColor=white" alt="Electron" /></a>
  <a href="https://expressjs.com"><img src="https://img.shields.io/badge/Express-4-000000?logo=express&logoColor=white" alt="Express" /></a>
  <a href="https://www.prisma.io"><img src="https://img.shields.io/badge/Prisma-7-2D3748?logo=prisma&logoColor=white" alt="Prisma 7" /></a>
  <a href="https://www.sqlite.org"><img src="https://img.shields.io/badge/SQLite-local-003B57?logo=sqlite&logoColor=white" alt="SQLite" /></a>
  <a href="https://modelcontextprotocol.io"><img src="https://img.shields.io/badge/MCP-stdio-8A2BE2" alt="MCP" /></a>
  <a href="https://nodejs.org"><img src="https://img.shields.io/badge/Node.js-%3E%3D22.12-339933?logo=node.js&logoColor=white" alt="Node.js" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-blue.svg" alt="License: MIT" /></a>
</p>

<p align="center">
  <a href="docs/images/showcase/studyts-showcase.mp4"><img src="docs/images/showcase/studyts-showcase.gif" alt="StudyTs showcase: animated computer science lessons made by AI tools through the StudyTs MCP server" width="800"></a>
  <br/>
  <sub><a href="docs/images/showcase/studyts-showcase.mp4">Watch the full showcase video (32 s, with sound)</a></sub>
</p>

## StudyTs MCP

StudyTs is a desktop app for computer science courses. Its built-in **Model Context Protocol (MCP)** server lets Codex, Claude Code, Antigravity and Gemini CLI work with your StudyTs courses. Ask a connected AI to write a lecture, animate an algorithm or build a question bank from past exams.

[Download StudyTs](https://github.com/ShacharTs/StudyTs/releases/latest) · [Connect an AI app](#connect-an-ai-app) · [What's new in 1.0.0](CHANGELOG.md#100)

## Claude, Codex and Gemini MCP Output

| | |
| :---: | :---: |
| [![AWS request flow through API Gateway, Lambda and DynamoDB](docs/images/demos/amazon-serverless-uml.gif)](docs/images/demos/amazon-serverless-uml.mp4) | [![Adjacent elements swap alongside the Python implementation](docs/images/demos/bubble-sort-animated.gif)](docs/images/demos/bubble-sort-animated.mp4) |
| [![A drawing of K4 is rearranged to remove crossings](docs/images/demos/planar-graphs-animation.gif)](docs/images/demos/planar-graphs-animation.mp4) | [![A compatibility matrix shows which literals can share a clique](docs/images/demos/polynomial-reduction.gif)](docs/images/demos/polynomial-reduction.mp4) |

## Inside StudyTs

| Courses and syllabus | Canvas editor |
| :---: | :---: |
| ![A course syllabus with lecture rows and weekly progress](docs/images/course-hub.png) | ![A lecture canvas with styled notes and a networking diagram](docs/images/canvas-editor.png) |
| **Course lobby** | **Exam practice** |
| ![The course lobby with a list of courses](docs/images/lobby.png) | ![An exam question open beside its question bank](docs/images/study-question-bank.png) |
| **AI assistant** | **Practice overview** |
| ![The AI assistant panel next to the lecture canvas](docs/images/ai-assistant.png) | ![The exam practice dashboard with sessions and progress](docs/images/study-overview.png) |

## Connect an AI app

1. Install StudyTs for Windows, macOS or Linux and leave it open. [Installation guide](docs/INSTALL.md)
2. Open **Settings → MCP integrations** and choose Codex, Claude Code, Antigravity or Gemini CLI. [Manual setup](docs/MCP-MANUAL-SETUP.md)
3. Start a fresh session in your AI app and try asking it to **list my StudyTs courses**.

Try a follow-up such as *Create a step-by-step Bubble Sort lesson in my Algorithms course, with a worked example.* Open the new lesson from the syllabus to play it.

The nine MCP tools can read course material, create courses and lectures, attach imported files, save notes and update exam questions. [MCP tool list](docs/CONNECT-AI-APP.md#tools-the-ai-gets)

## Study in the desktop app

- **Lectures.** Organize courses into weeks and lectures. Write on the canvas with LaTeX, tables and diagrams, attach PDFs and PowerPoint slides, and export a course as PDF.
- **Animations.** Open an animated lesson directly from the syllabus, replay individual steps or export an MP4 at 30 or 60 fps. The standalone Studio was retired.
- **Exam practice.** Import past papers, build question banks and practise by topic, difficulty or timed mock exam. [Exam study guide](docs/exam-study-guide.md)
- **AI assistant.** Add your own provider key in Settings to work with the built-in assistant from the current lecture.
- **Local data.** Courses and notes live on your computer. Use **Export everything** in the lobby to back up your courses and question banks or move them to another computer.

## Development

With Node.js 22.12 or newer, run `npm ci`, `npm run setup`, then `npm run dev`. The development UI opens at [localhost:7300](http://localhost:7300). See [CONTRIBUTING.md](CONTRIBUTING.md) for the repository map and checks.

[Report an issue](https://github.com/ShacharTs/StudyTs/issues) · [MIT license](LICENSE)
