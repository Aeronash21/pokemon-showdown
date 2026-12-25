'use strict';

// Pokémon Champions' move changes, in every format that uses them: the Champions formats, PokéRogue,
// Chaos, ND Shared Power and ND Mix and Mega. The values are written out here rather than read from
// data/mods/champions, so a format (or the Champions data itself) missing one fails.

const assert = require('./../../assert');
const common = require('./../../common');
const { Battle, Dex } = require('./../../../dist/sim');
const { BOSS_EMPTY_SEAT_NAME, BOSS_EMPTY_SEAT_TEAM } = require('./../../../dist/data/mods/pokerogue/rulesets');

const MODS = [
	'champions', 'championsregmb', 'championspokerogue', 'pokerogue', 'chaos',
	'ndsharedpower', 'ndmixandmega', 'ndmixandmegabuilder',
];

const POWER = {
	anchorshot: 90, appleacid: 90, beakblast: 120, bonerush: 30, dragonhammer: 100, firelash: 90,
	firstimpression: 100, geargrind: 60, gravapple: 90, hyperdrill: 120, infernalparade: 65, meteorassault: 170,
	mountaingale: 120, nightdaze: 90, psyshieldbash: 90, revelationdance: 100, slash: 80, snipeshot: 85,
	spiritshackle: 90, tripledive: 35, tropkick: 85,
};
const ACCURACY = {
	crabhammer: 95, frostbreath: 100, geargrind: 90, metalsound: 100, rockslide: 95, screech: 100, steelwing: 100,
	syrupbomb: 90,
};
/** The December 2026 changes, which Regulation M-B (kept as it was played) doesn't have */
const BEFORE_DECEMBER = { frostbreath: 90, metalsound: 85, rockslide: 90, screech: 85, steelwing: 90 };
const PP = { nightslash: 20, shelltrap: 10, spinout: 10 };
const TYPE = { growth: 'Grass', snaptrap: 'Steel' };
const SLICING = ['crushclaw', 'direclaw', 'dragonclaw', 'metalclaw', 'shadowclaw'];

function set(species, moves, extra = {}) {
	return {
		species, name: species, ability: 'noability', item: '', moves, nature: 'Hardy', level: 50,
		evs: { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 },
		ivs: { hp: 31, atk: 31, def: 31, spa: 31, spd: 31, spe: 31 }, passive: false, ...extra,
	};
}

const BOSS_FORMATS = ['gen9pokeroguebossbattle', 'gen9pokeroguebossbattle2v1'];
function startBattle(format) {
	const battle = new Battle({ formatid: format.id, seed: [1, 2, 3, 4] });
	const isBossBattle = BOSS_FORMATS.includes(format.id);
	const slots = ['multi', 'freeforall'].includes(format.gameType) ? ['p1', 'p2', 'p3', 'p4'] : ['p1', 'p2'];
	for (const slot of slots) {
		if (isBossBattle && slot === 'p4') {
			// (the boss has no ally)
			battle.setPlayer(slot, { name: BOSS_EMPTY_SEAT_NAME, team: BOSS_EMPTY_SEAT_TEAM });
			continue;
		}
		const species = ['Blastoise', 'Umbreon', 'Snorlax', 'Mew', 'Lapras', 'Arcanine'];
		// (a Boss team is exactly 3 Pokémon, of which it picks 1)
		if (isBossBattle && slot === 'p2') species.splice(3);
		battle.setPlayer(slot, { name: slot, team: species.map(name => set(name, ['splash'])) });
	}
	if (battle.requestState === 'teampreview') {
		for (const side of battle.sides) {
			if (side.activeRequest && !side.activeRequest.wait && !side.isChoiceDone()) battle.choose(side.id, 'default');
		}
	}
	return battle;
}

