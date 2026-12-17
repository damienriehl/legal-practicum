/* Mock-only browser gate for interview and critique behavior/layout.
   Default: file:// app/chat/test.html. For a repo-root static server:
   CHAT_HARNESS_URL=http://127.0.0.1:8000/app/chat/test.html node tools/verify_chat_critique.js */
'use strict';

const assert = require('node:assert/strict');
const fs = require('fs');
const {pathToFileURL} = require('node:url');
const path = require('path');
const {serveSite} = require('./serve_built_site.js');

const REPO = path.resolve(__dirname, '..');
const MATRIX = JSON.parse(
  fs.readFileSync(path.join(__dirname, 'platform_browser_matrix.json'), 'utf8')
);
const HARNESS = process.env.CHAT_HARNESS_URL || 'file://' + path.join(REPO, 'app', 'chat', 'test.html');
const ASSESSMENT = pathToFileURL(path.join(REPO, 'site/platform/chat/assessment.html')).href;
const QUERY = {
  interview: '?view=chat&matter=m05&persona=m05.per.halvard&title=State%20v.%20Halvard&client=Devon%20Halvard&scenario=normal',
  critique: '?view=critique&matter=m05&title=Suppression%20Memo%20Critique'
};

function loadPuppeteer() {
  const candidates = [
    process.env.PUP_DIR,
    'puppeteer',
    '/home/damienriehl/.npm/_npx/7d92d9a2d2ccc630/node_modules/puppeteer'
  ].filter(Boolean);
  for (const candidate of candidates) {
    try {
      return require(candidate);
    } catch (_) {}
  }
  throw new Error('Puppeteer unavailable (set PUP_DIR or install puppeteer)');
}

async function setTypeMode(page, large) {
  await page.evaluateOnNewDocument(
    (on) => localStorage.setItem('sonsteng-type-lg', on ? '1' : '0'),
    large
  );
}

async function inspectLayout(page) {
  return page.evaluate(() => {
    const visible = (element) => {
      const style = getComputedStyle(element);
      const rect = element.getBoundingClientRect();
      return style.display !== 'none' && style.visibility !== 'hidden' && rect.width > 0 && rect.height > 0;
    };
    const inProduct = (element) => !element.closest('#harness');
    const headings = [...document.querySelectorAll('h1,h2,h3,h4,h5,h6')]
      .filter((element) => visible(element) && inProduct(element));
    let previousLevel = 0;
    const jumps = [];
    headings.forEach((heading) => {
      const level = +heading.tagName[1];
      if (previousLevel && level > previousLevel + 1) jumps.push(`h${previousLevel}->h${level}`);
      previousLevel = level;
    });
    const controls = [...document.querySelectorAll('button,input,textarea,select')]
      .filter((element) => visible(element) && inProduct(element))
      .map((element) => ({
        text: (element.textContent || element.getAttribute('aria-label') || '').trim(),
        w: element.getBoundingClientRect().width,
        h: element.getBoundingClientRect().height
      }))
      .filter((control) => control.w < 24 || control.h < 24);
    return {
      h1: headings.filter((heading) => heading.tagName === 'H1').length,
      jumps,
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      large: document.documentElement.classList.contains('type-lg'),
      controls
    };
  });
}

async function exerciseInterview(page) {
  await page.waitForFunction(
    () => window.SonstengChat && window.SonstengChat.getState() === 'IDLE' && sessionStorage.getItem('sonsteng_sess'),
    {timeout: 10000}
  );
  await page.evaluate(() => window.SonstengChat.send('Please tell me what happened from the beginning.'));
  await page.waitForFunction(
    () => window.SonstengChat && window.SonstengChat.getTurns() === 1,
    {timeout: 15000}
  );
  for (let i = 1; i < 6; i++) {
    await page.evaluate(() => window.SonstengChat.send('What happened next?'));
    await page.waitForFunction(n => window.SonstengChat.getTurns() === n, {}, i + 1);
  }
  await page.evaluate(() => [...document.querySelectorAll('button')].find(b => b.textContent.startsWith('Prepare debrief')).click());
  await page.waitForSelector('[data-record-save]');
  await exerciseRecordSave(page, 'interview');
  const reply = await page.$eval('#stream', (element) => element.textContent);
  if (!reply.includes('It was late')) throw new Error('mock interview outcome changed');
}

