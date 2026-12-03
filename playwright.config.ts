import { defineConfig, devices } from '@playwright/test';

/**
 * Browser measurements of the built player (dist/cdn/v1.js). Run `pnpm build`
 * first. The tests serve their own page and a mock API through request
 * routing, so no server is needed.
 *
 * Every spec runs in Chromium. The video and audio playback spec
 * (video.spec.ts) also runs in Firefox and WebKit: playback differs by
 * engine (native HLS or hls.js, codecs, full screen, picture in picture).
 * Its global setup makes a tiny HLS package with ffmpeg (video-fixture.ts).
 */
export default defineConfig({
	testDir: 'tests/browser',
	forbidOnly: !!process.env.CI,
	reporter: process.env.CI ? [['list'], ['github']] : 'list',
	globalSetup: './tests/browser/video-fixture.ts',
	projects: [
		{ name: 'chromium', use: { ...devices['Desktop Chrome'] } },
		{ name: 'firefox', use: { ...devices['Desktop Firefox'] }, testMatch: /video\.spec\.ts/ },
		{ name: 'webkit', use: { ...devices['Desktop Safari'] }, testMatch: /video\.spec\.ts/ }
	]
});
