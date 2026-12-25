import Phaser from 'phaser';
import { W, H, FONT_DISPLAY, COLOR } from '../constants.js';
import { view, bindView, worldPoint } from '../view.js';
import { txt, button, panel, iconButton, withEmoji } from '../ui.js';
import { queuePictures, loadPictures, pictureKey } from '../world/pictures.js';
import { music } from '../audio/synth.js';
import { voice } from '../audio/voice.js';
import { SECTIONS, TOPICS, iconOf, wordsOf, nameOf, enOf } from '../data/content.js';
import { progress } from '../state/progress.js';
import { TIERS } from '../game/rounds.js';
import { Backdrop } from '../world/backdrop.js';

const STAR_COLOR = ['#5a5390', '#d99a6c', '#dfe3ee', '#ffd166']; // none, 1, 2, 3 stars

// Layout of the topic page, in design units.
const HEADER = 72;     // height of the fixed strip at the top
const COLS = 5;
const CARD = { w: 190, h: 91, gx: 10, gy: 8 };
const DRAG_START = 8;  // a finger that moves less than this is a tap

// Topic picker: one page that scrolls, with the topics under the headings of
// content/sections.tsv. Every topic is open from the start; a topic opens into
// its word list (tap to hear) and three levels of increasing language depth.
export default class MapScene extends Phaser.Scene {
  constructor() {
    super('Map');
  }

  preload() {
    queuePictures(this, TOPICS.map(iconOf));
  }

  create() {
    this.backdrop = new Backdrop(this, { tree: false, night: 0.9 });
    this.add.rectangle(W / 2, H / 2, 4000, H * 2, 0x0d0830, 0.42);
    this.modal = null;
    this.buildList();

    // the strip at the top hides the cards that scroll under it, and keeps
    // them from being tapped there
    this.add.rectangle(W / 2, HEADER / 2, 4000, HEADER, 0x140c3a, 1).setDepth(19).setInteractive();
    this.add.rectangle(W / 2, HEADER, 4000, 2, 0xfff0c8, 0.35).setDepth(19);
    txt(this, W / 2, 24, 'Alege o temă', { fontFamily: FONT_DISPLAY, fontSize: '28px', color: COLOR.gold, fontStyle: '600' }).setOrigin(0.5).setDepth(20);
    txt(this, W / 2, 53, 'Choose a topic', { fontSize: '15px', color: COLOR.pale, fontStyle: '700' }).setOrigin(0.5).setDepth(20);
    this.backBtn = iconButton(this, 0, 36, '‹', () => this.scene.start('Title'), { fontSize: 30 });
    this.statText = txt(this, 0, 22, `★ ${progress.totalStars()} / ${TOPICS.length * TIERS.length * 3}`, {
      fontFamily: FONT_DISPLAY, fontSize: '20px', color: COLOR.gold, fontStyle: '500',
    }).setOrigin(1, 0).setDepth(20);

    // signs that there is more below: a bar at the side, an arrow at the bottom
    this.bar = this.add.graphics().setDepth(18);
    this.more = this.add.container(0, H - 28, [
      this.add.circle(0, 0, 17, 0x140c3a, 0.92).setStrokeStyle(2, 0xffd166),
      this.add.triangle(0, 1, -8, -5, 8, -5, 0, 6, 0xffd166).setOrigin(0, 0),
    ]).setDepth(18);
    this.tweens.add({ targets: this.more, y: H - 22, duration: 700, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });

    this.scroll = this.registry.get('mapScroll') ?? 0; // back to where the player was
    this.speed = 0; // units per ms, after the finger lets go
    this.drag = null;
    this.bindScroll();
    bindView(this, () => {
      this.backBtn.setX(view.left + 36);
      this.statText.setX(view.right - 18);
      this.scrollTo(this.scroll);
    });
    this.events.once('shutdown', () => voice.stop());
    this.input.once('pointerdown', () => music.start());
  }

