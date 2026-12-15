# Self-hosting on a VM

Runs this server on one Debian/Ubuntu VM (tested for Google Cloud's e2-micro
with Debian 13), with everything behind one web address:

- **the game server** (this repo), on port 8000
- **the client** ([Aeronash21/pokemon-showdown-client](https://github.com/Aeronash21/pokemon-showdown-client))
- **accounts**: Showdown's own login server
  ([smogon/pokemon-showdown-loginserver](https://github.com/smogon/pokemon-showdown-loginserver))
  with a SQLite database, on port 8080. Players register and log in on your
  site; these accounts are separate from main Showdown's.
- **HTTPS**: [Caddy](https://caddyserver.com) gets a free certificate and sends
  each request to the right place

Ports 8000 and 8080 only listen on the VM itself; everything goes through Caddy
on 80/443.

## Install

The web address (e.g. a free `your-name.duckdns.org`) must already point at the
VM, and ports 80 and 443 must be open. On the VM:

    curl -fsSLO https://raw.githubusercontent.com/Aeronash21/pokemon-showdown/master/tools/vm/install.sh
    sudo bash install.sh your-name.duckdns.org

It asks for a password for the owner's name first (the `~` in
`config/usergroups.csv`), then runs by itself for 20-30 minutes. Ranks go by
name, so whoever registers a ranked name first gets its rank: the owner's name
is registered before the site goes up.

## Update

Updates to the newest server and client on GitHub and restarts:

    sudo showdown-update

- **It runs by itself.** It's its own service, so closing the SSH window (or
  Ctrl+C) doesn't stop it; the window just shows how it's going. Run the
  command again to see it again, or look at its log:
  `sudo journalctl -u showdown-update --since today`.
- **GitHub builds it.** GitHub builds the server and client after every push
  to master (see [Builds on GitHub](#builds-on-github)) and the VM downloads
  that, so an update takes a few minutes instead of ~20, and the site stays up
  until the restart. If GitHub is still building, it waits for it; if GitHub
  has no build (Actions not turned on, or the build failed), the VM builds them
  itself as before, with the game server stopped while it does.
- **Battles finish first.** Before restarting it locks the server down:
  players are told it's restarting soon, no new battles can start, and battle
  timers are turned on. It waits up to 15 minutes for the battles in progress
  to end.

Options: `--now` restarts without waiting for battles, `--wait 30` waits up to
30 minutes instead, `--build-here` builds on the VM instead of using GitHub's
build.

Kept across updates: accounts, ranks (`config/usergroups.csv` on the VM),
ladders and logs. Other files the server changed in `config/` take GitHub's
version; the VM's own changes stay in `git stash list` in `/opt/showdown/server`.

On a VM installed before `showdown-update` existed, the first time:

    curl -fsSLo /tmp/update.sh https://raw.githubusercontent.com/Aeronash21/pokemon-showdown/master/tools/vm/update.sh
    sudo bash /tmp/update.sh

### Builds on GitHub

`.github/workflows/vm-build.yml` (the same file is in both repos) builds the
server and client whenever either repo's master changes, and attaches the
result to that repo's **VM build** release, keeping the newest 5. GitHub
Actions is off in a fork until you turn it on, once per repo: open the repo's
**Actions** tab on GitHub and click **I understand my workflows, go ahead and
enable them**, for both
[pokemon-showdown](https://github.com/Aeronash21/pokemon-showdown/actions) and
[pokemon-showdown-client](https://github.com/Aeronash21/pokemon-showdown-client/actions).
To build without pushing (say, the first time): Actions tab, **Build for the
VM**, **Run workflow**. It's free for public repos.

## Where things are

| | |
|---|---|
| `/opt/showdown/server` | game server; settings in `config/config.js` |
| `/opt/showdown/client` | client; players get `play.pokemonshowdown.com/index.html` |
| `/opt/showdown/loginserver` | login server; settings in `config/config.cjs` |
| `/opt/showdown/data/login.sqlite` | accounts (back this up) |
| `/opt/showdown/keys` | the key pair the login server signs logins with |
| `/etc/caddy/Caddyfile` | web address and routing |

Services: `showdown`, `showdown-login`, `caddy`.

    sudo systemctl restart showdown          # restart the game server
    sudo journalctl -u showdown -n 100       # its recent log
    sudo journalctl -u showdown-login -n 100 # the login server's log

## Automod (chat filter)

The server filters chat, usernames, Pokémon nicknames and statuses from the
start:

- **Slurs:** blocked. Disguising one (n 1 g... with spaces, numbers or look-alike
  letters) locks the user automatically, so staff can review it.
- **Hate speech, telling people to kill themselves, rape jokes:** blocked.
- **Explicit sexual content:** blocked in public rooms and PMs, allowed in
  private rooms.
- **Swearing:** the message goes through with the word replaced by `****`.
- **Link shorteners and IP loggers:** blocked (except for trusted users), as
  they hide where a link goes.

Users see why their message wasn't sent. Global staff (% and up) aren't
blocked: their messages go through, marked with what would have been filtered
(swearing is censored for everyone). Administrators manage the lists in chat:

| Command | Does |
|---|---|
| `/filter view` | shows every list and how often each word was caught |
| `/filter add warn, word, reason` | blocks a word (a regex; other lists: `/help filter`) |
| `/filter remove warn, word` | stops filtering it |
| `/filter test some message` | shows what the filter would do to a message |
| `/filter adddefaults` | adds any default words the lists are missing |
| `/allowname name` | lets someone use a name the filter refuses |

The lists are saved in `/opt/showdown/server/config/chat-plugins/chat-filter.json`
as soon as anything changes.

## Notes

- Sprites, sounds and other images still load from play.pokemonshowdown.com
  (Caddy redirects to it for anything the client doesn't have), so they don't
  use the VM's bandwidth.
- Uploading replays to a replay site isn't set up; downloading replays works.
- After registering, players log in with their password once; after that they
  stay logged in on that browser.
