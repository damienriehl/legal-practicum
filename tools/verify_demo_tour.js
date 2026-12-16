/* Browser gate for the generated tour and the same-origin screens it frames. */
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {serveSite} = require('./serve_built_site.js');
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
  await memo.waitForSelector('.demo-memo', {visible: true});
  assert.match(await memo.$eval('.demo-memo', (section) => section.innerText), /invented student work/i);
  assert(await memo.$eval('main h1', (heading) => heading.getClientRects().length));
  assert(await memo.$eval('main .lede', (intro) => intro.getClientRects().length));
  assert.equal(await memo.$$eval('.toc-rail, .template-doc', (handouts) => {
    if (!handouts.length) throw new Error('missing templates collection');
    return handouts.filter((item) => item.getClientRects().length).length;
  }), 0);
  await checkScreenLayout(page);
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

// The frame address ends in a fragment, so goto() with the same address only
// scrolls. A real reload is what discards the visitor's temporary edits.
async function reloadFrame(frame) {
  await Promise.all([
    frame.waitForNavigation({waitUntil: 'load'}),
    frame.evaluate(() => { location.reload(); }).catch(() => {}),
  ]);
}

async function openEditableSample(frame) {
  const address = new URL(frame.url());
  address.searchParams.delete('watch');
  await frame.goto(address.href, {waitUntil: 'load'});
  await frame.waitForSelector('#entries article', {visible: true});
  return address.href;
}

async function sampleRecordIsolated(page, base) {
  const storageName = 'sonsteng.practice-record.v1';
  const sample = require('../data/demo/halvard-sample.json').practice_record;
  const entry = {date: '2026-10-05', matter_id: 'm01', matter_title: 'Synthetic real record',
    activity: 'interview', scores: [{area: 'rapport_opening', earned: 7, possible: 10}]};
  const raw = JSON.stringify({schema_version: 1, entries: [entry]}, null, 2) + '\n';
  await go(page, base + ENTRY);
  await page.evaluate((storageName, bytes) => localStorage.setItem(storageName, bytes), storageName, raw);
  const visit = await page.browserContext().newPage();
  try {
    await visit.evaluateOnNewDocument((storageName) => {
      for (const method of ['getItem', 'setItem', 'removeItem']) {
        const original = Storage.prototype[method];
        Storage.prototype[method] = function (name, ...args) {
          if (String(name).startsWith(storageName)) window.realRecordAccessed = true;
          return original.call(this, name, ...args);
        };
      }
    }, storageName);
    await go(visit, base + FINAL);
    const record = visit.mainFrame().childFrames()[1];
    await openEditableSample(record);
    await record.click('#record details summary');
    await record.$eval('#import-file', (input, doc) => {
      const files = new DataTransfer();
      files.items.add(new File([JSON.stringify(doc)], 'augmented-record.json'));
      input.files = files.files;
    }, {...sample, entries: [...sample.entries, {...entry, matter_title: 'Temporary practice entry'}]});
    await record.click('#preview-import');
    await record.waitForSelector('#apply-import', {visible: true});
    await record.click('#apply-import');
    await record.waitForFunction(() => document.querySelector('#entries').innerText.includes('Temporary practice entry'));
    assert.equal(await record.evaluate(() => !!window.realRecordAccessed), false);
  } finally {
    await visit.close();
  }
  assert.equal(await page.evaluate((storageName) => localStorage.getItem(storageName), storageName), raw);
  await go(page, base + FINAL);
  const record = page.mainFrame().childFrames()[1];
  await record.waitForSelector('#entries article', {visible: true});
  assert.equal(await record.$$eval('#entries article', (entries) => entries.length), sample.entries.length);
  assert.doesNotMatch(await record.$eval('#entries', (entries) => entries.innerText),
    /temporary practice entry|synthetic real record/i);
}

async function memory(page, base) {
  const storageNames = ['sonsteng.weekly-hours.v1', 'sonsteng.practice-record.v1',
    'sonsteng_turns', 'sonsteng_sess', 'sonsteng-type-lg'];
  await go(page, base + ENTRY);
  const stored = await page.evaluate((sentinels) => {
    for (const store of [localStorage, sessionStorage]) {
      for (const storageName of sentinels) store.setItem(storageName, 'saved outside tour');
    }
    localStorage.setItem('sonsteng-type-lg', '1');
    return [JSON.stringify(localStorage), JSON.stringify(sessionStorage)];
  }, storageNames);
  await page.evaluateOnNewDocument(() => {
    if (!window.frameElement?.matches('.demo-tour iframe.demo-screen')) return;
    for (const method of ['getItem', 'setItem', 'removeItem', 'clear']) {
      Storage.prototype[method] = function () {
        window.unexpectedStorageAccess = true;
        throw new Error('Embedded screen accessed browser storage');
      };
    }
  });
  await go(page, base + FINAL);
  const [hours, record] = page.mainFrame().childFrames();
  const hoursUrl = await openEditableSample(hours);
  const count = (await hours.$$('#entries article')).length;
  const initialLearner = await hours.$eval('#learner-id', (input) => input.value);
  await hours.$eval('#learner-id', (input) => {
    input.value = 'Temporary learner';
    input.dispatchEvent(new Event('input'));
  });
  await hours.click('#add-entry');
  assert.equal((await hours.$$('#entries article')).length, count + 1);
  assert.equal(await hours.evaluate(() => !!window.unexpectedStorageAccess), false);
  assert.equal(hours.url(), hoursUrl);
  await reloadFrame(hours);
  await hours.waitForSelector('#entries article', {visible: true});
  assert.equal((await hours.$$('#entries article')).length, count);
  assert.equal(await hours.$eval('#learner-id', (input) => input.value), initialLearner);
  assert.equal(await hours.evaluate(() => !!window.unexpectedStorageAccess), false);
  assert.equal(await record.evaluate(() => !!window.unexpectedStorageAccess), false);

  await go(page, base + '/platform/demo/student/interview/index.html');
  const [interview] = page.mainFrame().childFrames();
  await interview.waitForSelector('.sample-banner__controls button:not(:disabled)', {visible: true});
  assert.equal(await interview.evaluate(() => !!window.unexpectedStorageAccess), false);
  assert.deepEqual(await page.evaluate(() =>
    [JSON.stringify(localStorage), JSON.stringify(sessionStorage)]), stored);
}