  // Headings and cards, in one container that moves as the page scrolls.
  buildList() {
    this.list = this.add.container(0, 0);
    const { w, h, gx, gy } = CARD;
    const left = (W - (COLS * (w + gx) - gx)) / 2;
    let y = HEADER + 8;
    SECTIONS.forEach((section) => {
      const topics = TOPICS.filter((t) => t.section === section.id);
      const head = txt(this, left + 4, y, section.ro, { fontFamily: FONT_DISPLAY, fontSize: '23px', color: COLOR.gold, fontStyle: '600' });
      const en = txt(this, left + 4 + head.width + 10, y + 9, section.en, { fontSize: '15px', color: COLOR.pale, fontStyle: '700' });
      this.list.add([head, en]);
      y += 38;
      topics.forEach((topic, i) => {
        this.list.add(this.topicCard(topic, left + (i % COLS) * (w + gx), y + Math.floor(i / COLS) * (h + gy), w, h));
      });
      y += Math.ceil(topics.length / COLS) * (h + gy) + 8;
    });
    this.maxScroll = Math.max(0, y + 6 - H);
  }

  // Move the page by dragging, by wheel or trackpad, or with the arrow keys.
  bindScroll() {
    this.input.on('pointerdown', (pointer) => {
      this.speed = 0;
      if (this.modal) return;
      const { y } = worldPoint(this, pointer);
      this.drag = { from: y, scroll: this.scroll, moved: false, y, t: pointer.event.timeStamp };
    });
    this.input.on('pointermove', (pointer) => {
      const d = this.drag;
      if (!d || !pointer.isDown || this.modal) return;
      const { y } = worldPoint(this, pointer);
      if (Math.abs(y - d.from) > DRAG_START) d.moved = true;
      if (!d.moved) return;
      const now = pointer.event.timeStamp;
      const dt = Math.max(1, now - d.t);
      this.speed = 0.6 * ((d.y - y) / dt) + 0.4 * this.speed;
      d.y = y;
      d.t = now;
      this.scrollTo(d.scroll + d.from - y);
    });
    const release = (pointer) => {
      if (this.drag && (!this.drag.moved || pointer.event.timeStamp - this.drag.t > 120)) this.speed = 0; // held still first
      this.drag = null;
    };
    this.input.on('pointerup', release);
    this.input.on('pointerupoutside', release);
    this.input.on('wheel', (pointer, over, dx, dy) => { if (!this.modal) this.scrollTo(this.scroll + dy); });
    this.input.keyboard?.on('keydown', (e) => {
      const step = { ArrowDown: 100, ArrowUp: -100, PageDown: 420, PageUp: -420 }[e.key];
      if (step && !this.modal) this.scrollTo(this.scroll + step);
    });
  }

  scrollTo(y) {
    this.scroll = Phaser.Math.Clamp(y, 0, this.maxScroll);
    this.list.setY(-this.scroll);
    // draw only what is on screen; every item is anchored within a card's height of its edges
    this.list.list.forEach((o) => o.setVisible(o.y - this.scroll > HEADER - CARD.h && o.y - this.scroll < H + CARD.h));
    this.registry.set('mapScroll', this.scroll);
    this.more.setVisible(this.scroll < this.maxScroll - 40);
    const track = H - HEADER - 66;
    const size = track * (H / (H + this.maxScroll));
    const x = Math.min(view.right - 9, W + 14);
    this.more.setX(Math.min(view.right - 20, x + 2.5));
    this.bar.clear();
    if (!this.maxScroll) return;
    this.bar.fillStyle(0xffffff, 0.12).fillRoundedRect(x, HEADER + 10, 5, track, 2.5);
    this.bar.fillStyle(0xffd166, 0.8).fillRoundedRect(x, HEADER + 10 + (track - size) * (this.scroll / this.maxScroll), 5, size, 2.5);
  }

  // After a flick the page glides to a stop.
  update(time, delta) {
    if (this.drag || Math.abs(this.speed) < 0.02) return;
    this.scrollTo(this.scroll + this.speed * delta);
    this.speed *= 0.996 ** delta;
  }

