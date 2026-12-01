const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const rootDir = path.resolve(__dirname, '..');
function read(name) { return fs.readFileSync(path.join(rootDir, name), 'utf8'); }

const llms = read('llms.txt');
const md = read('index.md');
const html = read('index.html');
const robots = read('robots.txt');
const sitemap = read('sitemap.xml');

const PLAY = 'https://play.google.com/store/apps/details?id=com.austronesiatw.gotw';
const APP_STORE = 'https://apps.apple.com/app/id6796952580';
const FEATURES = ['Real time', 'Helper', 'Cities', 'Design'];

const tests = [];
function test(name, fn) { tests.push({ name: name, fn: fn }); }

test('llms.txt starts with "# GoTW" and has a blockquote summary', function() {
    assert.equal(llms.split('\n')[0], '# GoTW');
    assert.match(llms, /^> .+/m);
});

test('llms.txt has both store URLs and the zh-TW section', function() {
    assert.ok(llms.includes(PLAY));
    assert.ok(llms.includes(APP_STORE));
    assert.ok(llms.includes('## 繁體中文'));
});

test('llms.txt markdown links are all absolute https', function() {
    const links = Array.from(llms.matchAll(/\]\(([^)]*)\)/g)).map(function(m) { return m[1]; });
    assert.ok(links.length > 0);
    links.forEach(function(l) { assert.match(l, /^https:\/\//, l); });
});

test('llms.txt does not mention /get', function() {
    assert.doesNotMatch(llms, /\/get\b/);
});

test('llms.txt links the Markdown home page and the file exists', function() {
    const m = /\[Home \(Markdown\)\]\(https:\/\/www\.austronesia\.tw(\/[^)]+)\)/.exec(llms);
    assert.ok(m, 'markdown home link must exist');
    assert.ok(fs.existsSync(path.join(rootDir, m[1])), m[1] + ' must exist');
});

test('index.md exists without front matter and has features and store URLs', function() {
    assert.ok(!md.startsWith('---'));
    FEATURES.forEach(function(f) { assert.ok(md.includes(f), f); });
    assert.ok(md.includes(PLAY));
    assert.ok(md.includes(APP_STORE));
});

test('index.html has exactly one markdown alternate link to an existing file', function() {
    const links = html.match(/<link[^>]*rel="alternate"[^>]*type="text\/markdown"[^>]*>/g) || [];
    assert.equal(links.length, 1);
    const href = /href="([^"]+)"/.exec(links[0])[1];
    assert.ok(fs.existsSync(path.join(rootDir, href)), href + ' must exist');
});

test('robots.txt Content-Signal is inside the User-agent: * group with exact value', function() {
    const group = robots.split(/\n\s*\n/).find(function(g) { return /^User-agent: \*$/m.test(g); });
    assert.ok(group, 'User-agent: * group must exist');
    const lines = group.split('\n').filter(function(l) { return /^Content-Signal:/.test(l); });
    assert.equal(lines.length, 1);
    assert.equal(lines[0], 'Content-Signal: search=yes, ai-input=yes, ai-train=yes');
    assert.match(group, /^Allow: \/$/m);
});

test('robots.txt keeps the Sitemap line', function() {
    assert.match(robots, /^Sitemap: https:\/\/www\.austronesia\.tw\/sitemap\.xml$/m);
});

test('sitemap.xml does not list llms.txt or the markdown file', function() {
    assert.doesNotMatch(sitemap, /llms\.txt/);
    assert.doesNotMatch(sitemap, /\.md\b/);
});

test('new files contain no credential-like words', function() {
    // words are split so this test file does not match itself
    const words = ['to' + 'ken', 'sec' + 'ret', 'api' + '_key'];
    const re = new RegExp(words.join('|'), 'i');
    ['llms.txt', 'index.md', 'robots.txt', 'tests/agent-files.test.js'].forEach(function(f) {
        assert.doesNotMatch(read(f), re, f);
    });
});

let failed = 0;
tests.forEach(function(t) {
    try {
        t.fn();
        console.log('ok - ' + t.name);
    } catch (error) {
        failed += 1;
        console.error('not ok - ' + t.name);
        console.error(error);
    }
});

if (failed > 0) {
    process.exitCode = 1;
} else {
    console.log('All ' + tests.length + ' agent-files tests passed.');
}