async function exerciseCritique(page) {
  await page.type(
    '#deliverable',
    'The stop should be suppressed because the officer lacked reasonable articulable suspicion. The icy road explains the observed movement.'
  );
  await page.click('.paste button[type=submit]');
  await page.waitForSelector('.crit-card', {timeout: 10000});
  const text = await page.$eval('#result-mount', (element) => element.textContent);
  await exerciseRecordSave(page, 'written critique');
  if (!text.includes('Issue framing') || !text.includes('26 / 40')) {
    throw new Error('mock critique outcome changed');
  }
}

async function exerciseRecordSave(page, activity) {
  await page.click('[data-record-save]');
  await page.click('[data-record-mode="session"]');
  const entries = await page.evaluate(() => JSON.parse(sessionStorage.getItem('sonsteng.practice-record.v1')).entries);
  const entry = entries[entries.length - 1];
  if (entry.activity !== activity || Object.keys(entry).sort().join(',') !== 'activity,date,matter_id,matter_title,scores') throw new Error('practice record save contract changed');
  if (!await page.$('.practice-save a[href="../record/index.html"]')) throw new Error('saved record link missing');
}

async function verifyLargeType(page, initialLarge) {
  const found = await page.evaluate((startsLarge) => {
    const buttons = [...document.querySelectorAll('button')];
    const largeButton = buttons.find((candidate) => /^large type$/i.test(candidate.innerText.trim()));
    const standardButton = buttons.find((candidate) => /^standard$/i.test(candidate.innerText.trim()));
    if (!largeButton || !standardButton) return false;
    const active = () => document.documentElement.classList.contains('type-lg');
    const pressed = () => largeButton.getAttribute('aria-pressed') === 'true';
    if (active() !== startsLarge || pressed() !== startsLarge) return false;
    (startsLarge ? standardButton : largeButton).click();
    if (active() === startsLarge || pressed() === startsLarge) return false;
    if (!active()) largeButton.click();
    return active() && pressed();
  }, initialLarge);
  if (!found) throw new Error('Large Type control missing or mode transition did not update');
}

function assertLayout(layout) {
  const errors = [];
  if (layout.h1 !== 1) errors.push(`H1=${layout.h1}`);
  if (layout.jumps.length) errors.push(`heading jumps ${layout.jumps}`);
  if (layout.overflow > 1) errors.push(`overflow ${layout.overflow}px`);
  if (layout.controls.length) {
    errors.push(`undersize controls ${JSON.stringify(layout.controls.slice(0, 4))}`);
  }
  if (!layout.large) errors.push('Large Type class absent');
  if (errors.length) throw new Error(errors.join(' | '));
}

async function runCase(browser, viewport, large, surface) {
  const page = await browser.newPage();
  await page.setViewport(viewport);
  await setTypeMode(page, large);
  try {
    await page.goto(HARNESS + QUERY[surface], {waitUntil: 'networkidle0', timeout: 30000});
    await page.waitForSelector(surface === 'interview' ? '#composer-input' : '#deliverable', {timeout: 10000});
    if (surface === 'interview') await exerciseInterview(page);
    else await exerciseCritique(page);
    await verifyLargeType(page, large);
    assertLayout(await inspectLayout(page));
    console.log(`PASS ${surface} ${viewport.name} ${large ? 'large-start' : 'baseline-start'}`);
    return true;
  } catch (error) {
    console.error(`FAIL ${surface} ${viewport.name} ${large ? 'large' : 'baseline'} — ${error.message}`);
    return false;
  } finally {
    await page.close();
  }
}

