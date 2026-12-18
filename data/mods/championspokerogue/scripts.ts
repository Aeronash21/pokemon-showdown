/**
 * PokeRogue Champions: Pokémon Champions, Regulation M-D (championsregmd:
 * its Pokémon, stats, items, move lists and battle mechanics), plus
 *  - every Pokémon's PokéRogue passive ability (the 'PokeRogue Passives'
 *    rule; switched on or off in the teambuilder), and
 *  - every Pokémon's PokéRogue egg moves, on top of its Champions move list.
 *
 * The passives work as in the PokeRogue formats: the battle-script pieces
 * passives need (PASSIVE_POKEMON / PASSIVE_FIELD) and the ability changes
 * that let passives work (PASSIVE_ABILITY_CHANGES) come from the pokerogue mod.
 */
import {Scripts as ChampionsScripts} from '../championsregmd/scripts';
import {Abilities as PokebilitiesAbilities} from '../pokebilities/abilities';
import {Abilities as PokeRogueAbilities} from '../pokerogue/abilities';
import {PASSIVE_FIELD, PASSIVE_POKEMON, updatePassive} from '../pokerogue/scripts';

/**
 * PokéRogue's ability changes that its passives need (pokerogue/abilities.ts):
 * Neutralizing Gas also switches off passives, an Illusion breaking shows the
 * real passive, and abilities PokéRogue hands out as passives work for any
 * Pokémon (Flower Gift on the Victreebel line, Poison Puppeteer, Comatose
 * counting as a status for Guts, Marvel Scale and Quick Feet). Not its other
 * balance changes: those are Champions' here.
 */
const PASSIVE_ABILITY_CHANGES = [
	'neutralizinggas', 'illusion', 'flowergift', 'forecast', 'poisonpuppeteer', 'guts', 'marvelscale', 'quickfeet',
];

export const Scripts: ModdedBattleScriptsData = {
	gen: 9,
	inherit: 'championsregmd',
	init() {
		const pokeRogue = this.mod('pokerogue');

		// Each Pokémon's PokéRogue passive (forms PokéRogue doesn't have, like
		// Squawkabilly's colours, get their base species').
		for (const id in this.data.Pokedex) {
			const entry = this.data.Pokedex[id];
			let pokeRogueEntry = pokeRogue.data.Pokedex[id] as AnyObject | undefined;
			if (!pokeRogueEntry?.passive) pokeRogueEntry = pokeRogue.data.Pokedex[this.toID(entry.baseSpecies)];
			if (!pokeRogueEntry?.passive) continue;
			const modEntry = this.modData('Pokedex', id) as AnyObject;
			modEntry.passive = pokeRogueEntry.passive;
			if (pokeRogueEntry.cosmeticPassives) modEntry.cosmeticPassives = pokeRogueEntry.cosmeticPassives;
		}

		// PokéRogue's egg moves (its move lists' egg moves, for the whole family)
		// on top of the Champions move lists, including moves Champions doesn't have.
		for (const id in this.data.Learnsets) {
			const learnset = this.data.Learnsets[id].learnset as {[moveid: string]: string[]} | undefined;
			const pokeRogueLearnset = pokeRogue.data.Learnsets[id]?.learnset as {[moveid: string]: string[]} | undefined;
			if (!learnset || !pokeRogueLearnset) continue;
			for (const moveid in pokeRogueLearnset) {
				if (!pokeRogueLearnset[moveid].some(source => /^\d+E/.test(source))) continue;
				if (learnset[moveid]?.includes('9E')) continue;
				const modLearnset = this.modData('Learnsets', id).learnset as {[moveid: string]: string[]};
				modLearnset[moveid] = [...(learnset[moveid] || []), '9E'];
				if (this.data.Moves[moveid]?.isNonstandard) this.modData('Moves', moveid).isNonstandard = null;
			}
		}

		// Abilities that deal with other abilities (Mummy, Trace...) also cover
		// passives (as in Pokébilities), and PokéRogue's changes for passives.
		for (const [id, data] of Object.entries(PokebilitiesAbilities)) {
			if (id in PokeRogueAbilities) continue;
			const {inherit, ...fields} = data as AnyObject;
			Object.assign(this.modData('Abilities', id), fields);
		}
		for (const id of PASSIVE_ABILITY_CHANGES) {
			const {inherit, ...fields} = (PokeRogueAbilities as AnyObject)[id];
			Object.assign(this.modData('Abilities', id), fields);
		}
	},

	field: PASSIVE_FIELD,
	pokemon: {
		...ChampionsScripts.pokemon,
		...PASSIVE_POKEMON,
		formeChange(speciesId, source, isPermanent, abilitySlot, message) {
			const championsFormeChange = ChampionsScripts.pokemon!.formeChange!;
			// A passive Disguise / Ice Face must not reset the Pokémon's real ability.
			if (isPermanent && source && ['ability:disguise', 'ability:iceface'].includes(source.id)) {
				const ability = this.ability;
				const changed = championsFormeChange.call(this, speciesId, source, isPermanent, abilitySlot, message);
				if (changed) {
					this.setAbility(ability, null, null, true);
					this.baseAbility = ability;
				}
				return changed;
			}
			const changed = championsFormeChange.call(this, speciesId, source, isPermanent, abilitySlot, message);
			// (a Mega Evolution gets its Mega's passive)
			if (changed) updatePassive(this);
			return changed;
		},
	},
};
