import React, { useState, useEffect, useCallback, useMemo } from 'react';
import axios from 'axios';
import {
  BookOpen,
  Calendar,
  Clock,
  CheckCircle2,
  AlertCircle,
  CreditCard,
  Eye,
  XCircle,
  RefreshCw,
  ClipboardCheck,
  Receipt,
  Building2,
  GraduationCap,
  Check,
  FileText,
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

type ExamStatus =
  | 'draft'
  | 'registration_open'
  | 'registration_closed'
  | 'ongoing'
  | 'completed'
  | 'results_published';

type PaymentStatus =
  | 'pending'
  | 'processing'
  | 'completed'
  | 'failed'
  | 'cancelled'
  | 'refunded';

type TransactionStatus =
  | 'initiated'
  | 'processing'
  | 'completed'
  | 'failed'
  | 'cancelled'
  | 'refunded';

type RegistrationStatus = 'pending' | 'confirmed' | 'cancelled' | 'rejected';

interface Examination {
  id: number;
  name: string;
  examination_type_id?: number | null;
  examination_type_name?: string | null;
  academic_session_id?: number;
  academic_session_name?: string | null;
  semester_id?: number | null;
  semester_name?: string | null;
  semester_number?: number | null;
  department_id?: number | null;
  department_name?: string | null;
  department_code?: string | null;
  start_date?: string | null;
  end_date?: string | null;
  registration_start_date?: string | null;
  registration_end_date?: string | null;
  status: ExamStatus;
  course_count?: number;
  base_fee?: number | null;
  fee_per_course?: number | null;
  total_fee?: number | null;
  currency?: string | null;
}

interface ExamCourse {
  id: number;
  examination_id?: number;
  course_id?: number;
  course_code?: string;
  code?: string;
  course_name?: string;
  name?: string;
  credits?: number | null;
  semester_number?: number | null;
  course_department_id?: number | null;
  course_department_name?: string | null;
  course_department_code?: string | null;
  exam_date?: string | null;
  exam_time?: string | null;
  duration_minutes?: number | null;
  hall_id?: number | null;
  hall_name?: string | null;
  hall_code?: string | null;
  max_marks?: number | null;
  passing_marks?: number | null;
  fee?: number | null;
}

interface FeeBreakdownItem {
  id?: number;
  name: string;
  fee_component: string;
  unit_amount: number;
  quantity: number;
  subtotal: number;
}

interface FeeInfo {
  total_fee: number;
  currency: string;
  breakdown: FeeBreakdownItem[];
}

interface PaymentTransaction {
  id: number;
  transaction_id: string;
  registration_id: number;
  student_id: number;
  amount: number;
  currency?: string;
  payment_method?: string | null;
  payment_gateway?: string | null;
  gateway_transaction_id?: string | null;
  gateway_order_id?: string | null;
  payment_status: TransactionStatus;
  payment_date?: string | null;
  failure_reason?: string | null;
  created_at: string;
}

interface ExamRegistration {
  id: number;
  registration_number: string;
  student_id: number;
  student_user_id?: string;
  student_name?: string;
  roll_number?: string | null;
  examination_id: number;
  examination_name: string;
  examination_status?: string;
  examination_type_name?: string | null;
  academic_session_name?: string | null;
  semester_name?: string | null;
  examination_start_date?: string | null;
  examination_end_date?: string | null;
  registration_start_date?: string | null;
  registration_end_date?: string | null;
  registration_date: string;
  total_fee: number;
  payment_status: PaymentStatus;
  registration_status: RegistrationStatus;
  course_count?: number;
  created_at: string;
  updated_at?: string;
}

interface RegistrationCourseDetail {
  id: number;
  code: string;
  name: string;
  credits?: number | null;
  semester_number?: number | null;
  exam_date?: string | null;
  exam_time?: string | null;
  duration_minutes?: number | null;
  max_marks?: number | null;
  passing_marks?: number | null;
}

interface RegistrationDetail extends ExamRegistration {
  courses: RegistrationCourseDetail[];
  payments: PaymentTransaction[];
  latest_payment: PaymentTransaction | null;
}

interface CreateRegistrationResponse {
  message?: string;
  registration: ExamRegistration;
  courses?: ExamCourse[];
  fee_info?: FeeInfo;
}

interface InitiatePaymentResponse {
  message?: string;
  payment: PaymentTransaction;
  gateway_configured: boolean;
  note?: string;
}

interface ApiValidationError {
  field?: string;
  param?: string;
  message: string;
}

interface ApiErrorPayload {
  error?: string;
  message?: string;
  errors?: ApiValidationError[];
}

const ITEMS_PER_PAGE = 9;
const TABLE_ITEMS_PER_PAGE = 10;

function extractApiError(err: unknown, fallback: string): string {
  if (axios.isAxiosError<ApiErrorPayload>(err)) {
    const data = err.response?.data;
    if (Array.isArray(data?.errors) && data.errors.length > 0) {
      return data.errors.map((e) => e.message).join('; ');
    }
    return data?.error || data?.message || err.message || fallback;
  }
  if (err instanceof Error && err.message) {
    return err.message;
  }
  return fallback;
}

function getPaymentStatusVariant(
  status?: string
): 'default' | 'secondary' | 'destructive' | 'outline' | 'success' | 'warning' {
  switch (status) {
    case 'completed':
      return 'success';
    case 'pending':
    case 'initiated':
      return 'warning';
    case 'processing':
      return 'default';
    case 'failed':
      return 'destructive';
    case 'cancelled':
    case 'refunded':
    default:
      return 'secondary';
  }
}

function getRegistrationStatusVariant(
  status?: string
): 'default' | 'secondary' | 'destructive' | 'outline' | 'success' | 'warning' {
  switch (status) {
    case 'confirmed':
      return 'success';
    case 'pending':
      return 'warning';
    case 'rejected':
      return 'destructive';
    case 'cancelled':
    default:
      return 'secondary';
  }
}

function formatLabel(value?: string | null): string {
  if (!value) return '—';
  return value
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function formatDate(value?: string | null, includeTime = false): string {
  if (!value) return '—';
  const normalized = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(value)
    ? value.replace(' ', 'T') + 'Z'
    : value;
  const date = new Date(normalized);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    ...(includeTime ? { hour: '2-digit', minute: '2-digit' } : {}),
  });
}