async function exerciseRegressions(browser, base) {
  const page = await browser.newPage();
  const assert = (ok, message) => { if (!ok) throw new Error(message); };
  async function open(query) {
    await page.goto(HARNESS + query, {waitUntil: 'networkidle0'});
    await page.waitForSelector('#composer-input, #deliverable');
  }
  try {
    await page.setViewport({width: 1440, height: 900});
    await page.evaluateOnNewDocument(() => {
      if (window === window.top) { sessionStorage.clear(); localStorage.clear(); }
    });
    for (const view of ['chat', 'critique']) {
      for (const packet of ['../matters/m05-halvard/', 'https://example.org/', '../matters/../', '../matters/M05/', '../matters/m05/?x=1', '']) {
        await open('?view=' + view + '&packet=' + encodeURIComponent(packet));
        const links = await page.evaluate(() => [...document.querySelectorAll('#root-mount a')].map(a => [a.textContent, a.getAttribute('href')]));
        assert(links.some(([label, href]) => label.includes('LEGAL PRACTICUM') && href === '../index.html'), 'F6/F7 home link');
        const back = links.find(([label]) => label === '← Back to the matter');
        const safe = packet === '../matters/m05-halvard/';
        assert(safe ? back && back[1] === packet : view === 'critique' ? back && back[1] === '../matters/index.html' : !back, 'F7 packet validation');
      }
    }
    await open('?view=chat');
    await page.evaluate(() => window.SonstengBYOK.open());
    for (const [provider, good] of [['anthropic', 'sk-ant-mock'], ['openai', 'sk-mock'], ['google', 'AIzamock']]) {
      for (const key of ['abc', good]) {
        const result = await page.evaluate((provider, key) => {
          document.querySelector('#byok-provider').value = provider;
          document.querySelector('#byok-key').value = key;
          document.querySelector('.byok-form').requestSubmit();
          return {status: document.querySelector('.byok-status').textContent, saved: window.SonstengBYOK.get().api_key === key,
            exposed: document.querySelector('#root-mount').textContent.includes(key)};
        }, provider, key);
        assert(result.saved && result.status.includes('Warning:') === (key === 'abc') && !result.exposed, 'F9 advisory and masking');
      }
    }
    for (const motion of ['reduce', 'no-preference']) {
      await page.emulateMediaFeatures([{name: 'prefers-reduced-motion', value: motion}]);
      await open('?view=critique');
      await page.click('.paste button[type=submit]');
      await page.waitForFunction(() => {
        const notice = document.querySelector('.oversize');
        if (!notice) return false;
        const rect = notice.getBoundingClientRect();
        return rect.top >= 0 && rect.bottom <= innerHeight && document.activeElement.id === 'deliverable';
      });
      assert(await page.$eval('.oversize', el => el.textContent.includes('Nothing to review yet')), 'F14 visible empty notice');
    }
    await open('?view=chat&matter=m05&persona=m05.per.halvard&scenario=no_hosted_key');
    await page.waitForFunction(() => !!sessionStorage.getItem('sonsteng_sess'));
    assert(await page.$('.byok-drawer.is-open') === null, 'own-key drawer initially closed outside the tour');
    await page.type('#composer-input', 'What do you remember?');
    await page.click('.composer button[type=submit]');
    await page.waitForSelector('.byok-drawer.is-open', {visible: true});
    assert(await page.$eval('#composer-input', el => el.value === 'What do you remember?'),
      'ordinary interview restores the draft when opening the own-key drawer');
    await open('?view=chat&scenario=session_invalid');
    await page.waitForFunction(() => !!sessionStorage.getItem('sonsteng_sess'));
    const savedSession = await page.evaluate(() => sessionStorage.getItem('sonsteng_sess'));
    await page.evaluate(() => window.SonstengChat.send('A question for an expired session.'));
    await page.waitForFunction(() => window.SonstengChat.getState() === 'ENDED');
    assert(await page.$eval('.budget-banner', el => el.textContent.includes('Reload this page to start a fresh session')),
      'invalid session shows the reload banner');
    const keptSession = await page.evaluate(() => sessionStorage.getItem('sonsteng_sess'));
    assert(keptSession === savedSession,
      'invalid session keeps the stored session token: expected ' + JSON.stringify(savedSession) + ', got ' + JSON.stringify(keptSession));
    assert(await page.$eval('#composer-input', el => el.disabled), 'invalid session disables the composer');
    await open('?view=chat&scenario=turnstile_interactive');
    assert(await page.$eval('#cf-turnstile', el => !el.hasAttribute('aria-hidden') && !!el.getAttribute('aria-label')), 'F8 accessible check');
    await page.evaluate(() => { window.SonstengChat.send('Tell me what happened.'); window.SonstengChat.submit(); });
    await new Promise(resolve => setTimeout(resolve, 8500));
    assert(await page.evaluate(() => window.__MINT_COUNT__() === 0), 'F8 interactive timer suspended');
    assert(await page.$$eval('.stage-direction[role=status]', els => els.length === 1 && els[0].textContent === 'Complete the verification check (bottom right) to connect.'), 'F8 single direction');
    await page.click('#cf-turnstile button');
    await page.waitForFunction(() => window.SonstengChat.getTurns() === 1);
    assert(await page.evaluate(() => window.__MINT_COUNT__() === 1 && !document.querySelector('.stage-direction[role=status]')), 'F8 queued send deduplicated');
    await open('?view=chat&scenario=turnstile_late');
    const lateTokenState = () => page.evaluate(() => ({
      mintCount: window.__MINT_COUNT__(),
      hasSession: !!sessionStorage.getItem('sonsteng_sess'),
      turns: window.SonstengChat.getTurns(),
      state: window.SonstengChat.getState(),
      notices: [...document.querySelectorAll('.stage-direction[role=status]')].map(el => el.textContent)
    }));
    let beforeLateToken;
    try {
      await page.waitForSelector('.stage-direction[role=status]');
      beforeLateToken = await lateTokenState();
      assert(beforeLateToken.mintCount === 1 && !beforeLateToken.hasSession && beforeLateToken.notices.length === 1 && beforeLateToken.notices[0].startsWith('Verification could not be completed.'), 'tokenless failure before verification');
      await page.click('#cf-turnstile button');
      await page.waitForFunction(() => !!sessionStorage.getItem('sonsteng_sess'));
      const afterLateToken = await lateTokenState();
      assert(afterLateToken.mintCount === 2 && afterLateToken.notices.length === 0, 'one successful automatic mint clears the notice');
      await page.type('#composer-input', 'Tell me what happened after verification.');
      await page.click('.composer button[type=submit]');
      await page.waitForFunction(() => window.SonstengChat.getTurns() === 1);
      assert(await page.evaluate(() => window.__MINT_COUNT__() === 2), 'SEND reuses the recovered session');
    } catch (error) {
      throw new Error('F8 late token auto-mint — ' + error.message + '; expected 1 failed tokenless mint then exactly 1 successful mint, no notice, and usable SEND; observed ' + JSON.stringify({beforeLateToken, current: await lateTokenState()}));
    }
    await open('?view=chat&scenario=mint_retry');
    await page.waitForSelector('.stage-direction[role=status]', {timeout: 12000});
    await page.evaluate(() => window.SonstengChat.send('Reconnect and send.'));
    await page.waitForFunction(() => window.SonstengChat.getTurns() === 1);
    for (const carveout of ['sample=1', 'bypass=mock-bypass']) {
      await open('?view=chat&scenario=turnstile_interactive&' + carveout);
      await page.evaluate(() => window.onloadTurnstileCallback());
      assert(await page.$('#cf-turnstile') === null, 'F8 carve-out has no widget');
      assert(await page.evaluate(() => window.__MINT_COUNT__()) === (carveout.startsWith('sample') ? 0 : 1), 'F8 carve-out mint contract');
    }
    await open('?view=chat&matter=m05&persona=m05.per.halvard&scenario=cap3&capAt=1');
    await page.waitForFunction(() => !!sessionStorage.getItem('sonsteng_sess'));
    await page.evaluate(() => window.SonstengChat.send('What happened that evening?'));
    await page.waitForFunction(() => window.SonstengChat.getTurns() === 1);
    await page.evaluate(() => window.SonstengChat.send('What happened next?'));
    await page.waitForFunction(() => window.SonstengChat.getState() === 'CAPPED');
    for (const control of ['#composer-input', '.composer button[type=submit]', '.tools__row button']) {
      assert(await page.$eval(control, el => el.disabled && el.getClientRects().length > 0),
        'standalone cap keeps disabled control visible: ' + control);
    }
    assert(await page.$eval('.export', el => el.getClientRects().length > 0),
      'standalone cap keeps transcript export');
    assert(await page.$eval('#stream', el => !el.textContent.includes('What happened next?')),
      'standalone cap removes the unanswered question as before');
    const recording = JSON.parse(fs.readFileSync(path.join(REPO, 'app/chat/sample-m05.json'), 'utf8'));
    await page.evaluateOnNewDocument((recording) => {
      if (window !== window.top) return;
      const fetchOriginal = window.fetch;
      window.fetch = (url, ...args) => url === 'sample-m05.json'
        ? Promise.resolve(new Response(JSON.stringify(recording)))
        : fetchOriginal(url, ...args);
    }, recording);
    await open('?view=chat&matter=m05&sample=1');
    const banner = '.sample-banner__tag';
    assert(await page.$eval(banner, (node) => /scripted sample/i.test(node.innerText)),
      'standalone replay keeps its banner');
    assert(await page.$eval('.sample-banner__note', (node) => /add your own API key/i.test(node.innerText)),
      'standalone replay keeps its live invitation');
    await open('?view=chat&matter=m05&sample=1&embed=1&watch=1#demo-watch');
    await page.waitForFunction(() => !!sessionStorage.getItem('sonsteng_sess'));
    assert(await page.$('.sample-banner') === null, 'shared frame URL opens a live standalone interview');
    assert(await page.$eval('.chat-topbar', (node) => node.getClientRects().length > 0),
      'a standalone interview keeps its page controls');

    const unexpected = [];
    const statusReads = [];
    await page.setRequestInterception(true);
    page.on('request', (request) => {
      const url = new URL(request.url());
      if (url.origin === base && !/(?:^|\/)v1\//.test(url.pathname)) return request.continue();
      // The step asks once whether live Try is available: a bodiless read that starts no session.
      if (url.pathname === '/v1/demo-status' && url.search === '?step=interview' && request.method() === 'GET' &&
          request.headers().origin === base && !request.hasPostData() && request.frame() === page.mainFrame()) {
        statusReads.push(Object.keys(request.headers()).filter((name) => /^(cookie|authorization)$/.test(name)));
        return request.respond({status: 200, contentType: 'application/json',
          headers: {'Access-Control-Allow-Origin': base},
          body: JSON.stringify({hosted: false, limit_reached: false})});
      }
      if (['blob:', 'data:'].includes(url.protocol)) return request.continue();
      unexpected.push(url.pathname);
      return request.abort();
    });
    await page.goto(base + '/platform/demo/student/interview/index.html', {waitUntil: 'load'});
    const [interview] = page.mainFrame().childFrames();
    const play = '.sample-banner__controls button:first-child:not(:disabled)';
    await interview.waitForSelector(play, {visible: true});
    assert(await interview.$eval(banner, (node) => /^sample · recorded$/i.test(node.innerText)),
      'embedded replay uses the tour banner');
    assert(await interview.$eval('.export.card', (node) => !node.getClientRects().length),
      'embedded replay hides export until playback completes');
    assert(unexpected.length === 0, 'pre-play tour does not mint a session or request remote assets');
    assert(statusReads.length === 1 && statusReads[0].length === 0,
      'the tour step reads Try availability once and sends no credentials');
    assert(await page.$eval('[data-try-open]', (link) => link.hidden),
      'an unhosted interview step offers no Try control');
    await interview.click(play);
    const skip = '.sample-banner__controls button:nth-child(2):not(:disabled)';
    await interview.waitForSelector(skip, {visible: true});
    await interview.click(skip);
    await interview.waitForFunction(() => /complete/i.test(document.querySelector('.sample-banner__status').textContent));
    assert(unexpected.length === 0, 'tour playback does not mint a session or request remote assets');
    assert(statusReads.length === 1, 'tour playback does not read Try availability again');
    console.log('PASS interview, critique, and replay regressions');
    return true;
  } catch (error) {
    console.error('FAIL W2 regressions — ' + error.message);
    return false;
  } finally { await page.close(); }
}

async function exerciseAssessment(browser, viewport) {
  const page = await browser.newPage();
  try {
    await page.setViewport(viewport);
    const session = await page.createCDPSession();
    const issues = {name: /^issues$/i, open: /score 3 out of 7.*within one week/i};
    for (const rewrite of [false, true]) {
      await page.goto(ASSESSMENT + '?sample=1&embed=1' + (rewrite ? '&rewrite=1' : ''));
      assert.equal(await page.$eval('.assessment-notice', (el) => el.getClientRects().length), 1);
      const {nodes} = await session.send('Accessibility.getFullAXTree');
      const cards = nodes.filter((node) => !node.ignored && node.role?.value === 'article');
      assert.equal(cards.length, 2);
      assert.match(cards.find((node) => issues.name.test(node.name?.value))?.description?.value || '',
        rewrite ? /score 6 out of 7.*rewrite closed/i : issues.open);
      assert.match(cards.find((node) => /strengths and weaknesses/i.test(node.name?.value))?.description?.value || '',
        /score 6 out of 7.*rewrite closed/i);
      const layout = await inspectLayout(page);
      assert.equal(layout.h1, 1);
      assert.deepEqual(layout.jumps, []);
      assert(layout.overflow <= 1, `horizontal overflow: ${layout.overflow}px`);
      assert.equal(await page.$('form, button, input, textarea'), null);
      assert.doesNotMatch(await page.$eval('body', (body) => body.innerText), /bring your own key|try this step/i);
      if (rewrite) {
        const [original, revised] = await page.$$eval('.assessment-comparison > section', (panes) =>
          panes.map((pane) => {
            const {left, right, top, bottom} = pane.getBoundingClientRect();
            return {left, right, top, bottom, heading: pane.querySelector('h3').innerText};
          }));
        assert.match(original.heading, /original memo excerpt/i);
        assert.match(revised.heading, /rewritten memo excerpt/i);
        assert(viewport.width === 390 ? original.bottom <= revised.top : original.right <= revised.left);
        assert(await page.$('.assessment-comparison del'));
        assert(await page.$('.assessment-comparison ins'));
      }
    }
    console.log(`PASS seven-point feedback ${viewport.name}`);
    return true;
  } catch (error) {
    console.error(`FAIL seven-point feedback ${viewport.name} — ${error.message}`);
    return false;
  } finally {
    await page.close();
  }
}

async function run() {
  const puppeteer = loadPuppeteer();
  const userDataDir = fs.mkdtempSync(path.join('/tmp', `sonsteng-chat-${process.pid}-`));
  let browser, hosted;
  let failures = 0;
  let total = 0;
  try {
    browser = await puppeteer.launch({
      executablePath: process.env.CHROME_BIN || process.env.CHROMIUM_PATH || '/snap/bin/chromium',
      headless: process.env.HEADFUL !== '1' && process.env.HEADLESS !== '0',
      userDataDir,
      args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-crash-reporter', '--disable-breakpad']
    });
    for (const viewport of MATRIX.viewports) {
      for (const large of [false, true]) {
        for (const surface of ['interview', 'critique']) {
          total++;
          if (!await runCase(browser, viewport, large, surface)) failures++;
        }
      }
      if ([390, 1280].includes(viewport.width)) {
        total++;
        if (!await exerciseAssessment(browser, viewport)) failures++;
      }
    }
    total++;
    hosted = await serveSite();
    if (!await exerciseRegressions(browser, hosted.base)) failures++;
  } finally {
    try {
      if (browser) await browser.close();
    } finally {
      if (hosted) await new Promise((resolve) => hosted.server.close(resolve));
      fs.rmSync(userDataDir, {recursive: true, force: true});
    }
  }
  console.log(`CHAT/CRITIQUE SUMMARY ${total - failures}/${total} PASS`);
  process.exit(failures ? 1 : 0);
}

run().catch((error) => {
  console.error('BROWSER GATE ERROR:', error.message);
  process.exit(1);
});
