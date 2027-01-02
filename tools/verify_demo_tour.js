/* Browser gate for the generated tour and the same-origin screens it frames. */
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {serveSite} = require('./serve_built_site.js');
const path = require('node:path');

const SITE = path.resolve(__dirname, '..', 'site');
const MATRIX = require('./platform_browser_matrix.json');
const {AUDIT} = require('./a11y_audit.js');
const DEMO_COPY = require('../data/copy/demo.json');
const {anchors} = require('../app/demo/guide.js');
const ENTRY = '/platform/demo/index.html';
const DIRECT = '/platform/demo/faculty/class-setup/index.html';
const FINAL = '/platform/demo/student/hours-record/index.html';
const NAV = (name) => `[data-tour-link="${name}"]`;
const AFTER = (name) => `.demo-after ${NAV(name)}`;
const ARRIVAL_VIEWPORTS = [{width: 390, height: 844}, {width: 1280, height: 800}];
const STEPS = {
  student: ['start-week', 'pick-matter', 'case-file', 'interview', 'draft-memo', 'feedback', 'rewrite', 'hours-record'],
  faculty: ['plan-course', 'class-setup', 'grade-submission', 'rewrite-cycle', 'class-standing', 'oral-exercise'],
};
const stepPath = (persona, step) => `/platform/demo/${persona}/${step}/index.html`;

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

// A reader who arrives on a step must see where they are before the framed screen.
async function assertAtTop(page, label) {
  await page.waitForFunction(() => [...document.querySelectorAll('.demo-screen')]
    .every((frame) => frame.contentDocument?.readyState === 'complete'));
  // A frame scrolls to its fragment after it loads, so give that scroll time to land.
  await new Promise((resolve) => setTimeout(resolve, 150));
  const state = await page.evaluate(() => {
    const box = (id) => document.getElementById(id).getBoundingClientRect();
    return {scrollY: window.scrollY, height: innerHeight,
      position: box('tour-position').top, top: box('tour-heading').top, bottom: box('tour-heading').bottom};
  });
  assert(Math.abs(state.scrollY) <= 1, `${label}: the page arrived scrolled to ${state.scrollY}px`);
  assert(state.position >= 0 && state.top >= 0 && state.bottom <= state.height,
    `${label}: step position and heading must sit in the first viewport, got ${JSON.stringify(state)}`);
}

async function checkAfterNavigation(page, first, label) {
  const state = await page.evaluate(() => {
    const [lead, after] = document.querySelectorAll('nav.demo-controls');
    const frames = [...document.querySelectorAll('.demo-screen')];
    const links = (nav) => [...nav.querySelectorAll('a')].map((link) => [link.dataset.tourLink, link.href, link.innerText.trim()]);
    return {
      count: document.querySelectorAll('nav.demo-controls').length,
      inAfter: !!after?.closest('.demo-after'),
      lead: links(lead), after: after ? links(after) : [],
      leadLabel: lead.getAttribute('aria-label'),
      afterLabel: (after?.getAttribute('aria-labelledby') || '').split(/\s+/).filter(Boolean)
        .map((id) => document.getElementById(id)?.innerText.trim()).join(' '),
      follows: !!after && frames.every((frame) =>
        frame.compareDocumentPosition(after) & Node.DOCUMENT_POSITION_FOLLOWING
        && after.getBoundingClientRect().top >= frame.getBoundingClientRect().bottom),
    };
  });
  assert.equal(state.count, 2, `${label}: expected one navigation before and one after the screens`);
  assert(state.inAfter && state.follows, `${label}: the second navigation must follow every framed screen`);
  assert.deepEqual(state.after.map(([action]) => action),
    first ? ['next', 'switch', 'exit'] : ['back', 'next', 'switch', 'exit'], label);
  assert.deepEqual(state.after, state.lead, `${label}: both navigations must carry the same links`);
  assert(state.after.every(([, href, text]) => href && text), `${label}: every link needs an address and a name`);
  assert(state.afterLabel && state.leadLabel && state.afterLabel !== state.leadLabel,
    `${label}: the two navigations need distinct names, got ${JSON.stringify([state.leadLabel, state.afterLabel])}`);
}

async function endCardShown(page, scripts = true) {
  assert(await page.$eval('#tour-end', (card) => {
    const box = card.getBoundingClientRect();
    return card.getClientRects().length > 0 && box.top >= -1 && box.top < innerHeight;
  }), 'the end card must be visible in the viewport');
  if (scripts) {
    await page.waitForFunction(() => document.getElementById('tour-end').contains(document.activeElement),
      {timeout: 2000});
  }
}

async function arrival(page, base) {
  for (const viewport of ARRIVAL_VIEWPORTS) {
    const at = (name) => `${name} at ${viewport.width}x${viewport.height}`;
    await page.setViewport(viewport);
    for (const [persona, steps] of Object.entries(STEPS)) {
      await go(page, base + '/index.html');
      await follow(page, `#demo a[href="${stepPath(persona, steps[0])}"]`);
      await assertAtTop(page, at(`${persona} home start link`));
      await go(page, base + ENTRY);
      await follow(page, `[data-tour-start="${persona}"]`);
      await assertAtTop(page, at(`${persona} entry start link`));
      // A keyboard user who presses Enter on Next must see where focus landed, with no further key.
      await page.focus(NAV('next'));
      const [keyed] = await Promise.all([page.waitForNavigation({waitUntil: 'load'}), page.keyboard.press('Enter')]);
      assert(keyed?.ok(), at(`${persona} keyboard Next`));
      assert.equal(new URL(page.url()).pathname, stepPath(persona, steps[1]));
      await page.waitForFunction(() => document.activeElement?.id === 'tour-heading');
      assert.equal(await page.$eval('#tour-heading', (heading) => {
        const style = getComputedStyle(heading);
        return style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) > 0;
      }), true, at(`${persona} heading ring after a keyboard arrival`));
      await assertAtTop(page, at(`${persona} keyboard Next`));
      await follow(page, NAV('back'));
      for (let i = 0; i < steps.length; i++) {
        const label = at(`${persona}/${steps[i]}`);
        assert.equal(new URL(page.url()).pathname, stepPath(persona, steps[i]));
        await checkScreenLayout(page);
        await assertAtTop(page, label + ' via Next');
        await checkAfterNavigation(page, i === 0, label);
        await follow(page, AFTER('next'));
      }
      await endCardShown(page);
      for (let i = steps.length - 2; i >= 0; i--) {
        // Back comes from the first navigation on even steps and the second on odd steps.
        await follow(page, i % 2 ? AFTER('back') : NAV('back'));
        assert.equal(new URL(page.url()).pathname, stepPath(persona, steps[i]));
        await checkScreenLayout(page);
        await assertAtTop(page, at(`${persona}/${steps[i]}`) + ' via Back');
      }
      await follow(page, AFTER('switch'));
      await checkScreenLayout(page);
      await assertAtTop(page, at(`Switch path from ${persona}`));
      await follow(page, AFTER('exit'));
      assert.equal(new URL(page.url()).pathname, '/index.html');
    }
    for (const step of MATRIX.tourSteps) {
      await go(page, `${base}/platform/${step}`);
      await checkScreenLayout(page);
      await assertAtTop(page, at(step) + ' by direct address');
    }
  }
}

