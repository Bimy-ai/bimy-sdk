#!/usr/bin/env node
// BIMy: floor plan in, IFC out. Node 18 or later, no dependencies.
//
//   BIMY_TOKEN=bky_... node plan-to-ifc.mjs plan.pdf [out.ifc] [--name "Musterstrasse 12"]
//
//   --ask-scale   do not let the scan pick the scale by itself: stop when it
//                 has found the walls, print the wall it proposes, and take the
//                 real length of that wall from --length-mm (for a caller who
//                 has a person, a tape or a laser on site).
//   --length-mm   what the proposed wall really measures, in millimetres.
//
// The token is made in BIMy under Settings > API tokens.
// Guide: https://bimy.app/docs/api      Reference: https://bimy.app/api/docs
import { readFile, writeFile } from 'node:fs/promises';
import { basename, extname } from 'node:path';

const API = (process.env.BIMY_API || 'https://bimy.app/api').replace(/\/+$/, '');
const TOKEN = process.env.BIMY_TOKEN;
const TYPES = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.pdf': 'application/pdf' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * One call. A refusal is JSON with an `error` sentence and often a `code`
 * (`insufficient_credits`, `floor_plan_not_detected`, ...): it is thrown with both.
 */
async function call(method, path, { body, json } = {}) {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { Authorization: `Bearer ${TOKEN}`, ...(json ? { 'Content-Type': 'application/json' } : {}) },
    body: json ? JSON.stringify(json) : body,
  });
  if (res.ok) return res;
  const problem = await res.json().catch(() => ({}));
  const err = new Error(`${method} ${path} answered ${res.status}: ${problem.message || problem.error || res.statusText}`);
  err.status = res.status;
  err.code = problem.code;
  throw err;
}

async function planToIfc({ planPath, outPath, name, askScale, lengthMm }) {
  const type = TYPES[extname(planPath).toLowerCase()];
  if (!type) throw new Error('a plan is a png, jpg, webp or pdf');

  // 1. Send the plan. The project exists as soon as this answers; the scan
  //    runs behind it. One upload costs one credit, whatever the file holds.
  const form = new FormData();
  form.append('file', new Blob([await readFile(planPath)], { type }), basename(planPath));
  if (name) form.append('name', name);
  if (!askScale) form.append('autoScale', '1'); // build straight through with the scale read off the plan
  const { project } = await (await call('POST', '/projects/from-plan', { body: form })).json();
  const id = project._id;
  console.error(`project ${id} created, scanning...`);

  // 2. Ask until the scan is done. There is no callback: you poll.
  let scan;
  for (;;) {
    scan = (await (await call('GET', `/projects/${id}/plan-scan`)).json()).project;

    // A PDF with a plan on several pages: `scanStatus` is the first page, the
    // others are in `scanAppends` and become further levels of the same building.
    const pages = scan.scanAppends || [];
    const pagesLeft = pages.filter((a) => a.status === 'pending' || a.status === 'analyzing').length;
    const pageAsking = pages.find((a) => a.status === 'calibrating');

    if (scan.scanStatus === 'error' || scan.scanStatus === 'canceled') {
      throw new Error(scan.scanError || 'the scan was canceled');
    }
    if (scan.scanStatus === 'calibrating') {
      // The walls are found and the scan wants one real dimension. It proposes
      // a wall (two points in the plan's pixels) and its own reading of it.
      const ref = scan.scanProgress?.reference;
      console.error(`the scan proposes wall ${ref?.wallId}: ${ref?.lengthPx} px, read as ${ref?.suggestedLengthMm ?? '?'} mm`);
      const answer = lengthMm > 0 && ref
        ? { line: { a: ref.a, b: ref.b }, lengthMm, wallId: ref.wallId }
        : { useDetected: true }; // nobody measured: accept what was read off the plan
      await call('POST', `/projects/${id}/plan-scan/scale`, { json: answer });
      console.error(answer.useDetected ? 'no measurement given: using the detected scale' : `scale set from a measured ${lengthMm} mm`);
      continue;
    }
    if (scan.scanStatus === 'ready' && pageAsking) {
      // Rare (a page normally reuses the building's scale): let it use what it read.
      await call('POST', `/projects/${id}/plan-scan/scale`, { json: { useDetected: true, appendId: pageAsking.id } });
      continue;
    }
    if (scan.scanStatus === 'ready' && !pagesLeft) break;

    const p = scan.scanProgress || {};
    console.error(`  ${scan.scanStatus === 'ready' ? `${pagesLeft} more page(s)` : `${p.phase || 'queued'} ${p.percent ?? 0}%`}`);
    await sleep(3000);
  }

  // What the scan says about its own result. scaleSource `fallback` means the
  // scale was a guess: show the model to a person before calculating from it.
  const done = scan.scanProgress || {};
  console.error(`scale: ${done.scaleSource || '?'}   found: ${JSON.stringify(done.counts || {})}`);
  for (const w of done.warnings || []) console.error(`warning: ${w}`);
  for (const a of scan.scanAppends || []) {
    if (a.status !== 'ready') console.error(`warning: page ${a.page ?? '?'} is not in the model (${a.status}): ${a.error || ''}`);
  }

  // 3. Download the model: an IFC4 file.
  const ifc = await call('GET', `/export/ifc-building/${id}`);
  await writeFile(outPath, Buffer.from(await ifc.arrayBuffer()));
  console.error(`saved ${outPath} (${ifc.headers.get('x-ifc-source') || 'ifc'})`);

  // Where a person can open, check and correct the same model.
  return `${API.replace(/\/api$/, '')}/projects/${id}`;
}

// ── command line ────────────────────────────────────────────────────────────
const args = process.argv.slice(2);
const flag = (key, takesValue) => {
  const i = args.indexOf(`--${key}`);
  if (i < 0) return undefined;
  return takesValue ? args.splice(i, 2)[1] : (args.splice(i, 1), true);
};
const name = flag('name', true);
const lengthMm = Number(flag('length-mm', true)) || 0;
const askScale = !!flag('ask-scale', false);
const [planPath, outArg] = args;

if (!TOKEN || !planPath) {
  console.error('usage: BIMY_TOKEN=bky_... node plan-to-ifc.mjs plan.(png|jpg|webp|pdf) [out.ifc] [--name "..."] [--ask-scale --length-mm 10240]');
  process.exit(2);
}

try {
  const outPath = outArg || `${planPath.replace(/\.[^.]+$/, '')}.ifc`;
  console.log(await planToIfc({ planPath, outPath, name, askScale, lengthMm }));
} catch (err) {
  console.error(`failed: ${err.message}${err.code ? ` [${err.code}]` : ''}`);
  process.exit(1);
}
