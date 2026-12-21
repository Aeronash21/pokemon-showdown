/*
 * ===========================================================
 * POKÉROGUE FORMATS
 * ===========================================================
 *
 * National Dex with PokéRogue's Pokémon, stats, move lists (level-up,
 * TM, all four egg moves) and passives. Gigantamax forms work like
 * Mega Evolutions with Max Mushrooms. Tera is allowed (except for
 * Pokémon holding a Mega Stone or Max Mushrooms), but not in OU.
 *
 * Singles tiers: Smogon National Dex tiers + the PokéRogue changes in
 * data/mods/pokerogue/tiers.ts.
 *
 * "<Pokémon> + <Ability>" bans below are PASSIVE bans: that Pokémon is
 * legal with its passive switched off in the teambuilder; with it on, the
 * team is rejected ("Alomomola's Passive Multiscale is banned"). A plain
 * ability ban (e.g. 'Arena Trap') also bans it as a passive.
 *
 * /tier <format> builds its banlist from these rules automatically
 * (server/chat-plugins/pokerogue-banlist.ts). Anything a format checks in
 * its own onValidateSet needs a line in its `banlistNotes`.
 */

const POKEROGUE_DESC = `Pok&eacute;Rogue: every Pok&eacute;mon has its Pok&eacute;Rogue passive ability ` +
	`(a passive the format bans has to be switched off), egg moves and move list. Gigantamax works like Mega ` +
	`Evolution with Max Mushrooms. The only Z-Move is Ultra Necrozma's (Ultranecrozium Z). Pok&eacute;mon holding a ` +
	`Mega Stone, Max Mushrooms or Ultranecrozium Z can't Terastallize.`;
/** Teambuilder formats: PokéRogue move lists plus every move learnt in any game ('PokeRogue All Moves'). */
const POKEROGUE_BUILDER_DESC = `${POKEROGUE_DESC} Pok&eacute;mon can also use every move they've learnt in any ` +
	`Pok&eacute;mon game.`;

/**
 * VGC: Mythicals are legal by strength. These (Uber in singles, at the
 * level of Restricted Legendaries) are Restricted: banned in VGC, and
 * count as the one Restricted Pokémon in VGC Restricted.
 */
const RESTRICTED_MYTHICALS = [
	'Arceus', 'Darkrai', 'Deoxys-Base', 'Deoxys-Attack', 'Deoxys-Speed', 'Genesect', 'Magearna', 'Marshadow',
	'Shaymin-Sky',
];

/** PokeRogue OU's rules that its banlist can't show (/tier lists them); formats built on OU repeat them. */
const POKEROGUE_OU_NOTES = [
	`Bitter Blade: only Ceruledge can use it.`,
	`Mega Dragonite is allowed, with its Aerilate passive switched off (like Dragonite's).`,
	`Galarian Darmanitan is Zen Mode only (Gorilla Tactics is banned).`,
	`Gallade holding Galladite has no passive, so Mega Gallade doesn't get Sharpness. ` +
	`Gallade can still have Sharpness as its regular ability before it Mega Evolves.`,
];

/** PokeRogue OU's banlist (PokeRogue Fusion starts from it). */
const POKEROGUE_OU_BANLIST = [
	// Smogon National Dex OU
	'ND Uber', 'ND AG', 'Arena Trap', 'Moody', 'Power Construct', 'Shadow Tag', "King's Rock",
	'Quick Claw', 'Razor Fang', 'Assist', 'Baton Pass', 'Last Respects', 'Shed Tail',
	// Galarian Darmanitan is Zen Mode only (also banned as Unovan Darmanitan's passive)
	'Gorilla Tactics',
	// PokéRogue: egg move / passive additions
	'Revival Blessing', 'Simple',
	'Regieleki', // 200 Speed Transistor + Electric Surge passive, with Nasty Plot and Electro Drift egg moves
	'Garchomp-Mega', 'Garchomp-Mega-Z', // (Garchomp itself is legal; Bitter Blade is Ceruledge-only, see onValidateSet)
	'Jirachi',
	'Melmetal-Gmax', // (Melmetal itself is legal)
	'Overqwil', 'Zapdos-Galar',
	'Pikachu-Starter + Light Ball', // Partner Pikachu's stats with doubled Atk / Sp. Atk
	// Passive bans
	'Alomomola + Multiscale', // half damage at full HP on 165 HP, with Regenerator to get back there
	'Blacephalon + Magic Guard', // free Mind Blown (150 BP Fire, no recoil) and Life Orb
	'Blissey + Fur Coat', // doubled Defense on top of its HP and Special Defense
	'Dragonite + Aerilate', // Flying Extreme Speed / Crush Grip (Mega Dragonite too)
	'Electrode-Hisui + Magic Guard', // recoil-free Mind Blown (egg move) and Life Orb at 150 Speed
	'Floette-Eternal + Magic Guard', // recoil-free Light of Ruin
	'Heracross-Mega + Technician', // Technician + Skill Link Pin Missile / Rock Blast
	'Kingambit + Sword of Ruin', // Supreme Overlord + Sword of Ruin
	'Bisharp + Sword of Ruin', // Eviolite Bisharp with Sword of Ruin
	'Manaphy + Primordial Sea', // Tail Glow / Take Heart in its own unremovable heavy rain
	'Shedinja + Magic Guard', // Wonder Guard with no indirect damage
	// Legendaries with a Drizzle passive: their own rain (100% accurate Thunder /
	// Hurricane, boosted Water attacks) on a legendary stat spread
	'Thundurus + Drizzle', 'Thundurus-Therian + Drizzle', 'Tornadus + Drizzle', 'Tornadus-Therian + Drizzle',
	'Zapdos + Drizzle',
];

