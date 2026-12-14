# BIMy SDK

The [BIMy](https://bimy.ai) editor on your own page: floor plan in, building
model out, with 2D and 3D editing and IFC export, inside your product.

```html
<script type="module" src="https://bimy.app/sdk.js?client=YOUR_CLIENT_ID"></script>
<bimy-editor style="height: 640px"></bimy-editor>
```

These two lines, with your client id in them, are under
[Settings → API tokens](https://bimy.app/settings/tokens) in BIMy.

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
<script type="module" src="https://bimy.app/sdk.js?client=YOUR_CLIENT_ID"></script>

<bimy-editor project="6751c0ffee0123456789abcd" theme="dark" style="height: 640px"></bimy-editor>
```

Leave `project` out and the editor opens on its start screen, where a visitor
can upload a plan or start drawing. The element needs a height: the editor
fills the box it is given.

Attributes: `project`, `route`, `theme`, `ui-scale`, `locale`, `sample`,
`support`, `lazy`, `session-url`, `can-discard`, `draft`, `accent`, `view`, `client`, `origin`, `title`. Changing `project`, `route`, `theme`, `ui-scale`, `accent` or `view`
on a running element is passed to the editor; it does not start again. Changing
`locale` starts it again in the new language, where it was.

Every event below is dispatched on the element as `bimy-<name>`, with the
value in `event.detail`. `element.editor` is the running editor and
`element.ready` a promise for it.

### From code

```js
import { mount } from 'https://bimy.app/sdk.js?client=YOUR_CLIENT_ID';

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
| `theme`    | `'light'`, `'dark'`, `'system'` or a colour scheme such as `'nord'`. See [below](#language-and-colour-scheme). |
| `accent`   | Your accent colour, such as `'#0f766e'`. See [below](#your-own-colour). |
| `view`     | How a project opens: `'3d'`, `'2d'` or `'plan'`. See [below](#2d-3d-and-the-floor-plan). |
| `client`   | Your client id, when the script does not come from `sdk.js?client=…`. |
| `uiScale`  | The size of the interface, 0.8 to 1.6. |
| `locale`   | The interface language: `'en'`, `'de'`, `'fr'`, `'es'` or `'sv'`. A tag like `'de-AT'` works too. Leave it out and the editor follows the visitor's browser. |
| `session`  | Sign your own user in: a function that asks your server for a one-time token. On the element: `session-url`. See [below](#your-own-users-with-no-bimy-login). |
| `canDiscard` | `true`: keep the state a project is opened in, so that `discard()` can go back to it. On the element: `can-discard`. See [below](#save-and-cancel-buttons-of-your-own). |
| `draft`    | `true`: keep every change in the page until `save()` sends it. See [below](#a-draft-nothing-is-saved-before-save). |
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
| `change`       | `{ projectId, state, changed }` | The model changed, or was saved. `state` is `saved`, `saving`, `unsaved` (a draft), `error`, `conflict` or `too-large`. `changed` is `true` from the first edit until `save()` or `discard()`. |
| `user`         | `{ id, anonymous }` or `null` | Somebody signed in or out. That somebody is there, not who they are. |
| `theme`        | `'light'` or `'dark'` | The editor's theme changed. |
| `interact`     | | The visitor used the editor for the first time. Once. |
| `escape`       | | Escape was pressed in the editor and nothing there wanted it. Close your full-screen view on it. |
| `unresponsive` | | The editor has not answered for 15 seconds on a visible page. |
| `responsive`   | | …and it is back. |
| `support`      | `{ topic, say, note }` | With `support: 'host'`: the visitor asked for help. |

`route`, `scan`, `change`, `user` and `theme` describe a state, so a listener
added late is told the last value. The same five are in `editor.state`.

### Methods

| Method              | |
| ------------------- | - |
| `navigate(path)`    | Go to a screen of the app. |
| `openProject(id)`   | Open one project. |
| `setTheme(theme)`   | Follow your own light and dark switch, or change the colour scheme. |
| `setView(view)`     | Show the building in `'3d'`, in `'2d'` or as a `'plan'`. |
| `setAccent(colour)` | Change the accent colour. `''` goes back to BIMy's own. |
| `setUiScale(n)`     | Change the size of the interface. |
| `setLocale(id)`     | Change the language. The editor starts again in it, where it was. |
| `commands()`        | What the editor can do right now: its command palette as a list, each entry with `enabled`. |
| `run(id)`           | Run one of those commands. Resolves with `{ ok, text }`; the text is written for a person. |
| `save()`            | Wait until every change is on BIMy's server. |
| `discard()`         | Put the model back as it was opened, or at the last `save()`. Resolves with `{ projectId, discarded }`. |
| `reload()`          | Throw the frame away and start a fresh one where the old one was. |
| `destroy()`         | Remove the editor and give its memory back. |

All but `destroy()` return a promise: the question travels to the frame and
back. They reject with a `BimyError`.

### Language and colour scheme

Say both when you start the editor, and it opens that way from the first moment:

```js
const editor = await mount('#bimy', { project: id, locale: 'de', theme: 'solarized-light' });

await editor.setTheme('nord');   // changes at once
await editor.setLocale('fr');    // starts the editor again, where it was
```

```html
<bimy-editor project="6751c0ffee0123456789abcd" locale="de" theme="solarized-light" style="height: 640px"></bimy-editor>
```

| | |
| - | - |
| Languages     | `en`, `de`, `fr`, `es`, `sv`. Left out, the editor follows the visitor's browser. |
| Light schemes | `light`, `papercolor-light`, `solarized-light`, `gruvbox-light`, `catppuccin-latte`. |
| Dark schemes  | `dark`, `papercolor-dark`, `solarized-dark`, `gruvbox-dark`, `catppuccin-mocha`, `nord`, `dracula`, `tokyo-night`. |
| `system`      | Light or dark, as the visitor's device is set, and it follows when that changes. |

- Left out, `theme` is the visitor's own: what they chose in the editor on your
  page last time, or else what their device says.
- With `accent`, your colour lies over the scheme.
- The `theme` event says `'light'` or `'dark'`, whichever the scheme is, so your
  page can follow.
- A name that does not exist is ignored as an option and refused by `setTheme()`.

### 2D, 3D and the floor plan

```js
const editor = await mount('#bimy', { project: id, view: 'plan' });

button2d.onclick = () => editor.setView('2d');
button3d.onclick = () => editor.setView('3d');
buttonPlan.onclick = () => editor.setView('plan');
```

| View     | What it shows |
| -------- | ------------- |
| `'3d'`   | The whole building, to turn and to walk around. |
| `'2d'`   | The same model, seen straight from above. Nothing is cut. |
| `'plan'` | One level, cut and drawn as a floor plan, with the tools for drawing walls. |

- **`setView()` waits** while the project is loading, and resolves when the view
  has changed. With no project open it rejects with `no_project`.
- **Looking is not editing.** Changing the view does not set `changed`, so there
  is nothing to discard after it.
- **More commands:** `run()` takes the rest by id, for example `view.fitAll` (the
  whole building in view), `view.cleanView`, `view.grid` and `view.showAll`.
  `commands()` lists every one, with `enabled`. Run these after the project has
  loaded.

### Your own colour

```html
<bimy-editor project="6751c0ffee0123456789abcd" accent="#0f766e" style="height: 640px"></bimy-editor>
```

One colour, as `#rrggbb`. Buttons, switches, the focus ring and the selection in
the model take it. The editor works out the lighter and darker tones for the
light and the dark theme, and puts dark text on a button when white could not be
read on your colour. Anything that is not a hex colour is ignored as an option,
and refused by `setAccent()`.

### Save and Cancel buttons of your own

The editor saves by itself: an edit is on its way to BIMy's server as soon as it
is made. (For an editor that saves nothing before your Save button is pressed, see
[the next section](#a-draft-nothing-is-saved-before-save).) If your page has its own Save and
Cancel, connect them like this:

```js
const editor = await mount('#bimy', { project: id, canDiscard: true });

editor.on('change', ({ changed, state }) => {
  cancelButton.disabled = !changed;
  saveButton.textContent = state === 'saving' ? 'Saving…' : 'Save';
});

saveButton.onclick = async () => {
  await editor.save();   // everything is on the server now
  await fetchTheIfc(id); // your own code: download the IFC again
};
cancelButton.onclick = () => editor.discard();
```

- **`discard()` goes back to the moment the project was opened** in this editor,
  or to the last `save()`, whichever is later. `reload()` and `setLocale()` open
  it again, so they start a new moment.
- **It takes back one person's edits only.** If anybody else has changed the
  project since, it changes nothing and rejects with `changed_by_others`.
- **It takes back the model**: walls, levels, doors, windows, rooms, types and
  properties. Drawing sheets, notes and an imported IFC file stay as they are.
- **Nothing is lost.** The state it replaces is kept in the project's Version
  history in BIMy.
- **Until then everybody sees the edits.** An IFC you download before `save()` or
  `discard()` already has them.

### A draft: nothing is saved before Save

With `draft`, changes count only when your Save button says so:

```js
const editor = await mount('#bimy', { project: id, draft: true });

editor.on('change', ({ changed }) => {
  saveButton.disabled = cancelButton.disabled = !changed;
});
saveButton.onclick = () => editor.save();
cancelButton.onclick = () => editor.discard();
```

- **Until `save()`** the changes are in this page only. Colleagues, the API and an
  IFC you download have the project as it was last saved.
- **`discard()` drops them** and starts the editor again. `reload()`, `setLocale()`,
  `destroy()` and closing the page drop them too. The browser asks before the page
  is closed or reloaded, and the editor asks before another project is opened. Ask
  yourself before you call `destroy()`: `editor.state.change?.changed` says whether
  there is anything to lose.
- **It covers the model**: walls, levels, doors, windows, rooms, types, properties,
  notes and the place on the map.
- **Saved at once all the same**: a plan or an IFC file that is uploaded, the
  project's name and units, the generated sheet set, tasks and files, and a building
  the assistant designs.
- **When `save()` rejects with `not_saved`**, what did not arrive is still in the
  editor, and the next `save()` sends it.

### Errors

`error.code` is stable; `error.message` is written for a person.

| Code           | Meaning |
| -------------- | ------- |
| `blocked`      | The frame never started. Most often: no workspace has allowed this site yet (see below). |
| `timeout`      | The editor took too long to start, or to answer a call. |
| `no_container` | The element or selector matched nothing. |
| `not_ready`    | A method was called before `ready`, or after a failure. |
| `call_failed`  | The editor refused a call. The message says why. |
| `not_saved`    | `save()` or `discard()`: something has not reached the server. The message says why. |
| `changed_by_others` | `discard()`: somebody else has changed the project too. Nothing was taken back. |
| `cannot_discard` | `discard()`: the editor was started without `canDiscard`, or the state to go back to could not be kept or restored. |
| `no_project`, `busy` | `setView()`, `save()` or `discard()`: no project is open, or the last one is still running. |
| `destroyed`, `reloaded` | `destroy()` or `reload()` was called while something was pending. |
| `session`      | Your page gave no session, or BIMy refused it. The message says why. |
| `bundle`, `init`, `app` | The editor itself could not start in the frame. |

Unless `overlay` is `false`, the SDK shows a short message with a **Try again**
button when the editor cannot start, and **Reload the editor** when it stops
answering.

## Your client id

Every workspace has one. It begins with `bmc_` and stands in the address of the
script: `https://bimy.app/sdk.js?client=bmc_…`.

- **The script answers your sites only.** BIMy compares the `Origin` of the page
  that asks with the list of your sites, and allows a listed one by name
  (`Access-Control-Allow-Origin`). Any other gets a `403` that says why.
- **So does the frame.** It can stand only on a site of that workspace.
- **You have no CORS to set up.** The editor talks to BIMy from inside its frame;
  your page makes no request to our API.
- **It is not a secret.** The API token is: that stays on your server.
- When you bundle the SDK or serve it yourself, pass it: `mount('#bimy', { client: 'bmc_…' })`
  or `client="bmc_…"` on the element.

An address without a client id goes on working. Company sign-in needs one.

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

### Hide Export and Share

Beside each site in that list are six switches: **Export**, **Share**, **All
projects** (the house and the way to the other projects), **Account**,
**Notifications** and **Assistant**. With one off, the editor on that site leaves
out that button, its menu entries and its commands, from the next load of the page. The address of the script has to
carry your client id. Your server can still download the IFC through the API, and
`run()` does not start a hidden command. It is no lock: somebody who may open the
project in BIMy itself finds the buttons there.

A page opened from a file (`file://…`) is not a site and cannot show the
editor. Serve it: `node examples/serve.mjs` is enough.

## Signing in

You choose who signs people in for each site, under
[Settings → API tokens](https://bimy.app/settings/tokens), **Who signs in**:

| | |
| - | - |
| **Visitors, with BIMy** | The default. People start as guests and can use a BIMy account. |
| **Your site**           | Your server says who the person is. [Below](#your-own-users-with-no-bimy-login). |
| **Your company**        | Your identity provider does, over SAML 2.0. [Below](#company-sign-in-with-saml). |

With the last two, everybody works in one workspace, yours.

### With BIMy

A visitor starts as a guest and can scan a plan and draw without an account.
A project of your workspace opens for somebody who is signed in to BIMy and
belongs to that workspace.

**Sign in** in the editor opens BIMy in a new tab. The visitor signs in there,
on BIMy's own address. BIMy then names your site and asks whether the editor
there may be signed in, and on **Sign in there** it is, a moment later.
The session is kept apart for each site that shows the editor, so signing in on
your page signs nobody in elsewhere, and your page never holds it.

### Your own users, with no BIMy login

Your product knows who its users are. Your server can say so, and they never see
a BIMy sign-in.

1. In BIMy, under [Settings → API tokens](https://bimy.app/settings/tokens), add
   your site and set **Who signs in** to **Your site**. Make an API token there.
2. Give your server one route. It checks your own login and asks BIMy for a
   session, with your own id for the person:

   ```js
   app.post('/bimy-session', requireLogin, async (req, res) => {
     const answer = await fetch('https://bimy.app/api/embed/sessions', {
       method: 'POST',
       headers: { authorization: `Bearer ${process.env.BIMY_TOKEN}`, 'content-type': 'application/json' },
       body: JSON.stringify({ userId: req.user.id, name: req.user.name }),
     });
     res.status(answer.status).json(await answer.json());
   });
   ```

3. Tell the element where that route is:

   ```html
   <bimy-editor project="6751c0ffee0123456789abcd" session-url="/bimy-session" style="height: 640px"></bimy-editor>
   ```

From code it is `session: () => fetch('/bimy-session', { method: 'POST' }).then((r) => r.json())`.

What to know:

- **Each id is a new user.** The first time BIMy sees a `userId` it makes a user
  for it in your workspace. It is never matched to an existing BIMy account.
- **They can open every project of your workspace**, like any member. Use a
  workspace of its own for customers who must not see each other's work.
- **Plans they scan use the credits** of the account that made the API token.
- **Never put the API token in a page.** The token your route returns is safe
  there: it works once, for ten minutes, on a site you set up.
- To remove a person: `DELETE https://bimy.app/api/embed/users/<your id>`.
- A browser that blocks all cookies in frames cannot keep the session. The
  editor then fails with the code `session`.

[`examples/your-users`](examples/your-users) is the whole thing in one small file.

### Company sign-in with SAML

The editor shows one button, and it opens your identity provider in a new tab.
When the person is done there, the tab closes and the editor opens the project.
Nothing in your page changes: it needs the script address with your client id.

Setting it up, what has to be in the answer, and how requests and answers are
signed: <https://bimy.app/docs/saml>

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
<script type="module" src="https://bimy.app/sdk.js?client=YOUR_CLIENT_ID"></script>
```

To bundle it with your own code:

```sh
npm install github:Bimy-ai/bimy-sdk#v1.8.0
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
