import { resolveMd5Ext } from '../compiler/sb3Loader';
import type {
  ParsedSb3Archive,
  Sb3Block,
  Sb3Costume,
  Sb3Input,
  Sb3Primitive,
  Sb3Sound,
  Sb3Target,
} from '../compiler/sb3Types';

type ScratchVal = string | number | boolean;

function isBlock(v: unknown): v is Sb3Block {
  return typeof v === 'object' && v !== null && !Array.isArray(v) && 'opcode' in v;
}

function toNum(v: unknown): number {
  if (typeof v === 'number') return Number.isNaN(v) ? 0 : v;
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (typeof v === 'string') {
    const t = v.trim();
    if (!t) return 0;
    const n = Number(t);
    return Number.isNaN(n) ? 0 : n;
  }
  return 0;
}

function toStr(v: unknown): string {
  if (v === null || v === undefined) return '';
  if (typeof v === 'boolean') return v ? 'true' : 'false';
  return String(v);
}

function toBool(v: unknown): boolean {
  if (typeof v === 'boolean') return v;
  if (typeof v === 'number') return v !== 0 && !Number.isNaN(v);
  if (typeof v === 'string') {
    const l = v.trim().toLowerCase();
    return l !== '' && l !== '0' && l !== 'false';
  }
  return false;
}

function eqVal(a: unknown, b: unknown): boolean {
  const sa = toStr(a).trim();
  const sb = toStr(b).trim();
  const na = Number(sa);
  const nb = Number(sb);
  if (sa !== '' && sb !== '' && !Number.isNaN(na) && !Number.isNaN(nb)) return na === nb;
  return sa.toLowerCase() === sb.toLowerCase();
}

function cmpVal(a: unknown, b: unknown): number {
  const sa = toStr(a).trim();
  const sb = toStr(b).trim();
  const na = Number(sa);
  const nb = Number(sb);
  if (sa !== '' && sb !== '' && !Number.isNaN(na) && !Number.isNaN(nb)) return na - nb;
  const la = sa.toLowerCase();
  const lb = sb.toLowerCase();
  return la < lb ? -1 : la > lb ? 1 : 0;
}

export interface RuntimeSpriteSnapshot {
  name: string;
  isStage: boolean;
  isClone: boolean;
  x: number;
  y: number;
  direction: number;
  size: number;
  visible: boolean;
  costumeName: string;
  layerOrder: number;
}

export interface RuntimeMonitorSnapshot {
  id: string;
  label: string;
  value: string;
  isList: boolean;
  items?: string[];
  x: number;
  y: number;
  visible: boolean;
}

export interface StageSnapshot {
  running: boolean;
  activeThreads: number;
  cloneCount: number;
  isAsking: boolean;
  askPrompt: string;
  sprites: RuntimeSpriteSnapshot[];
  monitors: RuntimeMonitorSnapshot[];
}

interface RuntimeTarget {
  source: Sb3Target;
  name: string;
  isStage: boolean;
  isClone: boolean;
  deleted: boolean;
  x: number;
  y: number;
  direction: number;
  size: number;
  visible: boolean;
  rotationStyle: string;
  currentCostume: number;
  volume: number;
  layerOrder: number;
  bubbleText: string;
  bubbleStyle: 'say' | 'think';
  effects: Record<string, number>;
  vars: Map<string, ScratchVal>; // keyed by id AND name fallback
  varNameToId: Map<string, string>;
  lists: Map<string, ScratchVal[]>;
  listNameToId: Map<string, string>;
  penDown: boolean;
  penSize: number;
  penHue: number;
  penSat: number;
  penBright: number;
  penHex: string | null;
  procedures: Map<string, { defId: string; argIds: string[]; argNames: string[]; warp: boolean }>;
}

interface ExecThread {
  target: RuntimeTarget;
  gen: Generator<void, void, void>;
  done: boolean;
}

export class LiveStageRunner {
  private archive: ParsedSb3Archive;
  private canvas: HTMLCanvasElement | null = null;
  private ctx: CanvasRenderingContext2D | null = null;
  private penCanvas: HTMLCanvasElement;
  private penCtx: CanvasRenderingContext2D | null;
  private stage!: RuntimeTarget;
  private targets: RuntimeTarget[] = [];
  private threads: ExecThread[] = [];
  private images = new Map<string, HTMLImageElement>();
  private activeAudios = new Set<HTMLAudioElement>();
  private pressedKeys = new Set<string>();
  private mouseX = 0;
  private mouseY = 0;
  private mouseDown = false;
  private timerStart = performance.now();
  private rafId: number | null = null;
  private lastTick = 0;
  private running = false;
  private disposed = false;

  public turboMode = false;
  public isAsking = false;
  public askPrompt = '';
  public answer = '';

  private onSnapshot?: (snap: StageSnapshot) => void;

  constructor(archive: ParsedSb3Archive) {
    this.archive = archive;
    this.penCanvas = document.createElement('canvas');
    this.penCanvas.width = 480;
    this.penCanvas.height = 360;
    this.penCtx = this.penCanvas.getContext('2d');
    this.initTargets();
  }

