import type { FullResult, Reporter, TestCase, TestResult } from '@playwright/test/reporter';
/** One short block per failure. */
export default class implements Reporter {
  n = 0; bad = 0; slow: [number, string][] = [];
  onTestEnd(t: TestCase, r: TestResult) { this.n++; this.slow.push([Math.round(r.duration / 1000), t.title.split(':')[0]]); if (r.status === 'passed') return; this.bad++; console.log(`\nFAIL ${t.title}`); for (const e of r.errors.slice(0, 2)) console.log((e.message ?? '').replace(/\u001b\[\d+m/g, '').split('\n').filter((l) => l.trim() && !/^\s+- (?!waiting|unexpected)/.test(l)).slice(0, 12).map((l) => l.slice(0, 700)).join('\n'), e.location ? `\n  at line ${e.location.line}` : ''); }
  onEnd(r: FullResult) { console.log(`\n${this.n - this.bad}/${this.n} passed in ${Math.round(r.duration / 1000)}s. Slowest: ${this.slow.sort((a, b) => b[0] - a[0]).slice(0, 8).map((x) => x.join('s ')).join(', ')}`); }
}
