/*! BIMy SDK 1.8.0 | MIT | https://github.com/Bimy-ai/bimy-sdk */
// The BIMy editor on your page.
//
//   <script type="module" src="https://bimy.app/sdk.js?client=bmc_…"></script>
//   <bimy-editor project="6650f0c2a1b2c3d4e5f60718" style="height: 640px"></bimy-editor>
//
// or, from code:
//
//   import { mount } from 'https://bimy.app/sdk.js';
//   const editor = await mount('#bimy', { project: '6650f0c2a1b2c3d4e5f60718' });
//   editor.on('scan', (scan) => console.log(scan.status));
//
// The editor runs in an <iframe> served by BIMy. That is the whole design:
//
//   · its memory is its own. A model, the IFC engine and the 3D view never share
//     a heap with your page; in Chrome, Edge and Firefox the frame is a process
//     of its own, so if a huge model exhausts it, your page keeps running;
//   · destroy() removes the frame, and the browser returns everything it held;
//   · your page never holds the visitor's BIMy session. It talks to the editor
//     through the messages in this file and nothing else.
//
// This file has no dependencies and no build step.

export const version = '1.8.0';

/** The message protocol this file speaks with the frame. */
export const PROTOCOL = 1;

const TAG = 'bimy:sdk';
const DEFAULT_ORIGIN = 'https://bimy.app';
const FRAME_PATH = '/embed/frame.html';
const DOCS_URL = 'https://bimy.app/docs/sdk';

// How long each step may take before mount() gives up, in milliseconds.
const HELLO_TIMEOUT = 20000; // the frame document said hello
const HELLO_AFTER_LOAD = 4000; // …or the frame loaded something that never will
const READY_TIMEOUT = 90000; // the editor itself is up (it is a few megabytes)
const CALL_TIMEOUT = 30000;
const SAVE_TIMEOUT = 180000; // save() and discard() wait for the server
// The colour schemes `theme` can name, by what they are: the cover drawn while
// the editor starts has to be light or dark before the editor can say so.
const LIGHT_THEMES = ['light', 'papercolor-light', 'solarized-light', 'gruvbox-light', 'catppuccin-latte'];
const DARK_THEMES = ['dark', 'papercolor-dark', 'solarized-dark', 'gruvbox-dark', 'catppuccin-mocha', 'nord', 'dracula', 'tokyo-night'];
const kindOf = (theme) => (DARK_THEMES.includes(theme) ? 'dark' : LIGHT_THEMES.includes(theme) ? 'light' : '');

const VIEW_TIMEOUT = 70000; // setView() waits for the project to load

// The frame is asked "alive?" every two seconds and answers from a message
// handler, so no timer of its own is involved (a browser may slow those down in
// a frame). No answer for this long, on a page the visitor can see, means the
// frame has crashed or is stuck.
const PING_EVERY = 2000;
const SILENT_AFTER = 15000;

// Events that describe a state. A listener added late is told the last value.
const REPLAYED = new Set(['route', 'user', 'theme', 'scan', 'change']);

/** An error from the SDK. `code` is stable; `message` is written for a person. */
export class BimyError extends Error {
  /**
   * @param {string} code
   * @param {string} message
   */
  constructor(code, message) {
    super(message);
    this.name = 'BimyError';
    this.code = code;
  }
}

/** Where this very file was served from, if that is a BIMy deployment. */
function ownOrigin() {
  try {
    const url = new URL(import.meta.url);
    if (/(^|\.)bimy\.(app|dev)$/i.test(url.hostname)) return url.origin;
  } catch {
    /* bundled, or import.meta is not a URL here */
  }
  return DEFAULT_ORIGIN;
}

/** A workspace's public client id (Settings, API tokens), or ''. */
const clientId = (value) => (/^bmc_[A-Za-z0-9]{24}$/.test(String(value ?? '')) ? String(value) : '');

/** The client id this file was loaded with: `sdk.js?client=bmc_…`. */
function ownClient() {
  try {
    return clientId(new URL(import.meta.url).searchParams.get('client'));
  } catch {
    return '';
  }
}

function cleanOrigin(raw) {
  try {
    const url = new URL(String(raw));
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return '';
    return url.origin;
  } catch {
    return '';
  }
}

function resolveTarget(target) {
  if (typeof document === 'undefined' || !target) return null;
  if (typeof target === 'string') return document.querySelector(target);
  return typeof target === 'object' && target.nodeType === 1 ? target : null;
}

function channelId() {
  try {
    return crypto.randomUUID();
  } catch {
    return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
  }
}

/**
 * A language tag the editor can be asked for ('de', 'de-AT', 'sv'), or ''.
 * Anything else is dropped here and the editor follows the visitor's browser.
 */
function localeTag(value) {
  const tag = String(value ?? '').trim();
  return /^[A-Za-z]{2,3}(?:[-_][A-Za-z0-9]{2,8})*$/.test(tag) ? tag : '';
}

