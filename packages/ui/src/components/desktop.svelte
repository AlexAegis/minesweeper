<script lang="ts">
	import type { CoordinateLike } from '@w2k/common';
	import { packageMetadata } from '@w2k/core';
	import { onDestroy, onMount, type Snippet } from 'svelte';
	import { desktopColorSchemeToCssVariables, joinStyleMap } from '..';
	import {
		getPointerLocalPosition,
		setGrippyContext,
		writeGlobal,
		type Handler,
	} from '../helpers';
	import { GrippyContainer } from '../helpers/grippy/grippy';
	import type { DesktopSlice, ProgramId } from '../store';
	import AreaSelection from './area-selection.svelte';
	import { ButtonLook } from './button-look.enum';
	import Button from './button.svelte';
	import ContextMenu from './context-menu.svelte';
	import DesktopShortcuts from './desktop-shortcuts.svelte';
	import DesktopWindows from './desktop-windows.svelte';
	import type { Rectangle } from './rectangle.interface';
	import TaskbarPrograms from './taskbar-programs.svelte';
	import Taskbar from './taskbar.svelte';
	import type { WindowComponents } from './window-state.interface';

	let contextMenuPosition: CoordinateLike | undefined = $state(undefined);
	let workspaceElement: HTMLDivElement = $state()!;
	let desktopElement: HTMLDivElement = $state()!;

	let selectArea: Rectangle | undefined = $state();
	let selectAreaStart: Rectangle | undefined;

	interface Props {
		windowComponents: Record<ProgramId, WindowComponents>;
		desktopSlice: DesktopSlice;
		zoom?: number;
		children?: Snippet;
	}

	let { windowComponents, desktopSlice, zoom = 1, children }: Props = $props();

	// svelte-ignore state_referenced_locally
	const grippy = new GrippyContainer({
		zoom,
	});
	setGrippyContext(grippy);

	let selectionDraggable: Handler | undefined;

	onMount(() => {
		grippy.options.rootElement = desktopElement;
		grippy.initialize(workspaceElement);

		selectionDraggable = grippy.draggable({
			target: workspaceElement,
			listeners: {
				moveBegin: (e) => {
					selectAreaStart = {
						...e.cursor.client,
						height: 0,
						width: 0,
					};
					selectArea = undefined;
				},
				move: (e) => {
					if (selectAreaStart && !selectArea) {
						selectArea = selectAreaStart;
						selectAreaStart = undefined;
					}

					if (!selectArea) {
						return;
					}

					const workspaceRect = grippy.getContainerRect();

					const clampedCursorX = Math.min(
						Math.max(e.cursor.client.x, 0),
						workspaceRect.width,
					);
					const clampedCursorY = Math.min(
						Math.max(e.cursor.client.y, 0),
						workspaceRect.height,
					);
					const clampedOriginX = Math.min(
						Math.max(e.cursor.origin.x, 0),
						workspaceRect.width,
					);
					const clampedOriginY = Math.min(
						Math.max(e.cursor.origin.y, 0),
						workspaceRect.height,
					);

					selectArea.x = Math.min(clampedOriginX, clampedCursorX);
					selectArea.y = Math.min(clampedOriginY, clampedCursorY);
					selectArea.width = Math.abs(clampedCursorX - clampedOriginX);
					selectArea.height = Math.abs(clampedCursorY - clampedOriginY);
				},
				moveEnd: (_e) => {
					selectAreaStart = undefined;
					selectArea = undefined;
				},
			},
		});
	});

	onDestroy(() => {
		selectionDraggable?.unsubscribe();
		grippy.unsubscribe();
	});
	let activeSchemeData$ = $derived(desktopSlice.activeSchemeData$);
	let activeSchemeKind$ = $derived(desktopSlice.activeSchemeKind$);
	$effect(() => {
		writeGlobal('w2kZoom', zoom);
		grippy.options.zoom = zoom;
	});
</script>

<!-- The built-in schemes are styled entirely by their class; the inline css
	variables are only for custom schemes. They must not be present otherwise,
	as inline styles would override the class-based preset variables. -->
<div
	id="desktop"
	class="desktop w2k {$activeSchemeKind$}"
	bind:this={desktopElement}
	style="{$activeSchemeKind$ === 'custom-scheme'
		? joinStyleMap(desktopColorSchemeToCssVariables($activeSchemeData$))
		: ''};
	zoom: {100 * zoom}%;"
>
	<div
		bind:this={workspaceElement}
		id="workspace"
		class="workspace free-placement"
		role="directory"
		aria-roledescription="desktop workspace containing the icons"
		oncontextmenu={(event) => {
			event.preventDefault();
			contextMenuPosition = contextMenuPosition ? undefined : getPointerLocalPosition(event);
		}}
	>
		<DesktopShortcuts {desktopSlice} {selectArea} {grippy} />
		{@render children?.()}
		<div id="selection-plane" class="selection-plane">
			<AreaSelection area={selectArea} />
		</div>
	</div>

	<div id="window-plane" class="window-plane">
		<DesktopWindows {desktopSlice} {windowComponents} {grippy} />
	</div>

	<ContextMenu bind:position={contextMenuPosition}>
		<Button
			look={ButtonLook.CONTEXT_MENU_ITEM}
			onclick={() => window.open(packageMetadata.homepage, '_blank', 'noopener,noreferrer')}
		>
			Github
		</Button>
		<hr />
		<Button
			look={ButtonLook.CONTEXT_MENU_ITEM}
			onclick={() =>
				desktopSlice.desktop$.internals.actions.spawnProgram.next('displayProperties')}
		>
			Properties
		</Button>
	</ContextMenu>

	<Taskbar {desktopSlice}>
		<TaskbarPrograms {desktopSlice} />
	</Taskbar>

	<div id="animation-plane" class="animation-plane"></div>
</div>

<style lang="scss">
	.animation-plane {
		position: fixed;
		inset: 0;
		z-index: 500000;
		pointer-events: none;
	}
</style>
