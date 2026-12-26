'use strict';

// "(No Biomes)": every PokéRogue format without PokéRogue's biomes (config/pokerogue-formats.ts;
// the 'PokeRogue No Biomes' rule in data/mods/pokerogue/rulesets.ts)

const assert = require('./../../assert');
const { Battle, Dex, TeamValidator, Teams } = require('./../../../dist/sim');
const { BOSS_EMPTY_SEAT_NAME, BOSS_EMPTY_SEAT_TEAM } = require('./../../../dist/data/mods/pokerogue/rulesets');

const RULE = 'pokeroguenobiomes';
const ALL = Dex.formats.all().filter(format => format.mod === 'pokerogue' && format.effectType === 'Format');
const BASES = ALL.filter(format => !format.name.endsWith('(No Biomes)'));
const variantOf = format => Dex.formats.get(`${format.name} (No Biomes)`);

function set(species, moves, extra = {}) {
	return {
		species, name: species, ability: Dex.mod('pokerogue').species.get(species).abilities[0], item: '', moves,
		nature: 'Hardy', evs: { hp: 4 }, ...extra,
	};
}

/** A battle that has started (random teams in the random formats) */
function start(format, seed = [1, 2, 3, 4]) {
	const battle = new Battle({ formatid: format.id, seed });
	const isBoss = format.id.includes('bossbattle');
	const slots = ['multi', 'freeforall'].includes(format.gameType) ? ['p1', 'p2', 'p3', 'p4'] : ['p1', 'p2'];
	for (const slot of slots) {
		if (isBoss && slot === 'p4') {
			battle.setPlayer(slot, { name: BOSS_EMPTY_SEAT_NAME, team: BOSS_EMPTY_SEAT_TEAM });
			continue;
		}
		const team = ['Blastoise', 'Umbreon', 'Snorlax', 'Mew', 'Lapras', 'Arcanine'].map(name => set(name, ['splash']));
		// (a Boss team is exactly 3 Pokémon)
		if (isBoss && slot === 'p2') team.splice(3);
		battle.setPlayer(slot, format.team ? { name: slot } : { name: slot, team });
	}
	if (battle.requestState === 'teampreview') {
		for (const side of battle.sides) {
			if (side.activeRequest && !side.activeRequest.wait && !side.isChoiceDone()) battle.choose(side.id, 'default');
		}
	}
	return battle;
}

describe('PokéRogue formats without biomes', () => {
	let battle;
	afterEach(() => {
		battle?.destroy();
		battle = null;
	});

	it('there is one for every PokéRogue format, with the same rules and bans', () => {
		assert(BASES.length > 40);
		assert.equal(ALL.length, BASES.length * 2);
		for (const base of BASES) {
			const format = variantOf(base);
			assert(format.exists, `${base.name} (No Biomes) should exist`);
			for (const key of ['gameType', 'team', 'searchShow', 'tournamentShow', 'challengeShow', 'bestOfDefault', 'mod']) {
				assert.equal(format[key], base[key], `${format.name}: ${key}`);
			}
			const [baseTable, table] = [base, format].map(f => Dex.formats.getRuleTable(f));
			const extra = [...table.keys()].filter(rule => !baseTable.has(rule));
			const missing = [...baseTable.keys()].filter(rule => !table.has(rule));
			assert.deepEqual(extra, [RULE], format.name);
			assert.deepEqual(missing, [], format.name);
			assert.deepEqual(table.complexBans.map(ban => ban[0]), baseTable.complexBans.map(ban => ban[0]), format.name);
			assert.deepEqual([...table.valueRules], [...baseTable.valueRules], format.name);
			assert.equal(format.onValidateSet, base.onValidateSet, format.name);
		}
	});

	it('battles start, without a biome', function () {
		this.timeout?.(60000);
		for (const base of BASES) {
			for (const format of [base, variantOf(base)]) {
				battle = start(format);
				assert.equal(battle.requestState, 'move', `${format.name} should start`);
				assert(battle.sides.some(side => side.active.some(Boolean)), `${format.name} should start`);
				const hasBiome = battle.log.some(line => line.startsWith('|rule|Biome: '));
				assert.equal(hasBiome, format === base, `${format.name}: biome in the log`);
				assert.equal(!!battle.formatData.pokeRogueBiome, format === base, `${format.name}: biome`);
				assert.equal(battle.log.some(line => line.startsWith('|rule|PokeRogue No Biomes: ')), format !== base, format.name);
				battle.destroy();
				battle = null;
			}
		}
	});

	it('Nature Power, Camouflage and Secret Power only depend on the terrain', () => {
		const format = Dex.formats.get('gen9pokerogueagnobiomes');
		for (const [terrain, move, type] of [
			['', 'Tri Attack', 'Normal'], ['electricterrain', 'Thunderbolt', 'Electric'], ['grassyterrain', 'Energy Ball', 'Grass'],
		]) {
			battle = new Battle({ formatid: format.id, seed: [1, 2, 3, 4] });
			battle.setPlayer('p1', { team: [set('Blastoise', ['naturepower', 'camouflage', 'secretpower'], { passive: false })] });
			battle.setPlayer('p2', { team: [set('Steelix', ['splash'], { passive: false })] });
			battle.makeChoices();
			if (terrain) battle.field.setTerrain(terrain, battle.p1.active[0]);
			battle.makeChoices('move naturepower', 'auto');
			assert(battle.log.some(line => line.startsWith(`|move|p1a: Blastoise|${move}|`)), `${terrain}: ${move}`);
			battle.makeChoices('move camouflage', 'auto');
			assert.deepEqual(battle.p1.active[0].getTypes(), [type]);
			battle.destroy();
			battle = null;
		}
		// Secret Power without a terrain: 30% paralysis
		battle = new Battle({ formatid: format.id, seed: [1, 2, 3, 4] });
		battle.setPlayer('p1', { team: [set('Blastoise', ['secretpower'], { passive: false })] });
		battle.setPlayer('p2', { team: [set('Blissey', ['splash'], { passive: false })] });
		battle.makeChoices();
		battle.random = () => 0; // (the 30% chance happens)
		battle.makeChoices();
		assert.equal(battle.p2.active[0].status, 'par');
	});

	it('teams are checked as in the original format', () => {
		const team = mon => [mon, set('Corviknight', ['protect'])];
		for (const id of ['gen9pokerogueou', 'gen9pokeroguedoublesou', 'gen9pokerogueubers']) {
			for (const mon of [
				set('Garchomp', ['protect'], { passive: false }), set('Garchomp', ['protect']), set('Mewtwo', ['protect']),
				set('Eternatus', ['protect'], { item: 'Max Mushrooms' }), set('Kingambit', ['protect']),
			]) {
				assert.deepEqual(
					TeamValidator.get(`${id}nobiomes`).validateTeam(team({ ...mon })),
					TeamValidator.get(id).validateTeam(team({ ...mon })), `${id}: ${mon.species}`
				);
			}
		}
	});

	it('random teams are the same kind as the original format', () => {
		const random = BASES.filter(format => format.team);
		assert(random.length >= 5);
		for (const base of random) {
			const teams = [base, variantOf(base)].map(f => Teams.getGenerator(f, [1, 2, 3, 4]).getTeam());
			assert.deepEqual(teams[1], teams[0], base.name);
		}
	});

	it('can be stacked as a custom rule', () => {
		const id = Dex.formats.validate('gen9pokerogueou@@@PokeRogue No Biomes, Inverse Mod');
		const ruleTable = Dex.formats.getRuleTable(Dex.formats.get(id, true));
		assert(ruleTable.has(RULE) && ruleTable.has('inversemod'));
	});
});