// The few sentences this file draws itself, in the editor's languages. What a
// BimyError says stays English: that is for the developer of the page.
const WORDS = {
  en: {
    starting: 'Starting the editor…',
    signedOut: 'You were signed out.', signInAgain: 'Sign in on this site again, then reload the editor.',
    silent: 'The editor stopped responding.', wait: 'A very large model can take a while. If nothing changes, reload it.',
    failed: 'The editor could not start here.',
    blocked: 'BIMy may not be allowed on this site yet. The operator of the site can change that: see the {guide}.', guide: 'SDK guide',
    timeout: 'It took too long to start. Check the connection and try again.',
    session: 'This site could not sign you in to the editor.',
    reload: 'Reload the editor', again: 'Try again',
  },
  de: {
    starting: 'Der Editor wird gestartet…',
    signedOut: 'Sie wurden abgemeldet.', signInAgain: 'Melden Sie sich auf dieser Website erneut an und laden Sie dann den Editor neu.',
    silent: 'Der Editor reagiert nicht mehr.', wait: 'Ein sehr großes Modell kann eine Weile dauern. Wenn sich nichts ändert, laden Sie den Editor neu.',
    failed: 'Der Editor konnte hier nicht gestartet werden.',
    blocked: 'BIMy ist auf dieser Website möglicherweise noch nicht freigegeben. Der Betreiber der Website kann das ändern: siehe {guide}.', guide: 'SDK-Anleitung',
    timeout: 'Der Start hat zu lange gedauert. Prüfen Sie die Verbindung und versuchen Sie es noch einmal.',
    session: 'Diese Website konnte Sie nicht im Editor anmelden.',
    reload: 'Editor neu laden', again: 'Noch einmal versuchen',
  },
  fr: {
    starting: 'Démarrage de l’éditeur…',
    signedOut: 'Vous avez été déconnecté.', signInAgain: 'Reconnectez-vous sur ce site, puis rechargez l’éditeur.',
    silent: 'L’éditeur ne répond plus.', wait: 'Un très grand modèle peut prendre un moment. Si rien ne change, rechargez l’éditeur.',
    failed: 'L’éditeur n’a pas pu démarrer ici.',
    blocked: 'BIMy n’est peut-être pas encore autorisé sur ce site. L’exploitant du site peut y remédier : voir le {guide}.', guide: 'guide du SDK',
    timeout: 'Le démarrage a pris trop de temps. Vérifiez la connexion et réessayez.',
    session: 'Ce site n’a pas pu vous connecter à l’éditeur.',
    reload: 'Recharger l’éditeur', again: 'Réessayer',
  },
  es: {
    starting: 'Iniciando el editor…',
    signedOut: 'Se ha cerrado tu sesión.', signInAgain: 'Vuelve a iniciar sesión en este sitio y recarga el editor.',
    silent: 'El editor ha dejado de responder.', wait: 'Un modelo muy grande puede tardar un poco. Si nada cambia, recarga el editor.',
    failed: 'El editor no se pudo iniciar aquí.',
    blocked: 'Puede que BIMy aún no esté permitido en este sitio. El responsable del sitio puede cambiarlo: consulta la {guide}.', guide: 'guía del SDK',
    timeout: 'Ha tardado demasiado en iniciarse. Comprueba la conexión e inténtalo de nuevo.',
    session: 'Este sitio no pudo iniciar tu sesión en el editor.',
    reload: 'Recargar el editor', again: 'Intentar de nuevo',
  },
  sv: {
    starting: 'Redigeraren startar…',
    signedOut: 'Du har loggats ut.', signInAgain: 'Logga in på den här webbplatsen igen och ladda sedan om redigeraren.',
    silent: 'Redigeraren svarar inte längre.', wait: 'En mycket stor modell kan ta en stund. Ladda om redigeraren om inget händer.',
    failed: 'Redigeraren kunde inte starta här.',
    blocked: 'BIMy är kanske inte tillåtet på den här webbplatsen än. Den som driver webbplatsen kan ändra det: se {guide}.', guide: 'SDK-guiden',
    timeout: 'Det tog för lång tid att starta. Kontrollera anslutningen och försök igen.',
    session: 'Webbplatsen kunde inte logga in dig i redigeraren.',
    reload: 'Ladda om redigeraren', again: 'Försök igen',
  },
};

/** The sentences for a language option, or for the visitor's browser without one. */
function wordsFor(locale) {
  let wanted = [localeTag(locale)];
  if (!wanted[0]) {
    try {
      wanted = Array.from(window.navigator.languages ?? [window.navigator.language]);
    } catch {
      /* no navigator: English */
    }
  }
  for (const tag of wanted) {
    const words = WORDS[String(tag || '').toLowerCase().split(/[-_]/)[0]];
    if (words) return words;
  }
  return WORDS.en;
}

/**
 * The sites the frame will be on: this page, and any page this one is itself
 * framed in. BIMy answers the frame with "these may show it" if a workspace has
 * listed them, and the browser checks that answer against the real pages, so
 * there is nothing to gain by naming another one.
 */
function hostSites() {
  try {
    const above = Array.from(window.location.ancestorOrigins ?? []);
    return [...new Set([window.location.origin, ...above])].filter((site) => site && site !== 'null').slice(0, 5);
  } catch {
    return [];
  }
}

