import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const PROJECT_ROOT = resolve(import.meta.dirname, '../..');

function collectTsFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const stat = statSync(full);
    if (stat.isDirectory()) {
      results.push(...collectTsFiles(full));
    } else if (entry.endsWith('.ts')) {
      results.push(full);
    }
  }
  return results;
}

function extractImportSpecifiers(source: string): string[] {
  const specs: string[] = [];
  const regex = /(?:import|export)\s+(?:type\s+)?(?:[^'"]*?from\s+)?['"]([^'"]+)['"]/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(source)) !== null) {
    if (match[1]) {
      specs.push(match[1]);
    }
  }
  return specs;
}

describe('Clean Architecture Dependency & Hygiene Guards', () => {
  it('src/domain/** has ZERO external or node:* imports and uses .js relative extensions', () => {
    const domainDir = join(PROJECT_ROOT, 'src/domain');
    const files = collectTsFiles(domainDir);
    expect(files.length).toBeGreaterThanOrEqual(16);

    for (const file of files) {
      const content = readFileSync(file, 'utf8');
      expect(content).not.toMatch(/\bTODO\b|\bFIXME\b|\bXXX\b/);
      const imports = extractImportSpecifiers(content);
      for (const spec of imports) {
        expect(spec.startsWith('./') || spec.startsWith('../'), `${file} invalid import: ${spec}`).toBe(true);
        expect(spec.endsWith('.js'), `${file} missing .js extension: ${spec}`).toBe(true);
        expect(spec).not.toContain('node:');
      }
    }
  });

  it('src/application/** imports ONLY from ../domain/... or ./...', () => {
    const appDir = join(PROJECT_ROOT, 'src/application');
    const files = collectTsFiles(appDir);
    expect(files.length).toBeGreaterThanOrEqual(10);

    for (const file of files) {
      const content = readFileSync(file, 'utf8');
      expect(content).not.toMatch(/\bTODO\b|\bFIXME\b|\bXXX\b/);
      const imports = extractImportSpecifiers(content);
      for (const spec of imports) {
        const isAllowed =
          spec.startsWith('./') ||
          spec.startsWith('../ports/') ||
          spec.startsWith('../use-cases/') ||
          spec.startsWith('../domain/') ||
          spec.startsWith('../../domain/');
        expect(isAllowed, `${file} forbidden import: ${spec}`).toBe(true);
        expect(spec.endsWith('.js'), `${file} missing .js extension: ${spec}`).toBe(true);
        expect(spec).not.toMatch(/node:|fastify|yaml|zod|commander/);
      }
    }
  });
});
