'use strict';

// Megas (and other forms from an item) last after fainting in the PokéRogue, Chaos, Champions and
// National Dex Champions formats, so Revival Blessing brings the Pokémon back in that form
// (data/mods/pokerogue/champions-changes.ts; data/mods/champions/scripts.ts)

const assert = require('./../../assert');
const { Battle, Dex } = require('./../../../dist/sim');

function set(species, ability, moves, extra = {}) {
	return { species, name: species, ability, item: '', moves, nature: 'Hardy', evs: { hp: 4 }, ...extra };
}

/** Singles: the first Pokémon (Mega Evolves and) faints, is revived, and comes back out. */
function reviveBattle(formatid, mon, event = ' mega') {
	const battle = new Battle({ formatid, seed: [1, 2, 3, 4] });
	battle.setPlayer('p1', { team: [
		mon, set('Rabsca', 'Synchronize', ['revivalblessing']), set('Lapras', 'Shell Armor', ['splash']),
	] });
	battle.setPlayer('p2', { team: [set('Blissey', 'Healer', ['splash']), set('Lapras', 'Shell Armor', ['splash'])] });
	if (battle.requestState === 'teampreview') battle.makeChoices();
	const pokemon = battle.p1.active[0];
	battle.makeChoices(`move memento${event}`, 'auto');
	assert(pokemon.fainted, `${formatid}: it fainted`);
	const fainted = { species: pokemon.species.name, ability: pokemon.ability, stats: { ...pokemon.storedStats } };
	battle.makeChoices('switch 2');
	battle.makeChoices('move revivalblessing', 'auto');
	battle.makeChoices('switch 2');
	assert.equal(pokemon.hp, Math.floor(pokemon.maxhp / 2), 'revived with half its HP');
	battle.makeChoices('switch 2', 'auto');
	assert(battle.p1.active[0] === pokemon, `${formatid}: it's back on the field`);
	return { battle, pokemon, fainted };
}

const MODS = [
	'pokerogue', 'chaos', 'championspokerogue', 'champions', 'championsregmb',
	'ndsharedpower', 'ndmixandmega', 'ndmixandmegabuilder',
];
// (not the randomizers, whose moves and abilities this can't count on, or Boss Battle, whose boss has its own team size)
const FORMATS = Dex.formats.all().filter(format => (
	MODS.includes(format.mod) && format.gameType === 'singles' && !/randomizer|bossbattle/.test(format.id)
));

describe('Revival Blessing on a Mega Evolved Pokémon', () => {
	let battle;
	afterEach(() => {
		battle?.destroy();
		battle = null;
	});

	for (const mod of MODS) {
		it(`it's still Mega Evolved (${mod} formats)`, () => {
			const formats = FORMATS.filter(format => format.mod === mod);
			assert(formats.length, `no ${mod} formats`);
			for (const format of formats) {
				const revived = reviveBattle(format.id, set('Medicham', 'Pure Power', ['memento'], { item: 'Medichamite' }));
				const { pokemon, fainted } = revived;
				battle = revived.battle;
				const base = battle.spreadModify(battle.dex.species.get('Medicham').baseStats, pokemon.set);
				assert(battle.log.some(line => line.startsWith('|-mega|')), `${format.name}: Mega Evolved`);
				assert.equal(pokemon.species.name, fainted.species, `${format.name}: form`);
				assert.deepEqual({ ...pokemon.storedStats }, fainted.stats, `${format.name}: stats`);
				assert(pokemon.storedStats.def > base.def, `${format.name}: the Mega's stats`);
				battle.destroy();
				battle = null;
			}
		});
	}

	it('with a Mega Stone from another Pokémon (ND Mix and Mega)', () => {
		const revived = reviveBattle('gen9ndmixandmegaag', set('Garchomp', 'Rough Skin', ['memento'], { item: 'Medichamite' }));
		battle = revived.battle;
		assert.equal(revived.pokemon.ability, 'purepower');
		assert.deepEqual({ ...revived.pokemon.storedStats }, revived.fainted.stats);
	});

	it("Ogerpon's Terastal form still ends when it faints (Chaos)", () => {
		const ogerpon = set('Ogerpon-Wellspring', 'Water Absorb', ['memento'], { item: 'Wellspring Mask', teraType: 'Water' });
		const revived = reviveBattle('gen9chaos', ogerpon, ' terastallize');
		battle = revived.battle;
		assert(battle.log.some(line => line.startsWith('|-terastallize|')));
		assert.species(revived.pokemon, 'Ogerpon-Wellspring');
	});

	it('goes back to its base form in the standard formats', () => {
		const revived = reviveBattle('gen9nationaldexag', set('Medicham', 'Pure Power', ['memento'], { item: 'Medichamite' }));
		battle = revived.battle;
		assert.species(revived.pokemon, 'Medicham');
	});
});
