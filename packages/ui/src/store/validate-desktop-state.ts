import type { DesktopState } from './desktop.store.js';

const isRecord = (value: unknown): value is Record<string, unknown> =>
	typeof value === 'object' && value !== null && !Array.isArray(value);

const isFiniteNumber = (value: unknown): value is number =>
	typeof value === 'number' && Number.isFinite(value);

const isOptionalString = (value: unknown): boolean =>
	value === undefined || typeof value === 'string';

const isCoordinateLike = (value: unknown): boolean =>
	isRecord(value) && isFiniteNumber(value['x']) && isFiniteNumber(value['y']);

const isColorRgb = (value: unknown): boolean =>
	isRecord(value) &&
	isFiniteNumber(value['r']) &&
	isFiniteNumber(value['g']) &&
	isFiniteNumber(value['b']);

const isDesktopColorScheme = (value: unknown): boolean => {
	if (!isRecord(value)) {
		return false;
	}
	const desktop = value['desktop'];
	const objects3D = value['objects3D'];
	const activeTitleBar = value['activeTitleBar'];
	return (
		isRecord(desktop) &&
		isColorRgb(desktop['color1']) &&
		isRecord(objects3D) &&
		isColorRgb(objects3D['color1']) &&
		isRecord(activeTitleBar) &&
		isColorRgb(activeTitleBar['color1']) &&
		isColorRgb(activeTitleBar['color2'])
	);
};

const VALID_SCHEME_KINDS = new Set(['standard-scheme', 'classic-scheme', 'custom-scheme']);
const VALID_MINIMIZED_STAGES = new Set([
	'start-minimizing',
	'minimizing',
	'start-unminimizing',
	'unminimizing',
]);
const VALID_MAXIMIZED_STAGES = new Set([
	'start-maximizing',
	'maximizing',
	'start-restoring',
	'restoring',
]);

const isDesktopScheme = (value: unknown): boolean =>
	isRecord(value) &&
	typeof value['kind'] === 'string' &&
	VALID_SCHEME_KINDS.has(value['kind']) &&
	isDesktopColorScheme(value['data']);

const isWindowMinimizationState = (value: unknown): boolean =>
	typeof value === 'boolean' || (typeof value === 'string' && VALID_MINIMIZED_STAGES.has(value));

const isWindowMaximizationState = (value: unknown): boolean =>
	typeof value === 'boolean' || (typeof value === 'string' && VALID_MAXIMIZED_STAGES.has(value));

const isValidWindowEntry = (value: unknown): boolean =>
	isRecord(value) &&
	typeof value['processId'] === 'string' &&
	typeof value['title'] === 'string' &&
	isOptionalString(value['program']) &&
	isOptionalString(value['titleBarIcon']) &&
	typeof value['active'] === 'boolean' &&
	typeof value['resizable'] === 'boolean' &&
	isCoordinateLike(value['position']) &&
	isFiniteNumber(value['width']) &&
	isFiniteNumber(value['height']) &&
	isFiniteNumber(value['minWidth']) &&
	isFiniteNumber(value['minHeight']) &&
	isFiniteNumber(value['zIndex']) &&
	isWindowMinimizationState(value['minimized']) &&
	isWindowMaximizationState(value['maximized']);

const isValidShortcutEntry = (value: unknown): boolean =>
	isRecord(value) &&
	isFiniteNumber(value['shortcutId']) &&
	typeof value['program'] === 'string' &&
	typeof value['name'] === 'string' &&
	typeof value['selected'] === 'boolean' &&
	typeof value['floating'] === 'boolean' &&
	typeof value['renaming'] === 'boolean' &&
	isCoordinateLike(value['position']);

const isValidSchemeEntry = (value: unknown): boolean =>
	isRecord(value) &&
	typeof value['key'] === 'string' &&
	typeof value['displayName'] === 'string' &&
	typeof value['builtIn'] === 'boolean' &&
	isDesktopColorScheme(value['data']);

export const isValidDesktopState = (state: unknown): state is DesktopState => {
	if (!isRecord(state)) {
		return false;
	}
	if (
		!isRecord(state['windows']) ||
		!isRecord(state['programs']) ||
		!isRecord(state['shortcuts']) ||
		!isRecord(state['schemes'])
	) {
		return false;
	}
	if (
		typeof state['nextProcessId'] !== 'string' ||
		typeof state['startMenuOpen'] !== 'boolean' ||
		typeof state['debug'] !== 'boolean' ||
		!isOptionalString(state['activeProcessId']) ||
		!isOptionalString(state['lastSpawned']) ||
		!isDesktopScheme(state['activeScheme'])
	) {
		return false;
	}

	return (
		Object.values(state['windows']).every(isValidWindowEntry) &&
		Object.values(state['shortcuts']).every(isValidShortcutEntry) &&
		Object.values(state['schemes']).every(isValidSchemeEntry)
	);
};
