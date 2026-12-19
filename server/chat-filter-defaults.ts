/**
 * The chat filter's starting word lists: the automod a server has before its
 * staff add or remove anything (config/chat-plugins/chat-filter.json doesn't
 * exist yet). Staff can add the ones a server's lists are missing with
 * /filter adddefaults, and change any of them with /filter.
 *
 * - evasion: slurs that are blocked however they're disguised (look-alike
 *   letters, spacing, stretching); disguising one locks the user, as for any
 *   evasion word
 * - warn: other slurs, hate speech, telling people to hurt themselves, rape:
 *   blocked everywhere
 * - publicwarn: explicit sexual content: blocked in public rooms and PMs
 * - wordfilter: words sent with **** in their place: none by default, since
 *   swearing is allowed (only slurs and the like are blocked)
 * - shorteners: link shorteners and IP loggers (trusted users can post them)
 * - namefilter: only for names, where words run together ("PornStar99")
 * All of them apply to usernames, Pokémon nicknames and statuses too.
 *
 * Each entry is [word (a regex, or a plain word for evasion), reason (for
 * staff), public reason (shown to the user, after "Please do not say 'X'"),
 * replacement (word filters)], base64-encoded so the slurs aren't in plain
 * text here: /filter view shows them on a server.
 *
 * @license MIT
 */

