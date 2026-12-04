'use strict';

// PokéRogue's own gameplay changes in the pokerogue mod (data/mods/pokerogue).

const assert = require('./../../assert');
const common = require('./../../common');

const Sim = require('./../../../dist/sim');
const {Dex, TeamValidator} = Sim;
// Battles in the real [Gen 9] PokeRogue AG format (no Team Preview), with
// passives switched off so they don't get in the way; doubles on request.
const pr = {
	createBattle(options, teams) {
		if (Array.isArray(options)) [teams, options] = [options, {}];
		let format = Dex.formats.get('gen9pokerogueag@@@!Team Preview', true);
		if (options.gameType === 'doubles') {
			format = Object.create(format);
			format.gameType = 'doubles';
		}
		const battleOptions = {debug: true, format, seed: options.seed || 'gen5,99176924e1c86af0', strictChoices: true};
		teams.forEach((team, i) => {
			battleOptions[`p${i + 1}`] = {team: team.map(set => ({passive: false, ...set}))};
		});
		return new Sim.Battle(battleOptions);
	},
};
let battle;

describe('PokéRogue mod mechanics', () => {
	afterEach(() => battle?.destroy());

	it('Aura Wheel works for any Pokémon (Klinklang), as Electric', () => {
		battle = pr.createBattle([[
			{species: 'Klinklang', ability: 'clearbody', moves: ['aurawheel']},
		], [
			{species: 'Gyarados', ability: 'moxie', moves: ['splash']},
		]]);
		battle.makeChoices('move aurawheel', 'move splash');
		assert.false.fullHP(battle.p2.active[0]);
		assert.statStage(battle.p1.active[0], 'spe', 1);
	});

	it('Aura Wheel stays Morpeko-only in base Gen 9', () => {
		battle = common.createBattle([[
			{species: 'Klinklang', ability: 'clearbody', moves: ['aurawheel']},
		], [
			{species: 'Gyarados', ability: 'moxie', moves: ['splash']},
		]]);
		battle.makeChoices('move aurawheel', 'move splash');
		assert.fullHP(battle.p2.active[0]);
	});

	it('Hyperspace Fury works for any Pokémon (Smeargle, Hoopa)', () => {
		for (const species of ['Smeargle', 'Hoopa']) {
			battle = pr.createBattle([[
				{species, ability: 'owntempo', moves: ['hyperspacefury']},
			], [
				{species: 'Snorlax', ability: 'thickfat', moves: ['splash']},
			]]);
			battle.makeChoices('move hyperspacefury', 'move splash');
			assert.false.fullHP(battle.p2.active[0], `${species}'s Hyperspace Fury should hit`);
			assert.statStage(battle.p1.active[0], 'def', -1);
			battle.destroy();
		}
		battle = null;
	});

	it('No Retreat works once per switch-in, even when already trapped', () => {
		battle = pr.createBattle([[
			{species: 'Falinks', ability: 'battlearmor', moves: ['noretreat', 'splash']},
			{species: 'Pikachu', ability: 'static', moves: ['splash']},
		], [
			{species: 'Umbreon', ability: 'synchronize', moves: ['meanlook', 'splash'], evs: {spe: 252}},
		]]);
		const falinks = battle.p1.active[0];
		battle.makeChoices('move splash', 'move meanlook');
		battle.makeChoices('move noretreat', 'move splash');
		assert.statStage(falinks, 'atk', 1);
		battle.makeChoices('move noretreat', 'move splash');
		assert.statStage(falinks, 'atk', 1, 'second No Retreat should fail');
	});

	it('(base Gen 9: a trapped user can use No Retreat again)', () => {
		battle = common.createBattle([[
			{species: 'Falinks', ability: 'battlearmor', moves: ['noretreat', 'splash']},
		], [
			{species: 'Umbreon', ability: 'synchronize', moves: ['meanlook', 'splash'], evs: {spe: 252}},
		]]);
		battle.makeChoices('move splash', 'move meanlook');
		battle.makeChoices('move noretreat', 'move splash');
		battle.makeChoices('move noretreat', 'move splash');
		assert.statStage(battle.p1.active[0], 'atk', 2);
	});

	it('No Retreat works again after switching out and back in', () => {
		battle = pr.createBattle([[
			{species: 'Falinks', ability: 'battlearmor', moves: ['noretreat', 'uturn']},
			{species: 'Pikachu', ability: 'static', moves: ['splash']},
		], [
			{species: 'Umbreon', ability: 'synchronize', moves: ['splash']},
		]]);
		battle.makeChoices('move noretreat', 'move splash');
		assert.statStage(battle.p1.active[0], 'atk', 1);
		// U-turn gets it out despite No Retreat's trapping
		battle.makeChoices('move uturn', 'move splash');
		battle.makeChoices('switch 2', '');
		battle.makeChoices('switch 2', 'move splash');
		assert.equal(battle.p1.active[0].species.name, 'Falinks');
		battle.makeChoices('move noretreat', 'move splash');
		assert.statStage(battle.p1.active[0], 'atk', 1);
	});

	it('Sheer Force boosts Thousand Waves and drops its trapping', () => {
		battle = pr.createBattle([[
			{species: 'Nidoking', ability: 'sheerforce', moves: ['thousandwaves']},
		], [
			{species: 'Snorlax', ability: 'thickfat', moves: ['splash']},
		]]);
		battle.makeChoices('move thousandwaves', 'move splash');
		assert(!battle.p2.active[0].volatiles['trapped'], 'Sheer Force should drop the trapping');
		const move = battle.dex.getActiveMove('thousandwaves');
		battle.runEvent('ModifyMove', battle.p1.active[0], battle.p2.active[0], move, move);
		assert(move.hasSheerForce, 'Thousand Waves should get the Sheer Force boost');
	});

	it('Thousand Waves still traps without Sheer Force', () => {
		battle = pr.createBattle([[
			{species: 'Nidoking', ability: 'poisonpoint', moves: ['thousandwaves']},
		], [
			{species: 'Snorlax', ability: 'thickfat', moves: ['splash']},
		]]);
		battle.makeChoices('move thousandwaves', 'move splash');
		assert(battle.p2.active[0].volatiles['trapped']);
	});

	it('Telekinesis fails on Wugtrio', () => {
		battle = pr.createBattle([[
			{species: 'Alakazam', ability: 'synchronize', moves: ['telekinesis']},
		], [
			{species: 'Wugtrio', ability: 'gooey', moves: ['splash']},
		]]);
		battle.makeChoices('move telekinesis', 'move splash');
		assert(!battle.p2.active[0].volatiles['telekinesis']);
	});

	it('OHKO accuracy uses PokéRogue\'s formula', () => {
		battle = pr.createBattle([[
			{species: 'Lapras', ability: 'waterabsorb', moves: ['sheercold', 'horndrill'], level: 50},
			{species: 'Rhydon', ability: 'rockhead', moves: ['horndrill'], level: 50},
		], [
			{species: 'Snorlax', ability: 'thickfat', moves: ['splash'], level: 40},
		]]);
		const [user, target] = [battle.p1.active[0], battle.p2.active[0]];
		const acc = (id, base) => battle.runEvent('Accuracy', target, user, battle.dex.getActiveMove(id), base);
		// main series: 30 + (50 - 40) = 40; PokéRogue: 30 + 100 x (1 - 40/50) = 50
		assert.equal(acc('horndrill', 40), 50);
		// Sheer Cold from an Ice type: the same
		assert.equal(acc('sheercold', 40), 50);
		battle.makeChoices('switch 2', 'move splash');
		// (Sheer Cold from a non-Ice user: 20 + 20 = 40)
		assert.equal(battle.runEvent('Accuracy', target, battle.p1.active[0], battle.dex.getActiveMove('sheercold'), 30), 40);
	});

	it('Belch can\'t be chosen before eating a Berry; Stuff Cheeks needs one held', () => {
		battle = pr.createBattle([[
			{species: 'Swalot', ability: 'gluttony', moves: ['belch', 'stuffcheeks', 'splash']},
		], [
			{species: 'Snorlax', ability: 'thickfat', moves: ['splash']},
		]]);
		const request = battle.p1.active[0].getMoveRequestData();
		const disabled = Object.fromEntries(request.moves.map(m => [m.id, !!m.disabled]));
		assert(disabled.belch, 'Belch should be disabled');
		assert(disabled.stuffcheeks, 'Stuff Cheeks should be disabled');
	});

	it('Fake Out can still be chosen after the first turn, and fails', () => {
		battle = pr.createBattle([[
			{species: 'Ambipom', ability: 'technician', moves: ['fakeout', 'splash']},
		], [
			{species: 'Snorlax', ability: 'thickfat', moves: ['splash']},
		]]);
		battle.makeChoices('move fakeout', 'move splash');
		const hp = battle.p2.active[0].hp;
		const request = battle.p1.active[0].getMoveRequestData();
		assert(!request.moves.find(m => m.id === 'fakeout').disabled, 'Fake Out should be selectable');
		battle.makeChoices('move fakeout', 'move splash');
		assert.equal(battle.p2.active[0].hp, hp, 'Fake Out should fail after the first turn');
	});

	it('Poison Puppeteer works for a Pokémon other than Pecharunt', () => {
		battle = pr.createBattle([[
			{species: 'Toxapex', ability: 'poisonpuppeteer', moves: ['toxic']},
		], [
			{species: 'Snorlax', ability: 'thickfat', moves: ['splash']},
		]]);
		battle.makeChoices('move toxic', 'move splash');
		assert.equal(battle.p2.active[0].status, 'tox');
		assert(battle.p2.active[0].volatiles['confusion'], 'the target should be confused');
	});

	it('Supersweet Syrup works on every switch-in', () => {
		battle = pr.createBattle([[
			{species: 'Hydrapple', ability: 'supersweetsyrup', moves: ['splash']},
			{species: 'Pikachu', ability: 'static', moves: ['splash']},
		], [
			{species: 'Snorlax', ability: 'thickfat', moves: ['splash']},
		]]);
		assert.statStage(battle.p2.active[0], 'evasion', -1);
		battle.makeChoices('switch 2', 'move splash');
		battle.makeChoices('switch 2', 'move splash');
		assert.statStage(battle.p2.active[0], 'evasion', -2);
	});

	it('Forecast and Flower Gift can\'t be Skill Swapped', () => {
		for (const [species, ability] of [['Castform', 'forecast'], ['Victreebel', 'flowergift']]) {
			battle = pr.createBattle([[
				{species, ability, moves: ['splash']},
			], [
				{species: 'Alakazam', ability: 'synchronize', moves: ['skillswap']},
			]]);
			battle.makeChoices('move splash', 'move skillswap');
			assert.equal(battle.p1.active[0].ability, ability);
			assert.equal(battle.p2.active[0].ability, 'synchronize');
			battle.destroy();
		}
		battle = null;
	});

	it('Imposter copies a random eligible foe in doubles', () => {
		const copied = new Set();
		for (let i = 0; i < 16; i++) {
			battle = pr.createBattle({gameType: 'doubles', seed: `gen5,${(i + 1).toString(16).padStart(16, '0')}`}, [[
				{species: 'Ditto', ability: 'imposter', moves: ['transform']},
				{species: 'Pikachu', ability: 'static', moves: ['splash']},
			], [
				{species: 'Snorlax', ability: 'thickfat', moves: ['splash']},
				{species: 'Gyarados', ability: 'moxie', moves: ['splash']},
			]]);
			const ditto = battle.p1.active[0];
			assert(ditto.transformed, 'Ditto should transform');
			copied.add(ditto.species.name);
			battle.destroy();
		}
		battle = null;
		assert(copied.has('Snorlax') && copied.has('Gyarados'), `copied only ${[...copied]}`);
	});

	it('Imposter skips a foe it can\'t copy (behind a Substitute)', () => {
		battle = pr.createBattle({gameType: 'doubles'}, [[
			{species: 'Pikachu', ability: 'static', moves: ['splash']},
			{species: 'Pikachu', ability: 'static', moves: ['splash']},
			{species: 'Ditto', ability: 'imposter', moves: ['transform']},
		], [
			{species: 'Snorlax', ability: 'thickfat', moves: ['substitute', 'splash']},
			{species: 'Gyarados', ability: 'moxie', moves: ['splash']},
		]]);
		battle.makeChoices('move splash, move splash', 'move substitute, move splash');
		battle.makeChoices('switch 3, move splash', 'move splash, move splash');
		const ditto = battle.p1.active[0];
		assert.equal(ditto.species.name, 'Gyarados');
	});

	it('Serene Grace doesn\'t double King\'s Rock / Razor Fang', () => {
		for (const mod of [pr, common]) {
			battle = mod.createBattle([[
				{species: 'Togekiss', ability: 'serenegrace', item: 'kingsrock', moves: ['airslash', 'dazzlinggleam']},
			], [
				{species: 'Snorlax', ability: 'thickfat', moves: ['splash']},
			]]);
			const move = battle.dex.getActiveMove('dazzlinggleam');
			battle.runEvent('ModifyMove', battle.p1.active[0], battle.p2.active[0], move, move);
			const flinch = move.secondaries.find(s => s.volatileStatus === 'flinch');
			// (base Gen 9: Serene Grace doubles it to 20)
			assert.equal(flinch.chance, mod === pr ? 10 : 20);
			battle.destroy();
		}
		battle = null;
	});

	it('A Stellar-Terastallized Pokémon can Transform', () => {
		battle = pr.createBattle([[
			{species: 'Mew', ability: 'synchronize', moves: ['transform'], teraType: 'Stellar'},
		], [
			{species: 'Snorlax', ability: 'thickfat', moves: ['splash']},
		]]);
		battle.makeChoices('move transform terastallize', 'move splash');
		const mew = battle.p1.active[0];
		assert.equal(mew.terastallized, 'Stellar');
		assert(mew.transformed, 'Mew should transform');
		assert.equal(mew.species.name, 'Snorlax');
	});
});