async function arrivalWithoutScripts(page, base) {
  await page.setJavaScriptEnabled(false);
  for (const viewport of ARRIVAL_VIEWPORTS) {
    const at = (name) => `${name} at ${viewport.width}x${viewport.height} without JavaScript`;
    await page.setViewport(viewport);
    for (const [persona, steps] of Object.entries(STEPS)) {
      await go(page, base + ENTRY);
      await follow(page, `[data-tour-start="${persona}"]`);
      for (let i = 0; i < steps.length; i++) {
        const label = at(`${persona}/${steps[i]}`);
        assert.equal(new URL(page.url()).pathname, stepPath(persona, steps[i]));
        await assertAtTop(page, label + ' via Next');
        await checkAfterNavigation(page, i === 0, label);
        await follow(page, AFTER('next'));
      }
      await endCardShown(page, false);
      await follow(page, AFTER('back'));
      await assertAtTop(page, at(`${persona} via Back`));
      await follow(page, AFTER('switch'));
      await assertAtTop(page, at(`Switch path from ${persona}`));
    }
    for (const step of MATRIX.tourSteps) {
      await go(page, `${base}/platform/${step}`);
      await assertAtTop(page, at(step) + ' by direct address');
    }
  }
}

const HOME_PHONES = [{width: 320, height: 568}, {width: 360, height: 740}, {width: 390, height: 844}, {width: 414, height: 896}];

// The floating Comments button must never cover the demo card's text, wherever the reader scrolls.
async function homeCommentsButton(page, base) {
  for (const viewport of HOME_PHONES) {
    for (const large of [false, true]) {
      const label = `home at ${viewport.width}px in ${large ? 'Large Type' : 'Standard'}`;
      await page.setViewport(viewport);
      await go(page, base + '/index.html');
      await page.evaluate((on) => localStorage.setItem('sonsteng-type-lg', on ? '1' : '0'), large);
      await go(page, base + '/index.html');
      assert.equal(await page.evaluate(() => document.documentElement.classList.contains('type-lg')), large, label);
      await page.evaluate(() => document.fonts.ready.then(() => true));
      await page.waitForSelector('#cOpen');
      const state = await page.evaluate(async () => {
        const frame = () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        const button = document.getElementById('cOpen');
        const card = document.getElementById('demo');
        const start = {scrollY: window.scrollY, cardTop: card.getBoundingClientRect().top, height: innerHeight};
        const top = card.getBoundingClientRect().top + window.scrollY;
        const bottom = top + card.offsetHeight;
        const hits = [];
        let shown = 0;
        let hiddenClear = 0;
        for (let y = Math.max(0, top - innerHeight); y <= bottom + 24; y += 12) {
          window.scrollTo({top: y, behavior: 'instant'});
          await frame();
          if (Math.abs(window.scrollY - y) > 1) hits.push([y, 'the page did not reach this scroll position']);
          const box = button.getBoundingClientRect();
          const visible = getComputedStyle(button).visibility !== 'hidden' && button.getClientRects().length > 0;
          const area = card.getBoundingClientRect();
          const near = area.top < box.bottom && area.bottom > box.top && area.left < box.right && area.right > box.left;
          if (visible) shown++;
          if (!visible && !near) hiddenClear++;
          if (!visible) continue;
          const walker = document.createTreeWalker(card, NodeFilter.SHOW_TEXT);
          for (let node; (node = walker.nextNode());) {
            if (!node.data.trim()) continue;
            const range = document.createRange();
            range.selectNodeContents(node);
            for (const line of range.getClientRects()) {
              if (line.left < box.right && line.right > box.left && line.top < box.bottom && line.bottom > box.top) {
                hits.push([window.scrollY, node.data.trim().slice(0, 40)]);
              }
            }
          }
        }
        window.scrollTo({top: bottom + 24, behavior: 'instant'});
        await frame();
        const after = getComputedStyle(button).visibility !== 'hidden' && button.getClientRects().length > 0;
        return {start, hits, shown, hiddenClear, after};
      });
      assert.deepEqual(state.hits, [], `${label}: the Comments button covers demo card text`);
      assert.equal(state.hiddenClear, 0, `${label}: the Comments button hid while clear of the card`);
      assert(state.after, `${label}: the Comments button must return once the card has scrolled away`);
      if (viewport.width === 390 && !large) {
        assert.equal(state.start.scrollY, 0);
        assert(state.start.cardTop > 0 && state.start.cardTop < state.start.height,
          `the demo card must start in the first viewport, got ${JSON.stringify(state.start)}`);
        console.log(`  home demo card top ${Math.round(state.start.cardTop)}px of ${state.start.height}px at 390x844 Standard`);
      }
    }
  }
  await page.evaluate(() => localStorage.removeItem('sonsteng-type-lg'));
}

// The step title is the page's lead heading, so a framed page's own title must sit clearly beneath it.
async function assertStepTitleLeads(page, label) {
  const step = await page.$eval('#tour-heading', (heading) => parseFloat(getComputedStyle(heading).fontSize));
  const childFrames = page.frames().filter((frame) => frame.parentFrame() === page.mainFrame());
  let titles = 0;
  for (const frame of childFrames) {
    const sizes = await frame.evaluate(() => Object.fromEntries(['h1', 'h2', 'h3'].map((tag) =>
      [tag, [...document.querySelectorAll(tag)].filter((heading) => heading.getClientRects().length)
        .map((heading) => parseFloat(getComputedStyle(heading).fontSize))])));
    titles += sizes.h1.length;
    for (const size of sizes.h1) {
      assert(size <= step * 0.9, `${label}: framed title ${size}px against step title ${step}px in ${frame.url()}`);
    }
    // Inside the frame the page keeps its own order: title, then sections, then their parts.
    if (!sizes.h1.length) continue;
    const title = Math.min(...sizes.h1);
    const section = sizes.h2.length ? Math.max(...sizes.h2) : null;
    if (section !== null) {
      assert(section < title, `${label}: framed h2 ${section}px against framed h1 ${title}px in ${frame.url()}`);
    }
    for (const size of sizes.h3) {
      assert(size < title && (section === null || size < section),
        `${label}: framed h3 ${size}px against h2 ${section}px and h1 ${title}px in ${frame.url()}`);
    }
  }
  return titles;
}