const DEFAULT_FILTERS: { [list: string]: string[][] } = {
	evasion: [
		['bmlnZ2Vy', 'c2x1cg==', 'KHNsdXJzIGFyZW4ndCBhbGxvd2VkIGhlcmUp'],
		['bmlnZ2Vycw==', 'c2x1cg==', 'KHNsdXJzIGFyZW4ndCBhbGxvd2VkIGhlcmUp'],
		['bmlnZ2E=', 'c2x1cg==', 'KHNsdXJzIGFyZW4ndCBhbGxvd2VkIGhlcmUp'],
		['bmlnZ2Fz', 'c2x1cg==', 'KHNsdXJzIGFyZW4ndCBhbGxvd2VkIGhlcmUp'],
		['ZmFnZ290', 'c2x1cg==', 'KHNsdXJzIGFyZW4ndCBhbGxvd2VkIGhlcmUp'],
		['ZmFnZ290cw==', 'c2x1cg==', 'KHNsdXJzIGFyZW4ndCBhbGxvd2VkIGhlcmUp'],
		['dHJhbm55', 'c2x1cg==', 'KHNsdXJzIGFyZW4ndCBhbGxvd2VkIGhlcmUp'],
		['dHJhbm5pZXM=', 'c2x1cg==', 'KHNsdXJzIGFyZW4ndCBhbGxvd2VkIGhlcmUp'],
		['a2lrZQ==', 'c2x1cg==', 'KHNsdXJzIGFyZW4ndCBhbGxvd2VkIGhlcmUp'],
		['a2lrZXM=', 'c2x1cg==', 'KHNsdXJzIGFyZW4ndCBhbGxvd2VkIGhlcmUp'],
	],
	warn: [
		[
			'KD88IXMpbitbaTEhfF0rZ3syLH0oPzpbZTNdK3IrfFthNEBdK2g/KD8hcmQpfHVofFthNF0reik=',
			'c2x1cg==',
			'KHNsdXJzIGFyZW4ndCBhbGxvd2VkIGhlcmUp',
		],
		['XGJzcFtpMV1jcz9cYg==', 'c2x1cg==', 'KHNsdXJzIGFyZW4ndCBhbGxvd2VkIGhlcmUp'],
		['XGJjaFtpMV1ua3M/XGI=', 'c2x1cg==', 'KHNsdXJzIGFyZW4ndCBhbGxvd2VkIGhlcmUp'],
		['XGJnW28wXXsyfWtzP1xi', 'c2x1cg==', 'KHNsdXJzIGFyZW4ndCBhbGxvd2VkIGhlcmUp'],
		['XGJjW28wXXsyfW5zP1xi', 'c2x1cg==', 'KHNsdXJzIGFyZW4ndCBhbGxvd2VkIGhlcmUp'],
		['XGJqYXBzP1xi', 'c2x1cg==', 'KGl0J3MgYSBzbHVyOiBzYXkgIkphcGFuZXNlIik='],
		['XGJwYWtbaTFdcz9cYg==', 'c2x1cg==', 'KHNsdXJzIGFyZW4ndCBhbGxvd2VkIGhlcmUp'],
		['XGJ3ZXRiYWNrcz9cYg==', 'c2x1cg==', 'KHNsdXJzIGFyZW4ndCBhbGxvd2VkIGhlcmUp'],
		['XGJiZWFuZXJzP1xi', 'c2x1cg==', 'KHNsdXJzIGFyZW4ndCBhbGxvd2VkIGhlcmUp'],
		['XGIoPzp0b3dlbHxyYWd8emlwcGVyKWhlYWRzP1xi', 'c2x1cg==', 'KHNsdXJzIGFyZW4ndCBhbGxvd2VkIGhlcmUp'],
		['XGJqaWdnP2Fib29zP1xi', 'c2x1cg==', 'KHNsdXJzIGFyZW4ndCBhbGxvd2VkIGhlcmUp'],
		['XGJwb3JjaFxzKm1vbmtleXM/XGI=', 'c2x1cg==', 'KHNsdXJzIGFyZW4ndCBhbGxvd2VkIGhlcmUp'],
		['XGJqdW5nbGVccypidW5uKD86eXxpZXMpXGI=', 'c2x1cg==', 'KHNsdXJzIGFyZW4ndCBhbGxvd2VkIGhlcmUp'],
		['XGJnb2xsaXdvZ3M/XGI=', 'c2x1cg==', 'KHNsdXJzIGFyZW4ndCBhbGxvd2VkIGhlcmUp'],
		['XGJjYW1lbFxzKmpvY2tleXM/XGI=', 'c2x1cg==', 'KHNsdXJzIGFyZW4ndCBhbGxvd2VkIGhlcmUp'],
		['XGJzbGFudFxzKmV5ZXM/XGI=', 'c2x1cg==', 'KHNsdXJzIGFyZW4ndCBhbGxvd2VkIGhlcmUp'],
		['XGJyZWRza2lucz9cYg==', 'c2x1cg==', 'KHNsdXJzIGFyZW4ndCBhbGxvd2VkIGhlcmUp'],
		['XGJneXBwP29zP1xi', 'c2x1cg==', 'KHNsdXJzIGFyZW4ndCBhbGxvd2VkIGhlcmUp'],
		['XGJrW2kxXWtlcz9cYg==', 'c2x1cg==', 'KHNsdXJzIGFyZW4ndCBhbGxvd2VkIGhlcmUp'],
		[
			'XGJmW2E0QF0rZysoPzpzfGc/W28wXSt0K3M/fGc/W2kxXSt0K3M/fGcreSk/XGI=',
			'c2x1cg==',
			'KHNsdXJzIGFyZW4ndCBhbGxvd2VkIGhlcmUp',
		],
		['XGJkeWtlcz9cYg==', 'c2x1cg==', 'KHNsdXJzIGFyZW4ndCBhbGxvd2VkIGhlcmUp'],
		['XGJzaGUtP21hbGVzP1xi', 'c2x1cg==', 'KHNsdXJzIGFyZW4ndCBhbGxvd2VkIGhlcmUp'],
		['XGJ0cmFubig/Onl8aWVzKVxi', 'c2x1cg==', 'KHNsdXJzIGFyZW4ndCBhbGxvd2VkIGhlcmUp'],
		['XGJ0cm9vbnM/XGI=', 'c2x1cg==', 'KHNsdXJzIGFyZW4ndCBhbGxvd2VkIGhlcmUp'],
		['XGJyZXRbYTRdcmQoPzpzfGVkKT9cYg==', 'c2x1ciAoYWJsZWlzdCk=', 'KHNsdXJzIGFyZW4ndCBhbGxvd2VkIGhlcmUp'],
		['XGJzcGF6ej8oPzplc3x5fGllcyk/XGI=', 'c2x1ciAoYWJsZWlzdCk=', 'KHNsdXJzIGFyZW4ndCBhbGxvd2VkIGhlcmUp'],
		['XGJtb25nb2xvaWRzP1xi', 'c2x1ciAoYWJsZWlzdCk=', 'KHNsdXJzIGFyZW4ndCBhbGxvd2VkIGhlcmUp'],
		['XGJoZWlsXHMraGl0bGVyXGI=', 'aGF0ZSBzcGVlY2g=', 'KGhhdGUgc3BlZWNoIGlzbid0IGFsbG93ZWQgaGVyZSk='],
		['XGJzaWVnXHMraGVpbFxi', 'aGF0ZSBzcGVlY2g=', 'KGhhdGUgc3BlZWNoIGlzbid0IGFsbG93ZWQgaGVyZSk='],
		['XGIxNFxzKi9ccyo4OFxi', 'aGF0ZSBzcGVlY2g=', 'KGhhdGUgc3BlZWNoIGlzbid0IGFsbG93ZWQgaGVyZSk='],
		['XGJ3aGl0ZVxzK3Bvd2VyXGI=', 'aGF0ZSBzcGVlY2g=', 'KGhhdGUgc3BlZWNoIGlzbid0IGFsbG93ZWQgaGVyZSk='],
		[
			'XGJnYXNccysoPzp0aGV8YWxsKVxzKyg/Ompld3N8a2lrZXMpXGI=',
			'aGF0ZSBzcGVlY2g=',
			'KGhhdGUgc3BlZWNoIGlzbid0IGFsbG93ZWQgaGVyZSk=',
		],
		[
			'XGJraWxsXHMrYWxsXHMrKD86dGhlXHMrKT8oPzpqZXdzfGJsYWNrc3xnYXlzfG11c2xpbXN8bWV4aWNhbnN8YXNpYW5zfGFyYWJzfGltbWlncmFudHN8dHJhbnMoPzpccytwZW9wbGUpPylcYg==',
			'aGF0ZSBzcGVlY2g=',
			'KGhhdGUgc3BlZWNoIGlzbid0IGFsbG93ZWQgaGVyZSk=',
		],
		[
			'XGJoaXRsZXJccysoPzp3YXNccytyaWdodHxkaWRccytub3RoaW5nXHMrd3JvbmcpXGI=',
			'aGF0ZSBzcGVlY2g=',
			'KGhhdGUgc3BlZWNoIGlzbid0IGFsbG93ZWQgaGVyZSk=',
		],
		[
			'XGJob2xvY2F1c3RccysoPzpuZXZlclxzK2hhcHBlbmVkfCg/Ondhc3xpcylccysoPzphXHMrKT8oPzpob2F4fGZha2V8bGllfG15dGgpKVxi',
			'aGF0ZSBzcGVlY2g=',
			'KGhhdGUgc3BlZWNoIGlzbid0IGFsbG93ZWQgaGVyZSk=',
		],
		[
			'XGJreXNcYg==',
			'dGVsbGluZyBzb21lb25lIHRvIGtpbGwgdGhlbXNlbHZlcw==',
			'KHRlbGxpbmcgcGVvcGxlIHRvIGh1cnQgdGhlbXNlbHZlcyBpc24ndCBhbGxvd2VkKQ==',
		],
		[
			'XGJraWxsXHMqKD86eW91cnx1cnx5b3V8dXx5bylccyooPzpzZWxmfHNlbHZlcylcYg==',
			'dGVsbGluZyBzb21lb25lIHRvIGtpbGwgdGhlbXNlbHZlcw==',
			'KHRlbGxpbmcgcGVvcGxlIHRvIGh1cnQgdGhlbXNlbHZlcyBpc24ndCBhbGxvd2VkKQ==',
		],
		[
			'XGIoPzpoYW5nfG5lY2t8ZW5kfHVuYWxpdmUpXHMqKD86eW91cnx1cnx5bylccyooPzpzZWxmfHNlbHZlcylcYg==',
			'dGVsbGluZyBzb21lb25lIHRvIGtpbGwgdGhlbXNlbHZlcw==',
			'KHRlbGxpbmcgcGVvcGxlIHRvIGh1cnQgdGhlbXNlbHZlcyBpc24ndCBhbGxvd2VkKQ==',
		],
		[
			'XGJkcmlua1xzKyg/OnNvbWVccyspP2JsZWFjaFxi',
			'dGVsbGluZyBzb21lb25lIHRvIGtpbGwgdGhlbXNlbHZlcw==',
			'KHRlbGxpbmcgcGVvcGxlIHRvIGh1cnQgdGhlbXNlbHZlcyBpc24ndCBhbGxvd2VkKQ==',
		],
		['XGJyYXAoPzplfGVzfGVkfGlzdHxpc3RzfGluZ3xleSlcYg==', 'cmFwZQ==', 'KHJhcGUgam9rZXMgYXJlbid0IGFsbG93ZWQp'],
	],
	publicwarn: [
		['XGJwb3JuKD86b3xvZ3JhcGh5fGh1YnxzKT9cYg==', 'ZXhwbGljaXQ=', 'KG5vIGV4cGxpY2l0IGNvbnRlbnQgaW4gcHVibGljIHJvb21zKQ=='],
		['XGJoZW50YWlcYg==', 'ZXhwbGljaXQ=', 'KG5vIGV4cGxpY2l0IGNvbnRlbnQgaW4gcHVibGljIHJvb21zKQ=='],
		['XGJyKD86dWxlKT9ccyozNFxi', 'ZXhwbGljaXQ=', 'KG5vIGV4cGxpY2l0IGNvbnRlbnQgaW4gcHVibGljIHJvb21zKQ=='],
		['XGJudWRlcz9cYg==', 'ZXhwbGljaXQ=', 'KG5vIGV4cGxpY2l0IGNvbnRlbnQgaW4gcHVibGljIHJvb21zKQ=='],
		[
			'XGJjdW0oPzpzfG1pbmd8bWVkfHNob3R8c2hvdHN8c2x1dHxzbHV0cyk/XGI=',
			'ZXhwbGljaXQ=',
			'KG5vIGV4cGxpY2l0IGNvbnRlbnQgaW4gcHVibGljIHJvb21zKQ==',
		],
		['XGJjW28wXWNrcz9cYg==', 'ZXhwbGljaXQ=', 'KG5vIGV4cGxpY2l0IGNvbnRlbnQgaW4gcHVibGljIHJvb21zKQ=='],
		[
			'XGIoPzpibG93fGhhbmR8Zm9vdHxyaW0pXHMqam9icz9cYg==',
			'ZXhwbGljaXQ=',
			'KG5vIGV4cGxpY2l0IGNvbnRlbnQgaW4gcHVibGljIHJvb21zKQ==',
		],
		['XGJkaWxkb3M/XGI=', 'ZXhwbGljaXQ=', 'KG5vIGV4cGxpY2l0IGNvbnRlbnQgaW4gcHVibGljIHJvb21zKQ=='],
		['XGJtYXN0dXJiYXRcdyo=', 'ZXhwbGljaXQ=', 'KG5vIGV4cGxpY2l0IGNvbnRlbnQgaW4gcHVibGljIHJvb21zKQ=='],
		['XGJvcmdhc21cdyo=', 'ZXhwbGljaXQ=', 'KG5vIGV4cGxpY2l0IGNvbnRlbnQgaW4gcHVibGljIHJvb21zKQ=='],
		['XGJob3JueVxi', 'ZXhwbGljaXQ=', 'KG5vIGV4cGxpY2l0IGNvbnRlbnQgaW4gcHVibGljIHJvb21zKQ=='],
		[
			'XGIoPzpib29icz98Ym9vYmllc3x0aXR0aWVzfHRpdHR5fHRpdHMpXGI=',
			'ZXhwbGljaXQ=',
			'KG5vIGV4cGxpY2l0IGNvbnRlbnQgaW4gcHVibGljIHJvb21zKQ==',
		],
		['XGJwZW5pcyg/OmVzKT9cYg==', 'ZXhwbGljaXQ=', 'KG5vIGV4cGxpY2l0IGNvbnRlbnQgaW4gcHVibGljIHJvb21zKQ=='],
		['XGJ2YWdpbmFzP1xi', 'ZXhwbGljaXQ=', 'KG5vIGV4cGxpY2l0IGNvbnRlbnQgaW4gcHVibGljIHJvb21zKQ=='],
		['XGJtb2xlc3Rcdyo=', 'ZXhwbGljaXQ=', 'KG5vIGV4cGxpY2l0IGNvbnRlbnQgaW4gcHVibGljIHJvb21zKQ=='],
		[
			'XGJwKD86YXxhZSk/ZWRvKD86c3xwaGlsZXxwaGlsZXN8cGhpbGlhKT9cYg==',
			'ZXhwbGljaXQ=',
			'KG5vIGV4cGxpY2l0IGNvbnRlbnQgaW4gcHVibGljIHJvb21zKQ==',
		],
		['XGIoPzpsb2xpfHNob3RhKSg/OnN8Y29uKT9cYg==', 'ZXhwbGljaXQ=', 'KG5vIGV4cGxpY2l0IGNvbnRlbnQgaW4gcHVibGljIHJvb21zKQ=='],
	],
	// (swearing is allowed: no words by default; staff can add some with /filter add wordfilter)
	wordfilter: [],
	namefilter: [
		['cG9ybg==', 'ZXhwbGljaXQgbmFtZQ==', ''],
		['aGVudGFp', 'ZXhwbGljaXQgbmFtZQ==', ''],
		['ZGlsZG8=', 'ZXhwbGljaXQgbmFtZQ==', ''],
		['cmFwaXN0', 'cmFwZQ==', ''],
		['Zit1K2Mraw==', 'c3dlYXJpbmc=', ''],
		['YitbaTFdK3QrYyto', 'c3dlYXJpbmc=', ''],
		['d2hvcmU=', 'c3dlYXJpbmc=', ''],
	],
	shorteners: [
		['Yml0Lmx5', 'bGluayBzaG9ydGVuZXI=', 'KGxpbmtzIGhhdmUgdG8gc2hvdyB3aGVyZSB0aGV5IGdvKQ=='],
		['dGlueXVybC5jb20=', 'bGluayBzaG9ydGVuZXI=', 'KGxpbmtzIGhhdmUgdG8gc2hvdyB3aGVyZSB0aGV5IGdvKQ=='],
		['Z29vLmds', 'bGluayBzaG9ydGVuZXI=', 'KGxpbmtzIGhhdmUgdG8gc2hvdyB3aGVyZSB0aGV5IGdvKQ=='],
		['b3cubHk=', 'bGluayBzaG9ydGVuZXI=', 'KGxpbmtzIGhhdmUgdG8gc2hvdyB3aGVyZSB0aGV5IGdvKQ=='],
		['aXMuZ2Q=', 'bGluayBzaG9ydGVuZXI=', 'KGxpbmtzIGhhdmUgdG8gc2hvdyB3aGVyZSB0aGV5IGdvKQ=='],
		['Y3V0dC5seQ==', 'bGluayBzaG9ydGVuZXI=', 'KGxpbmtzIGhhdmUgdG8gc2hvdyB3aGVyZSB0aGV5IGdvKQ=='],
		['cmIuZ3k=', 'bGluayBzaG9ydGVuZXI=', 'KGxpbmtzIGhhdmUgdG8gc2hvdyB3aGVyZSB0aGV5IGdvKQ=='],
		['c2hvcnR1cmwuYXQ=', 'bGluayBzaG9ydGVuZXI=', 'KGxpbmtzIGhhdmUgdG8gc2hvdyB3aGVyZSB0aGV5IGdvKQ=='],
		['dC5seQ==', 'bGluayBzaG9ydGVuZXI=', 'KGxpbmtzIGhhdmUgdG8gc2hvdyB3aGVyZSB0aGV5IGdvKQ=='],
		['dGlueS5jYw==', 'bGluayBzaG9ydGVuZXI=', 'KGxpbmtzIGhhdmUgdG8gc2hvdyB3aGVyZSB0aGV5IGdvKQ=='],
		['di5nZA==', 'bGluayBzaG9ydGVuZXI=', 'KGxpbmtzIGhhdmUgdG8gc2hvdyB3aGVyZSB0aGV5IGdvKQ=='],
		['YnVmZi5seQ==', 'bGluayBzaG9ydGVuZXI=', 'KGxpbmtzIGhhdmUgdG8gc2hvdyB3aGVyZSB0aGV5IGdvKQ=='],
		['cmVicmFuZC5seQ==', 'bGluayBzaG9ydGVuZXI=', 'KGxpbmtzIGhhdmUgdG8gc2hvdyB3aGVyZSB0aGV5IGdvKQ=='],
		['Z3JhYmlmeS5saW5r', 'SVAgbG9nZ2Vy', 'KGxpbmtzIGhhdmUgdG8gc2hvdyB3aGVyZSB0aGV5IGdvKQ=='],
		['aXBsb2dnZXIub3Jn', 'SVAgbG9nZ2Vy', 'KGxpbmtzIGhhdmUgdG8gc2hvdyB3aGVyZSB0aGV5IGdvKQ=='],
		['aXBsb2dnZXIuY29t', 'SVAgbG9nZ2Vy', 'KGxpbmtzIGhhdmUgdG8gc2hvdyB3aGVyZSB0aGV5IGdvKQ=='],
		['Mm5vLmNv', 'SVAgbG9nZ2Vy', 'KGxpbmtzIGhhdmUgdG8gc2hvdyB3aGVyZSB0aGV5IGdvKQ=='],
		['eWlwLnN1', 'SVAgbG9nZ2Vy', 'KGxpbmtzIGhhdmUgdG8gc2hvdyB3aGVyZSB0aGV5IGdvKQ=='],
	],
};

