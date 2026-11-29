import { Scope } from '@tinyslice/core';
import { Coordinate } from '@w2k/common';
import { initializeStoreBrowserFeatures } from '@w2k/core';
import { initialWindowState, type BaseWindowState, type WindowState } from '@w2k/ui';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GameState } from '../interfaces/game-state.enum.js';
import { TileMark } from '../interfaces/tile-mark.enum.js';
import { generateGameInstance } from './minesweeper-board.helpers.js';
import type { Game } from './minesweeper.interface.js';
import { CLASSIC_GAME_PRESETS, createMineSweeperGame } from './minesweeper.store.js';

const createTestGame = (
	initialWindowOverrides: Partial<BaseWindowState> & { programData?: Game } = {},
) => {
	const scope = new Scope();
	const root$ = scope.createRootSlice({});
	const windows$ = root$.addSlice('windows', {
		'1': {
			...initialWindowState,
			processId: '1',
			program: 'minesweeper',
			resizable: false,
			width: 300,
			height: 250,
			...initialWindowOverrides,
		},
	} as Record<string, WindowState>);
	const windowSlice = windows$.slice('1');
	const game = createMineSweeperGame(windowSlice, 'programData');
	return { game, windowSlice, root$ };
};

describe('createMineSweeperGame', () => {
	beforeEach(() => {
		vi.useFakeTimers();
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	it('should release pressed tiles on document pointerup via globalCancel and avoid churn when none pressed', async () => {
		const scope = new Scope();
		const root$ = scope.createRootSlice({});
		const dummyDesktop$ = root$.addSlice(
			'desktop',
			{ debug: false },
			{
				defineInternals: (slice) => ({ debug$: slice.slice('debug') }),
			},
		);
		initializeStoreBrowserFeatures(dummyDesktop$);

		const { game } = createTestGame();
		await vi.advanceTimersByTimeAsync(0);
		game.minesweeperActions.clickActions.startFire.next({ x: 0, y: 0 });
		await vi.advanceTimersByTimeAsync(0);
		expect(game.tilesSlice$.value[Coordinate.keyOf(0, 0)]?.pressed).toBe(true);

		document.dispatchEvent(new Event('pointerup'));
		await vi.advanceTimersByTimeAsync(0);
		await vi.advanceTimersByTimeAsync(0);

		expect(game.tilesSlice$.value[Coordinate.keyOf(0, 0)]?.pressed).toBe(false);

		const tilesRefBefore = game.tilesSlice$.value;
		game.minesweeperActions.clickActions.globalCancel.next(undefined);
		expect(game.tilesSlice$.value).toBe(tilesRefBefore);
	});

	it('should not chord neighbours when clicking an unrevealed tile with flagged neighbours', () => {
		const { game } = createTestGame();
		game.minesweeperActions.resetGame.next({ width: 3, height: 3, mineCount: 1 });
		const instance = game.game$.value.instance;

		const tiles = { ...instance.tiles };
		for (const [key, tile] of Object.entries(tiles)) {
			tiles[key as keyof typeof tiles] = { ...tile, isMine: false, value: 0 };
		}
		tiles[Coordinate.keyOf(0, 0)] = {
			...tiles[Coordinate.keyOf(0, 0)]!,
			isMine: true,
			mark: TileMark.FLAG,
		};
		for (const [nx, ny] of [
			[1, 0],
			[0, 1],
			[1, 1],
		]) {
			const nKey = Coordinate.keyOf(nx!, ny!);
			tiles[nKey] = { ...tiles[nKey]!, value: 1 };
		}
		game.game$.update({
			instance: { ...instance, gameState: GameState.ONGOING, tiles },
		});

		game.minesweeperActions.tileActions.revealTile.next({ x: 1, y: 0 });
		expect(game.tilesSlice$.value[Coordinate.keyOf(1, 0)]?.revealed).toBe(true);
		expect(game.tilesSlice$.value[Coordinate.keyOf(2, 0)]?.revealed).toBe(false);

		game.minesweeperActions.tileActions.revealTile.next({ x: 1, y: 0 });
		expect(game.tilesSlice$.value[Coordinate.keyOf(2, 0)]?.revealed).toBe(true);
	});

	it('should not spill neighbours when clicking a flagged or question-marked zero tile', () => {
		const { game } = createTestGame();
		game.minesweeperActions.resetGame.next({ width: 3, height: 3, mineCount: 0 });
		const instance = game.game$.value.instance;

		const flaggedTiles = {
			...instance.tiles,
			[Coordinate.keyOf(1, 1)]: {
				...instance.tiles[Coordinate.keyOf(1, 1)]!,
				mark: TileMark.FLAG,
			},
		};
		game.game$.update({
			instance: { ...instance, gameState: GameState.ONGOING, tiles: flaggedTiles },
		});

		game.minesweeperActions.tileActions.revealTile.next({ x: 1, y: 1 });
		expect(Object.values(game.tilesSlice$.value).every((tile) => !tile.revealed)).toBe(true);

		const questionTiles = {
			...instance.tiles,
			[Coordinate.keyOf(1, 1)]: {
				...instance.tiles[Coordinate.keyOf(1, 1)]!,
				mark: TileMark.QUESTION,
			},
		};
		game.game$.update({
			instance: { ...instance, gameState: GameState.ONGOING, tiles: questionTiles },
		});

		game.minesweeperActions.tileActions.revealTile.next({ x: 1, y: 1 });
		expect(Object.values(game.tilesSlice$.value).every((tile) => !tile.revealed)).toBe(true);
	});

	it('should stop elapsed timer when game is won', async () => {
		const { game } = createTestGame();
		await vi.advanceTimersByTimeAsync(0);
		game.minesweeperActions.resetGame.next({ width: 3, height: 1, mineCount: 1 });

		game.minesweeperActions.clickActions.fire.next({ x: 1, y: 0 });
		await vi.advanceTimersByTimeAsync(0);
		expect(game.game$.value.instance.gameState).toBe(GameState.ONGOING);

		await vi.advanceTimersByTimeAsync(2000);
		expect(game.game$.value.instance.elapsedTime).toBeGreaterThan(0);

		const lastSafeTile = Object.values(game.tilesSlice$.value).find(
			(tile) => !tile.isMine && !tile.revealed,
		)!;
		game.minesweeperActions.clickActions.fire.next({ x: lastSafeTile.x, y: lastSafeTile.y });
		await vi.advanceTimersByTimeAsync(0);
		await vi.advanceTimersByTimeAsync(0);
		expect(game.game$.value.instance.gameState).toBe(GameState.WON);

		const timeAtWin = game.game$.value.instance.elapsedTime;
		expect(timeAtWin).toBeGreaterThan(0);
		await vi.advanceTimersByTimeAsync(5000);
		expect(game.game$.value.instance.elapsedTime).toBe(timeAtWin);
	});

	it('should preserve resized window dimensions when hydrated with unlockedResize true', async () => {
		const hydratedProgramData: Game = {
			instance: generateGameInstance(CLASSIC_GAME_PRESETS.beginner),
			history: [],
			presets: CLASSIC_GAME_PRESETS,
			cheating: false,
			preferences: {
				unlockedScheme: false,
				unlockedResize: true,
			},
		};
		const { game, windowSlice } = createTestGame({
			resizable: true,
			width: 420,
			height: 360,
			programData: hydratedProgramData,
		});
		await vi.advanceTimersByTimeAsync(0);

		expect(game.unlockedResize$.value).toBe(true);
		expect(windowSlice.value.resizable).toBe(true);
		expect(windowSlice.value.width).toBe(420);
		expect(windowSlice.value.height).toBe(360);

		game.unlockedResize$.set(false);
		await vi.advanceTimersByTimeAsync(0);
		expect(windowSlice.value.resizable).toBe(false);
		expect(windowSlice.value.width).toBe(0);
		expect(windowSlice.value.height).toBe(0);

		windowSlice.update({ width: 320, height: 280 });
		game.unlockedResize$.set(true);
		await vi.advanceTimersByTimeAsync(0);
		expect(windowSlice.value.resizable).toBe(true);
		expect(windowSlice.value.width).toBe(320);
		expect(windowSlice.value.height).toBe(280);
	});

	it('should reveal a 50x50 empty board in linear time without stack overflow', () => {
		vi.useRealTimers();
		const { game } = createTestGame();
		game.minesweeperActions.resetGame.next({ width: 50, height: 50, mineCount: 0 });
		game.game$.update({
			instance: { ...game.game$.value.instance, gameState: GameState.ONGOING },
		});

		const start = performance.now();
		game.minesweeperActions.tileActions.revealTile.next({ x: 0, y: 0 });
		const elapsedMs = performance.now() - start;

		const revealedCount = Object.values(game.tilesSlice$.value).filter(
			(tile) => tile.revealed,
		).length;
		expect(revealedCount).toBe(2500);
		expect(elapsedMs).toBeGreaterThan(0);
		expect(elapsedMs).toBeLessThan(1000);
	});
});
