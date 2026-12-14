// The host's end of the protocol, driven without a browser.
//
//   npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { installDom } from './fake-dom.mjs';

const HOST = 'https://host.example';
const BIMY = 'https://bimy.app';
const dom = installDom({ origin: HOST });
const sdk = await import('../bimy.js');
const { createEditor, mount, BimyError, PROTOCOL, version } = sdk;

const TAG = 'bimy:sdk';
/** How many listeners of ours the page is carrying (the fake window is shared by every test here). */
const listening = () => (dom.window.listeners.get('message') || []).length + (dom.document.listeners.get('visibilitychange') || []).length;
/** Let promise callbacks and queued microtasks run. */
const settle = async () => {
  for (let i = 0; i < 5; i++) await Promise.resolve();
};

/** One editor in a fresh box, with the frame's side of the conversation in hand. */
function open(options = {}, { timers = null } = {}) {
  const box = dom.box();
  const editor = createEditor(box, options);
  const frame = () => box.find('iframe');
  const channel = () => decodeURIComponent(new URL(frame().src).hash.slice(3));
  /** A message as the frame would send it. */
  const say = (data, { origin = editor.origin, source = frame()?.contentWindow, c = channel() } = {}) =>
    dom.window.dispatch('message', { data: { tag: TAG, v: PROTOCOL, c, ...data }, origin, source });
  /** What the SDK posted to the frame. */
  const posted = () => frame().contentWindow.posted;
  const start = async () => {
    say({ type: 'hello' });
    say({ type: 'ready', app: '9.9.9' });
    await editor.ready;
  };
  return { box, editor, frame, channel, say, posted, start, timers };
}

test('the frame it makes: BIMy\'s frame document, this version, a channel of its own', () => {
  const { editor, frame, channel } = open({ project: 'abc' });
  const url = new URL(frame().src);
  assert.equal(url.origin, BIMY);
  assert.equal(url.pathname, '/embed/frame.html');
  assert.equal(url.searchParams.get('sdk'), version);
  assert.match(channel(), /^[0-9a-f-]{20,}$/i);
  assert.equal(frame().title, 'BIMy editor');
  assert.match(frame().allow, /clipboard-write/);
  assert.equal(editor.status, 'loading');
  assert.equal(editor.iframe, frame());
  // Nothing about the project is in the URL: it goes in the first message.
  assert.ok(!frame().src.includes('abc'));
  editor.destroy();
});

test('the frame is told the client id, and only a real one', () => {
  const id = `bmc_${'aB3'.repeat(8)}`;
  const said = (options) => {
    const { editor, frame } = open(options);
    const value = new URL(frame().src).searchParams.get('client');
    editor.destroy();
    return value;
  };
  assert.equal(said({ client: id }), id);
  assert.equal(said({}), null);
  for (const bad of ['bmc_short', `${id}&x=1`, 'javascript:1']) assert.equal(said({ client: bad }), null);
});

test('the frame is asked for with the page it is on, and the pages above it', () => {
  const plain = open();
  assert.deepEqual(new URL(plain.frame().src).searchParams.getAll('host'), [HOST]);
  plain.editor.destroy();

  // A page framed in another one, twice over, and one the browser will not name.
  dom.window.location.ancestorOrigins = ['https://portal.example', HOST, 'null'];
  try {
    const nested = open();
    assert.deepEqual(new URL(nested.frame().src).searchParams.getAll('host'), [HOST, 'https://portal.example']);
    nested.editor.destroy();
  } finally {
    delete dom.window.location.ancestorOrigins;
  }
});

