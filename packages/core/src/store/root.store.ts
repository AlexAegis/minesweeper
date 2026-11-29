import type { Slice, TinySlicePlugin } from '@tinyslice/core';
import { TinySliceHydrationPlugin } from '@tinyslice/hydration-plugin';
import {
	Subject,
	asyncScheduler,
	catchError,
	distinctUntilChanged,
	from,
	fromEvent,
	of,
	scheduled,
	skipWhile,
	switchMap,
	tap,
	type Observable,
} from 'rxjs';
import { packageMetadata } from './package-metadata.js';

export const BROWSER_TAG = '[browser]';

export { packageMetadata };

export interface RootState {
	debug: boolean;
}

export const PACKAGE_NAME_AND_VERSION = `${packageMetadata.name} (${packageMetadata.version})`;

/**
 * Bump this whenever the persisted state changes shape in a way an older save
 * cannot satisfy. Saves are restored verbatim, so without a version in the key
 * a save keeps overriding the current initial state with whatever the code
 * stored back then, forever.
 *
 * The package version can't do this job: the state shape moves independently of
 * releases, and it stood still at 4.1.0 while shortcuts gained icons and their
 * positions moved onto a 75px snap grid.
 */
export const PERSISTED_STATE_SCHEMA_VERSION = 3;

export const PERSISTENCE_KEY = `${packageMetadata.name} [schema ${PERSISTED_STATE_SCHEMA_VERSION}]`;

/**
 * Keys written by earlier schema versions. They are dropped on startup so no
 * save from an incompatible shape lingers in a returning visitor's browser.
 */
const LEGACY_PERSISTENCE_KEYS: string[] = [
	PACKAGE_NAME_AND_VERSION,
	`${PACKAGE_NAME_AND_VERSION} [schema 2]`,
];

export interface StoreBrowserFeatureOptions {
	validateRetrieved?: ((state: unknown) => boolean) | undefined;
	loadDebugPlugins?: (() => Promise<TinySlicePlugin<RootState>[]>) | undefined;
}

const documentPointerDownSubject$ = new Subject<PointerEvent>();
const documentPointerUpSubject$ = new Subject<PointerEvent>();
const documentMouseLeaveSubject$ = new Subject<PointerEvent>();

export const documentPointerDown$ = documentPointerDownSubject$.asObservable();
export const documentPointerUp$ = documentPointerUpSubject$.asObservable();
export const documentMouseLeave$ = documentMouseLeaveSubject$.asObservable();

const attachedDocuments = new WeakSet<Document>();

const attachDocumentListenersOnce = (): void => {
	if (typeof document === 'undefined' || attachedDocuments.has(document)) {
		return;
	}
	attachedDocuments.add(document);

	scheduled(fromEvent<PointerEvent>(document, 'pointerdown'), asyncScheduler)
		.pipe(tap(documentPointerDownSubject$))
		.subscribe();

	scheduled(fromEvent<PointerEvent>(document, 'pointerup'), asyncScheduler)
		.pipe(tap(documentPointerUpSubject$))
		.subscribe();

	scheduled(fromEvent<PointerEvent>(document, 'mouseleave'), asyncScheduler)
		.pipe(tap(documentMouseLeaveSubject$))
		.subscribe();
};

const dropLegacyPersistedState = (): void => {
	try {
		for (const legacyKey of LEGACY_PERSISTENCE_KEYS) {
			localStorage.removeItem(legacyKey);
		}
		const versionedPrefix = `${packageMetadata.name} (`;
		const keysToRemove: string[] = [];
		for (let i = 0; i < localStorage.length; i++) {
			const key = localStorage.key(i);
			if (key && key !== PERSISTENCE_KEY && key.startsWith(versionedPrefix)) {
				keysToRemove.push(key);
			}
		}
		for (const key of keysToRemove) {
			localStorage.removeItem(key);
		}
	} catch {
		return;
	}
};