// Room a closed native select keeps for its arrow, beyond its padding and border.
const SELECT_ARROW = 16;

function selectedLabelFits(control) {
  const style = getComputedStyle(control);
  const pen = document.createElement('canvas').getContext('2d');
  pen.font = style.font;
  const room = control.getBoundingClientRect().width - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight)
    - parseFloat(style.borderLeftWidth) - parseFloat(style.borderRightWidth);
  return {label: control.selectedOptions[0].text, needs: Math.ceil(pen.measureText(control.selectedOptions[0].text).width), room};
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
  await assertStepTitleLeads(page, `${page.viewport().width}px`);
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
      await assertAtTop(page, `${persona} step ${step} at ${viewport.name} in ${mode}`);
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
  // The reopen button is the last control in the tour navigation.
  await page.keyboard.press('Tab');
  await page.waitForFunction(() => document.activeElement?.matches('[data-guide-open]'));
  assert(await page.$eval('[data-guide-open]', (button) => {
    const style = getComputedStyle(button);
    return style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) > 0;
  }), 'missing focus ring on the guide button');
  // Every control in the framed screen is locked, so the next stop is the frame itself.
  const resting = await page.$eval('.demo-screen', (frame) => getComputedStyle(frame).outlineColor);
  await page.keyboard.press('Tab');
  await page.waitForFunction(() => document.activeElement?.matches('.demo-screen'));
  await page.waitForFunction((resting) => {
    const style = getComputedStyle(document.activeElement);
    return style.outlineStyle === 'solid' && parseFloat(style.outlineWidth) >= 2 && style.outlineColor !== resting;
  }, {timeout: 2000}, resting);
  await page.keyboard.press('Tab');
  await page.waitForFunction((selector) => document.activeElement?.matches(selector), {}, AFTER('back'));
  assert.equal(await page.$eval('.demo-screen', (frame) => getComputedStyle(frame).outlineColor), resting);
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
  await assertAtTop(page, 'first student step without JavaScript');
  for (const viewport of ARRIVAL_VIEWPORTS) {
    await page.setViewport(viewport);
    for (const [persona, steps] of Object.entries(STEPS)) {
      for (const step of steps) {
        await go(page, base + stepPath(persona, step));
        const titles = await assertStepTitleLeads(page, `${step} at ${viewport.width}px without JavaScript`);
        if (['pick-matter', 'class-setup'].includes(step)) assert.equal(titles, 1);
      }
    }
  }
  await page.setViewport(ARRIVAL_VIEWPORTS[0]);
  await go(page, base + stepPath('student', 'start-week'));
  await follow(page, NAV('next'));
  await assertAtTop(page, 'second student step without JavaScript');
  await follow(page, NAV('back'));
  assert.match(page.url(), /\/student\/start-week\//);
  await assertAtTop(page, 'first student step by Back without JavaScript');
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
  const clipped = await hours.$$eval('#entries textarea', (areas) => {
    if (!areas.some((area) => area.value.length > 40)) throw new Error('missing a sample narrative');
    return areas.filter((area) => area.scrollHeight > area.clientHeight + 1).map((area) => area.value.slice(0, 40));
  });
  assert.deepEqual(clipped, [], 'a disabled narrative box hides part of its text');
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

async function suppressGuideOnArrival(page) {
  await page.evaluateOnNewDocument(() => {
    if (window === window.top) sessionStorage.setItem('sonsteng.demo-guide.v1', 'closed');
  });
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
    // A fresh tab has its own guide choice. Keep the dock off the import controls.
    await suppressGuideOnArrival(visit);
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
    assert(await visit.$eval(GUIDE, (dialog) => dialog.hidden));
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
        const chrome = (target) => target.evaluate(() =>
          [...document.querySelectorAll('.chat-topbar, body > footer')].map((el) => el.getClientRects().length > 0));
        if (!enabled) {
          // The hidden target alone must drop the framed page's own header and license footer.
          assert.deepEqual(await chrome(frame), [false, false], `${step} frame shows its own chrome with scripts off at ${width}px`);
          assert.equal(await frame.evaluate(() => document.querySelector(':target').getClientRects().length), 0);
        }
        if (enabled) {
          await checkScreenLayout(page);
          await frame.evaluate(() => document.fonts.ready.then(() => true));
          const failures = (await frame.evaluate(AUDIT)).filter(({level}) => level === 'FAIL');
          assert.deepEqual(failures, [], `${step} at ${width}px failed the accessibility audit`);
        }
      }
      if (!enabled) {
        await go(page, `${base}/platform/chat/assessment.html?sample=1`);
        const shown = await page.evaluate(() =>
          [...document.querySelectorAll('.chat-topbar, body > footer')].map((el) => el.getClientRects().length > 0));
        assert.deepEqual(shown, [true, true], `the unframed feedback page lost its chrome with scripts off at ${width}px`);
      }
    }
  }
  await page.setJavaScriptEnabled(true);
}

