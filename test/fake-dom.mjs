// Just enough of a page for bimy.js to run in Node: elements that remember
// their children, a window that keeps `message` listeners, and an <iframe>
// whose contentWindow records what is posted to it. No dependency.

class FakeNode {
  constructor(tag) {
    this.tagName = String(tag).toUpperCase();
    this.nodeType = 1;
    this.children = [];
    this.parentNode = null;
    this.style = {};
    this.dataset = {};
    this.attributes = new Map();
    this.listeners = new Map();
    this.hidden = false;
    this.textContent = '';
    this.className = '';
    this.height = 600;
    if (this.tagName === 'IFRAME') {
      const posted = [];
      this.contentWindow = { posted, postMessage: (message, to) => posted.push({ message, to }) };
    }
  }

  appendChild(child) {
    child.remove?.();
    child.parentNode = this;
    this.children.push(child);
    return child;
  }

  append(...nodes) {
    for (const node of nodes) {
      if (typeof node === 'string') this.children.push({ chars: node });
      else this.appendChild(node);
    }
  }

  insertBefore(child, before) {
    child.remove?.();
    child.parentNode = this;
    const at = this.children.indexOf(before);
    this.children.splice(at < 0 ? this.children.length : at, 0, child);
    return child;
  }

  remove() {
    const parent = this.parentNode;
    if (!parent) return;
    parent.children = parent.children.filter((node) => node !== this);
    this.parentNode = null;
  }

  replaceChildren(...nodes) {
    for (const node of this.children) if (node.parentNode === this) node.parentNode = null;
    this.children = [];
    this.append(...nodes);
  }

  setAttribute(name, value) {
    this.attributes.set(name, String(value));
  }

  getAttribute(name) {
    return this.attributes.get(name) ?? null;
  }

  addEventListener(type, fn) {
    const list = this.listeners.get(type) || [];
    list.push(fn);
    this.listeners.set(type, list);
  }

  removeEventListener(type, fn) {
    this.listeners.set(type, (this.listeners.get(type) || []).filter((f) => f !== fn));
  }

  dispatch(type, event = {}) {
    for (const fn of [...(this.listeners.get(type) || [])]) fn(event);
  }

  attachShadow() {
    this.shadowRoot = new FakeNode('#shadow-root');
    this.shadowRoot.host = this;
    return this.shadowRoot;
  }

  getBoundingClientRect() {
    return { width: 800, height: this.height };
  }

  /** Every element below this one, through shadow roots. */
  all() {
    const out = [];
    const walk = (node) => {
      for (const child of [...(node.children || []), ...(node.shadowRoot ? [node.shadowRoot] : [])]) {
        if (child instanceof FakeNode) {
          out.push(child);
          walk(child);
        }
      }
    };
    walk(this);
    return out;
  }

  find(tag) {
    return this.all().find((node) => node.tagName === tag.toUpperCase()) || null;
  }

  /** The text a person would read below this element. */
  text() {
    const parts = [];
    const walk = (node) => {
      if (node.textContent) parts.push(node.textContent);
      for (const child of node.children || []) {
        if (typeof child.chars === 'string') parts.push(child.chars);
        else walk(child);
      }
      if (node.shadowRoot) walk(node.shadowRoot);
    };
    walk(this);
    return parts.join(' ');
  }
}

/**
 * Put a fake `window` and `document` on globalThis. Call it BEFORE importing
 * bimy.js: the file looks for them when it is evaluated.
 */
export function installDom({ origin = 'https://host.example' } = {}) {
  const win = new FakeNode('#window');
  win.location = { origin };
  const doc = new FakeNode('#document');
  doc.visibilityState = 'visible';
  doc.createElement = (tag) => new FakeNode(tag);
  doc.selectors = new Map();
  doc.querySelector = (selector) => doc.selectors.get(selector) || null;

  const observers = [];
  class FakeIntersectionObserver {
    constructor(fn) {
      this.fn = fn;
      this.targets = [];
      observers.push(this);
    }

    observe(target) {
      this.targets.push(target);
    }

    disconnect() {
      this.targets = [];
    }

    /** The test says: this element has scrolled near. */
    show() {
      this.fn(this.targets.map((target) => ({ target, isIntersecting: true })));
    }
  }

  globalThis.window = win;
  globalThis.document = doc;
  globalThis.IntersectionObserver = FakeIntersectionObserver;

  return {
    window: win,
    document: doc,
    observers,
    /** A new element to mount into. */
    box() {
      return new FakeNode('div');
    },
  };
}
