import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Building2,
  Calendar,
  Layers,
  DoorOpen,
  CreditCard,
  ClipboardList,
  Plus,
  Pencil,
  Trash2,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
} from 'lucide-react';
import {
  Button,
  Input,
  Label,
  Card,
  CardHeader,
  CardTitle,
  CardContent,
  CardDescription,
  Badge,
  Select,
  Textarea,
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
  Dialog,
  Alert,
  Spinner,
  LoadingPage,
  EmptyState,
  Tabs,
  ConfirmDialog,
  useToast,
  Pagination,
  SearchInput,
  StatCard,
} from '@/components/ui';
import api from '@/lib/api';
import { useAuth } from '@/contexts/AuthContext';

type TabId =
  | 'departments'
  | 'sessions'
  | 'semesters'
  | 'halls'
  | 'fee-structures'
  | 'exam-types';

interface Department {
  id: number;
  name: string;
  code: string;
  description: string | null;
  head_faculty_id: number | null;
  head_faculty_name?: string | null;
  is_active: number;
  created_at: string;
}

interface AcademicSession {
  id: number;
  name: string;
  start_date: string;
  end_date: string;
  is_current: number;
  is_active: number;
  created_at: string;
}

interface Semester {
  id: number;
  name: string;
  number: number;
  academic_session_id: number;
  academic_session_name: string;
  academic_session_start_date?: string;
  academic_session_end_date?: string;
  academic_session_is_current?: number;
  start_date: string | null;
  end_date: string | null;
  is_active: number;
  created_at: string;
}

interface Hall {
  id: number;
  name: string;
  code: string;
  building: string | null;
  floor: string | null;
  capacity: number;
  is_active: number;
  created_at: string;
}

interface FeeStructure {
  id: number;
  name: string;
  examination_type_id: number | null;
  examination_type_name: string | null;
  department_id: number | null;
  department_name: string | null;
  department_code: string | null;
  fee_component: string;
  amount: number;
  is_active: number;
  created_at: string;
}

interface ExaminationType {
  id: number;
  name: string;
  description: string | null;
  is_active: number;
  created_at: string;
}

interface ApiValidationError {
  field?: string;
  message: string;
}

interface ApiErrorPayload {
  error?: string;
  message?: string;
  errors?: ApiValidationError[];
}

interface AxiosLikeError {
  response?: {
    data?: ApiErrorPayload;
    status?: number;
  };
  message?: string;
}

interface DepartmentFormState {
  name: string;
  code: string;
  description: string;
  is_active: boolean;
}

interface SessionFormState {
  name: string;
  start_date: string;
  end_date: string;
  is_current: boolean;
  is_active: boolean;
}

interface SemesterFormState {
  name: string;
  number: string;
  academic_session_id: string;
  start_date: string;
  end_date: string;
  is_active: boolean;
}

interface HallFormState {
  name: string;
  code: string;
  building: string;
  floor: string;
  capacity: string;
  is_active: boolean;
}

interface FeeStructureFormState {
  name: string;
  examination_type_id: string;
  department_id: string;
  fee_component: string;
  amount: string;
  is_active: boolean;
}

interface ConfirmDeleteState {
  open: boolean;
  title: string;
  description: string;
  confirmText: string;
  onConfirm: (() => Promise<void>) | null;
}

const PAGE_SIZE = 10;

const INITIAL_DEPARTMENT_FORM: DepartmentFormState = {
  name: '',
  code: '',
  description: '',
  is_active: true,
};

const INITIAL_SESSION_FORM: SessionFormState = {
  name: '',
  start_date: '',
  end_date: '',
  is_current: false,
  is_active: true,
};

const INITIAL_SEMESTER_FORM: SemesterFormState = {
  name: '',
  number: '',
  academic_session_id: '',
  start_date: '',
  end_date: '',
  is_active: true,
};

const INITIAL_HALL_FORM: HallFormState = {
  name: '',
  code: '',
  building: '',
  floor: '',
  capacity: '',
  is_active: true,
};

const INITIAL_FEE_FORM: FeeStructureFormState = {
  name: '',
  examination_type_id: '',
  department_id: '',
  fee_component: '',
  amount: '',
  is_active: true,
};

function extractApiError(err: unknown, fallback: string): string {
  const axiosErr = err as AxiosLikeError;
  const data = axiosErr?.response?.data;
  if (data?.errors && Array.isArray(data.errors) && data.errors.length > 0) {
    return data.errors.map((e) => e.message).join(', ');
  }
  if (data?.error) return data.error;
  if (data?.message) return data.message;
  if (axiosErr?.message) return axiosErr.message;
  return fallback;
}

