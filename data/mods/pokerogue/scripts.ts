/*
 * ===========================================================
 * POKÉROGUE MOD
 * ===========================================================
 *
 * Gen 9 National Dex with PokéRogue data (see tools/pokerogue):
 *
 *  - PokéRogue stats / abilities / move lists (pokedex.ts, learnsets.ts)
 *  - passives, handled like Pokébilities innates
 *  - Gigantamax forms work like Mega Evolutions: hold Max Mushrooms
 *  - singles tiers (tiers.ts)
 *  - Pokémon Champions' move / ability changes (champions-changes.ts)
 *  - PokéRogue's own move / ability / item changes (abilities.ts, moves.ts,
 *    init() below: berries eaten at the end of the turn...), its move
 *    banlists for Metronome, Sketch... (move-lists.ts) and its biomes, for
 *    Nature Power, Camouflage and Secret Power (rulesets.ts)
 *
 * init() puts the PokéRogue info on each species' data:
 *   species.pokeRogue     true for everything in the PokéRogue dex
 *   species.passive       its passive ability's name
 *   species.eggMoves      its four egg moves (the 4th is the rare one)
 *   species.starterCost   its starter cost after PokéRogue's cost reductions (see
 *                         minimumStarterCost; evolutions cost the same as their starter)
 *   species.pokeRogueGen  its generation as PokéRogue counts it (regional forms
 *                         count as their region's)
 *
 * Validation and the passive's battle hooks live in the
 * 'PokeRogue Mod' rule (rulesets.ts).
 *
 * A passive is ON unless the set says `passive: false` (teambuilder
 * toggle, "Passive: Off" in exported teams). It follows the Pokémon's
 * current form: Mega Evolving, Gigantamaxing, Primal Reversion and
 * in-battle form changes (Aegislash, Minior...) switch to that form's
 * passive, as in PokéRogue.
 */

import {Pokemon} from '../../../sim/pokemon';
import {BattleActions} from '../../../sim/battle-actions';
import {Scripts as PokebilitiesScripts} from '../pokebilities/scripts';
import {Abilities as PokebilitiesAbilities} from '../pokebilities/abilities';
import {Abilities as PokeRogueAbilities} from './abilities';
import {PokeRogueData} from './pokerogue-data';
import {AllGameMoves} from './all-game-moves';
import {PokeRogueTiers} from './tiers';
import {applyChampionsChanges, championsCalculatePP, CHAMPIONS_ACTIONS, CHAMPIONS_POKEMON} from './champions-changes';
import {applyPokeRogueMoveLists} from './move-lists';
import {
	RANDOMIZER_KEPT_ABILITIES, randomizerAbility, currentPassiveOf,
	bossIgnoresSegments, bossSegmentDamage, breakBossSegments, isBossEmptySeat,
} from './rulesets';
import {ItemsText} from '../../text/items';

/** In the PokéRogue dex but impossible to get in these formats. */
const EXCLUDED_SPECIES = new Set<string>([
	// (Eternatus-Eternamax used to be here; it's now reached with Max Mushrooms, see ETERNAMAX.)
]);

/**
 * Eternatus Eternamaxes by holding Max Mushrooms, like a
 * Gigantamax form. Eternamax is tiered AG (tiers.ts), so only Anything Goes
 * formats allow it; VGC Restricted bans it by name.
 */
const ETERNAMAX = {Eternatus: 'Eternatus-Eternamax'};

/**
 * Not in the PokéRogue dex, but available here (their passive is in
 * PASSIVE_CHANGES). Female Meowstic Mega Evolves like the male one.
 */
const EXTRA_SPECIES = ['meowsticfmega'];

/**
 * Passives changed from PokéRogue's (pokerogue-data.ts is generated, so
 * the changes live here).
 */
const PASSIVE_CHANGES: {[speciesid: string]: string} = {
	// Honey Gather does nothing in a battle.
	illumise: 'Lingering Aroma',
	pachirisu: 'Cheek Pouch',
	volbeat: 'Tinted Lens',
	// Pickup barely does anything in a battle.
	ribombee: 'Aroma Veil',
	spidops: 'Prankster',
	gholdengo: 'Super Luck',
	// Pickup barely does anything in a battle.
	eevee: 'Fluffy',
	eeveestarter: 'Fluffy',
	liepard: 'Stakeout',
	// Magician / Unburden / Poison Heal need the item slot, but these hold
	// their Mega Stone or Max Mushrooms.
	alakazammega: 'Magic Guard',
	kinglergmax: 'Anger Shell',
	eelektrossmega: 'Electromorphosis',
	delphoxmega: 'Magic Guard',
	// PokéRogue balances these around stacks of held items (see ABILITY_CHANGES).
	machampgmax: 'Iron Fist',
	snorlaxgmax: 'Comatose',
	// Server choice (PokéRogue 1.12.1: Magician, which needs the item slot).
	butterfreegmax: 'Delta Stream',
	// (EXTRA_SPECIES) the same passive as the male Mega
	meowsticfmega: 'Psychic Surge',
};

