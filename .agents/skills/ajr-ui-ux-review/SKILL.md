---
name: ajr-ui-ux-review
description: Use UI UX Pro Max research and AJR browser regression checks when changing the operator workspace, customer card, or pipeline.
---

# AJR operator interface review

Use the [official UI UX Pro Max source](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill/tree/eceaaca451febd5d6928f7edde90809ad20d7831) (MIT, Next Level Builder). Review and use the Python search scripts from that revision in a temporary checkout. There is no npm or production dependency and no need to run the global installer. Pass generic design terms, never real CRM records.

- Run narrow searches against the UX or framework catalog, such as `visual hierarchy typography` or `line length readability` with `--domain ux`, and `compact wrapping mobile layout` with `--stack html-tailwind`.
- Prefer a consistent text scale, action targets that remain distinct on narrow screens, readable note line lengths, and recognizable controls. Use existing AJR theme tokens and avoid changing workflow semantics just to match a theme.
- Verify the actual customer card on a 1360×648 CSS viewport and a narrow fallback. Open and close the edit panel, verify the call and copy affordances without placing a live call, check the task controls, and test a long history and the note composer independently.
