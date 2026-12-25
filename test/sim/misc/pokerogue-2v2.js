'use strict';

// [Gen 9] PokeRogue 2v2 (Bring 6 Pick 3) and PokeRogue Doubles OU (config/pokerogue-formats.ts)

const assert = require('./../../assert');
const Sim = require('./../../../dist/sim');
const { TeamValidator } = Sim;

const FORMAT = 'gen9pokerogue2v2bring6pick3';

function set(species, ability, moves = ['protect'], extra = {}) {
	return { species, ability, item: '', moves, nature: 'Hardy', evs: { hp: 4 }, ...extra };
}
// a legal team of 3 around one set
function problemsFor(mon) {
	const team = [mon, set('Corviknight', 'Pressure'), set('Tyranitar', 'Sand Stream')];
	return TeamValidator.get(FORMAT).validateTeam(team);
}
function assertLegal(mon) {
	const problems = problemsFor(mon);
	assert.equal(problems, null, `${mon.species}: ${JSON.stringify(problems)}`);
}
function assertBanned(mon, text = 'banned') {
	const problems = problemsFor(mon);
	assert(problems?.some(p => p.includes(text)), `${mon.species} should be refused: ${JSON.stringify(problems)}`);
}

describe('[Gen 9] PokeRogue 2v2 (Bring 6 Pick 3)', () => {
	it('is a four-player Multi Battle, bring 6 pick 3', () => {
		const format = Sim.Dex.formats.get(FORMAT, true);
		const ruleTable = Sim.Dex.formats.getRuleTable(format);
		assert.equal(format.gameType, 'multi');
		assert.equal(ruleTable.maxTeamSize, 6);
		assert.equal(ruleTable.pickedTeamSize, 3);
		assertLegal(set('Garchomp', 'Rough Skin', ['protect'], { passive: false }));
	});

	it('bans Restricted Legendaries, Mythicals and the listed Pokémon', () => {
		for (const species of [
			'Mewtwo', 'Cosmog', 'Calyrex', 'Terapagos', 'Mew', 'Melmetal', 'Chien-Pao', 'Chi-Yu', 'Ogerpon',
			'Ogerpon-Wellspring', 'Flutter Mane', 'Enamorus', 'Lilligant-Hisui', 'Revavroom-Segin', 'Revavroom-Caph',
			'Palafin', 'Palafin-Hero',
		]) {
			assertBanned(set(species, Sim.Dex.mod('pokerogue').species.get(species).abilities[0]));
		}
		assertLegal(set('Enamorus-Therian', 'Overcoat'));
		assertLegal(set('Lilligant', 'Chlorophyll'));
		assertLegal(set('Revavroom', 'Overcoat'));
	});

	it('bans the listed Megas and Gigantamax forms (by their items)', () => {
		for (const [species, item] of [
			['Latias', 'Latiasite'], ['Latios', 'Latiosite'], ['Heatran', 'Heatranite'], ['Raichu', 'Raichunite Y'],
			['Pinsir', 'Pinsirite'], ['Staraptor', 'Staraptite'], ['Gengar', 'Max Mushrooms'], ['Lapras', 'Max Mushrooms'],
			['Garbodor', 'Max Mushrooms'], ['Cinderace', 'Max Mushrooms'], ['Inteleon', 'Max Mushrooms'],
			['Hatterene', 'Max Mushrooms'], ['Alcremie', 'Max Mushrooms'], ['Urshifu', 'Max Mushrooms'],
			['Urshifu-Rapid-Strike', 'Max Mushrooms'],
		]) {
			const mon = set(species, Sim.Dex.mod('pokerogue').species.get(species).abilities[0], ['protect'], { item });
			if (species.startsWith('Urshifu')) {
				// (Urshifu isn't a Restricted Legendary or Mythical: only its Gigantamax forms are banned)
				assertLegal({ ...mon, item: '' });
			}
			assertBanned(mon);
		}
		assertLegal(set('Gengar', 'Cursed Body'));
		assertLegal(set('Gengar', 'Cursed Body', ['protect'], { item: 'Gengarite' }));
		assertLegal(set('Snorlax', 'Thick Fat', ['protect'], { item: 'Max Mushrooms' }));
	});

	it('bans the listed abilities (as passives too), items and moves', () => {
		assertBanned(set('Bibarel', 'Simple'));
		assertBanned(set('Glalie', 'Moody'));
		for (const item of ['Bright Powder', 'Lax Incense', "King's Rock", 'Razor Fang', 'Focus Band']) {
			assertBanned(set('Hypno', 'Insomnia', ['protect'], { item }));
		}
		for (const move of ['Assist', 'After You', 'Ally Switch', 'Double Team', 'Minimize', 'Fissure', 'Sheer Cold', 'Horn Drill', 'Guillotine']) {
			const problems = problemsFor(set('Smeargle', 'Own Tempo', [move], { passive: false }));
			assert(problems?.some(p => /banned|OHKO/.test(p)), `${move}: ${JSON.stringify(problems)}`);
		}
		assertBanned(set('Smeargle', 'Own Tempo', ['Dark Void'], { passive: false }));
		// (not on the list)
		assertLegal(set('Shuckle', 'Sturdy', ['acupressure']));
		const ruleTable = Sim.Dex.formats.getRuleTable(Sim.Dex.formats.get(FORMAT, true));
		assert(!ruleTable.has('gravitysleepclause') && !ruleTable.has('evasionabilitiesclause'));
		assertLegal(set('Froslass', 'Snow Cloak'));
		assertLegal(set('Hypno', 'Insomnia', ['protect'], { item: 'Focus Sash' }));
	});

	it('Sketch: only Smeargle; Bitter Blade: only Ceruledge', () => {
		assertLegal(set('Smeargle', 'Own Tempo', ['spore', 'followme'], { passive: false }));
		assertBanned(set('Grafaiai', 'Poison Touch', ['spore']));
		assertBanned(set('Grafaiai', 'Poison Touch', ['sketch']));
		assertBanned(set('Shroodle', 'Poison Touch', ['spore']));
		assertBanned(set('Ditto', 'Limber', ['spore']));
		assertLegal(set('Grafaiai', 'Poison Touch', ['protect']));
		assertLegal(set('Ceruledge', 'Flash Fire', ['bitterblade']));
		assertBanned(set('Kingambit', 'Defiant', ['bitterblade'], { passive: false }), 'only Ceruledge');
	});

	it('passive bans: allowed with the passive switched off', () => {
		for (const [species, ability, item] of [
			['Smeargle', 'Own Tempo'], ['Bisharp', 'Defiant'], ['Kingambit', 'Defiant'], ['Garchomp', 'Rough Skin'],
			['Sylveon', 'Pixilate'], ['Sneasler', 'Poison Touch'], ['Blacephalon', 'Beast Boost'],
			['Typhlosion', 'Blaze'], ['Typhlosion-Hisui', 'Blaze'], ['Floette-Eternal', 'Flower Veil'],
			['Floette-Eternal', 'Flower Veil', 'Floettite'], ['Orbeetle', 'Swarm'], ['Orbeetle', 'Swarm', 'Max Mushrooms'],
			['Charizard', 'Blaze', 'Charizardite Y'], ['Dragonite', 'Multiscale'], ['Dragonite', 'Multiscale', 'Dragoninite'],
			['Gardevoir', 'Trace', 'Gardevoirite'], ['Gallade', 'Steadfast', 'Galladite'], ['Heracross', 'Guts', 'Heracronite'],
			['Froslass', 'Snow Cloak', 'Froslassite'], ['Sceptile', 'Overgrow', 'Sceptilite'], ['Salamence', 'Intimidate', 'Salamencite'],
			['Metagross', 'Clear Body', 'Metagrossite'], ['Aerodactyl', 'Pressure', 'Aerodactylite'],
			['Brute Bonnet', 'Protosynthesis'], ['Thundurus', 'Defiant'], ['Thundurus-Therian', 'Volt Absorb'],
			['Tornadus', 'Defiant'], ['Tornadus-Therian', 'Regenerator'], ['Zapdos', 'Static'], ['Moltres', 'Flame Body'],
			['Terrakion', 'Justified'], ['Cresselia', 'Levitate'], ['Walking Wake', 'Protosynthesis'],
			['Gouging Fire', 'Protosynthesis'], ['Raging Bolt', 'Protosynthesis'], ['Iron Boulder', 'Quark Drive'],
			['Iron Crown', 'Quark Drive'],
		]) {
			const mon = set(species, ability, ['protect'], { item: item || '' });
			assertBanned(mon, 'Passive');
			assertLegal({ ...mon, passive: false });
		}
		// (their other forms, without the passive ban)
		assertLegal(set('Charizard', 'Blaze', ['protect'], { item: 'Charizardite X' }));
		assertLegal(set('Gardevoir', 'Trace'));
		assertLegal(set('Floette', 'Flower Veil'));
	});
});

