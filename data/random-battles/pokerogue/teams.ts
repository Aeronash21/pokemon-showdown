/*
 * ===========================================================
 * POKÉROGUE RANDOM TEAMS
 * ===========================================================
 *
 * Random teams for [Gen 9] PokeRogue Random Battle (singles),
 * [Gen 9] PokeRogue FFA Random Battle and [Gen 9] PokeRogue 2v2.
 * Built on Showdown's Gen 9 generator with set data from
 * tools/pokerogue/build-random-sets.cjs:
 *
 *   sets.json          singles
 *   ffa-sets.json      FFA: singles-style, self-sufficient sets, generated
 *                      with the singles logic (no ally in a free-for-all)
 *   doubles-sets.json  2v2: doubles sets (Protect, Fake Out, redirection,
 *                      Helping Hand, speed control, spread attacks...)
 *
 * The builder adds these fields to each set:
 *
 *   level      this set's level (lower when its passive / egg moves
 *              make it stronger)
 *   required   moves the set is built around (egg moves, passive
 *              moves like Aerilate Extreme Speed); always kept
 *   item       an item the set always holds (Ultranecrozium Z, fixed sets)
 *   fixed      a set the user wrote (FIXED_SETS in the builder): its four
 *              moves and its ability are used exactly as written, with
 *   nature     its nature and
 *   gender     its gender
 *
 * Megas and Gigantamax forms (Max Mushrooms) have their own entries;
 * a team gets at most one of them, since only one can transform per
 * battle.
 */
import RandomTeams, {MoveCounter} from '../gen9/teams';
import type {PRNG, PRNGSeed} from '../../../sim/prng';

export interface PokeRogueTemplate extends RandomTeamsTypes.RandomSetData {
	level?: number;
	required?: string[];
	item?: string;
	fixed?: boolean;
	nature?: string;
	gender?: string;
}

/** Moves that only help an ally: useless when every other Pokémon is a foe. */
const FFA_REMOVED_MOVES = new Set([
	'followme', 'ragepowder', 'allyswitch', 'helpinghand', 'afteryou', 'coaching', 'decorate', 'instruct',
	'aromaticmist', 'holdhands', 'spotlight', 'healpulse', 'floralhealing', 'lifedew', 'quash', 'wideguard',
	'quickguard', 'matblock', 'craftyshield',
]);
/** Abilities that only affect an ally (useless in singles and FFA). */
export const ALLY_ONLY_ABILITIES = new Set([
	'battery', 'commander', 'costar', 'curiousmedicine', 'friendguard', 'healer', 'hospitality', 'minus', 'plus',
	'powerofalchemy', 'powerspot', 'receiver', 'symbiosis', 'telepathy',
]);
const KEEP_STATUS = new Set([
	'protect', 'detect', 'spikyshield', 'kingsshield', 'banefulbunker', 'silktrap', 'burningbulwark', 'recover',
	'roost', 'softboiled', 'moonlight', 'morningsun', 'synthesis', 'slackoff', 'milkdrink', 'shoreup',
	'strengthsap', 'wish', 'healorder', 'lunarblessing', 'spore', 'revivalblessing', 'stealthrock', 'stickyweb',
]);
/** 2v2: moves a doubles set is built around (kept over optional moves). */
const DOUBLES_KEEP = new Set([
	'followme', 'ragepowder', 'fakeout', 'helpinghand', 'tailwind', 'trickroom', 'wideguard', 'coaching', 'decorate',
	'instruct', 'pollenpuff', 'icywind', 'electroweb', 'snarl',
]);
/** Status moves that still work with a Choice item. */
const CHOICE_STATUS = new Set(['trick', 'switcheroo', 'healingwish', 'lunardance', 'memento', 'partingshot']);
export const ATE: {[passive: string]: string} = {
	aerilate: 'Flying', pixilate: 'Fairy', refrigerate: 'Ice', galvanize: 'Electric', dragonize: 'Dragon',
};

/** Protect-style moves (Speed Boost / Moody sets want one). */
const PROTECT_MOVES = ['protect', 'detect', 'spikyshield', 'kingsshield', 'banefulbunker', 'silktrap', 'burningbulwark',
	'obstruct'];
const PIVOT_MOVES = ['uturn', 'voltswitch', 'flipturn', 'partingshot', 'chillyreception', 'teleport', 'shedtail'];
const PRANKSTER_MOVES = ['thunderwave', 'taunt', 'encore', 'willowisp', 'reflect', 'lightscreen', 'substitute',
	'glare', 'nuzzle', 'haze', 'destinybond', 'memento', 'partingshot', 'nastyplot', 'calmmind', 'bulkup'];
const SETUP_MOVES: {[category: string]: string[]} = {
	Physical: ['dragondance', 'swordsdance', 'bulkup', 'victorydance', 'coil', 'shiftgear', 'curse', 'howl', 'honeclaws'],
	Special: ['nastyplot', 'calmmind', 'quiverdance', 'takeheart', 'tailglow', 'geomancy', 'torchsong', 'growth'],
};
/** Moves never added for a passive (charge / recharge turns, self-KO, only work in special cases...). */
export const PASSIVE_MOVE_BANS = new Set([
	'hyperbeam', 'gigaimpact', 'blastburn', 'frenzyplant', 'hydrocannon', 'rockwrecker', 'roaroftime', 'prismaticlaser',
	'eternabeam', 'meteorassault', 'selfdestruct', 'explosion', 'mistyexplosion', 'finalgambit', 'memento', 'focuspunch',
	'belch', 'lastresort', 'dreameater', 'synchronoise', 'fling', 'naturalgift', 'spitup', 'steelroller', 'burnup',
	'doubleshock', 'hyperspacefury', 'aurawheel', 'shelltrap', 'beakblast', 'dynamaxcannon', 'behemothblade',
	'behemothbash', 'uproar', 'rollout', 'iceball', 'furycutter', 'echoedvoice', 'round', 'lashout', 'revenge',
	'avalanche', 'payback', 'assurance', 'retaliate', 'stompingtantrum', 'temperflare', 'counter', 'mirrorcoat',
	'metalburst', 'comeuppance', 'bide', 'present', 'magnitude', 'trumpcard', 'wringout', 'crushgrip', 'naturepower',
	'secretpower', 'snore', 'firstimpression', 'fakeout', 'mattblock', 'suckerpunch', 'thunderclap', 'upperhand',
	'solarbeam', 'solarblade', 'skyattack', 'skullbash', 'razorwind', 'freezeshock', 'iceburn', 'meteorbeam',
	'electroshot', 'phantomforce', 'shadowforce', 'fly', 'bounce', 'dig', 'dive',
]);
const PASSIVE_ITEM_SWAPPABLE = new Set(['Leftovers', 'Heavy-Duty Boots', 'Sitrus Berry', 'Expert Belt', 'Life Orb',
	'Black Sludge']);
/** Abilities / passives that boost a kind of move: the set gets a strong move of that kind. */
export const MOVE_ABILITIES = ['ironfist', 'strongjaw', 'megalauncher', 'sharpness', 'punkrock', 'toughclaws', 'reckless',
	'technician', 'skilllink', 'transistor', 'dragonsmaw', 'steelworker', 'steelyspirit', 'rockypayload', 'waterbubble',
	'darkaura', 'fairyaura', 'galewings', 'triage', 'noguard', 'sheerforce', 'contrary', ...Object.keys(ATE)];
/** Attacks kept for what they do, not their power (never swapped for a stronger move of the same kind). */
const UTILITY_ATTACKS = new Set([...PIVOT_MOVES, 'rapidspin', 'mortalspin', 'knockoff', 'fakeout', 'nuzzle', 'icywind',
	'electroweb', 'snarl', 'foulplay', 'seismictoss', 'nightshade', 'superfang', 'saltcure', 'firstimpression', 'suckerpunch',
	'bodypress', 'dragontail', 'circlethrow', 'trick', 'ruination', 'finalgambit', 'endeavor', 'counter', 'mirrorcoat']);
