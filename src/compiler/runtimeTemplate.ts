import type { CompilerOptions, GeneratedFile } from './sb3Types';

export function getScratchEngineSource(): string {
  return `/**
 * ScratchTS Runtime Engine
 * Self-contained Scratch 3.0 compatible runtime for TypeScript & React projects.
 * Coordinate system: 480x360 with origin (0, 0) at center; direction 90 = right, 0 = up.
 */

export type ScratchValue = string | number | boolean;
export type ScriptGenerator = Generator<void, void, void>;
export type RotationStyle = 'all around' | 'left-right' | "don't rotate";

export interface CostumeDefinition {
  name: string;
  url: string;
  rotationCenterX: number;
  rotationCenterY: number;
  bitmapResolution?: number;
}

export interface SoundDefinition {
  name: string;
  url: string;
  rate?: number;
  sampleCount?: number;
}

export interface MonitorDefinition {
  id: string;
  label: string;
  targetName: string;
  variableKey: string;
  isList: boolean;
  x: number;
  y: number;
  visible: boolean;
}

export type TriggerSpec =
  | { type: 'greenFlag'; handler: () => ScriptGenerator }
  | { type: 'keyPressed'; key: string; handler: () => ScriptGenerator }
  | { type: 'clicked'; handler: () => ScriptGenerator }
  | { type: 'broadcast'; message: string; handler: () => ScriptGenerator }
  | { type: 'backdropSwitch'; backdrop: string; handler: () => ScriptGenerator }
  | { type: 'cloneStart'; handler: () => ScriptGenerator }
  | { type: 'greaterThan'; menu: string; value: () => number; handler: () => ScriptGenerator };

export function toNumber(val: unknown): number {
  if (typeof val === 'number') return Number.isNaN(val) ? 0 : val;
  if (typeof val === 'boolean') return val ? 1 : 0;
  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (trimmed === '') return 0;
    const n = Number(trimmed);
    return Number.isNaN(n) ? 0 : n;
  }
  return 0;
}

export function toStringVal(val: unknown): string {
  if (val === null || val === undefined) return '';
  if (typeof val === 'boolean') return val ? 'true' : 'false';
  return String(val);
}

export function toBoolean(val: unknown): boolean {
  if (typeof val === 'boolean') return val;
  if (typeof val === 'number') return val !== 0 && !Number.isNaN(val);
  if (typeof val === 'string') {
    const lower = val.trim().toLowerCase();
    return lower !== '' && lower !== '0' && lower !== 'false';
  }
  return false;
}

export function scratchEquals(a: unknown, b: unknown): boolean {
  const strA = toStringVal(a).trim();
  const strB = toStringVal(b).trim();
  const numA = Number(strA);
  const numB = Number(strB);
  if (strA !== '' && strB !== '' && !Number.isNaN(numA) && !Number.isNaN(numB)) {
    return numA === numB;
  }
  return strA.toLowerCase() === strB.toLowerCase();
}

export function scratchCompare(a: unknown, b: unknown): number {
  const strA = toStringVal(a).trim();
  const strB = toStringVal(b).trim();
  const numA = Number(strA);
  const numB = Number(strB);
  if (strA !== '' && strB !== '' && !Number.isNaN(numA) && !Number.isNaN(numB)) {
    return numA - numB;
  }
  const la = strA.toLowerCase();
  const lb = strB.toLowerCase();
  return la < lb ? -1 : la > lb ? 1 : 0;
}

export function scratchRandom(fromVal: unknown, toVal: unknown): number {
  const a = toNumber(fromVal);
  const b = toNumber(toVal);
  const lo = Math.min(a, b);
  const hi = Math.max(a, b);
  const isInt =
    Number.isInteger(a) &&
    Number.isInteger(b) &&
    !String(fromVal).includes('.') &&
    !String(toVal).includes('.');
  if (isInt) {
    return Math.floor(Math.random() * (hi - lo + 1)) + lo;
  }
  return Math.random() * (hi - lo) + lo;
}

export function scratchMod(aVal: unknown, bVal: unknown): number {
  const n = toNumber(aVal);
  const m = toNumber(bVal);
  if (m === 0) return NaN;
  return ((n % m) + m) % m;
}

export function scratchMathOp(op: string, val: unknown): number {
  const n = toNumber(val);
  switch (op) {
    case 'abs': return Math.abs(n);
    case 'floor': return Math.floor(n);
    case 'ceiling': return Math.ceil(n);
    case 'sqrt': return Math.sqrt(n);
    case 'sin': return Math.round(Math.sin((n * Math.PI) / 180) * 1e10) / 1e10;
    case 'cos': return Math.round(Math.cos((n * Math.PI) / 180) * 1e10) / 1e10;
    case 'tan': return Math.round(Math.tan((n * Math.PI) / 180) * 1e10) / 1e10;
    case 'asin': return (Math.asin(n) * 180) / Math.PI;
    case 'acos': return (Math.acos(n) * 180) / Math.PI;
    case 'atan': return (Math.atan(n) * 180) / Math.PI;
    case 'ln': return Math.log(n);
    case 'log': return Math.log10(n);
    case 'e ^': return Math.exp(n);
    case '10 ^': return Math.pow(10, n);
    default: return n;
  }
}

export function scratchCurrent(menu: string): number {
  const now = new Date();
  switch (menu.toLowerCase()) {
    case 'year': return now.getFullYear();
    case 'month': return now.getMonth() + 1;
    case 'date': return now.getDate();
    case 'dayofweek': return now.getDay() + 1;
    case 'hour': return now.getHours();
    case 'minute': return now.getMinutes();
    case 'second': return now.getSeconds();
    default: return 0;
  }
}

export function daysSince2000(): number {
  const epoch = Date.UTC(2000, 0, 1, 0, 0, 0);
  return (Date.now() - epoch) / 86400000;
}

interface ActiveThread {
  target: TargetBase;
  gen: ScriptGenerator;
  done: boolean;
  waitUntilMs?: number;
  waitingFor?: ActiveThread[];
  waitingForAsk?: boolean;
}

export abstract class TargetBase {
  public engine!: ScratchEngine;
  public readonly name: string;
  public readonly isStage: boolean;
  public costumes: CostumeDefinition[] = [];
  public sounds: SoundDefinition[] = [];
  public currentCostume = 0;
  public volume = 100;
  public layerOrder = 0;
  public effects: Record<string, number> = {
    color: 0,
    fisheye: 0,
    whirl: 0,
    pixelate: 0,
    mosaic: 0,
    brightness: 0,
    ghost: 0,
  };
  public triggers: TriggerSpec[] = [];
  public vars: Record<string, ScratchValue> = {};
  public lists: Record<string, ScratchValue[]> = {};

  constructor(name: string, isStage: boolean) {
    this.name = name;
    this.isStage = isStage;
  }

  public get stage(): StageBase {
    return this.engine.stage;
  }

  public get costumeNumber(): number {
    return this.currentCostume + 1;
  }

  public get costumeName(): string {
    return this.costumes[this.currentCostume]?.name ?? '';
  }

  public switchCostume(nameOrIndex: ScratchValue): void {
    if (this.costumes.length === 0) return;
    const asStr = toStringVal(nameOrIndex);
    const byName = this.costumes.findIndex((c) => c.name === asStr);
    if (byName >= 0) {
      this.currentCostume = byName;
      return;
    }
    const idx = Math.floor(toNumber(nameOrIndex)) - 1;
    this.currentCostume = ((idx % this.costumes.length) + this.costumes.length) % this.costumes.length;
  }

  public nextCostume(): void {
    if (this.costumes.length === 0) return;
    this.currentCostume = (this.currentCostume + 1) % this.costumes.length;
  }

  public setEffect(effect: string, value: ScratchValue): void {
    this.effects[effect.toLowerCase()] = toNumber(value);
  }

  public changeEffect(effect: string, delta: ScratchValue): void {
    const key = effect.toLowerCase();
    this.effects[key] = (this.effects[key] ?? 0) + toNumber(delta);
  }

  public clearGraphicEffects(): void {
    for (const key of Object.keys(this.effects)) {
      this.effects[key] = 0;
    }
  }

  public setVolume(v: ScratchValue): void {
    this.volume = Math.max(0, Math.min(100, toNumber(v)));
  }

  public changeVolume(dv: ScratchValue): void {
    this.setVolume(this.volume + toNumber(dv));
  }

  public startSound(nameOrIndex: ScratchValue): void {
    this.engine.playSound(this, nameOrIndex);
  }

  public *playSoundUntilDone(nameOrIndex: ScratchValue): ScriptGenerator {
    const durationMs = this.engine.playSound(this, nameOrIndex);
    if (durationMs > 0) {
      yield* this.wait(durationMs / 1000);
    }
  }

  public stopAllSounds(): void {
    this.engine.stopAllSounds();
  }

  public *wait(seconds: ScratchValue): ScriptGenerator {
    const ms = Math.max(0, toNumber(seconds) * 1000);
    const endAt = performance.now() + ms;
    while (performance.now() < endAt) {
      yield;
    }
  }

  public broadcast(message: ScratchValue): void {
    this.engine.broadcast(toStringVal(message));
  }

  public *broadcastAndWait(message: ScratchValue): ScriptGenerator {
    const threads = this.engine.broadcast(toStringVal(message));
    while (threads.some((t) => !t.done)) {
      yield;
    }
  }

  public *askAndWait(question: ScratchValue): ScriptGenerator {
    this.engine.requestAsk(toStringVal(question));
    while (this.engine.isAsking) {
      yield;
    }
  }

  public get answer(): string {
    return this.engine.answer;
  }

  public get timer(): number {
    return this.engine.getTimer();
  }

  public resetTimer(): void {
    this.engine.resetTimer();
  }

  public keyPressed(key: ScratchValue): boolean {
    return this.engine.isKeyPressed(toStringVal(key));
  }

  public get mouseX(): number {
    return this.engine.mouseX;
  }

  public get mouseY(): number {
    return this.engine.mouseY;
  }

  public get mouseDown(): boolean {
    return this.engine.mouseDown;
  }

  public listItem(list: ScratchValue[], index: ScratchValue): ScratchValue {
    const str = toStringVal(index).toLowerCase();
    if (str === 'last') return list[list.length - 1] ?? '';
    if (str === 'random' || str === 'any') {
      return list.length > 0 ? list[Math.floor(Math.random() * list.length)] : '';
    }
    const i = Math.floor(toNumber(index)) - 1;
    return i >= 0 && i < list.length ? list[i] : '';
  }

  public listDelete(list: ScratchValue[], index: ScratchValue): void {
    const str = toStringVal(index).toLowerCase();
    if (str === 'all') {
      list.length = 0;
      return;
    }
    if (str === 'last') {
      list.pop();
      return;
    }
    const i = Math.floor(toNumber(index)) - 1;
    if (i >= 0 && i < list.length) list.splice(i, 1);
  }

  public listInsert(list: ScratchValue[], index: ScratchValue, item: ScratchValue): void {
    const str = toStringVal(index).toLowerCase();
    if (str === 'last') {
      list.push(item);
      return;
    }
    if (str === 'random' || str === 'any') {
      const i = Math.floor(Math.random() * (list.length + 1));
      list.splice(i, 0, item);
      return;
    }
    const i = Math.max(0, Math.min(list.length, Math.floor(toNumber(index)) - 1));
    list.splice(i, 0, item);
  }

  public listReplace(list: ScratchValue[], index: ScratchValue, item: ScratchValue): void {
    const str = toStringVal(index).toLowerCase();
    const i = str === 'last' ? list.length - 1 : Math.floor(toNumber(index)) - 1;
    if (i >= 0 && i < list.length) list[i] = item;
  }

  public listItemIndex(list: ScratchValue[], item: ScratchValue): number {
    const idx = list.findIndex((entry) => scratchEquals(entry, item));
    return idx >= 0 ? idx + 1 : 0;
  }

  public listContains(list: ScratchValue[], item: ScratchValue): boolean {
    return list.some((entry) => scratchEquals(entry, item));
  }
}

export abstract class StageBase extends TargetBase {
  constructor(name = 'Stage') {
    super(name, true);
  }

  public get backdropNumber(): number {
    return this.costumeNumber;
  }

  public get backdropName(): string {
    return this.costumeName;
  }

  public switchBackdrop(nameOrIndex: ScratchValue): void {
    const str = toStringVal(nameOrIndex).toLowerCase();
    if (str === 'next backdrop') {
      this.nextCostume();
    } else if (str === 'previous backdrop') {
      if (this.costumes.length > 0) {
        this.currentCostume = (this.currentCostume - 1 + this.costumes.length) % this.costumes.length;
      }
    } else if (str === 'random backdrop') {
      if (this.costumes.length > 0) {
        this.currentCostume = Math.floor(Math.random() * this.costumes.length);
      }
    } else {
      this.switchCostume(nameOrIndex);
    }
    this.engine.triggerBackdropSwitch(this.backdropName);
  }
}

export abstract class SpriteBase extends TargetBase {
  public x = 0;
  public y = 0;
  public direction = 90;
  public size = 100;
  public visible = true;
  public draggable = false;
  public rotationStyle: RotationStyle = 'all around';
  public isClone = false;
  public deleted = false;
  public bubbleText = '';
  public bubbleStyle: 'say' | 'think' = 'say';
  public penDown = false;
  public penSize = 1;
  public penColorHue = 66; // Scratch default blue (~240deg)
  public penColorSat = 100;
  public penColorBright = 100;
  public penColorHex: string | null = null;

  constructor(name: string) {
    super(name, false);
  }

  public abstract clone(): SpriteBase;

  protected copyStateTo(clone: SpriteBase): void {
    clone.engine = this.engine;
    clone.x = this.x;
    clone.y = this.y;
    clone.direction = this.direction;
    clone.size = this.size;
    clone.visible = this.visible;
    clone.draggable = this.draggable;
    clone.rotationStyle = this.rotationStyle;
    clone.currentCostume = this.currentCostume;
    clone.volume = this.volume;
    clone.layerOrder = this.layerOrder;
    clone.effects = { ...this.effects };
    clone.vars = { ...this.vars };
    clone.lists = Object.fromEntries(
      Object.entries(this.lists).map(([k, v]) => [k, [...v]])
    );
    clone.penDown = this.penDown;
    clone.penSize = this.penSize;
    clone.penColorHue = this.penColorHue;
    clone.penColorSat = this.penColorSat;
    clone.penColorBright = this.penColorBright;
    clone.penColorHex = this.penColorHex;
    clone.isClone = true;
  }

  public move(steps: ScratchValue): void {
    const d = toNumber(steps);
    const rad = ((90 - this.direction) * Math.PI) / 180;
    this.goto(this.x + Math.cos(rad) * d, this.y + Math.sin(rad) * d);
  }

  public turnRight(degrees: ScratchValue): void {
    this.setDirection(this.direction + toNumber(degrees));
  }

  public turnLeft(degrees: ScratchValue): void {
    this.setDirection(this.direction - toNumber(degrees));
  }

  public setDirection(deg: ScratchValue): void {
    let d = ((toNumber(deg) + 180) % 360 + 360) % 360 - 180;
    if (d === -180) d = 180;
    this.direction = d;
  }

  public goto(xVal: ScratchValue, yVal: ScratchValue): void {
    const prevX = this.x;
    const prevY = this.y;
    const nx = Math.max(-280, Math.min(280, toNumber(xVal)));
    const ny = Math.max(-220, Math.min(220, toNumber(yVal)));
    this.x = nx;
    this.y = ny;
    if (this.penDown) {
      this.engine.drawPenLine(prevX, prevY, nx, ny, this.getPenColorCss(), this.penSize);
    }
  }

  public gotoTarget(target: ScratchValue): void {
    const key = toStringVal(target);
    if (key === '_random_') {
      this.goto(Math.random() * 480 - 240, Math.random() * 360 - 180);
    } else if (key === '_mouse_') {
      this.goto(this.engine.mouseX, this.engine.mouseY);
    } else {
      const other = this.engine.findSprite(key);
      if (other) this.goto(other.x, other.y);
    }
  }

  public *glide(secs: ScratchValue, xVal: ScratchValue, yVal: ScratchValue): ScriptGenerator {
    const duration = Math.max(0, toNumber(secs) * 1000);
    const startX = this.x;
    const startY = this.y;
    const targetX = toNumber(xVal);
    const targetY = toNumber(yVal);
    if (duration === 0) {
      this.goto(targetX, targetY);
      return;
    }
    const startTime = performance.now();
    while (true) {
      const t = Math.min(1, (performance.now() - startTime) / duration);
      this.goto(startX + (targetX - startX) * t, startY + (targetY - startY) * t);
      if (t >= 1) break;
      yield;
    }
  }

  public pointTowards(target: ScratchValue): void {
    const key = toStringVal(target);
    let tx = this.engine.mouseX;
    let ty = this.engine.mouseY;
    if (key !== '_mouse_') {
      const other = this.engine.findSprite(key);
      if (!other) return;
      tx = other.x;
      ty = other.y;
    }
    const rad = Math.atan2(tx - this.x, ty - this.y);
    this.setDirection((rad * 180) / Math.PI);
  }

  public changeX(dx: ScratchValue): void {
    this.goto(this.x + toNumber(dx), this.y);
  }

  public setX(xVal: ScratchValue): void {
    this.goto(xVal, this.y);
  }

  public changeY(dy: ScratchValue): void {
    this.goto(this.x, this.y + toNumber(dy));
  }

  public setY(yVal: ScratchValue): void {
    this.goto(this.x, yVal);
  }

  public ifOnEdgeBounce(): void {
    const rad = ((90 - this.direction) * Math.PI) / 180;
    let dx = Math.cos(rad);
    let dy = Math.sin(rad);
    let bounced = false;
    if (this.x < -225) {
      this.x = -225;
      dx = Math.abs(dx);
      bounced = true;
    } else if (this.x > 225) {
      this.x = 225;
      dx = -Math.abs(dx);
      bounced = true;
    }
    if (this.y < -165) {
      this.y = -165;
      dy = Math.abs(dy);
      bounced = true;
    } else if (this.y > 165) {
      this.y = 165;
      dy = -Math.abs(dy);
      bounced = true;
    }
    if (bounced) {
      this.setDirection(90 - (Math.atan2(dy, dx) * 180) / Math.PI);
    }
  }

  public say(message: ScratchValue): void {
    this.bubbleStyle = 'say';
    this.bubbleText = toStringVal(message);
  }

  public *sayForSecs(message: ScratchValue, secs: ScratchValue): ScriptGenerator {
    const text = toStringVal(message);
    this.say(text);
    yield* this.wait(secs);
    if (this.bubbleText === text) this.bubbleText = '';
  }

  public think(message: ScratchValue): void {
    this.bubbleStyle = 'think';
    this.bubbleText = toStringVal(message);
  }

  public *thinkForSecs(message: ScratchValue, secs: ScratchValue): ScriptGenerator {
    const text = toStringVal(message);
    this.think(text);
    yield* this.wait(secs);
    if (this.bubbleText === text) this.bubbleText = '';
  }

  public setSize(sizeVal: ScratchValue): void {
    this.size = Math.max(5, Math.min(540, toNumber(sizeVal)));
  }

  public changeSize(delta: ScratchValue): void {
    this.setSize(this.size + toNumber(delta));
  }

  public show(): void {
    this.visible = true;
  }

  public hide(): void {
    this.visible = false;
  }

  public createCloneOf(targetName: ScratchValue): void {
    const key = toStringVal(targetName);
    const source = key === '_myself_' ? this : this.engine.findSprite(key);
    if (source) {
      this.engine.spawnClone(source);
    }
  }

  public deleteThisClone(): void {
    if (!this.isClone) return;
    this.deleted = true;
    this.engine.removeClone(this);
  }

  public touching(target: ScratchValue): boolean {
    return this.engine.isTouching(this, toStringVal(target));
  }

  public distanceTo(target: ScratchValue): number {
    const key = toStringVal(target);
    let tx = this.engine.mouseX;
    let ty = this.engine.mouseY;
    if (key !== '_mouse_') {
      const other = this.engine.findSprite(key);
      if (!other) return 10000;
      tx = other.x;
      ty = other.y;
    }
    return Math.hypot(tx - this.x, ty - this.y);
  }

  public setPenDown(down: boolean): void {
    this.penDown = down;
    if (down) {
      this.engine.drawPenLine(this.x, this.y, this.x + 0.01, this.y, this.getPenColorCss(), this.penSize);
    }
  }

  public setPenColorHex(hex: ScratchValue): void {
    this.penColorHex = toStringVal(hex);
  }

  public setPenColorParam(param: ScratchValue, value: ScratchValue): void {
    this.penColorHex = null;
    const p = toStringVal(param).toLowerCase();
    const v = toNumber(value);
    if (p === 'color') this.penColorHue = ((v % 100) + 100) % 100;
    else if (p === 'saturation') this.penColorSat = Math.max(0, Math.min(100, v));
    else if (p === 'brightness') this.penColorBright = Math.max(0, Math.min(100, v));
  }

  public changePenColorParam(param: ScratchValue, delta: ScratchValue): void {
    const p = toStringVal(param).toLowerCase();
    const d = toNumber(delta);
    if (p === 'color') this.setPenColorParam('color', this.penColorHue + d);
    else if (p === 'saturation') this.setPenColorParam('saturation', this.penColorSat + d);
    else if (p === 'brightness') this.setPenColorParam('brightness', this.penColorBright + d);
  }

  public getPenColorCss(): string {
    if (this.penColorHex) return this.penColorHex;
    const h = Math.round((this.penColorHue / 100) * 360);
    const s = Math.round(this.penColorSat);
    const l = Math.round(this.penColorBright * 0.5);
    return \`hsl(\${h}, \${s}%, \${l}%)\`;
  }
}

export class ScratchEngine {
  public readonly stage: StageBase;
  public readonly sprites: SpriteBase[];
  public readonly monitors: MonitorDefinition[];
  public turboMode = false;
  public mouseX = 0;
  public mouseY = 0;
  public mouseDown = false;
  public answer = '';
  public isAsking = false;
  public askPrompt = '';

  private canvas: HTMLCanvasElement | null = null;
  private ctx: CanvasRenderingContext2D | null = null;
  private penCanvas: HTMLCanvasElement;
  private penCtx: CanvasRenderingContext2D | null;
  private threads: ActiveThread[] = [];
  private pressedKeys = new Set<string>();
  private imageCache = new Map<string, HTMLImageElement>();
  private audioCache = new Map<string, HTMLAudioElement>();
  private activeAudios = new Set<HTMLAudioElement>();
  private timerStart = performance.now();
  private rafId: number | null = null;
  private lastTickMs = 0;
  private onStateUpdate?: () => void;

  constructor(stage: StageBase, sprites: SpriteBase[], monitors: MonitorDefinition[] = []) {
    this.stage = stage;
    this.sprites = sprites;
    this.monitors = monitors;
    this.stage.engine = this;
    for (const s of this.sprites) {
      s.engine = this;
    }

    this.penCanvas = document.createElement('canvas');
    this.penCanvas.width = 480;
    this.penCanvas.height = 360;
    this.penCtx = this.penCanvas.getContext('2d');
  }

  public mount(canvas: HTMLCanvasElement, onStateUpdate?: () => void): () => void {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.onStateUpdate = onStateUpdate;
    this.preloadAssets();

    const updateMouse = (e: MouseEvent) => {
      const rect = canvas.getBoundingClientRect();
      const nx = ((e.clientX - rect.left) / rect.width) * 480 - 240;
      const ny = 180 - ((e.clientY - rect.top) / rect.height) * 360;
      this.mouseX = Math.max(-240, Math.min(240, nx));
      this.mouseY = Math.max(-180, Math.min(180, ny));
    };

    const onMouseDown = (e: MouseEvent) => {
      updateMouse(e);
      this.mouseDown = true;
      this.handleClick();
    };
    const onMouseUp = () => {
      this.mouseDown = false;
    };
    const onKeyDown = (e: KeyboardEvent) => {
      const k = this.normalizeKey(e.key);
      if (['up arrow', 'down arrow', 'left arrow', 'right arrow', 'space'].includes(k)) {
        if (document.activeElement?.tagName !== 'INPUT') e.preventDefault();
      }
      if (!this.pressedKeys.has(k)) {
        this.pressedKeys.add(k);
        this.triggerKeyPressed(k);
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      this.pressedKeys.delete(this.normalizeKey(e.key));
    };

    canvas.addEventListener('mousemove', updateMouse);
    canvas.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mouseup', onMouseUp);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);

    this.render();
    this.loop(performance.now());

    return () => {
      if (this.rafId !== null) cancelAnimationFrame(this.rafId);
      canvas.removeEventListener('mousemove', updateMouse);
      canvas.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mouseup', onMouseUp);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      this.stopAll();
    };
  }

  private preloadAssets(): void {
    const allTargets: TargetBase[] = [this.stage, ...this.sprites];
    for (const target of allTargets) {
      for (const c of target.costumes) {
        if (!this.imageCache.has(c.url)) {
          const img = new Image();
          img.src = c.url;
          this.imageCache.set(c.url, img);
        }
      }
    }
  }

  public greenFlag(): void {
    this.stopAll();
    this.clearPen();
    this.resetTimer();
    for (const target of [this.stage, ...this.sprites]) {
      for (const trigger of target.triggers) {
        if (trigger.type === 'greenFlag') {
          this.startThread(target, trigger.handler());
        }
      }
    }
    this.onStateUpdate?.();
  }

  public stopAll(): void {
    this.threads = [];
    this.isAsking = false;
    this.askPrompt = '';
    this.stopAllSounds();
    // Remove clones
    for (let i = this.sprites.length - 1; i >= 0; i--) {
      if (this.sprites[i].isClone) {
        this.sprites.splice(i, 1);
      } else {
        this.sprites[i].bubbleText = '';
      }
    }
    this.onStateUpdate?.();
  }

  public stopOtherScripts(target: TargetBase, currentGen: ScriptGenerator): void {
    this.threads = this.threads.filter((t) => t.target !== target || t.gen === currentGen);
  }

  public requestAsk(question: string): void {
    this.askPrompt = question;
    this.isAsking = true;
    this.onStateUpdate?.();
  }

  public submitAnswer(value: string): void {
    this.answer = value;
    this.isAsking = false;
    this.askPrompt = '';
    this.onStateUpdate?.();
  }

  public startThread(target: TargetBase, gen: ScriptGenerator): ActiveThread {
    const thread: ActiveThread = { target, gen, done: false };
    this.threads.push(thread);
    return thread;
  }

  public broadcast(message: string): ActiveThread[] {
    const started: ActiveThread[] = [];
    const targetMsg = message.toLowerCase();
    for (const target of [this.stage, ...this.sprites]) {
      for (const trigger of target.triggers) {
        if (trigger.type === 'broadcast' && trigger.message.toLowerCase() === targetMsg) {
          started.push(this.startThread(target, trigger.handler()));
        }
      }
    }
    return started;
  }

  public triggerBackdropSwitch(backdropName: string): void {
    const lower = backdropName.toLowerCase();
    for (const target of [this.stage, ...this.sprites]) {
      for (const trigger of target.triggers) {
        if (trigger.type === 'backdropSwitch' && trigger.backdrop.toLowerCase() === lower) {
          this.startThread(target, trigger.handler());
        }
      }
    }
  }

  private triggerKeyPressed(key: string): void {
    for (const target of [this.stage, ...this.sprites]) {
      for (const trigger of target.triggers) {
        if (trigger.type === 'keyPressed' && (trigger.key === 'any' || trigger.key === key)) {
          this.startThread(target, trigger.handler());
        }
      }
    }
  }

  private handleClick(): void {
    const sorted = [...this.sprites].sort((a, b) => b.layerOrder - a.layerOrder);
    for (const sprite of sorted) {
      if (!sprite.visible) continue;
      if (Math.hypot(sprite.x - this.mouseX, sprite.y - this.mouseY) <= 32 * (sprite.size / 100)) {
        for (const trigger of sprite.triggers) {
          if (trigger.type === 'clicked') this.startThread(sprite, trigger.handler());
        }
        return;
      }
    }
    for (const trigger of this.stage.triggers) {
      if (trigger.type === 'clicked') this.startThread(this.stage, trigger.handler());
    }
  }

  public spawnClone(source: SpriteBase): void {
    const cloneCount = this.sprites.filter((s) => s.isClone).length;
    if (cloneCount >= 300) return;
    const cloned = source.clone();
    this.sprites.push(cloned);
    for (const trigger of cloned.triggers) {
      if (trigger.type === 'cloneStart') {
        this.startThread(cloned, trigger.handler());
      }
    }
  }

  public removeClone(clone: SpriteBase): void {
    const idx = this.sprites.indexOf(clone);
    if (idx >= 0) this.sprites.splice(idx, 1);
    this.threads = this.threads.filter((t) => t.target !== clone);
  }

  public findSprite(name: string): SpriteBase | undefined {
    return this.sprites.find((s) => !s.isClone && s.name === name);
  }

  public getPropertyOf(targetName: ScratchValue, property: string): ScratchValue {
    const key = toStringVal(targetName);
    const target: TargetBase | undefined =
      key === '_stage_' || key === this.stage.name ? this.stage : this.findSprite(key);
    if (!target) return 0;
    if (target instanceof SpriteBase) {
      switch (property) {
        case 'x position': return target.x;
        case 'y position': return target.y;
        case 'direction': return target.direction;
        case 'costume #': return target.costumeNumber;
        case 'costume name': return target.costumeName;
        case 'size': return target.size;
        case 'volume': return target.volume;
      }
    } else if (target instanceof StageBase) {
      switch (property) {
        case 'backdrop #': return target.backdropNumber;
        case 'backdrop name': return target.backdropName;
        case 'volume': return target.volume;
      }
    }
    return target.vars[property] ?? 0;
  }

  public isTouching(sprite: SpriteBase, targetName: string): boolean {
    if (!sprite.visible) return false;
    const r1 = 22 * (sprite.size / 100);
    if (targetName === '_mouse_') {
      return Math.hypot(sprite.x - this.mouseX, sprite.y - this.mouseY) <= r1;
    }
    if (targetName === '_edge_') {
      return sprite.x - r1 <= -240 || sprite.x + r1 >= 240 || sprite.y - r1 <= -180 || sprite.y + r1 >= 180;
    }
    for (const other of this.sprites) {
      if (other === sprite || !other.visible || other.name !== targetName) continue;
      const r2 = 22 * (other.size / 100);
      if (Math.hypot(sprite.x - other.x, sprite.y - other.y) <= r1 + r2) {
        return true;
      }
    }
    return false;
  }

  public clearPen(): void {
    this.penCtx?.clearRect(0, 0, 480, 360);
  }

  public stampSprite(sprite: SpriteBase): void {
    if (!this.penCtx) return;
    this.drawSpriteOnContext(this.penCtx, sprite);
  }

  public drawPenLine(x1: number, y1: number, x2: number, y2: number, color: string, size: number): void {
    if (!this.penCtx) return;
    this.penCtx.save();
    this.penCtx.strokeStyle = color;
    this.penCtx.lineWidth = Math.max(1, size);
    this.penCtx.lineCap = 'round';
    this.penCtx.beginPath();
    this.penCtx.moveTo(x1 + 240, 180 - y1);
    this.penCtx.lineTo(x2 + 240, 180 - y2);
    this.penCtx.stroke();
    this.penCtx.restore();
  }

  public playSound(target: TargetBase, nameOrIndex: ScratchValue): number {
    const str = toStringVal(nameOrIndex);
    let def = target.sounds.find((s) => s.name === str);
    if (!def) {
      const idx = Math.floor(toNumber(nameOrIndex)) - 1;
      if (idx >= 0 && idx < target.sounds.length) def = target.sounds[idx];
    }
    if (!def) return 0;

    try {
      const audio = new Audio(def.url);
      audio.volume = Math.max(0, Math.min(1, target.volume / 100));
      this.activeAudios.add(audio);
      audio.addEventListener('ended', () => this.activeAudios.delete(audio));
      audio.play().catch(() => {});
      return def.sampleCount && def.rate ? (def.sampleCount / def.rate) * 1000 : 400;
    } catch {
      return 0;
    }
  }

  public stopAllSounds(): void {
    for (const audio of this.activeAudios) {
      audio.pause();
      audio.currentTime = 0;
    }
    this.activeAudios.clear();
  }

  public getTimer(): number {
    return (performance.now() - this.timerStart) / 1000;
  }

  public resetTimer(): void {
    this.timerStart = performance.now();
  }

  public isKeyPressed(key: string): boolean {
    const k = key.toLowerCase();
    if (k === 'any') return this.pressedKeys.size > 0;
    return this.pressedKeys.has(k);
  }

  private normalizeKey(key: string): string {
    if (key === ' ') return 'space';
    if (key === 'ArrowUp') return 'up arrow';
    if (key === 'ArrowDown') return 'down arrow';
    if (key === 'ArrowLeft') return 'left arrow';
    if (key === 'ArrowRight') return 'right arrow';
    if (key === 'Enter') return 'enter';
    return key.toLowerCase();
  }

  private loop = (now: number) => {
    this.rafId = requestAnimationFrame(this.loop);
    const stepInterval = this.turboMode ? 4 : 33;
    if (now - this.lastTickMs < stepInterval) return;
    this.lastTickMs = now;

    const iterations = this.turboMode ? 8 : 1;
    for (let step = 0; step < iterations; step++) {
      this.stepThreads();
    }
    this.render();
    this.onStateUpdate?.();
  };

  private stepThreads(): void {
    const active = [...this.threads];
    for (const thread of active) {
      if (thread.done) continue;
      if (thread.target instanceof SpriteBase && thread.target.deleted) {
        thread.done = true;
        continue;
      }
      try {
        const res = thread.gen.next();
        if (res.done) thread.done = true;
      } catch (err) {
        console.error('Scratch script runtime error:', err);
        thread.done = true;
      }
    }
    this.threads = this.threads.filter((t) => !t.done);
  }

  private render(): void {
    const ctx = this.ctx;
    if (!ctx) return;

    ctx.clearRect(0, 0, 480, 360);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, 480, 360);

    // Draw Stage backdrop
    const backdrop = this.stage.costumes[this.stage.currentCostume];
    if (backdrop) {
      const img = this.imageCache.get(backdrop.url);
      if (img && img.complete && img.naturalWidth > 0) {
        ctx.drawImage(img, 0, 0, 480, 360);
      }
    }

    // Draw Pen Layer
    ctx.drawImage(this.penCanvas, 0, 0);

    // Draw Sprites sorted by layerOrder
    const sorted = [...this.sprites].sort((a, b) => a.layerOrder - b.layerOrder);
    for (const sprite of sorted) {
      if (!sprite.visible) continue;
      this.drawSpriteOnContext(ctx, sprite);
    }

    // Draw Speech/Thought Bubbles
    for (const sprite of sorted) {
      if (!sprite.visible || !sprite.bubbleText) continue;
      this.drawBubble(ctx, sprite);
    }
  }

  private drawSpriteOnContext(ctx: CanvasRenderingContext2D, sprite: SpriteBase): void {
    const costume = sprite.costumes[sprite.currentCostume];
    if (!costume) return;
    const img = this.imageCache.get(costume.url);
    if (!img || !img.complete || img.naturalWidth === 0) return;

    ctx.save();
    const cx = sprite.x + 240;
    const cy = 180 - sprite.y;
    ctx.translate(cx, cy);

    const scale = sprite.size / 100;
    const res = costume.bitmapResolution ?? 1;

    if (sprite.rotationStyle === 'all around') {
      ctx.rotate(((sprite.direction - 90) * Math.PI) / 180);
      ctx.scale(scale / res, scale / res);
    } else if (sprite.rotationStyle === 'left-right') {
      const flipX = sprite.direction < 0 ? -1 : 1;
      ctx.scale((scale * flipX) / res, scale / res);
    } else {
      ctx.scale(scale / res, scale / res);
    }

    const ghost = Math.max(0, Math.min(100, sprite.effects.ghost ?? 0));
    ctx.globalAlpha = 1 - ghost / 100;
    ctx.drawImage(img, -costume.rotationCenterX, -costume.rotationCenterY);
    ctx.restore();
  }

  private drawBubble(ctx: CanvasRenderingContext2D, sprite: SpriteBase): void {
    const text = sprite.bubbleText;
    ctx.save();
    ctx.font = '600 12px system-ui, sans-serif';
    const paddingX = 10;
    const metrics = ctx.measureText(text);
    const width = Math.min(200, metrics.width + paddingX * 2);
    const height = 28;
    const bx = Math.max(8, Math.min(472 - width, sprite.x + 240 - width / 2));
    const by = Math.max(8, 180 - sprite.y - 54);

    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(bx, by, width, height, 8);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#0f172a';
    ctx.fillText(text, bx + paddingX, by + 18, width - paddingX * 2);
    ctx.restore();
  }
}
`;
}

