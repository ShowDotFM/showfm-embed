/**
 * Reads the pixels of a picture Playwright took (`page.screenshot()`), so a
 * test can measure what the screen shows and not what a canvas holds: the
 * browser fits a canvas to its box again before it draws it.
 */
import { inflateSync } from 'node:zlib';

export interface Picture {
	width: number;
	height: number;
	/** Red, green and blue of the pixel at `x`, `y`. */
	at(x: number, y: number): [number, number, number];
}

/** An 8-bit PNG, with or without alpha, not interlaced: what Playwright writes. */
export function readPng(png: Buffer): Picture {
	let width = 0;
	let height = 0;
	let channels = 0;
	const parts: Buffer[] = [];
	for (let at = 8; at < png.length;) {
		const length = png.readUInt32BE(at);
		const name = png.toString('latin1', at + 4, at + 8);
		const body = png.subarray(at + 8, at + 8 + length);
		if (name === 'IHDR') {
			width = body.readUInt32BE(0);
			height = body.readUInt32BE(4);
			channels = body[9] === 6 ? 4 : body[9] === 2 ? 3 : 0;
			if (body[8] !== 8 || !channels || body[12]) throw new Error('not a picture this reads');
		}
		if (name === 'IDAT') parts.push(body);
		at += 12 + length;
	}
	const stride = width * channels;
	const packed = inflateSync(Buffer.concat(parts));
	const data = Buffer.alloc(stride * height);
	for (let y = 0; y < height; y++) {
		const filter = packed[y * (stride + 1)];
		for (let x = 0; x < stride; x++) {
			const left = x >= channels ? data[y * stride + x - channels] : 0;
			const up = y ? data[(y - 1) * stride + x] : 0;
			const corner = x >= channels && y ? data[(y - 1) * stride + x - channels] : 0;
			let guess = 0;
			if (filter === 1) guess = left;
			else if (filter === 2) guess = up;
			else if (filter === 3) guess = (left + up) >> 1;
			else if (filter === 4) {
				const base = left + up - corner;
				const [a, b, c] = [left, up, corner].map((value) => Math.abs(base - value));
				guess = a <= b && a <= c ? left : b <= c ? up : corner;
			}
			data[y * stride + x] = (packed[y * (stride + 1) + 1 + x] + guess) & 255;
		}
	}
	return {
		width,
		height,
		at: (x, y) => {
			const start = y * stride + x * channels;
			return [data[start], data[start + 1], data[start + 2]];
		}
	};
}
