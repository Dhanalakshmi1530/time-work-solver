# Time & Work Solver V1.1

A local Windows web app. OpenRouter interprets natural-language questions; a deterministic JavaScript engine performs the calculations. No npm packages are required (Node's built-in HTTP server, fetch and test runner are used).

## Requirements
- Windows 10/11
- Node.js 20+ (Node 24 is fine)
- OpenRouter API key for general natural-language parsing

## Setup in Windows CMD
1. Open CMD in the project folder.
2. Run:

```cmd
copy .env.example .env
notepad .env
```

3. Put your key in `.env`:

```env
OPENROUTER_API_KEY=sk-or-v1-your-real-key
OPENROUTER_MODEL=openrouter/free
PORT=3000
```

If `openrouter/free` is unavailable, use a model ID available in your OpenRouter account. Never put the API key in frontend files or share `.env`.

4. Start the app: `node src\server.js` (or `npm start`)
5. Open `http://localhost:3000` in Chrome. Keep CMD open. Stop with `Ctrl+C`.

## Run the tests
```cmd
npm test
```
`test/solver.test.js` checks every question model against hand-worked answers.

## Test question
Paste: `A can complete a job in 12 days and B can complete it in 15 days. How long will they take together?`
Expected: `6 2/3 days`. Use **Load example** to cycle through one example for every supported model.

## Demo parser
Tick **Demo parser (no API)** to test simple combined-work wording without an API key. It is deliberately limited. For other wording, configure OpenRouter.

## Supported models
| Model | Example |
|---|---|
| Individual & combined work (2+ workers) | A 12 days, B 15 days, together? |
| Percentage work | A does 20% in 4 days, B 30% in 5 days |
| Fraction of work completed | A does 17/27 in 34 days; full job? |
| Alternate-day work (two workers, full job or % target) | A and B on alternate days |
| Efficiency ratio + combined duration | Ratio 3:2, 12 days together |
| Pipes & cisterns (inlets, outlets, leaks) | Fill pipe 6 h, empty pipe 8 h |
| Wages shared by work done | Total 1800 for A (12 d) and B (15 d) |
| Workers joining / leaving | A leaves after 3 days; or leaves 5 days before the end |
| Men / women / boys equivalence | 3 men = 5 women; 6 men + 5 women? |
| Man-days / man-hours | 10 men, 12 days, 8 h → 15 men, 6 h |

## Limitations
Cyclic work with more than two workers, variable shifts, and mixed fixed-stop plus "leaves before end" schedules are not implemented. Always check the extracted values shown under Question analysis against the original question. AI only parses; the local solver calculates.

## Visual step-by-step player
Every method card has a **Visual step-by-step** player (Back / Next, clickable step dots) above its written steps. It works for every question type and method:
- LCM, Fraction and Percentage walkthroughs for combined, percentage, fraction-completed, pipes and group-work questions.
- A day-by-day timeline for alternate-day work.
- Bar/step views for wages, joining/leaving, efficiency and man-days.

The server builds the scenes (`src/scenes.js`); `public/visual.js` only draws them (`Visual.mount(element, scenes)`), so a new question type gets a player automatically (it falls back to a step-by-step view of its written steps).

## Formulas & shortcuts
Every solution has a **Formulas & shortcuts** box:
- **Formulas for this type:** built-in formulas with when to use them and your question's numbers worked in.
- **Your formulas & shortcuts:** anything you saved in the **Formula library** (bottom of the page) that applies to this question type.

In the library you can save a formula as a text note, and optionally add a **calculating expression**, for example `(a*b)/(a+b)`. The app puts in the numbers from the question, shows the working, adds it as an extra method with the visual player, and compares it with the main solver (✓ matches, ⚠ differs). Use the **Only when** field (for example `n == 2`) for shortcuts that work only in special cases. The **Variables you can use** list in the library shows the letters available for each question type.

Expressions are read by a small safe parser (numbers, variables, + − × ÷ ^, comparisons, && ||, and min, max, abs, sqrt, round, floor, ceil, gcd, lcm). Nothing is executed as code. Formulas are stored in `data/formulas.json` on your computer.

## Changes in 1.1
- Alternate-day LCM card now shows real steps (was "undefined days").
- Server no longer crashes on a malformed URL; AI JSON is extracted safely; requests to OpenRouter time out after 45 s.
- Duplicate worker names are rejected; `first` is matched case-insensitively and validated.
- Demo-parser regex no longer mistakes the word "a" for a worker.
- Percentage visual shows "%" correctly; dark-mode timeline colours fixed.
- Five new models and a test suite.
