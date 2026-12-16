# Sequence Diagrams

This document details the five primary runtime flows across the Web Studio, Fastify REST API, Clean Architecture Application/Domain layers, BYOK AI providers, and native MCP server.

---

## 1. Live Driver Rail Recalculation & YAML Save

```mermaid
sequenceDiagram
    actor User as Founder / Analyst
    participant UI as Web Studio (Driver Rail)
    participant API as Fastify HTTP Server
    participant UC as EvaluateModelUseCase
    participant Repo as FileModelRepository
    participant Engine as Domain Engines (Projection + Lint)

    User->>UI: Adjust churn, growth, priceMultiplier, or CAC slider
    UI->>API: POST /api/v1/models/:id/evaluate (scenario + driverOverrides)
    API->>UC: execute(modelId, scenario, overrides)
    UC->>Repo: findById(modelId)
    Repo-->>UC: BusinessModel (parsed from model.yaml)
    UC->>Engine: runProjection(model, scenario, overrides)
    Engine-->>UC: ProjectionResult (36m P&L, Cohorts, Board Metrics)
    UC->>Engine: lintModel(model, evalArtifacts)
    Engine-->>UC: ModelLintReport (score, grade, FM01..FM18)
    UC-->>API: Combined EvaluationResponse
    API-->>UI: 200 OK JSON (< 25ms)
    UI-->>User: Re-render KPI cards, MRR Bridge, and Lint badge

    User->>UI: Click "Save to model.yaml"
    UI->>API: PUT /api/v1/models/:id (updated BusinessModel)
    API->>Repo: save(model)
    Repo-->>API: Persisted model.yaml
    API-->>UI: 200 OK
```

---

## 2. Seeded Monte Carlo + Goal-Seek Simulation

```mermaid
sequenceDiagram
    actor User as Founder / CFO
    participant Client as Web Studio / CLI
    participant API as Fastify HTTP Server
    participant SimUC as RunSimulationsUseCase
    participant SimEngine as SimulationEngine (Mulberry32)
    participant ProjEngine as ProjectionEngine

    User->>Client: Run Monte Carlo (1000 iterations, seed=42)
    Client->>API: POST /api/v1/models/:id/simulate/monte-carlo
    API->>SimUC: runMonteCarlo(id, iterations, seed, scenario)
    SimUC->>SimEngine: createSeededRng(42)
    loop 1..1000 iterations
        SimEngine->>SimEngine: sampleDistribution(Triangular | Normal | LogNormal)
        SimEngine->>ProjEngine: runProjection(model, sampledOverrides)
        ProjEngine-->>SimEngine: endingArr, endingCash, cashOutMonth
    end
    SimEngine-->>SimUC: MonteCarloResult (p10, p50, p90, cashOutProbabilityPct)
    SimUC-->>API: 200 OK MonteCarloResult
    API-->>Client: Render Fan Chart & Tail Risk Gauge

    User->>Client: Solve Goal-Seek (targetMetric=endingArr, targetValue=5000000, driver=monthlyNewCustomers)
    Client->>API: POST /api/v1/models/:id/simulate/goal-seek
    API->>SimUC: solveGoalSeek(id, opts)
    SimUC->>SimEngine: boundedBisection(low, high, tol=0.5%)
    alt Converges within bounds
        SimEngine-->>SimUC: GoalSeekResult (solvedDriverValue, achievedValue, iterations)
        SimUC-->>API: 200 OK
    else Unreachable within bounds
        SimEngine-->>SimUC: throw GoalSeekConvergenceError
        SimUC-->>API: 422 Unprocessable Entity (structured DomainError)
    end
```

---

## 3. Van Westendorp CSV Import & Pricing Analysis

