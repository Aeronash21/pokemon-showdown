/**
 * Tournament medals: Showdown's season medals (gold, silver, bronze) for tournament placings, shown
 * under a player's avatar in battle: gold for winning a tournament, silver for the runner-up,
 * bronze for the semi-finalists. The client draws them from the season medals' |badge| line:
 * |badge|SLOT|tour|STYLE|TIER|GOLD-SILVER-BRONZE|FORMAT NAME (STYLE: the season medal look,
 * ou / randombattle / rotating; TIER: the best medal the player has in that format).
 *
 * A tournament counts when it finishes normally (not /tour end) outside a groupchat with at least
 * Config.tourmedalminplayers players (default 4). Staff can also add and remove medals.
 *
 * Data: config/chat-plugins/tour-medals.json, {[userid]: {[formatid]: {gold?, silver?, bronze?}}}
 */

import { FS, Utils } from '../../lib';
import type { Tournament } from '../tournaments';

const DATA_FILE = 'config/chat-plugins/tour-medals.json';
export const TIERS = ['gold', 'silver', 'bronze'] as const;
export type Tier = typeof TIERS[number];
const PLACES: { [tier in Tier]: string } = {
	gold: 'wins',
	silver: 'runner-up finishes',
	bronze: 'semi-finals',
};
/** at most this many medals at once under an avatar (the client's limit for badges) */
const MAX_SHOWN = 3;

type Counts = { [tier in Tier]?: number };
export let medals: { [userid: string]: { [formatid: string]: Counts } } = {};
try {
	medals = JSON.parse(FS(DATA_FILE).readIfExistsSync() || '{}');
} catch {}

function save() {
	FS(DATA_FILE).writeUpdate(() => JSON.stringify(medals));
}

export function minPlayers(): number {
	return Config.tourmedalminplayers ?? 4;
}

function formatName(formatid: string) {
	const format = Dex.formats.get(formatid);
	return format.exists ? format.name : formatid;
}

/** which season medal look a format's medals have (as the season medals: OU, Random Battle, others) */
export function medalStyle(formatid: string) {
	const format = Dex.formats.get(formatid);
	if (format.exists && format.team) return 'randombattle';
	return formatid.endsWith('ou') ? 'ou' : 'rotating';
}

function medalImage(formatid: string, tier: Tier) {
	return `https://${Config.routes.client}/sprites/misc/${medalStyle(formatid)}_${tier}.png`;
}

export function addMedal(userid: ID, formatid: ID, tier: Tier, count = 1) {
	const formats = (medals[userid] ||= {});
	const counts = (formats[formatid] ||= {});
	counts[tier] = (counts[tier] || 0) + count;
	if (counts[tier]! <= 0) delete counts[tier];
	if (!Object.keys(counts).length) delete formats[formatid];
	if (!Object.keys(formats).length) delete medals[userid];
	save();
}

/**
 * Medals for tournaments from before tournament medals existed, given once (marked by
 * SEED_MARKER: to give more, add them here and bump its number).
 */
const SEEDED_MEDALS: [ID, ID, Tier][] = [
	['simplyagoober' as ID, 'gen9ndsharedpowerrandbats' as ID, 'gold'],
	['cubehead74' as ID, 'gen9pokerogueou' as ID, 'gold'],
	['ilackbraincellz' as ID, 'gen9ndsharedpowerrandbats' as ID, 'silver'],
	['ilackbraincellz' as ID, 'gen9pokerogueou' as ID, 'silver'],
];
const SEED_MARKER = 'config/chat-plugins/tour-medals-seeded-1';
if (!FS(SEED_MARKER).existsSync()) {
	for (const [userid, formatid, tier] of SEEDED_MEDALS) addMedal(userid, formatid, tier);
	FS(SEED_MARKER).writeSync('');
}

function bestTier(counts: Counts) {
	return TIERS.find(tier => counts[tier]) || null;
}

/**
 * The medals to show in a battle, one per format (its best): this battle's format first, then the
 * best medals (and the most of them).
 */
export function medalsFor(userid: ID, battleFormat: string) {
	const formats = medals[userid];
	if (!formats) return [];
	const shown = Object.keys(formats).filter(formatid => bestTier(formats[formatid]));
	return Utils.sortBy(shown, formatid => {
		const counts = formats[formatid];
		return [formatid === battleFormat ? 0 : 1, ...TIERS.map(tier => -(counts[tier] || 0)), formatid];
	}).slice(0, MAX_SHOWN).map(formatid => ({
		format: formatid, tier: bestTier(formats[formatid])!, counts: formats[formatid],
	}));
}

/** [[winner(s)], [runner(s)-up], [semi-finalists]] of a finished tournament */
export function placings(tournament: Tournament): ID[][] {
	const generator = tournament.generator;
	if ('treeRoot' in generator && generator.maxSubtrees === 1 && generator.treeRoot?.user) {
		// single elimination: the final's loser, then the semi-finals' losers
		const final = generator.treeRoot;
		const loserOf = (node: typeof final) => node.children?.map(child => child.user)
			.find(user => user && user.id !== node.user?.id)?.id;
		const semiFinals = (final.children || []).filter(child => child.children);
		return [
			[final.user!.id],
			[loserOf(final)].filter(Boolean) as ID[],
			semiFinals.map(loserOf).filter(Boolean) as ID[],
		];
	}
	const results = generator.getResults();
	if (!Array.isArray(results)) return [];
	return (results as { id: ID }[][]).slice(0, TIERS.length).map(group => group.map(player => player.id));
}

