# Study for exams: how to use it

Each course has a **Study** tab next to its Syllabus. It holds the questions from that course's old exams, grouped by topic, and the practice you make from them.

The tab is unfinished, so it stays hidden until you turn it on: **Settings → Experimental → Study for exams**. Turning it off hides the tab again; your banks and files are kept.

## 1. Add your exams

- Open a course and choose **Study for exams**, then **Add**.
- Drop a PDF or pick one. The app reads its text and extracts the numbered questions into a question bank.
- Scanned or image-only PDFs cannot be read (OCR is not supported). Use a digital PDF.
- Word files are not read yet. Use a PDF or a text copy.
- The original PDF is kept under the StudyTs data folder (`exams/sources`), so you can reparse it later.

The **Sources** panel lists each imported file. **Remove** deletes the bank and its source file.

## 2. Browse the questions

- Questions are grouped by topic. Pick a topic on the left, or **All topics**, or **Weak and flagged**.
- Filter by type (multiple choice or open) or by what needs attention.
- Each question shows its status: original answer key, AI answer (not checked yet), or needs review.
- **Flag for review** marks a question you want to look at again. Flagged questions appear under **Weak and flagged**.
- **Edit question** fixes text, options or the answer key.

## 3. Answers and AI

Some questions have no answer key. The course's **Study settings** control how they get one:

- **Fill missing answers**: Off, or Automatically (runs on import and when new questions appear).
- **Using**: the app's own AI connection, or your MCP agent (Claude Code or Codex). With the MCP agent, nothing runs inside the app; the agent writes the answers when you ask it.

AI answers are marked **AI, not checked** until you accept them. Add your AI key in AI settings first; without one the app says so and stops.

## 4. Practice

Open **Practice** on the Study tab. Choose the topics and how many questions you want, then work through them:

- **Multiple choice**: pick a letter, then **Check answer**. The key is shown after the check.
- **Open question**: write your answer, then **Show answer** and compare with the model answer, or mark it **Understood** or **Needs review**.
- Each try is recorded per question, so the list shows **Last: correct**, **Last: wrong** or **Not tried yet**.

## 5. Use the MCP tools

The `studyts-mcp` server exposes the bank tools. They read and write the same banks the app shows.

| Tool | What it does |
|------|--------------|
| `studyts_read` (`what: "exam_banks"`) | Lists a course's banks: slug, filename and counts |
| `studyts_read` (`what: "exam_source"`) | Returns the text of a bank's saved PDF, page by page. Refuses scanned PDFs. `pages` is optional, e.g. `"1-3,5"` |
| `add_exam_questions` | Saves a new question bank (`filename`, `subject`, `questions`) after validating it, returning the slug and counts. Without `filename` it appends typed questions to the course bank |
| `studyts_read` (`what: "unanswered_questions"`) | Lists a course's questions that have no answer key yet |
| `update_question` | Changes one question: an answer (letters for multiple choice, or `solution` with an ideal answer and rubric points for open questions), a figure (a stored `imagePath`, a PNG/JPEG/WebP `dataBase64`, or a `visualSpec`; give exactly one), and/or the student's marks |

A typical agent flow: `studyts_read` (`what: "exam_source"`) to get the text, `add_exam_questions` to store the questions, then `studyts_read` (`what: "unanswered_questions"`) and `set_question_answer` to fill the keys.

## 6. Things to know

- **Answers from the MCP agent are not checked** until you accept them in the app, like AI answers from the app.
- **Deleting a bank deletes its source file.** Keep a copy of the PDF if you may rebuild the bank.
- **Figures** are the weakest part: the app cannot read images in a PDF. Figures are added through the MCP agent (`update_question`).
- **Open questions in practice are self-checked.** The app does not grade free text.

## 7. Troubleshooting

- **No Study tab:** turn on **Study for exams** in Settings → Experimental.
- **"Could not read this file":** the PDF has no text layer (scanned) or the file is damaged. Re-parse it or import a digital copy.
- **"No AI connection":** add an AI key in AI settings, or switch the course to the MCP agent.
- **MCP tools missing:** reconnect `studyts-mcp` with `/mcp`. The `studyts` entry runs the installed app, which may have an older build.
