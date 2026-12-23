---
name: impeccable
description: Design review and polish for AJR CRM screens (kanban, lead card, tasks, dashboard, tables, forms). Use before and after any change to how a screen looks or how many steps a task takes, and for audit, critique, polish, layout, typeset, distill, clarify, harden, adapt, onboard or optimize requests.
license: Apache-2.0
---

# Impeccable for AJR CRM

Text guides from [pbakaus/impeccable](https://github.com/pbakaus/impeccable) 4.13.20, commit `e5dff61`, Apache-2.0
(`docs/vendor/impeccable/LICENSE`). **Changed for this repository:** only the guides for working screens are kept;
the downloaded engine, hooks, live browser mode, sub-agent steps, native and landing-page guides are removed.
Do not run `npx impeccable` or install its plugin or hooks here.

## Order of authority

1. `CLAUDE.md` and `docs/loyiha.md`. Decisions there win over every guide (for example: turquoise design C, stage
   names, calm kanban cards, full phone numbers, copy written to the history).
2. Existing tokens in `src/app/globals.css` and shared parts in `src/components/`.
3. These guides.

A new look, a new font or a removed feature is Muzaffar's decision: propose it, do not build it.

## How to work

1. Read `reference/operate.md`: every AJR screen is an **Operate** surface. The operator calls all day; fewer steps,
   clear state and calm density matter more than decoration.
2. Read the guide for the request (table below), and `reference/craft-floor.md` right before editing UI.
3. Look at the real screen, not only the code: `npm run build`, run the demo (no `DATABASE_URL`), and take Playwright
   screenshots at 1366×768, 1920×1080 and 375 px, dark and light, as operator, ROP and admin where the page differs.
4. Walk the main task and count the steps: due task → call → result → next task; new lead; order.
5. Report findings as P0–P3 with file and line. Fix defects test-first; then compare before and after screenshots.

| Request | Guide |
|---|---|
| audit: accessibility, theming, responsive, performance | `reference/audit.md` |
| critique: hierarchy, cognitive load, heuristics | `reference/critique-rubric.md` |
| polish: last pass before a PR | `reference/polish.md` |
| layout: spacing, grouping, density | `reference/layout.md` |
| typeset: text sizes and roles | `reference/typeset.md` |
| distill: remove what is not needed | `reference/distill.md` |
| clarify: labels, errors, empty states (Uzbek, short) | `reference/clarify.md` |
| harden: long names, errors, offline, double clicks | `reference/harden.md` |
| adapt: phone and small laptop | `reference/adapt.md` |
| onboard: first use, empty states | `reference/onboard.md` |
| optimize: slow screens | `reference/optimize.md` |

## AJR checks the guides do not know

- The phone is never cut or masked, and every copy goes through `log_phone_copy`.
- Health answers (`customer_profile`) never appear on lists, exports, logs or in screenshots of real data.
- A control that works must not look disabled; a control that opens another screen must not be called "Bajarildi".
- Dragging always has a button that does the same (touch and keyboard).
- Contrast: `src/app/theme-contrast.test.ts` stays green in both themes.
