const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createHash } = require('node:crypto');
const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const context = { document: { readyState: 'loading', addEventListener() {} }, window: {} };
vm.runInNewContext(read('js/i18n.js').replace(/\n\}\)\(\);\s*$/, '\nwindow.data = {translations, PAGE_METADATA};})();'), context);
const { translations, PAGE_METADATA } = context.window.data;
const locales = ['en', 'zh-TW', 'id', 'vi', 'ko', 'th', 'tl'];
const names = ['English', '繁體中文', 'Bahasa Indonesia', 'Tiếng Việt', '한국어', 'ไทย', 'Tagalog'];
const route = l => l === 'en' ? '/' : `/${l.toLowerCase()}/`;
const url = l => 'https://www.austronesia.tw' + route(l);
const decode = s => s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const attrs = tag => Object.fromEntries(Array.from(tag.matchAll(/([\w:-]+)=(['"])(.*?)\2/g), m => [m[1], decode(m[3])]));
const tags = (html, tag) => Array.from(html.matchAll(new RegExp(`<${tag}\\b[^>]*>`, 'g')), m => attrs(m[0]));
const english = read('index.html');
const messages = h => Array.from(h.matchAll(/<([\w]+)\b[^>]*data-msg=(["'])([^"']+)\2[^>]*>([\s\S]*?)<\/\1>/g));
const sorted = a => a.slice().sort();
// Preserve non-language head content, all body elements, attributes and script code.
function structure(h) {
    return h.replace(/<!--[\s\S]*?-->/g, '')
        .replace(/<head>[\s\S]*?<\/head>/, head => head
            .replace(/<title>[\s\S]*?<\/title>/g, '')
            .replace(/<meta\b[^>]*>/g, tag => /^(description|og:|twitter:)/.test(attrs(tag).name || attrs(tag).property || '') ? '' : tag)
            .replace(/<link\b[^>]*>/g, tag => ['canonical', 'alternate'].includes(attrs(tag).rel) ? '' : tag)
            .replace(/("description"\s*:\s*)"[^"]*"/g, '$1""'))
        .replace(/<script src="\/?js\/i18n.js"><\/script>/g, '')
        .replace(/<script\b([^>]*)>([\s\S]*?)<\/script>/g, (_, attributes, code) => '<script' + attributes + ' data-code-hash="' + createHash('sha256').update(code.trim()).digest('hex') + '"></script>')
        .replace(/(<html) lang="[^"]*"/, '$1')
        .replace(/ aria-current="page"/g, '')
        .replace(/(src|href)="\/?(lib|css|img|js)\//g, '$1="/$2/')
        .replace(/<br\s*\/?\s*>/g, '')
        .replace(/>[^<]+</g, '><').replace(/\s+/g, ' ').trim();
}
const sitemap = read('sitemap.xml');
const llmsPages = read('llms.txt').split('## Pages\n')[1].split('\n## ')[0];
for (const locale of locales) {
    const h = locale === 'en' ? english : read(locale.toLowerCase() + '/index.html');
    const entries = messages(h);
    assert.deepEqual(sorted(entries.map(m => m[3])), sorted(messages(english).map(m => m[3])), locale + ' key counts');
    assert.deepEqual(sorted([...new Set(entries.map(m => m[3]))]), sorted(Object.keys(translations[locale])));
    for (const m of entries) assert.equal(decode(m[4].replace(/<br\s*\/?\s*>/g, '\n')), translations[locale][m[3]], locale + '.' + m[3]);
    assert.equal(decode(h.match(/<title>(.*?)<\/title>/)[1]), PAGE_METADATA[locale].title);
    assert.equal(structure(h), structure(english), locale + ' layout');
    assert.equal(tags(h, 'html')[0].lang, locale);
    const links = tags(h, 'link');
    assert.deepEqual(links.filter(a => a.hreflang).map(a => [a.hreflang, a.href]).sort(), [...locales, 'x-default'].map(l => [l, url(l === 'x-default' ? 'en' : l)]).sort());
    assert.deepEqual(links.filter(a => a.rel === 'canonical').map(a => a.href), [url(locale)]);
    const metas = tags(h, 'meta');
    const values = key => metas.filter(a => a.property === key || a.name === key).map(a => a.content);
    assert.deepEqual(values('og:url'), [url(locale)]);
    assert.deepEqual(values('og:locale'), [PAGE_METADATA[locale].ogLocale]);
    assert.deepEqual(sorted(values('og:locale:alternate')), sorted(locales.filter(l => l !== locale).map(l => PAGE_METADATA[l].ogLocale)));
    for (const key of ['description', 'og:title', 'og:description', 'twitter:title', 'twitter:description']) {
        assert.equal(values(key).length, 1);
        assert.ok(values(key)[0].trim());
        if (locale !== 'en') assert.notEqual(values(key)[0], tags(english, 'meta').find(a => a.name === key || a.property === key).content);
    }
    const schemas = Array.from(h.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g), m => JSON.parse(m[1]));
    const originalSchemas = Array.from(english.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g), m => JSON.parse(m[1]));
    assert.equal(schemas.length, 2);
    assert.ok(schemas[0].description);
    if (locale !== 'en') assert.notEqual(schemas[0].description, originalSchemas[0].description);
    schemas[0].description = originalSchemas[0].description;
    assert.deepEqual(schemas, originalSchemas);
    const footer = h.match(/<p class="language-links">([\s\S]*?)<\/p>/)[1];
    assert.deepEqual(tags(footer, 'a'), locales.map(l => ({href: route(l), lang: l, ...(l === locale ? {'aria-current': 'page'} : {})})));
    assert.deepEqual(Array.from(footer.matchAll(/<a\b[^>]*>(.*?)<\/a>/g), m => m[1]), names);
    for (const pattern of [/<span class="sr-only" lang="en">Toggle navigation<\/span>/, /<h2 lang="en">We /, /<p lang="en">&copy;/, /<a href="\/privacy.html" lang="en">Privacy<\/a>/, /<a href="\/term-of-service.html" lang="en">Terms of Service<\/a>/]) assert.match(h, pattern);
    if (locale !== 'en') {
        assert.doesNotMatch(h, /<script[^>]+src=["'][^"']*i18n\.js/);
        assert.equal(links.filter(a => a.type === 'text/markdown').length, 0);
        for (const m of h.matchAll(/\b(?:src|href)="([^"]+)"/g)) {
            const ref = decode(m[1]);
            if (/^(https?:|mailto:|#)/.test(ref)) continue;
            assert.match(ref, /^\/(?!\/)/);
            const local = path.join(root, ref.split(/[?#]/)[0]);
            assert.ok(fs.existsSync(local), ref);
            if (fs.statSync(local).isDirectory()) assert.ok(fs.existsSync(path.join(local, 'index.html')));
        }
        assert.ok(llmsPages.includes('](' + url(locale) + ')'));
    }
    assert.equal(Array.from(sitemap.matchAll(/<loc>(.*?)<\/loc>/g)).filter(m => m[1] === url(locale)).length, 1);
    console.log('ok - ' + locale + ' translations, layout, metadata, links, resources and discovery');
}
console.log('All 7 locale-pages tests passed.');
