'use strict';

const assert = require('node:assert/strict');
const {test} = require('node:test');
const {automaticView, guideChoice, placeDialog, frameBox, scrollDelta} = require('../../app/demo/guide.js');

test('the same tab shares a welcome, active guide, or closed guide across paths', () => {
  const entries = new Map();
  const tab = {getItem: (key) => entries.get(key), setItem: (key, value) => entries.set(key, value)};
  const firstPage = guideChoice(() => tab);
  assert.equal(firstPage.read(), null);
  assert.equal(automaticView(firstPage.read(), {}), 'welcome');
  firstPage.write('active');
  const otherPath = guideChoice(() => tab);
  assert.equal(automaticView(otherPath.read(), {}), 'step');
  otherPath.write('closed');
  assert.equal(automaticView(firstPage.read(), {}), null);
  assert.equal(automaticView(guideChoice(() => null).read(), {}), 'welcome');
});

test('Try, comments, end cards and editor views suppress automatic welcome and continuation', () => {
  for (const url of ['/demo/?try=1', '/demo/#tour-comments', '/demo/#tour-end']) {
    const {search, hash} = new URL(url, 'https://example.test');
    for (const choice of [null, 'active']) assert.equal(automaticView(choice, {search, hash}), null);
  }
  for (const choice of [null, 'active']) assert.equal(automaticView(choice, {editor: true}), null);
  assert.equal(automaticView('active', {search: '?try=0'}), 'step');
});

test('unavailable or throwing storage still keeps a choice for the current page', () => {
  const choices = guideChoice(() => { throw new Error('storage disabled'); });
  assert.equal(choices.read(), null);
  choices.write('active');
  assert.equal(choices.read(), 'active');
  choices.write('closed');
  assert.equal(choices.read(), 'closed');

  const readOnly = guideChoice(() => ({
    getItem: () => 'active',
    setItem: () => { throw new Error('storage read-only'); },
  }));
  readOnly.write('closed');
  assert.equal(readOnly.read(), 'closed');
});

test('a wide dialog sits beside its target and stays within viewport edges', () => {
  const viewport = {width: 1280, height: 800};
  const dialog = {width: 340, height: 220};
  assert.deepEqual(placeDialog({left: 580, right: 735, top: 120, bottom: 164}, dialog, viewport),
    {left: 747, top: 120});
  assert.deepEqual(placeDialog({left: 900, right: 1250, top: 740, bottom: 790}, dialog, viewport),
    {left: 548, top: 568});
  const above = placeDialog({left: 10, right: 1270, top: 500, bottom: 755}, dialog, viewport);
  assert(above.top + dialog.height < 500);
  const crowded = placeDialog({left: 10, right: 1270, top: 5, bottom: 795}, dialog, viewport);
  assert(crowded.left >= 12 && crowded.top >= 12 && crowded.top + dialog.height <= 788);
});

test('a frame target is translated into parent coordinates and clipped to the frame', () => {
  const frame = {left: 200, top: -40, right: 900, bottom: 560};
  assert.deepEqual(frameBox(frame, {left: 10, top: 100, right: 80, bottom: 160}),
    {left: 210, top: 60, right: 280, bottom: 120});
  assert.deepEqual(frameBox(frame, {left: -10, top: 530, right: 900, bottom: 700}),
    {left: 200, top: 490, right: 900, bottom: 560});
  assert.equal(frameBox(frame, {left: 800, top: 100, right: 900, bottom: 160}), null);
});

test('phone and wide layouts reveal content below the target', () => {
  assert.equal(scrollDelta({top: 440, bottom: 470}, 500), 416);
  assert.equal(scrollDelta({top: 520, bottom: 550}, 900), 496);
  assert.equal(scrollDelta({top: -40, bottom: 50}, 500), -64);
});

test('targets align below a sticky header and stay put in the top third of the free space', () => {
  assert.equal(scrollDelta({top: 40, bottom: 90}, 500, 80), -64);
  assert.equal(scrollDelta({top: 230, bottom: 260}, 500, 80), 126);
  assert.equal(scrollDelta({top: 220, bottom: 240}, 500, 80), 0);
  assert.equal(scrollDelta({top: 80, bottom: 950}, 500), 0);
  assert.equal(scrollDelta({top: 120, bottom: 150}, 110, 80), 30);
});
