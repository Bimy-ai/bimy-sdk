// Types for the BIMy SDK (bimy.js).

/** The version of this file. */
export declare const version: string;

/** The message protocol this file speaks with the frame. */
export declare const PROTOCOL: number;

/**
 * Why something failed. `code` is stable and meant for code; `message` is
 * written for a person.
 *
 * - `no_container`  the element or selector given to `mount()` matched nothing
 * - `blocked`       the frame never started: most often the page's site is not
 *                   on the list of sites allowed to show the editor
 * - `timeout`       the editor took too long to start, or to answer a call
 * - `not_ready`     a method was called before `ready`, or after a failure
 * - `call_failed`   the editor refused a call; the message says why
 * - `not_saved`     `save()` or `discard()`: something has not reached the server
 * - `changed_by_others`  `discard()`: somebody else has changed the project too
 * - `cannot_discard`     `discard()`: no state to go back to
 * - `no_project`, `busy` `save()` or `discard()`: nothing is open, or one is still running
 * - `destroyed`     `destroy()` was called while something was pending
 * - `reloaded`      `reload()` was called while something was pending
 * - `init`, `bundle`, `app`  the editor itself could not start in the frame
 */
export type BimyErrorCode =
  | 'no_container'
  | 'blocked'
  | 'timeout'
  | 'not_ready'
  | 'call_failed'
  | 'not_saved'
  | 'changed_by_others'
  | 'cannot_discard'
  | 'no_project'
  | 'busy'
  | 'destroyed'
  | 'reloaded'
  | 'init'
  | 'bundle'
  | 'app'
  | (string & {});

export declare class BimyError extends Error {
  constructor(code: BimyErrorCode, message: string);
  name: 'BimyError';
  code: BimyErrorCode;
}

/** Light, dark, what the device says, or one of BIMy's other colour schemes. */
export type BimyTheme =
  | 'light' | 'dark' | 'system'
  | 'papercolor-light' | 'solarized-light' | 'gruvbox-light' | 'catppuccin-latte'
  | 'papercolor-dark' | 'solarized-dark' | 'gruvbox-dark' | 'catppuccin-mocha'
  | 'nord' | 'dracula' | 'tokyo-night';

/** The whole building; the same from above; or one level cut and drawn as a floor plan. */
export type BimyView = '3d' | '2d' | 'plan';

/** A one-time session token, alone or as BIMy answers it. */
export type SessionAnswer = string | { token: string };

export interface BimyOptions {
  /** Open this project. */
  project?: string;
  /** The same as `project`. */
  projectId?: string;
  /**
   * Or a screen of the app: `'/new'` (the start screen, the default), `'/'`
   * (the projects list), `'/projects/<id>'`, or `'auto'` for the project this
   * visitor last had open here.
   */
  route?: string;
  theme?: BimyTheme;
  /** The size of the interface, 0.8 to 1.6. */
  uiScale?: number;
  /** Your accent colour, `'#rrggbb'`. The tones the editor needs are worked out from it. */
  accent?: string;
  /** The view a project opens in. Default: `'3d'`. */
  view?: BimyView;
  /** The interface language: `'en'`, `'de'`, `'fr'`, `'es'` or `'sv'` (a tag like `'de-AT'` works too). Default: the visitor's browser. */
  locale?: string;
  /** Start only when the element is about to be scrolled to. */
  lazy?: boolean;
  /**
   * Sign your own user in, with no BIMy login: the one-time token your server got from
   * `POST /api/embed/sessions`, or better a function that asks your server for one.
   */
  session?: string | (() => SessionAnswer | Promise<SessionAnswer>);
  /** Keep the state a project is opened in, so that `discard()` can go back to it. */
  canDiscard?: boolean;
  /**
   * Keep every change to the model in this page until `save()` sends it. `discard()`, a reload
   * and leaving the page drop it.
   */
  draft?: boolean;
  /** `false`: draw nothing while the editor starts or when it cannot. */
  overlay?: boolean;
  /** Your workspace's client id, `bmc_…`. Default: the one in the address of this file. */
  client?: string;
  /** Another BIMy deployment than `https://bimy.app`. */
  origin?: string;
  /** The frame's accessible name. Default: "BIMy editor". */
  title?: string;
  /** How long the editor may take to start, in milliseconds. Default: 90000. */
  timeout?: number;
  /** `'host'`: requests for help arrive as the `support` event instead of opening BIMy's own assistant. */
  support?: 'app' | 'host';
  /** Open a model that ships with BIMy, by id. */
  sample?: string;
  /** With `sample`: `false` keeps the visitor's edits. */
  scratch?: boolean;
}