test('hello is answered with init, to BIMy\'s origin, carrying only what the frame acts on', () => {
  const { editor, say, posted } = open({
    project: 'abc', theme: 'dark', uiScale: '1.2', accent: '#0f766e', view: 'plan', support: 'host', sample: 'house', scratch: false,
    overlay: false, title: 'Our editor', timeout: 5000, lazy: false, anything: 'else',
  });
  say({ type: 'hello' });
  assert.equal(posted().length, 1);
  const { message, to } = posted()[0];
  assert.equal(to, BIMY);
  assert.deepEqual(message, {
    tag: TAG, v: PROTOCOL, c: message.c, type: 'init', sdk: version,
    props: { projectId: 'abc', theme: 'dark', uiScale: 1.2, accent: '#0f766e', view: 'plan', support: 'host', sample: 'house', scratch: false },
  });
  editor.destroy();
});

test('ready resolves `ready` with the editor and says which app is in the frame', async () => {
  const { editor, say } = open();
  let told = null;
  editor.on('ready', (e) => { told = e; });
  say({ type: 'hello' });
  say({ type: 'ready', app: '2026.12.7' });
  assert.equal(await editor.ready, editor);
  assert.equal(editor.status, 'ready');
  assert.equal(editor.appVersion, '2026.12.7');
  assert.equal(told, editor);
  editor.destroy();
});

test('only its own frame is listened to: another window, origin, channel or tag is not', async () => {
  const { editor, say, frame, posted } = open();
  say({ type: 'hello' }, { source: { postMessage() {} } });
  say({ type: 'hello' }, { origin: 'https://evil.example' });
  say({ type: 'hello' }, { c: 'another-channel' });
  dom.window.dispatch('message', { data: { type: 'hello' }, origin: BIMY, source: frame().contentWindow });
  dom.window.dispatch('message', { data: null, origin: BIMY, source: frame().contentWindow });
  assert.equal(posted().length, 0);
  assert.equal(editor.status, 'loading');
  editor.destroy();
});

test('events reach listeners; a state event is replayed to one added late; on() returns the way out', async () => {
  const { editor, say, start } = open();
  await start();
  const seen = [];
  const stop = editor.on('route', (r) => seen.push(r.path));
  // A listener of the page that throws is reported and does not stop the others.
  const broken = editor.on('route', () => { throw new Error('a listener of the page is broken'); });
  const reported = [];
  const report = console.error;
  console.error = (...args) => reported.push(String(args[0]));
  try {
    say({ type: 'event', name: 'route', payload: { name: 'new', path: '/new', params: {} } });
    say({ type: 'event', name: 'scan', payload: { projectId: 'p', status: 'analyzing', phase: 'walls', percent: 40, fileName: 'a.pdf', error: '' } });
  } finally {
    console.error = report;
  }
  broken();
  assert.equal(reported.length, 1);
  assert.match(reported[0], /'route' listener failed/);
  assert.deepEqual(seen, ['/new']);
  assert.equal(editor.state.route.path, '/new');
  assert.equal(editor.state.scan.percent, 40);
  assert.equal(editor.state.user, null);

  const late = [];
  editor.on('scan', (s) => late.push(s.status));
  await settle();
  assert.deepEqual(late, ['analyzing']);

  stop();
  say({ type: 'event', name: 'route', payload: { name: 'home', path: '/', params: {} } });
  assert.deepEqual(seen, ['/new']);
  // `interact` is a moment, not a state: nothing is replayed.
  say({ type: 'event', name: 'interact', payload: null });
  const after = [];
  editor.on('interact', () => after.push(1));
  await settle();
  assert.deepEqual(after, []);
  editor.destroy();
});

test('a method is a call with an id, settled by the result that carries the same id', async () => {
  const { editor, say, posted, start } = open();
  await start();
  const before = posted().length;
  const commands = editor.commands();
  const opening = editor.openProject('a b/c');
  const theme = editor.setTheme('dark');
  const calls = posted().slice(before).map((p) => p.message);
  assert.deepEqual(calls.map((m) => [m.type, m.method, m.args]), [
    ['call', 'commands', []],
    ['call', 'navigate', ['/projects/a%20b%2Fc']],
    ['call', 'setTheme', ['dark']],
  ]);
  assert.ok(posted().every((p) => p.to === BIMY));
  say({ type: 'result', id: calls[1].id, ok: true, value: null });
  say({ type: 'result', id: calls[0].id, ok: true, value: [{ id: 'app.new', title: 'New project', enabled: true }] });
  say({ type: 'result', id: calls[2].id, ok: false, error: 'Unknown theme.' });
  assert.deepEqual(await commands, [{ id: 'app.new', title: 'New project', enabled: true }]);
  assert.equal(await opening, null);
  await assert.rejects(theme, (e) => e instanceof BimyError && e.code === 'call_failed' && e.message === 'Unknown theme.');
  // An answer nobody is waiting for is not an error.
  say({ type: 'result', id: 999, ok: true });
  editor.destroy();
});

