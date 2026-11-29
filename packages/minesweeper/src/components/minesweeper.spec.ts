import { Scope } from '@tinyslice/core';
import { initialWindowState, type WindowState } from '@w2k/ui';
import { BehaviorSubject } from 'rxjs';
import { mount, tick, unmount } from 'svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { GamePreset } from '../interfaces/game-preset.interface.js';
import {
	CLASSIC_GAME_PRESETS,
	createMineSweeperGame,
	type HighscoreEntry,
} from '../store/index.js';
import Highscore from './highscore.svelte';
import Minesweeper from './minesweeper.svelte';
import SettingsForm from './settings-form.svelte';

describe('Minesweeper components', () => {
	afterEach(() => {
		document.body.replaceChildren();
	});

	it('should render tied highscore times without duplicate key errors', async () => {
		const entries$ = new BehaviorSubject<HighscoreEntry[]>([
			{
				title: 'beginner',
				description: 'size: 9*9, mines: 10',
				timeStamp: '12s',
				time: 12000,
			},
			{
				title: 'beginner',
				description: 'size: 9*9, mines: 10',
				timeStamp: '12s',
				time: 12000,
			},
		]);

		const target = document.createElement('div');
		document.body.append(target);

		const component = mount(Highscore, {
			target,
			props: { highscoreEntries$: entries$ },
		});
		await tick();

		const timeCells = [...target.querySelectorAll('.highscore .time')];
		expect(timeCells).toHaveLength(2);
		expect(timeCells.map((el) => el.textContent)).toEqual(['12s', '12s']);

		await unmount(component);
	});

	it('should toggle real w2k and classic-scheme classes when unlocking color scheme', async () => {
		const scope = new Scope();
		const windows$ = scope.createRootSlice({}).addSlice('windows', {
			'1': { ...initialWindowState, processId: '1', program: 'minesweeper' },
		} as Record<string, WindowState>);
		const internals = createMineSweeperGame(windows$.slice('1'), 'programData');

		const target = document.createElement('div');
		document.body.append(target);

		const component = mount(Minesweeper, {
			target,
			props: { internals },
		});
		await tick();

		const gameEl = target.querySelector<HTMLElement>('.game')!;
		expect(gameEl.classList.contains('w2k')).toBe(true);
		expect(gameEl.classList.contains('classic-scheme')).toBe(true);

		internals.unlockedScheme$.set(true);
		await tick();

		expect(gameEl.classList.contains('w2k')).toBe(false);
		expect(gameEl.classList.contains('classic-scheme')).toBe(false);

		await unmount(component);
	});

	it('should not mutate presets$, reject 1x1 boards, and link form labels to inputs', async () => {
		const presets$ = new BehaviorSubject<Record<string, GamePreset>>({
			beginner: { ...CLASSIC_GAME_PRESETS.beginner },
			intermediate: { ...CLASSIC_GAME_PRESETS.intermediate },
		});
		const onSubmit = vi.fn();

		const target = document.createElement('div');
		document.body.append(target);

		const component = mount(SettingsForm, {
			target,
			props: {
				presets$,
				preset: { width: 9, height: 9, mineCount: 10 },
				onSubmit,
			},
		});
		await tick();

		for (const label of [...target.querySelectorAll<HTMLLabelElement>('label[for]')]) {
			const forId = label.getAttribute('for')!;
			expect(target.querySelector(`#${forId}`)).not.toBeNull();
		}

		const beginnerButton = [
			...target.querySelectorAll<HTMLButtonElement>('.presets button'),
		].find((button) => button.textContent?.includes('beginner'))!;
		beginnerButton.click();
		await tick();

		const widthInput = target.querySelector<HTMLInputElement>('#width')!;
		const heightInput = target.querySelector<HTMLInputElement>('#height')!;
		const mineInput = target.querySelector<HTMLInputElement>('#mineCount')!;

		widthInput.value = '20';
		widthInput.dispatchEvent(new Event('input', { bubbles: true }));
		await tick();

		expect(presets$.value['beginner']?.width).toBe(9);

		heightInput.value = '1';
		heightInput.dispatchEvent(new Event('input', { bubbles: true }));
		widthInput.value = '1';
		widthInput.dispatchEvent(new Event('input', { bubbles: true }));
		mineInput.value = '1';
		mineInput.dispatchEvent(new Event('input', { bubbles: true }));
		await tick();

		const form = target.querySelector<HTMLFormElement>('form')!;
		form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
		await tick();

		expect(onSubmit).toHaveBeenCalledTimes(1);
		const submitted = onSubmit.mock.calls[0]![0] as GamePreset;
		expect(submitted.width * submitted.height).toBeGreaterThanOrEqual(2);
		expect(submitted.mineCount).toBeLessThan(submitted.width * submitted.height);

		await unmount(component);
	});

	it('should normalize cleared SettingsForm inputs to valid finite integer bounds on submit', async () => {
		const presets$ = new BehaviorSubject<Record<string, GamePreset>>({
			beginner: { ...CLASSIC_GAME_PRESETS.beginner },
		});
		const onSubmit = vi.fn();

		const target = document.createElement('div');
		document.body.append(target);

		const component = mount(SettingsForm, {
			target,
			props: {
				presets$,
				preset: { width: 9, height: 9, mineCount: 10 },
				onSubmit,
			},
		});
		await tick();

		const widthInput = target.querySelector<HTMLInputElement>('#width')!;
		const heightInput = target.querySelector<HTMLInputElement>('#height')!;
		const mineInput = target.querySelector<HTMLInputElement>('#mineCount')!;

		widthInput.value = '';
		widthInput.dispatchEvent(new Event('input', { bubbles: true }));
		heightInput.value = '';
		heightInput.dispatchEvent(new Event('input', { bubbles: true }));
		mineInput.value = '';
		mineInput.dispatchEvent(new Event('input', { bubbles: true }));
		await tick();

		const form = target.querySelector<HTMLFormElement>('form')!;
		form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
		await tick();

		expect(onSubmit).toHaveBeenCalledTimes(1);
		const submitted = onSubmit.mock.calls[0]![0] as GamePreset;
		expect(Number.isInteger(submitted.width)).toBe(true);
		expect(Number.isInteger(submitted.height)).toBe(true);
		expect(Number.isInteger(submitted.mineCount)).toBe(true);
		expect(submitted.width * submitted.height).toBeGreaterThanOrEqual(2);
		expect(submitted.mineCount).toBeGreaterThanOrEqual(1);
		expect(submitted.mineCount).toBeLessThan(submitted.width * submitted.height);

		await unmount(component);
	});
});
