/* Browser gate for the generated tour and the same-origin screens it frames. */
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');

const SITE = path.resolve(__dirname, '..', 'site');
const MATRIX = require('./platform_browser_matrix.json');
const {AUDIT} = require('./a11y_audit.js');
const ENTRY = '/platform/demo/index.html';
const DIRECT = '/platform/demo/faculty/class-setup/index.html';
const FINAL = '/platform/demo/student/hours-record/index.html';
const NAV = (name) => `[data-tour-link="${name}"]`;

function loadPuppeteer() {
  const candidates = [
    process.env.PUP_DIR, 'puppeteer', '/home/damienriehl/.npm/_npx/7d92d9a2d2ccc630/node_modules/puppeteer',
  ].filter(Boolean);
  for (const candidate of candidates) {
    try { return require(candidate); } catch (_) {}
  }
  throw new Error('Puppeteer unavailable (set PUP_DIR or install puppeteer)');
}

async function serveSite() {
  const types = {'.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript',
    '.json': 'application/json', '.woff2': 'font/woff2', '.svg': 'image/svg+xml'};
  const server = http.createServer(async (req, res) => {
    try {
      const pathname = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname);
      const file = path.resolve(SITE, '.' + (pathname.endsWith('/') ? pathname + 'index.html' : pathname));
      assert(file.startsWith(SITE + path.sep));
      const bytes = await fs.promises.readFile(file);
      res.writeHead(200, {'Content-Type': types[path.extname(file)] || 'application/octet-stream'});
      res.end(bytes);
    } catch (_) {
      res.writeHead(404);
      res.end();
    }
  });
  // Listening claims a free port atomically. Busy ports stay with their owners.
  for (let port = 8700; port <= 9999; port++) {
    try {
      await new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(port, '127.0.0.1', () => {
          server.removeListener('error', reject);
          resolve();
        });
      });
      return {server, base: `http://127.0.0.1:${port}`};
    } catch (error) {
      if (error.code !== 'EADDRINUSE') throw error;
    }
  }
  throw new Error('No free loopback port in the allowed range');
}

async function go(page, url) {
  const result = await page.goto(url, {waitUntil: 'load'});
  assert(result?.ok(), `${url}: HTTP ${result?.status()}`);
}

async function follow(page, selector) {
  const href = await page.$eval(selector, (a) => a.href);
  if (href.startsWith(page.url() + '#')) {
    await page.click(selector);
    await page.waitForFunction((target) => location.href === target, {}, href);
  } else {
    const [result] = await Promise.all([page.waitForNavigation({waitUntil: 'load'}), page.click(selector)]);
    assert(result?.ok(), `${href}: HTTP ${result?.status()}`);
  }
  assert.equal(page.url(), href);
}

async function checkScreenLayout(page) {
  await page.waitForFunction(() => {
    const frames = [...document.querySelectorAll('.demo-screen')];
    return frames.length && frames.every((frame) => frame.contentDocument?.body
      && frame.contentDocument.documentElement.scrollHeight <= frame.clientHeight + 1
      && frame.contentDocument.body.offsetHeight <= frame.clientHeight + 1);
  });
  const childFrames = page.frames().filter((frame) => frame.parentFrame() === page.mainFrame());
  for (const frame of childFrames) {
    const state = await frame.evaluate(() => ({
      embed: document.documentElement.classList.contains('demo-embed'),
      large: document.documentElement.classList.contains('type-lg'),
      contentWidth: document.documentElement.scrollWidth,
      width: document.documentElement.clientWidth,
      text: document.body.innerText,
      chrome: [...document.querySelectorAll('.masthead, .chat-topbar, footer, .byok-chip, #disclosure')]
        .some((el) => el.getClientRects().length),
    }));
    assert(state.embed && !state.chrome, `visible chrome in ${frame.url()}`);
    assert(!/\bkeys?\b/i.test(state.text) && !/\bsign[ -]in\b|recording could not be loaded/i.test(state.text),
      `key wording, sign-in, or unavailable sample in ${frame.url()}`);
    assert(state.contentWidth <= state.width + 1, `horizontal overflow in ${frame.url()}`);
    assert.equal(state.large, await page.evaluate(() => document.documentElement.classList.contains('type-lg')));
  }
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  if (page.viewport().width === 390) {
    assert(await page.$eval('.demo-story', (story) =>
      story.getBoundingClientRect().bottom <= document.querySelector('.demo-screen').getBoundingClientRect().top));
  }
}

