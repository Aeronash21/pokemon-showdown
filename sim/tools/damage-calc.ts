/**
 * Damage calculator that uses the simulator itself
 * Pokemon Showdown - http://pokemonshowdown.com/
 *
 * Instead of reimplementing the damage formula, this sets up a real battle in
 * the given format with the two Pokémon out, then asks the battle engine how
 * much each of their moves would do: once for each of the 16 damage rolls. So
 * everything the format's mod changes (PokéRogue's passives, fusions, changed
 * moves and abilities, challenge rules like Inverse or Flip Stat...) is
 * counted, exactly as it plays out in a battle.
 *
 * Each move is worked out in a battle of its own, so one move's side effects
 * (a used-up Gem, Flash Fire, a Choice lock) never change another's result.
 *
 * Not counted: things that need more than one turn or more Pokémon (spread
 * damage, Sturdy or a Focus Sash surviving, Berries, Stealth Rock...). Each hit
 * of a multi-hit move is worked out against the target as the move started
 * (except that it's no longer at full HP after the first hit), and moves that
 * roll accuracy for each hit are assumed to hit every time.
 *
 * @license MIT
 */

import { Battle } from '../battle';
import { Dex, toID } from '../dex';
import type { Pokemon } from '../pokemon';

export interface CalcSide {
	set: PokemonSet;
	/** current HP, as a percentage of its maximum (default 100) */
	hp?: number;
	status?: '' | 'brn' | 'par' | 'psn' | 'tox' | 'slp' | 'frz';
	/**
	 * Stat stages. Only these apply: changes from switching in (Intimidate,
	 * Download...) are undone, so the result doesn't depend on who led.
	 */
	boosts?: SparseBoostsTable;
	terastallize?: boolean;
	megaEvolve?: boolean;
	/** screens on this Pokémon's side */
	reflect?: boolean;
	lightScreen?: boolean;
	auroraVeil?: boolean;
}

export interface CalcOptions {
	format: string;
	sides: [CalcSide, CalcSide];
	/** '' or undefined: whatever the Pokémon's abilities set; 'none': clear; or a weather's ID */
	weather?: string;
	/** '' or undefined: whatever the Pokémon's abilities set; 'none': clear; or a terrain's ID */
	terrain?: string;
	/** every hit is a critical hit (otherwise, only moves that always crit do) */
	crit?: boolean;
}

export interface CalcPokemon {
	name: string;
	species: string;
	fusion?: string;
	level: number;
	types: string[];
	ability: string;
	passive?: string;
	item: string;
	teraType?: string;
	terastallized?: string;
	hp: number;
	maxhp: number;
	status: string;
	/** stats before stat stages */
	stats: StatsTable;
	boosts: SparseBoostsTable;
	/** its Speed in battle (stat stages, items, paralysis, Tailwind...) */
	speed: number;
}

export interface CalcMove {
	name: string;
	type: string;
	category: 'Physical' | 'Special' | 'Status';
	/** set when it does no damage: 'status', 'immune', 'fails', 'nodamage' or 'error' */
	noDamage?: 'status' | 'immune' | 'fails' | 'nodamage' | 'error';
	/** e.g. '3 hits' or '2-5 hits' */
	hits?: string;
	/** the damage of each roll, lowest first (single-hit moves only) */
	rolls?: number[];
	min: number;
	max: number;
	/** chance of knocking out the target in `ko.hits` uses (counting end-of-turn HP changes) */
	ko?: { hits: number, chance: number };
	/** e.g. "252+ Atk Choice Band Garchomp Earthquake vs. 252 HP / 4 Def Gholdengo" */
	description: string;
}

export interface CalcResult {
	format: string;
	weather: string;
	terrain: string;
	pokemon: [CalcPokemon, CalcPokemon];
	/** moves[0]: the first Pokémon's moves against the second; moves[1]: the other way around */
	moves: [CalcMove[], CalcMove[]];
	/** each Pokémon's HP change at the end of each of the first few turns (Leftovers, burn, weather...) */
	residual: [number[], number[]];
	/** which one moves first at the same priority (null: Speed tie) */
	faster: 0 | 1 | null;
}

