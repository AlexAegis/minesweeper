import {
	Slice,
	entitySliceReducer,
	entitySliceReducerWithPrecompute,
	ifLatestFrom,
} from '@tinyslice/core';
import { Coordinate, type CoordinateKey, type CoordinateLike } from '@w2k/common';
import {
	Observable,
	combineLatest,
	distinctUntilChanged,
	filter,
	map,
	merge,
	of,
	shareReplay,
	skip,
	startWith,
	switchMap,
	take,
	takeUntil,
	timer,
	withLatestFrom,
} from 'rxjs';

import { documentMouseLeave$, documentPointerDown$, documentPointerUp$ } from '@w2k/core';
import type { BaseWindowState, WindowState } from '@w2k/ui';
import {
	GameState,
	isGameLost,
	isGameOngoing,
	isGameReadyToStart,
	isGameWon,
} from '../interfaces/game-state.enum.js';
import {
	getNextTileMark,
	isEmptyTileMark,
	isFlagTileMark,
	isQuestionTileMark,
	isTheSamePreset,
	type GamePreset,
	type WinData,
} from '../interfaces/index.js';
import {
	CLASSIC_GAME_PRESETS,
	generateGameInstance,
	getNeighbouringCoordinateKeys,
	getNeighbouringTiles,
	isALoseState,
	isAWinState,
	revealEndStateReducer,
	selectNRandomTiles,
	spillOnSafeTiles,
} from './minesweeper-board.helpers.js';
import {
	SmileyState,
	type Game,
	type HighscoreEntry,
	type TileState,
} from './minesweeper.interface.js';

export { CLASSIC_GAME_PRESETS };

export const MS_TAG = '[minesweeper]';

const TIME_TICKRATE_MS = 1000;

const isBaseWindowState = (o: object): o is BaseWindowState => {
	return Object.hasOwn(o, 'processId') && Object.hasOwn(o, 'title') && Object.hasOwn(o, 'active');
};

const isWindowSlice = (slice: {
	value: unknown;
}): slice is Slice<Record<string, WindowState>, BaseWindowState> => {
	return isBaseWindowState(slice.value as object);
};

