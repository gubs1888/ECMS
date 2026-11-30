import React, { useState, useEffect, useCallback } from 'react';
import {
  Armchair,
  Plus,
  Eye,
  Trash2,
  CheckCircle2,
  Calendar,
  Building2,
  Users,
  FileText,
  AlertCircle,
  RefreshCw,
  Edit3,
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

type SeatingPlanStatus = 'draft' | 'published';

interface SeatingPlan {
  id: number;
  examination_id: number;
  course_id: number | null;
  hall_id: number;
  exam_date: string;
  created_by: number;
  status: SeatingPlanStatus;
  notes: string | null;
  created_at: string;
  updated_at: string;
  examination_name: string;
  hall_name: string;
  hall_code: string;
  hall_building: string | null;
  hall_floor: string | null;
  hall_capacity: number;
  course_name: string | null;
  course_code: string | null;
  created_by_name: string;
  allocation_count: number;
}

interface SeatingAllocation {
  id: number;
  seating_plan_id: number;
  student_id: number;
  seat_number: string | null;
  row_number: string | null;
  created_at: string;
  student_name: string;
  first_name: string;
  last_name: string;
  user_code: string;
  email: string;
  roll_number: string | null;
}

interface SeatingPlanDetail extends Omit<SeatingPlan, 'allocation_count'> {
  allocations: SeatingAllocation[];
}

interface ExaminationOption {
  id: number;
  name: string;
  start_date?: string | null;
  end_date?: string | null;
  status?: string;
}

interface ExaminationCourseItem {
  id: number;
  examination_id: number;
  course_id: number;
  course_code: string;
  course_name: string;
  exam_date?: string | null;
  hall_id?: number | null;
  hall_name?: string | null;
  hall_code?: string | null;
  hall_building?: string | null;
  hall_floor?: string | null;
  hall_capacity?: number | null;
}

interface HallOption {
  id: number;
  name: string;
  code: string;
  building?: string | null;
  floor?: string | null;
  capacity: number;
}

interface CourseOption {
  id: number;
  code: string;
  name: string;
  exam_date?: string | null;
  hall_id?: number | null;
}

interface StudentHint {
  id: number;
  name: string;
  code: string | null;
}

interface AllocationFormRow {
  key: string;
  student_id: string;
  seat_number: string;
  row_number: string;
}

interface PlanFormState {
  examination_id: string;
  course_id: string;
  hall_id: string;
  exam_date: string;
  notes: string;
  allocations: AllocationFormRow[];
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

const ITEMS_PER_PAGE = 10;

function extractApiError(err: unknown, fallback: string): string {
  const axiosError = err as {
    response?: { data?: ApiErrorPayload; status?: number };
    message?: string;
  };
  const data = axiosError?.response?.data;
  if (data?.errors && Array.isArray(data.errors) && data.errors.length > 0) {
    return data.errors
      .map((e) => (e.field ? `${e.field}: ${e.message}` : e.message))
      .join(', ');
  }
  if (data?.error) return data.error;
  if (data?.message) return data.message;
  if (axiosError?.message) return axiosError.message;
  return fallback;
}

function formatDate(dateStr: string | null | undefined): string {
  if (!dateStr) return '—';
  const normalized = dateStr.includes('T') ? dateStr : `${dateStr}T00:00:00`;
  const parsed = new Date(normalized);
  if (Number.isNaN(parsed.getTime())) return dateStr;
  return parsed.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

function createEmptyAllocationRow(): AllocationFormRow {
  return {
    key: `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
    student_id: '',
    seat_number: '',
    row_number: '',
  };
}

function createInitialFormState(): PlanFormState {
  return {
    examination_id: '',
    course_id: '',
    hall_id: '',
    exam_date: '',
    notes: '',
    allocations: [createEmptyAllocationRow()],
  };
}

export default function SeatingPage() {
  const { user } = useAuth();
  const { toast } = useToast();

  // Main data state
  const [plans, setPlans] = useState<SeatingPlan[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  // Reference data state
  const [examinations, setExaminations] = useState<ExaminationOption[]>([]);
  const [halls, setHalls] = useState<HallOption[]>([]);
  const [examCourses, setExamCourses] = useState<CourseOption[]>([]);
  const [studentHints, setStudentHints] = useState<StudentHint[]>([]);
  const [optionsLoading, setOptionsLoading] = useState<boolean>(false);
  const [coursesLoading, setCoursesLoading] = useState<boolean>(false);
  const [hallsRestricted, setHallsRestricted] = useState<boolean>(false);
  const [optionsError, setOptionsError] = useState<string | null>(null);

  // Filter, search & pagination state
  const [activeTab, setActiveTab] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [examFilter, setExamFilter] = useState<string>('');
  const [currentPage, setCurrentPage] = useState<number>(1);

  // View detail dialog state
  const [viewDialogOpen, setViewDialogOpen] = useState<boolean>(false);
  const [selectedPlan, setSelectedPlan] = useState<SeatingPlanDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState<boolean>(false);
  const [detailError, setDetailError] = useState<string | null>(null);

  // Create / Edit dialog state
  const [formDialogOpen, setFormDialogOpen] = useState<boolean>(false);
  const [editingPlanId, setEditingPlanId] = useState<number | null>(null);
  const [formData, setFormData] = useState<PlanFormState>(createInitialFormState);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState<boolean>(false);

  // Publish & delete state
  const [publishingId, setPublishingId] = useState<number | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<SeatingPlan | null>(null);
  const [deleting, setDeleting] = useState<boolean>(false);

  const mergeHalls = useCallback((incoming: HallOption[]) => {
    if (incoming.length === 0) return;
    setHalls((prev) => {
      const byId = new Map<number, HallOption>();
      for (const h of prev) {
        byId.set(h.id, h);
      }
      for (const h of incoming) {
        if (h.id && !byId.has(h.id)) {
          byId.set(h.id, h);
        }
      }
      return Array.from(byId.values()).sort((a, b) => a.name.localeCompare(b.name));
    });
  }, []);

  const fetchPlans = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.get<{ plans: SeatingPlan[] }>('/seating/plans');
      const fetchedPlans = res.data.plans || [];
      setPlans(fetchedPlans);

      const planHalls: HallOption[] = fetchedPlans
        .filter((p) => p.hall_id && p.hall_name)
        .map((p) => ({
          id: p.hall_id,
          name: p.hall_name,
          code: p.hall_code,
          building: p.hall_building,
          floor: p.hall_floor,
          capacity: p.hall_capacity,
        }));
      mergeHalls(planHalls);
    } catch (err) {
      setError(extractApiError(err, 'Failed to load seating plans.'));
    } finally {
      setLoading(false);
    }
  }, [mergeHalls]);

  const fetchReferenceOptions = useCallback(async () => {
    setOptionsLoading(true);
    setOptionsError(null);
    setHallsRestricted(false);

    const [examsResult, hallsResult, marksResult] = await Promise.allSettled([
      api.get<{ examinations: ExaminationOption[] }>('/examinations'),
      api.get<{ halls: HallOption[] }>('/admin/halls', { params: { is_active: 1 } }),
      api.get<{
        marks: Array<{
          student_id: number;
          student_name?: string;
          student_code?: string | null;
          student_user_id?: string | null;
        }>;
      }>('/marks'),
    ]);

    if (examsResult.status === 'fulfilled') {
      setExaminations(examsResult.value.data.examinations || []);
    } else {
      setOptionsError(
        extractApiError(examsResult.reason, 'Failed to load examinations.')
      );
    }

    if (hallsResult.status === 'fulfilled') {
      mergeHalls(hallsResult.value.data.halls || []);
    } else {
      setHallsRestricted(true);
    }

    if (marksResult.status === 'fulfilled') {
      const uniqueStudents = new Map<number, StudentHint>();
      for (const item of marksResult.value.data.marks || []) {
        if (item.student_id && !uniqueStudents.has(item.student_id)) {
          uniqueStudents.set(item.student_id, {
            id: item.student_id,
            name: item.student_name || `Student #${item.student_id}`,
            code: item.student_code || item.student_user_id || null,
          });
        }
      }
      setStudentHints(Array.from(uniqueStudents.values()));
    }

    setOptionsLoading(false);
  }, [mergeHalls]);

  const fetchCoursesForExamination = useCallback(
    async (examId: string) => {
      if (!examId) {
        setExamCourses([]);
        return;
      }
      setCoursesLoading(true);
      try {
        const res = await api.get<{
          examination: { courses?: ExaminationCourseItem[] };
        }>(`/examinations/${examId}`);
        const courses = res.data.examination?.courses || [];
        setExamCourses(
          courses.map((c) => ({
            id: c.course_id,
            code: c.course_code,
            name: c.course_name,
            exam_date: c.exam_date,
            hall_id: c.hall_id,
          }))
        );

        const discoveredHalls: HallOption[] = courses
          .filter((c): c is ExaminationCourseItem & { hall_id: number; hall_name: string } =>
            Boolean(c.hall_id && c.hall_name)
          )
          .map((c) => ({
            id: c.hall_id,
            name: c.hall_name,
            code: c.hall_code || '',
            building: c.hall_building || null,
            floor: c.hall_floor || null,
            capacity: c.hall_capacity ?? 0,
          }));
        mergeHalls(discoveredHalls);
      } catch {
        setExamCourses([]);
      } finally {
        setCoursesLoading(false);
      }
    },
    [mergeHalls]
  );

  useEffect(() => {
    fetchPlans();
    fetchReferenceOptions();
  }, [fetchPlans, fetchReferenceOptions]);

  useEffect(() => {
    setCurrentPage(1);
  }, [activeTab, searchQuery, examFilter]);

  const handleViewPlan = useCallback(
    async (planId: number) => {
      setViewDialogOpen(true);
      setSelectedPlan(null);
      setDetailLoading(true);
      setDetailError(null);
      try {
        const res = await api.get<{ plan: SeatingPlanDetail }>(`/seating/plans/${planId}`);
        setSelectedPlan(res.data.plan);
      } catch (err) {
        const message = extractApiError(err, 'Failed to load seating plan details.');
        setDetailError(message);
        toast({
          title: 'Error loading details',
          description: message,
          variant: 'destructive',
        });
      } finally {
        setDetailLoading(false);
      }
    },
    [toast]
  );

  const handleOpenCreateDialog = useCallback(() => {
    setEditingPlanId(null);
    setFormData(createInitialFormState());
    setExamCourses([]);
    setFormError(null);
    setFormDialogOpen(true);
    if (examinations.length === 0) {
      fetchReferenceOptions();
    }
  }, [examinations.length, fetchReferenceOptions]);

  const handleOpenEditDialog = useCallback(
    async (planId: number) => {
      setEditingPlanId(planId);
      setFormError(null);
      setFormDialogOpen(true);
      setSubmitting(true);
      try {
        const res = await api.get<{ plan: SeatingPlanDetail }>(`/seating/plans/${planId}`);
        const plan = res.data.plan;
        const examIdStr = String(plan.examination_id);
        await fetchCoursesForExamination(examIdStr);
        setFormData({
          examination_id: examIdStr,
          course_id: plan.course_id ? String(plan.course_id) : '',
          hall_id: String(plan.hall_id),
          exam_date: plan.exam_date ? plan.exam_date.slice(0, 10) : '',
          notes: plan.notes || '',
          allocations:
            plan.allocations && plan.allocations.length > 0
              ? plan.allocations.map((alloc) => ({
                  key: `${alloc.id}-${alloc.student_id}`,
                  student_id: String(alloc.student_id),
                  seat_number: alloc.seat_number || '',
                  row_number: alloc.row_number || '',
                }))
              : [createEmptyAllocationRow()],
        });
      } catch (err) {
        const message = extractApiError(err, 'Failed to load seating plan for editing.');
        setFormError(message);
      } finally {
        setSubmitting(false);
      }
    },
    [fetchCoursesForExamination]
  );

  const handleCloseFormDialog = useCallback(() => {
    if (submitting) return;
    setFormDialogOpen(false);
    setEditingPlanId(null);
    setFormError(null);
  }, [submitting]);

  const handleExaminationSelect = useCallback(
    (examId: string) => {
      setFormData((prev) => ({
        ...prev,
        examination_id: examId,
        course_id: '',
      }));
      setFormError(null);
      fetchCoursesForExamination(examId);
    },
    [fetchCoursesForExamination]
  );

  const handleCourseSelect = useCallback(
    (courseId: string) => {
      const matched = examCourses.find((c) => String(c.id) === courseId);
      setFormData((prev) => ({
        ...prev,
        course_id: courseId,
        exam_date: !prev.exam_date && matched?.exam_date ? matched.exam_date.slice(0, 10) : prev.exam_date,
        hall_id: !prev.hall_id && matched?.hall_id ? String(matched.hall_id) : prev.hall_id,
      }));
      setFormError(null);
    },
    [examCourses]
  );

  const handleAddAllocationRow = useCallback(() => {
    setFormData((prev) => ({
      ...prev,
      allocations: [...prev.allocations, createEmptyAllocationRow()],
    }));
  }, []);

  const handleRemoveAllocationRow = useCallback((key: string) => {
    setFormData((prev) => ({
      ...prev,
      allocations: prev.allocations.filter((row) => row.key !== key),
    }));
  }, []);

  const handleAllocationChange = useCallback(
    (key: string, field: 'student_id' | 'seat_number' | 'row_number', value: string) => {
      setFormData((prev) => ({
        ...prev,
        allocations: prev.allocations.map((row) =>
          row.key === key ? { ...row, [field]: value } : row
        ),
      }));
      setFormError(null);
    },
    []
  );

  const handleSubmitPlan = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setFormError(null);

    if (!formData.examination_id) {
      setFormError('Please select an examination.');
      return;
    }
    const parsedHallId = Number(formData.hall_id);
    if (!formData.hall_id || !Number.isInteger(parsedHallId) || parsedHallId <= 0) {
      setFormError('Please select or enter a valid hall.');
      return;
    }
    if (!formData.exam_date) {
      setFormError('Please provide an exam date.');
      return;
    }

    const nonEmptyRows = formData.allocations.filter(
      (row) => row.student_id.trim() || row.seat_number.trim() || row.row_number.trim()
    );

    const seenStudents = new Set<number>();
    for (let i = 0; i < nonEmptyRows.length; i++) {
      const rawId = nonEmptyRows[i].student_id.trim();
      const parsedStudentId = Number(rawId);
      if (!rawId || !Number.isInteger(parsedStudentId) || parsedStudentId <= 0) {
        setFormError(`Please enter a valid numeric Student ID for allocation row #${i + 1}.`);
        return;
      }
      if (seenStudents.has(parsedStudentId)) {
        setFormError(
          `Duplicate Student ID (${parsedStudentId}) in allocations. Each student can only be assigned once per plan.`
        );
        return;
      }
      seenStudents.add(parsedStudentId);
    }

    const selectedHall = halls.find((h) => String(h.id) === formData.hall_id);
    if (selectedHall && selectedHall.capacity > 0 && nonEmptyRows.length > selectedHall.capacity) {
      setFormError(
        `Allocations count (${nonEmptyRows.length}) exceeds ${selectedHall.name} capacity (${selectedHall.capacity}).`
      );
      return;
    }

    const payload = {
      examination_id: Number(formData.examination_id),
      course_id: formData.course_id ? Number(formData.course_id) : null,
      hall_id: parsedHallId,
      exam_date: formData.exam_date,
      notes: formData.notes.trim() || null,
      allocations: nonEmptyRows.map((row) => ({
        student_id: Number(row.student_id.trim()),
        seat_number: row.seat_number.trim() || null,
        row_number: row.row_number.trim() || null,
      })),
    };

    setSubmitting(true);
    try {
      if (editingPlanId !== null) {
        await api.put(`/seating/plans/${editingPlanId}`, payload);
        toast({
          title: 'Seating plan updated',
          description: 'Changes to the seating plan have been saved.',
          variant: 'success',
        });
      } else {
        await api.post('/seating/plans', payload);
        toast({
          title: 'Seating plan created',
          description: 'The seating plan has been created as a draft.',
          variant: 'success',
        });
      }
      setFormDialogOpen(false);
      setEditingPlanId(null);
      await fetchPlans();
    } catch (err) {
      const message = extractApiError(err, 'Failed to save seating plan.');
      setFormError(message);
      toast({
        title: 'Save failed',
        description: message,
        variant: 'destructive',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handlePublishPlan = useCallback(
    async (plan: SeatingPlan) => {
      setPublishingId(plan.id);
      try {
        const res = await api.put<{ message: string; plan: SeatingPlanDetail }>(
          `/seating/plans/${plan.id}/publish`
        );
        toast({
          title: 'Seating plan published',
          description:
            res.data.message || `${plan.examination_name} (${plan.hall_name}) is now published.`,
          variant: 'success',
        });
        await fetchPlans();
        if (selectedPlan && selectedPlan.id === plan.id) {
          setSelectedPlan(res.data.plan);
        }
      } catch (err) {
        toast({
          title: 'Publish failed',
          description: extractApiError(err, 'Failed to publish seating plan.'),
          variant: 'destructive',
        });
      } finally {
        setPublishingId(null);
      }
    },
    [fetchPlans, selectedPlan, toast]
  );

  const handleConfirmDelete = useCallback(async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api.delete(`/seating/plans/${deleteTarget.id}`);
      toast({
        title: 'Seating plan deleted',
        description: `Removed seating plan for ${deleteTarget.examination_name} (${deleteTarget.hall_name}).`,
        variant: 'success',
      });
      if (selectedPlan && selectedPlan.id === deleteTarget.id) {
        setViewDialogOpen(false);
        setSelectedPlan(null);
      }
      setDeleteTarget(null);
      await fetchPlans();
    } catch (err) {
      toast({
        title: 'Delete failed',
        description: extractApiError(err, 'Failed to delete seating plan.'),
        variant: 'destructive',
      });
    } finally {
      setDeleting(false);
    }
  }, [deleteTarget, fetchPlans, selectedPlan, toast]);

  // Derived stats & filtered rows
  const totalPlans = plans.length;
  const draftCount = plans.filter((p) => p.status === 'draft').length;
  const publishedCount = plans.filter((p) => p.status === 'published').length;
  const totalAllocations = plans.reduce((sum, p) => sum + (p.allocation_count || 0), 0);

  const filteredPlans = plans.filter((plan) => {
    if (activeTab !== 'all' && plan.status !== activeTab) {
      return false;
    }
    if (examFilter && String(plan.examination_id) !== examFilter) {
      return false;
    }
    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      const searchable = [
        plan.examination_name,
        plan.hall_name,
        plan.hall_code,
        plan.hall_building || '',
        plan.course_name || '',
        plan.course_code || '',
        plan.exam_date,
        plan.status,
      ]
        .join(' ')
        .toLowerCase();
      if (!searchable.includes(q)) {
        return false;
      }
    }
    return true;
  });

  const totalPages = Math.max(1, Math.ceil(filteredPlans.length / ITEMS_PER_PAGE));
  const safeCurrentPage = Math.min(currentPage, totalPages);
  const paginatedPlans = filteredPlans.slice(
    (safeCurrentPage - 1) * ITEMS_PER_PAGE,
    safeCurrentPage * ITEMS_PER_PAGE
  );

  const selectedHallForForm = halls.find((h) => String(h.id) === formData.hall_id);

  if (loading && plans.length === 0) {
    return <LoadingPage />;
  }

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Seating Plans</h1>
          <p className="text-sm text-gray-500 mt-1">
            Create, manage, and publish examination hall seating plans for your courses
            {user ? ` · ${user.firstName} ${user.lastName}` : ''}.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" onClick={fetchPlans} disabled={loading}>
            <RefreshCw className={`h-4 w-4 mr-2 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
          <Button onClick={handleOpenCreateDialog}>
            <Plus className="h-4 w-4 mr-2" />
            Create Seating Plan
          </Button>
        </div>
      </div>

      {/* Summary Stats */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          title="My Seating Plans"
          value={totalPlans}
          icon={<Armchair className="h-6 w-6 text-blue-600" />}
          description="Total plans created"
        />
        <StatCard
          title="Published"
          value={publishedCount}
          icon={<CheckCircle2 className="h-6 w-6 text-green-600" />}
          description="Visible to students"
        />
        <StatCard
          title="Drafts"
          value={draftCount}
          icon={<FileText className="h-6 w-6 text-yellow-600" />}
          description="Ready to review or publish"
        />
        <StatCard
          title="Allocated Students"
          value={totalAllocations}
          icon={<Users className="h-6 w-6 text-indigo-600" />}
          description="Total seat assignments"
        />
      </div>

      {/* Error Alert */}
      {error && (
        <Alert variant="destructive" className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
          <Button variant="outline" size="sm" onClick={fetchPlans}>
            Retry
          </Button>
        </Alert>
      )}

      {/* Plans Table Card */}
      <Card>
        <CardHeader className="pb-4">
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
            <div>
              <CardTitle className="text-lg">Seating Plans</CardTitle>
              <CardDescription>
                View seating arrangements, allocate student seats, and publish plans.
              </CardDescription>
            </div>
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
              <div className="w-full sm:w-64">
                <SearchInput
                  value={searchQuery}
                  onChange={setSearchQuery}
                  placeholder="Search exam, hall, course..."
                />
              </div>
              <div className="w-full sm:w-56">
                <Select
                  value={examFilter}
                  onChange={(e) => setExamFilter(e.target.value)}
                  placeholder="All Examinations"
                  options={examinations.map((exam) => ({
                    value: String(exam.id),
                    label: exam.name,
                  }))}
                />
              </div>
            </div>
          </div>

          <div className="mt-4">
            <Tabs
              activeTab={activeTab}
              onChange={setActiveTab}
              tabs={[
                { id: 'all', label: 'All Plans', count: totalPlans },
                { id: 'draft', label: 'Draft', count: draftCount },
                { id: 'published', label: 'Published', count: publishedCount },
              ]}
            />
          </div>
        </CardHeader>

        <CardContent>
          {filteredPlans.length === 0 ? (
            <EmptyState
              icon={<Armchair className="h-12 w-12" />}
              title={
                plans.length === 0
                  ? 'No seating plans yet'
                  : 'No matching seating plans'
              }
              description={
                plans.length === 0
                  ? 'Create a seating plan to allocate students to halls and seats for an examination.'
                  : 'Try adjusting your search query, status tab, or examination filter.'
              }
              action={
                plans.length === 0 ? (
                  <Button onClick={handleOpenCreateDialog}>
                    <Plus className="h-4 w-4 mr-2" />
                    Create Seating Plan
                  </Button>
                ) : (
                  <Button
                    variant="outline"
                    onClick={() => {
                      setSearchQuery('');
                      setExamFilter('');
                      setActiveTab('all');
                    }}
                  >
                    Clear Filters
                  </Button>
                )
              }
            />
          ) : (
            <>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Examination</TableHead>
                    <TableHead>Hall</TableHead>
                    <TableHead>Date</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {paginatedPlans.map((plan) => (
                    <TableRow key={plan.id}>
                      <TableCell>
                        <div className="font-medium text-gray-900">
                          {plan.examination_name}
                        </div>
                        {plan.course_name && (
                          <div className="text-xs text-gray-500 mt-0.5">
                            {plan.course_code ? `${plan.course_code} · ` : ''}
                            {plan.course_name}
                          </div>
                        )}
                        <div className="text-xs text-gray-400 mt-0.5">
                          {plan.allocation_count}{' '}
                          {plan.allocation_count === 1 ? 'student' : 'students'} allocated
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-1.5 font-medium text-gray-900">
                          <Building2 className="h-4 w-4 text-gray-400 shrink-0" />
                          <span>
                            {plan.hall_name} ({plan.hall_code})
                          </span>
                        </div>
                        {(plan.hall_building || plan.hall_capacity > 0) && (
                          <div className="text-xs text-gray-500 mt-0.5">
                            {[
                              plan.hall_building,
                              plan.hall_floor ? `Floor ${plan.hall_floor}` : null,
                              plan.hall_capacity > 0
                                ? `Cap: ${plan.hall_capacity}`
                                : null,
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </div>
                        )}
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-1.5 text-gray-700">
                          <Calendar className="h-4 w-4 text-gray-400 shrink-0" />
                          <span>{formatDate(plan.exam_date)}</span>
                        </div>
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant={plan.status === 'published' ? 'success' : 'warning'}
                          className="capitalize"
                        >
                          {plan.status}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex items-center justify-end gap-2">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => handleViewPlan(plan.id)}
                            title="View plan details"
                          >
                            <Eye className="h-4 w-4 mr-1" />
                            View
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => handleOpenEditDialog(plan.id)}
                            title="Edit seating plan"
                          >
                            <Edit3 className="h-4 w-4 mr-1" />
                            Edit
                          </Button>
                          {plan.status === 'draft' && (
                            <Button
                              size="sm"
                              onClick={() => handlePublishPlan(plan)}
                              disabled={publishingId === plan.id}
                              title="Publish seating plan"
                            >
                              {publishingId === plan.id ? (
                                <Spinner className="h-4 w-4 mr-1 border-white" />
                              ) : (
                                <CheckCircle2 className="h-4 w-4 mr-1" />
                              )}
                              Publish
                            </Button>
                          )}
                          <Button
                            variant="destructive"
                            size="sm"
                            onClick={() => setDeleteTarget(plan)}
                            title="Delete seating plan"
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>

              <Pagination
                currentPage={safeCurrentPage}
                totalPages={totalPages}
                onPageChange={setCurrentPage}
              />
            </>
          )}
        </CardContent>
      </Card>

      {/* View Seating Plan Details Dialog */}
      <Dialog
        open={viewDialogOpen}
        onClose={() => setViewDialogOpen(false)}
        title="Seating Plan Details"
        description={
          selectedPlan
            ? `${selectedPlan.examination_name} · ${selectedPlan.hall_name} (${selectedPlan.hall_code})`
            : 'Viewing seating plan allocations'
        }
        className="max-w-3xl"
      >
        {detailLoading ? (
          <div className="flex flex-col items-center justify-center py-12 gap-3">
            <Spinner className="h-8 w-8" />
            <p className="text-sm text-gray-500">Loading seating allocations...</p>
          </div>
        ) : detailError ? (
          <Alert variant="destructive" className="my-2">
            <div className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{detailError}</span>
            </div>
          </Alert>
        ) : selectedPlan ? (
          <div className="space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-lg bg-gray-50 p-4 border border-gray-200 text-sm">
              <div>
                <span className="text-gray-500">Examination:</span>{' '}
                <span className="font-medium text-gray-900">
                  {selectedPlan.examination_name}
                </span>
              </div>
              <div>
                <span className="text-gray-500">Status:</span>{' '}
                <Badge
                  variant={selectedPlan.status === 'published' ? 'success' : 'warning'}
                  className="capitalize ml-1"
                >
                  {selectedPlan.status}
                </Badge>
              </div>
              <div>
                <span className="text-gray-500">Hall:</span>{' '}
                <span className="font-medium text-gray-900">
                  {selectedPlan.hall_name} ({selectedPlan.hall_code})
                </span>
                {selectedPlan.hall_capacity > 0 && (
                  <span className="text-gray-500 ml-1">
                    · Capacity {selectedPlan.hall_capacity}
                  </span>
                )}
              </div>
              <div>
                <span className="text-gray-500">Exam Date:</span>{' '}
                <span className="font-medium text-gray-900">
                  {formatDate(selectedPlan.exam_date)}
                </span>
              </div>
              {selectedPlan.course_name && (
                <div>
                  <span className="text-gray-500">Course:</span>{' '}
                  <span className="font-medium text-gray-900">
                    {selectedPlan.course_code ? `${selectedPlan.course_code} - ` : ''}
                    {selectedPlan.course_name}
                  </span>
                </div>
              )}
              <div>
                <span className="text-gray-500">Created By:</span>{' '}
                <span className="font-medium text-gray-900">
                  {selectedPlan.created_by_name}
                </span>
              </div>
              {selectedPlan.notes && (
                <div className="sm:col-span-2">
                  <span className="text-gray-500">Notes:</span>{' '}
                  <span className="text-gray-900">{selectedPlan.notes}</span>
                </div>
              )}
            </div>

            <div>
              <h3 className="text-sm font-semibold text-gray-900 mb-2">
                Student Allocations ({selectedPlan.allocations.length})
              </h3>

              {selectedPlan.allocations.length === 0 ? (
                <EmptyState
                  icon={<Users className="h-10 w-10" />}
                  title="No students allocated"
                  description="This seating plan does not have any student seat assignments yet."
                />
              ) : (
                <div className="border border-gray-200 rounded-lg overflow-hidden">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Student</TableHead>
                        <TableHead>Roll / User ID</TableHead>
                        <TableHead>Row</TableHead>
                        <TableHead>Seat</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {selectedPlan.allocations.map((alloc) => (
                        <TableRow key={alloc.id}>
                          <TableCell>
                            <div className="font-medium text-gray-900">
                              {alloc.student_name}
                            </div>
                            <div className="text-xs text-gray-500">{alloc.email}</div>
                          </TableCell>
                          <TableCell className="text-gray-700">
                            {alloc.roll_number || alloc.user_code} (ID: {alloc.student_id})
                          </TableCell>
                          <TableCell className="text-gray-700">
                            {alloc.row_number || '—'}
                          </TableCell>
                          <TableCell>
                            {alloc.seat_number ? (
                              <Badge variant="outline">{alloc.seat_number}</Badge>
                            ) : (
                              <span className="text-gray-400">—</span>
                            )}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-3 pt-2 border-t border-gray-200">
              {selectedPlan.status === 'draft' && (
                <Button
                  onClick={() =>
                    handlePublishPlan({
                      ...selectedPlan,
                      allocation_count: selectedPlan.allocations.length,
                    })
                  }
                  disabled={publishingId === selectedPlan.id}
                >
                  {publishingId === selectedPlan.id ? (
                    <Spinner className="h-4 w-4 mr-2 border-white" />
                  ) : (
                    <CheckCircle2 className="h-4 w-4 mr-2" />
                  )}
                  Publish Plan
                </Button>
              )}
              <Button variant="outline" onClick={() => setViewDialogOpen(false)}>
                Close
              </Button>
            </div>
          </div>
        ) : null}
      </Dialog>

      {/* Create / Edit Seating Plan Dialog */}
      <Dialog
        open={formDialogOpen}
        onClose={handleCloseFormDialog}
        title={editingPlanId !== null ? 'Edit Seating Plan' : 'Create Seating Plan'}
        description="Select an examination, optional course, hall, exam date, and add student seat allocations."
        className="max-w-3xl"
      >
        <form onSubmit={handleSubmitPlan} className="space-y-5">
          {optionsError && (
            <Alert variant="warning">
              <div className="flex items-center justify-between gap-2">
                <span>{optionsError}</span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={fetchReferenceOptions}
                  disabled={optionsLoading}
                >
                  Reload
                </Button>
              </div>
            </Alert>
          )}

          {formError && (
            <Alert variant="destructive">
              <div className="flex items-center gap-2">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{formError}</span>
              </div>
            </Alert>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="faculty-seating-exam">
                Examination <span className="text-red-500">*</span>
              </Label>
              <Select
                id="faculty-seating-exam"
                value={formData.examination_id}
                onChange={(e) => handleExaminationSelect(e.target.value)}
                placeholder="Select examination"
                options={examinations.map((exam) => ({
                  value: String(exam.id),
                  label: exam.name,
                }))}
                disabled={submitting || optionsLoading}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="faculty-seating-course">Course (Optional)</Label>
              <Select
                id="faculty-seating-course"
                value={formData.course_id}
                onChange={(e) => handleCourseSelect(e.target.value)}
                placeholder={
                  coursesLoading
                    ? 'Loading courses...'
                    : formData.examination_id
                    ? 'All / General'
                    : 'Select examination first'
                }
                options={examCourses.map((course) => ({
                  value: String(course.id),
                  label: `${course.code} - ${course.name}`,
                }))}
                disabled={submitting || coursesLoading || !formData.examination_id}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="faculty-seating-hall">
                Hall <span className="text-red-500">*</span>
              </Label>
              {halls.length > 0 ? (
                <Select
                  id="faculty-seating-hall"
                  value={formData.hall_id}
                  onChange={(e) => {
                    setFormData((prev) => ({ ...prev, hall_id: e.target.value }));
                    setFormError(null);
                  }}
                  placeholder="Select hall"
                  options={halls.map((hall) => ({
                    value: String(hall.id),
                    label: `${hall.name}${hall.code ? ` (${hall.code})` : ''}${
                      hall.capacity > 0 ? ` · Cap ${hall.capacity}` : ''
                    }`,
                  }))}
                  disabled={submitting || optionsLoading}
                />
              ) : (
                <div className="space-y-1">
                  <Input
                    id="faculty-seating-hall"
                    type="number"
                    min={1}
                    value={formData.hall_id}
                    onChange={(e) => {
                      setFormData((prev) => ({ ...prev, hall_id: e.target.value }));
                      setFormError(null);
                    }}
                    placeholder="Enter hall ID"
                    disabled={submitting}
                  />
                  {hallsRestricted && (
                    <p className="text-xs text-gray-500">
                      Hall directory is admin-restricted; enter a Hall ID or pick an exam course with an assigned hall.
                    </p>
                  )}
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="faculty-seating-date">
                Exam Date <span className="text-red-500">*</span>
              </Label>
              <Input
                id="faculty-seating-date"
                type="date"
                value={formData.exam_date}
                onChange={(e) => {
                  setFormData((prev) => ({ ...prev, exam_date: e.target.value }));
                  setFormError(null);
                }}
                disabled={submitting}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="faculty-seating-notes">Notes (Optional)</Label>
            <Textarea
              id="faculty-seating-notes"
              value={formData.notes}
              onChange={(e) =>
                setFormData((prev) => ({ ...prev, notes: e.target.value }))
              }
              placeholder="Optional invigilation or seating arrangement notes..."
              rows={2}
              disabled={submitting}
            />
          </div>

          {/* Dynamic Student Allocations Table */}
          <div className="space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <div>
                <Label className="text-sm font-semibold text-gray-900">
                  Student Allocations
                </Label>
                <p className="text-xs text-gray-500 mt-0.5">
                  Add student IDs with their assigned seat and row numbers
                  {selectedHallForForm && selectedHallForForm.capacity > 0
                    ? ` (Hall capacity: ${selectedHallForForm.capacity} seats)`
                    : ''}
                  .
                </p>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleAddAllocationRow}
                disabled={submitting}
              >
                <Plus className="h-4 w-4 mr-1" />
                Add Row
              </Button>
            </div>

            {studentHints.length > 0 && (
              <datalist id="faculty-seating-student-hints">
                {studentHints.map((s) => (
                  <option key={s.id} value={String(s.id)}>
                    {s.name}
                    {s.code ? ` (${s.code})` : ''}
                  </option>
                ))}
              </datalist>
            )}

            {formData.allocations.length === 0 ? (
              <div className="rounded-lg border border-dashed border-gray-300 p-4 text-center text-sm text-gray-500">
                No student allocation rows. Click &ldquo;Add Row&rdquo; to allocate students.
              </div>
            ) : (
              <div className="border border-gray-200 rounded-lg overflow-hidden max-h-64 overflow-y-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-12">#</TableHead>
                      <TableHead>Student ID</TableHead>
                      <TableHead>Seat Number</TableHead>
                      <TableHead>Row Number</TableHead>
                      <TableHead className="w-16 text-right">Action</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {formData.allocations.map((row, idx) => (
                      <TableRow key={row.key}>
                        <TableCell className="text-xs text-gray-500 font-medium">
                          {idx + 1}
                        </TableCell>
                        <TableCell className="py-2">
                          <Input
                            type="number"
                            min={1}
                            list={
                              studentHints.length > 0
                                ? 'faculty-seating-student-hints'
                                : undefined
                            }
                            value={row.student_id}
                            onChange={(e) =>
                              handleAllocationChange(
                                row.key,
                                'student_id',
                                e.target.value
                              )
                            }
                            placeholder="Student ID"
                            disabled={submitting}
                          />
                        </TableCell>
                        <TableCell className="py-2">
                          <Input
                            value={row.seat_number}
                            onChange={(e) =>
                              handleAllocationChange(
                                row.key,
                                'seat_number',
                                e.target.value
                              )
                            }
                            placeholder="e.g. A-01"
                            disabled={submitting}
                          />
                        </TableCell>
                        <TableCell className="py-2">
                          <Input
                            value={row.row_number}
                            onChange={(e) =>
                              handleAllocationChange(
                                row.key,
                                'row_number',
                                e.target.value
                              )
                            }
                            placeholder="e.g. R1"
                            disabled={submitting}
                          />
                        </TableCell>
                        <TableCell className="py-2 text-right">
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            onClick={() => handleRemoveAllocationRow(row.key)}
                            disabled={submitting}
                            title="Remove row"
                            className="text-gray-500 hover:text-red-600"
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </div>

          <div className="flex items-center justify-end gap-3 pt-3 border-t border-gray-200">
            <Button
              type="button"
              variant="outline"
              onClick={handleCloseFormDialog}
              disabled={submitting}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? <Spinner className="h-4 w-4 mr-2 border-white" /> : null}
              {editingPlanId !== null ? 'Save Changes' : 'Create Seating Plan'}
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Delete Confirmation Dialog */}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => {
          if (!deleting) setDeleteTarget(null);
        }}
        onConfirm={handleConfirmDelete}
        title="Delete Seating Plan"
        description={
          deleteTarget
            ? `Are you sure you want to delete the seating plan for "${deleteTarget.examination_name}" in "${deleteTarget.hall_name}" on ${formatDate(
                deleteTarget.exam_date
              )}? All associated student seat allocations will be permanently removed.`
            : ''
        }
        confirmText="Delete"
        variant="destructive"
        loading={deleting}
      />
    </div>
  );
}