export function getExportAppTsxSource(projectTitle: string): string {
  const safeTitle = JSON.stringify(projectTitle);
  return `import { useEffect, useRef, useState } from 'react';
import { createScratchProject } from './project';
import type { ScratchEngine } from './runtime/ScratchEngine';

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<ScratchEngine | null>(null);
  const [turbo, setTurbo] = useState(false);
  const [askInput, setAskInput] = useState('');
  const [, setTick] = useState(0);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const engine = createScratchProject();
    engineRef.current = engine;
    const unmount = engine.mount(canvas, () => {
      setTick((t) => (t + 1) % 100000);
    });
    return () => {
      unmount();
      engineRef.current = null;
    };
  }, []);

  const engine = engineRef.current;

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col items-center justify-center p-6">
      <div className="w-full max-w-[560px]">
        <div className="flex items-center justify-between mb-3">
          <h1 className="text-base font-semibold tracking-tight">{${safeTitle}}</h1>
          <div className="flex items-center gap-2">
            <button
              onClick={() => engineRef.current?.greenFlag()}
              className="px-3 py-1.5 text-xs font-medium rounded-md bg-emerald-600 hover:bg-emerald-500 text-white"
            >
              Green Flag
            </button>
            <button
              onClick={() => engineRef.current?.stopAll()}
              className="px-3 py-1.5 text-xs font-medium rounded-md bg-rose-600 hover:bg-rose-500 text-white"
            >
              Stop
            </button>
            <button
              onClick={() => {
                const next = !turbo;
                setTurbo(next);
                if (engineRef.current) engineRef.current.turboMode = next;
              }}
              className={\`px-3 py-1.5 text-xs font-medium rounded-md border \${
                turbo
                  ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                  : 'border-slate-700 text-slate-300 hover:text-white'
              }\`}
            >
              {turbo ? 'Turbo: On' : 'Turbo: Off'}
            </button>
          </div>
        </div>

        <div className="relative rounded-lg overflow-hidden border border-slate-800 bg-white shadow-xl aspect-[4/3]">
          <canvas ref={canvasRef} width={480} height={360} className="w-full h-full block" />

          {engine?.monitors
            .filter((m) => m.visible && !m.isList)
            .map((m) => {
              const target =
                m.targetName === engine.stage.name
                  ? engine.stage
                  : engine.sprites.find((s) => !s.isClone && s.name === m.targetName);
              const val = target ? target.vars[m.variableKey] : '';
              return (
                <div
                  key={m.id}
                  style={{ left: \`\${(m.x / 480) * 100}%\`, top: \`\${(m.y / 360) * 100}%\` }}
                  className="absolute pointer-events-none flex items-center gap-2 bg-slate-900/85 text-white text-xs px-2 py-1 rounded border border-slate-700"
                >
                  <span className="text-slate-300">{m.label}</span>
                  <span className="font-mono font-semibold text-amber-300">{String(val ?? 0)}</span>
                </div>
              );
            })}

          {engine?.isAsking && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                engine.submitAnswer(askInput);
                setAskInput('');
              }}
              className="absolute inset-x-3 bottom-3 bg-white text-slate-900 p-2.5 rounded-lg border border-slate-300 shadow-lg flex flex-col gap-2"
            >
              <label className="text-xs font-medium text-slate-700">{engine.askPrompt}</label>
              <div className="flex gap-2">
                <input
                  value={askInput}
                  onChange={(e) => setAskInput(e.target.value)}
                  className="flex-1 text-xs px-2.5 py-1.5 border border-slate-300 rounded focus:outline-none focus:border-blue-600"
                  autoFocus
                />
                <button
                  type="submit"
                  className="px-3 py-1.5 text-xs font-medium bg-blue-600 text-white rounded hover:bg-blue-500"
                >
                  Submit
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
`;
}

