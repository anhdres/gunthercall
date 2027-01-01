// The call engine: finds the other people through signal.php, then connects
// every browser directly to every other one. Call is the room, Link is one person. No interface code in here.

const rand = n => {
  const abc = 'abcdefghijkmnpqrstuvwxyz23456789';
  return Array.from(crypto.getRandomValues(new Uint8Array(n)), b => abc[b % 32]).join('');
};

// Browsers slow timers right down in background tabs, which would make the
// person waiting look absent. Timers inside a worker keep their pace.
const ticker = new Worker(URL.createObjectURL(new Blob(
  ['onmessage=e=>setTimeout(()=>postMessage(e.data.id),e.data.ms)'], { type: 'text/javascript' })));
const waiting = new Map();
let tid = 0;
ticker.onmessage = e => { waiting.get(e.data)?.(); waiting.delete(e.data); };
export const later = (ms, fn) => {
  const id = ++tid;
  waiting.set(id, fn);
  ticker.postMessage({ id, ms });
  return () => waiting.delete(id);
};

// Cameras run at 30 fps. 15 is every second frame, so motion stays even.
// Sound is left to the browser, about 32 kbps, except in the best picture.
export const PICTURE = {
  saver: { width: 480, height: 270, fps: 15, bitrate: 300_000 },
  fast: { width: 960, height: 540, fps: 30, bitrate: 1_200_000 },
  sharp: { width: 1280, height: 720, fps: 30, bitrate: 2_500_000, sound: 64_000 },
};

// Everyone uploads their picture once per person, so with more people in the
// call each copy gets smaller. It is shown smaller too.
const SHARE = [1, 1, .6, .45], SHRINK = [1, 1, 1.25, 1.5];

export class Call extends EventTarget {
  constructor({ url, room, forceRelay = false }) {
    super();
    Object.assign(this, { url, room, forceRelay });
    // The key survives a refresh so this tab can take its own seat back.
    this.key = sessionStorage.gckey ||= rand(24);
    this.sid = 's' + rand(15);
    this.tracks = { audio: null, video: null };
    this.info = {};
    this.picture = PICTURE.fast;
    this.screen = false;
    this.links = new Map();
    this.gone = new Set();
    this.out = [];
    this.mid = 0;
    this.ack = 0;
    this.fails = 0;
    this.joined = false;
    this.stopped = false;
    this.full = false;
    this.aloneSince = Date.now();
    this.online = () => { this.kick(); for (const l of this.links.values()) l.repair(); };
    this.visible = () => { if (!document.hidden) this.kick(); };
    this.pagehide = () => this.beacon();
  }

  emit(type, detail) { this.dispatchEvent(new CustomEvent(type, { detail })); }

  start() {
    addEventListener('online', this.online);
    addEventListener('pagehide', this.pagehide);
    document.addEventListener('visibilitychange', this.visible);
    this.loop();
    this.watch();
  }

  stop() {
    if (this.stopped) return;
    this.stopped = true;
    for (const l of this.links.values()) l.tell({ t: 'bye' });
    this.beacon();
    this.kick();
    removeEventListener('online', this.online);
    removeEventListener('pagehide', this.pagehide);
    document.removeEventListener('visibilitychange', this.visible);
    // A short pause lets the goodbye leave before the connections close.
    setTimeout(() => { for (const l of this.links.values()) l.close(); }, 150);
  }

  beacon() {
    navigator.sendBeacon(this.url, JSON.stringify({ act: 'leave', room: this.room, key: this.key, sid: this.sid }));
    this.joined = false;
  }

  watch() {
    if (this.stopped) return;
    later(1000, () => this.watch());
    for (const l of this.links.values()) l.watch();
  }

  // --- Talking to signal.php ----------------------------------------------

  async loop() {
    while (!this.stopped) {
      let wait;
      this.kicked = false;
      if (!this.joined) this.ack = 0;
      try {
        const res = await fetch(this.url, {
          method: 'POST',
          cache: 'no-store',
          signal: AbortSignal.timeout(12000),
          body: JSON.stringify({
            act: this.joined ? 'sync' : 'join', room: this.room, key: this.key, sid: this.sid,
            ack: this.ack, out: this.out.slice(0, 50), wantIce: !this.ice,
          }),
        });
        const r = await res.json();
        if (this.stopped) return;
        if (!res.ok || r.error) throw new Error(r.error || res.status);
        if (this.fails > 2) this.emit('server', true);
        this.fails = 0;
        wait = this.handle(r);
      } catch (e) {
        if (this.stopped) return;
        if (++this.fails === 3) this.emit('server', false);
        wait = Math.min(700 * this.fails, 5000);
      }
      if (this.stopped) return;
      if (this.kicked) continue;
      await new Promise(done => { const cancel = later(wait, done); this.wake = () => { cancel(); done(); }; });
    }
  }