test('a method before the editor is up is refused at once', async () => {
  const { editor } = open();
  await assert.rejects(editor.navigate('/'), (e) => e.code === 'not_ready');
  await assert.rejects(editor.run('x'), (e) => e.code === 'not_ready');
  editor.destroy();
});

test('a call the editor never answers times out', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'] });
  const { editor, start } = open();
  await start();
  const pending = editor.run('view.fit');
  t.mock.timers.tick(30000);
  await assert.rejects(pending, (e) => e.code === 'timeout' && /view\.fit|'run'/.test(e.message));
  editor.destroy();
});

test('a frame that loads and never speaks is a site that is not allowed: `blocked`', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'] });
  const before = listening();
  const { box, editor, frame } = open();
  const errors = [];
  editor.on('error', (e) => errors.push(e.code));
  frame().dispatch('load');
  t.mock.timers.tick(3999);
  assert.equal(editor.status, 'loading');
  t.mock.timers.tick(1);
  await assert.rejects(editor.ready, (e) => e instanceof BimyError && e.code === 'blocked' && e.message.includes(HOST) && e.message.includes('https://bimy.app/docs/sdk'));
  assert.equal(editor.status, 'failed');
  assert.deepEqual(errors, ['blocked']);
  assert.equal(box.find('iframe'), null, 'the dead frame is taken off the page');
  assert.equal(listening(), before);
  // …and the page says so, with a way to try again.
  assert.match(box.text(), /could not start here/);
  assert.ok(box.find('button'));
  editor.destroy();
});

test('a frame that says hello in time is not blocked, however long the editor then takes to load', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'] });
  const { editor, frame, say } = open();
  frame().dispatch('load');
  say({ type: 'hello' });
  t.mock.timers.tick(60000);
  assert.equal(editor.status, 'loading');
  t.mock.timers.tick(30000);
  await assert.rejects(editor.ready, (e) => e.code === 'timeout');
  editor.destroy();
});

test('`overlay: false` draws nothing, starting or failed', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'] });
  const { box, editor, frame } = open({ overlay: false });
  const drawn = () => box.text().replace(box.find('style').textContent, '').trim();
  assert.equal(drawn(), '');
  frame().dispatch('load');
  t.mock.timers.tick(4000);
  await assert.rejects(editor.ready);
  assert.equal(drawn(), '');
  editor.destroy();
});

test('the editor saying it could not start fails `ready` with its code', async () => {
  const { editor, say } = open();
  say({ type: 'hello' });
  say({ type: 'fail', code: 'bundle', message: 'The editor could not be loaded.' });
  await assert.rejects(editor.ready, (e) => e.code === 'bundle' && e.message === 'The editor could not be loaded.');
  assert.equal(editor.status, 'failed');
  editor.destroy();
});

