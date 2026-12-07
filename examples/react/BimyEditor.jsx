// The BIMy editor as a React component. Copy it into your app.
//
//   <BimyEditor project={projectId} theme="dark" onScan={(scan) => …} style={{ height: 640 }} />
//
// Install the SDK from GitHub (npm install github:Bimy-ai/bimy-sdk), or change
// the import to 'https://bimy.app/sdk.js' if your bundler leaves URLs alone.
import { useEffect, useRef } from 'react';
import { createEditor } from 'bimy-sdk';

export function BimyEditor({ project, theme, onReady, onRoute, onScan, onError, style, className }) {
  const box = useRef(null);
  const editor = useRef(null);
  // The newest handlers, without making a new editor each time one changes.
  const handlers = useRef({});
  handlers.current = { onReady, onRoute, onScan, onError };

  // One editor for the life of the component. Unmounting destroys it, and the
  // browser takes back everything the frame held: that is the point of a frame.
  useEffect(() => {
    const made = createEditor(box.current, { project, theme });
    editor.current = made;
    const stops = [
      made.on('ready', (e) => handlers.current.onReady?.(e)),
      made.on('route', (route) => handlers.current.onRoute?.(route)),
      made.on('scan', (scan) => handlers.current.onScan?.(scan)),
      made.on('error', (error) => handlers.current.onError?.(error)),
    ];
    return () => {
      for (const stop of stops) stop();
      made.destroy();
      editor.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // A new `project` opens in the editor that is already there.
  useEffect(() => {
    const current = editor.current;
    if (!current || !project) return;
    current.ready
      .then(() => {
        if (editor.current !== current || current.state.route?.params?.id === project) return undefined;
        return current.openProject(project);
      })
      .catch(() => {});
  }, [project]);

  useEffect(() => {
    const current = editor.current;
    if (!current || !theme) return;
    current.ready.then(() => editor.current === current && current.setTheme(theme)).catch(() => {});
  }, [theme]);

  // The editor fills this box, so the box needs a height.
  return <div ref={box} className={className} style={{ height: 640, ...style }} />;
}
