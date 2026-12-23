<!--
	The thank-you message after a booking request.
-->
<script lang="ts">
	let { firstName = '' }: { firstName?: string } = $props();
</script>

<p class="receipt" role="status">
	{firstName
		? `Thanks, ${firstName}. Your request has been sent.`
		: 'Thanks. Your request has been sent.'}
</p>

<style>
	.receipt {
		margin: 0;
		font: inherit;
	}
</style>
