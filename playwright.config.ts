import { defineConfig, devices } from '@playwright/test';

/**
 * Browser measurements of the built player (dist/cdn/v1.js). Run `pnpm build`
 * first. The tests serve their own page and a mock API through request
 * routing, so no server is needed.
 *
 * Every spec runs in Chromium. Three also run in Firefox and WebKit:
 * - the video and audio playback spec (video.spec.ts): playback differs by
 *   engine (native HLS or hls.js, codecs, full screen, picture in picture).
 *   Its global setup makes a tiny HLS package with ffmpeg (video-fixture.ts).
 * - the booking spec (booking.spec.ts): the form is a whole page's worth of
 *   layout, focus, dialog and form behaviour, which differs by engine too.
 * - the accessibility spec (aa.spec.ts): where the focus goes, what a status
 *   line says and what a narrow window cuts differ by engine as well.
 */
const EVERY_ENGINE = /(video|booking|aa)\.spec\.ts/;

export default defineConfig({
	testDir: 'tests/browser',
	forbidOnly: !!process.env.CI,
	reporter: process.env.CI ? [['list'], ['github']] : 'list',
	globalSetup: './tests/browser/video-fixture.ts',
	projects: [
		{ name: 'chromium', use: { ...devices['Desktop Chrome'] } },
		{ name: 'firefox', use: { ...devices['Desktop Firefox'] }, testMatch: EVERY_ENGINE },
		{ name: 'webkit', use: { ...devices['Desktop Safari'] }, testMatch: EVERY_ENGINE }
	]
});
