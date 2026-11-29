import { Scope, type Slice } from '@tinyslice/core';
import {
	createDesktopSlice,
	w2kClassicColorScheme,
	w2kStandardColorScheme,
	type BaseWindowState,
	type ProgramState,
	type WindowState,
} from '@w2k/ui';
import { mount, tick, unmount } from 'svelte';
import { afterEach, describe, expect, it } from 'vitest';
import DisplayProperties from '../display-properties.svelte';

const testProgram: ProgramState = {
	name: 'displayProperties',
	icon: 'dp.png',
	initialWindowState: { title: 'Display Properties', titleBarIcon: 'dp.png' },
};

const attach = (parentSlice: Slice<Record<string, WindowState>, BaseWindowState>, key: string) => ({
	programSlice: parentSlice.addSlice(key, {}),
});

const createTestDesktop = () => {
	const scope = new Scope();
	return createDesktopSlice(scope.createRootSlice({}), {
		displayProperties: { attach, installEntry: testProgram },
	});
};

describe('DisplayProperties and AppearanceSettings', () => {
	afterEach(() => {
		document.body.replaceChildren();
	});

	it('should enable Apply for Classic Scheme, update preview class, and link all labels', async () => {
		const desktopSlice = createTestDesktop();
		desktopSlice.desktop$.internals.actions.spawnProgram.next('displayProperties');
		const [processId] = Object.keys(desktopSlice.windows$.value);
		const windowState = desktopSlice.windows$.value[processId!]!;

		const target = document.createElement('div');
		document.body.append(target);

		const component = mount(DisplayProperties, {
			target,
			props: { desktopSlice, windowState },
		});
		await tick();

		const preview = target.querySelector<HTMLElement>('.appearance-preview')!;
		expect(preview.classList.contains('standard-scheme')).toBe(true);
		expect(preview.classList.contains('custom-scheme')).toBe(false);

		const labels = [...target.querySelectorAll<HTMLLabelElement>('label[for]')];
		expect(labels.length).toBeGreaterThan(0);
		for (const label of labels) {
			const forId = label.getAttribute('for')!;
			expect(target.querySelector(`#${forId}`)).not.toBeNull();
		}

		const applyButton = [...target.querySelectorAll<HTMLButtonElement>('button')].find(
			(button) => button.textContent?.trim() === 'Apply',
		)!;
		expect(applyButton.disabled).toBe(true);

		const schemeSelect = target.querySelector<HTMLSelectElement>(
			'select[name="schemeSelector"]',
		)!;
		schemeSelect.value = 'classic-scheme';
		schemeSelect.dispatchEvent(new Event('change', { bubbles: true }));
		await tick();

		expect(preview.classList.contains('classic-scheme')).toBe(true);
		expect(applyButton.disabled).toBe(false);

		applyButton.click();
		await tick();

		expect(desktopSlice.activeSchemeKind$.value).toBe('classic-scheme');
		expect(desktopSlice.activeSchemeData$.value).toEqual(w2kClassicColorScheme);
		expect(applyButton.disabled).toBe(true);

		schemeSelect.value = 'standard-scheme';
		schemeSelect.dispatchEvent(new Event('change', { bubbles: true }));
		await tick();
		expect(preview.classList.contains('standard-scheme')).toBe(true);
		expect(applyButton.disabled).toBe(false);

		applyButton.click();
		await tick();
		expect(desktopSlice.activeSchemeKind$.value).toBe('standard-scheme');
		expect(desktopSlice.activeSchemeData$.value).toEqual(w2kStandardColorScheme);

		await unmount(component);
	});

	it('should preserve forked custom scheme colors when switching to Classic and back to Custom', async () => {
		const desktopSlice = createTestDesktop();
		desktopSlice.desktop$.internals.actions.spawnProgram.next('displayProperties');
		const [processId] = Object.keys(desktopSlice.windows$.value);
		const windowState = desktopSlice.windows$.value[processId!]!;

		const target = document.createElement('div');
		document.body.append(target);

		const component = mount(DisplayProperties, {
			target,
			props: { desktopSlice, windowState },
		});
		await tick();

		const preview = target.querySelector<HTMLElement>('.appearance-preview')!;
		const schemeSelect = target.querySelector<HTMLSelectElement>(
			'select[name="schemeSelector"]',
		)!;
		const itemSelect = target.querySelector<HTMLSelectElement>('select[name="schemeItem"]')!;

		itemSelect.value = 'desktop';
		itemSelect.dispatchEvent(new Event('change', { bubbles: true }));
		await tick();

		const color1Button = target.querySelector<HTMLButtonElement>('#schemeItemColor1')!;
		expect(color1Button.disabled).toBe(false);
		color1Button.click();
		await tick();

		const paletteButtons = [
			...target.querySelectorAll<HTMLButtonElement>('.quick-color-palette button'),
		];
		expect(paletteButtons.length).toBeGreaterThan(4);
		const redSwatch = paletteButtons.find((btn) =>
			/255[,\s]+0[,\s]+0/.test(
				btn.querySelector<HTMLElement>('.color')?.getAttribute('style') ?? '',
			),
		);
		expect(redSwatch).toBeDefined();
		redSwatch!.click();
		await tick();

		expect(schemeSelect.value).toBe('custom-scheme');
		expect(preview.classList.contains('custom-scheme')).toBe(true);
		expect(preview.getAttribute('style')).toContain('--win-desktop-color: rgb(255 0 0);');

		schemeSelect.value = 'classic-scheme';
		schemeSelect.dispatchEvent(new Event('change', { bubbles: true }));
		await tick();

		expect(preview.classList.contains('classic-scheme')).toBe(true);
		expect(preview.getAttribute('style')).toBeNull();

		schemeSelect.value = 'custom-scheme';
		schemeSelect.dispatchEvent(new Event('change', { bubbles: true }));
		await tick();

		expect(preview.classList.contains('custom-scheme')).toBe(true);
		expect(preview.getAttribute('style')).toContain('--win-desktop-color: rgb(255 0 0);');

		await unmount(component);
	});
});