async function facultyPlanning(page, base) {
  await go(page, base + '/platform/faculty/planner/index.html');
  const subject = '#faculty-subject';
  const length = '#faculty-length';
  await page.waitForSelector(subject + ':not(:disabled)', {visible: true});
  assert.equal(await page.$eval(subject, (control) => control.selectedOptions[0].text), 'Criminal law and procedure');
  await page.evaluate(() => document.fonts.ready.then(() => true));
  for (const large of [false, true]) {
    await page.evaluate((large) => document.documentElement.classList.toggle('type-lg', large), large);
    const fit = await page.$eval(length, selectedLabelFits);
    assert(fit.needs + SELECT_ARROW <= fit.room, 'standalone planner cuts off its length label: ' + JSON.stringify(fit));
  }
  await page.evaluate(() => document.documentElement.classList.remove('type-lg'));
  const matters = '[data-faculty-subject-result]:not([hidden]) .faculty-matters a';
  async function assertMatterTargets() {
    const heights = await page.$$eval(matters, (links) => links.map((link) => link.getBoundingClientRect().height));
    assert(heights.length && heights.every((height) => height >= 44), JSON.stringify(heights));
  }
  await page.waitForSelector(matters + '[href*="m05-dwi-meridian"]', {visible: true});
  await assertMatterTargets();
  await page.select(subject, 'family');
  await page.waitForSelector(matters, {visible: true});
  await assertMatterTargets();
  await page.select(subject, 'administrative');
  await page.waitForSelector('[data-faculty-no-matters]', {visible: true});
  assert.match(await page.$eval('[data-faculty-no-matters]', (line) => line.innerText), /no matter yet/i);
  const count = () => page.$$eval('[data-faculty-deliverables]:not([hidden]) li', (items) => items.length);
  const semester = await count();
  await page.select(length, 'short');
  assert((await count()) < semester);
  await go(page, base + '/platform/faculty/class-setup/index.html');
  await page.waitForSelector('#faculty-attendance:not(:disabled)', {visible: true});
  const attendance = () => page.$$eval('[data-faculty-attendance-result]', (lines) => lines
    .filter((line) => line.getClientRects().length)
    .map((line) => [line.dataset.facultyAttendanceResult, line.closest('[aria-live]').getAttribute('aria-live')]));
  assert.deepEqual(await attendance(), [['required', 'polite']]);
  const required = await page.$eval('[data-faculty-attendance-result="required"]', (line) => line.innerText);
  await page.select('#faculty-attendance', 'optional');
  assert.equal(await page.$eval('#faculty-attendance', (control) => control.value), 'optional');
  assert.deepEqual(await attendance(), [['optional', 'polite']]);
  const optional = await page.$eval('[data-faculty-attendance-result="optional"]', (line) => line.innerText);
  assert(optional.trim() && optional !== required);

  await go(page, base + stepPath('faculty', 'plan-course'));
  const frame = await (await page.$('.demo-screen')).contentFrame();
  const geometry = await frame.$eval(length, (control) => {
    const card = control.closest('.card');
    const box = card.getBoundingClientRect();
    const style = getComputedStyle(card);
    const bounds = control.getBoundingClientRect();
    return {
      value: control.value,
      fits: bounds.left >= box.left + parseFloat(style.paddingLeft) + card.clientLeft - 1
        && bounds.right <= box.left + card.clientLeft + card.clientWidth - parseFloat(style.paddingRight) + 1,
      overflow: document.documentElement.scrollWidth > innerWidth + 1,
    };
  });
  assert.deepEqual(geometry, {value: 'semester', fits: true, overflow: false});
  await frame.evaluate(() => document.fonts.ready.then(() => true));
  for (const large of [false, true]) {
    await page.evaluate((large) => document.documentElement.classList.toggle('type-lg', large), large);
    await frame.waitForFunction((large) => document.documentElement.classList.contains('type-lg') === large, {}, large);
    const fit = await frame.$eval(length, selectedLabelFits);
    assert(fit.needs + SELECT_ARROW <= fit.room, 'framed planner cuts off its length label: ' + JSON.stringify(fit));
  }
  // A locked link goes nowhere, so it must not keep the look of a link.
  const locked = await frame.$$eval('main a[aria-disabled="true"]', (links) => links.map((link) => {
    const style = getComputedStyle(link);
    return style.color === getComputedStyle(link.parentElement).color && style.textDecorationLine === 'none'
      && getComputedStyle(link, '::after').content === 'none' && !link.hasAttribute('href');
  }));
  assert(locked.length >= 5 && locked.every(Boolean), JSON.stringify(locked));
}

