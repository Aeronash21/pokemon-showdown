'use strict';

const assert = require('assert').strict;

const { makeUser } = require('../users-utils');

describe('Simulator abstraction layer features', () => {
	describe('Battle', () => {
		let p1, p2, room;
		afterEach(() => {
			if (p1) {
				p1.disconnectAll();
				p1.destroy();
			}
			if (p2) {
				p2.disconnectAll();
				p2.destroy();
			}
			if (room) room.destroy();
		});

		it('should not get players out of sync in rated battles on rename', () => {
			// Regression test for 47263c8749
			const packedTeam = 'Weavile||lifeorb||swordsdance,knockoff,iceshard,iciclecrash|Jolly|,252,,,4,252|||||';
			p1 = makeUser("MissingNo.");
			p2 = makeUser();
			room = Rooms.createBattle({
				format: '',
				players: [{ user: p1, team: packedTeam }, { user: p2, team: packedTeam }],
				allowRenames: false,
			});
			assert(room.battle);
			p1.resetName();
			for (const player of room.battle.players) {
				assert.equal(player, room.battle.playerTable[toID(player.name)]);
			}
		});
	});

	describe('2v1 Boss Battle', () => {
		const users = [];
		let room;
		afterEach(() => {
			for (const user of users.splice(0)) {
				user.disconnectAll();
				user.destroy();
			}
			if (room) room.destroy();
		});

		const challenger = 'Garchomp||||earthquake|||||||]Chansey||||seismictoss|||||||]' +
			'Blissey||||seismictoss|||||||]Snorlax||||bodyslam|||||||';
		const boss = 'Mewtwo||||psystrike|||||||]Magikarp||||splash|||||||]Feebas||||splash|||||||';

		it("seats players by role once three have joined: the boss beside the empty seat", () => {
			const [ash, giovanni, misty, brock] = ['Ash', 'Giovanni', 'Misty', 'Brock'].map(name => makeUser(name));
			users.push(ash, giovanni, misty, brock);
			room = Rooms.createBattle({
				format: 'gen9pokeroguebossbattle2v1',
				players: [{ user: ash, team: challenger }, { user: giovanni, team: boss }],
				delayedStart: 'multi',
			});
			const battle = room.battle;
			// like a free-for-all: no seat is decided until the third player joins
			assert(!battle.p3.emptySeat && !battle.p4.emptySeat);
			assert(!battle.started);
			battle.p3.invite = misty.id;
			assert(battle.joinGame(misty, 'p3', { team: challenger }));
			assert(battle.started);
			assert.equal(battle.p2.id, 'giovanni');
			assert(battle.p4.emptySeat, "the boss's ally's seat");
			assert(!battle.joinGame(brock, 'p4', { team: challenger }), "no one can join the empty seat");
		});

		it("lets two challengers start it, and moves one so they're on the same side", () => {
			const [ash, misty, giovanni] = ['Ash', 'Misty', 'Giovanni'].map(name => makeUser(name));
			users.push(ash, misty, giovanni);
			room = Rooms.createBattle({
				format: 'gen9pokeroguebossbattle2v1',
				players: [{ user: ash, team: challenger }, { user: misty, team: challenger }],
				delayedStart: 'multi',
			});
			const battle = room.battle;
			battle.p3.invite = giovanni.id;
			assert(battle.joinGame(giovanni, 'p3', { team: boss }));
			assert(battle.started);
			// the boss in p3: its ally's seat (p1) is the empty one, and Ash moved to p4, beside Misty
			assert.equal(battle.p3.id, 'giovanni');
			assert(battle.p1.emptySeat);
			assert.deepEqual([battle.p2.id, battle.p4.id].sort(), ['ash', 'misty']);
		});

		it("refuses a second boss, or a third challenger", () => {
			const [ash, giovanni, misty, brock] = ['Ash', 'Giovanni', 'Misty', 'Brock'].map(name => makeUser(name));
			users.push(ash, giovanni, misty, brock);
			room = Rooms.createBattle({
				format: 'gen9pokeroguebossbattle2v1',
				players: [{ user: ash, team: challenger }, { user: giovanni, team: boss }],
				delayedStart: 'multi',
			});
			room.battle.p3.invite = brock.id;
			assert(!room.battle.joinGame(brock, 'p3', { team: boss }), 'a second boss');
			room.destroy();
			room = Rooms.createBattle({
				format: 'gen9pokeroguebossbattle2v1',
				players: [{ user: ash, team: challenger }, { user: misty, team: challenger }],
				delayedStart: 'multi',
			});
			room.battle.p3.invite = brock.id;
			assert(!room.battle.joinGame(brock, 'p3', { team: challenger }), 'a third challenger');
		});
	});

	describe('BattleStream', () => {
		it('should work (slow)', async () => {
			Config.simulatorprocesses = 1;
			const PM = require('../../dist/server/room-battle').PM;
			assert.equal(PM.processes.length, 0);
			PM.spawn(1, true);
			assert.equal(PM.processes[0].getLoad(), 0);

			const stream = PM.createStream();
			assert.equal(PM.processes[0].getLoad(), 1);
			stream.write(
				'>version a2393dfd2a2da5594148bf99eea514e72b136c2c\n' +
				'>start {"formatid":"gen8randombattle","seed":[9619,36790,28450,62465],"rated":"Rated battle"}\n' +
				'>player p1 {"name":"p1","avatar":"ethan","team":"","rating":1507,"seed":[59512,58581,51338,7861]}\n' +
				'>player p2 {"name":"p2","avatar":"dawn","team":"","rating":1447,"seed":[33758,53485,62378,29757]}\n'
			);
			assert((await stream.read()).includes('|switch|'));
			assert((await stream.read()).startsWith('sideupdate\np1\n|request|'));
			assert((await stream.read()).startsWith('sideupdate\np2\n|request|'));
			stream.write(
				'>p1 move 1\n' +
				'>p2 move 1\n'
			);
			assert((await stream.read()).includes('|move|'));
			assert((await stream.read()).startsWith('sideupdate\np1\n|request|'));
			assert((await stream.read()).startsWith('sideupdate\np2\n|request|'));
			stream.destroy();
			assert.equal(PM.processes[0].getLoad(), 0);

			const stream2 = PM.createStream();
			assert.equal(PM.processes[0].getLoad(), 1);
			stream2.write(
				'>version a2393dfd2a2da5594148bf99eea514e72b136c2c\n' +
				'>start {"formatid":"gen8randombattle","seed":[9619,36790,28450,62465],"rated":"Rated battle"}\n' +
				'>player p1 {"name":"p1","avatar":"ethan","team":"","rating":1507,"seed":[59512,58581,51338,7861]}\n' +
				'>player p2 {"name":"p2","avatar":"dawn","team":"","rating":1447,"seed":[33758,53485,62378,29757]}\n' +
				'>p1 move 1\n' +
				'>p2 move 1\n'
			);
			assert(await stream2.read());
			stream2.writeEnd();
			await stream2.readAll();
			assert.equal(PM.processes[0].getLoad(), 0);
			PM.unspawn();
		});
	});
});
