import { Scope, type Slice, type TinySlicePlugin } from '@tinyslice/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
	PACKAGE_NAME_AND_VERSION,
	PERSISTENCE_KEY,
	documentMouseLeave$,
	documentPointerDown$,
	documentPointerUp$,
	initializeStoreBrowserFeatures,
	packageMetadata,
	type RootState,
} from './root.store.js';

interface TestState {
	debug: boolean;
	counter: number;
	nested: Record<string, number>;
	nothingYet?: string | undefined;
}

const createTestSlice = (debug: boolean) => {
	const scope = new Scope();
	const rootSlice$ = scope.createRootSlice({});
	const desktop$ = rootSlice$.addSlice(
		'desktop',
		{ debug, counter: 0, nested: {}, nothingYet: undefined } as TestState,
		{ defineInternals: (slice) => ({ debug$: slice.slice('debug') }) },
	);

	return {
		desktop$,
		counter$: desktop$.slice('counter'),
		debug$: desktop$.internals.debug$,
	};
};

const readPersistedState = (key = PERSISTENCE_KEY): TestState | undefined => {
	const persisted = localStorage.getItem(key);
	return persisted ? (JSON.parse(persisted) as TestState) : undefined;
};

describe('initializeStoreBrowserFeatures', () => {
	beforeEach(() => {
		localStorage.clear();
		vi.useFakeTimers();
	});

	afterEach(() => {
		vi.useRealTimers();
		vi.restoreAllMocks();
	});

	it('should not embed the package version in PERSISTENCE_KEY', () => {
		expect(PERSISTENCE_KEY).not.toContain(packageMetadata.version);
		expect(PERSISTENCE_KEY).toContain(packageMetadata.name);
	});

	it('should keep saving once the debug plugins are loaded', async () => {
		const noopDebugPlugin: TinySlicePlugin<RootState> = {
			register: () => undefined,
			start: () => undefined,
			stop: () => undefined,
		};
		const { desktop$, counter$ } = createTestSlice(true);
		initializeStoreBrowserFeatures(desktop$ as unknown as Slice<unknown, TestState, never>, {
			loadDebugPlugins: async () => Promise.resolve([noopDebugPlugin]),
		});

		await vi.advanceTimersByTimeAsync(150);

		counter$.set(42);
		await vi.advanceTimersByTimeAsync(150);

		expect(readPersistedState()?.counter).toBe(42);
	});

	it('should save without the debug plugins and avoid redundant setPlugins on startup', async () => {
		const { desktop$, counter$ } = createTestSlice(false);
		const setPluginsSpy = vi.spyOn(desktop$, 'setPlugins');
		initializeStoreBrowserFeatures(desktop$ as unknown as Slice<unknown, TestState, never>);

		expect(setPluginsSpy).toHaveBeenCalledTimes(1);

		counter$.set(42);
		await vi.advanceTimersByTimeAsync(150);

		expect(readPersistedState()?.counter).toBe(42);
	});

	it('should keep debug toggling alive after a failed debug plugin load', async () => {
		const noopDebugPlugin: TinySlicePlugin<RootState> = {
			register: () => undefined,
			start: () => undefined,
			stop: () => undefined,
		};
		let attempts = 0;
		const loadDebugPlugins = async (): Promise<TinySlicePlugin<RootState>[]> => {
			attempts += 1;
			if (attempts === 1) {
				throw new Error('chunk load failed');
			}
			return Promise.resolve([noopDebugPlugin]);
		};

		const { desktop$, debug$ } = createTestSlice(false);
		const setPluginsSpy = vi.spyOn(desktop$, 'setPlugins');
		initializeStoreBrowserFeatures(desktop$ as unknown as Slice<unknown, TestState, never>, {
			loadDebugPlugins,
		});

		debug$.set(true);
		await vi.advanceTimersByTimeAsync(0);
		expect(attempts).toBe(1);

		debug$.set(false);
		await vi.advanceTimersByTimeAsync(0);
		debug$.set(true);
		await vi.advanceTimersByTimeAsync(0);

		expect(attempts).toBe(2);
		expect(setPluginsSpy.mock.lastCall?.[0]).toContain(noopDebugPlugin);
	});

	it('should cancel an in-flight debug plugin load when debug toggles back to false', async () => {
		const noopDebugPlugin: TinySlicePlugin<RootState> = {
			register: () => undefined,
			start: () => undefined,
			stop: () => undefined,
		};
		let resolveLoad!: (plugins: TinySlicePlugin<RootState>[]) => void;
		const loadDebugPlugins = () =>
			new Promise<TinySlicePlugin<RootState>[]>((resolve) => {
				resolveLoad = resolve;
			});

		const { desktop$, debug$ } = createTestSlice(false);
		const setPluginsSpy = vi.spyOn(desktop$, 'setPlugins');
		initializeStoreBrowserFeatures(desktop$ as unknown as Slice<unknown, TestState, never>, {
			loadDebugPlugins,
		});

		debug$.set(true);
		await vi.advanceTimersByTimeAsync(0);
		debug$.set(false);
		await vi.advanceTimersByTimeAsync(0);

		resolveLoad([noopDebugPlugin]);
		await vi.advanceTimersByTimeAsync(0);

		expect(setPluginsSpy).toHaveBeenCalledTimes(1);
		for (const call of setPluginsSpy.mock.calls) {
			expect(call[0]).not.toContain(noopDebugPlugin);
		}
	});

	it('should restore a save that is only missing keys that started out undefined', () => {
		localStorage.setItem(
			PERSISTENCE_KEY,
			JSON.stringify({ debug: false, counter: 7, nested: { a: 1 } }),
		);

		const { desktop$ } = createTestSlice(false);
		initializeStoreBrowserFeatures(desktop$ as unknown as Slice<unknown, TestState, never>);

		expect(desktop$.value.counter).toBe(7);
	});

	it('should ignore a save that lost a key the state needs', () => {
		localStorage.setItem(PERSISTENCE_KEY, JSON.stringify({ counter: 7, nested: {} }));

		const { desktop$ } = createTestSlice(false);
		initializeStoreBrowserFeatures(desktop$ as unknown as Slice<unknown, TestState, never>);

		expect(desktop$.value.counter).toBe(0);
	});

	it('should ignore saves with null, array, or wrong-type values for required keys', () => {
		const invalidSaves: unknown[] = [
			null,
			[],
			{ debug: false, counter: 7, nested: null },
			{ debug: false, counter: 7, nested: [] },
			{ debug: 'false', counter: 7, nested: {} },
		];

		for (const invalidSave of invalidSaves) {
			localStorage.setItem(PERSISTENCE_KEY, JSON.stringify(invalidSave));
			const { desktop$ } = createTestSlice(false);
			initializeStoreBrowserFeatures(desktop$ as unknown as Slice<unknown, TestState, never>);

			expect(desktop$.value.counter).toBe(0);
			expect(desktop$.value.nested).toEqual({});
		}
	});

	it('should ignore and drop saves from earlier schema versions', () => {
		const legacySchema2Key = `${PACKAGE_NAME_AND_VERSION} [schema 2]`;
		localStorage.setItem(
			PACKAGE_NAME_AND_VERSION,
			JSON.stringify({ debug: false, counter: 7, nested: {} }),
		);
		localStorage.setItem(
			legacySchema2Key,
			JSON.stringify({ debug: false, counter: 9, nested: {} }),
		);

		const { desktop$ } = createTestSlice(false);
		initializeStoreBrowserFeatures(desktop$ as unknown as Slice<unknown, TestState, never>);

		expect(desktop$.value.counter).toBe(0);
		expect(localStorage.getItem(PACKAGE_NAME_AND_VERSION)).toBeNull();
		expect(localStorage.getItem(legacySchema2Key)).toBeNull();
	});

	it('should not throw when localStorage raises SecurityError', async () => {
		const securityError = new DOMException('storage denied', 'SecurityError');
		vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
			throw securityError;
		});
		vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
			throw securityError;
		});
		vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
			throw securityError;
		});

		const { desktop$, counter$ } = createTestSlice(false);
		expect(() =>
			initializeStoreBrowserFeatures(desktop$ as unknown as Slice<unknown, TestState, never>),
		).not.toThrow();

		counter$.set(5);
		await vi.advanceTimersByTimeAsync(150);
		expect(desktop$.value.counter).toBe(5);
	});

	it('should emit each document pointer event once across repeated initializations', async () => {
		const first = createTestSlice(false);
		const second = createTestSlice(false);
		initializeStoreBrowserFeatures(
			first.desktop$ as unknown as Slice<unknown, TestState, never>,
		);
		initializeStoreBrowserFeatures(
			second.desktop$ as unknown as Slice<unknown, TestState, never>,
		);

		let downCount = 0;
		let upCount = 0;
		let leaveCount = 0;
		const downSub = documentPointerDown$.subscribe(() => {
			downCount += 1;
		});
		const upSub = documentPointerUp$.subscribe(() => {
			upCount += 1;
		});
		const leaveSub = documentMouseLeave$.subscribe(() => {
			leaveCount += 1;
		});

		document.dispatchEvent(new Event('pointerdown'));
		document.dispatchEvent(new Event('pointerup'));
		document.dispatchEvent(new Event('mouseleave'));
		await vi.advanceTimersByTimeAsync(0);

		downSub.unsubscribe();
		upSub.unsubscribe();
		leaveSub.unsubscribe();

		expect(downCount).toBe(1);
		expect(upCount).toBe(1);
		expect(leaveCount).toBe(1);
	});
});
