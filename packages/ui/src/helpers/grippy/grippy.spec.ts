import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Rectangle } from '../../components/rectangle.interface.js';
import { GrippyContainer } from './grippy.js';

const mockRect = (rect: Rectangle): DOMRect =>
	({
		x: rect.x,
		y: rect.y,
		left: rect.x,
		top: rect.y,
		width: rect.width,
		height: rect.height,
		right: rect.x + rect.width,
		bottom: rect.y + rect.height,
		toJSON: () => rect,
	}) as DOMRect;

const createPointerEvent = (
	type: string,
	coords: { clientX: number; clientY: number },
): PointerEvent =>
	new MouseEvent(type, {
		bubbles: true,
		clientX: coords.clientX,
		clientY: coords.clientY,
	}) as unknown as PointerEvent;

describe('GrippyContainer', () => {
	afterEach(() => {
		document.body.replaceChildren();
	});

	it('should remove distinct target/handle handlers without leaking or removing siblings', () => {
		const containerEl = document.createElement('div');
		const windowEl = document.createElement('div');
		const titleBarEl = document.createElement('div');
		windowEl.append(titleBarEl);
		containerEl.append(windowEl);
		document.body.append(containerEl);

		const grippy = new GrippyContainer({ rootElement: containerEl });
		grippy.initialize(containerEl);

		const dragHandler = grippy.draggable({
			target: windowEl,
			handle: titleBarEl,
			handleCursor: 'move',
		});
		const resizeHandler = grippy.resizable({
			target: windowEl,
			edgeInnerWidth: 3,
		});

		const dragDestroySpy = vi.spyOn(dragHandler, 'destroy');
		const resizeDestroySpy = vi.fn();
		resizeHandler.destroy = resizeDestroySpy;

		expect(titleBarEl.style.cursor).toBe('move');

		dragHandler.unsubscribe();

		expect(dragDestroySpy).toHaveBeenCalledTimes(1);
		expect(titleBarEl.style.cursor).toBe('');
		expect(resizeDestroySpy).not.toHaveBeenCalled();

		const internalMap = grippy as unknown as {
			handlersByHandleElement: Map<Element, unknown[]>;
			allHandlers: Set<unknown>;
		};
		expect(internalMap.handlersByHandleElement.has(titleBarEl)).toBe(false);
		expect(internalMap.handlersByHandleElement.get(windowEl)).toEqual([resizeHandler]);
		expect(internalMap.allHandlers.has(dragHandler)).toBe(false);
		expect(internalMap.allHandlers.has(resizeHandler)).toBe(true);

		resizeHandler.unsubscribe();

		expect(resizeDestroySpy).toHaveBeenCalledTimes(1);
		expect(internalMap.handlersByHandleElement.size).toBe(0);
		expect(internalMap.allHandlers.size).toBe(0);

		grippy.unsubscribe();
	});

	it('should still destroy a handler when another handler stays on the same handle element', () => {
		const containerEl = document.createElement('div');
		const targetEl = document.createElement('div');
		containerEl.append(targetEl);
		document.body.append(containerEl);

		const grippy = new GrippyContainer({ rootElement: containerEl });
		grippy.initialize(containerEl);

		const dragHandler = grippy.draggable({ target: targetEl, handleCursor: 'grab' });
		const resizeHandler = grippy.resizable({ target: targetEl, edgeInnerWidth: 3 });

		const dragDestroySpy = vi.spyOn(dragHandler, 'destroy');
		dragHandler.unsubscribe();

		expect(dragDestroySpy).toHaveBeenCalledTimes(1);
		expect(targetEl.style.cursor).toBe('');

		const internalMap = grippy as unknown as {
			handlersByHandleElement: Map<Element, unknown[]>;
			allHandlers: Set<unknown>;
		};
		expect(internalMap.handlersByHandleElement.get(targetEl)).toEqual([resizeHandler]);
		expect(internalMap.allHandlers.has(dragHandler)).toBe(false);
		expect(internalMap.allHandlers.has(resizeHandler)).toBe(true);

		resizeHandler.unsubscribe();
		grippy.unsubscribe();
	});

	it('should use consistent local coordinates for resize hitboxes and deltas under zoom = 2', () => {
		const containerEl = document.createElement('div');
		const windowEl = document.createElement('div');
		containerEl.append(windowEl);
		document.body.append(containerEl);

		vi.spyOn(containerEl, 'getBoundingClientRect').mockReturnValue(
			mockRect({ x: 0, y: 0, width: 1000, height: 600 }),
		);
		vi.spyOn(windowEl, 'getBoundingClientRect').mockReturnValue(
			mockRect({ x: 200, y: 100, width: 400, height: 300 }),
		);

		const grippy = new GrippyContainer({ rootElement: containerEl, zoom: 2 });
		grippy.initialize(containerEl);

		let lastResize: Rectangle | undefined;
		const resizeHandler = grippy.resizable({
			target: windowEl,
			edgeInnerWidth: 3,
			listeners: {
				resize: (data) => {
					lastResize = data.resize;
				},
			},
		});

		const downEvent = createPointerEvent('pointerdown', { clientX: 598, clientY: 250 });
		windowEl.dispatchEvent(downEvent);

		expect(resizeHandler.preferredCursor?.(downEvent)).toBe('ew-resize');

		const moveEvent = createPointerEvent('pointermove', { clientX: 638, clientY: 250 });
		document.dispatchEvent(moveEvent);

		expect(lastResize).toEqual({
			x: 100,
			y: 50,
			width: 220,
			height: 150,
		});

		document.dispatchEvent(createPointerEvent('pointerup', { clientX: 638, clientY: 250 }));
		resizeHandler.unsubscribe();
		grippy.unsubscribe();
	});
});