  kick() { this.kicked = true; this.wake?.(); }

  handle(r) {
    if (r.state === 'full') {
      this.joined = false;
      if (!this.full) { this.full = true; this.emit('change'); }
      return 2500;
    }
    if (r.state === 'replaced' || r.state === 'not_allowed') {
      this.emit('ended', r.state);
      this.stop();
      return 0;
    }
    this.joined = true;
    if (!this.welcomed) { this.welcomed = true; this.emit('joined', r); }
    if (this.full) { this.full = false; this.emit('change'); }
    if (r.ice) { this.ice = r.ice; this.relay = r.relay; }
    this.out = this.out.filter(m => m.m > r.got);
    this.setPeers(r.peers || []);
    for (const m of r.msgs) {
      if (m.n <= this.ack) continue;
      this.ack = m.n;
      this.links.get(m.from)?.queue(m.d);
    }
    const links = [...this.links.values()];
    if (!links.length) return Date.now() - this.aloneSince < 600_000 ? 1200 : 2500;
    if (links.every(l => l.connected)) return 3000;
    // Hurry while someone is connecting, but not forever.
    return links.some(l => !l.connected && Date.now() - l.born < 60_000) ? 350 : 1000;
  }

  send(to, d) {
    this.out.push({ m: ++this.mid, to, d });
    this.kick();
  }

  setPeers(sids) {
    for (const sid of sids) {
      if (this.links.has(sid) || this.gone.has(sid)) continue;
      const l = new Link(this, sid);
      this.links.set(sid, l);
      this.emit('link', l);
      if (l.caller) l.build().catch(e => console.warn('build', e));
      this.tune();
    }
    // Calls are direct, so they can outlive a hiccup on the server.
    for (const l of [...this.links.values()]) if (!sids.includes(l.sid) && !l.connected) this.unlink(l);
  }

  unlink(l) {
    if (this.links.get(l.sid) !== l) return;
    this.links.delete(l.sid);
    l.close();
    if (!this.links.size) this.aloneSince = Date.now();
    this.emit('unlink', l);
    this.tune();
  }

  // --- What we send ---------------------------------------------------------

  each(fn) { return Promise.all([...this.links.values()].map(fn)); }
  async setTrack(kind, track) {
    this.tracks[kind] = track;
    await this.each(l => l.sender(kind)?.replaceTrack(l.track(kind)));
    await this.tune();
  }
  async setPicture(p) { this.picture = p; await this.tune(); }
  tune() { return this.each(l => l.tune()); }
  tellAll(m) { for (const l of this.links.values()) l.tell(m); }
  sendFrame(buf) { for (const l of this.links.values()) l.sendFrame(buf); }
  setInfo(i) { Object.assign(this.info, i); this.tellAll({ t: 'state', ...this.info }); }
}

// The direct connection to one other person.
class Link extends EventTarget {
  constructor(call, sid) {
    super();
    Object.assign(this, { call, sid, born: Date.now(), attempts: 0, state: 'connecting', chain: Promise.resolve() });
  }

  emit(type, detail) { this.dispatchEvent(new CustomEvent(type, { detail })); }
  setState(s) { if (s !== this.state) { this.state = s; this.emit('state', s); } }
  send(d) { this.call.send(this.sid, d); }
  queue(d) { this.chain = this.chain.then(() => this.receive(d)).catch(e => console.warn('signal', e)); }
  get connected() { return this.pc?.connectionState === 'connected'; }
  // Exactly one side of each pair (the higher id) makes every offer, so the
  // two can never talk over each other.
  get caller() { return this.call.sid > this.sid; }

  // The call has let go of this person, late messages included.
  get closed() { return this.call.links.get(this.sid) !== this; }

  close() {
    const pc = this.pc;
    this.pc = this.dc = this.text = this.cid = null;
    this.greeted = false;
    pc?.close();
  }