async function facultyGrading(page, base) {
  const sample = require('../data/demo/halvard-sample.json');
  const instrument = require('../data/curriculum/assessment-instrument.json').content;
  const cutoff = instrument.thresholds.default_redo_eligible_below;
  const maximum = instrument.scale.maximum;
  const cap = maximum - 1;
  const path = base + '/platform/faculty/grading/index.html';
  const sampleHeading = sample.first_pass.result.assessment.headings[0];
  const score = '#original-' + sampleHeading.heading_id + '-input';
  await go(page, path);
  await page.waitForSelector(score + ':not(:disabled)', {visible: true});
  const geometry = await page.evaluate(() => {
    const view = document.querySelector('#faculty-first-pass');
    const memo = view.querySelector('.faculty-memo');
    const feedback = view.querySelector('.faculty-feedback');
    return {
      stacked: memo.getBoundingClientRect().bottom <= feedback.getBoundingClientRect().top,
      headings: !!memo.querySelector('h2') && !!feedback.querySelector('h2'),
      overflow: document.documentElement.scrollWidth > innerWidth + 1,
      heights: [...view.querySelectorAll('select')].map((control) => control.getBoundingClientRect().height),
    };
  });
  assert(geometry.stacked && geometry.headings && !geometry.overflow, JSON.stringify(geometry));
  assert(geometry.heights.every((height) => height >= 44));
  for (const value of [cutoff - 1, cutoff]) {
    await page.select(score, String(value));
    const open = value < cutoff;
    const status = await page.$eval(score, (control) => control.closest('article')
      .querySelector('[data-grade-rewrite]:not([hidden])').dataset.gradeRewrite);
    assert.equal(status, open ? 'open' : 'closed');
    assert.match(await page.$eval('#faculty-first-pass [role="status"]', (live) => live.textContent),
      open ? /rewrite is open/i : /rewrite closed/i);
    // The card already shows both states, so the announcement must not print a third line.
    const live = await page.$eval(score, (control) => {
      const region = control.closest('article').querySelector('[role="status"]');
      const box = region.getBoundingClientRect();
      const style = getComputedStyle(region);
      return {area: box.width * box.height, clipped: style.clipPath, overflow: style.overflow, position: style.position};
    });
    assert.deepEqual(live, {area: 1, clipped: 'inset(50%)', overflow: 'hidden', position: 'absolute'});
  }

  await page.reload({waitUntil: 'load'});
  const expected = sample.first_pass.result.assessment.headings;
  assert.deepEqual(await page.$$eval('#faculty-first-pass select', (controls) => controls.map((c) => +c.value)),
    expected.map((entry) => entry.score));
  const reached = [];
  for (let i = 0; i < 12 && reached.length < expected.length; i++) {
    await page.keyboard.press('Tab');
    const active = await page.evaluate(() => {
      const control = document.activeElement;
      if (!control.matches('#faculty-first-pass select')) return null;
      const style = getComputedStyle(control);
      return {id: control.id, focusRing: style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) > 0};
    });
    if (!active) continue;
    assert(active.focusRing, active.id);
    reached.push(active.id);
    await page.keyboard.press('ArrowUp');
    await page.waitForFunction((id) => {
      const control = document.getElementById(id);
      const heading = control.closest('article').querySelector('h3').textContent;
      const live = control.closest('article').querySelector('[role="status"]');
      return live.getAttribute('aria-live') === 'polite' && live.textContent.includes(heading);
    }, {}, active.id);
  }
  assert.deepEqual(reached, expected.map(({heading_id}) => 'original-' + heading_id + '-input'));

  const returned = '#returned-' + sampleHeading.heading_id + '-input';
  await page.evaluate(() => { location.hash = '#demo-rewrite'; });
  await page.waitForSelector(returned + ':not(:disabled)', {visible: true});
  await page.waitForSelector('#faculty-first-pass', {hidden: true});
  assert(await page.$eval(score, (control) => control.disabled));
  // A returned rewrite is final at every score, so no score may offer another rewrite.
  const returnedCard = () => page.$eval(returned, (control) => {
    const card = control.closest('article');
    const refusal = card.querySelector('[data-grade-refusal]');
    const box = refusal.getBoundingClientRect();
    const select = control.getBoundingClientRect();
    const style = getComputedStyle(refusal);
    return {
      heading: card.querySelector('h3').innerText,
      text: card.querySelector('header').innerText,
      live: card.querySelector('[role="status"]').textContent,
      refusal: box.height ? refusal.innerText : null,
      beside: box.top >= select.bottom && box.top - select.bottom <= 16,
      marked: style.borderLeftStyle === 'solid' && parseFloat(style.borderLeftWidth) >= 4
        && style.color !== getComputedStyle(card).color
        && getComputedStyle(refusal.querySelector('.faculty-refusal__label'), '::before').content !== 'none',
    };
  });
  for (const value of [instrument.scale.minimum, cutoff - 1, cutoff]) {
    if (value > cap) continue;
    await page.select(returned, String(value));
    const card = await returnedCard();
    assert.doesNotMatch(card.text + card.live, /rewrite is open|one week/i);
    assert.match(card.text, /final/i);
    assert.match(card.live, /final/i);
    assert.equal(card.refusal, null);
  }
  assert.doesNotMatch(await page.$eval('#faculty-rewrite', (view) => view.innerText), /one week/i);
  const previous = await page.$eval(returned, (control) => control.value);
  await page.select(returned, String(maximum));
  assert.equal(await page.$eval(returned, (control) => control.value), previous);
  const refused = await returnedCard();
  assert.match(refused.live, new RegExp('^' + refused.heading + '\\. .*at most ' + cap + '\\b', 'i'));
  assert.match(refused.refusal, new RegExp('at most ' + cap + '\\b', 'i'));
  assert(!refused.refusal.includes(refused.heading), 'the visible refusal must not repeat the heading name');
  assert(refused.beside && refused.marked, JSON.stringify(refused));
  await page.select(returned, previous === String(cap) ? String(cap - 1) : String(cap));
  assert.equal((await returnedCard()).refusal, null);
  await page.evaluate(() => { location.hash = ''; });
  await page.waitForSelector(score + ':not(:disabled)', {visible: true});
  await page.waitForSelector('#faculty-rewrite', {hidden: true});
  assert(await page.$eval(returned, (control) => control.disabled));

  await go(page, path + '?rewrite=1');
  await page.waitForSelector(returned + ':not(:disabled)', {visible: true});
}

async function facultyOral(page, base) {
  const sample = require('../data/demo/halvard-sample.json').oral_assessment;
  const scale = require('../data/curriculum/assessment-instrument.json').content.scale;
  await go(page, base + '/platform/faculty/oral/index.html');
  const scores = 'select[data-oral-score]';
  const score = scores + ':not(:disabled)';
  const total = '[data-oral-total]';
  await page.waitForSelector(score, {visible: true});
  assert.equal(await page.$$eval(scores, (controls) => controls.length), Object.keys(sample.sections).length);
  assert(await page.$$eval(scores, (controls) =>
    controls.every((control) => control.getBoundingClientRect().height >= 44)));
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  assert.equal(await page.$eval(total, (output) => output.innerText.trim()),
    sample.point_total + ' out of ' + Object.keys(sample.sections).length * scale.maximum);
  const item = Object.keys(sample.sections)[0];
  const selector = '#oral-' + item;
  const next = sample.sections[item] === scale.maximum ? scale.minimum : scale.maximum;
  await page.select(selector, String(next));
  const updated = sample.point_total - sample.sections[item] + next;
  assert.match(await page.$eval(total, (output) => output.innerText), new RegExp('^' + updated + ' out of'));
  await page.select(selector, '');
  assert.match(await page.$eval(total, (output) => output.innerText), /incomplete/i);
  await page.select('#oral-letter-grade', sample.letter_grade === 'A' ? 'B' : 'A');
  await page.$eval('#oral-critique', (field) => { field.value = ''; });
  await page.type('#oral-critique', 'Sample visit comment.');
  await page.reload({waitUntil: 'load'});
  assert.equal(await page.$eval(selector, (control) => +control.value), sample.sections[item]);
  assert.equal(await page.$eval('#oral-letter-grade', (control) => control.value), sample.letter_grade);
  assert.equal(await page.$eval('#oral-critique', (field) => field.value), sample.critique);
}

