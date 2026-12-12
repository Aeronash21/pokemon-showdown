export const Moves: import('../../../sim/dex-moves').ModdedMoveDataTable = {
	// Pokémon Champions Regulation M-D (PokéRogue 1.12.3.0)
	screech: {
		inherit: true,
		accuracy: 100,
	},
	rockslide: {
		inherit: true,
		accuracy: 95,
		secondary: {
			chance: 20,
			volatileStatus: 'flinch',
		},
		desc: "Has a 20% chance to make the target flinch.",
		shortDesc: "20% chance to make the foe(s) flinch.",
	},
	steelwing: {
		inherit: true,
		accuracy: 100,
	},
	metalsound: {
		inherit: true,
		accuracy: 100,
	},
	frostbreath: {
		inherit: true,
		accuracy: 100,
	},

	// Pre-nerf (Gen 4-6) Dark Void: 80% accurate (Gen 7+: 50%), and any Pokémon
	// that has it can use it (Gengar, Hypno, Meowstic...), not just Darkrai.
	darkvoid: {
		inherit: true,
		accuracy: 80,
		onTry: undefined,
		desc: "Causes the target to fall asleep.",
		shortDesc: "Causes the foe(s) to fall asleep.",
	},
	// Multi-Attack (Arceus' egg move) is Arceus' type: the type of its form, like
	// Judgment (Arceus-Fire: Fire). Anyone else still gets their Memory's type.
	multiattack: {
		inherit: true,
		onModifyType(move, pokemon) {
			if (pokemon.species.baseSpecies === 'Arceus') {
				move.type = pokemon.species.types[0];
				return;
			}
			if (pokemon.ignoringItem()) return;
			move.type = this.runEvent('Memory', pokemon, null, move, 'Normal');
		},
		desc: "This move's type matches the user's type if the user is Arceus (the type of its form, set by its " +
			"Plate). Otherwise, it depends on the user's held Memory.",
		shortDesc: "Arceus: its type. Others: type varies by held Memory.",
	},
	// The original (Let's Go) Zippy Zap, as in PokéRogue: 50 BP, always a
	// critical hit, no Evasion boost (instead of 80 BP with +1 Evasion).
	zippyzap: {
		inherit: true,
		basePower: 50,
		pp: 15,
		willCrit: true,
		secondary: undefined, // no Evasion boost
		desc: "Nearly always goes first. This move is always a critical hit unless the target is under the effect of " +
			"Lucky Chant or has the Battle Armor or Shell Armor Abilities.",
		shortDesc: "Nearly always goes first. Always results in a critical hit.",
	},
	gastroacid: {
		inherit: true,
		condition: {
			// Ability suppression implemented in Pokemon.ignoringAbility() within sim/pokemon.js
			onStart(pokemon) {
				if (pokemon.hasItem('Ability Shield')) return false;
				this.add('-endability', pokemon);
				this.singleEvent('End', pokemon.getAbility(), pokemon.abilityState, pokemon, pokemon, 'gastroacid');
				// Gastro Acid suppresses the passive too (unless it can't be
				// suppressed, like Battle Bond; same as Neutralizing Gas).
				for (const innate of pokemon.m.innates || []) {
					if (this.dex.abilities.get(innate).flags['cantsuppress']) continue;
					pokemon.removeVolatile('ability:' + innate);
				}
			},
			onCopy(pokemon) {
				if (pokemon.getAbility().flags['cantsuppress']) pokemon.removeVolatile('gastroacid');
			},
		},
	},

	// Psycho Shift from a Pokémon with Comatose (ability or passive) puts the
	// target to sleep; the user keeps its Comatose.
	psychoshift: {
		inherit: true,
		onTryHit(target, source, move) {
			if (!source.status && !source.hasAbility('comatose')) return false;
			move.status = source.status || 'slp' as ID;
		},
		desc: "The user's major status condition is transferred to the target, and the user is then cured. If the " +
			"user has Comatose, the target falls asleep instead. Fails if the user has no major status condition " +
			"(and no Comatose) or if the target already has one.",
		shortDesc: "Transfers the user's status to the target (Comatose: sleep).",
	},
	// PokéRogue's PP: Take Heart 10 (as in Legends: Arceus), Hail and Heal
	// Order 5 (like the other weather and recovery moves under Champions' PP).
	takeheart: {
		inherit: true,
		pp: 10,
	},
	hail: {
		inherit: true,
		pp: 5,
	},
	healorder: {
		inherit: true,
		pp: 5,
	},
	// PokéRogue has no species locks on these (Klink, Klang, Klinklang and
	// Togedemaru learn Aura Wheel there; Sketch and PokeRogue Fusion can give
	// either to anything). Aura Wheel is still Dark for Hangry Morpeko.
	aurawheel: {
		inherit: true,
		onTry: undefined,
		desc: "Has a 100% chance to raise the user's Speed by 1 stage. If the user is a Morpeko in Hangry Mode, this " +
			"move is Dark type. Any Pokemon can use this move (as in PokéRogue).",
		shortDesc: "100% chance to raise Speed by 1. Hangry Morpeko: Dark type.",
	},
	hyperspacefury: {
		inherit: true,
		onTry: undefined,
		desc: "Lowers the user's Defense by 1 stage. This move cannot be redirected to a different target by any effect. " +
			"Any Pokemon can use this move (as in PokéRogue).",
		shortDesc: "Lowers user's Def by 1; breaks protect; bypasses Substitute.",
	},
	// No Retreat works once each time the Pokémon comes in, even when something
	// else (Mean Look...) already traps it.
	noretreat: {
		inherit: true,
		onTry(source, target, move) {
			if (source.volatiles['noretreat'] || source.m.noRetreatSwitchIn === source.previouslySwitchedIn) return false;
			if (source.volatiles['trapped']) {
				delete move.volatileStatus;
			}
		},
		onHit(target, source) {
			source.m.noRetreatSwitchIn = source.previouslySwitchedIn;
		},
		desc: "Raises the user's Attack, Defense, Special Attack, Special Defense, and Speed by 1 stage, but it " +
			"becomes prevented from switching out. The user can still switch out if it uses Baton Pass, Flip Turn, " +
			"Parting Shot, Shed Tail, Teleport, U-turn, or Volt Switch. Works only once each time the user comes in " +
			"(as in PokéRogue).",
		shortDesc: "Raises all stats by 1 (not acc/eva). Traps user. Once per switch-in.",
	},
	// PokéRogue's Sheer Force boosts every move with an effect chance, so
	// Thousand Waves' trapping is a secondary effect, like Spirit Shackle's:
	// Sheer Force boosts the move and drops the trapping.
	thousandwaves: {
		inherit: true,
		onHit: undefined,
		secondary: {
			chance: 100,
			onHit(target, source, move) {
				if (source.isActive) target.addVolatile('trapped', source, move, 'trapper');
			},
		},
	},
	// Telekinesis doesn't work on Wiglett or Wugtrio either.
	telekinesis: {
		inherit: true,
		condition: {
			inherit: true,
			onStart(target) {
				if (['Diglett', 'Dugtrio', 'Palossand', 'Sandygast', 'Wiglett', 'Wugtrio'].includes(target.baseSpecies.baseSpecies) ||
					target.baseSpecies.name === 'Gengar-Mega') {
					this.add('-immune', target);
					return null;
				}
				if (target.volatiles['smackdown'] || target.volatiles['ingrain']) return false;
				this.add('-start', target, 'Telekinesis');
			},
		},
	},
	// (Belch, Stuff Cheeks, Fake Out and First Impression keep the main-series
	// selection rules, not Champions': see KEEP_MAIN_SERIES in scripts.ts.)

	// (Metronome, Assist, Sleep Talk, Copycat, Mirror Move, Encore, Instruct and
	// Sketch follow PokéRogue's banlists: move-lists.ts.)
	sketch: {
		inherit: true,
		desc: "This move is permanently replaced by the last move used by the target. The copied move has the " +
			"maximum PP for that move. As in PokéRogue, Sketch can copy any move but Sketch and Struggle. Fails if " +
			"the target has not made a move, if the user has Transformed, or if the user already knows the move.",
		shortDesc: "Permanently copies the last move the target used (any but Struggle).",
	},
	mirrormove: {
		inherit: true,
		desc: "The user uses the last move used by the target, whatever it targeted (as in PokéRogue). The copied " +
			"move is used against that target, if possible. Fails if the target has not made a move, or if the last " +
			"move used was one Mirror Move can't copy.",
		shortDesc: "User uses the target's last move.",
	},
};
