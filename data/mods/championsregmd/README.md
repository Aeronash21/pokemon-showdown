# Pokémon Champions, Regulation M-D

A copy of Showdown's `data/mods/champions` as of Regulation M-D (Showdown
commit 71f3f3178, 2026-12-16): the M-D roster, learnsets and the December
2026 balance changes. This server's own `champions` mod is still the older
data its `[Gen 9 Champions]` formats (and the PokéRogue formats' Champions
changes, see `pokerogue/champions-changes.ts`) use, so this is kept apart.
Its moves do have the December 2026 changes (Frost Breath, Metal Sound, Rock
Slide, Screech, Steel Wing); `championsregmb` keeps the values from before.

`pokedex.ts` and Greninjite's Greninja-Bond entry in `items.ts` add Showdown
base-data changes from the same update (Mega Heatran's Water Compaction,
the Mega Tatsugiris' Special Order).

Showdown's engine has moved on since this server's copy, so a few calls are
written the way this server's engine expects: in `scripts.ts`,
`faintMessages(...)` instead of `resolveFaints(...)` and the Emergency Exit
HP check before `runEvent('EmergencyExit', ...)`; in `abilities.ts`,
Emergency Exit and Wimp Out without that HP check (the caller makes it).

In `moves.ts`, a Pokémon Encored into Focus Punch uses it at the priority of the
move it chose, without charging (this server's rule for every format from Gen 5
on; Showdown's Champions uses Focus Punch's own priority).

Used by `championspokerogue` (the PokeRogue Champions formats).
