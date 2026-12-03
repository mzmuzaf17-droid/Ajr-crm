---
name: ajr-ecc-verification
description: Use before claiming an AJR CRM change is ready, especially desktop UI and releases.
---

# AJR verification loop

Adapted from affaan-m/ECC at Git revision `4adeee6732a12d1540f49a4d50a38ce8c97f9a53` under MIT (see docs/vendor/ecc/LICENSE).

1. Run `npm run check` and `npm run build` in the isolated test environment.
2. Exercise the actual entry point using local Playwright. For the customer card, verify keyboard actions, scrolling, saving, dark/light theme, and a short desktop window.
3. Inspect the reviewed diff for unintended data writes, unrelated changes, secret exposure, and role/scope regressions. Don't print connection strings or customer data.
4. For an approved Vercel release, verify the expected GitHub revision, Vercel status, and the relevant live behavior. Distinguish local test success from production availability. Apply schema changes only through a reviewed release workflow.
