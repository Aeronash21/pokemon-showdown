'use strict';

// ND Shared Power / Chaos: each player is told which abilities their active Pokémon
// are stacking (|-start|POKEMON|Shared Power|...), for the battle tooltips.
// (ndspAnnounce in config/custom-formats.ts)

const assert = require('./../../assert');
const { Battle, extractChannelMessages } = require('./../../../dist/sim/battle');

function mon(species, ability, moves = ['splash']) {
	return { species, name: species, ability, item: '', moves, level: 100, evs: { hp: 4 }, ivs: {}, nature: 'Hardy' };
}
function startBattle(formatid, teams) {
	const battle = new Battle({ formatid, seed: 'gen5,0000000000000007' });
	teams.forEach((team, i) => battle.setPlayer(`p${i + 1}`, { name: `Player ${i + 1}`, team }));
	if (battle.requestState === 'teampreview') {
		battle.makeChoices(...teams.map(team => 'team ' + team.map((_, i) => i + 1).join('')));
	}
	return battle;
}
function channels(battle) {
	return extractChannelMessages(battle.log.join('\n'), [0, 1, 2, 3, 4]);
}
function stacked(lines) {
	return lines.filter(line => line.includes('|Shared Power|'));
}

let battle;

describe('Shared Power formats: stacked abilities for the tooltips', () => {
	afterEach(() => {
		battle?.destroy();
		battle = null;
	});

	it('tells only the Pokémon\'s own player, after its switch-in', () => {
		battle = startBattle('gen9ndsharedpowerag', [
			[mon('Garchomp', 'Rough Skin'), mon('Gholdengo', 'Good as Gold'), mon('Gyarados', 'Intimidate')],
			[mon('Excadrill', 'Sand Rush'), mon('Pelipper', 'Drizzle')],
		]);
		battle.makeChoices('switch 2', 'switch 2');
		battle.makeChoices('switch 3', 'move 1');

		const log = channels(battle);
		assert.deepEqual(stacked(log[0]), [], 'spectators');
		assert.deepEqual(stacked(log[1]), [
			'|-start|p1a: Gholdengo|Shared Power|Rough Skin|[silent]',
			'|-start|p1a: Gyarados|Shared Power|Rough Skin, Good as Gold|[silent]',
		]);
		assert.deepEqual(stacked(log[2]), ['|-start|p2a: Pelipper|Shared Power|Sand Rush|[silent]']);
		const lines = log[1];
		assert(lines.indexOf('|-start|p1a: Gyarados|Shared Power|Rough Skin, Good as Gold|[silent]') >
			lines.findIndex(line => line.startsWith('|switch|p1a: Gyarados')), 'after the switch line');
	});

	it('tells it again when it comes back in, without its own ability', () => {
		battle = startBattle('gen9ndsharedpowerag', [
			[mon('Garchomp', 'Rough Skin'), mon('Gholdengo', 'Good as Gold')],
			[mon('Excadrill', 'Sand Rush')],
		]);
		battle.makeChoices('switch 2', 'move 1');
		battle.makeChoices('switch 2', 'move 1');
		battle.makeChoices('switch 2', 'move 1');

		assert.deepEqual(stacked(channels(battle)[1]), [
			'|-start|p1a: Gholdengo|Shared Power|Rough Skin|[silent]',
			'|-start|p1a: Garchomp|Shared Power|Good as Gold|[silent]',
			'|-start|p1a: Gholdengo|Shared Power|Rough Skin|[silent]',
		]);
	});

	it('Chaos: leaves out its own passive', () => {
		battle = startBattle('gen9chaos', [
			[mon('Dragonite', 'Multiscale', ['dragondance']), mon('Gyarados', 'Intimidate', ['dragondance'])],
			[mon('Clefable', 'Magic Guard', ['calmmind'])],
		]);
		battle.makeChoices('switch 2', 'move 1');

		const gyarados = battle.p1.active[0];
		// (the test needs Gyarados's PokéRogue passive to be in the pool)
		assert.equal(gyarados.m.passive, 'multiscale');
		// (Dragonite's own Multiscale is in the pool too, and its passive is shared)
		const dragonite = battle.p1.pokemon.find(pokemon => pokemon.name === 'Dragonite');
		const line = stacked(channels(battle)[1]).pop();
		const dragonitePassive = battle.dex.abilities.get(dragonite.m.passive).name;
		assert.equal(line, `|-start|p1a: Gyarados|Shared Power|${dragonitePassive}|[silent]`);
	});

	it('2v2: tells both players on the team', () => {
		battle = startBattle('gen9ndsharedpower2v2', [
			[mon('Gyarados', 'Intimidate'), mon('Gholdengo', 'Good as Gold')],
			[mon('Pelipper', 'Drizzle'), mon('Clefable', 'Magic Guard')],
			[mon('Garchomp', 'Rough Skin'), mon('Dragonite', 'Multiscale')],
			[mon('Excadrill', 'Sand Rush'), mon('Corviknight', 'Pressure')],
		]);
		battle.makeChoices('switch 2', 'move 1', 'move 1', 'move 1');

		const log = channels(battle);
		const expected = [
			'|-start|p3b: Garchomp|Shared Power|Intimidate|[silent]',
			'|-start|p1a: Gyarados|Shared Power|Rough Skin|[silent]',
			'|-start|p1a: Gholdengo|Shared Power|Intimidate, Rough Skin|[silent]',
			'|-start|p3b: Garchomp|Shared Power|Intimidate, Good as Gold|[silent]',
		];
		assert.deepEqual(stacked(log[1]), expected);
		assert.deepEqual(stacked(log[3]), expected);
		assert(!stacked(log[2]).some(line => line.includes('p1a') || line.includes('p3b')));
		assert.deepEqual(stacked(log[0]), []);
	});
});
