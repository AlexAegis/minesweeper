import { Scope, type Slice } from '@tinyslice/core';
import {
	PACKAGE_NAME_AND_VERSION,
	PERSISTENCE_KEY,
	initializeStoreBrowserFeatures,
} from '@w2k/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
	initialWindowState,
	type BaseWindowState,
	type WindowState,
} from '../components/window-state.interface.js';
import { w2kClassicColorScheme, w2kStandardColorScheme } from '../scheme/desktop-color-scheme.js';
import {
	SHORTCUT_DISTANCE,
	createDesktopSlice,
	type DesktopState,
	type ProgramState,
} from './desktop.store.js';
import { isValidDesktopState } from './validate-desktop-state.js';

const testProgramInstallation: ProgramState = {
	name: 'testProgram',
	icon: 'test-icon',
	initialWindowState: { title: 'Test Program', titleBarIcon: 'test-title-bar-icon' },
};

const attach = (parentSlice: Slice<Record<string, WindowState>, BaseWindowState>, key: string) => ({
	programSlice: parentSlice.addSlice(key, {}),
});

const startDesktop = () => {
	const scope = new Scope();
	const desktopSlice = createDesktopSlice(scope.createRootSlice({}), {
		testProgram: { attach, installEntry: testProgramInstallation },
	});

	initializeStoreBrowserFeatures(desktopSlice.desktop$, {
		validateRetrieved: isValidDesktopState,
	});
	desktopSlice.reinstallPrograms();

	return desktopSlice;
};

const saveFromAnOlderBuild = (): DesktopState => {
	const state = startDesktop().desktop$.value;
	localStorage.clear();

	return {
		...state,
		programs: {
			testProgram: { ...testProgramInstallation, icon: '' },
			removedProgram: {
				name: 'removedProgram',
				icon: 'stale-icon',
				initialWindowState: { title: 'Removed' },
			},
		},
		schemes: {
			...state.schemes,
			'classic-scheme': {
				key: 'classic-scheme',
				displayName: 'Classic Scheme',
				builtIn: true,
				data: w2kStandardColorScheme,
			},
			'my-custom': {
				key: 'my-custom',
				displayName: 'My Custom',
				builtIn: false,
				data: w2kClassicColorScheme,
			},
		},
		shortcuts: {
			0: {
				...state.shortcuts['0'],
				icon: '',
				position: { x: 0, y: 32 },
			} as DesktopState['shortcuts'][string],
		},
		debug: true,
	};
};