describe('PokéRogue mod mechanics: biomes, berries and the rest', () => {
	afterEach(() => {
		battle?.destroy();
		battle = null;
	});

	it('each battle takes place in a random biome, which decides Nature Power', () => {
		battle = pr.createBattle([[
			{species: 'Shuckle', ability: 'sturdy', moves: ['naturepower']},
		], [
			{species: 'Blissey', ability: 'naturalcure', moves: ['splash']},
		]]);
		const biome = battle.formatData.pokeRogueBiome;
		assert(biome, 'the battle should have a biome');
		assert(battle.log.some(line => line.startsWith(`|rule|Biome: ${biome.name} - `)));
		battle.makeChoices('move naturepower', 'move splash');
		const moveName = Dex.moves.get(biome.naturePower).name;
		assert(battle.log.some(line => line.startsWith(`|move|p1a: Shuckle|${moveName}|`)),
			`Nature Power should become ${moveName}`);
	});

	it('Thief steals the target\'s item only some of the time (30%)', () => {
		let stolen = 0;
		for (let i = 1; i <= 20; i++) {
			const b = pr.createBattle({seed: `gen5,${(i * 13).toString(16).padStart(16, '0')}`}, [[
				{species: 'Sneasel', ability: 'innerfocus', moves: ['thief'], level: 5},
			], [
				{species: 'Blissey', ability: 'naturalcure', item: 'leftovers', moves: ['splash']},
			]]);
			b.makeChoices('move thief', 'move splash');
			if (b.p1.active[0].item === 'leftovers') stolen++;
			b.destroy();
		}
		assert(stolen > 0 && stolen < 20, `stole ${stolen} times out of 20`);
	});

	it('Acrobatics: 110 power with no item it could lose, 99 with one', () => {
		battle = pr.createBattle([[
			{species: 'Hawlucha', ability: 'limber', moves: ['acrobatics']},
			{species: 'Talonflame', ability: 'galewings', item: 'leftovers', moves: ['acrobatics']},
			{species: 'Charizard', ability: 'blaze', item: 'charizarditex', moves: ['acrobatics']},
		], [
			{species: 'Blissey', ability: 'naturalcure', moves: ['splash']},
		]]);
		const move = battle.dex.getActiveMove('acrobatics');
		const target = battle.p2.active[0];
		const power = pokemon => move.basePowerCallback.call(battle, pokemon, target, move);
		assert.equal(power(battle.p1.pokemon[0]), 110);
		assert.equal(power(battle.p1.pokemon[1]), 99);
		assert.equal(power(battle.p1.pokemon[2]), 110, "Charizard's own Mega Stone can't be taken");
	});

	it('berries are eaten at the end of the turn, not when HP drops', () => {
		battle = pr.createBattle([[
			{species: 'Jolteon', ability: 'voltabsorb', moves: ['superfang']},
		], [
			{species: 'Snorlax', ability: 'thickfat', item: 'sitrusberry', moves: ['splash']},
		]]);
		const snorlax = battle.p2.active[0];
		snorlax.sethp(snorlax.maxhp - (snorlax.maxhp % 2));
		battle.makeChoices('move superfang', 'move splash');
		const log = battle.log;
		const splash = log.findIndex(line => line.startsWith('|move|p2a: Snorlax|Splash'));
		const eaten = log.findIndex(line => line.startsWith('|-enditem|p2a: Snorlax|Sitrus Berry|[eat]'));
		assert(splash > 0, 'Snorlax should use Splash');
		assert(eaten > splash, 'the Sitrus Berry should be eaten after Snorlax moves, at the end of the turn');
		assert.equal(snorlax.item, '');
	});

	it('Shedinja\'s Tera Type is always Bug', () => {
		const shedinja = {species: 'Shedinja', ability: 'wonderguard', moves: ['shadowsneak'], evs: {hp: 4}};
		assert(TeamValidator.get('gen9pokerogueag').validateTeam([{...shedinja, teraType: 'Fire'}]),
			'a Fire Tera Type should be rejected');
		battle = pr.createBattle([[shedinja], [{species: 'Blissey', ability: 'naturalcure', moves: ['splash']}]]);
		assert.equal(battle.p1.active[0].teraType, 'Bug');
	});
});