  open(cid) {
    this.close();
    this.cid = cid;
    this.since = Date.now();
    this.repaired = 0;
    this.everConnected = false;
    const pc = this.pc = new RTCPeerConnection({
      iceServers: this.call.ice || [],
      iceTransportPolicy: this.call.forceRelay ? 'relay' : 'all',
      bundlePolicy: 'max-bundle',
      iceCandidatePoolSize: 0,
    });
    pc.onicecandidate = e => {
      if (this.pc === pc && e.candidate) this.send({ t: 'ice', cid, c: e.candidate.toJSON() });
    };
    pc.ontrack = e => {
      if (this.pc !== pc) return;
      // Play as soon as data arrives instead of building up a cushion.
      try { e.receiver.jitterBufferTarget = 0; } catch {}
      try { e.receiver.playoutDelayHint = 0; } catch {}
      this.emit('track', e.track);
    };
    pc.onconnectionstatechange = () => {
      if (this.pc !== pc) return;
      const s = pc.connectionState;
      if (s === 'connected') {
        this.since = 0;
        this.attempts = 0;
        this.everConnected = true;
        this.setState('connected');
      } else {
        this.since ||= Date.now();
        if (this.everConnected) { this.setState('reconnecting'); this.call.kick(); }
      }
    };
    const dc = this.dc = pc.createDataChannel('ctl', { negotiated: true, id: 0 });
    dc.onopen = () => this.tell({ t: 'state', ...this.call.info });
    dc.onmessage = e => {
      if (this.pc !== pc) return;
      let m;
      try { m = JSON.parse(e.data); } catch { return; }
      if (m.t === 'bye') { this.call.gone.add(this.sid); this.call.unlink(this); }
      if (m.t === 'state') {
        this.emit('info', m);
        if (!this.greeted) {
          this.greeted = true;
          this.sender('video')?.replaceTrack(this.track('video')).then(() => this.tune());
        }
      } else this.emit('message', m);
    };
    // 1337 frames: a late one is worthless, so never resend.
    const text = this.text = pc.createDataChannel('1337', { negotiated: true, id: 1, ordered: false, maxRetransmits: 0 });
    text.binaryType = 'arraybuffer';
    text.onmessage = e => { if (this.pc === pc && e.data.byteLength < 20000) this.emit('frame', e.data); };
    return pc;
  }

  async build() {
    this.attempts++;
    if (this.attempts === 2) this.emit('trouble', this.call.relay);
    const cid = rand(8);
    const pc = this.open(cid);
    // No shared stream id: browsers then skip lip-sync buffering, which would
    // otherwise hold sound back to wait for the picture.
    for (const kind of ['audio', 'video']) {
      const t = pc.addTransceiver(kind, { direction: 'sendrecv' });
      await t.sender.replaceTrack(this.track(kind));
    }
    await this.offer(pc, cid);
  }

  async offer(pc, cid, iceRestart = false) {
    if (this.pc !== pc) return;
    await pc.setLocalDescription(await pc.createOffer({ iceRestart }));
    if (this.pc === pc) this.send({ t: 'sdp', cid, d: pc.localDescription.toJSON() });
  }

  async receive(m) {
    if (this.call.stopped || this.closed || !m) return;
    if (m.t === 'need') { if (this.caller && Date.now() - (this.since || 0) > 4000) await this.build(); return; }
    if (m.t === 'sdp' && m.d.type === 'offer') {
      if (this.caller) return;
      const pc = m.cid === this.cid && this.pc ? this.pc : this.open(m.cid);
      await pc.setRemoteDescription(m.d);
      for (const t of pc.getTransceivers()) {
        if (t.direction !== 'sendrecv') t.direction = 'sendrecv';
        await t.sender.replaceTrack(this.track(t.receiver.track.kind));
      }
      await pc.setLocalDescription(await pc.createAnswer());
      this.send({ t: 'sdp', cid: m.cid, d: pc.localDescription.toJSON() });
      return this.tune();
    }
    if (m.cid !== this.cid || !this.pc) return;
    if (m.t === 'sdp') { await this.pc.setRemoteDescription(m.d); await this.tune(); }
    if (m.t === 'ice') await this.pc.addIceCandidate(m.c);
  }

  repair() {
    if (!this.pc) return;
    this.repaired = Date.now();
    if (this.caller) this.offer(this.pc, this.cid, true).catch(e => console.warn('repair', e));
    this.call.kick();
  }

