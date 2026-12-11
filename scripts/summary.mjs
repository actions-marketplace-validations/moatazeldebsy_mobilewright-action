// Turns a JUnit results file into a GitHub job summary. No dependencies.
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", '#39': "'" };
const decode = (s) => s.replace(/&(amp|lt|gt|quot|apos|#39);/g, (_, e) => ENTITIES[e]);
const attr = (tag, name) => {
  const m = tag.match(new RegExp(`\\s${name}="([^"]*)"`));
  return m ? decode(m[1]) : '';
};

export function parseJUnit(xml) {
  const result = { tests: 0, passed: 0, failed: 0, skipped: 0, time: 0, failures: [] };
  const root = xml.match(/<testsuites\b([^>]*)>/);
  const totalTime = root ? Number(attr(root[1], 'time')) : NaN;
  const suiteRe = /<testsuite\b([^>]*)>([\s\S]*?)<\/testsuite>/g;
  for (const [, suiteAttrs, body] of xml.matchAll(suiteRe)) {
    const suite = attr(suiteAttrs, 'name');
    result.time += Number(attr(suiteAttrs, 'time')) || 0;
    const caseRe = /<testcase\b([^>]*?)(?:\/>|>([\s\S]*?)<\/testcase>)/g;
    for (const [, caseAttrs, inner = ''] of body.matchAll(caseRe)) {
      result.tests++;
      const failure = inner.match(/<(failure|error)\b([^>]*)>([\s\S]*?)<\/\1>|<(failure|error)\b([^>]*)\/>/);
      if (failure) {
        result.failed++;
        const text = (failure[3] ?? '').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').trim();
        result.failures.push({
          name: attr(caseAttrs, 'name'),
          suite,
          message: text ? decode(text) : attr(failure[2] ?? failure[5], 'message'),
        });
      } else if (/<skipped\b/.test(inner)) {
        result.skipped++;
      } else {
        result.passed++;
      }
    }
  }
  if (!Number.isNaN(totalTime) && totalTime > 0) result.time = totalTime;
  return result;
}

const cell = (s) => s.replace(/\|/g, '\\|').replace(/\r?\n/g, '<br>');

export function renderSummary({ result, platform, reportUrl, shard = '' }) {
  const lines = [`## MobileWright — ${platform}${shard ? ` (shard ${shard})` : ''}`, ''];
  if (!result) {
    lines.push(
      '⚠️ No JUnit results found, so there is nothing to summarize.',
      '',
      'Run the tests with `--reporter html,junit` (the default `test-command`) to get this summary.',
      '',
      "If the tests didn't run, check the errors in the earlier steps.",
    );
  } else {
    const icon = result.failed > 0 ? '❌' : '✅';
    lines.push(
      `${icon} **${result.passed} passed, ${result.failed} failed, ${result.skipped} skipped** in ${result.time.toFixed(1)}s`,
      '',
      '| Passed | Failed | Skipped |',
      '|---|---|---|',
      `| ${result.passed} | ${result.failed} | ${result.skipped} |`,
    );
    if (result.failures.length > 0) {
      lines.push('', '### Failed tests', '', '| Test | Error |', '|---|---|');
      for (const f of result.failures) {
        const error = f.message
          .split(/\r?\n/)
          .map((l) => l.trim())
          .filter((l) => l && !/^\[.*›.*─+$/.test(l))
          .slice(0, 3)
          .join('\n');
        lines.push(`| ${cell(`${f.suite} › ${f.name}`)} | ${cell(error)} |`);
      }
    }
  }
  if (reportUrl) lines.push('', `📄 [HTML report](${reportUrl})`);
  return lines.join('\n') + '\n';
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { JUNIT_PATH = '', PLATFORM = '', SHARD = '', REPORT_URL = '', GITHUB_STEP_SUMMARY } = process.env;
  const result = JUNIT_PATH && existsSync(JUNIT_PATH) ? parseJUnit(readFileSync(JUNIT_PATH, 'utf8')) : null;
  const md = renderSummary({ result, platform: PLATFORM, reportUrl: REPORT_URL, shard: SHARD });
  if (GITHUB_STEP_SUMMARY) appendFileSync(GITHUB_STEP_SUMMARY, md);
  else process.stdout.write(md);
}
