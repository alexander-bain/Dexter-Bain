const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { chromium } = require('playwright');

const root = process.argv[2] || process.cwd();
const port = 4189;
const server = spawn('python3', ['-m', 'http.server', String(port), '--bind', '127.0.0.1'], {
  cwd: root,
  stdio: 'ignore',
});

const wait = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds));

(async () => {
  await wait(500);
  const browser = await chromium.launch({
    headless: true,
    executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  await page.goto(`http://127.0.0.1:${port}/video/`, { waitUntil: 'networkidle' });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'networkidle' });

  assert.equal(await page.locator('#emptyHint').isVisible(), true, 'fresh page shows empty hint');
  assert.deepEqual(await page.locator('#ratio option').allTextContents(), ['Wide · 16:9', 'Square · 1:1', 'Tall · 9:16']);

  await page.fill('#prompt', '   \n  ');
  await page.click('#generateButton');
  assert.equal(await page.locator('#status').textContent(), 'Please describe a scene.');
  assert.equal(await page.locator('#download').isHidden(), true);
  assert.equal(await page.evaluate(() => document.activeElement.id), 'prompt');

  const longPrompt = 'A blue car drives along a road. Clouds drift across the morning sky while green hills pass in the distance. '.repeat(3).slice(0, 220);
  await page.fill('#prompt', longPrompt);
  await page.selectOption('#duration', '8');
  await page.selectOption('#ratio', 'square');
  assert.equal(await page.locator('#promptCount').textContent(), '220 of 220');
  await page.reload({ waitUntil: 'networkidle' });
  assert.equal(await page.inputValue('#prompt'), longPrompt);
  assert.equal(await page.inputValue('#duration'), '8');
  assert.equal(await page.inputValue('#ratio'), 'square');

  await page.click('[data-prompt*="spaceship"]');
  assert.match(await page.inputValue('#prompt'), /spaceship/);
  assert.equal(await page.inputValue('#caption'), 'Galaxy flight');
  await page.click('[data-prompt*="blue car"]');
  assert.equal(await page.inputValue('#caption'), 'Morning drive');

  const colorChecks = await page.evaluate(() => {
    const canvas = document.querySelector('#canvas');
    const checks = {};
    for (const ratio of ['landscape', 'square']) {
      for (const color of ['blue', 'red']) {
        const prompt = `A ${color} car drives along a road`;
        const plan = window.FreeVideoGenerator.preview(canvas, prompt, ratio, .5, 'Drive');
        const x = Math.round(canvas.width * .495);
        const floor = canvas.height * .8;
        const size = Math.min(canvas.width, canvas.height) * .2;
        const y = Math.round(floor - size * .32);
        checks[`${ratio}-${color}`] = {
          plan: plan.colorName,
          pixel: Array.from(canvas.getContext('2d').getImageData(x, y, 1, 1).data),
        };
      }
    }
    const ctx = canvas.getContext('2d');
    ctx.font = '700 15px system-ui';
    checks.caption = window.FreeVideoGenerator.fitCaption(ctx, 'Clouds drift across the morning sky while green hills pass in the distance and birds circle over the quiet road', 170, 2);
    return checks;
  });
  for (const ratio of ['landscape', 'square']) {
    assert.equal(colorChecks[`${ratio}-blue`].plan, 'blue');
    assert.deepEqual(colorChecks[`${ratio}-blue`].pixel.slice(0, 3), [40, 120, 208]);
    assert.equal(colorChecks[`${ratio}-red`].plan, 'red');
    assert.deepEqual(colorChecks[`${ratio}-red`].pixel.slice(0, 3), [223, 61, 69]);
  }
  assert.match(colorChecks.caption.at(-1), /…$/);
  assert.doesNotMatch(colorChecks.caption.at(-1), /\bwh…$/);

  await page.fill('#prompt', 'A blue car drives along a road');
  await page.fill('#caption', 'Morning drive');
  await page.selectOption('#duration', '4');
  await page.selectOption('#ratio', 'square');
  const actionBox = await page.locator('.action-row').boundingBox();
  assert(actionBox.y + actionBox.height <= 844, 'action and status stay in mobile viewport');
  await page.click('#generateButton');
  await page.waitForFunction(() => !document.querySelector('#download').hidden, null, { timeout: 12000 });
  assert.equal(await page.locator('#status').textContent(), 'Video finished.');
  assert.match(await page.locator('#resultLabel').textContent(), /^Square · 4 seconds · blue car · [1-9]/);
  assert.equal(await page.locator('#video').getAttribute('aria-label'), 'Square blue car preview');
  assert.match(await page.locator('#download').textContent(), /^Download (MP4|WEBM) · [1-9]/);
  assert.match(await page.locator('#download').getAttribute('download'), /^blue-car-square\.(mp4|webm)$/);
  assert.equal(await page.locator('#emptyHint').isHidden(), true);
  await page.screenshot({ path: '/tmp/free-video-maker-improved.png', fullPage: true });

  await page.fill('#prompt', 'A rocket flies through space');
  await page.selectOption('#ratio', 'portrait');
  assert.equal(await page.locator('#resultLabel').textContent().then(text => text.startsWith('Square')), true, 'existing result keeps its label');
  assert.equal(await page.locator('#status').textContent(), 'Edits ready. Make video to update the result.');
  assert.deepEqual(errors, []);

  console.log('Free Video Maker checks passed: 4 bugs and 10 improvements.');
  await browser.close();
})().finally(() => {
  server.kill();
}).catch(error => {
  console.error(error);
  process.exitCode = 1;
});
