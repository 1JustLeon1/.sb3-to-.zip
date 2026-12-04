import { BlobWriter, TextReader, Uint8ArrayReader, ZipWriter } from '@zip.js/zip.js';
import type { Sb3Project } from './sb3Types';

/**
 * Generates a valid PCM 16-bit mono WAV byte array for synthesized Scratch sound effects.
 */
function createSynthWav(
  frequencyStart: number,
  frequencyEnd: number,
  durationSec: number,
  waveform: 'sine' | 'triangle' | 'square' = 'sine',
  sampleRate = 22050
): Uint8Array {
  const numSamples = Math.floor(sampleRate * durationSec);
  const buffer = new ArrayBuffer(44 + numSamples * 2);
  const view = new DataView(buffer);

  const writeString = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeString(0, 'RIFF');
  view.setUint32(4, 36 + numSamples * 2, true);
  writeString(8, 'WAVE');
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeString(36, 'data');
  view.setUint32(40, numSamples * 2, true);

  let phase = 0;
  for (let i = 0; i < numSamples; i++) {
    const t = i / numSamples;
    const freq = frequencyStart + (frequencyEnd - frequencyStart) * t;
    phase += (2 * Math.PI * freq) / sampleRate;
    const env = Math.sin(Math.min(1, t * 12) * (Math.PI / 2)) * Math.pow(1 - t, 1.4);
    let sample = Math.sin(phase);
    if (waveform === 'square') {
      sample = sample >= 0 ? 0.5 : -0.5;
    } else if (waveform === 'triangle') {
      sample = (2 / Math.PI) * Math.asin(Math.sin(phase));
    }
    const pcm = Math.max(-1, Math.min(1, sample * env * 0.65));
    view.setInt16(44 + i * 2, Math.round(pcm * 32767), true);
  }

  return new Uint8Array(buffer);
}

const STARFIELD_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="360" viewBox="0 0 480 360">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#090f1f"/>
      <stop offset="100%" stop-color="#132240"/>
    </linearGradient>
  </defs>
  <rect width="480" height="360" fill="url(#bg)"/>
  <circle cx="48" cy="54" r="1.5" fill="#e2e8f0" opacity="0.8"/>
  <circle cx="132" cy="92" r="2" fill="#93c5fd" opacity="0.7"/>
  <circle cx="245" cy="40" r="1.2" fill="#ffffff" opacity="0.9"/>
  <circle cx="380" cy="76" r="1.8" fill="#cbd5e1" opacity="0.75"/>
  <circle cx="430" cy="148" r="1.4" fill="#ffffff" opacity="0.65"/>
  <circle cx="76" cy="210" r="1.6" fill="#bfdbfe" opacity="0.8"/>
  <circle cx="195" cy="265" r="1.2" fill="#ffffff" opacity="0.6"/>
  <circle cx="340" cy="240" r="2.1" fill="#e2e8f0" opacity="0.85"/>
  <circle cx="412" cy="310" r="1.5" fill="#93c5fd" opacity="0.7"/>
  <circle cx="95" cy="322" r="1.3" fill="#ffffff" opacity="0.75"/>
</svg>`;

const SHIP_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="56" height="56" viewBox="0 0 56 56">
  <polygon points="28,4 48,46 28,38 8,46" fill="#38bdf8" stroke="#e0f2fe" stroke-width="2.5" stroke-linejoin="round"/>
  <polygon points="28,14 35,34 28,30 21,34" fill="#0f172a"/>
  <circle cx="28" cy="24" r="4" fill="#f8fafc"/>
</svg>`;

const SHIP_THRUST_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="56" height="64" viewBox="0 0 56 64">
  <polygon points="22,42 28,60 34,42" fill="#f97316"/>
  <polygon points="25,42 28,53 31,42" fill="#fef08a"/>
  <polygon points="28,4 48,46 28,38 8,46" fill="#38bdf8" stroke="#e0f2fe" stroke-width="2.5" stroke-linejoin="round"/>
  <polygon points="28,14 35,34 28,30 21,34" fill="#0f172a"/>
  <circle cx="28" cy="24" r="4" fill="#f8fafc"/>
</svg>`;

const METEOR_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="44" height="44" viewBox="0 0 44 44">
  <polygon points="22,3 37,11 41,26 31,40 13,39 4,25 9,10" fill="#64748b" stroke="#cbd5e1" stroke-width="2" stroke-linejoin="round"/>
  <circle cx="17" cy="18" r="4" fill="#475569"/>
  <circle cx="29" cy="26" r="5" fill="#475569"/>
  <circle cx="25" cy="14" r="2.5" fill="#475569"/>
</svg>`;

const STAR_PICKUP_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="36" height="36" viewBox="0 0 36 36">
  <polygon points="18,2 22.5,12.5 34,13.5 25,21 28,32.5 18,26.5 8,32.5 11,21 2,13.5 13.5,12.5" fill="#facc15" stroke="#fef9c3" stroke-width="2" stroke-linejoin="round"/>
