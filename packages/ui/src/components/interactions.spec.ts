import { Scope, type Slice } from '@tinyslice/core';
import { initializeStoreBrowserFeatures } from '@w2k/core';
import { createRawSnippet, mount, tick, unmount } from 'svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { w2kClassicStartMenuIcon, w2kStandardStartMenuIcon } from '../assets/index.js';
import { GrippyContainer } from '../helpers/grippy/grippy.js';
import { writeGlobal } from '../helpers/w2k-globals.js';
import { w2kClassicColorScheme, w2kStandardColorScheme } from '../scheme/desktop-color-scheme.js';
import { createDesktopSlice, type ProgramState } from '../store/desktop.store.js';
import Button from './button.svelte';
import ContextMenu from './context-menu.svelte';
import ModalDialogWindow from './modal-dialog-window.svelte';
import Modal from './modal.svelte';
import Shortcut from './shortcut.svelte';
import StartButton from './start-button.svelte';
import StartMenu from './start-menu.svelte';
import TitleBar from './title-bar.svelte';
import WindowContextItems from './window-context-items.svelte';
import {
	initialWindowState,
	type BaseWindowState,
	type WindowState,
} from './window-state.interface.js';

const firstProgram: ProgramState = {
	name: 'firstProgram',
	icon: 'first.png',
	initialWindowState: { title: 'First Program', titleBarIcon: 'first-small.png' },
};

const secondProgram: ProgramState = {
	name: 'secondProgram',
	icon: 'second.png',
	initialWindowState: { title: 'Second Program', titleBarIcon: 'second-small.png' },
};

const attach = (parentSlice: Slice<Record<string, WindowState>, BaseWindowState>, key: string) => ({
	programSlice: parentSlice.addSlice(key, {}),
});

const createTwoProgramDesktop = () => {
	const scope = new Scope();
	return createDesktopSlice(scope.createRootSlice({}), {
		firstProgram: { attach, installEntry: firstProgram },
		secondProgram: { attach, installEntry: secondProgram },
	});
};

