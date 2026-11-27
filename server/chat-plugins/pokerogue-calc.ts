/**
 * PokéRogue damage calculator
 * Pokemon Showdown - http://pokemonshowdown.com/
 *
 * /prcalc opens a page where two sets are pasted (as the teambuilder exports
 * them). Every move each one has is worked out against the other by the battle
 * engine itself (sim/tools/damage-calc), so passives, fusions, PokéRogue's
 * changed moves and abilities, and challenge rules like Inverse all count.
 *
 * @license MIT
 */

import { Dex, Teams, toID } from '../../sim';
import { Utils } from '../../lib';
import {
	calculate, koText, percentRange, type CalcMove, type CalcOptions, type CalcPokemon, type CalcResult, type CalcSide,
} from '../../sim/tools/damage-calc';

interface SideState {
	set: string;
	hp: string;
	status: string;
	boosts: string;
	tera: boolean;
	mega: boolean;
	reflect: boolean;
	lightscreen: boolean;
	auroraveil: boolean;
}

interface CalcState {
	format: string;
	weather: string;
	terrain: string;
	crit: boolean;
	sides: [SideState, SideState];
	result?: CalcResult;
	error?: string;
	notes?: string[];
	lastRun?: number;
}

const DEFAULT_FORMAT = 'gen9pokerogueou';
/** kept for this many users at most (the oldest go first) */
const MAX_STATES = 500;
const THROTTLE_MS = 2000;
const MAX_SET_LENGTH = 3000;
const STATUSES: { [id: string]: string } = {
	'': 'Healthy', brn: 'Burned', par: 'Paralyzed', psn: 'Poisoned', tox: 'Badly poisoned', slp: 'Asleep', frz: 'Frozen',
};
const WEATHERS: { [id: string]: string } = {
	'': 'From abilities', none: 'None', sunnyday: 'Sun', raindance: 'Rain', sandstorm: 'Sand', snowscape: 'Snow',
	hail: 'Hail', desolateland: 'Harsh Sunshine', primordialsea: 'Heavy Rain', deltastream: 'Strong Winds',
};
const TERRAINS: { [id: string]: string } = {
	'': 'From abilities', none: 'None', electricterrain: 'Electric', grassyterrain: 'Grassy',
	mistyterrain: 'Misty', psychicterrain: 'Psychic',
};
const BOOST_NAMES: { [name: string]: BoostID } = {
	atk: 'atk', attack: 'atk', def: 'def', defense: 'def', defence: 'def',
	spa: 'spa', spatk: 'spa', specialattack: 'spa', spd: 'spd', spdef: 'spd', specialdefense: 'spd',
	spe: 'spe', speed: 'spe', acc: 'accuracy', accuracy: 'accuracy', eva: 'evasion', evasion: 'evasion',
};
const STAT_LABELS = ['HP', 'Atk', 'Def', 'SpA', 'SpD', 'Spe'];
const BOOST_LABELS: { [k in BoostID]: string } = {
	atk: 'Atk', def: 'Def', spa: 'SpA', spd: 'SpD', spe: 'Spe', accuracy: 'Acc', evasion: 'Eva',
};

const states = new Map<ID, CalcState>();

/** Like Utils.escapeHTML, but keeping line breaks (for a textarea or an attribute). */
function escapeKeepingLines(text: string) {
	return text.split('\n').map(line => Utils.escapeHTML(line)).join('&#10;');
}

function emptySide(): SideState {
	return {
		set: '', hp: '100', status: '', boosts: '', tera: false, mega: false,
		reflect: false, lightscreen: false, auroraveil: false,
	};
}

function getState(userid: ID): CalcState {
	return states.get(userid) || {
		format: DEFAULT_FORMAT, weather: '', terrain: '', crit: false, sides: [emptySide(), emptySide()],
	};
}

function saveState(userid: ID, state: CalcState) {
	states.delete(userid);
	states.set(userid, state);
	if (states.size > MAX_STATES) states.delete(states.keys().next().value!);
}

/** Single-battle PokéRogue formats where damage can differ (not the randomizers, which change sets). */
function calcFormats() {
	return Dex.formats.all().filter(format => format.effectType === 'Format' && format.mod === 'pokerogue' &&
		format.gameType === 'singles' && !/Randomizer/.test(format.name) &&
		(format.section !== 'PokeRogue Challenges' || /\((Inverse|Flip Stat|No Passives)\)$/.test(format.name)));
}

