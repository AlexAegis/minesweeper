import { Scope, type Slice } from '@tinyslice/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { toCssRgb } from '../components/color-picker/color-picker.interface.js';
import { computeMaximizeAnimation } from '../components/taskbar-animation.js';
import {
	initialWindowState,
	type BaseWindowState,
	type WindowState,
} from '../components/window-state.interface.js';
import { afterNextPaint } from '../helpers/after-next-paint.function.js';
import { writeGlobal } from '../helpers/w2k-globals.js';
import {
	areDesktopColorSchemesEqual,
	w2kClassicColorScheme,
	w2kStandardColorScheme,
} from '../scheme/desktop-color-scheme.js';
import {
	SHORTCUT_DISTANCE,
	createDesktopSlice,
	getNextShortcutPosition,
	resizeWindow,
	snapShortcutPosition,
	type DesktopSliceOptions,
	type ProgramState,
} from './desktop.store.js';

const testProgramInstallation: ProgramState = {
	name: 'testProgram',
	icon: 'test-icon',
	initialWindowState: { title: 'Test Program', titleBarIcon: 'test-title-bar-icon' },
};

const iconlessProgramInstallation: ProgramState = {
	name: 'iconlessProgram',
	initialWindowState: { title: 'Iconless Program', titleBarIcon: 'iconless-title-bar-icon' },
};

const attach = (parentSlice: Slice<Record<string, WindowState>, BaseWindowState>, key: string) => ({
	programSlice: parentSlice.addSlice(key, {}),
});

const createTestDesktopSlice = (options?: DesktopSliceOptions) => {
	const scope = new Scope();
	return createDesktopSlice(
		scope.createRootSlice({}),
		{
			testProgram: { attach, installEntry: testProgramInstallation },
			iconlessProgram: { attach, installEntry: iconlessProgramInstallation },
		},
		options,
	);
};