export const handlers: Chat.Handlers = {
	onTournamentEnd(tournament) {
		const room = tournament.room;
		if (tournament.players.length < minPlayers() || room.roomid.startsWith('groupchat-')) return;
		const formatid = toID(tournament.baseFormat);
		const announced = [];
		for (const [i, userids] of placings(tournament).entries()) {
			const tier = TIERS[i];
			if (!userids.length) continue;
			for (const userid of userids) addMedal(userid, formatid, tier);
			const names = userids.map(userid => Utils.escapeHTML(Users.get(userid)?.name || userid));
			announced.push(`<img src="${medalImage(formatid, tier)}" width="16" height="16" alt="${tier}" /> ` +
				`<strong>${names.join(', ')}</strong>`);
		}
		if (!announced.length) return;
		room.add(
			`|html|<div class="broadcast-blue">Tournament medals for ${Utils.escapeHTML(formatName(formatid))}: ` +
			`${announced.join(' &nbsp; ')}</div>`
		).update();
	},
	onBattleStart(user, room) {
		const battle = room.battle;
		if (!battle) return;
		const slot = battle.playerTable[user.id]?.slot;
		if (!slot) return;
		for (const medal of medalsFor(user.id, battle.format)) {
			const counts = TIERS.map(tier => medal.counts[tier] || 0).join('-');
			// (the format's name, so replays without the format list can say it too)
			const style = medalStyle(medal.format);
			room.add(`|badge|${slot}|tour|${style}|${medal.tier}|${counts}|${formatName(medal.format)}`);
		}
	},
};

function parseMedalTarget(target: string) {
	const [name, format, tierName, countString] = target.split(',').map(part => part.trim());
	const userid = toID(name);
	const formatid = Dex.formats.get(format).exists ? Dex.formats.get(format).id : toID(format);
	const tier = toID(tierName) as Tier;
	if (!userid || !formatid || !TIERS.includes(tier)) return null;
	return { name, userid, formatid, tier, countString };
}

export const commands: Chat.ChatCommands = {
	tourmedals(target, room, user) {
		this.runBroadcast();
		const userid = toID(target) || user.id;
		const name = Utils.escapeHTML(target.trim() || user.name);
		const formats = medals[userid];
		if (!formats) return this.sendReplyBox(`${name} hasn't won any tournament medals yet.`);
		const sorted = Utils.sortBy(Object.keys(formats), formatid => [
			...TIERS.map(tier => -(formats[formatid][tier] || 0)), formatid,
		]);
		const rows = sorted.map(formatid => {
			const counts = TIERS.filter(tier => formats[formatid][tier]).map(tier =>
				`<img src="${medalImage(formatid, tier)}" width="16" height="16" alt="${tier}" /> ` +
				Chat.count(formats[formatid][tier]!, PLACES[tier]));
			return `<li>${Utils.escapeHTML(formatName(formatid))}: ${counts.join(', ')}</li>`;
		});
		this.sendReplyBox(`<strong>${name}'s tournament medals</strong><ul style="margin:2px 0">${rows.join('')}</ul>`);
	},
	tourmedalshelp: [
		`/tourmedals [user] - Shows [user]'s tournament medals (yours if no user is given).`,
		`A finished tournament (with at least ${minPlayers()} players, outside a groupchat) gives a gold medal to ` +
		`its winner, silver to the runner-up and bronze to the semi-finalists, shown under their avatar in battle.`,
	],

	tourmedal: {
		add(target, room, user) {
			this.checkCan('globalban');
			const parsed = parseMedalTarget(target);
			const count = parsed?.countString ? parseInt(parsed.countString) : 1;
			if (!parsed || !(count > 0)) return this.parse('/help tourmedal');
			addMedal(parsed.userid, parsed.formatid, parsed.tier, count);
			this.privateGlobalModAction(
				`${user.name} gave ${parsed.name} ${Chat.count(count, `${parsed.tier} tournament medals`)} for ` +
				`${formatName(parsed.formatid)}.`
			);
			this.globalModlog('TOURMEDAL ADD', parsed.userid, `${parsed.formatid} ${parsed.tier}: ${count}`);
		},
		remove(target, room, user) {
			this.checkCan('globalban');
			const parsed = parseMedalTarget(target);
			if (!parsed) return this.parse('/help tourmedal');
			const had = medals[parsed.userid]?.[parsed.formatid]?.[parsed.tier] || 0;
			if (!had) {
				throw new Chat.ErrorMessage(`${parsed.name} has no ${parsed.tier} tournament medals for ` +
					`${formatName(parsed.formatid)}.`);
			}
			const count = parsed.countString ? Math.min(parseInt(parsed.countString), had) : had;
			if (!(count > 0)) return this.parse('/help tourmedal');
			addMedal(parsed.userid, parsed.formatid, parsed.tier, -count);
			this.privateGlobalModAction(
				`${user.name} took ${Chat.count(count, `${parsed.tier} tournament medals`)} for ` +
				`${formatName(parsed.formatid)} from ${parsed.name}.`
			);
			this.globalModlog('TOURMEDAL REMOVE', parsed.userid, `${parsed.formatid} ${parsed.tier}: ${count}`);
		},
		''() {
			return this.parse('/help tourmedal');
		},
	},
	tourmedalhelp: [
		`/tourmedal add [user], [format], [gold/silver/bronze], [count] - Gives [user] [count] (default 1) of that ` +
		`tournament medal for [format]. Requires: @ ~`,
		`/tourmedal remove [user], [format], [gold/silver/bronze], [count] - Takes away [count] (default all) of ` +
		`them. Requires: @ ~`,
		`/tourmedals [user] - Shows a user's tournament medals.`,
	],
};
