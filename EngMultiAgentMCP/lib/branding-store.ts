import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'fs';
import { join } from 'path';

export interface BrandingConfig {
  eoiwTitle: string;
  eoiwLogoUrl: string;
  governanceTitle: string;
  governanceLogoUrl: string;
  headerColor: string;
  headerBorderColor: string;
}

const DEFAULTS: BrandingConfig = {
  eoiwTitle: 'EOIW - Agent Workspace',
  eoiwLogoUrl: '/eng-logo.png',
  governanceTitle: 'Eng Context Server',
  governanceLogoUrl: '/eng-logo.png',
  headerColor: '#10b981',
  headerBorderColor: '#059669',
};

const DATA_DIR = join(process.cwd(), '.data');
const FILE_PATH = join(DATA_DIR, 'branding.json');

function loadFromFile(): BrandingConfig {
  try {
    if (existsSync(FILE_PATH)) {
      const raw = readFileSync(FILE_PATH, 'utf-8');
      return { ...DEFAULTS, ...JSON.parse(raw) };
    }
  } catch { /* use defaults */ }
  return { ...DEFAULTS };
}

function saveToFile(config: BrandingConfig) {
  try {
    if (!existsSync(DATA_DIR)) mkdirSync(DATA_DIR, { recursive: true });
    writeFileSync(FILE_PATH, JSON.stringify(config, null, 2), 'utf-8');
  } catch (err) {
    console.error('[branding-store] Failed to persist:', err);
  }
}

const g = globalThis as unknown as { __GI_BRANDING__?: BrandingConfig };
if (!g.__GI_BRANDING__) {
  g.__GI_BRANDING__ = loadFromFile();
}
const store = g.__GI_BRANDING__!;

export function getBranding(): BrandingConfig {
  return { ...store };
}

export function updateBranding(patch: Partial<BrandingConfig>): BrandingConfig {
  if (patch.eoiwTitle !== undefined) store.eoiwTitle = patch.eoiwTitle;
  if (patch.eoiwLogoUrl !== undefined) store.eoiwLogoUrl = patch.eoiwLogoUrl;
  if (patch.governanceTitle !== undefined) store.governanceTitle = patch.governanceTitle;
  if (patch.governanceLogoUrl !== undefined) store.governanceLogoUrl = patch.governanceLogoUrl;
  if (patch.headerColor !== undefined) store.headerColor = patch.headerColor;
  if (patch.headerBorderColor !== undefined) store.headerBorderColor = patch.headerBorderColor;
  saveToFile(store);
  return { ...store };
}
