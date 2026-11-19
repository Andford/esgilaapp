// Selector de empresa: es un FILTRO de la interfaz, no una autorización.
// "Todas las empresas" ('') = consulta sin filtro; RLS decide qué filas regresan.
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { supabase } from './supabase';
import { useAuth } from './auth';
import type { Company, Department, Group } from './types';

interface CompanyState {
  companies: Company[];
  departments: Department[];
  groups: Group[];
  selected: string;                 // '' = todas
  setSelected: (id: string) => void;
  reload: () => Promise<void>;
  companyName: (id: string | null | undefined) => string;
  deptName: (id: string | null | undefined) => string;
  groupName: (id: string | null | undefined) => string;
}

const Ctx = createContext<CompanyState | null>(null);
const KEY = 'esgila.company';

function readStored(): string {
  try { return localStorage.getItem(KEY) ?? ''; } catch { return ''; }
}

export function CompanyProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [companies, setCompanies] = useState<Company[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [groups, setGroups] = useState<Group[]>([]);
  const [selected, setSel] = useState<string>(readStored);

  const reload = useCallback(async () => {
    if (!user || user.status !== 'active') { setCompanies([]); setDepartments([]); setGroups([]); return; }
    const [c, d, g] = await Promise.all([
      supabase.from('companies').select('*').order('trade_name'),
      supabase.from('departments').select('*').order('name'),
      supabase.from('groups').select('*').order('name'),
    ]);
    setCompanies((c.data as Company[]) ?? []);
    setDepartments((d.data as Department[]) ?? []);
    setGroups((g.data as Group[]) ?? []);
  }, [user]);

  useEffect(() => { reload(); }, [reload]);

  // Si la empresa guardada ya no es visible, se vuelve a "todas".
  useEffect(() => {
    if (selected && companies.length && !companies.some(c => c.id === selected)) setSel('');
  }, [companies, selected]);

  const value = useMemo<CompanyState>(() => {
    const byId = <T extends { id: string; name?: string; trade_name?: string }>(list: T[]) =>
      (id: string | null | undefined) => {
        const r = list.find(x => x.id === id);
        return r ? (r.trade_name ?? r.name ?? '') : '—';
      };
    return {
      companies, departments, groups, selected, reload,
      setSelected: (id) => { setSel(id); try { localStorage.setItem(KEY, id); } catch { /* sin almacenamiento */ } },
      companyName: byId(companies), deptName: byId(departments), groupName: byId(groups),
    };
  }, [companies, departments, groups, selected, reload]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useCompany(): CompanyState {
  const v = useContext(Ctx);
  if (!v) throw new Error('useCompany fuera de <CompanyProvider>');
  return v;
}