export interface BimyRoute {
  /** `'home'`, `'new'`, `'project'`, … */
  name: string;
  path: string;
  params: Record<string, string>;
}

/** That somebody is signed in, and whether as a guest. Never who they are. */
export interface BimyUser {
  id: string;
  anonymous: boolean;
}

export interface BimyScan {
  projectId: string;
  /** `'uploading'`, `'analyzing'`, `'ready'`, `'error'` or `'canceled'`. */
  status: string;
  phase: string;
  /** 0 to 100. */
  percent: number;
  fileName: string;
  /** A sentence, when `status` is `'error'`. */
  error: string;
}

/** Whether the open project is saved, and whether there is anything to discard. */
export interface BimyChange {
  projectId: string;
  state: 'saved' | 'saving' | 'unsaved' | 'error' | 'conflict' | 'too-large' | (string & {});
  /** `true` from the first edit until `save()` or `discard()`. */
  changed: boolean;
}

export interface BimySample {
  id: string;
  ok: boolean;
  /** The project the sample was opened as, when `ok`. */
  projectId?: string;
  /** A sentence, when not `ok`. */
  error?: string;
}

export interface BimySupportRequest {
  topic: string;
  /** What the visitor would be asking, in their words. */
  say: string;
  note: string;
}

export interface BimyCommand {
  id: string;
  title: string;
  group: string;
  hint: string;
  keywords: string;
  /** Whether it can run at this instant. */
  enabled: boolean;
}

export interface BimyEventMap {
  /** The editor is up. */
  ready: BimyEditor;
  /** The editor could not start, or stopped. */
  error: BimyError;
  /** Where the editor is. Replayed to a listener added late. */
  route: BimyRoute;
  /** Replayed to a listener added late. */
  user: BimyUser | null;
  /** Replayed to a listener added late. */
  theme: 'light' | 'dark';
  /** A plan scan as it runs; `null` when there is none. Replayed to a listener added late. */
  scan: BimyScan | null;
  /** The model changed or was saved. Replayed to a listener added late. */
  change: BimyChange;
  sample: BimySample;
  /** Only with `support: 'host'`. */
  support: BimySupportRequest;
  /** The visitor used the editor for the first time. Sent once. */
  interact: null;
  /** Escape was pressed in the editor and nothing there wanted it. */
  escape: null;
  /** The editor stopped answering. */
  unresponsive: null;
  /** …and came back. */
  responsive: null;
}

export declare class BimyEditor {
  constructor(host: Element, options?: BimyOptions);

  /** Resolves with this editor once it is up; rejects with a `BimyError`. */
  ready: Promise<BimyEditor>;
  /** The version of the BIMy app in the frame, once `ready`. */
  appVersion?: string;

  /** The BIMy deployment this editor is served from. */
  readonly origin: string;
  readonly status: 'idle' | 'loading' | 'ready' | 'failed' | 'destroyed';
  /** The `<iframe>`, once there is one. */
  readonly iframe: HTMLIFrameElement | null;
  /** The last value of each state event. */
  readonly state: {
    route: BimyRoute | null;
    user: BimyUser | null;
    theme: 'light' | 'dark' | null;
    scan: BimyScan | null;
    change: BimyChange | null;
  };

  /** Listen. Returns the function that stops listening. */
  on<K extends keyof BimyEventMap>(event: K, fn: (payload: BimyEventMap[K]) => void): () => void;
  on(event: string, fn: (payload: unknown) => void): () => void;
  off<K extends keyof BimyEventMap>(event: K, fn: (payload: BimyEventMap[K]) => void): void;
  off(event: string, fn: (payload: unknown) => void): void;