  topicCard(topic, x, y, w, h) {
    const c = this.add.container(x + w / 2, y + h / 2);
    const g = this.add.graphics();
    const draw = (hover) => {
      g.clear();
      g.fillStyle(0x0d0830, 0.35).fillRoundedRect(-w / 2, -h / 2 + 4, w, h, 14);
      g.fillStyle(hover ? 0x3d318a : 0x2a1f63, 0.95).fillRoundedRect(-w / 2, -h / 2, w, h, 14);
      g.lineStyle(2.5, 0xfff0c8, hover ? 1 : 0.75).strokeRoundedRect(-w / 2, -h / 2, w, h, 14);
    };
    draw(false);
    const key = pictureKey(this, iconOf(topic));
    const icon = key ? [this.add.image(-w / 2 + 32, -h / 2 + 30, key).setDisplaySize(46, 46)] : [];
    const title = txt(this, -w / 2 + 60, -h / 2 + 6, topic.ro, { fontFamily: FONT_DISPLAY, fontSize: '19px', color: '#ffffff', fontStyle: '600' });
    title.setScale(Math.min(1, (w - 68) / title.width));
    const sub = txt(this, -w / 2 + 60, -h / 2 + 31, topic.en, { fontSize: '14px', color: COLOR.pale, fontStyle: '700' });
    c.add([g, ...icon, title, sub]);

    // one star per level: gray until played, then bronze / silver / gold
    TIERS.forEach((tier, i) => {
      const lv = progress.level(topic.id, tier.id);
      c.add(txt(this, -w / 2 + 22 + i * 26, h / 2 - 36, '★', {
        fontSize: '22px', color: STAR_COLOR[lv ? lv.stars : 0], fontStyle: '800',
      }));
    });
    // share of the topic's words that are well known
    const m = progress.mastery(topic);
    const bar = this.add.graphics();
    bar.fillStyle(0xffffff, 0.16).fillRoundedRect(-w / 2 + 104, h / 2 - 22, w - 118, 7, 3.5);
    if (m > 0) bar.fillStyle(0xb6f5a8, 1).fillRoundedRect(-w / 2 + 104, h / 2 - 22, Math.max(7, (w - 118) * m), 7, 3.5);
    c.add(bar);

    c.setSize(w, h);
    c.setInteractive({ useHandCursor: true });
    c.on('pointerover', () => draw(true));
    c.on('pointerout', () => draw(false));
    c.on('pointerup', () => { if (!this.modal && this.drag && !this.drag.moved) this.openTopic(topic); });
    return c;
  }

