# Python Practice Reader: project plan

A single-page app for practising Python syntax and concepts. The left pane shows **one subsection at a time** from the notes in
`srimugunthan/interview-notes/FullStackProgramming/Python/Python-concepts`. The right pane is a code editor with a Run button.
You read a subsection, write your own code, run it, then move to the next subsection.

## 1. Goals

- Read one subsection at a time instead of a 50 KB chapter.
- Write and run your own Python next to the text, with no setup and no server.
- Jump anywhere through a **hidden table of contents**, opened from a button in the left pane (Kindle style).
- Remember where you stopped and keep your code for each subsection.

Non-goals (v1): auto-graded exercises, user accounts, running untrusted code from other people, multi-user sync.

## 2. Source material (what I verified)

- 17 chapter files, `1_python_setup_fundamentals.md` to `17_advanced_python_meta_concepts.md`, plus `python-3-concepts-list.md` (an index). The 3 PDFs are out of scope.
- Every chapter uses `## ` headings for major sections and `### ` for sub-sections: 8 to 21 `##` and 27 to 51 `###` per chapter.
- About 635 `python` fenced blocks. Each is usually followed by a bare fenced block holding the captured output.
- Eleven chapters end with an `## ... Exercises` section of prose tasks. Most chapters have a `Contents` list at the top and a `Cheat sheet` at the end.
- Heading numbering is not consistent (chapters 11, 14, 16 and 17 have unnumbered `##` headings), so the parser must not depend on numbers.
- Lines starting with `#` inside code fences are comments, not headings. The parser must track fence state.

## 3. Definition of a "subsection" (the unit shown on the left)

One **step** = one `##` section, including all of its `###` children, shown as a single scrollable page.

- A `##` section with no `###` children is still one step.
- If a step is very long (over about 400 lines), split it at its `###` headings into several steps, so each step stays short enough to practise from.
- The chapter's intro (the H1 and `Contents` list) is dropped from the steps. The `Contents` list is replaced by the real TOC.
- Special steps keep their normal heading but get a badge: `Exercises`, `Cheat sheet`, `Common mistakes`.

## 4. UX

```
 ┌───────────────────────────────────────────────────────────────────────────┐
 │ ☰  Ch 4 · Control Flow › 6. break, continue, loop else        12/187  ▓░░ │
 ├────────────────────────────────────┬──────────────────────────────────────┤
 │                                    │  editor (CodeMirror, Python mode)    │
 │  rendered markdown of ONE step     │  ┌────────────────────────────────┐  │
 │  (code blocks have [Copy to        │  │ your code here                 │  │
 │   editor] buttons)                 │  │                                │  │
 │                                    │  └────────────────────────────────┘  │
 │                                    │  [▶ Run  Ctrl+Enter] [Reset] [Stop]  │
 │                                    │  ── output / traceback ───────────   │
 │                                    │                                      │
 ├────────────────────────────────────┴──────────────────────────────────────┤
 │ ◀ Prev            [ ] Mark done                                   Next ▶ │
 └───────────────────────────────────────────────────────────────────────────┘

 ☰ opens an overlay on the left (hidden by default):
 ┌─────────────────────┐
 │ Search…             │
 │ ▸ 1 Setup           │
 │ ▸ 2 Variables       │
 │ ▾ 4 Control Flow    │
 │     1 Mental model ✓│
 │     2 if/elif/else ✓│
 │   ► 6 break/else    │   ← current
 │     8 match/case    │
 │ ▸ 5 Data Structures │
 └─────────────────────┘
```

Behaviour:

- **TOC overlay.** It opens from the ☰ button on the left and closes on Esc, on outside click, or after you pick a step. It is a two-level tree (chapter, then step). The current step is highlighted, and finished steps get a check mark. A search box filters step titles.
- **Navigation.** Prev and Next buttons cross chapter boundaries. Keyboard: `Alt+←` and `Alt+→`, and `Ctrl+K` opens the TOC.
- **Editor per step.** Each step has its own scratch buffer, saved as you type. Moving to another step swaps buffers, and coming back restores yours. "Reset" clears it to empty. The left-pane code blocks have a "Copy to editor" button so you can start from an example, but the editor starts empty by default (you decide what to code).
- **Output panel.** It shows stdout, then stderr or the traceback in a different colour. It also shows the run time, and a "timed out" message if a run is killed.
- **Resume.** The app reopens at the last step. The progress bar shows done steps over total steps.
- **Layout.** Resizable split. On narrow screens the panes stack, with a tab switch between Notes and Editor.

## 5. Architecture

