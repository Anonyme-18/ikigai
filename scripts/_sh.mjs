import { chromium, webkit } from 'playwright';
for (const [name, bt, opts] of [['chrome', chromium, { executablePath: '/opt/google/chrome/chrome' }], ['webkit', webkit, {}]]) {
  let b; try { b = await bt.launch(opts); } catch (e) { console.log(name, 'launch fail', e.message.split('\n')[0]); continue; }
  for (const perms of [[], ['clipboard-read', 'clipboard-write']]) {
    const c = await b.newContext(name === 'chrome' ? { permissions: perms } : {});
    const p = await c.newPage();
    const logs = []; p.on('console', (m) => logs.push(m.type() + ':' + m.text())); p.on('pageerror', (e) => logs.push('err:' + e.message));
    await p.goto('http://localhost:4173/');
    const info = await p.evaluate(() => ({ share: typeof navigator.share, clip: typeof navigator.clipboard?.writeText }));
    await p.getByTestId('share').click();
    await p.waitForTimeout(800);
    console.log(name, JSON.stringify(perms), JSON.stringify(info), 'msg=', JSON.stringify(await p.locator('.share-msg').first().textContent()), logs.slice(0, 3));
    await c.close();
  }
  await b.close();
}
