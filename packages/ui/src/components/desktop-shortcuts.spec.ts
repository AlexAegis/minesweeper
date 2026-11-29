import { Scope, type Slice } from '@tinyslice/core';
import { mount, tick, unmount } from 'svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GrippyContainer } from '../helpers/grippy/grippy.js';
import { writeGlobal } from '../helpers/w2k-globals.js';
import { createDesktopSlice, type ProgramState } from '../store/desktop.store.js';
import DesktopShortcuts from './desktop-shortcuts.svelte';
import type { BaseWindowState, WindowState } from './window-state.interface.js';

const testProgramInstallation: ProgramState = {
	name: 'testProgram',
	icon: 'test-icon.png',
	initialWindowState: { title: 'Test Program', titleBarIcon: 'test-title-bar-icon.png' },
};

const attach = (parentSlice: Slice<Record<string, WindowState>, BaseWindowState>, key: string) => ({
	programSlice: parentSlice.addSlice(key, {}),
});

const renderDesktopShortcuts = () => {
	const scope = new Scope();
	const desktopSlice = createDesktopSlice(scope.createRootSlice({}), {
		testProgram: { attach, installEntry: testProgramInstallation },
	});

	const target = document.createElement('div');
	document.body.append(target);

	const grippy = new GrippyContainer();
	grippy.initialize(target);

	const component = mount(DesktopShortcuts, { target, props: { grippy, desktopSlice } });

	return { component, target, desktopSlice, grippy };
};

describe('DesktopShortcuts', () => {
	afterEach(() => {
		vi.restoreAllMocks();
		writeGlobal('w2kZoom', 1);
		document.body.replaceChildren();
	});

	it('should show the icon of the program a shortcut points to', () => {
		const { component, target } = renderDesktopShortcuts();

		const icon = target.querySelector<HTMLImageElement>('.shortcut img.icon');

		expect(icon?.getAttribute('src')).toBe('test-icon.png');
		expect(icon?.alt).toBe('Test Program');

		void unmount(component);
	});

	it('should follow the program when its icon changes', async () => {
		const { component, target, desktopSlice } = renderDesktopShortcuts();

		desktopSlice.programs$.update({
			testProgram: { ...testProgramInstallation, icon: 'different-icon.png' },
		});
		await Promise.resolve();

		expect(target.querySelector('.shortcut img.icon')?.getAttribute('src')).toBe(
			'different-icon.png',
		);

		void unmount(component);
	});

	it('should evaluate marquee overlap in local coordinates under zoom = 2', async () => {
		writeGlobal('w2kZoom', 2);
		const scope = new Scope();
		const desktopSlice = createDesktopSlice(scope.createRootSlice({}), {
			testProgram: { attach, installEntry: testProgramInstallation },
		});

		const workspace = document.createElement('div');
		workspace.id = 'workspace';
		document.body.append(workspace);

		vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
			this: HTMLElement,
		) {
			if (this.id === 'workspace') {
				return { x: 0, y: 0, width: 1000, height: 600 } as DOMRect;
			}
			return { x: 20, y: 4, width: 64, height: 64 } as DOMRect;
		});

		const grippy = new GrippyContainer({ rootElement: workspace, zoom: 2 });
		grippy.initialize(workspace);

		const missCheck = mount(DesktopShortcuts, {
			target: workspace,
			props: { grippy, desktopSlice, selectArea: { x: 50, y: 50, width: 20, height: 20 } },
		});
		await tick();
		expect(desktopSlice.shortcuts$.value['0']?.selected).toBe(false);
		await unmount(missCheck);

		const hitCheck = mount(DesktopShortcuts, {
			target: workspace,
			props: { grippy, desktopSlice, selectArea: { x: 15, y: 10, width: 20, height: 20 } },
		});
		await tick();
		expect(desktopSlice.shortcuts$.value['0']?.selected).toBe(true);
		await unmount(hitCheck);
		grippy.unsubscribe();
	});
});