const STAT_NAMES: { [k in StatID]: string } = {
	hp: 'HP', atk: 'Atk', def: 'Def', spa: 'SpA', spd: 'SpD', spe: 'Spe',
};
/** as damage calculators usually name them */
const WEATHER_NAMES: { [id: string]: string } = {
	sunnyday: 'Sun', raindance: 'Rain', sandstorm: 'Sand', snowscape: 'Snow', snow: 'Snow', hail: 'Hail',
	desolateland: 'Harsh Sunshine', primordialsea: 'Heavy Rain', deltastream: 'Strong Winds',
};
const RESIDUAL_TURNS = 4;
const MAX_KO_HITS = 8;
const SEED = 'gen5,000000000000c41c';

type Distribution = Map<number, number>;

function convolve(a: Distribution, b: Distribution) {
	const out: Distribution = new Map();
	for (const [x, p] of a) {
		for (const [y, q] of b) out.set(x + y, (out.get(x + y) || 0) + p * q);
	}
	return out;
}

/**
 * A fresh battle in the format with each side's Pokémon out, set up as asked.
 * The caller destroys it.
 */
function setUpBattle(options: CalcOptions) {
	const format = Dex.formats.get(options.format, true);
	if (!format.exists || format.effectType !== 'Format') throw new Error(`"${options.format}" isn't a format.`);
	const battle = new Battle({ formatid: format.id, seed: SEED });
	for (const [i, side] of options.sides.entries()) {
		battle.setPlayer(i ? 'p2' : 'p1', { name: `Pokémon ${i + 1}`, team: [battle.dex.deepClone(side.set)] });
	}
	// (team preview, if the format has it)
	if (battle.requestState === 'teampreview') battle.makeChoices('default', 'default');
	const pokemon = battle.sides.map(side => side.active[0]);
	if (pokemon.some(mon => !mon || mon.fainted) || battle.ended) {
		battle.destroy();
		throw new Error(`The battle couldn't start with these two Pokémon.`);
	}

	for (const [i, side] of options.sides.entries()) {
		if (side.megaEvolve && pokemon[i].canMegaEvo) battle.actions.runMegaEvo(pokemon[i]);
		if (side.terastallize && pokemon[i].teraType && !pokemon[i].terastallized) {
			battle.actions.terastallize(pokemon[i]);
		}
	}
	if (options.weather === 'none') {
		battle.field.clearWeather();
	} else if (options.weather) {
		battle.field.setWeather(options.weather, 'debug');
	}
	if (options.terrain === 'none') {
		battle.field.clearTerrain();
	} else if (options.terrain) {
		battle.field.setTerrain(options.terrain, 'debug');
	}
	for (const [i, side] of options.sides.entries()) {
		const mon = pokemon[i];
		if (side.reflect) mon.side.addSideCondition('reflect', 'debug');
		if (side.lightScreen) mon.side.addSideCondition('lightscreen', 'debug');
		if (side.auroraVeil) mon.side.addSideCondition('auroraveil', 'debug');
		if (side.hp !== undefined) {
			mon.hp = battle.clampIntRange(Math.round(mon.maxhp * side.hp / 100), 1, mon.maxhp);
		}
		if (side.status && mon.status !== side.status && !mon.setStatus(side.status, mon, null, true)) {
			// (even if something would stop it)
			mon.status = side.status as ID;
			mon.statusState = battle.initEffectState({ id: side.status, target: mon });
		}
		mon.clearBoosts();
		for (const [stat, boost] of Object.entries(side.boosts || {}) as [BoostID, number][]) {
			if (stat in mon.boosts) mon.boosts[stat] = battle.clampIntRange(boost, -6, 6);
		}
	}
	return { battle, pokemon };
}

function describePokemon(battle: Battle, mon: Pokemon): CalcPokemon {
	const fusion = (mon.species as AnyObject).fusion as string | undefined;
	const passive = mon.m.passiveOn && mon.m.passive ? battle.dex.abilities.get(mon.m.passive).name : undefined;
	const boosts: SparseBoostsTable = {};
	for (const [stat, boost] of Object.entries(mon.boosts) as [BoostID, number][]) {
		if (boost) boosts[stat] = boost;
	}
	return {
		name: mon.name,
		species: mon.species.name,
		fusion,
		level: mon.level,
		types: mon.getTypes(),
		ability: battle.dex.abilities.get(mon.ability).name,
		passive,
		item: mon.getItem().exists ? mon.getItem().name : '',
		teraType: mon.teraType || undefined,
		terastallized: mon.terastallized || undefined,
		hp: mon.hp,
		maxhp: mon.maxhp,
		status: mon.status,
		stats: { hp: mon.maxhp, ...mon.storedStats },
		boosts,
		speed: mon.getStat('spe'),
	};
}