// At desktop width the form is the wide column, with the short summary above it and no empty half.
async function facultyOralLayout(page, base) {
  await page.setViewport({width: 1280, height: 800});
  const measure = () => {
    const box = (selector) => document.querySelector(selector).getBoundingClientRect();
    const criteria = document.querySelector('[data-oral-section] p');
    const pen = document.createElement('canvas').getContext('2d');
    pen.font = getComputedStyle(criteria).font;
    const average = pen.measureText(criteria.textContent).width / criteria.textContent.length;
    const [summary, form, main] = [box('.faculty-oral__summary'), box('[data-faculty-oral]'), box('main')];
    return {
      stacked: summary.bottom <= form.top,
      summaryShare: summary.height / form.height,
      formShare: form.width / main.width,
      characters: Math.round(criteria.getBoundingClientRect().width / average),
      scoreBeside: [...document.querySelectorAll('[data-oral-section]')].every((section) =>
        section.querySelector('select').getBoundingClientRect().left >= section.querySelector('p').getBoundingClientRect().right),
      overflow: document.documentElement.scrollWidth > innerWidth + 1,
    };
  };
  await go(page, base + '/platform/faculty/oral/index.html');
  await page.evaluate(() => document.fonts.ready.then(() => true));
  const alone = await page.evaluate(measure);
  assert(alone.stacked && alone.scoreBeside && !alone.overflow && alone.summaryShare < 0.35
    && alone.characters >= 55 && alone.characters <= 75, JSON.stringify(alone));
  await go(page, base + stepPath('faculty', 'oral-exercise'));
  const frame = await (await page.$('.demo-screen')).contentFrame();
  await frame.evaluate(() => document.fonts.ready.then(() => true));
  const framed = await frame.evaluate(measure);
  assert(framed.stacked && framed.scoreBeside && !framed.overflow && framed.summaryShare < 0.35
    && framed.formShare > 0.9 && framed.characters >= 45 && framed.characters <= 75, JSON.stringify(framed));
  await page.setViewport({width: 390, height: 844});
  await go(page, base + '/platform/faculty/oral/index.html');
  const phone = await page.evaluate(measure);
  assert(phone.stacked && !phone.scoreBeside && !phone.overflow, JSON.stringify(phone));
}

async function facultyOralBack(page, base) {
  const sample = require('../data/demo/halvard-sample.json').oral_assessment;
  const [section, points] = Object.entries(sample.sections)[0];
  const score = '#oral-' + section;
  const critique = '#oral-critique';
  const path = base + '/platform/faculty/oral/index.html';
  let restored = false;
  page.on('console', (message) => {
    if (message.text() === 'faculty oral persisted pageshow') restored = true;
  });
  await page.evaluateOnNewDocument((url) => {
    if (location.href === url) window.addEventListener('pageshow', (event) => {
      if (event.persisted) console.debug('faculty oral persisted pageshow');
    });
  }, path);
  await go(page, path);
  await page.waitForSelector(score + ':not(:disabled)', {visible: true});
  const changedScore = points === 7 ? '1' : '7';
  await page.select(score, changedScore);
  await page.$eval(critique, (field) => { field.value = ''; });
  await page.type(critique, 'Sample visit comment.');
  assert.equal(await page.$eval(score, (control) => control.value), changedScore);
  assert.equal(await page.$eval(critique, (field) => field.value), 'Sample visit comment.');
  await go(page, base + '/platform/faculty/standing/index.html');
  await page.goBack({waitUntil: 'load'});
  await page.waitForFunction((score, critique, points, text) =>
    Number(document.querySelector(score)?.value) === points && document.querySelector(critique)?.value === text,
  {}, score, critique, points, sample.critique);
  assert.equal(page.url(), path);
  assert(restored, 'Browser Back must restore the document from the back-forward cache');
}