/**
 * Egg moves changed from PokéRogue's, for a whole evolution family (keyed by
 * its first stage; Mega forms included). The 4th is the rare egg move.
 * (None right now: the egg moves are PokéRogue 1.12.1's.)
 */
const EGG_MOVE_CHANGES: {[familyRoot: string]: string[]} = {};

/**
 * Moves that only Pokémon learning them naturally can use: PokéRogue hands
 * them out as egg moves, and those egg-move users can't have them.
 * (None right now; Sizzly Slide was here until 16 October.)
 */
const NATURAL_ONLY_MOVES: string[] = [];

/** Abilities changed from PokéRogue's (the form's only ability). */
const ABILITY_CHANGES: {[speciesid: string]: string} = {
	machampgmax: 'No Guard', // was Guts (needs a Flame Orb; it holds Max Mushrooms)
	snorlaxgmax: 'Thick Fat', // was Harvest (needs a Berry)
};

/**
 * PokéRogue's Multi Lens, on Prism Scale (an item every Showdown client knows,
 * which does nothing in a battle). The holder's single-hit attacks hit one more
 * time: the first hit does 75% of the normal damage and the extra hit 25%, so
 * the total is the same, split in two. With Parental Bond (ability or passive)
 * it's three hits: 75% / 25% / 25%.
 * Like PokéRogue's, it skips multi-hit, charge, self-KO and spread moves, Fling,
 * Uproar, Rollout, Ice Ball and Endeavor; here also fixed-damage moves
 * (Seismic Toss, Super Fang...), which would otherwise do their damage twice.
 */
const MULTI_LENS = {
	desc: "PokéRogue formats (Multi Lens): the holder's single-hit attacks hit one extra time; the first hit deals " +
		"75% damage and the extra hit 25%. Not for multi-hit, charge, spread, self-KO or fixed-damage moves.",
	shortDesc: "Multi Lens: the holder's single-hit attacks hit twice (75% + 25% damage).",
	onPrepareHit(this: Battle, source: Pokemon, target: Pokemon, move: ActiveMove) {
		if (move.category === 'Status' || move.flags['noparentalbond'] || move.flags['charge'] ||
			move.flags['futuremove'] || move.spreadHit || move.isZ || move.isMax || move.selfdestruct ||
			move.damage || move.damageCallback || move.id === 'uproar') return;
		// (Parental Bond's own extra hit may or may not have been added yet)
		if (move.multihit && move.multihitType !== 'parentalbond') return;
		const bond = move.multihitType === 'parentalbond' || source.hasAbility('parentalbond');
		move.multihit = bond ? 3 : 2;
		if (bond) move.multihitType = 'parentalbond';
		(move as AnyObject).multiLens = true;
	},
	onModifyDamage(this: Battle, damage: number, source: Pokemon, target: Pokemon, move: ActiveMove) {
		if (!(move as AnyObject).multiLens) return;
		if (move.hit === 1) return this.chainModify(0.75);
		// (Parental Bond's 25% already applies to its hits after the first)
		if (move.multihitType !== 'parentalbond') return this.chainModify(0.25);
	},
};

/**
 * The passive ability name of a species (or form), or null if it has none.
 * Some cosmetic forms have their own (Unown letters, Sawsbuck seasons):
 * those are kept on the base species as `cosmeticPassives`.
 */
export function passiveOf(species: Species): string | null {
	const data = species as AnyObject;
	return data.cosmeticPassives?.[species.id] || data.passive || null;
}

/**
 * Set the Pokémon's passive to the one of its current form and
 * start / stop the innate ability volatiles to match.
 */
export function updatePassive(pokemon: Pokemon, announce = true) {
	const battle = pokemon.battle;
	if (!pokemon.m.passiveOn) return;
	// A transformed Ditto keeps Adaptability whatever form it takes.
	if (pokemon.transformed && pokemon.baseSpecies.baseSpecies === 'Ditto') return;
	// (the Ability Randomizer's random passive stays through form changes)
	// (and a passive chosen in the teambuilder)
	const passiveName = currentPassiveOf(pokemon);
	// Forms without their own PokéRogue entry keep their current passive.
	const passive = passiveName ? battle.toID(passiveName) : (pokemon.m.passive as ID | undefined);
	if (!passive) return;

	const oldInnates: ID[] = pokemon.m.innates || [];
	const newInnates: ID[] = passive !== pokemon.ability ? [passive] : [];
	pokemon.m.passive = passive;
	if (oldInnates.join() === newInnates.join()) return;
	pokemon.m.innates = newInnates;

	if (!pokemon.isActive) return;
	for (const innate of oldInnates) {
		if (!newInnates.includes(innate)) pokemon.removeVolatile('ability:' + innate);
	}
	for (const innate of oldInnates) {
		if (announce && !newInnates.includes(innate)) battle.add('-end', pokemon, battle.dex.abilities.get(innate).name, '[silent]');
	}
	for (const innate of newInnates) {
		if (oldInnates.includes(innate)) continue;
		// (a foe's Neutralizing Gas keeps it off until the gas goes away)
		if (!battle.dex.abilities.get(innate).flags['cantsuppress'] && neutralizedByFoe(pokemon)) continue;
		if (announce) battle.add('-start', pokemon, battle.dex.abilities.get(innate).name, '[silent]');
		pokemon.addVolatile('ability:' + innate, pokemon);
	}
}