function formatDate(dateStr: string | null | undefined): string {
  if (!dateStr) return '—';
  const parsed = new Date(dateStr);
  if (Number.isNaN(parsed.getTime())) return dateStr;
  return parsed.toLocaleDateString('en-IN', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

function formatDateInput(dateStr: string | null | undefined): string {
  if (!dateStr) return '';
  return dateStr.slice(0, 10);
}

function formatCurrency(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount);
}

function paginateItems<T>(items: T[], page: number, pageSize: number): {
  pagedItems: T[];
  totalPages: number;
  safePage: number;
} {
  const totalPages = Math.max(1, Math.ceil(items.length / pageSize));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const start = (safePage - 1) * pageSize;
  return {
    pagedItems: items.slice(start, start + pageSize),
    totalPages,
    safePage,
  };
}

function StatusBadge({ isActive }: { isActive: number }) {
  return isActive ? (
    <Badge variant="success">Active</Badge>
  ) : (
    <Badge variant="secondary">Inactive</Badge>
  );
}

export default function DepartmentsPage() {
  const { user, loading: authLoading } = useAuth();
  const { toast } = useToast();

  const [activeTab, setActiveTab] = useState<TabId>('departments');
  const [searchQuery, setSearchQuery] = useState('');
  const [currentPage, setCurrentPage] = useState(1);

  const [departments, setDepartments] = useState<Department[]>([]);
  const [sessions, setSessions] = useState<AcademicSession[]>([]);
  const [semesters, setSemesters] = useState<Semester[]>([]);
  const [halls, setHalls] = useState<Hall[]>([]);
  const [feeStructures, setFeeStructures] = useState<FeeStructure[]>([]);
  const [examTypes, setExamTypes] = useState<ExaminationType[]>([]);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);

  // Dialog states
  const [deptDialogOpen, setDeptDialogOpen] = useState(false);
  const [editingDept, setEditingDept] = useState<Department | null>(null);
  const [deptForm, setDeptForm] = useState<DepartmentFormState>(INITIAL_DEPARTMENT_FORM);
  const [deptFormError, setDeptFormError] = useState<string | null>(null);

  const [sessionDialogOpen, setSessionDialogOpen] = useState(false);
  const [editingSession, setEditingSession] = useState<AcademicSession | null>(null);
  const [sessionForm, setSessionForm] = useState<SessionFormState>(INITIAL_SESSION_FORM);
  const [sessionFormError, setSessionFormError] = useState<string | null>(null);
  const [settingCurrentId, setSettingCurrentId] = useState<number | null>(null);

  const [semesterDialogOpen, setSemesterDialogOpen] = useState(false);
  const [editingSemester, setEditingSemester] = useState<Semester | null>(null);
  const [semesterForm, setSemesterForm] = useState<SemesterFormState>(INITIAL_SEMESTER_FORM);
  const [semesterFormError, setSemesterFormError] = useState<string | null>(null);

  const [hallDialogOpen, setHallDialogOpen] = useState(false);
  const [editingHall, setEditingHall] = useState<Hall | null>(null);
  const [hallForm, setHallForm] = useState<HallFormState>(INITIAL_HALL_FORM);
  const [hallFormError, setHallFormError] = useState<string | null>(null);

  const [feeDialogOpen, setFeeDialogOpen] = useState(false);
  const [editingFee, setEditingFee] = useState<FeeStructure | null>(null);
  const [feeForm, setFeeForm] = useState<FeeStructureFormState>(INITIAL_FEE_FORM);
  const [feeFormError, setFeeFormError] = useState<string | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [confirmState, setConfirmState] = useState<ConfirmDeleteState>({
    open: false,
    title: '',
    description: '',
    confirmText: 'Deactivate',
    onConfirm: null,
  });

  const fetchAllConfiguration = useCallback(async (isRefresh = false) => {
    if (isRefresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    setFetchError(null);

    try {
      const [deptRes, sessionRes, semRes, hallRes, feeRes, typeRes] = await Promise.all([
        api.get('/admin/departments'),
        api.get('/admin/academic-sessions'),
        api.get('/admin/semesters'),
        api.get('/admin/halls'),
        api.get('/admin/fee-structures'),
        api.get('/admin/examination-types'),
      ]);

      setDepartments(deptRes.data.departments || []);
      setSessions(sessionRes.data.academic_sessions || []);
      setSemesters(semRes.data.semesters || []);
      setHalls(hallRes.data.halls || []);
      setFeeStructures(feeRes.data.fee_structures || []);
      setExamTypes(typeRes.data.examination_types || []);
    } catch (err) {
      const message = extractApiError(err, 'Failed to load academic configuration.');
      setFetchError(message);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    if (!authLoading && user) {
      fetchAllConfiguration();
    }
  }, [authLoading, user, fetchAllConfiguration]);

  const handleTabChange = (tabId: string) => {
    setActiveTab(tabId as TabId);
    setSearchQuery('');
    setCurrentPage(1);
  };

  const handleSearchChange = (value: string) => {
    setSearchQuery(value);
    setCurrentPage(1);
  };

  const closeConfirmDialog = () => {
    if (deleting) return;
    setConfirmState((prev) => ({ ...prev, open: false, onConfirm: null }));
  };

  const executeConfirm = async () => {
    if (!confirmState.onConfirm) return;
    setDeleting(true);
    try {
      await confirmState.onConfirm();
      setConfirmState((prev) => ({ ...prev, open: false, onConfirm: null }));
    } finally {
      setDeleting(false);
    }
  };

  // =====================================================
  // DEPARTMENTS HANDLERS
  // =====================================================

  const openCreateDepartment = () => {
    setEditingDept(null);
    setDeptForm(INITIAL_DEPARTMENT_FORM);
    setDeptFormError(null);
    setDeptDialogOpen(true);
  };

  const openEditDepartment = (dept: Department) => {
    setEditingDept(dept);
    setDeptForm({
      name: dept.name,
      code: dept.code,
      description: dept.description || '',
      is_active: dept.is_active === 1,
    });
    setDeptFormError(null);
    setDeptDialogOpen(true);
  };

  const handleDepartmentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setDeptFormError(null);

    if (!deptForm.name.trim() || !deptForm.code.trim()) {
      setDeptFormError('Department name and code are required.');
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        name: deptForm.name.trim(),
        code: deptForm.code.trim().toUpperCase(),
        description: deptForm.description.trim() || null,
        ...(editingDept ? { is_active: deptForm.is_active ? 1 : 0 } : {}),
      };

      if (editingDept) {
        await api.put(`/admin/departments/${editingDept.id}`, payload);
        toast({ title: 'Department updated', description: `${payload.name} has been updated.`, variant: 'success' });
      } else {
        await api.post('/admin/departments', payload);
        toast({ title: 'Department created', description: `${payload.name} has been added.`, variant: 'success' });
      }

      setDeptDialogOpen(false);
      await fetchAllConfiguration(true);
    } catch (err) {
      const message = extractApiError(err, 'Failed to save department.');
      setDeptFormError(message);
      toast({ title: 'Error', description: message, variant: 'destructive' });
    } finally {
      setSubmitting(false);
    }
  };

  const promptDeleteDepartment = (dept: Department) => {
    setConfirmState({
      open: true,
      title: 'Deactivate Department',
      description: `Are you sure you want to deactivate "${dept.name}" (${dept.code})? Existing records linked to this department will be preserved.`,
      confirmText: 'Deactivate',
      onConfirm: async () => {
        try {
          await api.delete(`/admin/departments/${dept.id}`);
          toast({ title: 'Department deactivated', description: `${dept.name} is now inactive.`, variant: 'success' });
          await fetchAllConfiguration(true);
        } catch (err) {
          toast({
            title: 'Deactivation failed',
            description: extractApiError(err, 'Failed to deactivate department.'),
            variant: 'destructive',
          });
        }
      },
    });
  };

  // =====================================================
  // ACADEMIC SESSIONS HANDLERS
  // =====================================================

  const openCreateSession = () => {
    setEditingSession(null);
    setSessionForm(INITIAL_SESSION_FORM);
    setSessionFormError(null);
    setSessionDialogOpen(true);
  };

  const openEditSession = (session: AcademicSession) => {
    setEditingSession(session);
    setSessionForm({
      name: session.name,
      start_date: formatDateInput(session.start_date),
      end_date: formatDateInput(session.end_date),
      is_current: session.is_current === 1,
      is_active: session.is_active === 1,
    });
    setSessionFormError(null);
    setSessionDialogOpen(true);
  };

  const handleSessionSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSessionFormError(null);

    if (!sessionForm.name.trim() || !sessionForm.start_date || !sessionForm.end_date) {
      setSessionFormError('Session name, start date, and end date are required.');
      return;
    }

    if (new Date(sessionForm.start_date) > new Date(sessionForm.end_date)) {
      setSessionFormError('Start date cannot be later than end date.');
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        name: sessionForm.name.trim(),
        start_date: sessionForm.start_date,
        end_date: sessionForm.end_date,
        is_current: sessionForm.is_current,
        ...(editingSession ? { is_active: sessionForm.is_active ? 1 : 0 } : {}),
      };

      if (editingSession) {
        await api.put(`/admin/academic-sessions/${editingSession.id}`, payload);
        toast({ title: 'Academic session updated', description: `${payload.name} has been updated.`, variant: 'success' });
      } else {
        await api.post('/admin/academic-sessions', payload);
        toast({ title: 'Academic session created', description: `${payload.name} has been added.`, variant: 'success' });
      }

      setSessionDialogOpen(false);
      await fetchAllConfiguration(true);
    } catch (err) {
      const message = extractApiError(err, 'Failed to save academic session.');
      setSessionFormError(message);
      toast({ title: 'Error', description: message, variant: 'destructive' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleSetCurrentSession = async (session: AcademicSession) => {
    setSettingCurrentId(session.id);
    try {
      await api.put(`/admin/academic-sessions/${session.id}`, {
        is_current: true,
        is_active: 1,
      });
      toast({
        title: 'Current session updated',
        description: `${session.name} is now set as the current academic session.`,
        variant: 'success',
      });
      await fetchAllConfiguration(true);
    } catch (err) {
      toast({
        title: 'Failed to update current session',
        description: extractApiError(err, 'Could not set current academic session.'),
        variant: 'destructive',
      });
    } finally {
      setSettingCurrentId(null);
    }
  };

  const promptDeleteSession = (session: AcademicSession) => {
    setConfirmState({
      open: true,
      title: 'Deactivate Academic Session',
      description: `Are you sure you want to deactivate "${session.name}"?`,
      confirmText: 'Deactivate',
      onConfirm: async () => {
        try {
          await api.delete(`/admin/academic-sessions/${session.id}`);
          toast({ title: 'Academic session deactivated', description: `${session.name} is now inactive.`, variant: 'success' });
          await fetchAllConfiguration(true);
        } catch (err) {
          toast({
            title: 'Deactivation failed',
            description: extractApiError(err, 'Failed to deactivate academic session.'),
            variant: 'destructive',
          });
        }
      },
    });
  };

  // =====================================================
  // SEMESTERS HANDLERS
  // =====================================================

  const openCreateSemester = () => {
    setEditingSemester(null);
    const defaultSession = sessions.find((s) => s.is_current === 1) || sessions[0];
    setSemesterForm({
      ...INITIAL_SEMESTER_FORM,
      academic_session_id: defaultSession ? String(defaultSession.id) : '',
    });
    setSemesterFormError(null);
    setSemesterDialogOpen(true);
  };

  const openEditSemester = (semester: Semester) => {
    setEditingSemester(semester);
    setSemesterForm({
      name: semester.name,
      number: String(semester.number),
      academic_session_id: String(semester.academic_session_id),
      start_date: formatDateInput(semester.start_date),
      end_date: formatDateInput(semester.end_date),
      is_active: semester.is_active === 1,
    });
    setSemesterFormError(null);
    setSemesterDialogOpen(true);
  };

  const handleSemesterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSemesterFormError(null);

    const parsedNum = Number(semesterForm.number);
    if (!semesterForm.name.trim()) {
      setSemesterFormError('Semester name is required.');
      return;
    }
    if (!Number.isInteger(parsedNum) || parsedNum <= 0) {
      setSemesterFormError('Semester number must be a positive integer.');
      return;
    }
    if (!semesterForm.academic_session_id) {
      setSemesterFormError('Academic session is required.');
      return;
    }
    if (
      semesterForm.start_date &&
      semesterForm.end_date &&
      new Date(semesterForm.start_date) > new Date(semesterForm.end_date)
    ) {
      setSemesterFormError('Start date cannot be later than end date.');
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        name: semesterForm.name.trim(),
        number: parsedNum,
        academic_session_id: Number(semesterForm.academic_session_id),
        start_date: semesterForm.start_date || null,
        end_date: semesterForm.end_date || null,
        ...(editingSemester ? { is_active: semesterForm.is_active ? 1 : 0 } : {}),
      };

      if (editingSemester) {
        await api.put(`/admin/semesters/${editingSemester.id}`, payload);
        toast({ title: 'Semester updated', description: `${payload.name} has been updated.`, variant: 'success' });
      } else {
        await api.post('/admin/semesters', payload);
        toast({ title: 'Semester created', description: `${payload.name} has been added.`, variant: 'success' });
      }

      setSemesterDialogOpen(false);
      await fetchAllConfiguration(true);
    } catch (err) {
      const message = extractApiError(err, 'Failed to save semester.');
      setSemesterFormError(message);
      toast({ title: 'Error', description: message, variant: 'destructive' });
    } finally {
      setSubmitting(false);
    }
  };

  // =====================================================
  // HALLS HANDLERS
  // =====================================================

  const openCreateHall = () => {
    setEditingHall(null);
    setHallForm(INITIAL_HALL_FORM);
    setHallFormError(null);
    setHallDialogOpen(true);
  };

  const openEditHall = (hall: Hall) => {
    setEditingHall(hall);
    setHallForm({
      name: hall.name,
      code: hall.code,
      building: hall.building || '',
      floor: hall.floor || '',
      capacity: String(hall.capacity ?? 0),
      is_active: hall.is_active === 1,
    });
    setHallFormError(null);
    setHallDialogOpen(true);
  };

  const handleHallSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setHallFormError(null);

    if (!hallForm.name.trim() || !hallForm.code.trim()) {
      setHallFormError('Hall name and code are required.');
      return;
    }

    const parsedCapacity = hallForm.capacity.trim() === '' ? 0 : Number(hallForm.capacity);
    if (!Number.isInteger(parsedCapacity) || parsedCapacity < 0) {
      setHallFormError('Capacity must be a non-negative integer.');
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        name: hallForm.name.trim(),
        code: hallForm.code.trim().toUpperCase(),
        building: hallForm.building.trim() || null,
        floor: hallForm.floor.trim() || null,
        capacity: parsedCapacity,
        ...(editingHall ? { is_active: hallForm.is_active ? 1 : 0 } : {}),
      };

      if (editingHall) {
        await api.put(`/admin/halls/${editingHall.id}`, payload);
        toast({ title: 'Hall updated', description: `${payload.name} has been updated.`, variant: 'success' });
      } else {
        await api.post('/admin/halls', payload);
        toast({ title: 'Hall created', description: `${payload.name} has been added.`, variant: 'success' });
      }

      setHallDialogOpen(false);
      await fetchAllConfiguration(true);
    } catch (err) {
      const message = extractApiError(err, 'Failed to save hall.');
      setHallFormError(message);
      toast({ title: 'Error', description: message, variant: 'destructive' });
    } finally {
      setSubmitting(false);
    }
  };

  const promptDeleteHall = (hall: Hall) => {
    setConfirmState({
      open: true,
      title: 'Deactivate Examination Hall',
      description: `Are you sure you want to deactivate hall "${hall.name}" (${hall.code})?`,
      confirmText: 'Deactivate',
      onConfirm: async () => {
        try {
          await api.delete(`/admin/halls/${hall.id}`);
          toast({ title: 'Hall deactivated', description: `${hall.name} is now inactive.`, variant: 'success' });
          await fetchAllConfiguration(true);
        } catch (err) {
          toast({
            title: 'Deactivation failed',
            description: extractApiError(err, 'Failed to deactivate hall.'),
            variant: 'destructive',
          });
        }
      },
    });
  };

  // =====================================================
  // FEE STRUCTURES HANDLERS
  // =====================================================

  const openCreateFee = () => {
    setEditingFee(null);
    setFeeForm(INITIAL_FEE_FORM);
    setFeeFormError(null);
    setFeeDialogOpen(true);
  };

  const openEditFee = (fee: FeeStructure) => {
    setEditingFee(fee);
    setFeeForm({
      name: fee.name,
      examination_type_id: fee.examination_type_id ? String(fee.examination_type_id) : '',
      department_id: fee.department_id ? String(fee.department_id) : '',
      fee_component: fee.fee_component,
      amount: String(fee.amount),
      is_active: fee.is_active === 1,
    });
    setFeeFormError(null);
    setFeeDialogOpen(true);
  };

  const handleFeeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeeFormError(null);

    if (!feeForm.name.trim() || !feeForm.fee_component.trim()) {
      setFeeFormError('Fee structure name and fee component are required.');
      return;
    }

    const parsedAmount = Number(feeForm.amount);
    if (feeForm.amount.trim() === '' || !Number.isFinite(parsedAmount) || parsedAmount < 0) {
      setFeeFormError('Amount must be a valid non-negative number.');
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        name: feeForm.name.trim(),
        examination_type_id: feeForm.examination_type_id ? Number(feeForm.examination_type_id) : null,
        department_id: feeForm.department_id ? Number(feeForm.department_id) : null,
        fee_component: feeForm.fee_component.trim(),
        amount: parsedAmount,
        ...(editingFee ? { is_active: feeForm.is_active ? 1 : 0 } : {}),
      };

      if (editingFee) {
        await api.put(`/admin/fee-structures/${editingFee.id}`, payload);
        toast({ title: 'Fee structure updated', description: `${payload.name} has been updated.`, variant: 'success' });
      } else {
        await api.post('/admin/fee-structures', payload);
        toast({ title: 'Fee structure created', description: `${payload.name} has been added.`, variant: 'success' });
      }

      setFeeDialogOpen(false);
      await fetchAllConfiguration(true);
    } catch (err) {
      const message = extractApiError(err, 'Failed to save fee structure.');
      setFeeFormError(message);
      toast({ title: 'Error', description: message, variant: 'destructive' });
    } finally {
      setSubmitting(false);
    }
  };

  const promptDeleteFee = (fee: FeeStructure) => {
    setConfirmState({
      open: true,
      title: 'Deactivate Fee Structure',
      description: `Are you sure you want to deactivate "${fee.name}" (${fee.fee_component})?`,
      confirmText: 'Deactivate',
      onConfirm: async () => {
        try {
          await api.delete(`/admin/fee-structures/${fee.id}`);
          toast({ title: 'Fee structure deactivated', description: `${fee.name} is now inactive.`, variant: 'success' });
          await fetchAllConfiguration(true);
        } catch (err) {
          toast({
            title: 'Deactivation failed',
            description: extractApiError(err, 'Failed to deactivate fee structure.'),
            variant: 'destructive',
          });
        }
      },
    });
  };

  // =====================================================
  // FILTERED & PAGINATED DATA
  // =====================================================

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const filteredDepartments = useMemo(() => {
    if (!normalizedQuery) return departments;
    return departments.filter(
      (d) =>
        d.name.toLowerCase().includes(normalizedQuery) ||
        d.code.toLowerCase().includes(normalizedQuery) ||
        (d.description || '').toLowerCase().includes(normalizedQuery)
    );
  }, [departments, normalizedQuery]);

  const filteredSessions = useMemo(() => {
    if (!normalizedQuery) return sessions;
    return sessions.filter((s) => s.name.toLowerCase().includes(normalizedQuery));
  }, [sessions, normalizedQuery]);

  const filteredSemesters = useMemo(() => {
    if (!normalizedQuery) return semesters;
    return semesters.filter(
      (s) =>
        s.name.toLowerCase().includes(normalizedQuery) ||
        String(s.number).includes(normalizedQuery) ||
        (s.academic_session_name || '').toLowerCase().includes(normalizedQuery)
    );
  }, [semesters, normalizedQuery]);

  const filteredHalls = useMemo(() => {
    if (!normalizedQuery) return halls;
    return halls.filter(
      (h) =>
        h.name.toLowerCase().includes(normalizedQuery) ||
        h.code.toLowerCase().includes(normalizedQuery) ||
        (h.building || '').toLowerCase().includes(normalizedQuery) ||
        (h.floor || '').toLowerCase().includes(normalizedQuery)
    );
  }, [halls, normalizedQuery]);

  const filteredFeeStructures = useMemo(() => {
    if (!normalizedQuery) return feeStructures;
    return feeStructures.filter(
      (f) =>
        f.name.toLowerCase().includes(normalizedQuery) ||
        f.fee_component.toLowerCase().includes(normalizedQuery) ||
        (f.examination_type_name || '').toLowerCase().includes(normalizedQuery) ||
        (f.department_name || '').toLowerCase().includes(normalizedQuery) ||
        (f.department_code || '').toLowerCase().includes(normalizedQuery)
    );
  }, [feeStructures, normalizedQuery]);

  const filteredExamTypes = useMemo(() => {
    if (!normalizedQuery) return examTypes;
    return examTypes.filter(
      (t) =>
        t.name.toLowerCase().includes(normalizedQuery) ||
        (t.description || '').toLowerCase().includes(normalizedQuery)
    );
  }, [examTypes, normalizedQuery]);

  const currentSession = useMemo(
    () => sessions.find((s) => s.is_current === 1 && s.is_active === 1),
    [sessions]
  );

  const totalHallCapacity = useMemo(
    () => halls.filter((h) => h.is_active === 1).reduce((sum, h) => sum + (h.capacity || 0), 0),
    [halls]
  );

  const departmentOptions = useMemo(
    () =>
      departments
        .filter((d) => d.is_active === 1)
        .map((d) => ({ value: String(d.id), label: `${d.name} (${d.code})` })),
    [departments]
  );

  const sessionOptions = useMemo(
    () =>
      sessions
        .filter((s) => s.is_active === 1)
        .map((s) => ({
          value: String(s.id),
          label: s.is_current === 1 ? `${s.name} (Current)` : s.name,
        })),
    [sessions]
  );

  const examTypeOptions = useMemo(
    () =>
      examTypes
        .filter((t) => t.is_active !== 0)
        .map((t) => ({ value: String(t.id), label: t.name })),
    [examTypes]
  );

  const tabs = [
    { id: 'departments', label: 'Departments', count: departments.length },
    { id: 'sessions', label: 'Academic Sessions', count: sessions.length },
    { id: 'semesters', label: 'Semesters', count: semesters.length },
    { id: 'halls', label: 'Halls', count: halls.length },
    { id: 'fee-structures', label: 'Fee Structures', count: feeStructures.length },
    { id: 'exam-types', label: 'Exam Types', count: examTypes.length },
  ];

  const tabMeta: Record<
    TabId,
    { title: string; description: string; searchPlaceholder: string; addLabel?: string; onAdd?: () => void }
  > = {
    departments: {
      title: 'Departments',
      description: 'Manage academic departments and their identifying codes.',
      searchPlaceholder: 'Search departments by name, code, or description...',
      addLabel: 'Add Department',
      onAdd: openCreateDepartment,
    },
    sessions: {
      title: 'Academic Sessions',
      description: 'Configure academic years and set the active current session.',
      searchPlaceholder: 'Search academic sessions...',
      addLabel: 'Add Session',
      onAdd: openCreateSession,
    },
    semesters: {
      title: 'Semesters',
      description: 'Define semester terms linked to academic sessions.',
      searchPlaceholder: 'Search semesters by name, number, or session...',
      addLabel: 'Add Semester',
      onAdd: openCreateSemester,
    },
    halls: {
      title: 'Examination Halls',
      description: 'Manage examination venues, locations, and seating capacities.',
      searchPlaceholder: 'Search halls by name, code, building, or floor...',
      addLabel: 'Add Hall',
      onAdd: openCreateHall,
    },
    'fee-structures': {
      title: 'Fee Structures',
      description: 'Set examination fee components by exam type and department.',
      searchPlaceholder: 'Search fee structures by name, type, department, or component...',
      addLabel: 'Add Fee Structure',
      onAdd: openCreateFee,
    },
    'exam-types': {
      title: 'Examination Types',
      description: 'Configured examination categories available in the system.',
      searchPlaceholder: 'Search exam types...',
    },
  };

  if (authLoading || loading) {
    return <LoadingPage />;
  }

  const activeMeta = tabMeta[activeTab];

  const renderTabContent = () => {
    if (activeTab === 'departments') {
      const { pagedItems, totalPages, safePage } = paginateItems(filteredDepartments, currentPage, PAGE_SIZE);
      if (filteredDepartments.length === 0) {
        return (
          <EmptyState
            icon={<Building2 className="h-12 w-12" />}
            title={normalizedQuery ? 'No matching departments' : 'No departments configured'}
            description={
              normalizedQuery
                ? 'Try adjusting your search criteria.'
                : 'Create your first academic department to organize courses, faculty, and students.'
            }
            action={
              !normalizedQuery ? (
                <Button onClick={openCreateDepartment}>
                  <Plus className="h-4 w-4 mr-2" />
                  Add Department
                </Button>
              ) : undefined
            }
          />
        );
      }

      return (
        <>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Code</TableHead>
                <TableHead>Description</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {pagedItems.map((dept) => (
                <TableRow key={dept.id}>
                  <TableCell className="font-medium text-gray-900">
                    <div className="flex items-center gap-2">
                      <span>{dept.name}</span>
                      {dept.is_active === 0 && <StatusBadge isActive={dept.is_active} />}
                    </div>
                  </TableCell>
                  <TableCell>
                    <Badge variant="outline">{dept.code}</Badge>
                  </TableCell>
                  <TableCell className="text-gray-600 max-w-md">
                    {dept.description || <span className="text-gray-400">No description</span>}
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="inline-flex items-center justify-end gap-2">
                      <Button variant="outline" size="sm" onClick={() => openEditDepartment(dept)}>
                        <Pencil className="h-3.5 w-3.5 mr-1" />
                        Edit
                      </Button>
                      {dept.is_active === 1 && (
                        <Button
                          variant="outline"
                          size="sm"
                          className="text-red-600 hover:text-red-700 hover:bg-red-50"
                          onClick={() => promptDeleteDepartment(dept)}
                        >
                          <Trash2 className="h-3.5 w-3.5 mr-1" />
                          Delete
                        </Button>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <Pagination currentPage={safePage} totalPages={totalPages} onPageChange={setCurrentPage} />
        </>
      );
    }

    if (activeTab === 'sessions') {
      const { pagedItems, totalPages, safePage } = paginateItems(filteredSessions, currentPage, PAGE_SIZE);
      if (filteredSessions.length === 0) {
        return (
          <EmptyState
            icon={<Calendar className="h-12 w-12" />}
            title={normalizedQuery ? 'No matching academic sessions' : 'No academic sessions found'}
            description={
              normalizedQuery
                ? 'Try adjusting your search criteria.'
                : 'Create an academic session to manage semesters and examinations.'
            }
            action={
              !normalizedQuery ? (
                <Button onClick={openCreateSession}>
                  <Plus className="h-4 w-4 mr-2" />
                  Add Session
                </Button>
              ) : undefined
            }
          />
        );
      }

      return (
        <>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Start Date</TableHead>
                <TableHead>End Date</TableHead>
                <TableHead>Is Current</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {pagedItems.map((session) => (
                <TableRow key={session.id}>
                  <TableCell className="font-medium text-gray-900">
                    <div className="flex items-center gap-2">
                      <span>{session.name}</span>
                      {session.is_active === 0 && <StatusBadge isActive={session.is_active} />}
                    </div>
                  </TableCell>
                  <TableCell className="text-gray-600">{formatDate(session.start_date)}</TableCell>
                  <TableCell className="text-gray-600">{formatDate(session.end_date)}</TableCell>
                  <TableCell>
                    {session.is_current === 1 ? (
                      <Badge variant="success">Current Session</Badge>
                    ) : (
                      <Badge variant="secondary">No</Badge>
                    )}
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="inline-flex items-center justify-end gap-2">
                      {session.is_current !== 1 && (
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={settingCurrentId === session.id}
                          onClick={() => handleSetCurrentSession(session)}
                        >
                          {settingCurrentId === session.id ? (
                            <Spinner className="h-3.5 w-3.5 mr-1" />
                          ) : (
                            <CheckCircle2 className="h-3.5 w-3.5 mr-1 text-green-600" />
                          )}
                          Set Current
                        </Button>
                      )}
                      <Button variant="outline" size="sm" onClick={() => openEditSession(session)}>
                        <Pencil className="h-3.5 w-3.5 mr-1" />
                        Edit
                      </Button>
                      {session.is_active === 1 && (
                        <Button
                          variant="outline"
                          size="sm"
                          className="text-red-600 hover:text-red-700 hover:bg-red-50"
                          onClick={() => promptDeleteSession(session)}
                        >
                          <Trash2 className="h-3.5 w-3.5 mr-1" />
                          Delete
                        </Button>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <Pagination currentPage={safePage} totalPages={totalPages} onPageChange={setCurrentPage} />
        </>
      );
    }

    if (activeTab === 'semesters') {
      const { pagedItems, totalPages, safePage } = paginateItems(filteredSemesters, currentPage, PAGE_SIZE);
      if (filteredSemesters.length === 0) {
        return (
          <EmptyState
            icon={<Layers className="h-12 w-12" />}
            title={normalizedQuery ? 'No matching semesters' : 'No semesters configured'}
            description={
              normalizedQuery
                ? 'Try adjusting your search criteria.'
                : 'Add semesters linked to an academic session.'
            }
            action={
              !normalizedQuery ? (
                <Button onClick={openCreateSemester} disabled={sessions.length === 0}>
                  <Plus className="h-4 w-4 mr-2" />
                  Add Semester
                </Button>
              ) : undefined
            }
          />
        );
      }

      return (
        <>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Number</TableHead>
                <TableHead>Academic Session</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {pagedItems.map((semester) => (
                <TableRow key={semester.id}>
                  <TableCell className="font-medium text-gray-900">
                    <div className="flex items-center gap-2">
                      <span>{semester.name}</span>
                      {semester.is_active === 0 && <StatusBadge isActive={semester.is_active} />}
                    </div>
                    {(semester.start_date || semester.end_date) && (
                      <div className="text-xs text-gray-500 mt-0.5">
                        {formatDate(semester.start_date)} — {formatDate(semester.end_date)}
                      </div>
                    )}
                  </TableCell>
                  <TableCell>
                    <Badge variant="default">Sem {semester.number}</Badge>
                  </TableCell>
                  <TableCell className="text-gray-700">
                    <div className="flex items-center gap-2">
                      <span>{semester.academic_session_name}</span>
                      {semester.academic_session_is_current === 1 && (
                        <Badge variant="success">Current</Badge>
                      )}
                    </div>
                  </TableCell>
                  <TableCell className="text-right">
                    <Button variant="outline" size="sm" onClick={() => openEditSemester(semester)}>
                      <Pencil className="h-3.5 w-3.5 mr-1" />
                      Edit
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <Pagination currentPage={safePage} totalPages={totalPages} onPageChange={setCurrentPage} />
        </>
      );
    }

    if (activeTab === 'halls') {
      const { pagedItems, totalPages, safePage } = paginateItems(filteredHalls, currentPage, PAGE_SIZE);
      if (filteredHalls.length === 0) {
        return (
          <EmptyState
            icon={<DoorOpen className="h-12 w-12" />}
            title={normalizedQuery ? 'No matching halls' : 'No examination halls configured'}
            description={
              normalizedQuery
                ? 'Try adjusting your search criteria.'
                : 'Add examination halls with seating capacities for exam scheduling and seating plans.'
            }
            action={
              !normalizedQuery ? (
                <Button onClick={openCreateHall}>
                  <Plus className="h-4 w-4 mr-2" />
                  Add Hall
                </Button>
              ) : undefined
            }
          />
        );
      }

      return (
        <>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Code</TableHead>
                <TableHead>Building</TableHead>
                <TableHead>Floor</TableHead>
                <TableHead>Capacity</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {pagedItems.map((hall) => (
                <TableRow key={hall.id}>
                  <TableCell className="font-medium text-gray-900">
                    <div className="flex items-center gap-2">
                      <span>{hall.name}</span>
                      {hall.is_active === 0 && <StatusBadge isActive={hall.is_active} />}
                    </div>
                  </TableCell>
                  <TableCell>
                    <Badge variant="outline">{hall.code}</Badge>
                  </TableCell>
                  <TableCell className="text-gray-600">{hall.building || '—'}</TableCell>
                  <TableCell className="text-gray-600">{hall.floor || '—'}</TableCell>
                  <TableCell className="font-medium text-gray-900">{hall.capacity} seats</TableCell>
                  <TableCell className="text-right">
                    <div className="inline-flex items-center justify-end gap-2">
                      <Button variant="outline" size="sm" onClick={() => openEditHall(hall)}>
                        <Pencil className="h-3.5 w-3.5 mr-1" />
                        Edit
                      </Button>
                      {hall.is_active === 1 && (
                        <Button
                          variant="outline"
                          size="sm"
                          className="text-red-600 hover:text-red-700 hover:bg-red-50"
                          onClick={() => promptDeleteHall(hall)}
                        >
                          <Trash2 className="h-3.5 w-3.5 mr-1" />
                          Delete
                        </Button>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <Pagination currentPage={safePage} totalPages={totalPages} onPageChange={setCurrentPage} />
        </>
      );
    }

    if (activeTab === 'fee-structures') {
      const { pagedItems, totalPages, safePage } = paginateItems(filteredFeeStructures, currentPage, PAGE_SIZE);
      if (filteredFeeStructures.length === 0) {
        return (
          <EmptyState
            icon={<CreditCard className="h-12 w-12" />}
            title={normalizedQuery ? 'No matching fee structures' : 'No fee structures configured'}
            description={
              normalizedQuery
                ? 'Try adjusting your search criteria.'
                : 'Define examination fee structures for departments and exam types.'
            }
            action={
              !normalizedQuery ? (
                <Button onClick={openCreateFee}>
                  <Plus className="h-4 w-4 mr-2" />
                  Add Fee Structure
                </Button>
              ) : undefined
            }
          />
        );
      }

      return (
        <>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Exam Type</TableHead>
                <TableHead>Department</TableHead>
                <TableHead>Component</TableHead>
                <TableHead>Amount</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {pagedItems.map((fee) => (
                <TableRow key={fee.id}>
                  <TableCell className="font-medium text-gray-900">
                    <div className="flex items-center gap-2">
                      <span>{fee.name}</span>
                      {fee.is_active === 0 && <StatusBadge isActive={fee.is_active} />}
                    </div>
                  </TableCell>
                  <TableCell className="text-gray-700">
                    {fee.examination_type_name || <span className="text-gray-400">All Exam Types</span>}
                  </TableCell>
                  <TableCell className="text-gray-700">
                    {fee.department_name ? (
                      <span>
                        {fee.department_name}
                        {fee.department_code ? ` (${fee.department_code})` : ''}
                      </span>
                    ) : (
                      <span className="text-gray-400">All Departments</span>
                    )}
                  </TableCell>
                  <TableCell>
                    <Badge variant="secondary">{fee.fee_component}</Badge>
                  </TableCell>
                  <TableCell className="font-semibold text-gray-900">{formatCurrency(fee.amount)}</TableCell>
                  <TableCell className="text-right">
                    <div className="inline-flex items-center justify-end gap-2">
                      <Button variant="outline" size="sm" onClick={() => openEditFee(fee)}>
                        <Pencil className="h-3.5 w-3.5 mr-1" />
                        Edit
                      </Button>
                      {fee.is_active === 1 && (
                        <Button
                          variant="outline"
                          size="sm"
                          className="text-red-600 hover:text-red-700 hover:bg-red-50"
                          onClick={() => promptDeleteFee(fee)}
                        >
                          <Trash2 className="h-3.5 w-3.5 mr-1" />
                          Delete
                        </Button>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <Pagination currentPage={safePage} totalPages={totalPages} onPageChange={setCurrentPage} />
        </>
      );
    }

    // Exam Types tab
    const { pagedItems, totalPages, safePage } = paginateItems(filteredExamTypes, currentPage, PAGE_SIZE);
    if (filteredExamTypes.length === 0) {
      return (
        <EmptyState
          icon={<ClipboardList className="h-12 w-12" />}
          title={normalizedQuery ? 'No matching examination types' : 'No examination types available'}
          description={
            normalizedQuery
              ? 'Try adjusting your search criteria.'
              : 'No examination types have been seeded or configured yet.'
          }
        />
      );
    }

    return (
      <>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead>Description</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {pagedItems.map((type) => (
              <TableRow key={type.id}>
                <TableCell className="font-medium text-gray-900">
                  <div className="flex items-center gap-2">
                    <span>{type.name}</span>
                    {type.is_active === 0 && <StatusBadge isActive={type.is_active} />}
                  </div>
                </TableCell>
                <TableCell className="text-gray-600">
                  {type.description || <span className="text-gray-400">No description</span>}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        <Pagination currentPage={safePage} totalPages={totalPages} onPageChange={setCurrentPage} />
      </>
    );
  };

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Academic Configuration</h1>
          <p className="text-sm text-gray-500 mt-1">
            Manage departments, academic sessions, semesters, examination halls, fee structures, and exam types.
          </p>
        </div>
        <Button variant="outline" onClick={() => fetchAllConfiguration(true)} disabled={refreshing}>
          <RefreshCw className={`h-4 w-4 mr-2 ${refreshing ? 'animate-spin' : ''}`} />
          Refresh
        </Button>
      </div>

      {/* Overview Stat Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          title="Departments"
          value={departments.filter((d) => d.is_active === 1).length}
          description={`${departments.length} total configured`}
          icon={<Building2 className="h-8 w-8 text-blue-600" />}
        />
        <StatCard
          title="Current Session"
          value={currentSession ? currentSession.name : 'Not Set'}
          description={`${sessions.length} academic sessions`}
          icon={<Calendar className="h-8 w-8 text-green-600" />}
        />
        <StatCard
          title="Examination Halls"
          value={halls.filter((h) => h.is_active === 1).length}
          description={`${totalHallCapacity} total seat capacity`}
          icon={<DoorOpen className="h-8 w-8 text-purple-600" />}
        />
        <StatCard
          title="Fee Structures"
          value={feeStructures.filter((f) => f.is_active === 1).length}
          description={`${examTypes.length} examination types`}
          icon={<CreditCard className="h-8 w-8 text-amber-600" />}
        />
      </div>

      {/* Error Banner */}
      {fetchError && (
        <Alert variant="destructive" className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{fetchError}</span>
          </div>
          <Button variant="outline" size="sm" onClick={() => fetchAllConfiguration(true)}>
            Retry
          </Button>
        </Alert>
      )}

      {/* Navigation Tabs */}
      <Tabs tabs={tabs} activeTab={activeTab} onChange={handleTabChange} />

      {/* Active Tab Card */}
      <Card>
        <CardHeader className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 space-y-0">
          <div>
            <CardTitle className="text-lg">{activeMeta.title}</CardTitle>
            <CardDescription className="mt-1">{activeMeta.description}</CardDescription>
          </div>
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
            <div className="w-full sm:w-72">
              <SearchInput
                value={searchQuery}
                onChange={handleSearchChange}
                placeholder={activeMeta.searchPlaceholder}
              />
            </div>
            {activeMeta.addLabel && activeMeta.onAdd && (
              <Button onClick={activeMeta.onAdd}>
                <Plus className="h-4 w-4 mr-2" />
                {activeMeta.addLabel}
              </Button>
            )}
          </div>
        </CardHeader>
        <CardContent>{renderTabContent()}</CardContent>
      </Card>

      {/* Department Create / Edit Dialog */}
      <Dialog
        open={deptDialogOpen}
        onClose={() => !submitting && setDeptDialogOpen(false)}
        title={editingDept ? 'Edit Department' : 'Create Department'}
        description={
          editingDept
            ? 'Update department details and status.'
            : 'Add a new academic department to the institution.'
        }
      >
        <form onSubmit={handleDepartmentSubmit} className="space-y-4">
          {deptFormError && (
            <Alert variant="destructive" className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{deptFormError}</span>
            </Alert>
          )}
          <div className="space-y-1.5">
            <Label htmlFor="dept-name">Name *</Label>
            <Input
              id="dept-name"
              placeholder="e.g., Computer Science and Engineering"
              value={deptForm.name}
              onChange={(e) => setDeptForm((prev) => ({ ...prev, name: e.target.value }))}
              required
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="dept-code">Code *</Label>
            <Input
              id="dept-code"
              placeholder="e.g., CSE"
              value={deptForm.code}
              onChange={(e) => setDeptForm((prev) => ({ ...prev, code: e.target.value }))}
              required
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="dept-desc">Description</Label>
            <Textarea
              id="dept-desc"
              placeholder="Optional department description..."
              value={deptForm.description}
              onChange={(e) => setDeptForm((prev) => ({ ...prev, description: e.target.value }))}
            />
          </div>
          {editingDept && (
            <label className="flex items-center gap-2 text-sm text-gray-700 cursor-pointer">
              <input
                type="checkbox"
                checked={deptForm.is_active}
                onChange={(e) => setDeptForm((prev) => ({ ...prev, is_active: e.target.checked }))}
                className="rounded border-gray-300 text-blue-600 focus:ring-blue-500"
              />
              <span>Active department</span>
            </label>
          )}
          <div className="flex justify-end gap-3 pt-2">
            <Button type="button" variant="outline" onClick={() => setDeptDialogOpen(false)} disabled={submitting}>
              Cancel
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting && <Spinner className="h-4 w-4 mr-2" />}
              {editingDept ? 'Save Changes' : 'Create Department'}
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Academic Session Create / Edit Dialog */}
      <Dialog
        open={sessionDialogOpen}
        onClose={() => !submitting && setSessionDialogOpen(false)}
        title={editingSession ? 'Edit Academic Session' : 'Create Academic Session'}
        description={
          editingSession
            ? 'Modify academic session dates or current status.'
            : 'Add a new academic year or session.'
        }
      >
        <form onSubmit={handleSessionSubmit} className="space-y-4">
          {sessionFormError && (
            <Alert variant="destructive" className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{sessionFormError}</span>
            </Alert>
          )}
          <div className="space-y-1.5">
            <Label htmlFor="session-name">Session Name *</Label>
            <Input
              id="session-name"
              placeholder="e.g., 2026-2027"
              value={sessionForm.name}
              onChange={(e) => setSessionForm((prev) => ({ ...prev, name: e.target.value }))}
              required
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="session-start">Start Date *</Label>
              <Input
                id="session-start"
                type="date"
                value={sessionForm.start_date}
                onChange={(e) => setSessionForm((prev) => ({ ...prev, start_date: e.target.value }))}
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="session-end">End Date *</Label>
              <Input
                id="session-end"
                type="date"
                value={sessionForm.end_date}
                onChange={(e) => setSessionForm((prev) => ({ ...prev, end_date: e.target.value }))}
                required
              />
            </div>
          </div>
          <div className="space-y-2">
            <label className="flex items-center gap-2 text-sm text-gray-700 cursor-pointer">
              <input
                type="checkbox"
                checked={sessionForm.is_current}
                onChange={(e) => setSessionForm((prev) => ({ ...prev, is_current: e.target.checked }))}
                className="rounded border-gray-300 text-blue-600 focus:ring-blue-500"
              />
              <span>Set as current academic session</span>
            </label>
            {editingSession && (
              <label className="flex items-center gap-2 text-sm text-gray-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={sessionForm.is_active}
                  onChange={(e) => setSessionForm((prev) => ({ ...prev, is_active: e.target.checked }))}
                  className="rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                />
                <span>Active session</span>
              </label>
            )}
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <Button type="button" variant="outline" onClick={() => setSessionDialogOpen(false)} disabled={submitting}>
              Cancel
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting && <Spinner className="h-4 w-4 mr-2" />}
              {editingSession ? 'Save Changes' : 'Create Session'}
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Semester Create / Edit Dialog */}
      <Dialog
        open={semesterDialogOpen}
        onClose={() => !submitting && setSemesterDialogOpen(false)}
        title={editingSemester ? 'Edit Semester' : 'Create Semester'}
        description={
          editingSemester
            ? 'Update semester details and academic session assignment.'
            : 'Create a semester linked to an academic session.'
        }
      >
        <form onSubmit={handleSemesterSubmit} className="space-y-4">
          {semesterFormError && (
            <Alert variant="destructive" className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{semesterFormError}</span>
            </Alert>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="semester-name">Name *</Label>
              <Input
                id="semester-name"
                placeholder="e.g., Semester I"
                value={semesterForm.name}
                onChange={(e) => setSemesterForm((prev) => ({ ...prev, name: e.target.value }))}
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="semester-number">Semester Number *</Label>
              <Input
                id="semester-number"
                type="number"
                min={1}
                step={1}
                placeholder="e.g., 1"
                value={semesterForm.number}
                onChange={(e) => setSemesterForm((prev) => ({ ...prev, number: e.target.value }))}
                required
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="semester-session">Academic Session *</Label>
            <Select
              id="semester-session"
              value={semesterForm.academic_session_id}
              onChange={(e) => setSemesterForm((prev) => ({ ...prev, academic_session_id: e.target.value }))}
              placeholder="Select academic session"
              options={sessionOptions}
              required
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="semester-start">Start Date</Label>
              <Input
                id="semester-start"
                type="date"
                value={semesterForm.start_date}
                onChange={(e) => setSemesterForm((prev) => ({ ...prev, start_date: e.target.value }))}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="semester-end">End Date</Label>
              <Input
                id="semester-end"
                type="date"
                value={semesterForm.end_date}
                onChange={(e) => setSemesterForm((prev) => ({ ...prev, end_date: e.target.value }))}
              />
            </div>
          </div>
          {editingSemester && (
            <label className="flex items-center gap-2 text-sm text-gray-700 cursor-pointer">
              <input
                type="checkbox"
                checked={semesterForm.is_active}
                onChange={(e) => setSemesterForm((prev) => ({ ...prev, is_active: e.target.checked }))}
                className="rounded border-gray-300 text-blue-600 focus:ring-blue-500"
              />
              <span>Active semester</span>
            </label>
          )}
          <div className="flex justify-end gap-3 pt-2">
            <Button type="button" variant="outline" onClick={() => setSemesterDialogOpen(false)} disabled={submitting}>
              Cancel
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting && <Spinner className="h-4 w-4 mr-2" />}
              {editingSemester ? 'Save Changes' : 'Create Semester'}
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Hall Create / Edit Dialog */}
      <Dialog
        open={hallDialogOpen}
        onClose={() => !submitting && setHallDialogOpen(false)}
        title={editingHall ? 'Edit Examination Hall' : 'Create Examination Hall'}
        description={
          editingHall
            ? 'Update hall details and seating capacity.'
            : 'Register a new hall for examination seating.'
        }
      >
        <form onSubmit={handleHallSubmit} className="space-y-4">
          {hallFormError && (
            <Alert variant="destructive" className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{hallFormError}</span>
            </Alert>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="hall-name">Hall Name *</Label>
              <Input
                id="hall-name"
                placeholder="e.g., Main Auditorium"
                value={hallForm.name}
                onChange={(e) => setHallForm((prev) => ({ ...prev, name: e.target.value }))}
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="hall-code">Hall Code *</Label>
              <Input
                id="hall-code"
                placeholder="e.g., HALL-A1"
                value={hallForm.code}
                onChange={(e) => setHallForm((prev) => ({ ...prev, code: e.target.value }))}
                required
              />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="hall-building">Building</Label>
              <Input
                id="hall-building"
                placeholder="e.g., Block A"
                value={hallForm.building}
                onChange={(e) => setHallForm((prev) => ({ ...prev, building: e.target.value }))}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="hall-floor">Floor</Label>
              <Input
                id="hall-floor"
                placeholder="e.g., 2nd"
                value={hallForm.floor}
                onChange={(e) => setHallForm((prev) => ({ ...prev, floor: e.target.value }))}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="hall-capacity">Capacity</Label>
              <Input
                id="hall-capacity"
                type="number"
                min={0}
                step={1}
                placeholder="e.g., 60"
                value={hallForm.capacity}
                onChange={(e) => setHallForm((prev) => ({ ...prev, capacity: e.target.value }))}
              />
            </div>
          </div>
          {editingHall && (
            <label className="flex items-center gap-2 text-sm text-gray-700 cursor-pointer">
              <input
                type="checkbox"
                checked={hallForm.is_active}
                onChange={(e) => setHallForm((prev) => ({ ...prev, is_active: e.target.checked }))}
                className="rounded border-gray-300 text-blue-600 focus:ring-blue-500"
              />
              <span>Active hall</span>
            </label>
          )}
          <div className="flex justify-end gap-3 pt-2">
            <Button type="button" variant="outline" onClick={() => setHallDialogOpen(false)} disabled={submitting}>
              Cancel
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting && <Spinner className="h-4 w-4 mr-2" />}
              {editingHall ? 'Save Changes' : 'Create Hall'}
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Fee Structure Create / Edit Dialog */}
      <Dialog
        open={feeDialogOpen}
        onClose={() => !submitting && setFeeDialogOpen(false)}
        title={editingFee ? 'Edit Fee Structure' : 'Create Fee Structure'}
        description={
          editingFee
            ? 'Update examination fee rule details.'
            : 'Define a fee component for examinations.'
        }
      >
        <form onSubmit={handleFeeSubmit} className="space-y-4">
          {feeFormError && (
            <Alert variant="destructive" className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{feeFormError}</span>
            </Alert>
          )}
          <div className="space-y-1.5">
            <Label htmlFor="fee-name">Name *</Label>
            <Input
              id="fee-name"
              placeholder="e.g., Regular End-Sem Exam Fee"
              value={feeForm.name}
              onChange={(e) => setFeeForm((prev) => ({ ...prev, name: e.target.value }))}
              required
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="fee-exam-type">Examination Type</Label>
              <Select
                id="fee-exam-type"
                value={feeForm.examination_type_id}
                onChange={(e) => setFeeForm((prev) => ({ ...prev, examination_type_id: e.target.value }))}
                placeholder="All Exam Types"
                options={examTypeOptions}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="fee-department">Department</Label>
              <Select
                id="fee-department"
                value={feeForm.department_id}
                onChange={(e) => setFeeForm((prev) => ({ ...prev, department_id: e.target.value }))}
                placeholder="All Departments"
                options={departmentOptions}
              />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="fee-component">Fee Component *</Label>
              <Input
                id="fee-component"
                placeholder="e.g., Registration Fee"
                value={feeForm.fee_component}
                onChange={(e) => setFeeForm((prev) => ({ ...prev, fee_component: e.target.value }))}
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="fee-amount">Amount (INR) *</Label>
              <Input
                id="fee-amount"
                type="number"
                min={0}
                step="0.01"
                placeholder="e.g., 1500"
                value={feeForm.amount}
                onChange={(e) => setFeeForm((prev) => ({ ...prev, amount: e.target.value }))}
                required
              />
            </div>
          </div>
          {editingFee && (
            <label className="flex items-center gap-2 text-sm text-gray-700 cursor-pointer">
              <input
                type="checkbox"
                checked={feeForm.is_active}
                onChange={(e) => setFeeForm((prev) => ({ ...prev, is_active: e.target.checked }))}
                className="rounded border-gray-300 text-blue-600 focus:ring-blue-500"
              />
              <span>Active fee structure</span>
            </label>
          )}
          <div className="flex justify-end gap-3 pt-2">
            <Button type="button" variant="outline" onClick={() => setFeeDialogOpen(false)} disabled={submitting}>
              Cancel
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting && <Spinner className="h-4 w-4 mr-2" />}
              {editingFee ? 'Save Changes' : 'Create Fee Structure'}
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Delete / Deactivate Confirmation Dialog */}
      <ConfirmDialog
        open={confirmState.open}
        onClose={closeConfirmDialog}
        onConfirm={executeConfirm}
        title={confirmState.title}
        description={confirmState.description}
        confirmText={confirmState.confirmText}
        variant="destructive"
        loading={deleting}
      />
    </div>
  );
}