/** "+2 Atk, -1 Spe" or "atk+2" */
export function parseBoosts(text: string) {
	const boosts: SparseBoostsTable = {};
	const add = (stat: string, amount: string) => {
		const id = BOOST_NAMES[toID(stat)];
		if (id) boosts[id] = Utils.clampIntRange(parseInt(amount), -6, 6);
	};
	for (const [, amount, stat] of text.matchAll(/([+-]\d)\s*([a-z. ]+?)(?=[,;/]|[+-]\d|$)/gi)) add(stat, amount);
	for (const [, stat, amount] of text.matchAll(/(?:^|[,;/]\s*)([a-z.]+)\s*([+-]\d)/gi)) add(stat, amount);
	return boosts;
}

function sideOptions(side: SideState, which: number, formatid: string): CalcSide {
	const text = side.set.trim();
	if (!text) throw new Chat.ErrorMessage(`Paste a set for Pokémon ${which}.`);
	const set = Teams.import(text)?.[0];
	const dex = Dex.forFormat(Dex.formats.get(formatid));
	const species = dex.species.get(set?.species || '');
	if (!set || !species.exists) {
		throw new Chat.ErrorMessage(`Pokémon ${which}'s set doesn't start with a Pokémon's name (paste it as the teambuilder exports it).`);
	}
	set.species = species.name;
	set.name = set.name || species.baseSpecies;
	set.level = Utils.clampIntRange(set.level || 100, 1, 100);
	const unknown = set.moves.filter(move => !dex.moves.get(move).exists);
	if (unknown.length) throw new Chat.ErrorMessage(`Pokémon ${which}: "${unknown.join('", "')}" isn't a move.`);
	set.moves = set.moves.slice(0, 4);
	if (!set.moves.length) throw new Chat.ErrorMessage(`Pokémon ${which}'s set has no moves.`);
	for (const stat of Dex.stats.ids()) {
		if (set.evs) set.evs[stat] = Utils.clampIntRange(set.evs[stat] ?? 0, 0, 252);
		if (set.ivs) set.ivs[stat] = Utils.clampIntRange(set.ivs[stat] ?? 31, 0, 31);
	}
	const hp = parseFloat(side.hp);
	return {
		set,
		hp: isNaN(hp) ? 100 : Math.min(100, Math.max(0.1, hp)),
		status: (side.status in STATUSES ? side.status : '') as CalcSide['status'],
		boosts: parseBoosts(side.boosts),
		terastallize: side.tera,
		megaEvolve: side.mega,
		reflect: side.reflect,
		lightScreen: side.lightscreen,
		auroraVeil: side.auroraveil,
	};
}

function select(name: string, choices: { [id: string]: string }, current: string) {
	let buf = `<select name="${name}">`;
	for (const [id, label] of Object.entries(choices)) {
		buf += `<option value="${id}"${id === current ? ' selected' : ''}>${Utils.escapeHTML(label)}</option>`;
	}
	return buf + `</select>`;
}

function checkbox(name: string, label: string, checked: boolean) {
	return `<label><input type="checkbox" name="${name}"${checked ? ' checked' : ''} /> ${label}</label>`;
}

function sideForm(side: SideState, n: number) {
	let buf = `<td style="vertical-align:top;width:50%;padding:0 6px">`;
	buf += `<strong>Pok&eacute;mon ${n}</strong><br />`;
	buf += `<textarea name="set${n}" rows="11" style="width:95%;font-family:monospace;font-size:8pt">` +
		`${escapeKeepingLines(side.set)}</textarea><br />`;
	buf += `HP: <input name="hp${n}" value="${Utils.escapeHTML(side.hp)}" size="4" />% `;
	buf += `${select(`status${n}`, STATUSES, side.status)}<br />`;
	buf += `Stat stages: <input name="boosts${n}" value="${Utils.escapeHTML(side.boosts)}" size="16" /> ` +
		`<small>(e.g. +2 Atk, -1 Spe)</small><br />`;
	buf += `${checkbox(`tera${n}`, 'Terastallized', side.tera)} ${checkbox(`mega${n}`, 'Mega Evolved', side.mega)}<br />`;
	buf += `Its side: ${checkbox(`reflect${n}`, 'Reflect', side.reflect)} ` +
		`${checkbox(`lightscreen${n}`, 'Light Screen', side.lightscreen)} ` +
		`${checkbox(`auroraveil${n}`, 'Aurora Veil', side.auroraveil)}`;
	return buf + `</td>`;
}

