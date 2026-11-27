'use strict';

const assert = require('assert').strict;
const { Teams } = require('../../../dist/sim/teams');
const { calculate, koText, percentRange } = require('../../../dist/sim/tools/damage-calc');

const set = text => Teams.import(text.trim().replace(/\n\t+/g, '\n'))[0];
const moveOf = (result, side, name) => result.moves[side].find(move => move.name === name);

const GARCHOMP = set(`
	Garchomp @ Choice Band
	Ability: Rough Skin
	EVs: 252 Atk / 4 SpD / 252 Spe
	Jolly Nature
	- Earthquake
	- Outrage
	- Fire Fang
	- Swords Dance`);
const GHOLDENGO = set(`
	Gholdengo @ Leftovers
	Ability: Good as Gold
	Tera Type: Fairy
	EVs: 252 HP / 4 Def / 252 SpD
	Calm Nature
	- Make It Rain
	- Shadow Ball
	- Recover`);
const ROTOM = set(`
	Rotom-Wash @ Leftovers
	Ability: Levitate
	EVs: 252 HP / 252 Def / 4 SpD
	Bold Nature
	- Hydro Pump
	- Volt Switch`);

describe('Damage calculator (sim/tools/damage-calc)', () => {
	it('should give the 16 damage rolls the battle engine would', () => {
		const result = calculate({ format: 'gen9ou', sides: [{ set: GARCHOMP }, { set: GHOLDENGO }] });
		const earthquake = moveOf(result, 0, 'Earthquake');
		// 359 Atk x1.5 (Choice Band) = 538 vs 227 Def: floor(floor(42 * 100 * 538 / 227) / 50) + 2 = 201,
		// x1.5 STAB, x2 against Steel
		assert.equal(earthquake.max, 602);
		assert.equal(earthquake.rolls.length, 16);
		assert.deepEqual(earthquake.rolls, earthquake.rolls.slice().sort((a, b) => a - b));
		assert.equal(earthquake.min, earthquake.rolls[0]);
		assert.equal(koText(earthquake), 'guaranteed OHKO');
		assert.equal(earthquake.description, '252 Atk Choice Band Garchomp Earthquake vs. 252 HP / 4 Def Leftovers Gholdengo');
		assert.equal(percentRange(moveOf(result, 0, 'Outrage'), 378), '40.4 - 47.6%');
		assert.equal(moveOf(result, 0, 'Swords Dance').noDamage, 'status');
		assert.equal(result.faster, 0);
		// Leftovers: 378 / 16
		assert.equal(result.residual[1][0], 23);
	});

	it('should count end-of-turn HP changes in KO chances', () => {
		const result = calculate({ format: 'gen9ou', sides: [{ set: GARCHOMP }, { set: GHOLDENGO }] });
		const outrage = moveOf(result, 0, 'Outrage');
		// 153-180 three times is always more than 378 HP, even with Leftovers twice
		assert.equal(koText(outrage), 'guaranteed 3HKO');
		// 45% of 378 HP is 170: an OHKO with the rolls that do at least that much
		const lowHP = calculate({ format: 'gen9ou', sides: [{ set: GARCHOMP }, { set: GHOLDENGO, hp: 45 }] });
		const lowOutrage = moveOf(lowHP, 0, 'Outrage');
		assert.equal(lowHP.pokemon[1].hp, 170);
		const koRolls = lowOutrage.rolls.filter(damage => damage >= 170).length;
		assert(koRolls > 0 && koRolls < 16);
		assert.equal(koText(lowOutrage), `${Math.round(koRolls * 1000 / 16) / 10}% chance to OHKO`);
	});

	it('should report immunities', () => {
		const result = calculate({ format: 'gen9ou', sides: [{ set: GARCHOMP }, { set: ROTOM }] });
		assert.equal(moveOf(result, 0, 'Earthquake').noDamage, 'immune');
		const ghost = calculate({ format: 'gen9ou', sides: [{ set: GHOLDENGO }, { set: set('Snorlax\n- Body Slam') }] });
		assert.equal(moveOf(ghost, 0, 'Shadow Ball').noDamage, 'immune');
	});

	it('should work out every hit of a multi-hit move', () => {
		const dragonite = set('Dragonite\nAbility: Multiscale\nEVs: 252 HP / 252 Def\nImpish Nature\n- Roost');
		const skillLink = calculate({
			format: 'gen9ou',
			sides: [{ set: set('Cinccino @ King\'s Rock\nAbility: Skill Link\nEVs: 252 Atk\nJolly Nature\n- Tail Slap') }, { set: dragonite }],
		});
		const tailSlap = moveOf(skillLink, 0, 'Tail Slap');
		assert.equal(tailSlap.hits, '5 hits');
		assert.equal(tailSlap.rolls, undefined);
		const loadedDice = calculate({
			format: 'gen9ou',
			sides: [{ set: set('Cinccino @ Loaded Dice\nAbility: Technician\nEVs: 252 Atk\nJolly Nature\n- Tail Slap') }, { set: dragonite }],
		});
		assert.equal(moveOf(loadedDice, 0, 'Tail Slap').hits, '4-5 hits');
		const random = calculate({
			format: 'gen9ou',
			sides: [{ set: set('Cinccino @ Leftovers\nAbility: Technician\nEVs: 252 Atk\nJolly Nature\n- Tail Slap') }, { set: dragonite }],
		});
		const twoToFive = moveOf(random, 0, 'Tail Slap');
		assert.equal(twoToFive.hits, '2-5 hits');
		// Multiscale halves only the first hit
		const perHit = calculate({
			format: 'gen9ou',
			sides: [{ set: set('Cinccino @ Leftovers\nAbility: Technician\nEVs: 252 Atk\nJolly Nature\n- Tail Slap') }, { set: dragonite, hp: 99 }],
		});
		assert(moveOf(perHit, 0, 'Tail Slap').min > twoToFive.min);
	});

	it('should Mega Evolve and Terastallize when asked', () => {
		const kangaskhan = set('Kangaskhan @ Kangaskhanite\nAbility: Scrappy\nEVs: 252 Atk\nAdamant Nature\n- Double-Edge');
		const result = calculate({
			format: 'gen9nationaldexag',
			sides: [{ set: kangaskhan, megaEvolve: true }, { set: GHOLDENGO, terastallize: true }],
		});
		assert.equal(result.pokemon[0].species, 'Kangaskhan-Mega');
		assert.equal(result.pokemon[1].terastallized, 'Fairy');
		// Parental Bond
		assert.equal(moveOf(result, 0, 'Double-Edge').hits, '2 hits');
		// Scrappy no longer, but Gholdengo is now Fairy, not Ghost
		assert.equal(moveOf(result, 0, 'Double-Edge').noDamage, undefined);
	});

	it('should use only the stat stages given', () => {
		const gyarados = set('Gyarados\nAbility: Intimidate\n- Waterfall');
		const plain = calculate({ format: 'gen9ou', sides: [{ set: GARCHOMP }, { set: gyarados }] });
		assert.deepEqual(plain.pokemon[0].boosts, {});
		const boosted = calculate({ format: 'gen9ou', sides: [{ set: GARCHOMP, boosts: { atk: 2 } }, { set: gyarados }] });
		assert.deepEqual(boosted.pokemon[0].boosts, { atk: 2 });
		assert(moveOf(boosted, 0, 'Outrage').max > moveOf(plain, 0, 'Outrage').max * 1.9);
		assert(moveOf(boosted, 0, 'Outrage').description.startsWith('+2 252 Atk'));
	});

	it('should apply weather, status and critical hits', () => {
		const pelipper = set('Pelipper\nAbility: Drizzle\nEVs: 252 SpA\nModest Nature\n- Hurricane');
		const rain = calculate({ format: 'gen9ou', sides: [{ set: ROTOM }, { set: pelipper }] });
		assert.equal(rain.weather, 'Rain');
		const noWeather = calculate({ format: 'gen9ou', weather: 'none', sides: [{ set: ROTOM }, { set: pelipper }] });
		assert.equal(noWeather.weather, '');
		assert(moveOf(rain, 0, 'Hydro Pump').max > moveOf(noWeather, 0, 'Hydro Pump').max);

		const burned = calculate({ format: 'gen9ou', sides: [{ set: GARCHOMP, status: 'brn' }, { set: GHOLDENGO }] });
		assert.equal(burned.pokemon[0].status, 'brn');
		const plain = calculate({ format: 'gen9ou', sides: [{ set: GARCHOMP }, { set: GHOLDENGO }] });
		assert(moveOf(burned, 0, 'Earthquake').max <= moveOf(plain, 0, 'Earthquake').max / 2 + 1);

		const crit = calculate({ format: 'gen9ou', crit: true, sides: [{ set: GARCHOMP }, { set: GHOLDENGO }] });
		assert(moveOf(crit, 0, 'Fire Fang').min > moveOf(plain, 0, 'Fire Fang').max);
		assert(moveOf(crit, 0, 'Fire Fang').description.endsWith('on a critical hit'));
	});

	describe('in PokeRogue formats', () => {
		const dragonite = set('Dragonite\nAbility: Multiscale\nEVs: 252 Atk\nAdamant Nature\n- Extreme Speed');

		it('should count passives', () => {
			// Dragonite's passive is Aerilate
			const result = calculate({ format: 'gen9pokerogueou', sides: [{ set: dragonite }, { set: GARCHOMP }] });
			assert.equal(result.pokemon[0].passive, 'Aerilate');
			assert.equal(moveOf(result, 0, 'Extreme Speed').type, 'Flying');
			const noPassives = calculate({ format: 'gen9pokerogueounopassives', sides: [{ set: dragonite }, { set: GARCHOMP }] });
			assert.equal(noPassives.pokemon[0].passive, undefined);
			assert.equal(moveOf(noPassives, 0, 'Extreme Speed').type, 'Normal');
			const off = calculate({
				format: 'gen9pokerogueou', sides: [{ set: { ...dragonite, passive: false } }, { set: GARCHOMP }],
			});
			assert.equal(moveOf(off, 0, 'Extreme Speed').type, 'Normal');
		});

		it('should follow the challenge rules', () => {
			const heatran = set('Heatran\nAbility: Flash Fire\n- Flamethrower');
			const normal = calculate({ format: 'gen9pokerogueounopassives', sides: [{ set: heatran }, { set: ROTOM }] });
			const inverse = calculate({ format: 'gen9pokerogueouinverse', sides: [{ set: heatran }, { set: ROTOM }] });
			// Fire against Water: resisted, or super effective in Inverse
			assert(moveOf(inverse, 0, 'Flamethrower').min > moveOf(normal, 0, 'Flamethrower').max * 3);
			const flipped = calculate({ format: 'gen9pokerogueouflipstat', sides: [{ set: heatran }, { set: ROTOM }] });
			// Heatran's base HP 91 and Speed 77 swap places
			assert.equal(flipped.pokemon[0].maxhp, 2 * 77 + 31 + 110);
		});

		it('should fuse Pokémon in the fusion format', () => {
			const fused = set('Garchomp\nAbility: Levitate\nFusion: Gengar\n- Shadow Claw');
			const result = calculate({ format: 'gen9pokeroguefusion', sides: [{ set: fused }, { set: set('Snorlax\n- Body Slam') }] });
			assert.equal(result.pokemon[0].fusion, 'Gengar');
			assert.deepEqual(result.pokemon[0].types, ['Dragon', 'Poison']);
			assert.equal(moveOf(result, 1, 'Body Slam').noDamage, undefined);
			assert.equal(moveOf(result, 0, 'Shadow Claw').noDamage, 'immune');
		});
	});

	it('should refuse a format that does not exist', () => {
		assert.throws(() => calculate({ format: 'gen9notaformat', sides: [{ set: GARCHOMP }, { set: GHOLDENGO }] }));
	});
});
