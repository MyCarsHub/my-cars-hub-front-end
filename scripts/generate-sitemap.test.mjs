import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SWITCH = 'src/app/pages/landing/driver-landing-open.ts';
const SITE = 'https://www.mycarshub.app.br';

const EMPTY = '<style>.blog-list__error{}</style><div class="blog-list__empty">';
const ERROR = '<div class="blog-list__error">';
const POSTS = '<a class="blog-card" href="/blog/contrato">';
const POST =
  '<script type="application/ld+json" data-seo-jsonld="blog-posting">{"datePublished":"2027-01-05T10:00:00"}</script>';

/** Runs the generator on a copy with just the files it reads. `blog` maps a path to its HTML. */
function run(blog, { driverOpen = false } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'seo-'));
  const out = join(root, 'dist/app/browser');
  try {
    for (const file of [
      'public/robots.txt',
      'public/sitemap.xml',
      'src/app/services/seo.service.ts',
      SWITCH,
    ]) {
      cpSync(join(REPO, file), join(root, file));
    }
    if (driverOpen) {
      const source = readFileSync(join(root, SWITCH), 'utf8');
      writeFileSync(
        join(root, SWITCH),
        source.replace('DRIVER_LANDING_OPEN = false', 'DRIVER_LANDING_OPEN = true'),
      );
    }
    writeFileSync(join(root, 'angular.json'), '{"projects":{"app":{}}}');
    mkdirSync(join(out, 'blog'), { recursive: true });
    for (const file of ['llms.txt', 'llms-full.txt'])
      cpSync(join(REPO, 'public', file), join(out, file));
    writeFileSync(
      join(out, 'index.csr.html'),
      '<head>\n<meta name="robots" content="noindex, nofollow">\n<title>x</title>',
    );
    for (const [path, html] of Object.entries(blog)) {
      mkdirSync(join(out, path), { recursive: true });
      writeFileSync(join(out, path, 'index.html'), html);
    }
    execFileSync(process.execPath, [join(REPO, 'scripts/generate-sitemap.mjs'), root], {
      env: { ...process.env, SITE_ORIGIN: '' },
      stdio: 'pipe',
    });
    const read = (file) =>
      existsSync(join(out, file)) ? readFileSync(join(out, file), 'utf8') : null;
    return {
      list: read('blog/index.html'),
      post: read('blog/contrato/index.html'),
      fallback: read('blog/fallback.html'),
      sitemap: read('sitemap.xml'),
      llms: [read('llms.txt'), read('llms-full.txt')],
    };
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

test('empty blog: the page stays, but no public file sends anyone to it', () => {
  const site = run({ blog: EMPTY });
  assert.equal(site.list, EMPTY);
  assert.equal(site.fallback, null);
  assert.ok(!site.sitemap.includes(`${SITE}/blog`));
  for (const llms of site.llms) assert.ok(!llms.includes(`${SITE}/blog`));
  assert.ok(site.sitemap.includes(`<loc>${SITE}/administradora</loc>`));
});

test('with posts: list and post enter the sitemap by themselves, with the real date', () => {
  const site = run({ blog: POSTS, 'blog/contrato': POST });
  assert.ok(site.sitemap.includes(`<loc>${SITE}/blog</loc>`));
  assert.ok(
    site.sitemap.includes(`<loc>${SITE}/blog/contrato</loc>\n    <lastmod>2027-01-05</lastmod>`),
  );
  for (const llms of site.llms) assert.ok(llms.includes(`(${SITE}/blog)`));
  assert.ok(site.fallback.includes('<title>x</title>'));
  assert.ok(!site.fallback.includes('robots'));
});

test('API down during the build: no error page is published and no post is marked noindex', () => {
  const site = run({ blog: ERROR, 'blog/contrato': '<div class="blog-detail__error">' });
  assert.equal(site.list, null);
  assert.equal(site.post, null);
  assert.ok(!site.fallback.includes('noindex'));
  assert.ok(!site.sitemap.includes(`${SITE}/blog`));
});

test('driver page: named nowhere while closed; open, its link replaces "not on sale"', () => {
  const closed = run({ blog: EMPTY });
  assert.ok(!closed.sitemap.includes('/motorista-dono'));
  for (const llms of closed.llms) {
    assert.ok(!llms.includes('/motorista-dono'));
    assert.ok(llms.includes('ainda não está à venda'));
  }
  const open = run({ blog: EMPTY }, { driverOpen: true });
  assert.ok(open.sitemap.includes(`<loc>${SITE}/motorista-dono</loc>`));
  for (const llms of open.llms) {
    assert.ok(llms.includes(`(${SITE}/motorista-dono)`));
    assert.ok(!llms.includes('ainda não está à venda'));
  }
});
