'use strict';

// PokeRogue Fusion: which forms can be a fusion's second Pokémon (any but Mega,
// Primal and Gigantamax ones; Eternamax Eternatus is banned), and the
// form-changing abilities that do nothing on a fusion.

const assert = require('./../../assert');
const common = require('./../../common');
const { TeamValidator } = require('./../../../dist/sim');

function fused(species, fusion, ability, moves = ['protect']) {
	return { species, fusion, ability, item: '', moves, level: 100, evs: { hp: 4 }, nature: 'Hardy', name: species };
}
function problems(species, fusion, ability) {
	return TeamValidator.get('gen9pokeroguefusion').validateTeam([fused(species, fusion, ability)]) || [];
}

let battle;

describe('PokeRogue Fusion: forms', () => {
	afterEach(() => {
		battle?.destroy();
		battle = null;
	});

	it('takes forms only reached in battle as the second Pokémon', () => {
		for (const [fusion, ability] of [
			['Palafin-Hero', 'Zero to Hero'], ['Aegislash-Blade', 'Stance Change'], ['Zacian-Crowned', 'Intrepid Sword'],
			['Necrozma-Ultra', 'Neuroforce'], ['Terapagos-Stellar', 'Teraform Zero'], ['Mimikyu-Busted', 'Disguise'],
		]) {
			assert.deepEqual(problems('Garchomp', fusion, ability), [], fusion);
		}
	});

	it('not Mega, Primal or Gigantamax forms, or Eternamax Eternatus', () => {
		for (const [fusion, ability] of [
			['Charizard-Mega-X', 'Tough Claws'], ['Absol-Mega-Z', 'Sharpness'], ['Kyogre-Primal', 'Primordial Sea'],
			['Snorlax-Gmax', 'Thick Fat'], ['Eternatus-Eternamax', 'Pressure'],
		]) {
			assert(problems('Garchomp', fusion, ability).length, fusion);
		}
	});

	it('a form-changing ability only when the second Pokémon has no other', () => {
		assert.deepEqual(problems('Garchomp', 'Aegislash', 'Stance Change'), []);
		assert.deepEqual(problems('Garchomp', 'Arceus', 'Multitype'), []);
		const zenMode = problems('Garchomp', 'Darmanitan', 'Zen Mode');
		assert.equal(zenMode.length, 1);
		assert(zenMode[0].includes('Sheer Force'), zenMode[0]);
	});

	it('the form-changing ability does nothing on the fusion', () => {
		battle = common.createBattle({ formatid: 'gen9pokeroguefusion' }, [
			[fused('Garchomp', 'Aegislash-Blade', 'Stance Change', ['kingsshield', 'earthquake'])],
			[fused('Corviknight', 'Palafin-Hero', 'Zero to Hero', ['roost'])],
		]);
		if (battle.requestState === 'teampreview') battle.makeChoices('team 1', 'team 1');
		const garchomp = battle.p1.active[0];
		const stats = { ...garchomp.species.baseStats };
		battle.makeChoices('move earthquake', 'move roost');
		battle.makeChoices('move kingsshield', 'move roost');
		assert.equal(garchomp.species.name, 'Garchomp');
		assert.deepEqual(garchomp.species.baseStats, stats);
		assert(!battle.log.some(line => line.startsWith('|-formechange|') || line.startsWith('|detailschange|')));
	});
});
