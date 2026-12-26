// Data files may only import types (see test/sim/data.js), so these
// helpers read the PokéRogue info that scripts.ts init() puts on species.
import type { RuleTable } from '../../../sim/dex-formats';
import type { SecondaryEffect } from '../../../sim/dex-moves';

/** The passive ability name of a species (or form), or null. */
export function passiveOf(species: Species): string | null {
	const data = species as AnyObject;
	return data.cosmeticPassives?.[species.id] || data.passive || null;
}

/**
 * The passive a Pokémon in battle has now: the Ability Randomizer's random one,
 * the one chosen in the teambuilder ('PokeRogue Custom Passives'), or else its
 * current form's own. (The first two stay the same through form changes.)
 */
export function currentPassiveOf(pokemon: Pokemon): string | null {
	return pokemon.m.randomPassive || pokemon.m.chosenPassive || passiveOf(pokemon.species);
}

/**
 * The passive a set starts the battle with (null if it's switched off or the
 * Pokémon has none): the chosen one where the format has 'PokeRogue Custom
 * Passives', otherwise its species' own.
 */
export function setPassiveOf(dex: ModdedDex, set: PokemonSet, customPassives: boolean): string | null {
	if (set.passive === false) return null;
	if (customPassives && set.passiveAbility) return set.passiveAbility;
	return passiveOf(dex.species.get(set.species));
}

/**
 * A number scripts.ts init() put on a species (starterCost, pokeRogueGen).
 * Battle-only and cosmetic forms without their own use their base form's.
 */
function pokeRogueNumber(species: Species, dex: ModdedDex, key: 'starterCost' | 'pokeRogueGen'): number | undefined {
	let current: Species | null = species;
	for (let i = 0; current && i < 3; i++) {
		const value = (current as AnyObject)[key];
		if (typeof value === 'number') return value;
		const from: string | string[] | undefined = current.battleOnly || current.changesFrom ||
			(current.baseSpecies !== current.name ? current.baseSpecies : undefined);
		const next: Species = dex.species.get(Array.isArray(from) ? from[0] : from || '');
		current = next.exists && next.id !== current.id ? next : null;
	}
	return undefined;
}

/*
 * PokéRogue's randomiser challenges (PokeRogue Moveset Randomizer / Ability
 * Randomizer): what they hand out. (Exported for scripts.ts, which re-rolls a
 * Mega Evolution's ability.)
 */
const RANDOMIZER_EXCLUDED_MOVES = ['struggle', 'splash', 'holdhands'];
/** Form-changing and negative abilities, and Commander: PokéRogue never hands these out. */
export const RANDOMIZER_EXCLUDED_ABILITIES = [
	'disguise', 'forecast', 'gulpmissile', 'hungerswitch', 'iceface', 'multitype', 'powerconstruct', 'rkssystem',
	'schooling', 'shieldsdown', 'stancechange', 'terashift', 'zenmode', 'zerotohero',
	'defeatist', 'klutz', 'normalize', 'slowstart', 'stall', 'truant', 'wimpout',
	'commander',
];
/** A Pokémon keeps these (its own form-change abilities) as its ability (passives are always random). */
export const RANDOMIZER_KEPT_ABILITIES = [
	'battlebond', 'disguise', 'iceface', 'powerconstruct', 'schooling', 'shieldsdown', 'teraformzero', 'terashell',
	'terashift', 'zerotohero',
];
/** Every move the Moveset Randomizer can hand out under these rules (nothing the format bans). */
export function randomizerMovePool(dex: ModdedDex, ruleTable: RuleTable): ID[] {
	return dex.moves.all().filter(move =>
		!move.isZ && !move.isMax && !(move as AnyObject).realMove && (!move.isNonstandard || move.isNonstandard === 'Past') &&
		!RANDOMIZER_EXCLUDED_MOVES.includes(move.id) && !ruleTable.isBanned('move:' + move.id) &&
		!(move.ohko && ruleTable.has('ohkoclause'))
	).map(move => move.id);
}
/** Four different random moves from the pool, at least one of them an attack (as in PokéRogue). */
export function randomMoveset(
	dex: ModdedDex, pool: ID[], prng: { sample<T>(items: readonly T[]): T, random(n: number): number }
): ID[] {
	const moves: ID[] = [];
	while (moves.length < 4) {
		const id = prng.sample(pool);
		if (!moves.includes(id)) moves.push(id);
	}
	if (moves.every(id => dex.moves.get(id).category === 'Status')) {
		const attacks = pool.filter(id => dex.moves.get(id).category !== 'Status');
		let attack = prng.sample(attacks);
		while (moves.includes(attack)) attack = prng.sample(attacks);
		moves[prng.random(4)] = attack;
	}
	return moves;
}
function randomizerMoves(battle: Battle): ID[] {
	const cached = (battle as AnyObject).pokeRogueRandomizerMoves;
	if (cached) return cached;
	const moves = randomizerMovePool(battle.dex, battle.ruleTable);
	(battle as AnyObject).pokeRogueRandomizerMoves = moves;
	return moves;
}
/** A random ability the Ability Randomizer can hand out in this battle (nothing the format bans), not one of `not`. */
export function randomizerAbility(battle: Battle, not: (string | undefined)[] = []): ID {
	let abilities: ID[] = (battle as AnyObject).pokeRogueRandomizerAbilities;
	if (!abilities) {
		const ruleTable = battle.ruleTable;
		abilities = battle.dex.abilities.all().filter(ability =>
			ability.num > 0 && (!ability.isNonstandard || ability.isNonstandard === 'Past') &&
			!RANDOMIZER_EXCLUDED_ABILITIES.includes(ability.id) && !ruleTable.isBanned('ability:' + ability.id)
		).map(ability => ability.id);
		(battle as AnyObject).pokeRogueRandomizerAbilities = abilities;
	}
	const choices = abilities.filter(id => !not.includes(id));
	return battle.sample(choices.length ? choices : abilities);
}

/** The PokéRogue move list entry a species uses (battle-only forms use their base form's). */
function pokeRogueLearnsetEntry(species: Species, dex: ModdedDex): AnyObject | null {
	let current: Species | null = species;
	for (let i = 0; current && i < 3; i++) {
		const data = dex.data.Learnsets[current.id] as AnyObject | undefined;
		if (data?.pokeRogue && data.learnset) return data;
		const from: string | string[] | undefined = current.battleOnly || current.changesFrom ||
			(current.isCosmeticForme ? current.baseSpecies : undefined);
		const next: Species = dex.species.get(Array.isArray(from) ? from[0] : from || '');
		current = next.exists && next.id !== current.id ? next : null;
	}
	return null;
}

/** The PokéRogue move list a species uses. */
function pokeRogueLearnset(species: Species, dex: ModdedDex): {[moveid: string]: string[]} | null {
	return pokeRogueLearnsetEntry(species, dex)?.learnset || null;
}

const NO_MOVES: ReadonlySet<string> = new Set();
/**
 * The moves a species has learnt in any game that aren't in its PokéRogue
 * move list (scripts.ts puts them on the move list entry).
 */
function allGameMoves(species: Species, dex: ModdedDex): ReadonlySet<string> {
	const entry = pokeRogueLearnsetEntry(species, dex);
	if (!entry?.allGameMoves) return NO_MOVES;
	if (!entry.allGameMovesSet) entry.allGameMovesSet = new Set(entry.allGameMoves.split(' '));
	return entry.allGameMovesSet;
}

/**
 * Is a foe's Neutralizing Gas switching this Pokémon's passive off? (Same
 * check as neutralizedByFoe in scripts.ts, which data files can't import.)
 */