/** PokeRogue OU's checks its banlist can't express (see POKEROGUE_OU_NOTES). */
function pokeRogueOUSetChecks(this: import('../sim/team-validator').TeamValidator, set: PokemonSet) {
	const species = this.dex.species.get(set.species);
	// Mega Gallade's Sharpness passive is switched off (165 Atk, 1.5x Sacred Sword /
	// Psycho Cut / Leaf Blade). Gallade can still have Sharpness as its ability before
	// Mega Evolving; it's gone once it Mega Evolves (Inner Focus, no passive).
	if (species.baseSpecies === 'Gallade' && this.dex.toID(set.item) === 'galladite') set.passive = false;
	return bitterBladeCheck.call(this, set);
}

/** Bitter Blade: Ceruledge only (Garchomp, Kingambit, Kartana... get it as an egg move). */
function bitterBladeCheck(this: import('../sim/team-validator').TeamValidator, set: PokemonSet) {
	const species = this.dex.species.get(set.species);
	// In PokeRogue Fusion, a Pokémon fused with Ceruledge can use it too.
	const ceruledge = species.baseSpecies === 'Ceruledge' ||
		(!!set.fusion && this.dex.species.get(set.fusion).baseSpecies === 'Ceruledge');
	if (!ceruledge && set.moves.some(move => this.dex.toID(move) === 'bitterblade')) {
		return [`${set.name || set.species} can't use Bitter Blade: only Ceruledge can in this format.`];
	}
}