  watch() {
    if (this.pc) this.measure(this.pc).catch(() => {});
    if (!this.pc || !this.since) return;
    const down = Date.now() - this.since;
    const failed = this.pc.connectionState === 'failed';
    if (this.caller) {
      if (this.everConnected && down < 15000) {
        if ((down > 2500 || failed) && Date.now() - this.repaired > 6000) this.repair();
      } else if (down > 20000 || (failed && down > 4000)) this.build().catch(e => console.warn('build', e));
    } else if (down > 26000) {
      this.send({ t: 'need' });
      this.since = Date.now();
    }
  }

  sender(kind) { return this.pc?.getTransceivers().find(t => t.receiver.track.kind === kind)?.sender; }

  async tune() {
    for (const kind of ['audio', 'video']) {
      const s = this.sender(kind);
      if (!s) continue;
      const p = s.getParameters();
      if (!p.encodings?.length) continue;
      if (kind === 'audio') {
        p.encodings[0].priority = p.encodings[0].networkPriority = 'high';
        if (this.call.picture.sound) p.encodings[0].maxBitrate = this.call.picture.sound;
        else delete p.encodings[0].maxBitrate;
      } else {
        const { screen, picture, links } = this.call, n = Math.min(3, links.size);
        p.encodings[0].maxBitrate = Math.round((screen ? 2_500_000 : picture.bitrate) * SHARE[n]);
        p.encodings[0].maxFramerate = screen ? 30 : picture.fps;
        p.encodings[0].scaleResolutionDownBy = screen ? 1 : SHRINK[n];
        // When the network struggles: blurrier rather than later.
        p.degradationPreference = screen ? 'maintain-resolution' : 'maintain-framerate';
      }
      try { await s.setParameters(p); } catch (e) {
        if (kind === 'audio') continue;
        const q = s.getParameters();
        if (q.encodings?.length) {
          q.encodings[0].maxBitrate = p.encodings[0].maxBitrate;
          await s.setParameters(q).catch(() => {});
        }
      }
    }
  }

  // Hold the camera back until we have heard whether this call is in 1337.
  track(kind) { return kind === 'video' && !this.greeted ? null : this.call.tracks[kind]; }
  sendFrame(buf) { if (this.text?.readyState === 'open' && this.text.bufferedAmount < 6000) this.text.send(buf); }

  tell(m) { if (this.dc?.readyState === 'open') this.dc.send(JSON.stringify(m)); }

  async measure(pc) {
    if (!this.connected) return;
    const all = await pc.getStats();
    let pair, video, audio;
    for (const s of all.values()) {
      if (s.type === 'transport' && s.selectedCandidatePairId) pair = all.get(s.selectedCandidatePairId);
      if (s.type === 'inbound-rtp') s.kind === 'video' ? video = s : audio = s;
    }
    pair ||= [...all.values()].find(s => s.type === 'candidate-pair' && (s.selected || (s.nominated && s.state === 'succeeded')));
    if (!pair || this.pc !== pc) return;
    const relayed = [pair.localCandidateId, pair.remoteCandidateId].some(id => all.get(id)?.candidateType === 'relay');
    const now = {
      at: performance.now(), bytes: pair.bytesReceived || 0,
      lost: (audio?.packetsLost || 0) + (video?.packetsLost || 0),
      got: (audio?.packetsReceived || 0) + (video?.packetsReceived || 0),
      held: video?.jitterBufferDelay || 0, shown: video?.jitterBufferEmittedCount || 0,
    };
    const was = this.last?.pc === pc ? this.last : null;
    this.last = { ...now, pc };
    if (!was) return;
    const d = k => Math.max(0, now[k] - was[k]);
    this.emit('stats', {
      relayed,
      ping: Math.round((pair.currentRoundTripTime || 0) * 1000),
      kbps: Math.round(d('bytes') * 8 / (now.at - was.at)),
      loss: d('lost') / Math.max(1, d('lost') + d('got')), jitter: audio?.jitter || 0,
      buffer: d('shown') ? Math.round(d('held') / d('shown') * 1000) : null,
      fps: Math.round(video?.framesPerSecond || 0),
      size: video?.frameWidth ? `${video.frameWidth}x${video.frameHeight}` : '',
    });
  }
}
