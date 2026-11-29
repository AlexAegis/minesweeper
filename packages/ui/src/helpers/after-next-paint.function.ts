/**
 * Runs the callback after the next frame has been painted and returns a cancel
 * function that prevents pending callbacks from running.
 */
export const afterNextPaint = (callback: () => void): (() => void) => {
	let cancelled = false;
	let frameId = requestAnimationFrame(() => {
		if (cancelled) {
			return;
		}
		frameId = requestAnimationFrame(() => {
			if (!cancelled) {
				callback();
			}
		});
	});

	return () => {
		cancelled = true;
		cancelAnimationFrame(frameId);
	};
};
