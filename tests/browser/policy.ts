/**
 * Test pages under a real Content Security Policy, and what is read from
 * them to tell that the elements are drawn as they are with no policy.
 *
 * A policy is a response header of the page, as on a real site. `{own}` in
 * a policy stands for the page's own inline styles, by their hashes: each
 * <style> element and each style attribute of the page's markup. Nothing an
 * element adds as an inline style is among them, so the browser refuses
 * every <style> element and style attribute the package makes, and reports
 * each one.
 *
 * The projects whose name ends "-strict" (playwright.config.ts) serve every
 * page of the specs they run with STRICT, the strictest policy on styles a
 * page can have and still be itself.
 */
import { createHash } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';

/** Style files of the page's own origin, and the page's own inline styles. Nothing else. */
export const STRICT = "style-src 'self' {own}";
export const NONCE = 'n0nceForStyles';
/** As STRICT, and inline styles that carry the nonce. */
export const WITH_NONCE = `style-src 'self' 'nonce-${NONCE}' {own}`;

const hash = (text: string) => `'sha256-${createHash('sha256').update(text).digest('base64')}'`;

/** The hashes of the inline styles in `html`, as source expressions. */
export function ownStyles(html: string): string {
	const own = new Set<string>();
	for (const [, css] of html.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/g)) own.add(hash(css));
	for (const [, , value] of html.matchAll(/\sstyle=(["'])([\s\S]*?)\1/g)) own.add(hash(value));
	return ["'unsafe-hashes'", ...own].join(' ');
}

/** Whether this test runs in a project that serves every page with STRICT. */
export const strictProject = () => test.info().project.name.endsWith('-strict');

/** The response headers of a test page: the policy the test asked for, and the project's. */
export function pageHeaders(html: string, csp?: string): Record<string, string> {
	const policies = [csp, strictProject() ? STRICT : undefined]
		.filter((policy): policy is string => !!policy)
		.map((policy) => policy.replaceAll('{own}', ownStyles(html)));
	return policies.length ? { 'content-security-policy': policies.join(', ') } : {};
}

/**
 * From now on the page keeps what its policy refuses of styles. Call it
 * before the page is opened. Returns what reads them: one line for each,
 * "style-src-elem inline" or "style-src-attr inline".
 */
export async function styleViolations(page: Page): Promise<() => Promise<string[]>> {
	await page.addInitScript(() => {
		const refused: string[] = ((window as unknown as { refused: string[] }).refused = []);
		document.addEventListener('securitypolicyviolation', (event) => {
			if (event.effectiveDirective.startsWith('style-src'))
				refused.push(`${event.effectiveDirective} ${event.blockedURI}`);
		});
	});
	return async () => {
		// A violation is reported in a task of its own, after what caused it.
		await page.evaluate(() => new Promise((done) => setTimeout(done, 50)));
		return page.evaluate(() => (window as unknown as { refused: string[] }).refused);
	};
}

/**
 * Makes the page's browser one without constructed style sheets, as
 * Firefox before 101 and Safari before 16.4 are. Call it before the page is
 * opened.
 */
export const withoutConstructedSheets = (page: Page) =>
	page.addInitScript(() => {
		for (const owner of [Document.prototype, ShadowRoot.prototype])
			delete (owner as unknown as { adoptedStyleSheets?: unknown }).adoptedStyleSheets;
	});

const DRAWN = [
	'display',
	'position',
	'visibility',
	'color',
	'background-color',
	'font-family',
	'font-size',
	'font-weight',
	'line-height',
	'text-align',
	'white-space',
	'margin-top',
	'margin-right',
	'margin-bottom',
	'margin-left',
	'padding-top',
	'padding-right',
	'padding-bottom',
	'padding-left',
	'border-top-width',
	'border-top-style',
	'border-top-color',
	'border-top-left-radius',
	'outline-style',
	'overflow-x',
	'flex-direction',
	'align-items',
	'justify-content',
	'column-gap',
	'box-shadow',
	'cursor'
];

/**
 * How every element of the page is drawn, inside every shadow root: what it
 * is, the computed styles that say how it looks, and its size. Two pages
 * drawn alike give the same lines. <style> elements are left out, so a page
 * styled by adopted sheets and one styled by <style> elements can be alike.
 * `except` is a selector for what moves by itself (a progress line).
 *
 * A transition in flight (the booking card's width, a button's colour)
 * would be read part of the way, so the page is read until two readings
 * 150ms apart are the same. A transition that still waits for its first
 * frame reads as its start for as long as no frame comes, and two readings
 * could be the same there: so each reading first waits for the transitions
 * under way to end, for two seconds at most.
 */
export async function drawn(page: Page, except = 'style'): Promise<string[]> {
	let last = await read(page, except);
	for (let reading = 0; reading < 20; reading++) {
		await page.waitForTimeout(150);
		const next = await read(page, except);
		if (next.join('\n') === last.join('\n')) break;
		last = next;
	}
	return last;
}

const read = (page: Page, except: string) =>
	page.evaluate(
		async ([properties, except]) => {
			// A font that arrives later would change a size between two readings.
			await document.fonts.ready;
			const roots: (Document | ShadowRoot)[] = [document];
			for (const root of roots)
				for (const element of root.querySelectorAll('*'))
					if (element.shadowRoot) roots.push(element.shadowRoot);
			await Promise.race([
				Promise.all(
					roots
						.flatMap((root) => root.getAnimations())
						.filter((animation) => animation instanceof CSSTransition)
						.map((animation) => animation.finished.catch(() => {}))
				),
				new Promise((done) => setTimeout(done, 2000))
			]);
			const lines: string[] = [];
			const walk = (root: ParentNode, path: string) => {
				let index = 0;
				for (const element of root.querySelectorAll('*')) {
					if (['style', 'script', 'link', 'meta', 'title'].includes(element.localName)) continue;
					const at = `${path}/${element.localName}[${index++}]`;
					if (element.matches(except)) continue;
					const style = getComputedStyle(element);
					const box = element.getBoundingClientRect();
					lines.push(
						`${at} ${element.getAttribute('class') ?? ''} | ${properties
							.map((property) => style.getPropertyValue(property))
							.join(' | ')} | ${Math.round(box.width)}x${Math.round(box.height)}`
					);
					if (element.shadowRoot) walk(element.shadowRoot, at);
				}
			};
			walk(document.body, '');
			return lines;
		},
		[DRAWN, except] as const
	);

/**
 * The CSS of every shadow root of the page, in the order the cascade takes
 * it: the root's <style> elements in tree order, then its adopted sheets.
 * Each piece is the text of its rules as the browser holds them.
 */
export const sheetsInOrder = (page: Page) =>
	page.evaluate(() => {
		const text = (sheet: CSSStyleSheet | null) =>
			sheet ? [...sheet.cssRules].map((rule) => rule.cssText).join('\n') : 'refused';
		const roots: { root: string; elements: number; adopted: number; css: string[] }[] = [];
		const walk = (root: ParentNode, path: string) => {
			for (const element of root.querySelectorAll('*')) {
				const shadow = element.shadowRoot;
				if (!shadow) continue;
				const at = `${path}/${element.localName}${element.className ? `.${element.className}` : ''}`;
				const elements = [...shadow.querySelectorAll('style')].map((style) => text(style.sheet));
				const adopted = [...(shadow.adoptedStyleSheets ?? [])].map(text);
				roots.push({
					root: at,
					elements: elements.length,
					adopted: adopted.length,
					css: [...elements, ...adopted]
				});
				walk(shadow, at);
			}
		};
		walk(document, '');
		return roots;
	});

/** What a page under test is served with. */
export interface Served {
	/** The page's Content-Security-Policy header. */
	csp?: string;
	/** The nonce for the element script's own tag. */
	nonce?: string;
}

/** The `nonce` attribute for a script tag, or nothing. */
export const nonceAttribute = ({ nonce }: Served) => (nonce ? ` nonce="${nonce}"` : '');

/**
 * Three tests for one element in one state. `visit` opens a page with the
 * element in that state, served as it is told.
 *
 * - Under STRICT the element is drawn as it is with no policy, and the
 *   browser refuses nothing of it.
 * - In a browser without constructed sheets, with a nonce on the script's
 *   tag and in the policy, the same.
 * - With no policy, the adopted sheets of each shadow root are the CSS of
 *   the <style> elements a browser without constructed sheets is given, in
 *   the same order: the cascade inside each root is as it was.
 */
export function underPolicies(
	name: string,
	visit: (page: Page, served: Served) => Promise<void>,
	except?: string
) {
	test.describe(`${name}, and a page's policy on styles`, () => {
		test.skip(() => strictProject(), 'these tests serve their own policies');

		test('is drawn under a policy that allows no inline style as it is with none', async ({
			page,
			context
		}) => {
			await visit(page, {});
			const strict = await context.newPage();
			await strict.setViewportSize(page.viewportSize()!);
			const refused = await styleViolations(strict);
			await visit(strict, { csp: STRICT });
			expect(await refused()).toEqual([]);
			expect(await drawn(strict, except)).toEqual(await drawn(page, except));
		});

		test('is drawn in a browser without constructed sheets, by the nonce of its script, as it is with no policy', async ({
			page,
			context
		}) => {
			await withoutConstructedSheets(page);
			await visit(page, {});
			const strict = await context.newPage();
			await strict.setViewportSize(page.viewportSize()!);
			await withoutConstructedSheets(strict);
			const refused = await styleViolations(strict);
			await visit(strict, { csp: WITH_NONCE, nonce: NONCE });
			expect(await refused()).toEqual([]);
			expect(await drawn(strict, except)).toEqual(await drawn(page, except));
		});

		test('adopts the CSS a browser without constructed sheets is given as <style> elements, in the same order', async ({
			page,
			context
		}) => {
			await visit(page, {});
			const older = await context.newPage();
			await older.setViewportSize(page.viewportSize()!);
			await withoutConstructedSheets(older);
			await visit(older, {});
			const [adopted, elements] = [await sheetsInOrder(page), await sheetsInOrder(older)];
			expect(adopted.length).toBeGreaterThan(0);
			// Every root goes one way: all adopted, or all <style> elements.
			expect(adopted.map((root) => [root.root, root.elements])).toEqual(
				adopted.map((root) => [root.root, 0])
			);
			expect(elements.map((root) => [root.root, root.adopted])).toEqual(
				elements.map((root) => [root.root, 0])
			);
			expect(adopted.map((root) => [root.root, root.css])).toEqual(
				elements.map((root) => [root.root, root.css])
			);
		});
	});
}