/** HP change at the end of each turn, from a battle set up the same way. */
function residualChanges(options: CalcOptions, side: number) {
	const { battle, pokemon } = setUpBattle(options);
	const changes: number[] = [];
	try {
		const mon = pokemon[side];
		// (from part-way down, so healing isn't capped)
		mon.hp = Math.max(1, Math.floor(mon.maxhp * 0.6));
		for (let turn = 0; turn < RESIDUAL_TURNS && mon.hp && !battle.ended; turn++) {
			const before = mon.hp;
			battle.fieldEvent('Residual');
			changes.push(mon.hp - before);
		}
	} finally {
		battle.destroy();
	}
	return changes;
}

/** 'hits' uses of the move: how many times it hits, with each number's chance (as the battle engine works it out). */
function hitCounts(battle: Battle, attacker: Pokemon, move: ActiveMove): [number, number][] {
	const multihit = move.multihit || 1;
	if (Array.isArray(multihit)) {
		const [low, high] = multihit;
		if (low === 2 && high === 5) {
			if (battle.gen < 5) return [[2, 3 / 8], [3, 3 / 8], [4, 1 / 8], [5, 1 / 8]];
			if (attacker.hasItem('loadeddice')) return [[4, 0.5], [5, 0.5]];
			return [[2, 0.35], [3, 0.35], [4, 0.15], [5, 0.15]];
		}
		const counts: [number, number][] = [];
		for (let n = low; n <= high; n++) counts.push([n, 1 / (high - low + 1)]);
		return counts;
	}
	if (multihit === 10 && attacker.hasItem('loadeddice')) {
		return [4, 5, 6, 7, 8, 9, 10].map(n => [n, 1 / 7]);
	}
	return [[Math.floor(multihit), 1]];
}

function evDescription(mon: Pokemon, stat: StatID) {
	const ev = mon.set.evs?.[stat] ?? 0;
	const nature = mon.battle.dex.natures.get(mon.set.nature);
	const sign = stat === 'hp' ? '' : nature.plus === stat ? '+' : nature.minus === stat ? '-' : '';
	return `${ev}${sign} ${STAT_NAMES[stat]}`;
}

function nameWithForm(mon: Pokemon) {
	const fusion = (mon.species as AnyObject).fusion as string | undefined;
	let name = fusion ? `${mon.species.name}/${fusion}` : mon.species.name;
	if (mon.terastallized) name += ` (Tera ${mon.terastallized})`;
	return name;
}

function describeMove(attacker: Pokemon, defender: Pokemon, move: ActiveMove, crit: boolean) {
	const category = attacker.battle.getCategory(move);
	const offStat = move.overrideOffensiveStat || (category === 'Physical' ? 'atk' : 'spa');
	const defStat = move.overrideDefensiveStat || (category === 'Physical' ? 'def' : 'spd');
	const boostText = (boost: number) => boost > 0 ? `+${boost} ` : boost < 0 ? `${boost} ` : '';
	// (Foul Play uses the target's Attack)
	const usesTargetStat = move.overrideOffensivePokemon === 'target';
	const parts: string[] = [];
	if (!usesTargetStat) {
		parts.push(boostText(attacker.boosts[offStat as BoostID] || 0) + evDescription(attacker, offStat));
	}
	if (attacker.getItem().exists) parts.push(attacker.getItem().name);
	parts.push(nameWithForm(attacker), move.name, 'vs.');
	const defBoost = boostText(defender.boosts[defStat as BoostID] || 0);
	const targetStat = usesTargetStat ?
		`${boostText(defender.boosts[offStat as BoostID] || 0)}${evDescription(defender, offStat)} / ` : '';
	parts.push(`${targetStat}${evDescription(defender, 'hp')} / ${defBoost}${evDescription(defender, defStat)}`);
	if (defender.getItem().exists) parts.push(defender.getItem().name);
	parts.push(nameWithForm(defender));
	const field = attacker.battle.field;
	if (field.weather) parts.push(`in ${WEATHER_NAMES[field.weather] || field.getWeather().name}`);
	if (field.terrain) parts.push(`on ${field.getTerrain().name}`);
	if (crit || move.willCrit) parts.push('on a critical hit');
	return parts.join(' ');
}