describe('a desktop with a persisted state', () => {
	beforeEach(() => {
		localStorage.clear();
		vi.useFakeTimers();
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	it('should start fresh instead of restoring a save from an earlier schema', () => {
		localStorage.setItem(PACKAGE_NAME_AND_VERSION, JSON.stringify(saveFromAnOlderBuild()));

		const desktopSlice = startDesktop();

		expect(desktopSlice.shortcuts$.value['0']?.position).toEqual({ x: 0, y: 0 });
		expect(desktopSlice.desktop$.value.debug).toBe(false);
	});

	it('should ignore a save that lost a key the desktop needs', () => {
		const { windows: _windows, ...saveWithoutWindows } = saveFromAnOlderBuild();
		localStorage.setItem(PERSISTENCE_KEY, JSON.stringify(saveWithoutWindows));

		const desktopSlice = startDesktop();

		expect(desktopSlice.desktop$.value.windows).toBeDefined();
		expect(desktopSlice.shortcuts$.value['0']?.position).toEqual({ x: 0, y: 0 });
	});

	it('should ignore saves with null or invalid values for required nested keys and windows', () => {
		const base = saveFromAnOlderBuild();
		const validWindow: WindowState = {
			...initialWindowState,
			processId: '1',
			program: 'testProgram',
		};
		const baseShortcut = base.shortcuts['0']!;
		const corruptSaves = [
			{ ...base, windows: null },
			{ ...base, activeScheme: null },
			{ ...base, activeScheme: { kind: 'standard-scheme', data: null } },
			{ ...base, shortcuts: null },
			{ ...base, activeProcessId: 123 },
			{ ...base, windows: { '1': { ...validWindow, width: null } } },
			{ ...base, windows: { '1': { ...validWindow, height: null } } },
			{ ...base, windows: { '1': { ...validWindow, zIndex: 'high' } } },
			{ ...base, windows: { '1': { ...validWindow, minimized: 'bogus' } } },
			{ ...base, windows: { '1': { ...validWindow, program: 42 } } },
			{ ...base, windows: { '1': { ...validWindow, titleBarIcon: 42 } } },
			{ ...base, shortcuts: { '0': { ...baseShortcut, selected: 'yes' } } },
			{ ...base, shortcuts: { '0': { ...baseShortcut, floating: null } } },
			{ ...base, shortcuts: { '0': { ...baseShortcut, renaming: 1 } } },
		];

		for (const corruptSave of corruptSaves) {
			localStorage.setItem(PERSISTENCE_KEY, JSON.stringify(corruptSave));
			const desktopSlice = startDesktop();

			expect(desktopSlice.desktop$.value.windows).toEqual({});
			expect(desktopSlice.shortcuts$.value['0']?.position).toEqual({ x: 0, y: 0 });
			expect(desktopSlice.desktop$.value.debug).toBe(false);
		}
	});

	it('should replace installed programs, remove deleted ones, and refresh built-in schemes', () => {
		localStorage.setItem(PERSISTENCE_KEY, JSON.stringify(saveFromAnOlderBuild()));

		const desktopSlice = startDesktop();

		expect(desktopSlice.programs$.value['testProgram']?.icon).toBe('test-icon');
		expect(desktopSlice.programs$.value['removedProgram']).toBeUndefined();
		expect(desktopSlice.schemes$.value['classic-scheme']?.data).toEqual(w2kClassicColorScheme);
		expect(desktopSlice.schemes$.value['my-custom']?.displayName).toBe('My Custom');
	});

	it('should settle mid-transition minimized and maximized window stages after hydration', () => {
		const base = saveFromAnOlderBuild();
		const makeWindow = (
			processId: string,
			minimized: WindowState['minimized'],
			maximized: WindowState['maximized'],
		): WindowState => ({
			...initialWindowState,
			processId,
			program: 'testProgram',
			minimized,
			maximized,
		});

		const saveWithTransitions: DesktopState = {
			...base,
			windows: {
				'1': makeWindow('1', 'start-minimizing', 'start-maximizing'),
				'2': makeWindow('2', 'minimizing', 'maximizing'),
				'3': makeWindow('3', 'start-unminimizing', 'start-restoring'),
				'4': makeWindow('4', 'unminimizing', 'restoring'),
			},
		};
		localStorage.setItem(PERSISTENCE_KEY, JSON.stringify(saveWithTransitions));

		const desktopSlice = startDesktop();
		const windows = desktopSlice.windows$.value;

		expect(windows['1']?.minimized).toBe(true);
		expect(windows['1']?.maximized).toBe(true);
		expect(windows['2']?.minimized).toBe(true);
		expect(windows['2']?.maximized).toBe(true);
		expect(windows['3']?.minimized).toBe(false);
		expect(windows['3']?.maximized).toBe(false);
		expect(windows['4']?.minimized).toBe(false);
		expect(windows['4']?.maximized).toBe(false);
	});

	it('should restore a moved shortcut', async () => {
		const movedPosition = { x: SHORTCUT_DISTANCE, y: SHORTCUT_DISTANCE * 2 };
		startDesktop().dicedShortcuts.get(0).internals.position$.set(movedPosition);
		await vi.advanceTimersByTimeAsync(150);

		expect(startDesktop().shortcuts$.value['0']?.position).toEqual(movedPosition);
	});
});