```
 build step (run once, in the repo)                   runtime (browser only)
 ───────────────────────────────────                  ─────────────────────────────
 *.md chapters ──► build_content.py ──► content.json   index.html
   (fence-aware heading parse,           [{chapter,        ├─ app.js        UI, state, TOC
    split into steps, strip Contents)      steps:[{id,     ├─ marked        md → HTML
                                           title,md}]}]    ├─ CodeMirror 6  editor
                                              │            ├─ localStorage  buffers, progress
                                              └─ inlined   └─ worker.js ──► Pyodide (CPython/WASM)
                                                              run, capture stdout/stderr,
                                                              terminate on timeout or Stop
```

Decisions:

- **Run Python with Pyodide in a Web Worker.** There is no server, it works offline after the first load, and a runaway `while True` is stopped by terminating the worker and starting a new one. The cost is that real threads, multiprocessing and subprocess don't work, and the first load downloads roughly 10 MB.
- **Bundle the content** into the page as JSON (about 0.7 MB of markdown), rather than fetching from GitHub at runtime. This removes a network dependency and a CORS question.
- **One HTML file** when possible, so it can be published as a private artifact or opened locally.
- **State** is kept in `localStorage`: `buffer:<stepId>`, `done:<stepId>` and `lastStep`. Every read and write goes through try/catch, because storage can be unavailable or empty in some sandboxes.
- **`input()`** is shimmed to a small prompt box in the output panel, or to `window.prompt` as a fallback. Chapters 1 and 11 use it.

## 6. Implementation plan

| # | Milestone | Done when |
|---|---|---|
| 0 | **Feasibility check** | Pyodide loads and runs `print(1+1)` inside the target environment. Record which Python version Pyodide ships. |
| 1 | **Content build** | `build_content.py` produces `content.json`. A test prints the step count per chapter, flags steps with no title or empty body, and checks that no `#` line inside a fence was treated as a heading. |
| 2 | **Reader** | Left pane renders one step with correct code highlighting. Prev, Next, progress counter and resume work. |
| 3 | **Editor and run** | CodeMirror editor, Run, Stop, output panel, traceback display, timeout (default 10 s), per-step buffers. |
| 4 | **TOC overlay** | Hidden by default, ☰ button, two-level tree, current and done markers, search, Esc to close, keyboard shortcuts. |
| 5 | **Polish** | "Copy to editor" buttons, mark-as-done, resizable split, light and dark theme, mobile stacking. |
| 6 | **Compatibility pass** | Run every `python` block from the notes through the same Pyodide worker. Produce a report of which fail and why (see section 7). Add "needs real Python" badges where Pyodide can't run an example. |

## 7. Known risks and gotchas

- **Python version gap.** The notes use Python 3.14 syntax (t-strings, `except A, B:`) and mention 3.15 behaviour. Pyodide may ship an older Python, so those examples could raise `SyntaxError`. Mitigation: check the version in milestone 0. If it lags, show a version badge in the UI and mark the affected steps. A later option is a local backend running real CPython.
- **Concurrency chapter (12).** Thread, process and some asyncio examples won't behave like real CPython in a browser. Same mitigation: badge, plus an optional local backend later.
- **Examples that depend on earlier blocks.** Some blocks use names defined earlier in the step. This doesn't matter for your own code, but "Copy to editor" on such a block may fail. Option: a "copy all code in this step" button.
- **Non-deterministic output.** `id()`, memory addresses and timings differ between runs, so captured outputs in the notes are hints only. There is no pass/fail comparison in v1.
- **File I/O (chapter 11).** Pyodide gives a virtual in-memory filesystem. File examples work but the files vanish on reload. Say so in a note on that chapter.
- **CDN access.** If the hosting environment blocks the Pyodide, marked or CodeMirror CDNs, the page won't run. Milestone 0 must test this before building anything else. Fallback: vendor the libraries into the repo and serve everything from one origin.
- **Splitting long steps.** The 400-line threshold is a guess. Tune it after seeing the step-length distribution from milestone 1.

## 8. Later ideas (not in v1)

- Per-exercise test cases with a "Check" button (the exercises are prose today, so tests have to be written for each).
- "Run the note's example" button with a side-by-side diff against the captured output.
- Local backend mode (Flask or FastAPI with a subprocess and timeout) for full CPython and 3.14 syntax.
- Spaced-repetition view for steps you marked as shaky.
- Export your buffers as a `.py` file per chapter.

## 9. Open questions

1. Should the editor start empty on every step (current plan), or pre-fill with the first example from the step?
2. Where will this live: a private published artifact, or a local folder you open in the browser?
3. Should the three PDF tutorials be ignored (current plan), or added as extra reading?
