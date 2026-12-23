<!--
	The booking form's icons: line drawings on a 24 by 24 grid, in the text
	colour. Each is decoration beside words, so it is hidden from assistive
	technology.
-->
<script lang="ts" module>
	const PATHS = {
		clock: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M12 7v5l3 2',
		video: 'M3 7h11v10H3zM14 11l7-4v10l-7-4',
		pin: 'M12 21s7-6.2 7-11a7 7 0 0 0-14 0c0 4.800 7 11 7 11M12 12.500a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5',
		globe:
			'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M3 12h18M12 3c2.500 2.500 3.800 5.500 3.800 9s-1.300 6.500-3.800 9c-2.500-2.500-3.800-5.500-3.800-9s1.300-6.500 3.800-9',
		calendar: 'M4 6h16v15H4zM4 10h16M8 3v5M16 3v5',
		mail: 'M3 6h18v12H3zM3 7l9 7 9-7',
		down: 'M6 9l6 6 6-6',
		left: 'M15 6l-6 6 6 6',
		right: 'M9 6l6 6-6 6',
		check: 'M5 12.500l4.500 4.500L19 7.500',
		close: 'M6 6l12 12M18 6L6 18',
		plus: 'M12 5v14M5 12h14',
		link: 'M10 14a4 4 0 0 0 5.700 0l3-3a4 4 0 0 0-5.700-5.700l-1 1M14 10a4 4 0 0 0-5.700 0l-3 3a4 4 0 0 0 5.700 5.700l1-1',
		spark: 'M12 3l2 6 6 2-6 2-2 6-2-6-6-2 6-2zM19 3v4M17 5h4',
		search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14M20 20l-4-4',
		off: 'M4 6h16v15H4zM4 10h16M8 3v5M16 3v5M9.500 13.500l5 5M14.500 13.500l-5 5'
	} as const;

	export type IconName = keyof typeof PATHS;
</script>

<script lang="ts">
	let { name, width = 2 }: { name: IconName; width?: number } = $props();
</script>

<svg
	class="bk-icon"
	viewBox="0 0 24 24"
	fill="none"
	stroke="currentColor"
	stroke-width={width}
	stroke-linecap="round"
	stroke-linejoin="round"
	aria-hidden="true"
	focusable="false"
>
	<path d={PATHS[name]} />
</svg>

<style>
	.bk-icon {
		display: block;
		flex: none;
		width: 1.25em;
		height: 1.25em;
	}
</style>
