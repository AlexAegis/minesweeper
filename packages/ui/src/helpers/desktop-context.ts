import { getContext, setContext } from 'svelte';
import type { GrippyContainer } from './grippy/grippy.js';

const GRIPPY_CONTEXT_KEY = Symbol('w2k-grippy');

export const setGrippyContext = (grippy: GrippyContainer): void => {
	setContext(GRIPPY_CONTEXT_KEY, grippy);
};

export const getGrippyContext = (): GrippyContainer | undefined => {
	return getContext<GrippyContainer | undefined>(GRIPPY_CONTEXT_KEY);
};
