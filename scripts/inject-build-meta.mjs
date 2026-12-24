import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const commit = process.env.RENDER_GIT_COMMIT || process.env.GITHUB_SHA || '';
if (!/^[0-9a-f]{40}$/i.test(commit)) {
  console.log('Skipping build metadata injection: no valid commit SHA is available.');
  process.exit(0);
}

const htmlPath = join(process.cwd(), 'dist', 'index.html');
let html = readFileSync(htmlPath, 'utf8');
const meta = '<meta name="satoro-build-commit" content="' + commit + '">';

if (/<meta name=["']satoro-build-commit["']/i.test(html)) {
  html = html.replace(/<meta name=["']satoro-build-commit["'][^>]*>/i, meta);
} else if (/<head[^>]*>/i.test(html)) {
  html = html.replace(/<head[^>]*>/i, match => match + '\n    ' + meta);
} else {
  throw new Error('The exported web document has no head element.');
}

writeFileSync(htmlPath, html);
console.log('Injected SATORO GOJO build commit ' + commit + ' into the web document.');