/** Moves whose base power isn't in the data (friendship, weight...): about what they hit for. */
const VARIABLE_POWER: {[moveid: string]: number} = {
	return: 102, frustration: 102, pikapapow: 102, veeveevolley: 102, lowkick: 80, grassknot: 80, heavyslam: 80,
	heatcrash: 80, gyroball: 60, electroball: 60, risingvoltage: 105, expandingforce: 100, terrainpulse: 75, eruption: 120, waterspout: 120, dragonenergy: 120, crushgrip: 96,
	wringout: 96, acrobatics: 90, storedpower: 60, powertrip: 60, punishment: 60, flail: 100, reversal: 100,
};

/**
 * Attacks worth having next to a stronger one of the same type: they do
 * something else (recovery, priority, burns, HP-based power, crits...).
 */
const SPECIALIST_ATTACKS = new Set(['grassyglide', 'eruption', 'waterspout', 'dragonenergy', 'freezedry', 'breakingswipe',
	'flamecharge', 'trailblaze', 'poweruppunch', 'terablast', 'scald', 'snipeshot', 'acrobatics', 'facade', 'hex',
	'venoshock', 'weatherball', 'risingvoltage', 'expandingforce', 'terrainpulse', 'mistyexplosion', 'explosion',
	'selfdestruct', 'doubleshock', 'burnup']);
/** Moves that charge a turn first, and the weather that skips it. */
const CHARGE_MOVES: {[moveid: string]: string | null} = {
	solarbeam: 'sun', solarblade: 'sun', electroshot: 'rain', meteorbeam: null, geomancy: null, skyattack: null,
	skullbash: null, razorwind: null, freezeshock: null, iceburn: null,
};
/** Items that are used up (Acrobatics doubles once they're gone, Unburden activates). */
const CONSUMABLE_ITEMS = new Set(['Focus Sash', 'White Herb', 'Power Herb', 'Mental Herb', 'Mirror Herb', 'Air Balloon',
	'Weakness Policy', 'Booster Energy', 'Throat Spray', 'Red Card', 'Eject Button', 'Eject Pack', 'Electric Seed',
	'Grassy Seed', 'Misty Seed', 'Psychic Seed', 'Room Service', 'Adrenaline Orb', 'Blunder Policy', 'Absorb Bulb',
	'Cell Battery', 'Luminous Moss', 'Snowball']);
const SLEEP_MOVES = new Set(['spore', 'sleeppowder', 'hypnosis', 'yawn', 'sing', 'lovelykiss', 'grasswhistle', 'darkvoid',
	'relicsong']);
/** What sets each weather / terrain (abilities and moves). */
const WEATHER_SETTERS: {[id: string]: string} = {
	drought: 'sun', orichalcumpulse: 'sun', desolateland: 'sun', drizzle: 'rain', primordialsea: 'rain',
	sandstream: 'sand', sandspit: 'sand', snowwarning: 'snow',
	sunnyday: 'sun', raindance: 'rain', sandstorm: 'sand', snowscape: 'snow', chillyreception: 'snow', hail: 'snow',
};
const TERRAIN_SETTERS: {[id: string]: string} = {
	electricsurge: 'electric', hadronengine: 'electric', grassysurge: 'grassy', seedsower: 'grassy',
	psychicsurge: 'psychic', mistysurge: 'misty',
	electricterrain: 'electric', grassyterrain: 'grassy', psychicterrain: 'psychic', mistyterrain: 'misty',
};
/** Abilities that do nothing without a weather / terrain. */
const WEATHER_ABILITIES: {[ability: string]: string} = {
	swiftswim: 'rain', raindish: 'rain', hydration: 'rain', chlorophyll: 'sun', solarpower: 'sun', leafguard: 'sun',
	flowergift: 'sun', sandrush: 'sand', sandforce: 'sand', sandveil: 'sand', slushrush: 'snow', snowcloak: 'snow',
	icebody: 'snow',
};
const TERRAIN_ABILITIES: {[ability: string]: string} = {surgesurfer: 'electric', grasspelt: 'grassy'};
const attack = (move: Move) => move.category !== 'Status';
/** Abilities that only boost some moves: they do nothing without one. */
const ABILITY_NEEDS: {[ability: string]: (moves: Move[]) => boolean} = {
	ironfist: ms => ms.some(m => m.flags['punch'] && attack(m)),
	strongjaw: ms => ms.some(m => m.flags['bite']),
	megalauncher: ms => ms.some(m => m.flags['pulse'] && attack(m)),
	sharpness: ms => ms.some(m => m.flags['slicing']),
	punkrock: ms => ms.some(m => m.flags['sound'] && attack(m)),
	liquidvoice: ms => ms.some(m => m.flags['sound'] && attack(m)),
	toughclaws: ms => ms.some(m => m.flags['contact'] && attack(m)),
	reckless: ms => ms.some(m => m.recoil || m.hasCrashDamage),
	rockhead: ms => ms.some(m => m.recoil),
	technician: ms => ms.some(m => attack(m) && m.basePower > 0 && m.basePower <= 60),
	skilllink: ms => ms.some(m => m.multihit),
	transistor: ms => ms.some(m => m.type === 'Electric' && attack(m)),
	dragonsmaw: ms => ms.some(m => m.type === 'Dragon' && attack(m)),
	steelworker: ms => ms.some(m => m.type === 'Steel' && attack(m)),
	steelyspirit: ms => ms.some(m => m.type === 'Steel' && attack(m)),
	rockypayload: ms => ms.some(m => m.type === 'Rock' && attack(m)),
	darkaura: ms => ms.some(m => m.type === 'Dark' && attack(m)),
	fairyaura: ms => ms.some(m => m.type === 'Fairy' && attack(m)),
	galewings: ms => ms.some(m => m.type === 'Flying'),
	triage: ms => ms.some(m => m.flags['heal'] || m.drain),
	sheerforce: ms => ms.some(m => m.secondaries || (m as AnyObject).hasSheerForce),
	serenegrace: ms => ms.some(m => m.secondaries),
	prankster: ms => ms.some(m => !attack(m)),
	hugepower: ms => ms.some(m => m.category === 'Physical'),
	purepower: ms => ms.some(m => m.category === 'Physical'),
	hustle: ms => ms.some(m => m.category === 'Physical'),
	gorillatactics: ms => ms.some(m => m.category === 'Physical'),
	...Object.fromEntries(Object.keys(ATE).map(ate => [ate, (ms: Move[]) => ms.some(m => m.type === 'Normal' && attack(m))])),
};

export class PokeRogueTeams extends RandomTeams {
	override randomSets: {[species: string]: RandomTeamsTypes.RandomSpeciesData} = require('./sets.json');
	override randomDoublesSets: {[species: string]: RandomTeamsTypes.RandomSpeciesData} = require('./doubles-sets.json');
	randomFFASets: {[species: string]: RandomTeamsTypes.RandomSpeciesData} = require('./ffa-sets.json');

	constructor(format: Format | string, prng: PRNG | PRNGSeed | null) {
		super(format, prng);
		// FFA: its own pool, for both the team (species list) and the sets.
		if (this.isFFA) {
			this.randomSets = this.randomFFASets;
			this.randomDoublesSets = this.randomFFASets;
		}
	}

	protected get isFFA() {
		return this.format.gameType === 'freeforall';
	}

	/** Formats where each Pokémon has an ally next to it. */
	protected get hasAllies() {
		return this.format.gameType === 'doubles' || this.format.gameType === 'multi';
	}

	/**
	 * The Gen 9 move pool culling can look up a MOVE_PAIRS move that an
	 * earlier pair already removed (Protect with both Wish and Leech Seed).
	 */
	override fastPop(list: any[], index: number) {
		if (index === -1) return undefined;
		return super.fastPop(list, index);
	}

	/** Megas and Gigantamax forms: species that need their transformation item. */
	protected isTransformation(species: Species) {
		return !!(species.battleOnly && (species.requiredItem || species.requiredItems));
	}