  private createRuntimeTarget(src: Sb3Target, isClone = false): RuntimeTarget {
    const vars = new Map<string, ScratchVal>();
    const varNameToId = new Map<string, string>();
    for (const [id, [name, val]] of Object.entries(src.variables ?? {})) {
      vars.set(id, val);
      varNameToId.set(name, id);
    }

    const lists = new Map<string, ScratchVal[]>();
    const listNameToId = new Map<string, string>();
    for (const [id, [name, items]] of Object.entries(src.lists ?? {})) {
      lists.set(id, [...(items ?? [])]);
      listNameToId.set(name, id);
    }

    const procedures = new Map<string, { defId: string; argIds: string[]; argNames: string[]; warp: boolean }>();
    for (const [id, raw] of Object.entries(src.blocks ?? {})) {
      if (!isBlock(raw) || raw.opcode !== 'procedures_definition') continue;
      const protoId = typeof raw.inputs?.custom_block?.[1] === 'string' ? raw.inputs.custom_block[1] : null;
      const proto = protoId ? src.blocks[protoId] : null;
      if (isBlock(proto) && proto.mutation?.proccode) {
        let argIds: string[] = [];
        let argNames: string[] = [];
        try { argIds = JSON.parse(proto.mutation.argumentids ?? '[]'); } catch { argIds = []; }
        try { argNames = JSON.parse(proto.mutation.argumentnames ?? '[]'); } catch { argNames = []; }
        procedures.set(proto.mutation.proccode, {
          defId: id,
          argIds,
          argNames,
          warp: proto.mutation.warp === true || proto.mutation.warp === 'true',
        });
      }
    }

    return {
      source: src,
      name: src.name,
      isStage: src.isStage,
      isClone,
      deleted: false,
      x: src.x ?? 0,
      y: src.y ?? 0,
      direction: src.direction ?? 90,
      size: src.size ?? 100,
      visible: src.visible ?? true,
      rotationStyle: src.rotationStyle ?? 'all around',
      currentCostume: src.currentCostume ?? 0,
      volume: src.volume ?? 100,
      layerOrder: src.layerOrder ?? 0,
      bubbleText: '',
      bubbleStyle: 'say',
      effects: { color: 0, ghost: 0, brightness: 0 },
      vars,
      varNameToId,
      lists,
      listNameToId,
      penDown: false,
      penSize: 1,
      penHue: 66,
      penSat: 100,
      penBright: 100,
      penHex: null,
      procedures,
    };
  }

  private initTargets(): void {
    this.targets = this.archive.project.targets.map((t) => this.createRuntimeTarget(t, false));
    this.stage = this.targets.find((t) => t.isStage) ?? this.targets[0];
  }

