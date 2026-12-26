'use strict';

// Focus Punch from Gen 5 on, with the data and mechanics of every format (its generation's or its mod's own):
// losing focus isn't using the move; Encored into it, it's used at the chosen move's priority without
// charging; and surviving a one-hit KO move doesn't break its focus. Gens 3 and 4 keep their own rules.

const assert = require('./../../assert');
const common = require('./../../common');
const { Battle, Dex } = require('./../../../dist/sim');

// (these mods' battles need their own format's rules or teams; they use the base game's Focus Punch and Encore)
const NEED_OWN_FORMAT = ['biomechmons', 'partnersincrime', 'randomroulette', 'thecardgame'];
const MODS = [...new Set(
	Dex.formats.all().filter(format => format.effectType === 'Format').map(format => format.mod)
)].filter(mod => Dex.mod(mod).gen >= 3 && !NEED_OWN_FORMAT.includes(mod));

function set(species, moves, extra = {}) {
	return {
		species, name: species, ability: 'noability', item: '', moves, nature: 'Hardy', level: 100,
		evs: { hp: 4, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 }, passive: false, ...extra,
	};
}
// (the first two moves are filler: Linked uses a Pokémon's first two together)
const FILLER = ['rest', 'harden'];

/** A battle with `mod`'s data and mechanics, but no other rules */
function createBattle(mod, gameType, teams) {
	const custom = common.gen(9).getFormat({ gameType });
	const format = Object.assign(Object.create(Object.getPrototypeOf(custom)), custom, { mod });
	return new Battle({
		format, formatid: custom.id, seed: [1, 2, 3, 4], strictChoices: true, p1: { team: teams[0] }, p2: { team: teams[1] },
	});
}

const CHARGING = '|-singleturn|p1a: Snorlax|move: Focus Punch';
const LOST_FOCUS = '|cant|p1a: Snorlax|Focus Punch|Focus Punch';
const USED = '|move|p1a: Snorlax|Focus Punch|';

describe('Focus Punch in every format', () => {
	let battle;
	afterEach(() => {
		battle?.destroy();
		battle = null;
	});

	/** The lines a turn added to the log */
	function turn(...choices) {
		const start = battle.log.length;
		battle.makeChoices(...choices);
		return battle.log.slice(start);
	}
	const index = (lines, start) => lines.findIndex(line => line.startsWith(start));
	const has = (lines, start) => index(lines, start) >= 0;

	for (const mod of MODS) {
		const isOld = Dex.mod(mod).gen < 5;

		it(`${mod}: losing focus ${isOld ? 'uses the move (Gens 3-4)' : "isn't using the move"}`, () => {
			battle = createBattle(mod, 'singles', [
				[set('Snorlax', [...FILLER, 'focuspunch', 'splash'])], [set('Jolteon', [...FILLER, 'watergun', 'splash'])],
			]);
			const snorlax = battle.p1.active[0];
			turn('move splash', 'move splash');
			const lines = turn('move focuspunch', 'move watergun');
			assert(has(lines, CHARGING), 'it tightens its focus');
			assert(has(lines, LOST_FOCUS), 'it loses its focus');
			assert.equal(has(lines, USED), isOld, '"used Focus Punch!"');
			const { pp, maxpp } = snorlax.getMoveData('focuspunch');
			assert.equal(pp, isOld ? maxpp - 1 : maxpp, 'PP');
			assert.equal(snorlax.lastMove.id, isOld ? 'focuspunch' : 'splash', 'last move used');
		});

		it(`${mod}: a one-hit KO move ${isOld ? 'breaks its focus (Gens 3-4)' : "doesn't break its focus"}`, () => {
			battle = createBattle(mod, 'singles', [
				[set('Snorlax', [...FILLER, 'focuspunch'], { item: 'focussash' })], [set('Dugtrio', [...FILLER, 'fissure'])],
			]);
			battle.randomChance = () => true; // (it hits)
			const lines = turn('move focuspunch', 'move fissure');
			assert.equal(battle.p1.active[0].hp, 1, 'it survives');
			assert.equal(has(lines, LOST_FOCUS), isOld);
			assert(has(lines, USED));
		});

		if (isOld) continue;

		it(`${mod}: Encored into it, it's used at the chosen move's priority, without charging`, () => {
			// Gengar (immune to Focus Punch) Encores Snorlax, which is then hit before it moves. Shuckle, the
			// slowest, uses Splash after Snorlax's Splash would have been, but before a -3 priority move
			battle = createBattle(mod, 'doubles', [
				[set('Snorlax', [...FILLER, 'focuspunch', 'splash']), set('Chansey', [...FILLER, 'splash'])],
				[set('Gengar', [...FILLER, 'encore', 'splash']), set('Shuckle', [...FILLER, 'splash'], { nature: 'Brave' })],
			]);
			turn('move focuspunch 2, move splash', 'move splash, move splash');
			const snorlax = battle.p1.active[0];
			const { pp } = snorlax.getMoveData('focuspunch');
			const { runMove } = battle.actions;
			battle.actions.runMove = function (move, pokemon, ...args) {
				runMove.call(this, move, pokemon, ...args);
				// (hit after the Encore, before it moves)
				if (pokemon.species.id === 'gengar') this.useMove('watergun', battle.p2.active[1], { target: snorlax });
			};
			const lines = turn('move splash, move splash', 'move encore 1, move splash');
			assert(has(lines, '|-start|p1a: Snorlax|Encore'), 'Encored');
			assert(has(lines, '|move|p2b: Shuckle|Water Gun|'), 'hit');
			assert.false(has(lines, CHARGING), 'no charging message');
			assert.false(has(lines, LOST_FOCUS), "it doesn't lose its focus");
			assert(has(lines, USED), 'it uses Focus Punch');
			assert(index(lines, USED) < index(lines, '|move|p2b: Shuckle|Splash|'), "at Splash's priority");
			assert.equal(snorlax.getMoveData('focuspunch').pp, pp - 1);

			// The next turn it chooses Focus Punch itself: it charges and can lose its focus, as usual
			delete battle.actions.runMove;
			const next = turn('move focuspunch 1, move splash', 'move splash, move splash');
			assert(has(next, CHARGING));
			assert(index(next, '|move|p2b: Shuckle|Splash|') < index(next, USED), 'at its own priority');
		});
	}

	it('the mods not tested in battle use the same Focus Punch and Encore', () => {
		for (const mod of NEED_OWN_FORMAT) {
			for (const id of ['focuspunch', 'encore']) {
				const [move, base] = [Dex.mod(mod), Dex.mod('gen9')].map(dex => dex.moves.get(id));
				for (const key of ['onStart', 'onHit', 'onOverrideAction']) {
					assert.equal(move.condition[key], base.condition[key], `${mod}: ${id} ${key}`);
				}
			}
		}
	});
});