test('silence on a visible page is `unresponsive`; the next word is `responsive`; a hidden page is not silence', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'] });
  const { box, editor, say, posted, start } = open();
  await start();
  const seen = [];
  editor.on('unresponsive', () => seen.push('unresponsive'));
  editor.on('responsive', () => seen.push('responsive'));

  t.mock.timers.tick(4000);
  assert.deepEqual(posted().slice(-2).map((p) => p.message.type), ['ping', 'ping']);
  say({ type: 'pong' });
  t.mock.timers.tick(14000);
  assert.deepEqual(seen, []);
  t.mock.timers.tick(2000);
  assert.deepEqual(seen, ['unresponsive']);
  assert.match(box.text(), /stopped responding/);
  say({ type: 'pong' });
  assert.deepEqual(seen, ['unresponsive', 'responsive']);
  assert.ok(!/stopped responding/.test(box.text()));

  // In a background tab nothing is asked, and coming back starts the count again.
  dom.document.visibilityState = 'hidden';
  const asked = posted().length;
  t.mock.timers.tick(60000);
  assert.equal(posted().length, asked);
  dom.document.visibilityState = 'visible';
  dom.document.dispatch('visibilitychange');
  t.mock.timers.tick(10000);
  assert.deepEqual(seen, ['unresponsive', 'responsive']);
  editor.destroy();
});

test('destroy() takes the frame and everything of ours off the page, and fails what was pending', async () => {
  const before = listening();
  const { box, editor, start } = open();
  await start();
  assert.equal(listening(), before + 2);
  const pending = editor.commands();
  editor.destroy();
  await assert.rejects(pending, (e) => e.code === 'destroyed');
  assert.equal(editor.status, 'destroyed');
  assert.equal(editor.iframe, null);
  assert.deepEqual(box.all(), []);
  assert.equal(listening(), before);
  editor.destroy(); // twice is fine
  await assert.rejects(editor.navigate('/'), (e) => e.code === 'not_ready');
});

test('destroy() before the editor is up fails `ready` and leaves no timer behind', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'] });
  const { editor } = open();
  const errors = [];
  editor.on('error', (e) => errors.push(e.code));
  editor.destroy();
  await assert.rejects(editor.ready, (e) => e.code === 'destroyed');
  t.mock.timers.tick(120000);
  assert.deepEqual(errors, []);
});

test('reload() starts a new frame on a new channel, where the old one was', async () => {
  const { box, editor, say, frame, channel, posted, start } = open({ project: 'abc' });
  await start();
  say({ type: 'event', name: 'route', payload: { name: 'project', path: '/projects/xyz', params: { id: 'xyz' } } });
  const first = frame();
  const firstChannel = channel();
  const pending = editor.commands();
  const again = editor.reload();
  await assert.rejects(pending, (e) => e.code === 'reloaded');
  assert.notEqual(frame(), first);
  assert.notEqual(channel(), firstChannel);
  assert.equal(box.all().filter((n) => n.tagName === 'IFRAME').length, 1);
  say({ type: 'hello' });
  assert.deepEqual(posted()[0].message.props, { route: '/projects/xyz' });
  say({ type: 'ready', app: '' });
  assert.equal(await again, editor);
  assert.equal(editor.status, 'ready');
  editor.destroy();
});

test('`locale` rides on the frame\'s address; a tag that is not one is dropped', () => {
  for (const [given, expected] of [['de', 'de'], ['de-AT', 'de-AT'], ['sv_SE', 'sv_SE'], ['', null], ['<b>', null], [undefined, null]]) {
    const { editor, frame } = open({ locale: given });
    assert.equal(new URL(frame().src).searchParams.get('locale'), expected);
    editor.destroy();
  }
});

test('what the SDK itself shows is in the editor\'s language, and the error stays English', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'] });
  const say = { de: ['wird gestartet', 'nicht gestartet', 'Noch einmal versuchen'], 'fr-CA': ['Démarrage', 'n’a pas pu démarrer', 'Réessayer'], es: ['Iniciando', 'no se pudo iniciar', 'Intentar de nuevo'], sv: ['startar', 'kunde inte starta', 'Försök igen'], it: ['Starting the editor', 'could not start here', 'Try again'] };
  for (const [locale, words] of Object.entries(say)) {
    const { box, editor, frame } = open({ locale });
    assert.ok(box.text().includes(words[0]), locale);
    frame().dispatch('load');
    t.mock.timers.tick(4000);
    await assert.rejects(editor.ready, /no BIMy workspace has allowed/);
    for (const part of words.slice(1)) assert.ok(box.text().includes(part), `${locale}: ${part}`);
    assert.ok(!box.text().includes('{guide}'));
    assert.equal(box.find('a').href, 'https://bimy.app/docs/sdk');
    editor.destroy();
  }
});

