'use strict';

// PokéRogue's challenge modes: the challenge variants of PokeRogue OU, Ubers
// and AG (config/pokerogue-formats.ts, data/mods/pokerogue/rulesets.ts).

const assert = require('./../../assert');
const Sim = require('./../../../dist/sim');
const { Dex, TeamValidator } = Sim;

const CHALLENGE_RULES = {
	'Mono Type': 'sametypeclause',
	'Mono Gen': 'pokeroguemonogen',
	'Inverse': 'inversemod',
	'Flip Stat': 'flippedmod',
	'No Passives': 'pokeroguenopassives',
	'Starter Points': 'pokeroguestarterpoints',
};

const prDex = Dex.mod('pokerogue');
/** A set the validator accepts: the species' first ability and a move from its PokéRogue move list. */
function set(name, extra = {}) {
	const species = prDex.species.get(name);
	const learnset = prDex.species.getLearnsetData(species.id).learnset ||
		prDex.species.getLearnsetData(prDex.toID(species.baseSpecies)).learnset;
	const move = ['protect', 'tackle', 'scratch', 'pound'].find(id => learnset[id]) || Object.keys(learnset)[0];
	return { species: species.name, ability: species.abilities[0], moves: [move], evs: { hp: 4 }, ...extra };
}
function validate(formatid, team) {
	return TeamValidator.get(formatid).validateTeam(team.map(s => set(...[].concat(s))));
}
function legal(formatid, team) {
	const problems = validate(formatid, team);
	assert.equal(problems, null, `${formatid}: ${team} should be legal: ${problems?.join(' / ')}`);
}
function illegal(formatid, team) {
	assert.notEqual(validate(formatid, team), null, `${formatid}: ${team} should be rejected`);
}
function battle(formatid, teams) {
	const format = Dex.formats.get(`${formatid}@@@!Team Preview`, true);
	const options = { debug: true, format, seed: 'gen5,99176924e1c86af0', strictChoices: true };
	teams.forEach((team, i) => {
		options[`p${i + 1}`] = { team };
	});
	return new Sim.Battle(options);
}

