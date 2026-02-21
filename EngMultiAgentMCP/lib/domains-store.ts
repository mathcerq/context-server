import { randomUUID } from 'crypto';

export interface DomainRecord {
  id: string;
  name: string;
  label: string;
  description: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

interface StoreShape {
  domains: DomainRecord[];
}

function bootstrap(): StoreShape {
  const now = new Date().toISOString();
  const seeds: Omit<DomainRecord, 'id' | 'createdAt' | 'updatedAt'>[] = [
    { name: 'Vendas', label: 'Vendas', description: 'Domínio de vendas e aquisição de clientes', isActive: true },
    { name: 'Suporte', label: 'Suporte', description: 'Domínio de suporte técnico e atendimento pós-venda', isActive: true },
    { name: 'Atendimento', label: 'Atendimento', description: 'Domínio de atendimento ao cliente', isActive: true },
    { name: 'Cobranca', label: 'Cobrança', description: 'Domínio de cobrança e faturamento', isActive: true },
    { name: 'Onboarding', label: 'Onboarding', description: 'Domínio de onboarding de novos clientes', isActive: true },
  ];

  return {
    domains: seeds.map((s) => ({ ...s, id: randomUUID(), createdAt: now, updatedAt: now }))
  };
}

const g = globalThis as unknown as { __GI_DOMAINS_STORE__?: StoreShape };
if (!g.__GI_DOMAINS_STORE__) {
  g.__GI_DOMAINS_STORE__ = bootstrap();
}
const store = g.__GI_DOMAINS_STORE__;

export function listDomains() {
  return store.domains;
}

export function findDomainById(id: string) {
  return store.domains.find((d) => d.id === id) || null;
}

export function createDomain(input: { name: string; label: string; description?: string }) {
  if (store.domains.some((d) => d.name.toLowerCase() === input.name.toLowerCase())) {
    throw new Error('Domain name already exists');
  }
  const now = new Date().toISOString();
  const domain: DomainRecord = {
    id: randomUUID(),
    name: input.name,
    label: input.label,
    description: input.description || '',
    isActive: true,
    createdAt: now,
    updatedAt: now
  };
  store.domains.push(domain);
  return domain;
}

export function updateDomain(id: string, patch: Partial<Omit<DomainRecord, 'id' | 'createdAt'>>) {
  const domain = findDomainById(id);
  if (!domain) return null;
  if (patch.name !== undefined) domain.name = patch.name;
  if (patch.label !== undefined) domain.label = patch.label;
  if (patch.description !== undefined) domain.description = patch.description;
  if (patch.isActive !== undefined) domain.isActive = patch.isActive;
  domain.updatedAt = new Date().toISOString();
  return domain;
}

export function deleteDomain(id: string) {
  const idx = store.domains.findIndex((d) => d.id === id);
  if (idx < 0) return false;
  store.domains.splice(idx, 1);
  return true;
}