function describePokemon(mon: CalcPokemon) {
	const name = mon.fusion ? `${mon.species} / ${mon.fusion}` : mon.species;
	let buf = `<psicon pokemon="${Utils.escapeHTML(mon.species)}" /> <strong>${Utils.escapeHTML(name)}</strong> ` +
		mon.types.map(type => `<psicon type="${type}" />`).join('') + ` <small>Lv. ${mon.level}</small><br />`;
	buf += `<small>Ability: ${Utils.escapeHTML(mon.ability)}`;
	if (mon.passive) buf += ` &middot; Passive: ${Utils.escapeHTML(mon.passive)}`;
	if (mon.item) buf += ` &middot; Item: ${Utils.escapeHTML(mon.item)}`;
	if (mon.terastallized) buf += ` &middot; Tera ${mon.terastallized}`;
	buf += `<br />HP ${mon.hp}/${mon.maxhp}${mon.status ? ` (${STATUSES[mon.status] || mon.status})` : ''} &middot; `;
	const stats = Object.values(mon.stats);
	buf += stats.map((value, i) => `${value} ${STAT_LABELS[i]}`).join(' / ');
	const boosts = (Object.entries(mon.boosts) as [BoostID, number][])
		.map(([stat, boost]) => `${boost > 0 ? '+' : ''}${boost} ${BOOST_LABELS[stat]}`);
	if (boosts.length) buf += ` &middot; stages: ${boosts.join(', ')}`;
	buf += ` &middot; Speed in battle: ${mon.speed}</small>`;
	return buf;
}

function describeMove(move: CalcMove, target: CalcPokemon) {
	let buf = `<psicon type="${move.type}" /> <psicon category="${move.category}" /> <strong>${Utils.escapeHTML(move.name)}</strong>: `;
	switch (move.noDamage) {
	case 'status': return buf + `<small>(status move)</small>`;
	case 'immune': return buf + `doesn't affect ${Utils.escapeHTML(target.species)}`;
	case 'fails': return buf + `fails`;
	case 'nodamage': return buf + `no damage`;
	case 'error': return buf + `couldn't be worked out <small>(${Utils.escapeHTML(move.description)})</small>`;
	}
	buf += `<strong>${percentRange(move, target.maxhp)}</strong> <small>(${move.min}-${move.max}` +
		`${move.hits ? `, ${move.hits}` : ''})</small>`;
	const ko = koText(move);
	if (ko) buf += ` &mdash; ${ko}`;
	buf += `<br /><small style="color:#777">${Utils.escapeHTML(move.description)}: ${move.min}-${move.max} ` +
		`(${percentRange(move, target.maxhp)})${ko ? ` -- ${ko}` : ''}`;
	if (move.rolls) buf += `<br />Rolls: ${move.rolls.join(', ')}`;
	return buf + `</small>`;
}

function renderResult(result: CalcResult, notes: string[]) {
	const [first, second] = result.pokemon;
	let buf = `<h3>Results</h3>`;
	buf += `<p><small>${Utils.escapeHTML(result.format)} &middot; Weather: ${result.weather || 'none'} &middot; ` +
		`Terrain: ${result.terrain || 'none'}</small></p>`;
	for (const note of notes) buf += `<p><small><em>${Utils.escapeHTML(note)}</em></small></p>`;
	for (const [i, mon] of result.pokemon.entries()) {
		buf += `<div class="infobox" style="margin-bottom:4px">${describePokemon(mon)}</div>`;
		if (i === 0) {
			buf += `<p><small>` + (result.faster === null ? `Speed tie` :
				`${Utils.escapeHTML(result.pokemon[result.faster].species)} moves first (at the same priority)`) +
				`</small></p>`;
		}
	}
	for (const [i, moves] of result.moves.entries()) {
		const [attacker, target] = i ? [second, first] : [first, second];
		buf += `<h4>${Utils.escapeHTML(attacker.species)} &rarr; ${Utils.escapeHTML(target.species)}</h4>`;
		buf += `<div class="infobox">${moves.map(move => describeMove(move, target)).join('<hr />')}</div>`;
		const change = result.residual[1 - i][0];
		if (change) {
			buf += `<p><small>KO chances count ${Utils.escapeHTML(target.species)}'s end-of-turn HP change ` +
				`(${change > 0 ? '+' : ''}${Math.round(change * 1000 / target.maxhp) / 10}% on the first turn).</small></p>`;
		}
	}
	return buf;
}