	/**
	 * Base forms are listed as often as their Mega / Gigantamax forms,
	 * so a Pokémon with a transformation shows up transformed about
	 * half of the time.
	 */
	override getPokemonPool(
		type: string,
		pokemonToExclude: RandomTeamsTypes.RandomSet[] = [],
		isMonotype = false,
		pokemonList: string[]
	): [{[k: string]: string[]}, string[]] {
		const [pool, baseSpeciesPool] = super.getPokemonPool(type, pokemonToExclude, isMonotype, pokemonList);
		for (const baseSpecies in pool) {
			const formes = pool[baseSpecies];
			const transformations = formes.filter(id => this.isTransformation(this.dex.species.get(id)));
			const others = formes.filter(id => !transformations.includes(id));
			if (!transformations.length || !others.length) continue;
			while (others.length < transformations.length) others.push(...others.slice(0, transformations.length - others.length));
			pool[baseSpecies] = [...others, ...transformations];
		}
		return [pool, baseSpeciesPool];
	}

	/**
	 * Only forms that exist in PokéRogue (no Pikachu in caps, which the
	 * Gen 9 generator hands out).
	 */
	override getForme(species: Species): string {
		// Partner Pikachu stays Partner Pikachu (the Gen 9 generator turns every
		// Pikachu into a random one).
		if (species.id === 'pikachustarter') return species.name;
		// G-Max Pikachu / Eevee start out as the partner forms (which Gigantamax
		// into the regular G-Max forms).
		if (species.id === 'pikachugmax') return 'Pikachu-Starter';
		if (species.id === 'eeveegmax') return 'Eevee-Starter';
		// A form reached from more than one (Mega Zygarde) starts as the first:
		// Zygarde, which Power Construct makes Complete Forme so it can Mega Evolve.
		if (Array.isArray(species.battleOnly)) return species.battleOnly[0];
		const forme = super.getForme(species);
		const result = this.dex.species.get(forme);
		if ((result as AnyObject).pokeRogue) return forme;
		if (typeof species.battleOnly === 'string') return species.battleOnly;
		return species.name;
	}

	/** Only one Mega / Gigantamax Pokémon per team. */
	override getPokemonCompatibility(
		species: Species,
		pokemon: RandomTeamsTypes.RandomSet[],
		isDoubles = false
	): boolean {
		if (this.isTransformation(species) && pokemon.some(set => {
			const item = this.dex.items.get(set.item);
			return !!item.megaStone;
		})) {
			return false;
		}
		// Passives set weather too (Gen 9's lists only know the usual setters): no
		// Pokémon whose passive sets a different weather from the team's.
		const passiveWeather = WEATHER_SETTERS[this.dex.toID((species as AnyObject).passive || '')];
		if (passiveWeather) {
			for (const set of pokemon) {
				const passive = (set as AnyObject).passive === false ? '' :
					(this.dex.species.get(set.species) as AnyObject).passive || '';
				for (const source of [this.battleAbility(set), passive, ...set.moves]) {
					const weather = WEATHER_SETTERS[this.dex.toID(source)];
					if (weather && weather !== passiveWeather) return false;
				}
			}
		}
		return super.getPokemonCompatibility(species, pokemon, isDoubles);
	}

	override getAbility(
		types: Set<string>,
		moves: Set<string>,
		abilities: string[],
		counter: MoveCounter,
		teamDetails: RandomTeamsTypes.TeamDetails,
		species: Species,
		isLead: boolean,
		isDoubles: boolean,
		teraType: string,
		role: RandomTeamsTypes.Role,
	): string {
		// No allies in singles or FFA (and no Dondozo to command in 2v2).
		const useful = abilities.filter(a => {
			const id = this.dex.toID(a);
			return this.hasAllies ? id !== 'commander' : !ALLY_ONLY_ABILITIES.has(id);
		});
		return super.getAbility(types, moves, useful.length ? useful : abilities, counter, teamDetails, species,
			isLead, isDoubles, teraType, role);
	}

	override randomSet(
		s: string | Species,
		teamDetails: RandomTeamsTypes.TeamDetails = {},
		isLead = false,
		isDoubles = false
	): RandomTeamsTypes.RandomSet {
		const species = this.dex.species.get(s);
		const isFFA = this.isFFA;
		// FFA sets are singles sets: no ally, so the singles move / item logic fits.
		if (isFFA) isDoubles = false;
		const table = isDoubles ? this.randomDoublesSets : this.randomSets;
		const data = table[species.id];
		const all = data.sets as PokeRogueTemplate[];

		const options = [...all];
		let template!: PokeRogueTemplate;
		let set!: RandomTeamsTypes.RandomSet;
		// Try another template if the Gen 9 move selection fails on one.
		for (let attempt = 0; ; attempt++) {
			const index = this.random(options.length);
			template = options[index];
			const trimmed: PokeRogueTemplate = isFFA ? {
				...template,
				movepool: template.movepool.filter(m => !FFA_REMOVED_MOVES.has(this.dex.toID(m))),
			} : template;
			const paradoxLead = isLead && template.role === 'Fast Bulky Setup' &&
				template.abilities?.some(a => ['Protosynthesis', 'Quark Drive'].includes(a));
			data.sets = [trimmed];
			try {
				set = super.randomSet(species, teamDetails, paradoxLead ? false : isLead, isDoubles);
				template = trimmed;
				break;
			} catch (err) {
				options.splice(index, 1);
				if (!options.length || attempt >= 5) throw err;
			} finally {
				data.sets = all;
			}
		}

		if (template.fixed) {
			this.fixedSets.add(set);
			return this.applyFixedSet(set, template);
		}
		this.addRequiredMoves(set, template, species);
		this.trimMoves(set, template, species);
		this.fillMoves(set, template);
		if (typeof template.level === 'number' && !this.adjustLevel) set.level = template.level;
		if (template.item) set.item = template.item;
		// Gigantamax with Galarica Wreath (an item every client knows)
		if (set.item === 'Max Mushrooms') set.item = 'Galarica Wreath';
		this.fitPassiveMoves(set, template, species);
		this.removeDuplicateAttacks(set, template, species);
		this.fixChoiceItem(set);
		this.fitPassiveItem(set, species);
		this.replaceUnworkableMoves(set, template, species);
		this.fixChoiceItem(set);
		this.fitItem(set, template, species);
		// No EVs in PokéRogue random battles (the teambuilder formats keep them).
		set.evs = {hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0};
		return set;
	}

	/**
	 * Fixes that need the whole team: abilities that need a weather or terrain
	 * nobody sets, two Pokémon setting different weathers, abilities that boost
	 * moves the set doesn't have, Aurora Veil without snow, Solar Beam without
	 * sun. (Fusion teams come through here too.)
	 */
	override randomTeam() {
		this.fixedSets = new WeakSet();
		const team = super.randomTeam();
		this.polishTeam(team);
		return team;
	}

	/** Sets written by hand (FIXED_SETS): left exactly as they are. */
	protected fixedSets = new WeakSet<RandomTeamsTypes.RandomSet>();

	/** An attack that's worth keeping next to a stronger one of its type. */
	protected isSpecialistAttack(move: Move) {
		if (move.priority > 0 || UTILITY_ATTACKS.has(move.id) || SPECIALIST_ATTACKS.has(move.id) || move.drain ||
			move.willCrit || move.multihit) return true;
		// (a burn / paralysis / poison chance of 30% or more)
		if (move.secondaries?.some(s => s.status && (s.chance || 100) >= 30)) return true;
		// spread and single-target attacks next to each other, with more than one foe
		return (this.hasAllies || this.isFFA) && ['allAdjacentFoes', 'allAdjacent'].includes(move.target);
	}

	/** The type a move has for this set (Aerilate and the like). */
	protected moveTypeFor(move: Move, effects: ID[]) {
		const ate = effects.find(e => ATE[e]);
		return move.type === 'Normal' && ate && move.category !== 'Status' ? ATE[ate] : move.type;
	}