test('setLocale() starts the editor again in the new language, where it was', async () => {
  const { editor, say, frame, posted, start } = open({ project: 'abc', locale: 'de' });
  await start();
  say({ type: 'event', name: 'route', payload: { name: 'project', path: '/projects/abc', params: { id: 'abc' } } });
  const again = editor.setLocale('fr');
  assert.equal(new URL(frame().src).searchParams.get('locale'), 'fr');
  say({ type: 'hello' });
  assert.deepEqual(posted()[0].message.props, { route: '/projects/abc' });
  say({ type: 'ready', app: '' });
  assert.equal(await again, editor);
  editor.destroy();
});

test('`lazy` fetches nothing until the element is about to be seen', () => {
  const box = dom.box();
  const editor = createEditor(box, { lazy: true });
  assert.equal(editor.status, 'idle');
  assert.equal(box.find('iframe'), null);
  dom.observers.at(-1).show();
  assert.equal(editor.status, 'loading');
  assert.ok(box.find('iframe'));
  editor.destroy();
});

test('`origin` picks another deployment; anything that is not a web origin falls back to bimy.app', () => {
  for (const [given, expected] of [
    ['https://staging.bimy.app/some/path', 'https://staging.bimy.app'],
    ['http://localhost:5200', 'http://localhost:5200'],
    ['javascript:alert(1)', BIMY],
    ['not a url', BIMY],
    [undefined, BIMY],
  ]) {
    const { editor, frame } = open({ origin: given });
    assert.equal(editor.origin, expected);
    assert.equal(new URL(frame().src).origin, expected);
    editor.destroy();
  }
});

test('a container is an element or a selector that matches one', async () => {
  assert.throws(() => createEditor('#nothing'), (e) => e instanceof BimyError && e.code === 'no_container');
  assert.throws(() => createEditor(null), (e) => e.code === 'no_container');
  await assert.rejects(mount('#nothing'), (e) => e.code === 'no_container');
  const box = dom.box();
  dom.document.selectors.set('#bimy', box);
  const editor = createEditor('#bimy');
  assert.ok(box.find('iframe'));
  editor.destroy();
});

test('a container with no height is said so, once, in the console', () => {
  const box = dom.box();
  const proto = Object.getPrototypeOf(box);
  const measure = proto.getBoundingClientRect;
  const warn = console.warn;
  const warned = [];
  console.warn = (...args) => warned.push(args.join(' '));
  proto.getBoundingClientRect = () => ({ width: 800, height: 0 });
  try {
    createEditor(box).destroy();
  } finally {
    proto.getBoundingClientRect = measure;
    console.warn = warn;
  }
  assert.equal(warned.length, 1);
  assert.match(warned[0], /no height/);
});

test('loaded by a script tag, the page gets `window.Bimy`', () => {
  assert.equal(typeof dom.window.Bimy.mount, 'function');
  assert.equal(typeof dom.window.Bimy.createEditor, 'function');
  assert.equal(dom.window.Bimy.version, version);
  assert.match(version, /^\d+\.\d+\.\d+$/);
});

test('a page that signs its own users in: the token is asked for, then goes in the first message', async () => {
  let asked = 0;
  const { editor, say, posted } = open({ project: 'abc', session: async () => ({ token: `t${++asked}` }) });
  assert.equal(asked, 0, 'not before the frame is there');
  say({ type: 'hello' });
  await settle();
  assert.deepEqual(posted()[0].message.props, { projectId: 'abc', session: 't1' });

  // The session runs out with the work open: a new one, and no restart.
  say({ type: 'ready' });
  await editor.ready;
  const heard = [];
  editor.on('signin', () => heard.push('signin'));
  say({ type: 'event', name: 'signin', payload: null });
  await settle();
  const { message } = posted().at(-1);
  assert.deepEqual([message.type, message.method, message.args], ['call', 'signIn', ['t2']]);
  assert.equal(editor.status, 'ready');
  assert.deepEqual(heard, []);
  editor.destroy();
});

