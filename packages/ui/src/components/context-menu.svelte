<script lang="ts">
	import type { CoordinateLike } from '@w2k/common';
	import { documentPointerDown$ } from '@w2k/core';
	import { filter, tap } from 'rxjs';
	import type { Snippet } from 'svelte';
	import { getSpawnRectangle } from '../helpers';
	import { getWorkspaceRectangle } from '../store/desktop.store';

	interface Props {
		/**
		 * The position can optionally be a rectangle (A DOMRect coming from getBoundingClientRect fits here nicely)
		 * Then the menu will try to spawn from the edge of the area
		 */
		position?: (CoordinateLike & { height?: number; width?: number }) | undefined;
		spawnElement?: HTMLElement | undefined;
		xAxisAnimated?: boolean;
		yAxisAnimated?: boolean;
		class?: string | undefined;
		style?: string | undefined;
		onDismiss?: (() => void) | undefined;
		children?: Snippet;
	}

	let {
		position = $bindable(undefined),
		spawnElement = undefined,
		xAxisAnimated = true,
		yAxisAnimated = true,
		class: className = '',
		style = '',
		onDismiss = undefined,
		children = undefined,
	}: Props = $props();

	let xOffset = $state(0);
	let yOffset = $state(0);
	let xDirection = $state(-1);
	let yDirection = $state(-1);

	let effectivePosition = $derived(
		position
			? {
					x: position.x + xOffset + xDirection,
					y: position.y + yOffset + yDirection,
				}
			: undefined,
	);

	let contextMenuContainer: HTMLElement | undefined = $state(undefined);

	$effect(() => {
		if (position === undefined) {
			return;
		}
		const subscription = documentPointerDown$
			.pipe(
				filter((event) => {
					const elementsUnderPointer = document.elementsFromPoint(
						event.clientX,
						event.clientY,
					);
					return (
						(!contextMenuContainer ||
							!elementsUnderPointer.includes(contextMenuContainer)) &&
						(!spawnElement || !elementsUnderPointer.includes(spawnElement))
					);
				}),
				tap(() => {
					position = undefined;
					onDismiss?.();
				}),
			)
			.subscribe();

		return () => {
			subscription.unsubscribe();
		};
	});

	$effect(() => {
		if (!position) {
			xOffset = 0;
			xDirection = -1;
			yOffset = 0;
			yDirection = -1;
			return;
		}
		if (contextMenuContainer) {
			const contextMenuRect = getSpawnRectangle(contextMenuContainer);
			const workspaceElementRect = getWorkspaceRectangle();

			if (workspaceElementRect) {
				const workspaceRight = workspaceElementRect.x + workspaceElementRect.width;
				const workspaceBottom = workspaceElementRect.y + workspaceElementRect.height;
				const unshiftedRight = position.x - 1 + contextMenuRect.width;
				const unshiftedBottom =
					position.y + (position.height ?? 0) - 1 + contextMenuRect.height;

				if (workspaceRight < unshiftedRight) {
					xOffset = 1 - contextMenuRect.width;
					xDirection = 1;
				} else {
					xOffset = 0;
					xDirection = -1;
				}

				if (workspaceBottom < unshiftedBottom) {
					yOffset = 1 - contextMenuRect.height;
					yDirection = 1;
				} else {
					yOffset = position.height ?? 0;
					yDirection = -1;
				}
			}
		} else {
			xOffset = 0;
			xDirection = -1;
			yOffset = 0;
			yDirection = -1;
		}
	});
</script>

{#if effectivePosition !== undefined}
	<div
		bind:this={contextMenuContainer}
		class="context-menu-container"
		style:top={`${effectivePosition.y.toString()}px`}
		style:left={`${effectivePosition.x.toString()}px`}
		style:--context-menu-appear-x-direction={xAxisAnimated ? xDirection : 0}
		style:--context-menu-appear-y-direction={yAxisAnimated ? yDirection : 0}
		aria-roledescription="context menu containing contextual buttons"
		role="presentation"
		onclick={(event) => {
			event.stopPropagation();
			onDismiss?.();
			position = undefined;
		}}
	>
		<div class="context-menu window {className}" {style}>
			{@render children?.()}
		</div>
	</div>
{/if}