describe('UI component interactions', () => {
	beforeEach(() => {
		writeGlobal('w2kZoom', 1);
		if (!document.elementsFromPoint) {
			Object.defineProperty(document, 'elementsFromPoint', {
				configurable: true,
				writable: true,
				value: () => [],
			});
		}
	});

	afterEach(() => {
		vi.useRealTimers();
		vi.restoreAllMocks();
		document.body.replaceChildren();
	});

	it('should map each desktop scheme to its matching Start button icon', async () => {
		const desktopSlice = createTwoProgramDesktop();
		const target = document.createElement('div');
		document.body.append(target);

		const component = mount(StartButton, {
			target,
			props: { desktopSlice, startButton: target },
		});
		await tick();
		expect(target.querySelector('img')?.getAttribute('src')).toBe(w2kStandardStartMenuIcon);

		desktopSlice.setSchemeAction.next(w2kClassicColorScheme);
		await tick();
		expect(target.querySelector('img')?.getAttribute('src')).toBe(w2kClassicStartMenuIcon);

		desktopSlice.setSchemeAction.next(w2kStandardColorScheme);
		await tick();
		expect(target.querySelector('img')?.getAttribute('src')).toBe(w2kStandardStartMenuIcon);

		await unmount(component);
	});

	it('should ignore child clicks including svg in Modal and portal ModalDialogWindow to #desktop', async () => {
		const desktop = document.createElement('div');
		desktop.id = 'desktop';
		const windowPlane = document.createElement('div');
		windowPlane.id = 'window-plane';
		const programWindow = document.createElement('div');
		programWindow.className = 'program-window';
		const taskbar = document.createElement('div');
		taskbar.id = 'taskbar';
		windowPlane.append(programWindow);
		desktop.append(windowPlane, taskbar);
		document.body.append(desktop);

		const onError = vi.fn();
		const svgChild = createRawSnippet(() => ({
			render: () => '<div class="modal-child"><svg class="modal-icon"></svg></div>',
		}));

		const modalWithError = mount(Modal, {
			target: programWindow,
			props: {
				isOpen: true,
				backdropCanClose: false,
				onError,
				children: svgChild,
			},
		});
		await tick();

		const backdrop = desktop.querySelector<HTMLElement>(':scope > .modal-backdrop')!;
		expect(backdrop).not.toBeNull();
		expect(programWindow.querySelector('.modal-backdrop')).toBeNull();
		expect(desktop.lastElementChild).toBe(backdrop);

		const svg = backdrop.querySelector('svg')!;
		expect(() => svg.dispatchEvent(new MouseEvent('click', { bubbles: true }))).not.toThrow();
		expect(onError).not.toHaveBeenCalled();

		backdrop.dispatchEvent(new MouseEvent('click', { bubbles: true }));
		expect(onError).toHaveBeenCalledTimes(1);
		await unmount(modalWithError);

		const closableModal = mount(Modal, {
			target: programWindow,
			props: {
				isOpen: true,
				backdropCanClose: true,
				children: svgChild,
			},
		});
		await tick();
		const closableBackdrop = desktop.querySelector<HTMLElement>(':scope > .modal-backdrop')!;
		closableBackdrop
			.querySelector('.modal-child')!
			.dispatchEvent(new MouseEvent('click', { bubbles: true }));
		await tick();
		expect(desktop.querySelector('.modal-backdrop')).not.toBeNull();

		closableBackdrop.dispatchEvent(new MouseEvent('click', { bubbles: true }));
		await tick();
		expect(desktop.querySelector('.modal-backdrop')).toBeNull();
		await unmount(closableModal);

		const dialog = mount(ModalDialogWindow, {
			target: programWindow,
			props: { windowState: { title: 'Test Dialog' } },
		}) as unknown as { open: () => void; close: () => void };
		dialog.open();
		await tick();
		expect(desktop.querySelector(':scope > .modal-backdrop .program-window')).not.toBeNull();
		expect(programWindow.querySelector('.modal-backdrop')).toBeNull();

		dialog.close();
		await tick();
		expect(desktop.querySelector('.modal-backdrop')).toBeNull();

		dialog.open();
		dialog.close();
		await tick();
		expect(desktop.querySelector('.modal-backdrop')).toBeNull();

		dialog.open();
		await unmount(dialog);
		await tick();
		expect(desktop.querySelector('.modal-backdrop')).toBeNull();
	});

	it('should spawn a shortcut for the first program from Start Menu context menu', async () => {
		const desktopSlice = createTwoProgramDesktop();
		const startButton = document.createElement('button');
		const target = document.createElement('div');
		document.body.append(startButton, target);

		desktopSlice.dicedShortcuts.get(0);
		const beforeCount = Object.keys(desktopSlice.shortcuts$.value).length;

		const component = mount(StartMenu, {
			target,
			props: { desktopSlice, startButton },
		});
		await tick();

		const buttons = [...target.querySelectorAll<HTMLButtonElement>('button')];
		const firstProgramButton = buttons.find((button) =>
			button.textContent?.includes('First Program'),
		)!;
		firstProgramButton.dispatchEvent(
			new MouseEvent('contextmenu', { bubbles: true, clientX: 20, clientY: 20 }),
		);
		await tick();

		const createShortcutButtons = [
			...target.querySelectorAll<HTMLButtonElement>('.context-menu button'),
		].filter((button) => button.textContent?.includes('Create Shortcut'));
		expect(createShortcutButtons).toHaveLength(1);

		createShortcutButtons[0]!.click();
		await tick();

		const shortcuts = Object.values(desktopSlice.shortcuts$.value);
		expect(shortcuts).toHaveLength(beforeCount + 1);
		expect(shortcuts.at(-1)?.program).toBe('firstProgram');

		await unmount(component);
	});

	it('should not hit-test closed ContextMenu and should stay flipped on repeated right-edge opens', async () => {
		vi.useFakeTimers();
		const desktopSlice = createTwoProgramDesktop();
		initializeStoreBrowserFeatures(desktopSlice.desktop$);

		const workspace = document.createElement('div');
		workspace.id = 'workspace';
		const target = document.createElement('div');
		document.body.append(workspace, target);

		const elementsFromPointSpy = vi.spyOn(document, 'elementsFromPoint').mockReturnValue([]);
		const onDismiss = vi.fn();

		const closedMenu = mount(ContextMenu, {
			target,
			props: { position: undefined, onDismiss },
		});
		await tick();

		document.dispatchEvent(
			new MouseEvent('pointerdown', { bubbles: true, clientX: 5, clientY: 5 }),
		);
		await vi.advanceTimersByTimeAsync(0);

		expect(elementsFromPointSpy).not.toHaveBeenCalled();
		expect(onDismiss).not.toHaveBeenCalled();
		await unmount(closedMenu);

		vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
			this: HTMLElement,
		) {
			if (this.id === 'workspace') {
				return { x: 0, y: 0, width: 500, height: 400 } as DOMRect;
			}
			const left = Number.parseFloat(this.style.left || '0');
			const top = Number.parseFloat(this.style.top || '0');
			return {
				x: left,
				y: top,
				width: 120,
				height: 80,
				right: left + 120,
				bottom: top + 80,
			} as DOMRect;
		});

		const grippy = new GrippyContainer({ rootElement: document.body });
		grippy.initialize(workspace);
		const shortcut = mount(Shortcut, {
			target,
			props: {
				grippy,
				shortcutState: {
					shortcutId: 1,
					name: 'Test',
					program: 'firstProgram',
					position: { x: 0, y: 0 },
					selected: false,
					renaming: false,
					floating: false,
				},
			},
		});
		await tick();

		const shortcutEl = target.querySelector<HTMLElement>('#shortcut1')!;
		const openMenuAt = async (clientX: number, clientY: number) => {
			shortcutEl.dispatchEvent(
				new MouseEvent('contextmenu', { bubbles: true, clientX, clientY }),
			);
			await tick();
			return target.querySelector<HTMLElement>('.context-menu-container')!;
		};

		const firstMenu = await openMenuAt(450, 100);
		const firstLeft = firstMenu.style.left;
		expect(Number.parseFloat(firstLeft)).toBeLessThan(400);
		firstMenu.click();
		await tick();
		expect(target.querySelector('.context-menu-container')).toBeNull();

		const secondMenu = await openMenuAt(450, 100);
		expect(secondMenu.style.left).toBe(firstLeft);
		secondMenu.click();
		await tick();

		const leftEdgeMenu = await openMenuAt(20, 100);
		expect(leftEdgeMenu.style.left).toBe('19px');
		leftEdgeMenu.click();
		await tick();

		const flippedAgainMenu = await openMenuAt(450, 100);
		expect(flippedAgainMenu.style.left).toBe(firstLeft);
		flippedAgainMenu.click();
		await tick();

		workspace.remove();
		const postCloseMenu = await openMenuAt(20, 100);
		expect(postCloseMenu.style.left).toBe('19px');

		await unmount(shortcut);
		grippy.unsubscribe();
	});

	it('should call onMaximize once on mouse double-click and stop pointerdown on titlebar controls', async () => {
		const target = document.createElement('div');
		document.body.append(target);
		const onMaximize = vi.fn();
		const onParentPointerDown = vi.fn();
		target.addEventListener('pointerdown', onParentPointerDown);

		const component = mount(TitleBar, {
			target,
			props: {
				windowState: { ...initialWindowState, resizable: true, maximized: false },
				onMaximize,
			},
		});
		await tick();

		const titleBar = target.querySelector<HTMLElement>('.title-bar')!;
		const mouseDown1 = new MouseEvent('pointerdown', { bubbles: true });
		Object.defineProperty(mouseDown1, 'pointerType', { value: 'mouse' });
		const mouseDown2 = new MouseEvent('pointerdown', { bubbles: true });
		Object.defineProperty(mouseDown2, 'pointerType', { value: 'mouse' });

		titleBar.dispatchEvent(mouseDown1);
		titleBar.dispatchEvent(mouseDown2);
		titleBar.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));

		expect(onMaximize).toHaveBeenCalledTimes(1);

		onParentPointerDown.mockClear();
		const closeButton = target.querySelector<HTMLButtonElement>('button[aria-label="Close"]')!;
		closeButton.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));
		expect(onParentPointerDown).not.toHaveBeenCalled();

		await unmount(component);
	});

	it('should cancel longpress on Button unmount and clear pressed on pointerup', async () => {
		vi.useFakeTimers();
		const target = document.createElement('div');
		document.body.append(target);

		const onAlternativeFire = vi.fn();
		const component = mount(Button, {
			target,
			props: { onAlternativeFire, longpressTime: 275 },
		});
		await tick();

		const buttonEl = target.querySelector<HTMLButtonElement>('button')!;
		buttonEl.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0 }));
		await tick();
		expect(buttonEl.classList.contains('pressed')).toBe(true);

		buttonEl.dispatchEvent(new MouseEvent('pointerup', { bubbles: true, button: 0 }));
		await tick();
		expect(buttonEl.classList.contains('pressed')).toBe(false);
		vi.advanceTimersByTime(0);

		buttonEl.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0 }));
		vi.advanceTimersByTime(275);
		expect(onAlternativeFire).toHaveBeenCalledTimes(1);
		buttonEl.dispatchEvent(new MouseEvent('pointerup', { bubbles: true, button: 0 }));
		await tick();
		expect(buttonEl.classList.contains('pressed')).toBe(false);
		vi.advanceTimersByTime(0);

		onAlternativeFire.mockClear();
		buttonEl.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0 }));
		await unmount(component);
		vi.advanceTimersByTime(300);
		expect(onAlternativeFire).not.toHaveBeenCalled();
	});

	it('should enable taskbar Restore for minimized non-resizable windows and activate them', async () => {
		const desktopSlice = createTwoProgramDesktop();
		desktopSlice.desktop$.internals.actions.spawnProgram.next('firstProgram');
		const [processId] = Object.keys(desktopSlice.windows$.value);
		const windowSlice = desktopSlice.dicedWindows.get(processId!);
		windowSlice.update({ resizable: false, minimized: true, active: false });

		const target = document.createElement('div');
		document.body.append(target);
		const component = mount(WindowContextItems, {
			target,
			props: { windowState: windowSlice.value, windowSlice, desktopSlice },
		});
		await tick();

		const restoreButton = [...target.querySelectorAll<HTMLButtonElement>('button')].find(
			(button) => button.textContent?.trim() === 'Restore',
		)!;
		expect(restoreButton.disabled).toBe(false);

		restoreButton.click();
		await Promise.resolve();
		expect(desktopSlice.windows$.value[processId!]?.active).toBe(true);
		expect(desktopSlice.windows$.value[processId!]?.minimized).toBe('unminimizing');

		await unmount(component);
	});
});
