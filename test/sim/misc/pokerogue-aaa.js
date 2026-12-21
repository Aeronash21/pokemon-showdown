'use strict';

// [Gen 9] PokeRogue AAA: any ability, and a passive chosen in the teambuilder
// (the 'PokeRogue Custom Passives' rule in data/mods/pokerogue/rulesets.ts).

const assert = require('./../../assert');
const Sim = require('./../../../dist/sim');
const { Dex, Teams, TeamValidator } = Sim;

function set(species, ability, passiveAbility, extra = {}) {
	const result = {
		species, ability, item: '', moves: ['protect'], nature: 'Hardy', evs: { hp: 4 }, ...extra,
	};
	if (passiveAbility) result.passiveAbility = passiveAbility;
	return result;
}
function validate(team, formatid = 'gen9pokerogueaaa') {
	return TeamValidator.get(formatid).validateTeam(team);
}
function battle(teams, formatid = 'gen9pokerogueaaa') {
	const format = Dex.formats.get(`${formatid}@@@!Team Preview`, true);
	const options = { debug: true, format, seed: 'gen5,99176924e1c86af0', strictChoices: true };
	teams.forEach((team, i) => {
		options[`p${i + 1}`] = { team };
	});
	return new Sim.Battle(options);
}
let b;

describe('[Gen 9] PokeRogue AAA', () => {
	afterEach(() => {
		b?.destroy();
		b = undefined;
	});

	describe('team format', () => {
		it('packs, unpacks, exports and imports a chosen passive', () => {
			const team = [
				set('Garchomp', 'Tough Claws', 'Rough Skin'),
				set('Corviknight', 'Regenerator', 'Magic Guard', { passive: false }),
				set('Gholdengo', 'Levitate'),
			];
			const unpacked = Teams.unpack(Teams.pack(team));
			assert.deepEqual(unpacked.map(s => [s.passive, s.passiveAbility]),
				[[undefined, 'Rough Skin'], [false, 'Magic Guard'], [undefined, undefined]]);

			const exported = Teams.export(unpacked);
			assert(exported.includes('Passive: Rough Skin'));
			// (switched off: "Passive: Off", and the chosen one is kept for when it's back on)
			assert(exported.includes('Passive: Off  \nPassive Ability: Magic Guard'));
			const imported = Teams.import(exported);
			assert.deepEqual(imported.map(s => [s.passive, s.passiveAbility]),
				[[undefined, 'Rough Skin'], [false, 'Magic Guard'], [undefined, undefined]]);
			// "Passive: On" is just the Pokémon's own passive
			assert.equal(Teams.import('Garchomp\nAbility: Rough Skin\nPassive: On\n- Protect')[0].passiveAbility, undefined);
		});

		it('still reads teams packed before chosen passives existed', () => {
			const [old] = Teams.unpack('Garchomp|||roughskin|protect||4,,,,,|||||,,,,,,off');
			assert.equal(old.passive, false);
			assert.equal(old.passiveAbility, undefined);
		});
	});

	describe('validation', () => {
		it('allows any ability and any passive that isn\'t banned', () => {
			assert.equal(validate([
				set('Garchomp', 'Tough Claws', 'Rough Skin'),
				set('Corviknight', 'Regenerator', 'Magic Guard'),
				set('Gholdengo', 'Levitate', 'Regenerator'),
			]), null);
		});

		it('bans a banned ability as a passive too', () => {
			const problems = validate([set('Garchomp', 'Rough Skin', 'Huge Power')]);
			assert(problems?.some(p => p.includes('Huge Power')), String(problems));
			assert(validate([set('Garchomp', 'Huge Power', 'Rough Skin')]));
		});

		it('rejects a passive that is the same as the ability, or isn\'t an ability', () => {
			assert(validate([set('Garchomp', 'Rough Skin', 'Rough Skin')])?.some(p => p.includes('same as its ability')));
			assert(validate([set('Garchomp', 'Rough Skin', 'Not An Ability')])?.some(p => p.includes("isn't an ability")));
		});

		it('counts passives toward Ability Clause (2 of each)', () => {
			const two = [set('Garchomp', 'Intimidate', 'Rough Skin'), set('Corviknight', 'Pressure', 'Intimidate')];
			assert.equal(validate(two), null);
			const three = [...two, set('Gholdengo', 'Levitate', 'Intimidate')];
			const problems = validate(three);
			assert(problems?.some(p => p.includes('Ability Clause')), String(problems));
			assert(problems?.some(p => p.includes('Passives count')), String(problems));
			// A switched-off passive doesn't count
			assert.equal(validate([...two, set('Gholdengo', 'Levitate', 'Intimidate', { passive: false })]), null);
		});

		it('keeps the Pokémon\'s own passive when none is chosen', () => {
			const ownPassive = Dex.mod('pokerogue').species.get('Garchomp').passive;
			assert(ownPassive, 'Garchomp should have a PokéRogue passive');
			// Arena Trap (Garchomp's own) is banned, but its own passive is always allowed
			assert.equal(validate([set('Garchomp', 'Rough Skin')]), null);
			assert.equal(validate([set('Garchomp', 'Rough Skin', 'Sand Force')]), null);
		});

		it('ignores a chosen passive in other PokéRogue formats', () => {
			const team = [set('Corviknight', 'Pressure', 'Magic Guard')];
			validate(team, 'gen9pokerogueag');
			assert.equal(team[0].passiveAbility, undefined);
		});
	});

	describe('battle', () => {
		it('gives the Pokémon its chosen passive', () => {
			b = battle([[
				set('Venusaur', 'Overgrow', 'Levitate', { moves: ['growth'] }),
			], [
				set('Garchomp', 'Sand Veil', null, { passive: false, moves: ['earthquake'] }),
			]]);
			assert(b.log.some(line => line === '|-start|p1a: Venusaur|Levitate|[silent]'));
			b.makeChoices('move growth', 'move earthquake');
			assert.fullHP(b.p1.active[0]);
			const request = b.p1.activeRequest.side.pokemon[0];
			assert.equal(request.passive, 'Levitate');
		});

		it('keeps the chosen passive through Mega Evolution', () => {
			b = battle([[
				set('Venusaur', 'Overgrow', 'Levitate', { item: 'Venusaurite', moves: ['growth'] }),
			], [
				set('Garchomp', 'Sand Veil', null, { passive: false, moves: ['earthquake'] }),
			]]);
			b.makeChoices('move growth mega', 'move earthquake');
			assert.species(b.p1.active[0], 'Venusaur-Mega');
			assert.equal(b.p1.active[0].ability, 'thickfat');
			assert.fullHP(b.p1.active[0]);
		});

		it('switched off, the chosen passive does nothing', () => {
			b = battle([[
				set('Venusaur', 'Overgrow', 'Levitate', { passive: false, moves: ['growth'] }),
			], [
				set('Garchomp', 'Sand Veil', null, { passive: false, moves: ['earthquake'] }),
			]]);
			b.makeChoices('move growth', 'move earthquake');
			assert.false.fullHP(b.p1.active[0]);
			assert.equal(b.p1.activeRequest.side.pokemon[0].passive, 'Off');
		});

		it('other PokéRogue formats use the Pokémon\'s own passive', () => {
			b = battle([[
				set('Venusaur', 'Overgrow', 'Levitate', { moves: ['growth'] }),
			], [
				set('Garchomp', 'Sand Veil', null, { passive: false, moves: ['earthquake'] }),
			]], 'gen9pokerogueag');
			const own = Dex.mod('pokerogue').species.get('Venusaur').passive;
			assert.equal(b.p1.active[0].m.passive, Dex.toID(own));
		});
	});
});