/** The power, accuracy and type the engine uses for `id` in `battle` (first p1 Pokémon against first p2 Pokémon). */
function useMove(battle, id) {
	const user = battle.sides[0].active.find(Boolean);
	const target = battle.sides[1].active.find(Boolean);
	assert(user && target, `${battle.format.name} didn't start`);
	for (const pokemon of [user, target]) {
		pokemon.hp = pokemon.maxhp;
		pokemon.clearBoosts();
		pokemon.clearStatus();
	}
	user.volatiles = {};
	target.volatiles = {};
	user.activeMoveActions = 0;
	battle.field.clearWeather();
	battle.field.clearTerrain();
	const used = {};
	const { runEvent, randomChance } = battle;
	battle.runEvent = function (eventid, eventTarget, source, effect, relayVar, ...rest) {
		if (effect?.id === id) {
			if (eventid === 'BasePower') used.power ??= relayVar;
			if (eventid === 'Accuracy') used.accuracy ??= relayVar;
		}
		return runEvent.call(this, eventid, eventTarget, source, effect, relayVar, ...rest);
	};
	// (every move hits, and no secondary effects)
	battle.randomChance = (numerator, denominator) => denominator === 100 && numerator > 30;
	const move = battle.dex.getActiveMove(id);
	try {
		battle.actions.useMove(move, user, { target: move.target === 'self' ? user : target });
	} finally {
		battle.runEvent = runEvent;
		battle.randomChance = randomChance;
	}
	used.type = move.type;
	return used;
}

let battle;

describe('Champions move changes, in every format that has them', () => {
	for (const mod of MODS) {
		it(`${mod} formats: power, accuracy, type and PP`, function () {
			this.timeout?.(60000);
			const formats = Dex.formats.all().filter(format => format.mod === mod);
			assert(formats.length, `no ${mod} formats`);
			for (const format of formats) {
				battle = startBattle(format);
				for (const id of Object.keys({ ...POWER, ...ACCURACY, ...TYPE })) {
					if (battle.ended) battle = startBattle(format);
					const used = useMove(battle, id);
					const accuracy = (mod === 'championsregmb' && BEFORE_DECEMBER[id]) || ACCURACY[id];
					if (id in POWER) assert.equal(used.power, POWER[id], `${format.name}: ${id}'s power`);
					if (id in ACCURACY) assert.equal(used.accuracy, accuracy, `${format.name}: ${id}'s accuracy`);
					if (id in TYPE) assert.equal(used.type, TYPE[id], `${format.name}: ${id}'s type`);
				}
				for (const id in PP) assert.equal(battle.dex.moves.get(id).pp, PP[id], `${format.name}: ${id}'s PP`);
			}
			battle = null;
		});
	}

	it('no move has more than 20 PP', () => {
		for (const mod of MODS) {
			for (const move of Dex.mod(mod).moves.all()) assert(move.pp <= 20, `${mod}: ${move.name} has ${move.pp} PP`);
		}
	});

	it('not in the main-series formats', () => {
		for (const id in POWER) assert.notEqual(Dex.mod('gen9').moves.get(id).basePower, POWER[id], id);
		for (const id in ACCURACY) assert.notEqual(Dex.mod('gen9').moves.get(id).accuracy, ACCURACY[id], id);
	});
});

