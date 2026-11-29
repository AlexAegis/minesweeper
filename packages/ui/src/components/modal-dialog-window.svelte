<script lang="ts">
	import type { CoordinateLike } from '@w2k/common';
	import { onDestroy, tick, type Snippet } from 'svelte';
	import { getGrippyContext, getSpawnRectangle } from '../helpers';
	import type { GrippyContainer } from '../helpers/grippy/grippy';
	import { nudgeAreaIntoArea } from '../helpers/nudge-area-into-area.function';
	import { centerRectangleIntoRectangle } from '../store';
	import Modal from './modal.svelte';
	import { initialWindowState, type BaseWindowState } from './window-state.interface';
	import Window from './window.svelte';

	interface Props {
		windowState: Partial<BaseWindowState>;
		isOpen?: boolean;
		grippy?: GrippyContainer | undefined;
		children?: Snippet;
	}

	let {
		windowState = $bindable(),
		isOpen = $bindable(false),
		grippy = undefined,
		children,
	}: Props = $props();

	const inheritedGrippy = getGrippyContext();
	let resolvedGrippy = $derived(grippy ?? inheritedGrippy);

	let modalWindowElement: HTMLElement | undefined = $state();
	let windowInstance: Window | undefined = $state();
	let destroyed = false;
	let transitionToken = 0;

	let placement: { invisible: boolean; position: CoordinateLike | undefined } = $state({
		invisible: false,
		position: undefined,
	});

	export function open(centeringElement?: HTMLElement | undefined | null) {
		const token = ++transitionToken;
		placement.invisible = true;
		isOpen = true;

		const centerElement = centeringElement ?? document.body;

		void tick().then(() => {
			if (destroyed || token !== transitionToken || !isOpen) {
				return;
			}
			if (modalWindowElement) {
				const dialogArea = getSpawnRectangle(modalWindowElement);

				const position = centerRectangleIntoRectangle(
					dialogArea,
					getSpawnRectangle(centerElement),
				);

				const workspaceElement = document.querySelector<HTMLElement>('#workspace');

				placement.position = workspaceElement
					? nudgeAreaIntoArea(
							{ ...dialogArea, ...position },
							getSpawnRectangle(workspaceElement),
						)
					: position;
			}

			placement.invisible = false;
		});
	}

	export function close(_event?: CustomEvent<undefined>) {
		transitionToken += 1;
		isOpen = false;
		placement.invisible = false;
	}

	onDestroy(() => {
		destroyed = true;
		transitionToken += 1;
		windowInstance?.errorNotification.complete();
	});

	let effectiveWindowState = $derived({
		...initialWindowState,
		...windowState,
		...(placement.position ? { position: placement.position } : {}),
		invisible: placement.invisible,
		showMinimize: false,
		active: true,
	});
</script>

<Modal
	bind:isOpen
	backdropCanClose={false}
	onError={() => windowInstance?.errorNotification.next(undefined)}
>
	<Window
		bind:this={windowInstance}
		bind:windowElement={modalWindowElement}
		grippy={resolvedGrippy}
		windowState={effectiveWindowState}
		transient={true}
		canDeactivate={false}
		onClose={close}
	>
		{@render children?.()}
	</Window>
</Modal>