	/**
	 * Two attacks of the same type and category that do the same job (Axe Kick
	 * and High Jump Kick, Earthquake and High Horsepower): the weaker one makes
	 * way for coverage from the set's move pool. The moves the set is built
	 * around stay.
	 */
	protected removeDuplicateAttacks(set: RandomTeamsTypes.RandomSet, template: PokeRogueTemplate, species: Species) {
		const required = new Set((template.required || []).map(m => this.dex.moves.get(m).id));
		const effects = this.setEffects(set, species);
		for (let pass = 0; pass < 2; pass++) {
			const attacks = set.moves.map(m => this.dex.moves.get(m))
				.filter(m => m.category !== 'Status' && !this.isSpecialistAttack(m));
			let drop: Move | null = null;
			for (const [i, a] of attacks.entries()) {
				for (const b of attacks.slice(i + 1)) {
					if (drop || a.category !== b.category || this.moveTypeFor(a, effects) !== this.moveTypeFor(b, effects)) continue;
					const [weaker, stronger] = this.passivePower(effects, a, species) < this.passivePower(effects, b, species) ?
						[a, b] : [b, a];
					drop = !required.has(weaker.id) ? weaker : !required.has(stronger.id) ? stronger : null;
				}
			}
			if (!drop) return;
			const replacement = this.replacementMove(set, template, species, drop, true, true);
			if (!replacement) return;
			set.moves[set.moves.findIndex(m => this.dex.toID(m) === drop.id)] = replacement;
		}
	}

	/** Why a move can't work on this set, if it can't. */
	protected unworkable(move: Move, set: RandomTeamsTypes.RandomSet, species: Species) {
		const ids = set.moves.map(m => this.dex.toID(m));
		const effects = this.setEffects(set, species);
		switch (move.id) {
		case 'dreameater': return !ids.some(id => SLEEP_MOVES.has(id)) && !effects.includes('comatose' as ID);
		case 'sleeptalk': case 'snore': return !ids.includes('rest' as ID) && !effects.includes('comatose' as ID);
		case 'spitup': case 'swallow': return !ids.includes('stockpile' as ID);
		case 'belch': case 'stuffcheeks': case 'naturalgift': return !set.item.endsWith(' Berry');
		case 'burnup': return !species.types.includes('Fire');
		case 'doubleshock': return !species.types.includes('Electric');
		case 'lastresort': case 'synchronoise': return true;
		}
		return false;
	}

	/**
	 * A move from the set's move pool to replace `old` (coverage of a new type
	 * when it's an attack): the strongest that fits, of the same category if
	 * there is one.
	 */
	protected replacementMove(
		set: RandomTeamsTypes.RandomSet, template: PokeRogueTemplate, species: Species, old: Move, newType: boolean,
		attacksOnly = false
	): ID | null {
		const effects = this.setEffects(set, species);
		const have = new Set(set.moves.map(m => this.dex.toID(m)));
		const types = new Set(set.moves.map(m => this.dex.moves.get(m))
			.filter(m => m.category !== 'Status' && m.id !== old.id).map(m => this.moveTypeFor(m, effects)));
		const pool = (this.fixedSets.has(set) ? [] : template.movepool).map(m => this.dex.moves.get(m)).filter(m =>
			!have.has(m.id) && !this.unworkable(m, set, species) && (!attacksOnly || m.category !== 'Status') &&
			(!newType || m.category === 'Status' || !types.has(this.moveTypeFor(m, effects))) &&
			!(this.hasAllies ? false : FFA_REMOVED_MOVES.has(m.id)));
		if (!pool.length) return null;
		const wantAttack = old.category !== 'Status';
		const score = (m: Move) => (m.category === old.category ? 1000 : (m.category !== 'Status') === wantAttack ? 500 : 0) +
			this.passivePower(effects, m, species);
		return pool.reduce((best, m) => score(m) > score(best) ? m : best).id;
	}

	/** Moves that can't work on the set (Sleep Talk without Rest, Belch without a Berry...) are replaced. */
	protected replaceUnworkableMoves(set: RandomTeamsTypes.RandomSet, template: PokeRogueTemplate, species: Species) {
		for (const [i, name] of set.moves.entries()) {
			const move = this.dex.moves.get(name);
			if (!this.unworkable(move, set, species)) continue;
			const replacement = this.replacementMove(set, template, species, move, move.category !== 'Status');
			if (replacement) set.moves[i] = replacement;
		}
	}

	/**
	 * Items the set's moves and passive call for: Black Sludge rather than
	 * Leftovers on a Poison type, Power Herb for Geomancy / Meteor Beam and the
	 * like, no Air Balloon on a Levitate or Flying Pokémon, and no held item to
	 * hold back Acrobatics (another Flying attack takes its place instead).
	 */
	protected fitItem(set: RandomTeamsTypes.RandomSet, template: PokeRogueTemplate, species: Species) {
		const item = this.dex.items.get(set.item);
		if (item.megaStone || item.zMove || template.item) {
			// (no room for Power Herb: a move that doesn't charge instead of Geomancy and the like)
			for (const [i, name] of set.moves.entries()) {
				const move = this.dex.moves.get(name);
				if (!(move.id in CHARGE_MOVES) || CHARGE_MOVES[move.id]) continue;
				const replacement = this.replacementMove(set, template, species, move, move.category !== 'Status');
				if (replacement && !(replacement in CHARGE_MOVES)) set.moves[i] = replacement;
			}
			return;
		}
		const effects = this.setEffects(set, species);
		const ids = set.moves.map(m => this.dex.toID(m));
		if (ids.some(id => id in CHARGE_MOVES && !CHARGE_MOVES[id])) set.item = 'Power Herb';
		if (set.item === 'Air Balloon' && (species.types.includes('Flying') || effects.includes('levitate' as ID))) {
			set.item = 'Leftovers';
		}
		if (set.item === 'Leftovers' && species.types.includes('Poison')) set.item = 'Black Sludge';
		this.fixAcrobatics(set, species, this.pokeRogueMoves(species));
	}

	/** The strongest attack it learns that the set doesn't have, of a type it has none of (and of `type`, if given). */
	protected newAttack(set: RandomTeamsTypes.RandomSet, species: Species, learnable: Set<ID>, type?: string) {
		const effects = this.setEffects(set, species);
		const moves = set.moves.map(m => this.dex.moves.get(m));
		const types = new Set(moves.filter(m => m.category !== 'Status').map(m => this.moveTypeFor(m, effects)));
		const physical = moves.filter(m => m.category === 'Physical').length;
		const special = moves.filter(m => m.category === 'Special').length;
		const category = physical > special ? 'Physical' : special > physical ? 'Special' : null;
		const options = [...learnable].map(id => this.dex.moves.get(id)).filter(m =>
			m.category !== 'Status' && !moves.some(have => have.id === m.id) && !(m.id in CHARGE_MOVES) &&
			!PASSIVE_MOVE_BANS.has(m.id) && !this.unworkable(m, set, species) && (category ? m.category === category : true) &&
			(type ? this.moveTypeFor(m, effects) === type : !types.has(this.moveTypeFor(m, effects))) &&
			this.rawPower(m, effects) >= 60);
		if (!options.length) return null;
		return options.reduce((a, b) => this.passivePower(effects, b, species) > this.passivePower(effects, a, species) ? b : a);
	}

	/** Acrobatics with an item that's never used up: another Flying attack instead. */
	protected fixAcrobatics(set: RandomTeamsTypes.RandomSet, species: Species, learnable: Set<ID>) {
		const index = set.moves.findIndex(m => this.dex.toID(m) === 'acrobatics');
		if (index < 0 || !set.item || CONSUMABLE_ITEMS.has(set.item) || set.item.endsWith(' Berry')) return;
		const flying = this.newAttack({...set, moves: set.moves.filter((m, i) => i !== index)}, species, learnable, 'Flying');
		if (flying) set.moves[index] = flying.id;
	}

	/** The abilities a set could have instead (none for Megas, which change ability, or hand-written sets). */
	protected abilityChoices(set: RandomTeamsTypes.RandomSet) {
		if (this.fixedSets.has(set) || this.dex.items.get(set.item).megaStone) return [];
		// (a fusion's ability comes from its second Pokémon)
		const source = this.dex.species.get(set.fusion || set.species);
		return [...new Set(Object.values(source.abilities))].filter(a => a && this.dex.abilities.get(a).exists);
	}

