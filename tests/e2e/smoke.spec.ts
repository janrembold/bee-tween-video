import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { expect, test } from '@playwright/test';

const media = fs.mkdtempSync(path.join(os.tmpdir(), 'bee-e2e-media-'));
const ffmpeg = (...args: string[]) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...args]);

test.beforeAll(() => {
  ffmpeg('-f', 'lavfi', '-i', 'sine=frequency=220:duration=6', '-ac', '2', '-metadata', 'title=Smoke Song', path.join(media, 'smoke.wav'));
  ffmpeg('-f', 'lavfi', '-i', 'color=c=0x3b6a8e:s=1280x720', '-frames:v', '1', path.join(media, 'bg.jpg'));
  fs.writeFileSync(path.join(media, 'lyrics.lrc'), '[00:01.00]First line of the song\n[00:03.00]Second line arrives\n[00:05.00]');
});

test('from files to the finished video', async ({ page }) => {
  await page.goto('/');
  await page.locator('input[type=file]').setInputFiles(['smoke.wav', 'bg.jpg', 'lyrics.lrc'].map((f) => path.join(media, f)));
  await page.waitForURL(/\/songs\/smoke/);
  await expect(page.getByLabel('Songtitel')).toHaveValue('Smoke Song');

  // A click on a line shows that line in the picture, with the previous one above it.
  const picture = page.locator('.__remotion-player');
  await page.getByRole('button', { name: /Second line arrives/ }).click();
  await expect(picture.locator('[data-slot=current]')).toHaveText('Second line arrives');
  await expect(picture.locator('[data-slot=previous]')).toHaveText('First line of the song');
  await expect(page.locator('li[data-active=true]')).toContainText('Second line arrives');

  // "Jetzt" moves the first line to the current position.
  await page.getByRole('button', { name: /First line/ }).click();
  await page.locator('li', { hasText: 'Second line' }).hover();
  await page.locator('li', { hasText: 'Second line' }).getByRole('button', { name: 'Jetzt' }).click();
  await expect(page.locator('li', { hasText: 'Second line' })).toContainText('0:01');

  await page.getByLabel('Songtitel').fill('New Title');
  await page.getByLabel('Songtitel').press('Enter');
  await expect(picture.getByText('New Title')).toBeVisible();

  await page.getByRole('button', { name: 'Video erstellen' }).click();
  const link = page.getByRole('link', { name: 'Video herunterladen' });
  await expect(link).toBeVisible({ timeout: 150_000 });
  await expect(link).not.toContainText('vor den letzten');
  const res = await page.request.get((await link.getAttribute('href'))!);
  expect(res.headers()['content-type']).toBe('video/mp4');
});