/**
 * Is a foe's Neutralizing Gas (its ability or its passive) switching off
 * this Pokémon's ability and passive? It only affects the holder's foes, and
 * never a Pokémon that has Neutralizing Gas itself.
 */
export function neutralizedByFoe(pokemon: Pokemon) {
	if (pokemon.hasItem('Ability Shield') || pokemon.volatiles['commanding']) return false;
	if (pokemon.ability === 'neutralizinggas' || pokemon.m.innates?.includes('neutralizinggas')) return false;
	for (const foe of pokemon.foes()) {
		if (foe.volatiles['gastroacid'] || foe.transformed) continue;
		if (foe.ability === 'neutralizinggas' && !foe.abilityState.ending) return true;
		const gas = foe.volatiles['ability:neutralizinggas'];
		if (gas && !gas.ending) return true;
	}
	return false;
}

/**
 * Pokémon Champions changes that PokéRogue didn't take (it took the others):
 * these keep their main-series (Gen 9) versions of the fields listed.
 * - Belch can't be chosen until the user has eaten a Berry, and Stuff Cheeks
 *   until it holds one.
 * - Fake Out and First Impression can still be chosen after the first turn
 *   (they just fail), so a Choice item or Encore doesn't force Struggle.
 */
const KEEP_MAIN_SERIES: {[table in 'Moves' | 'Abilities']: {[id: string]: string[]}} = {
	Moves: {
		belch: ['onDisableMove'],
		stuffcheeks: ['onDisableMove'],
		fakeout: ['onDisableMove'],
		firstimpression: ['onDisableMove'],
	},
	Abilities: {},
};

/**
 * A starter's cost after the most cost reductions PokéRogue allows (two, bought
 * with candy): each takes 1 point off, or halves a cost that's down to 1. So 3+
 * points go down by 2, 2 points to 0.5 and 1 point to 0.25.
 */
export function minimumStarterCost(cost: number) {
	for (let i = 0; i < 2; i++) cost = cost > 1 ? cost - 1 : cost / 2;
	return cost;
}

/** Ditto's powders, which in the games stop working once it transforms. */
const DITTO_POWDERS = {
	metalpowder: {
		onModifyDef(this: Battle, def: number, pokemon: Pokemon) {
			if (pokemon.baseSpecies.baseSpecies === 'Ditto') return this.chainModify(2);
		},
		desc: "If held by a Ditto, its Defense is doubled, even after it transforms.",
		shortDesc: "If held by a Ditto, its Defense is doubled (even transformed).",
	},
	quickpowder: {
		onModifySpe(this: Battle, spe: number, pokemon: Pokemon) {
			if (pokemon.baseSpecies.baseSpecies === 'Ditto') return this.chainModify(2);
		},
		desc: "If held by a Ditto, its Speed is doubled, even after it transforms.",
		shortDesc: "If held by a Ditto, its Speed is doubled (even transformed).",
	},
};

/**
 * When berries are eaten: at the end of the turn, after weather, Future Sight
 * and Wish (orders 1-4) and before Leftovers, Grassy Terrain (5), status
 * damage... like PokéRogue's BerryPhase.
 */
const BERRY_RESIDUAL_ORDER = 4.5;

/** The text for a berry that's now eaten at the end of the turn. */
function endOfTurnBerryText(id: string) {
	const text = ItemsText[id as ID];
	if (!text?.shortDesc) return {};
	return {
		desc: `${text.desc || text.shortDesc} (Eaten at the end of the turn, if its condition is met then.)`,
		shortDesc: `End of turn: ${text.shortDesc}`,
	};
}

/**
 * Enigma Berry: at the end of a turn in which the holder was hit by a
 * super effective attack, it restores 1/4 of its max HP.
 */
const ENIGMA_BERRY = {
	onHit(this: Battle, target: Pokemon, source: Pokemon, move: ActiveMove) {
		if (move && target.getMoveHitData(move).typeMod > 0) this.effectState.superEffectiveHit = true;
	},
	onStart(this: Battle) {
		delete this.effectState.superEffectiveHit;
	},
	onResidualOrder: BERRY_RESIDUAL_ORDER,
	onResidual(this: Battle, pokemon: Pokemon) {
		if (!this.effectState.superEffectiveHit) return;
		delete this.effectState.superEffectiveHit;
		if (pokemon.eatItem()) this.heal(pokemon.baseMaxhp / 4);
	},
	desc: "At the end of a turn in which the holder was hit by a super effective attack, restores 1/4 of its " +
		"max HP. Single use.",
	shortDesc: "End of turn: restores 1/4 max HP if hit super effectively that turn. Single use.",
};