	/** Does the ability do nothing on this set, in this team? */
	protected uselessAbility(ability: ID, set: RandomTeamsTypes.RandomSet, weathers: Set<string>, terrains: Set<string>) {
		const moves = set.moves.map(m => this.dex.moves.get(m));
		if (WEATHER_ABILITIES[ability] && !weathers.has(WEATHER_ABILITIES[ability])) return true;
		if (TERRAIN_ABILITIES[ability] && !terrains.has(TERRAIN_ABILITIES[ability])) return true;
		if (ABILITY_NEEDS[ability] && !ABILITY_NEEDS[ability](moves)) return true;
		if (!this.hasAllies && ALLY_ONLY_ABILITIES.has(ability)) return true;
		if (['harvest', 'cheekpouch', 'ripen', 'gluttony'].includes(ability) && !set.item.endsWith(' Berry')) return true;
		if (ability === 'unburden' && !CONSUMABLE_ITEMS.has(set.item) && !set.item.endsWith(' Berry')) return true;
		if (ability === 'contrary' && moves.some(m => m.category === 'Status' && m.target === 'self' &&
			Object.values(m.boosts || {}).some(b => b > 0))) return true;
		return false;
	}

	/** Another of the set's abilities, if one is better here (the highest-rated that does something). */
	protected switchAbility(
		set: RandomTeamsTypes.RandomSet, weathers: Set<string>, terrains: Set<string>, avoidWeather: boolean
	) {
		const passive = this.dex.toID((this.dex.species.get(set.species) as AnyObject).passive || '');
		const current = this.dex.toID(set.ability);
		const choices = this.abilityChoices(set).map(a => this.dex.abilities.get(a)).filter(a =>
			a.id !== current && a.id !== passive && !this.uselessAbility(a.id, set, weathers, terrains) &&
			!(avoidWeather && WEATHER_SETTERS[a.id]));
		if (!choices.length) return false;
		set.ability = choices.reduce((best, a) => a.rating > best.rating ? a : best).name;
		return true;
	}

	/** The ability it battles with: a Mega's (or a Primal's) once it transforms. */
	protected battleAbility(set: RandomTeamsTypes.RandomSet) {
		const item = this.dex.items.get(set.item);
		const forme = item.megaStone?.[set.species] ||
			(item.id === 'redorb' && set.species === 'Groudon' ? 'Groudon-Primal' : '') ||
			(item.id === 'blueorb' && set.species === 'Kyogre' ? 'Kyogre-Primal' : '');
		return this.dex.toID(forme ? this.dex.species.get(forme).abilities[0] : set.ability);
	}

	protected polishTeam(team: RandomTeamsTypes.RandomSet[]) {
		const passiveOf = (set: RandomTeamsTypes.RandomSet) => (set as AnyObject).passive === false ? '' :
			this.dex.toID((this.dex.species.get(set.species) as AnyObject).passive || '');
		const sources = (table: {[id: string]: string}) => {
			const found: {set: RandomTeamsTypes.RandomSet, kind: 'ability' | 'passive' | 'move', value: string}[] = [];
			for (const set of team) {
				const ability = this.battleAbility(set);
				if (table[ability]) found.push({set, kind: 'ability', value: table[ability]});
				if (table[passiveOf(set)]) found.push({set, kind: 'passive', value: table[passiveOf(set)]});
				for (const move of set.moves) {
					if (table[this.dex.toID(move)]) found.push({set, kind: 'move', value: table[this.dex.toID(move)]});
				}
			}
			return found;
		};
		const terrains = new Set(sources(TERRAIN_SETTERS).map(s => s.value));

		// One weather per team: the first that can't be changed (a passive, a move,
		// an ability with no alternative) stays; other weather abilities make way.
		let weatherSources = sources(WEATHER_SETTERS);
		if (new Set(weatherSources.map(s => s.value)).size > 1) {
			const fixed = weatherSources.find(s => s.kind !== 'ability' || this.abilityChoices(s.set).length <= 1) ||
				weatherSources[0];
			for (const source of weatherSources) {
				if (source.kind !== 'ability' || source.value === fixed.value) continue;
				this.switchAbility(source.set, new Set([fixed.value]), terrains, true);
			}
			weatherSources = sources(WEATHER_SETTERS);
		}
		const weathers = new Set(weatherSources.map(s => s.value));

		for (const set of team) {
			if (this.fixedSets.has(set)) continue;
			if (this.uselessAbility(this.dex.toID(set.ability), set, weathers, terrains)) {
				// (never a new weather: it could leave someone else's weather ability with nothing)
				this.switchAbility(set, weathers, terrains, true);
			}
			const ids = set.moves.map(m => this.dex.toID(m));
			const species = this.dex.species.get(set.species);
			const item = this.dex.items.get(set.item);
			// Aurora Veil needs snow: Reflect or Light Screen instead
			if (ids.includes('auroraveil' as ID) && !weathers.has('snow')) {
				const learnable = this.pokeRogueMoves(species);
				const screen = ['reflect', 'lightscreen'].find(id => learnable.has(id as ID) && !ids.includes(id as ID));
				if (screen) set.moves[ids.indexOf('auroraveil' as ID)] = screen;
			}
			// Solar Beam without sun, Electro Shot without rain: Power Herb
			if (!item.megaStone && !item.zMove &&
				ids.some(id => id in CHARGE_MOVES && CHARGE_MOVES[id] && !weathers.has(CHARGE_MOVES[id]!))) {
				set.item = 'Power Herb';
			}
			// (a fusion's moves can change after its set is built)
			const learnable = new Set([...this.pokeRogueMoves(species),
				...(set.fusion ? this.pokeRogueMoves(this.dex.species.get(set.fusion)) : [])]);
			this.fixAcrobatics(set, species, learnable);
			// Weather Ball without a weather: an attack of a new type
			if (ids.includes('weatherball' as ID) && !weathers.size) {
				const replacement = this.newAttack(set, species, learnable);
				if (replacement) set.moves[ids.indexOf('weatherball' as ID)] = replacement.id;
			}
			// No item (Acrobatics that made way for another move)
			if (!set.item && !set.moves.some(m => this.dex.toID(m) === 'acrobatics')) {
				const attacks = set.moves.filter(m => this.dex.moves.get(m).category !== 'Status').length;
				set.item = attacks >= 3 ? 'Life Orb' : species.types.includes('Poison') ? 'Black Sludge' : 'Leftovers';
			}
		}
	}

	/**
	 * The Gen 9 generator hands out Choice Scarf for moves like Dragon
	 * Energy or Water Spout (and always to Rampardos in doubles), which
	 * can clash with PokéRogue egg moves like Dragon Dance or Recover.
	 * Assault Vest can clash with a status move added for the passive
	 * (Protect for Speed Boost, Shed Tail as Regenerator's pivot).
	 */
	protected fixChoiceItem(set: RandomTeamsTypes.RandomSet) {
		if (set.item === 'Assault Vest' && set.moves.some(m => this.dex.moves.get(m).category === 'Status')) {
			set.item = 'Leftovers';
			return;
		}
		if (!set.item.startsWith('Choice')) return;
		const moves = set.moves.map(m => this.dex.moves.get(m));
		const status = moves.filter(m => m.category === 'Status' && !CHOICE_STATUS.has(m.id));
		if (!status.length) return;
		const setupOnly = status.every(m => m.boosts && m.target === 'self' && !m.heal);
		const hpBased = moves.some(m => ['dragonenergy', 'eruption', 'waterspout'].includes(m.id));
		set.item = setupOnly && !hpBased ? 'Life Orb' : 'Leftovers';
	}