describe('createDesktopSlice', () => {
	afterEach(() => {
		vi.useRealTimers();
		vi.restoreAllMocks();
		writeGlobal('w2kZoom', 1);
		document.body.replaceChildren();
	});

	it('should place every installed shortcut on the snap grid', () => {
		const shortcuts = Object.values(createTestDesktopSlice().shortcuts$.value);

		expect(shortcuts.length).toBe(2);
		for (const shortcut of shortcuts) {
			expect(snapShortcutPosition(shortcut.position)).toEqual(shortcut.position);
		}
	});

	it('should not stack the installed shortcuts on each other', () => {
		const positions = Object.values(createTestDesktopSlice().shortcuts$.value).map(
			(shortcut) => `${shortcut.position.x.toString()},${shortcut.position.y.toString()}`,
		);

		expect(new Set(positions).size).toBe(positions.length);
	});

	it('should name the installed shortcuts after their window title', () => {
		const shortcuts = Object.values(createTestDesktopSlice().shortcuts$.value);

		expect(shortcuts.map((shortcut) => shortcut.name)).toContain('Test Program');
	});

	it('should not copy the program icon into the shortcut', () => {
		const shortcuts = Object.values(createTestDesktopSlice().shortcuts$.value);

		for (const shortcut of shortcuts) {
			expect(shortcut).not.toHaveProperty('icon');
		}
	});

	it('should point every installed shortcut at an installed program', () => {
		const desktopSlice = createTestDesktopSlice();
		const programs = desktopSlice.programs$.value;

		for (const shortcut of Object.values(desktopSlice.shortcuts$.value)) {
			expect(programs[shortcut.program]).toBeDefined();
		}
	});

	it('should keep the devtools off unless they were asked for', () => {
		expect(createTestDesktopSlice().desktop$.value.debug).toBe(false);
		expect(createTestDesktopSlice({ debug: true }).desktop$.value.debug).toBe(true);
	});

	it('should re-apply the program definitions on demand', () => {
		const desktopSlice = createTestDesktopSlice();

		desktopSlice.programs$.update({
			testProgram: { ...testProgramInstallation, icon: '' },
		});
		expect(desktopSlice.programs$.value['testProgram']?.icon).toBe('');

		desktopSlice.reinstallPrograms();

		expect(desktopSlice.programs$.value['testProgram']?.icon).toBe('test-icon');
	});

	it('should spawn shortcuts that look like the installed ones', () => {
		const desktopSlice = createTestDesktopSlice();
		const installedShortcut = Object.values(desktopSlice.shortcuts$.value)[0];

		desktopSlice.dicedShortcuts.get(installedShortcut?.shortcutId ?? 0);

		desktopSlice.shortcuts$.internals.shortcutsActions.spawnShortcut.next(
			testProgramInstallation,
		);

		const spawnedShortcut = Object.values(desktopSlice.shortcuts$.value).at(-1);

		expect(Object.keys(spawnedShortcut ?? {}).toSorted()).toEqual(
			Object.keys(installedShortcut ?? {}).toSorted(),
		);
		expect(spawnedShortcut?.name).toBe('Test Program');
	});

	it('should update window position when resizing to x: 0 and y: 0', () => {
		const resized = resizeWindow(
			{
				...initialWindowState,
				resizable: true,
				position: { x: 40, y: 50 },
				width: 200,
				height: 150,
			},
			{ x: 0, y: 0, width: 240, height: 200 },
		);

		expect(resized.position).toEqual({ x: 0, y: 0 });
		expect(resized.width).toBe(240);
		expect(resized.height).toBe(200);
	});

	it('should compute next shortcut position in local workspace pixels at zoom = 2', () => {
		writeGlobal('w2kZoom', 2);
		const workspace = document.createElement('div');
		workspace.id = 'workspace';
		document.body.append(workspace);

		vi.spyOn(workspace, 'getBoundingClientRect').mockReturnValue({
			x: 0,
			y: 0,
			left: 0,
			top: 0,
			width: 800,
			height: 320,
			right: 800,
			bottom: 320,
			toJSON: () => ({}),
		} as DOMRect);

		const existingShortcuts = [
			{
				shortcutId: 0,
				name: 'A',
				program: 'testProgram',
				position: { x: 0, y: 0 },
				selected: false,
				floating: false,
				renaming: false,
			},
			{
				shortcutId: 1,
				name: 'B',
				program: 'testProgram',
				position: { x: 0, y: SHORTCUT_DISTANCE },
				selected: false,
				floating: false,
				renaming: false,
			},
		];

		expect(getNextShortcutPosition(existingShortcuts)).toEqual({
			x: SHORTCUT_DISTANCE,
			y: 0,
		});
	});

	it('should distinguish classic and standard color schemes and format rgb without trailing semicolon', () => {
		expect(areDesktopColorSchemesEqual(w2kStandardColorScheme, w2kClassicColorScheme)).toBe(
			false,
		);
		expect(toCssRgb({ r: 0, g: 128, b: 128 })).toBe('rgb(0 128 128)');

		const desktopSlice = createTestDesktopSlice();
		desktopSlice.setSchemeAction.next(w2kClassicColorScheme);

		expect(desktopSlice.activeSchemeKind$.value).toBe('classic-scheme');
		expect(desktopSlice.activeSchemeData$.value).toEqual(w2kClassicColorScheme);

		desktopSlice.setSchemeAction.next(w2kStandardColorScheme);
		expect(desktopSlice.activeSchemeKind$.value).toBe('standard-scheme');
	});

	it('should leave only Window B active when Window A finishes unminimizing', async () => {
		vi.useFakeTimers();
		const desktopSlice = createTestDesktopSlice();

		desktopSlice.desktop$.internals.actions.spawnProgram.next('testProgram');
		desktopSlice.desktop$.internals.actions.spawnProgram.next('iconlessProgram');
		const [winAId, winBId] = Object.keys(desktopSlice.windows$.value);
		const winASlice = desktopSlice.dicedWindows.get(winAId!);
		desktopSlice.dicedWindows.get(winBId!);

		winASlice.internals.minimized$.set(true);
		desktopSlice.desktop$.internals.actions.activateProgram.next(winAId);
		await vi.advanceTimersByTimeAsync(0);
		expect(desktopSlice.windows$.value[winAId!]?.minimized).toBe('unminimizing');

		desktopSlice.desktop$.internals.actions.activateProgram.next(winBId);
		expect(desktopSlice.windows$.value[winBId!]?.active).toBe(true);
		expect(desktopSlice.windows$.value[winAId!]?.active).toBe(false);

		winASlice.internals.minimized$.set(false);

		expect(desktopSlice.windows$.value[winAId!]?.active).toBe(false);
		expect(desktopSlice.windows$.value[winBId!]?.active).toBe(true);
	});

	it('should prevent stale fallback timers from finishing a newer transition on rapid toggles', async () => {
		vi.useFakeTimers();
		const desktopSlice = createTestDesktopSlice();

		desktopSlice.desktop$.internals.actions.spawnProgram.next('testProgram');
		const [winId] = Object.keys(desktopSlice.windows$.value);
		const winSlice = desktopSlice.dicedWindows.get(winId!);

		winSlice.internals.minimized$.set('start-minimizing');
		await vi.advanceTimersByTimeAsync(0);
		expect(desktopSlice.windows$.value[winId!]?.minimized).toBe('minimizing');

		await vi.advanceTimersByTimeAsync(100);
		winSlice.internals.minimized$.set('start-unminimizing');
		await vi.advanceTimersByTimeAsync(0);
		expect(desktopSlice.windows$.value[winId!]?.minimized).toBe('unminimizing');

		await vi.advanceTimersByTimeAsync(100);
		winSlice.internals.minimized$.set('start-minimizing');
		await vi.advanceTimersByTimeAsync(0);
		expect(desktopSlice.windows$.value[winId!]?.minimized).toBe('minimizing');

		await vi.advanceTimersByTimeAsync(300);
		expect(desktopSlice.windows$.value[winId!]?.minimized).toBe('minimizing');

		await vi.advanceTimersByTimeAsync(200);
		expect(desktopSlice.windows$.value[winId!]?.minimized).toBe(true);
	});

	it('should cancel pending afterNextPaint callbacks', () => {
		let nextFrameId = 1;
		const callbacks = new Map<number, FrameRequestCallback>();
		vi.spyOn(globalThis, 'requestAnimationFrame').mockImplementation((cb) => {
			const id = nextFrameId++;
			callbacks.set(id, cb);
			return id;
		});
		vi.spyOn(globalThis, 'cancelAnimationFrame').mockImplementation((id) => {
			callbacks.delete(id);
		});

		const spy = vi.fn();
		const cancelBeforeFirst = afterNextPaint(spy);
		cancelBeforeFirst();
		for (const cb of [...callbacks.values()]) {
			cb(0);
		}
		expect(spy).not.toHaveBeenCalled();

		const cancelBetweenFrames = afterNextPaint(spy);
		const firstFrame = [...callbacks.entries()][0]!;
		callbacks.delete(firstFrame[0]);
		firstFrame[1](16);
		cancelBetweenFrames();
		for (const cb of [...callbacks.values()]) {
			cb(32);
		}
		expect(spy).not.toHaveBeenCalled();
	});

	it('should clamp fallback restore width to minWidth and use windowElement directly', () => {
		const workspace = document.createElement('div');
		workspace.id = 'workspace';
		const winEl = document.createElement('div');
		const titleBarEl = document.createElement('div');
		titleBarEl.className = 'title-bar';
		winEl.append(titleBarEl);
		document.body.append(workspace, winEl);

		vi.spyOn(workspace, 'getBoundingClientRect').mockReturnValue({
			x: 0,
			y: 0,
			width: 500,
			height: 300,
		} as DOMRect);
		vi.spyOn(winEl, 'getBoundingClientRect').mockReturnValue({
			x: 0,
			y: 0,
			width: 500,
			height: 300,
		} as DOMRect);
		vi.spyOn(titleBarEl, 'getBoundingClientRect').mockReturnValue({
			x: 4,
			y: 4,
			width: 492,
			height: 18,
		} as DOMRect);

		const result = computeMaximizeAnimation(
			winEl,
			{ ...initialWindowState, width: 0, minWidth: 120 },
			'restoring',
			undefined,
		);

		expect(result?.style).toContain('--titlebar-to-width: 112px;');
	});
});
