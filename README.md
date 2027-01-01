<img src="docs/call.png" width="100%" alt="A call between four people, each drawn in green ASCII characters inside a text-mode window">

# Gunthercall

**P2P video calls for up to four people. H4x0r style.** Send a link, they press Join, you are talking. There is no account and nothing to install, and it runs on any ordinary PHP web hosting.

**[Try it](https://anhdres.com/gunthercall/)** · [In a call](#in-a-call) · [Put it on your own site](#put-it-on-your-own-site) · [Add a relay](#add-a-relay) · [Privacy](#privacy)

- **Low delay first.** Sound and picture go straight from browser to browser, and on a weak connection the picture loses sharpness instead of falling behind.
- **1337.** Everyone is drawn in ASCII. Each computer sends only the characters, never the camera picture. One press turns it on for the whole call, and turning it off needs everyone to agree. Prefer a normie call? Switch it off before you join.
- **Made for people who don't do settings.** One big button, plain words, and 15 languages picked from the browser.
- **Works as an app.** Install it on a phone and join by call ID.
- **Three phosphors.** Green, amber or white, like the screens it comes from.

<img src="docs/welcome.png" width="100%" alt="The welcome page, with a camera check on the left and the Start call button on the right">

## In a call

**Phosphor.** Settings has three looks, named after the phosphors that coated the screens of old terminals. Each person picks their own, and the browser remembers it.

| Phosphor | Color |
| --- | --- |
| `P1` | Green. This is the default |
| `P3` | Amber |
| `P4` | White on black |

**Picture.** Everyone chooses what they send, and can change it during the call.

| Setting | Resolution | Frames per second | Video | Sound |
| --- | --- | --- | --- | --- |
| `ultralow dial-up` | 480x270 | 15 | 300 kbps | The browser's choice, about 32 kbps |
| `normal shit` | 960x540 | 30 | 1.2 Mbps | The browser's choice, about 32 kbps |
| `fibermaxxing` | 1280x720 | 30 | 2.5 Mbps | 64 kbps |

These are upper limits. With three or four people, each copy of the picture is smaller. With 1337 on, no video is sent at all, only characters: about 100 kbps per person, sound included.

- **PiP or Split.** See yourself in a small window that you can drag and collapse, or give everyone the same space. The button names the layout you have now.
- **Sound meters.** A row of `░▒▓█` under each picture shows who is making noise. It turns yellow when loud and red when it clips, and becomes a row of `X` when the mic is off.
- **Connection faces.** 🙂, 😐 or 😞 under each of the others shows how well their sound and picture reach you: the round trip, lost packets and how evenly the sound arrives.
- **Route sign.** The title bar of each window says whether that connection is direct or goes through a relay.
- **Screen sharing**, in browsers that support it.

## Put it on your own site

You need web hosting with HTTPS and PHP 8.1 or later. Shared hosting such as cPanel is enough. There is nothing to build.

1. Download this repository and upload its `gunthercall` folder to your site.
2. Open `https://YOURSITE/gunthercall/signal.php`. It should say `"gunthercall":"ok"`.
3. Open `https://YOURSITE/gunthercall/`, press **Start call** and send the link. Keep a link to use the same call again.

On Apache and LiteSpeed, the `.htaccess` files keep the `data` folder private. On any other server, such as nginx, block web access to `gunthercall/data/` yourself: it holds call handshakes and temporary relay passwords.

To try it on your own computer, run `php -S localhost:8000 -t gunthercall` and open <http://localhost:8000>.

## Add a relay

Some networks, such as strict offices and some mobile ones, block direct connections. A relay (TURN server) carries those calls, and is used only when there is no direct route.

1. Get a key from [Cloudflare](https://developers.cloudflare.com/realtime/turn/) or [Metered](https://www.metered.ca/tools/openrelay/), or use your own TURN server.
2. Copy `config.sample.php` to `config.php` and fill in one of them.
3. Open `signal.php` again. It should now name the relay.

Two settings in `config.php` decide who can use what. The room is the part of a link after the `#`.

| Setting | What it does |
| --- | --- |
| `relay_rooms` | Only these rooms use your relay. Other rooms still work, with direct connections only. Empty means every room |
| `allowed_rooms` | Only these rooms can exist. Empty means anyone can start a call |

`config.php` stays on your server. It is ignored by git: never publish it, or the name of a room that may use your relay.

## Links

| Link | What it does |
| --- | --- |
| `/gunthercall/#my-room` | Opens that room |
| `?normie` or `?1337` before the `#` | Starts with normal video, or in ASCII |
| `?lang=es` before the `#` | Chooses the language |
| `?relay` before the `#` | Forces the relay, to check that it works |

## Privacy

- Sound and picture travel between the browsers, encrypted by WebRTC. They never pass through the website. With a relay, they pass through it still encrypted.
- The people in a call can see each other's IP address when the connection is direct, as in any P2P call.
- The website only introduces the browsers to each other, and clears handshakes older than six hours when someone starts a new call.
- There are no passwords. Anyone who has a link can join that call while there is a free seat.
- To find a direct route, browsers ask the public STUN servers of Cloudflare and Google for their own address.

## What is in each file

Everything is in the `gunthercall` folder, in plain HTML, CSS, JavaScript and PHP.

| File | What it does |
| --- | --- |
| `index.html`, `style.css`, `app.js` | The interface |
| `call.js` | The call engine: connections, quality and the ASCII picture's data |
| `lang.js` | All the texts, in 15 languages |
| `signal.php` | Introduces the browsers to each other |
| `config.sample.php` | The settings to copy |
| `data/` | Short-lived handshake files |

## Help wanted

- **Translations.** They were not reviewed by native speakers. They are all in [`lang.js`](gunthercall/lang.js).
- **Browsers.** It has been tested mostly in Chrome. Tell us how it goes in Safari and Firefox, and on phones.

## License

Gunthercall is by **anhdres**. It is free software under the [GNU Affero General Public License, version 3](LICENSE): you may use it, change it and share it. If you share it, or run a changed copy for other people, you must offer them its source under the same license. The "Source code" link on the welcome page is there for that, so point it at your version.

The typeface is [Departure Mono](https://departuremono.com) by Helena Zhang, under the SIL Open Font License. See [NOTICE.md](NOTICE.md).
