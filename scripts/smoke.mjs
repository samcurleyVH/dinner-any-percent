// Cooks one fake dinner in a real Chrome and checks what came out.
//   npm run smoke                      needs Google Chrome, or CHROME_PATH=/path/to/chrome
//   npm run smoke -- --no-export       everything except the clip
// Exits 0 when all is well, 1 when something broke, 2 when this Chrome can't make the clip.
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

const skipExport = process.argv.includes('--no-export');
const began = Date.now();
const say = (text) => console.log(`${((Date.now() - began) / 1000).toFixed(1).padStart(5)}s  ${text}`);

let server, chrome, code = 0;
// Closing Chrome makes whatever is stuck fail, so a hang still ends and cleans up.
const tooLong = setTimeout(() => { say('Taking too long, giving up.'); void chrome?.close(); }, 5 * 60_000);
process.once('SIGINT', () => void chrome?.close());
try {
  // Any free port but 5199, where the real runs live. Its own cache, so a dev server that is running is left alone.
  server = await createServer({ cacheDir: 'node_modules/.vite-smoke', logLevel: 'error', server: { port: 0, hmr: false, watch: null, forwardConsole: false } });
  await server.listen();
  const { port } = server.httpServer.address();
  assert.notEqual(port, 5199);

  // An empty path means a new profile that is deleted on close.
  const binary = process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' };
  chrome = await chromium.launchPersistentContext('', {
    ...binary,
    args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
    handleSIGINT: false, // Playwright's own handler leaves the profile behind.
  });
  const page = chrome.pages()[0];
  const errors = [];
  page.on('pageerror', ({ message }) => {
    if (errors.includes(message)) return;
    errors.push(message);
    say(`Page error: ${message}`);
  });
  say(`Chrome ${chrome.browser().version()}, app on port ${port}`);

  await page.goto(`http://localhost:${port}/`);
  await page.locator('.recipes a').first().click();
  await page.getByRole('button', { name: 'Record' }).waitFor();
  const title = await page.locator('h1').innerText();
  const steps = await page.locator('.steps p').allInnerTexts();
  assert(steps.length > 0, 'The recipe has no splits.');
  say(`Picked ${title}, ${steps.length} splits`);

  const record = page.getByRole('button', { name: 'Record' });
  const start = page.locator('button:enabled', { hasText: 'Start' }); // Off until the camera is live.
  const savedRuns = async (count) => {
    for (let i = 0; i < 20 && (await page.evaluate(readSaved)).runs.length !== count; i++) await page.waitForTimeout(100);
    assert.equal((await page.evaluate(readSaved)).runs.length, count, `Expected ${count} saved runs.`);
  };
  await record.click();
  await start.waitFor();
  await page.reload();
  await start.waitFor();
  await savedRuns(1);
  await page.goBack();
  await record.waitFor();
  await savedRuns(0);
  say('A run that never started survives a reload, and is gone after Back');

  await record.click();
  await start.waitFor();
  await page.keyboard.press('Space');
  say('Camera on, clock started');

  for (const [i, step] of steps.entries()) {
    if (i === 1) await page.evaluate(breakRunSaves);
    await page.locator('.how', { hasText: step }).waitFor({ timeout: 5000 });
    await page.waitForTimeout(800); // The app ignores splits closer than 700 ms.
    await page.getByRole('button', { name: /^(Split|Finish) space/ }).click();
    if (i !== 1) continue;
    const warning = page.getByText('Your splits aren’t saving');
    await warning.waitFor({ timeout: 5000 });
    await page.waitForTimeout(1500); // Long enough for a few pictures to save.
    assert(await warning.isVisible(), 'A saved picture hid the warning about an unsaved split.');
    await page.evaluate(() => window.fixRunSaves());
    await warning.waitFor({ state: 'hidden', timeout: 5000 });
    assert.equal((await page.evaluate(readSaved)).runs[0].splits.length, 2, 'The split was not saved again.');
    say('A split that could not save kept its warning, then saved by itself');
  }
  await page.getByText('Show the plate').waitFor({ timeout: 5000 });
  say('Every split hit, filming the plate');

  await page.waitForURL(/#\/clip\//, { timeout: 15_000 });
  const heading = await page.locator('h1').innerText();
  assert(heading.startsWith(`${title} in 0:`), `The clip screen says "${heading}".`);
  say(`Clip screen: ${heading}`);

  const saved = await page.evaluate(readSaved);
  assert.equal(saved.runs.length, 1, 'Expected one saved run.');
  const { splits } = saved.runs[0];
  assert.equal(splits.length, steps.length, 'Not every split was saved.');
  assert(splits.every((ms, i) => ms - (splits[i - 1] ?? 0) >= 700), `Odd split times: ${splits}`);
  // Two pictures a second until 6 s after the last split. Half of that allows for a slow machine.
  const finalS = splits.at(-1) / 1000;
  assert(saved.frames > finalS + 6, `Only ${saved.frames} pictures saved in ${Math.round(finalS + 6)} s.`);
  assert.deepEqual(saved.size, [960, 540], 'The last picture is the wrong size.');
  say(`Saved: ${splits.length} splits, ${saved.frames} pictures`);

  const missing = skipExport ? [] : await page.evaluate(missingEncoders);
  if (!skipExport && !missing.length) {
    await page.locator('.clip video, .clip .problem').waitFor({ timeout: 3 * 60_000 });
    const problem = page.locator('.clip .problem');
    if (await problem.count()) assert.fail(`The clip failed: ${await problem.innerText()}`);
    const clip = await page.locator('.clip video').evaluate(playClip);
    assert.deepEqual([clip.width, clip.height], [1280, 720], 'The clip is the wrong size.');
    // 3 s of intro, the whole run because it was short, 6 s of ending.
    assert(Math.abs(clip.seconds - (finalS + 9)) < 0.5, `The clip is ${clip.seconds} s, expected about ${finalS + 9} s.`);
    // The sound alone can make a clip look long enough.
    assert(clip.lastPictureS > clip.seconds - 0.5, `The picture stops at ${clip.lastPictureS} s of ${clip.seconds} s.`);
    say(`Clip plays to the end: ${clip.seconds.toFixed(1)} s, ${clip.width}x${clip.height}`);
  }

  await page.reload();
  await page.getByRole('heading', { name: heading, exact: true }).waitFor();
  await page.getByRole('link', { name: 'All recipes' }).click();
  await page.locator('.runs a', { hasText: title }).waitFor();
  assert.deepEqual((await page.evaluate(readSaved)).runs, saved.runs, 'The reload changed the saved run.');
  say('Reloaded, the run is still there');

  await page.goBack(); // To the clip.
  await page.getByRole('heading', { name: heading, exact: true }).waitFor();
  await page.goBack();
  await record.waitFor({ timeout: 5000 });
  await page.waitForTimeout(1000); // Long enough to be bounced back to the clip.
  assert(await record.isVisible(), 'Back from the clip did not stay on the recipe.');
  say('Back from the clip goes to the recipe');

  assert(!errors.length, 'The page threw errors, see above.');
  if (missing.length) {
    code = 2;
    say(`NOT CHECKED: the clip export. This Chrome has no ${missing.join(' or ')} encoder. Everything before it works.`);
  } else say(skipExport ? 'OK, but the clip export was skipped (--no-export)' : 'OK');
} catch (error) {
  code = 1;
  say(`FAILED: ${error.message}`);
} finally {
  clearTimeout(tooLong);
  await chrome?.close();
  await server?.close();
}
process.exit(code);

// The rest runs inside the page.

async function readSaved() {
  const wait = (request) => new Promise((resolve, reject) => { request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
  const db = await wait(indexedDB.open('dinner-speedrun-clips'));
  const tx = db.transaction(['runs', 'frames']);
  const [runs, pictures] = await Promise.all([wait(tx.objectStore('runs').getAll()), wait(tx.objectStore('frames').getAll())]);
  db.close();
  const last = pictures.length ? await createImageBitmap(pictures.at(-1)) : null;
  return { runs, frames: pictures.length, size: last && [last.width, last.height] };
}

/** Like a full disk, but only for runs. Pictures keep saving. */
function breakRunSaves() {
  const { put } = IDBObjectStore.prototype;
  IDBObjectStore.prototype.put = function (...args) {
    if (this.name === 'runs') throw new DOMException('Full', 'QuotaExceededError');
    return put.apply(this, args);
  };
  window.fixRunSaves = () => { IDBObjectStore.prototype.put = put; };
}

async function missingEncoders() {
  const video = await VideoEncoder.isConfigSupported({ codec: 'avc1.64001f', width: 1280, height: 720, bitrate: 1_500_000 });
  const audio = await AudioEncoder.isConfigSupported({ codec: 'mp4a.40.2', sampleRate: 44_100, numberOfChannels: 1, bitrate: 128_000 });
  return [!video.supported && 'H.264', !audio.supported && 'AAC'].filter(Boolean);
}

async function playClip(video) {
  let lastPictureS = 0;
  const onPicture = (_, { mediaTime }) => { lastPictureS = mediaTime; video.requestVideoFrameCallback(onPicture); };
  video.requestVideoFrameCallback(onPicture);
  video.muted = true; // Chrome blocks autoplay with sound.
  video.loop = false;
  video.currentTime = video.duration - 2;
  await video.play();
  await new Promise((resolve, reject) => { video.onended = resolve; video.onerror = () => reject(new Error(video.error.message)); });
  return { seconds: video.duration, lastPictureS, width: video.videoWidth, height: video.videoHeight };
}