test('no session, no editor: the reason is told, and no guest is let in instead', async () => {
  for (const [session, why] of [
    [async () => { throw new Error('/bimy-session answered 401'); }, /answered 401/],
    [async () => ({ error: 'nope' }), /did not give/],
    [() => undefined, /did not give/],
  ]) {
    const { editor, say, posted, frame } = open({ session });
    const first = frame();
    say({ type: 'hello' });
    await assert.rejects(editor.ready, (e) => e instanceof BimyError && e.code === 'session' && why.test(e.message));
    assert.equal(first.contentWindow.posted.length, 0);
    assert.equal(editor.status, 'failed');
    editor.destroy();
  }
});

test('a session that cannot be renewed is an error, and the editor stays', async () => {
  let first = true;
  const { editor, say } = open({ session: async () => { if (!first) throw new Error('signed out'); first = false; return 't'; } });
  say({ type: 'hello' });
  await settle();
  say({ type: 'ready' });
  await editor.ready;
  const errors = [];
  editor.on('error', (e) => errors.push(e.code));
  say({ type: 'event', name: 'signin', payload: null });
  await settle();
  assert.deepEqual(errors, ['session']);
  assert.equal(editor.status, 'ready');
  editor.destroy();
});

test('an answer that comes after the editor is gone goes nowhere', async () => {
  let give;
  const { editor, say, frame } = open({ session: () => new Promise((done) => { give = done; }) });
  const window = frame().contentWindow;
  say({ type: 'hello' });
  await settle();
  editor.destroy();
  give('late');
  await settle();
  assert.equal(window.posted.length, 0);
});

test('save() and discard() are calls; a refusal keeps the code the editor gave it', async () => {
  const { editor, say, posted, start } = open({ canDiscard: true });
  await start();
  assert.equal(posted()[0].message.props.canDiscard, true);
  say({ type: 'event', name: 'change', payload: { projectId: 'p', state: 'saved', changed: true } });
  assert.deepEqual(editor.state.change, { projectId: 'p', state: 'saved', changed: true });
  const save = editor.save();
  const discard = editor.discard();
  const calls = posted().map((p) => p.message).filter((m) => m.type === 'call');
  assert.deepEqual(calls.map((m) => m.method), ['save', 'discard']);
  say({ type: 'result', id: calls[0].id, ok: true, value: { projectId: 'p' } });
  say({ type: 'result', id: calls[1].id, ok: false, error: 'Somebody else…', code: 'changed_by_others' });
  assert.deepEqual(await save, { projectId: 'p' });
  await assert.rejects(discard, (e) => e instanceof BimyError && e.code === 'changed_by_others');
  editor.destroy();
});

test('a draft is an option and an attribute, and is only sent when asked for', async () => {
  const { editor, posted, start } = open({ draft: true });
  await start();
  assert.equal(posted()[0].message.props.draft, true);
  editor.destroy();
  const plain = open({});
  await plain.start();
  assert.equal('draft' in plain.posted()[0].message.props, false);
  plain.editor.destroy();
});

test('discard() starts the editor again when it has to, and does not say so to the page', async () => {
  const { editor, say, posted, start, channel } = open({ project: 'p', canDiscard: true });
  await start();
  const first = channel();
  const discard = editor.discard();
  const call = posted().map((p) => p.message).find((m) => m.method === 'discard');
  say({ type: 'result', id: call.id, ok: true, value: { projectId: 'p', discarded: true, reload: true } });
  await settle();
  assert.notEqual(channel(), first);
  await start();
  assert.deepEqual(await discard, { projectId: 'p', discarded: true });
  editor.destroy();
});
