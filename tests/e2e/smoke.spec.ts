import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { expect, test } from '@playwright/test';

const media = fs.mkdtempSync(path.join(os.tmpdir(), 'bee-e2e-media-'));
const ffmpeg = (args: string[]) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...args]);

test.beforeAll(() => {
  ffmpeg(['-f', 'lavfi', '-i', 'sine=frequency=220:duration=10', '-af', 'volume=0.05', '-ar', '48000', '-ac', '2', '-metadata', 'title=Smoke Song', '-metadata', 'artist=Bee Tween', path.join(media, 'smoke.wav')]);
  ffmpeg(['-f', 'lavfi', '-i', 'color=c=0x3b2a1e:s=1280x720:d=1', '-frames:v', '1', path.join(media, 'bg.jpg')]);
});

test('quick create, edit lyrics, tap sync, preview render', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByText('Bee Tween', { exact: false }).first()).toBeVisible();

  // Quick Create with audio + image.
  await page.locator('input[type=file]').first().setInputFiles([path.join(media, 'smoke.wav'), path.join(media, 'bg.jpg')]);
  await page.waitForURL(/\/studio\//, { timeout: 60_000 });
  await expect(page.getByRole('button', { name: /Export/ })).toBeVisible();
  // The title comes from the audio file's tags.
  await expect(page.getByText('Smoke Song').first()).toBeVisible();
  await page.screenshot({ path: 'test-results/studio-empty.png' });

  // Paste lyrics as text and take them over.
  // Without lyrics the panel opens in text mode.
  await page.getByPlaceholder(/\[Verse 1\]/).fill('[Verse]\nFirst line of the song\nSecond line arrives\n[Chorus]\nThird line sings');
  await page.getByRole('button', { name: 'Übernehmen' }).click();
  await expect(page.getByText('First line of the song')).toBeVisible();
  await expect(page.getByText('ohne Zeit').first()).toBeVisible();

  // Tap sync: three taps while seeking the playhead with the keyboard.
  await page.getByRole('button', { name: /Tap/ }).click();
  await expect(page.getByText('Tap-Sync')).toBeVisible();
  for (let i = 0; i < 3; i++) {
    await page.keyboard.press('Shift+ArrowRight');
    await page.keyboard.press('Shift+ArrowRight');
    await page.keyboard.press('Enter');
  }
  await page.getByRole('button', { name: 'Fertig' }).click();
  await expect(page.getByText('ohne Zeit')).toHaveCount(0);
  await page.screenshot({ path: 'test-results/studio-synced.png' });

  // Comparison view: a second player with another template, then close it again.
  await page.getByRole('button', { name: 'Vergleich', exact: true }).click();
  await expect(page.getByText('A · aktuelles Design')).toBeVisible();
  await page.waitForTimeout(1500);
  await page.screenshot({ path: 'test-results/studio-compare.png' });
  await page.locator('button[title="Vergleich schließen"]').click();

  // Export dialog: preflight runs, start a quick preview of the first profile.
  await page.getByRole('button', { name: /^Export$/ }).click();
  await expect(page.getByText('Prüfung')).toBeVisible();
  await page.getByRole('button', { name: 'Schnelle Vorschau' }).click();
  await expect(page.getByText('Warteschlange', { exact: true })).toBeVisible();
  await expect(page.getByText(/Render: .*Vorschau/).first()).toBeVisible();
  await expect
    .poll(
      async () => {
        const r = await page.request.get('/api/jobs');
        const { jobs } = (await r.json()) as { jobs: { type: string; status: string; error?: string; result?: { file?: string } }[] };
        const job = jobs.find((j) => j.type === 'render');
        if (job?.status === 'failed') throw new Error(job.error);
        return job?.status === 'done' ? job.result?.file : undefined;
      },
      { timeout: 150_000, intervals: [2000] },
    )
    .toMatch(/preview-.*\.mp4$/);
  await page.screenshot({ path: 'test-results/studio-rendered.png' });
});