function formatCurrency(amount?: number | null, currency = 'INR'): string {
  const num = Number(amount ?? 0);
  try {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: currency || 'INR',
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(num);
  } catch {
    return `${currency || 'INR'} ${num.toFixed(2)}`;
  }
}

function getDeadlineState(exam: Examination): {
  isOpen: boolean;
  label: string;
} {
  const now = new Date();
  if (exam.registration_start_date) {
    const startStr = String(exam.registration_start_date).trim();
    const startDate = /^\d{4}-\d{2}-\d{2}$/.test(startStr)
      ? new Date(`${startStr}T00:00:00.000Z`)
      : new Date(startStr);
    if (!Number.isNaN(startDate.getTime()) && now < startDate) {
      return {
        isOpen: false,
        label: `Opens ${formatDate(exam.registration_start_date)}`,
      };
    }
  }
  if (exam.registration_end_date) {
    const endStr = String(exam.registration_end_date).trim();
    const endDate = /^\d{4}-\d{2}-\d{2}$/.test(endStr)
      ? new Date(`${endStr}T23:59:59.999Z`)
      : new Date(endStr);
    if (!Number.isNaN(endDate.getTime()) && now > endDate) {
      return {
        isOpen: false,
        label: 'Deadline Passed',
      };
    }
  }
  return {
    isOpen: true,
    label: 'Registration Open',
  };
}

function resolveCourseId(course: ExamCourse): number {
  return course.course_id ?? course.id;
}