async function walk(page, base, viewport, mode) {
  await page.setViewport(viewport);
  await page.evaluateOnNewDocument((large) => {
    if (window === window.top) localStorage.setItem('sonsteng-type-lg', large ? '1' : '0');
  }, mode === 'large');
  await go(page, base + ENTRY);
  assert.match(await page.$eval('main', (main) => main.innerText), /keeps nothing you type/i);
  await follow(page, '[data-tour-start="student"]');
  for (const [persona, count] of [['student', 8], ['faculty', 6]]) {
    assert.equal(await page.$(NAV('back')), null);
    for (let step = 1; step <= count; step++) {
      assert.match(page.url(), new RegExp(`/demo/${persona}/`));
      await page.waitForFunction(() => document.activeElement?.id === 'tour-heading');
      const position = await page.$eval('#tour-heading', (heading) => {
        return document.activeElement === heading
          && document.getElementById(heading.getAttribute('aria-describedby')).innerText;
      });
      assert.match(position, new RegExp(`\\b${step} of ${count}\\b`, 'i'));
      await checkScreenLayout(page);
      if (step === count) assert.equal(await page.$eval('#tour-end', (card) => card.getClientRects().length), 0);
      await follow(page, NAV('next'));
    }
    assert(await page.$eval('#tour-end', (card) => card.getClientRects().length));
    // Focus moves on the hash change, one task after the address updates.
    await page.waitForFunction(() => document.getElementById('tour-end').contains(document.activeElement),
      {timeout: 2000});
    await follow(page, NAV(persona === 'student' ? 'continue' : 'home'));
  }
  assert.equal(new URL(page.url()).pathname, '/index.html');
}

async function keyboard(page, base) {
  await go(page, base + DIRECT);
  assert.match(await page.$eval('#tour-heading', (heading) => heading.innerText), /set up the class/i);
  await page.waitForFunction(() => document.activeElement?.id === 'tour-heading');
  for (const action of ['back', 'next', 'switch', 'exit']) {
    await page.keyboard.press('Tab');
    await page.waitForFunction((selector) => document.activeElement?.matches(selector), {}, NAV(action));
    assert(await page.$eval(NAV(action), (link) => {
      const style = getComputedStyle(link);
      return document.activeElement === link && style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) > 0;
    }), `missing focus or focus ring on ${action}`);
  }
  await follow(page, NAV('switch'));
  assert.match(page.url(), /\/student\/start-week\//);
  await follow(page, NAV('exit'));
  assert.equal(new URL(page.url()).pathname, '/index.html');
}

