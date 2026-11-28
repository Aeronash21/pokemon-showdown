'use strict';

// [Gen 9] PokeRogue Boss Battle: PokéRogue's boss HP bars and the boss's move
// changes (data/mods/pokerogue/rulesets.ts 'PokeRogue Boss Battle Mod',
// scripts.ts and moves.ts).

const assert = require('./../../assert');
const Sim = require('./../../../dist/sim');
const { bossSegmentDamage, bossSegmentsFor } = require('./../../../dist/data/mods/pokerogue/rulesets');

const FORMAT = 'gen9pokeroguebossbattle';
const prDex = Sim.Dex.mod('pokerogue');

function mon(species, moves, extra = {}) {
	return {
		species, name: species, ability: 'Pressure', item: '', moves, level: 100,
		evs: { hp: 252 }, ivs: {}, nature: 'Hardy', ...extra,
	};
}
const FILLER = [
	mon('Chansey', ['splash'], { ability: 'Natural Cure' }),
	mon('Blissey', ['splash'], { ability: 'Natural Cure' }),
];
/** A battle with `lead` (and two more) against the boss `boss`, past Team Preview. */
function bossBattle(lead, boss, seed = 'gen5,0000000000000007') {
	const battle = new Sim.Battle({ formatid: FORMAT, seed });
	battle.setPlayer('p1', { name: 'Challenger', team: [lead, ...FILLER] });
	battle.setPlayer('p2', { name: 'Boss', team: [boss] });
	battle.makeChoices('team 123', 'team 1');
	return battle;
}
const logSince = (battle, from) => battle.log.slice(from).join('\n');