/**
 * The one-time token your server got from BIMy for the person on this page
 * (`session`). Asked for again each time one is needed, because a token works once.
 */
async function sessionToken(source) {
  let answer;
  try {
    answer = await (typeof source === 'function' ? source() : source);
  } catch (e) {
    throw new BimyError('session', `Your page could not get a BIMy session for this person: ${e?.message || e}`);
  }
  const token = typeof answer === 'string' ? answer : answer?.token;
  if (typeof token !== 'string' || !token) {
    throw new BimyError('session', 'Your page did not give the BIMy editor a session token.');
  }
  return token;
}

/** `session-url`: an address on YOUR site that answers `{ token }`. */
function sessionFrom(url) {
  return async () => {
    const answer = await fetch(url, { method: 'POST', credentials: 'same-origin', headers: { accept: 'application/json' } });
    if (!answer.ok) throw new Error(`${url} answered ${answer.status}`);
    return answer.json();
  };
}

/** What the frame is told to open. Only these keys ever cross the boundary. */
function initProps(options) {
  const props = {};
  const project = options.project ?? options.projectId;
  if (project) props.projectId = String(project);
  if (options.route) props.route = String(options.route);
  if (options.theme) props.theme = String(options.theme);
  if (options.uiScale != null && options.uiScale !== '') props.uiScale = Number(options.uiScale);
  if (options.view) props.view = String(options.view);
  if (options.accent) props.accent = String(options.accent);
  if (options.support === 'host') props.support = 'host';
  if (options.canDiscard === true) props.canDiscard = true;
  if (options.draft === true) props.draft = true;
  if (options.sample) {
    props.sample = String(options.sample);
    if (options.scratch === false) props.scratch = false;
  }
  return props;
}

const OVERLAY_CSS = `
:host { display: block; }
.wrap { position: relative; inline-size: 100%; block-size: 100%; min-block-size: inherit; overflow: hidden; }
iframe { display: block; inline-size: 100%; block-size: 100%; border: 0; background: transparent; }
.veil {
  position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center;
  justify-content: center; gap: 12px; padding: 24px; text-align: center;
  font: 14px/1.45 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
  color: #1f2430; background: #f6f6f9;
}
.veil[data-theme="dark"] { color: #e6e8ee; background: #14171d; }
@media (prefers-color-scheme: dark) {
  .veil:not([data-theme="light"]) { color: #e6e8ee; background: #14171d; }
}
.veil[hidden] { display: none; }
.veil p { margin: 0; max-inline-size: 44ch; }
.veil small { opacity: 0.7; }
.veil a { color: inherit; }
.veil button {
  font: inherit; padding: 7px 14px; border-radius: 8px; cursor: pointer;
  color: inherit; background: transparent; border: 1px solid currentColor;
}
.spin {
  inline-size: 22px; block-size: 22px; border-radius: 50%;
  border: 2px solid currentColor; border-inline-end-color: transparent;
  animation: bimy-spin 0.9s linear infinite; opacity: 0.6;
}
@keyframes bimy-spin { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) { .spin { animation-duration: 3s; } }
`;

/**
 * One editor on the page. Made by `createEditor()` or `mount()`.
 */