describe('[Gen 9] PokeRogue Doubles OU', () => {
	const DOUBLES = 'gen9pokeroguedoublesou';
	const bans = id => {
		const ruleTable = Sim.Dex.formats.getRuleTable(Sim.Dex.formats.get(id, true));
		return {
			rules: [...ruleTable.keys()].filter(rule => !/^(maxteamsize|pickedteamsize)$/.test(rule)).sort(),
			complex: [...ruleTable.complexBans.map(ban => ban[0])].sort(),
		};
	};

	it('is doubles, 6 Pokémon a side, with the same bans as PokeRogue 2v2 (Bring 6 Pick 3)', () => {
		const format = Sim.Dex.formats.get(DOUBLES, true);
		const ruleTable = Sim.Dex.formats.getRuleTable(format);
		assert.equal(format.gameType, 'doubles');
		assert.equal(ruleTable.maxTeamSize, 6);
		assert.equal(ruleTable.pickedTeamSize, null);
		assert.deepEqual(bans(DOUBLES), bans(FORMAT));
		assert.deepEqual(format.banlistNotes, Sim.Dex.formats.get(FORMAT, true).banlistNotes);
	});

	it('validates like it', () => {
		const validator = TeamValidator.get(DOUBLES);
		const team = mon => [mon, set('Corviknight', 'Pressure'), set('Tyranitar', 'Sand Stream')];
		assert.equal(validator.validateTeam(team(set('Garchomp', 'Rough Skin', ['protect'], { passive: false }))), null);
		for (const mon of [
			set('Garchomp', 'Rough Skin'), set('Mewtwo', 'Pressure'), set('Palafin', 'Zero to Hero'), set('Gengar', 'Cursed Body', ['protect'], { item: 'Max Mushrooms' }),
			set('Grafaiai', 'Poison Touch', ['spore']), set('Kingambit', 'Defiant', ['bitterblade'], { passive: false }),
			set('Hypno', 'Insomnia', ['protect'], { item: 'Focus Band' }),
		]) {
			assert(validator.validateTeam(team(mon)), `${mon.species} should be refused`);
		}
	});

	it('Revival Blessing brings a Mega Evolved or Gigantamax Pokémon back in that form', () => {
		for (const [species, ability, item, forme, formeAbility] of [
			['Medicham', 'Pure Power', 'Medichamite', 'Medicham-Mega', 'purepower'],
			['Charizard', 'Blaze', 'Charizardite X', 'Charizard-Mega-X', 'toughclaws'],
			['Snorlax', 'Immunity', 'Max Mushrooms', 'Snorlax-Gmax', 'thickfat'],
		]) {
			const battle = new Sim.Battle({ formatid: DOUBLES, seed: [1, 2, 3, 4] });
			battle.setPlayer('p1', { team: [
				set(species, ability, ['memento'], { item }), set('Rabsca', 'Synchronize', ['splash', 'revivalblessing']),
				set('Chansey', 'Natural Cure', ['splash']),
			] });
			battle.setPlayer('p2', { team: [set('Blissey', 'Natural Cure', ['splash']), set('Lapras', 'Shell Armor', ['splash'])] });
			battle.makeChoices();
			const pokemon = battle.p1.active[0];
			battle.makeChoices('move memento 1 mega, move splash', 'auto');
			assert.fainted(pokemon);
			const { atk } = pokemon.storedStats;
			battle.makeChoices('switch 3, pass');
			battle.makeChoices('move splash, move revivalblessing', 'auto');
			battle.makeChoices('pass, switch 3');
			assert.equal(pokemon.hp, Math.floor(pokemon.maxhp / 2), `${forme}'s HP`);
			battle.makeChoices('switch 3, move splash', 'auto');
			assert.equal(battle.p1.active[0], pokemon);
			assert.species(pokemon, forme);
			assert.equal(pokemon.ability, formeAbility);
			assert.equal(pokemon.storedStats.atk, atk);
			assert(battle.log.some(line => line.startsWith('|switch|p1a: ') && line.includes(`|${forme},`)), `${forme} on the field`);
			battle.destroy();
		}
	});
});