export function getExportScaffoldFiles(
  projectTitle: string,
  options: CompilerOptions
): GeneratedFile[] {
  const pkgSlug =
    projectTitle
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'scratch-ts-project';

  const makeFile = (
    path: string,
    language: GeneratedFile['language'],
    category: GeneratedFile['category'],
    content: string
  ): GeneratedFile => ({
    path,
    language,
    category,
    content,
    sizeBytes: new TextEncoder().encode(content).length,
  });

  const files: GeneratedFile[] = [];

  if (options.targetTemplate === 'ai-studio-react') {
    files.push(
      makeFile(
        'package.json',
        'json',
        'config',
        JSON.stringify(
          {
            name: pkgSlug,
            private: true,
            version: '1.0.0',
            type: 'module',
            scripts: {
              dev: 'vite --port=3000 --host=0.0.0.0',
              build: 'vite build',
              preview: 'vite preview',
              lint: 'tsc --noEmit',
            },
            dependencies: {
              react: '^19.0.1',
              'react-dom': '^19.0.1',
            },
            devDependencies: {
              '@tailwindcss/vite': '^4.1.0',
              '@types/react': '^19.0.1',
              '@types/react-dom': '^19.0.1',
              '@vitejs/plugin-react': '^4.3.4',
              tailwindcss: '^4.1.0',
              typescript: '^5.7.3',
              vite: '^6.1.0',
            },
          },
          null,
          2
        ) + '\n'
      ),
      makeFile(
        'index.html',
        'html',
        'config',
        `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${projectTitle.replace(/[<>&"]/g, '')}</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>
`
      ),
      makeFile(
        'tsconfig.json',
        'json',
        'config',
        JSON.stringify(
          {
            compilerOptions: {
              target: 'ES2022',
              module: 'ESNext',
              lib: ['ES2022', 'DOM', 'DOM.Iterable'],
              moduleResolution: 'bundler',
              jsx: 'react-jsx',
              strict: options.strictTypes,
              skipLibCheck: true,
              noEmit: true,
            },
            include: ['src'],
          },
          null,
          2
        ) + '\n'
      ),
      makeFile(
        'vite.config.ts',
        'typescript',
        'config',
        `import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
});
`
      ),
      makeFile(
        'src/index.css',
        'css',
        'app',
        `@import "tailwindcss";\n`
      ),
      makeFile(
        'src/main.tsx',
        'tsx',
        'app',
        `import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
`
      ),
      makeFile('src/App.tsx', 'tsx', 'app', getExportAppTsxSource(projectTitle))
    );
  } else {
    files.push(
      makeFile(
        'package.json',
        'json',
        'config',
        JSON.stringify(
          {
            name: pkgSlug,
            private: true,
            version: '1.0.0',
            type: 'module',
            scripts: {
              dev: 'vite --port=3000',
              build: 'vite build',
              typecheck: 'tsc --noEmit',
            },
            devDependencies: {
              typescript: '^5.7.3',
              vite: '^6.1.0',
            },
          },
          null,
          2
        ) + '\n'
      ),
      makeFile(
        'index.html',
        'html',
        'config',
        `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${projectTitle.replace(/[<>&"]/g, '')}</title>
  </head>
  <body style="margin:0;background:#0f172a;display:grid;place-items:center;min-height:100vh;">
    <canvas id="stage" width="480" height="360" style="background:#fff;border-radius:8px;max-width:95vw;"></canvas>
    <script type="module" src="/src/main.ts"></script>
  </body>
</html>
`
      ),
      makeFile(
        'tsconfig.json',
        'json',
        'config',
        JSON.stringify(
          {
            compilerOptions: {
              target: 'ES2022',
              module: 'ESNext',
              lib: ['ES2022', 'DOM', 'DOM.Iterable'],
              moduleResolution: 'bundler',
              strict: options.strictTypes,
              skipLibCheck: true,
              noEmit: true,
            },
            include: ['src'],
          },
          null,
          2
        ) + '\n'
      ),
      makeFile(
        'src/main.ts',
        'typescript',
        'app',
        `import { createScratchProject } from './project';

const canvas = document.getElementById('stage') as HTMLCanvasElement;
const engine = createScratchProject();
engine.mount(canvas);
engine.greenFlag();
`
      )
    );
  }

  files.push(
    makeFile('src/runtime/ScratchEngine.ts', 'typescript', 'runtime', getScratchEngineSource())
  );

  return files;
}
