// Filas tal como las devuelve PostgREST (snake_case). bigint llega como number.
export type UserRole = 'director' | 'admin' | 'rrhh' | 'empleado';
export type UserStatus = 'pending' | 'active' | 'suspended';
export type EmployeeState = 'activo' | 'suspendido' | 'baja';
export type PermModule =
  | 'companies' | 'employees' | 'salary' | 'payroll' | 'payroll_hours' | 'pay_schedules'
  | 'reports_financial' | 'reports_shared' | 'cash' | 'complaints' | 'announcements'
  | 'calendar' | 'chat' | 'users' | 'settings';
export type PermAction = 'view' | 'create' | 'edit' | 'authorize' | 'delete' | 'export' | 'share' | 'configure';

export interface AppUser {
  id: string; email: string; full_name: string; role: UserRole; status: UserStatus; created_at: string;
}

export interface PermissionGrant {
  id: string; user_id: string; module: PermModule; action: PermAction;
  company_id: string | null; department_id: string | null; group_id: string | null; employee_id: string | null;
}

export interface Company {
  id: string; trade_name: string; description: string | null; address: string | null;
  contact: Record<string, string>; is_active: boolean; created_at: string;
}

export interface FiscalEntity {
  id: string; company_id: string; legal_name: string; rfc: string | null; is_active: boolean;
}

export interface Department { id: string; company_id: string; name: string; is_active: boolean }
export interface Group { id: string; company_id: string; department_id: string; name: string; is_active: boolean }

export interface Employee {
  id: string; company_id: string; user_id: string | null; full_name: string;
  birth_date: string | null; curp: string | null; rfc: string | null; phone: string | null;
  email: string | null; address: string | null; hire_date: string | null;
  department_id: string; group_id: string | null; job_title: string | null; contract_type: string | null;
  state: EmployeeState; is_head_coach: boolean; created_at: string;
}

export interface CompensationRow {
  id: number; employee_id: string; company_id: string; hourly_rate_cents: number;
  previous_rate_cents: number | null; effective_from: string; created_at: string;
}

export interface StateHistoryRow {
  id: number; employee_id: string; from_state: EmployeeState | null; to_state: EmployeeState;
  effective_on: string; reason: string | null; changed_at: string;
}

export interface PayScheduleRow {
  id: string; company_id: string; scope: 'empresa' | 'departamento' | 'grupo' | 'empleado';
  department_id: string | null; group_id: string | null; employee_id: string | null;
  frequency: 'semanal' | 'quincenal' | 'mensual';
  weekly_weekday: number | null; biweekly_day_1: number | null; biweekly_day_2: number | null; monthly_day: number | null;
  weekend_rule: 'antes' | 'despues' | 'ninguno';
  effective_from: string; effective_to: string | null; reason: string; created_at: string;
}

export const ROLE_LABEL: Record<UserRole, string> = {
  director: 'Director', admin: 'Administrador', rrhh: 'Recursos Humanos', empleado: 'Empleado',
};
export const STATE_LABEL: Record<EmployeeState, string> = { activo: 'Activo', suspendido: 'Suspendido', baja: 'Baja' };
