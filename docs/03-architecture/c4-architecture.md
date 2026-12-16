# C4 Architecture & Clean Architecture Boundaries

- **Owner**: `zallfm`
- **Architecture Style**: Hexagonal / Clean Architecture (Ports & Adapters)
- **Automated Boundary Guard**: `tests/unit/architecture.test.ts`

---

## 1. C4 Level 1 — System Context

Shows how founders, product managers, finance leads, CI pipelines, AI coding agents, external LLM providers, and `zallfm/specforge-cli` interact with `bizmodel-studio`.

```mermaid
flowchart TB
    Founder["Founder / CEO & Finance Lead"]
    PM["Product Manager & Business Analyst"]
    CI["GitHub Actions / CI Pipeline"]
    Agent["IDE / AI Coding Agent (MCP Client)"]

    Studio["bizmodel-studio\n(Git-Native Financial Modeling Workbench)"]

    GitRepo[("Git Repository\n(models/*/model.yaml & skills/*/SKILL.md)")]
    BYOK["BYOK LLM Providers\n(OpenAI, Anthropic, Gemini, Ollama, OpenAI-Compat)"]
    SpecForge["zallfm/specforge-cli\n(PRD & Spec Pipeline)"]

    Founder -- "Live driver sliders, P&L, Risk & AI CFO" --> Studio
    PM -- "Van Westendorp pricing, NPV/IRR & LOFA" --> Studio
    CI -- "bizmodel lint --fail-under 70" --> Studio
    Agent -- "16 MCP Tools over stdio JSON-RPC" --> Studio

    Studio <-- "Read/Write YAML & Markdown" --> GitRepo
    Studio -- "Optional advisory request (no key stored)" --> BYOK
    Studio -- "SpecForge Bridge (business-case.md + kpi-context.yaml)" --> SpecForge
```

---

## 2. C4 Level 2 — Container Diagram

Shows the runtime containers inside `bizmodel-studio` (Docker port `4500` or local CLI/stdio process).

```mermaid
flowchart TB
    subgraph ClientTier["External Clients"]
        Browser["Web Browser\n(BYOK Keys in localStorage)"]
        Terminal["Shell / CI Runner"]
        McpClient["MCP Host\n(IDE / AI Agent)"]
    end

    subgraph Runtime["bizmodel-studio Runtime (Node.js 22 / TypeScript)"]
        WebUI["React 19 + Tailwind v4 + Recharts SPA\n(src/web, served from dist/web)"]
        FastifyAPI["Fastify 5 REST API + Swagger UI\n(src/interfaces/http, port 4500)"]
        CLI["14-Command CLI\n(src/interfaces/cli)"]
        MCP["16-Tool Stdio MCP Server\n(src/interfaces/mcp)"]
        AppCore["Application & Domain Core\n(src/application + src/domain)"]
        Infra["Infrastructure Adapters\n(src/infrastructure)"]
    end

    subgraph Storage["Local Filesystem"]
        ModelsDir[("MODELS_DIR\n./models/*/model.yaml")]
        SkillsDir[("SKILLS_DIR\n./skills/*/SKILL.md")]
    end

    LLM["External / Local LLM API"]

    Browser --> WebUI
    WebUI -- "REST /api/v1/*" --> FastifyAPI
    Terminal --> CLI
    McpClient -- "JSON-RPC stdio" --> MCP

    FastifyAPI --> AppCore
    CLI --> AppCore
    MCP --> AppCore

    AppCore --> Infra
    Infra --> ModelsDir
    Infra --> SkillsDir
    Infra -- "HTTPS / HTTP" --> LLM
```

---

## 3. C4 Level 3 — Clean Architecture Component View (Dependency Rule)

All source dependencies point strictly **inward**. `src/domain/` has **zero** external npm or `node:*` imports. `src/application/` imports **only** from `../domain/` and `./`. Outer layers (`infrastructure`, `interfaces`, `web`) adapt external protocols and depend inward on Application Ports and Use Cases.

```mermaid
flowchart TB
    subgraph Interfaces["Interfaces Layer (Outer — Delivery & UI)"]
        HTTP["Fastify HTTP Server & Zod Schemas\n(src/interfaces/http)"]
        CLICmd["Commander 14-Cmd CLI\n(src/interfaces/cli)"]
        MCPServer["16-Tool Stdio MCP Server\n(src/interfaces/mcp)"]
        WebSPA["React + Recharts Studio\n(src/web)"]
    end

    subgraph Infrastructure["Infrastructure Layer (Outer — I/O Adapters)"]
        FileModelRepo["FileModelRepository\n(YAML parse/stringify + path guard)"]
        FileSkillRepo["FileSkillRepository\n(SKILL.md loader/writer)"]
        ByokAdapter["ByokAiAdvisorAdapter\n(5 providers + offline fallback)"]
        CompositionRoot["DI Container / Composition Root\n(src/container.ts)"]
    end

    subgraph Application["Application Layer (Pure Orchestration)"]
        Ports["Ports\n(ModelRepository, SkillRepository, AiAdvisor)"]
        UseCases["Use Cases\n(Evaluate, Simulate, Pricing, BusinessCase,\nLeanAccounting, ManageModels, ManageSkills, AiAdvisory)"]
    end

    subgraph Domain["Domain Layer (Innermost — Zero External / node:* Imports)"]
        TypesErrors["types.ts, errors.ts, financial-math.ts, prng.ts"]
        CoreEngines["cohort-engine.ts, headcount-engine.ts,\nprojection-engine.ts, pricing-engine.ts"]
        RiskStrategy["simulation-engine.ts, business-case-engine.ts,\nlean-accounting-engine.ts"]
        QualityBridge["model-linter.ts (FM01-FM18), actuals-variance.ts,\nexporters.ts, skill-registry.ts, ai-prompts.ts"]
    end

    WebSPA --> HTTP
    HTTP --> CompositionRoot
    CLICmd --> CompositionRoot
    MCPServer --> CompositionRoot

    CompositionRoot --> UseCases
    CompositionRoot --> FileModelRepo
    CompositionRoot --> FileSkillRepo
    CompositionRoot --> ByokAdapter

    FileModelRepo -. "implements" .-> Ports
    FileSkillRepo -. "implements" .-> Ports
    ByokAdapter -. "implements" .-> Ports

    UseCases --> Ports
    UseCases --> CoreEngines
    UseCases --> RiskStrategy
    UseCases --> QualityBridge

    CoreEngines --> TypesErrors
    RiskStrategy --> CoreEngines
    QualityBridge --> RiskStrategy
```

---

## 4. Dependency Rule Enforcement Matrix

| Layer | Allowed Imports | Forbidden Imports | Enforced By |
| --- | --- | --- | --- |
| `src/domain/**` | Relative `./*.js` within `src/domain/` | `node:*`, `yaml`, `zod`, `fastify`, `src/application`, `src/infrastructure`, `src/interfaces` | `tests/unit/architecture.test.ts` |
| `src/application/**` | `../domain/*.js`, `./*.js` within `src/application/` | `node:*`, `yaml`, `zod`, `fastify`, `src/infrastructure`, `src/interfaces` | `tests/unit/architecture.test.ts` |
| `src/infrastructure/**` | `yaml`, `node:fs`, `node:path`, `fetch`, `src/domain`, `src/application` | `fastify`, `commander`, `src/web` | Code review & `tsc` |
| `src/interfaces/**` | `fastify`, `zod`, `commander`, `src/container`, `src/application`, `src/domain` | Direct filesystem bypasses around repositories | Code review & `tsc` |