  /** Go to a screen of the app: `'/'`, `'/new'`, `'/projects/<id>'`. */
  navigate(to: string): Promise<void>;
  /** Open one project. */
  openProject(id: string): Promise<void>;
  setTheme(theme: BimyTheme): Promise<void>;
  /** 0.8 to 1.6. */
  setUiScale(scale: number): Promise<void>;
  /** Your accent colour, `'#rrggbb'`; `''` goes back to BIMy's own. */
  setAccent(accent: string): Promise<void>;
  /** Show the building in another view. Waits while a project is loading. */
  setView(view: BimyView): Promise<void>;
  /** Start the editor again in another language, where it was. */
  setLocale(locale: string): Promise<BimyEditor>;
  /** What the editor can do right now: its command palette as a list. */
  commands(): Promise<BimyCommand[]>;
  /** Run one command by id. The text is written to be shown to a person. */
  run(id: string): Promise<{ ok: boolean; text: string }>;
  /** Wait until every change is on BIMy's server. Rejects with `not_saved` if it cannot be. */
  save(): Promise<{ projectId: string }>;
  /** Put the model back as it was opened, or at the last `save()`. Needs `canDiscard` or `draft`. */
  discard(): Promise<{ projectId: string; discarded: boolean }>;
  /** Throw the frame away and start a fresh one where the old one was. */
  reload(): Promise<BimyEditor>;
  /** Remove the editor. The browser frees everything the frame held. */
  destroy(): void;
}

/**
 * Put an editor in an element, now. The editor is returned at once; wait for
 * `editor.ready` to know it is up. Throws a `BimyError` with the code
 * `no_container` if the target matches nothing.
 */
export declare function createEditor(target: Element | string, options?: BimyOptions): BimyEditor;

/** Put an editor in an element and wait until it is running. Rejects with a `BimyError`. */
export declare function mount(target: Element | string, options?: BimyOptions): Promise<BimyEditor>;

/**
 * The `<bimy-editor>` element. Attributes: `project`, `route`, `theme`,
 * `ui-scale`, `origin`, `sample`, `support`, `lazy`, `session-url`, `can-discard`, `draft`, `accent`, `view`, `client`, `title`. Every editor
 * event is dispatched on it as `bimy-<name>` with the payload in `detail`.
 */
export interface BimyEditorElement extends HTMLElement {
  /** The running editor, or `null`. */
  readonly editor: BimyEditor | null;
  /** Resolves with the editor once it is up; rejects if it cannot start. */
  readonly ready: Promise<BimyEditor>;
}

/** Define `<bimy-editor>` (or another name). Safe to call twice. Importing this file already does it. */
export declare function defineElement(name?: string): (new () => BimyEditorElement) | null;

declare const Bimy: {
  mount: typeof mount;
  createEditor: typeof createEditor;
  defineElement: typeof defineElement;
  BimyEditor: typeof BimyEditor;
  BimyError: typeof BimyError;
  version: string;
  PROTOCOL: number;
};
export default Bimy;

declare global {
  interface Window {
    Bimy?: Pick<typeof Bimy, 'mount' | 'createEditor' | 'defineElement' | 'version'>;
  }
  interface HTMLElementTagNameMap {
    'bimy-editor': BimyEditorElement;
  }
  interface HTMLElementEventMap {
    'bimy-ready': CustomEvent<BimyEditor>;
    'bimy-error': CustomEvent<BimyError>;
    'bimy-route': CustomEvent<BimyRoute>;
    'bimy-user': CustomEvent<BimyUser | null>;
    'bimy-theme': CustomEvent<'light' | 'dark'>;
    'bimy-scan': CustomEvent<BimyScan | null>;
    'bimy-change': CustomEvent<BimyChange>;
    'bimy-sample': CustomEvent<BimySample>;
    'bimy-support': CustomEvent<BimySupportRequest>;
    'bimy-interact': CustomEvent<null>;
    'bimy-escape': CustomEvent<null>;
    'bimy-unresponsive': CustomEvent<null>;
    'bimy-responsive': CustomEvent<null>;
  }
}