describe('PokéRogue challenge formats', () => {
	it('each variant is its base format plus the challenge rule', () => {
		for (const base of ['OU', 'Ubers', 'AG']) {
			const baseTable = Dex.formats.getRuleTable(Dex.formats.get(`gen9pokerogue${base}`, true));
			for (const [challenge, rule] of Object.entries(CHALLENGE_RULES)) {
				const format = Dex.formats.get(`[Gen 9] PokeRogue ${base} (${challenge})`, true);
				assert.equal(format.effectType, 'Format', `${base} (${challenge}) should exist`);
				assert.equal(format.mod, 'pokerogue');
				const table = Dex.formats.getRuleTable(format);
				const extra = [...table.keys()].filter(key => !baseTable.has(key));
				const missing = [...baseTable.keys()].filter(key => !table.has(key));
				// (Same Type Clause brings nothing else; the others neither)
				assert.deepEqual(extra, [rule], `${format.name}: extra rules ${extra}`);
				assert.deepEqual(missing, [], `${format.name}: missing rules ${missing}`);
			}
		}
	});

	it('Mono Gen counts generations as PokéRogue does', () => {
		const format = 'gen9pokerogueagmonogen';
		legal(format, ['Venusaur', 'Charizard', 'Raichu']);
		illegal(format, ['Venusaur', 'Garchomp']);
		// regional forms: their region's generation
		legal(format, ['Raichu-Alola', 'Decidueye']);
		illegal(format, ['Raichu-Alola', 'Venusaur']);
		legal(format, ['Arcanine-Hisui', 'Corviknight']);
		// an evolution: its own generation (Magmortar is Gen 4)
		legal(format, ['Magmortar', 'Garchomp']);
		illegal(format, ['Magmortar', 'Magmar']);
		// a Mega Stone holder: its species' generation
		legal(format, [['Venusaur', { item: 'Venusaurite' }], 'Gengar']);
	});

	it('Starter Points: the team costs 10 points or fewer, with every cost reduction', () => {
		const format = 'gen9pokerogueagstarterpoints';
		// PokéRogue's two cost reductions: 3+ points go down by 2, 2 points to 0.5, 1 point to 0.25
		const cost = name => prDex.species.get(name).starterCost;
		assert.equal(cost('Eternatus'), 8); // (10)
		assert.equal(cost('Mewtwo'), 6); // (8)
		assert.equal(cost('Garchomp'), 2); // (4)
		assert.equal(cost('Venusaur'), 1); // (3)
		assert.equal(cost('Butterfree'), 0.5); // (2)
		assert.equal(cost('Raticate'), 0.25); // (1)
		// Eternatus 8 + Garchomp 2 = 10
		legal(format, ['Eternatus', 'Garchomp']);
		// + Raticate 0.25 = 10.25
		illegal(format, ['Eternatus', 'Garchomp', 'Raticate']);
		// Mewtwo 6 + Venusaur 1 + Charizard 1 + Blastoise 1 + Butterfree 0.5 + Raticate 0.25 = 9.75
		legal(format, ['Mewtwo', 'Venusaur', 'Charizard', 'Blastoise', 'Butterfree', 'Raticate']);
		// Mega and Gigantamax forms cost the same as their starter
		legal(format, [['Venusaur', { item: 'Venusaurite' }], ['Charizard', { item: 'Max Mushrooms' }], 'Eternatus']);
		illegal(format, [['Venusaur', { item: 'Venusaurite' }], ['Charizard', { item: 'Max Mushrooms' }], 'Eternatus', 'Raticate']);
	});

	it('No Passives: passives are off, so a banned passive is fine', () => {
		// (PokeRogue OU bans Alomomola's Multiscale passive)
		illegal('gen9pokerogueou', ['Alomomola']);
		legal('gen9pokerogueounopassives', ['Alomomola']);

		const b = battle('gen9pokerogueagnopassives', [
			[{ species: 'Alomomola', ability: 'regenerator', moves: ['splash'] }],
			[{ species: 'Snorlax', ability: 'thickfat', moves: ['splash'] }],
		]);
		for (const pokemon of [b.p1.active[0], b.p2.active[0]]) {
			assert.equal(pokemon.m.passiveOn, false);
			assert(!Object.keys(pokemon.volatiles).some(id => id.startsWith('ability:')), `${pokemon.name} has a passive`);
		}
		b.destroy();
	});

	it('passives still work in the base format', () => {
		const b = battle('gen9pokerogueag', [
			[{ species: 'Alomomola', ability: 'regenerator', moves: ['splash'] }],
			[{ species: 'Snorlax', ability: 'thickfat', moves: ['splash'] }],
		]);
		assert(b.p1.active[0].volatiles['ability:multiscale'], 'Alomomola should have Multiscale');
		b.destroy();
	});

	it('Flip Stat reverses base stats', () => {
		const b = battle('gen9pokerogueagflipstat', [
			[{ species: 'Shuckle', ability: 'sturdy', moves: ['splash'] }],
			[{ species: 'Snorlax', ability: 'thickfat', moves: ['splash'] }],
		]);
		const shuckle = b.p1.active[0];
		const original = prDex.species.get('Shuckle').baseStats;
		assert.deepEqual(shuckle.species.baseStats, {
			hp: original.spe, atk: original.spd, def: original.spa, spa: original.def, spd: original.atk, spe: original.hp,
		});
		b.destroy();
	});

	it('Inverse reverses type effectiveness', () => {
		const b = battle('gen9pokerogueaginverse', [
			[{ species: 'Pikachu', ability: 'static', moves: ['thunderbolt'] }],
			[{ species: 'Garchomp', ability: 'roughskin', moves: ['splash'] }],
		]);
		b.makeChoices('move thunderbolt', 'move splash');
		// (Electric doesn't affect Ground normally; here it's super effective)
		assert.false.fullHP(b.p2.active[0]);
		b.destroy();
	});

	it('Mono Type: all Pokémon share a type', () => {
		legal('gen9pokerogueagmonotype', ['Charizard', 'Arcanine']);
		illegal('gen9pokerogueagmonotype', ['Charizard', 'Venusaur']);
	});
});
