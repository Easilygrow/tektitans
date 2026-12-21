// content/faq.json and content/blog.json are read by both the app and the API: keep them well formed.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const faq = require('../../content/faq.json');
const fs = require('node:fs');
const path = require('node:path');
const posts = require('../../content/blog.json');
const redirects = require('../../content/blog-redirects.json');
const PUBLIC = path.resolve(__dirname, '../../client/public');

test('faq: candidate and company lists of [question, answer]', () => {
  for (const key of ['candidate', 'company']) {
    assert.ok(Array.isArray(faq[key]) && faq[key].length > 0, key);
    for (const item of faq[key]) {
      assert.equal(item.length, 2);
      assert.match(item[0], /\?$/, `question should end with "?": ${item[0]}`);
      assert.ok(item[1].length > 20);
    }
  }
});

test('blog: every post has the fields the pages use and a unique URL-safe slug', () => {
  const slugs = new Set();
  for (const p of posts) {
    assert.match(p.slug, /^[a-z0-9]+(-[a-z0-9]+)*$/, p.slug);
    assert.ok(!slugs.has(p.slug), `duplicate slug ${p.slug}`); slugs.add(p.slug);
    assert.ok(p.title && p.description && p.author, p.slug);
    assert.match(p.date, /^\d{4}-\d{2}-\d{2}$/);
    assert.ok(Array.isArray(p.tags) && Array.isArray(p.body) && p.body.length > 5, p.slug);
    assert.ok(p.description.length <= 200, `description too long for search results: ${p.slug}`);
  }
});

test('blog: post pictures exist in client/public and have alt text', () => {
  for (const p of posts) {
    for (const key of ['image', 'ogImage']) {
      if (!p[key]) continue;
      assert.match(p[key], /^\/blog\/[a-z0-9-]+\.(svg|jpg|png|webp)$/, `${p.slug} ${key}`);
      assert.ok(fs.existsSync(path.join(PUBLIC, p[key])), `missing ${p[key]}`);
    }
    if (p.image) assert.ok(p.imageAlt, `${p.slug}: imageAlt`);
  }
});

test('blog: redirects point from removed posts to live posts', () => {
  const slugs = new Set(posts.map((p) => p.slug));
  for (const [from, to] of Object.entries(redirects)) {
    assert.ok(!slugs.has(from), `${from} is still a live post`);
    assert.ok(to === '' || slugs.has(to), `${from} -> ${to}: no such post`);
  }
});
