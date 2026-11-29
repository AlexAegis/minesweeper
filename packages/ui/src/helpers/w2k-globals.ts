import type { CoordinateLike } from '@w2k/common';

export interface W2kGlobal {
	w2kZoom: number;
}

export const readGlobal = <K extends keyof W2kGlobal>(key: K): W2kGlobal[K] => {
	return (globalThis as unknown as W2kGlobal)[key];
};

export const writeGlobal = <K extends keyof W2kGlobal>(key: K, value: W2kGlobal[K]): void => {
	(globalThis as unknown as W2kGlobal)[key] = value;
};

export const getZoom = (): number => readGlobal('w2kZoom') || 1;

export const getPointerLocalPosition = (event: MouseEvent): CoordinateLike => {
	const zoom = getZoom();
	return {
		x: event.clientX / zoom,
		y: event.clientY / zoom,
	};
};
