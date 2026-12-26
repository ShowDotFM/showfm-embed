/**
 * Playwright's global setup for tests/browser/video.spec.ts. Makes, once per
 * run and nothing committed:
 *
 * - a tiny HLS package with ffmpeg: six seconds of a test pattern and a
 *   tone, in two renditions (360p and 180p, H.264 and AAC, two-second
 *   segments), a WebVTT subtitle playlist in a SUBTITLES group, and the
 *   master playlist naming them, as the show.fm packager lays one out;
 * - the episode's MP3 (the same tone), for the fall back;
 * - a page bundle of PlayerCore from the Svelte source, for the fluid
 *   layout, which only `@showfm/embed/svelte` offers (the elements are
 *   always fixed);
 * - a page bundle of BookingForm from the Svelte source, for
 *   tests/browser/booking.spec.ts: only the Svelte entry takes the link's
 *   data from the page.
 *
 * Generated media only: no real episode is ever used.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
/** Where the fixture is made: under node_modules, so nothing is committed. */
export const VIDEO_FIXTURE = resolve(ROOT, 'node_modules/.cache/showfm-video-fixture');
export const SECONDS = 6;

/** The AAC encoder's delay: 1024 samples at 44.1 kHz, in seconds. */
const AAC_DELAY = String(1024 / 44_100);
/**
 * Written to the marker once the fixture is made. Raise it whenever the
 * fixture changes, so a cached one from before is made again.
 */
const FIXTURE_VERSION = '2';

const RENDITIONS = [
	{ name: '360', width: 640, height: 360, bitrate: 800_000 },
	{ name: '180', width: 320, height: 180, bitrate: 300_000 }
];

function ffmpeg(args: string[]) {
	execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args], {
		stdio: 'inherit'
	});
}

function makePackage(dir: string) {
	for (const rendition of RENDITIONS) {
		const out = resolve(dir, rendition.name);
		mkdirSync(out, { recursive: true });
		ffmpeg([
			'-f',
			'lavfi',
			'-i',
			`testsrc2=size=${rendition.width}x${rendition.height}:rate=24`,
			// The tone starts AAC_DELAY late, so its encoder delay lands at
			// zero with the first frame and both tracks start together. Left
			// 23 ms apart, hls.js seeks over the gap as playback starts, and
			// Linux WebKit's media pipeline (GStreamer, which Playwright's
			// WebKit plays MSE through) can deadlock on that seek, hanging
			// the page for good.
			'-itsoffset',
			AAC_DELAY,
			'-f',
			'lavfi',
			'-i',
			'sine=frequency=440:sample_rate=44100',
			'-t',
			String(SECONDS),
			'-c:v',
			'libx264',
			'-profile:v',
			'baseline',
			'-pix_fmt',
			'yuv420p',
			'-g',
			'48',
			'-keyint_min',
			'48',
			'-sc_threshold',
			'0',
			'-b:v',
			String(rendition.bitrate),
			'-c:a',
			'aac',
			'-b:a',
			'64k',
			'-f',
			'hls',
			'-hls_time',
			'2',
			'-hls_playlist_type',
			'vod',
			'-hls_segment_filename',
			resolve(out, 'seg%d.ts'),
			resolve(out, 'index.m3u8')
		]);
	}
	mkdirSync(resolve(dir, 'subs'), { recursive: true });
	writeFileSync(
		resolve(dir, 'subs/0.vtt'),
		'WEBVTT\nX-TIMESTAMP-MAP=MPEGTS:0,LOCAL:00:00:00.000\n\n00:00:00.000 --> 00:00:10.000\nThe test signal, captioned.\n'
	);
	writeFileSync(
		resolve(dir, 'subs/index.m3u8'),
		[
			'#EXTM3U',
			'#EXT-X-VERSION:3',
			`#EXT-X-TARGETDURATION:${SECONDS}`,
			'#EXT-X-PLAYLIST-TYPE:VOD',
			`#EXTINF:${SECONDS}.000,`,
			'0.vtt',
			'#EXT-X-ENDLIST',
			''
		].join('\n')
	);
	writeFileSync(
		resolve(dir, 'master.m3u8'),
		[
			'#EXTM3U',
			'#EXT-X-VERSION:3',
			'#EXT-X-MEDIA:TYPE=SUBTITLES,GROUP-ID="subs",NAME="English",LANGUAGE="en",DEFAULT=NO,AUTOSELECT=NO,URI="subs/index.m3u8"',
			...RENDITIONS.flatMap((rendition) => [
				`#EXT-X-STREAM-INF:BANDWIDTH=${rendition.bitrate + 64_000},RESOLUTION=${rendition.width}x${rendition.height},CODECS="avc1.42c01e,mp4a.40.2",SUBTITLES="subs"`,
				`${rendition.name}/index.m3u8`
			]),
			''
		].join('\n')
	);
	ffmpeg([
		'-f',
		'lavfi',
		'-i',
		'sine=frequency=440:sample_rate=44100',
		'-t',
		String(SECONDS),
		'-c:a',
		'libmp3lame',
		'-b:a',
		'64k',
		resolve(dir, 'audio.mp3')
	]);
	// A 16:9 poster frame.
	ffmpeg([
		'-f',
		'lavfi',
		'-i',
		'testsrc2=size=640x360:rate=1',
		'-frames:v',
		'1',
		resolve(dir, 'poster.jpg')
	]);
}

/** A page bundle of one harness, as `<folder>/harness.js`. */
async function bundleHarness(
	dir: string,
	entry: string,
	folder: string,
	css: 'injected' | 'external' = 'injected'
) {
	const { build } = await import('vite');
	const { svelte } = await import('@sveltejs/vite-plugin-svelte');
	await build({
		configFile: false,
		logLevel: 'warn',
		root: ROOT,
		// The components carry their CSS, as an app's bundler would add it; or
		// it goes in a file beside the script (harness.css), as in an app whose
		// pages allow no inline styles.
		plugins: [
			svelte({
				configFile: resolve(ROOT, 'svelte.config.js'),
				compilerOptions: { css }
			})
		],
		resolve: { conditions: ['browser'] },
		build: {
			outDir: resolve(dir, folder),
			emptyOutDir: true,
			minify: false,
			lib: {
				entry: resolve(ROOT, 'tests/browser', entry),
				formats: ['es'],
				fileName: () => 'harness.js',
				cssFileName: 'harness'
			}
		}
	});
}

export default async function globalSetup() {
	const marker = resolve(VIDEO_FIXTURE, 'ready');
	if (!existsSync(marker) || readFileSync(marker, 'utf8') !== FIXTURE_VERSION) {
		rmSync(VIDEO_FIXTURE, { recursive: true, force: true });
		mkdirSync(VIDEO_FIXTURE, { recursive: true });
		makePackage(VIDEO_FIXTURE);
		writeFileSync(marker, FIXTURE_VERSION);
	}
	// The harnesses follow the source, so they are built on every run.
	await bundleHarness(VIDEO_FIXTURE, 'video-harness.svelte.ts', 'harness');
	await bundleHarness(VIDEO_FIXTURE, 'booking-form-harness.svelte.ts', 'booking-harness');
	await bundleHarness(VIDEO_FIXTURE, 'styles-harness.svelte.ts', 'styles-harness', 'external');
}
