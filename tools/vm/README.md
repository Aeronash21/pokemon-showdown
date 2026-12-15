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

Each update makes a backup first (see [Backups](#backups)). Kept across
updates: accounts, ranks (`config/usergroups.csv` on the VM),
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
| `/opt/showdown/data/login.sqlite` | accounts |
| `/opt/showdown/replays` | replays, one page each (`https://YOUR-SITE/replays/`) |
| `/opt/showdown/backups` | backups; settings in `/etc/showdown-backup.conf` |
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
(in the nightly backups) as soon as anything changes.

## Replays

When a battle ends, players can click **Upload and share replay**. The replay
is saved on the VM as a page, `https://YOUR-SITE/replays/BATTLE-ID`, and
plays back with this site's client (so PokéRogue formats, sprites and boss
bars show as they do in battles). `https://YOUR-SITE/replays/` lists them,
newest first, with a search box. Replays of private battles get a password in
their address and aren't listed.

They're files in `/opt/showdown/replays`. To take one down, delete its `.html`
file and its entry in `index.json` (the list). They're in the nightly backups.

## Backups

Every night (between 4 and 5am, the VM's time) the VM backs up everything that
isn't on GitHub: accounts (the login database and keys), ranks, ladders, chat
rooms, punishments, custom avatars and CSS, replays, settings, the game
server's databases and its logs. Each backup is one file in `/opt/showdown/backups`, and
the newest 7 are kept. Updates make one first too.

    sudo bash /opt/showdown/server/tools/vm/backup.sh        # back up now
    sudo bash /opt/showdown/server/tools/vm/restore.sh       # list the backups
    sudo bash /opt/showdown/server/tools/vm/restore.sh NAME  # put one back
    systemctl list-timers showdown-backup                    # when the next one runs
    sudo journalctl -u showdown-backup -n 20                 # how the last one went

Putting one back restarts the servers (ending battles), and backs up the
current state first, so it can be undone. It leaves the files that come from
GitHub alone, so it never undoes an update.

Settings are in `/etc/showdown-backup.conf`: `KEEP` (how many stay on the VM),
`LOGS=no` to leave the logs out if they get big, and the bucket below.

### Keeping backups off the VM

A backup on the VM's own disk is gone with the VM. To also copy each one to a
Google Cloud Storage bucket (5 GB of storage is in Google Cloud's free tier, in
us-west1, us-central1 and us-east1):

1. **Make a bucket.** In the Cloud console: Cloud Storage > Buckets > Create.
   Choose *Region* and the VM's region, and the *Standard* storage class. Leave
   public access prevented: backups hold password hashes and the login key.
2. **Let the VM write to it.** A VM can only read Cloud Storage unless told
   otherwise, and that can only change while it's stopped (which ends battles).
   In Compute Engine > VM instances: open the VM, click *Stop*, then *Edit*.
   Under *Access scopes* choose *Set access for each API*, set *Storage* to
   *Read Write*, save, and click *Start*. Or in Cloud Shell:

       gcloud compute instances stop VM_NAME --zone ZONE
       gcloud compute instances set-service-account VM_NAME --zone ZONE --scopes default,storage-rw
       gcloud compute instances start VM_NAME --zone ZONE

   If the VM's external IP address isn't reserved as static, it can change when
   the VM starts again: check it still matches on duckdns.org.
3. **Tell the backups about it.** `sudo nano /etc/showdown-backup.conf`, set
   `BUCKET=gs://your-bucket-name`, save, and test it with
   `sudo bash /opt/showdown/server/tools/vm/backup.sh`.

The newest 14 are kept in the bucket (`BUCKET_KEEP`). Each backup's size is
shown when it's made: at 14 backups, each has to stay under about 350 MB to fit
in the free 5 GB (`LOGS=no` makes them much smaller).

If copying says access is denied (403) rather than insufficient scopes, the
VM's service account also needs a role on the bucket: on the bucket's
*Permissions* tab, *Grant access* to the service account shown on the VM's page
(`…-compute@developer.gserviceaccount.com`), with the role *Storage Object Admin*.

To move to a new VM: run `install.sh` there, then put back a backup straight
from the bucket (reading needs no scope change):

    sudo bash /opt/showdown/server/tools/vm/restore.sh gs://your-bucket-name/showdown-backup-….tar.gz

## Notes

- Sprites, sounds and other images still load from play.pokemonshowdown.com
  (Caddy redirects to it for anything the client doesn't have), so they don't
  use the VM's bandwidth.
- Uploading replays to a replay site isn't set up; downloading replays works.
- After registering, players log in with their password once; after that they
  stay logged in on that browser.
