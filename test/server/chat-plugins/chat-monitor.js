/**
 * Tests for the chat monitor (word filters).
 *
 * @author Annika
 */
'use strict';

const assert = require('assert').strict;
const { makeUser } = require('../../users-utils');

describe('Chat monitor', () => {
	let Filters = null;
	before(() => {
		Filters = require('../../../dist/server/chat-plugins/chat-monitor').Filters;
	});

	describe('regex generator', () => {
		it('should generate case-insensitive regexes', () => {
			const regex = Filters.generateRegex('slur');
			assert(regex.flags.includes('i'));
		});

		it('should use word boundaries for URL shortener regexes', () => {
			const regex = Filters.generateRegex('bit.ly/', false, true);
			assert(String(regex).startsWith('/\\b'));
		});

		it('should correctly strip word boundaries', () => {
			const regex = /\btest\b/iu;
			assert.deepEqual(Filters.stripWordBoundaries(regex), /test/iu);
		});

		describe('evasion regexes', function () {
			before(() => {
				this.evasionRegex = Filters.generateRegex('slur', true);
			});

			it('should account for stretching', () => {
				assert(this.evasionRegex.test('slur'));
				assert(this.evasionRegex.test('slurrrr'));
				assert(this.evasionRegex.test('sssllluurrrr'));
			});

			it('should account for non-English characters', () => {
				assert(this.evasionRegex.test('sⱠür'));
				assert(this.evasionRegex.test('s𝓵𝓾r'));
			});

			it('should account for periods', () => {
				assert(this.evasionRegex.test('s.l.u.r'));
			});
		});
	});

	describe('in-room tests', function () {
		before(() => {
			this.room = Rooms.get('lobby');
			this.user = makeUser("Unit Tester");
			this.connection = this.user.connections[0];
			this.user.joinRoom(this.room.roomid, this.connection);

			Chat.loadPlugins();
			this.parse = async function (message) {
				const context = new Chat.CommandContext({
					message,
					room: this.room,
					user: this.user,
					connection: this.connection,
				});
				return context.parse();
			};
		});

		beforeEach(() => Punishments.unlock(this.user.id));

		it('should lock users who use autolock phrases', async () => {
			assert(!this.user.locked);
			Filters.add({
				word: 'autolock',
				list: 'autolock',
			});

			await this.parse("haha autolock me pls");

			assert(this.user.locked);
			assert.notEqual(this.room.log.log.pop(), "haha autolock me pls");
		});

		it('should lock users who evade evasion phrases', async () => {
			assert(!this.user.locked);
			Filters.add({
				word: 'slur',
				list: 'evasion',
			});

			await this.parse("sl ur");
			assert(this.user.locked);
			assert.notEqual(this.room.log.log.pop(), "sl ur");
		});

		it('should replace words filtered to other words', async () => {
			assert(!this.user.locked);
			Filters.add({
				word: 'replace me',
				list: 'wordfilter',
				replacement: 'i got replaced',
			});

			await this.parse("Hello! replace me pls! thanks, and remember to replace me.");
			assert.equal(
				this.room.log.log.pop().replace(/^\|c:\|[0-9]+\| Unit Tester\|/, ''),
				"Hello! i got replaced pls! thanks, and remember to i got replaced."
			);
		});

		it('should prevent filtered words from being said', async () => {
			assert(!this.user.locked);
			Filters.add({
				word: 'mild slur',
				list: 'warn',
			});

			await this.parse("mild slur");
			assert.notEqual(this.room.log.log.pop(), "mild slur");
		});

		it('should prevent banwords and evasion banwords from being used in usernames', () => {
			Filters.add({
				word: 'nameslur',
				list: 'warn',
			});

			Filters.add({
				word: 'strongnameslur',
				list: 'evasion',
			});

			assert.equal(Chat.namefilter('anameslurtest', this.user), '');
			assert.equal(Chat.namefilter('strongnameslur', this.user), '');
			assert.equal(Chat.namefilter('stroñgñameslur', this.user), '');
		});
	});

	describe('default lists (the automod: server/chat-filter-defaults.ts)', () => {
		// (offensive samples are base64-encoded, as in the default lists)
		const decode = text => Buffer.from(text, 'base64').toString('utf8');
		const BLOCKED = ['eW91IGFyZSBhIG5pZ2dlcg==', 'b2sgZmFnZ290', 'c3RvcCBiZWluZyBhIHJldGFyZA==', 'd2hhdCBhIHNwaWM=', 'aGVpbCBoaXRsZXI=', 'anVzdCBraWxsIHlvdXJzZWxm', 'a3lz', 'SSBnb3QgcmFwZWQgYnkgdGhhdCBHYXJjaG9tcA=='].map(decode);
		const DISGUISED = ['biBpIGcgZyBlIHI=', 'btGWZ2dlcg=='].map(decode);
		const BAD_NAMES = ['eFhuaWdnZXJYeA==', 'RmFnZ290U2xheWVy', 'UG9yblN0YXI5OQ==', 'bjFnZzQ='].map(decode);
		let monitor = null;
		let n = 0;
		const saved = {};
		before(() => {
			monitor = require('../../../dist/server/chat-plugins/chat-monitor');
			// just the default lists (without the words the tests above added)
			for (const list in Chat.filterWords) {
				saved[list] = Chat.filterWords[list];
				Chat.filterWords[list] = [];
			}
			Filters.addDefaults();
		});
		after(() => {
			for (const list in saved) Chat.filterWords[list] = saved[list];
		});
		function say(message, room = Rooms.get('lobby')) {
			const user = makeUser(`Automod Tester ${++n}`);
			const replies = [];
			const result = monitor.chatfilter.call({ errorReply: reply => replies.push(reply), pmTarget: null }, message, user, room);
			return { result, user, reply: replies[0] };
		}

		it('blocks slurs, hate speech, telling people to hurt themselves and rape jokes', () => {
			for (const message of BLOCKED) {
				const { result, user, reply } = say(message);
				assert.equal(result, false, message);
				assert(reply && reply.startsWith('Please do not say'), message);
				assert(!user.locked, message);
			}
		});

		it('locks users who disguise a slur', () => {
			for (const message of DISGUISED) {
				const { result, user } = say(message);
				assert.equal(result, false);
				assert(user.locked);
				Punishments.unlock(user.id);
			}
		});

		it('censors swearing', () => {
			assert.equal(say('this shit is so fucking broken').result, 'this **** is so **** broken');
			assert.equal(say('BITCH').result, '****');
		});

		it('blocks explicit content in public rooms only, and link shorteners', () => {
			assert.equal(say('send nudes').result, false);
			const secret = Rooms.createChatRoom('automodsecretbase', 'Automod Secret Base', { isPrivate: true });
			assert.equal(say('send nudes', secret).result, 'send nudes');
			secret.destroy();
			assert.equal(say('free shiny: bit.ly/abc123').result, false);
		});

		it('refuses offensive usernames and Pokémon nicknames', () => {
			const user = makeUser('Automod Name Tester');
			for (const name of BAD_NAMES) {
				assert.equal(monitor.namefilter(name, user), '', name);
				assert.equal(monitor.nicknamefilter(name, user), '', name);
			}
			Punishments.unlock(user.id);
		});

		it("doesn't touch Pokémon, move, item or ability names, or words with filtered words inside them", () => {
			const texts = new Set([
				'Scunthorpe', 'Assault Vest', 'Passimian', 'Assurance', 'Cockatiel', 'Dickens', 'spicy', 'Japanese',
				'raccoon', 'Nigeria', 'snigger', 'therapist', 'grape', 'Rapidash', 'Rapid Spin', 'rapping', 'Sharpedo',
				'pedometer', 'cumulative', 'Cofagrigus', 'Pakistani', 'shiitake', 'Yamashita', 'Aishiteru', 'my rating is 1488',
			]);
			for (const table of ['species', 'moves', 'items', 'abilities']) {
				for (const entry of Dex[table].all()) texts.add(entry.name);
			}
			const user = makeUser('Automod Innocent Tester');
			for (const text of texts) {
				assert.equal(say(text).result, text, text);
				if (text.length <= 18) {
					assert.equal(monitor.namefilter(text, user), text, text);
					assert.equal(monitor.nicknamefilter(text, user), text, text);
				}
			}
			assert(!user.locked);
		});

		it('adds the default words a server is missing with /filter adddefaults', () => {
			const removed = Chat.filterWords.wordfilter.pop();
			assert.deepEqual(Filters.addDefaults(), { wordfilter: 1 });
			assert(Chat.filterWords.wordfilter.some(entry => entry.word === removed.word));
			assert.deepEqual(Filters.addDefaults(), {});
		});
	});
});
