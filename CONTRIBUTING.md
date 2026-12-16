# Contributing to bizmodel-studio

Thank you for contributing to **bizmodel-studio**! This project treats financial models, pricing studies, and business cases as version-controlled, testable, and AI-accessible engineering artifacts.

Please read our [Code of Conduct](./CODE_OF_CONDUCT.md) before participating.

## Architecture & Engineering Principles

`bizmodel-studio` strictly enforces **Clean Architecture** and **Clean Code** boundaries:

1. **Domain Layer (`src/domain/`)**:
   - Pure TypeScript only — **zero external npm packages** and **zero `node:*` imports**.
   - All financial math (MRR/ARR bridge, Deferred Revenue conservation, NPV/IRR, Van Westendorp intersections, Mulberry32 Monte Carlo, 18-rule linter) lives here and must remain deterministic.
   - `tests/unit/architecture.test.ts` enforces this boundary automatically in CI.
2. **Application Layer (`src/application/`)**:
   - Use cases and port interfaces (`ports/`).
   - May import **only** from `../domain/...` and `./...` — zero `node:*`, Fastify, Zod, or YAML parser imports.
3. **Infrastructure Layer (`src/infrastructure/`)**:
   - Concrete adapters for YAML persistence, filesystem storage, CSV loading, and BYOK LLM providers.
4. **Interfaces Layer (`src/interfaces/` and `src/web/`)**:
   - CLI (`commander`), HTTP REST API (`fastify` + OpenAPI/Swagger), stdio MCP server (16 tools), and React + Tailwind + Recharts web studio.

## Development Setup

### Prerequisites

- **Node.js** `>=20.0.0` (Node 22 LTS recommended, matching CI)
- **npm** `>=10.0.0`

### Local Workflow

```bash
# Install dependencies
npm ci

# Run TypeScript typecheck
npm run typecheck

# Run unit & integration tests
npm test

# Build server + web UI
npm run build

# Start API + Web dev servers
npm run dev:api   # http://127.0.0.1:4500
npm run dev:web   # http://127.0.0.1:4501 (proxies /api, /docs, /health to :4500)
```

### Dogfooding & Model Linting

Always verify bundled models pass the 18-rule linter after modifying engine or schema logic:

```bash
node dist/interfaces/cli/index.js lint models/b2b-saas-plg/model.yaml --fail-under 70
```

## Pull Request Checklist

Before opening a pull request:

- [ ] `npm run typecheck` passes with zero errors (`strict: true`, `exactOptionalPropertyTypes: true`, `noUncheckedIndexedAccess: true`).
- [ ] All relative ESM imports use `.js` extensions (required by `module: NodeNext`).
- [ ] `npm test` passes 100%, including `architecture.test.ts` and accounting conservation tests.
- [ ] `npm run build` completes cleanly for both server (`tsc`) and web (`vite`).
- [ ] New endpoints or schema fields are reflected in [`docs/02-system-analysis/openapi.yaml`](./docs/02-system-analysis/openapi.yaml) and [`docs/02-system-analysis/model-schema.md`](./docs/02-system-analysis/model-schema.md).
- [ ] No API keys, local filesystem paths, or sensitive customer data are committed.

## Commit Message Convention

We follow [Conventional Commits](https://www.conventionalcommits.org/):

- `feat(domain): add seasonal churn multiplier to cohort engine`
- `fix(pricing): handle flat-tail Van Westendorp cumulative curves`
- `docs(adr): document seeded Mulberry32 Monte Carlo strategy`
- `test(linter): add edge case tests for FM15 cash-out probability`

## Reporting Bugs & Requesting Features

- Use the [Bug Report template](./.github/ISSUE_TEMPLATE/bug_report.md) for engine inaccuracies, CLI errors, or UI regressions.
- Use the [Feature Request template](./.github/ISSUE_TEMPLATE/feature_request.md) for new SaaS metrics, lint rules, MCP tools, or export formats.
