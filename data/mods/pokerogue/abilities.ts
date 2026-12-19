// Pokébilities' versions of Mummy, Neutralizing Gas, Trace... (which also
// have to handle passives) are merged in by scripts.ts init().

export const Abilities: import('../../../sim/dex-abilities').ModdedAbilityDataTable = {
	// Signature abilities that PokéRogue hands out as passives work for
	// any Pokémon there.

	// Greninja: turns into Ash-Greninja the first time it KOs a foe (as in
	// Gen 7), for the rest of the battle.
	// Everything else with Battle Bond (Charizard, Infernape as a passive):
	// +1 Atk / Sp. Atk / Spe after a KO, once each time it's sent in. That
	// part is in the 'PokeRogue Mod' rule (rulesets.ts), because like in
	// PokéRogue it can't be suppressed (Gastro Acid, Core Enforcer...).
	battlebond: {
		inherit: true,
		onSourceAfterFaint(length, target, source, effect) {
			if (effect?.effectType !== 'Move') return;
			if (!source.hp || source.transformed || !source.side.foePokemonLeft()) return;
			if (['Greninja', 'Greninja-Bond'].includes(source.species.name)) {
				this.add('-activate', source, 'ability: Battle Bond');
				source.formeChange('Greninja-Ash', this.effect, true);
			}
		},
	},
	// Neutralizing Gas, as the ability or the passive: switches off the
	// abilities AND passives of the holder's foes. The holder keeps its own
	// ability / passive, and its allies keep theirs. Pokémon with Neutralising
	// Gas themselves aren't affected. (The suppression check is
	// Pokemon#ignoringAbility in scripts.ts; passives are also removed here, so
	// that ones on unsuppressable abilities' holders, like Aegislash, go too.)
	neutralizinggas: {
		inherit: true,
		onSwitchInPriority: 2,
		onSwitchIn(pokemon) {
			this.add('-ability', pokemon, 'Neutralizing Gas');
			this.effectState.ending = false;
			const strongWeathers = ['desolateland', 'primordialsea', 'deltastream'];
			for (const target of pokemon.foes()) {
				if (target.hasItem('Ability Shield')) {
					this.add('-block', target, 'item: Ability Shield');
					continue;
				}
				// Can't suppress a Tatsugiri inside of Dondozo already
				if (target.volatiles['commanding']) continue;
				if (target.ability === 'neutralizinggas' || target.m.innates?.includes('neutralizinggas')) continue;
				if (target.illusion && target.ability === 'illusion') {
					this.singleEvent('End', this.dex.abilities.get('Illusion'), target.abilityState, target, pokemon, 'neutralizinggas');
				}
				if (target.volatiles['slowstart']) {
					delete target.volatiles['slowstart'];
					this.add('-end', target, 'Slow Start', '[silent]');
				}
				if (strongWeathers.includes(target.getAbility().id)) {
					this.singleEvent('End', target.getAbility(), target.abilityState, target, pokemon, 'neutralizinggas');
				}
				// The passive goes away until the gas does.
				for (const innate of target.m.innates || []) {
					if (!target.volatiles['ability:' + innate]) continue;
					const ability = this.dex.abilities.get(innate);
					if (ability.flags['cantsuppress']) continue;
					target.removeVolatile('ability:' + innate);
					this.add('-end', target, ability.name, '[silent]');
				}
			}
		},
		onEnd(source) {
			if (source.transformed) return;
			const state = source.ability === 'neutralizinggas' ? source.abilityState : source.volatiles['ability:neutralizinggas'];
			if (!state || state.ending) return;
			// Mark it as ending so Pokemon#ignoringAbility skips it
			state.ending = true;
			// Another Neutralizing Gas on the holder's side keeps the foes suppressed.
			for (const ally of source.alliesAndSelf()) {
				if (ally === source || ally.volatiles['gastroacid'] || ally.transformed) continue;
				const gas = ally.ability === 'neutralizinggas' ? ally.abilityState : ally.volatiles['ability:neutralizinggas'];
				if (gas && !gas.ending) return;
			}
			this.add('-end', source, 'ability: Neutralizing Gas');

			const foes = source.foes();
			this.speedSort(foes);
			for (const pokemon of foes) {
				if (pokemon.hasItem('abilityshield')) continue; // weren't suppressed
				if (pokemon.ability === 'neutralizinggas' || pokemon.m.innates?.includes('neutralizinggas')) continue;
				// (Start / the passives' handlers are skipped by Pokemon#ignoringAbility if
				// something else still suppresses them)
				if (!pokemon.getAbility().flags['cantsuppress']) {
					this.singleEvent('Start', pokemon.getAbility(), pokemon.abilityState, pokemon);
					if (pokemon.ability === 'gluttony') pokemon.abilityState.gluttony = false;
				}
				for (const innate of pokemon.m.innates || []) {
					if (pokemon.volatiles['ability:' + innate]) continue;
					this.add('-start', pokemon, this.dex.abilities.get(innate).name, '[silent]');
					pokemon.addVolatile('ability:' + innate, pokemon);
				}
			}
		},
	},
	// Victreebel line: 1.5x Atk and Sp. Def for itself and allies in sun.
	// Like Forecast, it can't be taken by Skill Swap or Wandering Spirit.
	flowergift: {
		inherit: true,
		flags: {failroleplay: 1, noreceiver: 1, noentrain: 1, notrace: 1, breakable: 1, failskillswap: 1},
		onAllyModifyAtk(atk, pokemon) {
			if (['sunnyday', 'desolateland'].includes(pokemon.effectiveWeather())) {
				return this.chainModify(1.5);
			}
		},
		onAllyModifySpD(spd, pokemon) {
			if (['sunnyday', 'desolateland'].includes(pokemon.effectiveWeather())) {
				return this.chainModify(1.5);
			}
		},
	},
	// Zygarde: clears weather and terrain when it Terastallizes.
	teraformzero: {
		inherit: true,
		onAfterTerastallization(pokemon) {
			if (this.field.weather || this.field.terrain) {
				this.add('-ability', pokemon, 'Teraform Zero');
				this.field.clearWeather();
				this.field.clearTerrain();
			}
		},
	},
	// When an Illusion breaks, show the Pokémon's real passive.
	illusion: {
		inherit: true,
		onEnd(pokemon) {
			if (pokemon.illusion && !pokemon.beingCalledBack) {
				this.debug('illusion cleared');
				const shown = pokemon.illusion;
				pokemon.illusion = null;
				const details = pokemon.getUpdatedDetails();
				this.add('replace', pokemon, details, ...pokemon.variantTag());
				this.add('-end', pokemon, 'Illusion');
				if (this.ruleTable.has('illusionlevelmod')) {
					this.hint("Illusion Level Mod is active, so this Pok\u00e9mon's true level was hidden.", true);
				}
				if (shown.m.passiveOn && shown.m.passive) {
					this.add('-end', pokemon, this.dex.abilities.get(shown.m.passive).name, '[silent]');
				}
				for (const innate of pokemon.m.innates || []) {
					this.add('-start', pokemon, this.dex.abilities.get(innate).name, '[silent]');
				}
			}
		},
	},
	// Tera Shell for Pokémon other than Terapagos is in scripts.ts (runEffectiveness).

	// Mega Lucario Z's ability (Pokémon Champions).
	auraguard: {
		inherit: true,
		isNonstandard: null,
	},

	// Pokémon Champions Regulation M-D (PokéRogue 1.12.3.0):
	// Special Order: Mega Tatsugiri's ability (and Remoraid's and Octillery's passive).
	specialorder: {
		inherit: true,
		isNonstandard: null,
	},
	// Toxic Boost: physical attacks 2x while poisoned (not 1.5x).
	toxicboost: {
		inherit: true,
		onBasePower(basePower, attacker, defender, move) {
			if ((attacker.status === 'psn' || attacker.status === 'tox') && move.category === 'Physical') {
				return this.chainModify(2);
			}
		},
		desc: "While this Pokemon is poisoned, the power of its physical attacks is doubled.",
		shortDesc: "While this Pokemon is poisoned, its physical attacks have 2x power.",
	},
	// Stalwart: its moves also bypass the target's Substitute.
	stalwart: {
		inherit: true,
		onModifyMove(move) {
			// most of the implementation is in Battle#getTarget
			move.tracksTarget = move.target !== 'scripted';
			move.flags = {...move.flags, bypasssub: 1};
		},
		desc: "This Pokemon's moves cannot be redirected to a different target by any effect, and they bypass " +
			"the target's substitute.",
		shortDesc: "This Pokemon's moves cannot be redirected, and bypass Substitute.",
	},

	// PokéRogue's own changes:

	// Comatose counts as a status condition for Guts, Marvel Scale and Quick
	// Feet (Komala has Comatose and a Guts passive). With Comatose as the
	// ability or the passive.
	guts: {
		inherit: true,
		onModifyAtk(atk, pokemon) {
			if (pokemon.status || pokemon.hasAbility('comatose')) {
				return this.chainModify(1.5);
			}
		},
		desc: "If this Pokemon has a non-volatile status condition or Comatose, its Attack is multiplied by 1.5. " +
			"This Pokemon's physical attacks ignore the burn effect of halving damage.",
		shortDesc: "If statused or Comatose, its Attack is 1.5x; ignores burn halving physical damage.",
	},
	marvelscale: {
		inherit: true,
		onModifyDef(def, pokemon) {
			if (pokemon.status || pokemon.hasAbility('comatose')) {
				return this.chainModify(1.5);
			}
		},
		desc: "If this Pokemon has a non-volatile status condition or Comatose, its Defense is multiplied by 1.5.",
		shortDesc: "If this Pokemon is statused or has Comatose, its Defense is 1.5x.",
	},
	quickfeet: {
		inherit: true,
		onModifySpe(spe, pokemon) {
			if (pokemon.status || pokemon.hasAbility('comatose')) {
				return this.chainModify(1.5);
			}
		},
		desc: "If this Pokemon has a non-volatile status condition or Comatose, its Speed is multiplied by 1.5. " +
			"This Pokemon ignores the paralysis effect of halving Speed.",
		shortDesc: "If statused or Comatose, its Speed is 1.5x; ignores Speed drop from paralysis.",
	},
	// Protean and Libero change the type before every move (as in Gens 6-8),
	// not once per switch-in.
	protean: {
		inherit: true,
		onPrepareHit(source, target, move) {
			if (move.hasBounced || move.flags['futuremove'] || move.sourceEffect === 'snatch' || move.callsMove) return;
			const type = move.type;
			if (type && type !== '???' && source.getTypes().join() !== type) {
				if (!source.setType(type)) return;
				this.add('-start', source, 'typechange', type, '[from] ability: Protean');
			}
		},
		desc: "This Pokemon's type changes to match the type of the move it is about to use, before every move. " +
			"This effect comes after all effects that change a move's type.",
		shortDesc: "This Pokemon's type changes to the type of the move it is about to use.",
	},
	libero: {
		inherit: true,
		onPrepareHit(source, target, move) {
			if (move.hasBounced || move.flags['futuremove'] || move.sourceEffect === 'snatch' || move.callsMove) return;
			const type = move.type;
			if (type && type !== '???' && source.getTypes().join() !== type) {
				if (!source.setType(type)) return;
				this.add('-start', source, 'typechange', type, '[from] ability: Libero');
			}
		},
		desc: "This Pokemon's type changes to match the type of the move it is about to use, before every move. " +
			"This effect comes after all effects that change a move's type.",
		shortDesc: "This Pokemon's type changes to the type of the move it is about to use.",
	},
	// Intrepid Sword and Dauntless Shield work every time the Pokémon comes in
	// (as in Gen 8), not once per battle.
	intrepidsword: {
		inherit: true,
		onStart(pokemon) {
			this.boost({atk: 1}, pokemon);
		},
		desc: "On switch-in, this Pokemon's Attack is raised by 1 stage.",
		shortDesc: "On switch-in, this Pokemon's Attack is raised by 1 stage.",
	},
	dauntlessshield: {
		inherit: true,
		onStart(pokemon) {
			this.boost({def: 1}, pokemon);
		},
		desc: "On switch-in, this Pokemon's Defense is raised by 1 stage.",
		shortDesc: "On switch-in, this Pokemon's Defense is raised by 1 stage.",
	},
	// Supersweet Syrup also works every time the Pokémon comes in.
	supersweetsyrup: {
		inherit: true,
		onStart(pokemon) {
			this.add('-ability', pokemon, 'Supersweet Syrup');
			for (const target of pokemon.adjacentFoes()) {
				if (target.volatiles['substitute']) {
					this.add('-immune', target);
				} else {
					this.boost({evasion: -1}, target, pokemon, null, true);
				}
			}
		},
		desc: "On switch-in, this Pokemon lowers the evasiveness of adjacent opponents by 1 stage.",
		shortDesc: "On switch-in, lowers the evasiveness of adjacent opponents by 1 stage.",
	},
	// Poison Puppeteer works for any Pokémon (a PokeRogue Fusion with Pecharunt,
	// shared abilities in Chaos), not just Pecharunt.
	poisonpuppeteer: {
		inherit: true,
		onAnyAfterSetStatus(status, target, source, effect) {
			if (source !== this.effectState.target || target === source) return;
			// Moves, and Toxic Chain (Pecharunt's PokéRogue passive, or a shared ability)
			if (effect.effectType !== 'Move' && effect.name !== 'Toxic Chain') return;
			if (status.id === 'psn' || status.id === 'tox') {
				target.addVolatile('confusion');
			}
		},
		desc: "If this Pokemon poisons a target, the target also becomes confused.",
		shortDesc: "If this Pokemon poisons a target, the target also becomes confused.",
	},
	// Forecast can't be taken by Skill Swap or Wandering Spirit (nor Flower Gift).
	forecast: {
		inherit: true,
		flags: {failroleplay: 1, noreceiver: 1, noentrain: 1, notrace: 1, failskillswap: 1},
	},
	// Imposter copies a random opposing Pokémon it can transform into, instead
	// of the one directly opposite (in doubles). If none can be copied, nothing
	// happens.
	imposter: {
		inherit: true,
		onSwitchIn(pokemon) {
			const foes = pokemon.foes();
			this.prng.shuffle(foes);
			for (const target of foes) {
				if (pokemon.transformInto(target, this.dex.abilities.get('imposter'))) return;
			}
		},
		desc: "On switch-in, this Pokemon Transforms into a random opposing Pokemon it can copy (as in PokéRogue). " +
			"This Ability does not activate if this Pokemon is Skill Swapped or if Neutralizing Gas leaves the field.",
		shortDesc: "On switch-in, this Pokemon Transforms into a random foe it can copy.",
	},
};
