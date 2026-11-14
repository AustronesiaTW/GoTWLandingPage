const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const rootDir = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(rootDir, 'get/index.html'), 'utf8');
const sitemap = fs.readFileSync(path.join(rootDir, 'sitemap.xml'), 'utf8');

const scriptMatch = /<script id="gotw-get-redirect">([\s\S]*?)<\/script>/.exec(html);
assert.ok(scriptMatch, 'redirect script must exist in get/index.html');
const script = scriptMatch[1];

const UA = {
    iphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
    iphoneLine: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Safari Line/14.0.0',
    ipadLegacy: 'Mozilla/5.0 (iPad; CPU OS 12_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/12.0 Mobile/15E148 Safari/604.1',
    mac: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15',
    android: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36',
    androidMessenger: 'Mozilla/5.0 (Linux; Android 14; SM-S918B Build/UP1A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/130.0.0.0 Mobile Safari/537.36 [FB_IAB/MESSENGER;FBAV/480.0.0.0;]',
    windows: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36'
};

const APP_STORE = 'https://apps.apple.com/tw/app/id6796952580';
const PLAY = 'https://play.google.com/store/apps/details?id=com.austronesiatw.gotw&referrer=';

function playUrl(campaign) {
    return PLAY + 'utm_source%3Dshare%26utm_medium%3Dshare_text%26utm_campaign%3D' + campaign;
}

function run(userAgent, maxTouchPoints, search) {
    const calls = [];
    const window = {
        navigator: { userAgent: userAgent, maxTouchPoints: maxTouchPoints },
        location: {
            search: search,
            replace: function(url) { calls.push(url); },
            set href(_) { throw new Error('must use location.replace, not href'); },
            assign: function() { throw new Error('must use location.replace, not assign'); }
        }
    };
    vm.runInNewContext(script, { window: window });
    assert.equal(calls.length, 1, 'location.replace must be called exactly once');
    return { target: calls[0], api: window.GoTWGet };
}

const tests = [];
function test(name, fn) { tests.push({ name: name, fn: fn }); }

test('iPhone goes to App Store without pt/ct', function() {
    assert.equal(run(UA.iphone, 5, '?c=tra').target, APP_STORE);
    assert.equal(run(UA.iphoneLine, 5, '?c=thsr').target, APP_STORE);
});

test('legacy iPad UA goes to App Store', function() {
    assert.equal(run(UA.ipadLegacy, 5, '?c=tra').target, APP_STORE);
});

test('iPadOS (Mac UA + multi-touch) goes to App Store', function() {
    assert.equal(run(UA.mac, 5, '?c=tra').target, APP_STORE);
});

test('real Mac (no touch) goes to home page', function() {
    assert.equal(run(UA.mac, 0, '?c=tra').target, '/');
    assert.equal(run(UA.mac, undefined, '?c=tra').target, '/');
    assert.equal(run(UA.mac, 1, '?c=tra').target, '/');
});

test('Android goes to Play Store with encoded referrer', function() {
    assert.equal(run(UA.android, 5, '?c=tra').target, playUrl('tra'));
    assert.equal(run(UA.android, 5, '?c=thsr').target, playUrl('thsr'));
    assert.equal(run(UA.androidMessenger, 5, '?c=thsr').target, playUrl('thsr'));
});

test('desktop and unknown UA go to home page', function() {
    assert.equal(run(UA.windows, 0, '?c=tra').target, '/');
    assert.equal(run('', 0, '?c=tra').target, '/');
    assert.equal(run(undefined, undefined, '').target, '/');
});

test('non-whitelisted c becomes unknown', function() {
    const cases = ['', '?', '?c=', '?c=bus', '?c=TRA', '?c=tra%26x%3D1', '?c=%3Cscript%3E', '?c=tra2', '?x=tra', '?cc=tra'];
    cases.forEach(function(search) {
        assert.equal(run(UA.android, 5, search).target, playUrl('unknown'), 'search=' + search);
    });
});

test('c is read among other query params', function() {
    assert.equal(run(UA.android, 5, '?utm=x&c=thsr&y=1').target, playUrl('thsr'));
    assert.equal(run(UA.android, 5, '?c=tra#frag').target, playUrl('tra'));
});

test('every store target is https (no itms-apps:// or market://)', function() {
    [UA.iphone, UA.android].forEach(function(ua) {
        assert.match(run(ua, 5, '?c=tra').target, /^https:\/\//);
    });
    assert.doesNotMatch(html, /itms-apps:|market:/);
});

test('whitelist is the contract set and easy to extend', function() {
    const api = run(UA.windows, 0, '').api;
    assert.deepEqual(Array.from(api.CAMPAIGNS), ['tra', 'thsr']);
    api.CAMPAIGNS.push('bus');
    assert.equal(api.readCampaign('?c=bus'), 'bus');
});

test('page metadata: noindex, GoTW title/OG, noscript store badges', function() {
    assert.match(html, /<meta name="robots" content="noindex">/);
    assert.match(html, /<title>GoTW[^<]*<\/title>/);
    assert.match(html, /<meta property="og:title" content="GoTW[^"]*">/);
    assert.match(html, /<meta property="og:image" content="https:\/\/[^"]+">/);
    const noscript = /<noscript>([\s\S]*?)<\/noscript>/.exec(html);
    assert.ok(noscript, 'noscript fallback must exist');
    assert.match(noscript[1], /href="https:\/\/play\.google\.com\/store\/apps\/details\?id=com\.austronesiatw\.gotw"/);
    assert.match(noscript[1], /href="https:\/\/apps\.apple\.com\/app\/id6796952580"/);
    assert.match(noscript[1], /google-play-badge\.svg/);
    assert.match(noscript[1], /app-store-badge\.svg/);
});

test('/get is not listed in sitemap.xml', function() {
    assert.doesNotMatch(sitemap, /\/get\b/);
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
    console.log('All ' + tests.length + ' get-redirect tests passed.');
}