describe('[Gen 9] PokeRogue Limited AAA', () => {
	const FORMAT = 'gen9pokeroguelimitedaaa';
	const prDex = Dex.mod('pokerogue');
	const ownPassive = species => prDex.species.get(species).passive;
	const problemsFor = team => validate(team, FORMAT);
	afterEach(() => {
		b?.destroy();
		b = undefined;
	});

	it('is PokeRogue AAA plus the Ability or Passive rule', () => {
		const aaa = Dex.formats.getRuleTable(Dex.formats.get('gen9pokerogueaaa', true));
		const limited = Dex.formats.getRuleTable(Dex.formats.get(FORMAT, true));
		assert(limited.has('pokerogueabilityorpassive'));
		assert(!aaa.has('pokerogueabilityorpassive'));
		assert.deepEqual([...limited.keys()].filter(rule => !aaa.has(rule)), ['pokerogueabilityorpassive']);
	});

	it('allows changing the ability, or the passive, but not both', () => {
		// a changed ability, with its own passive (empty box, or chosen explicitly)
		assert.equal(problemsFor([set('Tyranitar', 'Technician')]), null);
		assert.equal(problemsFor([set('Tyranitar', 'Technician', ownPassive('Tyranitar'))]), null);
		// its own ability, with a changed passive
		assert.equal(problemsFor([set('Tyranitar', 'Unnerve', 'Regenerator')]), null);
		// neither changed
		assert.equal(problemsFor([set('Tyranitar', 'Unnerve')]), null);
		// both changed
		const problems = problemsFor([set('Tyranitar', 'Technician', 'Regenerator')]);
		assert(problems?.some(p => p.includes('not both')), JSON.stringify(problems));
		// PokeRogue AAA allows both
		assert.equal(validate([set('Tyranitar', 'Technician', 'Regenerator')]), null);
	});

	it('a switched-off passive does not count as changed', () => {
		assert.equal(problemsFor([set('Tyranitar', 'Technician', 'Regenerator', { passive: false })]), null);
	});

	it("a Mega's ability is checked against the Pokémon it's set as", () => {
		assert.equal(problemsFor([set('Charizard', 'Technician', '', { item: 'Charizardite X' })]), null);
		assert.equal(problemsFor([set('Charizard', 'Blaze', 'Regenerator', { item: 'Charizardite X' })]), null);
		assert.notEqual(problemsFor([set('Charizard', 'Technician', 'Regenerator', { item: 'Charizardite X' })]), null);
	});

	it("keeps PokeRogue AAA's other rules: banned passives and Ability Clause", () => {
		assert.notEqual(problemsFor([set('Tyranitar', 'Unnerve', 'Arena Trap')]), null);
		// (each legal alone: only Ability Clause rejects three Technicians)
		for (const species of ['Tyranitar', 'Corviknight', 'Metagross']) assert.equal(problemsFor([set(species, 'Technician')]), null);
		assert.notEqual(problemsFor([
			set('Tyranitar', 'Technician'), set('Corviknight', 'Technician'), set('Metagross', 'Technician'),
		]), null);
	});

	it("allows a Pokémon's own ability and passive even when they're banned", () => {
		// its own banned ability (Huge Power), with its own passive or a changed one
		assert.equal(problemsFor([set('Azumarill', 'Huge Power')]), null);
		assert.equal(problemsFor([set('Azumarill', 'Huge Power', 'Regenerator')]), null);
		// its own banned passive (Arena Trap; empty box, or chosen explicitly), with its own ability or a changed one
		assert.equal(ownPassive('Garchomp'), 'Arena Trap');
		assert.equal(problemsFor([set('Garchomp', 'Rough Skin')]), null);
		assert.equal(problemsFor([set('Garchomp', 'Technician')]), null);
		assert.equal(problemsFor([set('Garchomp', 'Technician', 'Arena Trap')]), null);
		assert.equal(problemsFor([set('Blaziken', 'Speed Boost', 'Regenerator')]), null);
		// a banned ability can't be the changed one, even one it could otherwise have
		for (const team of [
			[set('Azumarill', 'Thick Fat', 'Huge Power')], // Huge Power as a changed passive
			[set('Tyranitar', 'Huge Power')], // not its ability
			[set('Garchomp', 'Arena Trap')], // its passive, not its ability
			[set('Garchomp', 'Rough Skin', 'Speed Boost')],
		]) {
			const problems = problemsFor(team);
			assert(problems?.some(p => p.includes('banned')), `${JSON.stringify(team[0])}: ${JSON.stringify(problems)}`);
		}
		// still not both
		assert.notEqual(problemsFor([set('Garchomp', 'Technician', 'Regenerator')]), null);
		// Ability Clause still counts them
		assert.notEqual(problemsFor([
			set('Garchomp', 'Rough Skin'), set('Dugtrio', 'Arena Trap'), set('Tyranitar', 'Unnerve', 'Arena Trap'),
		]), null);
	});

	it('bans Toxic Boost as a chosen ability or passive, but Zangoose keeps its own', () => {
		for (const fid of ['gen9pokerogueaaa', FORMAT]) {
			assert.equal(validate([set('Zangoose', 'Toxic Boost')], fid), null);
			assert.equal(validate([set('Zangoose', 'Toxic Boost', fid === FORMAT ? '' : 'Regenerator')], fid), null);
			assert(validate([set('Tyranitar', 'Toxic Boost')], fid)?.some(p => p.includes('banned')));
			assert(validate([set('Tyranitar', 'Unnerve', 'Toxic Boost')], fid)?.some(p => p.includes('banned')));
			assert(validate([set('Zangoose', 'Immunity', 'Toxic Boost')], fid)?.some(p => p.includes('banned')));
		}
	});

	it('PokeRogue AAA allows them too, with any passive or ability for the other', () => {
		assert(Dex.formats.getRuleTable(Dex.formats.get('gen9pokerogueaaa', true)).has('pokerogueownabilities'));
		assert.equal(validate([set('Azumarill', 'Huge Power')]), null);
		assert.equal(validate([set('Azumarill', 'Huge Power', 'Regenerator')]), null);
		assert.equal(validate([set('Garchomp', 'Technician')]), null);
		assert.equal(validate([set('Garchomp', 'Technician', 'Arena Trap')]), null);
		assert.equal(validate([set('Blaziken', 'Speed Boost', 'Regenerator')]), null);
		// (AAA lets both change)
		assert.equal(validate([set('Azumarill', 'Technician', 'Regenerator')]), null);
		for (const team of [
			[set('Azumarill', 'Thick Fat', 'Huge Power')],
			[set('Tyranitar', 'Huge Power')],
			[set('Garchomp', 'Arena Trap')],
			[set('Garchomp', 'Rough Skin', 'Speed Boost')],
		]) {
			const problems = validate(team);
			assert(problems?.some(p => p.includes('banned')), `${JSON.stringify(team[0])}: ${JSON.stringify(problems)}`);
		}
		// other PokéRogue formats don't have the rule: Huge Power stays banned in PokeRogue OU
		assert(!Dex.formats.getRuleTable(Dex.formats.get('gen9pokerogueou', true)).has('pokerogueownabilities'));
	});

	it('battles with its own banned ability and passive', () => {
		b = battle([[set('Azumarill', 'Huge Power')], [set('Garchomp', 'Technician')]], FORMAT);
		assert.equal(b.p1.active[0].ability, 'hugepower');
		assert.equal(b.p2.active[0].ability, 'technician');
		assert.equal(b.p2.active[0].m.passive, 'arenatrap');
	});

	it('battles with the chosen ability and its own passive, or its own ability and the chosen passive', () => {
		b = battle([[set('Tyranitar', 'Technician')], [set('Corviknight', 'Pressure', 'Regenerator')]], FORMAT);
		assert.equal(b.p1.active[0].ability, 'technician');
		assert.equal(b.p1.active[0].m.passive, Dex.toID(ownPassive('Tyranitar')));
		assert.equal(b.p2.active[0].ability, 'pressure');
		assert.equal(b.p2.active[0].m.passive, 'regenerator');
	});
});
