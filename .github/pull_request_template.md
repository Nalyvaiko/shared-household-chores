<!--
  One PR per issue (_docs/process.md). Small improvements outside the
  backlog may come without an issue; then say so under "What" and drop the
  Resolves line.
-->

Resolves #

## What

<!-- What changes, and why. Link the acceptance criteria this implements. -->

## How it was checked

<!-- The commands you ran and what they showed; anything you could not run. -->

- [ ] `npm run lint`
- [ ] `npm run typecheck`
- [ ] `npm test`
- [ ] `npm run test:integration` (needs the Compose Postgres; CI runs it anyway)
- [ ] `npm run test:e2e` when a page or flow changed

## Definition of done (_docs/team/software-engineer.md)

- [ ] Every acceptance criterion in the issue is implemented
- [ ] Tests cover the new behaviour, and the whole suite passes
- [ ] CI is green on this branch
- [ ] `schema.prisma` changes come with a migration (CI's migrate diff check)
- [ ] UI changes follow `_docs/design.md`
- [ ] Out-of-scope follow-ups are listed below, not done here

## Out of scope

<!-- Follow-up work for new issues, if any. -->
