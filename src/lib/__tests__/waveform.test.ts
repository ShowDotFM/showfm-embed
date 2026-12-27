/**
 * Waveform scrubber visuals: deterministic seeded peaks (same episode → same
 * waveform on every load) and a crash-free draw path where canvas 2D contexts
 * don't exist (jsdom) — the visual layer must never break seeking.
 */
import { describe, expect, it, vi } from 'vitest';
import { drawWave, genPeaks } from '../waveform';

describe('genPeaks', () => {
	it('is deterministic for the same seed and differs across seeds', () => {
		const a1 = genPeaks('episode-1');
		const a2 = genPeaks('episode-1');
		const b = genPeaks('episode-2');
		expect(a1).toEqual(a2);
		expect(a1).not.toEqual(b);
	});

	it('produces the requested count within the 0.09..1 range', () => {
		const peaks = genPeaks('seed', 220);
		expect(peaks).toHaveLength(220);
		expect(Math.min(...peaks)).toBeGreaterThanOrEqual(0.09);
		expect(Math.max(...peaks)).toBeLessThanOrEqual(1);
	});
});

describe('drawWave', () => {
	function canvasStub(width: number, height: number): HTMLCanvasElement {
		const canvas = document.createElement('canvas');
		Object.defineProperty(canvas, 'clientWidth', { value: width });
		Object.defineProperty(canvas, 'clientHeight', { value: height });
		return canvas;
	}

	const options = {
		progress: 0.5,
		played: '#7E22CE',
		track: '#DBD8E3',
		knobRing: '#ffffff',
		compact: false,
		wave: true,
		peaks: genPeaks('seed')
	};

	it('does not throw when the 2D context is unavailable (jsdom)', () => {
		expect(() => drawWave(canvasStub(560, 46), options)).not.toThrow();
	});

	/** A canvas whose context records each filled rectangle with its colour. */
	function recorded(width: number, height: number) {
		const canvas = canvasStub(width, height);
		const rects: { colour: string; x: number; y: number; w: number; h: number }[] = [];
		const context = {
			fillStyle: '',
			strokeStyle: '',
			lineWidth: 0,
			fillRect(x: number, y: number, w: number, h: number) {
				rects.push({ colour: String(this.fillStyle), x, y, w, h });
			},
			setTransform() {},
			clearRect() {},
			beginPath() {},
			moveTo() {},
			lineTo() {},
			arcTo() {},
			arc() {},
			quadraticCurveTo() {},
			roundRect() {},
			closePath() {},
			fill() {},
			stroke() {}
		};
		canvas.getContext = (() => context) as unknown as HTMLCanvasElement['getContext'];
		return { canvas, rects };
	}

	it.each([
		['the waveform', true],
		['the plain bar', false]
	])(
		'draws the track line from end to end of %s, its played part in the played colour',
		(_, wave) => {
			const { canvas, rects } = recorded(560, 46);
			drawWave(canvas, { ...options, wave, line: '#8f8d96' });
			// One pixel tall, on a whole pixel, in the middle.
			expect(rects).toEqual([
				{ colour: '#8f8d96', x: 0, y: 22, w: 560, h: 1 },
				{ colour: '#7E22CE', x: 0, y: 22, w: 280, h: 1 }
			]);
		}
	);

	it('draws the whole line in its own colour before anything has played', () => {
		const { canvas, rects } = recorded(300, 26);
		drawWave(canvas, { ...options, progress: 0, line: '#8f8d96' });
		expect(rects[0]).toEqual({ colour: '#8f8d96', x: 0, y: 12, w: 300, h: 1 });
		expect(rects[1].w).toBe(0);
	});

	it.each([
		[1, 1],
		[1.1, 2],
		[1.25, 2],
		[1.5, 2],
		[1.75, 2],
		[2, 2],
		[2.5, 3],
		[3, 3]
	])(
		'lays the line on whole device pixels at %s device pixels a pixel, %s of them tall',
		(ratio, tall) => {
			vi.stubGlobal('devicePixelRatio', ratio);
			for (const [width, height] of [
				[560, 46],
				[300, 26],
				[288, 31]
			]) {
				const { canvas, rects } = recorded(width, height);
				drawWave(canvas, { ...options, line: '#8f8d96' });
				expect(rects).toHaveLength(2);
				for (const rect of rects) {
					// In device pixels: a whole row to start on, a whole number of rows tall.
					expect(Math.abs(rect.y * ratio - Math.round(rect.y * ratio))).toBeLessThan(1e-9);
					expect(Math.abs(rect.h * ratio - Math.round(rect.h * ratio))).toBeLessThan(1e-9);
					expect(Math.round(rect.h * ratio)).toBe(tall);
					// Still in the middle: within a pixel of where it was.
					expect(Math.abs(rect.y - Math.floor((height - 1) / 2))).toBeLessThan(1);
				}
			}
			vi.unstubAllGlobals();
		}
	);

	it('draws no line without the option', () => {
		const { canvas, rects } = recorded(560, 46);
		drawWave(canvas, options);
		expect(rects).toEqual([]);
	});

	it('does not throw for zero-size canvases or the bar fallback', () => {
		expect(() => drawWave(canvasStub(0, 0), options)).not.toThrow();
		expect(() => drawWave(canvasStub(300, 26), { ...options, wave: false })).not.toThrow();
	});
});
