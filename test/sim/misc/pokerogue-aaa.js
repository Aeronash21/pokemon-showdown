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
	afterEach(() => b?.destroy());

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
			// Arena Trap (Garchomp's own) is banned, so it has to be switched off or replaced
			if (Dex.toID(ownPassive) === 'arenatrap') {
				assert(validate([set('Garchomp', 'Rough Skin')]));
				assert.equal(validate([set('Garchomp', 'Rough Skin', 'Sand Force')]), null);
			}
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
