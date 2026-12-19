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
	'Moveset Randomizer': 'pokeroguemovesetrandomizer',
	'Ability Randomizer': 'pokerogueabilityrandomizer',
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
function battle(formatid, teams, seed = 'gen5,99176924e1c86af0') {
	const format = Dex.formats.get(`${formatid}${formatid.includes('@@@') ? ',' : '@@@'}!Team Preview`, true);
	const options = { debug: true, format, seed, strictChoices: true };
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

	it('Starter Points: each format has its own limit (OU 10, Ubers 20, AG 30)', () => {
		for (const [base, limit] of [['ou', 10], ['ubers', 20], ['ag', 30]]) {
			const table = Dex.formats.getRuleTable(Dex.formats.get(`gen9pokerogue${base}starterpoints`, true));
			assert.equal(Number(table.valueRules.get('pokeroguestarterpoints')), limit, base);
		}
		// Eternatus 8 + Mewtwo 6 + Garchomp 2 = 16
		legal('gen9pokerogueubersstarterpoints', ['Eternatus', 'Mewtwo', 'Garchomp']);
		legal('gen9pokerogueagstarterpoints', ['Eternatus', 'Mewtwo', 'Garchomp']);
		// five 2-point Pokémon: 10, then a sixth: 12
		legal('gen9pokerogueoustarterpoints', ['Tyranitar', 'Metagross', 'Salamence', 'Gyarados', 'Volcarona']);
		illegal('gen9pokerogueoustarterpoints', ['Tyranitar', 'Metagross', 'Salamence', 'Gyarados', 'Volcarona', 'Hydreigon']);
		// over 20 in Ubers, under 30 in AG: Eternatus 8 + Mewtwo 6 + Lugia 6 + Garchomp 2 = 22
		illegal('gen9pokerogueubersstarterpoints', ['Eternatus', 'Mewtwo', 'Lugia', 'Garchomp']);
		legal('gen9pokerogueagstarterpoints', ['Eternatus', 'Mewtwo', 'Lugia', 'Garchomp']);
	});

	it('Starter Points: the team costs the limit or fewer, with every cost reduction', () => {
		const format = Dex.formats.validate('gen9pokerogueag@@@PokeRogue Starter Points = 10');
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

	it('Moveset Randomizer: four random moves, at least one an attack, none the format bans', () => {
		const ouTable = Dex.formats.getRuleTable(Dex.formats.get('gen9pokerogueou', true));
		let changed = 0;
		for (let i = 1; i <= 15; i++) {
			const b = battle('gen9pokerogueoumovesetrandomizer', [
				[{ species: 'Garchomp', ability: 'roughskin', moves: ['earthquake'] },
					{ species: 'Blissey', ability: 'naturalcure', moves: ['softboiled'] }],
				[{ species: 'Snorlax', ability: 'thickfat', moves: ['bodyslam'] }],
			], `gen5,${i.toString(16).padStart(16, '0')}`);
			for (const pokemon of b.getAllPokemon()) {
				const moves = pokemon.moveSlots.map(slot => b.dex.moves.get(slot.id));
				assert.equal(new Set(moves.map(move => move.id)).size, 4, `${pokemon.name}: ${moves.map(m => m.name)}`);
				assert(moves.some(move => move.category !== 'Status'), `${pokemon.name} has no attack`);
				for (const move of moves) {
					assert(!ouTable.isBanned('move:' + move.id), `${move.name} is banned in OU`);
					assert(!move.ohko && !move.isZ && !move.isMax && !['struggle', 'splash', 'holdhands'].includes(move.id));
					assert(moves.find(m => m.id === move.id) && pokemon.moveSlots.find(slot => slot.id === move.id).pp > 0);
				}
				if (!moves.some(move => pokemon.set.moves.includes(move.name)) || moves.length) changed++;
			}
			b.destroy();
		}
		assert(changed > 0);
	});

	it('Moveset Randomizer: teams need no moves, and any they have are ignored', () => {
		for (const formatid of ['gen9pokerogueoumovesetrandomizer', Dex.formats.validate('gen9pokerogueou@@@PokeRogue Moveset Randomizer')]) {
			const team = [
				{ species: 'Corviknight', ability: 'pressure', moves: [], evs: { hp: 4 } },
				// (an OHKO move, which OU bans, and a move Toxapex can't learn: ignored)
				{ species: 'Toxapex', ability: 'regenerator', moves: ['Fissure', 'Close Combat'], evs: { hp: 4 } },
			];
			const problems = TeamValidator.get(formatid).validateTeam(team);
			assert.equal(problems, null, `${formatid}: ${problems?.join(' / ')}`);
			// the validated team: a placeholder, until the battle starts and the random moves replace it
			for (const s of team) assert.deepEqual(s.moves, ['Struggle']);
			const b = battle(formatid, [team, [set('Snorlax')]]);
			for (const pokemon of b.getAllPokemon()) {
				assert.equal(pokemon.moveSlots.length, 4, pokemon.name);
				assert(!pokemon.moveSlots.some(slot => slot.id === 'struggle'), pokemon.name);
			}
			b.destroy();
		}
		// other formats still need a move
		assert.notEqual(TeamValidator.get('gen9pokerogueou').validateTeam(
			[{ species: 'Corviknight', ability: 'pressure', moves: [], evs: { hp: 4 } }]), null);
	});

	it('Ability Randomizer: random abilities and passives, none excluded or banned', () => {
		const ouTable = Dex.formats.getRuleTable(Dex.formats.get('gen9pokerogueou', true));
		const excluded = ['truant', 'slowstart', 'defeatist', 'klutz', 'normalize', 'stall', 'wimpout', 'commander',
			'disguise', 'forecast', 'zenmode', 'stancechange', 'schooling', 'powerconstruct'];
		let different = 0;
		for (let i = 1; i <= 15; i++) {
			const b = battle('gen9pokerogueouabilityrandomizer', [
				[{ species: 'Garchomp', ability: 'roughskin', moves: ['earthquake'] },
					{ species: 'Slaking', ability: 'truant', moves: ['bodyslam'] }],
				[{ species: 'Snorlax', ability: 'thickfat', moves: ['bodyslam'] }],
			], `gen5,${i.toString(16).padStart(16, '0')}`);
			for (const pokemon of b.getAllPokemon()) {
				for (const id of [pokemon.baseAbility, pokemon.m.passive]) {
					assert(!excluded.includes(id), `${pokemon.name} got ${id}`);
					assert(!ouTable.isBanned('ability:' + id), `${id} is banned in OU`);
				}
				assert.notEqual(pokemon.m.passive, pokemon.baseAbility);
				if (pokemon.baseAbility !== b.toID(pokemon.set.ability)) different++;
			}
			// the active Pokémon has its random passive
			const active = b.p1.active[0];
			assert(active.volatiles['ability:' + active.m.passive], `${active.name} lacks its passive ${active.m.passive}`);
			// (unless a random Trace or the like copied something)
			if (!['trace', 'imposter', 'receiver', 'powerofalchemy'].includes(active.baseAbility)) {
				assert.equal(active.ability, active.baseAbility);
			}
			b.destroy();
		}
		assert(different > 40, `only ${different} of 45 abilities changed`);
	});

	it('Ability Randomizer: form-change abilities are kept', () => {
		const b = battle('gen9pokerogueagabilityrandomizer', [
			[{ species: 'Zygarde-10%', ability: 'powerconstruct', moves: ['thousandarrows'] },
				{ species: 'Greninja-Bond', ability: 'battlebond', moves: ['surf'] }],
			[{ species: 'Snorlax', ability: 'thickfat', moves: ['splash'] }],
		]);
		assert.equal(b.p1.pokemon[0].baseAbility, 'powerconstruct');
		assert.equal(b.p1.pokemon[1].baseAbility, 'battlebond');
		// (passives are always random)
		for (const pokemon of b.p1.pokemon) assert.notEqual(pokemon.m.passive, pokemon.baseAbility);
		b.destroy();
	});

	it('Ability Randomizer: a Mega Evolution gets a random ability, kept after switching', () => {
		let checked = 0;
		for (let i = 1; i <= 6; i++) {
			const b = battle('gen9pokerogueagabilityrandomizer', [
				[{ species: 'Charizard', ability: 'blaze', item: 'Charizardite Y', moves: ['protect'] },
					{ species: 'Blissey', ability: 'naturalcure', moves: ['protect'] }],
				[{ species: 'Snorlax', ability: 'thickfat', moves: ['splash'] }],
			], `gen5,${(i * 7).toString(16).padStart(16, '0')}`);
			const charizard = b.p1.active[0];
			const passive = charizard.m.passive;
			b.makeChoices('move protect mega', 'move splash');
			assert.equal(charizard.species.name, 'Charizard-Mega-Y');
			assert.equal(charizard.ability, charizard.baseAbility);
			assert.equal(charizard.m.passive, passive, 'the random passive should stay');
			if (charizard.ability !== 'drought') {
				// (Mega Charizard Y's own Drought never started)
				if (charizard.m.passive !== 'drought' && charizard.ability !== 'drought') {
					assert.notEqual(b.field.weather, 'sunnyday');
				}
				const ability = charizard.ability;
				b.makeChoices('switch 2', 'move splash');
				// (unless the foe's random ability or passive traps Blissey: Arena Trap, Shadow Tag...)
				if (!b.p1.active[0].trapped) {
					checked++;
					b.makeChoices('switch 2', 'move splash');
					assert.equal(b.p1.active[0].ability, ability, 'it keeps its random ability after switching');
				}
			}
			b.destroy();
		}
		assert(checked > 0);
	});

	it('Mono Type: all Pokémon share a type', () => {
		legal('gen9pokerogueagmonotype', ['Charizard', 'Arcanine']);
		illegal('gen9pokerogueagmonotype', ['Charizard', 'Venusaur']);
	});
});

describe('PokéRogue challenges stacked (custom rules)', () => {
	const RULES = ['Same Type Clause', 'PokeRogue Mono Gen', 'Inverse Mod', 'Flipped Mod', 'PokeRogue No Passives',
		'PokeRogue Starter Points = 10', 'PokeRogue Moveset Randomizer', 'PokeRogue Ability Randomizer'];

	it('any of them can be added to a PokéRogue format, all at once too', () => {
		for (const base of ['gen9pokerogueou', 'gen9pokerogueubers', 'gen9pokerogueag', 'gen9pokeroguefusion', 'gen9pokerogueaaa']) {
			const formatid = Dex.formats.validate(`${base}@@@${RULES.join(',')}`);
			const table = Dex.formats.getRuleTable(Dex.formats.get(formatid, true));
			for (const rule of Object.values(CHALLENGE_RULES)) assert(table.has(rule), `${base}: ${rule}`);
		}
		// and on top of a challenge format
		const formatid = Dex.formats.validate('gen9pokerogueoumonotype@@@Inverse Mod, PokeRogue Mono Gen');
		const table = Dex.formats.getRuleTable(Dex.formats.get(formatid, true));
		for (const rule of ['sametypeclause', 'inversemod', 'pokeroguemonogen']) assert(table.has(rule), rule);
	});

	it('each stacked challenge is checked', () => {
		const formatid = Dex.formats.validate('gen9pokerogueou@@@Same Type Clause, PokeRogue Mono Gen');
		legal(formatid, ['Bulbasaur', 'Oddish']);
		// (Mono Gen)
		illegal(formatid, ['Bulbasaur', 'Treecko']);
		// (Mono Type)
		illegal(formatid, ['Bulbasaur', 'Charmander']);
	});

	it('each stacked challenge works in battle', () => {
		const formatid = Dex.formats.validate(`gen9pokerogueou@@@${RULES.join(',')}`);
		const b = battle(formatid, [[set('Bulbasaur')], [set('Oddish')]]);
		const rules = b.log.filter(line => line.startsWith('|rule|')).join('\n');
		for (const name of ['Same Type Clause', 'Inverse Mod', 'Flipped Mod', 'PokeRogue No Passives',
			'PokeRogue Moveset Randomizer', 'PokeRogue Ability Randomizer']) {
			assert(rules.includes(`|rule|${name}`), name);
		}
		const bulbasaur = b.p1.active[0];
		// Flip Stat
		assert.equal(bulbasaur.species.baseStats.atk, prDex.species.get('Bulbasaur').baseStats.spd);
		// Moveset Randomizer
		assert.equal(bulbasaur.moveSlots.length, 4);
		// No Passives (with Ability Randomizer: a random ability, still no passive)
		assert.false(bulbasaur.m.passiveOn);
		assert(!rules.includes('random ability and passive'));
		// Inverse: Fire on Grass/Poison Oddish is resisted
		assert.equal(b.p2.active[0].runEffectiveness(b.dex.getActiveMove('flamethrower')), -1);
		b.destroy();
	});
});

describe('[Gen 9] PokeRogue Full Randomizer', () => {
	const FORMAT = 'gen9pokeroguefullrandomizer';

	it('should give six different random Pokémon with random moves, no items', () => {
		const generator = Sim.Teams.getGenerator(FORMAT, 'gen5,000000000000abcd');
		const movePool = generator.getPools().moves;
		const seen = new Set();
		for (let i = 0; i < 20; i++) {
			const team = generator.getTeam();
			assert.equal(team.length, 6);
			assert.equal(new Set(team.map(s => prDex.species.get(s.species).baseSpecies)).size, 6, 'Species Clause');
			for (const s of team) {
				const species = prDex.species.get(s.species);
				assert(species.exists && !species.battleOnly && !species.requiredItem && !species.requiredItems, s.species);
				assert.equal(s.item, '');
				assert.equal(s.level, 100);
				assert.equal(new Set(s.moves).size, 4);
				for (const move of s.moves) assert(movePool.includes(prDex.toID(move)), move);
				assert(s.moves.some(move => prDex.moves.get(move).category !== 'Status'), 'at least one attack');
				seen.add(s.species);
			}
		}
		// (random, not from a short list)
		assert(seen.size > 100);
	});

	it('should give random abilities and passives when the battle starts, never Wonder Guard', () => {
		const abilities = new Set();
		for (let i = 1; i <= 10; i++) {
			const b = new Sim.Battle({ formatid: FORMAT, seed: `gen5,${i.toString(16).padStart(16, '0')}` });
			b.setPlayer('p1', { name: 'A' });
			b.setPlayer('p2', { name: 'B' });
			for (const pokemon of b.getAllPokemon()) {
				assert(pokemon.m.passive && pokemon.m.passive !== pokemon.baseAbility, `${pokemon.name}'s passive`);
				assert.notEqual(pokemon.baseAbility, 'wonderguard');
				assert.notEqual(pokemon.m.passive, 'wonderguard');
				abilities.add(pokemon.baseAbility);
			}
			b.destroy();
		}
		assert(abilities.size > 60);
	});
});