describe('PokeRogue Boss Battle', () => {
	it('gives the boss as many bars as PokéRogue does', () => {
		assert.equal(bossSegmentsFor(100, prDex.species.get('Mewtwo')), 4); // level 100, BST 680
		assert.equal(bossSegmentsFor(100, prDex.species.get('Mew')), 3);
		assert.equal(bossSegmentsFor(60, prDex.species.get('Mewtwo')), 3);
		assert.equal(bossSegmentsFor(50, prDex.species.get('Pikachu')), 2);

		const battle = bossBattle(mon('Chansey', ['splash']), mon('Mewtwo', ['splash']));
		const boss = battle.p2.active[0];
		assert.equal(boss.m.bossSegments, 4);
		assert.equal(boss.m.bossSegmentIndex, 3);
		assert(battle.log.includes('|-bossbar|p2a: Mewtwo|4|3'));
		assert(boss.m.passiveOn, 'a boss always has its passive');
	});

	it('ends in a tie unless exactly one side has a single Pokémon', () => {
		for (const teams of [[[mon('Mew', ['splash'])], [mon('Mewtwo', ['splash'])]], [FILLER, FILLER]]) {
			const battle = new Sim.Battle({ formatid: FORMAT, seed: 'gen5,0000000000000007' });
			battle.setPlayer('p1', { name: 'A', team: teams[0] });
			battle.setPlayer('p2', { name: 'B', team: teams[1] });
			battle.makeChoices('default', 'default');
			assert(battle.ended);
			assert.equal(battle.winner, '');
		}
	});

	it("follows PokéRogue's segment damage formula", () => {
		// [damage that gets through, segment index cleared down to]
		assert.deepEqual(bossSegmentDamage(100, 416, 104, 0, 3), [100, 4]); // doesn't reach the bar
		assert.deepEqual(bossSegmentDamage(104, 416, 104, 0, 3), [104, 3]); // lands exactly on it
		assert.deepEqual(bossSegmentDamage(100, 316, 104, 0, 3), [4, 3]); // stops at the bar
		// leftover 610 = 5.9 segments: log2 -> 2 more segments
		assert.deepEqual(bossSegmentDamage(714, 416, 104, 0, 3), [312, 1]);
		assert.deepEqual(bossSegmentDamage(500, 90, 104, 0, 0), [500, 1]); // the last segment
	});

	it('stops a hit at the next bar, and breaking it raises a stat', () => {
		const battle = bossBattle(mon('Chansey', ['seismictoss']), mon('Mewtwo', ['splash']));
		const boss = battle.p2.active[0];
		battle.makeChoices('move seismictoss', 'move splash');
		assert.equal(boss.hp, 316);
		assert.equal(boss.m.bossSegmentIndex, 3);
		const from = battle.log.length;
		battle.makeChoices('move seismictoss', 'move splash');
		assert.equal(boss.hp, 312, 'the second Seismic Toss stops at the bar');
		assert.equal(boss.m.bossSegmentIndex, 2);
		const log = logSince(battle, from);
		assert.equal((log.match(/\|-boost\|p2a: Mewtwo\|\w+\|1/g) || []).length, 1);
		assert(log.includes('|-bossbar|p2a: Mewtwo|4|2'));
	});

	it('lets a big enough hit break several bars at once', () => {
		const battle = bossBattle(mon('Blissey', ['finalgambit']), mon('Mewtwo', ['splash']));
		const boss = battle.p2.active[0];
		battle.makeChoices('move finalgambit', 'move splash');
		assert.equal(boss.hp, 104);
		assert.equal(boss.m.bossSegmentIndex, 0);
		// +1, +1, then +2 for the last bar of a boss with 3 or more
		const total = Object.values(boss.boosts).reduce((a, b) => a + b, 0);
		assert.equal(total, 4);
	});

	it("doesn't give bars back when the boss heals", () => {
		const battle = bossBattle(mon('Chansey', ['seismictoss']), mon('Mewtwo', ['splash', 'recover']));
		const boss = battle.p2.active[0];
		battle.makeChoices('move seismictoss', 'move splash');
		battle.makeChoices('move seismictoss', 'move splash');
		// Mewtwo moves first: back to full HP, then 100 off
		battle.makeChoices('move seismictoss', 'move recover');
		assert.equal(boss.hp, 316);
		assert.equal(boss.m.bossSegmentIndex, 2);
		// Its next bar is still the one at 208 HP, so this doesn't break one
		battle.makeChoices('move seismictoss', 'move splash');
		assert.equal(boss.hp, 216);
		assert.equal(boss.m.bossSegmentIndex, 2);
	});

	it('lets weather go past the bars', () => {
		const battle = bossBattle(
			mon('Tyranitar', ['protect'], { ability: 'Sand Stream' }), mon('Mew', ['splash'], { evs: {} })
		);
		const boss = battle.p2.active[0];
		assert.equal(boss.maxhp, 341);
		boss.sethp(232); // the bar is at 227
		battle.makeChoices('move protect', 'move splash');
		assert.equal(boss.hp, 211, 'Sandstorm takes its full 21 HP');
		assert.equal(boss.m.bossSegmentIndex, 1);
	});

	it("lets the boss's Substitute and Belly Drum go past the bars, but not crash damage", () => {
		let battle = bossBattle(mon('Chansey', ['splash']), mon('Mewtwo', ['substitute']));
		let boss = battle.p2.active[0];
		boss.sethp(330);
		battle.makeChoices('move splash', 'move substitute');
		assert.equal(boss.hp, 226);
		assert.equal(boss.m.bossSegmentIndex, 2);

		// Belly Drum takes its full half (in PokéRogue it would stop at the bar)
		battle = bossBattle(mon('Chansey', ['splash']), mon('Mewtwo', ['bellydrum']));
		boss = battle.p2.active[0];
		battle.makeChoices('move splash', 'move bellydrum');
		assert.equal(boss.hp, 208);
		assert.equal(boss.m.bossSegmentIndex, 1, 'both bars it went past break');
		assert.equal(boss.boosts.atk, 6);

		// Fillet Away still stops at the bar
		battle = bossBattle(mon('Chansey', ['splash']), mon('Mewtwo', ['filletaway']));
		boss = battle.p2.active[0];
		battle.makeChoices('move splash', 'move filletaway');
		assert.equal(boss.hp, 312);

		battle = bossBattle(mon('Gengar', ['splash'], { ability: 'Cursed Body' }), mon('Mewtwo', ['highjumpkick']));
		boss = battle.p2.active[0];
		boss.sethp(330);
		battle.makeChoices('move splash', 'move highjumpkick');
		assert.equal(boss.hp, 312, 'crash damage stops at the bar');
	});

	it('takes OHKO moves as ordinary 250-power hits', () => {
		const battle = bossBattle(mon('Garchomp', ['fissure'], { ability: 'No Guard' }), mon('Mewtwo', ['splash']));
		const boss = battle.p2.active[0];
		const from = battle.log.length;
		battle.makeChoices('move fissure', 'move splash');
		assert(!boss.fainted);
		assert(boss.hp < boss.maxhp);
		assert.false(logSince(battle, from).includes('|-ohko'));

		// Sturdy still blocks them
		const sturdy = bossBattle(mon('Garchomp', ['fissure'], { ability: 'No Guard' }),
			mon('Mewtwo', ['splash'], { ability: 'Sturdy' }));
		sturdy.makeChoices('move fissure', 'move splash');
		assert.fullHP(sturdy.p2.active[0]);
	});

	it('makes Pain Split and Endeavor fail against the boss', () => {
		for (const move of ['painsplit', 'endeavor']) {
			const battle = bossBattle(mon('Gengar', [move], { ability: 'Cursed Body' }), mon('Mewtwo', ['splash']));
			battle.p1.active[0].sethp(1);
			battle.makeChoices(`move ${move}`, 'move splash');
			assert.fullHP(battle.p2.active[0], move);
			assert(battle.log.includes('|-fail|p1a: Gengar'), move);
		}
	});

	it("breaks bars with the HP the boss gives up to its own Pain Split", () => {
		const battle = bossBattle(mon('Chansey', ['splash']), mon('Mewtwo', ['painsplit']));
		const boss = battle.p2.active[0];
		battle.p1.active[0].sethp(1);
		battle.makeChoices('move splash', 'move painsplit');
		assert.equal(boss.hp, 208);
		assert.equal(boss.m.bossSegmentIndex, 1);
	});

	it("doesn't count down Perish Song on the boss, and the boss's own Perish Song fails", () => {
		let battle = bossBattle(mon('Gengar', ['perishsong'], { ability: 'Cursed Body' }), mon('Mewtwo', ['splash']));
		battle.makeChoices('move perishsong', 'move splash');
		assert(battle.p1.active[0].volatiles['perishsong']);
		assert.false(battle.p2.active[0].volatiles['perishsong']);

		battle = bossBattle(mon('Chansey', ['splash']), mon('Mewtwo', ['perishsong']));
		battle.makeChoices('move splash', 'move perishsong');
		assert(battle.log.includes('|-fail|p2a: Mewtwo'));
		assert.false(battle.p1.active[0].volatiles['perishsong']);
	});

	it("isn't taken down by Destiny Bond", () => {
		const battle = bossBattle(
			mon('Aerodactyl', ['destinybond'], { evs: { spe: 252 } }), mon('Mewtwo', ['psystrike'], { evs: { spa: 252 } })
		);
		battle.p1.active[0].sethp(1);
		battle.makeChoices('move destinybond', 'move psystrike');
		assert(battle.p1.active[0].fainted);
		assert.false(battle.p2.active[0].fainted);
		assert(battle.log.some(line => line.includes('is unaffected by the effects of Destiny Bond')));
	});
});
