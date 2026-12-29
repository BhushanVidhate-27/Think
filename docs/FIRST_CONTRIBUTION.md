# First contribution

Start with packages/skills/__tests__/skills.test.ts. Run `pnpm exec vitest run packages/skills/__tests__/skills.test.ts` after building. Pick one task and check open issues before starting.

- Add a success case for exactly 64 lowercase characters alongside the rejection at 65. This guards the inclusive length limit.
- Add a control character case using an escaped newline inside a name and assert the control-character diagnostic. Keep the existing zero-width case distinct.

Only change the test if the current behavior matches the documented rule. If it differs, report the discrepancy first. Follow [the review steps](../CONTRIBUTING.md).
