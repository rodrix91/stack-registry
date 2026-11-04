import test from 'node:test';
import assert from 'node:assert/strict';
import { htmlLinkTargets } from './html-link-targets.mjs';

test('finds exact href/src attributes regardless of HTML quoting or case', () => {
  assert.deepEqual(htmlLinkTargets(`
    <A HREF='/about/'>About</A><img SRC=/img/logo.svg>
    <a class='x' href="/pricing/?plan=1">Pricing</a>
    <source srcset="/one.png 1x, /two.png 2x" src='/fallback.png'>
  `), ['/about/', '/img/logo.svg', '/pricing/?plan=1', '/fallback.png']);
});

test('does not mistake comments, data attributes, or plain text for links', () => {
  assert.deepEqual(htmlLinkTargets(`
    <!-- <a href="/comment/"> --><div data-href="/tracking/" data-src='/data/'>
    <p title='href="/title/"'>text</p><a name='just-an-anchor'>x</a>
    <a href='/real/'>Live</a>
  `), ['/real/']);
});

test('ignores tags inside script, style, textarea, template, and title content', () => {
  assert.deepEqual(htmlLinkTargets(`
    <script src='/real-script.js'>const html = '<a href="/fake/">';</script>
    <style>.x:before{content:'<img src="/css-fake.png">'}</style>
    <textarea><a href='/textarea-fake/'>No</a></textarea>
    <template><img src='/template-fake.png'></template>
    <title><a href='/title-fake/'>No</a></title>
    <svg><![CDATA[<a href='/cdata-fake/'>]]></svg>
    <a href='/real/'>Yes</a>
  `), ['/real-script.js', '/real/']);
});

test('preserves quoted greater-than symbols and decodes HTML URL entities', () => {
  assert.deepEqual(htmlLinkTargets(`
    <a title='a > b' href='/search/?q=one&amp;sort=two'>Search</a>
    <img src='/team&#38;partners.svg'>
    <a href='/quoted?value=&quot;ok&quot;'>Quote</a>
  `), ['/search/?q=one&sort=two', '/team&partners.svg', '/quoted?value="ok"']);
});

test('handles malformed input without inventing links or looping forever', () => {
  assert.deepEqual(htmlLinkTargets('<!-- <img src="/hidden">'), []);
  assert.deepEqual(htmlLinkTargets('<script>var x="<img src=/hidden>"'), []);
  assert.deepEqual(htmlLinkTargets('plain < and <<a href="/yes">'), ['/yes']);
  assert.deepEqual(htmlLinkTargets('<a href="/unfinished'), []);
  assert.throws(() => htmlLinkTargets(null), /must be a string/);
});
