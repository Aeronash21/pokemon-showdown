/**
 * Replays saved as web pages (Config.replaysdir)
 *
 * For a server with neither a replays database nor a loginserver that keeps
 * replays, such as the self-hosted VM (tools/vm/install.sh), which serves the
 * folder at https://YOUR-SITE/replays/.
 *
 * Every replay is DIR/ID.html: the client's downloadable replay file, which
 * the client's js/replay-embed.js plays back. Public ones are listed, newest
 * first, in DIR/index.json, which DIR/index.html shows and searches.
 * Private battles' replays get a password in their ID (ID-PASSWORDpw), as on
 * Showdown's replay site, and aren't listed.
 *
 * @license MIT
 */

import { FS, Utils } from '../lib';

export interface StaticReplay {
	/** the battle's ID without "battle-", e.g. gen9pokeroguebossbattle-12 */
	id: string;
	log: string;
	players: string[];
	/** the format's name */
	format: string;
	rating: number | null;
	/** 0: listed; anything else (private, unlisted, saved automatically): not listed */
	hidden: number;
	password: string | null;
	/** in seconds */
	uploadtime: number;
}

export interface StaticReplayEntry {
	id: string;
	format: string;
	players: string[];
	rating?: number;
	uploadtime: number;
}

/** how many replays index.json lists (older ones stay where they are) */
const INDEX_LIMIT = 5000;

/** one save at a time: a battle's replay can be saved twice at once (mid-battle and at the end) */
let saveQueue: Promise<unknown> = Promise.resolve();
/** folders whose index.html this process has written (it's rewritten after each restart, to pick up changes) */
const wroteIndexPage = new Set<string>();