/** Chance of a KO for the first number of uses where one can happen. */
function koChance(perUse: Distribution, hp: number, maxhp: number, residual: number[]) {
	let states: Distribution = new Map([[hp, 1]]);
	let ko = 0;
	for (let hits = 1; hits <= MAX_KO_HITS; hits++) {
		const next: Distribution = new Map();
		for (const [left, p] of states) {
			for (const [damage, q] of perUse) {
				if (damage >= left) {
					ko += p * q;
				} else {
					next.set(left - damage, (next.get(left - damage) || 0) + p * q);
				}
			}
		}
		// end of the turn: Leftovers, burn, sandstorm...
		const change = residual.length ? residual[Math.min(hits, residual.length) - 1] : 0;
		states = new Map();
		for (const [left, p] of next) {
			const after = Math.min(maxhp, left + change);
			if (after <= 0) {
				ko += p;
			} else {
				states.set(after, (states.get(after) || 0) + p);
			}
		}
		if (ko > 1e-9) return { hits, chance: Math.min(1, ko) };
		if (!states.size) break;
	}
	return undefined;
}

function calculateMove(
	options: CalcOptions, side: number, moveid: ID, residual: number[]
): CalcMove {
	const { battle, pokemon } = setUpBattle(options);
	const attacker = pokemon[side];
	const defender = pokemon[1 - side];
	const crit = !!options.crit;
	const baseMove = battle.dex.moves.get(moveid);
	const result: CalcMove = {
		name: baseMove.name, type: baseMove.type, category: baseMove.category, min: 0, max: 0, description: '',
	};
	try {
		let move = battle.dex.getActiveMove(moveid);
		if (crit) move.willCrit = true;
		// as the battle does before a move hits
		battle.setActiveMove(move, attacker, defender);
		battle.singleEvent('ModifyType', move, null, attacker, defender, move, move);
		battle.singleEvent('ModifyMove', move, null, attacker, defender, move, move);
		move = battle.runEvent('ModifyType', attacker, defender, move, move);
		move = battle.runEvent('ModifyMove', attacker, defender, move, move);
		if (!move) {
			result.noDamage = 'fails';
			return result;
		}
		result.type = move.type;
		result.category = battle.getCategory(move) as CalcMove['category'];
		result.description = describeMove(attacker, defender, move, crit);
		if (result.category === 'Status') {
			result.noDamage = 'status';
			return result;
		}
		const prepared = battle.singleEvent('PrepareHit', move, {}, defender, attacker, move) &&
			battle.runEvent('PrepareHit', attacker, defender, move);
		if (!prepared) {
			result.noDamage = 'fails';
			return result;
		}
		// (Protean and the like can change the type during PrepareHit)
		result.description = describeMove(attacker, defender, move, crit);
		for (const step of [
			battle.actions.hitStepTryHitEvent, battle.actions.hitStepTypeImmunity, battle.actions.hitStepTryImmunity,
		]) {
			const [hit] = step.call(battle.actions, [defender], attacker, move);
			// (Volt Absorb, Levitate, a Ghost type against Normal moves, Bulletproof...)
			if (!hit && hit !== 0) {
				result.noDamage = 'immune';
				return result;
			}
		}

		// the 16 damage rolls, for each hit
		let roll = 0;
		battle.randomizer = (baseDamage: number) => battle.trunc(battle.trunc(baseDamage * (100 - roll)) / 100);
		// only critical hits that always happen (Merciless, Wicked Blow...), unless every hit is one
		if (!crit) battle.randomChance = (numerator: number, denominator: number) => numerator >= denominator;
		const counts = hitCounts(battle, attacker, move);
		const maxHits = Math.max(...counts.map(([n]) => n));
		const startHP = defender.hp;
		const perHit: number[][] = [];
		move.totalDamage = 0;
		for (let hit = 1; hit <= maxHits; hit++) {
			move.hit = hit;
			move.lastHit = hit === maxHits;
			const rolls: number[] = [];
			for (roll = 0; roll < 16; roll++) {
				const damage = battle.actions.getDamage(attacker, defender, move, true);
				if (damage === false || damage === null) {
					result.noDamage = hit === 1 ? (damage === false ? 'immune' : 'fails') : undefined;
					break;
				}
				rolls.push(damage || 0);
			}
			if (rolls.length < 16) break;
			rolls.sort((a, b) => a - b);
			perHit.push(rolls);
			// (later hits don't find it at full HP: Multiscale and the like)
			defender.hp = Math.max(1, startHP - perHit.reduce((total, hitRolls) => total + hitRolls[0], 0));
		}
		defender.hp = startHP;
		if (!perHit.length) {
			result.noDamage ||= 'fails';
			return result;
		}

		let perUse: Distribution = new Map();
		let soFar: Distribution = new Map([[0, 1]]);
		const usable = counts.filter(([n]) => n <= perHit.length);
		for (const [i, rolls] of perHit.entries()) {
			const hitDistribution: Distribution = new Map();
			for (const damage of rolls) hitDistribution.set(damage, (hitDistribution.get(damage) || 0) + 1 / 16);
			soFar = convolve(soFar, hitDistribution);
			const count = usable.find(([n]) => n === i + 1);
			if (!count) continue;
			for (const [damage, p] of soFar) perUse.set(damage, (perUse.get(damage) || 0) + p * count[1]);
		}
		const total = usable.reduce((sum, [, p]) => sum + p, 0);
		if (total !== 1) perUse = new Map([...perUse].map(([damage, p]) => [damage, p / total]));
		const damages = [...perUse.keys()];
		result.min = Math.min(...damages);
		result.max = Math.max(...damages);
		if (!result.max) {
			result.noDamage = 'nodamage';
			return result;
		}
		const fewest = Math.min(...usable.map(([n]) => n));
		const most = Math.max(...usable.map(([n]) => n));
		if (most > 1) result.hits = fewest === most ? `${most} hits` : `${fewest}-${most} hits`;
		if (perHit.length === 1) result.rolls = perHit[0];
		result.ko = koChance(perUse, defender.hp, defender.maxhp, residual);
	} catch (err: any) {
		result.noDamage = 'error';
		result.description ||= `${nameWithForm(attacker)} ${result.name}: ${err.message}`;
	} finally {
		battle.destroy();
	}
	return result;
}