  public mount(canvas: HTMLCanvasElement, onSnapshot?: (snap: StageSnapshot) => void): () => void {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.onSnapshot = onSnapshot;
    this.loadVisibleCostumes();

    const updateMouse = (e: MouseEvent) => {
      const rect = canvas.getBoundingClientRect();
      this.mouseX = Math.max(-240, Math.min(240, ((e.clientX - rect.left) / rect.width) * 480 - 240));
      this.mouseY = Math.max(-180, Math.min(180, 180 - ((e.clientY - rect.top) / rect.height) * 360));
    };

    const onMouseDown = (e: MouseEvent) => {
      updateMouse(e);
      this.mouseDown = true;
      this.handleStageClick();
    };
    const onMouseUp = () => {
      this.mouseDown = false;
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (document.activeElement?.tagName === 'INPUT' || document.activeElement?.tagName === 'TEXTAREA') return;
      const k = this.normalizeKey(e.key);
      if (['up arrow', 'down arrow', 'left arrow', 'right arrow', 'space'].includes(k)) {
        e.preventDefault();
      }
      if (!this.pressedKeys.has(k)) {
        this.pressedKeys.add(k);
        this.triggerHat('event_whenkeypressed', (blk) => {
          const opt = String(blk.fields?.KEY_OPTION?.[0] ?? '').toLowerCase();
          return opt === 'any' || opt === k;
        });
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
    this.emitSnapshot();
    this.loop(performance.now());

    return () => {
      this.disposed = true;
      if (this.rafId !== null) cancelAnimationFrame(this.rafId);
      canvas.removeEventListener('mousemove', updateMouse);
      canvas.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mouseup', onMouseUp);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      this.stopAll();
    };
  }

  private async ensureCostumeImage(costume: Sb3Costume): Promise<void> {
    const md5ext = resolveMd5Ext(costume);
    if (this.images.has(md5ext)) return;
    const url = await this.archive.getAssetObjectUrl(md5ext);
    if (!url || this.disposed) return;
    const img = new Image();
    img.onload = () => {
      if (!this.disposed) this.render();
    };
    img.src = url;
    this.images.set(md5ext, img);
  }

  private loadVisibleCostumes(): void {
    for (const t of this.targets) {
      for (const c of t.source.costumes ?? []) {
        void this.ensureCostumeImage(c);
      }
    }
  }

  public greenFlag(): void {
    this.stopAll();
    this.initTargets();
    this.penCtx?.clearRect(0, 0, 480, 360);
    this.timerStart = performance.now();
    this.running = true;
    this.triggerHat('event_whenflagclicked');
    this.render();
    this.emitSnapshot();
  }

  public stopAll(): void {
    this.running = false;
    this.threads = [];
    this.isAsking = false;
    this.askPrompt = '';
    this.stopAllSounds();
    this.targets = this.targets.filter((t) => !t.isClone);
    for (const t of this.targets) {
      t.bubbleText = '';
    }
    this.render();
    this.emitSnapshot();
  }

  public submitAnswer(val: string): void {
    this.answer = val;
    this.isAsking = false;
    this.askPrompt = '';
    this.emitSnapshot();
  }

  private triggerHat(opcode: string, filter?: (blk: Sb3Block, t: RuntimeTarget) => boolean): ExecThread[] {
    const started: ExecThread[] = [];
    for (const target of [...this.targets]) {
      for (const raw of Object.values(target.source.blocks ?? {})) {
        if (!isBlock(raw) || !raw.topLevel || raw.opcode !== opcode) continue;
        if (filter && !filter(raw, target)) continue;
        const thread: ExecThread = {
          target,
          gen: this.runStack(target, raw.next, new Map(), false),
          done: false,
        };
        this.threads.push(thread);
        started.push(thread);
      }
    }
    return started;
  }

  private handleStageClick(): void {
    const sprites = this.targets
      .filter((t) => !t.isStage && t.visible)
      .sort((a, b) => b.layerOrder - a.layerOrder);
    for (const sp of sprites) {
      const r = 28 * (sp.size / 100);
      if (Math.hypot(sp.x - this.mouseX, sp.y - this.mouseY) <= r) {
        for (const raw of Object.values(sp.source.blocks ?? {})) {
          if (isBlock(raw) && raw.topLevel && raw.opcode === 'event_whenthisspriteclicked') {
            this.threads.push({ target: sp, gen: this.runStack(sp, raw.next, new Map(), false), done: false });
          }
        }
        return;
      }
    }
    for (const raw of Object.values(this.stage.source.blocks ?? {})) {
      if (isBlock(raw) && raw.topLevel && raw.opcode === 'event_whenstageclicked') {
        this.threads.push({ target: this.stage, gen: this.runStack(this.stage, raw.next, new Map(), false), done: false });
      }
    }
  }

  private getVar(target: RuntimeTarget, name: string, id?: string | null): ScratchVal {
    if (!target.isStage) {
      const localId = id && target.vars.has(id) ? id : target.varNameToId.get(name);
      if (localId && target.vars.has(localId)) return target.vars.get(localId)!;
    }
    const stageId = id && this.stage.vars.has(id) ? id : this.stage.varNameToId.get(name);
    if (stageId && this.stage.vars.has(stageId)) return this.stage.vars.get(stageId)!;
    return 0;
  }

  private setVar(target: RuntimeTarget, name: string, id: string | null | undefined, val: ScratchVal): void {
    if (!target.isStage) {
      const localId = id && target.vars.has(id) ? id : target.varNameToId.get(name);
      if (localId && target.vars.has(localId)) {
        target.vars.set(localId, val);
        return;
      }
    }
    const stageId = id && this.stage.vars.has(id) ? id : this.stage.varNameToId.get(name);
    if (stageId) {
      this.stage.vars.set(stageId, val);
    } else {
      const key = id || name;
      this.stage.vars.set(key, val);
      this.stage.varNameToId.set(name, key);
    }
  }

  private getList(target: RuntimeTarget, name: string, id?: string | null): ScratchVal[] {
    if (!target.isStage) {
      const localId = id && target.lists.has(id) ? id : target.listNameToId.get(name);
      if (localId && target.lists.has(localId)) return target.lists.get(localId)!;
    }
    const stageId = id && this.stage.lists.has(id) ? id : this.stage.listNameToId.get(name);
    if (stageId && this.stage.lists.has(stageId)) return this.stage.lists.get(stageId)!;
    const arr: ScratchVal[] = [];
    const key = id || name;
    this.stage.lists.set(key, arr);
    this.stage.listNameToId.set(name, key);
    return arr;
  }

  private evalInput(
    target: RuntimeTarget,
    block: Sb3Block,
    inputName: string,
    args: Map<string, ScratchVal>,
    fallback: ScratchVal = 0
  ): ScratchVal {
    const inp: Sb3Input | undefined = block.inputs?.[inputName];
    if (!inp) return fallback;
    const val = inp[1];
    if (val === null || val === undefined) return fallback;
    if (Array.isArray(val)) {
      return this.evalPrimitive(target, val as Sb3Primitive);
    }
    if (typeof val === 'string') {
      const child = target.source.blocks[val];
      if (isBlock(child)) return this.evalReporter(target, child, args);
    }
    return fallback;
  }

  private evalPrimitive(target: RuntimeTarget, prim: Sb3Primitive): ScratchVal {
    const code = prim[0];
    const val = prim[1];
    if (code >= 4 && code <= 8) return val;
    if (code === 9 || code === 10 || code === 11) return toStr(val);
    if (code === 12) return this.getVar(target, toStr(val), typeof prim[2] === 'string' ? prim[2] : null);
    if (code === 13) return this.getList(target, toStr(val), typeof prim[2] === 'string' ? prim[2] : null).join(' ');
    return toStr(val);
  }

  private evalReporter(target: RuntimeTarget, block: Sb3Block, args: Map<string, ScratchVal>): ScratchVal {
    const field = (name: string, fb = '') => String(block.fields?.[name]?.[0] ?? fb);
    const inp = (name: string, fb: ScratchVal = 0) => this.evalInput(target, block, name, args, fb);

    switch (block.opcode) {
      case 'motion_goto_menu':
      case 'motion_glideto_menu':
      case 'motion_pointtowards_menu':
        return field('TO', '_random_');
      case 'looks_costume':
        return field('COSTUME');
      case 'looks_backdrops':
        return field('BACKDROP');
      case 'sound_sounds_menu':
        return field('SOUND_MENU');
      case 'control_create_clone_of_menu':
        return field('CLONE_OPTION', '_myself_');
      case 'sensing_touchingobjectmenu':
        return field('TOUCHINGOBJECTMENU', '_mouse_');
      case 'sensing_distancetomenu':
        return field('DISTANCETOMENU', '_mouse_');
      case 'sensing_keyoptions':
        return field('KEY_OPTION', 'space');
      case 'sensing_of_object_menu':
        return field('OBJECT', '_stage_');
      case 'pen_menu_colorParam':
        return field('colorParam', 'color');

      case 'motion_xposition': return target.x;
      case 'motion_yposition': return target.y;
      case 'motion_direction': return target.direction;
      case 'looks_costumenumbername':
        return field('NUMBER_NAME') === 'name'
          ? target.source.costumes[target.currentCostume]?.name ?? ''
          : target.currentCostume + 1;
      case 'looks_backdropnumbername':
        return field('NUMBER_NAME') === 'name'
          ? this.stage.source.costumes[this.stage.currentCostume]?.name ?? ''
          : this.stage.currentCostume + 1;
      case 'looks_size': return target.size;
      case 'sound_volume': return target.volume;

      case 'sensing_touchingobject':
        return this.isTouching(target, toStr(inp('TOUCHINGOBJECTMENU', '_mouse_')));
      case 'sensing_distanceto': {
        const dest = toStr(inp('DISTANCETOMENU', '_mouse_'));
        if (dest === '_mouse_') return Math.hypot(this.mouseX - target.x, this.mouseY - target.y);
        const other = this.targets.find((t) => !t.isClone && t.name === dest);
        return other ? Math.hypot(other.x - target.x, other.y - target.y) : 10000;
      }
      case 'sensing_answer': return this.answer;
      case 'sensing_keypressed': {
        const k = toStr(inp('KEY_OPTION', 'space')).toLowerCase();
        return k === 'any' ? this.pressedKeys.size > 0 : this.pressedKeys.has(k);
      }
      case 'sensing_mousedown': return this.mouseDown;
      case 'sensing_mousex': return this.mouseX;
      case 'sensing_mousey': return this.mouseY;
      case 'sensing_timer': return (performance.now() - this.timerStart) / 1000;
      case 'sensing_dayssince2000': return (Date.now() - Date.UTC(2000, 0, 1)) / 86400000;
      case 'sensing_current': {
        const now = new Date();
        switch (field('CURRENTMENU').toLowerCase()) {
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

      case 'operator_add': return toNum(inp('NUM1')) + toNum(inp('NUM2'));
      case 'operator_subtract': return toNum(inp('NUM1')) - toNum(inp('NUM2'));
      case 'operator_multiply': return toNum(inp('NUM1')) * toNum(inp('NUM2'));
      case 'operator_divide': return toNum(inp('NUM1')) / toNum(inp('NUM2'));
      case 'operator_random': {
        const aRaw = inp('FROM', 1);
        const bRaw = inp('TO', 10);
        const a = toNum(aRaw);
        const b = toNum(bRaw);
        const lo = Math.min(a, b);
        const hi = Math.max(a, b);
        const isInt = Number.isInteger(a) && Number.isInteger(b) && !toStr(aRaw).includes('.') && !toStr(bRaw).includes('.');
        return isInt ? Math.floor(Math.random() * (hi - lo + 1)) + lo : Math.random() * (hi - lo) + lo;
      }
      case 'operator_gt': return cmpVal(inp('OPERAND1'), inp('OPERAND2')) > 0;
      case 'operator_lt': return cmpVal(inp('OPERAND1'), inp('OPERAND2')) < 0;
      case 'operator_equals': return eqVal(inp('OPERAND1'), inp('OPERAND2'));
      case 'operator_and': return toBool(inp('OPERAND1')) && toBool(inp('OPERAND2'));
      case 'operator_or': return toBool(inp('OPERAND1')) || toBool(inp('OPERAND2'));
      case 'operator_not': return !toBool(inp('OPERAND'));
      case 'operator_join': return toStr(inp('STRING1', '')) + toStr(inp('STRING2', ''));
      case 'operator_letter_of': {
        const s = toStr(inp('STRING', ''));
        const idx = Math.floor(toNum(inp('LETTER', 1))) - 1;
        return s[idx] ?? '';
      }
      case 'operator_length': return toStr(inp('STRING', '')).length;
      case 'operator_contains': return toStr(inp('STRING1', '')).toLowerCase().includes(toStr(inp('STRING2', '')).toLowerCase());
      case 'operator_mod': {
        const n = toNum(inp('NUM1'));
        const m = toNum(inp('NUM2'));
        return m === 0 ? NaN : ((n % m) + m) % m;
      }
      case 'operator_round': return Math.round(toNum(inp('NUM')));
      case 'operator_mathop': {
        const n = toNum(inp('NUM'));
        switch (field('OPERATOR')) {
          case 'abs': return Math.abs(n);
          case 'floor': return Math.floor(n);
          case 'ceiling': return Math.ceil(n);
          case 'sqrt': return Math.sqrt(n);
          case 'sin': return Math.sin((n * Math.PI) / 180);
          case 'cos': return Math.cos((n * Math.PI) / 180);
          case 'tan': return Math.tan((n * Math.PI) / 180);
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

      case 'data_variable': {
        const [vName, vId] = block.fields?.VARIABLE ?? ['', null];
        return this.getVar(target, String(vName ?? ''), vId);
      }
      case 'data_listcontents': {
        const [lName, lId] = block.fields?.LIST ?? ['', null];
        return this.getList(target, String(lName ?? ''), lId).join(' ');
      }
      case 'data_itemoflist': {
        const [lName, lId] = block.fields?.LIST ?? ['', null];
        const list = this.getList(target, String(lName ?? ''), lId);
        const i = Math.floor(toNum(inp('INDEX', 1))) - 1;
        return i >= 0 && i < list.length ? list[i] : '';
      }
      case 'data_lengthoflist': {
        const [lName, lId] = block.fields?.LIST ?? ['', null];
        return this.getList(target, String(lName ?? ''), lId).length;
      }
      case 'data_listcontainsitem': {
        const [lName, lId] = block.fields?.LIST ?? ['', null];
        const item = inp('ITEM', '');
        return this.getList(target, String(lName ?? ''), lId).some((x) => eqVal(x, item));
      }
      case 'argument_reporter_string_number':
      case 'argument_reporter_boolean':
        return args.get(field('VALUE')) ?? 0;

      default:
        return 0;
    }
  }

  private moveTo(target: RuntimeTarget, nx: number, ny: number): void {
    const px = target.x;
    const py = target.y;
    target.x = Math.max(-280, Math.min(280, nx));
    target.y = Math.max(-220, Math.min(220, ny));
    if (target.penDown && this.penCtx) {
      this.penCtx.save();
      this.penCtx.strokeStyle = this.getPenCss(target);
      this.penCtx.lineWidth = Math.max(1, target.penSize);
      this.penCtx.lineCap = 'round';
      this.penCtx.beginPath();
      this.penCtx.moveTo(px + 240, 180 - py);
      this.penCtx.lineTo(target.x + 240, 180 - target.y);
      this.penCtx.stroke();
      this.penCtx.restore();
    }
  }

  private getPenCss(t: RuntimeTarget): string {
    if (t.penHex) return t.penHex;
    const h = Math.round((t.penHue / 100) * 360);
    return `hsl(${h}, ${Math.round(t.penSat)}%, ${Math.round(t.penBright * 0.5)}%)`;
  }

  private *runStack(
    target: RuntimeTarget,
    startId: string | null | undefined,
    args: Map<string, ScratchVal>,
    warp: boolean
  ): Generator<void, void, void> {
    let curId = startId;
    while (curId && !target.deleted) {
      const raw = target.source.blocks[curId];
      if (!isBlock(raw)) break;
      const inp = (name: string, fb: ScratchVal = 0) => this.evalInput(target, raw, name, args, fb);
      const field = (name: string, fb = '') => String(raw.fields?.[name]?.[0] ?? fb);
      const sub = (name: string) => (typeof raw.inputs?.[name]?.[1] === 'string' ? (raw.inputs[name][1] as string) : null);

      switch (raw.opcode) {
        case 'motion_movesteps': {
          const d = toNum(inp('STEPS'));
          const rad = ((90 - target.direction) * Math.PI) / 180;
          this.moveTo(target, target.x + Math.cos(rad) * d, target.y + Math.sin(rad) * d);
          break;
        }
        case 'motion_turnright':
          target.direction = (((target.direction + toNum(inp('DEGREES')) + 180) % 360) + 360) % 360 - 180;
          break;
        case 'motion_turnleft':
          target.direction = (((target.direction - toNum(inp('DEGREES')) + 180) % 360) + 360) % 360 - 180;
          break;
        case 'motion_gotoxy':
          this.moveTo(target, toNum(inp('X')), toNum(inp('Y')));
          break;
        case 'motion_goto': {
          const to = toStr(inp('TO', '_random_'));
          if (to === '_random_') this.moveTo(target, Math.random() * 480 - 240, Math.random() * 360 - 180);
          else if (to === '_mouse_') this.moveTo(target, this.mouseX, this.mouseY);
          else {
            const other = this.targets.find((t) => !t.isClone && t.name === to);
            if (other) this.moveTo(target, other.x, other.y);
          }
          break;
        }
        case 'motion_glidesecstoxy': {
          const dur = Math.max(0, toNum(inp('SECS', 1)) * 1000);
          const sx = target.x;
          const sy = target.y;
          const tx = toNum(inp('X'));
          const ty = toNum(inp('Y'));
          const t0 = performance.now();
          while (true) {
            const p = dur === 0 ? 1 : Math.min(1, (performance.now() - t0) / dur);
            this.moveTo(target, sx + (tx - sx) * p, sy + (ty - sy) * p);
            if (p >= 1) break;
            yield;
          }
          break;
        }
        case 'motion_pointindirection':
          target.direction = (((toNum(inp('DIRECTION', 90)) + 180) % 360) + 360) % 360 - 180;
          break;
        case 'motion_pointtowards': {
          const to = toStr(inp('TOWARDS', '_mouse_'));
          let tx = this.mouseX;
          let ty = this.mouseY;
          if (to !== '_mouse_') {
            const other = this.targets.find((t) => !t.isClone && t.name === to);
            if (other) { tx = other.x; ty = other.y; }
          }
          target.direction = (Math.atan2(tx - target.x, ty - target.y) * 180) / Math.PI;
          break;
        }
        case 'motion_changexby':
          this.moveTo(target, target.x + toNum(inp('DX')), target.y);
          break;
        case 'motion_setx':
          this.moveTo(target, toNum(inp('X')), target.y);
          break;
        case 'motion_changeyby':
          this.moveTo(target, target.x, target.y + toNum(inp('DY')));
          break;
        case 'motion_sety':
          this.moveTo(target, target.x, toNum(inp('Y')));
          break;
        case 'motion_ifonedgebounce': {
          const rad = ((90 - target.direction) * Math.PI) / 180;
          let dx = Math.cos(rad);
          let dy = Math.sin(rad);
          let bounced = false;
          if (target.x < -225) { target.x = -225; dx = Math.abs(dx); bounced = true; }
          else if (target.x > 225) { target.x = 225; dx = -Math.abs(dx); bounced = true; }
          if (target.y < -165) { target.y = -165; dy = Math.abs(dy); bounced = true; }
          else if (target.y > 165) { target.y = 165; dy = -Math.abs(dy); bounced = true; }
          if (bounced) target.direction = 90 - (Math.atan2(dy, dx) * 180) / Math.PI;
          break;
        }
        case 'motion_setrotationstyle':
          target.rotationStyle = field('STYLE', 'all around');
          break;

        case 'looks_say':
          target.bubbleStyle = 'say';
          target.bubbleText = toStr(inp('MESSAGE', ''));
          break;
        case 'looks_sayforsecs': {
          const msg = toStr(inp('MESSAGE', ''));
          target.bubbleStyle = 'say';
          target.bubbleText = msg;
          const end = performance.now() + Math.max(0, toNum(inp('SECS', 2)) * 1000);
          while (performance.now() < end && !warp) yield;
          if (target.bubbleText === msg) target.bubbleText = '';
          break;
        }
        case 'looks_think':
          target.bubbleStyle = 'think';
          target.bubbleText = toStr(inp('MESSAGE', ''));
          break;
        case 'looks_thinkforsecs': {
          const msg = toStr(inp('MESSAGE', ''));
          target.bubbleStyle = 'think';
          target.bubbleText = msg;
          const end = performance.now() + Math.max(0, toNum(inp('SECS', 2)) * 1000);
          while (performance.now() < end && !warp) yield;
          if (target.bubbleText === msg) target.bubbleText = '';
          break;
        }
        case 'looks_switchcostumeto': {
          const v = inp('COSTUME', 1);
          const list = target.source.costumes;
          if (list.length > 0) {
            const byName = list.findIndex((c) => c.name === toStr(v));
            target.currentCostume =
              byName >= 0 ? byName : (((Math.floor(toNum(v)) - 1) % list.length) + list.length) % list.length;
          }
          break;
        }
        case 'looks_nextcostume':
          if (target.source.costumes.length > 0) {
            target.currentCostume = (target.currentCostume + 1) % target.source.costumes.length;
          }
          break;
        case 'looks_switchbackdropto':
        case 'looks_switchbackdroptoandwait': {
          const v = inp('BACKDROP', 1);
          const list = this.stage.source.costumes;
          if (list.length > 0) {
            const str = toStr(v).toLowerCase();
            if (str === 'next backdrop') this.stage.currentCostume = (this.stage.currentCostume + 1) % list.length;
            else if (str === 'previous backdrop') this.stage.currentCostume = (this.stage.currentCostume - 1 + list.length) % list.length;
            else {
              const byName = list.findIndex((c) => c.name === toStr(v));
              this.stage.currentCostume =
                byName >= 0 ? byName : (((Math.floor(toNum(v)) - 1) % list.length) + list.length) % list.length;
            }
          }
          break;
        }
        case 'looks_nextbackdrop':
          if (this.stage.source.costumes.length > 0) {
            this.stage.currentCostume = (this.stage.currentCostume + 1) % this.stage.source.costumes.length;
          }
          break;
        case 'looks_setsizeto':
          target.size = Math.max(5, Math.min(540, toNum(inp('SIZE', 100))));
          break;
        case 'looks_changesizeby':
          target.size = Math.max(5, Math.min(540, target.size + toNum(inp('CHANGE', 10))));
          break;
        case 'looks_seteffectto':
          target.effects[field('EFFECT').toLowerCase()] = toNum(inp('VALUE'));
          break;
        case 'looks_changeeffectby': {
          const k = field('EFFECT').toLowerCase();
          target.effects[k] = (target.effects[k] ?? 0) + toNum(inp('CHANGE'));
          break;
        }
        case 'looks_cleargraphiceffects':
          target.effects = { color: 0, ghost: 0, brightness: 0 };
          break;
        case 'looks_show':
          target.visible = true;
          break;
        case 'looks_hide':
          target.visible = false;
          break;

        case 'sound_play':
          void this.playSound(target, inp('SOUND_MENU', 1));
          break;
        case 'sound_playuntildone': {
          const ms = awaitSoundDuration(target, inp('SOUND_MENU', 1));
          void this.playSound(target, inp('SOUND_MENU', 1));
          const end = performance.now() + ms;
          while (performance.now() < end && !warp) yield;
          break;
        }
        case 'sound_stopallsounds':
          this.stopAllSounds();
          break;
        case 'sound_setvolumeto':
          target.volume = Math.max(0, Math.min(100, toNum(inp('VOLUME', 100))));
          break;
        case 'sound_changevolumeby':
          target.volume = Math.max(0, Math.min(100, target.volume + toNum(inp('VOLUME', -10))));
          break;

        case 'event_broadcast': {
          const msg = toStr(inp('BROADCAST_INPUT', '')).toLowerCase();
          this.triggerHat('event_whenbroadcastreceived', (blk) =>
            String(blk.fields?.BROADCAST_OPTION?.[0] ?? '').toLowerCase() === msg
          );
          break;
        }
        case 'event_broadcastandwait': {
          const msg = toStr(inp('BROADCAST_INPUT', '')).toLowerCase();
          const spawned = this.triggerHat('event_whenbroadcastreceived', (blk) =>
            String(blk.fields?.BROADCAST_OPTION?.[0] ?? '').toLowerCase() === msg
          );
          while (spawned.some((t) => !t.done) && !warp) yield;
          break;
        }

        case 'control_wait': {
          const end = performance.now() + Math.max(0, toNum(inp('DURATION', 1)) * 1000);
          while (performance.now() < end && !warp) yield;
          break;
        }
        case 'control_repeat': {
          const times = Math.max(0, Math.round(toNum(inp('TIMES', 10))));
          const bodyId = sub('SUBSTACK');
          for (let i = 0; i < times && !target.deleted; i++) {
            if (bodyId) yield* this.runStack(target, bodyId, args, warp);
            if (!warp) yield;
          }
          break;
        }
        case 'control_forever': {
          const bodyId = sub('SUBSTACK');
          while (!target.deleted) {
            if (bodyId) yield* this.runStack(target, bodyId, args, warp);
            yield;
          }
          break;
        }
        case 'control_if': {
          if (toBool(inp('CONDITION'))) {
            const bodyId = sub('SUBSTACK');
            if (bodyId) yield* this.runStack(target, bodyId, args, warp);
          }
          break;
        }
        case 'control_if_else': {
          const bodyId = toBool(inp('CONDITION')) ? sub('SUBSTACK') : sub('SUBSTACK2');
          if (bodyId) yield* this.runStack(target, bodyId, args, warp);
          break;
        }
        case 'control_wait_until': {
          while (!toBool(inp('CONDITION')) && !target.deleted && !warp) yield;
          break;
        }
        case 'control_repeat_until': {
          const bodyId = sub('SUBSTACK');
          while (!toBool(inp('CONDITION')) && !target.deleted) {
            if (bodyId) yield* this.runStack(target, bodyId, args, warp);
            if (!warp) yield;
          }
          break;
        }
        case 'control_stop': {
          const opt = field('STOP_OPTION', 'all');
          if (opt === 'all') {
            this.stopAll();
            return;
          }
          if (opt === 'this script') return;
          break;
        }
        case 'control_create_clone_of': {
          const opt = toStr(inp('CLONE_OPTION', '_myself_'));
          const srcTarget = opt === '_myself_' ? target : this.targets.find((t) => !t.isClone && t.name === opt);
          if (srcTarget && this.targets.filter((t) => t.isClone).length < 250) {
            const clone = this.createRuntimeTarget(srcTarget.source, true);
            clone.x = srcTarget.x;
            clone.y = srcTarget.y;
            clone.direction = srcTarget.direction;
            clone.size = srcTarget.size;
            clone.visible = srcTarget.visible;
            clone.currentCostume = srcTarget.currentCostume;
            clone.vars = new Map(srcTarget.vars);
            this.targets.push(clone);
            for (const b of Object.values(clone.source.blocks ?? {})) {
              if (isBlock(b) && b.topLevel && b.opcode === 'control_start_as_clone') {
                this.threads.push({ target: clone, gen: this.runStack(clone, b.next, new Map(), false), done: false });
              }
            }
          }
          break;
        }
        case 'control_delete_this_clone': {
          if (target.isClone) {
            target.deleted = true;
            this.targets = this.targets.filter((t) => t !== target);
            return;
          }
          break;
        }

        case 'sensing_askandwait': {
          this.askPrompt = toStr(inp('QUESTION', ''));
          this.isAsking = true;
          this.emitSnapshot();
          while (this.isAsking && !target.deleted) yield;
          break;
        }
        case 'sensing_resettimer':
          this.timerStart = performance.now();
          break;

        case 'data_setvariableto': {
          const [vName, vId] = raw.fields?.VARIABLE ?? ['', null];
          this.setVar(target, String(vName ?? ''), vId, inp('VALUE', 0));
          break;
        }
        case 'data_changevariableby': {
          const [vName, vId] = raw.fields?.VARIABLE ?? ['', null];
          const cur = toNum(this.getVar(target, String(vName ?? ''), vId));
          this.setVar(target, String(vName ?? ''), vId, cur + toNum(inp('VALUE', 1)));
          break;
        }
        case 'data_addtolist': {
          const [lName, lId] = raw.fields?.LIST ?? ['', null];
          this.getList(target, String(lName ?? ''), lId).push(inp('ITEM', ''));
          break;
        }
        case 'data_deletealloflist': {
          const [lName, lId] = raw.fields?.LIST ?? ['', null];
          this.getList(target, String(lName ?? ''), lId).length = 0;
          break;
        }
        case 'data_deleteoflist': {
          const [lName, lId] = raw.fields?.LIST ?? ['', null];
          const list = this.getList(target, String(lName ?? ''), lId);
          const idx = Math.floor(toNum(inp('INDEX', 1))) - 1;
          if (idx >= 0 && idx < list.length) list.splice(idx, 1);
          break;
        }

        case 'procedures_call': {
          const proccode = raw.mutation?.proccode ?? '';
          const proc = target.procedures.get(proccode);
          if (proc) {
            const defBlock = target.source.blocks[proc.defId];
            if (isBlock(defBlock)) {
              const callArgs = new Map<string, ScratchVal>();
              proc.argIds.forEach((aid, idx) => {
                const argName = proc.argNames[idx] ?? aid;
                callArgs.set(argName, inp(aid, 0));
              });
              yield* this.runStack(target, defBlock.next, callArgs, warp || proc.warp);
            }
          }
          break;
        }

        case 'pen_clear':
          this.penCtx?.clearRect(0, 0, 480, 360);
          break;
        case 'pen_stamp':
          if (this.penCtx) this.drawSprite(this.penCtx, target);
          break;
        case 'pen_penDown':
          target.penDown = true;
          this.moveTo(target, target.x + 0.001, target.y);
          break;
        case 'pen_penUp':
          target.penDown = false;
          break;
        case 'pen_setPenColorToColor':
          target.penHex = toStr(inp('COLOR', '#38bdf8'));
          break;
        case 'pen_setPenColorParamTo': {
          target.penHex = null;
          const p = toStr(inp('COLOR_PARAM', 'color')).toLowerCase();
          const v = toNum(inp('VALUE', 50));
          if (p === 'color') target.penHue = ((v % 100) + 100) % 100;
          else if (p === 'saturation') target.penSat = Math.max(0, Math.min(100, v));
          else if (p === 'brightness') target.penBright = Math.max(0, Math.min(100, v));
          break;
        }
        case 'pen_changePenColorParamBy': {
          target.penHex = null;
          const p = toStr(inp('COLOR_PARAM', 'color')).toLowerCase();
          const d = toNum(inp('VALUE', 10));
          if (p === 'color') target.penHue = (((target.penHue + d) % 100) + 100) % 100;
          else if (p === 'saturation') target.penSat = Math.max(0, Math.min(100, target.penSat + d));
          else if (p === 'brightness') target.penBright = Math.max(0, Math.min(100, target.penBright + d));
          break;
        }
        case 'pen_setPenSizeTo':
          target.penSize = Math.max(1, toNum(inp('SIZE', 1)));
          break;
        case 'pen_changePenSizeBy':
          target.penSize = Math.max(1, target.penSize + toNum(inp('SIZE', 1)));
          break;
      }

      curId = raw.next;
    }
  }

  private isTouching(sprite: RuntimeTarget, otherName: string): boolean {
    if (!sprite.visible) return false;
    const r1 = 22 * (sprite.size / 100);
    if (otherName === '_mouse_') return Math.hypot(sprite.x - this.mouseX, sprite.y - this.mouseY) <= r1;
    if (otherName === '_edge_') {
      return sprite.x - r1 <= -240 || sprite.x + r1 >= 240 || sprite.y - r1 <= -180 || sprite.y + r1 >= 180;
    }
    for (const t of this.targets) {
      if (t === sprite || t.isStage || !t.visible || t.name !== otherName) continue;
      const r2 = 22 * (t.size / 100);
      if (Math.hypot(sprite.x - t.x, sprite.y - t.y) <= r1 + r2) return true;
    }
    return false;
  }

  private async playSound(target: RuntimeTarget, nameOrIndex: ScratchVal): Promise<void> {
    const sounds = target.source.sounds ?? [];
    const str = toStr(nameOrIndex);
    let sound: Sb3Sound | undefined = sounds.find((s) => s.name === str);
    if (!sound) {
      const idx = Math.floor(toNum(nameOrIndex)) - 1;
      if (idx >= 0 && idx < sounds.length) sound = sounds[idx];
    }
    if (!sound) return;
    const url = await this.archive.getAssetObjectUrl(resolveMd5Ext(sound));
    if (!url || this.disposed) return;
    try {
      const audio = new Audio(url);
      audio.volume = Math.max(0, Math.min(1, target.volume / 100));
      this.activeAudios.add(audio);
      audio.addEventListener('ended', () => this.activeAudios.delete(audio));
      await audio.play();
    } catch {
      // Autoplay or audio decode error ignored gracefully
    }
  }

  private stopAllSounds(): void {
    for (const a of this.activeAudios) {
      a.pause();
      a.currentTime = 0;
    }
    this.activeAudios.clear();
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
    if (this.disposed) return;
    this.rafId = requestAnimationFrame(this.loop);
    const interval = this.turboMode ? 4 : 33;
    if (now - this.lastTick < interval) return;
    this.lastTick = now;

    if (this.threads.length > 0) {
      const steps = this.turboMode ? 8 : 1;
      for (let i = 0; i < steps; i++) {
        for (const thread of [...this.threads]) {
          if (thread.done || thread.target.deleted) {
            thread.done = true;
            continue;
          }
          try {
            const res = thread.gen.next();
            if (res.done) thread.done = true;
          } catch {
            thread.done = true;
          }
        }
        this.threads = this.threads.filter((t) => !t.done);
      }
      if (this.threads.length === 0) this.running = false;
      this.render();
      this.emitSnapshot();
    }
  };

  private render(): void {
    const ctx = this.ctx;
    if (!ctx) return;

    ctx.clearRect(0, 0, 480, 360);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, 480, 360);

    // Stage backdrop
    const backdrop = this.stage?.source.costumes?.[this.stage.currentCostume];
    if (backdrop) {
      const img = this.images.get(resolveMd5Ext(backdrop));
      if (img && img.complete && img.naturalWidth > 0) {
        ctx.drawImage(img, 0, 0, 480, 360);
      }
    }

    // Pen canvas
    ctx.drawImage(this.penCanvas, 0, 0);

    // Sprites
    const sprites = this.targets
      .filter((t) => !t.isStage && t.visible)
      .sort((a, b) => a.layerOrder - b.layerOrder);

    for (const sp of sprites) {
      this.drawSprite(ctx, sp);
    }

    // Speech / Thought bubbles
    for (const sp of sprites) {
      if (!sp.bubbleText) continue;
      ctx.save();
      ctx.font = '600 12px "DM Sans", system-ui, sans-serif';
      const padX = 10;
      const w = Math.min(220, ctx.measureText(sp.bubbleText).width + padX * 2);
      const h = 28;
      const bx = Math.max(8, Math.min(472 - w, sp.x + 240 - w / 2));
      const by = Math.max(8, 180 - sp.y - 54);
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(bx, by, w, h, 8);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#0f172a';
      ctx.fillText(sp.bubbleText, bx + padX, by + 18, w - padX * 2);
      ctx.restore();
    }
  }

  private drawSprite(ctx: CanvasRenderingContext2D, sp: RuntimeTarget): void {
    const costume = sp.source.costumes?.[sp.currentCostume];
    if (!costume) return;
    const img = this.images.get(resolveMd5Ext(costume));
    if (!img || !img.complete || img.naturalWidth === 0) return;

    ctx.save();
    ctx.translate(sp.x + 240, 180 - sp.y);
    const scale = sp.size / 100;
    const res = costume.bitmapResolution ?? 1;

    if (sp.rotationStyle === 'all around') {
      ctx.rotate(((sp.direction - 90) * Math.PI) / 180);
      ctx.scale(scale / res, scale / res);
    } else if (sp.rotationStyle === 'left-right') {
      const flip = sp.direction < 0 ? -1 : 1;
      ctx.scale((scale * flip) / res, scale / res);
    } else {
      ctx.scale(scale / res, scale / res);
    }

    const ghost = Math.max(0, Math.min(100, sp.effects.ghost ?? 0));
    ctx.globalAlpha = 1 - ghost / 100;
    ctx.drawImage(img, -costume.rotationCenterX, -costume.rotationCenterY);
    ctx.restore();
  }

  private emitSnapshot(): void {
    if (!this.onSnapshot) return;
    const monitors: RuntimeMonitorSnapshot[] = (this.archive.project.monitors ?? [])
      .filter((m) => m.visible && (m.opcode === 'data_variable' || m.opcode === 'data_listcontents'))
      .map((m) => {
        const isList = m.opcode === 'data_listcontents';
        const label = isList ? m.params?.LIST ?? m.id : m.params?.VARIABLE ?? m.id;
        const target = m.spriteName
          ? this.targets.find((t) => !t.isClone && t.name === m.spriteName) ?? this.stage
          : this.stage;
        if (isList) {
          const items = this.getList(target, label, m.id).map(toStr);
          return { id: m.id, label, value: `${items.length} items`, isList: true, items, x: m.x ?? 10, y: m.y ?? 10, visible: true };
        }
        return {
          id: m.id,
          label,
          value: toStr(this.getVar(target, label, m.id)),
          isList: false,
          x: m.x ?? 10,
          y: m.y ?? 10,
          visible: true,
        };
      });

    this.onSnapshot({
      running: this.running || this.threads.length > 0,
      activeThreads: this.threads.length,
      cloneCount: this.targets.filter((t) => t.isClone).length,
      isAsking: this.isAsking,
      askPrompt: this.askPrompt,
      sprites: this.targets
        .filter((t) => !t.isClone)
        .map((t) => ({
          name: t.name,
          isStage: t.isStage,
          isClone: t.isClone,
          x: Math.round(t.x),
          y: Math.round(t.y),
          direction: Math.round(t.direction),
          size: Math.round(t.size),
          visible: t.visible,
          costumeName: t.source.costumes?.[t.currentCostume]?.name ?? '',
          layerOrder: t.layerOrder,
        })),
      monitors,
    });
  }
}

function awaitSoundDuration(target: RuntimeTarget, nameOrIndex: ScratchVal): number {
  const sounds = target.source.sounds ?? [];
  const str = toStr(nameOrIndex);
  let sound = sounds.find((s) => s.name === str);
  if (!sound) {
    const idx = Math.floor(toNum(nameOrIndex)) - 1;
    if (idx >= 0 && idx < sounds.length) sound = sounds[idx];
  }
  if (!sound || !sound.sampleCount || !sound.rate) return 350;
  return (sound.sampleCount / sound.rate) * 1000;
}
