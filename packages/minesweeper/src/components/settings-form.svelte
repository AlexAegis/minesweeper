<script lang="ts">
	import type { Observable } from 'rxjs';

	import { Button } from '@w2k/ui';
	import type { GamePreset } from '../interfaces';

	interface Props {
		presets$: Observable<Record<string, GamePreset>>;
		preset: GamePreset;
		onSubmit?: ((preset: GamePreset) => void) | undefined;
		onCancel?: (() => void) | undefined;
	}

	let {
		presets$,
		preset = $bindable(),
		onSubmit = undefined,
		onCancel = undefined,
	}: Props = $props();

	// svelte-ignore state_referenced_locally
	let draft: GamePreset = $state({ ...preset });

	$effect(() => {
		draft = { ...preset };
	});

	const calculateMaxMines = (target: Pick<GamePreset, 'height' | 'width'>): number => {
		const width = Number.isFinite(target.width) ? target.width : 1;
		const height = Number.isFinite(target.height) ? target.height : 1;
		return Math.max(1, width * height - 1);
	};

	function enforceValidPreset(target: GamePreset, fillMissing = false) {
		if (Number.isFinite(target.height)) {
			const clampedHeight = Math.min(50, Math.max(1, Math.trunc(target.height)));
			if (target.height !== clampedHeight) {
				target.height = clampedHeight;
			}
		} else if (fillMissing) {
			target.height = 1;
		}

		if (Number.isFinite(target.width)) {
			const clampedWidth = Math.min(50, Math.max(1, Math.trunc(target.width)));
			if (target.width !== clampedWidth) {
				target.width = clampedWidth;
			}
		} else if (fillMissing) {
			target.width = 2;
		}

		if (
			Number.isFinite(target.width) &&
			Number.isFinite(target.height) &&
			target.width * target.height < 2
		) {
			target.width = 2;
		}

		if (Number.isFinite(target.width) && Number.isFinite(target.height)) {
			const maxMines = calculateMaxMines(target);
			if (Number.isFinite(target.mineCount)) {
				const clampedMines = Math.min(maxMines, Math.max(1, Math.trunc(target.mineCount)));
				if (target.mineCount !== clampedMines) {
					target.mineCount = clampedMines;
				}
			} else if (fillMissing) {
				target.mineCount = 1;
			}
		}
	}

	function submit(event: SubmitEvent) {
		event.preventDefault();
		enforceValidPreset(draft, true);
		const nextPreset = { ...draft };
		preset = nextPreset;
		onSubmit?.(nextPreset);
	}

	function cancel() {
		onCancel?.();
	}

	$effect(() => {
		enforceValidPreset(draft);
	});
</script>

<div class="custom-settings">
	<form onsubmit={submit}>
		<div class="inputs">
			<div class="field-row">
				<label for="height">Height:</label>
				<input
					id="height"
					name="height"
					type="number"
					inputmode="numeric"
					bind:value={draft.height}
					max="50"
					min="1"
				/>
			</div>

			<div class="field-row">
				<label for="width">Width:</label>
				<input
					id="width"
					name="width"
					type="number"
					inputmode="numeric"
					bind:value={draft.width}
					max="50"
					min="1"
				/>
			</div>

			<div class="field-row">
				<label for="mineCount">Mines:</label>
				<input
					id="mineCount"
					name="mineCount"
					type="number"
					inputmode="numeric"
					bind:value={draft.mineCount}
					max={calculateMaxMines(draft)}
					min="1"
				/>
			</div>
		</div>
		<div class="actions">
			<Button type="submit">OK</Button>
			<Button onclick={cancel}>Cancel</Button>
		</div>
	</form>

	<div class="presets">
		{#each Object.entries($presets$) as [key, data] (key)}
			<Button onclick={() => (draft = { ...data })}>Set to {key}</Button>
		{/each}
	</div>
</div>

<style lang="scss">
	.custom-settings {
		display: flex;
		gap: 16px;
		flex-direction: column;
		align-items: center;
		padding: 4px;

		form {
			display: flex;
			gap: 16px;
			flex-direction: row;

			.inputs {
				display: flex;
				flex-direction: column;

				.field-row {
					justify-content: space-between;

					input {
						width: 60px;
					}
				}
			}

			.actions {
				display: flex;
				gap: 16px;
				flex-direction: column;
				justify-content: center;
			}
		}

		.presets {
			display: flex;
			flex-direction: column;
			gap: 3px;
		}
	}
</style>