	/**
	 * Put the moves the set is built around back in if the Gen 9
	 * generator left them out, replacing the least important move
	 * (same-type attack, then an optional status move, then the
	 * weakest coverage attack).
	 */
	protected addRequiredMoves(set: RandomTeamsTypes.RandomSet, template: PokeRogueTemplate, species: Species) {
		const required = (template.required || []).map(name => this.dex.moves.get(name).id)
			.filter(id => template.movepool.some(m => this.dex.toID(m) === id));
		const passive = this.dex.toID((species as AnyObject).passive || '');
		const typeOf = (move: Move) => (move.type === 'Normal' && ATE[passive]) ? ATE[passive] : move.type;

		for (const id of required) {
			const moveIDs = set.moves.map(m => this.dex.toID(m));
			if (moveIDs.includes(id)) continue;
			const needed = this.dex.moves.get(id);
			const candidates = moveIDs
				.map((moveID, index) => ({index, move: this.dex.moves.get(moveID)}))
				.filter(c => !required.includes(c.move.id));
			if (!candidates.length) continue;

			const rank = ({move}: {move: Move}) => {
				if (needed.category !== 'Status' && move.category !== 'Status' && typeOf(move) === typeOf(needed)) return 0;
				if (this.hasAllies && DOUBLES_KEEP.has(move.id)) return 5;
				if (move.category === 'Status') {
					if (KEEP_STATUS.has(move.id) || (move.boosts && move.target === 'self')) return 5;
					return 1;
				}
				const stab = species.types.includes(typeOf(move));
				// never replace the only STAB attack
				const stabAttacks = set.moves.map(m => this.dex.moves.get(m))
					.filter(m => m.category !== 'Status' && species.types.includes(typeOf(m)));
				if (stab && stabAttacks.length === 1) return 6;
				return (stab ? 4 : 2) + move.basePower / 1000;
			};
			candidates.sort((a, b) => rank(a) - rank(b));
			set.moves[candidates[0].index] = id;
		}
	}

	/**
	 * The Gen 9 generator can enforce more than four moves when a set has
	 * several must-have moves (setup, STAB, recovery...). Keep four:
	 * drop extra attacks of a type already covered, then optional status
	 * moves, then the weakest coverage.
	 */
	protected trimMoves(set: RandomTeamsTypes.RandomSet, template: PokeRogueTemplate, species: Species) {
		if (set.moves.length <= this.maxMoveCount) return;
		const required = new Set((template.required || []).map(name => this.dex.moves.get(name).id));
		while (set.moves.length > this.maxMoveCount) {
			const moves = set.moves.map(id => this.dex.moves.get(id));
			const typeCount: {[type: string]: number} = {};
			for (const m of moves) if (m.category !== 'Status') typeCount[m.type] = (typeCount[m.type] || 0) + 1;
			const score = (m: Move) => {
				if (required.has(m.id)) return 100;
				if (m.category === 'Status') {
					return KEEP_STATUS.has(m.id) || (m.boosts && m.target === 'self') ? 50 : 10;
				}
				const stab = species.types.includes(m.type);
				return (typeCount[m.type] > 1 ? 0 : 20) + (stab ? 20 : 0) + m.basePower / 10;
			};
			let worst = 0;
			for (let i = 1; i < moves.length; i++) if (score(moves[i]) < score(moves[worst])) worst = i;
			set.moves.splice(worst, 1);
		}
	}

	/** A set written by hand: exactly its moves, ability, item, nature and gender. */
	protected applyFixedSet(set: RandomTeamsTypes.RandomSet, template: PokeRogueTemplate) {
		set.moves = template.movepool.map(m => this.dex.toID(m));
		// Hidden Power's type comes from the move name (Hidden Power Rock)
		const hiddenPower = set.moves.find(id => id.startsWith('hiddenpower') && id !== 'hiddenpower');
		if (hiddenPower) (set as RandomTeamsTypes.RandomSet & {hpType?: string}).hpType = this.dex.types.get(hiddenPower.slice(11)).name;
		set.ability = template.abilities![0];
		if (template.item) set.item = template.item;
		if (template.nature) set.nature = template.nature;
		if (template.gender) set.gender = template.gender;
		if (typeof template.level === 'number' && !this.adjustLevel) set.level = template.level;
		set.evs = {hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0};
		return set;
	}

	/**
	 * The Gen 9 generator can stop at three moves when the only moves left
	 * are MOVE_PAIRS it has no room for (Leech Seed + Protect / Substitute).
	 */
	protected fillMoves(set: RandomTeamsTypes.RandomSet, template: PokeRogueTemplate) {
		const have = new Set(set.moves.map(m => this.dex.toID(m)));
		const rest = template.movepool.map(m => this.dex.toID(m)).filter(id => !have.has(id));
		while (set.moves.length < this.maxMoveCount && rest.length) {
			set.moves.push(this.sampleNoReplace(rest));
		}
	}

	/** Every move the species can have in PokéRogue (battle-only forms use their base form's). */
	protected pokeRogueMoves(species: Species): Set<ID> {
		let current: Species | null = species;
		for (let i = 0; current && i < 3; i++) {
			const data = this.dex.data.Learnsets[current.id] as AnyObject | undefined;
			if (data?.pokeRogue && data.learnset) return new Set(Object.keys(data.learnset) as ID[]);
			const from: string | string[] | undefined = current.battleOnly || current.changesFrom ||
				(current.isCosmeticForme ? current.baseSpecies : undefined);
			const next: Species = this.dex.species.get(Array.isArray(from) ? from[0] : from || '');
			current = next.exists && next.id !== current.id ? next : null;
		}
		return new Set();
	}

	/**
	 * How much an ability (or passive, and the weather / terrain it sets) is
	 * worth to a move: 1 = nothing, 1.5 = a 50% boost.
	 */
	protected passiveBoost(passive: ID, move: Move, species: Species) {
		const f = move.flags;
		switch (passive) {
		case 'ironfist': return f['punch'] ? 1.2 : 1;
		case 'strongjaw': return f['bite'] ? 1.5 : 1;
		case 'megalauncher': return f['pulse'] ? 1.5 : 1;
		case 'sharpness': return f['slicing'] ? 1.5 : 1;
		case 'punkrock': return f['sound'] ? 1.3 : 1;
		case 'toughclaws': return f['contact'] ? 1.3 : 1;
		case 'reckless': return move.recoil || move.hasCrashDamage ? 1.2 : 1;
		case 'rockhead': return move.recoil ? 1.15 : 1;
		case 'technician': return move.basePower <= 60 ? 1.5 : 1;
		case 'skilllink': return move.multihit ? 1.4 : 1;
		case 'transistor': return move.type === 'Electric' ? 1.3 : 1;
		case 'dragonsmaw': return move.type === 'Dragon' ? 1.5 : 1;
		case 'steelworker': case 'steelyspirit': return move.type === 'Steel' ? 1.5 : 1;
		case 'rockypayload': return move.type === 'Rock' ? 1.5 : 1;
		case 'waterbubble': return move.type === 'Water' ? 2 : 1;
		case 'darkaura': return move.type === 'Dark' ? 1.33 : 1;
		case 'fairyaura': return move.type === 'Fairy' ? 1.33 : 1;
		// +1 priority (at full HP): worth about as much as a 50% boost
		case 'galewings': return move.type === 'Flying' ? 1.5 : 1;
		// +3 priority for draining attacks
		case 'triage': return move.drain ? 1.5 : 1;
		case 'sheerforce': return move.secondary || move.secondaries ? 1.3 : 1;
		case 'serenegrace': return move.secondary?.volatileStatus === 'flinch' || move.secondary?.chance ? 1.15 : 1;
		case 'noguard': return typeof move.accuracy === 'number' && move.accuracy < 100 ? 100 / move.accuracy : 1;
		case 'compoundeyes':
			return typeof move.accuracy === 'number' && move.accuracy < 100 ? Math.min(100, move.accuracy * 1.3) / move.accuracy : 1;
		case 'contrary': return move.self?.boosts && Object.values(move.self.boosts).some(v => v! < 0) ? 1.3 : 1;
		case 'drought': case 'orichalcumpulse':
			return move.type === 'Fire' ? 1.5 : move.type === 'Water' ? 0.5 : 1;
		case 'drizzle': case 'primordialsea':
			if (['thunder', 'hurricane'].includes(move.id)) return 100 / (move.accuracy as number);
			return move.type === 'Water' ? 1.5 : move.type === 'Fire' ? 0.5 : 1;
		case 'snowwarning': return move.id === 'blizzard' ? 100 / (move.accuracy as number) : 1;
		case 'electricsurge': case 'hadronengine': return move.id === 'risingvoltage' ? 2 : move.type === 'Electric' ? 1.3 : 1;
		case 'psychicsurge': return move.id === 'expandingforce' ? 1.5 : move.type === 'Psychic' ? 1.3 : 1;
		case 'grassysurge': return move.type === 'Grass' ? 1.3 : 1;
		case 'sniper': case 'superluck': return move.critRatio && move.critRatio > 1 ? 1.2 : 1;
		case 'parentalbond': return move.multihit ? 1 : 1.25;
		}
		if (ATE[passive] && move.type === 'Normal') return 1.2 * (species.types.includes(ATE[passive]) ? 1.5 : 1);
		return 1;
	}