describe('Champions move changes: effects', () => {
	afterEach(() => battle?.destroy());

	/** A battle with `mod`'s data and mechanics, but no other rules */
	function createBattle(mod, gameType, teams) {
		const custom = common.gen(9).getFormat({ gameType });
		const format = Object.assign(Object.create(Object.getPrototypeOf(custom)), custom, { mod });
		return new Battle({
			format, formatid: custom.id, seed: [1, 2, 3, 4], strictChoices: true, p1: { team: teams[0] }, p2: { team: teams[1] },
		});
	}

	/** Damage `move` does with `ability`, against a Pokémon that does nothing */
	function damage(mod, species, ability, move, target = 'Snorlax') {
		battle = createBattle(mod, 'singles', [
			[set(species, [move], { ability })],
			[set(target, ['splash'], { evs: { hp: 252 } })],
		]);
		const defender = battle.p2.active[0];
		battle.randomizer = value => value;
		battle.randomChance = (numerator, denominator) => denominator === 100;
		battle.makeChoices();
		const dealt = defender.maxhp - defender.hp;
		battle.destroy();
		battle = null;
		return dealt;
	}

	for (const mod of MODS) {
		it(`${mod}: claw moves are slicing moves (Sharpness)`, () => {
			for (const id of SLICING) {
				const target = id === 'shadowclaw' ? 'Blastoise' : 'Snorlax';
				const ratio = damage(mod, 'Garchomp', 'sharpness', id, target) / damage(mod, 'Garchomp', 'noability', id, target);
				assert(ratio > 1.4 && ratio < 1.6, `${id}: x${ratio}`);
			}
		});

		it(`${mod}: Double Shock is a punching move (Iron Fist)`, () => {
			const ratio = damage(mod, 'Pawmot', 'ironfist', 'doubleshock') / damage(mod, 'Pawmot', 'noability', 'doubleshock');
			assert(ratio > 1.15 && ratio < 1.35, `x${ratio}`);
		});

		it(`${mod}: Toxic Thread lowers Speed by 2 stages and poisons`, () => {
			battle = createBattle(mod, 'singles', [[set('Ariados', ['toxicthread'])], [set('Snorlax', ['splash'])]]);
			battle.makeChoices();
			assert.statStage(battle.p2.active[0], 'spe', -2);
			assert.equal(battle.p2.active[0].status, 'psn');
		});

		it(`${mod}: Snap Trap is super effective on a Fairy type`, () => {
			battle = createBattle(mod, 'singles', [[set('Stunfisk', ['snaptrap'])], [set('Clefable', ['splash'])]]);
			battle.makeChoices();
			assert(battle.log.some(line => line.startsWith('|-supereffective|p2a')));
		});

		it(`${mod}: Clangorous Soul can't be stopped by Accuracy`, () => {
			assert.equal(Dex.mod(mod).moves.get('clangoroussoul').accuracy, true);
			battle = createBattle(mod, 'singles', [[set('Kommo-o', ['clangoroussoul'])], [set('Snorlax', ['splash'])]]);
			battle.p1.active[0].boostBy({ accuracy: -6 });
			battle.makeChoices();
			assert.statStage(battle.p1.active[0], 'atk', 1);
		});

		it(`${mod}: Milk Drink can heal an ally`, () => {
			battle = createBattle(mod, 'doubles', [
				[set('Miltank', ['milkdrink']), set('Snorlax', ['splash'])], [set('Mew', ['splash']), set('Lapras', ['splash'])],
			]);
			const ally = battle.p1.active[1];
			ally.sethp(1);
			battle.makeChoices('move milkdrink -2, move splash', 'auto');
			assert.equal(ally.hp, 1 + Math.ceil(ally.maxhp / 2));
		});

		it(`${mod}: Howl raises the Attack of an ally behind a Substitute`, () => {
			battle = createBattle(mod, 'doubles', [
				[set('Mightyena', ['splash', 'howl']), set('Snorlax', ['substitute', 'splash'])],
				[set('Mew', ['splash']), set('Lapras', ['splash'])],
			]);
			battle.makeChoices();
			assert(battle.p1.active[1].volatiles['substitute']);
			battle.makeChoices('move howl, move splash', 'auto');
			assert.statStage(battle.p1.active[0], 'atk', 1);
			assert.statStage(battle.p1.active[1], 'atk', 1);
		});

		it(`${mod}: Dragon Cheer is a sound move (Soundproof)`, () => {
			battle = createBattle(mod, 'doubles', [
				[set('Kommo-o', ['dragoncheer']), set('Snorlax', ['splash'], { ability: 'soundproof' })],
				[set('Mew', ['splash']), set('Lapras', ['splash'])],
			]);
			battle.makeChoices('move dragoncheer -2, move splash', 'auto');
			assert.false(battle.p1.active[1].volatiles['dragoncheer']);
		});
	}
});