function neutralizedByFoe(pokemon: Pokemon) {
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

/** Every form a set can end up in during a battle (for passive bans). */
function reachableFormes(this: TeamValidator, set: PokemonSet, species: Species, tierSpecies: Species) {
	const dex = this.dex;
	const item = dex.items.get(set.item);
	const formes = [{species, ability: set.ability}];
	if (tierSpecies !== species) formes.push({species: tierSpecies, ability: tierSpecies.abilities[0]});

	const base = dex.species.get(species.baseSpecies);
	for (const name of base.otherFormes || []) {
		const forme = dex.species.get(name);
		if (!forme.battleOnly || forme.id === tierSpecies.id) continue;
		const from = Array.isArray(forme.battleOnly) ? forme.battleOnly : [forme.battleOnly];
		if (!from.includes(species.name)) continue;
		// Item forms (Megas, Primals, Gigantamax...) only count with their item.
		if (forme.requiredItems && !forme.requiredItems.map(dex.toID).includes(item.id)) continue;
		// Mega Rayquaza is only reachable with Dragon Ascent.
		if (forme.requiredMove && !set.moves.map(dex.toID).includes(dex.toID(forme.requiredMove))) continue;
		formes.push({species: forme, ability: forme.abilities[0]});
	}
	return formes;
}

// ---------------------------------------------------
// Passives (PokeRogue Mod, and the PokeRogue Passives rule for formats built
// on other data: PokeRogue Champions)
// ---------------------------------------------------

/** Does the format ban this passive (as an ability, or as "Pokemon + Ability") on this form? */
function passiveBanned(
	validator: TeamValidator, setHas: {[id: string]: true}, forme: {species: Species, ability: string}, passiveID: string
) {
	const dex = validator.dex;
	if (validator.ruleTable.check(passiveID)) return true;
	// "Pokemon + Ability" bans apply to the passive too.
	return validator.ruleTable.complexBans.some(([, , limit, bans]) => !limit && bans.includes(passiveID) &&
		bans.every(ban => ban === passiveID ||
			ban === 'pokemon:' + forme.species.id ||
			ban === 'basepokemon:' + dex.toID(forme.species.baseSpecies) ||
			(!ban.startsWith('pokemon:') && !ban.startsWith('basepokemon:') && !ban.startsWith('ability:') &&
				setHas[ban])));
}

/**
 * A Pokémon's own passive (not one chosen in the teambuilder) that the format
 * bans has to be switched off in the teambuilder.
 */
function ownPassiveProblems(
	validator: TeamValidator, set: PokemonSet, setHas: {[id: string]: true}, species: Species
): string[] {
	if (set.passive === false || set.passiveAbility) return [];
	// PokeRogue Own Abilities (the AAA formats): a Pokémon can keep its own passive, even a banned one.
	if (validator.ruleTable.has('pokerogueownabilities')) return [];
	const dex = validator.dex;
	const {tierSpecies} = validator.getValidationSpecies(set);
	for (const forme of reachableFormes.call(validator, set, species, tierSpecies)) {
		const passive = passiveOf(forme.species);
		if (!passive || dex.toID(passive) === dex.toID(forme.ability)) continue;
		if (passiveBanned(validator, setHas, forme, 'ability:' + dex.toID(passive))) {
			return [`${forme.species.name}'s Passive ${dex.abilities.get(passive).name} is banned`];
		}
	}
	return [];
}

/** At the start of the battle: the passive this Pokémon has (if it's on). */
function setUpPassive(battle: Battle, pokemon: Pokemon) {
	pokemon.m.passiveOn = pokemon.set.passive !== false && !battle.ruleTable.has('pokeroguenopassives');
	pokemon.m.innates = [];
	// PokeRogue Custom Passives: the passive chosen in the teambuilder, whatever form it's in
	if (pokemon.set.passiveAbility && battle.ruleTable.has('pokeroguecustompassives')) {
		pokemon.m.chosenPassive = battle.toID(pokemon.set.passiveAbility);
	}
	if (!pokemon.m.passiveOn) return;
	const passive = currentPassiveOf(pokemon);
	if (!passive) return;
	pokemon.m.passive = battle.toID(passive);
	if (pokemon.m.passive !== pokemon.ability) pokemon.m.innates = [pokemon.m.passive];
}

/** The passive in battle: an innate ability (a volatile) while the Pokémon is in. */
const PASSIVE_EVENTS: Partial<import('../../../sim/dex-formats').FormatData> = {
	onBeforeSwitchIn(pokemon) {
		// (clears a passive copied by Transform last time it was in)
		if (!pokemon.m.passiveOn) {
			pokemon.m.innates = [];
			return;
		}
		// The passive follows the current form (it may have changed while
		// switched out, e.g. Mega Evolution is permanent), unless it was chosen
		// in the teambuilder or the Ability Randomizer gave it a random one.
		const passive = currentPassiveOf(pokemon);
		if (passive) pokemon.m.passive = this.toID(passive);
		pokemon.m.innates = pokemon.m.passive && pokemon.m.passive !== pokemon.ability ? [pokemon.m.passive] : [];
		const gassed = neutralizedByFoe(pokemon);
		for (const innate of pokemon.m.innates) {
			if (pokemon.hasAbility(innate)) continue;
			// (a foe's Neutralizing Gas keeps it off until the gas goes away)
			if (gassed && !this.dex.abilities.get(innate).flags['cantsuppress']) continue;
			const effect = 'ability:' + innate;
			pokemon.volatiles[effect] = this.initEffectState({id: effect, target: pokemon});
		}
	},
	onSwitchInPriority: 101,
	onSwitchIn(pokemon) {
		// Behind an Illusion, show the passive of the Pokémon it looks like
		// (the real one is shown when the Illusion breaks).
		const shown = pokemon.illusion || pokemon;
		const innates: ID[] = pokemon.illusion ?
			(shown.m.passiveOn && shown.m.passive ? [shown.m.passive] : []) :
			// (not a passive a foe's Neutralizing Gas is keeping off)
			(pokemon.m.innates || []).filter((innate: ID) => pokemon.volatiles['ability:' + innate]);
		for (const innate of innates) {
			// (named after the ability, so every client shows it as that ability's name)
			this.add('-start', pokemon, this.dex.abilities.get(innate).name, '[silent]');
		}
	},
	onSwitchOut(pokemon) {
		delete pokemon.m.teraShellResisted;
		for (const innate of Object.keys(pokemon.volatiles).filter(i => i.startsWith('ability:'))) {
			pokemon.removeVolatile(innate);
		}
	},
	onFaint(pokemon) {
		for (const innate of Object.keys(pokemon.volatiles).filter(i => i.startsWith('ability:'))) {
			const innateEffect = this.dex.conditions.get(innate) as Effect;
			this.singleEvent('End', innateEffect, null, pokemon);
		}
	},
	// Battle Bond on anything but Greninja (Charizard, Infernape as a
	// passive), as in PokéRogue: +1 Atk / Sp. Atk / Spe when it KOs a foe
	// with a move, once each time it's sent in, and it can't be suppressed.
	// (Greninja's form change is the ability's, see abilities.ts.)
	onAfterFaint(length, target, source, effect) {
		if (!source || effect?.effectType !== 'Move') return;
		if (!source.hp || source.transformed || !source.side.foePokemonLeft()) return;
		if (source.baseSpecies.baseSpecies === 'Greninja') return;
		// (its own ability, its passive, or shared by its team in Chaos)
		if (source.ability !== 'battlebond' && !source.m.innates?.includes('battlebond') &&
			!source.volatiles['ability:battlebond']) return;
		if (source.m.battleBondSwitchIn === source.previouslySwitchedIn) return;
		source.m.battleBondSwitchIn = source.previouslySwitchedIn;
		this.boost({atk: 1, spa: 1, spe: 1}, source, source, this.dex.abilities.get('battlebond'));
	},
};

// ---------------------------------------------------
// PokeRogue Fusion (PokéRogue's DNA Splicers)
// ---------------------------------------------------

/**
 * Abilities that do nothing on a fused Pokémon in PokéRogue (its
 * NoFusionAbilityAbAttr): form-changing abilities. As the fusion's ability
 * they're not allowed; as the first Pokémon's passive, the passive is lost.
 */
export const NO_FUSION_ABILITIES = new Set([
	'disguise', 'flowergift', 'forecast', 'gulpmissile', 'hungerswitch', 'iceface', 'multitype', 'powerconstruct',
	'rkssystem', 'schooling', 'shieldsdown', 'stancechange', 'terashift', 'zenmode', 'zerotohero',
]);

/**
 * The forms that can't be a fusion's second Pokémon: Mega Evolutions, Primal
 * forms and Gigantamax forms (the ones PokéRogue's Mega Bracelet and Dynamax
 * Band unlock). Any other form can, including ones only reached in battle
 * (Zacian-Crowned, Palafin-Hero, Aegislash-Blade...).
 */
export function isUnfusableForm(species: Species) {
	return !!(species.isMega || species.isPrimal || species.forme.includes('Mega') ||
		species.name.endsWith('-Gmax'));
}

/**
 * A fusion's types, as PokéRogue works them out: the first Pokémon's primary
 * type, then the second Pokémon's secondary type, or its primary type if it has
 * no secondary type or that one matches the first type. If neither is new, the
 * first Pokémon keeps its own secondary type.
 */
export function fusedTypes(first: Species, second: Species): string[] {
	const firstType = first.types[0];
	let secondType: string | undefined = first.types[1];
	const [fusionType1, fusionType2] = second.types;
	if (fusionType2 && fusionType2 !== firstType) {
		secondType = fusionType2;
	} else if (fusionType1 !== firstType) {
		secondType = fusionType1;
	}
	return secondType && secondType !== firstType ? [firstType, secondType] : [firstType];
}

/**
 * The first Pokémon (in its current form) fused with the second: its name,
 * sprite, weight and passive stay; the types are fusedTypes(); each base stat is
 * the average of the two (rounded up); the ability is the second Pokémon's. With
 * Wonder Guard it has 1 HP, as in PokéRogue.
 * `ability` is the one the set picked (forme changes like Mega Evolution keep
 * it, as a fusion's ability always comes from the second Pokémon).
 */
export function fuseSpecies(dex: ModdedDex, first: Species, second: Species, ability?: string): Species {
	const fused = dex.deepClone(first) as AnyObject;
	fused.fusion = second.name;
	fused.types = fusedTypes(first, second);
	let bst = 0;
	for (const stat of Object.keys(fused.baseStats) as StatID[]) {
		fused.baseStats[stat] = Math.ceil((first.baseStats[stat] + second.baseStats[stat]) / 2);
		bst += fused.baseStats[stat];
	}
	fused.bst = bst;
	fused.abilities = ability ? {0: ability} : {...second.abilities};
	// PokéRogue's 1 HP comes from Wonder Guard, not from being Shedinja: a fusion
	// with Wonder Guard (from Shedinja) has 1 HP, and Shedinja fused with
	// something else has the fusion's HP.
	delete fused.maxHP;
	if (ability && dex.toID(ability) === 'wonderguard') fused.maxHP = 1;
	// A form-changing passive does nothing on a fusion.
	const passive = passiveOf(first);
	if (passive && NO_FUSION_ABILITIES.has(dex.toID(passive))) {
		delete fused.passive;
		delete fused.cosmeticPassives;
	}
	return fused as Species;
}

/*
 * PokéRogue boss battles: a boss's HP is split into segments ("shields") by
 * the bars on its HP bar. These follow PokéRogue's own code (src/field/pokemon.ts
 * EnemyPokemon.damage / handleBossSegmentCleared, src/utils/damage.ts
 * calculateBossSegmentDamage, BattleScene.getEncounterBossSegments).
 */

/** How many segments a boss gets: 2, +1 at level 100 or above, +1 at 670+ base stats (there are no waves here). */
export function bossSegmentsFor(level: number, species: Species) {
	return 2 + (level >= 100 ? 1 : 0) + (species.bst >= 670 ? 1 : 0);
}

/**
 * Boss Battle's bars, by base stat total, so weaker bosses get more and every
 * boss is about as hard to beat. 1v1: 5.4 x (600 / BST)^2, rounded, from 2 to
 * 16 (BST 430: 10, 490: 8, 550: 6, 610: 5), and 2 at BST 670 or more. 2v1
 * (multi): 2 more, or 3 more under BST 520, and 1 at BST 670 or more (two
 * challengers make the bars count for less, and the 2v1 boss's vitamins and
 * tokens count for more with a legendary's stats).
 * Fitted to simulated battles (the same simple AI on both sides, strong
 * level-100 sets): the number of bars at which challengers win about 40%
 * against bosses in each BST band. (PokéRogue's own count is bossSegmentsFor.)
 */
export function bossBattleBarsFor(species: Species, multi = false) {
	if (species.bst >= 670) return multi ? 1 : 2;
	const bars = Math.round(5.4 * (600 / species.bst) ** 2);
	const extra = multi ? (species.bst < 520 ? 3 : 2) : 0;
	return Math.max(2, Math.min(16, bars)) + extra;
}

/**
 * How much of `damage` gets through, and which segment it clears down to
 * (PokéRogue's calculateBossSegmentDamage). A hit stops at the end of the
 * current segment; it clears more than one only if what's left over is at
 * least a segment's HP times 2, 4, 8...
 */
export function bossSegmentDamage(
	damage: number, currentHp: number, segmentHp: number, minSegmentIndex: number, currentSegmentIndex: number
): [number, number] {
	const segmentIndex = currentSegmentIndex;
	if (segmentIndex <= 0) return [damage, 1];
	const segmentThreshold = segmentHp * segmentIndex;
	const remainingSegmentHp = currentHp - Math.round(segmentThreshold);
	const leftoverDamage = damage - remainingSegmentHp;
	if (leftoverDamage < 0) return [damage, segmentIndex + 1];
	if (leftoverDamage === 0) return [damage, segmentIndex];
	const segmentsBypassed = Math.min(
		Math.max(Math.floor(Math.log2(leftoverDamage / segmentHp)), 0), segmentIndex - minSegmentIndex
	);
	const adjustedDamage = Math.max(Math.floor(currentHp - segmentThreshold + segmentHp * segmentsBypassed), 1);
	return [adjustedDamage, segmentIndex - segmentsBypassed];
}

/**
 * Damage that goes past a boss's segments (PokéRogue's `ignoreSegments`):
 * weather (Sandstorm, Hail), and some of what a boss does to itself: recoil,
 * Mind Blown / Steel Beam / Chloroblast, Substitute and Shed Tail, Ghost-type
 * Curse, Disguise breaking, and Life Orb (not in PokéRogue; treated as recoil).
 * Belly Drum goes past them too here (in PokéRogue it stops at the next one).
 * Afterwards, every segment it went past still breaks.
 * Everything else stops at the next segment, as in PokéRogue: attacks, poison,
 * burn, hazards, Leech Seed, confusion, crash damage (High Jump Kick...), and
 * Fillet Away / Clangorous Soul.
 */
const SELF_DAMAGE_PAST_SEGMENTS = [
	'recoil', 'strugglerecoil', 'mindblown', 'steelbeam', 'chloroblast', 'substitute', 'shedtail', 'lifeorb',
	'bellydrum',
];
export function bossIgnoresSegments(target: Pokemon, source: Pokemon | null, effect: Effect | null) {
	if (!effect) return false;
	if (effect.effectType === 'Weather') return true;
	if (source !== target) return false;
	// the HP the Curse move costs (not the curse put on it by a Ghost)
	if (effect.id === 'curse') return effect.effectType === 'Move';
	// Disguise breaking: Showdown passes the busted forme as the effect
	if (effect.effectType === 'Pokemon') return effect.id.startsWith('mimikyubusted');
	return SELF_DAMAGE_PAST_SEGMENTS.includes(effect.id);
}

/**
 * Breaks a boss's segments down to `segmentIndex` (0: none left), raising a
 * random stat for each (PokéRogue's handleBossSegmentCleared): +1, or +2 for
 * the last segment of a boss with 3 or more, and the last two of one with 5 or
 * more. The stat is picked weighted by its value, among those not at +6.
 * Abilities don't change it (no Contrary or Simple), as in PokéRogue.
 */
export function breakBossSegments(battle: Battle, pokemon: Pokemon, segmentIndex: number) {
	const stats = ['atk', 'def', 'spa', 'spd', 'spe'] as const;
	const changes: {stat: typeof stats[number], stages: number}[] = [];
	let doStatBoost = true;
	while (pokemon.m.bossSegmentIndex > 0 && segmentIndex - 1 < pokemon.m.bossSegmentIndex) {
		pokemon.m.bossSegmentIndex--;
		if (!doStatBoost) continue;
		const weights = stats.map(stat => {
			const pending = changes.filter(c => c.stat === stat).reduce((total, c) => total + c.stages, 0);
			return pokemon.boosts[stat] + pending < 6 ? pokemon.storedStats[stat] : 0;
		});
		const totalWeight = weights.reduce((a, b) => a + b, 0);
		if (!totalWeight) {
			doStatBoost = false;
			continue;
		}
		let stages = 1;
		if (pokemon.m.bossSegments >= 3 && pokemon.m.bossSegmentIndex === 0) stages++;
		if (pokemon.m.bossSegments >= 5 && pokemon.m.bossSegmentIndex === 1) stages++;
		const roll = battle.random(totalWeight);
		let soFar = 0;
		const stat = stats.find((s, i) => roll < (soFar += weights[i]))!;
		changes.push({stat, stages});
	}
	for (const {stat, stages} of changes) {
		const delta = pokemon.boostBy({[stat]: stages});
		if (delta) battle.add('-boost', pokemon, stat, delta);
	}
	battle.add('-bossbar', pokemon, pokemon.m.bossSegments, pokemon.m.bossSegmentIndex);
}

/**
 * What a boss gets on top of its bars, as PokéRogue strengthens its bosses:
 * - vitamins (HP Up, Protein, Iron, Calcium, Zinc, Carbos): +10% to that base
 *   stat each, but no more of one than the stat's IV (BaseStatModifier);
 * - enemy tokens: a Damage Token multiplies the damage it deals by 1.05, a
 *   Protection Token the damage it takes by 0.975, and a Recovery Token heals
 *   2% of its max HP at the end of every turn, never to full.
 * A 2v1 boss faces two attackers a turn, so it gets much more. (Measured with
 * both sides picking their most damaging moves, random sets at level 100 and
 * 600+ base stat bosses: the 1v1 boss went from winning 31% to 73%, the 2v1
 * boss from 0% to 61%.)
 */
// Tuned by simulation (both sides playing the same simple AI with strong level-100
// random-battle sets, ~1000 battles each) so challengers win about 40% of the time.
export const BOSS_BUFFS = {
	// (bstBars: bars by BST, bossBattleBarsFor, plus extraBars)
	singles: {
		bstBars: true,
		vitamins: 1, damageTokens: 1, protectionTokens: 1, recoveryTokens: 1, extraBars: 0,
		fullHealTokens: 2, endureTokens: 2, poisonTokens: 1, burnTokens: 1, paralysisTokens: 1,
	},
	multi: {
		bstBars: true,
		vitamins: 6, damageTokens: 9, protectionTokens: 7, recoveryTokens: 4, extraBars: 0,
		fullHealTokens: 5, endureTokens: 5, poisonTokens: 2, burnTokens: 2, paralysisTokens: 2,
	},
};
/**
 * A boss's status tokens (PokéRogue's EnemyAttackStatusEffectChanceModifier):
 * each of its attacks that hits has, per token, this % chance to give the
 * target that status (tried in a random order, until one sticks).
 */
const BOSS_STATUS_TOKENS = [
	['poisonTokens', 'psn', 5, 'Poison Token'],
	['burnTokens', 'brn', 5, 'Burn Token'],
	['paralysisTokens', 'par', 2.5, 'Paralysis Token'],
] as const;
/** Volatiles a boss can't get: it can't flinch or be locked into, or out of, its moves, and its abilities stay. */
const BOSS_IMMUNE_VOLATILES = ['flinch', 'encore', 'disable', 'torment', 'gastroacid'];
/** Abilities that would replace a boss's ability when it makes contact with them */
const ABILITY_CHANGING_ABILITIES = ['mummy', 'lingeringaroma', 'wanderingspirit'];

/**
 * [Gen 9] PokeRogue Boss Battle 2v1 is a multi battle in which the boss fights
 * without an ally: the server puts this stand-in in the boss's ally's seat.
 * MissingNo. (which no team can have) never comes out, picks nothing at Team
 * Preview and isn't shown; that side starts with nothing left.
 */
export const BOSS_EMPTY_SEAT_TEAM = 'MissingNo.|||No Ability|splash|||||||';
export const BOSS_EMPTY_SEAT_NAME = 'Empty seat';
/**
 * PokeRogue Boss Battle: a Boss team has exactly this many Pokémon, and picks
 * 1 of them at Team Preview to be the boss; a Challenger team has more (up to
 * 6), and picks 3.
 */
export const BOSS_TEAM_SIZE = 3;
export function isBossEmptySeat(side: Side | null | undefined) {
	return !!side && side.pokemon.length === 1 && side.pokemon[0].species.id === 'missingno';
}
/**
 * For the server, when a 2v1 Boss Battle is made: the seats left empty, from
 * the first two players' (packed) teams. The one with BOSS_TEAM_SIZE Pokémon is
 * the boss, and its ally's seat is empty (p1's ally is p3, p2's is p4). Without
 * exactly one boss, both other seats are left empty, and the battle ends in a
 * tie right away, saying why.
 */
export function bossBattleEmptySeats(teams: (string | null | undefined)[]): SideID[] {
	const sizes = [teams[0], teams[1]].map(team => (team ? team.split(']').length : 0));
	if (sizes[0] === BOSS_TEAM_SIZE && sizes[1] !== BOSS_TEAM_SIZE) return ['p3'];
	if (sizes[1] === BOSS_TEAM_SIZE && sizes[0] !== BOSS_TEAM_SIZE) return ['p4'];
	return ['p3', 'p4'];
}

/**
 * PokéRogue's biomes, for the moves that depend on where the battle takes
 * place (PokéRogue's NaturePowerAttr, CopyBiomeTypeAttr and SecretPowerAttr).
 * The 'PokeRogue Mod' rule picks one at random for each battle, announces it
 * and keeps it in battle.formatData.pokeRogueBiome, where Nature Power,
 * Camouflage and Secret Power (moves.ts) read it. A terrain takes precedence
 * over the biome. The ids match the client's backgrounds
 * (sprites-custom/arenas/<id>.png), so it shows the battle's biome.
 */
export interface PokeRogueBiome {
	id: string;
	name: string;
	/** The move Nature Power turns into */
	naturePower: string;
	/** The type Camouflage gives the user */
	camouflage: string;
	/** Secret Power's 30% secondary effect */
	secretPower: SecondaryEffect;
	/** ...in words, "Secret Power can <secretPowerText>" */
	secretPowerText: string;
}

const SLEEP = ['cause sleep', {status: 'slp'}] as const;
const PARALYSIS = ['cause paralysis', {status: 'par'}] as const;
const FREEZE = ['freeze', {status: 'frz'}] as const;
const BURN = ['burn', {status: 'brn'}] as const;
const FLINCH = ['cause flinching', {volatileStatus: 'flinch'}] as const;
const SPEED = ['lower Speed', {boosts: {spe: -1}}] as const;
const SPECIAL_ATTACK = ['lower Sp. Atk', {boosts: {spa: -1}}] as const;
const ATTACK = ['lower Attack', {boosts: {atk: -1}}] as const;
const DEFENSE = ['lower Defense', {boosts: {def: -1}}] as const;
const ACCURACY = ['lower accuracy', {boosts: {accuracy: -1}}] as const;

const BIOMES: [id: string, name: string, naturePower: string, camouflage: string,
	secretPower: readonly [string, SecondaryEffect]][] = [
	['town', "Town", 'round', 'Normal', PARALYSIS],
	['plains', "Plains", 'silverwind', 'Normal', SLEEP],
	['grass', "Grass", 'grassknot', 'Grass', SLEEP],
	['tallgrass', "Tall Grass", 'pollenpuff', 'Grass', SLEEP],
	['metropolis', "Metropolis", 'triattack', 'Normal', PARALYSIS],
	['forest', "Forest", 'bugbuzz', 'Bug', SLEEP],
	['sea', "Sea", 'hydropump', 'Water', ATTACK],
	['swamp', "Swamp", 'mudbomb', 'Poison', SPEED],
	['beach', "Beach", 'scald', 'Water', ACCURACY],
	['lake', "Lake", 'bubblebeam', 'Water', ATTACK],
	['seabed', "Seabed", 'brine', 'Water', ATTACK],
	['mountain', "Mountain", 'airslash', 'Flying', SPEED],
	['badlands', "Badlands", 'earthpower', 'Ground', ACCURACY],
	['cave', "Cave", 'powergem', 'Rock', FLINCH],
	['desert', "Desert", 'scorchingsands', 'Rock', ACCURACY],
	['icecave', "Ice Cave", 'icebeam', 'Ice', FREEZE],
	['meadow', "Meadow", 'gigadrain', 'Fairy', SLEEP],
	['powerplant', "Power Plant", 'chargebeam', 'Electric', PARALYSIS],
	['volcano', "Volcano", 'lavaplume', 'Fire', BURN],
	['graveyard', "Graveyard", 'shadowball', 'Ghost', FLINCH],
	['dojo', "Dojo", 'focusblast', 'Fighting', PARALYSIS],
	['factory', "Factory", 'flashcannon', 'Steel', PARALYSIS],
	['ruins', "Ruins", 'ancientpower', 'Psychic', SPEED],
	['wasteland', "Wasteland", 'dragonpulse', 'Dragon', FLINCH],
	['abyss', "Abyss", 'ominouswind', 'Dark', FLINCH],
	['space', "Space", 'dracometeor', 'Psychic', FLINCH],
	['constructionsite', "Construction Site", 'steelbeam', 'Fighting', ACCURACY],
	['jungle', "Jungle", 'leafstorm', 'Bug', SLEEP],
	['fairycave', "Fairy Cave", 'alluringvoice', 'Fairy', SPECIAL_ATTACK],
	['temple', "Temple", 'extrasensory', 'Ghost', SPEED],
	['slum', "Slum", 'sludgebomb', 'Poison', PARALYSIS],
	['snowyforest', "Snowy Forest", 'frostbreath', 'Ice', FREEZE],
	['island', "Island", 'leaftornado', 'Fairy', ACCURACY],
	['laboratory', "Laboratory", 'zapcannon', 'Steel', PARALYSIS],
	['end', "End", 'eternabeam', 'Dragon', DEFENSE],
];

export const PokeRogueBiomes: {[id: string]: PokeRogueBiome} = Object.fromEntries(BIOMES.map(
	([id, name, naturePower, camouflage, [secretPowerText, secretPower]]) =>
		[id, {id, name, naturePower, camouflage, secretPower, secretPowerText}]
));

/** A Shedinja, or a fusion with Shedinja as either half (PokeRogue Fusion). */
function isShedinja(set: PokemonSet, dex: ModdedDex, ruleTable: RuleTable) {
	if (dex.species.get(set.species).baseSpecies === 'Shedinja') return true;
	return !!set.fusion && ruleTable.has('pokeroguefusionmod') &&
		dex.species.get(set.fusion).baseSpecies === 'Shedinja';
}

export const Rulesets: import('../../../sim/dex-formats').ModdedFormatDataTable = {
	// (a 2v1 Boss Battle's empty seat isn't shown)
	teampreview: {
		inherit: true,
		onTeamPreview() {
			this.add('clearpoke');
			for (const pokemon of this.getAllPokemon()) {
				if (!pokemon.side.pokemonLeft) continue;
				let details = pokemon.details.replace(', shiny', '')
					.replace(/(Zacian|Zamazenta)(?!-Crowned)/g, '$1-*'); // Hacked-in Crowned formes will be revealed
				if (!this.ruleTable.has('speciesrevealclause')) {
					details = details
						.replace(/(Greninja|Gourgeist|Pumpkaboo|Xerneas|Silvally|Urshifu|Dudunsparce)(-[a-zA-Z?-]+)?/g, '$1-*');
				}
				this.add('poke', pokemon.side.id, details, '');
			}
			if (this.ruleTable.has(`teratypepreview`)) {
				for (const side of this.sides) {
					if (!side.pokemonLeft) continue;
					let buf = ``;
					for (const pokemon of side.pokemon) {
						buf += buf ? ` / ` : `raw|${side.name}'s Tera Types:<br />`;
						buf += `<psicon pokemon="${pokemon.species.id}" /><psicon type="${pokemon.teraType}" />`;
					}
					this.add(`${buf}`);
				}
			}
			this.makeRequest('teampreview');
		},
	},
	pokerogueallmoves: {
		effectType: 'ValidatorRule',
		name: 'PokeRogue All Moves',
		desc: "Pok&eacute;mon can also use every move they've learnt in any Pok&eacute;mon game " +
			"(as a pre-evolution too).",
		// The moves: data/mods/pokerogue/all-game-moves.ts. PokeRogue Mod's
		// checkCanLearn allows them when a format has this rule.
	},

	// PokéRogue's challenge modes (the challenge variants in
	// config/pokerogue-formats.ts; Mono Type, Inverse and Flip Stat use
	// Same Type Clause, Inverse Mod and Flipped Mod).
	pokeroguemonogen: {
		effectType: 'ValidatorRule',
		name: 'PokeRogue Mono Gen',
		desc: "All Pok&eacute;mon have to be from the same generation, as Pok&eacute;Rogue counts it: regional " +
			"forms count as their region's generation (Alolan forms Gen 7, Galarian and Hisuian Gen 8, Paldean Gen 9), " +
			"and an evolution as its own (Magmortar is Gen 4).",
		onValidateTeam(team) {
			const byGen = new Map<number, string[]>();
			for (const set of team) {
				const species = this.dex.species.get(set.species);
				const gen = pokeRogueNumber(species, this.dex, 'pokeRogueGen') ?? species.gen;
				const names = byGen.get(gen);
				if (names) names.push(species.name);
				else byGen.set(gen, [species.name]);
			}
			if (byGen.size <= 1) return;
			return [
				`All your Pokémon have to be from the same generation (PokéRogue's Mono Gen challenge). Yours are:`,
				...[...byGen].sort(([a], [b]) => a - b).map(([gen, names]) => `- Gen ${gen}: ${names.join(', ')}`),
			];
		},
	},
	pokeroguebossbattlemod: {
		effectType: 'Rule',
		name: 'PokeRogue Boss Battle Mod',
		desc: "One player is the boss: their team has exactly 3 Pok&eacute;mon, and they pick 1 at Team Preview, which " +
			"battles with Pok&eacute;Rogue's boss bars (shields) and always has its passive. The other player is the " +
			"challenger: a team of 4 to 6, of which they pick 3. In a multi battle (2v1), two challengers face the " +
			"boss, whose ally's seat is empty.",
		onBegin() {
			// who's the boss: the side with BOSS_TEAM_SIZE Pokémon, which picks 1 at Team Preview
			const isBossTeam = (side: Side | null) => side?.pokemon.length === BOSS_TEAM_SIZE && !isBossEmptySeat(side);
			let bossSide: Side | null = null;
			if (this.gameType === 'multi') {
				const emptySeats = this.sides.filter(isBossEmptySeat);
				for (const side of emptySeats) side.pokemonLeft = 0;
				const ally = emptySeats.length === 1 ? emptySeats[0].allySide : null;
				if (isBossTeam(ally) && this.sides.filter(isBossTeam).length === 1) {
					bossSide = ally;
				} else {
					this.add('message', `A 2v1 Boss Battle needs one Boss team (exactly ${BOSS_TEAM_SIZE} Pokémon) to ` +
						"challenge, or be challenged by, a Challenger team (4 to 6), so it ends in a tie.");
					this.tie();
					return;
				}
			} else {
				const bossSides = this.sides.filter(isBossTeam);
				if (bossSides.length !== 1) {
					this.add('message', bossSides.length ?
						`Both teams are Boss teams (exactly ${BOSS_TEAM_SIZE} Pokémon each).` :
						`Neither team is a Boss team (exactly ${BOSS_TEAM_SIZE} Pokémon).`);
					this.add('message', `A Boss Battle needs one Boss team (${BOSS_TEAM_SIZE} Pokémon) and one ` +
						"Challenger team (4 to 6), so it ends in a tie.");
					this.tie();
					return;
				}
				bossSide = bossSides[0];
			}
			bossSide.teamPreviewPick = 1;
		},
		/** The boss, once it's picked at Team Preview: its bars, buffs and passive */
		onBattleStart() {
			// the empty seat shows no Poké Balls
			for (const side of this.sides) {
				if (!isBossEmptySeat(side)) continue;
				const i = this.log.lastIndexOf(`|teamsize|${side.id}|1`);
				if (i >= 0) this.log[i] = `|teamsize|${side.id}|0`;
			}
			const bossSide = this.sides.find(side => side.teamPreviewPick === 1 && !isBossEmptySeat(side));
			if (!bossSide) return;
			const boss = bossSide.pokemon[0];
			const buffs = BOSS_BUFFS[this.gameType === 'multi' ? 'multi' : 'singles'];
			// (bars by its BST; or, without bstBars, PokéRogue's own count)
			const baseSpecies = this.dex.species.get(boss.species.name);
			boss.m.bossSegments = (buffs.bstBars ?
				bossBattleBarsFor(baseSpecies, this.gameType === 'multi') : bossSegmentsFor(boss.level, baseSpecies)) +
				buffs.extraBars;
			boss.m.bossSegmentIndex = boss.m.bossSegments - 1;
			// vitamins: its stats, and HP, worked out again from the higher base stats
			boss.m.bossVitamins = buffs.vitamins;
			if (buffs.vitamins) {
				boss.maxhp = 0;
				boss.setSpecies(boss.species);
			}
			boss.m.bossDamageTokens = buffs.damageTokens;
			boss.m.bossProtectionTokens = buffs.protectionTokens;
			boss.m.bossRecoveryTokens = buffs.recoveryTokens;
			boss.m.bossFullHealTokens = buffs.fullHealTokens;
			boss.m.bossEndureTokens = buffs.endureTokens;
			boss.m.bossStatusTokens = BOSS_STATUS_TOKENS
				.filter(([key]) => buffs[key])
				.map(([key, status, chance]) => [status, chance * buffs[key]] as [string, number]);
			// Bosses always have their passive in PokéRogue.
			const passive = passiveOf(boss.species);
			if (passive) {
				boss.m.passiveOn = true;
				boss.m.passive = this.toID(passive);
				boss.m.innates = boss.m.passive !== boss.ability ? [boss.m.passive] : [];
			}
			this.add('message', `${boss.name} is the boss, with ${boss.m.bossSegments} bars on its HP bar.`);
			const extras = [];
			if (buffs.vitamins) extras.push(`${buffs.vitamins} of each vitamin (+${buffs.vitamins * 10}% base stats)`);
			const tokens: [number, string, string][] = [
				[buffs.damageTokens, 'Damage Token', `+${Math.round((1.05 ** buffs.damageTokens - 1) * 100)}% damage dealt`],
				[buffs.protectionTokens, 'Protection Token',
					`-${Math.round((1 - 0.975 ** buffs.protectionTokens) * 100)}% damage taken`],
				[buffs.recoveryTokens, 'Recovery Token', `heals ${buffs.recoveryTokens * 2}% a turn`],
				[buffs.fullHealTokens, 'Full Heal Token', `${buffs.fullHealTokens * 2.5}% chance a turn to cure its status`],
				[buffs.endureTokens, 'Endure Token', `${buffs.endureTokens * 2}% chance to survive a knockout hit, once`],
				...BOSS_STATUS_TOKENS.map(([key, status, chance, name]) => [buffs[key], name,
					`${chance * buffs[key]}% chance its attacks ${{psn: 'poison', brn: 'burn', par: 'paralyse'}[status]}`,
				] as [number, string, string]),
			];
			for (const [count, name, effect] of tokens) {
				if (count) extras.push(`${count} ${name}${count === 1 ? '' : 's'} (${effect})`);
			}
			if (extras.length) this.add('message', `It has ${extras.join(', ')}.`);
		},
		// (the boss's vitamins)
		onModifySpeciesPriority: -1,
		onModifySpecies(species, target) {
			const vitamins = target?.m.bossVitamins;
			if (!vitamins) return;
			const boosted = this.dex.deepClone(species);
			for (const stat of Object.keys(boosted.baseStats) as StatID[]) {
				const count = Math.min(vitamins, target.set.ivs[stat] ?? 31);
				boosted.baseStats[stat] = Math.floor(boosted.baseStats[stat] * (1 + count * 0.1));
			}
			return boosted;
		},
		// (its Damage and Protection Tokens)
		onModifyDamage(damage, source, target) {
			let modifier = 1;
			if (source?.m.bossDamageTokens) modifier *= 1.05 ** source.m.bossDamageTokens;
			if (target?.m.bossProtectionTokens) modifier *= 0.975 ** target.m.bossProtectionTokens;
			if (modifier !== 1) return this.chainModify(modifier);
		},
		// (its Recovery Tokens: as in PokéRogue, they never heal it to full)
		onResidualOrder: 5,
		onResidualSubOrder: 3,
		onResidual(pokemon) {
			if (!pokemon.hp) return;
			const tokens = pokemon.m.bossRecoveryTokens;
			if (tokens && pokemon.hp < pokemon.maxhp - 1 && !pokemon.volatiles['healblock']) {
				const amount = Math.min(Math.max(1, Math.floor(pokemon.maxhp * tokens * 2 / 100)), pokemon.maxhp - 1 - pokemon.hp);
				pokemon.heal(amount);
				this.add('-heal', pokemon, pokemon.getHealth, '[from] item: Recovery Token');
			}
			// (its Full Heal Tokens: PokéRogue's EnemyStatusEffectHealChanceModifier, 2.5% each)
			const fullHeals = pokemon.m.bossFullHealTokens;
			if (fullHeals && pokemon.status && this.random(1000) < 25 * fullHeals) {
				const status = pokemon.status;
				pokemon.cureStatus(true);
				this.add('-curestatus', pokemon, status, '[from] item: Full Heal Token');
			}
		},
		// (its Endure Tokens: PokéRogue's EnemyEndureChanceModifier, 2% each, once a battle)
		onDamagePriority: -100,
		onDamage(damage, target, source, effect) {
			const tokens = target.m.bossEndureTokens;
			if (!tokens || target.m.bossEndured || effect?.effectType !== 'Move' || target.m.bossSegmentIndex > 0) return;
			if (damage < target.hp || this.random(100) >= 2 * tokens) return;
			target.m.bossEndured = true;
			this.add('-activate', target, 'move: Endure');
			return target.hp - 1;
		},
		// (its status tokens)
		onDamagingHit(damage, target, source, move) {
			const tokens: [string, number][] | undefined = source?.m.bossStatusTokens;
			if (!tokens?.length || target === source || !target.hp || move.category === 'Status') return;
			const order = [...tokens];
			this.prng.shuffle(order);
			for (const [status, chance] of order) {
				if (target.status) break;
				if (this.random(1000) < chance * 10) target.trySetStatus(status, source);
			}
		},
		// Against the community's ways of beating Endless bosses: sleep only keeps it
		// for 1 turn (Spore lock)...
		onAfterSetStatus(status, target) {
			if (status.id === 'slp' && target.m.bossSegments && target.statusState.time > 2) {
				target.statusState.time = 2;
				target.statusState.startTime = 2;
			}
		},
		// ...and no ability changes from other Pokémon (Mummy and the like; the
		// moves that do it are banned).
		onSetAbility(ability, target, source, effect) {
			if (!target.m.bossSegments || !effect) return;
			if (effect.effectType === 'Move' ? source && source !== target : ABILITY_CHANGING_ABILITIES.includes(effect.id)) {
				return false;
			}
		},
		onSwitchIn(pokemon) {
			if (pokemon.m.bossSegments) {
				this.add('-bossbar', pokemon, pokemon.m.bossSegments, pokemon.m.bossSegmentIndex);
			}
		},
		// The boss's move changes in PokéRogue: Pain Split and Endeavor fail against
		// it, Perish Song doesn't count it down (and fails if the boss uses it, since
		// PokéRogue checks the move against the user first), Destiny Bond doesn't take
		// it down (moves.ts), OHKO moves hit it as ordinary 250-power attacks
		// (scripts.ts), and HP it gives up to its own Pain Split breaks bars (moves.ts).
		onTryMove(source, target, move) {
			if (move.id === 'perishsong' && source.m.bossSegments) {
				this.add('-fail', source);
				this.attrLastMove('[still]');
				return null;
			}
		},
		onTryHit(target, source, move) {
			if (target === source || !target.m.bossSegments) return;
			// (Perish Song skips it without a word, so nothing counts down on it)
			if (move.id === 'perishsong') return null;
			if (['painsplit', 'endeavor'].includes(move.id)) {
				this.add('-fail', source);
				this.attrLastMove('[still]');
				return null;
			}
		},
		onTryAddVolatile(status, target, source, effect) {
			if (!target.m.bossSegments) return;
			if (status.id === 'perishsong') return null;
			// (it can't flinch, be Encored, Disabled or Tormented, or lose its abilities)
			if (BOSS_IMMUNE_VOLATILES.includes(status.id)) {
				if (effect?.effectType === 'Move' && status.id !== 'flinch') this.add('-immune', target);
				return null;
			}
		},
	},
	pokeroguestarterpoints: {
		effectType: 'ValidatorRule',
		name: 'PokeRogue Starter Points',
		desc: "The Pok&eacute;mon's Pok&eacute;Rogue starter costs, after the most cost reductions Pok&eacute;Rogue " +
			"allows (3+ points: 2 less; 2 points: 0.5; 1 point: 0.25), have to add up to this many points or fewer " +
			"(Pok&eacute;Rogue's Classic mode: 10). An evolved, Mega or Gigantamax Pok&eacute;mon costs the same as " +
			"its starter.",
		hasValue: 'positive-integer',
		onValidateTeam(team) {
			const limit = Number(this.ruleTable.valueRules.get('pokeroguestarterpoints')) || 10;
			let total = 0;
			const costs: string[] = [];
			for (const set of team) {
				const species = this.dex.species.get(set.species);
				const cost = pokeRogueNumber(species, this.dex, 'starterCost');
				if (cost === undefined) return [`${species.name} has no PokéRogue starter cost.`];
				total += cost;
				costs.push(`${species.name} ${cost}`);
			}
			if (total <= limit) return;
			return [
				`Your team costs ${total} starter points, but the limit is ${limit} (PokéRogue's starter points, ` +
				`with every cost reduction).`,
				`(${costs.join(', ')})`,
			];
		},
	},
	pokeroguenopassives: {
		effectType: 'Rule',
		name: 'PokeRogue No Passives',
		desc: "No Pok&eacute;mon has its passive ability (Pok&eacute;Rogue's Passives challenge).",
		onChangeSet(set) {
			// (so a passive the format bans doesn't need switching off)
			set.passive = false;
		},
		onBegin() {
			this.add('rule', 'PokeRogue No Passives: No Pokémon has its passive ability');
		},
		// (PokeRogue Mod's onBegin leaves every passive off)
	},
	pokeroguenobiomes: {
		effectType: 'Rule',
		name: 'PokeRogue No Biomes',
		desc: "Battles don't take place in a Pok&eacute;Rogue biome: without a terrain, Nature Power becomes Tri " +
			"Attack, Camouflage makes the user Normal-type, and Secret Power can paralyse.",
		onBegin() {
			this.add('rule', 'PokeRogue No Biomes: Without a terrain, Nature Power becomes Tri Attack, Camouflage makes ' +
				'the user Normal-type, and Secret Power can paralyse');
		},
		// (PokeRogue Mod's onBegin leaves the biome out; the moves are in moves.ts)
	},
	pokeroguecustompassives: {
		effectType: 'Rule',
		name: 'PokeRogue Custom Passives',
		desc: "Each Pok&eacute;mon's passive can be any ability the format allows, chosen in the teambuilder's " +
			"Passive box (left empty, it's the Pok&eacute;mon's own passive). A chosen passive stays the same " +
			"through form changes and can't be the same as the Pok&eacute;mon's ability. Passives count toward " +
			"Ability Clause.",
		// (PokeRogue Mod checks each chosen passive and gives it to the Pokémon in battle)
		onBegin() {
			this.add('rule', 'PokeRogue Custom Passives: Each Pokémon\'s passive was chosen in the teambuilder');
		},
		onValidateTeam(team, format, teamHas) {
			// Ability Clause counts the passives too (each set's ability and passive, once
			// if they're the same). The clause itself reports a team that breaks it without them.
			if (!this.ruleTable.has('abilityclause')) return;
			const clause = this.dex.data.Rulesets.abilityclause;
			if (clause.onValidateTeam!.call(this, team, format, teamHas)) return;
			const slots: PokemonSet[] = [];
			for (const set of team) {
				slots.push(set);
				const passive = setPassiveOf(this.dex, set, true);
				if (passive && this.toID(passive) !== this.toID(set.ability)) slots.push({...set, ability: passive});
			}
			const problems = clause.onValidateTeam!.call(this, slots, format, teamHas);
			if (problems) return [...problems, `(Passives count toward Ability Clause in this format.)`];
		},
	},
	pokerogueownabilities: {
		effectType: 'ValidatorRule',
		name: 'PokeRogue Own Abilities',
		desc: "A Pok&eacute;mon's own ability and passive are always allowed, even when the format bans that " +
			"ability (a chosen ability or passive still can't be a banned one).",
		// (checked in the team validator's checkAbility and in PokeRogue Mod's passive checks)
	},
	pokerogueabilityorpassive: {
		effectType: 'ValidatorRule',
		name: 'PokeRogue Ability or Passive',
		desc: "Each Pok&eacute;mon can change its ability <em>or</em> its passive to almost any ability, but not " +
			"both: the other has to be its own (an ability it can normally have, or its usual passive).",
		onValidateSet(set) {
			const species = this.dex.species.get(set.species);
			const ability = this.dex.abilities.get(set.ability);
			const ownAbility = Object.values(species.abilities).some(name => this.toID(name) === ability.id);
			const passive = set.passive === false ? '' : this.toID(set.passiveAbility);
			const passiveChanged = !!passive && passive !== this.toID(passiveOf(species));
			if (!ownAbility && passiveChanged) {
				const name = set.name || species.name;
				return [`${name} can change its ability (${ability.name}) or its passive ` +
					`(${this.dex.abilities.get(passive).name}), not both: one of them has to be its own ` +
					`(its abilities: ${Object.values(species.abilities).join(', ')}; its passive: ${passiveOf(species) || 'none'}).`];
			}
		},
	},
	pokeroguemovesetrandomizer: {
		effectType: 'Rule',
		name: 'PokeRogue Moveset Randomizer',
		desc: "Every Pok&eacute;mon's moves are replaced by four random moves at the start of the battle, at least " +
			"one of them an attack (Pok&eacute;Rogue's Moveset Randomizer challenge). Never Struggle, Splash, " +
			"Hold Hands or a move the format bans. Teams don't need moves: any they have are ignored.",
		onChangeSet(set) {
			// (the moves are random, so a team's own don't matter: the validator lets a set have none)
			set.moves = [];
		},
		onValidateTeam(team) {
			// a placeholder until the battle starts and the random moves replace it (a battle's Pokémon
			// needs a move)
			for (const set of team) set.moves = ['Struggle'];
		},
		onBegin() {
			this.add('rule', 'PokeRogue Moveset Randomizer: Every Pokémon has four random moves');
			const pool = randomizerMoves(this);
			for (const pokemon of this.getAllPokemon()) {
				const moves = randomMoveset(this.dex, pool, this);
				pokemon.ppUps = [];
				pokemon.baseMoveSlots.splice(0, pokemon.baseMoveSlots.length, ...moves.map(id => {
					const move = this.dex.moves.get(id);
					const ppUps = move.noPPBoosts || move.id === 'trumpcard' ? 0 : 3;
					pokemon.ppUps.push(ppUps);
					const pp = this.calculatePP(move, ppUps);
					return {
						move: move.name, id: move.id, pp, maxpp: pp, target: move.target,
						disabled: false, disabledSource: '', used: false,
					};
				}));
				pokemon.moveSlots = pokemon.baseMoveSlots.slice();
				pokemon.set.moves = moves.map(id => this.dex.moves.get(id).name);
			}
		},
	},
	pokerogueabilityrandomizer: {
		effectType: 'Rule',
		name: 'PokeRogue Ability Randomizer',
		desc: "Every Pok&eacute;mon's ability and passive are replaced by random ones at the start of the battle, and " +
			"a Mega Evolution, Gigantamax or other permanent form change gets a random ability too " +
			"(Pok&eacute;Rogue's Ability Randomizer challenge). Never a form-changing or negative ability, " +
			"Commander, or an ability the format bans; a Pok&eacute;mon keeps its own form-change ability " +
			"(Battle Bond, Disguise, Zero to Hero...) as its ability.",
		onBegin() {
			this.add('rule', 'PokeRogue Ability Randomizer: Every Pokémon has a random ability' +
				(this.ruleTable.has('pokeroguenopassives') ? '' : ' and passive'));
			// (after PokeRogue Mod's onBegin, which set up the passives)
			for (const pokemon of this.getAllPokemon()) {
				if (!RANDOMIZER_KEPT_ABILITIES.includes(pokemon.baseAbility)) {
					const ability = randomizerAbility(this);
					pokemon.baseAbility = pokemon.ability = ability;
					pokemon.abilityState = this.initEffectState({id: ability, target: pokemon});
				}
				// (PokéRogue randomises every passive; only the ability keeps a form-change ability)
				if (pokemon.m.passiveOn && pokemon.m.passive) {
					// (it stays through form changes: see updatePassive and onBeforeSwitchIn)
					pokemon.m.passive = pokemon.m.randomPassive = randomizerAbility(this, [pokemon.baseAbility]);
				}
				pokemon.m.innates = pokemon.m.passiveOn && pokemon.m.passive && pokemon.m.passive !== pokemon.baseAbility ?
					[pokemon.m.passive] : [];
			}
		},
		// (a permanent form change's random ability: scripts.ts setAbility)
	},
	pokeroguepassives: {
		effectType: 'Rule',
		name: 'PokeRogue Passives',
		desc: "Every Pok&eacute;mon also has its Pok&eacute;Rogue passive ability (which can be switched off in the " +
			"teambuilder), as in the PokeRogue formats. For formats built on other data (PokeRogue Champions); " +
			"PokeRogue Mod has passives already.",
		onValidateSet(set, format, setHas) {
			// (a passive chosen in the teambuilder is PokeRogue AAA's)
			delete set.passiveAbility;
			return ownPassiveProblems(this, set, setHas, this.dex.species.get(set.species));
		},
		onBegin() {
			this.add('rule', 'PokeRogue Passives: Every Pokémon also has its PokéRogue passive ability');
			for (const pokemon of this.getAllPokemon()) setUpPassive(this, pokemon);
		},
		...PASSIVE_EVENTS,
	},
	pokeroguemod: {
		effectType: 'Rule',
		name: 'PokeRogue Mod',
		desc: "Pok&eacute;Rogue Pok&eacute;mon, move lists, passives (with an on/off toggle), Gigantamax via Max " +
			"Mushrooms, and a random Pok&eacute;Rogue biome for each battle.",
		ruleset: ['NatDex Mod', '+Light of Ruin'],
		onChangeSet(set) {
			// Shedinja's Tera Type is always Bug (also when it's half of a fusion).
			if (!set.teraType && isShedinja(set, this.dex, this.ruleTable)) set.teraType = 'Bug';
			// "Charizard-Gmax" means "Charizard holding Max Mushrooms" here; there
			// is no Dynamax flag. (Chaos has Dynamax, so there it's the usual
			// Gigantamax factor, unless Max Mushrooms are doing it.)
			if (set.gigantamax) {
				const mushrooms = this.dex.toID(set.item) === 'maxmushrooms';
				if (this.ruleTable.has('chaosmod') && !mushrooms) return;
				delete set.gigantamax;
				if (!mushrooms) {
					return [`${set.name || set.species} can only Gigantamax by holding Max Mushrooms in PokéRogue formats.`];
				}
			}
		},
		onValidateSet(set, format, setHas) {
			const dex = this.dex;
			const species = dex.species.get(set.species);
			const item = dex.items.get(set.item);
			const name = set.name || set.species;
			const problems: string[] = [];

			if (!(species as AnyObject).pokeRogue) {
				return [`${species.name} is not available in PokéRogue.`];
			}

			// PokéRogue has Mega Evolution and Gigantamax, but no Dynamax. The only
			// Z-Move is Ultra Necrozma's: Necrozma-Dusk-Mane / Dawn-Wings holding
			// Ultranecrozium Z Ultra Burst and get Light That Burns the Sky.
			// (Chaos has every Z-Crystal.)
			if (this.ruleTable.has('chaosmod')) {
				// any Z-Crystal
			} else if (item.id === 'ultranecroziumz') {
				if (!['Necrozma-Dusk-Mane', 'Necrozma-Dawn-Wings'].includes(species.name)) {
					problems.push(`${name} can't hold ${item.name}: only Necrozma-Dusk-Mane and Necrozma-Dawn-Wings can ` +
						`Ultra Burst.`);
				}
			} else if (item.zMove) {
				problems.push(`${name}'s item ${item.name} can't be used: the only Z-Crystal in PokéRogue formats is ` +
					`Ultranecrozium Z (for Ultra Necrozma).`);
			}
			if (item.id === 'maxmushrooms' &&
				!item.megaStone?.[species.isCosmeticForme ? species.baseSpecies : species.name]) {
				problems.push(`${name} has no Gigantamax form, so it can't use Max Mushrooms.`);
			}
			// (no teraType: the format has no Terastallization. Obtainable Misc
			// already checks a plain Shedinja: its requiredTeraType.)
			const coreChecked = species.requiredTeraType && this.ruleTable.has('obtainablemisc');
			if (set.teraType && dex.toID(set.teraType) !== 'bug' && !coreChecked && isShedinja(set, dex, this.ruleTable)) {
				problems.push(`${name}'s Tera Type has to be Bug: Shedinja's Tera Type can't be changed in PokéRogue.`);
			}

			// A passive chosen in the teambuilder: only with 'PokeRogue Custom Passives'
			// (PokeRogue AAA). Elsewhere the Pokémon has its own passive.
			if (set.passiveAbility && !this.ruleTable.has('pokeroguecustompassives')) delete set.passiveAbility;
			if (set.passiveAbility) {
				const passive = dex.abilities.get(set.passiveAbility);
				if (!passive.exists || passive.id === 'noability') {
					problems.push(`${name}'s passive "${set.passiveAbility}" isn't an ability.`);
				} else if (set.passive !== false) {
					set.passiveAbility = passive.name;
					// PokeRogue Own Abilities: its own passive, chosen in the Passive box, is
					// allowed even when it's banned (like an empty box).
					const ownKept = this.ruleTable.has('pokerogueownabilities') &&
						passive.id === dex.toID(passiveOf(species)) && passive.id !== dex.toID(set.ability);
					if (passive.id === dex.toID(set.ability)) {
						problems.push(`${name}'s passive is the same as its ability (${passive.name}): choose a ` +
							`different passive.`);
					}
					// (does it exist here; tag bans) without counting it as the ability for other checks
					const unusable = ownKept ? null : this.checkAbility({...set, name}, passive, {...setHas});
					if (unusable) {
						problems.push(unusable.replace(`'s ability `, `'s passive `));
					} else if (!ownKept) {
						// The chosen passive stays through form changes: check it against every form.
						const {tierSpecies} = this.getValidationSpecies(set);
						for (const forme of reachableFormes.call(this, set, species, tierSpecies)) {
							if (passiveBanned(this, setHas, forme, 'ability:' + passive.id)) {
								problems.push(`${forme.species.name}'s Passive ${passive.name} is banned`);
								break;
							}
						}
					}
				}
			}

			// A passive the format bans (as an ability, or as "Pokemon + Ability") has
			// to be switched off in the teambuilder.
			problems.push(...ownPassiveProblems(this, set, setHas, species));
			return problems;
		},
		checkCanLearn(move, species, setSources, set) {
			const learnset = pokeRogueLearnset(species, this.dex) || {};
			if (learnset[move.id]) return null;
			const allGames = this.ruleTable.has('pokerogueallmoves');
			if (allGames && allGameMoves(species, this.dex).has(move.id)) return null;
			// PokeRogue Fusion: the second Pokémon's moves too
			let partner: Species | null = null;
			if (set.fusion && this.ruleTable.has('pokeroguefusionmod')) {
				const fusion = this.dex.species.get(set.fusion);
				if (fusion.exists && fusion.id !== species.id) {
					partner = fusion;
					const partnerLearnset = pokeRogueLearnset(partner, this.dex) || {};
					if (partnerLearnset[move.id]) return null;
					if (allGames && allGameMoves(partner, this.dex).has(move.id)) return null;
				}
			}
			// Sketch (Smeargle, Ditto, Shroodle, Grafaiai): any move it could
			// Sketch. A fusion can when either half learns Sketch. (A format's
			// "Pokemon + Sketch" ban, like "Grafaiai + Sketch", takes it away from
			// that Pokémon.)
			if (!move.flags['nosketch'] && !move.isZ && !move.isMax) {
				let sketchBannedOn = '';
				for (const half of partner ? [species, partner] : [species]) {
					const halfLearnset = half === species ? learnset : pokeRogueLearnset(half, this.dex) || {};
					if (!halfLearnset['sketch']) continue;
					const sketchBanned = this.ruleTable.complexBans.some(([, , limit, bans]) => !limit &&
						bans.includes('move:sketch') && bans.length === 2 && bans.some(ban =>
							ban === 'pokemon:' + half.id || ban === 'basepokemon:' + this.dex.toID(half.baseSpecies)));
					if (!sketchBanned) return null;
					sketchBannedOn ||= half.name;
				}
				if (sketchBannedOn) return ` can't learn ${move.name}: Sketch is banned on ${sketchBannedOn}.`;
			}
			return allGames ? ` can't learn ${move.name} in PokéRogue or any Pokémon game.` :
				` can't learn ${move.name} in PokéRogue.`;
		},

		// ---------------------------------------------------
		// Battle: the passive is an innate ability.
		// ---------------------------------------------------
		onBegin() {
			// The battle takes place in a random PokéRogue biome (PokeRogueBiomes),
			// which decides Nature Power, Camouflage and Secret Power. (The client
			// shows its background.) Not with 'PokeRogue No Biomes'.
			if (!this.ruleTable.has('pokeroguenobiomes')) {
				const biome = this.dex.deepClone(this.sample(Object.values(PokeRogueBiomes)));
				this.formatData.pokeRogueBiome = biome;
				// (the client reads the name from this, up to the " - ")
				this.add('rule', `Biome: ${biome.name} - Nature Power becomes ` +
					`${this.dex.moves.get(biome.naturePower).name}, Camouflage makes the user ${biome.camouflage}-type, ` +
					`and Secret Power can ${biome.secretPowerText}`);
			}

			for (const pokemon of this.getAllPokemon()) {
				// Shedinja's Tera Type is always Bug.
				if (isShedinja(pokemon.set, this.dex, this.ruleTable)) pokemon.teraType = 'Bug';
				// Pokémon holding their Mega Stone, Max Mushrooms or Ultranecrozium Z
				// can't Terastallize, even before they can use it (Zygarde needs
				// Power Construct first).
				const item = pokemon.getItem();
				if (item.megaStone && Object.keys(item.megaStone).some(
					name => this.dex.species.get(name).baseSpecies === pokemon.baseSpecies.baseSpecies
				)) {
					pokemon.canTerastallize = null;
				}
				if (item.id === 'ultranecroziumz' && pokemon.baseSpecies.baseSpecies === 'Necrozma') {
					pokemon.canTerastallize = null;
				}

				setUpPassive(this, pokemon);
			}
		},
		// The passive in battle (shared with the PokeRogue Passives rule)
		...PASSIVE_EVENTS,
		// PokéRogue's OHKO accuracy: 30% (20% for Sheer Cold from a non-Ice user)
		// + 100 x (1 - target's level / user's level), instead of + the level
		// difference. The same at equal levels; it only changes things when the
		// levels differ (random battles). A target above the user's level is
		// still immune, and accuracy changes still don't apply.
		onAccuracy(accuracy, target, source, move) {
			if (!move.ohko || typeof accuracy !== 'number' || target.isSemiInvulnerable()) return;
			if (target.level > source.level) return;
			const base = move.ohko === 'Ice' && !source.hasType('Ice') ? 20 : 30;
			// (PokéRogue rolls a whole number below the fractional accuracy, so
			// in effect it rounds up)
			return Math.min(100, Math.ceil(base + 100 * (1 - target.level / source.level)));
		},
	},
	pokeroguefusionmod: {
		effectType: 'Rule',
		name: 'PokeRogue Fusion Mod',
		desc: "Pok&eacute;Rogue's DNA Splicers: every Pok&eacute;mon is fused with a second one (a different " +
			"Pok&eacute;mon, not another form of itself). It keeps the first Pok&eacute;mon's primary type, nature, IVs " +
			"and passive, and takes the second one's secondary type and ability. Base stats are the average of the " +
			"two, and it can use moves from either Pok&eacute;mon.",
		// Needs '!Obtainable Abilities' in the format: a fusion's ability is the
		// second Pokémon's, which onValidateSet checks instead. PokeRogue Mod's
		// checkCanLearn takes the second Pokémon's moves.
		onBegin() {
			this.add('rule', "PokeRogue Fusion: every Pokémon is fused with a second Pokémon " +
				"(PokéRogue's DNA Splicers)");
		},
		onValidateSet(set) {
			const dex = this.dex;
			const species = dex.species.get(set.species);
			const ability = dex.abilities.get(set.ability);
			const name = set.name || set.species;
			const problems: string[] = [];

			// Every Pokémon is a fusion.
			if (!set.fusion) {
				return [`${name} has to be fused with a second Pokémon (the teambuilder's "Fused with" box).`];
			}

			const partner = dex.species.get(set.fusion);
			if (!partner.exists) return [`${name}'s fusion partner, ${set.fusion}, isn't a Pokémon.`];
			set.fusion = partner.name;
			// ...with a different Pokémon: not itself, or another form of itself (Mega,
			// regional, Rotom's appliances...)
			if (partner.baseSpecies === species.baseSpecies) {
				problems.push(`${name} can't fuse with ${partner.name}: a Pokémon can't be fused with itself ` +
					`(or another form of ${species.baseSpecies}).`);
			}
			if (!(partner as AnyObject).pokeRogue) {
				problems.push(`${name} can't fuse with ${partner.name}: it isn't in PokéRogue.`);
			}
			// Any form but a Mega, Primal or Gigantamax one. (Eternamax Eternatus is
			// banned in the format's banlist.)
			if (isUnfusableForm(partner)) {
				const from = partner.battleOnly;
				const base = Array.isArray(from) ? from[0] : from || partner.baseSpecies;
				const kind = partner.name.endsWith('-Gmax') ? 'Gigantamax' : partner.isPrimal ? 'Primal' : 'Mega';
				problems.push(`${name} can't fuse with ${partner.name}: a ${kind} form can't be the second ` +
					`Pokémon of a fusion (fuse with ${base}).`);
			}
			// Banned Pokémon are banned as the second half of a fusion too.
			const partnerSet = {...set, species: partner.name, item: '', ability: '', moves: [], gigantamax: false};
			const partnerProblem = this.checkSpecies(partnerSet, partner, partner, {});
			if (partnerProblem) problems.push(`${name}'s fusion partner: ${partnerProblem}`);

			// The ability comes from the second Pokémon.
			const abilities = Object.values(partner.abilities).filter(a => a && a !== 'No Ability');
			if (!ability.exists || ability.name === 'No Ability') {
				problems.push(`${name} needs to have an ability (one of ${partner.name}'s: ${abilities.join(', ')}).`);
			} else if (!abilities.includes(ability.name)) {
				problems.push(`${name} takes its ability from ${partner.name}, so it can't have ${ability.name} ` +
					`(${partner.name}'s abilities: ${abilities.join(', ')}).`);
			} else if (NO_FUSION_ABILITIES.has(ability.id)) {
				// A form-changing ability does nothing on a fused Pokémon, as in PokéRogue:
				// fine if the second Pokémon has no other ability (Aegislash, Palafin-Hero,
				// Arceus...), otherwise the other one.
				const others = abilities.filter(a => !NO_FUSION_ABILITIES.has(dex.toID(a)));
				if (others.length) {
					problems.push(`${ability.name} doesn't do anything on a fused Pokémon, as in PokéRogue: ` +
						`give ${name} ${others.join(' or ')} instead.`);
				}
			}
			return problems;
		},

		// The fusion replaces the species everywhere: at the start, and whenever
		// the first Pokémon changes form (Mega Evolution, Aegislash...). Transform
		// and Imposter copy the target as it is instead.
		onModifySpeciesPriority: 1,
		onModifySpecies(species, target, source, effect) {
			if (!target?.set?.fusion) return;
			if (effect && ['imposter', 'transform'].includes(effect.id)) return;
			if ((species as AnyObject).fusion) return;
			const partner = this.dex.species.get(target.set.fusion);
			if (!partner.exists) return;
			target.m.fusion = partner.name;
			return fuseSpecies(this.dex, species, partner, target.set.ability);
		},
	},
};
