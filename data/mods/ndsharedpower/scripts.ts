import {Scripts as SharedPowerScripts} from '../sharedpower/scripts';
import {CHAMPIONS_ACTIONS, CHAMPIONS_POKEMON} from '../pokerogue/champions-changes';

const NDSP_MEGA_ACTIONS = new Set([
	'megaEvo',
	'megaEvoX',
	'megaEvoY',
]);

function ndspFixActionOrder(action: AnyObject) {
	if (
		NDSP_MEGA_ACTIONS.has(action.choice)
	) {
		/*
		 * Pokémon Showdown's normal Mega action order.
		 *
		 * Switch = 103
		 * Mega   = 104
		 * Dmax   = 105
		 * Tera   = 106
		 * Move   = 200
		 */
		action.order = 104;
		return;
	}

	/*
	 * Ordinary attacks must never accidentally receive an
	 * action order earlier than Mega Evolution.
	 */
	if (
		action.choice === 'move' &&
		(
			action.order === undefined ||
			action.order < 200
		)
	) {
		action.order = 200;
	}
}

export const Scripts: ModdedBattleScriptsData = {
	...SharedPowerScripts,

	gen: 9,

	init() {
		// Champions: no move has more than 20 PP (as data/mods/champions/scripts.ts, whose moves
		// these are; done here too, so it doesn't depend on a Champions format having loaded)
		for (const id in this.data.Moves) {
			if (this.data.Moves[id].pp > 20) this.modData('Moves', id).pp = 20;
		}
	},

	field: {
		inherit: true,
		...(SharedPowerScripts.field || {}),
	},

	pokemon: {
		inherit: true,
		...(SharedPowerScripts.pokemon || {}),
		// Champions (the statuses come with the Champions conditions)
		...CHAMPIONS_POKEMON,
	},

	actions: {
		inherit: true,
		...(SharedPowerScripts.actions || {}),
		...CHAMPIONS_ACTIONS,
	},

	queue: {
		inherit: true,
		...(SharedPowerScripts.queue || {}),

		/*
		 * =====================================================
		 * NDSP MEGA ORDER GUARANTEE
		 * =====================================================
		 *
		 * resolveAction() can produce both:
		 *
		 *   Mega Evolution action
		 *   Move action
		 *
		 * Force the expected ordering immediately.
		 */
		resolveAction(
			action: AnyObject,
			midTurn = false
		) {
			const baseResolve =
				(this.constructor.prototype as AnyObject)
					.resolveAction;

			const actions =
				baseResolve.call(
					this,
					action,
					midTurn
				) as AnyObject[];

			for (const resolved of actions) {
				ndspFixActionOrder(resolved);

				if (resolved.pokemon) {
					this.battle.getActionSpeed(
						resolved
					);
				}
			}

			return actions;
		},

		/*
		 * Repair again immediately before every queue sort.
		 *
		 * This covers actions inserted/re-resolved later in
		 * the turn by custom mechanics.
		 */
		sort() {
			for (
				const action of
				this.list as AnyObject[]
			) {
				ndspFixActionOrder(action);

				if (action.pokemon) {
					this.battle.getActionSpeed(
						action
					);
				}
			}

			return (
				this.constructor.prototype as AnyObject
			).sort.call(this);
		},
	},
};
