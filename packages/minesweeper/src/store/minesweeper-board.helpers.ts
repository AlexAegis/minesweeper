import { isNotNullish, shuffleArray } from '@alexaegis/common';
import { Coordinate, type CoordinateKey, type CoordinateLike } from '@w2k/common';
import { GameState } from '../interfaces/game-state.enum.js';
import { TileMark, isFlagTileMark, type GamePreset } from '../interfaces/index.js';
import type { GameInstance, TileState } from './minesweeper.interface.js';

export const CLASSIC_GAME_PRESETS = {
	beginner: {
		width: 9,
		height: 9,
		mineCount: 10,
	},
	intermediate: {
		width: 16,
		height: 16,
		mineCount: 40,
	},
	expert: {
		width: 30,
		height: 16,
		mineCount: 99,
	},
};

const initialTile: TileState = {
	x: 0,
	y: 0,
	pressed: false,
	revealed: false,
	value: 0,
	isMine: false,
	mark: TileMark.EMPTY,
	guessedWrong: false,
	disabled: false,
};

export const selectNRandomTiles = (
	tiles: CoordinateLike[],
	safeCoordinate: CoordinateLike,
	amount: number,
): CoordinateLike[] => {
	const tilesCopy = tiles.filter(
		(tile) => tile.x !== safeCoordinate.x || tile.y !== safeCoordinate.y,
	);
	shuffleArray(tilesCopy);
	return tilesCopy.splice(0, amount).map((tile) => ({ x: tile.x, y: tile.y }) as CoordinateLike);
};

export const isAWinState = (tiles: TileState[]): boolean =>
	tiles.every((tile) => (tile.isMine && !tile.revealed) || (!tile.isMine && tile.revealed));

export const isALoseState = (tiles: TileState[]): boolean =>
	tiles.some((tile) => tile.isMine && tile.revealed);

export const revealEndStateReducer = (
	tiles: Record<CoordinateKey, TileState>,
	revealedTileKey: CoordinateKey,
): Record<CoordinateKey, TileState> =>
	(Object.entries(tiles) as [CoordinateKey, TileState][]).reduce<
		Record<CoordinateKey, TileState>
	>((acc, [tileKey, tile]) => {
		if (isFlagTileMark(tile.mark) && !tile.isMine) {
			acc[tileKey] = {
				...tile,
				disabled: true,
				revealed: true,
				guessedWrong: true,
			};
		} else if (!isFlagTileMark(tile.mark) && tile.isMine) {
			acc[tileKey] = {
				...tile,
				disabled: true,
				revealed: true,
				guessedWrong: tileKey === revealedTileKey,
			};
		} else {
			acc[tileKey] = { ...tile, disabled: true };
		}
		return acc;
	}, {});

export const generateGameInstance = (settings: GamePreset): GameInstance => {
	const gameInstanceInitialState: GameInstance = {
		settings,
		elapsedTime: 0,
		clickCount: 0,
		gameState: GameState.READY_TO_START,
		tiles: {},
		cheated: false,
	};

	for (let x = 0; x < settings.width; x++) {
		for (let y = 0; y < settings.height; y++) {
			gameInstanceInitialState.tiles[Coordinate.keyOf(x, y)] = {
				...initialTile,
				x,
				y,
			};
		}
	}

	return gameInstanceInitialState;
};

const getNeighbouringCoordinates = (coordinate: CoordinateLike): CoordinateLike[] =>
	Object.values(Coordinate.directions).map((direction) => ({
		x: coordinate.x + direction.x,
		y: coordinate.y + direction.y,
	}));

export const getNeighbouringCoordinateKeys = (
	tiles: Record<CoordinateKey, TileState>,
	coordinate: CoordinateLike,
): CoordinateKey[] =>
	getNeighbouringCoordinates(coordinate)
		.map(Coordinate.keyOf)
		.filter((neighbourKey) => Object.hasOwn(tiles, neighbourKey));

export const getNeighbouringTiles = (
	tiles: Record<CoordinateKey, TileState>,
	coordinate: CoordinateLike,
): TileState[] =>
	getNeighbouringCoordinateKeys(tiles, coordinate)
		.map((tileKey) => tiles[tileKey])
		.filter(isNotNullish);

export const spillOnSafeTiles = (
	tiles: Record<CoordinateKey, TileState>,
	startKey: CoordinateKey,
	checked: Set<CoordinateKey>,
	spillSet: Set<CoordinateKey>,
): void => {
	const queue: CoordinateKey[] = [startKey];
	while (queue.length > 0) {
		const key = queue.pop();
		if (!key || checked.has(key)) {
			continue;
		}
		checked.add(key);
		const tile = tiles[key];
		if (!tile || tile.isMine) {
			continue;
		}
		spillSet.add(key);
		if (tile.value === 0) {
			for (const neighbour of getNeighbouringCoordinateKeys(tiles, tile)) {
				if (!checked.has(neighbour)) {
					queue.push(neighbour);
				}
			}
		}
	}
};
