import { resolveMd5Ext } from './sb3Loader';
import { getExportScaffoldFiles } from './runtimeTemplate';
import type {
  CompilerOptions,
  ConversionReport,
  ConversionResult,
  ConversionWarning,
  GeneratedFile,
  ParsedSb3Archive,
  Sb3Block,
  Sb3Input,
  Sb3Primitive,
  Sb3Target,
  TargetConversionSummary,
} from './sb3Types';

const TS_RESERVED = new Set([
  'break', 'case', 'catch', 'class', 'const', 'continue', 'debugger', 'default',
  'delete', 'do', 'else', 'enum', 'export', 'extends', 'false', 'finally', 'for',
  'function', 'if', 'import', 'in', 'instanceof', 'new', 'null', 'return', 'super',
  'switch', 'this', 'throw', 'true', 'try', 'typeof', 'var', 'void', 'while',
  'with', 'yield', 'let', 'static', 'implements', 'interface', 'package', 'private',
  'protected', 'public', 'await', 'as', 'from', 'of', 'type', 'declare', 'number',
  'string', 'boolean', 'any', 'unknown', 'never', 'object', 'symbol',
]);

function toPascalCase(raw: string, fallback = 'Sprite'): string {
  const parts = raw
    .replace(/[^a-zA-Z0-9]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return fallback;
  let joined = parts.map((p) => p.charAt(0).toUpperCase() + p.slice(1)).join('');
  if (/^[0-9]/.test(joined)) joined = `${fallback}${joined}`;
  if (TS_RESERVED.has(joined.toLowerCase())) joined = `${joined}Item`;
  return joined;
}

function toCamelCase(raw: string, fallback = 'item'): string {
  const pascal = toPascalCase(raw, fallback);
  let camel = pascal.charAt(0).toLowerCase() + pascal.slice(1);
  if (TS_RESERVED.has(camel)) camel = `${camel}Val`;
  return camel;
}

function makeUniqueIdentifier(base: string, used: Set<string>): string {
  let candidate = base;
  let i = 2;
  while (used.has(candidate)) {
    candidate = `${base}${i}`;
    i++;
  }
  used.add(candidate);
  return candidate;
}

function isBlockObject(entry: unknown): entry is Sb3Block {
  return typeof entry === 'object' && entry !== null && !Array.isArray(entry) && 'opcode' in entry;
}

function indentLines(code: string, spaces: number): string {
  const pad = ' '.repeat(spaces);
  return code
    .split('\n')
    .map((line) => (line.length > 0 ? pad + line : ''))
    .join('\n');
}

interface VariableBinding {
  id: string;
  originalName: string;
  tsKey: string;
  isStage: boolean;
  initialValue: string | number | boolean;
}

interface ListBinding {
  id: string;
  originalName: string;
  tsKey: string;
  isStage: boolean;
  initialItems: (string | number | boolean)[];
}

interface ProcedureInfo {
  proccode: string;
  methodName: string;
  argIds: string[];
  argNames: string[];
  argTsNames: string[];
  warp: boolean;
  defBlockId: string;
}

const HAT_OPCODES = new Set([
  'event_whenflagclicked',
  'event_whenkeypressed',
  'event_whenthisspriteclicked',
  'event_whenstageclicked',
  'event_whenbackdropswitchesto',
  'event_whengreaterthan',
  'event_whenbroadcastreceived',
  'control_start_as_clone',
]);

export function compileSb3ToTypeScript(
  archive: ParsedSb3Archive,
  options: CompilerOptions
): ConversionResult {
  const startTime = performance.now();
  const { project } = archive;

  // Build asset export path map (md5ext -> public/assets/...)
  const assetExportMap = new Map<string, string>();
  for (const asset of archive.assets) {
    if (!assetExportMap.has(asset.md5ext)) {
      const path = options.readableAssetNames
        ? asset.exportPath
        : `public/assets/${asset.md5ext}`;
      assetExportMap.set(asset.md5ext, path);
    }
  }

  const stageTarget = project.targets.find((t) => t.isStage);
  const spriteTargets = project.targets.filter((t) => !t.isStage);

  // Build global (Stage) variable & list maps first
  const stageVarUsed = new Set<string>();
  const stageVarsById = new Map<string, VariableBinding>();
  const stageVarsByName = new Map<string, VariableBinding>();

  const stageListUsed = new Set<string>();
  const stageListsById = new Map<string, ListBinding>();
  const stageListsByName = new Map<string, ListBinding>();

  if (stageTarget) {
    for (const [id, [name, val]] of Object.entries(stageTarget.variables ?? {})) {
      const tsKey = makeUniqueIdentifier(toCamelCase(name, 'var'), stageVarUsed);
      const binding: VariableBinding = { id, originalName: name, tsKey, isStage: true, initialValue: val };
      stageVarsById.set(id, binding);
      stageVarsByName.set(name, binding);
    }
    for (const [id, [name, items]] of Object.entries(stageTarget.lists ?? {})) {
      const tsKey = makeUniqueIdentifier(toCamelCase(name, 'list'), stageListUsed);
      const binding: ListBinding = { id, originalName: name, tsKey, isStage: true, initialItems: items ?? [] };
      stageListsById.set(id, binding);
      stageListsByName.set(name, binding);
    }
  }

  const generatedFiles: GeneratedFile[] = getExportScaffoldFiles(archive.projectTitle, options);
  const warnings: ConversionWarning[] = [];
  const targetSummaries: TargetConversionSummary[] = [];

  const usedClassNames = new Set<string>(['Stage', 'ScratchEngine', 'SpriteBase', 'StageBase']);
  const spriteExports: Array<{ className: string; fileName: string; spriteName: string; localVarMap: Map<string, VariableBinding>; localListMap: Map<string, ListBinding> }> = [];

  const compileTarget = (target: Sb3Target): GeneratedFile => {
    const className = target.isStage
      ? 'Stage'
      : makeUniqueIdentifier(toPascalCase(target.name, 'Sprite'), usedClassNames);
    const fileName = `src/sprites/${className}.ts`;

    // Local variables & lists
    const localVarUsed = new Set<string>();
    const localVarsById = new Map<string, VariableBinding>();
    const localVarsByName = new Map<string, VariableBinding>();

    const localListUsed = new Set<string>();
    const localListsById = new Map<string, ListBinding>();
    const localListsByName = new Map<string, ListBinding>();

    if (!target.isStage) {
      for (const [id, [name, val]] of Object.entries(target.variables ?? {})) {
        const tsKey = makeUniqueIdentifier(toCamelCase(name, 'var'), localVarUsed);
        const binding: VariableBinding = { id, originalName: name, tsKey, isStage: false, initialValue: val };
        localVarsById.set(id, binding);
        localVarsByName.set(name, binding);
      }
      for (const [id, [name, items]] of Object.entries(target.lists ?? {})) {
        const tsKey = makeUniqueIdentifier(toCamelCase(name, 'list'), localListUsed);
        const binding: ListBinding = { id, originalName: name, tsKey, isStage: false, initialItems: items ?? [] };
        localListsById.set(id, binding);
        localListsByName.set(name, binding);
      }
    }

    const blocks = target.blocks ?? {};
    const getBlock = (id: string | null | undefined): Sb3Block | null => {
      if (!id) return null;
      const entry = blocks[id];
      return isBlockObject(entry) ? entry : null;
    };

    const resolveVarExpr = (name: string, id?: string | null): string => {
      if (!target.isStage) {
        const local = (id ? localVarsById.get(id) : undefined) ?? localVarsByName.get(name);
        if (local) return `this.vars.${local.tsKey}`;
      }
      const global = (id ? stageVarsById.get(id) : undefined) ?? stageVarsByName.get(name);
      if (global) return target.isStage ? `this.vars.${global.tsKey}` : `this.stage.vars.${global.tsKey}`;
      return `this.vars[${JSON.stringify(name)}]`;
    };

    const resolveListExpr = (name: string, id?: string | null): string => {
      if (!target.isStage) {
        const local = (id ? localListsById.get(id) : undefined) ?? localListsByName.get(name);
        if (local) return `this.lists.${local.tsKey}`;
      }
      const global = (id ? stageListsById.get(id) : undefined) ?? stageListsByName.get(name);
      if (global) return target.isStage ? `this.lists.${global.tsKey}` : `this.stage.lists.${global.tsKey}`;
      return `this.lists[${JSON.stringify(name)}]`;
    };

    // Index custom procedures (My Blocks)
    const proceduresByProccode = new Map<string, ProcedureInfo>();
    const usedMethodNames = new Set<string>(['clone', 'constructor']);
    for (const [blockId, raw] of Object.entries(blocks)) {
      if (!isBlockObject(raw) || raw.opcode !== 'procedures_definition') continue;
      const protoInput = raw.inputs?.custom_block;
      const protoId = typeof protoInput?.[1] === 'string' ? protoInput[1] : null;
      const proto = getBlock(protoId);
      const mutation = proto?.mutation;
      const proccode = mutation?.proccode ?? `customBlock_${blockId}`;
      let argIds: string[] = [];
      let argNames: string[] = [];
      try {
        argIds = JSON.parse(mutation?.argumentids ?? '[]');
      } catch {
        argIds = [];
      }
      try {
        argNames = JSON.parse(mutation?.argumentnames ?? '[]');
      } catch {
        argNames = [];
      }
      const warp = mutation?.warp === true || mutation?.warp === 'true';
      const usedArgNames = new Set<string>();
      const argTsNames = argNames.map((n, i) =>
        makeUniqueIdentifier(toCamelCase(n, `arg${i + 1}`), usedArgNames)
      );
      const cleanProcBase = toCamelCase(proccode.replace(/%[sb]/g, ''), 'customBlock');
      const methodName = makeUniqueIdentifier(cleanProcBase, usedMethodNames);
      proceduresByProccode.set(proccode, {
        proccode,
        methodName,
        argIds,
        argNames,
        argTsNames,
        warp,
        defBlockId: blockId,
      });
    }

    let blocksTotal = 0;
    let blocksConverted = 0;
    const unsupportedSet = new Set<string>();

    const recordUnsupported = (blockId: string, opcode: string) => {
      unsupportedSet.add(opcode);
      warnings.push({
        targetName: target.name,
        blockId,
        opcode,
        message: `No direct TypeScript mapping for "${opcode}"; emitted stub comment.`,
      });
    };

    // Expression compiler
    const compilePrimitive = (prim: Sb3Primitive): string => {
      const code = prim[0];
      const val = prim[1];
      if (code >= 4 && code <= 8) {
        const n = Number(val);
        return Number.isFinite(n) && String(val).trim() !== '' ? String(n) : JSON.stringify(String(val));
      }
      if (code === 9 || code === 10 || code === 11) {
        return JSON.stringify(String(val ?? ''));
      }
      if (code === 12) {
        return resolveVarExpr(String(val), typeof prim[2] === 'string' ? prim[2] : null);
      }
      if (code === 13) {
        return `${resolveListExpr(String(val), typeof prim[2] === 'string' ? prim[2] : null)}.join(' ')`;
      }
      return JSON.stringify(val ?? '');
    };

    const compileInput = (
      block: Sb3Block,
      inputName: string,
      argScope: Map<string, string>,
      fallback = '0'
    ): string => {
      const input: Sb3Input | undefined = block.inputs?.[inputName];
      if (!input) return fallback;
      const val = input[1];
      if (val === null || val === undefined) return fallback;
      if (Array.isArray(val)) {
        return compilePrimitive(val);
      }
      if (typeof val === 'string') {
        const child = getBlock(val);
        if (!child) return fallback;
        return compileReporter(val, child, argScope);
      }
      return fallback;
    };

    const getFieldVal = (block: Sb3Block, fieldName: string, fallback = ''): string => {
      const f = block.fields?.[fieldName];
      if (!f || f[0] === null || f[0] === undefined) return fallback;
      return String(f[0]);
    };

    const compileReporter = (
      blockId: string,
      block: Sb3Block,
      argScope: Map<string, string>
    ): string => {
      if (!block.shadow) {
        blocksTotal++;
      }

      const op = block.opcode;
      const num = (name: string) => `toNumber(${compileInput(block, name, argScope, '0')})`;
      const str = (name: string) => `toStringVal(${compileInput(block, name, argScope, '""')})`;
      const bool = (name: string) => `toBoolean(${compileInput(block, name, argScope, 'false')})`;
      const raw = (name: string, fb = '""') => compileInput(block, name, argScope, fb);

      let result: string | null = null;

      switch (op) {
        // Menu shadows
        case 'motion_goto_menu':
        case 'motion_glideto_menu':
        case 'motion_pointtowards_menu':
          return JSON.stringify(getFieldVal(block, 'TO', '_random_'));
        case 'looks_costume':
          return JSON.stringify(getFieldVal(block, 'COSTUME'));
        case 'looks_backdrops':
          return JSON.stringify(getFieldVal(block, 'BACKDROP'));
        case 'sound_sounds_menu':
          return JSON.stringify(getFieldVal(block, 'SOUND_MENU'));
        case 'control_create_clone_of_menu':
          return JSON.stringify(getFieldVal(block, 'CLONE_OPTION', '_myself_'));
        case 'sensing_touchingobjectmenu':
          return JSON.stringify(getFieldVal(block, 'TOUCHINGOBJECTMENU', '_mouse_'));
        case 'sensing_distancetomenu':
          return JSON.stringify(getFieldVal(block, 'DISTANCETOMENU', '_mouse_'));
        case 'sensing_keyoptions':
          return JSON.stringify(getFieldVal(block, 'KEY_OPTION', 'space'));
        case 'sensing_of_object_menu':
          return JSON.stringify(getFieldVal(block, 'OBJECT', '_stage_'));
        case 'pen_menu_colorParam':
          return JSON.stringify(getFieldVal(block, 'colorParam', 'color'));

        // Motion reporters
        case 'motion_xposition':
          result = 'this.x';
          break;
        case 'motion_yposition':
          result = 'this.y';
          break;
        case 'motion_direction':
          result = 'this.direction';
          break;

        // Looks reporters
        case 'looks_costumenumbername':
          result = getFieldVal(block, 'NUMBER_NAME') === 'name' ? 'this.costumeName' : 'this.costumeNumber';
          break;
        case 'looks_backdropnumbername':
          result =
            getFieldVal(block, 'NUMBER_NAME') === 'name'
              ? 'this.stage.backdropName'
              : 'this.stage.backdropNumber';
          break;
        case 'looks_size':
          result = 'this.size';
          break;

        // Sound reporters
        case 'sound_volume':
          result = 'this.volume';
          break;

        // Sensing reporters
        case 'sensing_touchingobject':
          result = `this.touching(${raw('TOUCHINGOBJECTMENU', '"_mouse_"')})`;
          break;
        case 'sensing_touchingcolor':
          result = `false /* touchingColor(${raw('COLOR', '"#000000"')}) */`;
          break;
        case 'sensing_coloristouchingcolor':
          result = `false /* colorTouchingColor(${raw('COLOR')}, ${raw('COLOR2')}) */`;
          break;
        case 'sensing_distanceto':
          result = `this.distanceTo(${raw('DISTANCETOMENU', '"_mouse_"')})`;
          break;
        case 'sensing_answer':
          result = 'this.answer';
          break;
        case 'sensing_keypressed':
          result = `this.keyPressed(${raw('KEY_OPTION', '"space"')})`;
          break;
        case 'sensing_mousedown':
          result = 'this.mouseDown';
          break;
        case 'sensing_mousex':
          result = 'this.mouseX';
          break;
        case 'sensing_mousey':
          result = 'this.mouseY';
          break;
        case 'sensing_loudness':
          result = '0';
          break;
        case 'sensing_timer':
          result = 'this.timer';
          break;
        case 'sensing_current':
          result = `scratchCurrent(${JSON.stringify(getFieldVal(block, 'CURRENTMENU', 'year'))})`;
          break;
        case 'sensing_dayssince2000':
          result = 'daysSince2000()';
          break;
        case 'sensing_username':
          result = '""';
          break;
        case 'sensing_of': {
          const prop = getFieldVal(block, 'PROPERTY');
          const obj = raw('OBJECT', '"_stage_"');
          result = `this.engine.getPropertyOf(${obj}, ${JSON.stringify(prop)})`;
          break;
        }

        // Operators
        case 'operator_add':
          result = `(${num('NUM1')} + ${num('NUM2')})`;
          break;
        case 'operator_subtract':
          result = `(${num('NUM1')} - ${num('NUM2')})`;
          break;
        case 'operator_multiply':
          result = `(${num('NUM1')} * ${num('NUM2')})`;
          break;
        case 'operator_divide':
          result = `(${num('NUM1')} / ${num('NUM2')})`;
          break;
        case 'operator_random':
          result = `scratchRandom(${raw('FROM', '1')}, ${raw('TO', '10')})`;
          break;
        case 'operator_gt':
          result = `(scratchCompare(${raw('OPERAND1', '0')}, ${raw('OPERAND2', '0')}) > 0)`;
          break;
        case 'operator_lt':
          result = `(scratchCompare(${raw('OPERAND1', '0')}, ${raw('OPERAND2', '0')}) < 0)`;
          break;
        case 'operator_equals':
          result = `scratchEquals(${raw('OPERAND1', '0')}, ${raw('OPERAND2', '0')})`;
          break;
        case 'operator_and':
          result = `(${bool('OPERAND1')} && ${bool('OPERAND2')})`;
          break;
        case 'operator_or':
          result = `(${bool('OPERAND1')} || ${bool('OPERAND2')})`;
          break;
        case 'operator_not':
          result = `!${bool('OPERAND')}`;
          break;
        case 'operator_join':
          result = `(${str('STRING1')} + ${str('STRING2')})`;
          break;
        case 'operator_letter_of':
          result = `(${str('STRING')}[Math.floor(${num('LETTER')}) - 1] ?? "")`;
          break;
        case 'operator_length':
          result = `${str('STRING')}.length`;
          break;
        case 'operator_contains':
          result = `${str('STRING1')}.toLowerCase().includes(${str('STRING2')}.toLowerCase())`;
          break;
        case 'operator_mod':
          result = `scratchMod(${raw('NUM1', '0')}, ${raw('NUM2', '1')})`;
          break;
        case 'operator_round':
          result = `Math.round(${num('NUM')})`;
          break;
        case 'operator_mathop':
          result = `scratchMathOp(${JSON.stringify(getFieldVal(block, 'OPERATOR', 'abs'))}, ${raw('NUM', '0')})`;
          break;

        // Data reporters
        case 'data_variable': {
          const [vName, vId] = block.fields?.VARIABLE ?? ['', null];
          result = resolveVarExpr(String(vName ?? ''), vId ?? null);
          break;
        }
        case 'data_listcontents': {
          const [lName, lId] = block.fields?.LIST ?? ['', null];
          result = `${resolveListExpr(String(lName ?? ''), lId ?? null)}.join(" ")`;
          break;
        }
        case 'data_itemoflist': {
          const [lName, lId] = block.fields?.LIST ?? ['', null];
          result = `this.listItem(${resolveListExpr(String(lName ?? ''), lId ?? null)}, ${raw('INDEX', '1')})`;
          break;
        }
        case 'data_itemnumoflist': {
          const [lName, lId] = block.fields?.LIST ?? ['', null];
          result = `this.listItemIndex(${resolveListExpr(String(lName ?? ''), lId ?? null)}, ${raw('ITEM', '""')})`;
          break;
        }
        case 'data_lengthoflist': {
          const [lName, lId] = block.fields?.LIST ?? ['', null];
          result = `${resolveListExpr(String(lName ?? ''), lId ?? null)}.length`;
          break;
        }
        case 'data_listcontainsitem': {
          const [lName, lId] = block.fields?.LIST ?? ['', null];
          result = `this.listContains(${resolveListExpr(String(lName ?? ''), lId ?? null)}, ${raw('ITEM', '""')})`;
          break;
        }

        // Procedure arguments
        case 'argument_reporter_string_number':
        case 'argument_reporter_boolean': {
          const argName = getFieldVal(block, 'VALUE');
          result = argScope.get(argName) ?? toCamelCase(argName, 'arg');
          break;
        }

        default:
          if (!block.shadow) {
            recordUnsupported(blockId, op);
          }
          return `0 /* unsupported reporter: ${op} */`;
      }

      if (!block.shadow && result !== null) {
        blocksConverted++;
      }
      return result ?? '0';
    };

    // Statement chain compiler
    const compileStack = (
      firstBlockId: string | null | undefined,
      argScope: Map<string, string>,
      warp: boolean
    ): string => {
      const lines: string[] = [];
      let currentId: string | null | undefined = firstBlockId;
      const visited = new Set<string>();

      while (currentId && !visited.has(currentId)) {
        visited.add(currentId);
        const block = getBlock(currentId);
        if (!block) break;
        const stmt = compileStatement(currentId, block, argScope, warp);
        if (stmt) lines.push(stmt);
        currentId = block.next;
      }

      return lines.join('\n');
    };

    const getSubstackId = (block: Sb3Block, inputName: string): string | null => {
      const inp = block.inputs?.[inputName];
      if (!inp) return null;
      return typeof inp[1] === 'string' ? inp[1] : null;
    };

    const compileStatement = (
      blockId: string,
      block: Sb3Block,
      argScope: Map<string, string>,
      warp: boolean
    ): string => {
      blocksTotal++;
      const op = block.opcode;
      const raw = (name: string, fb = '0') => compileInput(block, name, argScope, fb);
      const bool = (name: string) => `toBoolean(${compileInput(block, name, argScope, 'false')})`;
      const num = (name: string) => `toNumber(${compileInput(block, name, argScope, '0')})`;
      const yieldStmt = warp ? '' : '\n  yield;';

      let code: string | null = null;

      switch (op) {
        // Motion
        case 'motion_movesteps':
          code = `this.move(${raw('STEPS')});`;
          break;
        case 'motion_turnright':
          code = `this.turnRight(${raw('DEGREES')});`;
          break;
        case 'motion_turnleft':
          code = `this.turnLeft(${raw('DEGREES')});`;
          break;
        case 'motion_goto':
          code = `this.gotoTarget(${raw('TO', '"_random_"')});`;
          break;
        case 'motion_gotoxy':
          code = `this.goto(${raw('X')}, ${raw('Y')});`;
          break;
        case 'motion_glideto':
          code = `yield* this.glide(${raw('SECS', '1')}, this.x, this.y); /* glide to ${raw('TO', '"_random_"')} */`;
          break;
        case 'motion_glidesecstoxy':
          code = `yield* this.glide(${raw('SECS', '1')}, ${raw('X')}, ${raw('Y')});`;
          break;
        case 'motion_pointindirection':
          code = `this.setDirection(${raw('DIRECTION', '90')});`;
          break;
        case 'motion_pointtowards':
          code = `this.pointTowards(${raw('TOWARDS', '"_mouse_"')});`;
          break;
        case 'motion_changexby':
          code = `this.changeX(${raw('DX')});`;
          break;
        case 'motion_setx':
          code = `this.setX(${raw('X')});`;
          break;
        case 'motion_changeyby':
          code = `this.changeY(${raw('DY')});`;
          break;
        case 'motion_sety':
          code = `this.setY(${raw('Y')});`;
          break;
        case 'motion_ifonedgebounce':
          code = `this.ifOnEdgeBounce();`;
          break;
        case 'motion_setrotationstyle':
          code = `this.rotationStyle = ${JSON.stringify(getFieldVal(block, 'STYLE', 'all around'))};`;
          break;

        // Looks
        case 'looks_sayforsecs':
          code = warp
            ? `this.say(${raw('MESSAGE', '""')});`
            : `yield* this.sayForSecs(${raw('MESSAGE', '""')}, ${raw('SECS', '2')});`;
          break;
        case 'looks_say':
          code = `this.say(${raw('MESSAGE', '""')});`;
          break;
        case 'looks_thinkforsecs':
          code = warp
            ? `this.think(${raw('MESSAGE', '""')});`
            : `yield* this.thinkForSecs(${raw('MESSAGE', '""')}, ${raw('SECS', '2')});`;
          break;
        case 'looks_think':
          code = `this.think(${raw('MESSAGE', '""')});`;
          break;
        case 'looks_switchcostumeto':
          code = `this.switchCostume(${raw('COSTUME', '1')});`;
          break;
        case 'looks_nextcostume':
          code = `this.nextCostume();`;
          break;
        case 'looks_switchbackdropto':
        case 'looks_switchbackdroptoandwait':
          code = `this.stage.switchBackdrop(${raw('BACKDROP', '1')});`;
          break;
        case 'looks_nextbackdrop':
          code = `this.stage.switchBackdrop('next backdrop');`;
          break;
        case 'looks_changesizeby':
          code = `this.changeSize(${raw('CHANGE', '10')});`;
          break;
        case 'looks_setsizeto':
          code = `this.setSize(${raw('SIZE', '100')});`;
          break;
        case 'looks_changeeffectby':
          code = `this.changeEffect(${JSON.stringify(getFieldVal(block, 'EFFECT', 'color'))}, ${raw('CHANGE', '25')});`;
          break;
        case 'looks_seteffectto':
          code = `this.setEffect(${JSON.stringify(getFieldVal(block, 'EFFECT', 'color'))}, ${raw('VALUE', '0')});`;
          break;
        case 'looks_cleargraphiceffects':
          code = `this.clearGraphicEffects();`;
          break;
        case 'looks_show':
          code = `this.show();`;
          break;
        case 'looks_hide':
          code = `this.hide();`;
          break;
        case 'looks_gotofrontback': {
          const fb = getFieldVal(block, 'FRONT_BACK', 'front');
          code = fb === 'front' ? `this.layerOrder = 999;` : `this.layerOrder = 1;`;
          break;
        }
        case 'looks_goforwardbackwardlayers': {
          const dir = getFieldVal(block, 'FORWARD_BACKWARD', 'forward');
          const n = num('NUM');
          code = dir === 'forward' ? `this.layerOrder += ${n};` : `this.layerOrder -= ${n};`;
          break;
        }

        // Sound
        case 'sound_playuntildone':
          code = warp
            ? `this.startSound(${raw('SOUND_MENU', '1')});`
            : `yield* this.playSoundUntilDone(${raw('SOUND_MENU', '1')});`;
          break;
        case 'sound_play':
          code = `this.startSound(${raw('SOUND_MENU', '1')});`;
          break;
        case 'sound_stopallsounds':
          code = `this.stopAllSounds();`;
          break;
        case 'sound_changevolumeby':
          code = `this.changeVolume(${raw('VOLUME', '-10')});`;
          break;
        case 'sound_setvolumeto':
          code = `this.setVolume(${raw('VOLUME', '100')});`;
          break;
        case 'sound_changeeffectby':
        case 'sound_seteffectto':
        case 'sound_cleareffects':
          code = `/* sound effect: ${op} */`;
          break;

        // Events (stack blocks)
        case 'event_broadcast':
          code = `this.broadcast(${raw('BROADCAST_INPUT', '""')});`;
          break;
        case 'event_broadcastandwait':
          code = warp
            ? `this.broadcast(${raw('BROADCAST_INPUT', '""')});`
            : `yield* this.broadcastAndWait(${raw('BROADCAST_INPUT', '""')});`;
          break;

        // Control
        case 'control_wait':
          code = warp ? `/* wait skipped in warp mode */` : `yield* this.wait(${raw('DURATION', '1')});`;
          break;
        case 'control_repeat': {
          const times = `Math.max(0, Math.round(${num('TIMES')}))`;
          const body = compileStack(getSubstackId(block, 'SUBSTACK'), argScope, warp);
          code = `for (let i = 0; i < ${times}; i++) {\n${body ? indentLines(body, 2) : ''}${yieldStmt}\n}`;
          break;
        }
        case 'control_forever': {
          const body = compileStack(getSubstackId(block, 'SUBSTACK'), argScope, warp);
          code = `while (true) {\n${body ? indentLines(body, 2) : ''}${yieldStmt}\n}`;
          break;
        }
        case 'control_if': {
          const cond = bool('CONDITION');
          const body = compileStack(getSubstackId(block, 'SUBSTACK'), argScope, warp);
          code = `if (${cond}) {\n${body ? indentLines(body, 2) : ''}\n}`;
          break;
        }
        case 'control_if_else': {
          const cond = bool('CONDITION');
          const body1 = compileStack(getSubstackId(block, 'SUBSTACK'), argScope, warp);
          const body2 = compileStack(getSubstackId(block, 'SUBSTACK2'), argScope, warp);
          code = `if (${cond}) {\n${body1 ? indentLines(body1, 2) : ''}\n} else {\n${body2 ? indentLines(body2, 2) : ''}\n}`;
          break;
        }
        case 'control_wait_until': {
          const cond = bool('CONDITION');
          code = warp
            ? `/* wait_until skipped in warp mode */`
            : `while (!(${cond})) {\n  yield;\n}`;
          break;
        }
        case 'control_repeat_until': {
          const cond = bool('CONDITION');
          const body = compileStack(getSubstackId(block, 'SUBSTACK'), argScope, warp);
          code = `while (!(${cond})) {\n${body ? indentLines(body, 2) : ''}${yieldStmt}\n}`;
          break;
        }
        case 'control_stop': {
          const opt = getFieldVal(block, 'STOP_OPTION', 'all');
          if (opt === 'all') {
            code = `this.engine.stopAll();\nreturn;`;
          } else if (opt === 'this script') {
            code = `return;`;
          } else {
            code = `/* stop other scripts in sprite */`;
          }
          break;
        }
        case 'control_create_clone_of':
          code = `this.createCloneOf(${raw('CLONE_OPTION', '"_myself_"')});`;
          break;
        case 'control_delete_this_clone':
          code = `this.deleteThisClone();\nreturn;`;
          break;

        // Sensing
        case 'sensing_askandwait':
          code = warp
            ? `/* ask skipped in warp mode */`
            : `yield* this.askAndWait(${raw('QUESTION', '"What is your name?"')});`;
          break;
        case 'sensing_resettimer':
          code = `this.resetTimer();`;
          break;
        case 'sensing_setdragmode':
          code = `this.draggable = ${JSON.stringify(getFieldVal(block, 'DRAG_MODE') === 'draggable')};`;
          break;

        // Variables & Lists
        case 'data_setvariableto': {
          const [vName, vId] = block.fields?.VARIABLE ?? ['', null];
          code = `${resolveVarExpr(String(vName ?? ''), vId ?? null)} = ${raw('VALUE', '0')};`;
          break;
        }
        case 'data_changevariableby': {
          const [vName, vId] = block.fields?.VARIABLE ?? ['', null];
          const ref = resolveVarExpr(String(vName ?? ''), vId ?? null);
          code = `${ref} = toNumber(${ref}) + ${num('VALUE')};`;
          break;
        }
        case 'data_showvariable':
        case 'data_hidevariable':
        case 'data_showlist':
        case 'data_hidelist': {
          const show = op.includes('show');
          const field = op.includes('list') ? block.fields?.LIST : block.fields?.VARIABLE;
          const label = String(field?.[0] ?? '');
          code = `/* ${show ? 'show' : 'hide'} monitor "${label}" */`;
          break;
        }
        case 'data_addtolist': {
          const [lName, lId] = block.fields?.LIST ?? ['', null];
          code = `${resolveListExpr(String(lName ?? ''), lId ?? null)}.push(${raw('ITEM', '""')});`;
          break;
        }
        case 'data_deleteoflist': {
          const [lName, lId] = block.fields?.LIST ?? ['', null];
          code = `this.listDelete(${resolveListExpr(String(lName ?? ''), lId ?? null)}, ${raw('INDEX', '1')});`;
          break;
        }
        case 'data_deletealloflist': {
          const [lName, lId] = block.fields?.LIST ?? ['', null];
          code = `${resolveListExpr(String(lName ?? ''), lId ?? null)}.length = 0;`;
          break;
        }
        case 'data_insertatlist': {
          const [lName, lId] = block.fields?.LIST ?? ['', null];
          code = `this.listInsert(${resolveListExpr(String(lName ?? ''), lId ?? null)}, ${raw('INDEX', '1')}, ${raw('ITEM', '""')});`;
          break;
        }
        case 'data_replaceitemoflist': {
          const [lName, lId] = block.fields?.LIST ?? ['', null];
          code = `this.listReplace(${resolveListExpr(String(lName ?? ''), lId ?? null)}, ${raw('INDEX', '1')}, ${raw('ITEM', '""')});`;
          break;
        }

        // Custom Procedures (My Blocks)
        case 'procedures_call': {
          const proccode = block.mutation?.proccode ?? '';
          const proc = proceduresByProccode.get(proccode);
          if (proc) {
            const args = proc.argIds.map((aid) => compileInput(block, aid, argScope, '0'));
            code = proc.warp
              ? `this.${proc.methodName}(${args.join(', ')});`
              : `yield* this.${proc.methodName}(${args.join(', ')});`;
          } else {
            recordUnsupported(blockId, op);
            code = `/* Unresolved custom block call: ${proccode} */`;
          }
          break;
        }

        // Pen Extension
        case 'pen_clear':
          code = `this.engine.clearPen();`;
          break;
        case 'pen_stamp':
          code = `this.engine.stampSprite(this);`;
          break;
        case 'pen_penDown':
          code = `this.setPenDown(true);`;
          break;
        case 'pen_penUp':
          code = `this.setPenDown(false);`;
          break;
        case 'pen_setPenColorToColor':
          code = `this.setPenColorHex(${raw('COLOR', '"#38bdf8"')});`;
          break;
        case 'pen_setPenColorParamTo':
          code = `this.setPenColorParam(${raw('COLOR_PARAM', '"color"')}, ${raw('VALUE', '50')});`;
          break;
        case 'pen_changePenColorParamBy':
          code = `this.changePenColorParam(${raw('COLOR_PARAM', '"color"')}, ${raw('VALUE', '10')});`;
          break;
        case 'pen_setPenSizeTo':
          code = `this.penSize = Math.max(1, ${num('SIZE')});`;
          break;
        case 'pen_changePenSizeBy':
          code = `this.penSize = Math.max(1, this.penSize + ${num('SIZE')});`;
          break;

        default:
          recordUnsupported(blockId, op);
          return `/* Unsupported Scratch block: ${op} */`;
      }

      if (code !== null) {
        blocksConverted++;
      }
      return code ?? '';
    };

    // Compile all top-level hat scripts
    const triggerRegistrations: string[] = [];
    const methods: string[] = [];
    let scriptsCount = 0;

    for (const [blockId, rawBlock] of Object.entries(blocks)) {
      if (!isBlockObject(rawBlock) || !rawBlock.topLevel) continue;
      const op = rawBlock.opcode;
      if (!HAT_OPCODES.has(op)) continue;

      scriptsCount++;
      blocksTotal++;
      blocksConverted++;

      const body = compileStack(rawBlock.next, new Map(), false);
      let baseName = 'onScript';
      let triggerEntry = '';

      switch (op) {
        case 'event_whenflagclicked':
          baseName = 'whenGreenFlagClicked';
          break;
        case 'event_whenkeypressed': {
          const key = getFieldVal(rawBlock, 'KEY_OPTION', 'space');
          baseName = `whenKey${toPascalCase(key, 'Key')}Pressed`;
          break;
        }
        case 'event_whenthisspriteclicked':
        case 'event_whenstageclicked':
          baseName = 'whenClicked';
          break;
        case 'event_whenbroadcastreceived': {
          const msg = getFieldVal(rawBlock, 'BROADCAST_OPTION', 'message1');
          baseName = `whenReceive${toPascalCase(msg, 'Message')}`;
          break;
        }
        case 'event_whenbackdropswitchesto': {
          const bd = getFieldVal(rawBlock, 'BACKDROP', 'backdrop1');
          baseName = `whenBackdrop${toPascalCase(bd, 'Backdrop')}`;
          break;
        }
        case 'control_start_as_clone':
          baseName = 'whenIStartAsClone';
          break;
        case 'event_whengreaterthan': {
          const menu = getFieldVal(rawBlock, 'WHENGREATERTHANMENU', 'TIMER');
          baseName = `when${toPascalCase(menu, 'Sensor')}GreaterThan`;
          break;
        }
      }

      const methodName = makeUniqueIdentifier(baseName, usedMethodNames);

      switch (op) {
        case 'event_whenflagclicked':
          triggerEntry = `{ type: 'greenFlag', handler: () => this.${methodName}() }`;
          break;
        case 'event_whenkeypressed': {
          const key = getFieldVal(rawBlock, 'KEY_OPTION', 'space');
          triggerEntry = `{ type: 'keyPressed', key: ${JSON.stringify(key)}, handler: () => this.${methodName}() }`;
          break;
        }
        case 'event_whenthisspriteclicked':
        case 'event_whenstageclicked':
          triggerEntry = `{ type: 'clicked', handler: () => this.${methodName}() }`;
          break;
        case 'event_whenbroadcastreceived': {
          const msg = getFieldVal(rawBlock, 'BROADCAST_OPTION', 'message1');
          triggerEntry = `{ type: 'broadcast', message: ${JSON.stringify(msg)}, handler: () => this.${methodName}() }`;
          break;
        }
        case 'event_whenbackdropswitchesto': {
          const bd = getFieldVal(rawBlock, 'BACKDROP', 'backdrop1');
          triggerEntry = `{ type: 'backdropSwitch', backdrop: ${JSON.stringify(bd)}, handler: () => this.${methodName}() }`;
          break;
        }
        case 'control_start_as_clone':
          triggerEntry = `{ type: 'cloneStart', handler: () => this.${methodName}() }`;
          break;
        case 'event_whengreaterthan': {
          const menu = getFieldVal(rawBlock, 'WHENGREATERTHANMENU', 'TIMER');
          const threshold = compileInput(rawBlock, 'VALUE', new Map(), '10');
          triggerEntry = `{ type: 'greaterThan', menu: ${JSON.stringify(menu)}, value: () => toNumber(${threshold}), handler: () => this.${methodName}() }`;
          break;
        }
      }

      triggerRegistrations.push(triggerEntry);
      methods.push(
        `  private *${methodName}(): ScriptGenerator {\n${body ? indentLines(body, 4) : '    // Empty script'}\n  }`
      );
    }

    // Compile Custom Procedures (My Blocks)
    for (const proc of proceduresByProccode.values()) {
      const defBlock = getBlock(proc.defBlockId);
      if (!defBlock) continue;
      scriptsCount++;
      blocksTotal++;
      blocksConverted++;

      const argScope = new Map<string, string>();
      proc.argNames.forEach((orig, idx) => {
        argScope.set(orig, proc.argTsNames[idx] ?? `arg${idx + 1}`);
      });

      const params = proc.argTsNames.map((n) => `${n}: ScratchValue`).join(', ');
      const body = compileStack(defBlock.next, argScope, proc.warp);
      const comment = options.includeComments
        ? `  // Custom Block: ${proc.proccode}${proc.warp ? ' (Run without screen refresh)' : ''}\n`
        : '';

      if (proc.warp) {
        methods.push(
          `${comment}  private ${proc.methodName}(${params}): void {\n${body ? indentLines(body, 4) : ''}\n  }`
        );
      } else {
        methods.push(
          `${comment}  private *${proc.methodName}(${params}): ScriptGenerator {\n${body ? indentLines(body, 4) : ''}\n  }`
        );
      }
    }

    // Emit costumes & sounds arrays
    const costumesLiteral = (target.costumes ?? [])
      .map((c) => {
        const md5ext = resolveMd5Ext(c);
        const exportPath = assetExportMap.get(md5ext) ?? `public/assets/${md5ext}`;
        const url = '/' + exportPath.replace(/^public\//, '');
        return `      { name: ${JSON.stringify(c.name)}, url: ${JSON.stringify(url)}, rotationCenterX: ${c.rotationCenterX ?? 0}, rotationCenterY: ${c.rotationCenterY ?? 0}, bitmapResolution: ${c.bitmapResolution ?? 1} }`;
      })
      .join(',\n');

    const soundsLiteral = (target.sounds ?? [])
      .map((s) => {
        const md5ext = resolveMd5Ext(s);
        const exportPath = assetExportMap.get(md5ext) ?? `public/assets/${md5ext}`;
        const url = '/' + exportPath.replace(/^public\//, '');
        return `      { name: ${JSON.stringify(s.name)}, url: ${JSON.stringify(url)}, rate: ${s.rate ?? 22050}, sampleCount: ${s.sampleCount ?? 0} }`;
      })
      .join(',\n');

    const varsMap = target.isStage ? stageVarsById : localVarsById;
    const listsMap = target.isStage ? stageListsById : localListsById;

    const varInterfaceName = `${className}Vars`;
    const listInterfaceName = `${className}Lists`;

    const varInterfaceFields = Array.from(varsMap.values())
      .map((v) => `  ${v.tsKey}: ScratchValue; // "${v.originalName}"`)
      .join('\n');
    const varInitFields = Array.from(varsMap.values())
      .map((v) => `    ${v.tsKey}: ${JSON.stringify(v.initialValue)}`)
      .join(',\n');

    const listInterfaceFields = Array.from(listsMap.values())
      .map((l) => `  ${l.tsKey}: ScratchValue[]; // "${l.originalName}"`)
      .join('\n');
    const listInitFields = Array.from(listsMap.values())
      .map((l) => `    ${l.tsKey}: ${JSON.stringify(l.initialItems)}`)
      .join(',\n');

    const baseClass = target.isStage ? 'StageBase' : 'SpriteBase';
    const stageTypeImport = !target.isStage && stageTarget ? `import type { Stage } from './Stage';\n` : '';
    const stageGetterOverride =
      !target.isStage && stageTarget
        ? `\n  public override get stage(): Stage {\n    return super.stage as Stage;\n  }\n`
        : '';

    const spriteInitLines = target.isStage
      ? `    this.currentCostume = ${target.currentCostume ?? 0};\n    this.volume = ${target.volume ?? 100};`
      : `    this.x = ${target.x ?? 0};
    this.y = ${target.y ?? 0};
    this.direction = ${target.direction ?? 90};
    this.size = ${target.size ?? 100};
    this.visible = ${target.visible ?? true};
    this.draggable = ${target.draggable ?? false};
    this.rotationStyle = ${JSON.stringify(target.rotationStyle ?? 'all around')};
    this.currentCostume = ${target.currentCostume ?? 0};
    this.volume = ${target.volume ?? 100};
    this.layerOrder = ${target.layerOrder ?? 1};`;

    const cloneMethod = target.isStage
      ? ''
      : `\n  public override clone(): ${className} {\n    const copy = new ${className}();\n    this.copyStateTo(copy);\n    return copy;\n  }\n`;

    const headerComment = options.includeComments
      ? `/**\n * Converted from Scratch ${target.isStage ? 'Stage' : 'Sprite'}: "${target.name}"\n * Costumes: ${(target.costumes ?? []).length} | Sounds: ${(target.sounds ?? []).length} | Scripts: ${scriptsCount}\n */\n`
      : '';

    const source = `${headerComment}import {
  ${baseClass},
  type ScratchValue,
  type ScriptGenerator,
  toNumber,
  toStringVal,
  toBoolean,
  scratchEquals,
  scratchCompare,
  scratchRandom,
  scratchMod,
  scratchMathOp,
  scratchCurrent,
  daysSince2000,
} from '../runtime/ScratchEngine';
${stageTypeImport}
export interface ${varInterfaceName} {
  [key: string]: ScratchValue;
${varInterfaceFields}
}

export interface ${listInterfaceName} {
  [key: string]: ScratchValue[];
${listInterfaceFields}
}

export class ${className} extends ${baseClass} {
  public override vars: ${varInterfaceName} = {
${varInitFields}
  };

  public override lists: ${listInterfaceName} = {
${listInitFields}
  };

  constructor() {
    super(${JSON.stringify(target.name)});
${spriteInitLines}

    this.costumes = [
${costumesLiteral}
    ];

    this.sounds = [
${soundsLiteral}
    ];

    this.triggers = [
${triggerRegistrations.map((t) => `      ${t}`).join(',\n')}
    ];
  }
${stageGetterOverride}${cloneMethod}
${methods.join('\n\n')}
}
`;

    if (!target.isStage) {
      spriteExports.push({
        className,
        fileName,
        spriteName: target.name,
        localVarMap: localVarsById,
        localListMap: localListsById,
      });
    }

    targetSummaries.push({
      name: target.name,
      className,
      fileName,
      isStage: target.isStage,
      scriptsCount,
      blocksTotal,
      blocksConverted,
      unsupportedOpcodes: Array.from(unsupportedSet),
      costumesCount: (target.costumes ?? []).length,
      soundsCount: (target.sounds ?? []).length,
      variablesCount: Object.keys(target.variables ?? {}).length,
      listsCount: Object.keys(target.lists ?? {}).length,
    });

    return {
      path: fileName,
      language: 'typescript',
      category: 'sprite',
      content: source,
      sizeBytes: new TextEncoder().encode(source).length,
    };
  };

  if (stageTarget) {
    generatedFiles.push(compileTarget(stageTarget));
  }
  for (const sprite of spriteTargets) {
    generatedFiles.push(compileTarget(sprite));
  }

  // Emit src/project.ts wiring Stage, Sprites, and Monitors
  const monitorLines = (project.monitors ?? [])
    .filter((m) => m.opcode === 'data_variable' || m.opcode === 'data_listcontents')
    .map((m) => {
      const isList = m.opcode === 'data_listcontents';
      const label = isList ? m.params?.LIST ?? m.id : m.params?.VARIABLE ?? m.id;
      const targetName = m.spriteName ?? stageTarget?.name ?? 'Stage';
      let variableKey = toCamelCase(label, 'var');
      if (!m.spriteName) {
        const binding = isList
          ? stageListsById.get(m.id) ?? stageListsByName.get(label)
          : stageVarsById.get(m.id) ?? stageVarsByName.get(label);
        if (binding) variableKey = binding.tsKey;
      } else {
        const sp = spriteExports.find((s) => s.spriteName === m.spriteName);
        const binding = isList ? sp?.localListMap.get(m.id) : sp?.localVarMap.get(m.id);
        if (binding) variableKey = binding.tsKey;
      }
      return `    { id: ${JSON.stringify(m.id)}, label: ${JSON.stringify(label)}, targetName: ${JSON.stringify(targetName)}, variableKey: ${JSON.stringify(variableKey)}, isList: ${isList}, x: ${m.x ?? 10}, y: ${m.y ?? 10}, visible: ${Boolean(m.visible)} }`;
    })
    .join(',\n');

  const spriteImports = spriteExports
    .map((s) => `import { ${s.className} } from './sprites/${s.className}';`)
    .join('\n');

  const projectTsSource = `import { ScratchEngine, type MonitorDefinition } from './runtime/ScratchEngine';
import { Stage } from './sprites/Stage';
${spriteImports}

export function createScratchProject(): ScratchEngine {
  const stage = new Stage();
  const sprites = [
${spriteExports.map((s) => `    new ${s.className}(),`).join('\n')}
  ];

  const monitors: MonitorDefinition[] = [
${monitorLines}
  ];

  return new ScratchEngine(stage, sprites, monitors);
}
`;

  generatedFiles.push({
    path: 'src/project.ts',
    language: 'typescript',
    category: 'app',
    content: projectTsSource,
    sizeBytes: new TextEncoder().encode(projectTsSource).length,
  });

  // Sort generated files logically
  const orderWeight = (f: GeneratedFile) => {
    if (f.path === 'src/project.ts') return 1;
    if (f.path === 'src/App.tsx' || f.path === 'src/main.ts') return 2;
    if (f.path === 'src/sprites/Stage.ts') return 3;
    if (f.category === 'sprite') return 4;
    if (f.category === 'runtime') return 5;
    if (f.category === 'app') return 6;
    return 7;
  };
  generatedFiles.sort((a, b) => orderWeight(a) - orderWeight(b) || a.path.localeCompare(b.path));

  const report: ConversionReport = {
    totalTargets: targetSummaries.length,
    totalScripts: targetSummaries.reduce((acc, t) => acc + t.scriptsCount, 0),
    totalBlocks: targetSummaries.reduce((acc, t) => acc + t.blocksTotal, 0),
    convertedBlocks: targetSummaries.reduce((acc, t) => acc + t.blocksConverted, 0),
    unsupportedCount: warnings.length,
    costumesTotal: archive.assets.filter((a) => a.kind === 'costume').length,
    backdropsTotal: archive.assets.filter((a) => a.kind === 'backdrop').length,
    soundsTotal: archive.assets.filter((a) => a.kind === 'sound').length,
    extensionsDetected: project.extensions ?? [],
    targets: targetSummaries,
    warnings,
    compileTimeMs: Math.max(1, Math.round(performance.now() - startTime)),
  };

  return {
    files: generatedFiles,
    assetExportMap,
    report,
  };
}
