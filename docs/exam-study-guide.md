# Study for exams: how to use it

Every course has a **Study for exams** tab next to its **Syllabus**. It holds the questions from the course's old exams and the practice sessions you build from them. The tab has four views: **Overview**, **Redo list**, **Question bank** and **Sources**.

## 1. Add questions

- Open a course, choose **Study for exams**, then **Add questions**.
- Drop PDFs or a whole folder, or use **Choose files** / **Choose a folder**. Files that are not PDFs are skipped.
- The app reads each PDF and pulls out its questions. This can take a few minutes for a long exam.
- The PDF needs selectable text. Scanned or image-only PDFs cannot be read (there is no OCR).
- New questions wait for your review as **drafts**. Open **Review** to see each draft next to the PDF, then mark it **Add**, **Skip** or **Edit**. **Add to bank** saves the ones you kept. Nothing shows up in practice until you add it.

The **Sources** view lists every imported file with its status (Reading, Ready, Failed or Hidden). From a source's options you can **Read again** to parse it once more, **Hide from list** to keep its questions out of the study list, or **Remove** it. Removing a source deletes its questions, answers and marks, and it cannot be undone.

## 2. Browse the question bank

- Pick a topic, a practice list (Redo, Hard, Not sure, Starred, Not seen yet) or all questions, and filter by type (multiple choice or open).
- Each question shows its answer status: **Original key**, **AI, not checked** or **No answer key**. Questions without a key are left out of practice until they get one.
- **Edit question** changes the text (Markdown, `$math$` and code blocks), the options or the correct answer.
- Mark questions as you go: difficulty (**Easy**, **Medium**, **Hard**, **Super hard**), status (**Must redo**, **Got it**, **Not sure**) and **Star**.

## 3. Missing answers and AI

Open **Settings** on the Study tab to choose how missing answers get filled:

- **Fill missing answers**: **Off** or **Automatically**. Automatic filling runs after you add questions and whenever new ones appear.
- **Using**: the **App AI connection** (needs an AI key in AI settings) or your **MCP agent**. With the MCP agent nothing runs inside the app; the agent writes the answers when you ask it to.

Answers written by AI are marked **AI, not checked** until you choose **Looks right** or **Change it**. You can also ask AI for one question at a time with **Ask AI for the answer**.

## 4. Practice

The **Overview** shows your marks for the course and a **Next up** suggestion. Start a session from there, or use **Practice this view** on any list or topic. Session types:

- **Next up**: redo, not sure and hard questions first, mixed.
- **Redo list**, **Hard + super hard**, **Not sure**, **Starred only**, **Not seen yet**.
- **Mock exam**: a set number of questions with a timer. Open answers are graded at the end.
- **Last look**: starred and must-redo questions, for right before the exam.

During a session:

- **Multiple choice**: pick an answer and press **Check**. If you are wrong, the right answer is shown.
- **Open answer**: write your answer, then **Show answer** to compare it with the model answer and tick the rubric points you covered. **Check with AI** sends your answer to your AI provider for a suggested grade; you always make the final call (**Right**, **Partly** or **Wrong**).
- Keyboard: 1 to 4 picks an answer, Enter checks, N goes to the next question, E/M/H/S set difficulty, R must redo, G got it, U not sure, T star, Escape leaves.

At the end you see your score and can add wrong answers to the Redo list.

## 5. What the app keeps track of

In **Settings** you choose a tracking level for the course, and you can pick a different one for a single session:

- **Don't track**: nothing is saved. At the end you can still keep the marks you set.
- **Just my marks**: only your marks, notes and tags are saved.
- **Track everything**: marks, every attempt and a review schedule, so the Overview can show what is due today.

Settings can also show an **exam countdown** (set the exam date) and **review dates** on the Overview. **Clear my history** removes results, marks or both for the course; questions and answer keys stay.

## 6. Use the MCP tools

The `studyts-mcp` server reads and writes the same question banks the app shows.

| Tool | What it does |
|------|--------------|
| `studyts_read` (`what: "exam_banks"`) | Lists a course's banks: slug, filename and counts |
| `studyts_read` (`what: "exam_source"`) | Returns the text of a bank's saved PDF, page by page. Refuses scanned PDFs. `pages` is optional, for example `"1-3,5"` |
| `add_exam_questions` | Saves a new question bank (`filename`, `subject`, `questions`) after validating it and returns the slug and counts. Without `filename` it appends typed questions to the course bank |
| `studyts_read` (`what: "unanswered_questions"`) | Lists a course's questions that have no answer key yet |
| `update_question` | Changes one question: its answer (letters for multiple choice, or `solution` with an ideal answer and rubric points for open questions), a figure (a stored `imagePath`, a PNG/JPEG/WebP `dataBase64` or a `visualSpec`; give exactly one) and/or the student's marks |

A typical agent flow: `studyts_read` (`what: "exam_source"`) to get the text, `add_exam_questions` to store the questions, then `studyts_read` (`what: "unanswered_questions"`) and `update_question` to fill the keys.

## 7. Things to know

- **Answers from the MCP agent are not checked** until you accept them in the app, the same as AI answers from the app.
- **Removing a source deletes its questions.** Keep a copy of the PDF if you may want to rebuild them.
- **Figures** cannot be read from a PDF. Add them through the MCP agent with `update_question`.

## 8. Troubleshooting

- **"Could not read this file"**: the PDF has no text layer (scanned) or the file is damaged. Use **Read again**, or import a digital copy.
- **"No AI connection"**: add an AI key in AI settings, or switch the course to the MCP agent.
- **MCP tools missing**: reconnect `studyts-mcp` in your AI app (in Claude Code, run `/mcp`).