</svg>`;

const GRID_BACKDROP_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="360" viewBox="0 0 480 360">
  <rect width="480" height="360" fill="#0f172a"/>
  <g stroke="#1e293b" stroke-width="1">
    <line x1="240" y1="0" x2="240" y2="360"/>
    <line x1="0" y1="180" x2="480" y2="180"/>
    <circle cx="240" cy="180" r="60" fill="none"/>
    <circle cx="240" cy="180" r="120" fill="none"/>
  </g>
</svg>`;

const PEN_CURSOR_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24">
  <circle cx="12" cy="12" r="5" fill="#38bdf8" stroke="#ffffff" stroke-width="2"/>
</svg>`;

export async function generateOrbitDodgerSample(): Promise<File> {
  const project: Sb3Project = {
    meta: { semver: '3.0.0', vm: '2.3.0', agent: 'ScratchTS Sample Generator' },
    extensions: [],
    monitors: [
      {
        id: 'var_score',
        mode: 'default',
        opcode: 'data_variable',
        params: { VARIABLE: 'Score' },
        spriteName: null,
        value: 0,
        x: 10,
        y: 10,
        visible: true,
      },
      {
        id: 'var_best',
        mode: 'default',
        opcode: 'data_variable',
        params: { VARIABLE: 'Best Score' },
        spriteName: null,
        value: 0,
        x: 10,
        y: 42,
        visible: true,
      },
    ],
    targets: [
      {
        isStage: true,
        name: 'Stage',
        variables: {
          var_score: ['Score', 0],
          var_best: ['Best Score', 0],
          var_alive: ['Playing', 1],
        },
        lists: {},
        broadcasts: {
          bc_gameover: 'game over',
        },
        currentCostume: 0,
        costumes: [
          {
            name: 'Deep Space',
            assetId: 'bg_starfield',
            md5ext: 'bg_starfield.svg',
            dataFormat: 'svg',
            rotationCenterX: 240,
            rotationCenterY: 180,
          },
        ],
        sounds: [
          {
            name: 'Collect Chime',
            assetId: 'snd_chime',
            md5ext: 'snd_chime.wav',
            dataFormat: 'wav',
            rate: 22050,
            sampleCount: 4410,
          },
        ],
        volume: 85,
        layerOrder: 0,
        blocks: {
          st_flag: {
            opcode: 'event_whenflagclicked',
            next: 'st_set_score',
            parent: null,
            inputs: {},
            fields: {},
            shadow: false,
            topLevel: true,
            x: 40,
            y: 40,
          },
          st_set_score: {
            opcode: 'data_setvariableto',
            next: 'st_set_alive',
            parent: 'st_flag',
            inputs: { VALUE: [1, [4, '0']] },
            fields: { VARIABLE: ['Score', 'var_score'] },
            shadow: false,
            topLevel: false,
          },
          st_set_alive: {
            opcode: 'data_setvariableto',
            next: null,
            parent: 'st_set_score',
            inputs: { VALUE: [1, [4, '1']] },
            fields: { VARIABLE: ['Playing', 'var_alive'] },
            shadow: false,
            topLevel: false,
          },
          st_gameover_hat: {
            opcode: 'event_whenbroadcastreceived',
            next: 'st_set_alive_0',
            parent: null,
            inputs: {},
            fields: { BROADCAST_OPTION: ['game over', 'bc_gameover'] },
            shadow: false,
            topLevel: true,
            x: 40,
            y: 220,
          },
          st_set_alive_0: {
            opcode: 'data_setvariableto',
            next: 'st_if_best',
            parent: 'st_gameover_hat',
            inputs: { VALUE: [1, [4, '0']] },
            fields: { VARIABLE: ['Playing', 'var_alive'] },
            shadow: false,
            topLevel: false,
          },
          st_if_best: {
            opcode: 'control_if',
            next: null,
            parent: 'st_set_alive_0',
            inputs: {
              CONDITION: [2, 'st_gt'],
              SUBSTACK: [2, 'st_set_best'],
            },
            fields: {},
            shadow: false,
            topLevel: false,
          },
          st_gt: {
            opcode: 'operator_gt',
            next: null,
            parent: 'st_if_best',
            inputs: {
              OPERAND1: [3, [12, 'Score', 'var_score'], [10, '']],
              OPERAND2: [3, [12, 'Best Score', 'var_best'], [10, '']],
            },
            fields: {},
            shadow: false,
            topLevel: false,
          },
          st_set_best: {
            opcode: 'data_setvariableto',
            next: null,
            parent: 'st_if_best',
            inputs: {
              VALUE: [3, [12, 'Score', 'var_score'], [10, '0']],
            },
            fields: { VARIABLE: ['Best Score', 'var_best'] },
            shadow: false,
            topLevel: false,
          },
        },
      },
      {
        isStage: false,
        name: 'Spaceship',
        variables: {
          var_speed: ['speed', 6],
        },
        lists: {},
        broadcasts: {},
        visible: true,
        x: 0,
        y: -120,
        size: 90,
        direction: 90,
        draggable: false,
        rotationStyle: 'left-right',
        currentCostume: 0,
        costumes: [
          {
            name: 'ship-idle',
            assetId: 'sp_ship_idle',
            md5ext: 'sp_ship_idle.svg',
            dataFormat: 'svg',
            rotationCenterX: 28,
            rotationCenterY: 28,
          },
          {
            name: 'ship-thrust',
            assetId: 'sp_ship_thrust',
            md5ext: 'sp_ship_thrust.svg',
            dataFormat: 'svg',
            rotationCenterX: 28,
            rotationCenterY: 28,
          },
        ],
        sounds: [
          {
            name: 'Laser Hit',
            assetId: 'snd_hit',
            md5ext: 'snd_hit.wav',
            dataFormat: 'wav',
            rate: 22050,
            sampleCount: 6615,
          },
        ],
        volume: 85,
        layerOrder: 3,
        blocks: {
          sh_flag: {
            opcode: 'event_whenflagclicked',
            next: 'sh_goto',
            parent: null,
            inputs: {},
            fields: {},
            shadow: false,
            topLevel: true,
            x: 40,
            y: 40,
          },
          sh_goto: {
            opcode: 'motion_gotoxy',
            next: 'sh_show',
            parent: 'sh_flag',
            inputs: { X: [1, [4, '0']], Y: [1, [4, '-125']] },
            fields: {},
            shadow: false,
            topLevel: false,
          },
          sh_show: {
            opcode: 'looks_show',
            next: 'sh_say',
            parent: 'sh_goto',
            inputs: {},
            fields: {},
            shadow: false,
            topLevel: false,
          },
          sh_say: {
            opcode: 'looks_sayforsecs',
            next: 'sh_forever',
            parent: 'sh_show',
            inputs: { MESSAGE: [1, [10, 'Use Arrow Keys!']], SECS: [1, [4, '1.2']] },
            fields: {},
            shadow: false,
            topLevel: false,
          },
          sh_forever: {
            opcode: 'control_forever',
            next: null,
            parent: 'sh_say',
            inputs: { SUBSTACK: [2, 'sh_if_alive'] },
            fields: {},
            shadow: false,
            topLevel: false,
          },
          sh_if_alive: {
            opcode: 'control_if',
            next: null,
            parent: 'sh_forever',
            inputs: {
              CONDITION: [2, 'sh_eq_alive'],
              SUBSTACK: [2, 'sh_if_left'],
            },
            fields: {},
            shadow: false,
            topLevel: false,
          },
          sh_eq_alive: {
            opcode: 'operator_equals',
            next: null,
            parent: 'sh_if_alive',
            inputs: {
              OPERAND1: [3, [12, 'Playing', 'var_alive'], [10, '']],
              OPERAND2: [1, [10, '1']],
            },
            fields: {},
            shadow: false,
            topLevel: false,
          },
          sh_if_left: {
            opcode: 'control_if',
            next: 'sh_if_right',
            parent: 'sh_if_alive',
            inputs: {
              CONDITION: [2, 'sh_key_left'],
              SUBSTACK: [2, 'sh_move_left'],
            },
            fields: {},
            shadow: false,
            topLevel: false,
          },
          sh_key_left: {
            opcode: 'sensing_keypressed',
            next: null,
            parent: 'sh_if_left',
            inputs: { KEY_OPTION: [1, 'sh_key_left_menu'] },
            fields: {},
            shadow: false,
            topLevel: false,
          },
          sh_key_left_menu: {
            opcode: 'sensing_keyoptions',
            next: null,
            parent: 'sh_key_left',
            inputs: {},
            fields: { KEY_OPTION: ['left arrow', null] },
            shadow: true,
            topLevel: false,
          },
          sh_move_left: {
            opcode: 'motion_changexby',
            next: 'sh_costume_thrust1',
            parent: 'sh_if_left',
            inputs: { DX: [1, [4, '-7']] },
            fields: {},
            shadow: false,
            topLevel: false,
          },
          sh_costume_thrust1: {
            opcode: 'looks_switchcostumeto',
            next: null,
            parent: 'sh_move_left',
            inputs: { COSTUME: [1, 'sh_costume_menu1'] },
            fields: {},
            shadow: false,
            topLevel: false,
          },
          sh_costume_menu1: {
            opcode: 'looks_costume',
            next: null,
            parent: 'sh_costume_thrust1',
            inputs: {},
            fields: { COSTUME: ['ship-thrust', null] },
            shadow: true,
            topLevel: false,
          },
          sh_if_right: {
            opcode: 'control_if',
            next: 'sh_if_meteor',
            parent: 'sh_if_left',
            inputs: {
              CONDITION: [2, 'sh_key_right'],
              SUBSTACK: [2, 'sh_move_right'],
            },
            fields: {},
            shadow: false,
            topLevel: false,
          },
          sh_key_right: {
            opcode: 'sensing_keypressed',
            next: null,
            parent: 'sh_if_right',
            inputs: { KEY_OPTION: [1, 'sh_key_right_menu'] },
            fields: {},
            shadow: false,
            topLevel: false,
          },
          sh_key_right_menu: {
            opcode: 'sensing_keyoptions',
            next: null,
            parent: 'sh_key_right',
            inputs: {},
            fields: { KEY_OPTION: ['right arrow', null] },
            shadow: true,
            topLevel: false,
          },
          sh_move_right: {
            opcode: 'motion_changexby',
            next: 'sh_costume_thrust2',
            parent: 'sh_if_right',
            inputs: { DX: [1, [4, '7']] },
            fields: {},
            shadow: false,
            topLevel: false,
          },
          sh_costume_thrust2: {
            opcode: 'looks_switchcostumeto',
            next: null,
            parent: 'sh_move_right',
            inputs: { COSTUME: [1, 'sh_costume_menu2'] },
            fields: {},
            shadow: false,
            topLevel: false,
          },
          sh_costume_menu2: {
            opcode: 'looks_costume',
            next: null,
            parent: 'sh_costume_thrust2',
            inputs: {},
            fields: { COSTUME: ['ship-thrust', null] },
            shadow: true,
            topLevel: false,
          },
          sh_if_meteor: {
            opcode: 'control_if',
            next: null,
            parent: 'sh_if_right',
            inputs: {
              CONDITION: [2, 'sh_touch_meteor'],
              SUBSTACK: [2, 'sh_play_hit'],
            },
            fields: {},
            shadow: false,
            topLevel: false,
          },
          sh_touch_meteor: {
            opcode: 'sensing_touchingobject',
            next: null,
            parent: 'sh_if_meteor',
            inputs: { TOUCHINGOBJECTMENU: [1, 'sh_touch_menu'] },
            fields: {},
            shadow: false,
            topLevel: false,
          },
          sh_touch_menu: {
            opcode: 'sensing_touchingobjectmenu',
            next: null,
            parent: 'sh_touch_meteor',
            inputs: {},
            fields: { TOUCHINGOBJECTMENU: ['Meteor', null] },
            shadow: true,
            topLevel: false,
          },
          sh_play_hit: {
            opcode: 'sound_play',
            next: 'sh_bc_over',
            parent: 'sh_if_meteor',
            inputs: { SOUND_MENU: [1, 'sh_snd_menu'] },
            fields: {},
            shadow: false,
            topLevel: false,
          },
          sh_snd_menu: {
            opcode: 'sound_sounds_menu',
            next: null,
            parent: 'sh_play_hit',
            inputs: {},
            fields: { SOUND_MENU: ['Laser Hit', null] },
            shadow: true,
            topLevel: false,
          },
          sh_bc_over: {
            opcode: 'event_broadcast',
            next: 'sh_say_over',
            parent: 'sh_play_hit',
            inputs: { BROADCAST_INPUT: [1, [11, 'game over', 'bc_gameover']] },
            fields: {},
            shadow: false,
            topLevel: false,
          },
          sh_say_over: {
            opcode: 'looks_sayforsecs',
            next: null,
            parent: 'sh_bc_over',
            inputs: { MESSAGE: [1, [10, 'Hull breached! Click Green Flag to retry']], SECS: [1, [4, '3']] },
            fields: {},
            shadow: false,
            topLevel: false,
          },
        },
      },
      {
        isStage: false,
        name: 'Meteor',
        variables: {},
        lists: {},
        broadcasts: {},
        visible: false,
        x: 0,
        y: 180,
        size: 85,
        direction: 90,
        draggable: false,
        rotationStyle: 'all around',
        currentCostume: 0,
        costumes: [
          {
            name: 'meteor-rock',
            assetId: 'sp_meteor',
            md5ext: 'sp_meteor.svg',
            dataFormat: 'svg',
            rotationCenterX: 22,
            rotationCenterY: 22,
          },
        ],
        sounds: [],
        volume: 80,
        layerOrder: 2,
        blocks: {
          mt_flag: {
            opcode: 'event_whenflagclicked',
            next: 'mt_hide',
            parent: null,
            inputs: {},
            fields: {},
            shadow: false,
            topLevel: true,
            x: 40,
            y: 40,
          },
          mt_hide: {
            opcode: 'looks_hide',
            next: 'mt_forever',
            parent: 'mt_flag',
            inputs: {},
            fields: {},
            shadow: false,
            topLevel: false,
          },
          mt_forever: {
            opcode: 'control_forever',
            next: null,
            parent: 'mt_hide',
            inputs: { SUBSTACK: [2, 'mt_wait'] },
            fields: {},
            shadow: false,
            topLevel: false,
          },
          mt_wait: {
            opcode: 'control_wait',
            next: 'mt_if_spawn',
            parent: 'mt_forever',
            inputs: { DURATION: [1, [4, '0.75']] },
            fields: {},
            shadow: false,
            topLevel: false,
          },
          mt_if_spawn: {
            opcode: 'control_if',
            next: null,
            parent: 'mt_wait',
            inputs: {
              CONDITION: [2, 'mt_eq_alive'],
              SUBSTACK: [2, 'mt_clone'],
            },
            fields: {},
            shadow: false,
            topLevel: false,
          },
          mt_eq_alive: {
            opcode: 'operator_equals',
            next: null,
            parent: 'mt_if_spawn',
            inputs: {
              OPERAND1: [3, [12, 'Playing', 'var_alive'], [10, '']],
              OPERAND2: [1, [10, '1']],
            },
            fields: {},
            shadow: false,
            topLevel: false,
          },
          mt_clone: {
            opcode: 'control_create_clone_of',
            next: null,
            parent: 'mt_if_spawn',
            inputs: { CLONE_OPTION: [1, 'mt_clone_menu'] },
            fields: {},
            shadow: false,
            topLevel: false,
          },
          mt_clone_menu: {
            opcode: 'control_create_clone_of_menu',
            next: null,
            parent: 'mt_clone',
            inputs: {},
            fields: { CLONE_OPTION: ['_myself_', null] },
            shadow: true,
            topLevel: false,
          },
          mt_clone_start: {
            opcode: 'control_start_as_clone',
            next: 'mt_goto_top',
            parent: null,
            inputs: {},
            fields: {},
            shadow: false,
            topLevel: true,
            x: 340,
            y: 40,
          },
          mt_goto_top: {
            opcode: 'motion_gotoxy',
            next: 'mt_show',
            parent: 'mt_clone_start',
            inputs: {
              X: [3, 'mt_rand_x', [4, '0']],
              Y: [1, [4, '185']],
            },
            fields: {},
            shadow: false,
            topLevel: false,
          },
          mt_rand_x: {
            opcode: 'operator_random',
            next: null,
            parent: 'mt_goto_top',
            inputs: { FROM: [1, [4, '-215']], TO: [1, [4, '215']] },
            fields: {},
            shadow: false,
            topLevel: false,
          },
          mt_show: {
            opcode: 'looks_show',
            next: 'mt_repeat_until',
            parent: 'mt_goto_top',
            inputs: {},
            fields: {},
            shadow: false,
            topLevel: false,
          },
          mt_repeat_until: {
            opcode: 'control_repeat_until',
            next: 'mt_delete_clone',
            parent: 'mt_show',
            inputs: {
              CONDITION: [2, 'mt_lt_bottom'],
              SUBSTACK: [2, 'mt_fall'],
            },
            fields: {},
            shadow: false,
            topLevel: false,
          },
          mt_lt_bottom: {
            opcode: 'operator_lt',
            next: null,
            parent: 'mt_repeat_until',
            inputs: {
              OPERAND1: [3, 'mt_ypos', [10, '0']],
              OPERAND2: [1, [10, '-185']],
            },
            fields: {},
            shadow: false,
            topLevel: false,
          },
          mt_ypos: {
            opcode: 'motion_yposition',
            next: null,
            parent: 'mt_lt_bottom',
            inputs: {},
            fields: {},
            shadow: false,
            topLevel: false,
          },
          mt_fall: {
            opcode: 'motion_changeyby',
            next: 'mt_spin',
            parent: 'mt_repeat_until',
            inputs: { DY: [1, [4, '-5']] },
            fields: {},
            shadow: false,
            topLevel: false,
          },
          mt_spin: {
            opcode: 'motion_turnright',
            next: null,
            parent: 'mt_fall',
            inputs: { DEGREES: [1, [4, '4']] },
            fields: {},
            shadow: false,
            topLevel: false,
          },
          mt_delete_clone: {
            opcode: 'control_delete_this_clone',
            next: null,
            parent: 'mt_repeat_until',
            inputs: {},
            fields: {},
            shadow: false,
            topLevel: false,
          },
        },
      },
      {
        isStage: false,
        name: 'Energy Star',
        variables: {},
        lists: {},
        broadcasts: {},
        visible: true,
        x: 110,
        y: 120,
        size: 80,
        direction: 90,
        draggable: false,
        rotationStyle: 'all around',
        currentCostume: 0,
        costumes: [
          {
            name: 'gold-star',
            assetId: 'sp_star',
            md5ext: 'sp_star.svg',
            dataFormat: 'svg',
            rotationCenterX: 18,
            rotationCenterY: 18,
          },
        ],
        sounds: [
          {
            name: 'Collect Chime',
            assetId: 'snd_chime',
            md5ext: 'snd_chime.wav',
            dataFormat: 'wav',
            rate: 22050,
            sampleCount: 4410,
          },
        ],
        volume: 85,
        layerOrder: 1,
        blocks: {
          sr_flag: {
            opcode: 'event_whenflagclicked',
            next: 'sr_goto',
            parent: null,
            inputs: {},
            fields: {},
            shadow: false,
            topLevel: true,
            x: 40,
            y: 40,
          },
          sr_goto: {
            opcode: 'motion_gotoxy',
            next: 'sr_forever',
            parent: 'sr_flag',
            inputs: { X: [3, 'sr_rand_init', [4, '0']], Y: [1, [4, '170']] },
            fields: {},
            shadow: false,
            topLevel: false,
          },
          sr_rand_init: {
            opcode: 'operator_random',
            next: null,
            parent: 'sr_goto',
            inputs: { FROM: [1, [4, '-200']], TO: [1, [4, '200']] },
            fields: {},
            shadow: false,
            topLevel: false,
          },
          sr_forever: {
            opcode: 'control_forever',
            next: null,
            parent: 'sr_goto',
            inputs: { SUBSTACK: [2, 'sr_fall'] },
            fields: {},
            shadow: false,
            topLevel: false,
          },
          sr_fall: {
            opcode: 'motion_changeyby',
            next: 'sr_turn',
            parent: 'sr_forever',
            inputs: { DY: [1, [4, '-4']] },
            fields: {},
            shadow: false,
            topLevel: false,
          },
          sr_turn: {
            opcode: 'motion_turnleft',
            next: 'sr_if_touch',
            parent: 'sr_fall',
            inputs: { DEGREES: [1, [4, '3']] },
            fields: {},
            shadow: false,
            topLevel: false,
          },
          sr_if_touch: {
            opcode: 'control_if',
            next: 'sr_if_bottom',
            parent: 'sr_turn',
            inputs: {
              CONDITION: [2, 'sr_touch_ship'],
              SUBSTACK: [2, 'sr_add_score'],
            },
            fields: {},
            shadow: false,
            topLevel: false,
          },
          sr_touch_ship: {
            opcode: 'sensing_touchingobject',
            next: null,
            parent: 'sr_if_touch',
            inputs: { TOUCHINGOBJECTMENU: [1, 'sr_touch_menu'] },
            fields: {},
            shadow: false,
            topLevel: false,
          },
          sr_touch_menu: {
            opcode: 'sensing_touchingobjectmenu',
            next: null,
            parent: 'sr_touch_ship',
            inputs: {},
            fields: { TOUCHINGOBJECTMENU: ['Spaceship', null] },
            shadow: true,
            topLevel: false,
          },
          sr_add_score: {
            opcode: 'data_changevariableby',
            next: 'sr_play_chime',
            parent: 'sr_if_touch',
            inputs: { VALUE: [1, [4, '10']] },
            fields: { VARIABLE: ['Score', 'var_score'] },
            shadow: false,
            topLevel: false,
          },
          sr_play_chime: {
            opcode: 'sound_play',
            next: 'sr_reset_top',
            parent: 'sr_add_score',
            inputs: { SOUND_MENU: [1, 'sr_snd_menu'] },
            fields: {},
            shadow: false,
            topLevel: false,
          },
          sr_snd_menu: {
            opcode: 'sound_sounds_menu',
            next: null,
            parent: 'sr_play_chime',
            inputs: {},
            fields: { SOUND_MENU: ['Collect Chime', null] },
            shadow: true,
            topLevel: false,
          },
          sr_reset_top: {
            opcode: 'motion_gotoxy',
            next: null,
            parent: 'sr_play_chime',
            inputs: { X: [3, 'sr_rand_2', [4, '0']], Y: [1, [4, '175']] },
            fields: {},
            shadow: false,
            topLevel: false,
          },
          sr_rand_2: {
            opcode: 'operator_random',
            next: null,
            parent: 'sr_reset_top',
            inputs: { FROM: [1, [4, '-200']], TO: [1, [4, '200']] },
            fields: {},
            shadow: false,
            topLevel: false,
          },
          sr_if_bottom: {
            opcode: 'control_if',
            next: null,
            parent: 'sr_if_touch',
            inputs: {
              CONDITION: [2, 'sr_lt_bot'],
              SUBSTACK: [2, 'sr_reset_bot'],
            },
            fields: {},
            shadow: false,
            topLevel: false,
          },
          sr_lt_bot: {
            opcode: 'operator_lt',
            next: null,
            parent: 'sr_if_bottom',
            inputs: {
              OPERAND1: [3, 'sr_ypos', [10, '0']],
              OPERAND2: [1, [10, '-180']],
            },
            fields: {},
            shadow: false,
            topLevel: false,
          },
          sr_ypos: {
            opcode: 'motion_yposition',
            next: null,
            parent: 'sr_lt_bot',
            inputs: {},
            fields: {},
            shadow: false,
            topLevel: false,
          },
          sr_reset_bot: {
            opcode: 'motion_gotoxy',
            next: null,
            parent: 'sr_if_bottom',
            inputs: { X: [3, 'sr_rand_3', [4, '0']], Y: [1, [4, '175']] },
            fields: {},
            shadow: false,
            topLevel: false,
          },
          sr_rand_3: {
            opcode: 'operator_random',
            next: null,
            parent: 'sr_reset_bot',
            inputs: { FROM: [1, [4, '-200']], TO: [1, [4, '200']] },
            fields: {},
            shadow: false,
            topLevel: false,
          },
        },
      },
    ],
  };

  const zipWriter = new ZipWriter(new BlobWriter('application/zip'), { useWebWorkers: false });
  await zipWriter.add('project.json', new TextReader(JSON.stringify(project, null, 2)));
  await zipWriter.add('bg_starfield.svg', new TextReader(STARFIELD_SVG));
  await zipWriter.add('sp_ship_idle.svg', new TextReader(SHIP_SVG));
  await zipWriter.add('sp_ship_thrust.svg', new TextReader(SHIP_THRUST_SVG));
  await zipWriter.add('sp_meteor.svg', new TextReader(METEOR_SVG));
  await zipWriter.add('sp_star.svg', new TextReader(STAR_PICKUP_SVG));
  await zipWriter.add('snd_chime.wav', new Uint8ArrayReader(createSynthWav(660, 1180, 0.2, 'sine')));
  await zipWriter.add('snd_hit.wav', new Uint8ArrayReader(createSynthWav(280, 75, 0.3, 'square')));

  const blob = await zipWriter.close();
  return new File([blob], 'Orbit_Dodger.sb3', { type: 'application/x.scratch.sb3' });
}

export async function generateSpiralPenSample(): Promise<File> {
  const project: Sb3Project = {
    meta: { semver: '3.0.0', vm: '2.3.0', agent: 'ScratchTS Sample Generator' },
    extensions: ['pen'],
    monitors: [
      {
        id: 'var_sides',
        mode: 'default',
        opcode: 'data_variable',
        params: { VARIABLE: 'Sides' },
        spriteName: null,
        value: 6,
        x: 10,
        y: 10,
        visible: true,
      },
      {
        id: 'var_hue',
        mode: 'default',
        opcode: 'data_variable',
        params: { VARIABLE: 'Color Hue' },
        spriteName: null,
        value: 0,
        x: 10,
        y: 42,
        visible: true,
      },
    ],
    targets: [
      {
        isStage: true,
        name: 'Stage',
        variables: {
          var_sides: ['Sides', 6],
          var_hue: ['Color Hue', 0],
        },
        lists: {
          list_history: ['Drawn Polygons', []],
        },
        broadcasts: {},
        currentCostume: 0,
        costumes: [
          {
            name: 'Blueprint Grid',
            assetId: 'bg_grid',
            md5ext: 'bg_grid.svg',
            dataFormat: 'svg',
            rotationCenterX: 240,
            rotationCenterY: 180,
          },
        ],
        sounds: [],
        volume: 80,
        layerOrder: 0,
        blocks: {},
      },
      {
        isStage: false,
        name: 'Pen Stylus',
        variables: {},
        lists: {},
        broadcasts: {},
        visible: true,
        x: 0,
        y: 0,
        size: 100,
        direction: 90,
        draggable: false,
        rotationStyle: 'all around',
        currentCostume: 0,
        costumes: [
          {
            name: 'stylus-dot',
            assetId: 'sp_stylus',
            md5ext: 'sp_stylus.svg',
            dataFormat: 'svg',
            rotationCenterX: 12,
            rotationCenterY: 12,
          },
        ],
        sounds: [
          {
            name: 'Synth Pluck',
            assetId: 'snd_pluck',
            md5ext: 'snd_pluck.wav',
            dataFormat: 'wav',
            rate: 22050,
            sampleCount: 3307,
          },
        ],
        volume: 75,
        layerOrder: 1,
        blocks: {
          p_flag: {
            opcode: 'event_whenflagclicked',
            next: 'p_clear',
            parent: null,
            inputs: {},
            fields: {},
            shadow: false,
            topLevel: true,
            x: 40,
            y: 40,
          },
          p_clear: {
            opcode: 'pen_clear',
            next: 'p_goto',
            parent: 'p_flag',
            inputs: {},
            fields: {},
            shadow: false,
            topLevel: false,
          },
          p_goto: {
            opcode: 'motion_gotoxy',
            next: 'p_set_size',
            parent: 'p_clear',
            inputs: { X: [1, [4, '0']], Y: [1, [4, '0']] },
            fields: {},
            shadow: false,
            topLevel: false,
          },
          p_set_size: {
            opcode: 'pen_setPenSizeTo',
            next: 'p_pen_down',
            parent: 'p_goto',
            inputs: { SIZE: [1, [4, '2']] },
            fields: {},
            shadow: false,
            topLevel: false,
          },
          p_pen_down: {
            opcode: 'pen_penDown',
            next: 'p_set_sides',
            parent: 'p_set_size',
            inputs: {},
            fields: {},
            shadow: false,
            topLevel: false,
          },
          p_set_sides: {
            opcode: 'data_setvariableto',
            next: 'p_repeat_ring',
            parent: 'p_pen_down',
            inputs: { VALUE: [1, [4, '6']] },
            fields: { VARIABLE: ['Sides', 'var_sides'] },
            shadow: false,
            topLevel: false,
          },
          p_repeat_ring: {
            opcode: 'control_repeat',
            next: 'p_pen_up',
            parent: 'p_set_sides',
            inputs: {
              TIMES: [1, [6, '36']],
              SUBSTACK: [2, 'p_set_color'],
            },
            fields: {},
            shadow: false,
            topLevel: false,
          },
          p_set_color: {
            opcode: 'pen_setPenColorParamTo',
            next: 'p_call_poly',
            parent: 'p_repeat_ring',
            inputs: {
              COLOR_PARAM: [1, 'p_color_menu'],
              VALUE: [3, [12, 'Color Hue', 'var_hue'], [4, '0']],
            },
            fields: {},
            shadow: false,
            topLevel: false,
          },
          p_color_menu: {
            opcode: 'pen_menu_colorParam',
            next: null,
            parent: 'p_set_color',
            inputs: {},
            fields: { colorParam: ['color', null] },
            shadow: true,
            topLevel: false,
          },
          p_call_poly: {
            opcode: 'procedures_call',
            next: 'p_turn_ring',
            parent: 'p_set_color',
            inputs: {
              arg_sides: [3, [12, 'Sides', 'var_sides'], [4, '6']],
              arg_len: [1, [4, '58']],
            },
            fields: {},
            shadow: false,
            topLevel: false,
            mutation: {
              tagName: 'mutation',
              proccode: 'draw polygon %s sides length %s',
              argumentids: '["arg_sides","arg_len"]',
              warp: 'true',
            },
          },
          p_turn_ring: {
            opcode: 'motion_turnright',
            next: 'p_change_hue',
            parent: 'p_call_poly',
            inputs: { DEGREES: [1, [4, '10']] },
            fields: {},
            shadow: false,
            topLevel: false,
          },
          p_change_hue: {
            opcode: 'data_changevariableby',
            next: null,
            parent: 'p_turn_ring',
            inputs: { VALUE: [1, [4, '3']] },
            fields: { VARIABLE: ['Color Hue', 'var_hue'] },
            shadow: false,
            topLevel: false,
          },
          p_pen_up: {
            opcode: 'pen_penUp',
            next: 'p_play_done',
            parent: 'p_repeat_ring',
            inputs: {},
            fields: {},
            shadow: false,
            topLevel: false,
          },
          p_play_done: {
            opcode: 'sound_play',
            next: null,
            parent: 'p_pen_up',
            inputs: { SOUND_MENU: [1, 'p_snd_menu'] },
            fields: {},
            shadow: false,
            topLevel: false,
          },
          p_snd_menu: {
            opcode: 'sound_sounds_menu',
            next: null,
            parent: 'p_play_done',
            inputs: {},
            fields: { SOUND_MENU: ['Synth Pluck', null] },
            shadow: true,
            topLevel: false,
          },
          // Custom Procedure Definition
          proc_def: {
            opcode: 'procedures_definition',
            next: 'proc_repeat',
            parent: null,
            inputs: { custom_block: [1, 'proc_proto'] },
            fields: {},
            shadow: false,
            topLevel: true,
            x: 380,
            y: 40,
          },
          proc_proto: {
            opcode: 'procedures_prototype',
            next: null,
            parent: 'proc_def',
            inputs: {},
            fields: {},
            shadow: true,
            topLevel: false,
            mutation: {
              tagName: 'mutation',
              proccode: 'draw polygon %s sides length %s',
              argumentids: '["arg_sides","arg_len"]',
              argumentnames: '["sides","length"]',
              argumentdefaults: '["6","50"]',
              warp: 'true',
            },
          },
          proc_repeat: {
            opcode: 'control_repeat',
            next: null,
            parent: 'proc_def',
            inputs: {
              TIMES: [3, 'proc_arg_sides', [4, '6']],
              SUBSTACK: [2, 'proc_move'],
            },
            fields: {},
            shadow: false,
            topLevel: false,
          },
          proc_arg_sides: {
            opcode: 'argument_reporter_string_number',
            next: null,
            parent: 'proc_repeat',
            inputs: {},
            fields: { VALUE: ['sides', null] },
            shadow: false,
            topLevel: false,
          },
          proc_move: {
            opcode: 'motion_movesteps',
            next: 'proc_turn',
            parent: 'proc_repeat',
            inputs: { STEPS: [3, 'proc_arg_len', [4, '50']] },
            fields: {},
            shadow: false,
            topLevel: false,
          },
          proc_arg_len: {
            opcode: 'argument_reporter_string_number',
            next: null,
            parent: 'proc_move',
            inputs: {},
            fields: { VALUE: ['length', null] },
            shadow: false,
            topLevel: false,
          },
          proc_turn: {
            opcode: 'motion_turnright',
            next: null,
            parent: 'proc_move',
            inputs: { DEGREES: [3, 'proc_div', [4, '60']] },
            fields: {},
            shadow: false,
            topLevel: false,
          },
          proc_div: {
            opcode: 'operator_divide',
            next: null,
            parent: 'proc_turn',
            inputs: {
              NUM1: [1, [4, '360']],
              NUM2: [3, 'proc_arg_sides2', [4, '6']],
            },
            fields: {},
            shadow: false,
            topLevel: false,
          },
          proc_arg_sides2: {
            opcode: 'argument_reporter_string_number',
            next: null,
            parent: 'proc_div',
            inputs: {},
            fields: { VALUE: ['sides', null] },
            shadow: false,
            topLevel: false,
          },
        },
      },
    ],
  };

  const zipWriter = new ZipWriter(new BlobWriter('application/zip'), { useWebWorkers: false });
  await zipWriter.add('project.json', new TextReader(JSON.stringify(project, null, 2)));
  await zipWriter.add('bg_grid.svg', new TextReader(GRID_BACKDROP_SVG));
  await zipWriter.add('sp_stylus.svg', new TextReader(PEN_CURSOR_SVG));
  await zipWriter.add('snd_pluck.wav', new Uint8ArrayReader(createSynthWav(523, 784, 0.15, 'triangle')));

  const blob = await zipWriter.close();
  return new File([blob], 'Spiral_Pen_Lab.sb3', { type: 'application/x.scratch.sb3' });
}