/**
 * The swearing the wordfilter list had by default before swearing was allowed:
 * taken out once from a server's saved lists (chat-monitor.ts), same encoding.
 */
const REMOVED_DEFAULT_SWEARING: string[][] = [
		[
			'XGIoPzptb3RoZXJ8bXV0aGF8bW90aGEpP2YrKD86dStjK2srfHUrayt8YytrK3x1K3ErKSg/OnN8ZWR8ZXJ8ZXJzfGluZ3xpbnxpbmdzfGZhY2V8ZmFjZXN8aGVhZHxoZWFkc3x3aXR8d2l0c3x0YXJkfGJveSk/XGI=',
			'c3dlYXJpbmc=',
			'',
			'KioqKg==',
		],
		[
			'XGIoPzpidWxsfGRpcHxob3JzZXxjaGlja2VuKT9zaCtbaTEhXSt0Kyg/OnN8dHl8dGllcnx0aWVzdHx0aW5nfHRlZHxoZWFkfGhlYWRzfGhvbGV8aG9sZXN8c2hvd3xzdGFpbnxmYWNlfGZhY2VkKT9cYg==',
			'c3dlYXJpbmc=',
			'',
			'KioqKg==',
		],
		['XGJiK1tpMSFdK3QrYytoKyg/OmVzfHl8aW5nfGVkKT9cYg==', 'c3dlYXJpbmc=', '', 'KioqKg=='],
		['XGIoPzpkdW1ifGphY2t8c21hcnR8ZmF0fGxhcmQpP2Fzcyg/OmhvbGVzP3xoYXRzP3x3aXBlcz8pP1xi', 'c3dlYXJpbmc=', '', 'KioqKg=='],
		['XGJhcnNlKD86aG9sZXM/KT9cYg==', 'c3dlYXJpbmc=', '', 'KioqKg=='],
		['XGJjK3Urbit0K3M/XGI=', 'c3dlYXJpbmc=', '', 'KioqKg=='],
		['XGJ0d2F0cz9cYg==', 'c3dlYXJpbmc=', '', 'KioqKg=='],
		['XGJ3YW5rKD86ZXJ8ZXJzfGluZ3xzfGVkKT9cYg==', 'c3dlYXJpbmc=', '', 'KioqKg=='],
		['XGJwcmlja3M/XGI=', 'c3dlYXJpbmc=', '', 'KioqKg=='],
		['XGJkaWNrKD86c3xoZWFkfGhlYWRzfGZhY2V8ZmFjZXN8d2FkfHdhZHMpP1xi', 'c3dlYXJpbmc=', '', 'KioqKg=='],
		['XGJwdXNzKD86eXxpZXMpXGI=', 'c3dlYXJpbmc=', '', 'KioqKg=='],
		['XGJiYXN0YXJkcz9cYg==', 'c3dlYXJpbmc=', '', 'KioqKg=='],
		['XGJib2xsb2Nrc1xi', 'c3dlYXJpbmc=', '', 'KioqKg=='],
		['XGJjb2NrXHMqc3Vjayg/OmVyfGVyc3xpbmcpXGI=', 'c3dlYXJpbmc=', '', 'KioqKg=='],
		['XGJzbHV0KD86c3x0eSk/XGI=', 'c3dlYXJpbmc=', '', 'KioqKg=='],
		['XGJ3aG9yZXM/XGI=', 'c3dlYXJpbmc=', '', 'KioqKg=='],
];
/** The old default swearing words (decoded regexes) to take out of saved wordfilter lists, once */
export function removedDefaultSwearing() {
	return REMOVED_DEFAULT_SWEARING.map(([word]) => Buffer.from(word, 'base64').toString('utf8'));
}

export interface DefaultFilterWord {
	word: string;
	reason: string;
	publicReason?: string;
	replacement?: string;
}

/** The default lists, decoded: { list: [{ word, reason, publicReason?, replacement? }] } */
export function defaultFilterWords() {
	const decode = (text: string) => Buffer.from(text, 'base64').toString('utf8');
	const lists: { [list: string]: DefaultFilterWord[] } = {};
	for (const list in DEFAULT_FILTERS) {
		lists[list] = DEFAULT_FILTERS[list].map(([word, reason, publicReason, replacement]) => {
			const entry: DefaultFilterWord = { word: decode(word), reason: decode(reason) };
			if (publicReason) entry.publicReason = decode(publicReason);
			if (replacement) entry.replacement = decode(replacement);
			return entry;
		});
	}
	return lists;
}
