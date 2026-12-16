# Cast-a-Trophy

*Cast pattu, Trophy kottu.*

(Called Co-Star Table until December 2026. The live site is at `https://cast-a-trophy.onrender.com`; the old `co-star-table.onrender.com` address redirects there, and the GitHub name still says `co-star-table`.)

A website for playing a Telugu cinema card game with friends. Type a film, the site fact-checks it, a song from the movie plays by itself, and everyone can talk on video inside the page.

- **Instant fact-check.** 142 cards: Telugu cinema actors who are active in films from 2000 on and 26 famous directors and music directors who worked with the most actors, and about 2,000 Telugu films from 2000 on (no Tamil cards and no Tamil films, see below) (cast and crew data from Wikidata, Wikipedia and IMDb's free dataset, merged, so a guess is checked against all three). Suggestions appear as you type, and a spelling slip still finds the film ("Magadhira" shows Magadheera), but Enter only picks a film when it is the one clear match.
- **Hints.** Three, each worth less: "Show my playable cards" (a correct play then scores 5 instead of 10), "Give me a clue" (names another star or main character from the film, scores 2) and "Tell me the film" (shows the film's name, and the play then costs 3 points). "Skip: draw 1" scores nothing and draws a card. Nothing is drawn for hints any more.
- **Wikipedia check before a verdict.** Our film list can be incomplete. When it says a pair is not in a film, or the film is not in the list at all (typed with "Check the web for …"), the server first asks the English Wikipedia whether both are in the article's cast, director or music line (`lib/webcheck.js`). The whole table sees "Checking Wikipedia…", then the result with a link to the article. Both found: the play counts. Not found, or Wikipedia cannot answer in about 12 seconds: the film list's verdict stands (a wrong play draws 1; an unlisted film goes to a table vote). `lib/wiki-names.txt` (written by the Wikipedia import) tells it which Wikipedia names belong to which card. Set `WIKI_API` to point it at another API address (the tests do). Wikipedia text is CC BY-SA 4.0; only the yes/no fact and a link are shown.
- **Video window size.** The table creator picks Small, Medium or Large in the call window; everyone at the table sees it at that size.
- **Challenges.** Other players accept or challenge an answer, and the table votes.
- **Songs.** After a correct play, a 10-second clip from that film's soundtrack starts on everyone's screen. No button press needed during a game.
- **Video call in the room.** In the page, no other tab. Camera and microphone, mute and camera-off buttons, works on phones.
- **Same-phone mode** for playing in one room with one phone.

It needs **Node.js 18 or newer** and nothing else. There is nothing to install and no database.

---

## 1. Try it on your own computer (5 minutes)

1. Install Node.js from nodejs.org (the "LTS" version).
2. Open a terminal in this folder and run:

   ```
   node server.js
   ```
3. Open http://localhost:3000 in your browser.

Camera and microphone work on `localhost`. To let friends on other devices join you need an **https** address, which is what the next two sections are for.

## 2. Put it online (recommended: Render)

Render can run this for free. The exact buttons on their site change from time to time, so treat these steps as a guide.

1. Make a free account at github.com and create a new repository. Upload everything in this folder to it.
2. Make a free account at render.com. Choose **New → Web Service** and connect that repository.
3. Settings: **Runtime** Node, **Build command** `echo ok`, **Start command** `node server.js`, **Instance type** Free. (This folder also has a `render.yaml` that fills these in.)
4. When it finishes, Render gives you an address like `https://co-star-table-xxxx.onrender.com`. That address already has https, so the camera works.
5. Open it, tap **Play → Create a table**, and use **Share invite** to send the link to friends.

Things to know about the free plan:

- It goes to sleep when nobody has used it for a while. The first visit after that takes about a minute to wake up.
- Tables live in memory. If the server restarts or goes to sleep, open tables end and people see "That table has closed". Just make a new one.

Other hosts that run Node (Railway, Fly.io, a small VPS) work the same way: start command `node server.js`, and the host provides the port through the `PORT` variable, which the server already reads.

## 3. Or play from your own computer with a free tunnel

If you only want to host on game nights:

1. Run `node server.js` on your computer.
2. In a second terminal, start a tunnel that gives you a public https address. One free way is Cloudflare's quick tunnel: install `cloudflared`, then run `cloudflared tunnel --url http://localhost:3000`. It prints an `https://…` address. Send that address to friends.
3. Keep both terminals open while you play.

---

## Settings (all optional)

Set these as environment variables on your host.

| Name | What it does |
|---|---|
| `PORT` | Port to listen on. Default 3000. Hosts set this for you. |
| `ICE_SERVERS` | Video call relay servers, as JSON. See "Video call" below. |
| `MAX_ROOMS` | Most tables open at once. Default 300. |
| `TLS_KEY`, `TLS_CERT` | Paths to a key and certificate file, if you want the server itself to speak https. Not needed on Render. |

## Video call

The call is browser to browser (WebRTC). Your server only passes the setup messages along, so it uses very little bandwidth. Things to know:

- It needs **https** (or `localhost`) because browsers only allow camera and microphone on secure pages.
- It works best with **up to about 6 people** on camera. Everyone sends their video to everyone else, which gets heavy on phones beyond that. Up to 10 can sit at the table.
- By default it uses Google's public STUN servers, which connects most people on home Wi-Fi. Some networks (many mobile data connections and office networks) block direct connections. For those you need a **TURN relay**. Several services offer TURN, and some have a free tier, so check their current terms. Then set `ICE_SERVERS` to something like:

  ```
  [{"urls":"stun:stun.l.google.com:19302"},
   {"urls":"turn:YOUR-TURN-HOST:443?transport=tcp","username":"YOUR-USER","credential":"YOUR-PASSWORD"}]
  ```

  The browser receives these values, so use a TURN account made just for this site.

## Songs

When a play is correct, the page asks Apple's public search service (iTunes Search) for the film's soundtrack and plays the first 10 seconds of the preview, with a short fade in and out. Apple's previews are already a highlight section of the song, so this is the catchy part, but Apple picks it, not this site. Notes:

- Not every film has a preview, and a few titles are too generic to match safely. The page then shows "No song clip found" and the game carries on.
- A phone or browser only allows sound after you have tapped the page once. The first tap in the game does this for the whole visit, so after that no taps are needed.
- Players can turn songs off with the **Songs** button at the top.

## Card photos

Cards show a tile with the person's initials until a photo is added. The site never fetches pictures from the web by itself, so the pictures come from you. There are three ways:

1. **For everyone, from your phone or computer (no coding):** collect the pictures, then open `https://github.com/Ajith-Sai/co-star-table/upload/main/public/photos` in a desktop browser, drag the files in, and press **Commit changes**. Then press **Manual Deploy** in the Render dashboard (this service was added from a public link, so Render does not redeploy on its own after a push). The faces show up for every player about a minute later. Name each file after its card, as listed in `public/photos/names.txt` (for example `mahesh-babu.jpg`).
2. **For everyone, from a computer with the repo:** save the pictures in `public/photos/` with those names. Run `node tools/photos.js check` to see which cards are still missing a picture.
3. **Just for one device:** on **The deck** page press **Add many photos**, choose all the pictures at once, and each one lands on the card whose name matches the file name (spelling does not have to be exact, so `Jagapati Babu.png` finds Jagapathi Babu). Or open one card and press **Add a photo**. These stay in that browser only.

Which people are in the deck: `node tools/trim-deck.js` rebuilds `public/data` from the full export in `tools/full-deck/`. The rules at the top of that script (films from 2000 on, only actors in at least 8 of those films, a short list of names to keep or drop) are the place to add or remove a card. `tools/dubbed-hits.txt` holds the Tamil stars (leads only) and the Tamil films that were Telugu hits through dubbing; add a line there to add a star or link a star to a film.

**Telugu cinema only.** The deck has no Tamil actors, directors, music directors or films. `tools/tamil-people.txt` lists the cards that `tools/trim-deck.js` takes out (step 2d) after merging all sources, so a rebuild never brings them back; delete a line there to bring someone back. The Tamil films are the "Tamil-language films" articles of Wikipedia that are in no Telugu category (`tools/wiki-tamil.txt`, written by `tools/wiki-import.js`) plus the Tamil films with a Telugu release name (`tools/telugu-titles.txt`); `tools/tamil-dropped.txt` shows which films were taken out. When two Telugu actors shared a dubbed Tamil film, a player names the film (by its Tamil or its Telugu release name, `lib/dubbed-names.txt`) and the server settles the claim in the background: first against `lib/other-films.txt` (the dubbed Tamil films that have two or more Telugu cards, from the merged IMDb, Wikidata and Wikipedia casts, written by `tools/trim-deck.js`), then against Wikipedia. Every answer carries a link that searches IMDb for the film, so the table can open its full cast and crew; the server never reads imdb.com itself, because IMDb's terms do not allow programs to scrape it and the data used here comes from IMDb's free datasets.

### Wikipedia data

The casts also come from English Wikipedia (text under CC BY-SA 4.0; only facts are kept). `tools/wiki-import.js` lists the film articles in the "<year> Telugu-language films" and "<year> Tamil-language films" categories from 2000 on, reads only the infobox `starring` line and the `Cast` section of each (`tools/wikiparse.js`), matches the people to deck cards by name and by the films we already know for them, and writes `tools/wiki-films.txt`. It asks Wikipedia politely (one request at a time, a User-Agent that says who we are), and the sandbox the site is built in cannot reach Wikipedia, so `.github/workflows/wiki.yml` runs it. Touch `tools/wiki-run.txt` and push (or start **Wikipedia import** by hand) to run it again; `tools/wiki-report.txt` shows which cards matched. It also reads the infobox `director` and `music` lines, so the director and music-director cards get their films, and writes `lib/wiki-names.txt` (which Wikipedia name belongs to which card) for the live check. `npm run test:wiki` tests the reader against a fake Wikipedia.

### IMDb data

The film casts also come from IMDb's free, non-commercial datasets (`title.basics`, `title.principals`, `name.basics` from datasets.imdbws.com), used under IMDb's terms for personal, non-commercial use. Nothing is scraped and the site never calls IMDb while you play. IMDb blocks the machine this site is built on, so the download and matching run in a GitHub Action:

1. Touch `tools/imdb-run.txt` and push (or start the **IMDb import** workflow by hand). `.github/workflows/imdb.yml` downloads the three files, runs `node tools/imdb-import.js`, rebuilds the deck and commits `tools/imdb-films.txt`, `tools/imdb-report.txt` and `public/data`.
2. `tools/imdb-report.txt` lists which cards were matched to an IMDb person and which were not.
3. `tools/trim-deck.js` merges those casts with the Wikidata and Wikipedia ones. Films that appear under two titles are merged into one entry; the other titles are kept so the search box finds both. Films announced for a future year are left out.

The site shows this line, as IMDb asks: *Information courtesy of IMDb (https://www.imdb.com). Used with permission.* Only a small derived list (film title, year, which deck cards are in it) is kept in this repository, not IMDb's data files.

Only use pictures you have the right to use on your site. This site does not fetch pictures from the internet by itself.

## Good to know

- **No sign-up.** Players pick a name. Each table has a 5-character code and a link like `/t/ABCDE`.
- **Private hands.** The server sends each player only their own cards.
- **Reloading is safe.** A player who reloads the page or loses connection comes back to the same seat.
- **Mid-game joins.** New players can join in the lobby or between rounds, not in the middle of a round.
- **Data can be incomplete.** Casts come from Wikidata, Wikipedia and IMDb. IMDb lists only the top-billed people of a film, so some real co-stars are still missing. That is why any answer can be challenged or disputed.
- **Old pages refresh themselves.** The game names cards and films by their place in the deck, so a page that loaded an older deck would name the wrong film. The server gives the deck a version (`X-Data-Version` on the data files, `dv` in every table update); a move from another version is refused and the page reloads itself.
- **Wrong verdicts are logged.** Each call of "wrong" and each dispute the table accepts is written to the server log as one JSON line (`wrong-verdict`, `dispute-accepted`: the two cards, the film, and the films they do share), so missing data can be found and fixed. No player names are logged.
- **Tests.** `npm test` plays many random games against the rules in `public/js/engine.js`, which run the same on the server and in the browser. `npm run test:webcheck` tests the live Wikipedia check against a fake Wikipedia. The API test needs a fake Wikipedia too: start the server with `WIKI_API=http://127.0.0.1:3001/w/api.php PORT=3000 node server.js`, then run `PORT=3000 npm run test:api` (it starts the fake on port 3001). It checks tables, private hands, the Wikipedia check, challenges, video size and signalling with several simulated players.

## What is in this folder

```
server.js            the whole server (no packages needed)
public/              the website
  index.html         page shell
  css/style.css      look and layout
  js/engine.js       game rules (shared by server and browser)
  js/app.js          pages and table screens
  js/video.js        the in-page video call
  js/songs.js        song lookup and playback
  js/cards.js        card faces and photos
  js/search.js       forgiving film and name search
  data/              people and films
  photos/            put card photos here
tools/photos.js      shows which cards still need a photo
tools/trim-deck.js   builds the deck (2000+ Telugu films, famous Telugu actors) from tools/full-deck, tools/dubbed-hits.txt, tools/imdb-films.txt and tools/wiki-films.txt, then takes out the Tamil cards and films (tools/tamil-people.txt, tools/wiki-tamil.txt)
tools/imdb-import.js turns the IMDb dataset files into tools/imdb-films.txt (run by the GitHub Action)
tools/wiki-import.js reads Wikipedia film articles into tools/wiki-films.txt (run by the GitHub Action; tools/wikiparse.js reads one article)
tests/               rule and server tests
render.yaml          optional Render blueprint
```
