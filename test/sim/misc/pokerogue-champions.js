'use strict';

// PokeRogue Champions (BSS / VGC Reg M-D): Pokémon Champions' Regulation M-D
// Pokémon, stats and moves, plus PokéRogue passives and PokéRogue egg moves.

const assert = require('./../../assert');
const common = require('./../../common');
const { Dex, TeamValidator } = require('./../../../dist/sim');

const BSS = 'gen9championspokeroguebssregmd';
const VGC = 'gen9championspokeroguevgcregmd';
const POINTS = { hp: 32, atk: 32, def: 0, spa: 0, spd: 0, spe: 2 };

function set(species, moves, extra = {}) {
	const dex = Dex.mod('championspokerogue');
	return {
		species, ability: dex.species.get(species).abilities[0], item: '', nature: 'Adamant',
		evs: POINTS, ivs: { hp: 31, atk: 31, def: 31, spa: 31, spd: 31, spe: 31 }, moves, level: 50, ...extra,
	};
}
function problems(pokemonSet, format = BSS) {
	return TeamValidator.get(format).validateSet(pokemonSet, {}) || [];
}
function startBattle(format, team1, team2) {
	const battle = common.createBattle({ formatid: format }, [team1, team2]);
	if (battle.requestState === 'teampreview') {
		const picks = format === VGC ? 'team 12' : 'team 1';
		battle.makeChoices(picks, picks);
	}
	return battle;
}

let battle;

describe('PokeRogue Champions: team building', () => {
	it('only Pokémon legal in Regulation M-D', () => {
		assert.deepEqual(problems(set('Garchomp', ['earthquake'])), []);
		// added in M-D
		assert.deepEqual(problems(set('Cobalion', ['closecombat'])), []);
		assert(problems(set('Bulbasaur', ['tackle'])).length, 'Bulbasaur');
		assert(problems(set('Koraidon', ['collisioncourse'])).length, 'Koraidon');
		assert(problems(set('Mewtwo', ['psychic'])).length, 'Mewtwo');
	});

	it('Champions moves plus PokéRogue egg moves, even ones Champions does not have', () => {
		// Dragon Dance: a PokéRogue egg move, not in Garchomp's Champions list
		assert.false(Dex.mod('championsregmd').data.Learnsets.garchomp.learnset.dragondance);
		assert.deepEqual(problems(set('Garchomp', ['dragondance', 'earthquake'])), []);
		// Land's Wrath isn't in Champions at all
		assert.equal(Dex.mod('championsregmd').moves.get('landswrath').isNonstandard, 'Past');
		assert.deepEqual(problems(set('Garchomp', ['landswrath'])), []);
		// a move neither list has
		assert(problems(set('Garchomp', ['aquatail'])).length);
	});

	it('Champions stat points', () => {
		const tooMany = problems(set('Garchomp', ['earthquake'], { evs: { hp: 252, atk: 252, spe: 4 } }));
		assert(tooMany.some(problem => problem.includes('Stat Points')), tooMany.join(' / '));
	});

	it('the passive can be switched off, but not chosen', () => {
		assert.deepEqual(problems(set('Garchomp', ['earthquake'], { passive: false })), []);
		const chosen = set('Garchomp', ['earthquake'], { passiveAbility: 'Huge Power' });
		assert.deepEqual(problems(chosen), []);
		assert.equal(chosen.passiveAbility, undefined);
	});

	it('every legal Pokémon has a passive', () => {
		const dex = Dex.mod('championspokerogue');
		const missing = dex.species.all()
			.filter(species => !species.isNonstandard && species.tier !== 'Illegal' && !species.passive)
			.map(species => species.name);
		assert.deepEqual(missing, []);
		// (Squawkabilly's colours, which PokéRogue doesn't have, get Squawkabilly's)
		assert.equal(dex.species.get('Squawkabilly-Blue').passive, dex.species.get('Squawkabilly').passive);
	});
});

describe('PokeRogue Champions: battles', () => {
	afterEach(() => {
		battle?.destroy();
		battle = null;
	});

	it('Champions stats, as in the Champions formats', () => {
		battle = startBattle(BSS, [set('Garchomp', ['earthquake'])], [set('Corviknight', ['roost'])]);
		const ours = battle.p1.active[0];
		const champions = startBattle('gen9championsbssregmc', [set('Garchomp', ['earthquake'])], [set('Corviknight', ['roost'])]);
		const theirs = champions.p1.active[0];
		assert.equal(ours.maxhp, theirs.maxhp);
		assert.deepEqual(ours.storedStats, theirs.storedStats);
		champions.destroy();
	});

	it('the passive works (and not when switched off)', () => {
		battle = startBattle(BSS, [set('Aerodactyl', ['rockslide'])], [set('Garchomp', ['earthquake'])]);
		assert.equal(battle.p1.active[0].m.passive, 'intimidate');
		assert.statStage(battle.p2.active[0], 'atk', -1);
		battle.destroy();

		battle = startBattle(BSS, [set('Aerodactyl', ['rockslide'], { passive: false })], [set('Garchomp', ['earthquake'])]);
		assert.statStage(battle.p2.active[0], 'atk', 0);
	});

	it('a Mega Evolution gets its Mega passive', () => {
		battle = startBattle(BSS, [set('Gardevoir', ['psychic'], { item: 'Gardevoirite', ability: 'Synchronize' })],
			[set('Corviknight', ['roost'])]);
		battle.makeChoices('move psychic mega', 'move roost');
		assert.equal(battle.p1.active[0].species.name, 'Gardevoir-Mega');
		assert.equal(battle.p1.active[0].m.passive, 'psychicsurge');
		assert(battle.field.isTerrain('psychicterrain'));
	});

	it('works in doubles', () => {
		battle = startBattle(VGC, [set('Aerodactyl', ['rockslide']), set('Venusaur', ['gigadrain'])],
			[set('Garchomp', ['earthquake']), set('Corviknight', ['roost'])]);
		for (const foe of battle.p2.active) assert.statStage(foe, 'atk', -1);
		assert(battle.field.isTerrain('grassyterrain'));
		battle.makeChoices('move rockslide, move gigadrain 1', 'move earthquake, move roost');
		assert(battle.turn >= 2);
	});
});
