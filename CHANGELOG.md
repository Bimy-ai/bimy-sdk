# Changelog

## 1.8.0 (2026-12-14)

- `draft: true` (the attribute `draft`): the editor sends no change to the model
  before `save()`, and `discard()` drops what was not saved. `state` in the `change`
  event is `unsaved` in between.
- A site can leave out four more parts of the editor, in BIMy under Settings, API
  tokens: the way to all projects, the account, the notifications and the assistant.

## 1.7.0 (2026-12-14)

- What this file shows by itself (starting, signed out, not responding, could not
  start) is in the editor's language: `locale`, or the visitor's browser. English,
  German, French, Spanish and Swedish. `error.message` stays English.
- Export and Share can be switched off for a site, in BIMy under Settings, API
  tokens. The page needs its client id. Downloading the IFC through the API goes on
  working; `run()` refuses a command that is hidden.

## 1.6.0 (2026-12-14)

- Your client id: `https://bimy.app/sdk.js?client=bmc_…`, or `client` in the
  options and on the element. The script and the frame then answer the sites of
  your workspace only. An address without one goes on working.
- Company sign-in with SAML 2.0, set up in BIMy. The page needs the client id and
  nothing else: <https://bimy.app/docs/saml>

## 1.5.0 (2026-12-14)

- Your accent colour: `accent` on the element or in the options, and
  `setAccent()`. One colour; the editor works out the rest for the light and the
  dark theme.
- The view: `view` says how a project opens (`3d`, `2d` or `plan`), and
  `setView()` switches. It waits while the project is loading.
- `theme` and `setTheme()` take any of BIMy's thirteen colour schemes, such as
  `solarized-light` or `nord`, not only light and dark. `theme: 'system'` now
  follows the device even when the visitor had chosen something else before.
- Running a `view.…` command no longer counts as an edit, so `changed` stays as
  it was.

## 1.4.0 (2026-12-14)

- `save()` waits until every change is on BIMy's server, for a Save button of
  your own.
- `discard()` puts the model back as it was when the project was opened, or at
  the last `save()`. Start the editor with `canDiscard: true` (the attribute
  `can-discard`). It takes nothing back when somebody else has changed the
  project too.
- New event `change`: whether everything is saved, and whether there is anything
  to discard.
- New error codes `not_saved`, `changed_by_others`, `cannot_discard`,
  `no_project` and `busy`.

## 1.3.0 (2026-12-14)

- Sign your own users in, with no BIMy login: `session-url` on the element, or
  `session` from code. Your server asks BIMy for a one-time token with its API
  token and your id for the person (`POST /api/embed/sessions`). An admin sets
  **Who signs in** to your site under Settings, API tokens.
- When such a session runs out, the editor is given a new one and goes on where
  it was.
- New error code `session`.
- `examples/your-users`: a page and a server that do this, in one small file.

## 1.2.0 (2026-12-14)

- You allow your own sites now: an admin of a BIMy workspace adds them under
  Settings, API tokens. They work from the next load of the page; nobody has to
  be written to. The frame's address carries `host`, the page it is on, so that
  BIMy can look it up.
- A visitor who signs in from your page is asked by BIMy, by your site's name,
  before the editor there is signed in.
- "Use my location" works in the frame (`allow="geolocation"`). The browser
  still asks the visitor.
- The `blocked` error says where a site is added.

## 1.1.0 (2026-12-11)

- `locale` option and attribute: the editor in German, French, Spanish or
  Swedish (`'de'`, `'fr'`, `'es'`, `'sv'`), or English. Without it the editor
  follows the visitor's browser.
- `setLocale(id)` starts the editor again in another language, where it was.

## 1.0.0 (2026-12-07)

The first release.

- `mount()`, `createEditor()` and the `<bimy-editor>` element put the BIMy
  editor on a page, in a frame served by BIMy.
- Events: `ready`, `error`, `route`, `user`, `theme`, `scan`, `sample`,
  `support`, `interact`, `escape`, `unresponsive`, `responsive`.
- Methods: `navigate`, `openProject`, `setTheme`, `setUiScale`, `commands`,
  `run`, `reload`, `destroy`.
- Protocol version 1 ([docs/protocol.md](docs/protocol.md)).
