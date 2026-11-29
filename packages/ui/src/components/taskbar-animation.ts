import { getZoom } from '../helpers/w2k-globals.js';
import { formatPid, getWorkspaceRectangle } from '../store/desktop.store.js';
import type { BaseWindowState } from './window-state.interface.js';

export interface TaskBarAnimationFrame {
	x: number;
	y: number;
	width: number;
}

export interface MaximizeAnimationResult {
	style: string;
	capturedWindowedFrame?: TaskBarAnimationFrame | undefined;
}

export const formatAnimationVariables = (
	from: TaskBarAnimationFrame,
	to: TaskBarAnimationFrame,
): string =>
	`--titlebar-from-x: ${from.x}px; \
--titlebar-from-y: ${from.y}px; \
--titlebar-from-width: ${from.width}px; \
--titlebar-to-x: ${to.x}px; \
--titlebar-to-y: ${to.y}px; \
--titlebar-to-width: ${to.width}px;`;

export const getMinimizeAnimation = (
	process: BaseWindowState,
	stage: 'minimizing' | 'unminimizing',
): string | undefined => {
	const buttonId = formatPid(process.processId, 'taskbar');
	const windowId = formatPid(process.processId, 'window');

	const buttonElement = document.querySelector(`#${buttonId}`);
	const titleBarElement = document.querySelector(`#${windowId} .title-bar`);

	if (!buttonElement || !titleBarElement) {
		return undefined;
	}

	const zoom = getZoom();
	const titleBarRect = titleBarElement.getBoundingClientRect();
	const buttonRect = buttonElement.getBoundingClientRect();
	const buttonOffset: TaskBarAnimationFrame = {
		x: buttonRect.x / zoom,
		y: buttonRect.y / zoom,
		width: buttonRect.width / zoom,
	};
	const windowOffset: TaskBarAnimationFrame = {
		x: titleBarRect.x / zoom,
		y: titleBarRect.y / zoom,
		width: titleBarRect.width / zoom,
	};

	const fromOffset = stage === 'minimizing' ? windowOffset : buttonOffset;
	const toOffset = stage === 'minimizing' ? buttonOffset : windowOffset;

	return formatAnimationVariables(fromOffset, toOffset);
};

export const computeMaximizeAnimation = (
	windowElement: HTMLElement | undefined,
	windowState: BaseWindowState,
	stage: 'maximizing' | 'restoring',
	lastWindowedTitleBarFrame: TaskBarAnimationFrame | undefined,
): MaximizeAnimationResult | undefined => {
	const workspaceRect = getWorkspaceRectangle();
	const titleBarElement = windowElement?.querySelector('.title-bar');

	if (!workspaceRect || !windowElement || !titleBarElement) {
		return undefined;
	}

	const zoom = getZoom();
	const windowRect = windowElement.getBoundingClientRect();
	const titleBarRect = titleBarElement.getBoundingClientRect();

	const insetX = (titleBarRect.x - windowRect.x) / zoom;
	const insetY = (titleBarRect.y - windowRect.y) / zoom;

	const capturedWindowedFrame: TaskBarAnimationFrame | undefined =
		stage === 'maximizing'
			? {
					x: titleBarRect.x / zoom,
					y: titleBarRect.y / zoom,
					width: titleBarRect.width / zoom,
				}
			: undefined;

	const fallbackWidth = Math.max(
		0,
		Math.max(windowState.width, windowState.minWidth) - 2 * insetX,
	);
	const windowedOffset: TaskBarAnimationFrame = capturedWindowedFrame ??
		lastWindowedTitleBarFrame ?? {
			x: workspaceRect.x + windowState.position.x + insetX,
			y: workspaceRect.y + windowState.position.y + insetY,
			width: fallbackWidth,
		};

	const maximizedOffset: TaskBarAnimationFrame = {
		x: workspaceRect.x + insetX,
		y: workspaceRect.y + insetY,
		width: Math.max(0, workspaceRect.width - 2 * insetX),
	};

	const fromOffset = stage === 'restoring' ? maximizedOffset : windowedOffset;
	const toOffset = stage === 'maximizing' ? maximizedOffset : windowedOffset;

	return {
		style: formatAnimationVariables(fromOffset, toOffset),
		capturedWindowedFrame,
	};
};
