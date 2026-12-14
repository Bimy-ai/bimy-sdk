# The protocol

`bimy.js` puts an `<iframe>` on your page and talks to it with `postMessage`.
This is everything that is said. It is short on purpose, so that it can be read
and audited.

## The frame

```
https://bimy.app/embed/frame.html?sdk=<version of bimy.js>[&locale=<tag>][&client=<client id>]&host=<site>#c=<channel>
```

- `channel` is a random id made for this one frame. Every message carries it.
- `locale`, when the host chose a language, is on the address rather than in
  `init`: the editor reads it before its first module runs, so nothing is drawn
  in another language first. A change of language is a new frame.
- `client` is the public id of the workspace the page belongs to. With it, only the
  sites of that workspace are allowed, and the frame knows how people sign in there.
- `host` is the origin of the page the frame is on, repeated for each page that
  page is itself framed in (where the browser tells: `location.ancestorOrigins`).
  BIMy looks these sites up and names the allowed ones in the header below.
  It is a question, not a claim that is trusted: the browser compares the header
  with the real pages.
- Nothing about the project or the visitor is in the address. It goes in the
  first message.
- The frame is served with a `Content-Security-Policy: frame-ancestors …` header
  that lists the sites allowed to show it. The browser enforces it: on a site
  that is not listed, the document never runs.

## The envelope

Every message, in both directions:

```js
{ tag: 'bimy:sdk', v: 1, c: '<channel>', type: '…', … }
```

## Who is listened to

**The page** (`bimy.js`) accepts a message only if it comes from the window of
the frame it made, from the origin it pointed that frame at, with the tag and
the channel above. It posts only to that origin, never to `*`.

**The frame** accepts messages only from `window.parent`. The first one has to
be `init`; the origin it arrives from becomes the only origin the frame listens
to and answers. A page with an opaque origin (a sandboxed frame, a `file://`
page) is not answered.

## The conversation

| Direction    | `type`   | Fields                  | Meaning |
| ------------ | -------- | ----------------------- | ------- |
| frame → page | `hello`  |                         | The frame document is running. Posted to `*`, because the frame does not know its host yet. It carries nothing but the channel. |
| page → frame | `init`   | `sdk`, `props`          | What to open. |
| frame → page | `ready`  | `app`                   | The editor is up. `app` is the version of BIMy in the frame. |
| frame → page | `fail`   | `code`, `message`       | The editor could not start: `bundle`, `init`, `session` or `app`. |
| frame → page | `event`  | `name`, `payload`       | Something happened in the editor. |
| page → frame | `call`   | `id`, `method`, `args`  | Ask the editor to do something. |
| frame → page | `result` | `id`, `ok`, `value` or `error`, `code` | The answer to the call with that `id`. `code` is there when the reason has a stable name. |
| page → frame | `ping`   |                         | "Are you there?", every two seconds while the page is visible. |
| frame → page | `pong`   |                         | Yes. Answered from the message handler, so a browser slowing the frame's timers down is not read as a crash. |

### `init.props`

The frame acts on these keys and ignores every other one. Each is checked for
its shape before it is used.

| Key         | Shape |
| ----------- | ----- |
| `projectId` | letters, digits, `_` and `-`, up to 64 |
| `route`     | `auto`, or a path that starts with one `/`, up to 300 characters |
| `theme`     | `light`, `dark`, `system` or the id of a colour scheme BIMy comes with |
| `uiScale`   | a number from 0.8 to 1.6 |
| `accent`    | a colour, `#rgb` or `#rrggbb` |
| `view`      | `3d`, `2d` or `plan` |
| `support`   | `host` |
| `sample`    | lower-case letters, digits and `-`, up to 64 |
| `session`   | the one-time token of a site that signs its own users in, up to 4000 characters. The frame spends it before the editor starts; a refusal is `fail` with the code `session`. |
| `canDiscard` | `true`. The frame then keeps the state each project is opened in. |
| `draft`    | `true`. The frame sends no change to the model before `save()`. `state` of `change` is then `unsaved` while it holds any. |
| `scratch`   | `false`, and only beside `sample` |

### `event.name`

| Name       | Payload |
| ---------- | ------- |
| `route`    | `{ name, path, params }` |
| `user`     | `{ id, anonymous }` or `null`. Never an email address or a name. |
| `theme`    | `'light'` or `'dark'` |
| `scan`     | `{ projectId, status, phase, percent, fileName, error }` or `null` |
| `change`   | `{ projectId, state, changed }` |
| `sample`   | `{ id, ok, projectId }` or `{ id, ok: false, error }` |
| `support`  | `{ topic, say, note }`, only when `init.props.support` is `host` |
| `interact` | `null`. Sent once, on the first pointer, key or wheel in the frame. |
| `signin`   | `null`. The session a site gave has run out; the page answers with the `signIn` call. Not passed on to listeners. |
| `escape`   | `null`. Escape reached the frame's window and nothing in the editor had used it. |

### `call.method`

`navigate(path)`, `setTheme(theme)`, `setUiScale(number)`,
`setAccent(colour)`, `setView(view)`, `commands()`,
`run(commandId)`, `signIn(token)`, `save()` and `discard()`. Any other name is answered with `ok: false`.

`openProject`, `reload` and `destroy` in `bimy.js` are not messages:
`openProject` is `navigate`, and the other two remove the frame.

## What the page cannot do

It cannot read the model, the visitor's session, their email address or
anything else in the frame. The frame is another origin: the browser keeps the
two apart, and these messages are the only door.

## Versions

`v` is the protocol version, `1`. Additions are made so that an older `bimy.js`
keeps working: the page ignores a `type` it does not know, and the frame ignores
a key it does not know.
