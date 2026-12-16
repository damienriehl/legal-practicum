/* Exercise validation timing and export guards without browser storage. */
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const H = require('../../app/hours/hours-core.js');
class Element {
  constructor() { this.listeners = {}; this.children = []; this.textContent = ''; this.className = ''; this.value = ''; }
  addEventListener(name, fn) { this.listeners[name] = fn; }
  appendChild(child) { this.children.push(child); return child; }
  remove() {}
  removeChild(child) { this.children.splice(this.children.indexOf(child), 1); }
  get firstChild() { return this.children[0]; }
  click() { if (this.listeners.click) this.listeners.click.call(this); }
  input(value) { this.value = value; this.listeners.input.call(this); }
}
const nodes = new Map();
const node = id => { if (!nodes.has(id)) nodes.set(id, new Element()); return nodes.get(id); };
const mode = new Element();
mode.getAttribute = () => 'session';
const records = new Map();
const storage = {getItem: key => records.get(key) || null, setItem: (key, value) => records.set(key, value), removeItem: key => records.delete(key)};
let downloads = 0;
const document = {
  documentElement: {classList: {contains: () => false}},
  getElementById: node, querySelectorAll: () => [mode], querySelector: node,
  createElement: () => new Element(), body: new Element(),
};
const context = {document, location: {search: ''}, URLSearchParams,
  window: {HoursLog: H, sessionStorage: storage, confirm: () => true},
  setTimeout: fn => fn(), Blob, URL: {createObjectURL: () => { downloads++; return 'blob:synthetic'; }, revokeObjectURL: () => {}}};
const source = fs.readFileSync(path.join(__dirname, '../../app/hours/hours.js'), 'utf8');
vm.runInNewContext(source, context);
mode.click();
assert.equal(node('validation').textContent, '');
node('next-week').click();
assert.equal(node('validation').textContent, '');
node('previous-week').click();
assert.equal(node('validation').textContent, '');
for (const id of ['export-json', 'export-csv', 'export-clear']) {
  node(id).click();
  assert.match(node('validation').textContent, /3 issue/);
  assert.equal(node('validation').className, 'error');
  assert.equal(downloads, 0);
  node('clear').click();
  assert.equal(node('validation').textContent, '');
  assert.equal(node('validation').className, '');
}
node('learner-id').input('learner-synthetic');
assert.match(node('validation').textContent, /2 issue/);
node('offering-id').input('offering-synthetic');
assert.equal(node('validation').textContent, 'Ready to export.');
node('add-entry').click();
node('export-json').click();
assert.equal(downloads, 0);
const entry = node('entries').children[0];
const grid = entry.children[1];
for (const [index, value] of [[1, 'Project'], [2, 'Matter'], [3, 'Drafting'], [4, '1'], [5, '1']]) {
  grid.children[index].children[0].input(value);
}
entry.children[2].children[0].input('Synthetic work narrative.');
assert.equal(node('validation').textContent, 'Ready to export.');
assert.equal(node('validation').className, '');
node('export-json').click();
assert.equal(downloads, 1);
node('next-week').click();
assert.equal(node('validation').className, '');
node('previous-week').click();
assert.equal(node('validation').textContent, 'Ready to export.');
console.log('PASS hours validation timing, recovery, navigation, clear, and export guards');

nodes.clear();
context.location.search = '?embed=1&sample=1&watch=1';
vm.runInNewContext(source, context);
assert.notEqual(node('disclosure').hidden, true, 'a standalone link must show the storage chooser');
mode.click();
assert.equal(node('learner-id').value, 'learner-synthetic');
context.location.search = '';

nodes.clear();
document.documentElement.classList.contains = name => name === 'demo-embed';
const savedRecords = [...records];
Object.defineProperty(context.window, 'sessionStorage', {get() { assert.fail('Opened session storage in embed mode'); }});
Object.defineProperty(context.window, 'localStorage', {get() { assert.fail('Opened local storage in embed mode'); }});
vm.runInNewContext(source, context);
assert.equal(node('disclosure').hidden, true);
assert.equal(node('editor').hidden, false);
assert.equal(node('learner-id').value, '');
node('learner-id').input('temporary learner');
assert.deepEqual([...records], savedRecords);
nodes.clear();
vm.runInNewContext(source, context);
assert.equal(node('learner-id').value, '');
console.log('PASS hours embed opens with fresh in-memory state');

const sampleScript = fs.readFileSync(path.join(__dirname, '../../app/demo/sample-data.js'), 'utf8');
context.location.search = '?embed=1&sample=1';
nodes.clear();
vm.runInNewContext(sampleScript, context);
vm.runInNewContext(source, context);
const sample = require('../../data/demo/halvard-sample.json').hours_log;
assert.equal(node('week-heading').textContent, sample.week.start + ' – ' + sample.week.end);
assert.equal(node('entries').children.length, sample.entries.length);
assert.equal(node('disclosure').hidden, true);
node('add-entry').click();
assert.equal(node('entries').children.length, sample.entries.length + 1);
assert.deepEqual([...records], savedRecords);
nodes.clear();
vm.runInNewContext(sampleScript, context);
vm.runInNewContext(source, context);
assert.equal(node('entries').children.length, sample.entries.length);

delete context.window.SonstengDemoSample;
nodes.clear();
vm.runInNewContext(source, context);
assert.equal(node('disclosure').hidden, true);
assert.equal(node('sample-unavailable').hidden, false);
assert.notEqual(node('editor').hidden, false);
console.log('PASS sample hours load, discard edits on reload, and show a missing-data line');