async function withoutScripts(page, base) {
  await page.setJavaScriptEnabled(false);
  await go(page, base + ENTRY);
  await follow(page, '[data-tour-start="student"]');
  assert(await page.$eval('.demo-story .lede', (story) => story.innerText.length > 20));
  await follow(page, NAV('next'));
  await follow(page, NAV('back'));
  assert.match(page.url(), /\/student\/start-week\//);
  await go(page, base + FINAL);
  await follow(page, NAV('next'));
  assert(await page.$eval('#tour-end', (card) => card.getClientRects().length));
  await follow(page, NAV('continue'));
  assert.match(page.url(), /\/faculty\/plan-course\//);
  for (const step of ['start-week', 'pick-matter', 'case-file', 'interview', 'draft-memo', 'hours-record']) {
    await go(page, base + `/platform/demo/student/${step}/index.html`);
    for (const frame of page.mainFrame().childFrames()) {
      assert(await frame.evaluate(() => ![...document.querySelectorAll(
        '.masthead, .breadcrumb, #disclosure, body > footer'
      )].some((element) => element.getClientRects().length)), `visible chrome in ${frame.url()}`);
      if (step === 'draft-memo') {
        assert.match(await frame.$eval('.demo-memo', (memo) => memo.innerText), /invented student work/i);
      }
    }
    assert.match(await page.$eval('.site-footer', (footer) => footer.innerText), /content: cc by/i);
    assert.doesNotMatch(await page.$eval('.site-footer', (footer) => footer.innerText), /bring your own key/i);
    assert.equal(await page.$$eval('footer [data-eb-locked]', (values) =>
      values.filter((value) => value.getClientRects().length > 0).length), 3);
  }
  await go(page, base + '/platform/templates/index.html');
  assert.equal(await page.$eval('.demo-memo', (memo) => memo.getClientRects().length), 0);
  assert(await page.$eval('.masthead', (header) => header.getClientRects().length));
}

async function watch(page, base) {
  await go(page, base + '/platform/demo/student/pick-matter/index.html');
  assert.match(await page.$eval('.demo-sample', (label) => label.innerText), /^sample$/i);
  const catalog = page.frames()[1];
  assert(await catalog.$eval('#catalog-search', (input) => input.disabled));
  assert(await catalog.$eval('[data-catalog-form] button', (button) => button.disabled));
  await page.emulateMediaFeatures([{name: 'prefers-reduced-motion', value: 'no-preference'}]);
  await go(page, base + '/platform/demo/student/interview/index.html');
  const interview = page.frames()[1];
  assert.match(await page.$eval('.demo-story .lede', (story) => story.innerText), /press play sample/i);
  await interview.waitForSelector('.sample-banner__controls button:not(:disabled)', {visible: true});
  assert.match(await interview.$eval('.sample-banner__tag', (label) => label.innerText), /^sample · recorded$/i);
  assert.match(await interview.$eval('.sample-banner__note', (note) => note.innerText), /recorded interview/i);
  assert.equal(await interview.$eval('#stream', (stream) => stream.textContent), '');
  assert.doesNotMatch(await interview.$eval('body', (body) => body.innerText),
    /key|take your transcript with you|prepare debrief/i);
  await interview.click('.sample-banner__controls button');
  const skip = '.sample-banner__controls button:nth-child(2)';
  await interview.waitForSelector(skip + ':not(:disabled)');
  await interview.click(skip);
  await interview.waitForFunction(() => /complete/i.test(document.querySelector('.sample-banner__status').textContent));
  await checkScreenLayout(page);
  assert.doesNotMatch(await interview.$eval('body', (body) => body.innerText), /key/i);
  const returnLink = await interview.$eval('.sample-banner a', (link) => ({url: link.href, target: link.target}));
  assert.deepEqual(returnLink, {url: page.url(), target: '_top'});
  await follow(page, NAV('next'));
  const memo = page.frames()[1];
  assert.match(await memo.$eval('.demo-memo', (section) => section.innerText), /invented student work/i);
  assert.doesNotMatch(await page.$eval('main', (main) => main.innerText), /try this step/i);
}

async function watchLogs(page, base) {
  const sample = require('../data/demo/halvard-sample.json');
  await go(page, base + FINAL);
  const [hours, record] = page.mainFrame().childFrames();
  await hours.waitForSelector('#entries article', {visible: true});
  await record.waitForSelector('#entries article', {visible: true});
  assert.equal(await hours.$$eval('#entries article', (entries) => entries.length), sample.hours_log.entries.length);
  assert.equal(await record.$$eval('#entries article', (entries) => entries.length), sample.practice_record.entries.length);
  for (const frame of [hours, record]) {
    assert.match(await frame.$eval('.demo-sample', (label) => label.innerText), /^sample · invented entries$/i);
    assert.equal(await frame.$eval('#disclosure', (chooser) => chooser.getClientRects().length), 0);
    assert.equal(await frame.$$eval('main :is(button, input, textarea):enabled',
      (controls) => controls.filter((control) => control.getClientRects().length).length), 0);
  }
  assert.doesNotMatch(await page.$eval('main', (main) => main.innerText), /try this step/i);
}

async function missingSample(page, base) {
  await go(page, base + FINAL);
  for (const frame of page.mainFrame().childFrames()) {
    await frame.waitForSelector('#sample-unavailable', {visible: true});
    assert.match(await frame.$eval('#sample-unavailable', (status) => status.innerText),
      /^sample entries are unavailable\.$/i);
    assert.equal(await frame.$eval('#disclosure', (chooser) => chooser.getClientRects().length), 0);
  }
  await follow(page, NAV('next'));
  await page.waitForFunction(() => document.activeElement?.id === 'tour-end-heading');
  await follow(page, NAV('continue'));
}

async function sampleRecordIsolated(page, base) {
  const storageName = 'sonsteng.practice-record.v1';
  const sample = require('../data/demo/halvard-sample.json').practice_record;
  const entry = {date: '2026-10-05', matter_id: 'm01', matter_title: 'Synthetic real record',
    activity: 'interview', scores: [{area: 'rapport_opening', earned: 7, possible: 10}]};
  const raw = JSON.stringify({schema_version: 1, entries: [entry]}, null, 2) + '\n';
  await go(page, base + ENTRY);
  await page.evaluate((key, bytes) => localStorage.setItem(key, bytes), storageName, raw);
  const visit = await page.browserContext().newPage();
  try {
    await visit.evaluateOnNewDocument((key) => {
      for (const method of ['getItem', 'setItem', 'removeItem']) {
        const original = Storage.prototype[method];
        Storage.prototype[method] = function (name, ...args) {
          if (String(name).startsWith(key)) window.realRecordAccessed = true;
          return original.call(this, name, ...args);
        };
      }
    }, storageName);
    // Exercise the same sample app with its input controls enabled, outside Watch.
    await go(visit, base + '/platform/record/index.html?sample=1&embed=1');
    await visit.waitForSelector('#entries article', {visible: true});
    await visit.click('#record details summary');
    await visit.$eval('#import-file', (input, doc) => {
      const files = new DataTransfer();
      files.items.add(new File([JSON.stringify(doc)], 'augmented-record.json'));
      input.files = files.files;
    }, {...sample, entries: [...sample.entries, {...entry, matter_title: 'Temporary practice entry'}]});
    await visit.click('#preview-import');
    await visit.waitForSelector('#apply-import', {visible: true});
    await visit.click('#apply-import');
    await visit.waitForFunction(() => document.querySelector('#entries').innerText.includes('Temporary practice entry'));
    assert.equal(await visit.evaluate(() => !!window.realRecordAccessed), false);
  } finally {
    await visit.close();
  }
  assert.equal(await page.evaluate((key) => localStorage.getItem(key), storageName), raw);
  await go(page, base + FINAL);
  const record = page.mainFrame().childFrames()[1];
  await record.waitForSelector('#entries article', {visible: true});
  assert.equal(await record.$$eval('#entries article', (entries) => entries.length), sample.entries.length);
  assert.doesNotMatch(await record.$eval('#entries', (entries) => entries.innerText),
    /temporary practice entry|synthetic real record/i);
}

async function memory(page, base) {
  const keys = ['sonsteng.weekly-hours.v1', 'sonsteng.practice-record.v1',
    'sonsteng_turns', 'sonsteng_sess', 'sonsteng-type-lg', 'sonsteng_type_lg'];
  await go(page, base + ENTRY);
  const stored = await page.evaluate((sentinels) => {
    for (const store of [localStorage, sessionStorage]) {
      for (const key of sentinels) store.setItem(key, 'saved outside tour');
    }
    localStorage.setItem('sonsteng-type-lg', '1');
    return [JSON.stringify(localStorage), JSON.stringify(sessionStorage)];
  }, keys);
  await page.evaluateOnNewDocument(() => {
    if (new URLSearchParams(location.search).get('embed') !== '1') return;
    for (const method of ['getItem', 'setItem', 'removeItem', 'clear']) {
      Storage.prototype[method] = function () {
        window.unexpectedStorageAccess = true;
        throw new Error('Embedded screen accessed browser storage');
      };
    }
  });
  const {practice_record: sample} = require('../data/demo/halvard-sample.json');
  for (const url of ['hours/index.html', 'record/index.html', 'chat/index.html?sample=1&matter=m05']) {
    const separator = url.includes('?') ? '&' : '?';
    await go(page, base + '/platform/' + url + separator + 'embed=1');
    if (url.startsWith('hours')) {
      await page.type('#learner-id', 'discarded demo input');
      await page.click('#add-entry');
      assert.equal((await page.$$('#entries article')).length, 1);
      await page.reload({waitUntil: 'load'});
      assert.equal(await page.$eval('#learner-id', (input) => input.value), '');
      assert.equal((await page.$$('#entries article')).length, 0);
    } else if (url.startsWith('record')) {
      assert.equal(await page.$eval('#record', (record) => record.hidden), false);
      assert.equal((await page.$$('#entries article')).length, 0);
      assert.equal(await page.$eval('#disclosure', (chooser) => chooser.hidden), true);
      await page.click('#record details summary');
      await page.$eval('#import-file', (input, record) => {
        const files = new DataTransfer();
        files.items.add(new File([JSON.stringify(record)], 'demo-record.json'));
        input.files = files.files;
      }, sample);
      await page.click('#preview-import');
      await page.waitForSelector('#apply-import', {visible: true});
      await page.click('#apply-import');
      assert.equal((await page.$$('#entries article')).length, sample.entries.length);
      await page.reload({waitUntil: 'load'});
      assert.equal((await page.$$('#entries article')).length, 0);
    } else {
      await page.waitForSelector('.sample-banner__controls button:not(:disabled)');
    }
    assert.deepEqual(await page.evaluate(() =>
      [JSON.stringify(localStorage), JSON.stringify(sessionStorage)]), stored);
    assert.equal(await page.evaluate(() => !!window.unexpectedStorageAccess), false);
  }
  for (const app of ['hours', 'record']) {
    await go(page, `${base}/platform/${app}/index.html`);
    assert.equal(await page.$eval('#disclosure', (chooser) => chooser.hidden), false);
  }
}

async function assessmentSteps(page, base) {
  for (const width of [390, 1280]) {
    await page.setViewport({width, height: 900});
    for (const enabled of [true, false]) {
      await page.setJavaScriptEnabled(enabled);
      for (const [step, active] of [['feedback', 'first-pass'], ['rewrite', 'rewrite']]) {
        await go(page, `${base}/platform/demo/student/${step}/index.html`);
        const iframe = await page.$('.demo-screen');
        const frame = await iframe.contentFrame();
        await frame.waitForSelector(`#${active} [data-heading-id="issues"]`, {visible: true});
        const status = await frame.$eval(`#${active} [data-heading-id="issues"]`, (card) => card.innerText);
        assert.match(status, step === 'rewrite' ? /score 6 out of 7/i : /within one week/i);
        assert.equal(await page.$eval('main', (main) => /try this step/i.test(main.innerText)), false);
        assert(await frame.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
        if (enabled) {
          await checkScreenLayout(page);
          await frame.evaluate(() => document.fonts.ready.then(() => true));
          const failures = (await frame.evaluate(AUDIT)).filter(({level}) => level === 'FAIL');
          assert.deepEqual(failures, [], `${step} at ${width}px failed the accessibility audit`);
        }
      }
    }
  }
}

async function homeEntry(page, base) {
  for (const [width, height] of [[390, 844], [1280, 900]]) {
    await page.setViewport({width, height});
    await go(page, base + '/index.html');
    await page.evaluate(() => document.fonts.ready.then(() => true));
    const nav = 'nav a[href="#demo"]';
    assert.match(await page.$eval(nav, (link) => link.innerText), /^try the demo$/i);
    assert(await page.$eval('#demo', (card) => {
      const box = card.getBoundingClientRect();
      return box.top >= 0 && box.bottom <= innerHeight
        && box.bottom < document.querySelector('#already h2').getBoundingClientRect().top
        && document.documentElement.scrollWidth <= innerWidth + 1;
    }), `demo card must fit before the first section heading at ${width}px`);
    assert.match(await page.$eval('#demo', (card) => card.innerText), /preview[\s\S]*placeholder/i);
    await page.screenshot({path: path.join(SITE, '..', 'build', `demo-home-${width}.png`)});
    await follow(page, nav);
    for (const [persona, step] of [['student', 'start-week'], ['faculty', 'plan-course']]) {
      const destination = `/platform/demo/${persona}/${step}/index.html`;
      await follow(page, `#demo a[href="${destination}"]`);
      assert.equal(new URL(page.url()).pathname, destination);
      await checkScreenLayout(page);
      await go(page, base + '/index.html');
    }
  }
}

async function run() {
  assert(MATRIX.pages.some(({family, path}) => family === 'demo' && '/platform/' + path === ENTRY));
  assert.equal(new Set(MATRIX.tourSteps).size, 14, 'browser matrix must cover all tour steps');
  for (const page of MATRIX.tourSteps) assert(fs.existsSync(path.join(SITE, 'platform', page)), page);
  const userDataDir = fs.mkdtempSync(path.join('/tmp', `sonsteng-demo-tour-${process.pid}-`));
  let browser;
  let server;
  let failures = 0;
  let checks = 0;
  try {
    browser = await loadPuppeteer().launch({
      executablePath: process.env.CHROME_BIN || process.env.CHROMIUM_PATH || '/snap/bin/chromium',
      headless: process.env.HEADFUL !== '1' && process.env.HEADLESS !== '0',
      args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-crash-reporter',
        '--disable-breakpad', '--disable-background-networking'],
      userDataDir,
    });
    const hosted = await serveSite();
    server = hosted.server;
    const {base} = hosted;
    async function check(title, action, {blockSample = false} = {}) {
      const context = await browser.createBrowserContext();
      try {
        const page = await context.newPage();
        await page.setViewport({width: 390, height: 844});
        await page.emulateMediaFeatures([{name: 'prefers-reduced-motion', value: 'reduce'}]);
        await page.setRequestInterception(true);
        const errors = [];
        page.on('pageerror', (error) => errors.push(error.message));
        page.on('request', (request) => {
          const url = new URL(request.url());
          if (blockSample && url.pathname === '/platform/demo/sample-data.js') return request.abort();
          if ((url.origin === base && !url.pathname.startsWith('/api/')) || ['data:', 'blob:'].includes(url.protocol)) {
            return request.continue();
          }
          errors.push(`Unexpected request to ${url.origin}${url.pathname}`);
          return request.abort();
        });
        await action(page, base);
        assert.deepEqual(errors, []);
        console.log(`PASS ${title}`);
      } catch (error) {
        failures++;
        console.error(`FAIL ${title} — ${error.message}`);
      } finally {
        checks++;
        await context.close();
      }
    }

    for (const viewport of MATRIX.viewports) {
      for (const mode of MATRIX.typeModes) {
        await check(`both paths at ${viewport.name} in ${mode}`, (page, base) => walk(page, base, viewport, mode));
      }
    }
    await check('direct link, keyboard focus and path switch', keyboard);
    await check('plain links and end card without JavaScript', withoutScripts);
    await check('static Watch controls and recorded interview playback', watch);
    await check('feedback and rewrite at phone and desktop widths with and without JavaScript', assessmentSteps);
    await check('home entry, direct path links, and screenshots at 390 and 1280 pixels', homeEntry);
    await check('memory-only apps and standalone storage choosers', memory);
    await check('Watch hours and record show invented entries with disabled controls', watchLogs);
    await check('missing sample shows one line and the tour can continue', missingSample, {blockSample: true});
    await check('closing a sample record visit discards its new entry and preserves real bytes', sampleRecordIsolated);
  } finally {
    try {
      if (browser) await browser.close();
    } finally {
      try {
        if (server) await new Promise((resolve) => server.close(resolve));
      } finally {
        fs.rmSync(userDataDir, {recursive: true, force: true});
      }
    }
  }
  console.log(`DEMO TOUR ${checks - failures}/${checks} PASS`);
  return failures ? 1 : 0;
}

run().then((code) => { process.exitCode = code; }).catch((error) => {
  console.error('DEMO TOUR ERROR:', error.message);
  process.exitCode = 1;
});
