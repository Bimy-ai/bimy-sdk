# Changelog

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
