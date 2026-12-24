'use strict';

// Replays saved as web pages (Config.replaysdir: server/static-replays.ts)

const assert = require('assert').strict;
const fs = require('fs');
const os = require('os');
const path = require('path');
const { saveStaticReplay, replayFileHTML, INDEX_PAGE } = require('../../dist/server/static-replays');

describe('Replays saved as pages', () => {
	let dir, nofswriting;
	beforeEach(() => {
		dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ps-replays-'));
		// (the test setup turns file writing off; these need it, in a temporary folder)
		nofswriting = global.Config?.nofswriting;
		if (global.Config) Config.nofswriting = false;
	});
	afterEach(() => {
		if (global.Config) Config.nofswriting = nofswriting;
		fs.rmSync(dir, { recursive: true, force: true });
	});

	const LOG = '|j|☆A </script>\n|player|p1|A </script>|1|\n|player|p2|B|2|\n|-bossbar|p2a: Mewtwo|4|3\n|win|B';
	function replay(extra = {}) {
		return {
			id: 'gen9pokeroguebossbattle-1', log: LOG, players: ['A </script>', 'B'],
			format: '[Gen 9] PokeRogue Boss Battle', rating: null, hidden: 0, password: null, uploadtime: 1795800000,
			...extra,
		};
	}
	const index = () => JSON.parse(fs.readFileSync(path.join(dir, 'index.json'), 'utf8'));

	it('writes a page the replay viewer can play, and lists it', async () => {
		const id = await saveStaticReplay(dir, replay(), 'example.duckdns.org');
		assert.equal(id, 'gen9pokeroguebossbattle-1');
		const html = fs.readFileSync(path.join(dir, `${id}.html`), 'utf8');
		const data = /<script type="text\/plain" class="battle-log-data">([\s\S]*?)<\/script>/.exec(html)[1];
		assert.equal(data.replace(/\\\//g, '/'), LOG, 'the log comes back exactly');
		assert(html.includes('https://example.duckdns.org/js/replay-embed.js'));
		assert(html.includes('A &lt;&#x2f;script&gt; vs. B'));
		assert(fs.existsSync(path.join(dir, 'index.html')));
		assert.deepEqual(index().map(entry => entry.id), [id]);
	});

	it("doesn't list private replays, which get their password in the ID", async () => {
		const id = await saveStaticReplay(dir, replay({ hidden: 1, password: 'abc123' }), 'example.duckdns.org');
		assert.equal(id, 'gen9pokeroguebossbattle-1-abc123pw');
		assert(fs.existsSync(path.join(dir, `${id}.html`)));
		assert.deepEqual(index(), []);
	});

	it('keeps one entry for a replay saved again, newest first', async () => {
		await Promise.all([
			saveStaticReplay(dir, replay(), 'example.duckdns.org'),
			saveStaticReplay(dir, replay({ uploadtime: 1795800001 }), 'example.duckdns.org'),
		]);
		await saveStaticReplay(dir, replay({ id: 'gen9ou-2', format: '[Gen 9] OU' }), 'example.duckdns.org');
		assert.deepEqual(index().map(entry => entry.id), ['gen9ou-2', 'gen9pokeroguebossbattle-1']);
		// made private since: taken off the list
		await saveStaticReplay(dir, replay({ hidden: 1, password: 'abc123' }), 'example.duckdns.org');
		assert.deepEqual(index().map(entry => entry.id), ['gen9ou-2']);
	});

	it('refuses IDs that could leave the folder', async () => {
		await assert.rejects(saveStaticReplay(dir, replay({ id: '../evil' }), 'example.duckdns.org'));
	});

	it('asks search engines not to index replays or the list', () => {
		const noindex = '<meta name="robots" content="noindex" />';
		assert(replayFileHTML(replay(), 'gen9ou-1', 'example.duckdns.org').includes(noindex));
		assert(INDEX_PAGE.includes(noindex));
	});
});
