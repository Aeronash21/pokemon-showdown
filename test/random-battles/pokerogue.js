'use strict';

// PokéRogue random battle sets (data/random-battles/pokerogue): every set
// should work as built, in every PokéRogue random format.

const assert = require('assert').strict;
const { Battle } = require('../../dist/sim/battle');
const { Dex } = require('../../dist/sim/dex');

const FORMATS = [
	'gen9pokeroguerandombattle', 'gen9pokeroguefusionrandombattle', 'gen9pokerogueffarandombattle', 'gen9pokerogue2v2',
];
const ROUNDS = 25;
const SLEEP_MOVES = ['spore', 'sleeppowder', 'hypnosis', 'yawn', 'sing', 'lovelykiss', 'grasswhistle', 'darkvoid', 'relicsong'];
const CHOICE_STATUS = ['trick', 'switcheroo', 'healingwish', 'lunardance', 'memento', 'partingshot'];
const WEATHER_SETTERS = {
	drought: 'sun', orichalcumpulse: 'sun', desolateland: 'sun', drizzle: 'rain', primordialsea: 'rain',
	sandstream: 'sand', sandspit: 'sand', snowwarning: 'snow',
	sunnyday: 'sun', raindance: 'rain', sandstorm: 'sand', snowscape: 'snow', chillyreception: 'snow', hail: 'snow',
};
const WEATHER_ABILITIES = {
	swiftswim: 'rain', raindish: 'rain', hydration: 'rain', chlorophyll: 'sun', solarpower: 'sun', leafguard: 'sun',
	sandrush: 'sand', sandforce: 'sand', sandveil: 'sand', slushrush: 'snow', snowcloak: 'snow', icebody: 'snow',
};

/** Every Pokémon of every team, as it starts the battle, with its team. */
function* pokemonOf(formatid) {
	const format = Dex.formats.get(formatid);
	const players = ['multi', 'freeforall'].includes(format.gameType) ? 4 : 2;
	for (let i = 1; i <= ROUNDS; i++) {
		const battle = new Battle({ formatid, seed: `gen5,${(i * 7919).toString(16).padStart(16, '0')}` });
		for (let p = 1; p <= players; p++) {
			battle.setPlayer(`p${p}`, { name: `P${p}`, seed: `gen5,${(i * 104729 + p).toString(16).padStart(16, '0')}` });
		}
		for (const side of battle.sides) {
			for (const pokemon of side.pokemon) yield { pokemon, team: side.pokemon };
		}
		battle.destroy();
	}
}

function describe2(pokemon) {
	return `${pokemon.species.name}${pokemon.set.fusion ? '/' + pokemon.set.fusion : ''} @ ${pokemon.set.item} ` +
		`[${pokemon.set.ability}] ${pokemon.set.moves.join(', ')}`;
}

describe('PokéRogue random battle sets', function () {
	this.timeout(0);

	it('Gigantamax sets hold Max Mushrooms, and can Gigantamax', () => {
		let gmax = 0;
		for (const formatid of FORMATS) {
			for (const { pokemon } of pokemonOf(formatid)) {
				const name = describe2(pokemon);
				assert.notEqual(pokemon.set.item, 'Galarica Wreath', name);
				if (pokemon.set.item !== 'Max Mushrooms') continue;
				gmax++;
				const forme = pokemon.battle.actions.canMegaEvo(pokemon);
				assert(forme && pokemon.battle.dex.species.get(forme).battleOnly, `${name}: can't Gigantamax`);
			}
		}
		assert(gmax > 0, "no Gigantamax sets came up");
	});

	for (const formatid of FORMATS) {
		it(`${formatid}: every set works as built`, () => {
			for (const { pokemon, team } of pokemonOf(formatid)) {
				const name = describe2(pokemon);
				const ids = pokemon.moveSlots.map(slot => slot.id);
				const moves = ids.map(id => Dex.moves.get(id));
				const item = pokemon.set.item;
				const abilities = [pokemon.baseAbility, pokemon.m.passiveOn ? pokemon.m.passive : ''];
				if (pokemon.species.id !== 'ditto') assert.equal(ids.length, 4, name);
				assert(item || ids.includes('acrobatics'), `${name}: no item`);

				assert(!(item === 'Leftovers' && pokemon.getTypes().includes('Poison')), `${name}: Black Sludge, not Leftovers`);
				assert(!(item === 'Air Balloon' && (pokemon.getTypes().includes('Flying') || abilities.includes('levitate'))),
					`${name}: pointless Air Balloon`);
				if (item.startsWith('Choice') || item === 'Assault Vest') {
					const status = moves.filter(m => m.category === 'Status' && !CHOICE_STATUS.includes(m.id));
					assert.equal(status.length, 0, `${name}: ${item} with status moves`);
				}
				const sleep = ids.some(id => SLEEP_MOVES.includes(id)) || abilities.includes('comatose');
				assert(!ids.includes('dreameater') || sleep, `${name}: Dream Eater with nothing to put foes to sleep`);
				assert(!(ids.includes('sleeptalk') || ids.includes('snore')) || ids.includes('rest') ||
					abilities.includes('comatose'), `${name}: Sleep Talk without Rest`);
				assert(!(ids.includes('spitup') || ids.includes('swallow')) || ids.includes('stockpile'), name);
				assert(!ids.includes('lastresort') && !ids.includes('synchronoise'), name);
				assert(!['belch', 'stuffcheeks', 'naturalgift'].some(id => ids.includes(id)) || item.endsWith(' Berry'), name);
				assert(!ids.includes('burnup') || pokemon.getTypes().includes('Fire'), name);
				assert(!ids.includes('doubleshock') || pokemon.getTypes().includes('Electric'), name);
				// (moves that always charge a turn first)
				if (['geomancy', 'meteorbeam', 'skyattack', 'skullbash', 'razorwind', 'freezeshock', 'iceburn']
					.some(id => ids.includes(id))) {
					assert.equal(item, 'Power Herb', `${name}: a charging move without Power Herb`);
				}
				// Weather abilities only when the team has the weather, or when every
				// ability the Pokémon could have needs it (Sandslash-Alola, Megas...)
				const weatherNeeded = WEATHER_ABILITIES[Dex.toID(pokemon.set.ability)];
				if (weatherNeeded && !Dex.items.get(item).megaStone) {
					const teamWeathers = new Set();
					for (const mon of team) {
						const sources = [Dex.toID(mon.set.ability), mon.m.passiveOn ? mon.m.passive : '', ...mon.set.moves.map(Dex.toID)];
						for (const source of sources) if (WEATHER_SETTERS[source]) teamWeathers.add(WEATHER_SETTERS[source]);
					}
					const source = Dex.species.get(pokemon.set.fusion || pokemon.set.species);
					// (alternatives that would do something: not a Berry ability without a Berry, say)
					const useless = ['harvest', 'cheekpouch', 'ripen', 'gluttony', 'unburden', 'surgesurfer', 'grasspelt',
						'friendguard', 'plus', 'minus', 'healer', 'telepathy', 'powerspot', 'battery', 'symbiosis', 'receiver',
						'powerofalchemy', 'costar', 'curiousmedicine', 'hospitality', 'commander'];
					const others = Object.values(source.abilities).map(Dex.toID).filter(a => a && !WEATHER_ABILITIES[a] &&
						!WEATHER_SETTERS[a] && !useless.includes(a) && a !== pokemon.m.passive);
					assert(teamWeathers.has(weatherNeeded) || !others.length,
						`${name}: ${pokemon.set.ability} without ${weatherNeeded} on the team, though it could have ${others}`);
				}
			}
		});
	}
});