  openTopic(topic) {
    const objs = [];
    const add = (o) => { objs.push(o); return o; };
    const close = () => { voice.stop(); objs.forEach((o) => o.destroy()); this.modal = null; };
    this.modal = objs;

    add(this.add.rectangle(W / 2, H / 2, 4000, H * 2, 0x0d0830, 0.6).setDepth(39).setInteractive());
    add(panel(this, W / 2, 292, 972, 536));
    const icon = pictureKey(this, iconOf(topic));
    if (icon) add(this.add.image(104, 66, icon).setDisplaySize(60, 60).setDepth(41));
    add(txt(this, icon ? 144 : 76, 44, topic.ro, { fontFamily: FONT_DISPLAY, fontSize: '34px', color: COLOR.gold, fontStyle: '600' }).setDepth(41));
    add(txt(this, icon ? 146 : 80, 88, `${topic.en}  ·  tap a word to hear it`, { fontSize: '16px', color: COLOR.pale, fontStyle: '700' }).setDepth(41));
    add(iconButton(this, 964, 62, '✕', close, { depth: 50 }));

    // word list
    const words = wordsOf(topic);
    const loaded = loadPictures(this, words);
    const cw = 158;
    const ch = 98;
    words.forEach((w, i) => {
      const cx = 72 + (i % 4) * (cw + 6) + cw / 2;
      const cy = 126 + Math.floor(i / 4) * (ch + 6) + ch / 2;
      const g = add(this.add.graphics().setDepth(41));
      g.fillStyle(0x2f2670, 1).fillRoundedRect(cx - cw / 2, cy - ch / 2, cw, ch, 12);
      g.lineStyle(2, 0xfff0c8, 0.5).strokeRoundedRect(cx - cw / 2, cy - ch / 2, cw, ch, 12);
      // painted pictures appear as soon as they have loaded
      const pic = add(this.add.image(cx - cw / 2 + 32, cy - 10, '__DEFAULT').setVisible(false).setDepth(42));
      loaded.then(() => {
        const key = pic.active && pictureKey(this, w);
        if (key) pic.setTexture(key).setDisplaySize(54, 54).setVisible(true);
      });
      const ro = add(txt(this, cx - cw / 2 + 62, cy - 36, nameOf(w), { fontFamily: FONT_DISPLAY, fontSize: '20px', color: '#ffffff', fontStyle: '600' }).setDepth(42));
      ro.setScale(Math.min(1, (cw - 68) / ro.width));
      const en = add(txt(this, cx - cw / 2 + 62, cy - 10, enOf(w), { fontSize: '14px', color: COLOR.pale, fontStyle: '700', lineSpacing: -4, wordWrap: { width: cw - 66 } }).setDepth(42));
      en.setScale(Math.min(1, (cw - 68) / en.width));
      // how well the word is known, out of five
      const s = progress.strength(w.ro);
      for (let k = 0; k < 5; k += 1) {
        add(this.add.circle(cx - cw / 2 + 68 + k * 13, cy + 34, 4, k < s ? 0xb6f5a8 : 0xffffff, k < s ? 1 : 0.2).setDepth(42));
      }
      const zone = add(this.add.zone(cx, cy, cw, ch).setInteractive({ useHandCursor: true }).setDepth(43));
      zone.on('pointerup', () => {
        music.start();
        const clip = w.a.e ?? w.a.w;
        voice.load(this, [clip]).then(() => voice.play(clip));
        this.tweens.add({ targets: pic, scale: pic.scale * 1.25, duration: 120, yoyo: true });
      });
    });

    // the three levels
    TIERS.forEach((tier, i) => {
      const lv = progress.level(topic.id, tier.id);
      const bx = 848;
      const by = 176 + i * 116;
      const c = add(this.add.container(bx, by).setDepth(50));
      const bw = 232;
      const bh = 104;
      const g = this.add.graphics();
      const draw = (hover) => {
        g.clear();
        g.fillStyle(0x0d0830, 0.35).fillRoundedRect(-bw / 2, -bh / 2 + 4, bw, bh, 16);
        g.fillStyle(hover ? 0xffffff : 0xfff0c8, 1).fillRoundedRect(-bw / 2, -bh / 2, bw, bh, 16);
        g.lineStyle(3, 0x4a2148, 1).strokeRoundedRect(-bw / 2, -bh / 2, bw, bh, 16);
      };
      draw(false);
      const head = txt(this, -bw / 2 + 14, -bh / 2 + 6, `${tier.icon} ${tier.ro}`, { fontFamily: withEmoji(FONT_DISPLAY), fontSize: '23px', color: COLOR.ink, fontStyle: '600' });
      const stars = txt(this, bw / 2 - 12, -bh / 2 + 9, '★'.repeat(lv ? lv.stars : 0) + '☆'.repeat(3 - (lv ? lv.stars : 0)), { fontSize: '20px', color: '#b5651d', fontStyle: '800' }).setOrigin(1, 0);
      const blurb = txt(this, -bw / 2 + 14, -bh / 2 + 42, `${tier.en}. ${tier.blurb}`, { fontSize: '14px', color: '#5a3a2a', fontStyle: '700', wordWrap: { width: bw - 28 }, lineSpacing: -2 });
      c.add([g, head, stars, blurb]);
      c.setSize(bw, bh);
      c.setInteractive({ useHandCursor: true });
      c.on('pointerover', () => draw(true));
      c.on('pointerout', () => draw(false));
      c.on('pointerup', () => { music.start(); this.scene.start('Game', { topicId: topic.id, tier: tier.id }); });
    });

    // on a holiday: what people say to each other
    const said = topic.greeting ?? [];
    said.forEach((g, i) => {
      const h = said.length > 1 ? 40 : 60;
      const y = said.length > 1 ? 488 + i * 45 : 505;
      add(button(this, 848, y, `🔊 ${g.ro}`, {
        w: 232, h, fontSize: 18, fill: 0xffd166, onClick: () => { music.start(); voice.load(this, [g.a]).then(() => voice.play(g.a)); },
      })).label.setY(said.length > 1 ? -9 : -12);
      const en = add(txt(this, 848, y + (said.length > 1 ? 11 : 14), g.en, { fontSize: '13px', color: '#5a3a2a', fontStyle: '700' }).setOrigin(0.5).setDepth(51));
      en.setScale(Math.min(1, 212 / en.width));
    });

    // fetch this topic's spoken words in the background
    voice.load(this, [...words.map((w) => w.a.e ?? w.a.w), ...said.map((g) => g.a)]);
  }
}