const safeGetPersistedState = (key: string): RootState | undefined => {
	try {
		const persistedState = localStorage.getItem(key);
		return persistedState ? (JSON.parse(persistedState) as RootState) : undefined;
	} catch {
		return undefined;
	}
};

const safeSetPersistedState = (key: string, state: RootState): void => {
	try {
		localStorage.setItem(key, JSON.stringify(state));
	} catch {
		return;
	}
};

const safeRemovePersistedState = (key: string): void => {
	try {
		localStorage.removeItem(key);
	} catch {
		return;
	}
};

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
	typeof value === 'object' && value !== null && !Array.isArray(value);

const matchesValueKind = (candidate: unknown, template: unknown): boolean => {
	if (template === undefined) {
		return true;
	}
	if (template === null) {
		return candidate === null;
	}
	if (Array.isArray(template)) {
		return Array.isArray(candidate);
	}
	if (typeof template === 'object') {
		return isPlainObject(candidate);
	}
	return typeof candidate === typeof template;
};

/**
 * Development aids, loaded on demand: on a deployed page they would log every
 * action into a visitor's console and pull in chunks nobody asked for.
 */
const defaultLoadDebugPlugins = async (): Promise<TinySlicePlugin<RootState>[]> => {
	const [devtools, logger] = await Promise.all([
		import('@tinyslice/devtools-plugin'),
		import('@tinyslice/logger-plugin'),
	]);

	return [
		new devtools.TinySliceDevtoolPlugin<RootState>({
			name: PACKAGE_NAME_AND_VERSION,
		}),
		new logger.TinySliceLoggerPlugin<RootState>({
			onlyTimers: true,
			disableGrouping: false,
			ignoreActions: [/.*timer.*/, /.*move.*/, /.*resize.*/],
		}),
	];
};

export const initializeStoreBrowserFeatures = <
	// eslint-disable-next-line @typescript-eslint/no-explicit-any
	S extends Slice<any, any, { debug$: Observable<boolean> }>,
>(
	slice: S,
	options: StoreBrowserFeatureOptions = {},
) => {
	attachDocumentListenersOnce();
	dropLegacyPersistedState();

	const requiredEntries = Object.entries(slice.value as Record<string, unknown>).filter(
		([_key, value]) => value !== undefined,
	);

	const hasTheShapeOfTheInitialState = (state: unknown): state is RootState => {
		if (!isPlainObject(state)) {
			return false;
		}
		const hasTopLevelShape = requiredEntries.every(
			([key, initialValue]) =>
				Object.hasOwn(state, key) && matchesValueKind(state[key], initialValue),
		);
		if (!hasTopLevelShape) {
			return false;
		}
		return options.validateRetrieved ? options.validateRetrieved(state) : true;
	};

	const persistencePlugins: TinySlicePlugin<RootState>[] = [
		new TinySliceHydrationPlugin<RootState>(PERSISTENCE_KEY, {
			validateRetrieved: hasTheShapeOfTheInitialState,
			getter: safeGetPersistedState,
			setter: safeSetPersistedState,
			remover: safeRemovePersistedState,
		}),
	];

	slice.setPlugins(persistencePlugins);

	const loadDebugPlugins = options.loadDebugPlugins ?? defaultLoadDebugPlugins;
	let debugPluginsAttached = false;

	slice.createEffect(
		slice.internals.debug$.pipe(
			distinctUntilChanged(),
			skipWhile((debug) => !debug),
			switchMap((debug) =>
				debug
					? from(loadDebugPlugins()).pipe(
							catchError(() => of([] as TinySlicePlugin<RootState>[])),
						)
					: of([] as TinySlicePlugin<RootState>[]),
			),
			tap((debugPlugins) => {
				if (debugPlugins.length > 0 || debugPluginsAttached) {
					debugPluginsAttached = debugPlugins.length > 0;
					slice.setPlugins([...persistencePlugins, ...debugPlugins]);
				}
			}),
		),
	);

	return slice;
};
