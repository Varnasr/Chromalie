// Browser test, run by CI before every deploy. It serves dist/ locally, then at
// a phone width and a desktop width: opens the library, opens a page, fills a
// shape, opens every fold-out strip, picks a brush, opens the journal and turns
// a page. On the way it runs axe over the home page, the studio (strip closed
// and open), the tour and the journal, and fails on any serious or critical
// finding, any script error and any page wider than the screen.
//
//   npm i --no-save playwright-core@1.56.1 axe-core@4.10.3
//   node node_modules/playwright-core/cli.js install chromium
//   node tests/ui.test.mjs
//
// In the agent sandbox: CHROME=/opt/pw-browsers/chromium, and PLAYWRIGHT_CORE /
// AXE pointing at installed copies.
import http from 'node:http';
import { mkdir } from 'node:fs/promises';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(process.env.DIST || path.join(path.dirname(fileURLToPath(import.meta.url)), '../dist'));
const require = createRequire(import.meta.url);
const { chromium, devices } = await import(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const axeSource = await readFile(process.env.AXE || require.resolve('axe-core/axe.min.js'), 'utf8');

const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg' };
const server = http.createServer(async (req, res) => {
  let file = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (file.endsWith('/')) file += 'index.html';
  const full = path.join(root, file);
  if (!full.startsWith(root)) { res.writeHead(403).end(); return; }
  try {
    const body = await readFile(full);
    res.writeHead(200, { 'Content-Type': types[path.extname(full)] || 'application/octet-stream' }).end(body);
  } catch { res.writeHead(404).end(); }
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}/`;

const failures = [];
const captureDir = path.resolve(process.env.CAPTURE_DIR || path.join(path.dirname(fileURLToPath(import.meta.url)), '../test-artifacts'));
await mkdir(captureDir,{recursive:true});
const capture=async(page,name)=>{await page.screenshot({path:path.join(captureDir,name+'.png'),fullPage:false,animations:'disabled'});};
const fail = (where, what) => { failures.push(`${where}: ${what}`); console.log(`  FAIL ${what}`); };
const ok = what => console.log(`  ok   ${what}`);

async function audit(page, where) {
  await page.addScriptTag({ content: axeSource });
  const result = await page.evaluate(() => axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] } }));
  const bad = result.violations.filter(v => v.impact === 'serious' || v.impact === 'critical');
  if (bad.length) for (const v of bad) fail(where, `axe ${v.id} (${v.impact}): ${v.nodes.slice(0, 3).map(n => n.target.join(' ')).join(' | ')}`);
  else ok(`axe: no serious or critical findings (${where})`);
}
async function noOverflow(page, where) {
  const extra = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  if (extra > 1) fail(where, `page is ${extra}px wider than the screen`); else ok(`no sideways scroll (${where})`);
}
async function checkVisibleControlsFit(page, where) {
  const bad = await page.evaluate(() => {
    const viewport = document.documentElement.clientWidth;
    const selectors = ['.journal-bar button','.journal-bar input:not([hidden])','.m-quick .m-chip-btn','.m-rail-toggle','.m-tools button','.journal-caption button'];
    return [...document.querySelectorAll(selectors.join(','))].filter(el => {
      if (!el.getClientRects().length || getComputedStyle(el).visibility === 'hidden') return false;
      const r=el.getBoundingClientRect();
      return r.width > 0 && (r.left < -2 || r.right > viewport + 2);
    }).map(el => (el.className || el.tagName) + ': ' + Math.round(el.getBoundingClientRect().left) + '..' + Math.round(el.getBoundingClientRect().right)).slice(0,8);
  });
  if (bad.length) fail(where,'controls outside viewport: '+bad.join('; '));
  else ok('all visible controls fit screen ('+where+')');
}
const loaded = page => page.waitForFunction(() => document.getElementById('loading').hidden, null, { timeout: 30000 });

const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
for (const [w, h] of [[390, 844], [1280, 900]]) {
  const tag = `${w}x${h}`;
  console.log(`\n${tag}`);
  const ctx = await browser.newContext(w < 700 ? { ...devices['Pixel 7'], viewport: { width: w, height: h } } : { viewport: { width: w, height: h } });
  await ctx.addInitScript(() => { try { localStorage.setItem('chromalie-storage-notice', 'seen'); } catch (e) {} });
  const page = await ctx.newPage();
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('requestfailed', r => errors.push(`request failed: ${r.url()}`));

  await page.goto(base, { waitUntil: 'networkidle' });
  await noOverflow(page, `${tag} home`);
  // The web app manifest the page links must load as JSON and every icon it names must exist.
  const manifestOk = await page.evaluate(async () => {
    const href = document.querySelector('link[rel="manifest"]')?.href;
    if (!href) return 'no manifest link';
    const r = await fetch(href); if (!r.ok) return `manifest answered ${r.status}`;
    let m; try { m = await r.json(); } catch (e) { return 'manifest is not JSON'; }
    for (const icon of m.icons || []) { const i = await fetch(new URL(icon.src, href)); if (!i.ok) return `icon ${icon.src} answered ${i.status}`; }
    return (m.icons || []).length ? 'ok' : 'manifest names no icons';
  });
  if (manifestOk !== 'ok') fail(tag, `web app manifest: ${manifestOk}`); else ok('the web app manifest and its icons load');
  await checkVisibleControlsFit(page, `${tag} home`);
  await audit(page, `${tag} home`);
  await capture(page,`${tag}-home`);

  // Open a page. The first visit shows one hint over the page and no tour; the tour is behind
  // "Show me around". Audit both, then close the tour.
  await page.click('#hero-start');
  // The second page is a tall owl; a tall page is the one that can overflow the journal leaf.
  await page.locator('.page-card').nth(1).click();
  await loaded(page);
  const hint = await page.locator('.guide-hint').waitFor({ state: 'visible', timeout: 5000 }).then(() => true, () => false);
  if (!hint) fail(tag, 'the first-visit hint did not appear');
  else if (await page.locator('.guide-card').isVisible()) fail(tag, 'the tour opened by itself on the first visit');
  else {
    ok('the first visit shows one hint and no tour');
    await audit(page, `${tag} first hint`);
    await page.click('.guide-hint-tour');
  }
  const tour = await page.locator('.guide-card').first().waitFor({ state: 'visible', timeout: 5000 }).then(() => true, () => false);
  if (!tour) fail(tag, 'the tour did not open from the hint');
  else {
    await audit(page, `${tag} tour`);
    // On a phone the tools start tucked away, so the tour must say how to open them.
    if (w < 700) {
      let found = false;
      for (let i = 0; i < 6 && !found; i++) {
        found = /Open the tools/.test(await page.locator('.guide-card').innerText());
        if (!found) {
          const next = page.locator('.guide-card button', { hasText: 'Next' });
          if (!await next.count()) break;
          await next.click();
        }
        await page.waitForTimeout(300);
      }
      if (!found) fail(tag, 'the phone tour never tells the reader how to open the tools'); else ok('the phone tour explains how to open the tools');
    }
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
  }
  await page.evaluate(() => { try { localStorage.setItem('chromalie-tour', 'done'); } catch (e) {} });
  await noOverflow(page, `${tag} studio`);
  await checkVisibleControlsFit(page, `${tag} studio`);
  await audit(page, `${tag} studio`);
  await capture(page,`${tag}-studio`);

  // Layers must be available in both layouts and must survive a local save/reopen.
  // [data-pop="more"] matches the chip and the hidden strip. On a phone the chip
  // sits in the collapsed tool rail, so open that rail and click the visible chip.
  const layerRailToggle = page.locator('.m-rail-toggle');
  const openedRail = w < 700 && await layerRailToggle.isVisible();
  if (openedRail) await layerRailToggle.click();
  await page.locator('.m-chip-btn[data-pop="more"]:visible').click();
  const addLayer=page.locator('#add-layer');
  if(!await addLayer.isVisible())fail(tag,'Add layer is not accessible in the current layout');
  else{
    await addLayer.click();
    const layers=page.locator('#layer-list [data-layer]');
    if(await layers.count()!==2)fail(tag,'Adding a layer did not create a second layer');
    else ok('Two painting layers can be selected');
    if(await layers.nth(1).getAttribute('aria-pressed')!=='true')fail(tag,'New layer was not selected');
    await layers.nth(0).click();
    if(await layers.nth(0).getAttribute('aria-pressed')!=='true')fail(tag,'Switching to the first layer failed');
    await layers.nth(1).click();
    const visibility=page.locator('#layer-list .layer-visibility').nth(0);
    await visibility.click();
    if(await visibility.getAttribute('aria-pressed')!=='false')fail(tag,'Layer visibility did not switch off');
    const opacityControl=page.locator('#layer-list input[type="range"]').nth(0);
    await opacityControl.evaluate(el=>{el.value='45';el.dispatchEvent(new Event('input',{bubbles:true}));});
    // A layered project must export its individual layers and remain importable.
    const [download]=await Promise.all([page.waitForEvent('download'),page.click('#save-project')]);
    const project=JSON.parse(await (await import('node:fs/promises')).readFile(await download.path(),'utf8'));
    if(project.version!==2||project.layers?.length!==2||project.layers[0]?.visible!==false||project.layers[0]?.opacity!==0.45||!project.layers.every(l=>l.paint.startsWith('data:image/png;base64,')))fail(tag,'Layered project export is incomplete');
    else ok('Layered project exports both independent paint surfaces');
    // Wait for the import itself to finish. The layer state it restores (first
    // layer hidden, opacity 45) is the state the test set before exporting, so
    // waiting on that alone passed before the import had run; the import's
    // openPage then redrew the list under the rename below and the rename was
    // lost. The import's own toast is the signal that it has finished.
    await page.evaluate(()=>{document.getElementById('toast').textContent='';});
    await page.locator('#project-file').setInputFiles({name:'layer-test.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(project))});
    await page.waitForFunction(()=>document.getElementById('toast')?.textContent==='Editable project restored.' && document.querySelector('#layer-list .layer-visibility')?.getAttribute('aria-pressed')==='false' && document.querySelector('#layer-list input[type="range"]')?.value==='45',null,{timeout:15000});
    // The toast has done its job as the signal. Left alone it fades out 3.5s
    // later, and an axe audit that lands in its 0.2s fade measures half-
    // transparent text and reports a contrast failure that no reader sees
    // (CI, 2026-10-19). Dismiss it, as a reader's next action would.
    await page.evaluate(()=>{const t=document.getElementById('toast');t.classList.remove('show');t.textContent='';});
    await page.waitForTimeout(250);
    if(await page.locator('#layer-list [data-layer]').count()!==2)fail(tag,'Layered project import lost layers');
    else ok('Layered project imports two editable layers');
    if(await page.locator('#layer-list .layer-visibility').first().getAttribute('aria-pressed')!=='false')fail(tag,'Project import lost hidden layer state');
    if(await page.locator('#layer-list input[type="range"]').first().inputValue()!=='45')fail(tag,'Project import lost layer opacity');
    page.once('dialog',dialog=>dialog.accept('Highlights'));
    await page.locator('#layer-list button[aria-label^="Rename "]').nth(1).click();
    if(await page.locator('#layer-list [data-layer]').nth(1).textContent()!=='Highlights')fail(tag,'Layer rename failed');
    await page.locator('#layer-list button[aria-label="Move Highlights down"]').click();
    if(await page.locator('#layer-list [data-layer]').first().textContent()!=='Highlights')fail(tag,'Layer reorder failed');
    // The list is rebuilt on every change; focus must stay in it so a keyboard reader keeps their place.
    if(!await page.evaluate(()=>!!document.activeElement?.closest('#layer-list')))fail(tag,'Keyboard focus was lost when the layer list changed');
    else ok('focus stays in the layer list after a change');
    page.once('dialog',dialog=>dialog.accept());
    await page.locator('#layer-list button[aria-label^="Delete "]').first().click();
    if(await page.locator('#layer-list [data-layer]').count()!==1)fail(tag,'Layer deletion failed');
    else ok('Rename, reorder and delete layer controls work');
  }
  await page.keyboard.press('Escape');
  if (openedRail && !await page.locator('.m-quick').evaluate(el => el.classList.contains('m-rail-collapsed')))
    await layerRailToggle.click();
  // The colour panel starts collapsed; open it for the palette checks.
  // Its chip (data-pop="shade", labelled Colours) sits in the same tool rail as
  // the layers chip, which the step above has just collapsed again, so reopen it.
  // The strip is built at every width, so open it wherever the harmonies are
  // not already on screen.
  let reopenedRail=false,openedColours=false;
  if(!await page.locator('#harmony-swatches').isVisible()){
    if(await layerRailToggle.isVisible() && await page.locator('.m-quick').evaluate(el=>el.classList.contains('m-rail-collapsed'))){
      await layerRailToggle.click();reopenedRail=true;
    }
    await page.locator('.m-chip-btn[data-pop="shade"]:visible').click();openedColours=true;
  }
  // The recent, suggested and removable colours were once hidden in the old tool panel,
  // so check they sit inside the strip a visitor can actually open, and audit it.
  for(const [what,sel] of [['Recent colours','.m-pop:not([hidden]) .recent-colours'],['Colour harmonies','.m-pop:not([hidden]) .colour-harmonies']])
    if(!await page.locator(sel).count())fail(tag,`${what} are not in the open Colours strip`);
    else ok(`${what} are in the Colours strip`);
  await page.waitForTimeout(500); // let the strip finish unfolding; axe reads colours mid-fade
  await audit(page, `${tag} colours strip open`);
  // Colour harmony suggestions are derived from the selected colour.
  const harmonies=page.locator('#harmony-swatches button');
  if(await harmonies.count()!==5)fail(tag,'Expected five harmony colour suggestions');
  else{
    await harmonies.nth(2).click();
    if(!/^#[0-9a-f]{6}$/i.test(await page.locator('#custom-colour').inputValue()))fail(tag,'Harmony colour was not selected');
    else ok('Colour harmonies select a valid custom colour');
  }
  // Close the strip, and leave the rail collapsed again, as the steps below expect.
  if(openedColours)await page.keyboard.press('Escape');
  if(reopenedRail)await layerRailToggle.click();
  // Brush samples must be actual, varied drawings rather than identical CSS pills.
  const samples = await page.evaluate(() => [...document.querySelectorAll('.brush-button canvas.brush-sample-canvas')].map(c => ({
    tool: c.closest('[data-tool]')?.dataset.tool,
    pixels: c.getContext('2d').getImageData(0, 0, c.width, c.height).data,
  })).map(({tool,pixels}) => {
    let hash=2166136261;
    for(let i=0;i<pixels.length;i+=4){hash=Math.imul(hash^pixels[i+3],16777619)>>>0;hash=Math.imul(hash^pixels[i],16777619)>>>0;}
    return {tool,hash};
  }));
  if(samples.length!==16 || new Set(samples.map(x=>x.hash)).size!==16) fail(tag, 'brush picker does not show 16 visually distinct canvas samples');
  else ok('all 16 brush samples have distinct rendered pixels');

  // Fill a shape: Undo should come alive.
  await page.waitForFunction(() => !document.querySelector('.canvas-loading:not([hidden])'), null, { timeout: 30000 });
  await page.waitForTimeout(1500);
  await page.click('[data-m="fill"]');
  await page.locator('.m-swatch').nth(2).click();
  const box = await page.locator('#canvas').boundingBox();
  for (const [fx, fy] of [[0.5, 0.42], [0.45, 0.5], [0.55, 0.35]]) { await page.mouse.click(box.x + box.width * fx, box.y + box.height * fy); await page.waitForTimeout(250); }
  if (await page.locator('#undo').isDisabled()) fail(tag, 'filling a shape did not enable Undo'); else ok('filling a shape enables Undo');

  // The artwork should be unobstructed until the visitor opens the mobile rail.
  const railToggle = page.locator('.m-rail-toggle');
  if (await railToggle.isVisible()) {
    const rail = page.locator('.m-quick');
    if (!await rail.evaluate(el => el.classList.contains('m-rail-collapsed')))
      fail(tag, 'mobile tool rail must start collapsed');
    if (await railToggle.getAttribute('aria-expanded') !== 'false')
      fail(tag, 'collapsed tool rail must announce aria-expanded=false');
    if (await page.locator('.m-quick .m-chips').isVisible())
      fail(tag, 'collapsed tool rail still obscures the canvas');
    await railToggle.click();
    if (await rail.evaluate(el => el.classList.contains('m-rail-collapsed')))
      fail(tag, 'mobile tool rail did not expand');
    else ok('mobile tool rail opens on demand');
    if (await railToggle.getAttribute('aria-expanded') !== 'true')
      fail(tag, 'expanded tool rail must announce aria-expanded=true');
    await checkVisibleControlsFit(page, tag+' expanded mobile tool rail');
    await capture(page,tag+'-studio-tools-expanded');
    await railToggle.click();
    if (!await rail.evaluate(el => el.classList.contains('m-rail-collapsed')))
      fail(tag, 'mobile tool rail did not collapse again');
    await railToggle.click();
  }

  // Every fold-out strip opens, and closes on Escape.
  for (const name of ['brushes', 'size', 'shade', 'more']) {
    await page.click(`[data-pop="${name}"]`);
    await page.waitForTimeout(350);
    const open = await page.locator('.m-pop:not([hidden])').count();
    if (!open) fail(tag, `the ${name} strip did not open`);
    else {
      ok(`the ${name} strip opens`);
      if (name === 'brushes') await audit(page, `${tag} studio, brushes strip open`);
    }
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
  }
  // Palette collections must be discoverable and usable inside the mobile
  // Colour strip as well as in the desktop workspace.
  await page.keyboard.press('Escape');
  await page.locator('.m-chip-btn[data-pop="shade"]:visible').click();
  const paletteButtons=page.locator(w < 700 ? '.m-pop-shade [data-palette]' : '.palette-switcher [data-palette]');
  if(await paletteButtons.count()!==8)fail(tag,'Colour strip does not contain eight palette choices');
  else ok('all eight palettes, This page first, are visible in the Colour strip');
  await page.locator(w < 700 ? '.m-pop-shade [data-palette="bright"]' : '.palette-switcher [data-palette="bright"]').click();
  if(await page.locator('#palette-select').inputValue()!=='bright'||await page.locator('#swatches .swatch').count()!==18)
    fail(tag,'Bright palette did not display its eighteen swatches');
  else ok('Bright palette switches visible swatches');
  await page.locator(w < 700 ? '.m-pop-shade [data-palette="everyday"]' : '.palette-switcher [data-palette="everyday"]').click();
  if(await page.locator('#palette-select').inputValue()!=='everyday'||await page.locator('#swatches .swatch').count()!==20)
    fail(tag,'Everyday palette did not restore its twenty swatches');
  else ok('Everyday palette restores twenty swatches');
  await capture(page,tag+'-colour-palettes');
  await page.keyboard.press('Escape');

  // New media must switch out of Solid Fill and enter stay-in-lines brush mode.
  for (const medium of ['oil','gouache','coloured-pencil']) {
    await page.click('[data-m="fill"]');
    await page.click('[data-pop="brushes"]');
    await page.locator('.m-pop:not([hidden]) .brush-button[data-tool="'+medium+'"]').click();
    await page.waitForTimeout(150);
    const state=await page.evaluate((selectedMedium) => ({
      selected:document.querySelector('.brush-button[data-tool="'+selectedMedium+'"]')?.classList.contains('active'),
      auto:document.querySelector('[data-mode="auto"]')?.classList.contains('active')
    }),medium);
    if(!state.selected||!state.auto)fail(tag, medium+' did not switch from fill to brush mode');
    else ok(medium+' switches from fill to brush mode');
    await page.keyboard.press('Escape');
  }
  // Every medium offers a circular style palette and choosing a preset
  // applies settings without reopening the chooser.
  for(const medium of ['watercolour','oil','gouache','coloured-pencil','paint']){
    if(medium==='watercolour'){
      // The styles control is contextual: explicitly select Watercolour first.
      await page.keyboard.press('Escape');
      await page.click('[data-pop="brushes"]');
      await page.locator('.m-pop-brushes [data-tool="watercolour"]').evaluate(button=>button.click());
      await page.waitForTimeout(250);
      await page.keyboard.press('Escape');
      const label=await page.locator('.m-watercolour').getAttribute('aria-label');
      if(!/watercolour/i.test(label||''))fail(tag,'contextual style control does not name the selected watercolour brush');
      await page.locator('.m-watercolour').click();
      if(await page.locator('.m-pop-watercolour:not(.m-pop-medium-styles)').isHidden()){
        fail(tag,'watercolour style panel did not open');
        await capture(page,tag+'-watercolour-panel-failure');
        throw Error('Watercolour style chooser hidden after selecting Watercolour; see screenshot artifact');
      }
      ok('watercolour style panel opens');
      await capture(page,tag+'-watercolour-styles');
      await page.locator('.m-pop-watercolour:not(.m-pop-medium-styles) .m-watercolour-style').first().click();
    }else{
      await page.keyboard.press('Escape');
      await page.click('[data-pop="brushes"]');
      await page.locator('.m-pop-brushes input[type="search"]').fill(medium);
      await page.locator('.m-pop-brushes [data-tool="'+medium+'"]').evaluate(button=>button.click());
      await page.waitForTimeout(250);
      const options=page.locator('.m-pop-medium-styles .m-watercolour-style');
      if(!(await page.locator('.m-pop-medium-styles').isVisible())||(await options.count())!==6)
        fail(tag,medium+' style chooser missing or not six choices');
      else ok(medium+' has six painting style choices');
      if(await page.locator('.m-pop-medium-styles').isVisible())
        await capture(page,tag+'-'+medium+'-styles');
      // A style panel must let users return to the brush library without losing the canvas.
      if(medium==='oil'){
        await page.locator('.m-style-back').click();
        if(!(await page.locator('.m-pop-brushes').isVisible()))fail(tag,'Back to brushes did not reopen the brush chooser');
        else ok('style chooser returns to brushes');
        await page.locator('.m-pop-brushes [data-tool="oil"]').evaluate(button=>button.click());
        await page.waitForTimeout(250);
      }
      await options.nth(2).click();
    }
    if(await page.locator('.m-pop-medium-styles').isVisible())fail(tag,medium+' chooser stayed open after preset');
    const selected=await page.locator('#brush-tools [data-tool="'+medium+'"]').getAttribute('aria-pressed');
    if(selected!=='true')fail(tag,medium+' preset did not select medium');
  }
  // Contextual material controls must remain accessible on phone and desktop.
  await page.click('[data-pop="brushes"]');
  await page.locator('.m-pop-brushes [data-tool="coloured-pencil"]').evaluate(button=>button.click());
  await page.waitForTimeout(250);
  await page.keyboard.press('Escape');
  await page.click('[data-pop="size"]');
  const mediumControl=page.locator('.m-pop-size #medium-control');
  const mediumLabel=page.locator('.m-pop-size #medium-label');
  if (!(await mediumControl.isVisible()) || (await mediumLabel.textContent())!=='Pencil hardness')
    fail(tag,'coloured-pencil hardness control missing from brush settings');
  else ok('contextual pencil hardness control visible in brush settings');
  await mediumControl.evaluate(el=>{el.value='77';el.dispatchEvent(new Event('input',{bubbles:true}));});
  if ((await page.locator('#medium-value').textContent())!=='77%')
    fail(tag,'medium setting does not update');
  await page.keyboard.press('Escape');
  await page.click('[data-pop="brushes"]');
  await page.locator('.m-pop:not([hidden]) .brush-button[data-tool="oil"]').evaluate(button=>button.click());
  await page.waitForTimeout(150);
  await page.click('[data-pop="size"]');
  if ((await mediumLabel.textContent())!=='Paint load')
    fail(tag,'oil paint load label not updated');
  await page.keyboard.press('Escape');
  await page.click('[data-pop="brushes"]');
  await page.locator('.m-pop:not([hidden]) .brush-button[data-tool="coloured-pencil"]').click();
  await page.waitForTimeout(150);
  await page.click('[data-pop="size"]');
  if ((await mediumControl.inputValue())!=='77')
    fail(tag,'pencil hardness did not persist across brush switching');
  else ok('medium settings persist across brush switching');
  await page.keyboard.press('Escape');
  // Pick a brush from the strip.
  await page.click('[data-pop="brushes"]');
  await page.waitForTimeout(350);
  const brush = page.locator('.m-pop:not([hidden]) .brush-button').nth(1);
  const brushName = (await brush.innerText()).replace(/\s+/g, ' ').trim();
  await brush.click();
  await page.waitForTimeout(300);
  await page.keyboard.press('Escape');
  const active = await page.locator('.brush-button.active').count();
  if (!active) fail(tag, `picking ${brushName} left no brush active`); else ok(`picking a brush (${brushName}) works`);
  if (!(await page.locator('#share-page').isVisible())) fail(tag, 'the Share button is not visible'); else ok('the Share button is visible');

  // Sharing where the browser cannot share files, cannot share at all, or the reader cancels.
  const shareCase = async (label, setup, expect) => {
    await page.evaluate(setup);
    await page.evaluate(() => { window.__opened = []; window.open = (u) => { window.__opened.push(String(u)); return null; }; });
    await page.click('#share-page');
    await page.waitForTimeout(1800);
    const got = await page.evaluate(() => ({ opened: window.__opened, shared: window.__shared || null }));
    const good = expect(got);
    if (!good) fail(tag, `sharing ${label}: ${JSON.stringify(got)}`); else ok(`sharing ${label}`);
  };
  await shareCase('with no share menu opens WhatsApp with the link',
    () => { Object.defineProperty(navigator, 'share', { value: undefined, configurable: true }); Object.defineProperty(navigator, 'canShare', { value: undefined, configurable: true }); },
    g => g.opened.length === 1 && g.opened[0].startsWith('https://wa.me/?text=') && /https:\/\/chromalie\.page\/page\/[a-z0-9-]+/.test(decodeURIComponent(g.opened[0])));
  await shareCase('text-only when files cannot be shared',
    () => { window.__shared = null; Object.defineProperty(navigator, 'canShare', { value: () => false, configurable: true }); Object.defineProperty(navigator, 'share', { value: async d => { window.__shared = { files: !!d.files, url: d.url }; }, configurable: true }); },
    g => g.opened.length === 0 && g.shared && g.shared.files === false && /^https:\/\/chromalie\.page\/page\/[a-z0-9-]+$/.test(g.shared.url));
  await shareCase('with a picture when the browser allows it',
    () => { window.__shared = null; Object.defineProperty(navigator, 'canShare', { value: () => true, configurable: true }); Object.defineProperty(navigator, 'share', { value: async d => { window.__shared = { files: d.files?.length === 1 && d.files[0].type === 'image/png' }; }, configurable: true }); },
    g => g.opened.length === 0 && g.shared && g.shared.files === true);
  await shareCase('cancelled by the reader does nothing further',
    () => { window.__shared = null; Object.defineProperty(navigator, 'share', { value: async () => { throw new DOMException('cancelled', 'AbortError'); }, configurable: true }); },
    g => g.opened.length === 0 && !g.shared && true);

  // A project file that is not a Chromalie project must be refused without touching the page.
  const titleBefore = await page.textContent('#art-title');
  const layersBefore = await page.locator('#layer-list [data-layer]').count();
  for (const [label, content] of [['text that is not JSON', 'not json at all'], ['JSON of the wrong shape', '{"hello":"world"}'], ['a project for another page size', JSON.stringify({ format: 'chromalie-project', version: 2, page_id: 'flowers-001', width: 5, height: 5, paint: 'x', layers: [] })]]) {
    await page.locator('#project-file').setInputFiles({ name: 'bad.json', mimeType: 'application/json', buffer: Buffer.from(content) });
    await page.waitForTimeout(500);
    const toastText = await page.textContent('#toast');
    const same = (await page.textContent('#art-title')) === titleBefore && (await page.locator('#layer-list [data-layer]').count()) === layersBefore;
    if (!toastText || /restored/i.test(toastText) || !same) fail(tag, `a project file with ${label} was not refused cleanly (toast: "${toastText}")`);
    else ok(`a project file with ${label} is refused and the page is untouched`);
  }

  // Keyboard: Enter on a chip opens its strip and moves focus into it; Escape closes it and returns focus.
  if (await page.locator('.m-rail-toggle').isVisible() && await page.locator('.m-quick').evaluate(el => el.classList.contains('m-rail-collapsed'))) await page.locator('.m-rail-toggle').click();
  const brushChip = page.locator('.m-chip-btn[data-pop="brushes"]');
  await brushChip.focus();
  await page.keyboard.press('Enter');
  await page.waitForTimeout(400);
  const focusInStrip = await page.evaluate(() => !!document.activeElement?.closest('.m-pop:not([hidden])'));
  if (!focusInStrip) fail(tag, 'opening a strip with the keyboard did not move focus into it'); else ok('a strip opened with the keyboard takes focus');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  const back = await page.evaluate(() => document.activeElement?.getAttribute('data-pop'));
  if (back !== 'brushes' || await page.locator('.m-pop:not([hidden])').count()) fail(tag, 'Escape did not close the strip and return focus to its button'); else ok('Escape closes the strip and returns focus to its button');

  // Back to the library, open the journal, turn a page.
  await page.click('#exit-studio');
  await page.waitForTimeout(1200);
  await page.evaluate(() => scrollTo(0, 0));
  await page.getByRole('button', { name: 'My journal' }).first().click();
  await page.waitForTimeout(600);
  await audit(page, `${tag} journal cover`);
  await checkVisibleControlsFit(page, `${tag} journal cover`);
  await capture(page,`${tag}-journal`);
  await page.click('.journal-next');
  await page.waitForTimeout(1600);
  const where = await page.textContent('.journal-where');
  const pictures = await page.locator('.journal-art img').count();
  if (where !== 'Page 1 of 1' || pictures !== 1) fail(tag, `journal shows "${where}" with ${pictures} picture(s); expected page 1 of 1 with a picture`);
  else ok('the journal holds the coloured page and turns to it');
  const fit = await page.evaluate(() => {
    const i = document.querySelector('.journal-art img')?.getBoundingClientRect(), c = document.querySelector('.journal-leaf .journal-caption')?.getBoundingClientRect();
    return i && c ? i.bottom <= c.top + 1 : false;
  });
  if (!fit) fail(tag, 'the journal picture runs into its caption'); else ok('the journal picture fits above its caption');
  await audit(page, `${tag} journal page`);
  await capture(page,`${tag}-journal-page`);
  await page.click('.journal-close');

  if (errors.length) for (const e of errors) fail(tag, `browser error: ${e}`); else ok('no script errors or failed requests');
  await ctx.close();
}
// Landscape touch viewport: settings must stay in the rail, off the canvas.
{
 const ctx=await browser.newContext({ ...devices['Pixel 7'],viewport:{width:844,height:390},isMobile:true,hasTouch:true });
 await ctx.addInitScript(() => { try { localStorage.setItem('chromalie-storage-notice','seen'); } catch(e) {} });
 const page=await ctx.newPage();
 await page.goto(base,{waitUntil:'networkidle'});
 await page.click('#hero-start');
 await page.locator('.page-card').nth(1).click();
 await loaded(page);
 const tour=await page.locator('.guide-card').first().waitFor({state:'visible',timeout:5000}).then(()=>true,()=>false);
 if(tour){await page.keyboard.press('Escape');await page.waitForTimeout(300);}
 await page.click('[data-pop="size"]');
 const bounds=await page.evaluate(()=>{
  const c=document.querySelector('.studio-body>.canvas-area')?.getBoundingClientRect();
  const p=document.querySelector('.m-pop-size')?.getBoundingClientRect();
  const rail=document.querySelector('.studio-body>.tool-panel')?.getBoundingClientRect();
  return c&&p&&rail?{overlap:p.left<c.right&&p.right>c.left&&p.top<c.bottom&&p.bottom>c.top,inside:p.left>=rail.left-2&&p.right<=rail.right+2}:null;
 });
 if(!bounds||bounds.overlap||!bounds.inside)fail('844x390','brush settings obscure landscape canvas or escape tool rail');
 else ok('landscape brush settings stay in the side rail');
 await capture(page,'844x390-landscape-studio');
 await ctx.close();
}
// Additional narrow-phone and tablet smoke checks catch viewport regressions
// without repeating the full painting interaction suite.
for(const [w,h] of [[320,700],[430,932],[768,1024]]){
 const tag=w+'x'+h;
 const ctx=await browser.newContext({viewport:{width:w,height:h},deviceScaleFactor:1,isMobile:w<700,hasTouch:true});
 await ctx.addInitScript(()=>{try{localStorage.setItem('chromalie-storage-notice','seen');localStorage.setItem('chromalie-tour','done')}catch(e){}});
 const page=await ctx.newPage();
 await page.goto(base,{waitUntil:'networkidle'});
 await noOverflow(page,tag+' home');
 await checkVisibleControlsFit(page,tag+' home');
 await capture(page,tag+'-home');
 await page.click('#hero-start');
 await page.locator('.page-card').nth(1).click();
 await loaded(page);
 if(await page.locator('#retry-save').isVisible())fail(tag,'Retry save appears before a save failure');
 else ok('Save retry stays hidden when no failure is reported');
 await noOverflow(page,tag+' studio');
 await checkVisibleControlsFit(page,tag+' studio');
 await capture(page,tag+'-studio');
 await page.click('#exit-studio');
 await page.waitForTimeout(500);
 await page.evaluate(()=>scrollTo(0,0));
 await page.getByRole('button',{name:'My journal'}).first().click();
 await checkVisibleControlsFit(page,tag+' journal');
 await capture(page,tag+'-journal');
 await ctx.close();
}
// Exercise the actual IndexedDB failure path, then recover without losing the page.
{
 const tag='save-failure-recovery';
 const ctx=await browser.newContext({viewport:{width:1280,height:900}});
 await ctx.addInitScript(()=>{localStorage.setItem('chromalie-storage-notice','seen');localStorage.setItem('chromalie-tour','done');});
 const page=await ctx.newPage();
 await page.goto(base,{waitUntil:'networkidle'});
 await page.click('#hero-start');
 await page.locator('.page-card').nth(1).click();
 await loaded(page);
 await page.waitForFunction(()=>!document.querySelector('.canvas-loading:not([hidden])'),null,{timeout:30000});
 await page.evaluate(()=>{
   const original=IDBObjectStore.prototype.put;
   window.__restoreArtworkWrites=()=>{IDBObjectStore.prototype.put=original;};
   IDBObjectStore.prototype.put=function(...args){
     if(this.name==='artwork')throw new DOMException('Simulated storage failure','QuotaExceededError');
     return original.apply(this,args);
   };
 });
 await page.click('[data-m="fill"]');
 const box=await page.locator('#canvas').boundingBox();
 await page.mouse.click(box.x+box.width*.5,box.y+box.height*.42);
 const retry=page.locator('#retry-save');
 await retry.waitFor({state:'visible',timeout:10000}).catch(()=>{});
 if(!await retry.isVisible())fail(tag,'A failed save did not expose Retry save');
 else ok('A failed IndexedDB write exposes Retry save');
 await page.evaluate(()=>{const t=document.querySelector('#toast');if(t)t.textContent='';});
 await page.click('#exit-studio');
 // Leave starts another save. Wait until that attempt has failed before restoring writes,
 // otherwise the in-flight save can succeed and hide Retry save.
 await page.waitForFunction(()=>(document.querySelector('#toast')?.textContent||'').includes('Saving failed'),null,{timeout:15000});
 if(await page.locator('#studio').isHidden())fail(tag,'A failed save allowed the painting to close');
 else ok('The unsaved painting remains open after a failed save');
 if(!await retry.isVisible())fail(tag,'Retry save disappeared after a blocked exit');
 await page.evaluate(()=>window.__restoreArtworkWrites());
 await retry.click();
 await page.waitForFunction(()=>document.querySelector('#save-state').textContent==='Saved on this device',{timeout:10000});
 if(await page.locator('#retry-save').isVisible())fail(tag,'Retry save remained visible after recovery');
 else ok('Retry save recovers after storage becomes available');
 await page.click('#exit-studio');
 if(!await page.locator('#studio').isHidden())fail(tag,'The painting could not close after recovery');
 else ok('The recovered painting closes normally');
 await ctx.close();
}
// Keyboard colouring needs a clean studio: the main run above hides and fades layers, which would make a fill invisible.
for (const [w, h] of [[1280, 900], [390, 844]]) {
  const tag = `keyboard colouring ${w}x${h}`;
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, isMobile: w < 700, hasTouch: w < 700 });
  await ctx.addInitScript(() => { try { localStorage.setItem('chromalie-storage-notice', 'seen'); localStorage.setItem('chromalie-tour', 'done'); } catch (e) {} });
  const page = await ctx.newPage();
  await page.goto(base, { waitUntil: 'networkidle' });
  await page.click('#hero-start');
  await page.locator('.page-card').nth(1).click();
  await loaded(page);
  await page.waitForTimeout(1500);
  await page.click('[data-m="fill"]');
  // A dark swatch, so a fill cannot be invisible on white paper.
  await page.locator('.m-swatch').nth(3).click();
  await page.focus('#viewport');
  if (!(await page.locator('#kb-cursor').isVisible())) fail(tag, 'focusing the page area did not show the keyboard pointer'); else ok('focusing the page area shows the keyboard pointer');
  await page.keyboard.press('Home');
  const at = () => page.evaluate(() => { const r = document.getElementById('kb-cursor').getBoundingClientRect(); return { x: r.x, y: r.y }; });
  const start = await at();
  await page.keyboard.press('ArrowRight'); await page.keyboard.press('ArrowDown');
  const moved = await at();
  if (!(moved.x > start.x && moved.y > start.y)) fail(tag, 'arrow keys did not move the keyboard pointer'); else ok('arrow keys move the keyboard pointer');
  // The exported artwork has to change: the "Shape filled." message alone proves nothing.
  const artworkHash = () => page.evaluate(async () => { const { blob } = await window.chromalieArtwork(); const buf = new Uint8Array(await blob.arrayBuffer()); let h = 2166136261; for (let i = 0; i < buf.length; i++) h = Math.imul(h ^ buf[i], 16777619) >>> 0; return h; });
  const before = await artworkHash();
  // The centre of a page may be a line or open background, so sweep positions until a shape takes the colour.
  let filled = false;
  for (let row = -3; row < 4 && !filled; row++) {
    await page.keyboard.press('Home');
    for (let k = 0; k < Math.abs(row) * 4; k++) await page.keyboard.press(row < 0 ? 'ArrowUp' : 'ArrowDown');
    for (let col = 0; col < 8 && !filled; col++) {
      await page.evaluate(() => { document.getElementById('toast').textContent = ''; });
      await page.keyboard.press('Enter'); await page.waitForTimeout(120);
      filled = (await page.locator('#toast').textContent()) === 'Shape filled.';
      if (!filled) for (let k = 0; k < 3; k++) await page.keyboard.press('ArrowRight');
    }
  }
  if (!filled) fail(tag, 'Enter on the page area never filled a shape');
  else if ((await artworkHash()) === before) fail(tag, 'Enter reported "Shape filled." but the artwork did not change');
  else ok('Enter fills the shape under the keyboard pointer');
  if (await page.locator('#undo').isDisabled()) fail(tag, 'a keyboard fill did not enable Undo'); else ok('a keyboard fill can be undone');
  await page.keyboard.press('Tab');
  if (await page.locator('#kb-cursor').isVisible()) fail(tag, 'the keyboard pointer stayed visible after focus left the page area'); else ok('the keyboard pointer hides when focus leaves the page area');
  await audit(page, tag);
  await ctx.close();
}

// "In the lines" is a switch whose label never changes. Tapping it used to rename it "Freehand", so a tap meant to turn
// the feature on turned it off without notice and paint crossed the lines.
{
  const tag = 'in the lines switch 390x844';
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  await ctx.addInitScript(() => { try { localStorage.setItem('chromalie-storage-notice', 'seen'); localStorage.setItem('chromalie-tour', 'done'); } catch (e) {} });
  const page = await ctx.newPage();
  await page.goto(base, { waitUntil: 'networkidle' });
  await page.click('#hero-start');
  await page.locator('.page-card').nth(1).click();
  await loaded(page);
  await page.waitForTimeout(1500);
  // The studio opens on Fill; these checks are about brush strokes, so choose the brush first.
  await page.evaluate(() => document.querySelector('.mode-tabs [data-mode="auto"]').click());
  if (await page.locator('.m-rail-toggle').isVisible()) await page.locator('.m-rail-toggle').click();
  const chip = page.locator('.m-lines');
  const read = async () => ({ label: (await chip.locator('.m-chip-label').textContent()).trim(), state: (await chip.locator('.m-state').textContent()).trim(), pressed: await chip.getAttribute('aria-pressed') });
  const on = await read();
  if (on.label === 'In the lines' && on.state === 'On' && on.pressed === 'true') ok('In the lines starts On, with a fixed label'); else fail(tag, 'starting state is ' + JSON.stringify(on));
  const artworkHash = () => page.evaluate(async () => { const { blob } = await window.chromalieArtwork(); const buf = new Uint8Array(await blob.arrayBuffer()); let h = 2166136261; for (let i = 0; i < buf.length; i++) h = Math.imul(h ^ buf[i], 16777619) >>> 0; return h; });
  const box = await page.locator('#canvas').boundingBox();
  const drag = async () => { const x = box.x + box.width * .3, y = box.y + box.height * .45; await page.mouse.move(x, y); await page.mouse.down(); for (let k = 1; k <= 30; k++) await page.mouse.move(x + k * 6, y + k * 3); await page.mouse.up(); await page.waitForTimeout(200); };
  await drag(); const inLines = await artworkHash();
  await page.evaluate(() => document.getElementById('undo').click()); await page.waitForTimeout(200);
  await chip.click();
  const off = await read();
  const toast = await page.locator('#toast').textContent();
  if (off.label === 'In the lines' && off.state === 'Off' && off.pressed === 'false') ok('tapping In the lines turns it Off and keeps its label'); else fail(tag, 'state after one tap is ' + JSON.stringify(off));
  if (/off/i.test(toast) && /over the lines/i.test(toast)) ok('a message says paint can now cross the lines'); else fail(tag, 'no message after turning In the lines off: ' + toast);
  await drag(); const freehand = await artworkHash();
  if (freehand !== inLines) ok('the same stroke paints differently with In the lines On and Off'); else fail(tag, 'the same stroke gave an identical result with In the lines On and Off');
  await chip.click();
  const again = await read();
  if (again.state === 'On' && again.pressed === 'true') ok('a second tap turns In the lines back On'); else fail(tag, 'state after two taps is ' + JSON.stringify(again));
  // A stroke that begins in a large open area is refused, and the refusal now carries a button and stays long enough to read.
  await page.evaluate(() => window.chromalieOpen('flowers-002')); await loaded(page); await page.waitForTimeout(2500);
  const box2 = await page.locator('#canvas').boundingBox();
  const dragFrom = async (fx, fy) => { const x = box2.x + box2.width * fx, y = box2.y + box2.height * fy; await page.mouse.move(x, y); await page.mouse.down(); for (let k = 1; k <= 12; k++) await page.mouse.move(x + k * 5, y + k * 2); await page.mouse.up(); await page.waitForTimeout(150); };
  let refusedAt = null;
  for (const [fx, fy] of [[.5, .45], [.35, .5], [.6, .4], [.5, .6], [.3, .3], [.7, .55], [.1, .1], [.9, .9], [.2, .8], [.8, .2]]) {
    await page.evaluate(() => { const t = document.getElementById('toast'); t.textContent = ''; t.classList.remove('show', 'has-action'); });
    await dragFrom(fx, fy);
    if (await page.locator('#toast .toast-action').count()) { refusedAt = [fx, fy]; break; }
  }
  if (!refusedAt) fail(tag, 'no stroke started in open background was refused with a button');
  else {
    ok('a stroke that begins in open background is refused with a Paint background button');
    await page.waitForTimeout(5000);
    if (await page.locator('#toast.show .toast-action').count()) ok('the refusal stays on screen for longer than the old 3.5 seconds'); else fail(tag, 'the refusal disappeared within five seconds');
    const beforeBackground = await artworkHash();
    await page.locator('#toast .toast-action').click();
    if (await page.evaluate(() => document.getElementById('paint-background').checked)) ok('the button turns Paint background on'); else fail(tag, 'the button did not turn Paint background on');
    await dragFrom(...refusedAt);
    if ((await artworkHash()) !== beforeBackground) ok('the same stroke then paints the background'); else fail(tag, 'the stroke still did not paint after Paint background was turned on');
  }
  await audit(page, tag);
  await ctx.close();
}

// Names and search, page addresses and Back, progress and the finish, the saved-pages view and the
// double-size download, at a phone and a desktop size.
for (const [w, h] of [[390, 844], [1280, 900]]) {
  const tag = `${w}x${h} finding and finishing`;
  console.log(`\n${tag}`);
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: w < 700, isMobile: w < 700, acceptDownloads: true });
  await ctx.addInitScript(() => { try { localStorage.setItem('chromalie-storage-notice', 'seen'); localStorage.setItem('chromalie-tour', 'done'); } catch (e) {} });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(base, { waitUntil: 'networkidle' });

  // Search reads what a page shows, and every word typed has to match.
  const count = async q => { await page.fill('#search', q); await page.waitForTimeout(150); return parseInt(await page.textContent('#result-count'), 10); };
  for (const q of ['diya', 'elephant', 'rocket', 'owl', 'lamp diwali']) { const n = await count(q); if (n > 0) ok(`searching "${q}" finds ${n} pages`); else fail(tag, `searching "${q}" finds nothing`); }
  if (await count('diya rocket') === 0) ok('two words that share no page find nothing'); else fail(tag, '"diya rocket" should find nothing: every word must match');
  // The studio opens on Fill, with the palette chosen for the page.
  // Favourites, Surprise me and Print blank, from the library.
  await count('');
  if (await page.locator('[data-category="Favourites"]').isVisible()) fail(tag, 'the Favourites chip shows before any page is a favourite'); else ok('no Favourites chip until there is a favourite');
  await page.locator('.page-fav').first().click(); await page.waitForTimeout(200);
  const chipText = await page.locator('[data-category="Favourites"]').innerText().catch(() => '');
  if (chipText === 'Favourites (1)' && await page.locator('.page-fav').first().getAttribute('aria-pressed') === 'true') ok('a heart adds a favourite and shows the Favourites chip'); else fail(tag, `favourite not added: chip "${chipText}"`);
  await page.locator('[data-category="Favourites"]').click(); await page.waitForTimeout(200);
  if (await page.locator('.page-card').count() === 1) ok('the Favourites chip lists only favourites'); else fail(tag, `Favourites lists ${await page.locator('.page-card').count()} pages`);
  await page.reload({ waitUntil: 'networkidle' });
  if (await page.locator('[data-category="Favourites"]').innerText().catch(() => '') === 'Favourites (1)') ok('favourites are kept after a reload'); else fail(tag, 'the favourite was lost on reload');
  await page.evaluate(() => { window.__printed = 0; window.print = () => { window.__printed++; }; });
  await page.locator('.page-blank').first().click();
  await page.waitForFunction(() => window.__printed === 1, null, { timeout: 15000 }).then(() => ok('Print blank sends the uncoloured page to the printer'), () => fail(tag, 'Print blank did not print'));
  const printArt = await page.evaluate(() => { const im = document.querySelector('img.print-art'); return im ? [im.naturalWidth, im.naturalHeight] : null; });
  if (printArt && printArt[0] >= 2000) ok(`the blank page prints at ${printArt[0]} pixels wide`); else fail(tag, `the blank print picture is ${JSON.stringify(printArt)}`);
  await audit(page, `${tag} library with card tools`);
  await checkVisibleControlsFit(page, `${tag} library with card tools`);
  await page.click('#surprise'); await loaded(page);
  if (await page.locator('#canvas').isVisible() && /#page\//.test(page.url())) ok('Surprise me opens a page'); else fail(tag, 'Surprise me opened nothing');
  const start = await page.evaluate(() => ({ fill: document.querySelector('.mode-tabs [data-mode="fill"]').classList.contains('active'), palette: document.getElementById('palette-select').value, swatches: document.querySelectorAll('#swatches .swatch').length }));
  if (start.fill) ok('the studio opens on Fill'); else fail(tag, 'the studio did not open on Fill');
  if (start.palette === 'page' && start.swatches >= 14) ok(`the studio opens on the page's own palette (${start.swatches} colours)`); else fail(tag, `starting palette is ${JSON.stringify(start)}`);
  await page.click('#exit-studio'); await page.waitForTimeout(600);
  await count('diya');
  const cardTitle = (await page.locator('.page-card h3').first().innerText()).trim();
  if (/·\s*\d+$/.test(cardTitle)) fail(tag, `a page card is still titled by its number: ${cardTitle}`); else ok(`a page card is titled by what it shows: ${cardTitle}`);
  await noOverflow(page, `${tag} search results`);

  // Opening a page gives it an address; Back returns to the library; Forward and a reload reopen it.
  await page.locator('.page-card').first().click();
  await loaded(page);
  const address = page.url();
  if (/#page\/[a-z0-9-]+$/.test(address)) ok('an open page has its own address'); else fail(tag, `no page address: ${address}`);
  if ((await page.title()).startsWith(cardTitle)) ok('the tab is titled with the page name'); else fail(tag, `tab title is ${await page.title()}`);
  await page.goBack(); await page.waitForTimeout(600);
  if (await page.locator('#studio').isHidden() && await page.locator('#library-title').isVisible() && !page.url().includes('#page/')) ok('Back returns to the library'); else fail(tag, 'Back did not return to the library');
  await page.goForward(); await loaded(page);
  if (await page.locator('#canvas').isVisible()) ok('Forward reopens the page'); else fail(tag, 'Forward did not reopen the page');
  await page.click('#exit-studio'); await page.waitForTimeout(600);
  if (await page.locator('#studio').isHidden() && !page.url().includes('#page/')) ok('the Library button leaves the page and clears its address'); else fail(tag, 'the Library button left the address behind');
  await page.goto(base + '#page/space-012', { waitUntil: 'networkidle' }); await page.reload({ waitUntil: 'networkidle' }); await loaded(page);
  if (await page.locator('#canvas').isVisible() && page.url().endsWith('#page/space-012')) ok('a page address opens that page after a reload'); else fail(tag, 'the page address did not open the page');

  // Progress: the pill counts shapes, a tap marks what is left, and the last shape opens the finish.
  await page.waitForSelector('#progress-pill:not([hidden])', { timeout: 8000 }).catch(() => {});
  const pillText = await page.locator('#progress-pill').innerText().catch(() => '');
  const catalogShapes = await page.evaluate(() => window.chromalieCatalog().pages.find(p => p.id === 'space-012').shapes);
  const total = +(/of (\d+)/.exec(pillText)?.[1] || 0);
  if (total && total === catalogShapes) ok(`the pill counts the same ${total} shapes as the catalogue`); else fail(tag, `the pill says "${pillText}", the catalogue says ${catalogShapes} shapes`);
  await page.click('#progress-pill'); await page.waitForTimeout(300);
  if (await page.locator('#left-overlay').isVisible()) ok('a tap on the pill marks the shapes that are left'); else fail(tag, 'the shapes left were not marked');
  await audit(page, `${tag} studio with progress`);
  await checkVisibleControlsFit(page, `${tag} studio with progress`);
  // One point inside every countable shape, from the studio's own engine.
  const points = await page.evaluate(async () => {
    const { segmentRegions, isBackgroundArea, paperWhite, whitenPaper } = await import('./engine.js');
    const p = window.chromalieCatalog().pages.find(x => x.id === 'space-012');
    const img = new Image(); img.src = p.image; await img.decode();
    const c = document.createElement('canvas'); c.width = p.width; c.height = p.height;
    const g = c.getContext('2d'); g.fillStyle = 'white'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0);
    const data = g.getImageData(0, 0, c.width, c.height).data; whitenPaper(data, paperWhite(data));
    const r = segmentRegions(data, c.width, c.height, true, 2), inside = new Map();
    // The pixel of each shape whose whole neighbourhood is the same shape, so the tap cannot miss.
    for (let y = 6; y < c.height - 6; y += 2) for (let x = 6; x < c.width - 6; x += 2) {
      const id = r.labels[y * c.width + x];
      if (!id || inside.has(id) || r.areas[id] < 40 || isBackgroundArea(id, r.areas, r.edge, c.width * c.height)) continue;
      let clear = 0; for (let k = 1; k <= 6 && r.labels[y * c.width + x + k] === id && r.labels[y * c.width + x - k] === id && r.labels[(y + k) * c.width + x] === id && r.labels[(y - k) * c.width + x] === id; k++) clear = k;
      if (clear >= 2) inside.set(id, [x / c.width, y / c.height]);
    }
    return [...inside.values()];
  });
  await page.locator('button[data-m="fill"]:visible').first().click();
  const pageBox = await page.locator('#canvas').boundingBox();
  for (const [fx, fy] of points.slice(3)) await page.mouse.click(pageBox.x + pageBox.width * fx, pageBox.y + pageBox.height * fy);
  // A few shapes left: a tap on the count moves the page to them, and a second tap brings the whole page back.
  await page.waitForTimeout(900);
  const zoomOf = () => page.evaluate(() => new DOMMatrix(getComputedStyle(document.getElementById('canvas-wrap')).transform).a);
  await page.click('#progress-pill'); await page.waitForTimeout(300);
  const near = await zoomOf();
  if (near > 1.01 && await page.locator('#left-overlay').isVisible()) ok(`with three shapes left the page zooms to them (${near.toFixed(2)}x)`); else fail(tag, `the page did not zoom to the shapes left: ${near}`);
  await page.click('#progress-pill'); await page.waitForTimeout(300);
  if (Math.abs(await zoomOf() - 1) < .01) ok('a second tap shows the whole page again'); else fail(tag, 'the second tap did not restore the whole page');
  for (const [fx, fy] of points.slice(0, 3)) await page.mouse.click(pageBox.x + pageBox.width * fx, pageBox.y + pageBox.height * fy);
  const finished = await page.locator('#finish-dialog[open]').waitFor({ state: 'visible', timeout: 6000 }).then(() => true, () => false);
  if (finished) ok('colouring the last shape opens the finish dialog'); else fail(tag, `the finish dialog did not open; the pill says "${await page.locator('#progress-pill').innerText().catch(() => '')}"`);
  if (finished) {
    await audit(page, `${tag} finish dialog`);
    const [download] = await Promise.all([page.waitForEvent('download', { timeout: 20000 }).catch(() => null), page.click('#finish-download')]);
    if (!download) fail(tag, 'Download in the finish dialog produced no file');
    else {
      const file = path.join(captureDir, `download-${w}.png`); await download.saveAs(file);
      const png = await readFile(file), width = png.readUInt32BE(16), pageWidth = await page.evaluate(() => window.chromalieCatalog().pages.find(p => p.id === 'space-012').width);
      if (width === pageWidth * 2) ok(`the download is twice the page's pixels (${width} wide)`); else fail(tag, `the download is ${width} pixels wide; the page is ${pageWidth}`);
    }
  }
  await page.waitForTimeout(1200);

  // My work: the pill counts saved pages, the library's filters are gone, and the page shows as finished.
  await page.click('#exit-studio'); await page.waitForTimeout(600);
  await page.locator('[data-view="work"]').first().click(); await page.waitForTimeout(500);
  const pillWork = await page.textContent('#page-count');
  if (/^\d+ saved pages?$/.test(pillWork)) ok(`My work counts saved pages: ${pillWork}`); else fail(tag, `My work still shows "${pillWork}"`);
  if (await page.locator('#categories').isHidden() && await page.locator('#detail-filter').isHidden()) ok('My work hides the library filters'); else fail(tag, 'My work still shows the library filters');
  const chips = await page.locator('.saved-chip').allInnerTexts();
  if (finished && !chips.includes('Finished')) fail(tag, `the finished page is not marked Finished: ${chips.join(', ')}`); else if (finished) ok('the finished page is marked Finished');
  if (finished) {
    // Two shelves: open a second page, colour a little, and it goes above the finished one under its own heading.
    await page.locator('[data-view="library"]').first().click(); await page.waitForTimeout(300);
    await page.evaluate(() => { location.hash = '#page/owls-051'; });
    await page.waitForSelector('.canvas-loading', { state: 'hidden', timeout: 30000 }); await page.waitForTimeout(800);
    const box = await page.locator('.canvas-wrap').boundingBox();
    await page.mouse.click(box.x + box.width * 0.5, box.y + box.height * 0.42);
    await page.waitForTimeout(2500);
    await page.click('#exit-studio'); await page.waitForTimeout(600);
    await page.locator('[data-view="work"]').first().click(); await page.waitForTimeout(500);
    const order = await page.evaluate(() => [...document.querySelector('#page-grid').children].map(e => e.matches('.shelf-title') ? e.textContent : e.querySelector('.saved-chip')?.textContent));
    const done = order.filter(x => x === 'Finished').length, going = order.filter(x => x === 'Saved').length;
    const want = [`Still colouring (${going})`, ...Array(going).fill('Saved'), `Finished (${done})`, ...Array(done).fill('Finished')];
    // A message with a button has to use the width of a phone, not half of it.
    const toastBox = await page.evaluate(() => { const t = document.querySelector('#toast'), old = t.innerHTML; t.textContent = 'This area reaches the page edge or covers much of the page, so it is kept clear.'; const w = t.getBoundingClientRect().width; t.innerHTML = old; return w; });
    if (toastBox > Math.min(w - 40, 400)) ok(`a long message is ${Math.round(toastBox)} pixels wide`); else fail(tag, `a long message is squeezed to ${Math.round(toastBox)} pixels`);
    if (going && done && JSON.stringify(order) === JSON.stringify(want)) ok(`My work has two shelves: ${order.filter(x => /\(/.test(x)).join(', ')}`); else fail(tag, `My work shelves are wrong: ${order.join(' | ')}`);
  }
  await noOverflow(page, `${tag} my work`);
  await audit(page, `${tag} my work`);
  await capture(page, `${tag.replace(/ /g, '-')}-my-work`);
  if (errors.length) for (const e of errors) fail(tag, `browser error: ${e}`); else ok('no script errors');
  await ctx.close();
}

// Offline: after one visit with a connection, the library and a page already opened load without one.
{
  const tag = 'offline';
  console.log(`\n${tag}`);
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('chromalie-storage-notice', 'seen'); localStorage.setItem('chromalie-tour', 'done'); } catch (e) {} });
  const page = await ctx.newPage();
  await page.goto(base, { waitUntil: 'networkidle' });
  await page.evaluate(() => navigator.serviceWorker.ready);
  // The first load happened before the worker took control; load again so its files pass through it.
  await page.reload({ waitUntil: 'networkidle' });
  await page.goto(base + '#page/space-012', { waitUntil: 'networkidle' }); await page.reload({ waitUntil: 'networkidle' }); await loaded(page);
  await page.waitForTimeout(800);
  await ctx.setOffline(true);
  const reloaded = await page.reload({ waitUntil: 'load' }).then(() => true, () => false);
  if (!reloaded) fail(tag, 'the site did not load without a connection');
  else {
    await loaded(page).catch(() => {});
    if (await page.locator('#canvas').isVisible() && await page.locator('#art-title').innerText() !== '') ok('an opened page reopens without a connection'); else fail(tag, 'the opened page did not reopen offline');
    await page.click('#exit-studio'); await page.waitForTimeout(600);
    if (await page.locator('.page-card').count() > 0) ok('the library lists its pages without a connection'); else fail(tag, 'the library is empty offline');
  }
  await ctx.setOffline(false);
  await ctx.close();
}

await browser.close();
server.close();

if (failures.length) { console.log(`\n${failures.length} failure(s).`); process.exit(1); }
console.log('\nAll browser checks passed.');