export function calculate(options: CalcOptions): CalcResult {
	const { battle, pokemon } = setUpBattle(options);
	let summary: [CalcPokemon, CalcPokemon];
	let faster: 0 | 1 | null;
	let weather: string, terrain: string;
	const moveids: [ID[], ID[]] = [[], []];
	try {
		summary = [describePokemon(battle, pokemon[0]), describePokemon(battle, pokemon[1])];
		const speeds = pokemon.map(mon => mon.getActionSpeed());
		faster = speeds[0] === speeds[1] ? null : speeds[0] > speeds[1] ? 0 : 1;
		weather = battle.field.weather ? WEATHER_NAMES[battle.field.weather] || battle.field.getWeather().name : '';
		terrain = battle.field.terrain ? battle.field.getTerrain().name : '';
		for (const [i, mon] of pokemon.entries()) {
			// (the moves it has now, after any form change)
			for (const slot of mon.baseMoveSlots) {
				const id = toID(slot.id);
				if (id && !moveids[i].includes(id)) moveids[i].push(id);
			}
		}
	} finally {
		battle.destroy();
	}
	const residual: [number[], number[]] = [residualChanges(options, 0), residualChanges(options, 1)];
	const moves: [CalcMove[], CalcMove[]] = [
		moveids[0].map(id => calculateMove(options, 0, id, residual[1])),
		moveids[1].map(id => calculateMove(options, 1, id, residual[0])),
	];
	return { format: Dex.formats.get(options.format).name, weather, terrain, pokemon: summary, moves, residual, faster };
}

/** e.g. "45.1 - 53.3%" */
export function percentRange(move: CalcMove, maxhp: number) {
	const percent = (damage: number) => Math.floor(damage * 1000 / maxhp) / 10;
	return `${percent(move.min)} - ${percent(move.max)}%`;
}

/** e.g. "guaranteed 2HKO" or "34.8% chance to OHKO" */
export function koText(move: CalcMove) {
	if (!move.ko) return '';
	const name = move.ko.hits === 1 ? 'OHKO' : `${move.ko.hits}HKO`;
	if (move.ko.chance >= 1 - 1e-9) return `guaranteed ${name}`;
	const chance = Math.round(move.ko.chance * 1000) / 10;
	return `${chance || '<0.1'}% chance to ${name}`;
}
