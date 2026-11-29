<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { KeyboardEventHandler } from 'svelte/elements';
	import { portal } from '../helpers/portal.action';

	interface Props {
		backdropCanClose?: boolean;
		isOpen?: boolean;
		darkBackdrop?: boolean;
		style?: string | undefined;
		onError?: (() => void) | undefined;
		onkeypress?: KeyboardEventHandler<HTMLDivElement> | undefined;
		children?: Snippet;
	}

	let {
		backdropCanClose = true,
		isOpen = $bindable(false),
		darkBackdrop = false,
		style = undefined,
		onError = undefined,
		onkeypress = undefined,
		children = undefined,
	}: Props = $props();

	export function open() {
		isOpen = true;
	}

	export function close(_event?: CustomEvent<undefined>) {
		isOpen = false;
	}

	function backdropClick(event: MouseEvent) {
		if (event.target !== event.currentTarget) {
			return;
		}
		if (backdropCanClose) {
			close();
		} else {
			onError?.();
		}
	}
</script>

{#if isOpen}
	<div
		use:portal={'#desktop'}
		class="modal-backdrop"
		role="button"
		aria-roledescription="closes the modal"
		tabindex="-1"
		class:dark-backdrop={darkBackdrop}
		{style}
		{onkeypress}
		onclick={backdropClick}
	>
		{@render children?.()}
	</div>
{/if}