export const Scripts: ModdedBattleScriptsData = {
	gen: 9,

	// Pokémon Champions' PP formula (see champions-changes.ts).
	calculatePP: championsCalculatePP,

	init() {
		const toID = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, '');
		const legal = [...PokeRogueData.species, ...EXTRA_SPECIES].filter(id => !EXCLUDED_SPECIES.has(id));

		const fallbackTier = (id: string): string => {
			const species = this.data.Pokedex[id];
			const from = species.battleOnly || species.changesFrom || species.baseSpecies;
			const baseID = toID(Array.isArray(from) ? from[0] : from || '');
			const baseTier = baseID !== id ? this.data.FormatsData[baseID]?.natDexTier : undefined;
			if (baseTier && !['Illegal', 'Unreleased', 'LC', 'NFE'].includes(baseTier)) return baseTier;
			return 'RU';
		};

		for (const id of legal) {
			if (this.data.Learnsets[id]) (this.data.Learnsets[id] as AnyObject).pokeRogue = true;
			if (!this.data.Pokedex[id]) {
				// A cosmetic form listed only in its base species' cosmeticFormes
				// (Unown-B...): keep its own passive on the base species.
				const base = Object.values(this.data.Pokedex).find(entry =>
					entry.cosmeticFormes?.some(forme => toID(forme) === id));
				const passive = PokeRogueData.passives[id];
				if (base && passive) {
					const baseEntry = this.modData('Pokedex', toID(base.name)) as AnyObject;
					if (passive !== PokeRogueData.passives[toID(base.name)]) {
						baseEntry.cosmeticPassives = {...(baseEntry.cosmeticPassives || {}), [id]: passive};
					}
				}
				continue;
			}
			// PokéRogue info on the species itself (cosmetic forms like the
			// Alcremie flavours copy it from their base species).
			const pokedexEntry = this.modData('Pokedex', id) as AnyObject;
			pokedexEntry.pokeRogue = true;
			const passive = PASSIVE_CHANGES[id] || PokeRogueData.passives[id];
			if (passive) pokedexEntry.passive = passive;
			if (PokeRogueData.eggMoves[id]) pokedexEntry.eggMoves = PokeRogueData.eggMoves[id];
			// (for the PokeRogue Starter Points and PokeRogue Mono Gen rules)
			if (PokeRogueData.starterCosts[id] !== undefined) {
				pokedexEntry.starterCost = minimumStarterCost(PokeRogueData.starterCosts[id]);
			}
			if (PokeRogueData.generations[id] !== undefined) pokedexEntry.pokeRogueGen = PokeRogueData.generations[id];
			if (ABILITY_CHANGES[id]) pokedexEntry.abilities = {0: ABILITY_CHANGES[id]};

			const species = this.data.Pokedex[id];
			if (species.isCosmeticForme) continue;

			let formatsData = this.modData('FormatsData', id);
			if (!formatsData) formatsData = this.data.FormatsData[id] = {};
			formatsData.isNonstandard = null;

			const tier = PokeRogueTiers[species.name];
			if (tier) {
				formatsData.natDexTier = tier;
			} else if (!formatsData.natDexTier || ['Illegal', 'Unreleased'].includes(formatsData.natDexTier)) {
				formatsData.natDexTier = fallbackTier(id);
			}

			// Mega Stones (including the Legends: Z-A ones) are legal items.
			const requiredItem = species.requiredItem;
			if (requiredItem) {
				const item = this.modData('Items', toID(requiredItem));
				if (item?.isNonstandard) item.isNonstandard = null;
			}
		}

		// Gigantamax item: Max Mushrooms, as in PokéRogue.
		// Partner Pikachu and Partner Eevee Gigantamax too, into the regular
		// G-Max forms (with their stats).
		const partnerGmax = {'Pikachu-Starter': 'Pikachu-Gmax', 'Eevee-Starter': 'Eevee-Gmax'};
		const mushroomData = this.modData('Items', 'maxmushrooms') as AnyObject;
		mushroomData.megaStone = {...mushroomData.megaStone, ...partnerGmax, ...ETERNAMAX};
		mushroomData.itemUser = [...mushroomData.itemUser, ...Object.keys(partnerGmax), ...Object.keys(ETERNAMAX)];
		for (const [from, to] of Object.entries(ETERNAMAX)) {
			// (same tags as Eternatus: Restricted Legendary, for the VGC formats)
			Object.assign(this.modData('Pokedex', toID(to)), {
				requiredItem: 'Max Mushrooms', battleOnly: from, tags: [...this.data.Pokedex[toID(from)].tags || []],
			});
		}
		// Multi Lens (see MULTI_LENS)
		Object.assign(this.modData('Items', 'prismscale'), MULTI_LENS);
		// Metal Powder / Quick Powder keep working after Ditto transforms (it's
		// still a Ditto underneath).
		Object.assign(this.modData('Items', 'metalpowder'), DITTO_POWDERS.metalpowder);
		Object.assign(this.modData('Items', 'quickpowder'), DITTO_POWDERS.quickpowder);
		// Serene Grace doesn't double King's Rock / Razor Fang's flinch chance:
		// they add it after Serene Grace (priority -2) has run.
		for (const id of ['kingsrock', 'razorfang']) {
			Object.assign(this.modData('Items', id), {
				onModifyMovePriority: -3,
				desc: "Holder's attacks without a chance to make the target flinch gain a 10% chance to make the " +
					"target flinch. Serene Grace doesn't double this chance.",
				shortDesc: "Holder's attacks without a chance to flinch gain a 10% chance to flinch (not 20% with " +
					"Serene Grace).",
			});
		}
		// Berries are eaten at the end of the turn (after the attacks, weather, Future
		// Sight and Wish; before Leftovers, status damage...) if their condition is
		// met then, as in PokéRogue: not the moment HP drops or a status lands.
		// (Berries that work when hit, like the type-resist ones, still do.)
		for (const id in this.data.Items) {
			const data = this.data.Items[id];
			if (!data.isBerry || !data.onUpdate) continue;
			const eatIfNeeded = data.onUpdate as (this: Battle, pokemon: Pokemon) => void;
			Object.assign(this.modData('Items', id), {
				onUpdate: undefined,
				onAfterSetStatus: undefined, // (Lum Berry)
				onResidualOrder: BERRY_RESIDUAL_ORDER,
				onResidual(this: Battle, pokemon: Pokemon) {
					eatIfNeeded.call(this, pokemon);
				},
				...endOfTurnBerryText(id),
			});
		}
		Object.assign(this.modData('Items', 'enigmaberry'), ENIGMA_BERRY);
		// Shedinja's Tera Type is always Bug.
		(this.modData('Pokedex', 'shedinja') as AnyObject).requiredTeraType = 'Bug';

		// Pokébilities' fixes for abilities that deal with other abilities
		// (Mummy, Trace...) also cover passives. (Neutralizing Gas has its own
		// version in abilities.ts.)
		for (const [id, data] of Object.entries(PokebilitiesAbilities)) {
			if (id in PokeRogueAbilities) continue;
			const {inherit, ...fields} = data as AnyObject;
			Object.assign(this.modData('Abilities', id), fields);
		}

		const legalSet = new Set(legal);

		// Egg move changes: the old egg moves go (unless learned another way),
		// the new ones come in, for the whole family.
		const familyRoot = (id: string) => {
			let entry = this.data.Pokedex[id];
			for (let i = 0; entry && i < 6; i++) {
				const base = entry.baseSpecies && toID(entry.baseSpecies) !== toID(entry.name) ?
					this.data.Pokedex[toID(entry.baseSpecies)] : undefined;
				const next = base || (entry.prevo ? this.data.Pokedex[toID(entry.prevo)] : undefined);
				if (!next) break;
				entry = next;
			}
			return entry ? toID(entry.name) : id;
		};
		for (const id of legal) {
			const newEggMoves = EGG_MOVE_CHANGES[familyRoot(id)];
			if (!newEggMoves || !this.data.Pokedex[id]) continue;
			const oldIDs = (PokeRogueData.eggMoves[id] || []).map(toID);
			const newIDs = newEggMoves.map(toID);
			(this.modData('Pokedex', id) as AnyObject).eggMoves = newEggMoves;
			if (!this.data.Learnsets[id]?.learnset) continue;
			const learnset = this.modData('Learnsets', id).learnset as {[moveid: string]: string[]};
			for (const moveid of oldIDs) {
				if (newIDs.includes(moveid) || !learnset[moveid]) continue;
				const kept = learnset[moveid].filter(source => !/^\d+E/.test(source));
				if (kept.length) learnset[moveid] = kept;
				else delete learnset[moveid];
			}
			for (const moveid of newIDs) {
				const sources = learnset[moveid] || [];
				if (!sources.some(source => /^\d+E/.test(source))) learnset[moveid] = [...sources, '9E'];
			}
		}

		// Evolutions can use their pre-evolutions' moves too (Slaking gets
		// Slakoth's Slack Off, Raichu gets Pichu's moves, ...).
		for (const id of legal) {
			if (!this.data.Learnsets[id]?.learnset || !(this.data.Learnsets[id] as AnyObject).pokeRogue) continue;
			// (cosmetic forms with their own move list, like the Vivillon patterns,
			// use their base species' pre-evolution)
			const entry = this.data.Pokedex[id];
			let prevo = entry?.prevo || (entry?.baseSpecies ? this.data.Pokedex[toID(entry.baseSpecies)]?.prevo : undefined);
			for (let i = 0; prevo && i < 3; i++) {
				const prevoID = toID(prevo);
				const prevoMoves = legalSet.has(prevoID) ? this.data.Learnsets[prevoID]?.learnset : undefined;
				for (const moveid in prevoMoves || {}) {
					if (this.data.Learnsets[id].learnset![moveid]) continue;
					this.modData('Learnsets', id).learnset![moveid] = prevoMoves![moveid];
				}
				prevo = this.data.Pokedex[prevoID]?.prevo;
			}
		}

		// Moves only the Pokémon that learn them naturally (level-up, TM...) keep:
		// as a PokéRogue egg move (inherited by evolutions too) they're gone.
		for (const id of legal) {
			const learnset = this.data.Learnsets[id]?.learnset as {[moveid: string]: string[]} | undefined;
			if (!learnset) continue;
			for (const moveid of NATURAL_ONLY_MOVES) {
				const sources = learnset[moveid];
				if (!sources) continue;
				const kept = sources.filter(source => !/^\d+E/.test(source));
				if (kept.length === sources.length) continue;
				const modLearnset = this.modData('Learnsets', id).learnset as {[moveid: string]: string[]};
				if (kept.length) modLearnset[moveid] = kept;
				else delete modLearnset[moveid];
			}
		}

		// Pokémon Champions' move and ability changes (not its move bans), apart
		// from the ones PokéRogue didn't take (KEEP_MAIN_SERIES).
		applyChampionsChanges(this);
		const mainSeries = this.mod('gen9').data;
		for (const table of ['Moves', 'Abilities'] as const) {
			for (const [id, fields] of Object.entries(KEEP_MAIN_SERIES[table])) {
				const entry = this.modData(table, id) as AnyObject;
				const original = mainSeries[table][id] as AnyObject;
				for (const field of fields) {
					if (original[field] === undefined) delete entry[field];
					else entry[field] = original[field];
				}
			}
		}

		// The moves each Pokémon has learnt in any game but not in PokéRogue
		// (all-game-moves.ts, from tools/pokerogue/build-all-game-moves.cjs).
		// Only formats with the "PokeRogue All Moves" rule allow them.
		for (const id in AllGameMoves) {
			const entry = this.data.Learnsets[id] as AnyObject | undefined;
			if (entry?.pokeRogue) entry.allGameMoves = AllGameMoves[id];
		}

		// Every move in a PokéRogue move list is usable (LGPE partner moves,
		// Legends: Z-A moves, ...).
		for (const id in this.data.Learnsets) {
			if (!legalSet.has(id)) continue;
			for (const moveid in this.data.Learnsets[id].learnset || {}) {
				const move = this.modData('Moves', moveid);
				if (move?.isNonstandard) move.isNonstandard = null;
			}
		}

		// PokéRogue's move banlists (move-lists.ts): Metronome, Assist, Sleep
		// Talk, Copycat, Mirror Move, Encore and Instruct can use most signature
		// moves, and Sketch copies everything but itself and Struggle.
		applyPokeRogueMoveLists(this);
	},

	field: {
		// Cloud Nine / Air Lock, as the ability or the passive. Like the core
		// version, one that is ending (switching out) no longer counts.
		suppressingWeather() {
			for (const pokemon of this.battle.getAllActive()) {
				if (!pokemon || pokemon.fainted || pokemon.ignoringAbility()) continue;
				if (pokemon.getAbility().suppressWeather && !pokemon.abilityState.ending) return true;
				for (const innate of pokemon.m.innates || []) {
					const state = pokemon.volatiles['ability:' + innate];
					if (state && !state.ending && this.battle.dex.abilities.get(innate).suppressWeather) return true;
				}
			}
			return false;
		},
	},

	actions: {
		// Champions (see champions-changes.ts)
		...CHAMPIONS_ACTIONS,
		canMegaEvo(pokemon) {
			const item = pokemon.getItem();
			// Max Mushrooms: only the exact species listed can Gigantamax
			// (Urshifu-Rapid-Strike -> Urshifu-Rapid-Strike-Gmax, not Urshifu-Gmax).
			if (item.id === 'maxmushrooms') {
				const species = pokemon.baseSpecies;
				const name = species.isCosmeticForme ? species.baseSpecies : species.name;
				return item.megaStone?.[name] || null;
			}
			return BattleActions.prototype.canMegaEvo.call(this, pokemon);
		},
		// PokéRogue bosses (Boss Battle) aren't knocked out by OHKO moves: those hit
		// them as ordinary 250-power attacks (still with OHKO accuracy, and Sturdy
		// still blocks them, both checked before this). It stays an ordinary hit for
		// the rest of the move, so no "It's a one-hit KO!" if it takes the last bar.
		getDamage(source, target, move, suppressMessages) {
			if (typeof move === 'object' && move.ohko && target.m.bossSegments) {
				move.ohko = false;
				move.basePower = 250;
			}
			return BattleActions.prototype.getDamage.call(this, source, target, move, suppressMessages);
		},
	},

	// Boss Battle: a boss's segments (see the PokeRogue Boss Battle Mod rule).
	// Pokemon.damage holds a hit at the end of the current segment; the
	// segments it cleared break (with their stat boosts) right after the damage
	// shows, as in PokéRogue.
	// A 2v1 Boss Battle's empty seat (rulesets.ts) has nothing left from the
	// start, so it has nothing to pick at Team Preview either.
	getRequests(type) {
		const requests: import('../../../sim/side').ChoiceRequest[] =
			Object.getPrototypeOf(this).getRequests.call(this, type);
		if (type === 'teampreview') {
			for (const [i, side] of this.sides.entries()) {
				if (!side.pokemonLeft) requests[i] = { wait: true, side: side.getRequestData() };
			}
		}
		return requests;
	},
	// ...and the boss wins alone (a challenger forfeiting makes the empty seat,
	// the challenger's opposite, the winner: that's the boss too).
	win(side) {
		let winner = typeof side === 'string' ? (side ? this.getSide(side) : null) : side;
		if (winner && isBossEmptySeat(winner)) winner = winner.allySide;
		if (!winner?.allySide || !isBossEmptySeat(winner.allySide)) {
			return Object.getPrototypeOf(this).win.call(this, winner);
		}
		if (this.ended) return false;
		this.winner = winner.name;
		this.add('');
		this.add('win', winner.name);
		this.ended = true;
		this.requestState = '';
		for (const s of this.sides) s.activeRequest = null;
		return true;
	},
	spreadDamage(damage, targetArray, source, effect, instafaint) {
		const result = Object.getPrototypeOf(this).spreadDamage.call(this, damage, targetArray, source, effect, instafaint);
		for (const target of targetArray || []) {
			if (target && typeof target === 'object' && target.m.bossBreakTo !== undefined) {
				const to = target.m.bossBreakTo;
				delete target.m.bossBreakTo;
				if (target.hp > 0) breakBossSegments(this, target, to);
			}
		}
		return result;
	},
	directDamage(damage, target, source, effect) {
		const result = Object.getPrototypeOf(this).directDamage.call(this, damage, target, source, effect);
		const pokemon = target || this.event?.target;
		if (pokemon && pokemon.m.bossBreakTo !== undefined) {
			const to = pokemon.m.bossBreakTo;
			delete pokemon.m.bossBreakTo;
			if (pokemon.hp > 0) breakBossSegments(this, pokemon, to);
		}
		return result;
	},

	pokemon: {
		// Boss Battle: PokéRogue's EnemyPokemon.damage for bosses
		damage(d, source, effect) {
			if (!this.m.bossSegments || !this.hp || isNaN(d) || d <= 0) {
				return Pokemon.prototype.damage.call(this, d, source, effect);
			}
			d = Math.max(1, this.battle.trunc(d));
			const segmentSize = this.maxhp / this.m.bossSegments;
			const ignoreSegments = bossIgnoresSegments(this, source ?? null, effect ?? null);
			let cleared = this.m.bossSegmentIndex + 1;
			if (!ignoreSegments) {
				[d, cleared] = bossSegmentDamage(d, this.hp, segmentSize, 0, this.m.bossSegmentIndex);
			}
			const dealt = Pokemon.prototype.damage.call(this, d, source, effect);
			if (ignoreSegments) cleared = Math.ceil(this.hp / segmentSize);
			if (cleared <= this.m.bossSegmentIndex) {
				this.m.bossBreakTo = Math.min(cleared, this.m.bossBreakTo ?? cleared);
			}
			return dealt;
		},
		ignoringAbility() {
			if (this.battle.gen >= 5 && !this.isActive) return true;
			// Certain Abilities won't activate while Transformed, even if they ordinarily couldn't be suppressed (e.g. Disguise)
			if (this.getAbility().flags['notransform'] && this.transformed) return true;
			if (this.getAbility().flags['cantsuppress']) return false;
			if (this.volatiles['gastroacid']) return true;
			return neutralizedByFoe(this);
		},
		hasAbility: PokebilitiesScripts.pokemon!.hasAbility,
		// Champions: no Trick Room speed underflow (see champions-changes.ts)
		...CHAMPIONS_POKEMON,
		// Champions: Rage Fist's counter resets when the Pokémon switches out.
		clearVolatile(includeSwitchFlags) {
			Pokemon.prototype.clearVolatile.call(this, includeSwitchFlags);
			this.timesAttacked = 0;
		},
		// Transform / Imposter copy the target's passive along with its ability,
		// except for Ditto, which keeps only its own passive (Adaptability).
		transformInto(pokemon, effect) {
			// A Pokémon Terastallized into the Stellar type can Transform, as in
			// PokéRogue (the core check refuses it; Ogerpon and Terapagos still can't).
			const stellar = this.terastallized === 'Stellar' && !['Ogerpon', 'Terapagos'].includes(this.species.baseSpecies);
			if (stellar) this.terastallized = undefined;
			let transformed;
			try {
				transformed = Pokemon.prototype.transformInto.call(this, pokemon, effect || undefined);
			} finally {
				if (stellar) this.terastallized = 'Stellar';
			}
			if (transformed && stellar) {
				this.knownType = true;
				this.apparentType = 'Stellar';
			}
			if (transformed) {
				const isDitto = this.baseSpecies.baseSpecies === 'Ditto';
				// (none when it copied that same ability: then it's already its ability)
				const keep = isDitto && this.m.passiveOn !== false && this.m.passive !== this.ability ? this.m.passive : null;
				for (const innate of this.m.innates || []) {
					if (innate === keep) continue;
					this.removeVolatile('ability:' + innate);
					this.battle.add('-end', this, this.battle.dex.abilities.get(innate).name, '[silent]');
				}
				if (isDitto) {
					this.m.innates = keep ? [keep] : [];
				} else {
					this.m.innates = [...(pokemon.m.innates || [])];
					this.m.passive = pokemon.m.passive;
				}
				for (const innate of this.m.innates) {
					if (this.volatiles['ability:' + innate]) continue; // (Ditto's kept passive)
					this.battle.add('-start', this, this.battle.dex.abilities.get(innate).name, '[silent]');
					this.addVolatile('ability:' + innate, this);
				}
			}
			return transformed;
		},

		// Ability Randomizer: a permanent form change (Mega Evolution, Gigantamax,
		// Primal Reversion...) gets a random ability instead of the form's own, as in
		// PokéRogue, unless it's a form-change ability the Pokémon keeps (Power
		// Construct...). (Picked here, so the form's own ability never starts.)
		setAbility(ability, source, sourceEffect, isFromFormeChange, isTransform) {
			if (isFromFormeChange && !isTransform && this.battle.ruleTable.has('pokerogueabilityrandomizer')) {
				const id = this.battle.toID(typeof ability === 'string' ? ability : ability.id);
				if (!RANDOMIZER_KEPT_ABILITIES.includes(id)) {
					ability = randomizerAbility(this.battle, [this.m.passive]);
					this.m.formeAbility = ability;
				}
			}
			return Pokemon.prototype.setAbility.call(this, ability, source, sourceEffect, isFromFormeChange, isTransform);
		},

		formeChange(speciesId, source, isPermanent, abilitySlot, message) {
			// Innate Disguise / Ice Face must not reset the Pokémon's real ability.
			if (isPermanent && source && ['ability:disguise', 'ability:iceface'].includes(source.id)) {
				const ability = this.ability;
				const changed = Pokemon.prototype.formeChange.call(this, speciesId, source, isPermanent, abilitySlot, message);
				if (changed) {
					this.setAbility(ability, null, null, true);
					this.baseAbility = ability;
				}
				return changed;
			}
			const changed = Pokemon.prototype.formeChange.call(this, speciesId, source, isPermanent, abilitySlot, message);
			// (Ability Randomizer: it keeps its random ability after switching out too)
			if (this.m.formeAbility) {
				this.baseAbility = this.m.formeAbility;
				delete this.m.formeAbility;
			}
			if (changed) updatePassive(this);
			return changed;
		},

		// Tera Shell (Glimmora's passive) works for any Pokémon at full HP,
		// not only Terastal Terapagos.
		runEffectiveness(move) {
			const typeMod = Pokemon.prototype.runEffectiveness.call(this, move);
			if (this.species.name === 'Terapagos-Terastal' || !this.hasAbility('terashell') ||
				this.battle.suppressingAbility(this)) {
				return typeMod;
			}
			// Hazards and status moves are never affected.
			if (move.category === 'Status' || move.id === 'struggle') return typeMod;
			// Every hit of a multi-hit move is resisted once the first one was.
			if (!move.hit || move.hit <= 1) delete this.m.teraShellResisted;
			if (this.m.teraShellResisted) return -1;
			if (!this.runImmunity(move) || typeMod < 0 || this.hp < this.maxhp) return typeMod;
			this.battle.add('-activate', this, 'ability: Tera Shell');
			this.m.teraShellResisted = true;
			return -1;
		},

		// Let the client show the passive: its name, "Off", or nothing if the
		// Pokémon has none. (And a PokeRogue Fusion's second Pokémon.)
		getSwitchRequestData(this: Pokemon, forAlly?: boolean) {
			const entry = Pokemon.prototype.getSwitchRequestData.call(this, forAlly);
			if (this.m.passiveOn) {
				(entry as AnyObject).passive = this.battle.dex.abilities.get(this.m.passive || '').name || '';
			} else {
				(entry as AnyObject).passive = (this.m.chosenPassive || passiveOf(this.species)) ? 'Off' : '';
			}
			// PokeRogue Fusion: the second Pokémon
			if (this.m.fusion) (entry as AnyObject).fusion = this.m.fusion;
			return entry;
		},
	} as ModdedBattlePokemon,
};
