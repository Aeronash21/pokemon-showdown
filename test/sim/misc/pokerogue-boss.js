'use strict';

// [Gen 9] PokeRogue Boss Battle (and 2v1): PokéRogue's boss HP bars, the
// boss's move changes and its buffs (data/mods/pokerogue/rulesets.ts 'PokeRogue
// Boss Battle Mod', scripts.ts and moves.ts).

const assert = require('./../../assert');
const Sim = require('./../../../dist/sim');
const {
	bossSegmentDamage, bossSegmentsFor, bossBattleBarsFor, bossBattleEmptySeats, BOSS_BUFFS, BOSS_EMPTY_SEAT_NAME, BOSS_EMPTY_SEAT_TEAM,
} = require('./../../../dist/data/mods/pokerogue/rulesets');

const FORMAT = 'gen9pokeroguebossbattle';
const prDex = Sim.Dex.mod('pokerogue');

function mon(species, moves, extra = {}) {
	return {
		species, name: species, ability: 'Pressure', item: '', moves, level: 100,
		evs: { hp: 252 }, ivs: {}, nature: 'Hardy', ...extra,
	};
}
// (a Challenger team: 4 to 6 Pokémon, so a lead and these)
const FILLER = [
	mon('Chansey', ['splash'], { ability: 'Natural Cure' }),
	mon('Blissey', ['splash'], { ability: 'Natural Cure' }),
	mon('Snorlax', ['splash'], { ability: 'Thick Fat' }),
];
// (a Boss team: exactly 3 Pokémon, the boss first, and it picks 1)
const BOSS_EXTRA = [mon('Magikarp', ['splash'], { ability: 'Swift Swim' }), mon('Feebas', ['splash'], { ability: 'Swift Swim' })];
// (bstBars false: PokéRogue's own bar count, for the bar tests)
const NO_BUFFS = {
	bstBars: false, vitamins: 0, damageTokens: 0, protectionTokens: 0, recoveryTokens: 0, extraBars: 0,
	fullHealTokens: 0, endureTokens: 0, poisonTokens: 0, burnTokens: 0, paralysisTokens: 0,
};
const VITAMINS = BOSS_BUFFS.singles.vitamins;
/** a base stat with the 1v1 boss's vitamins */
const withVitamins = base => Math.floor(base * (1 + VITAMINS * 0.1));
/**
 * A battle with `lead` (and two more) against the boss `boss`, past Team
 * Preview. The boss gets `buffs` instead of its usual ones (none by default,
 * for the bars and move changes; null: its usual ones).
 */
function bossBattle(lead, boss, seed = 'gen5,0000000000000007', buffs = NO_BUFFS) {
	const saved = { ...BOSS_BUFFS.singles };
	if (buffs) Object.assign(BOSS_BUFFS.singles, buffs);
	try {
		const battle = new Sim.Battle({ formatid: FORMAT, seed });
		battle.setPlayer('p1', { name: 'Challenger', team: [lead, ...FILLER] });
		battle.setPlayer('p2', { name: 'Boss', team: [boss, ...BOSS_EXTRA] });
		battle.makeChoices('team 123', 'team 1');
		return battle;
	} finally {
		Object.assign(BOSS_BUFFS.singles, saved);
	}
}
const logSince = (battle, from) => battle.log.slice(from).join('\n');