export const pages: Chat.PageTable = {
	pokeroguecalc(query, user) {
		this.title = 'PokéRogue Calc';
		const state = getState(user.id);
		const formats = calcFormats();
		const fields = [
			'format={format}', 'weather={weather}', 'terrain={terrain}', 'crit={crit}',
			...[1, 2].flatMap(n => ['hp', 'status', 'boosts', 'tera', 'mega', 'reflect', 'lightscreen', 'auroraveil']
				.map(name => `${name}${n}={${name}${n}}`)),
		];
		const command = `/pokeroguecalc run ${fields.join('|')}\n[set1]\n{set1}\n[set2]\n{set2}`;

		let buf = `<div class="pad"><h2>Pok&eacute;Rogue damage calculator</h2>`;
		buf += `<p>Paste two sets, as the teambuilder exports them. Each move is worked out against the other ` +
			`Pok&eacute;mon by this server's battle engine itself, so passives, fusions and Pok&eacute;Rogue's changes ` +
			`all count.</p>`;
		buf += `<form data-submitsend="${escapeKeepingLines(command)}">`;
		buf += `<p>Format: ${select('format', Object.fromEntries(formats.map(format => [format.id, format.name])),
			state.format)} `;
		buf += `Weather: ${select('weather', WEATHERS, state.weather)} `;
		buf += `Terrain: ${select('terrain', TERRAINS, state.terrain)} `;
		buf += `${checkbox('crit', 'Critical hits', state.crit)}</p>`;
		buf += `<table style="width:100%"><tr>${sideForm(state.sides[0], 1)}${sideForm(state.sides[1], 2)}</tr></table>`;
		buf += `<p><button type="submit" class="button"><strong>Calculate</strong></button></p>`;
		buf += `</form>`;
		buf += `<p><button class="button" name="send" value="/pokeroguecalc clear">Clear</button></p>`;

		if (state.error) {
			buf += `<div class="message-error">${Utils.escapeHTML(state.error)}</div>`;
		} else if (state.result) {
			buf += renderResult(state.result, state.notes || []);
		}
		buf += `<p><small>Stat stages are only the ones entered: switch-in effects like Intimidate aren't counted. ` +
			`Also not counted: Sturdy and Focus Sash, Berries, entry hazards, and spread moves' reduced damage. ` +
			`Multi-hit moves that check accuracy for each hit are assumed to hit every time.</small></p>`;
		return buf + `</div>`;
	},
};

