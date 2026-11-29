import type { ActionPacket } from '@tinyslice/core';
import { Subject, filter, finalize, map, of, takeUntil, timer, type Observable } from 'rxjs';
import type { WindowState } from '../components/window-state.interface.js';
import type { ProcessId } from './desktop.store.js';

const settleMinimizedState = (value: WindowState['minimized']): boolean =>
	typeof value === 'boolean' ? value : value === 'minimizing' || value === 'start-minimizing';

const settleMaximizedState = (value: WindowState['maximized']): boolean =>
	typeof value === 'boolean' ? value : value === 'maximizing' || value === 'start-maximizing';

export const settleWindowTransitions = (
	windows: Record<string, WindowState>,
): Record<string, WindowState> => {
	let changed = false;
	const settled: Record<string, WindowState> = {};
	for (const [id, win] of Object.entries(windows)) {
		const minimized = settleMinimizedState(win.minimized);
		const maximized = settleMaximizedState(win.maximized);
		if (minimized !== win.minimized || maximized !== win.maximized) {
			changed = true;
			settled[id] = { ...win, minimized, maximized };
		} else {
			settled[id] = win;
		}
	}
	return changed ? settled : windows;
};

export type WindowTransitionAxis = 'minimized' | 'maximized';

export interface WindowTransitionRequest<State extends { processId: ProcessId }> {
	axis: WindowTransitionAxis;
	states: State[];
	time: number;
	createStartActionPacket: (state: State) => ActionPacket;
	createFinishActionPacket: (state: State) => ActionPacket;
	isFinishStillRelevant: (state: State) => boolean;
}

export const createWindowTransitionScheduler = () => {
	const tokens = new Map<string, number>();
	const cancelSubjects = new Map<string, Subject<void>>();

	const beginAxisTransition = (key: string): { token: number; cancel$: Subject<void> } => {
		const previousCancel = cancelSubjects.get(key);
		if (previousCancel) {
			previousCancel.next();
			previousCancel.complete();
		}
		const cancel$ = new Subject<void>();
		cancelSubjects.set(key, cancel$);
		const token = (tokens.get(key) ?? 0) + 1;
		tokens.set(key, token);
		return { token, cancel$ };
	};

	const schedule = <State extends { processId: ProcessId }>(
		request: WindowTransitionRequest<State>,
	): Observable<ActionPacket>[] => {
		const observables: Observable<ActionPacket>[] = [];
		for (const state of request.states) {
			const axisKey = `${state.processId}:${request.axis}`;
			const { token, cancel$ } = beginAxisTransition(axisKey);
			observables.push(of(request.createStartActionPacket(state)));
			observables.push(
				timer(request.time).pipe(
					takeUntil(cancel$),
					filter(
						() => tokens.get(axisKey) === token && request.isFinishStillRelevant(state),
					),
					map(() => request.createFinishActionPacket(state)),
					finalize(() => {
						if (cancelSubjects.get(axisKey) === cancel$) {
							cancelSubjects.delete(axisKey);
							cancel$.complete();
						}
					}),
				),
			);
		}
		return observables;
	};

	return { schedule };
};
