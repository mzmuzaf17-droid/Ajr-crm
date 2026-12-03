---
name: ajr-ecc-test-first
description: Use when adding or fixing AJR CRM behavior, including operator flows, SQL rules, and browser interactions.
---

# AJR test-first development

Adapted from affaan-m/ECC at Git revision `4adeee6732a12d1540f49a4d50a38ce8c97f9a53` under MIT (see docs/vendor/ecc/LICENSE).

1. Define the visible result, the bound on side effects, and who may access the records.
2. Add the smallest failing test to the appropriate layer: deterministic logic, PostgreSQL/RLS, or Playwright. Verify that it fails for the expected reason.
3. Make the narrow implementation pass the test. Keep new leads and repeat-sale cards separate and preserve historical orders.
4. Retest nearby behavior and document anything not exercised. Use synthetic records and never write test data to live CRM.
