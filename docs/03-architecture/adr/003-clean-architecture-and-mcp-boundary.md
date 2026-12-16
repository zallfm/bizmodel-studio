# ADR-003: Clean Architecture Boundaries & Native 16-Tool MCP Interface

- **Status**: Accepted
- **Date**: 2026-12-16
- **Author**: `zallfm`

## Context and Problem Statement

`bizmodel-studio` must serve four distinct delivery channels simultaneously—Web Studio SPA, Fastify REST API, 14-command CLI, and a native stdio MCP server for AI agents—without duplicating financial formulas or coupling core valuation logic to HTTP frameworks or filesystem APIs.

## Decision Drivers

- Single source of financial truth across Web UI, REST API, CLI, and MCP.
- Strict testability of all 12 domain modules in pure TypeScript without mocking HTTP servers or disk I/O.
- Safe AI agent interoperability via MCP without allowing agents to mutate raw files unpredictably or hallucinate financial math.

## Considered Options

1. **Four-layer Clean Architecture (`domain` -> `application` <- `infrastructure` & `interfaces`)** with an automated AST/regex boundary test in CI and a thin stdio MCP adapter calling Application Use Cases.
2. **Framework-first Fastify monolith** where routes call YAML/math helpers directly and CLI shells out to HTTP.

## Decision Outcome

Chosen option: **Four-layer Clean Architecture with automated boundary enforcement and native stdio MCP server**.

- `src/domain/` contains zero external npm or `node:*` imports.
- `src/application/` depends exclusively on `src/domain/` and defines repository/AI ports (`ModelRepository`, `SkillRepository`, `AiAdvisor`).
- `src/infrastructure/` implements YAML persistence, `SKILL.md` loading, and 5-provider BYOK LLM calls.
- `src/interfaces/` provides Fastify HTTP (`/api/v1/*` + Swagger), Commander CLI, and the 16-tool stdio MCP server, all wired through a single composition root (`src/container.ts`).
- `tests/unit/architecture.test.ts` fails CI immediately if any domain or application file violates import rules.

### Consequences

- **Positive**: Adding a new delivery channel or swapping storage backends requires zero changes to financial math or linter rules.
- **Positive**: AI agents using MCP get deterministic, linted, schema-validated calculations directly from the exact same use cases as the Web Studio.
- **Negative / Trade-off**: Slightly more boilerplate DTO mapping and explicit `.js` ESM relative import discipline (`NodeNext`).
