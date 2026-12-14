// Compiled, never run: the types say what bimy.js does. (CI: tsc --noEmit)
import Bimy, { mount, createEditor, defineElement, BimyError, type BimyEditor, type BimyScan } from '../bimy.js';

async function page(): Promise<void> {
  const editor: BimyEditor = await mount('#bimy', { project: 'abc', theme: 'dark', uiScale: 1.1, accent: '#0f766e', view: 'plan', client: 'bmc_x', lazy: true, canDiscard: true, draft: true, session: async () => ({ token: 'a.b.c' }) });
  const stop: () => void = editor.on('scan', (scan: BimyScan | null) => {
    if (scan && scan.status === 'ready') void editor.openProject(scan.projectId);
  });
  editor.on('route', (route) => route.params.id);
  editor.on('user', (user) => user?.anonymous);
  editor.on('error', (error) => error.code === 'blocked');
  editor.on('interact', () => stop());
  const commands = await editor.commands();
  const first = commands.find((c) => c.enabled);
  if (first) (await editor.run(first.id)).text.trim();
  await editor.setTheme('system');
  await editor.setTheme('nord');
  await editor.setUiScale(1);
  await editor.setAccent('#f97316');
  await editor.setView('2d');
  await editor.setLocale('de');
  editor.on('change', (change) => change.changed && change.state === 'saved');
  await editor.save();
  if ((await editor.discard()).discarded) editor.state.change?.projectId.trim();
  const same: BimyEditor = await editor.reload();
  same.destroy();

  const now = createEditor(document.body, { overlay: false, support: 'host' });
  now.ready.catch((e: unknown) => e instanceof BimyError && e.code);
  now.state.scan?.percent.toFixed(0);

  defineElement();
  const el = document.querySelector('bimy-editor');
  el?.addEventListener('bimy-scan', (e) => e.detail?.percent);
  el?.addEventListener('bimy-ready', (e) => e.detail.status);
  void el?.ready.then((ed) => ed.navigate('/new'));
  Bimy.version.length + (window.Bimy?.version.length ?? 0);
}
void page;