describe('PokeRogue Boss Battle (bars and move changes, without the buffs)', () => {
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

	it('ends in a tie unless exactly one side is a Boss team (3 Pokémon)', () => {
		const bossTeam = boss => [mon(boss, ['splash']), ...BOSS_EXTRA];
		for (const teams of [[bossTeam('Mew'), bossTeam('Mewtwo')], [[mon('Mew', ['splash']), ...FILLER], FILLER.concat(BOSS_EXTRA)]]) {
			const battle = new Sim.Battle({ formatid: FORMAT, seed: 'gen5,0000000000000007' });
			battle.setPlayer('p1', { name: 'A', team: teams[0] });
			battle.setPlayer('p2', { name: 'B', team: teams[1] });
			battle.makeChoices('default', 'default');
			assert(battle.ended);
			assert.equal(battle.winner, '');
		}
	});

	it('the boss brings 3 and picks 1 at Team Preview; the challenger brings 4 to 6 and picks 3', () => {
		const battle = new Sim.Battle({ formatid: FORMAT, seed: 'gen5,0000000000000007' });
		battle.setPlayer('p1', { name: 'Challenger', team: [mon('Mew', ['splash']), ...FILLER] });
		battle.setPlayer('p2', { name: 'Boss', team: [mon('Magikarp', ['splash']), mon('Mewtwo', ['splash']), mon('Feebas', ['splash'])] });
		assert.equal(battle.p1.activeRequest.maxChosenTeamSize, 3);
		assert.equal(battle.p2.activeRequest.maxChosenTeamSize, 1);
		battle.makeChoices('team 1234', 'team 2');
		assert.deepEqual(battle.p1.pokemon.map(p => p.name), ['Mew', 'Chansey', 'Blissey']);
		assert.deepEqual(battle.p2.pokemon.map(p => p.name), ['Mewtwo']);
		const boss = battle.p2.active[0];
		assert.equal(boss.m.bossSegments, bossBattleBarsFor(prDex.species.get('Mewtwo')) + BOSS_BUFFS.singles.extraBars);
		assert(battle.log.includes(`|-bossbar|p2a: Mewtwo|${boss.m.bossSegments}|${boss.m.bossSegments - 1}`));
		assert(!battle.p1.active[0].m.bossSegments);
		// both teams are legal
		const validator = Sim.TeamValidator.get(FORMAT);
		const legal = team => validator.validateTeam(team.map(set => ({ ...set, evs: { hp: 4 } })));
		assert.equal(legal([mon('Mewtwo', ['psystrike']), ...BOSS_EXTRA]), null);
		assert.equal(legal([mon('Mew', ['psychic'], { ability: 'Synchronize' }), ...FILLER.map(set => ({ ...set, moves: ['tackle'] }))]), null);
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

describe("PokeRogue Boss Battle: the boss's buffs", () => {
	it('gives the boss its vitamins: +10% base stats each, HP included', () => {
		const battle = bossBattle(mon('Chansey', ['splash']), mon('Mewtwo', ['splash']), undefined, { ...NO_BUFFS, vitamins: VITAMINS });
		const boss = battle.p2.active[0];
		assert.equal(boss.maxhp, Math.floor((2 * withVitamins(106) + 31 + 63) * 100 / 100) + 110);
		assert.equal(boss.hp, boss.maxhp);
		assert.equal(boss.storedStats.spa, Math.floor((2 * withVitamins(154) + 31) * 100 / 100) + 5);
		assert(battle.log.some(line => line.includes(`It has ${VITAMINS} of each vitamin (+${VITAMINS * 10}% base stats)`)));
	});

	it('gives no more of a vitamin than the stat\'s IV, as in PokéRogue', () => {
		const battle = bossBattle(mon('Chansey', ['splash']), mon('Mewtwo', ['splash'], { ivs: { spe: 0 } }), undefined,
			{ ...NO_BUFFS, vitamins: VITAMINS });
		assert.equal(battle.p2.active[0].storedStats.spe, Math.floor(2 * 130 * 100 / 100) + 5);
	});

	it('keeps its vitamins through Mega Evolution', () => {
		const boss = mon('Mewtwo', ['calmmind'], { item: 'Mewtwonite Y' });
		const battle = bossBattle(mon('Chansey', ['splash']), boss, undefined, { ...NO_BUFFS, vitamins: VITAMINS });
		battle.makeChoices('move splash', 'move calmmind mega');
		const mega = battle.p2.active[0];
		assert.equal(mega.species.name, 'Mewtwo-Mega-Y');
		assert.equal(mega.storedStats.spa, Math.floor((2 * withVitamins(194) + 31) * 100 / 100) + 5);
	});

	it("gives the 1v1 boss its Damage and Protection Tokens", () => {
		const { damageTokens, protectionTokens } = BOSS_BUFFS.singles;
		const damage = (buffs, attacker) => {
			const battle = bossBattle(mon('Snorlax', ['bodyslam'], { ability: 'Thick Fat' }), mon('Mewtwo', ['psystrike']),
				undefined, { ...NO_BUFFS, vitamins: VITAMINS, damageTokens, protectionTokens, ...buffs });
			const target = attacker === 'boss' ? battle.p1.active[0] : battle.p2.active[0];
			const hp = target.hp;
			battle.makeChoices('move bodyslam', 'move psystrike');
			return hp - target.hp;
		};
		const dealt = damage({}, 'boss'), dealtWithout = damage({ damageTokens: 0 }, 'boss');
		assert(Math.abs(dealt / dealtWithout - 1.05 ** damageTokens) < 0.03, `${dealt} vs ${dealtWithout}`);
		const taken = damage({}, 'challenger'), takenWithout = damage({ protectionTokens: 0 }, 'challenger');
		assert(Math.abs(taken / takenWithout - 0.975 ** protectionTokens) < 0.03, `${taken} vs ${takenWithout}`);
	});

	it("heals with its Recovery Tokens at the end of the turn, but never to full", () => {
		const { recoveryTokens } = BOSS_BUFFS.singles;
		const battle = bossBattle(mon('Chansey', ['splash']), mon('Mewtwo', ['splash']), undefined, { ...NO_BUFFS, recoveryTokens });
		const boss = battle.p2.active[0];
		boss.sethp(Math.floor(boss.maxhp / 2));
		battle.makeChoices('move splash', 'move splash');
		assert.equal(boss.hp, Math.floor(boss.maxhp / 2) + Math.floor(boss.maxhp * recoveryTokens * 2 / 100));
		boss.sethp(boss.maxhp - 2);
		battle.makeChoices('move splash', 'move splash');
		assert.equal(boss.hp, boss.maxhp - 1);
		assert(battle.log.includes(`|-heal|p2a: Mewtwo|${boss.maxhp - 1}/${boss.maxhp}|[from] item: Recovery Token`));
	});
});

describe("PokeRogue Boss Battle: against the community's ways of beating bosses", () => {
	it('bans resetting or copying boosts, retaliation, HP-based damage, ability suppression, evasion and Wonder Guard', () => {
		const validator = Sim.TeamValidator.get(FORMAT);
		const team = (moves, extra = {}) => [mon('Mew', moves, { ability: 'Synchronize', evs: { hp: 4 }, ...extra }),
			...FILLER.map(set => ({ ...set, moves: ['tackle'], evs: { hp: 4 } }))];
		assert.equal(validator.validateTeam(team(['psychic'])), null);
		for (const move of ['haze', 'psychup', 'batonpass', 'transform', 'metalburst', 'counter', 'superfang',
			'soak', 'gastroacid', 'skillswap', 'doubleteam', 'minimize']) {
			assert.notEqual(validator.validateTeam(team([move])), null, `${move} should be banned`);
		}
		assert.notEqual(validator.validateTeam([mon('Shedinja', ['xscissor'], { ability: 'Wonder Guard', evs: { hp: 4 } }),
			...FILLER.map(set => ({ ...set, moves: ['tackle'], evs: { hp: 4 } }))]), null, 'Wonder Guard');
		assert.notEqual(validator.validateTeam(team(['psychic'], { item: 'Bright Powder' })), null, 'Bright Powder');
	});

	it("can't flinch, be Encored, Disabled or Tormented, or have its ability suppressed", () => {
		const battle = bossBattle(mon('Ambipom', ['fakeout', 'encore', 'disable', 'torment'], { evs: { spe: 252 } }),
			mon('Mewtwo', ['recover', 'calmmind', 'splash']));
		const boss = battle.p2.active[0];
		battle.makeChoices('move fakeout', 'move calmmind');
		assert.equal(boss.boosts.spa, 1, 'no flinch: Calm Mind went ahead');
		for (const move of ['encore', 'disable', 'torment']) {
			battle.makeChoices(`move ${move}`, 'move splash');
			assert(!boss.volatiles[move], move);
			assert(battle.log.includes('|-immune|p2a: Mewtwo'), move);
		}
		assert.false(boss.addVolatile('gastroacid', battle.p1.active[0], prDex.moves.get('gastroacid')));
	});

	it("keeps its ability when it touches Mummy", () => {
		const battle = bossBattle(mon('Cofagrigus', ['splash'], { ability: 'Mummy' }), mon('Mewtwo', ['tackle'], { ability: 'Pressure' }));
		battle.makeChoices('move splash', 'move tackle');
		assert.equal(battle.p2.active[0].ability, 'pressure');
	});

	it('only sleeps for 1 turn', () => {
		// (Slowbro: slower than Breloom, so it's asleep before it moves)
		const battle = bossBattle(mon('Breloom', ['spore'], { evs: { spe: 252 } }), mon('Slowbro', ['calmmind']));
		const boss = battle.p2.active[0];
		battle.makeChoices('move spore', 'move calmmind');
		assert.equal(boss.status, 'slp');
		assert.equal(boss.boosts.spa, 0);
		battle.makeChoices('move spore', 'move calmmind');
		assert.equal(boss.boosts.spa, 1, 'it woke up and moved');
	});

	it('Full Heal Tokens cure its status at the end of the turn', () => {
		const battle = bossBattle(mon('Chansey', ['toxic']), mon('Mewtwo', ['splash']), undefined, { ...NO_BUFFS, fullHealTokens: 40 });
		battle.makeChoices('move toxic', 'move splash');
		assert.equal(battle.p2.active[0].status, '');
		assert(battle.log.includes('|-curestatus|p2a: Mewtwo|tox|[from] item: Full Heal Token'));
	});

	it('Endure Tokens let it survive a knockout hit, once', () => {
		const battle = bossBattle(mon('Chansey', ['seismictoss']), mon('Mewtwo', ['splash']), undefined, { ...NO_BUFFS, endureTokens: 50 });
		const boss = battle.p2.active[0];
		boss.m.bossSegmentIndex = 0;
		boss.sethp(5);
		battle.makeChoices('move seismictoss', 'move splash');
		assert.equal(boss.hp, 1);
		assert(battle.log.includes('|-activate|p2a: Mewtwo|move: Endure'));
		battle.makeChoices('move seismictoss', 'move splash');
		assert(boss.fainted, 'only once');
	});

	it("status tokens: its attacks can give the target a status", () => {
		const battle = bossBattle(mon('Snorlax', ['splash'], { ability: 'Thick Fat' }), mon('Mewtwo', ['psystrike']), undefined,
			{ ...NO_BUFFS, burnTokens: 20 });
		battle.makeChoices('move splash', 'move psystrike');
		assert.equal(battle.p1.active[0].status, 'brn');
		// not with a status move
		const other = bossBattle(mon('Snorlax', ['splash'], { ability: 'Thick Fat' }), mon('Mewtwo', ['calmmind']), undefined,
			{ ...NO_BUFFS, burnTokens: 20 });
		other.makeChoices('move splash', 'move calmmind');
		assert.equal(other.p1.active[0].status, '');
	});

	it('gives weaker bosses more bars, by base stat total', () => {
		const bars = name => bossBattleBarsFor(prDex.species.get(name));
		assert.equal(bars('Mewtwo'), 2); // BST 680
		assert.equal(bars('Garchomp'), 5); // 600
		assert.equal(bars('Volcarona'), 6); // 550
		assert.equal(bars('Shuckle'), 8); // 505
		assert.equal(bars('Magikarp'), 16); // 200: the most
		assert(bars('Lucario') > bars('Garchomp') && bars('Garchomp') > bars('Mewtwo'));
		// 2v1: 2 more (3 under BST 520), and 1 for BST 670 or more
		assert.equal(bossBattleBarsFor(prDex.species.get('Garchomp'), true), 7);
		assert.equal(bossBattleBarsFor(prDex.species.get('Shuckle'), true), 11);
		assert.equal(bossBattleBarsFor(prDex.species.get('Mewtwo'), true), 1);
		const battle = bossBattle(mon('Chansey', ['splash']), mon('Garchomp', ['splash']), undefined, null);
		assert.equal(battle.p2.active[0].m.bossSegments, 5);
	});

	it('announces its buffs', () => {
		const battle = bossBattle(mon('Chansey', ['splash']), mon('Mewtwo', ['splash']), undefined, null);
		assert.equal(battle.p2.active[0].m.bossSegments, bossBattleBarsFor(prDex.species.get('Mewtwo')) + BOSS_BUFFS.singles.extraBars);
		const tokens = battle.log.find(line => line.startsWith('|message|It has '));
		for (const name of ['Damage Token', 'Protection Token', 'Recovery Token', 'Full Heal Token', 'Endure Token',
			'Poison Token', 'Burn Token', 'Paralysis Token']) {
			assert(tokens.includes(name), `${name}: ${tokens}`);
		}
	});
});

describe('PokeRogue Boss Battle 2v1', () => {
	const A = [mon('Garchomp', ['earthquake'], { ability: 'Rough Skin' }), ...FILLER];
	const B = [mon('Gengar', ['shadowball'], { ability: 'Cursed Body' }), ...FILLER];
	/** p1 and p2 challenge each other; the server fills the empty seat and p1 or p2's ally joins. */
	function battle2v1(p1, p2, ally) {
		const battle = new Sim.Battle({ formatid: 'gen9pokeroguebossbattle2v1', seed: 'gen5,0000000000000007' });
		const empty = bossBattleEmptySeats([Sim.Teams.pack(p1), Sim.Teams.pack(p2)]);
		const teams = { p1, p2 };
		for (const slot of ['p1', 'p2', 'p3', 'p4']) {
			if (empty.includes(slot)) {
				battle.setPlayer(slot, { name: BOSS_EMPTY_SEAT_NAME, team: BOSS_EMPTY_SEAT_TEAM });
			} else {
				battle.setPlayer(slot, { name: slot.toUpperCase(), team: teams[slot] || ally });
			}
		}
		for (const side of battle.sides) {
			if (side.activeRequest && !side.activeRequest.wait) battle.choose(side.id, 'team 123');
		}
		return battle;
	}

	it("leaves the boss's ally's seat empty, whichever side the boss is on", () => {
		assert.deepEqual(bossBattleEmptySeats([Sim.Teams.pack(A), Sim.Teams.pack([mon('Mewtwo', ['psystrike']), ...BOSS_EXTRA])]), ['p4']);
		assert.deepEqual(bossBattleEmptySeats([Sim.Teams.pack([mon('Mewtwo', ['psystrike']), ...BOSS_EXTRA]), Sim.Teams.pack(A)]), ['p3']);
		for (const bossFirst of [false, true]) {
			const boss = [mon('Mewtwo', ['psystrike']), ...BOSS_EXTRA];
			const battle = bossFirst ? battle2v1(boss, A, B) : battle2v1(A, boss, B);
			const bossSide = bossFirst ? battle.p1 : battle.p2;
			const empty = bossFirst ? battle.p3 : battle.p4;
			assert.equal(bossSide.active[0].species.name, 'Mewtwo');
			assert.equal(empty.pokemonLeft, 0);
			assert(empty.active[0].fainted);
			assert.false(battle.log.some(line => line.startsWith(`|switch|${empty.id}`) || line.startsWith(`|poke|${empty.id}`)));
			assert(battle.log.includes(`|teamsize|${empty.id}|0`));
		}
	});

	it('gives the 2v1 boss its bars and more tokens', () => {
		const battle = battle2v1(A, [mon('Mewtwo', ['psystrike']), ...BOSS_EXTRA], B);
		const boss = battle.p2.active[0];
		const buffs = BOSS_BUFFS.multi;
		assert(buffs.damageTokens > BOSS_BUFFS.singles.damageTokens);
		assert.equal(boss.m.bossSegments, bossBattleBarsFor(prDex.species.get('Mewtwo'), true) + buffs.extraBars);
		assert.equal(boss.m.bossDamageTokens, buffs.damageTokens);
		assert.equal(boss.m.bossProtectionTokens, buffs.protectionTokens);
		assert.equal(boss.m.bossRecoveryTokens, buffs.recoveryTokens);
		assert.equal(boss.m.bossFullHealTokens, buffs.fullHealTokens);
		assert.equal(boss.m.bossEndureTokens, buffs.endureTokens);
	});

	it('lets the boss win alone, also when a challenger forfeits', () => {
		const battle = battle2v1(A, [mon('Mewtwo', ['psystrike']), ...BOSS_EXTRA], B);
		battle.lose('p3');
		assert(battle.ended);
		assert.equal(battle.winner, 'P2');
		assert(battle.log.includes('|win|P2'));
	});

	it('lets the challengers win together', () => {
		const battle = battle2v1(A, [mon('Mewtwo', ['psystrike'], { level: 1 }), ...BOSS_EXTRA], B);
		for (let i = 0; i < 20 && !battle.ended; i++) {
			for (const side of battle.sides) {
				if (side.activeRequest && !side.activeRequest.wait) battle.choose(side.id, 'default');
			}
		}
		assert.equal(battle.winner, 'P1');
		assert(battle.log.includes('|win|P1 & P3'));
	});

	it('ends in a tie without exactly one boss', () => {
		const battle = battle2v1(A, B, A);
		assert(battle.ended);
		assert.equal(battle.winner, '');
	});
});
