# BIMy SDK

The [BIMy](https://bimy.ai) editor on your own page: floor plan in, building
model out, with 2D and 3D editing and IFC export, inside your product.

```html
<script type="module" src="https://bimy.app/sdk.js"></script>
<bimy-editor style="height: 640px"></bimy-editor>
```

One file. No dependencies, no build step, MIT licence.

- **Guide:** <https://bimy.app/docs/sdk>
- **The API that goes with it** (send a plan from your server, download the IFC): <https://bimy.app/docs/api>
- **Try it now:** `node examples/serve.mjs`, then open <http://localhost:8080>

## Why a frame

A BIM editor is heavy: a 3D view, an IFC engine compiled to WebAssembly, and the
model itself. The SDK keeps all of it in an `<iframe>` that BIMy serves, and
your page talks to it through a handful of messages.

- **Its memory is not your page's memory.** In Chrome, Edge and Firefox a frame
  from another site is a process of its own. A model too large for the device
  stops the frame; your page keeps running and is told (`unresponsive`).
- **`destroy()` gives everything back.** Removing the frame releases its heap,
  its WebAssembly memory, its WebGL context and its workers in one step.
- **Your page never holds the visitor's BIMy session**, and your styles and
  scripts never reach the editor.

We measured it, because the editor used to be mounted straight into the page.
With a 7 MB IFC model open in Chrome, after the editor was removed:

|                         | Mounted in the page | In a frame (this SDK) |
| ----------------------- | ------------------- | --------------------- |
| JavaScript heap kept    | 44 MB               | 2 MB                  |
| WebAssembly memory kept | 160 MB              | none                  |
| WebGL contexts kept     | one more each time  | none                  |
| DOM nodes kept          | about 1,500 more each time | none           |

A `WebAssembly.Memory` cannot shrink and a module's state lives as long as its
page, so no amount of clean-up inside the page could have returned those. A
frame can.

## Use it

### As an element

```html
<script type="module" src="https://bimy.app/sdk.js"></script>

<bimy-editor project="6751c0ffee0123456789abcd" theme="dark" style="height: 640px"></bimy-editor>
```

Leave `project` out and the editor opens on its start screen, where a visitor
can upload a plan or start drawing. The element needs a height: the editor
fills the box it is given.

Attributes: `project`, `route`, `theme`, `ui-scale`, `locale`, `sample`,
`support`, `lazy`, `origin`, `title`. Changing `project`, `route`, `theme` or `ui-scale`
on a running element is passed to the editor; it does not start again. Changing
`locale` starts it again in the new language, where it was.

Every event below is dispatched on the element as `bimy-<name>`, with the
value in `event.detail`. `element.editor` is the running editor and
`element.ready` a promise for it.

### From code

```js
import { mount } from 'https://bimy.app/sdk.js';

const editor = await mount('#bimy', { project: '6751c0ffee0123456789abcd' });

editor.on('route', (route) => console.log('now at', route.path));
editor.on('scan', (scan) => scan && console.log(scan.status, scan.percent));

await editor.openProject('6751c0ffee0123456789abcd');
editor.destroy(); // when your view closes
```

`mount(target, options)` waits until the editor is running and rejects with a
`BimyError` if it cannot start. `createEditor(target, options)` takes the same
arguments and returns the editor at once, with `editor.ready` to wait on.
`target` is an element or a CSS selector.

### Options

| Option     | What it does |
| ---------- | ------------ |
| `project`  | The id of the project to open. |
| `route`    | Or a screen: `'/new'` (the start screen, the default), `'/'` (the projects list of a signed-in visitor; a guest lands on the start screen), `'/projects/<id>'`, or `'auto'` for the project this visitor last had open here. |
| `theme`    | `'light'`, `'dark'` or `'system'`. |
| `uiScale`  | The size of the interface, 0.8 to 1.6. |
| `locale`   | The interface language: `'en'`, `'de'`, `'fr'`, `'es'` or `'sv'`. A tag like `'de-AT'` works too. Leave it out and the editor follows the visitor's browser. |
| `lazy`     | `true`: fetch nothing until the element is about to be scrolled to. |
| `overlay`  | `false`: draw nothing while the editor starts or when it cannot. Use it when your page has its own cover and its own error message. |
| `support`  | `'host'`: requests for help arrive as the `support` event instead of opening BIMy's own assistant. |
| `timeout`  | How long the editor may take to start, in milliseconds. Default 90000. |
| `title`    | The frame's accessible name. Default "BIMy editor". |
| `origin`   | Another BIMy deployment than `https://bimy.app`. |

### Events

`editor.on(name, fn)` returns the function that stops listening.

| Event          | Value | When |
| -------------- | ----- | ---- |
| `ready`        | the editor | The editor is running. |
| `error`        | `BimyError` | It could not start. `error.code` says why. |
| `route`        | `{ name, path, params }` | The editor went somewhere. |
| `scan`         | `{ projectId, status, phase, percent, fileName, error }` or `null` | A plan scan as it runs. `status` is `uploading`, `analyzing`, `ready`, `error` or `canceled`. |
| `user`         | `{ id, anonymous }` or `null` | Somebody signed in or out. That somebody is there, not who they are. |
| `theme`        | `'light'` or `'dark'` | The editor's theme changed. |
| `interact`     | | The visitor used the editor for the first time. Once. |
| `escape`       | | Escape was pressed in the editor and nothing there wanted it. Close your full-screen view on it. |
| `unresponsive` | | The editor has not answered for 15 seconds on a visible page. |
| `responsive`   | | …and it is back. |
| `support`      | `{ topic, say, note }` | With `support: 'host'`: the visitor asked for help. |

`route`, `scan`, `user` and `theme` describe a state, so a listener added late
is told the last value. The same four are in `editor.state`.

### Methods

| Method              | |
| ------------------- | - |
| `navigate(path)`    | Go to a screen of the app. |
| `openProject(id)`   | Open one project. |
| `setTheme(theme)`   | Follow your own light and dark switch. |
| `setUiScale(n)`     | Change the size of the interface. |
| `setLocale(id)`     | Change the language. The editor starts again in it, where it was. |
| `commands()`        | What the editor can do right now: its command palette as a list, each entry with `enabled`. |
| `run(id)`           | Run one of those commands. Resolves with `{ ok, text }`; the text is written for a person. |
| `reload()`          | Throw the frame away and start a fresh one where the old one was. |
| `destroy()`         | Remove the editor and give its memory back. |

All but `destroy()` return a promise: the question travels to the frame and
back. They reject with a `BimyError`.

### Errors

`error.code` is stable; `error.message` is written for a person.

| Code           | Meaning |
| -------------- | ------- |
| `blocked`      | The frame never started. Most often: no workspace has allowed this site yet (see below). |
| `timeout`      | The editor took too long to start, or to answer a call. |
| `no_container` | The element or selector matched nothing. |
| `not_ready`    | A method was called before `ready`, or after a failure. |
| `call_failed`  | The editor refused a call. The message says why. |
| `destroyed`, `reloaded` | `destroy()` or `reload()` was called while something was pending. |
| `bundle`, `init`, `app` | The editor itself could not start in the frame. |

Unless `overlay` is `false`, the SDK shows a short message with a **Try again**
button when the editor cannot start, and **Reload the editor** when it stops
answering.

## Which sites can show the editor

You list them yourself, and the browser enforces the list.

- **While you build:** a page on `http://localhost` or `http://127.0.0.1`, on
  any port, is allowed. Nothing to ask for.
- **Your real address:** in BIMy, an admin of your workspace opens
  [Settings → API tokens](https://bimy.app/settings/tokens), **The editor on
  your own site**, and adds it, for example `app.example.com`. It works from the
  next load of the page. Add the staging address too. `*.example.com` covers
  every subdomain, but not `example.com` itself. https only.
- **On a site that is not on the list** the browser refuses the frame. The SDK
  notices within a few seconds and fails with the code `blocked`.

A page opened from a file (`file://…`) is not a site and cannot show the
editor. Serve it: `node examples/serve.mjs` is enough.

## Signing in

A visitor starts as a guest and can scan a plan and draw without an account.
A project of your workspace opens for somebody who is signed in to BIMy and
belongs to that workspace.

**Sign in** in the editor opens BIMy in a new tab. The visitor signs in there,
on BIMy's own address. BIMy then names your site and asks whether the editor
there may be signed in, and on **Sign in there** it is, a moment later.
The session is kept apart for each site that shows the editor, so signing in on
your page signs nobody in elsewhere, and your page never holds it.

There is no way yet for your product to sign its own users in without BIMy
accounts. If you need that, tell us: <hello@bimy.ai>.

## With the API

The SDK shows a model. The [BIMy API](https://bimy.app/docs/api) makes one, from
your server, with a workspace token:

1. Your server sends a plan and gets a project id.
2. Your page opens that id in the editor, so a person can check the model
   against the plan and correct a wall.
3. Your server downloads the IFC. It is the corrected model.

[`examples/plan-to-ifc`](examples/plan-to-ifc) has steps 1 and 3 as a shell
script and as a Node script. The token belongs on your server, never in a page.

## Frameworks

The element works anywhere HTML does. For a component of your own, make the
editor when it mounts and destroy it when it unmounts:
[`examples/react/BimyEditor.jsx`](examples/react/BimyEditor.jsx) is that in
fifty lines, and the same shape works in Vue, Svelte and Angular.

One editor on a page is enough. Two are two of everything.

## Installing

The hosted file is the simplest, and it always matches the editor it is served
beside:

```html
<script type="module" src="https://bimy.app/sdk.js"></script>
```

To bundle it with your own code:

```sh
npm install github:Bimy-ai/bimy-sdk#v1.2.0
```

```js
import { mount } from 'bimy-sdk';
```

Or copy [`bimy.js`](bimy.js) into your project: it is the whole SDK. Types are
in [`bimy.d.ts`](bimy.d.ts).

If your page sends a Content-Security-Policy, it needs
`frame-src https://bimy.app`, and `script-src https://bimy.app` if you load the
hosted file.

## Browsers

Current Chrome, Edge, Firefox and Safari. The file is plain modern JavaScript
(ES2022: private class fields) and is not transpiled.

## How it talks to the frame

[`docs/protocol.md`](docs/protocol.md) lists every message. It is one page.

## Developing

```sh
npm test              # the page's end of the protocol, without a browser (Node 22 or later)
node examples/serve.mjs
```

Issues and pull requests are welcome. The editor itself is not in this
repository: this is the part that runs on your page.

## Licence

[MIT](LICENSE). Copyright (c) 2026 BIMy.ai.