async function standaloneFlaggedLinks(page, base) {
  const sample = require('../data/demo/halvard-sample.json').hours_log;
  const HoursLog = require('../app/hours/hours-core.js');
  // The stored week must be valid on its own: IDs take no spaces, and
  // contributions cite entry IDs.
  const hours = {...sample, learner_id: 'synthetic-stored-learner', entries: [], contribution_log: []};
  assert.equal(HoursLog.readEnvelope(JSON.stringify(HoursLog.envelope([hours], hours.week.start))).status, 'ok');
  const entry = {date: '2026-10-05', matter_id: 'm01', matter_title: 'Synthetic stored record',
    activity: 'interview', scores: [{area: 'rapport_opening', earned: 7, possible: 10}]};
  const record = JSON.stringify({schema_version: 1, entries: [entry]});
  const flags = '?embed=1&sample=1&watch=1#demo-watch';
  await go(page, base + ENTRY);
  await page.evaluate((hoursBytes, recordBytes) => {
    localStorage.setItem('sonsteng.weekly-hours.v1', hoursBytes);
    localStorage.setItem('sonsteng.practice-record.v1', recordBytes);
    localStorage.setItem('sonsteng-type-lg', '1');
  }, JSON.stringify(HoursLog.envelope([hours], hours.week.start)), record);

  await go(page, base + '/platform/hours/index.html' + flags);
  const hoursMode = '[data-mode="persistent"]';
  await page.waitForSelector(hoursMode, {visible: true});
  await page.click(hoursMode);
  assert.equal(await page.$eval('#learner-id', (input) => input.value), hours.learner_id);
  await page.click('#add-entry');
  const text = await page.$$('#entries .entry-grid input[type="text"]');
  await text[0].type('Synthetic stored project');
  await text[2].type('Synthetic stored activity');
  await page.waitForFunction(() => /autosaved/i.test(document.getElementById('storage-status').innerText));
  await page.reload({waitUntil: 'load'});
  await page.waitForSelector(hoursMode, {visible: true});
  await page.click(hoursMode);
  await page.waitForSelector('#entries article', {visible: true});
  assert.equal((await page.$$('#entries article')).length, 1);
  assert.equal(await page.$eval('#entries .entry-grid input[type="text"]', (input) => input.value),
    'Synthetic stored project');
  assert.equal(await page.$eval('#learner-id', (input) => input.value), hours.learner_id);

  await go(page, base + '/platform/record/index.html' + flags);
  const recordMode = '[data-record-mode="persistent"]';
  await page.waitForSelector(recordMode, {visible: true});
  await page.click(recordMode);
  await page.waitForSelector('#entries article', {visible: true});
  assert.equal(await page.$eval('#entries h3', (heading) => heading.innerText), entry.matter_title);
  assert.equal(await page.evaluate(() => localStorage.getItem('sonsteng.practice-record.v1')), record);

  await go(page, base + '/platform/templates/index.html' + flags);
  await page.waitForSelector('.masthead', {visible: true});
  await page.waitForSelector('.template-doc', {visible: true});
  assert.equal(await page.$eval('.demo-memo', (memo) => memo.getClientRects().length), 0);
  assert(await page.evaluate(() => document.documentElement.classList.contains('type-lg')));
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
    await page.waitForSelector('#demo .demo-privacy', {visible: true});
    assert.match(await page.$eval('#demo .demo-privacy', (notice) => notice.innerText),
      /the demo keeps nothing you type after you leave/i);
    assert(await page.$eval('#demo', (card) => {
      const notice = card.querySelector('.demo-privacy').getBoundingClientRect();
      const links = [...card.querySelectorAll('a')];
      return notice.top >= 0 && links.length === 2 &&
        links.every((link) => notice.bottom <= link.getBoundingClientRect().top);
    }), 'the notice must be visible above both direct path links');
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
    await check('framed hours, record and interview leave browser storage untouched', memory);
    await check('shared frame URLs open ordinary pages with saved work and type size', standaloneFlaggedLinks);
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