	/** The combined boost of all of the set's abilities (its ability and its passive). */
	protected effectsBoost(effects: ID[], move: Move, species: Species) {
		return effects.reduce((boost, effect) => boost * this.passiveBoost(effect, move, species), 1);
	}

	/** The set's abilities that change what moves / items it wants: its ability and its passive. */
	protected setEffects(set: RandomTeamsTypes.RandomSet, species: Species): ID[] {
		const effects = [this.dex.toID(set.ability), this.dex.toID((species as AnyObject).passive || '')];
		return effects.filter((effect, i) => effect && effects.indexOf(effect) === i);
	}

	/** A move's base power, counting its hits and moves with a variable one. */
	protected rawPower(move: Move, effects: ID[]) {
		if (move.category === 'Status') return 0;
		let bp = VARIABLE_POWER[move.id] ?? move.basePower;
		if (move.multihit) {
			bp *= Array.isArray(move.multihit) ? (effects.includes('skilllink' as ID) ? move.multihit[1] : 3) : move.multihit;
		}
		return bp;
	}

	/** Expected power of an attack for this species with its abilities (STAB, accuracy, hits). */
	protected passivePower(effects: ID[], move: Move, species: Species) {
		if (move.category === 'Status') return 0;
		let power = this.rawPower(move, effects);
		if (!power) return 0;
		const ate = effects.find(e => ATE[e]);
		const type = move.type === 'Normal' && ate ? ATE[ate] : move.type;
		if (species.types.includes(type)) power *= effects.includes('adaptability' as ID) ? 2 : 1.5;
		if (typeof move.accuracy === 'number') power *= move.accuracy / 100;
		if (move.priority > 0) power *= 1.1;
		return power * this.effectsBoost(effects, move, species);
	}

	/**
	 * Is this a strong move of the kind the ability boosts? (Dragon's Maw
	 * wants Draco Meteor / Dragon Claw, not Dragon Tail; Gale Wings wants
	 * Brave Bird, not Aerial Ace.)
	 */
	protected strongBoostedMove(effect: ID, move: Move, species: Species, effects: ID[]) {
		if (move.category === 'Status' || this.passiveBoost(effect, move, species) <= 1) return false;
		// Triage: any draining attack (+3 priority Draining Kiss is the point); a
		// priority attack is worth having whatever its power (Technician Bullet Punch)
		if (effect === 'triage' || move.priority > 0) return true;
		const power = this.rawPower(move, effects) * (effect === 'technician' ? 1.5 : 1);
		return power >= 75;
	}

	/**
	 * Moves that fit the set's ability and passive: stronger versions of the
	 * set's attacks that they boost (Iron Fist punches, Strong Jaw bites,
	 * No Guard Stone Edge / Blizzard, Drizzle Thunder...), at least one
	 * strong move of the kind a move-boosting ability wants (Dragon's Maw
	 * Draco Meteor, Gale Wings Brave Bird, Transistor Thunderbolt, Aerilate
	 * Return...), and for the passive: Protect for Speed Boost / Moody,
	 * setup for Simple, a pivot for Regenerator, Facade for Guts, a status
	 * move for Prankster.
	 */
	protected fitPassiveMoves(set: RandomTeamsTypes.RandomSet, template: PokeRogueTemplate, species: Species) {
		const passive = this.dex.toID((species as AnyObject).passive || '');
		const effects = this.setEffects(set, species);
		if (!effects.length) return;
		const learnable = this.pokeRogueMoves(species);
		if (!learnable.size) return;
		const required = new Set((template.required || []).map(m => this.dex.toID(m)));
		const get = (id: string) => this.dex.moves.get(id);
		const has = (id: string) => set.moves.some(m => this.dex.toID(m) === id);
		const attacks = () => set.moves.map(get).filter(m => m.category !== 'Status');
		const physical = attacks().filter(m => m.category === 'Physical').length;
		const special = attacks().filter(m => m.category === 'Special').length;
		const powerDoubled = effects.some(e => ['hugepower', 'purepower'].includes(e));
		const category = powerDoubled || physical > special ? 'Physical' :
			special > physical ? 'Special' : (species.baseStats.atk >= species.baseStats.spa ? 'Physical' : 'Special');
		const usable = (m: Move) => m.exists && learnable.has(m.id) && !PASSIVE_MOVE_BANS.has(m.id) && !m.isZ && !m.isMax &&
			!m.id.startsWith('hiddenpower') && !(this.isFFA && FFA_REMOVED_MOVES.has(m.id));
		const power = (m: Move) => this.passivePower(effects, m, species);
		const boost = (m: Move) => this.effectsBoost(effects, m, species);
		const ate = effects.find(e => ATE[e]);
		const typeOf = (m: Move) => (m.type === 'Normal' && ate) ? ATE[ate] : m.type;
		// The only strong move of the kind an ability wants (Dragon's Maw's Draco
		// Meteor): kept when another ability wants a move too.
		// (`covered`: abilities the move replacing it is strong for, too)
		const strongFor = (m: Move) => effects.filter(e => MOVE_ABILITIES.includes(e) &&
			this.strongBoostedMove(e, m, species, effects));
		const onlyStrongMove = (m: Move, covered: ID[] = []) => strongFor(m).some(e => !covered.includes(e) &&
			attacks().filter(x => this.strongBoostedMove(e, x, species, effects)).length === 1);
		// The move the set can best do without (never a required move or the only STAB attack).
		const replaceable = (covered: ID[] = []) => {
			let best = -1;
			let bestScore = Infinity;
			const moves = set.moves.map(get);
			for (const [i, m] of moves.entries()) {
				if (required.has(m.id) || onlyStrongMove(m, covered)) continue;
				let score;
				if (m.category === 'Status') {
					const important = KEEP_STATUS.has(m.id) || (m.boosts && m.target === 'self') ||
						(this.hasAllies && DOUBLES_KEEP.has(m.id)) || PROTECT_MOVES.includes(m.id);
					score = important ? 200 : 40;
				} else {
					const stab = species.types.includes(typeOf(m));
					const stabs = moves.filter(x => x.category !== 'Status' && species.types.includes(typeOf(x))).length;
					if (stab && stabs === 1) continue;
					const sameType = moves.filter(x => x.category !== 'Status' && typeOf(x) === typeOf(m)).length;
					score = power(m) - (sameType > 1 ? 60 : 0);
				}
				if (score < bestScore) {
					bestScore = score;
					best = i;
				}
			}
			return best;
		};
		const put = (id: string) => {
			if (has(id)) return true;
			const index = replaceable(strongFor(get(id)));
			if (index < 0) return false;
			set.moves[index] = id;
			return true;
		};
		const candidates = [...learnable].map(get).filter(usable);

		// 1. Upgrade attacks to versions the abilities boost (same type; Huge / Pure
		// Power also turns special attacks physical).
		if (candidates.some(m => boost(m) > 1) || powerDoubled) {
			for (const [i, name] of set.moves.entries()) {
				const current = get(name);
				if (current.category === 'Status' || required.has(current.id)) continue;
				const wantCategory = powerDoubled ? 'Physical' : current.category;
				let best: Move | null = null;
				for (const m of candidates) {
					if (has(m.id) || m.category !== wantCategory || typeOf(m) !== typeOf(current)) continue;
					if (boost(m) <= boost(current) && wantCategory === current.category) continue;
					if (power(m) < power(current) * 1.1) continue;
					if (!best || power(m) > power(best)) best = m;
				}
				if (best) set.moves[i] = best.id;
			}
		}

		// 2. A strong move of the kind a move-boosting ability wants (for both the
		// ability and the passive). A weak one of that kind is swapped out first.
		for (const effect of effects) {
			if (!MOVE_ABILITIES.includes(effect) || !attacks().length) continue;
			const strong = (m: Move) => this.strongBoostedMove(effect, m, species, effects);
			if (attacks().some(strong)) continue;
			const coveredTwice = (type: string) => attacks().filter(m => typeOf(m) === type).length >= 2;
			const options = candidates.filter(m => !has(m.id) && strong(m) &&
				(m.category === category || powerDoubled && m.category === 'Physical'));
			if (!options.length) continue;
			// (best: a move more than one of the abilities wants, like a Sheer Force + Strong Jaw Crunch)
			options.sort((a, b) => strongFor(b).length - strongFor(a).length || power(b) - power(a));
			const pick = options.find(m => !coveredTwice(typeOf(m))) || options[0];
			const covered = strongFor(pick);
			// Swap out a weak move of the kind (Dragon Tail for Draco Meteor), else a
			// weaker move of the same type, else the move the set can best do without.
			// (Utility attacks stay, and the only STAB attack only goes for another one.)
			const stabs = attacks().filter(m => species.types.includes(typeOf(m))).length;
			const swappable = set.moves.map((name, index) => ({index, move: get(name)})).filter(({move}) =>
				move.category !== 'Status' && !required.has(move.id) && !UTILITY_ATTACKS.has(move.id) && !onlyStrongMove(move, covered) &&
				!(species.types.includes(typeOf(move)) && stabs === 1 && !species.types.includes(typeOf(pick))));
			const weakKind = swappable.filter(({move}) => this.passiveBoost(effect, move, species) > 1);
			const sameType = swappable.filter(({move}) => typeOf(move) === typeOf(pick));
			const targets = (weakKind.length ? weakKind : sameType).sort((a, b) => power(a.move) - power(b.move));
			if (targets.length) {
				set.moves[targets[0].index] = pick.id;
			} else if (!coveredTwice(typeOf(pick))) {
				put(pick.id);
			}
		}

		// 3. Passives that want a particular status move (the ability's are
		// already in the Gen 9 sets).
		if (!passive || passive === this.dex.toID(set.ability)) return;
		const firstLearnable = (ids: string[]) => ids.find(id => learnable.has(id as ID) && usable(get(id)));
		const hasAny = (ids: string[]) => ids.some(has);
		if ((passive === 'speedboost' || passive === 'moody') && !this.isFFA && !hasAny(PROTECT_MOVES)) {
			const protect = firstLearnable(PROTECT_MOVES);
			if (protect) put(protect);
		} else if (passive === 'simple' && !set.moves.map(get).some(m => m.boosts && m.target === 'self')) {
			const setup = firstLearnable(SETUP_MOVES[category]) || firstLearnable(['curse', 'amnesia', 'irondefense', 'cosmicpower']);
			if (setup) put(setup);
		} else if (passive === 'regenerator' && !hasAny(PIVOT_MOVES) &&
			!set.moves.map(get).some(m => m.boosts && m.target === 'self')) {
			const pivot = firstLearnable(PIVOT_MOVES);
			if (pivot) put(pivot);
		} else if (passive === 'guts' && category === 'Physical' && !has('facade') && learnable.has('facade' as ID)) {
			put('facade');
		} else if (passive === 'prankster' && !set.moves.map(get).some(m => m.category === 'Status')) {
			const status = firstLearnable(PRANKSTER_MOVES);
			if (status) put(status);
		}
	}