async function facultyWatch(page, base) {
  for (const scripts of [true, false]) {
    await page.setJavaScriptEnabled(scripts);
    for (const step of STEPS.faculty) {
      await go(page, base + stepPath('faculty', step));
      const frame = await (await page.$('.demo-screen')).contentFrame();
      const href = new URL(frame.url());
      const readOnly = step === 'class-standing';
      assert.equal(href.searchParams.get('watch'), readOnly ? null : '1');
      const state = await frame.evaluate(() => {
        const shown = (el) => el.getClientRects().length > 0;
        const controls = [...document.querySelectorAll('main select, main textarea')].filter(shown);
        return {
          notice: document.querySelector('main .demo-sample').textContent.trim(),
          locked: controls.length > 0 && controls.every((control) => control.disabled),
          chrome: [...document.querySelectorAll('.masthead, body > footer')].some(shown),
          first: !!document.querySelector('#faculty-first-pass') && shown(document.querySelector('#faculty-first-pass')),
          rewrite: !!document.querySelector('#faculty-rewrite') && shown(document.querySelector('#faculty-rewrite')),
        };
      });
      assert.equal(state.notice, 'Sample');
      assert(!state.chrome, step);
      if (!readOnly) assert(state.locked, step);
      assert.equal(state.first, step === 'grade-submission');
      assert.equal(state.rewrite, step === 'rewrite-cycle');
      assert.equal(await assertStepTitleLeads(page, `${step} with scripts ${scripts ? 'on' : 'off'}`), 1);
      if (!scripts && step === 'plan-course') {
        const tour = page.url();
        for (const selector of ['.faculty-matters a[href*="m05-dwi-meridian"]', '.faculty-action a']) {
          const planner = await (await page.$('.demo-screen')).contentFrame();
          const destination = await planner.$eval(selector, (link) => link.href);
          await Promise.all([
            page.waitForFrame((candidate) => candidate === planner && candidate.url() === destination),
            planner.click(selector),
          ]);
          assert.equal(page.url(), tour);
          await go(page, tour);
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
    assert.doesNotMatch(await page.$eval('#demo', (card) => card.innerText), /placeholder/i);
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

const GUIDE = '[data-guide]';
const GUIDE_ADVANCE = '[data-guide-advance]';
const GUIDE_CLOSE = '[data-guide-controls] [data-guide-close]';
const GUIDE_EXPLORE = '[data-guide-welcome] [data-guide-close]';

async function assertGuideLayout(page) {
  await page.waitForSelector('[data-guide-highlight]', {visible: true});
  const layout = await page.$eval(GUIDE, (dialog) => {
    const title = document.getElementById(dialog.getAttribute('aria-labelledby'));
    const box = dialog.getBoundingClientRect();
    const outline = document.querySelector('[data-guide-highlight]');
    return {
      inViewport: box.left >= 0 && box.right <= innerWidth && box.top >= 0 && box.bottom <= innerHeight + 1,
      docked: box.bottom >= innerHeight - 1 && box.height <= Math.ceil(innerHeight * .45),
      noOverflow: dialog.scrollWidth <= dialog.clientWidth + 1 &&
        document.documentElement.scrollWidth <= innerWidth + 1,
      nonModal: dialog.getAttribute('role') === 'dialog' && dialog.getAttribute('aria-modal') !== 'true' &&
        !document.querySelector('[inert]'),
      focus: title === document.activeElement,
      animation: getComputedStyle(title.parentElement).animationName,
      pointerEvents: getComputedStyle(outline).pointerEvents,
      targets: [...dialog.querySelectorAll('.btn')].filter((el) => el.getClientRects().length)
        .map((el) => [el.textContent, el.getBoundingClientRect().width, el.getBoundingClientRect().height]),
    };
  });
  assert(layout.inViewport && layout.noOverflow, JSON.stringify(layout));
  if (page.viewport().width < 900) assert(layout.docked, JSON.stringify(layout));
  assert(layout.focus && layout.nonModal, JSON.stringify(layout));
  assert.equal(layout.animation, 'none');
  assert.equal(layout.pointerEvents, 'none');
  for (const [label, width, height] of layout.targets) assert(width >= 44 && height >= 44, label);
}

async function guideWalk(page, base, viewport, mode) {
  await page.setViewport(viewport);
  await page.evaluateOnNewDocument((large) => {
    if (window === window.top) localStorage.setItem('sonsteng-type-lg', large ? '1' : '0');
  }, mode === 'large');
  await go(page, base + ENTRY);
  await follow(page, '[data-tour-start="student"]');
  assert.equal(await page.$eval('[data-guide-welcome] h2', (el) => el.textContent), 'Welcome to the demo');
  assert.equal(await page.$eval('[data-guide-welcome] p', (el) => el.textContent), DEMO_COPY.guide.welcome.body);
  await assertGuideLayout(page);
  await page.click('[data-guide-start]');
  // Tab can leave the non-modal guide. Return to the panel to follow its controls.
  await page.focus(GUIDE_CLOSE);
  await page.keyboard.press('Tab');
  assert(await page.$eval(GUIDE, (el) => !el.contains(document.activeElement)));
  await page.click('[data-guide-open]');

  for (const [persona, steps] of Object.entries(STEPS)) {
    for (const [i, step] of steps.entries()) {
      assert.equal(new URL(page.url()).pathname, stepPath(persona, step));
      assert.equal(await page.$eval('[data-guide-label]', (el) => el.innerText), 'Demo');
      const panels = Object.values(DEMO_COPY.guide.steps[persona][step]);
      assert.equal(anchors[step].length, panels.length, step);
      for (const [n, panel] of panels.entries()) {
        const frame = page.mainFrame().childFrames()[step === 'hours-record' ? n : 0];
        await frame.waitForSelector(anchors[step][n], {visible: true});
        await assertGuideLayout(page);
        assert.equal(await page.$eval('[data-guide-back]', (el) => !el.getClientRects().length), n === 0);
        if (n > 0) assert(await page.$eval('[data-guide-back]', (el) => !el.disabled));
        assert.equal(await page.$eval(GUIDE, (el) => document.getElementById(
          el.getAttribute('aria-labelledby')).textContent), panel.heading);
        assert.equal(await page.$eval('[data-guide-place]', (el) => el.innerText), `${n + 1} of ${panels.length}`);
        if (!i && n === 1) {
          await page.click('[data-guide-back]');
          assert.equal(await page.$eval('[data-guide-place]', (el) => el.innerText), `1 of ${panels.length}`);
          assert(await page.$eval('[data-guide-back]', (el) => el.hidden && !el.getClientRects().length));
          await assertGuideLayout(page);
          await page.click('[data-guide-next]');
        }
        if (n + 1 < panels.length) await page.click('[data-guide-next]');
      }
      const last = i === steps.length - 1;
      const expected = last ? 'Finish' : 'Next step: ' + DEMO_COPY[persona].steps[steps[i + 1]].heading;
      assert.equal(await page.$eval(GUIDE_ADVANCE, (el) => el.innerText.trim()), expected);
      assert.deepEqual((await page.evaluate(AUDIT)).filter((finding) => finding.level === 'FAIL'), []);
      await follow(page, GUIDE_ADVANCE);
    }
    await endCardShown(page);
    assert(await page.$eval(GUIDE, (el) => el.hidden));
    if (persona === 'student') {
      await follow(page, NAV('continue'));
      assert(await page.$eval('[data-guide-panel="1"]', (el) => !el.hidden));
    }
  }
}

async function guideSession(page, base) {
  await go(page, base + FINAL + '#tour-end');
  assert(await page.$eval(GUIDE, (el) => el.hidden));
  await go(page, base + DIRECT);
  await page.click(GUIDE_EXPLORE);
  assert(await page.$eval('#tour-heading', (el) => el === document.activeElement));
  await follow(page, NAV('switch'));
  assert(await page.$eval(GUIDE, (el) => el.hidden));
  await page.click('[data-guide-open]');
  await follow(page, NAV('switch'));
  assert(await page.$eval('[data-guide-panel="1"]', (el) => !el.hidden));
  assert.equal(await page.$eval('[data-guide-welcome]', (el) => el.hidden), true);
  await page.keyboard.press('Escape');
  assert(await page.$eval('#tour-heading', (el) => el === document.activeElement));
  await page.reload();
  assert(await page.$eval(GUIDE, (el) => el.hidden));
  await page.click('[data-guide-open]');
  await page.click(GUIDE_CLOSE);
  assert(await page.$eval('[data-guide-open]', (el) => el === document.activeElement));
  await page.setJavaScriptEnabled(false);
  await go(page, base + DIRECT);
  assert(await page.$eval(GUIDE, (el) => !el.getClientRects().length));
  assert(await page.$eval('[data-guide-open]', (el) => !el.getClientRects().length));
  assert.equal(await page.$eval('[data-guide-label]', (el) => el.innerText), 'Demo');
}

async function guideWithoutStorage(page, base) {
  await page.evaluateOnNewDocument(() => {
    if (window === window.top) Object.defineProperty(window, 'sessionStorage', {
      get() { throw new DOMException('Storage blocked by browser settings', 'SecurityError'); },
    });
  });
  await go(page, base + DIRECT);
  await page.click('[data-guide-start]');
  await page.click('[data-guide-next]');
  assert.equal(await page.$eval('[data-guide-place]', (el) => el.textContent), '2 of 2');
  await page.keyboard.press('Escape');
  await page.click('[data-guide-open]');
  assert.equal(await page.$eval('[data-guide-place]', (el) => el.textContent), '1 of 2');
}

async function guideInEditor(page, base) {
  await page.evaluateOnNewDocument(() => {
    if (window !== window.top) return;
    const observer = new MutationObserver(() => {
      if (!document.head) return;
      const meta = document.createElement('meta');
      meta.name = 'editor-map-version';
      document.head.append(meta);
      document.documentElement.classList.add('has-editor-banner');
      observer.disconnect();
    });
    observer.observe(document, {subtree: true, childList: true});
  });
  await go(page, base + DIRECT);
  assert(await page.$eval(GUIDE, (el) => !el.matches('[role="dialog"]')));
  assert(await page.$eval('[data-guide-panel="1"] h2', (el) => el.getClientRects().length > 0));
  assert(await page.$eval('[data-guide-open]', (el) => el.hidden));
  assert.equal(await page.evaluate(() => sessionStorage.getItem('sonsteng.demo-guide.v1')), null);
}

async function guideFrameTarget(page, base, viewport) {
  await page.setViewport(viewport);
  await go(page, base + stepPath('student', 'interview'));
  const frame = page.mainFrame().childFrames()[0];
  const play = '.sample-banner__controls button:first-child';
  await frame.waitForSelector(play + ':not(:disabled)', {visible: true});
  await page.click('[data-guide-start]');
  async function targetMatches() {
    await page.waitForFunction((selector) => {
      const frame = document.querySelector('.demo-screen');
      const element = frame.contentDocument.querySelector(selector);
      const marker = document.querySelector('[data-guide-highlight]');
      const target = element.getBoundingClientRect();
      const outer = frame.getBoundingClientRect();
      const box = marker.getBoundingClientRect();
      return !marker.hidden && Math.abs(box.left - target.left - outer.left) <= 1 &&
        Math.abs(box.top - target.top - outer.top) <= 1 &&
        Math.abs(box.height - target.height) <= 1 && Math.abs(box.width - target.width) <= 1;
    }, {}, play);
  }
  await targetMatches();
  await page.$eval('#type-toggle', (button) => button.click());
  await frame.waitForFunction(() => document.documentElement.classList.contains('type-lg'));
  await targetMatches();
  await frame.$eval(play, (button) => { button.hidden = true; button.style.display = 'none'; });
  await page.waitForFunction(() => {
    const box = document.querySelector('.demo-screen').getBoundingClientRect();
    const marker = document.querySelector('[data-guide-highlight]').getBoundingClientRect();
    return Math.abs(box.left - marker.left) <= 1 && Math.abs(box.width - marker.width) <= 1;
  });
  await reloadFrame(frame);
  await frame.waitForSelector(play + ':not(:disabled)', {visible: true});
  await targetMatches();

  async function growAboveTarget(height) {
    await page.evaluate((height) => {
      const doc = document.querySelector('.demo-screen').contentDocument;
      // Give the guide sole responsibility for recovering from this late reflow.
      document.documentElement.style.overflowAnchor = 'none';
      doc.documentElement.style.overflowAnchor = 'none';
      const spacer = doc.createElement('div');
      spacer.style.height = `${height ?? 2 * innerHeight}px`;
      doc.querySelector('.sample-banner').before(spacer);
    }, height ?? null);
  }

  await page.$eval('.masthead', (header) => {
    header.style.position = 'sticky';
    // Leave enough scroll room to align the target 24px below the sticky masthead after frame growth.
    const spacer = document.createElement('div');
    spacer.style.height = '100vh';
    document.body.append(spacer);
  });
  const initialScroll = await page.evaluate(() => scrollY);
  await growAboveTarget();
  await targetMatches();
  assert(await page.evaluate((initial) => scrollY > initial + innerHeight, initialScroll),
    'the guide should reveal the same target after late frame growth');
  assert(await page.$eval('[data-guide-highlight]', (marker) => {
    const headerBottom = document.querySelector('.masthead').getBoundingClientRect().bottom;
    return Math.abs(marker.getBoundingClientRect().top - headerBottom - 24) <= 1;
  }), 'the target should sit 24px below the sticky masthead');
  const alignedScroll = await page.evaluate(() => scrollY);
  await growAboveTarget(16);
  await targetMatches();
  assert.equal(await page.evaluate(() => scrollY), alignedScroll,
    'a target still in the top third should leave the page in place');

  await frame.click(play);
  assert.equal(await frame.$eval(play, (el) => el.textContent), 'Pause');
  const visitorScroll = await page.evaluate(() => scrollY);
  await growAboveTarget();
  await page.waitForSelector('[data-guide-highlight]', {hidden: true});
  assert.equal(await page.evaluate(() => scrollY), visitorScroll,
    'late frame growth should respect the visitor’s scroll position after a click');
  await page.keyboard.press('Escape');
  assert(await page.$eval(GUIDE, (el) => el.hidden));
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
    async function check(title, action, {blockSample = false, testGuide = false} = {}) {
      const context = await browser.createBrowserContext();
      try {
        const page = await context.newPage();
        await page.setViewport({width: 390, height: 844});
        await page.emulateMediaFeatures([{name: 'prefers-reduced-motion', value: 'reduce'}]);
        // Keep heading-first arrival for the independent tour checks.
        if (!testGuide) await suppressGuideOnArrival(page);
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
    for (const viewport of ARRIVAL_VIEWPORTS) {
      for (const mode of MATRIX.typeModes) {
        await check(`guide walks both paths at ${viewport.width}px in ${mode}`,
          (page, base) => guideWalk(page, base, viewport, mode), {testGuide: true});
      }
      await check(`guide follows a clickable framed target and falls back at ${viewport.width}px`,
        (page, base) => guideFrameTarget(page, base, viewport), {testGuide: true});
    }
    await check('guide suppression, Explore, path switch, Escape, reopen, and scripts off',
      guideSession, {testGuide: true});
    await check('guide works with blocked session storage', guideWithoutStorage, {testGuide: true});
    await check('guide stays closed in the editor', guideInEditor, {testGuide: true});
    await check('every arrival lands at the top and both navigations work at phone and desktop sizes', arrival);
    await check('every arrival lands at the top and both navigations work without JavaScript', arrivalWithoutScripts);
    await check('home Comments button never covers the demo card text at phone widths in both type sizes', homeCommentsButton);
    await check('direct link, keyboard focus and path switch', keyboard);
    await check('plain links and end card without JavaScript', withoutScripts);
    await check('static Watch controls and recorded interview playback', watch);
    await check('Faculty planner subject and length choices and class attendance', facultyPlanning);
    await check('Faculty grading layout, keyboard scores, rewrite eligibility, cap and reload', facultyGrading);
    await check('Faculty oral scoring targets, totals, incomplete scores and reload', facultyOral);
    await check('Faculty oral form is the wide column at desktop width, alone and in its frame', facultyOralLayout);
    await check('Browser Back restores the Faculty oral sample after a cached visit', facultyOralBack);
    await check('Faculty frames use locked Watch controls and hide chrome with and without JavaScript', facultyWatch);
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