export function replayFileHTML(replay: StaticReplay, fullid: string, client: string) {
	const format = Utils.escapeHTML(replay.format);
	const players = replay.players.map(name => Utils.escapeHTML(name));
	const date = new Date(replay.uploadtime * 1000).toISOString().slice(0, 10);
	// (as in the client's BattleLog.createReplayFile; escaping every / also
	// keeps a "</script>" in a chat message from ending the log early)
	const log = replay.log.replace(/\//g, '\\/');
	return `<!DOCTYPE html>
<meta charset="utf-8" />
<meta name="robots" content="noindex" />
<!-- version 1 -->
<title>${format} replay: ${players.join(' vs. ')}</title>
<style>
html,body {font-family:Verdana, sans-serif;font-size:10pt;margin:0;padding:0;}body{padding:12px 0;}
.replay-links {text-align:center;margin:0 0 80px;} .replay-links a {color:#2288CC;}
</style>
<div class="wrapper replay-wrapper" style="max-width:1180px;margin:0 auto">
<input type="hidden" name="replayid" value="${fullid}" />
<div class="battle"></div><div class="battle-log"></div><div class="replay-controls"></div><div class="replay-controls-2"></div>
<h1 style="font-weight:normal;text-align:center"><strong>${format}</strong><br />${players.join(' vs. ')}</h1>
<script type="text/plain" class="battle-log-data">${log}</script>
</div>
<p class="replay-links">Saved ${date} &middot; <a href="./">All replays</a></p>
<script>
let daily = Math.floor(Date.now()/1000/60/60/24);document.write('<script src="https://${client}/js/replay-embed.js?version'+daily+'"></'+'script>');
</script>
`;
}

/** Saves a replay in `dir`, and returns its ID (with the password, if it has one). */
export function saveStaticReplay(dir: string, replay: StaticReplay, client: string): Promise<string> {
	const save = saveQueue.then(() => save1(dir, replay, client));
	saveQueue = save.catch(() => {});
	return save;
}
async function save1(dir: string, replay: StaticReplay, client: string) {
	const fullid = replay.password ? `${replay.id}-${replay.password}pw` : replay.id;
	if (!/^[a-z0-9-]+$/.test(fullid)) throw new Error(`Unexpected replay ID: ${fullid}`);
	await FS(dir).mkdirp();
	await FS(`${dir}/${fullid}.html`).safeWrite(replayFileHTML(replay, fullid, client));
	if (!wroteIndexPage.has(dir)) {
		await FS(`${dir}/index.html`).safeWrite(INDEX_PAGE);
		wroteIndexPage.add(dir);
	}
	await updateIndex(dir, fullid, replay);
	return fullid;
}

async function updateIndex(dir: string, fullid: string, replay: StaticReplay) {
	let entries: StaticReplayEntry[] = [];
	try {
		entries = JSON.parse(await FS(`${dir}/index.json`).readIfExists() || '[]');
		if (!Array.isArray(entries)) entries = [];
	} catch {}
	// saved again (at the end of the battle, or made private since): replace it
	entries = entries.filter(entry => entry.id !== replay.id && !entry.id.startsWith(`${replay.id}-`));
	if (!replay.hidden && !replay.password) {
		const entry: StaticReplayEntry = {
			id: fullid, format: replay.format, players: replay.players, uploadtime: replay.uploadtime,
		};
		if (replay.rating) entry.rating = replay.rating;
		entries.unshift(entry);
	}
	await FS(`${dir}/index.json`).safeWrite(JSON.stringify(entries.slice(0, INDEX_LIMIT)));
}

/** DIR/index.html: the list of replays, from index.json */
export const INDEX_PAGE = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="robots" content="noindex" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Replays</title>
<style>
body { font-family: Verdana, Helvetica, Arial, sans-serif; font-size: 10pt; margin: 0; background: #f2edf6; color: #2b2231; }
main { max-width: 760px; margin: 0 auto; padding: 24px 16px 60px; }
h1 { font-size: 18pt; font-weight: normal; margin: 0 0 4px; }
.sub { color: #6b5a73; margin: 0 0 16px; }
.sub a { color: #2b6cb0; }
input { box-sizing: border-box; width: 100%; padding: 8px 10px; font: inherit; border: 1px solid #9d8ca8; border-radius: 6px; background: #fff; color: inherit; }
ul { list-style: none; padding: 0; margin: 14px 0 0; }
li a { display: flex; gap: 12px; align-items: baseline; padding: 9px 12px; margin-bottom: 6px; border: 1px solid #d8cde0; border-radius: 6px; background: #fbf8fd; color: inherit; text-decoration: none; }
li a:hover { border-color: #6b5a73; background: #fff; }
.players { flex: 1; font-weight: bold; }
.format { color: #6b5a73; font-size: 9pt; }
.date { color: #817d86; font-size: 9pt; white-space: nowrap; }
.empty { color: #6b5a73; padding: 20px 0; }
@media (prefers-color-scheme: dark) {
	body { background: #2b2432; color: #f8f8f8; }
	.sub, .format { color: #c9bcd3; }
	.sub a { color: #8ec5ff; }
	input { background: #362d3e; border-color: #6b5a73; }
	li a { background: #362d3e; border-color: #4b3f56; }
	li a:hover { background: #463a51; border-color: #c9bcd3; }
}
</style>
</head>
<body>
<main>
<h1>Replays</h1>
<p class="sub">Battles players chose to share, newest first. To share one, click <strong>Upload and share replay</strong> when it ends. <a href="/">Back to the game</a></p>
<input type="search" id="search" placeholder="Search by player or format" autocomplete="off" />
<ul id="list"><li class="empty">Loading...</li></ul>
</main>
<script>
var replays = [];
var list = document.getElementById('list');
var search = document.getElementById('search');
function esc(s) {
	return String(s).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; });
}
function show() {
	var words = search.value.toLowerCase().split(/\\s+/).filter(Boolean);
	var shown = replays.filter(function (r) {
		var text = (r.players.join(' ') + ' ' + r.format).toLowerCase();
		return words.every(function (w) { return text.indexOf(w) >= 0; });
	}).slice(0, 300);
	if (!shown.length) {
		list.innerHTML = '<li class="empty">' + (replays.length ? 'No replays match.' : 'No replays yet.') + '</li>';
		return;
	}
	list.innerHTML = shown.map(function (r) {
		var date = new Date(r.uploadtime * 1000).toLocaleDateString(undefined, {year: 'numeric', month: 'short', day: 'numeric'});
		return '<li><a href="./' + encodeURIComponent(r.id) + '"><span class="players">' + r.players.map(esc).join(' vs. ') +
			'</span><span class="format">' + esc(r.format) + (r.rating ? ' &middot; ' + esc(r.rating) : '') +
			'</span><span class="date">' + esc(date) + '</span></a></li>';
	}).join('');
}
search.addEventListener('input', show);
fetch('index.json', {cache: 'no-cache'}).then(function (res) {
	return res.ok ? res.json() : [];
}).catch(function () { return []; }).then(function (data) {
	replays = Array.isArray(data) ? data : [];
	show();
});
</script>
</body>
</html>
`;
