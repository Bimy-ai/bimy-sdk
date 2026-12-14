# Examples

```sh
node examples/serve.mjs
```

and open:

- `http://localhost:8080/examples/index.html`: the `<bimy-editor>` element. Two lines.
- `http://localhost:8080/examples/from-code.html`: `mount()`, the events as they
  arrive, and the methods on buttons. Add `?project=<id>` to open a project.

They run against `https://bimy.app`. A page on `localhost` may show the editor
without being on any list, so they work as they are.

- [`react/BimyEditor.jsx`](react/BimyEditor.jsx): the editor as a React component.
- [`your-users/server.mjs`](your-users/server.mjs): your own users in the
  editor, with no BIMy login. A page and the one route your server needs.

  ```sh
  BIMY_TOKEN=bky_... node examples/your-users/server.mjs
  ```

- [`plan-to-ifc/`](plan-to-ifc): the server side. A floor plan goes to the BIMy
  API and comes back as an IFC file, as a shell script and as a Node script
  with no dependencies. Both print the address of the project they made; its
  last part is the id to open in the editor.

  ```sh
  BIMY_TOKEN=bky_... ./examples/plan-to-ifc/plan-to-ifc.sh ground-floor.pdf
  BIMY_TOKEN=bky_... node examples/plan-to-ifc/plan-to-ifc.mjs ground-floor.pdf --name "Musterstrasse 12"
  ```

  A token is made in BIMy under **Settings**, **API tokens**. One upload costs
  one credit. The API guide is at <https://bimy.app/docs/api>.