export const PokeRogueFormats: import('../sim/dex-formats').FormatList = [
	{
		section: 'PokeRogue',
		column: 2,
	},

	// ========================================================
	// SINGLES
	// ========================================================

	{
		name: '[Gen 9] PokeRogue OU',
		desc: `${POKEROGUE_BUILDER_DESC} No Terastallization in OU.`,
		mod: 'pokerogue',
		ruleset: ['Standard NatDex', 'PokeRogue Mod', 'PokeRogue All Moves', 'Terastal Clause'],
		onValidateSet(set) {
			return pokeRogueOUSetChecks.call(this, set);
		},
		// Shown in /tier's banlist (keep in step with pokeRogueOUSetChecks)
		banlistNotes: POKEROGUE_OU_NOTES,
		banlist: POKEROGUE_OU_BANLIST,
	},
	{
		name: '[Gen 9] PokeRogue Fusion',
		desc: `${POKEROGUE_BUILDER_DESC} Pok&eacute;Rogue's DNA Splicers: each Pok&eacute;mon can be fused with a ` +
			`second Pok&eacute;mon (the teambuilder's Fusion box). The fusion keeps the first Pok&eacute;mon's ` +
			`primary type, nature, IVs and passive; it takes the second Pok&eacute;mon's secondary type (or its ` +
			`primary type, if it has only one) and ability; its base stats are the average of the two; and it can ` +
			`use moves from either. All six Pok&eacute;mon have to be fused, each with a different Pok&eacute;mon ` +
			`(not with itself or another form of itself), in any form but a Mega, Primal or Gigantamax one. ` +
			`Anything Goes apart from that: only Eternamax Eternatus is banned, and Terastallization is allowed.`,
		mod: 'pokerogue',
		// Anything Goes, like PokeRogue AG, without Eternamax. (The ability comes
		// from the second Pokémon: PokeRogue Fusion Mod checks it, not Obtainable
		// Abilities.)
		ruleset: ['Standard AG', 'PokeRogue Mod', 'PokeRogue All Moves', 'PokeRogue Fusion Mod', '!Obtainable Abilities'],
		banlistNotes: [
			`Every Pokémon has to be fused, with a different Pokémon (not itself, or another form of itself like its ` +
			`Mega Evolution).`,
			`Form-changing abilities (Disguise, Stance Change, Zen Mode...) do nothing on a fused Pokémon, as in ` +
			`PokéRogue: a fusion only has one when the second Pokémon has no other ability.`,
			`The second Pokémon can be any form but a Mega, Primal or Gigantamax one, including forms only reached ` +
			`in battle (Zacian-Crowned, Palafin-Hero, Aegislash-Blade...).`,
			`Eternamax Eternatus is banned as either half of a fusion.`,
		],
		banlist: ['Eternatus-Eternamax'],
	},
	{
		name: '[Gen 9] PokeRogue Ubers',
		desc: POKEROGUE_BUILDER_DESC,
		mod: 'pokerogue',
		ruleset: [
			'Standard NatDex', 'PokeRogue Mod', 'PokeRogue All Moves', '!Evasion Clause', 'Evasion Moves Clause',
			'Evasion Items Clause',
			'Mega Rayquaza Clause',
		],
		// Smogon's [Gen 9] National Dex Ubers banlist, and no passive bans (for now).
		// Eternamax and Mega Gengar are tiered AG here, so 'ND AG' covers them. Mega Zygarde
		// (AG) Mega Evolves from Complete Zygarde, which the tier check doesn't see, so its
		// stone is banned instead.
		banlist: ['ND AG', 'Shedinja', 'Assist', 'Baton Pass', 'Zygardite'],
	},
	{
		name: '[Gen 9] PokeRogue AG',
		desc: POKEROGUE_BUILDER_DESC,
		mod: 'pokerogue',
		ruleset: ['Standard AG', 'PokeRogue Mod', 'PokeRogue All Moves'],
	},
	{
		name: '[Gen 9] PokeRogue AAA',
		desc: `Almost Any Ability with Pok&eacute;Rogue passives: each Pok&eacute;mon's ability <em>and</em> its ` +
			`passive can be almost any ability, both chosen in the teambuilder (an empty Passive box keeps the ` +
			`Pok&eacute;mon's own passive). A Pok&eacute;mon's own ability and passive are always allowed, even ` +
			`banned ones (like Azumarill's Huge Power). The passive can't be the same as the ability, a chosen ` +
			`passive stays the same through Mega Evolution and other form changes, and passives count toward ` +
			`Ability Clause (2 of each ability per team). Smogon's National Dex AAA banlist, plus PokeRogue OU's ` +
			`Pok&eacute;Rogue bans. No Terastallization. ${POKEROGUE_BUILDER_DESC}`,
		mod: 'pokerogue',
		ruleset: [
			'Standard NatDex', 'PokeRogue Mod', 'PokeRogue All Moves', '!Obtainable Abilities', 'PokeRogue Custom Passives',
			'PokeRogue Own Abilities', 'Ability Clause = 2', '!Sleep Clause Mod', 'Sleep Moves Clause',
			'Terastal Clause', 'Z-Move Clause',
		],
		onValidateSet(set) {
			return bitterBladeCheck.call(this, set);
		},
		banlistNotes: [
			`Each Pokémon's passive can be any ability that isn't banned, chosen in the teambuilder, but not the same ` +
			`as its ability. A banned ability is banned as a passive too.`,
			`A Pokémon's own ability and passive are always allowed, even banned ones (like Azumarill's Huge Power).`,
			`Ability Clause counts passives: at most 2 of each ability across the team's abilities and passives.`,
			`Bitter Blade: only Ceruledge can use it.`,
		],
		banlist: [
			// Smogon National Dex AAA
			'Annihilape', 'Arceus', 'Archeops', 'Baxcalibur', 'Bisharp', 'Blacephalon', 'Blastoise-Mega', 'Blaziken-Mega',
			'Calyrex-Ice', 'Calyrex-Shadow', 'Ceruledge', 'Darkrai', 'Deoxys-Attack', 'Deoxys-Normal', 'Dialga',
			'Dialga-Origin', 'Dracovish', 'Dragapult', 'Enamorus-Incarnate', 'Eternatus', 'Flutter Mane', 'Genesect',
			'Gengar-Mega', 'Giratina', 'Giratina-Origin', 'Gouging Fire', 'Groudon', 'Ho-Oh', 'Hoopa-Unbound',
			'Iron Bundle', 'Iron Valiant', 'Kangaskhan-Mega', 'Kartana', 'Keldeo', 'Kingambit', 'Koraidon', 'Kyogre',
			'Kyurem', 'Kyurem-Black', 'Kyurem-White', 'Lucario-Mega', 'Lugia', 'Lunala', 'Magearna', 'Marshadow',
			'Melmetal', 'Mewtwo', 'Miraidon', 'Naganadel', 'Necrozma-Dawn-Wings', 'Necrozma-Dusk-Mane', 'Noivern',
			'Palkia', 'Palkia-Origin', 'Pheromosa', 'Rayquaza', 'Regigigas', 'Reshiram', 'Salamence-Mega', 'Shaymin-Sky',
			'Shedinja', 'Slaking', 'Sneasler', 'Solgaleo', 'Spectrier', 'Urshifu', 'Urshifu-Rapid-Strike', 'Weavile',
			'Xerneas', 'Xurkitree', 'Yveltal', 'Zacian', 'Zacian-Crowned', 'Zekrom', 'Zygarde-50%',
			'Arena Trap', 'Comatose', 'Contrary', 'Fur Coat', 'Good as Gold', 'Gorilla Tactics', 'Hadron Engine',
			'Huge Power', 'Ice Scales', 'Illusion', 'Imposter', 'Innards Out', 'Intrepid Sword', 'Magic Bounce',
			'Magnet Pull', 'Moody', 'Neutralizing Gas', 'Orichalcum Pulse', 'Parental Bond', 'Poison Heal', 'Pure Power',
			'Shadow Tag', 'Simple', 'Speed Boost', 'Stakeout', 'Triage', 'Unburden', 'Water Bubble', 'Wonder Guard',
			// (chosen only: Zangoose keeps its own, see 'PokeRogue Own Abilities')
			'Toxic Boost',
			"King's Rock", 'Light Clay', 'Assist', 'Baton Pass', 'Electrify', 'Last Respects', 'Shed Tail',
			// Anything Goes-tier forms (Eternamax Eternatus, Mega Rayquaza...)
			'ND AG',
			// PokeRogue OU's PokéRogue bans (egg moves and stats)
			'Revival Blessing', 'Regieleki', 'Garchomp-Mega', 'Garchomp-Mega-Z', 'Jirachi', 'Melmetal-Gmax', 'Overqwil',
			'Zapdos-Galar', 'Pikachu-Starter + Light Ball',
		],
	},

	{
		name: '[Gen 9] PokeRogue Boss Battle',
		desc: `${POKEROGUE_BUILDER_DESC} One player is the boss: a team of exactly 3 Pok&eacute;mon, of which they ` +
			`pick 1 at Team Preview, which battles ` +
			`with Pok&eacute;Rogue's boss bars (a hit stops at the next bar, and each broken bar raises a stat): more ` +
			`for weaker Pok&eacute;mon, 5.4 &times; (600 &divide; base stat total)&sup2;, from 2 to 16 (BST 430: 10, ` +
			`490: 8, 550: 6, 610: 5), and 2 at BST 670 or more. It always has its passive, and it's also stronger, as ` +
			`in Endless: 1 of each vitamin (+10% base stats), a Damage Token (+5% damage), a Protection Token (-2.5% ` +
			`damage taken), a Recovery Token (heals 2% a turn), 2 Full Heal Tokens (5% chance a turn to cure its ` +
			`status), 2 Endure Tokens (4% chance to survive a knockout hit, once) and a Poison, Burn and ` +
			`Paralysis Token (its attacks have a 5%, 5% and 2.5% chance to give that status). It can't flinch, be ` +
			`Encored, Disabled or Tormented, or have its abilities changed or suppressed, and sleep only keeps it for ` +
			`a turn. Moves and abilities that reset, copy or pass on stat boosts, retaliate, deal damage by its HP, or ` +
			`change its type or abilities are banned, as are evasion, Wonder Guard and Moody. The other player is ` +
			`the challenger: a team of 4 to 6, of which they pick 3 at Team Preview. Challenge only: make a Boss team ` +
			`or a Challenger team in the teambuilder.`,
		mod: 'pokerogue',
		searchShow: false,
		tournamentShow: false,
		ruleset: ['Standard AG', 'PokeRogue Mod', 'PokeRogue All Moves', 'Picked Team Size = 3', 'PokeRogue Boss Battle Mod',
			'Evasion Clause'],
		// Against the community's ways of beating Endless bosses (and in the boss's own rule: it
		// can't flinch, be Encored, Disabled or Tormented, lose its abilities, or sleep more than a turn)
		banlist: [
			// resetting, copying or passing on stat boosts
			'Haze', 'Clear Smog', 'Freezy Frost', 'Spectral Thief', 'Psych Up', 'Topsy-Turvy', 'Baton Pass',
			'Transform', 'Imposter',
			// retaliation and damage by the boss's own HP
			'Metal Burst', 'Counter', 'Mirror Coat', 'Comeuppance', 'Bide', 'Super Fang', "Nature's Madness", 'Ruination',
			// changing its type or abilities
			'Soak', 'Magic Powder', 'Skill Swap', 'Simple Beam', 'Worry Seed', 'Entrainment', 'Gastro Acid',
			'Core Enforcer', 'Neutralizing Gas',
			// swapping or averaging stats or stat changes with it
			'Power Swap', 'Guard Swap', 'Speed Swap', 'Heart Swap', 'Power Split', 'Guard Split',
			'Wonder Guard', 'Moody',
		],
	},
	{
		name: '[Gen 9] PokeRogue Boss Battle 2v1',
		desc: `${POKEROGUE_BUILDER_DESC} Two challengers against one boss, in a multi battle: each challenger brings ` +
			`a team of 4 to 6 and picks 3 at Team Preview, and controls one Pok&eacute;mon at a time. The boss is a ` +
			`team of exactly 3 Pok&eacute;mon, of which they pick 1 at Team Preview, with Pok&eacute;Rogue's boss bars, ` +
			`fighting with no ally: 2 more bars than in a 1v1 (3 more under BST 520, and 1 bar at BST 670 or more), ` +
			`6 of each vitamin (+60% base stats), 9 Damage Tokens (+55% damage), 7 Protection Tokens ` +
			`(-16% damage taken), 4 Recovery Tokens (heals 8% a turn), 5 Full Heal Tokens (12.5% chance a turn to cure ` +
			`its status), 5 Endure Tokens (10% chance to survive a knockout hit, once) and 2 each of Poison, Burn and ` +
			`Paralysis Tokens (10%, 10% and 5%), with the same immunities and bans as the 1v1 Boss Battle. Challenge ` +
			`only: the boss and one challenger challenge each other, then that challenger adds the second one to the ` +
			`battle.`,
		mod: 'pokerogue',
		gameType: 'multi',
		searchShow: false,
		tournamentShow: false,
		ruleset: ['Standard AG', 'PokeRogue Mod', 'PokeRogue All Moves', 'Picked Team Size = 3', 'PokeRogue Boss Battle Mod',
			'Evasion Clause'],
		// Against the community's ways of beating Endless bosses (and in the boss's own rule: it
		// can't flinch, be Encored, Disabled or Tormented, lose its abilities, or sleep more than a turn)
		banlist: [
			// resetting, copying or passing on stat boosts
			'Haze', 'Clear Smog', 'Freezy Frost', 'Spectral Thief', 'Psych Up', 'Topsy-Turvy', 'Baton Pass',
			'Transform', 'Imposter',
			// retaliation and damage by the boss's own HP
			'Metal Burst', 'Counter', 'Mirror Coat', 'Comeuppance', 'Bide', 'Super Fang', "Nature's Madness", 'Ruination',
			// changing its type or abilities
			'Soak', 'Magic Powder', 'Skill Swap', 'Simple Beam', 'Worry Seed', 'Entrainment', 'Gastro Acid',
			'Core Enforcer', 'Neutralizing Gas',
			// swapping or averaging stats or stat changes with it
			'Power Swap', 'Guard Swap', 'Speed Swap', 'Heart Swap', 'Power Split', 'Guard Split',
			'Wonder Guard', 'Moody',
		],
	},

	// ========================================================
	// RANDOM BATTLES
	// Sets: tools/pokerogue/build-random-sets.cjs (egg moves and
	// passives worked into the sets; levels drop for stronger sets)
	// ========================================================

	{
		name: '[Gen 9] PokeRogue Random Battle',
		desc: `Randomised teams of Pok&eacute;Rogue Pok&eacute;mon whose sets use their egg moves and passives. ` +
			`Levels are lower for Pok&eacute;mon their passive and egg moves make stronger.`,
		mod: 'pokerogue',
		team: 'random',
		ruleset: [
			'Obtainable', 'Species Clause', 'HP Percentage Mod', 'Cancel Mod', 'Sleep Clause Mod', 'Illusion Level Mod',
			'PokeRogue Mod',
		],
	},
	{
		name: '[Gen 9] PokeRogue Fusion Random Battle',
		desc: `Random teams where every Pok&eacute;mon is fused with a second one (Pok&eacute;Rogue's DNA Splicers). ` +
			`Partners are picked to suit each Pok&eacute;mon, with moves from both, the partner's best ability for ` +
			`the fusion and an item to match.`,
		mod: 'pokerogue',
		team: 'random',
		ruleset: [
			'Obtainable', '!Obtainable Abilities', 'Species Clause', 'HP Percentage Mod', 'Cancel Mod', 'Sleep Clause Mod',
			'Illusion Level Mod', 'PokeRogue Mod', 'PokeRogue Fusion Mod',
		],
	},
	{
		name: '[Gen 9] PokeRogue Full Randomizer',
		desc: `Everything is random: six random Pok&eacute;Rogue Pok&eacute;mon at level 100, each with four random ` +
			`moves (at least one an attack), a random ability and passive (Pok&eacute;Rogue's Ability Randomizer, ` +
			`so Mega Evolution and other form changes roll new ones), a random nature and Tera Type, and no item.`,
		mod: 'pokerogue',
		team: 'random',
		ruleset: [
			'Obtainable', 'Species Clause', 'HP Percentage Mod', 'Cancel Mod', 'Sleep Clause Mod', 'PokeRogue Mod',
			'PokeRogue Ability Randomizer',
		],
		// (with random moves, a team could have no way to hit it)
		banlist: ['Wonder Guard'],
	},
	{
		name: '[Gen 9] PokeRogue FFA Random Battle',
		desc: `Four-player free-for-all with random Pok&eacute;Rogue teams (egg moves and passives included). ` +
			`Bring 12, pick 6.`,
		mod: 'pokerogue',
		team: 'random',
		gameType: 'freeforall',
		tournamentShow: false,
		ruleset: [
			'Obtainable', 'Species Clause', 'HP Percentage Mod', 'Cancel Mod', 'Sleep Clause Mod', 'Illusion Level Mod',
			'Team Preview', 'Max Team Size = 12', 'Picked Team Size = 6', 'PokeRogue Mod',
		],
	},
	{
		// Four players, p1 + p3 vs p2 + p4; each player controls one active Pokémon.
		name: '[Gen 9] PokeRogue 2v2',
		desc: `Four-player 2v2 Multi Battle with random Pok&eacute;Rogue teams (egg moves and passives included). ` +
			`Two players share each side; every player gets 3 Pok&eacute;mon and controls one active Pok&eacute;mon.`,
		mod: 'pokerogue',
		team: 'random',
		gameType: 'multi',
		searchShow: false,
		tournamentShow: false,
		ruleset: [
			'Obtainable', 'Species Clause', 'HP Percentage Mod', 'Cancel Mod', 'Sleep Clause Mod', 'Illusion Level Mod',
			'Max Team Size = 3', 'PokeRogue Mod',
		],
	},

	// ========================================================
	// BUILT 2v2 (Multi Battle)
	// ========================================================

	{
		// Four players, p1 + p3 vs p2 + p4. Each player brings 6, picks 3 at Team Preview and
		// controls one active Pokémon. Started by challenging one player and adding the other
		// two with /addplayer (Multi Battles can't use the ladder search).
		//
		// Banlist (for now): every Restricted Legendary except Cosmog, Cosmoem, Necrozma, Calyrex and
		// Terapagos, plus everything Smogon's Gen 7, 8 and 9 2v2 Doubles ban. Bans are
		// kept simple: Pokémon, abilities / items / moves for everyone, and passive bans.
		name: '[Gen 9] PokeRogue 2v2 (Bring 6 Pick 3)',
		desc: `${POKEROGUE_BUILDER_DESC} Four-player 2v2 Multi Battle: every player builds a team of 6, picks 3 at ` +
			`Team Preview and controls one active Pok&eacute;mon. Challenge one player, then add the other two ` +
			`with <code>/addplayer [user], p3</code> and <code>/addplayer [user], p4</code>.`,
		mod: 'pokerogue',
		gameType: 'multi',
		searchShow: false,
		tournamentShow: false,
		ruleset: [
			// (Smogon 2v2 Doubles: Standard Doubles, Accuracy Moves, Terastal, Sleep and Evasion Items Clauses)
			'Standard Doubles', 'PokeRogue Mod', 'PokeRogue All Moves', 'Accuracy Moves Clause', 'Evasion Abilities Clause',
			'Evasion Items Clause', 'Sleep Clause Mod', 'Terastal Clause', 'Max Team Size = 6', 'Picked Team Size = 3',
		],
		banlist: [
			'Restricted Legendary', // (exceptions in unbanlist)
			// Smogon 2v2 Doubles, Gen 7 + 8 + 9 (their other Pokémon are Restricted Legendaries)
			'Arceus', 'Chi-Yu', 'Deoxys-Attack', 'Magearna', 'Urshifu', 'Urshifu-Rapid-Strike', // Gen 9
			'Jirachi', 'Marshadow', 'Melmetal', 'Tornadus-Base', // Gen 8 (Whimsicott allowed by request)
			'Gengar-Mega', 'Kangaskhan-Mega', 'Salamence-Mega', 'Tapu Lele', // Gen 7 (Snorlax allowed by request)
			'Deoxys-Base', // by request (Deoxys-Defense / Speed are allowed)
			'Moody', 'Power Construct', // (Commander allowed by request)
			"King's Rock", // (Focus Sash and Razor Fang allowed by request)
			'Dark Void', // (Ally Switch, Final Gambit, Perish Song and Swagger allowed by request)
			// Also banned for everyone
			'Arena Trap', 'Shadow Tag', 'Simple',
			'Assist', 'Last Respects', 'Shed Tail', // (Baton Pass, Coaching and Revival Blessing allowed by request)
			// Passive bans (the Pokémon is allowed with its passive switched off)
			'Blacephalon + Magic Guard', 'Electrode-Hisui + Magic Guard', // recoil-free Mind Blown (hits both foes)
			'Floette-Eternal + Magic Guard', // recoil-free Light of Ruin
			'Dragapult + Parental Bond',
			'Dragonite + Aerilate', // Flying Extreme Speed and Hyper Voice (Mega Dragonite too)
			'Gallade-Mega + Sharpness',
			'Heracross-Mega + Technician',
			'Kingambit + Sword of Ruin', 'Bisharp + Sword of Ruin',
			'Manaphy + Primordial Sea',
			'Smeargle + Prankster', // priority Spore
			'Grafaiai + Prankster', // (its regular ability, not its passive) priority Sketched moves like Spore
			'Thundurus + Drizzle', 'Thundurus-Therian + Drizzle', 'Tornadus + Drizzle', 'Tornadus-Therian + Drizzle',
			'Zapdos + Drizzle', // their own rain: 100% accurate Thunder / Hurricane / Bleakwind and Sandsear Storm
		],
		unbanlist: [
			// Restricted Legendaries allowed here (only these forms: Ice / Shadow Calyrex and Dusk Mane /
			// Dawn Wings / Ultra Necrozma stay banned). Terapagos can't Terastallize here.
			'Cosmog', 'Cosmoem', 'Necrozma-Base', 'Calyrex-Base', 'Terapagos',
		],
	},

	// ========================================================
	// VGC DOUBLES (level 50, bring 6 pick 4)
	// ========================================================

	{
		name: '[Gen 9] PokeRogue VGC',
		desc: `${POKEROGUE_BUILDER_DESC} VGC rules; no Restricted Legendaries. Mythicals are allowed except the ones ` +
			`as strong as a Restricted Legendary.`,
		mod: 'pokerogue',
		gameType: 'doubles',
		bestOfDefault: true,
		ruleset: [
			'Flat Rules', '!! Adjust Level = 50', 'VGC Timer', 'Open Team Sheets', 'PokeRogue Mod',
			'PokeRogue All Moves',
		],
		unbanlist: ['Mythical'],
		banlist: [
			// Mythicals at Restricted Legendary strength (allowed in VGC Restricted)
			...RESTRICTED_MYTHICALS,
			'Pikachu-Starter + Light Ball', // Partner Pikachu's stats with doubled Atk / Sp. Atk
			// Passive bans
			'Manaphy + Primordial Sea', // unremovable heavy rain with no Restricted weather to answer it
			'Smeargle + Prankster', // priority Spore
		],
	},
	{
		name: '[Gen 9] PokeRogue VGC Restricted',
		desc: `${POKEROGUE_BUILDER_DESC} VGC rules with one Restricted Pok&eacute;mon allowed: a Restricted ` +
			`Legendary or one of the strongest Mythicals. Other Mythicals are allowed freely.`,
		mod: 'pokerogue',
		gameType: 'doubles',
		bestOfDefault: true,
		ruleset: [
			'Flat Rules', '!! Adjust Level = 50', 'VGC Timer', 'Open Team Sheets', 'Limit One Restricted', 'PokeRogue Mod',
			'PokeRogue All Moves',
		],
		unbanlist: ['Mythical'],
		restricted: ['Restricted Legendary', ...RESTRICTED_MYTHICALS],
		banlist: [
			'Eternatus-Eternamax', // (Eternatus holding Max Mushrooms) Anything Goes only
			'Pikachu-Starter + Light Ball', // Partner Pikachu's stats with doubled Atk / Sp. Atk
			// Passive bans
			'Arceus + Adaptability', // as in Ubers: Adaptability Multi-Attack / Judgment of any type
			'Smeargle + Prankster', // priority Spore
		],
	},
	{
		name: '[Gen 9 Champions] PokeRogue BSS Reg M-D',
		desc: `Pok&eacute;mon Champions' Battle Stadium Singles, Regulation M-D (its Pok&eacute;mon, stats, items, ` +
			`move lists and battle rules), with every Pok&eacute;mon's Pok&eacute;Rogue passive ability (switched ` +
			`on or off in the teambuilder) and its Pok&eacute;Rogue egg moves on top of its Champions moves.`,
		mod: 'championspokerogue',
		bestOfDefault: true,
		ruleset: ['Flat Rules', 'VGC Timer', 'PokeRogue Passives'],
	},
	{
		name: '[Gen 9 Champions] PokeRogue VGC Reg M-D',
		desc: `Pok&eacute;mon Champions' VGC 2026, Regulation M-D (its Pok&eacute;mon, stats, items, move lists ` +
			`and battle rules), with every Pok&eacute;mon's Pok&eacute;Rogue passive ability (switched on or off in ` +
			`the teambuilder) and its Pok&eacute;Rogue egg moves on top of its Champions moves.`,
		mod: 'championspokerogue',
		gameType: 'doubles',
		bestOfDefault: true,
		ruleset: ['Flat Rules', 'VGC Timer', 'Open Team Sheets', 'PokeRogue Passives'],
	},
];

