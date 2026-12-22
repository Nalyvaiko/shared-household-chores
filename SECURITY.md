# Security policy

## Reporting a vulnerability

Please **don't open a public issue** for a security problem: the code is
public and the app runs with real accounts, so a public report tells
everyone how to use it before it's fixed.

Report it privately instead, through GitHub:
**Security → Report a vulnerability** on this repository
(<https://github.com/Nalyvaiko/shared-household-chores/security/advisories/new>).
Only the maintainer sees the report.

Please include:

- what an attacker can do, and to whom (another household? any user?)
- the steps or request that show it, and the deployment (dev, production,
  or a local `docker compose up`)
- anything you already know about the cause

You'll get a reply on the advisory. Once a fix is merged and deployed, the
advisory is published with credit, unless you'd rather not be named.

## Scope

In scope: this repository's code and its deployed app - sign-in and
sessions, households and invites, chores, the Server Actions, and the
Docker image.

Out of scope: denial of service by volume, findings that need a
compromised device or browser, and the local-only defaults that are
labelled as such (the `docker-compose.yml` `AUTH_SECRET` fallback, the
observability stack's anonymous Grafana, the on-call agent's Docker
socket).

## Supported versions

Only `main`, and what is deployed from it, is supported. Fixes are not
backported.