```mermaid
sequenceDiagram
    actor PM as Product Manager
    participant UI as Pricing Studio UI
    participant API as Fastify HTTP Server
    participant PricingUC as AnalyzePricingUseCase
    participant Parser as Actuals/Survey CSV Parser
    participant PSM as PricingEngine
    participant Repo as FileModelRepository

    PM->>UI: Upload van_westendorp_survey.csv
    UI->>API: POST /api/v1/models/:id/pricing/survey-csv (csvText, persist=true)
    API->>PricingUC: importSurveyCsv(modelId, csvText, persist)
    PricingUC->>Parser: parseVanWestendorpCsv(csvText)
    alt Invalid CSV headers or negative price order
        Parser-->>PricingUC: throw ModelValidationError
        PricingUC-->>API: 400 Bad Request
    else Valid rows parsed
        Parser-->>PricingUC: VanWestendorpPoint[]
        PricingUC->>PSM: analyzeVanWestendorp(survey)
        PSM->>PSM: Build cumulative curves & piecewise-linear intersections
        PSM-->>PricingUC: VanWestendorpResult (pmc, opp, ipp, pme, acceptableRange)
        opt persist == true
            PricingUC->>Repo: save(updatedModel)
        end
        PricingUC-->>API: 200 OK PricingAnalysisResult
        API-->>UI: Plot 4 PSM curves + highlight acceptable price corridor
    end
```

---

## 4. BYOK AI CFO Advisory + `SKILL.md` Prompt Injection

```mermaid
sequenceDiagram
    actor User as Founder / PM
    participant UI as AI CFO Studio (Browser)
    participant API as Fastify HTTP Server
    participant AiUC as RunAiAdvisoryUseCase
    participant SkillUC as ManageSkillsUseCase
    participant EvalUC as EvaluateModelUseCase
    participant Prompts as Domain AiPrompts
    participant Adapter as ByokAiAdvisorAdapter
    participant LLM as External Provider (OpenAI/Anthropic/Gemini/Ollama)

    Note over UI: BYOK API key kept strictly in browser localStorage
    User->>UI: Select task (vc-red-team), skills, and provider
    UI->>API: POST /api/v1/models/:id/ai/advise (task, skillIds, providerConfig)
    API->>AiUC: execute(request)
    AiUC->>EvalUC: evaluate(modelId)
    EvalUC-->>AiUC: Deterministic metrics, lint, MC & LOFA summary
    AiUC->>SkillUC: resolveActiveSkills(skillIds)
    SkillUC-->>AiUC: SkillDefinition[]
    AiUC->>Prompts: composeSkillsPromptBlock(skills, maxChars=6000)
    AiUC->>Prompts: buildAdvisoryPrompt(task, evalSummary, skillsBlock)
    AiUC->>Adapter: advise(prompt, providerConfig)
    alt API key / local Ollama configured
        Adapter->>LLM: HTTPS / REST completion request
        LLM-->>Adapter: Structured critique Markdown
    else Offline / no key provided
        Adapter-->>AiUC: Deterministic domain fallback advisory
    end
    Adapter-->>AiUC: AiAdvisoryResponse (appliedSkills, mode, content)
    AiUC-->>API: 200 OK AiAdvisoryResponse
    API-->>UI: Render structured AI CFO critique & applied skill badges
```

---

## 5. Native 16-Tool MCP Server Invocation

```mermaid
sequenceDiagram
    actor Agent as IDE / Coding Agent
    participant MCP as Stdio MCP Server (bizmodel mcp)
    participant Container as Application Composition Root
    participant UCs as Application Use Cases
    participant Domain as Pure Domain Engines
    participant FS as FileModelRepository / SkillRepository

    Agent->>MCP: JSON-RPC initialize
    MCP-->>Agent: ServerInfo + capabilities (tools)
    Agent->>MCP: JSON-RPC tools/list
    MCP-->>Agent: 16 tool definitions w/ JSON Schemas

    Agent->>MCP: tools/call (name="lint_financial_model", arguments={ id: "b2b-saas-plg" })
    MCP->>Container: resolve EvaluateModelUseCase
    Container->>UCs: lintModel(id)
    UCs->>FS: findById("b2b-saas-plg")
    FS-->>UCs: BusinessModel
    UCs->>Domain: evaluate + lintModel (FM01..FM18)
    Domain-->>UCs: ModelLintReport
    UCs-->>MCP: Structured JSON result
    MCP-->>Agent: tool result (score, grade, status, violations)

    Agent->>MCP: tools/call (name="export_board_memo", arguments={ id: "b2b-saas-plg", format: "specforge" })
    MCP->>UCs: exportModel(id, "specforge")
    UCs->>Domain: exportSpecForgeBridge(model, evalSummary)
    Domain-->>MCP: business-case.md + kpi-context.yaml
    MCP-->>Agent: Ready for zallfm/specforge-cli handoff
```