export default function ExamRegistrationPage() {
  const { user } = useAuth();
  const { toast } = useToast();

  const [activeTab, setActiveTab] = useState<string>('available');

  // Core data states
  const [examinations, setExaminations] = useState<Examination[]>([]);
  const [registrations, setRegistrations] = useState<ExamRegistration[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  // Filters & pagination
  const [examSearch, setExamSearch] = useState<string>('');
  const [examPage, setExamPage] = useState<number>(1);
  const [regSearch, setRegSearch] = useState<string>('');
  const [regStatusFilter, setRegStatusFilter] = useState<string>('');
  const [regPage, setRegPage] = useState<number>(1);

  // Registration dialog state
  const [registerModalOpen, setRegisterModalOpen] = useState<boolean>(false);
  const [selectedExam, setSelectedExam] = useState<Examination | null>(null);
  const [examCourses, setExamCourses] = useState<ExamCourse[]>([]);
  const [coursesLoading, setCoursesLoading] = useState<boolean>(false);
  const [coursesError, setCoursesError] = useState<string | null>(null);
  const [selectedCourseIds, setSelectedCourseIds] = useState<number[]>([]);
  const [submitLoading, setSubmitLoading] = useState<boolean>(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [registrationSuccess, setRegistrationSuccess] =
    useState<CreateRegistrationResponse | null>(null);

  // Registration details dialog state
  const [detailOpen, setDetailOpen] = useState<boolean>(false);
  const [detailLoading, setDetailLoading] = useState<boolean>(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [selectedDetail, setSelectedDetail] = useState<RegistrationDetail | null>(null);

  // Payment initiation state
  const [payingRegId, setPayingRegId] = useState<number | null>(null);
  const [paymentResultModal, setPaymentResultModal] = useState<{
    open: boolean;
    registration: ExamRegistration | null;
    data: InitiatePaymentResponse | null;
  }>({ open: false, registration: null, data: null });

  // Cancel confirmation state
  const [cancelTarget, setCancelTarget] = useState<ExamRegistration | null>(null);
  const [cancelLoading, setCancelLoading] = useState<boolean>(false);

  const fetchData = useCallback(async (isManualRefresh = false) => {
    if (isManualRefresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    setError(null);

    try {
      const [examsRes, regsRes] = await Promise.all([
        api.get<{ examinations?: Examination[] }>('/examinations', {
          params: { status: 'registration_open' },
        }),
        api.get<{ registrations?: ExamRegistration[]; total?: number }>('/registrations'),
      ]);

      const rawExams = examsRes.data?.examinations ?? [];
      setExaminations(rawExams.filter((exam) => exam.status === 'registration_open'));
      setRegistrations(regsRes.data?.registrations ?? []);
    } catch (err) {
      setError(extractApiError(err, 'Failed to load examinations and registrations.'));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchData(false);
  }, [fetchData]);

  useEffect(() => {
    setExamPage(1);
  }, [examSearch]);

  useEffect(() => {
    setRegPage(1);
  }, [regSearch, regStatusFilter]);

  // Active registrations map by examination_id (excluding cancelled/rejected so student can re-register if cancelled)
  const activeRegistrationByExam = useMemo(() => {
    const map = new Map<number, ExamRegistration>();
    for (const reg of registrations) {
      if (reg.registration_status !== 'cancelled' && reg.registration_status !== 'rejected') {
        map.set(reg.examination_id, reg);
      }
    }
    return map;
  }, [registrations]);

  // Filtered & paginated examinations
  const filteredExaminations = useMemo(() => {
    const q = examSearch.trim().toLowerCase();
    if (!q) return examinations;
    return examinations.filter(
      (exam) =>
        exam.name.toLowerCase().includes(q) ||
        (exam.examination_type_name || '').toLowerCase().includes(q) ||
        (exam.academic_session_name || '').toLowerCase().includes(q) ||
        (exam.department_name || '').toLowerCase().includes(q)
    );
  }, [examinations, examSearch]);

  const totalExamPages = Math.max(1, Math.ceil(filteredExaminations.length / ITEMS_PER_PAGE));
  const paginatedExaminations = useMemo(() => {
    const start = (examPage - 1) * ITEMS_PER_PAGE;
    return filteredExaminations.slice(start, start + ITEMS_PER_PAGE);
  }, [filteredExaminations, examPage]);

  // Filtered & paginated registrations
  const filteredRegistrations = useMemo(() => {
    const q = regSearch.trim().toLowerCase();
    return registrations.filter((reg) => {
      if (regStatusFilter && reg.registration_status !== regStatusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        reg.registration_number.toLowerCase().includes(q) ||
        reg.examination_name.toLowerCase().includes(q) ||
        (reg.examination_type_name || '').toLowerCase().includes(q)
      );
    });
  }, [registrations, regSearch, regStatusFilter]);

  const totalRegPages = Math.max(1, Math.ceil(filteredRegistrations.length / TABLE_ITEMS_PER_PAGE));
  const paginatedRegistrations = useMemo(() => {
    const start = (regPage - 1) * TABLE_ITEMS_PER_PAGE;
    return filteredRegistrations.slice(start, start + TABLE_ITEMS_PER_PAGE);
  }, [filteredRegistrations, regPage]);

  // Dashboard stats
  const stats = useMemo(() => {
    const openCount = examinations.length;
    const totalRegs = registrations.length;
    const confirmedCount = registrations.filter(
      (r) => r.registration_status === 'confirmed'
    ).length;
    const pendingPaymentCount = registrations.filter(
      (r) =>
        r.registration_status !== 'cancelled' &&
        r.registration_status !== 'rejected' &&
        (r.payment_status === 'pending' || r.payment_status === 'failed')
    ).length;
    return { openCount, totalRegs, confirmedCount, pendingPaymentCount };
  }, [examinations, registrations]);

  // Open registration dialog & fetch courses
  const handleOpenRegisterDialog = useCallback(async (exam: Examination) => {
    setSelectedExam(exam);
    setRegisterModalOpen(true);
    setExamCourses([]);
    setSelectedCourseIds([]);
    setCoursesError(null);
    setSubmitError(null);
    setRegistrationSuccess(null);
    setCoursesLoading(true);

    try {
      let fetchedCourses: ExamCourse[] = [];
      try {
        const res = await api.get<{ courses?: ExamCourse[] }>(`/examinations/${exam.id}/courses`);
        fetchedCourses = res.data?.courses ?? [];
      } catch (courseErr) {
        if (axios.isAxiosError(courseErr) && courseErr.response?.status === 403) {
          const detailRes = await api.get<{
            examination?: Examination & { courses?: ExamCourse[] };
          }>(`/examinations/${exam.id}`);
          fetchedCourses = detailRes.data?.examination?.courses ?? [];
        } else {
          throw courseErr;
        }
      }

      setExamCourses(fetchedCourses);
      // Pre-select all scheduled courses by default for convenience
      setSelectedCourseIds(fetchedCourses.map(resolveCourseId));
    } catch (err) {
      setCoursesError(extractApiError(err, 'Failed to load courses for this examination.'));
    } finally {
      setCoursesLoading(false);
    }
  }, []);

  const handleCloseRegisterDialog = useCallback(() => {
    if (submitLoading) return;
    setRegisterModalOpen(false);
    setSelectedExam(null);
    setExamCourses([]);
    setSelectedCourseIds([]);
    setCoursesError(null);
    setSubmitError(null);
    setRegistrationSuccess(null);
  }, [submitLoading]);

  const toggleCourseSelection = (courseId: number) => {
    setSelectedCourseIds((prev) =>
      prev.includes(courseId) ? prev.filter((id) => id !== courseId) : [...prev, courseId]
    );
    if (submitError) setSubmitError(null);
  };

  const toggleSelectAllCourses = () => {
    if (selectedCourseIds.length === examCourses.length) {
      setSelectedCourseIds([]);
    } else {
      setSelectedCourseIds(examCourses.map(resolveCourseId));
    }
    if (submitError) setSubmitError(null);
  };

  // Pre-submission fee summary calculated strictly from API-provided fee fields if present
  const feePreview = useMemo(() => {
    const selectedCourses = examCourses.filter((c) =>
      selectedCourseIds.includes(resolveCourseId(c))
    );
    const totalCredits = selectedCourses.reduce((sum, c) => sum + Number(c.credits || 0), 0);

    const hasExplicitCourseFees = selectedCourses.some(
      (c) => c.fee !== undefined && c.fee !== null
    );
    const hasExplicitExamFees =
      selectedExam &&
      ((selectedExam.base_fee !== undefined && selectedExam.base_fee !== null) ||
        (selectedExam.fee_per_course !== undefined && selectedExam.fee_per_course !== null) ||
        (selectedExam.total_fee !== undefined && selectedExam.total_fee !== null));

    let estimatedTotal: number | null = null;
    if (hasExplicitCourseFees || hasExplicitExamFees) {
      const baseFee = Number(selectedExam?.base_fee ?? 0);
      const perCourseFee = Number(selectedExam?.fee_per_course ?? 0);
      const explicitCourseSum = selectedCourses.reduce((sum, c) => sum + Number(c.fee ?? 0), 0);
      if (
        selectedExam?.total_fee !== undefined &&
        selectedExam?.total_fee !== null &&
        !hasExplicitCourseFees &&
        !perCourseFee
      ) {
        estimatedTotal = Number(selectedExam.total_fee);
      } else {
        estimatedTotal = baseFee + perCourseFee * selectedCourses.length + explicitCourseSum;
      }
    }

    return {
      selectedCount: selectedCourses.length,
      totalCredits,
      estimatedTotal,
      currency: selectedExam?.currency || 'INR',
    };
  }, [examCourses, selectedCourseIds, selectedExam]);

  const handleSubmitRegistration = async () => {
    if (!selectedExam) return;

    if (selectedCourseIds.length === 0) {
      setSubmitError('Please select at least one course to register.');
      return;
    }

    setSubmitLoading(true);
    setSubmitError(null);

    try {
      const res = await api.post<CreateRegistrationResponse>('/registrations', {
        examination_id: selectedExam.id,
        course_ids: selectedCourseIds,
      });

      setRegistrationSuccess(res.data);
      toast({
        title: 'Registration Submitted',
        description: `Registration ${res.data.registration.registration_number} created successfully.`,
        variant: 'success',
      });

      await fetchData(true);
    } catch (err) {
      const msg = extractApiError(err, 'Failed to submit exam registration.');
      setSubmitError(msg);
      toast({
        title: 'Registration Failed',
        description: msg,
        variant: 'destructive',
      });
    } finally {
      setSubmitLoading(false);
    }
  };

  // View registration details
  const handleViewDetails = useCallback(
    async (reg: ExamRegistration) => {
      setDetailOpen(true);
      setDetailLoading(true);
      setDetailError(null);
      setSelectedDetail(null);

      try {
        const res = await api.get<{ registration: RegistrationDetail }>(`/registrations/${reg.id}`);
        setSelectedDetail(res.data.registration);
      } catch (err) {
        const msg = extractApiError(err, 'Failed to load registration details.');
        setDetailError(msg);
        toast({
          title: 'Error',
          description: msg,
          variant: 'destructive',
        });
      } finally {
        setDetailLoading(false);
      }
    },
    [toast]
  );

  // Initiate payment
  const handlePayNow = useCallback(
    async (reg: ExamRegistration) => {
      setPayingRegId(reg.id);
      try {
        const res = await api.post<InitiatePaymentResponse>(
          `/registrations/${reg.id}/initiate-payment`
        );

        toast({
          title: 'Payment Initiated',
          description:
            res.data.message ||
            `Transaction ${res.data.payment.transaction_id} initiated for ${reg.registration_number}.`,
          variant: 'success',
        });

        setPaymentResultModal({
          open: true,
          registration: reg,
          data: res.data,
        });

        await fetchData(true);

        if (detailOpen && selectedDetail?.id === reg.id) {
          try {
            const detailRes = await api.get<{ registration: RegistrationDetail }>(
              `/registrations/${reg.id}`
            );
            setSelectedDetail(detailRes.data.registration);
          } catch {
            // Ignore secondary refresh error
          }
        }
      } catch (err) {
        const msg = extractApiError(err, 'Failed to initiate payment.');
        toast({
          title: 'Payment Error',
          description: msg,
          variant: 'destructive',
        });
      } finally {
        setPayingRegId(null);
      }
    },
    [detailOpen, fetchData, selectedDetail?.id, toast]
  );

  // Cancel registration
  const handleConfirmCancel = async () => {
    if (!cancelTarget) return;

    setCancelLoading(true);
    try {
      const res = await api.put<{ message?: string; registration?: ExamRegistration }>(
        `/registrations/${cancelTarget.id}/cancel`
      );

      toast({
        title: 'Registration Cancelled',
        description:
          res.data.message ||
          `Registration ${cancelTarget.registration_number} has been cancelled.`,
        variant: 'success',
      });

      const cancelledId = cancelTarget.id;
      setCancelTarget(null);
      await fetchData(true);

      if (detailOpen && selectedDetail?.id === cancelledId) {
        try {
          const detailRes = await api.get<{ registration: RegistrationDetail }>(
            `/registrations/${cancelledId}`
          );
          setSelectedDetail(detailRes.data.registration);
        } catch {
          // Ignore secondary refresh error
        }
      }
    } catch (err) {
      const msg = extractApiError(err, 'Failed to cancel registration.');
      toast({
        title: 'Cancellation Failed',
        description: msg,
        variant: 'destructive',
      });
    } finally {
      setCancelLoading(false);
    }
  };

  if (loading) {
    return <LoadingPage />;
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Examination Registration</h1>
          <p className="mt-1 text-sm text-gray-500">
            Browse open examinations, register for courses, and manage your exam registrations
            {user?.studentProfile?.student_id ? ` (Roll No: ${user.studentProfile.student_id})` : ''}.
          </p>
        </div>
        <Button
          variant="outline"
          onClick={() => fetchData(true)}
          disabled={refreshing}
          className="self-start sm:self-auto"
        >
          <RefreshCw className={`mr-2 h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
          Refresh
        </Button>
      </div>

      {error && (
        <Alert variant="destructive" className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-2">
            <AlertCircle className="h-5 w-5 shrink-0 mt-0.5" />
            <div>
              <p className="font-medium">Unable to load examination data</p>
              <p className="text-sm opacity-90">{error}</p>
            </div>
          </div>
          <Button variant="outline" size="sm" onClick={() => fetchData(false)}>
            Retry
          </Button>
        </Alert>
      )}

      {/* Summary Stats */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          title="Open Examinations"
          value={stats.openCount}
          icon={<BookOpen className="h-6 w-6 text-blue-600" />}
          description="Available for registration"
        />
        <StatCard
          title="My Registrations"
          value={stats.totalRegs}
          icon={<ClipboardCheck className="h-6 w-6 text-indigo-600" />}
          description="Total submissions"
        />
        <StatCard
          title="Confirmed"
          value={stats.confirmedCount}
          icon={<CheckCircle2 className="h-6 w-6 text-green-600" />}
          description="Payment verified"
        />
        <StatCard
          title="Pending Payment"
          value={stats.pendingPaymentCount}
          icon={<CreditCard className="h-6 w-6 text-yellow-600" />}
          description="Action required"
        />
      </div>

      {/* Tabs */}
      <Tabs
        tabs={[
          { id: 'available', label: 'Available Exams', count: examinations.length },
          { id: 'registrations', label: 'My Registrations', count: registrations.length },
        ]}
        activeTab={activeTab}
        onChange={setActiveTab}
      />

      {/* AVAILABLE EXAMS TAB */}
      {activeTab === 'available' && (
        <div className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="w-full sm:max-w-sm">
              <SearchInput
                value={examSearch}
                onChange={setExamSearch}
                placeholder="Search examinations by name, type, session..."
              />
            </div>
            <p className="text-sm text-gray-500">
              Showing {filteredExaminations.length} open examination
              {filteredExaminations.length === 1 ? '' : 's'}
            </p>
          </div>

          {filteredExaminations.length === 0 ? (
            <Card>
              <CardContent className="p-6">
                <EmptyState
                  icon={<BookOpen className="h-12 w-12" />}
                  title={
                    examSearch
                      ? 'No matching examinations found'
                      : 'No examinations open for registration'
                  }
                  description={
                    examSearch
                      ? 'Try adjusting your search query.'
                      : 'There are currently no examinations accepting registrations. Please check back later.'
                  }
                  action={
                    examSearch ? (
                      <Button variant="outline" onClick={() => setExamSearch('')}>
                        Clear Search
                      </Button>
                    ) : undefined
                  }
                />
              </CardContent>
            </Card>
          ) : (
            <>
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
                {paginatedExaminations.map((exam) => {
                  const existingReg = activeRegistrationByExam.get(exam.id);
                  const deadlineState = getDeadlineState(exam);

                  return (
                    <Card key={exam.id} className="flex flex-col justify-between">
                      <CardHeader className="pb-3">
                        <div className="flex items-start justify-between gap-2">
                          <Badge variant={deadlineState.isOpen ? 'success' : 'warning'}>
                            {deadlineState.label}
                          </Badge>
                          {exam.examination_type_name && (
                            <Badge variant="outline">{exam.examination_type_name}</Badge>
                          )}
                        </div>
                        <CardTitle className="text-lg mt-2">{exam.name}</CardTitle>
                        <CardDescription>
                          {[exam.academic_session_name, exam.semester_name, exam.department_name]
                            .filter(Boolean)
                            .join(' • ') || 'Examination Session'}
                        </CardDescription>
                      </CardHeader>

                      <CardContent className="flex-1 flex flex-col justify-between space-y-4">
                        <div className="space-y-2 text-sm text-gray-600">
                          <div className="flex items-center gap-2">
                            <Calendar className="h-4 w-4 text-gray-400 shrink-0" />
                            <span>
                              <span className="font-medium text-gray-700">Exam Dates:</span>{' '}
                              {exam.start_date || exam.end_date
                                ? `${formatDate(exam.start_date)} – ${formatDate(exam.end_date)}`
                                : 'To be announced'}
                            </span>
                          </div>
                          <div className="flex items-center gap-2">
                            <Clock className="h-4 w-4 text-gray-400 shrink-0" />
                            <span>
                              <span className="font-medium text-gray-700">
                                Registration Deadline:
                              </span>{' '}
                              {exam.registration_end_date
                                ? formatDate(exam.registration_end_date)
                                : 'Not specified'}
                            </span>
                          </div>
                          {exam.course_count !== undefined && (
                            <div className="flex items-center gap-2">
                              <GraduationCap className="h-4 w-4 text-gray-400 shrink-0" />
                              <span>
                                <span className="font-medium text-gray-700">Courses:</span>{' '}
                                {exam.course_count} scheduled
                              </span>
                            </div>
                          )}
                          {exam.department_name && (
                            <div className="flex items-center gap-2">
                              <Building2 className="h-4 w-4 text-gray-400 shrink-0" />
                              <span>
                                <span className="font-medium text-gray-700">Department:</span>{' '}
                                {exam.department_name}
                              </span>
                            </div>
                          )}
                        </div>

                        {existingReg ? (
                          <div className="rounded-md bg-blue-50 border border-blue-200 p-3 space-y-2">
                            <div className="flex items-center justify-between">
                              <span className="text-xs font-medium text-blue-800">
                                Already Registered
                              </span>
                              <Badge
                                variant={getRegistrationStatusVariant(
                                  existingReg.registration_status
                                )}
                              >
                                {formatLabel(existingReg.registration_status)}
                              </Badge>
                            </div>
                            <p className="text-xs text-blue-700 font-mono">
                              {existingReg.registration_number}
                            </p>
                            <div className="flex gap-2">
                              <Button
                                size="sm"
                                variant="outline"
                                className="w-full bg-white"
                                onClick={() => handleViewDetails(existingReg)}
                              >
                                <Eye className="mr-1.5 h-3.5 w-3.5" />
                                View Details
                              </Button>
                            </div>
                          </div>
                        ) : (
                          <Button
                            className="w-full"
                            onClick={() => handleOpenRegisterDialog(exam)}
                            disabled={!deadlineState.isOpen}
                          >
                            <ClipboardCheck className="mr-2 h-4 w-4" />
                            {deadlineState.isOpen ? 'Register' : deadlineState.label}
                          </Button>
                        )}
                      </CardContent>
                    </Card>
                  );
                })}
              </div>

              <Pagination
                currentPage={examPage}
                totalPages={totalExamPages}
                onPageChange={setExamPage}
              />
            </>
          )}
        </div>
      )}

      {/* MY REGISTRATIONS TAB */}
      {activeTab === 'registrations' && (
        <div className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center flex-1">
              <div className="w-full sm:max-w-sm">
                <SearchInput
                  value={regSearch}
                  onChange={setRegSearch}
                  placeholder="Search by registration # or exam name..."
                />
              </div>
              <div className="w-full sm:w-48">
                <Select
                  value={regStatusFilter}
                  onChange={(e) => setRegStatusFilter(e.target.value)}
                  placeholder="All Statuses"
                  options={[
                    { value: 'pending', label: 'Pending' },
                    { value: 'confirmed', label: 'Confirmed' },
                    { value: 'cancelled', label: 'Cancelled' },
                    { value: 'rejected', label: 'Rejected' },
                  ]}
                />
              </div>
            </div>
            <p className="text-sm text-gray-500">
              {filteredRegistrations.length} registration
              {filteredRegistrations.length === 1 ? '' : 's'}
            </p>
          </div>

          {filteredRegistrations.length === 0 ? (
            <Card>
              <CardContent className="p-6">
                <EmptyState
                  icon={<FileText className="h-12 w-12" />}
                  title={
                    regSearch || regStatusFilter
                      ? 'No matching registrations found'
                      : 'No exam registrations yet'
                  }
                  description={
                    regSearch || regStatusFilter
                      ? 'Try clearing your search or status filter.'
                      : 'You have not registered for any examinations yet. Browse available exams to get started.'
                  }
                  action={
                    regSearch || regStatusFilter ? (
                      <Button
                        variant="outline"
                        onClick={() => {
                          setRegSearch('');
                          setRegStatusFilter('');
                        }}
                      >
                        Reset Filters
                      </Button>
                    ) : (
                      <Button onClick={() => setActiveTab('available')}>
                        Browse Available Exams
                      </Button>
                    )
                  }
                />
              </CardContent>
            </Card>
          ) : (
            <Card>
              <CardContent className="p-0">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Registration #</TableHead>
                      <TableHead>Examination</TableHead>
                      <TableHead>Date</TableHead>
                      <TableHead>Payment Status</TableHead>
                      <TableHead>Registration Status</TableHead>
                      <TableHead className="text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {paginatedRegistrations.map((reg) => {
                      const canPay =
                        reg.registration_status !== 'cancelled' &&
                        reg.registration_status !== 'rejected' &&
                        reg.payment_status !== 'completed';
                      const canCancel =
                        reg.registration_status !== 'cancelled' &&
                        reg.registration_status !== 'rejected' &&
                        reg.payment_status !== 'completed';
                      const isPendingPayment =
                        canPay &&
                        (reg.payment_status === 'pending' ||
                          reg.payment_status === 'failed' ||
                          reg.payment_status === 'processing');

                      return (
                        <TableRow key={reg.id}>
                          <TableCell>
                            <div className="font-mono font-medium text-gray-900">
                              {reg.registration_number}
                            </div>
                            <div className="text-xs text-gray-500">
                              {reg.course_count ?? 0} course
                              {reg.course_count === 1 ? '' : 's'} •{' '}
                              {formatCurrency(reg.total_fee)}
                            </div>
                          </TableCell>
                          <TableCell>
                            <div className="font-medium text-gray-900">{reg.examination_name}</div>
                            <div className="text-xs text-gray-500">
                              {[reg.examination_type_name, reg.academic_session_name]
                                .filter(Boolean)
                                .join(' • ') || '—'}
                            </div>
                          </TableCell>
                          <TableCell className="text-gray-600 whitespace-nowrap">
                            {formatDate(reg.registration_date)}
                          </TableCell>
                          <TableCell>
                            <Badge variant={getPaymentStatusVariant(reg.payment_status)}>
                              {formatLabel(reg.payment_status)}
                            </Badge>
                          </TableCell>
                          <TableCell>
                            <Badge variant={getRegistrationStatusVariant(reg.registration_status)}>
                              {formatLabel(reg.registration_status)}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-right">
                            <div className="flex items-center justify-end gap-2">
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => handleViewDetails(reg)}
                              >
                                <Eye className="mr-1.5 h-3.5 w-3.5" />
                                Details
                              </Button>

                              {isPendingPayment && (
                                <Button
                                  size="sm"
                                  onClick={() => handlePayNow(reg)}
                                  disabled={payingRegId === reg.id}
                                >
                                  {payingRegId === reg.id ? (
                                    <Spinner className="mr-1.5 h-3.5 w-3.5 border-white" />
                                  ) : (
                                    <CreditCard className="mr-1.5 h-3.5 w-3.5" />
                                  )}
                                  Pay Now
                                </Button>
                              )}

                              {canCancel && (
                                <Button
                                  size="sm"
                                  variant="destructive"
                                  onClick={() => setCancelTarget(reg)}
                                >
                                  <XCircle className="mr-1.5 h-3.5 w-3.5" />
                                  Cancel
                                </Button>
                              )}
                            </div>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </CardContent>
              <div className="p-4 border-t border-gray-100">
                <Pagination
                  currentPage={regPage}
                  totalPages={totalRegPages}
                  onPageChange={setRegPage}
                />
              </div>
            </Card>
          )}
        </div>
      )}

      {/* REGISTRATION DIALOG */}
      <Dialog
        open={registerModalOpen}
        onClose={handleCloseRegisterDialog}
        title={
          registrationSuccess ? 'Registration Confirmed' : 'Exam Course Registration'
        }
        description={
          registrationSuccess
            ? 'Your exam registration has been submitted.'
            : 'Select the courses you want to appear for and review the fee summary.'
        }
        className="max-w-2xl"
      >
        {selectedExam && !registrationSuccess && (
          <div className="space-y-5">
            {/* 1. Exam Details */}
            <div className="rounded-lg border border-gray-200 bg-gray-50 p-4 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-semibold text-gray-900">{selectedExam.name}</h3>
                {selectedExam.examination_type_name && (
                  <Badge variant="outline">{selectedExam.examination_type_name}</Badge>
                )}
              </div>
              <div className="grid grid-cols-1 gap-2 text-xs text-gray-600 sm:grid-cols-2">
                <div>
                  <span className="font-medium text-gray-700">Session:</span>{' '}
                  {selectedExam.academic_session_name || '—'}
                </div>
                <div>
                  <span className="font-medium text-gray-700">Semester:</span>{' '}
                  {selectedExam.semester_name || '—'}
                </div>
                <div>
                  <span className="font-medium text-gray-700">Exam Dates:</span>{' '}
                  {selectedExam.start_date || selectedExam.end_date
                    ? `${formatDate(selectedExam.start_date)} – ${formatDate(selectedExam.end_date)}`
                    : 'TBA'}
                </div>
                <div>
                  <span className="font-medium text-gray-700">Registration Deadline:</span>{' '}
                  {formatDate(selectedExam.registration_end_date)}
                </div>
              </div>
            </div>

            {/* 2 & 3. Courses Selection */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label className="text-sm font-semibold text-gray-900">
                  Select Courses ({selectedCourseIds.length} / {examCourses.length})
                </Label>
                {examCourses.length > 0 && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={toggleSelectAllCourses}
                  >
                    {selectedCourseIds.length === examCourses.length
                      ? 'Deselect All'
                      : 'Select All'}
                  </Button>
                )}
              </div>

              {coursesLoading ? (
                <div className="flex items-center justify-center py-8 border border-gray-200 rounded-lg">
                  <Spinner className="mr-2 h-5 w-5" />
                  <span className="text-sm text-gray-500">Loading examination courses...</span>
                </div>
              ) : coursesError ? (
                <Alert variant="destructive">{coursesError}</Alert>
              ) : examCourses.length === 0 ? (
                <Alert variant="warning">
                  No courses are currently scheduled for this examination.
                </Alert>
              ) : (
                <div className="max-h-64 overflow-y-auto rounded-lg border border-gray-200 divide-y divide-gray-200">
                  {examCourses.map((course) => {
                    const courseId = resolveCourseId(course);
                    const checked = selectedCourseIds.includes(courseId);
                    const code = course.course_code || course.code || 'COURSE';
                    const name = course.course_name || course.name || 'Untitled Course';

                    return (
                      <label
                        key={courseId}
                        className={`flex items-start gap-3 p-3 cursor-pointer transition-colors ${
                          checked ? 'bg-blue-50/60' : 'hover:bg-gray-50'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleCourseSelection(courseId)}
                          className="mt-1 h-4 w-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                        />
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-medium text-sm text-gray-900">
                              <span className="font-mono text-blue-700 mr-2">{code}</span>
                              {name}
                            </span>
                            {course.credits !== undefined && course.credits !== null && (
                              <Badge variant="secondary">{course.credits} Credits</Badge>
                            )}
                          </div>
                          <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-gray-500">
                            {course.exam_date && (
                              <span>Date: {formatDate(course.exam_date)}</span>
                            )}
                            {course.exam_time && <span>Time: {course.exam_time}</span>}
                            {course.duration_minutes && (
                              <span>Duration: {course.duration_minutes} mins</span>
                            )}
                            {course.max_marks !== undefined && course.max_marks !== null && (
                              <span>Max Marks: {course.max_marks}</span>
                            )}
                          </div>
                        </div>
                      </label>
                    );
                  })}
                </div>
              )}
            </div>

            {/* 4. Fee Calculation Summary */}
            <div className="rounded-lg border border-blue-200 bg-blue-50 p-4 space-y-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-blue-900">
                <Receipt className="h-4 w-4" />
                Fee Calculation Summary
              </div>
              <div className="space-y-1 text-sm text-blue-900">
                <div className="flex justify-between">
                  <span className="text-blue-700">Selected Courses</span>
                  <span className="font-medium">{feePreview.selectedCount}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-blue-700">Total Credits</span>
                  <span className="font-medium">{feePreview.totalCredits}</span>
                </div>
                {feePreview.estimatedTotal !== null ? (
                  <div className="flex justify-between border-t border-blue-200 pt-2 mt-2 font-semibold">
                    <span>Estimated Total Fee</span>
                    <span>{formatCurrency(feePreview.estimatedTotal, feePreview.currency)}</span>
                  </div>
                ) : (
                  <p className="text-xs text-blue-700 border-t border-blue-200 pt-2 mt-2">
                    Final examination fee will be calculated automatically from active fee
                    structures for {feePreview.selectedCount} selected course
                    {feePreview.selectedCount === 1 ? '' : 's'} upon submission.
                  </p>
                )}
              </div>
            </div>

            {submitError && (
              <Alert variant="destructive">
                <div className="flex items-start gap-2">
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{submitError}</span>
                </div>
              </Alert>
            )}

            <div className="flex justify-end gap-3 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={handleCloseRegisterDialog}
                disabled={submitLoading}
              >
                Cancel
              </Button>
              <Button
                type="button"
                onClick={handleSubmitRegistration}
                disabled={
                  submitLoading ||
                  coursesLoading ||
                  examCourses.length === 0 ||
                  selectedCourseIds.length === 0
                }
              >
                {submitLoading ? (
                  <>
                    <Spinner className="mr-2 h-4 w-4 border-white" />
                    Submitting...
                  </>
                ) : (
                  'Submit Registration'
                )}
              </Button>
            </div>
          </div>
        )}

        {/* 6. Registration Success View with Registration Number & Fee Breakdown */}
        {registrationSuccess && (
          <div className="space-y-4">
            <Alert variant="success">
              <div className="flex items-start gap-3">
                <CheckCircle2 className="h-5 w-5 text-green-600 shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold text-green-900">
                    {registrationSuccess.message || 'Exam registration created successfully!'}
                  </p>
                  <p className="mt-1 text-sm text-green-800">
                    Registration Number:{' '}
                    <span className="font-mono font-bold">
                      {registrationSuccess.registration.registration_number}
                    </span>
                  </p>
                </div>
              </div>
            </Alert>

            <div className="rounded-lg border border-gray-200 p-4 space-y-3 text-sm">
              <div className="flex justify-between">
                <span className="text-gray-500">Examination</span>
                <span className="font-medium text-gray-900">
                  {registrationSuccess.registration.examination_name}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-500">Registration Status</span>
                <Badge
                  variant={getRegistrationStatusVariant(
                    registrationSuccess.registration.registration_status
                  )}
                >
                  {formatLabel(registrationSuccess.registration.registration_status)}
                </Badge>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-500">Payment Status</span>
                <Badge
                  variant={getPaymentStatusVariant(
                    registrationSuccess.registration.payment_status
                  )}
                >
                  {formatLabel(registrationSuccess.registration.payment_status)}
                </Badge>
              </div>

              {registrationSuccess.fee_info && (
                <div className="border-t border-gray-200 pt-3 space-y-2">
                  <p className="font-medium text-gray-900">Fee Breakdown</p>
                  {registrationSuccess.fee_info.breakdown.length > 0 ? (
                    <div className="space-y-1">
                      {registrationSuccess.fee_info.breakdown.map((item, idx) => (
                        <div
                          key={item.id ?? idx}
                          className="flex justify-between text-xs text-gray-600"
                        >
                          <span>
                            {item.name} ({item.quantity} ×{' '}
                            {formatCurrency(
                              item.unit_amount,
                              registrationSuccess.fee_info?.currency
                            )}
                            )
                          </span>
                          <span className="font-medium text-gray-800">
                            {formatCurrency(
                              item.subtotal,
                              registrationSuccess.fee_info?.currency
                            )}
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-gray-500">No fee components applied.</p>
                  )}
                  <div className="flex justify-between border-t border-gray-200 pt-2 font-semibold text-gray-900">
                    <span>Total Fee</span>
                    <span>
                      {formatCurrency(
                        registrationSuccess.fee_info.total_fee,
                        registrationSuccess.fee_info.currency
                      )}
                    </span>
                  </div>
                </div>
              )}
            </div>

            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button
                variant="outline"
                onClick={() => {
                  handleCloseRegisterDialog();
                  setActiveTab('registrations');
                }}
              >
                Go to My Registrations
              </Button>
              {registrationSuccess.registration.payment_status !== 'completed' && (
                <Button
                  onClick={() => {
                    const reg = registrationSuccess.registration;
                    handleCloseRegisterDialog();
                    setActiveTab('registrations');
                    handlePayNow(reg);
                  }}
                >
                  <CreditCard className="mr-2 h-4 w-4" />
                  Pay Now
                </Button>
              )}
            </div>
          </div>
        )}
      </Dialog>

      {/* REGISTRATION DETAILS DIALOG */}
      <Dialog
        open={detailOpen}
        onClose={() => setDetailOpen(false)}
        title="Registration Details"
        description={
          selectedDetail
            ? `Registration ${selectedDetail.registration_number}`
            : 'View registered courses and payment transactions'
        }
        className="max-w-3xl"
      >
        {detailLoading ? (
          <div className="flex items-center justify-center py-10">
            <Spinner className="mr-2 h-6 w-6" />
            <span className="text-sm text-gray-500">Loading registration details...</span>
          </div>
        ) : detailError ? (
          <Alert variant="destructive">{detailError}</Alert>
        ) : selectedDetail ? (
          <div className="space-y-5">
            <div className="grid grid-cols-1 gap-4 rounded-lg border border-gray-200 bg-gray-50 p-4 sm:grid-cols-2">
              <div>
                <p className="text-xs text-gray-500">Registration Number</p>
                <p className="font-mono font-semibold text-gray-900">
                  {selectedDetail.registration_number}
                </p>
              </div>
              <div>
                <p className="text-xs text-gray-500">Examination</p>
                <p className="font-medium text-gray-900">{selectedDetail.examination_name}</p>
              </div>
              <div>
                <p className="text-xs text-gray-500">Registration Date</p>
                <p className="text-sm text-gray-800">
                  {formatDate(selectedDetail.registration_date, true)}
                </p>
              </div>
              <div>
                <p className="text-xs text-gray-500">Total Fee</p>
                <p className="font-semibold text-gray-900">
                  {formatCurrency(selectedDetail.total_fee)}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-xs text-gray-500">Registration Status:</span>
                <Badge variant={getRegistrationStatusVariant(selectedDetail.registration_status)}>
                  {formatLabel(selectedDetail.registration_status)}
                </Badge>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-xs text-gray-500">Payment Status:</span>
                <Badge variant={getPaymentStatusVariant(selectedDetail.payment_status)}>
                  {formatLabel(selectedDetail.payment_status)}
                </Badge>
              </div>
            </div>

            {/* Registered Courses */}
            <div className="space-y-2">
              <h4 className="text-sm font-semibold text-gray-900">
                Registered Courses ({selectedDetail.courses.length})
              </h4>
              {selectedDetail.courses.length === 0 ? (
                <p className="text-sm text-gray-500">No courses found for this registration.</p>
              ) : (
                <div className="rounded-lg border border-gray-200 overflow-hidden">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Code</TableHead>
                        <TableHead>Course Name</TableHead>
                        <TableHead>Credits</TableHead>
                        <TableHead>Exam Date & Time</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {selectedDetail.courses.map((c) => (
                        <TableRow key={c.id}>
                          <TableCell className="font-mono text-xs font-medium text-blue-700">
                            {c.code}
                          </TableCell>
                          <TableCell className="font-medium text-gray-900">{c.name}</TableCell>
                          <TableCell>{c.credits ?? '—'}</TableCell>
                          <TableCell className="text-xs text-gray-600">
                            {c.exam_date ? formatDate(c.exam_date) : 'TBA'}
                            {c.exam_time ? ` • ${c.exam_time}` : ''}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </div>

            {/* Payment Transactions */}
            <div className="space-y-2">
              <h4 className="text-sm font-semibold text-gray-900">
                Payment History ({selectedDetail.payments.length})
              </h4>
              {selectedDetail.payments.length === 0 ? (
                <p className="text-sm text-gray-500">No payment transactions recorded yet.</p>
              ) : (
                <div className="rounded-lg border border-gray-200 overflow-hidden">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Transaction ID</TableHead>
                        <TableHead>Amount</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead>Date</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {selectedDetail.payments.map((txn) => (
                        <TableRow key={txn.id}>
                          <TableCell className="font-mono text-xs">{txn.transaction_id}</TableCell>
                          <TableCell>{formatCurrency(txn.amount, txn.currency)}</TableCell>
                          <TableCell>
                            <Badge variant={getPaymentStatusVariant(txn.payment_status)}>
                              {formatLabel(txn.payment_status)}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-xs text-gray-600">
                            {formatDate(txn.payment_date || txn.created_at, true)}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </div>

            <div className="flex flex-wrap justify-end gap-2 pt-2">
              {selectedDetail.registration_status !== 'cancelled' &&
                selectedDetail.registration_status !== 'rejected' &&
                selectedDetail.payment_status !== 'completed' && (
                  <>
                    <Button
                      variant="destructive"
                      onClick={() => setCancelTarget(selectedDetail)}
                    >
                      <XCircle className="mr-1.5 h-4 w-4" />
                      Cancel Registration
                    </Button>
                    <Button
                      onClick={() => handlePayNow(selectedDetail)}
                      disabled={payingRegId === selectedDetail.id}
                    >
                      {payingRegId === selectedDetail.id ? (
                        <Spinner className="mr-1.5 h-4 w-4 border-white" />
                      ) : (
                        <CreditCard className="mr-1.5 h-4 w-4" />
                      )}
                      Pay Now
                    </Button>
                  </>
                )}
              <Button variant="outline" onClick={() => setDetailOpen(false)}>
                Close
              </Button>
            </div>
          </div>
        ) : null}
      </Dialog>

      {/* PAYMENT INITIATED DIALOG */}
      <Dialog
        open={paymentResultModal.open}
        onClose={() => setPaymentResultModal({ open: false, registration: null, data: null })}
        title="Payment Initiated"
        description={
          paymentResultModal.registration
            ? `Registration ${paymentResultModal.registration.registration_number}`
            : undefined
        }
      >
        {paymentResultModal.data && (
          <div className="space-y-4">
            <Alert variant="success">
              <div className="flex items-start gap-2">
                <Check className="h-4 w-4 shrink-0 mt-0.5" />
                <span>
                  {paymentResultModal.data.message || 'Payment initiated successfully.'}
                </span>
              </div>
            </Alert>

            <div className="rounded-lg border border-gray-200 p-4 space-y-2 text-sm">
              <div className="flex justify-between">
                <span className="text-gray-500">Transaction ID</span>
                <span className="font-mono font-semibold text-gray-900">
                  {paymentResultModal.data.payment.transaction_id}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-500">Amount</span>
                <span className="font-semibold text-gray-900">
                  {formatCurrency(
                    paymentResultModal.data.payment.amount,
                    paymentResultModal.data.payment.currency
                  )}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-500">Status</span>
                <Badge
                  variant={getPaymentStatusVariant(
                    paymentResultModal.data.payment.payment_status
                  )}
                >
                  {formatLabel(paymentResultModal.data.payment.payment_status)}
                </Badge>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-500">Gateway</span>
                <span className="text-gray-800">
                  {formatLabel(paymentResultModal.data.payment.payment_gateway)}
                </span>
              </div>
            </div>

            {paymentResultModal.data.note && (
              <Alert variant="warning">
                <p className="text-xs leading-relaxed">{paymentResultModal.data.note}</p>
              </Alert>
            )}

            <div className="flex justify-end">
              <Button
                onClick={() =>
                  setPaymentResultModal({ open: false, registration: null, data: null })
                }
              >
                Done
              </Button>
            </div>
          </div>
        )}
      </Dialog>

      {/* CANCEL REGISTRATION CONFIRMATION */}
      <ConfirmDialog
        open={Boolean(cancelTarget)}
        onClose={() => {
          if (!cancelLoading) setCancelTarget(null);
        }}
        onConfirm={handleConfirmCancel}
        title="Cancel Exam Registration"
        description={
          cancelTarget
            ? `Are you sure you want to cancel registration ${cancelTarget.registration_number} for "${cancelTarget.examination_name}"?`
            : ''
        }
        confirmText="Cancel Registration"
        cancelText="Keep Registration"
        variant="destructive"
        loading={cancelLoading}
      />
    </div>
  );
}
