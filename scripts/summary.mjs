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

// The meaningful lines of an error: no blanks, no "[project] › title ───" header.
const errorLines = (message) =>
  message
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !/^\[.*›.*─+$/.test(l));

// GitHub workflow-command escaping (data, and properties which also escape , and :).
const escData = (s) => s.replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A');
const escProp = (s) => escData(s).replace(/:/g, '%3A').replace(/,/g, '%2C');

// First stack frame outside node_modules: the line in the user's test.
// GitHub workspaces end in /<repo>/<repo>; the part before differs per runner OS, so a
// stack from a macOS shard still maps onto a Linux merge job's workspace.
function relativeTo(file, workspace) {
  if (!workspace) return file;
  if (file.startsWith(`${workspace}/`)) return file.slice(workspace.length + 1);
  const tail = `/${workspace.split('/').slice(-2).join('/')}/`;
  const i = file.indexOf(tail);
  return i >= 0 ? file.slice(i + tail.length) : file;
}

function testLocation(message, workspace) {
  for (const [, file, line] of message.matchAll(/at (?:[^\n(]*\()?(\/[^\s():]+):(\d+):\d+/g)) {
    if (file.includes('/node_modules/')) continue;
    return { file: relativeTo(file, workspace), line };
  }
  return null;
}

const MAX_ANNOTATIONS = 10;

export function renderAnnotations(result, { workspace = '' } = {}) {
  const lines = result.failures.slice(0, MAX_ANNOTATIONS).map((f) => {
    const loc = testLocation(f.message, workspace);
    const props = [loc && `file=${escProp(loc.file)}`, loc && `line=${loc.line}`, `title=${escProp(`${f.suite} › ${f.name}`)}`]
      .filter(Boolean)
      .join(',');
    return `::error ${props}::${escData(errorLines(f.message)[0] ?? 'Test failed')}`;
  });
  const rest = result.failures.length - MAX_ANNOTATIONS;
  if (rest > 0) lines.push(`::notice::${rest} more failed tests are listed in the job summary and HTML report.`);
  return lines;
}

export function renderSummary({ result, platform, reportUrl, shard = '', merged = false }) {
  const scope = merged ? ' (all shards merged)' : shard ? ` (shard ${shard})` : '';
  const lines = [`## MobileWright — ${platform}${scope}`, ''];
  if (!result) {
    lines.push(
      '⚠️ No JUnit results found, so there is nothing to summarize.',
      '',
      'The summary needs the junit reporter: leave `--reporter` out of `test-command` (the action adds html and junit), or include `junit` in it.',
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
        const error = errorLines(f.message).slice(0, 3).join('\n');
        lines.push(`| ${cell(`${f.suite} › ${f.name}`)} | ${cell(error)} |`);
      }
    }
  }
  if (reportUrl) lines.push('', `📄 [HTML report](${reportUrl})`);
  return lines.join('\n') + '\n';
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { JUNIT_PATH = '', PLATFORM = '', SHARD = '', MERGED = '', REPORT_URL = '', GITHUB_STEP_SUMMARY, GITHUB_WORKSPACE = '' } = process.env;
  const result = JUNIT_PATH && existsSync(JUNIT_PATH) ? parseJUnit(readFileSync(JUNIT_PATH, 'utf8')) : null;
  const md = renderSummary({ result, platform: PLATFORM, reportUrl: REPORT_URL, shard: SHARD, merged: MERGED === 'true' });
  if (GITHUB_STEP_SUMMARY) appendFileSync(GITHUB_STEP_SUMMARY, md);
  else process.stdout.write(md);
  if (result) for (const line of renderAnnotations(result, { workspace: GITHUB_WORKSPACE })) console.log(line);
}