export class BimyEditor {
  #host;
  #options;
  #origin;
  #channel = '';
  #root = null;
  #wrap = null;
  #iframe = null;
  #veil = null;
  #listeners = new Map();
  #last = new Map();
  #calls = new Map();
  #callId = 0;
  #status = 'idle'; // idle | loading | ready | failed | destroyed
  #silent = false;
  #lastHeard = 0;
  #timers = new Set();
  #watchdog = 0;
  #observer = null;
  #settle = null;
  #helloSeen = () => {};
  #onMessage = (e) => this.#receive(e);
  #onVisible = () => {
    // A hidden page throttles the frame's timers. Coming back is not silence.
    if (document.visibilityState === 'visible') this.#lastHeard = Date.now();
  };

  /**
   * @param {Element} host
   * @param {object} [options]
   */
  constructor(host, options = {}) {
    this.#host = host;
    this.#options = { ...options };
    this.#origin = cleanOrigin(options.origin) || ownOrigin();
    /** Resolves with this editor once it is up; rejects with a BimyError. */
    this.ready = new Promise((resolve, reject) => {
      this.#settle = { resolve, reject };
    });
    // A failed start is reported through `ready`; do not also warn "unhandled"
    // at somebody who listens for the `error` event instead.
    this.ready.catch(() => {});
    this.#start();
  }

  /** The BIMy deployment this editor is served from. */
  get origin() {
    return this.#origin;
  }

  /** 'idle' | 'loading' | 'ready' | 'failed' | 'destroyed' */
  get status() {
    return this.#status;
  }

  /** The <iframe>, once there is one. */
  get iframe() {
    return this.#iframe;
  }

  /** The last value of each state event: `{ route, user, theme, scan, change }`. */
  get state() {
    return {
      route: this.#last.get('route') ?? null,
      user: this.#last.get('user') ?? null,
      theme: this.#last.get('theme') ?? null,
      scan: this.#last.get('scan') ?? null,
      change: this.#last.get('change') ?? null,
    };
  }

  // ── events ────────────────────────────────────────────────────────────────

  /**
   * Listen. Returns the function that stops listening.
   * @param {string} event
   * @param {(payload: any) => void} fn
   */
  on(event, fn) {
    if (typeof fn !== 'function') return () => {};
    let set = this.#listeners.get(event);
    if (!set) this.#listeners.set(event, (set = new Set()));
    set.add(fn);
    if (REPLAYED.has(event) && this.#last.has(event)) {
      const value = this.#last.get(event);
      queueMicrotask(() => {
        if (set.has(fn)) this.#deliver(event, fn, value);
      });
    }
    return () => set.delete(fn);
  }

  /** Stop listening. */
  off(event, fn) {
    this.#listeners.get(event)?.delete(fn);
  }

  #deliver(event, fn, payload) {
    try {
      fn(payload);
    } catch (e) {
      console.error(`[bimy] a '${event}' listener failed`, e);
    }
  }

  #emit(event, payload) {
    if (REPLAYED.has(event)) this.#last.set(event, payload);
    for (const fn of [...(this.#listeners.get(event) ?? [])]) this.#deliver(event, fn, payload);
  }

  // ── what the host can ask for ─────────────────────────────────────────────

  /** Go to a route of the app: '/', '/new', '/projects/<id>'. */
  navigate(to) {
    return this.#call('navigate', [String(to || '/')]);
  }

  /** Open one project. */
  openProject(id) {
    return this.navigate(`/projects/${encodeURIComponent(String(id))}`);
  }

  /** 'light', 'dark', 'system', or a colour scheme such as 'nord' (see the README). */
  setTheme(theme) {
    this.#options.theme = theme;
    if (this.#veil) this.#veil.dataset.theme = kindOf(theme);
    return this.#call('setTheme', [String(theme)]);
  }

  /**
   * The interface language: 'en', 'de', 'fr', 'es' or 'sv' (a tag like 'de-AT'
   * works too). The editor starts again in it, where it was.
   */
  setLocale(locale) {
    this.#options = { ...this.#options, locale };
    return this.reload();
  }

  /** Interface scale, 0.8 to 1.6. */
  setUiScale(scale) {
    return this.#call('setUiScale', [Number(scale)]);
  }

  /**
   * Your accent colour, '#rrggbb': buttons, the focus ring, the selection. The
   * editor works out the lighter and darker tones it needs, and whether the text
   * on a button is white or dark. '' goes back to BIMy's own.
   */
  setAccent(accent) {
    this.#options = { ...this.#options, accent };
    return this.#call('setAccent', [String(accent || '')]);
  }

  /**
   * Show the building in '3d', in '2d' (the model from above) or as a 'plan'
   * (one level, cut, drawn as a floor plan). While a project is still loading
   * this waits for it. Rejects with `no_project` when none is open.
   * @returns {Promise<void>}
   */
  setView(view) {
    return this.#call('setView', [String(view || '')], VIEW_TIMEOUT);
  }

  /**
   * What the editor can do right now: every command of its palette, each with
   * `enabled` resolved at this instant.
   * @returns {Promise<Array<{id: string, title: string, group: string, hint: string, keywords: string, enabled: boolean}>>}
   */
  commands() {
    return this.#call('commands', []);
  }

  /**
   * Run one command by id. Answers `{ ok, text }`; the text is written to be
   * shown to a person.
   * @returns {Promise<{ok: boolean, text: string}>}
   */
  run(id) {
    return this.#call('run', [String(id || '')]);
  }

  /**
   * Wait until every change is on BIMy's server. The editor saves by itself as
   * a person works; this is for your own Save button, and it is the moment a
   * later `discard()` goes back to. With `draft: true` nothing is sent before
   * this is called, and this sends it. Rejects with the code `not_saved` when
   * something could not be saved.
   * @returns {Promise<{projectId: string}>}
   */
  save() {
    return this.#call('save', [], SAVE_TIMEOUT);
  }

  /**
   * Put the model back as it was when the project was opened here, or at the
   * last `save()`. Needs `canDiscard: true` or `draft: true`. Rejects with the code
   * `changed_by_others` when somebody else has changed the project since: then
   * nothing is taken back.
   * @returns {Promise<{projectId: string, discarded: boolean}>}
   */
  async discard() {
    const { reload, ...result } = await this.#call('discard', [], SAVE_TIMEOUT);
    if (reload) await this.reload();
    return result;
  }

  /** Throw the frame away and start a fresh one where the old one was. */
  reload() {
    if (this.#status === 'destroyed') return this.ready;
    const at = this.#last.get('route')?.path;
    if (at && at !== '/new') this.#options = { ...this.#options, route: at, project: undefined, projectId: undefined, sample: undefined };
    this.#teardown(new BimyError('reloaded', 'The editor was reloaded.'));
    this.ready = new Promise((resolve, reject) => {
      this.#settle = { resolve, reject };
    });
    this.ready.catch(() => {});
    this.#start();
    return this.ready;
  }

  /** Remove the editor. The browser frees everything the frame held. */
  destroy() {
    if (this.#status === 'destroyed') return;
    this.#teardown(new BimyError('destroyed', 'The editor was removed.'));
    this.#status = 'destroyed';
    this.#root?.remove();
    this.#root = null;
    this.#wrap = null;
    this.#veil = null;
    this.#listeners.clear();
    this.#last.clear();
  }

  // ── starting ──────────────────────────────────────────────────────────────

  #start() {
    this.#status = 'idle';
    this.#ensureShell();
    const lazy = this.#options.lazy === true && typeof IntersectionObserver === 'function';
    if (!lazy) {
      this.#load();
      return;
    }
    // Nothing is fetched until the box is about a screen away.
    this.#observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        this.#observer?.disconnect();
        this.#observer = null;
        this.#load();
      },
      { rootMargin: '100% 0px' },
    );
    this.#observer.observe(this.#host);
  }

  #ensureShell() {
    if (this.#root) return;
    // The frame and the little this file draws live in a shadow root of their
    // own, so no rule of the page reaches them. A custom element hands over
    // its own shadow root; any other container gets a child that carries one.
    const supplied = this.#options.root;
    let root = supplied && typeof supplied.appendChild === 'function' ? supplied : null;
    if (!root) {
      const holder = document.createElement('div');
      holder.setAttribute('data-bimy-sdk', '');
      holder.style.cssText = 'display:block;inline-size:100%;block-size:100%;min-block-size:inherit;';
      this.#host.appendChild(holder);
      this.#root = holder;
      root = typeof holder.attachShadow === 'function' ? holder.attachShadow({ mode: 'open' }) : holder;
    } else {
      this.#root = document.createElement('div');
      this.#root.style.cssText = 'display:contents;';
      root.appendChild(this.#root);
      root = this.#root;
    }
    const style = document.createElement('style');
    style.textContent = OVERLAY_CSS;
    const wrap = document.createElement('div');
    wrap.className = 'wrap';
    const veil = document.createElement('div');
    veil.className = 'veil';
    veil.hidden = true;
    veil.dataset.theme = kindOf(this.#options.theme);
    wrap.appendChild(veil);
    root.append(style, wrap);
    this.#wrap = wrap;
    this.#veil = veil;
  }

  #load() {
    if (this.#status === 'destroyed') return;
    this.#status = 'loading';
    this.#silent = false;
    this.#channel = channelId();
    this.#showVeil('loading');

    const iframe = document.createElement('iframe');
    iframe.title = String(this.#options.title || 'BIMy editor');
    // What the editor needs from the page it is on: copy and paste, its own
    // full-screen view, where the building stands (the browser still asks the
    // visitor), and a headset for walking a model.
    iframe.allow = 'clipboard-read; clipboard-write; fullscreen; geolocation; xr-spatial-tracking';
    iframe.referrerPolicy = 'strict-origin-when-cross-origin';
    // The language rides on the URL, not in `init`: the editor reads it before
    // its first module runs, so not one word is drawn in another language first.
    const locale = localeTag(this.#options.locale);
    const query = new URLSearchParams({ sdk: version });
    if (locale) query.set('locale', locale);
    const client = clientId(this.#options.client) || ownClient();
    if (client) query.set('client', client);
    for (const site of hostSites()) query.append('host', site);
    iframe.src = `${this.#origin}${FRAME_PATH}?${query}#c=${encodeURIComponent(this.#channel)}`;
    this.#iframe = iframe;

    window.addEventListener('message', this.#onMessage);
    document.addEventListener('visibilitychange', this.#onVisible);

    // Two ways to find out the frame will never speak: nothing at all for a
    // long time (the network), or a document that loaded and stays silent —
    // which is what a browser shows when BIMy refused to be framed here.
    let said = false;
    this.#helloSeen = () => {
      said = true;
    };
    this.#after(HELLO_TIMEOUT, () => {
      if (!said) this.#fail(this.#blocked());
    });
    iframe.addEventListener('load', () => {
      this.#after(HELLO_AFTER_LOAD, () => {
        if (!said) this.#fail(this.#blocked());
      });
    });
    this.#after(Number(this.#options.timeout) > 0 ? Number(this.#options.timeout) : READY_TIMEOUT, () => {
      if (this.#status === 'loading') {
        this.#fail(new BimyError('timeout', 'The BIMy editor took too long to start.'));
      }
    });

    this.#wrap.insertBefore(iframe, this.#veil);
    if (!this.#wrap.getBoundingClientRect().height) {
      console.warn('[bimy] the container has no height. The editor fills its box, so give it one.');
    }
  }

  #blocked() {
    let here = '';
    try {
      here = window.location.origin;
    } catch {
      /* no location: not a page */
    }
    return new BimyError(
      'blocked',
      `BIMy did not start in this frame. Most often that means no BIMy workspace has allowed ${here || 'this site'} yet. ` +
        `An admin adds it at ${this.#origin}/settings/tokens. See ${DOCS_URL}`,
    );
  }

  #after(ms, fn) {
    const id = setTimeout(() => {
      this.#timers.delete(id);
      fn();
    }, ms);
    this.#timers.add(id);
    return id;
  }

  // ── messages ──────────────────────────────────────────────────────────────

  #post(message) {
    const target = this.#iframe?.contentWindow;
    if (!target) return false;
    target.postMessage({ tag: TAG, v: PROTOCOL, c: this.#channel, ...message }, this.#origin);
    return true;
  }

  #receive(e) {
    // Only the frame this editor made, on the origin it was pointed at, on the
    // channel it was given. Everything else on the page is somebody else's.
    if (!this.#iframe || e.source !== this.#iframe.contentWindow) return;
    if (e.origin !== this.#origin) return;
    const data = e.data;
    if (!data || data.tag !== TAG || data.c !== this.#channel) return;

    this.#lastHeard = Date.now();
    if (this.#silent) {
      this.#silent = false;
      if (this.#status === 'ready') this.#showVeil('');
      this.#emit('responsive', null);
    }

    switch (data.type) {
      case 'hello':
        this.#helloSeen();
        this.#init();
        break;
      case 'ready':
        this.#becomeReady(data);
        break;
      case 'event':
        // Its session ran out. The work is still open in there, so it is not
        // started again: it is given a new session.
        if (data.name === 'signin') this.#renewSession();
        else if (typeof data.name === 'string') this.#emit(data.name, data.payload ?? null);
        break;
      case 'result':
        this.#settleCall(data);
        break;
      case 'fail': {
        const error = new BimyError(String(data.code || 'failed'), String(data.message || 'The BIMy editor could not start.'));
        if (this.#status === 'loading') this.#fail(error);
        else this.#emit('error', error);
        break;
      }
      default:
        break; // 'pong', and anything a newer frame says that this file does not know
    }
  }

  async #init() {
    const channel = this.#channel;
    if (!this.#options.session) {
      this.#post({ type: 'init', sdk: version, props: initProps(this.#options) });
      return;
    }
    try {
      const session = await sessionToken(this.#options.session);
      // A slow answer can come after a reload() or a destroy().
      if (this.#channel !== channel || this.#status !== 'loading') return;
      this.#post({ type: 'init', sdk: version, props: { ...initProps(this.#options), session } });
    } catch (error) {
      if (this.#channel === channel) this.#fail(error);
    }
  }

  async #renewSession() {
    const channel = this.#channel;
    try {
      const session = await sessionToken(this.#options.session);
      if (this.#channel !== channel || this.#status !== 'ready') return;
      await this.#call('signIn', [session]);
    } catch (e) {
      if (this.#channel !== channel || this.#status !== 'ready') return;
      const error = e instanceof BimyError && e.code === 'session' ? e : new BimyError('session', String(e?.message || e));
      this.#showVeil('signedOut');
      this.#emit('error', error);
    }
  }

  #becomeReady(data) {
    if (this.#status !== 'loading') return;
    this.#status = 'ready';
    for (const id of this.#timers) clearTimeout(id);
    this.#timers.clear();
    this.#showVeil('');
    this.#watchdog = setInterval(() => this.#checkPulse(), PING_EVERY);
    this.appVersion = String(data.app || '');
    this.#settle?.resolve(this);
    this.#settle = null;
    this.#emit('ready', this);
  }

  #checkPulse() {
    if (this.#status !== 'ready') return;
    if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
    this.#post({ type: 'ping' });
    if (this.#silent || Date.now() - this.#lastHeard < SILENT_AFTER) return;
    this.#silent = true;
    this.#showVeil('silent');
    this.#emit('unresponsive', null);
  }

  #call(method, args, wait = CALL_TIMEOUT) {
    if (this.#status !== 'ready') {
      return Promise.reject(new BimyError('not_ready', 'The BIMy editor is not running.'));
    }
    const id = ++this.#callId;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.#calls.delete(id);
        reject(new BimyError('timeout', `The BIMy editor did not answer '${method}'.`));
      }, wait);
      this.#calls.set(id, { resolve, reject, timer });
      this.#post({ type: 'call', id, method, args });
    });
  }

  #settleCall(data) {
    const call = this.#calls.get(data.id);
    if (!call) return;
    this.#calls.delete(data.id);
    clearTimeout(call.timer);
    if (data.ok) call.resolve(data.value);
    else call.reject(new BimyError(typeof data.code === 'string' && data.code ? data.code : 'call_failed', String(data.error || 'The BIMy editor refused that.')));
  }

  // ── failing and stopping ──────────────────────────────────────────────────

  #fail(error) {
    if (this.#status !== 'loading') return;
    this.#teardown(error);
    this.#status = 'failed';
    this.#showVeil('failed', error);
    // What the page shows is for the visitor. This is for whoever builds the page.
    console.warn(`[bimy] ${error?.message || error}`);
    this.#emit('error', error);
  }

  /** Stop everything this editor has running; the shell stays for a restart. */
  #teardown(reason) {
    for (const id of this.#timers) clearTimeout(id);
    this.#timers.clear();
    clearInterval(this.#watchdog);
    this.#watchdog = 0;
    this.#observer?.disconnect();
    this.#observer = null;
    if (typeof window !== 'undefined') window.removeEventListener('message', this.#onMessage);
    if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', this.#onVisible);
    for (const call of this.#calls.values()) {
      clearTimeout(call.timer);
      call.reject(reason);
    }
    this.#calls.clear();
    // This is the line that returns the memory: the frame's document, its
    // WebAssembly heap, its WebGL context and its workers all go with it.
    this.#iframe?.remove();
    this.#iframe = null;
    this.#settle?.reject(reason);
    this.#settle = null;
  }

  /** The little this file draws: a start-up cover, and two things going wrong. */
  #showVeil(kind, error) {
    const veil = this.#veil;
    if (!veil) return;
    veil.replaceChildren();
    if (!kind || this.#options.overlay === false) {
      veil.hidden = true;
      return;
    }
    veil.hidden = false;
    const words = wordsFor(this.#options.locale);
    const line = (tag, text) => {
      const el = document.createElement(tag);
      el.textContent = text;
      veil.appendChild(el);
      return el;
    };
    if (kind === 'loading') {
      const spin = document.createElement('span');
      spin.className = 'spin';
      spin.setAttribute('aria-hidden', 'true');
      veil.appendChild(spin);
      veil.setAttribute('role', 'status');
      line('p', words.starting);
      return;
    }
    veil.setAttribute('role', 'alert');
    if (kind === 'signedOut') {
      line('p', words.signedOut);
      line('small', words.signInAgain);
    } else if (kind === 'silent') {
      line('p', words.silent);
      line('small', words.wait);
    } else {
      line('p', words.failed);
      const why = line('small', '');
      // The one sentence with a way out in it keeps its link. A reason that only
      // the editor knows is printed as it came.
      if (error?.code === 'blocked') {
        const [before, after] = words.blocked.split('{guide}');
        const link = document.createElement('a');
        link.href = DOCS_URL;
        link.target = '_blank';
        link.rel = 'noopener';
        link.textContent = words.guide;
        why.append(before, link, after);
      } else {
        why.textContent = (['timeout', 'session'].includes(error?.code) && words[error.code]) || String(error?.message || '');
      }
    }
    const again = document.createElement('button');
    again.type = 'button';
    again.textContent = kind === 'silent' || kind === 'signedOut' ? words.reload : words.again;
    again.addEventListener('click', () => this.reload());
    veil.appendChild(again);
  }
}

/**
 * Put an editor in an element, now. The editor is returned at once; wait for
 * `editor.ready` to know it is up.
 *
 * @param {Element|string} target  an element or a CSS selector
 * @param {object} [options]
 * @param {string} [options.project]   open this project
 * @param {string} [options.route]     or a route: '/new' (default), '/', '/projects/<id>', 'auto'
 * @param {string} [options.theme]     'light', 'dark', 'system' or a colour scheme such as 'nord'
 * @param {number} [options.uiScale]   0.8 to 1.6
 * @param {'3d'|'2d'|'plan'} [options.view]  the view a project opens in
 * @param {string} [options.accent]    your accent colour, '#rrggbb'
 * @param {string} [options.locale]    'en', 'de', 'fr', 'es' or 'sv'; default: the visitor's browser
 * @param {string|(() => string|{token: string}|Promise<string|{token: string}>)} [options.session]
 *   sign your own user in, with no BIMy login: the token your server got from BIMy, or better a
 *   function that asks your server for one, since a token works once
 * @param {boolean} [options.lazy]     start when the element is about to be scrolled to
 * @param {boolean} [options.overlay]  false: draw nothing while starting or when it fails
 * @param {string} [options.client]    your workspace's client id; default: the one in this file's address
 * @param {string} [options.origin]    another BIMy deployment than https://bimy.app
 * @param {string} [options.title]     the frame's accessible name
 * @param {number} [options.timeout]   how long the editor may take to start, in ms
 * @param {'app'|'host'} [options.support]  'host': requests for help come to your `support` listener
 * @param {boolean} [options.canDiscard]  keep the state the project is opened in, so `discard()` can go back to it
 * @param {boolean} [options.draft]    keep every change in this page until `save()`; `discard()` drops it
 * @param {string} [options.sample]    open a model that ships with BIMy, by id
 * @param {boolean} [options.scratch]  with `sample`: false to keep the visitor's edits
 * @returns {BimyEditor}
 */
export function createEditor(target, options = {}) {
  const host = resolveTarget(target);
  if (!host) {
    throw new BimyError('no_container', 'BIMy needs an element to go in: pass an element or a CSS selector.');
  }
  return new BimyEditor(host, options);
}

/**
 * Put an editor in an element and wait until it is running.
 * Takes what `createEditor` takes. Rejects with a BimyError.
 *
 * @param {Element|string} target
 * @param {object} [options]
 * @returns {Promise<BimyEditor>}
 */
export function mount(target, options = {}) {
  try {
    return createEditor(target, options).ready;
  } catch (e) {
    return Promise.reject(e);
  }
}

// ── <bimy-editor> ───────────────────────────────────────────────────────────

const ATTRIBUTES = ['project', 'route', 'theme', 'ui-scale', 'locale', 'origin', 'sample', 'support', 'lazy', 'session-url', 'can-discard', 'draft', 'accent', 'view', 'client'];
// The events the element re-dispatches as `bimy-<name>`, with the payload in `detail`.
const ELEMENT_EVENTS = [
  'ready', 'error', 'route', 'user', 'theme', 'scan', 'change', 'sample', 'support',
  'interact', 'escape', 'unresponsive', 'responsive',
];

/** Define `<bimy-editor>` (or another name). Safe to call twice. */
export function defineElement(name = 'bimy-editor') {
  if (typeof customElements === 'undefined' || typeof HTMLElement === 'undefined') return null;
  const known = customElements.get(name);
  if (known) return known;

  class BimyEditorElement extends HTMLElement {
    static observedAttributes = ATTRIBUTES;
    #editor = null;
    #shadow = null;
    #queued = false;

    /** The running BimyEditor, or null. */
    get editor() {
      return this.#editor;
    }

    /** Resolves with the editor once it is up; rejects if it cannot start. */
    get ready() {
      if (this.#editor) return this.#editor.ready;
      return new Promise((resolve, reject) => {
        this.addEventListener('bimy-ready', (e) => resolve(e.detail), { once: true });
        this.addEventListener('bimy-error', (e) => reject(e.detail), { once: true });
      });
    }

    connectedCallback() {
      if (!this.#shadow) {
        this.#shadow = this.attachShadow({ mode: 'open' });
        const style = document.createElement('style');
        // A size of its own, so the element shows up before anybody styles it.
        // Any rule of the page wins over this one.
        style.textContent = ':host{display:block;block-size:600px;min-block-size:320px}:host([hidden]){display:none}';
        this.#shadow.appendChild(style);
      }
      this.#restart();
    }

    disconnectedCallback() {
      this.#editor?.destroy();
      this.#editor = null;
    }

    attributeChangedCallback(attr, before, value) {
      if (before === value || !this.#editor) return;
      const editor = this.#editor;
      const quiet = () => {};
      if (editor.status === 'ready' && attr === 'theme') editor.setTheme(value || 'system').catch(quiet);
      else if (editor.status === 'ready' && attr === 'ui-scale') editor.setUiScale(Number(value) || 1).catch(quiet);
      else if (editor.status === 'ready' && attr === 'accent') editor.setAccent(value || '').catch(quiet);
      else if (editor.status === 'ready' && attr === 'view' && value) editor.setView(value).catch(quiet);
      else if (editor.status === 'ready' && attr === 'project' && value) editor.openProject(value).catch(quiet);
      else if (editor.status === 'ready' && attr === 'route' && value) editor.navigate(value).catch(quiet);
      else this.#restart();
    }

    #restart() {
      // Several attributes set in one go are one restart, not five.
      if (this.#queued) return;
      this.#queued = true;
      queueMicrotask(() => {
        this.#queued = false;
        if (!this.isConnected) return;
        this.#editor?.destroy();
        const editor = new BimyEditor(this, {
          root: this.#shadow,
          project: this.getAttribute('project') || undefined,
          route: this.getAttribute('route') || undefined,
          theme: this.getAttribute('theme') || undefined,
          uiScale: this.getAttribute('ui-scale') || undefined,
          view: this.getAttribute('view') || undefined,
          accent: this.getAttribute('accent') || undefined,
          locale: this.getAttribute('locale') || undefined,
          origin: this.getAttribute('origin') || undefined,
          client: this.getAttribute('client') || undefined,
          sample: this.getAttribute('sample') || undefined,
          support: this.getAttribute('support') || undefined,
          lazy: this.hasAttribute('lazy'),
          canDiscard: this.hasAttribute('can-discard'),
          draft: this.hasAttribute('draft'),
          session: this.hasAttribute('session-url') ? sessionFrom(this.getAttribute('session-url')) : undefined,
          title: this.getAttribute('title') || undefined,
        });
        this.#editor = editor;
        for (const event of ELEMENT_EVENTS) {
          editor.on(event, (detail) => {
            if (this.#editor !== editor) return;
            this.dispatchEvent(new CustomEvent(`bimy-${event}`, { detail: event === 'ready' ? editor : detail }));
          });
        }
      });
    }
  }

  customElements.define(name, BimyEditorElement);
  return BimyEditorElement;
}

// Loaded with a plain <script type="module" src="…">, there is nobody to call
// anything: the element defines itself and `Bimy` is on the window.
if (typeof window !== 'undefined') {
  defineElement();
  window.Bimy = Object.assign(window.Bimy || {}, { mount, createEditor, defineElement, version });
}

export default { mount, createEditor, defineElement, BimyEditor, BimyError, version, PROTOCOL };