export const commands: Chat.ChatCommands = {
	prcalc: 'pokeroguecalc',
	roguecalc: 'pokeroguecalc',
	pokeroguecalc: {
		''(target, room, user) {
			this.parse('/join view-pokeroguecalc');
		},
		run(target, room, user) {
			const lastRun = getState(user.id).lastRun;
			target = target.replace(/\r/g, '');
			const newline = target.indexOf('\n');
			const fields = new Map<string, string>();
			for (const part of (newline < 0 ? target : target.slice(0, newline)).split('|')) {
				const equals = part.indexOf('=');
				if (equals > 0) fields.set(part.slice(0, equals).trim(), part.slice(equals + 1).trim());
			}
			const sets = /^\[set1\]\n([\s\S]*?)\n?\[set2\]\n?([\s\S]*)$/.exec(newline < 0 ? '' : target.slice(newline + 1));
			if (!sets) return this.parse('/help pokeroguecalc');
			if (sets[1].length > MAX_SET_LENGTH || sets[2].length > MAX_SET_LENGTH) {
				throw new Chat.ErrorMessage(`Paste one set for each Pokémon, not a whole team.`);
			}
			const on = (name: string) => fields.get(name) === 'on';
			const formats = calcFormats();
			const format = formats.find(f => f.id === fields.get('format'))?.id || DEFAULT_FORMAT;
			const weather = fields.get('weather') || '';
			const terrain = fields.get('terrain') || '';
			const newState: CalcState = {
				format,
				weather: weather in WEATHERS ? weather : '',
				terrain: terrain in TERRAINS ? terrain : '',
				crit: on('crit'),
				sides: [1, 2].map(n => ({
					set: sets[n].trim(),
					hp: (fields.get(`hp${n}`) || '100').slice(0, 6),
					status: fields.get(`status${n}`) || '',
					boosts: (fields.get(`boosts${n}`) || '').slice(0, 60),
					tera: on(`tera${n}`),
					mega: on(`mega${n}`),
					reflect: on(`reflect${n}`),
					lightscreen: on(`lightscreen${n}`),
					auroraveil: on(`auroraveil${n}`),
				})) as [SideState, SideState],
				lastRun: Date.now(),
			};
			saveState(user.id, newState);
			if (lastRun && Date.now() - lastRun < THROTTLE_MS) {
				newState.lastRun = lastRun;
				newState.error = `Wait a moment between calculations, then press Calculate again.`;
				return this.parse('/join view-pokeroguecalc');
			}
			try {
				const sides = [
					sideOptions(newState.sides[0], 1, format), sideOptions(newState.sides[1], 2, format),
				] as CalcOptions['sides'];
				newState.notes = [];
				// A fusion only happens in the fusion format.
				let calcFormat = format;
				if (sides.some(side => side.set.fusion) && !Dex.formats.getRuleTable(Dex.formats.get(format))
					.has('pokeroguefusionmod')) {
					calcFormat = formats.find(f => Dex.formats.getRuleTable(f).has('pokeroguefusionmod'))?.id || format;
					if (calcFormat !== format) {
						newState.notes.push(`Worked out in ${Dex.formats.get(calcFormat).name}, as a set has a fusion.`);
					}
				}
				newState.result = calculate({
					format: calcFormat,
					sides,
					weather: newState.weather,
					terrain: newState.terrain,
					crit: newState.crit,
				});
			} catch (err: any) {
				if (!(err instanceof Chat.ErrorMessage) && !/^The battle couldn't start/.test(err.message)) {
					Monitor.crashlog(err, 'The PokéRogue calc', { user: user.id, target });
				}
				newState.error = err.message;
			}
			this.parse('/join view-pokeroguecalc');
		},
		/** from the teambuilder: puts a set in as Pokémon 1 or 2 */
		load(target, room, user) {
			const [first, ...rest] = target.replace(/\r/g, '').split('\n');
			const n = parseInt(first);
			const set = rest.join('\n').trim();
			if (![1, 2].includes(n) || !set) return this.parse('/help pokeroguecalc');
			if (set.length > MAX_SET_LENGTH) throw new Chat.ErrorMessage(`That's more than one set.`);
			const state = getState(user.id);
			state.sides[n - 1] = { ...emptySide(), set };
			const format = toID(/\bformat:\s*(\w+)/.exec(first)?.[1]);
			if (calcFormats().some(f => f.id === format)) state.format = format;
			delete state.result;
			delete state.error;
			saveState(user.id, state);
			this.parse('/join view-pokeroguecalc');
		},
		clear(target, room, user) {
			states.delete(user.id);
			this.parse('/join view-pokeroguecalc');
		},
	},
	pokeroguecalchelp: [
		`/pokeroguecalc - Opens the PokéRogue damage calculator: paste two sets, and it works out what each of ` +
		`their moves does to the other, counting passives, fusions and PokéRogue's changes. Aliases: /prcalc, /roguecalc`,
		`/pokeroguecalc load [1 or 2] format:[format], followed by a set on the next lines - Puts the set in the calculator as Pokémon 1 or 2 (the teambuilder's Calc button does this).`,
	],
};

export function start() {
	Chat.multiLinePattern.register('/pokeroguecalc (run|load) ', '/prcalc (run|load) ', '/roguecalc (run|load) ');
}