// ========================================================
// CHALLENGES
// PokéRogue's challenge modes, as variants of PokeRogue OU, Ubers and AG:
// each has its base format's rules and banlist, plus the challenge.
// ========================================================

const POKEROGUE_CHALLENGES: {name: string, rules: string[], desc: string, note: string}[] = [
	{
		name: 'Mono Type',
		rules: ['Same Type Clause'],
		note: `Mono Type: all your Pokémon share a type.`,
		desc: `Pok&eacute;Rogue's Mono Type challenge: all your Pok&eacute;mon share a type.`,
	},
	{
		name: 'Mono Gen',
		rules: ['PokeRogue Mono Gen'],
		note: `Mono Gen: all your Pokémon are from the same generation, as PokéRogue counts it (regional forms count ` +
			`as their region's).`,
		desc: `Pok&eacute;Rogue's Mono Gen challenge: all your Pok&eacute;mon are from the same generation, as ` +
			`Pok&eacute;Rogue counts it. Regional forms count as their region's generation (Alolan forms Gen 7, ` +
			`Galarian and Hisuian Gen 8, Paldean Gen 9), and an evolution as its own (Magmortar is Gen 4).`,
	},
	{
		name: 'Inverse',
		rules: ['Inverse Mod'],
		note: `Inverse: the type chart is reversed.`,
		desc: `Pok&eacute;Rogue's Inverse Battle challenge: the type chart is reversed. Super effective hits are ` +
			`not very effective; resisted hits and immunities are super effective.`,
	},
	{
		name: 'Flip Stat',
		rules: ['Flipped Mod'],
		note: `Flip Stat: base stats are reversed (HP and Speed swap, Attack and Sp. Def, Defense and Sp. Atk).`,
		desc: `Pok&eacute;Rogue's Flip Stat challenge: every Pok&eacute;mon's base stats are reversed (HP and ` +
			`Speed swap, Attack and Sp. Def, Defense and Sp. Atk).`,
	},
	{
		name: 'No Passives',
		rules: ['PokeRogue No Passives'],
		note: `No Passives: no Pokémon has its passive ability.`,
		desc: `Pok&eacute;Rogue's Passives challenge: no Pok&eacute;mon has its passive ability.`,
	},
	{
		name: 'Moveset Randomizer',
		rules: ['PokeRogue Moveset Randomizer'],
		note: `Moveset Randomizer: every Pokémon's moves are replaced by four random moves when the battle starts ` +
			`(at least one an attack; never a move this format bans).`,
		desc: `Pok&eacute;Rogue's Moveset Randomizer challenge: when the battle starts, every Pok&eacute;mon's moves ` +
			`are replaced by four random moves, at least one of them an attack (never Struggle, Splash, Hold Hands ` +
			`or a move the format bans).`,
	},
	{
		name: 'Ability Randomizer',
		rules: ['PokeRogue Ability Randomizer'],
		note: `Ability Randomizer: every Pokémon's ability and passive are random (Mega Evolutions and Gigantamax ` +
			`get a random ability too; never a form-changing or negative ability, or one this format bans).`,
		desc: `Pok&eacute;Rogue's Ability Randomizer challenge: when the battle starts, every Pok&eacute;mon's ` +
			`ability and passive are replaced by random ones, and a Mega Evolution or Gigantamax gets a random ` +
			`ability too. Never a form-changing or negative ability (Truant, Slow Start...), Commander, or an ability ` +
			`the format bans; a Pok&eacute;mon keeps its own form-change ability (Battle Bond, Disguise, Zero to ` +
			`Hero...) as its ability.`,
	},
	{
		// ({points}: the base format's limit, STARTER_POINTS)
		name: 'Starter Points',
		rules: ['PokeRogue Starter Points = {points}'],
		note: `Starter Points: your team's PokéRogue starter costs, with both cost reductions (3+ points: 2 less; ` +
			`2 points: 0.5; 1 point: 0.25), add up to {points} or fewer (evolutions cost the same as their starter).`,
		desc: `Pok&eacute;Rogue's starter points: your team's Pok&eacute;Rogue starter costs add up to {points} points ` +
			`or fewer (Pok&eacute;Rogue's Classic mode allows 10). Every cost has both of Pok&eacute;Rogue's cost ` +
			`reductions (3+ points: 2 less; 2 points: 0.5; 1 point: 0.25). An evolved, Mega or Gigantamax ` +
			`Pok&eacute;mon costs the same as its starter.`,
	},
];

