import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(here, '..');
const webDistDir = path.join(rootDir, 'web', 'dist');

const requiredFiles = [
  'index.html',
  '.nojekyll',
  'turath-graph.json',
  path.join('exports', 'turath-graph.sqlite')
];

for (const rel of requiredFiles) {
  const full = path.join(webDistDir, rel);
  if (!fs.existsSync(full)) {
    throw new Error(`Missing built Web Explorer artifact: ${full}. Run 'npm run build' first.`);
  }
}

const originUrl = execFileSync('git', ['remote', 'get-url', 'origin'], {
  cwd: rootDir,
  encoding: 'utf8',
  env: process.env
}).trim();

if (!originUrl) {
  throw new Error('Could not resolve git origin remote URL.');
}

const authorName =
  execFileSync('git', ['config', 'user.name'], {
    cwd: rootDir,
    encoding: 'utf8',
    env: process.env
  }).trim() || 'Ridlo Abelian';

const authorEmail =
  execFileSync('git', ['config', 'user.email'], {
    cwd: rootDir,
    encoding: 'utf8',
    env: process.env
  }).trim() || 'ridlofalaky@gmail.com';

const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8')) as {
  version: string;
};

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'turath-gh-pages-'));

try {
  fs.cpSync(webDistDir, tmpDir, { recursive: true });

  const runGit = (args: string[]): void => {
    execFileSync('git', args, {
      cwd: tmpDir,
      stdio: 'inherit',
      env: process.env
    });
  };

  runGit(['init', '-b', 'gh-pages']);
  runGit(['config', 'user.name', authorName]);
  runGit(['config', 'user.email', authorEmail]);
  runGit(['add', '-A']);
  runGit(['commit', '-m', `deploy: turath-graph v${pkg.version} web explorer`]);
  runGit(['push', '--force', originUrl, 'gh-pages:gh-pages']);

  console.log(`Deployed ${webDistDir} to origin/gh-pages successfully.`);
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