export const createMineSweeperGame = (
	parentSlice: Slice<Record<string, WindowState>, BaseWindowState>,
	key: string,
) => {
	let windowSlice: Slice<Record<string, WindowState>, BaseWindowState> | undefined;

	if (isWindowSlice(parentSlice)) {
		windowSlice = parentSlice;
	}

	const game$ = parentSlice.addSlice(
		key,
		{
			instance: generateGameInstance(CLASSIC_GAME_PRESETS.beginner),
			history: [],
			presets: CLASSIC_GAME_PRESETS,
			cheating: false,
			preferences: {
				unlockedScheme: false,
				unlockedResize: false,
			},
		} as Game,
		{
			defineInternals: () => {
				return 1;
			},
		},
	);

	const TILE_TAG = '[tile]';
	const CLICK_TAG = '[click]';

	const cheating$ = game$.slice('cheating');
	const preferences$ = game$.slice('preferences');

	const unlockedScheme$ = preferences$.slice('unlockedScheme');
	const unlockedResize$ = preferences$.slice('unlockedResize');

	const minesweeperActions = {
		cheating: cheating$.setAction,
		resetGame: game$.createAction<GamePreset | undefined>(`${MS_TAG} reset`),
		startGame: game$.createAction<{
			safeCoordinate: CoordinateLike;
			mineCount: number;
			cheating: boolean;
		}>(`${MS_TAG} start game`),
		setPreset: game$.createAction<{ name: string; preset: GamePreset }>(`${MS_TAG} set preset`),
		addGameToHistory: game$.createAction<WinData>(`${MS_TAG} add game to history`),
		incrementTimer: game$.createAction<number>(`${MS_TAG} increment timer ms`),
		tileActions: {
			revealTile: game$.createAction<CoordinateLike>(`${MS_TAG} ${TILE_TAG} reveal`),
			depressTile: game$.createAction<CoordinateLike>(`${MS_TAG} ${TILE_TAG} depress`),
			markTile: game$.createAction<CoordinateLike>(`${MS_TAG} ${TILE_TAG} mark`),
		},
		clickActions: {
			cancelFire: game$.createAction<CoordinateLike>(`${MS_TAG} ${CLICK_TAG} cancel`),
			globalCancel: game$.createAction<undefined>(`${MS_TAG} ${CLICK_TAG} global cancel`),
			startFire: game$.createAction<CoordinateLike>(`${MS_TAG} ${CLICK_TAG} start fire`),
			fire: game$.createAction<CoordinateLike>(`${MS_TAG} ${CLICK_TAG} fire`),
			alternativeFire: game$.createAction<CoordinateLike>(
				`${MS_TAG} ${CLICK_TAG} alternative fire`,
			),
		},
	};

	const presets$ = game$.slice('presets', {
		reducers: [
			minesweeperActions.setPreset.reduce((state, { name, preset }) => ({
				...state,
				[name]: preset,
			})),
		],
	});

	const gameInstance$ = game$.slice('instance', {
		reducers: [
			minesweeperActions.resetGame.reduce((state, payload) => ({
				...generateGameInstance(payload ?? state.settings),
			})),
			minesweeperActions.startGame.reduce(
				(state, { safeCoordinate, mineCount, cheating }) => {
					const mines = selectNRandomTiles(
						Object.values(state.tiles),
						safeCoordinate,
						mineCount,
					);
					const tiles: Record<string, TileState> = { ...state.tiles };

					for (const mineCoordinate of mines) {
						const mineKey = Coordinate.keyOf(mineCoordinate);
						const tile = tiles[mineKey];
						if (tile) {
							tiles[mineKey] = { ...tile, isMine: true };

							for (const mineNeighbour of getNeighbouringCoordinateKeys(
								tiles,
								mineCoordinate,
							)) {
								const tile = tiles[mineNeighbour];
								if (tile && !tile.isMine) {
									tiles[mineNeighbour] = { ...tile, value: tile.value + 1 };
								}
							}
						}
					}
					return { ...state, gameState: GameState.ONGOING, tiles, cheated: cheating };
				},
			),
			minesweeperActions.tileActions.revealTile.reduce((state, revealedTile) => {
				const revealedTileKey = Coordinate.keyOf(revealedTile);
				const tiles = Object.values(state.tiles);
				const didJustWin = isAWinState(tiles);
				const didJustLose = isALoseState(tiles);
				if (didJustWin || didJustLose) {
					return {
						...state,
						gameState: didJustWin ? GameState.WON : GameState.LOST,
						tiles: revealEndStateReducer(state.tiles, revealedTileKey),
					};
				}
				return state;
			}),
			minesweeperActions.tileActions.depressTile.reduce((state) => ({
				...state,
				clickCount: state.clickCount + 1,
			})),
		],
	});

	const cheated$ = gameInstance$.slice('cheated');
	const gameSettings$ = gameInstance$.slice('settings');

	const isGameSettingsAPreset$ = (preset: GamePreset) =>
		gameSettings$.pipe(map((settings) => isTheSamePreset(preset, settings)));

	const isGameSettingsNotAPreset$ = combineLatest([gameSettings$, presets$]).pipe(
		map(
			([settings, presets]) =>
				!Object.values(presets).some((preset) => isTheSamePreset(preset, settings)),
		),
	);

	const winHistory$ = game$.slice('history', {
		reducers: [
			minesweeperActions.addGameToHistory.reduce((state, payload) => [...state, payload]),
		],
	});

	const highscoreEntries$: Observable<HighscoreEntry[]> = winHistory$.pipe(
		withLatestFrom(presets$),
		map(([winHistory, presets]) =>
			winHistory
				.map((winEntry) => {
					const presetName = Object.entries(presets).find(([, preset]) =>
						isTheSamePreset(preset, winEntry.preset),
					)?.[0];

					const seconds = winEntry.time / 1000;
					const minutes = Math.floor(seconds / 60);
					const remainingSeconds = seconds % 60;
					const timeStamp = `${
						minutes ? minutes.toString() + 'm ' : ''
					}${remainingSeconds}s`;
					return {
						title: presetName ?? 'Custom',
						description: `${winEntry.cheated ? 'Cheater ' : ''}size: ${
							winEntry.preset.height
						}*${winEntry.preset.width}, mines: ${winEntry.preset.mineCount}`,
						timeStamp,
						time: winEntry.time,
					} as HighscoreEntry;
				})
				.sort((a, b) => a.time - b.time),
		),
	);

	const gameState$ = gameInstance$.slice('gameState');

	const isGameWon$ = gameState$.pipe(map(isGameWon));
	const gameWon$ = isGameWon$.pipe(
		distinctUntilChanged(),
		filter((won) => won),
	);

	const isGameEnded$ = gameState$.pipe(
		map((gameState) => isGameLost(gameState) || isGameWon(gameState)),
	);
	const gameEnded$ = isGameEnded$.pipe(
		distinctUntilChanged(),
		filter((ended) => ended),
	);

	const elapsedTime$ = gameInstance$.slice('elapsedTime', {
		reducers: [minesweeperActions.incrementTimer.reduce((state, elapsed) => state + elapsed)],
	});

	const elapsedSeconds$ = elapsedTime$.pipe(map((elapsedTime) => Math.floor(elapsedTime / 1000)));

	const unpressAllTiles = entitySliceReducer<
		Record<CoordinateKey, TileState>,
		CoordinateKey,
		TileState,
		undefined
	>((_key, tile) => (tile.pressed ? { ...tile, pressed: false } : undefined));

	const tilesSlice$ = gameInstance$.slice('tiles', {
		reducers: [
			minesweeperActions.tileActions.depressTile.reduce(
				entitySliceReducerWithPrecompute(
					(state, payload) => ({
						neighbours: new Set(getNeighbouringCoordinateKeys(state, payload)),
						sourceTile: state[Coordinate.keyOf(payload)],
					}),
					(key, tile, payload, { neighbours, sourceTile }) => {
						const isSameTile = Coordinate.keyOf(payload) === key;
						const isANeighbour = neighbours.has(key);

						return !tile.revealed &&
							isEmptyTileMark(tile.mark) &&
							(isSameTile || (isANeighbour && sourceTile?.revealed))
							? { ...tile, pressed: true }
							: undefined;
					},
				),
			),
			minesweeperActions.tileActions.markTile.reduce(
				entitySliceReducerWithPrecompute(
					(state, payload) => ({
						neighbours: new Set(getNeighbouringCoordinateKeys(state, payload)),
					}),
					(key, tile, payload, { neighbours }) => {
						if (!tile.revealed && Coordinate.equal(tile, payload)) {
							return {
								...tile,
								mark: getNextTileMark(tile.mark),
								pressed: false,
							};
						} else if (!tile.revealed && tile.pressed && neighbours.has(key)) {
							return {
								...tile,
								pressed: false,
							};
						} else {
							return undefined;
						}
					},
				),
			),
			minesweeperActions.clickActions.cancelFire.reduce(
				entitySliceReducerWithPrecompute(
					(state, revealedTileCoord) => ({
						revealedTileCoordKey: Coordinate.keyOf(revealedTileCoord),
						pressedNeighbourKeys: new Set(
							getNeighbouringTiles(state, revealedTileCoord)
								.filter((neighbour) => neighbour.pressed)
								.map((coord) => Coordinate.keyOf(coord)),
						),
					}),
					(key, tile, _payload, { revealedTileCoordKey, pressedNeighbourKeys }) => {
						return (revealedTileCoordKey === key && tile.pressed) ||
							pressedNeighbourKeys.has(key)
							? { ...tile, pressed: false }
							: undefined;
					},
				),
			),
			minesweeperActions.tileActions.revealTile.reduce(
				entitySliceReducerWithPrecompute(
					(state, revealedTileCoord) => {
						const revealedTileKey = Coordinate.keyOf(revealedTileCoord);
						const revealedTile = state[revealedTileKey];
						const neighbourKeys = getNeighbouringCoordinateKeys(
							state,
							revealedTileCoord,
						);
						const neighbours = getNeighbouringTiles(state, revealedTileCoord);
						const neighbouringMines = neighbours.filter(
							(neighbour) => neighbour.isMine,
						).length;
						const flaggedNeighbours = neighbours.filter((neighbour) =>
							isFlagTileMark(neighbour.mark),
						).length;
						const uncertainNeighbours = neighbours.filter((neighbour) =>
							isQuestionTileMark(neighbour.mark),
						).length;
						const canRevealNeighbours =
							Boolean(revealedTile?.revealed) &&
							neighbouringMines === flaggedNeighbours &&
							uncertainNeighbours === 0 &&
							isEmptyTileMark(revealedTile?.mark);

						const checked = new Set<CoordinateKey>();
						const spillSet = new Set<CoordinateKey>();
						if (isEmptyTileMark(revealedTile?.mark)) {
							spillOnSafeTiles(state, revealedTileKey, checked, spillSet);
						}
						if (canRevealNeighbours) {
							for (const neighbourKey of neighbourKeys) {
								if (isEmptyTileMark(state[neighbourKey]?.mark)) {
									spillOnSafeTiles(state, neighbourKey, checked, spillSet);
								}
							}
						}

						return {
							spillSet,
							canRevealNeighbours,
							neighbourKeySet: new Set(neighbourKeys),
							revealedTileKey,
						};
					},
					(
						key,
						tile,
						_revealedTile,
						{ spillSet, canRevealNeighbours, revealedTileKey, neighbourKeySet },
					) => {
						if (!tile.revealed && (revealedTileKey === key || spillSet.has(key))) {
							return isEmptyTileMark(tile.mark)
								? { ...tile, revealed: true, pressed: false }
								: { ...tile, pressed: false };
						} else if (
							canRevealNeighbours &&
							neighbourKeySet.has(key) &&
							isEmptyTileMark(tile.mark)
						) {
							return { ...tile, revealed: true, pressed: false };
						} else if (tile.pressed) {
							return { ...tile, pressed: false };
						} else {
							return undefined;
						}
					},
				),
			),
			minesweeperActions.clickActions.globalCancel.reduce((state) =>
				Object.values(state).some((tile) => tile.pressed)
					? unpressAllTiles(state, undefined)
					: state,
			),
		],
	});

	const tiles$ = tilesSlice$.pipe(
		map((tiles) => Object.values(tiles)),
		shareReplay({ bufferSize: 1, refCount: true }),
	);
	const tilesFlagged$ = tiles$.pipe(
		map((tiles) =>
			tiles.reduce((count, tile) => count + (isFlagTileMark(tile.mark) ? 1 : 0), 0),
		),
		distinctUntilChanged(),
	);
	const isATilePressed$ = tiles$.pipe(
		map((tiles) => tiles.some((tile) => tile.pressed)),
		distinctUntilChanged(),
	);

	const mineCount$ = gameSettings$.slice('mineCount');

	const remainingMines$ = combineLatest([mineCount$, tilesFlagged$]).pipe(
		map(([mineCount, tilesFlagged]) => mineCount - tilesFlagged),
	);

	const smileyState$ = combineLatest([gameState$, isATilePressed$]).pipe(
		map(([gameState, isATilePressed]) => {
			if (isATilePressed) {
				return SmileyState.SURPRISED;
			} else {
				switch (gameState) {
					case GameState.WON: {
						return SmileyState.COOL;
					}
					case GameState.LOST: {
						return SmileyState.DEAD;
					}
					default: {
						return SmileyState.SMILING;
					}
				}
			}
		}),
	);

	/**
	 * Unpress all buttons if the mouse releases
	 */
	game$.createEffect(
		merge(documentPointerUp$, documentMouseLeave$).pipe(
			map(() => minesweeperActions.clickActions.globalCancel.makePacket(undefined)),
		),
	);

	/**
	 * Start the game at a safe tile and generate mines
	 */
	game$.createEffect(
		minesweeperActions.clickActions.fire.pipe(
			ifLatestFrom(gameState$, isGameReadyToStart),
			withLatestFrom(gameInstance$, cheating$),
			map(([tile, preset, cheating]) =>
				minesweeperActions.startGame.makePacket({
					safeCoordinate: { x: tile.x, y: tile.y },
					mineCount: preset.settings.mineCount,
					cheating,
				}),
			),
		),
	);

	/**
	 * Sanitize left clicks into depress
	 */
	game$.createEffect(
		minesweeperActions.clickActions.startFire.pipe(
			ifLatestFrom(isGameEnded$, (isGameEnded) => !isGameEnded),
			map((click) => minesweeperActions.tileActions.depressTile.makePacket(click)),
		),
	);

	/**
	 * Sanitize left clicks into reveal clicks
	 */
	game$.createEffect(
		minesweeperActions.clickActions.fire.pipe(
			ifLatestFrom(isGameEnded$, (isGameEnded) => !isGameEnded),
			map((click) => minesweeperActions.tileActions.revealTile.makePacket(click)),
		),
	);

	/**
	 * Sanitize right clicks
	 */
	game$.createEffect(
		minesweeperActions.clickActions.alternativeFire.pipe(
			ifLatestFrom(isGameEnded$, (isGameEnded) => !isGameEnded),
			map((click) => minesweeperActions.tileActions.markTile.makePacket(click)),
		),
	);

	/**
	 * Serving the first ticks time through a little anti cheat measure
	 * If the first time increase would always start after X amount of time
	 * if you'd refresh the page faster than that you could keep the timer at 0.
	 * This will make the timer always jump ahead a second if you refresh as
	 * without a mousedown event the initial time to tick is 0.
	 */
	const timeElapseTickrate$ = documentPointerDown$.pipe(
		take(1),
		map(() => TIME_TICKRATE_MS),
		startWith(0),
		shareReplay(1),
	);

	/**
	 * Elapse time
	 */
	game$.createEffect(
		gameState$.pipe(
			withLatestFrom(timeElapseTickrate$),
			switchMap(([gameState, timeElapseTickrate]) =>
				isGameOngoing(gameState)
					? timer(timeElapseTickrate, TIME_TICKRATE_MS).pipe(
							takeUntil(gameEnded$),
							map(() => true),
						)
					: of(false),
			),
			map((running) =>
				running
					? minesweeperActions.incrementTimer.makePacket(TIME_TICKRATE_MS)
					: undefined,
			),
		),
	);

	/**
	 * Add won game to the gamehistory
	 */
	game$.createEffect(
		gameWon$.pipe(
			withLatestFrom(elapsedTime$, gameInstance$),
			map(
				([, time, gameInstance]) =>
					({
						preset: gameInstance.settings,
						time,
						cheated: gameInstance.cheated,
					}) as WinData,
			),
			map((winData) => minesweeperActions.addGameToHistory.makePacket(winData)),
		),
	);

	// If you enable cheats even once during a game, it will be marked as a cheating game
	game$.createEffect(
		cheating$.pipe(
			filter((cheating) => cheating),
			map(() => cheated$.setAction.makePacket(true)),
		),
	);

	game$.createEffect(
		unlockedResize$.pipe(
			distinctUntilChanged(),
			skip(1),
			map((unlockedResize) =>
				windowSlice?.updateAction.makePacket(
					unlockedResize
						? { resizable: true }
						: { resizable: false, width: 0, height: 0 },
				),
			),
		),
	);

	return {
		tilesSlice$,
		minesweeperActions,
		game$,
		cheating$,
		preferences$,
		unlockedResize$,
		unlockedScheme$,
		smileyState$,
		remainingMines$,
		highscoreEntries$,
		winHistory$,
		presets$,
		isGameSettingsAPreset$,
		isGameSettingsNotAPreset$,
		gameSettings$,
		elapsedSeconds$,
		programSlice: game$,
	};
};
