export interface Sb3Project {
  targets: Sb3Target[];
  monitors?: Sb3Monitor[];
  extensions?: string[];
  meta?: {
    semver?: string;
    vm?: string;
    agent?: string;
  };
}

export interface Sb3Target {
  isStage: boolean;
  name: string;
  variables: Record<string, [string, string | number | boolean, boolean?]>;
  lists: Record<string, [string, (string | number | boolean)[]]>;
  broadcasts: Record<string, string>;
  blocks: Record<string, Sb3Block | Sb3TopLevelPrimitive>;
  comments?: Record<string, Sb3Comment>;
  currentCostume: number;
  costumes: Sb3Costume[];
  sounds: Sb3Sound[];
  volume: number;
  layerOrder: number;
  // Stage-specific
  tempo?: number;
  videoTransparency?: number;
  videoState?: string;
  textToSpeechLanguage?: string | null;
  // Sprite-specific
  visible?: boolean;
  x?: number;
  y?: number;
  size?: number;
  direction?: number;
  draggable?: boolean;
  rotationStyle?: 'all around' | 'left-right' | "don't rotate";
}

export type Sb3TopLevelPrimitive = [number, string | number, ...unknown[]];

export interface Sb3Block {
  opcode: string;
  next: string | null;
  parent: string | null;
  inputs: Record<string, Sb3Input>;
  fields: Record<string, [string | number | null, (string | null)?]>;
  shadow: boolean;
  topLevel: boolean;
  x?: number;
  y?: number;
  mutation?: Sb3Mutation;
}

/**
 * Scratch 3.0 input encoding:
 * [shadowStatus (1=shadow, 2=no shadow, 3=obscured shadow), valueOrBlockId, fallbackShadow?]
 */
export type Sb3Input = [number, string | Sb3Primitive | null, (string | Sb3Primitive | null)?];

export type Sb3Primitive = [number, string | number, ...unknown[]];

export interface Sb3Mutation {
  tagName?: string;
  children?: unknown[];
  proccode?: string;
  argumentids?: string;
  argumentnames?: string;
  argumentdefaults?: string;
  warp?: string | boolean;
  hasnext?: string | boolean;
}

export interface Sb3Comment {
  blockId: string | null;
  x: number;
  y: number;
  width: number;
  height: number;
  minimized: boolean;
  text: string;
}

export interface Sb3Costume {
  name: string;
  bitmapResolution?: number;
  dataFormat: string;
  assetId: string;
  md5ext?: string;
  rotationCenterX: number;
  rotationCenterY: number;
}

export interface Sb3Sound {
  name: string;
  assetId: string;
  dataFormat: string;
  md5ext?: string;
  rate?: number;
  sampleCount?: number;
}

export interface Sb3Monitor {
  id: string;
  mode: 'default' | 'large' | 'slider' | 'list';
  opcode: string;
  params: Record<string, string>;
  spriteName: string | null;
  value: unknown;
  width?: number;
  height?: number;
  x: number;
  y: number;
  visible: boolean;
  sliderMin?: number;
  sliderMax?: number;
  isDiscrete?: boolean;
}

export interface IndexedAsset {
  md5ext: string;
  assetId: string;
  name: string;
  kind: 'costume' | 'backdrop' | 'sound';
  targetName: string;
  dataFormat: string;
  exportPath: string;
  uncompressedSize: number;
  compressedSize: number;
  rotationCenterX?: number;
  rotationCenterY?: number;
  bitmapResolution?: number;
  rate?: number;
  sampleCount?: number;
}

export interface ParsedSb3Archive {
  fileName: string;
  projectTitle: string;
  totalFileSize: number;
  projectJsonSize: number;
  project: Sb3Project;
  assets: IndexedAsset[];
  uniqueZipAssets: Map<string, { uncompressedSize: number; compressedSize: number; mimeType: string }>;
  getAssetBlob: (md5ext: string) => Promise<Blob | null>;
  getAssetObjectUrl: (md5ext: string) => Promise<string | null>;
  dispose: () => void;
}

export interface CompilerOptions {
  targetTemplate: 'ai-studio-react' | 'standalone-ts';
  includeComments: boolean;
  readableAssetNames: boolean;
  strictTypes: boolean;
}

export interface GeneratedFile {
  path: string;
  language: 'typescript' | 'tsx' | 'json' | 'html' | 'css' | 'markdown';
  content: string;
  sizeBytes: number;
  category: 'config' | 'app' | 'runtime' | 'sprite' | 'manifest';
}

export interface TargetConversionSummary {
  name: string;
  className: string;
  fileName: string;
  isStage: boolean;
  scriptsCount: number;
  blocksTotal: number;
  blocksConverted: number;
  unsupportedOpcodes: string[];
  costumesCount: number;
  soundsCount: number;
  variablesCount: number;
  listsCount: number;
}

export interface ConversionWarning {
  targetName: string;
  blockId?: string;
  opcode: string;
  message: string;
}

export interface ConversionReport {
  totalTargets: number;
  totalScripts: number;
  totalBlocks: number;
  convertedBlocks: number;
  unsupportedCount: number;
  costumesTotal: number;
  backdropsTotal: number;
  soundsTotal: number;
  extensionsDetected: string[];
  targets: TargetConversionSummary[];
  warnings: ConversionWarning[];
  compileTimeMs: number;
}

export interface ConversionResult {
  files: GeneratedFile[];
  assetExportMap: Map<string, string>; // md5ext -> exportPath (e.g. public/assets/...)
  report: ConversionReport;
}
