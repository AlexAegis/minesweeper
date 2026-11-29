<script lang="ts">
	import type { CoordinateLike } from '@w2k/common';
	import { PACKAGE_NAME_AND_VERSION, documentPointerUp$, packageMetadata } from '@w2k/core';
	import { filter, map } from 'rxjs';
	import { onDestroy, type Snippet } from 'svelte';
	import { Observer } from 'svelte-rxjs-observer';
	import {
		w2kDisplaySettingsIconLarge,
		w2kProgramsIconLarge,
		w2kScanIconLarge,
		w2kShutdownIconLarge,
	} from '../assets/icons';
	import { githubIcon } from '../assets/misc';
	import { getPointerLocalPosition } from '../helpers/w2k-globals';
	import type { DesktopSlice, ProgramState } from '../store';
	import { ButtonLook } from './button-look.enum';
	import Button from './button.svelte';
	import ContextMenu from './context-menu.svelte';
	import Image from './image.svelte';

	interface Props {
		desktopSlice: DesktopSlice;
		startButton: HTMLElement;
		children?: Snippet;
	}

	let { desktopSlice, startButton, children }: Props = $props();

	let startMenu: HTMLElement = $state()!;

	let programKeys$ = $derived(desktopSlice.dicedPrograms.keys$);
	let activeSchemeKind$ = $derived(desktopSlice.activeSchemeKind$);
	let debug$ = $derived(desktopSlice.desktop$.internals.debug$);

	let contextMenu: { program: ProgramState; position: CoordinateLike } | undefined =
		$state(undefined);

	// svelte-ignore state_referenced_locally
	const closeEffect = desktopSlice.desktop$.createEffect(
		documentPointerUp$.pipe(
			filter((event) => {
				if (event.button !== 0) {
					return false;
				}
				const elementsUnderPointer = document.elementsFromPoint(
					event.clientX,
					event.clientY,
				);
				return (
					(!elementsUnderPointer.includes(startMenu) &&
						!elementsUnderPointer.includes(startButton)) ||
					(elementsUnderPointer.includes(startMenu) &&
						elementsUnderPointer.some((element) => element.nodeName === 'BUTTON'))
				);
			}),
			map(() => desktopSlice.startMenuOpen$.setAction.makePacket(false)),
		),
	);

	onDestroy(() => {
		closeEffect.unsubscribe();
	});

	const iconSize = 32;
</script>

<div class="start-menu-container">
	<div bind:this={startMenu} class="start-menu window">
		<div class="banner">
			<div>{PACKAGE_NAME_AND_VERSION}</div>
		</div>
		<div class="content">
			{#each $programKeys$ as programKey (programKey)}
				<Observer observable={desktopSlice.dicedPrograms.get(programKey)}>
					{#snippet children({ next }: { next: ProgramState })}
						<Button
							class="flat"
							look={ButtonLook.START_MENU_ITEM}
							onclick={() => {
								desktopSlice.desktop$.internals.actions.spawnProgram.next(
									programKey,
								);
							}}
							oncontextmenu={(event) => {
								contextMenu =
									contextMenu?.program.name === next.name
										? undefined
										: {
												program: next,
												position: getPointerLocalPosition(event),
											};
							}}
						>
							<Image
								alt={next.name}
								src={next.icon}
								height={iconSize}
								width={iconSize}
							/>
							{next.initialWindowState.title}
						</Button>
					{/snippet}
				</Observer>
			{/each}

			<ContextMenu
				position={contextMenu?.position}
				onDismiss={() => {
					contextMenu = undefined;
				}}
			>
				{#if contextMenu}
					<Button
						look={ButtonLook.CONTEXT_MENU_ITEM}
						onclick={() => {
							if (contextMenu) {
								desktopSlice.shortcuts$.internals.shortcutsActions.spawnShortcut.next(
									contextMenu.program,
								);
							}
						}}
					>
						Create Shortcut
					</Button>
				{/if}
			</ContextMenu>

			<hr />

			{@render children?.()}
			{#if children}
				<hr />
			{/if}

			<Button
				look={ButtonLook.START_MENU_ITEM}
				class="flat"
				onFire={() => {
					alert('Under Construction');
				}}
			>
				<Image height={iconSize} width={iconSize} src={w2kProgramsIconLarge} />
				Programs
			</Button>

			<Button
				look={ButtonLook.START_MENU_ITEM}
				class="flat"
				onFire={() => {
					desktopSlice.toggleActiveSchemeKindAction.next(undefined);
				}}
			>
				<Image height={iconSize} width={iconSize} src={w2kDisplaySettingsIconLarge} />
				Switch to
				{#if $activeSchemeKind$ === 'classic-scheme'}
					w2k
				{:else}
					w98
				{/if}
				theme
			</Button>

			<Button
				look={ButtonLook.START_MENU_ITEM}
				class="flat"
				onFire={() => {
					debug$.set(!debug$.value);
				}}
			>
				<Image height={iconSize} width={iconSize} src={w2kScanIconLarge} />
				{#if $debug$}
					Disable
				{:else}
					Enable
				{/if}
				Debug Mode
			</Button>

			<Button
				look={ButtonLook.START_MENU_ITEM}
				class="flat"
				onFire={() =>
					window.open(packageMetadata.homepage, '_blank', 'noopener,noreferrer')}
			>
				<Image height={iconSize} width={iconSize} src={githubIcon} />
				Github
			</Button>

			<hr />

			<Button
				look={ButtonLook.START_MENU_ITEM}
				class="flat"
				onFire={() => {
					confirm('Sure?') && window.close();
				}}
			>
				<Image height={iconSize} width={iconSize} src={w2kShutdownIconLarge} />
				Shut down...
			</Button>
		</div>
	</div>
</div>
