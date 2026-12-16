# Security Policy

## Supported Versions

| Version | Supported |
| --- | --- |
| `1.x` | Yes |

## Security Architecture & Key Handling

`bizmodel-studio` is designed to run locally or in self-hosted containers with strict secret hygiene:

- **Browser BYOK Keys**: LLM API keys entered in the Web Studio are stored strictly in browser `localStorage` and forwarded only in per-request advisory calls. They are never written to disk, `model.yaml`, or server logs.
- **CLI / Server BYOK Keys**: Environment variables (`BIZMODEL_AI_API_KEY`, etc.) are read in memory at runtime and never serialized into exports or model files.
- **Path Traversal Guard**: Model and skill file repositories validate slugs and resolve all paths within configured `MODELS_DIR` and `SKILLS_DIR` roots.
- **No Telemetry**: `bizmodel-studio` makes zero outbound network calls unless you explicitly trigger an AI CFO advisory request against a configured provider.

## Reporting a Vulnerability

If you discover a security vulnerability (such as path traversal in file repositories, XSS in standalone HTML exports, or accidental secret exposure), please **do not** open a public GitHub issue.

Instead, report it privately by emailing:

- **Maintainer**: `zallfm` — `16577717+zallfm@users.noreply.github.com`
- Or via [GitHub Private Vulnerability Reporting](https://github.com/zallfm/bizmodel-studio/security/advisories/new)

Please include:

1. Affected component (`domain`, `http`, `cli`, `mcp`, or `web`).
2. Steps or minimal payload to reproduce the issue.
3. Potential impact assessment.

You will receive an acknowledgment within 48 hours and a remediation timeline once reproduced.
