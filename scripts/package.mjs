// Builds the submission ZIP required by the brief (report §4):
//   <Group>.zip
//   └── <Group>/
//       ├── <Group>_Report.pdf|.docx
//       └── code.zip        ← the runnable project, without credentials or installed dependencies
//
// Usage (from the repository root):
//   node scripts/package.mjs <GroupName> <path/to/report.pdf|.docx>
//
// The project files are exactly what git tracks or would track (`git ls-files -co --exclude-standard`),
// so .env, node_modules, dist, out, cache, .anvil and the forge-std submodule are never included.
// The ZIPs are written in Node (scripts/zip.mjs): no external zip/tar tool needed.
import { execFileSync } from 'node:child_process';
import { existsSync, rmSync, mkdirSync } from 'node:fs';
import { basename, extname, join, resolve } from 'node:path';
import { fileEntry, writeZip } from './zip.mjs';

const [group, report] = process.argv.slice(2);
if (!group || !/^[A-Za-z0-9_-]+$/.test(group) || !report) {
  console.error('Usage: node scripts/package.mjs <GroupName> <report.pdf|report.docx>');
  console.error('GroupName: letters, digits, _ or - only (it becomes a folder and file name).');
  process.exit(1);
}
const ext = extname(report).toLowerCase();
if (!['.pdf', '.docx'].includes(ext) || !existsSync(report)) {
  console.error(`Report must be an existing .pdf or .docx file: ${report}`);
  process.exit(1);
}

const root = resolve(import.meta.dirname, '..');
const out = join(root, 'submission');
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

// 1. code.zip from the files git tracks or would track (never ignored files, never the submodule content).
const files = execFileSync('git', ['ls-files', '-co', '--exclude-standard'], { cwd: root, encoding: 'utf8' })
  .split('\n')
  .filter((f) => f && f !== 'contracts/lib/forge-std' && !f.startsWith('submission/'));
const forbidden = files.filter((f) => /(^|\/)(\.env|node_modules|dist|out|cache|\.anvil)(\/|$)/.test(f) && !f.endsWith('.env.example'));
if (forbidden.length) {
  console.error(`Refusing to package forbidden files:\n${forbidden.join('\n')}`);
  process.exit(1);
}
const codeZip = join(out, 'code.zip');
writeZip(codeZip, files.map((f) => fileEntry(f, join(root, f))));

// 2. <Group>.zip = one folder <Group>/ holding the report (renamed as the brief asks) beside code.zip.
writeZip(join(out, `${group}.zip`), [
  fileEntry(`${group}/${group}_Report${ext}`, report),
  fileEntry(`${group}/code.zip`, codeZip),
]);
rmSync(codeZip);

console.log(`Packaged ${files.length} project files.`);
console.log(`Submission: ${join(out, `${group}.zip`)}`);
console.log(`  ${group}/${group}_Report${ext}  (from ${basename(report)})`);
console.log(`  ${group}/code.zip`);
