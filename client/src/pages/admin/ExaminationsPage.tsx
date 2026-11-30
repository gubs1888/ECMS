import React, { useState, useEffect, useCallback } from 'react';
import {
  Plus,
  Pencil,
  Trash2,
  BookOpen,
  Calendar,
  Clock,
  Building2,
  ChevronDown,
  AlertCircle,
  CheckCircle2,
  RefreshCw,
  FileSpreadsheet,
  Users,
  X,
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

interface Examination {
  id: number;
  name: string;
  examination_type_id: number | null;
  examination_type_name?: string | null;
  academic_session_id: number;
  academic_session_name?: string | null;
  semester_id: number | null;
  semester_name?: string | null;
  semester_number?: number | null;
  department_id: number | null;
  department_name?: string | null;
  department_code?: string | null;
  start_date: string | null;
  end_date: string | null;
  registration_start_date: string | null;
  registration_end_date: string | null;
  status: ExamStatus;
  course_count?: number;
  is_active: number;
  created_at?: string;
  updated_at?: string;
}

interface ExaminationType {
  id: number;
  name: string;
  description?: string | null;
  is_active: number;
}

interface AcademicSession {
  id: number;
  name: string;
  start_date: string;
  end_date: string;
  is_current: number;
  is_active: number;
}

interface Semester {
  id: number;
  name: string;
  number: number;
  academic_session_id: number;
  academic_session_name?: string;
  is_active: number;
}

interface Department {
  id: number;
  name: string;
  code: string;
  is_active: number;
}

interface Course {
  id: number;
  code: string;
  name: string;
  department_id: number | null;
  department_name?: string | null;
  department_code?: string | null;
  semester_number: number | null;
  credits: number;
  max_marks: number;
  passing_marks: number;
  is_active: number;
}

interface Hall {
  id: number;
  name: string;
  code: string;
  building?: string | null;
  floor?: string | null;
  capacity: number;
  is_active: number;
}

interface ExaminationCourse {
  id: number;
  examination_id: number;
  course_id: number;
  exam_date: string | null;
  exam_time: string | null;
  duration_minutes: number | null;
  hall_id: number | null;
  max_marks: number | null;
  passing_marks: number | null;
  course_code: string;
  course_name: string;
  credits?: number;
  semester_number?: number | null;
  course_department_name?: string | null;
  course_department_code?: string | null;
  hall_name?: string | null;
  hall_code?: string | null;
  hall_building?: string | null;
  hall_capacity?: number | null;
}

interface ExamFormState {
  name: string;
  examination_type_id: string;
  academic_session_id: string;
  semester_id: string;
  department_id: string;
  start_date: string;
  end_date: string;
  registration_start_date: string;
  registration_end_date: string;
}

interface CourseFormState {
  course_id: string;
  exam_date: string;
  exam_time: string;
  duration_minutes: string;
  hall_id: string;
  max_marks: string;
  passing_marks: string;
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

interface StatusMenuState {
  examId: number;
  top: number;
  left: number;
}

const EXAM_STATUS_META: Record<
  ExamStatus,
  { label: string; badgeClass: string; dotClass: string }
> = {
  draft: {
    label: 'Draft',
    badgeClass: 'bg-gray-100 text-gray-800 border border-gray-200',
    dotClass: 'bg-gray-500',
  },
  registration_open: {
    label: 'Registration Open',
    badgeClass: 'bg-green-100 text-green-800 border border-green-200',
    dotClass: 'bg-green-600',
  },
  registration_closed: {
    label: 'Registration Closed',
    badgeClass: 'bg-yellow-100 text-yellow-800 border border-yellow-200',
    dotClass: 'bg-yellow-600',
  },
  ongoing: {
    label: 'Ongoing',
    badgeClass: 'bg-blue-100 text-blue-800 border border-blue-200',
    dotClass: 'bg-blue-600',
  },
  completed: {
    label: 'Completed',
    badgeClass: 'bg-orange-100 text-orange-800 border border-orange-200',
    dotClass: 'bg-orange-600',
  },
  results_published: {
    label: 'Results Published',
    badgeClass: 'bg-purple-100 text-purple-800 border border-purple-200',
    dotClass: 'bg-purple-600',
  },
};

const ALL_STATUSES: ExamStatus[] = [
  'draft',
  'registration_open',
  'registration_closed',
  'ongoing',
  'completed',
  'results_published',
];

const INITIAL_EXAM_FORM: ExamFormState = {
  name: '',
  examination_type_id: '',
  academic_session_id: '',
  semester_id: '',
  department_id: '',
  start_date: '',
  end_date: '',
  registration_start_date: '',
  registration_end_date: '',
};

const INITIAL_COURSE_FORM: CourseFormState = {
  course_id: '',
  exam_date: '',
  exam_time: '',
  duration_minutes: '180',
  hall_id: '',
  max_marks: '',
  passing_marks: '',
};

const ITEMS_PER_PAGE = 10;

function extractApiError(err: unknown, fallback: string): string {
  const axiosErr = err as { response?: { data?: ApiErrorPayload }; message?: string };
  const data = axiosErr?.response?.data;
  if (data?.errors && Array.isArray(data.errors) && data.errors.length > 0) {
    return data.errors.map((e) => e.message).join(', ');
  }
  return data?.error || data?.message || axiosErr?.message || fallback;
}

function formatDate(dateStr: string | null | undefined): string {
  if (!dateStr) return '—';
  const parsed = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return dateStr;
  return parsed.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function formatTime(timeStr: string | null | undefined): string {
  if (!timeStr) return '—';
  const parts = timeStr.split(':');
  if (parts.length < 2) return timeStr;
  const hours = Number(parts[0]);
  const minutes = parts[1];
  if (Number.isNaN(hours)) return timeStr;
  const period = hours >= 12 ? 'PM' : 'AM';
  const displayHour = hours % 12 === 0 ? 12 : hours % 12;
  return `${displayHour}:${minutes} ${period}`;
}

export default function ExaminationsPage() {
  const { user } = useAuth();
  const { toast } = useToast();

  // Primary data state
  const [examinations, setExaminations] = useState<Examination[]>([]);
  const [examTypes, setExamTypes] = useState<ExaminationType[]>([]);
  const [sessions, setSessions] = useState<AcademicSession[]>([]);
  const [semesters, setSemesters] = useState<Semester[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [pageError, setPageError] = useState<string | null>(null);

  // Search, filter & pagination
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('');
  const [currentPage, setCurrentPage] = useState(1);

  // Create / Edit Examination Dialog
  const [examDialogOpen, setExamDialogOpen] = useState(false);
  const [editingExam, setEditingExam] = useState<Examination | null>(null);
  const [examForm, setExamForm] = useState<ExamFormState>(INITIAL_EXAM_FORM);
  const [examFormError, setExamFormError] = useState<string | null>(null);
  const [examFieldErrors, setExamFieldErrors] = useState<Partial<Record<keyof ExamFormState, string>>>({});
  const [savingExam, setSavingExam] = useState(false);

  // Status dropdown menu
  const [statusMenu, setStatusMenu] = useState<StatusMenuState | null>(null);
  const [updatingStatusId, setUpdatingStatusId] = useState<number | null>(null);

  // Delete confirmation
  const [deleteTarget, setDeleteTarget] = useState<Examination | null>(null);
  const [deletingExam, setDeletingExam] = useState(false);

  // Manage Courses Dialog
  const [coursesDialogExam, setCoursesDialogExam] = useState<Examination | null>(null);
  const [examCourses, setExamCourses] = useState<ExaminationCourse[]>([]);
  const [availableCourses, setAvailableCourses] = useState<Course[]>([]);
  const [halls, setHalls] = useState<Hall[]>([]);
  const [loadingCoursesDialog, setLoadingCoursesDialog] = useState(false);
  const [coursesDialogError, setCoursesDialogError] = useState<string | null>(null);
  const [courseForm, setCourseForm] = useState<CourseFormState>(INITIAL_COURSE_FORM);
  const [courseFormError, setCourseFormError] = useState<string | null>(null);
  const [addingCourse, setAddingCourse] = useState(false);
  const [removingCourseId, setRemovingCourseId] = useState<number | null>(null);

  const fetchExaminations = useCallback(async (showSpinner = false) => {
    if (showSpinner) setRefreshing(true);
    setPageError(null);
    try {
      const res = await api.get<{ examinations: Examination[] }>('/examinations');
      setExaminations(res.data.examinations || []);
    } catch (err) {
      const msg = extractApiError(err, 'Failed to load examinations.');
      setPageError(msg);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  const fetchReferenceData = useCallback(async () => {
    try {
      const [typesRes, sessionsRes, semestersRes, deptsRes] = await Promise.all([
        api.get<{ examination_types: ExaminationType[] }>('/admin/examination-types'),
        api.get<{ academic_sessions: AcademicSession[] }>('/admin/academic-sessions'),
        api.get<{ semesters: Semester[] }>('/admin/semesters'),
        api.get<{ departments: Department[] }>('/admin/departments'),
      ]);

      setExamTypes((typesRes.data.examination_types || []).filter((t) => t.is_active !== 0));
      setSessions((sessionsRes.data.academic_sessions || []).filter((s) => s.is_active !== 0));
      setSemesters((semestersRes.data.semesters || []).filter((sem) => sem.is_active !== 0));
      setDepartments((deptsRes.data.departments || []).filter((d) => d.is_active !== 0));
    } catch (err) {
      toast({
        title: 'Warning',
        description: extractApiError(err, 'Some reference lists could not be loaded.'),
        variant: 'destructive',
      });
    }
  }, [toast]);

  useEffect(() => {
    fetchExaminations();
    fetchReferenceData();
  }, [fetchExaminations, fetchReferenceData]);

  // Close status dropdown on scroll or resize
  useEffect(() => {
    if (!statusMenu) return;
    const closeMenu = () => setStatusMenu(null);
    window.addEventListener('scroll', closeMenu, true);
    window.addEventListener('resize', closeMenu);
    return () => {
      window.removeEventListener('scroll', closeMenu, true);
      window.removeEventListener('resize', closeMenu);
    };
  }, [statusMenu]);

  // Reset pagination when filters change
  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, statusFilter]);

  // Filtered exams
  const filteredExaminations = examinations.filter((exam) => {
    const matchesStatus = !statusFilter || exam.status === statusFilter;
    if (!matchesStatus) return false;

    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;

    return (
      exam.name.toLowerCase().includes(q) ||
      (exam.examination_type_name || '').toLowerCase().includes(q) ||
      (exam.academic_session_name || '').toLowerCase().includes(q) ||
      (exam.department_name || '').toLowerCase().includes(q) ||
      (exam.department_code || '').toLowerCase().includes(q) ||
      (exam.semester_name || '').toLowerCase().includes(q)
    );
  });

  const totalPages = Math.max(1, Math.ceil(filteredExaminations.length / ITEMS_PER_PAGE));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedExaminations = filteredExaminations.slice(
    (safePage - 1) * ITEMS_PER_PAGE,
    safePage * ITEMS_PER_PAGE
  );

  // Summary counts
  const totalCount = examinations.length;
  const openRegistrationCount = examinations.filter((e) => e.status === 'registration_open').length;
  const ongoingCount = examinations.filter((e) => e.status === 'ongoing').length;
  const publishedCount = examinations.filter((e) => e.status === 'results_published').length;

  // Semesters filtered by selected academic session in the form
  const filteredSemesters = examForm.academic_session_id
    ? semesters.filter((s) => String(s.academic_session_id) === examForm.academic_session_id)
    : [];

  // Open Create Dialog
  const handleOpenCreate = () => {
    setEditingExam(null);
    const currentSession = sessions.find((s) => s.is_current === 1);
    setExamForm({
      ...INITIAL_EXAM_FORM,
      academic_session_id: currentSession ? String(currentSession.id) : '',
    });
    setExamFormError(null);
    setExamFieldErrors({});
    setExamDialogOpen(true);
  };

  // Open Edit Dialog
  const handleOpenEdit = (exam: Examination) => {
    setEditingExam(exam);
    setExamForm({
      name: exam.name || '',
      examination_type_id: exam.examination_type_id ? String(exam.examination_type_id) : '',
      academic_session_id: exam.academic_session_id ? String(exam.academic_session_id) : '',
      semester_id: exam.semester_id ? String(exam.semester_id) : '',
      department_id: exam.department_id ? String(exam.department_id) : '',
      start_date: exam.start_date || '',
      end_date: exam.end_date || '',
      registration_start_date: exam.registration_start_date || '',
      registration_end_date: exam.registration_end_date || '',
    });
    setExamFormError(null);
    setExamFieldErrors({});
    setExamDialogOpen(true);
  };

  const handleExamFormChange = (field: keyof ExamFormState, value: string) => {
    setExamForm((prev) => {
      const next = { ...prev, [field]: value };
      if (field === 'academic_session_id') {
        const validSem = semesters.find(
          (s) => String(s.id) === prev.semester_id && String(s.academic_session_id) === value
        );
        if (!validSem) {
          next.semester_id = '';
        }
      }
      return next;
    });
    setExamFieldErrors((prev) => {
      if (!prev[field]) return prev;
      const copy = { ...prev };
      delete copy[field];
      return copy;
    });
    if (examFormError) setExamFormError(null);
  };

  const validateExamForm = (): boolean => {
    const errors: Partial<Record<keyof ExamFormState, string>> = {};
    if (!examForm.name.trim()) {
      errors.name = 'Examination name is required.';
    }
    if (!examForm.academic_session_id) {
      errors.academic_session_id = 'Academic session is required.';
    }
    if (examForm.start_date && examForm.end_date && examForm.start_date > examForm.end_date) {
      errors.end_date = 'End date cannot be earlier than start date.';
    }
    if (
      examForm.registration_start_date &&
      examForm.registration_end_date &&
      examForm.registration_start_date > examForm.registration_end_date
    ) {
      errors.registration_end_date = 'Registration end date cannot be earlier than start date.';
    }

    setExamFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleSaveExam = async (e: React.FormEvent) => {
    e.preventDefault();
    setExamFormError(null);
    if (!validateExamForm()) return;

    const payload = {
      name: examForm.name.trim(),
      examination_type_id: examForm.examination_type_id ? Number(examForm.examination_type_id) : null,
      academic_session_id: Number(examForm.academic_session_id),
      semester_id: examForm.semester_id ? Number(examForm.semester_id) : null,
      department_id: examForm.department_id ? Number(examForm.department_id) : null,
      start_date: examForm.start_date || null,
      end_date: examForm.end_date || null,
      registration_start_date: examForm.registration_start_date || null,
      registration_end_date: examForm.registration_end_date || null,
    };

    setSavingExam(true);
    try {
      if (editingExam) {
        await api.put(`/examinations/${editingExam.id}`, payload);
        toast({
          title: 'Examination updated',
          description: `"${payload.name}" has been updated successfully.`,
          variant: 'success',
        });
      } else {
        await api.post('/examinations', payload);
        toast({
          title: 'Examination created',
          description: `"${payload.name}" has been created successfully.`,
          variant: 'success',
        });
      }
      setExamDialogOpen(false);
      await fetchExaminations(true);
    } catch (err) {
      const msg = extractApiError(
        err,
        editingExam ? 'Failed to update examination.' : 'Failed to create examination.'
      );
      setExamFormError(msg);
      toast({
        title: editingExam ? 'Update failed' : 'Creation failed',
        description: msg,
        variant: 'destructive',
      });
    } finally {
      setSavingExam(false);
    }
  };

  // Status Dropdown Handlers
  const handleToggleStatusMenu = (examId: number, e: React.MouseEvent<HTMLButtonElement>) => {
    if (statusMenu?.examId === examId) {
      setStatusMenu(null);
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const menuWidth = 200;
    const left = Math.min(window.innerWidth - menuWidth - 16, Math.max(16, rect.right - menuWidth));
    const spaceBelow = window.innerHeight - rect.bottom;
    const estimatedHeight = 250;
    const top = spaceBelow < estimatedHeight ? Math.max(16, rect.top - estimatedHeight - 4) : rect.bottom + 4;
    setStatusMenu({ examId, top, left });
  };

  const handleChangeStatus = async (exam: Examination, nextStatus: ExamStatus) => {
    setStatusMenu(null);
    if (exam.status === nextStatus) return;

    setUpdatingStatusId(exam.id);
    try {
      const res = await api.put<{ examination: Examination }>(`/examinations/${exam.id}/status`, {
        status: nextStatus,
      });
      const updatedExam = res.data.examination;
      setExaminations((prev) =>
        prev.map((item) => (item.id === exam.id ? { ...item, ...updatedExam } : item))
      );
      toast({
        title: 'Status updated',
        description: `"${exam.name}" is now ${EXAM_STATUS_META[nextStatus].label}.`,
        variant: 'success',
      });
    } catch (err) {
      toast({
        title: 'Status update failed',
        description: extractApiError(err, 'Could not update examination status.'),
        variant: 'destructive',
      });
    } finally {
      setUpdatingStatusId(null);
    }
  };

  // Delete Examination
  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeletingExam(true);
    try {
      await api.delete(`/examinations/${deleteTarget.id}`);
      toast({
        title: 'Examination deleted',
        description: `"${deleteTarget.name}" has been deleted.`,
        variant: 'success',
      });
      setDeleteTarget(null);
      await fetchExaminations(true);
    } catch (err) {
      toast({
        title: 'Delete failed',
        description: extractApiError(err, 'Could not delete examination.'),
        variant: 'destructive',
      });
    } finally {
      setDeletingExam(false);
    }
  };

  // Manage Courses Dialog
  const loadCoursesDialogData = useCallback(async (examId: number) => {
    setLoadingCoursesDialog(true);
    setCoursesDialogError(null);
    try {
      const [examCoursesRes, allCoursesRes, hallsRes] = await Promise.all([
        api.get<{ courses: ExaminationCourse[] }>(`/examinations/${examId}/courses`),
        api.get<{ courses: Course[] }>('/admin/courses', { params: { is_active: 1 } }),
        api.get<{ halls: Hall[] }>('/admin/halls', { params: { is_active: 1 } }),
      ]);
      setExamCourses(examCoursesRes.data.courses || []);
      setAvailableCourses((allCoursesRes.data.courses || []).filter((c) => c.is_active !== 0));
      setHalls((hallsRes.data.halls || []).filter((h) => h.is_active !== 0));
    } catch (err) {
      const msg = extractApiError(err, 'Failed to load examination courses.');
      setCoursesDialogError(msg);
      toast({
        title: 'Error loading courses',
        description: msg,
        variant: 'destructive',
      });
    } finally {
      setLoadingCoursesDialog(false);
    }
  }, [toast]);

  const handleOpenManageCourses = (exam: Examination) => {
    setCoursesDialogExam(exam);
    setCourseForm(INITIAL_COURSE_FORM);
    setCourseFormError(null);
    setCoursesDialogError(null);
    loadCoursesDialogData(exam.id);
  };

  const handleCloseManageCourses = () => {
    setCoursesDialogExam(null);
    setExamCourses([]);
    setCourseForm(INITIAL_COURSE_FORM);
    setCourseFormError(null);
    setCoursesDialogError(null);
  };

  const handleCourseSelectChange = (courseId: string) => {
    const selected = availableCourses.find((c) => String(c.id) === courseId);
    setCourseForm((prev) => ({
      ...prev,
      course_id: courseId,
      max_marks: selected && selected.max_marks != null ? String(selected.max_marks) : prev.max_marks,
      passing_marks:
        selected && selected.passing_marks != null ? String(selected.passing_marks) : prev.passing_marks,
    }));
    if (courseFormError) setCourseFormError(null);
  };

  const handleAddCourseToExam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!coursesDialogExam) return;
    setCourseFormError(null);

    if (!courseForm.course_id) {
      setCourseFormError('Please select a course to add.');
      return;
    }

    const durationVal = courseForm.duration_minutes ? Number(courseForm.duration_minutes) : 180;
    if (!Number.isInteger(durationVal) || durationVal < 1 || durationVal > 1440) {
      setCourseFormError('Duration must be between 1 and 1440 minutes.');
      return;
    }

    const maxMarksVal = courseForm.max_marks !== '' ? Number(courseForm.max_marks) : undefined;
    const passingMarksVal =
      courseForm.passing_marks !== '' ? Number(courseForm.passing_marks) : undefined;

    if (maxMarksVal !== undefined && (Number.isNaN(maxMarksVal) || maxMarksVal <= 0)) {
      setCourseFormError('Max marks must be a positive number.');
      return;
    }
    if (passingMarksVal !== undefined && (Number.isNaN(passingMarksVal) || passingMarksVal < 0)) {
      setCourseFormError('Passing marks must be a non-negative number.');
      return;
    }
    if (maxMarksVal !== undefined && passingMarksVal !== undefined && passingMarksVal > maxMarksVal) {
      setCourseFormError('Passing marks cannot exceed max marks.');
      return;
    }

    setAddingCourse(true);
    try {
      const payload = {
        course_id: Number(courseForm.course_id),
        exam_date: courseForm.exam_date || null,
        exam_time: courseForm.exam_time || null,
        duration_minutes: durationVal,
        hall_id: courseForm.hall_id ? Number(courseForm.hall_id) : null,
        max_marks: maxMarksVal ?? null,
        passing_marks: passingMarksVal ?? null,
      };

      const res = await api.post<{ course: ExaminationCourse }>(
        `/examinations/${coursesDialogExam.id}/courses`,
        payload
      );

      const added = res.data.course;
      setExamCourses((prev) => [...prev, added]);
      setExaminations((prev) =>
        prev.map((item) =>
          item.id === coursesDialogExam.id
            ? { ...item, course_count: (item.course_count || 0) + 1 }
            : item
        )
      );
      setCourseForm(INITIAL_COURSE_FORM);
      toast({
        title: 'Course added',
        description: `${added.course_code} - ${added.course_name} added to examination.`,
        variant: 'success',
      });
    } catch (err) {
      const msg = extractApiError(err, 'Failed to add course to examination.');
      setCourseFormError(msg);
      toast({
        title: 'Could not add course',
        description: msg,
        variant: 'destructive',
      });
    } finally {
      setAddingCourse(false);
    }
  };

  const handleRemoveCourseFromExam = async (course: ExaminationCourse) => {
    if (!coursesDialogExam) return;
    setRemovingCourseId(course.course_id);
    try {
      await api.delete(`/examinations/${coursesDialogExam.id}/courses/${course.course_id}`);
      setExamCourses((prev) => prev.filter((c) => c.course_id !== course.course_id));
      setExaminations((prev) =>
        prev.map((item) =>
          item.id === coursesDialogExam.id
            ? { ...item, course_count: Math.max(0, (item.course_count || 1) - 1) }
            : item
        )
      );
      toast({
        title: 'Course removed',
        description: `${course.course_code} - ${course.course_name} removed from examination.`,
        variant: 'success',
      });
    } catch (err) {
      toast({
        title: 'Removal failed',
        description: extractApiError(err, 'Could not remove course from examination.'),
        variant: 'destructive',
      });
    } finally {
      setRemovingCourseId(null);
    }
  };

  const scheduledCourseIds = new Set(examCourses.map((ec) => ec.course_id));
  const unscheduledCourses = availableCourses.filter((c) => !scheduledCourseIds.has(c.id));

  if (loading) {
    return <LoadingPage />;
  }

  const activeMenuExam = statusMenu
    ? examinations.find((e) => e.id === statusMenu.examId) || null
    : null;

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Manage Examinations</h1>
          <p className="text-sm text-gray-500 mt-1">
            Create, schedule, and control examination cycles and their assigned courses
            {user ? ` · Signed in as ${user.firstName} ${user.lastName}` : ''}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            onClick={() => fetchExaminations(true)}
            disabled={refreshing}
          >
            <RefreshCw className={`h-4 w-4 mr-2 ${refreshing ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
          <Button onClick={handleOpenCreate}>
            <Plus className="h-4 w-4 mr-2" />
            Create Examination
          </Button>
        </div>
      </div>

      {/* Summary Stats */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          title="Total Examinations"
          value={totalCount}
          icon={<FileSpreadsheet className="h-6 w-6 text-blue-600" />}
        />
        <StatCard
          title="Registration Open"
          value={openRegistrationCount}
          icon={<Users className="h-6 w-6 text-green-600" />}
        />
        <StatCard
          title="Ongoing Exams"
          value={ongoingCount}
          icon={<Clock className="h-6 w-6 text-blue-500" />}
        />
        <StatCard
          title="Results Published"
          value={publishedCount}
          icon={<CheckCircle2 className="h-6 w-6 text-purple-600" />}
        />
      </div>

      {/* Page-level Error */}
      {pageError && (
        <Alert variant="destructive" className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{pageError}</span>
          </div>
          <Button variant="outline" size="sm" onClick={() => fetchExaminations(true)}>
            Retry
          </Button>
        </Alert>
      )}

      {/* Main Card */}
      <Card>
        <CardHeader className="pb-4">
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
            <div>
              <CardTitle className="text-lg">Examinations Directory</CardTitle>
              <CardDescription>
                {filteredExaminations.length} of {examinations.length} examinations shown
              </CardDescription>
            </div>
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
              <div className="w-full sm:w-64">
                <SearchInput
                  value={searchQuery}
                  onChange={setSearchQuery}
                  placeholder="Search exams, types, sessions..."
                />
              </div>
              <div className="w-full sm:w-48">
                <Select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  options={[
                    { value: '', label: 'All Statuses' },
                    ...ALL_STATUSES.map((s) => ({
                      value: s,
                      label: EXAM_STATUS_META[s].label,
                    })),
                  ]}
                  aria-label="Filter by status"
                />
              </div>
            </div>
          </div>
        </CardHeader>

        <CardContent>
          {examinations.length === 0 && !pageError ? (
            <EmptyState
              icon={<BookOpen className="h-12 w-12" />}
              title="No examinations created yet"
              description="Get started by creating your first examination cycle and assigning courses to it."
              action={
                <Button onClick={handleOpenCreate}>
                  <Plus className="h-4 w-4 mr-2" />
                  Create Examination
                </Button>
              }
            />
          ) : filteredExaminations.length === 0 ? (
            <EmptyState
              icon={<BookOpen className="h-12 w-12" />}
              title="No matching examinations"
              description="Try adjusting your search query or clearing the status filter."
              action={
                <Button
                  variant="outline"
                  onClick={() => {
                    setSearchQuery('');
                    setStatusFilter('');
                  }}
                >
                  Clear Filters
                </Button>
              }
            />
          ) : (
            <>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Name</TableHead>
                    <TableHead>Type</TableHead>
                    <TableHead>Session</TableHead>
                    <TableHead>Department</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Dates</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {paginatedExaminations.map((exam) => {
                    const statusMeta = EXAM_STATUS_META[exam.status] || EXAM_STATUS_META.draft;
                    return (
                      <TableRow key={exam.id}>
                        <TableCell>
                          <div className="font-medium text-gray-900">{exam.name}</div>
                          <div className="text-xs text-gray-500 mt-0.5 flex items-center gap-2">
                            {exam.semester_name && <span>{exam.semester_name}</span>}
                            {exam.semester_name && <span>·</span>}
                            <span>{exam.course_count ?? 0} courses</span>
                          </div>
                        </TableCell>
                        <TableCell className="text-gray-700">
                          {exam.examination_type_name || '—'}
                        </TableCell>
                        <TableCell className="text-gray-700">
                          {exam.academic_session_name || '—'}
                        </TableCell>
                        <TableCell className="text-gray-700">
                          {exam.department_name ? (
                            <span>
                              {exam.department_name}
                              {exam.department_code ? ` (${exam.department_code})` : ''}
                            </span>
                          ) : (
                            <span className="text-gray-400">All Departments</span>
                          )}
                        </TableCell>
                        <TableCell>
                          <Badge className={statusMeta.badgeClass}>{statusMeta.label}</Badge>
                        </TableCell>
                        <TableCell>
                          <div className="text-xs space-y-1 text-gray-600">
                            <div className="flex items-center gap-1.5">
                              <Calendar className="h-3.5 w-3.5 text-gray-400 shrink-0" />
                              <span>
                                {exam.start_date || exam.end_date
                                  ? `${formatDate(exam.start_date)} – ${formatDate(exam.end_date)}`
                                  : 'Dates not set'}
                              </span>
                            </div>
                            {(exam.registration_start_date || exam.registration_end_date) && (
                              <div className="text-[11px] text-gray-400">
                                Reg: {formatDate(exam.registration_start_date)} –{' '}
                                {formatDate(exam.registration_end_date)}
                              </div>
                            )}
                          </div>
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center justify-end gap-1.5 flex-wrap">
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => handleOpenManageCourses(exam)}
                              title="Manage Courses"
                            >
                              <BookOpen className="h-3.5 w-3.5 mr-1" />
                              Courses
                            </Button>

                            <Button
                              variant="outline"
                              size="sm"
                              onClick={(e) => handleToggleStatusMenu(exam.id, e)}
                              disabled={updatingStatusId === exam.id}
                              title="Change Status"
                            >
                              {updatingStatusId === exam.id ? (
                                <Spinner className="h-3.5 w-3.5 mr-1" />
                              ) : null}
                              Status
                              <ChevronDown className="h-3.5 w-3.5 ml-1" />
                            </Button>

                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => handleOpenEdit(exam)}
                              title="Edit Examination"
                              aria-label={`Edit ${exam.name}`}
                            >
                              <Pencil className="h-4 w-4 text-gray-600" />
                            </Button>

                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => setDeleteTarget(exam)}
                              title="Delete Examination"
                              aria-label={`Delete ${exam.name}`}
                            >
                              <Trash2 className="h-4 w-4 text-red-600" />
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>

              <Pagination
                currentPage={safePage}
                totalPages={totalPages}
                onPageChange={setCurrentPage}
              />
            </>
          )}
        </CardContent>
      </Card>

      {/* Fixed-position Status Change Dropdown */}
      {statusMenu && activeMenuExam && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setStatusMenu(null)} />
          <div
            className="fixed z-50 w-52 rounded-lg border border-gray-200 bg-white py-1 shadow-lg"
            style={{ top: statusMenu.top, left: statusMenu.left }}
          >
            <div className="px-3 py-1.5 text-xs font-semibold text-gray-500 border-b border-gray-100">
              Change Status
            </div>
            {ALL_STATUSES.map((statusOption) => {
              const meta = EXAM_STATUS_META[statusOption];
              const isCurrent = activeMenuExam.status === statusOption;
              return (
                <button
                  key={statusOption}
                  type="button"
                  onClick={() => handleChangeStatus(activeMenuExam, statusOption)}
                  className={`flex w-full items-center justify-between px-3 py-2 text-sm text-left transition-colors ${
                    isCurrent
                      ? 'bg-blue-50 text-blue-700 font-medium'
                      : 'text-gray-700 hover:bg-gray-50'
                  }`}
                >
                  <span className="flex items-center gap-2">
                    <span className={`h-2 w-2 rounded-full ${meta.dotClass}`} />
                    {meta.label}
                  </span>
                  {isCurrent && <CheckCircle2 className="h-3.5 w-3.5 text-blue-600" />}
                </button>
              );
            })}
          </div>
        </>
      )}

      {/* Create / Edit Examination Dialog */}
      <Dialog
        open={examDialogOpen}
        onClose={() => !savingExam && setExamDialogOpen(false)}
        title={editingExam ? 'Edit Examination' : 'Create Examination'}
        description={
          editingExam
            ? 'Update the examination schedule, session, or registration window.'
            : 'Configure a new examination cycle. You can assign courses after creation.'
        }
        className="max-w-2xl"
      >
        <form onSubmit={handleSaveExam} className="space-y-4">
          {examFormError && (
            <Alert variant="destructive" className="flex items-start gap-2">
              <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
              <span>{examFormError}</span>
            </Alert>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="exam-name">
              Examination Name <span className="text-red-500">*</span>
            </Label>
            <Input
              id="exam-name"
              placeholder="e.g., End Semester Examination May 2026"
              value={examForm.name}
              onChange={(e) => handleExamFormChange('name', e.target.value)}
              disabled={savingExam}
              className={examFieldErrors.name ? 'border-red-500' : ''}
            />
            {examFieldErrors.name && (
              <p className="text-xs text-red-600">{examFieldErrors.name}</p>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="exam-type">Examination Type</Label>
              <Select
                id="exam-type"
                value={examForm.examination_type_id}
                onChange={(e) => handleExamFormChange('examination_type_id', e.target.value)}
                disabled={savingExam}
                placeholder="Select examination type"
                options={examTypes.map((t) => ({
                  value: String(t.id),
                  label: t.name,
                }))}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="exam-session">
                Academic Session <span className="text-red-500">*</span>
              </Label>
              <Select
                id="exam-session"
                value={examForm.academic_session_id}
                onChange={(e) => handleExamFormChange('academic_session_id', e.target.value)}
                disabled={savingExam}
                placeholder="Select academic session"
                options={sessions.map((s) => ({
                  value: String(s.id),
                  label: s.is_current ? `${s.name} (Current)` : s.name,
                }))}
                className={examFieldErrors.academic_session_id ? 'border-red-500' : ''}
              />
              {examFieldErrors.academic_session_id && (
                <p className="text-xs text-red-600">{examFieldErrors.academic_session_id}</p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="exam-semester">Semester</Label>
              <Select
                id="exam-semester"
                value={examForm.semester_id}
                onChange={(e) => handleExamFormChange('semester_id', e.target.value)}
                disabled={savingExam || !examForm.academic_session_id}
                placeholder={
                  examForm.academic_session_id
                    ? 'Select semester (optional)'
                    : 'Select academic session first'
                }
                options={filteredSemesters.map((sem) => ({
                  value: String(sem.id),
                  label: sem.name,
                }))}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="exam-department">Department</Label>
              <Select
                id="exam-department"
                value={examForm.department_id}
                onChange={(e) => handleExamFormChange('department_id', e.target.value)}
                disabled={savingExam}
                placeholder="All Departments (optional)"
                options={departments.map((d) => ({
                  value: String(d.id),
                  label: `${d.name} (${d.code})`,
                }))}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
            <div className="space-y-1.5">
              <Label htmlFor="exam-start-date">Exam Start Date</Label>
              <Input
                id="exam-start-date"
                type="date"
                value={examForm.start_date}
                onChange={(e) => handleExamFormChange('start_date', e.target.value)}
                disabled={savingExam}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="exam-end-date">Exam End Date</Label>
              <Input
                id="exam-end-date"
                type="date"
                value={examForm.end_date}
                onChange={(e) => handleExamFormChange('end_date', e.target.value)}
                disabled={savingExam}
                className={examFieldErrors.end_date ? 'border-red-500' : ''}
              />
              {examFieldErrors.end_date && (
                <p className="text-xs text-red-600">{examFieldErrors.end_date}</p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="reg-start-date">Registration Start Date</Label>
              <Input
                id="reg-start-date"
                type="date"
                value={examForm.registration_start_date}
                onChange={(e) => handleExamFormChange('registration_start_date', e.target.value)}
                disabled={savingExam}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="reg-end-date">Registration End Date</Label>
              <Input
                id="reg-end-date"
                type="date"
                value={examForm.registration_end_date}
                onChange={(e) => handleExamFormChange('registration_end_date', e.target.value)}
                disabled={savingExam}
                className={examFieldErrors.registration_end_date ? 'border-red-500' : ''}
              />
              {examFieldErrors.registration_end_date && (
                <p className="text-xs text-red-600">{examFieldErrors.registration_end_date}</p>
              )}
            </div>
          </div>

          <div className="flex justify-end gap-3 pt-4 border-t border-gray-100">
            <Button
              type="button"
              variant="outline"
              onClick={() => setExamDialogOpen(false)}
              disabled={savingExam}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={savingExam}>
              {savingExam && <Spinner className="h-4 w-4 mr-2 border-white" />}
              {editingExam ? 'Save Changes' : 'Create Examination'}
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Delete Confirmation Dialog */}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => !deletingExam && setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
        title="Delete Examination"
        description={
          deleteTarget
            ? `Are you sure you want to delete "${deleteTarget.name}"? This examination will be deactivated and removed from active listings.`
            : ''
        }
        confirmText="Delete"
        variant="destructive"
        loading={deletingExam}
      />

      {/* Manage Courses Dialog */}
      <Dialog
        open={Boolean(coursesDialogExam)}
        onClose={handleCloseManageCourses}
        className="max-w-4xl"
      >
        {coursesDialogExam && (
          <div className="space-y-6">
            <div className="flex items-start justify-between gap-4 border-b border-gray-200 pb-4">
              <div>
                <h2 className="text-lg font-semibold text-gray-900">
                  Manage Courses · {coursesDialogExam.name}
                </h2>
                <p className="text-sm text-gray-500 mt-0.5">
                  Schedule courses, assign examination halls, and configure marks for this exam.
                </p>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={handleCloseManageCourses}
                aria-label="Close dialog"
              >
                <X className="h-4 w-4" />
              </Button>
            </div>

            {coursesDialogError && (
              <Alert variant="destructive" className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>{coursesDialogError}</span>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => loadCoursesDialogData(coursesDialogExam.id)}
                >
                  Retry
                </Button>
              </Alert>
            )}

            {/* Add Course Form */}
            <form
              onSubmit={handleAddCourseToExam}
              className="rounded-lg border border-gray-200 bg-gray-50/70 p-4 space-y-4"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-gray-900">Add Course to Examination</h3>
                <span className="text-xs text-gray-500">
                  {unscheduledCourses.length} available
                </span>
              </div>

              {courseFormError && (
                <Alert variant="destructive" className="flex items-start gap-2 py-2.5">
                  <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
                  <span>{courseFormError}</span>
                </Alert>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                <div className="space-y-1 sm:col-span-2 lg:col-span-2">
                  <Label htmlFor="add-course-select">
                    Course <span className="text-red-500">*</span>
                  </Label>
                  <Select
                    id="add-course-select"
                    value={courseForm.course_id}
                    onChange={(e) => handleCourseSelectChange(e.target.value)}
                    disabled={addingCourse || loadingCoursesDialog}
                    placeholder={
                      unscheduledCourses.length === 0
                        ? 'All active courses already added'
                        : 'Select a course'
                    }
                    options={unscheduledCourses.map((c) => ({
                      value: String(c.id),
                      label: `${c.code} — ${c.name}${
                        c.department_code ? ` (${c.department_code})` : ''
                      }`,
                    }))}
                  />
                </div>

                <div className="space-y-1">
                  <Label htmlFor="add-course-hall">Hall</Label>
                  <Select
                    id="add-course-hall"
                    value={courseForm.hall_id}
                    onChange={(e) =>
                      setCourseForm((prev) => ({ ...prev, hall_id: e.target.value }))
                    }
                    disabled={addingCourse || loadingCoursesDialog}
                    placeholder="Select hall (optional)"
                    options={halls.map((h) => ({
                      value: String(h.id),
                      label: `${h.code} — ${h.name} (Cap: ${h.capacity})`,
                    }))}
                  />
                </div>

                <div className="space-y-1">
                  <Label htmlFor="add-course-date">Exam Date</Label>
                  <Input
                    id="add-course-date"
                    type="date"
                    value={courseForm.exam_date}
                    onChange={(e) =>
                      setCourseForm((prev) => ({ ...prev, exam_date: e.target.value }))
                    }
                    disabled={addingCourse}
                  />
                </div>

                <div className="space-y-1">
                  <Label htmlFor="add-course-time">Exam Time</Label>
                  <Input
                    id="add-course-time"
                    type="time"
                    value={courseForm.exam_time}
                    onChange={(e) =>
                      setCourseForm((prev) => ({ ...prev, exam_time: e.target.value }))
                    }
                    disabled={addingCourse}
                  />
                </div>

                <div className="space-y-1">
                  <Label htmlFor="add-course-duration">Duration (mins)</Label>
                  <Input
                    id="add-course-duration"
                    type="number"
                    min={1}
                    max={1440}
                    placeholder="180"
                    value={courseForm.duration_minutes}
                    onChange={(e) =>
                      setCourseForm((prev) => ({ ...prev, duration_minutes: e.target.value }))
                    }
                    disabled={addingCourse}
                  />
                </div>

                <div className="space-y-1">
                  <Label htmlFor="add-course-max-marks">Max Marks</Label>
                  <Input
                    id="add-course-max-marks"
                    type="number"
                    min={1}
                    step="0.5"
                    placeholder="e.g. 100"
                    value={courseForm.max_marks}
                    onChange={(e) =>
                      setCourseForm((prev) => ({ ...prev, max_marks: e.target.value }))
                    }
                    disabled={addingCourse}
                  />
                </div>

                <div className="space-y-1">
                  <Label htmlFor="add-course-passing-marks">Passing Marks</Label>
                  <Input
                    id="add-course-passing-marks"
                    type="number"
                    min={0}
                    step="0.5"
                    placeholder="e.g. 40"
                    value={courseForm.passing_marks}
                    onChange={(e) =>
                      setCourseForm((prev) => ({ ...prev, passing_marks: e.target.value }))
                    }
                    disabled={addingCourse}
                  />
                </div>

                <div className="flex items-end">
                  <Button
                    type="submit"
                    className="w-full"
                    disabled={addingCourse || loadingCoursesDialog || unscheduledCourses.length === 0}
                  >
                    {addingCourse ? (
                      <Spinner className="h-4 w-4 mr-2 border-white" />
                    ) : (
                      <Plus className="h-4 w-4 mr-2" />
                    )}
                    Add Course
                  </Button>
                </div>
              </div>
            </form>

            {/* Scheduled Courses List */}
            <div>
              <h3 className="text-sm font-semibold text-gray-900 mb-3">
                Scheduled Courses ({examCourses.length})
              </h3>

              {loadingCoursesDialog ? (
                <div className="flex items-center justify-center py-10">
                  <Spinner className="h-6 w-6" />
                </div>
              ) : examCourses.length === 0 ? (
                <EmptyState
                  icon={<BookOpen className="h-10 w-10" />}
                  title="No courses scheduled yet"
                  description="Use the form above to add courses, exam dates, halls, and marks."
                />
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Course</TableHead>
                      <TableHead>Schedule</TableHead>
                      <TableHead>Hall</TableHead>
                      <TableHead>Marks</TableHead>
                      <TableHead className="text-right">Action</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {examCourses.map((ec) => (
                      <TableRow key={ec.id}>
                        <TableCell>
                          <div className="font-medium text-gray-900">
                            {ec.course_code} — {ec.course_name}
                          </div>
                          {ec.course_department_name && (
                            <div className="text-xs text-gray-500">
                              {ec.course_department_name}
                            </div>
                          )}
                        </TableCell>
                        <TableCell>
                          <div className="text-xs text-gray-700 space-y-0.5">
                            <div className="flex items-center gap-1">
                              <Calendar className="h-3.5 w-3.5 text-gray-400" />
                              <span>{formatDate(ec.exam_date)}</span>
                            </div>
                            <div className="flex items-center gap-1 text-gray-500">
                              <Clock className="h-3.5 w-3.5 text-gray-400" />
                              <span>
                                {formatTime(ec.exam_time)}
                                {ec.duration_minutes ? ` (${ec.duration_minutes} min)` : ''}
                              </span>
                            </div>
                          </div>
                        </TableCell>
                        <TableCell>
                          {ec.hall_name ? (
                            <div className="text-xs text-gray-700 flex items-center gap-1">
                              <Building2 className="h-3.5 w-3.5 text-gray-400 shrink-0" />
                              <span>
                                {ec.hall_code ? `${ec.hall_code} · ` : ''}
                                {ec.hall_name}
                              </span>
                            </div>
                          ) : (
                            <span className="text-xs text-gray-400">Unassigned</span>
                          )}
                        </TableCell>
                        <TableCell className="text-xs text-gray-700">
                          {ec.max_marks != null ? (
                            <span>
                              Max: {ec.max_marks} / Pass: {ec.passing_marks ?? '—'}
                            </span>
                          ) : (
                            '—'
                          )}
                        </TableCell>
                        <TableCell className="text-right">
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => handleRemoveCourseFromExam(ec)}
                            disabled={removingCourseId === ec.course_id}
                            title="Remove Course"
                            aria-label={`Remove ${ec.course_code}`}
                          >
                            {removingCourseId === ec.course_id ? (
                              <Spinner className="h-4 w-4" />
                            ) : (
                              <Trash2 className="h-4 w-4 text-red-600" />
                            )}
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </div>

            <div className="flex justify-end pt-3 border-t border-gray-100">
              <Button type="button" variant="outline" onClick={handleCloseManageCourses}>
                Done
              </Button>
            </div>
          </div>
        )}
      </Dialog>
    </div>
  );
}
