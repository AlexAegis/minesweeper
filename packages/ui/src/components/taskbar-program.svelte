<script lang="ts">
	import type { CoordinateLike } from '@w2k/common';
	import { onDestroy, untrack } from 'svelte';
	import { afterNextPaint } from '../helpers/after-next-paint.function';
	import { portal } from '../helpers/portal.action';
	import { getPointerLocalPosition } from '../helpers/w2k-globals';
	import { formatPid, type DesktopSlice, type DicedWindow } from '../store/desktop.store';
	import { ButtonLook } from './button-look.enum';
	import Button from './button.svelte';
	import ContextMenu from './context-menu.svelte';
	import { getMinimizeAnimation } from './taskbar-animation';
	import TitleBar from './title-bar.svelte';
	import WindowContextItems from './window-context-items.svelte';
	import type { WindowState } from './window-state.interface';

	interface Props {
		desktopSlice: DesktopSlice;
		next: WindowState;
		windowSlice: DicedWindow;
	}

	let { desktopSlice, next, windowSlice }: Props = $props();
	let contextMenuPosition: CoordinateLike | undefined = $state(undefined);

	let forceAppearActive = $derived(!!contextMenuPosition);

	let minimizeAnimationStyle: string | undefined = $state(undefined);
	let activeMinimizeStage: 'minimizing' | 'unminimizing' | undefined = undefined;
	let cancelMinimizePaint: (() => void) | undefined;
	let destroyed = false;

	$effect(() => {
		const stage = next.minimized;
		if (stage === 'minimizing' || stage === 'unminimizing') {
			if (activeMinimizeStage !== stage) {
				cancelMinimizePaint?.();
				cancelMinimizePaint = undefined;
				activeMinimizeStage = stage;
				minimizeAnimationStyle = getMinimizeAnimation(
					untrack(() => next),
					stage,
				);
			}
		} else if (activeMinimizeStage !== undefined) {
			cancelMinimizePaint?.();
			cancelMinimizePaint = undefined;
			activeMinimizeStage = undefined;
			minimizeAnimationStyle = undefined;
		}
	});

	onDestroy(() => {
		destroyed = true;
		cancelMinimizePaint?.();
	});
</script>

<Button
	id={formatPid(next.processId, 'taskbar')}
	class={formatPid(next.processId)}
	look={ButtonLook.TASKBAR_ITEM}
	active={forceAppearActive ? true : next.active}
	icon={next.titleBarIcon}
	onclick={() => {
		if (next.active) {
			windowSlice.internals.minimized$.set('start-minimizing');
		} else {
			desktopSlice.desktop$.internals.actions.activateProgram.next(next.processId);
		}
	}}
	oncontextmenu={(event) => {
		contextMenuPosition = contextMenuPosition ? undefined : getPointerLocalPosition(event);
	}}
>
	{next.title}

	<ContextMenu bind:position={contextMenuPosition}>
		<WindowContextItems windowState={next} {windowSlice} {desktopSlice} />
	</ContextMenu>
</Button>

{#if next.minimized === 'minimizing' || next.minimized === 'unminimizing'}
	{#key next.minimized}
		<div class="animated-title-bar-portal" use:portal={['#animation-plane', '#desktop']}>
			<TitleBar
				windowState={{
					...next,
					showMaximize: false,
					showMinimize: false,
					showHelp: false,
					showClose: false,
				}}
				class="animate"
				style={minimizeAnimationStyle}
				onanimationend={(event) => {
					if (event.animationName.includes('animate-titlebar')) {
						const stage = next.minimized;
						if (stage === 'minimizing' || stage === 'unminimizing') {
							const processId = next.processId;
							cancelMinimizePaint?.();
							cancelMinimizePaint = afterNextPaint(() => {
								cancelMinimizePaint = undefined;
								if (
									!destroyed &&
									desktopSlice.windows$.value[processId]?.minimized === stage
								) {
									windowSlice.internals.minimized$.set(stage === 'minimizing');
								}
							});
						}
					}
				}}
			/>
		</div>
	{/key}
{/if}