	/**
	 * The status orb the set's ability / passive wants, if any. Poison Heal
	 * always gets a Toxic Orb (it heals instead of hurting), even next to
	 * Guts / Flare Boost / Marvel Scale / Quick Feet.
	 */
	protected statusOrb(set: RandomTeamsTypes.RandomSet, species: Species, effects: ID[]): string | null {
		const moves = set.moves.map(m => this.dex.moves.get(m));
		const attacks = moves.filter(m => m.category !== 'Status');
		const physical = attacks.filter(m => m.category === 'Physical').length;
		const special = attacks.filter(m => m.category === 'Special').length;
		const has = (...ids: string[]) => ids.some(id => effects.includes(id as ID));
		const types = species.types;
		const canPoison = !types.includes('Poison') && !types.includes('Steel') &&
			!has('immunity', 'pastelveil', 'comatose', 'purifyingsalt');
		const canBurn = !types.includes('Fire') && !has('waterveil', 'waterbubble', 'thermalexchange', 'comatose', 'purifyingsalt');
		const mostlyPhysical = physical > 0 && physical * 2 >= attacks.length;

		if (has('poisonheal') && canPoison) return 'Toxic Orb';
		if (has('toxicboost') && canPoison && physical) return 'Toxic Orb';
		if (has('flareboost') && canBurn && special) return 'Flame Orb';
		if (has('guts') && mostlyPhysical) {
			if (canBurn) return 'Flame Orb';
			if (canPoison) return 'Toxic Orb';
		}
		if (has('marvelscale', 'quickfeet')) {
			// a burn would halve a physical attacker's damage
			if (mostlyPhysical) return canPoison ? 'Toxic Orb' : null;
			if (canBurn) return 'Flame Orb';
			if (canPoison) return 'Toxic Orb';
		}
		return null;
	}

	/** Items the ability and passive want (the Gen 9 generator only looks at the ability). */
	protected fitPassiveItem(set: RandomTeamsTypes.RandomSet, species: Species) {
		const item = this.dex.items.get(set.item);
		if (!set.item || item.megaStone || item.zMove) return;
		const effects = this.setEffects(set, species);
		const orb = this.statusOrb(set, species, effects);
		if (orb) {
			set.item = orb;
			return;
		}
		// A status orb nothing on the set wants (e.g. Guts's Flame Orb next to a
		// Water Veil passive that stops the burn)
		if (['Flame Orb', 'Toxic Orb'].includes(set.item) && !set.moves.some(m => ['facade', 'fling', 'psychoshift', 'trick',
			'switcheroo'].includes(this.dex.toID(m)))) {
			set.item = 'Leftovers';
		}

		const passive = this.dex.toID((species as AnyObject).passive || '');
		if (!passive || passive === this.dex.toID(set.ability)) return;
		const moves = set.moves.map(m => this.dex.moves.get(m));
		const attacks = moves.filter(m => m.category !== 'Status');
		const choice = set.item.startsWith('Choice');
		const swappable = PASSIVE_ITEM_SWAPPABLE.has(set.item);
		const rockWeak = this.dex.getEffectiveness('Rock', species) >= 1 && this.dex.getImmunity('Rock', species);

		switch (passive) {
		case 'magicguard':
			// hazards don't hurt it, so it doesn't need Heavy-Duty Boots
			if (attacks.length >= 2 && (swappable || choice && moves.some(m => m.category === 'Status'))) {
				set.item = 'Life Orb';
			} else if (set.item === 'Heavy-Duty Boots') {
				set.item = 'Leftovers';
			}
			return;
		case 'sheerforce':
			if (swappable && attacks.filter(m => m.secondary || m.secondaries).length >= 2) set.item = 'Life Orb';
			return;
		case 'unburden':
			if (!choice) set.item = moves.some(m => m.id === 'shellsmash') ? 'White Herb' : 'Sitrus Berry';
			return;
		case 'harvest': case 'cheekpouch': case 'ripen': case 'gluttony':
			if (swappable && !(set.item === 'Heavy-Duty Boots' && rockWeak)) set.item = 'Sitrus Berry';
			return;
		case 'superluck': case 'sniper':
			if (swappable && set.item !== 'Heavy-Duty Boots' && attacks.length >= 3) set.item = 'Scope Lens';
			return;
		}
		const ROCKS: {[passive: string]: string} = {
			drought: 'Heat Rock', orichalcumpulse: 'Heat Rock', drizzle: 'Damp Rock', sandstream: 'Smooth Rock',
			snowwarning: 'Icy Rock',
		};
		const TERRAIN = ['electricsurge', 'hadronengine', 'psychicsurge', 'grassysurge', 'mistysurge'];
		if (ROCKS[passive] || TERRAIN.includes(passive)) {
			if (!['Leftovers', 'Heavy-Duty Boots', 'Sitrus Berry', 'Black Sludge'].includes(set.item)) return;
			if (set.item === 'Heavy-Duty Boots' && rockWeak) return;
			set.item = ROCKS[passive] || 'Terrain Extender';
		}
	}
}

export default PokeRogueTeams;
