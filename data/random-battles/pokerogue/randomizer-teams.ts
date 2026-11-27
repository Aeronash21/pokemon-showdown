/*
 * ===========================================================
 * POKÉROGUE FULL RANDOMIZER TEAMS
 * ===========================================================
 *
 * [Gen 9] PokeRogue Full Randomizer: everything is random. Each team is six
 * different random Pokémon from PokéRogue, at level 100, each with:
 *
 *  - four random moves (the Moveset Randomizer's: any move, at least one an
 *    attack, never Struggle, Splash, Hold Hands or a move the format bans)
 *  - a random nature and Tera Type, 84 EVs in every stat and no item
 *
 * Abilities and passives come from the format's PokeRogue Ability Randomizer
 * when the battle starts (so Mega Evolution and other form changes roll new
 * ones too, as in that challenge).
 *
 * Pokémon that only work with a particular item or move (Arceus and Silvally
 * forms, Zacian-Crowned, Keldeo-Resolute...), battle-only forms and
 * Eternamax aren't picked.
 */
import { Dex } from '../../../sim/dex';
import { PRNG, type PRNGSeed } from '../../../sim/prng';
import { passiveOf, randomizerMovePool, randomMoveset } from '../../mods/pokerogue/rulesets';

const EXCLUDED_SPECIES = ['eternatuseternamax'];
const pools = new Map<string, { species: Species[], moves: ID[] }>();

export class PokeRogueRandomizerTeams {
	readonly format: Format;
	readonly dex: ModdedDex;
	prng: PRNG;

	constructor(format: Format | string, prng: PRNG | PRNGSeed | null) {
		this.format = Dex.formats.get(format);
		this.dex = Dex.forFormat(this.format);
		this.prng = PRNG.get(prng);
	}

	setSeed(prng?: PRNG | PRNGSeed) {
		this.prng = PRNG.get(prng);
	}

	/** Every Pokémon and move a team can get in this format. */
	getPools() {
		let pool = pools.get(this.format.id);
		if (!pool) {
			const ruleTable = this.dex.formats.getRuleTable(this.format);
			const species = this.dex.species.all().filter(s =>
				s.num > 0 && (!s.isNonstandard || s.isNonstandard === 'Past') && !!passiveOf(s) &&
				!s.battleOnly && !s.requiredItem && !s.requiredItems && !s.requiredMove && !s.requiredAbility &&
				!EXCLUDED_SPECIES.includes(s.id) && !ruleTable.isBannedSpecies(s));
			pool = { species, moves: randomizerMovePool(this.dex, ruleTable) };
			pools.set(this.format.id, pool);
		}
		return pool;
	}

	getTeam(options?: PlayerOptions | null): PokemonSet[] {
		const { species: speciesPool, moves: movePool } = this.getPools();
		const types = this.dex.types.names().filter(type => type !== 'Stellar');
		const natures = this.dex.natures.all().map(nature => nature.name);
		const team: PokemonSet[] = [];
		const baseSpecies: string[] = [];
		while (team.length < 6) {
			const species = this.prng.sample(speciesPool);
			// (Species Clause)
			if (baseSpecies.includes(species.baseSpecies)) continue;
			baseSpecies.push(species.baseSpecies);
			team.push({
				name: species.baseSpecies,
				species: species.name,
				gender: species.gender || '',
				item: '',
				// (the Ability Randomizer replaces it when the battle starts)
				ability: species.abilities[0],
				moves: randomMoveset(this.dex, movePool, this.prng).map(id => this.dex.moves.get(id).name),
				nature: this.prng.sample(natures),
				evs: { hp: 84, atk: 84, def: 84, spa: 84, spd: 84, spe: 84 },
				ivs: { hp: 31, atk: 31, def: 31, spa: 31, spd: 31, spe: 31 },
				// ('Adjust Level = N' changes it)
				level: this.dex.formats.getRuleTable(this.format).adjustLevel || 100,
				teraType: this.prng.sample(types),
			});
		}
		return team;
	}
}

export default PokeRogueRandomizerTeams;
