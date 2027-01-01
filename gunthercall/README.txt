GUNTHERCALL
Video calls for up to four people. Direct between browsers, low delay first.

PUT IT ONLINE (Namecheap cPanel)
1. cPanel > File Manager > open public_html.
2. Zip this folder, upload the zip, select it, press Extract.
3. Open https://YOURSITE/gunthercall/signal.php
   It should say "gunthercall":"ok".
4. Open https://YOURSITE/gunthercall/ , press Start call, send the link.
   Keep a link to use the same call again, every week for example.

ADD THE RELAY (recommended)
Some networks block direct connections. The relay is used only then.
1. Get a key, from ONE of these:
   - Cloudflare: dash.cloudflare.com > Realtime > TURN Server > create key.
     First 1,000 GB free, then $0.05 per GB.
   - Metered Open Relay: metered.ca/tools/openrelay. 20 GB a month free.
2. In File Manager, rename config.sample.php to config.php and paste it in.
3. signal.php should now show the relay's name.
4. To check it for real, everyone opens the link with ?relay added before
   the #, like  .../gunthercall/?relay#your-room . Settings should say
   "Path: through the relay".

WHO CAN USE WHAT (config.php)
relay_rooms    only these rooms (the part after #) may use your relay.
               Everyone else can still call, with direct connections only.
allowed_rooms  only these rooms may exist at all. Leave empty for everyone.

1337 OR NORMIE
Calls start in 1337. To start with normal video, share a link with ?normie
before the #, like  .../gunthercall/?normie#your-room . ?1337 does the
opposite. "Copy link" adds ?normie by itself while 1337 is off.

PHOSPHOR
Settings has three looks: P1 (green), P3 (amber) and P4 (white on black).
Each person picks their own, and the browser remembers it.

AS AN APP
On a phone, "Install app" on the welcome page adds it to the home screen.
The app and the plain address open on the welcome page. "Start call" makes a
new link to share, and shows its call ID. "Join call" takes that ID or a whole
link. To get back to the same call every week, keep its link.

LANGUAGES
The app follows the browser's language: English, German, Spanish, French,
Japanese, Portuguese, Chinese, Russian, Korean, Hindi, Polish, Czech,
Danish, Swedish or Norwegian. The language menu, on the
welcome page and in Settings, or ?lang=es in the link decides instead. All texts are in lang.js.

UPDATING
Upload the new files over the old ones. config.php is never in the zip,
so your settings stay.

FILES
index.html style.css app.js   the interface
call.js                       the call engine
lang.js                       all texts in 15 languages
manifest.json icon-*          for installing it as an app
signal.php                    introduces the browsers, never carries video
data/                         short-lived handshake files, blocked from the web
font-*                        Departure Mono, SIL Open Font License

LICENSE
GNU Affero General Public License, version 3. See LICENSE.txt.
If you run a changed copy for other people, give them its source: point the
"Source code" link in index.html at yours.
https://github.com/anhdres/gunthercall