/** Starter Points: how many points each base format's teams can spend */
const STARTER_POINTS: {[baseName: string]: number} = {OU: 10, Ubers: 20, AG: 30};

PokeRogueFormats.push({section: 'PokeRogue Challenges', column: 2});
// PokeRogue Limited AAA: PokeRogue AAA where each Pokémon changes its ability or its passive, not both
{
	const aaa = PokeRogueFormats.find(format => format.name === '[Gen 9] PokeRogue AAA')!;
	PokeRogueFormats.splice(PokeRogueFormats.indexOf(aaa) + 1, 0, {
		...aaa,
		name: '[Gen 9] PokeRogue Limited AAA',
		desc: `Almost Any Ability, limited: each Pok&eacute;mon can change its ability <em>or</em> its passive to ` +
			`almost any ability, but not both: the other stays its own (an ability it can normally have, or its usual ` +
			`passive; an empty Passive box keeps its usual passive). Otherwise the same as PokeRogue AAA: the same ` +
			`bans (a Pok&eacute;mon's own ability and passive are always allowed, even banned ones), passives count ` +
			`toward Ability Clause (2 of each ability per team), and no Terastallization. ` +
			`${POKEROGUE_BUILDER_DESC}`,
		ruleset: [...aaa.ruleset!, 'PokeRogue Ability or Passive'],
		banlistNotes: [
			`Each Pokémon can change its ability or its passive (to any ability that isn't banned), not both.`,
			...aaa.banlistNotes!.slice(1),
		],
	});
}

for (const baseName of ['OU', 'Ubers', 'AG']) {
	const base = PokeRogueFormats.find(format => 'name' in format && format.name === `[Gen 9] PokeRogue ${baseName}`);
	if (!base || !('name' in base)) throw new Error(`PokeRogue ${baseName} is missing`);
	const points = (text: string) => text.replace(/\{points\}/g, `${STARTER_POINTS[baseName]}`);
	for (const challenge of POKEROGUE_CHALLENGES) {
		PokeRogueFormats.push({
			...base,
			name: `${base.name} (${challenge.name})`,
			desc: `${points(challenge.desc)} Otherwise the same as ${base.name.slice(8)}. ${base.desc || ''}`,
			ruleset: [...base.ruleset || [], ...challenge.rules.map(points)],
			// (shown by /tier, with the base format's own notes)
			banlistNotes: [points(challenge.note), ...base.banlistNotes || []],
		});
	}
}
