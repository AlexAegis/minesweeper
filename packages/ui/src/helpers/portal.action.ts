const mountToTarget = (node: HTMLElement, selectors: string | string[]): void => {
	const list = Array.isArray(selectors) ? selectors : [selectors];
	for (const selector of list) {
		const target = document.querySelector<HTMLElement>(selector);
		if (target) {
			if (node.parentElement !== target) {
				target.append(node);
			}
			break;
		}
	}
};

export const portal = (
	node: HTMLElement,
	selectors: string | string[],
): { update: (nextSelectors: string | string[]) => void; destroy: () => void } => {
	mountToTarget(node, selectors);

	return {
		update(nextSelectors: string | string[]) {
			mountToTarget(node, nextSelectors);
		},
		destroy() {
			node.remove();
		},
	};
};
