import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useLocation } from 'react-router-dom';
import {
  CheckCircle2,
  XCircle,
  CheckCheck,
  Award,
  Send,
  RefreshCw,
  AlertCircle,
  ClipboardList,
  FileCheck2,
  Layers,
  Users,
} from 'lucide-react';
import {
  Button,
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

type MarksStatus = 'draft' | 'submitted' | 'verified' | 'confirmed' | 'rejected';
type ResultStatus = 'generated' | 'published' | 'withheld';
type ActiveTab = 'review' | 'generate' | 'published';

interface MarkEntry {
  id: number;
  examination_id: number;
  course_id: number;
  student_id: number;
  faculty_id: number;
  marks_obtained: number | null;
  max_marks: number;
  status: MarksStatus;
  submitted_date: string | null;
  verified_by: number | null;
  verified_date: string | null;
  remarks: string | null;
  created_at: string;
  updated_at: string;
  student_name: string;
  student_user_id: string;
  student_code: string | null;
  course_code: string;
  course_name: string;
  examination_name: string;
  faculty_name: string;
  verified_by_name: string | null;
}

interface ConfirmationSummary {
  examination_id: number;
  examination_name: string;
  examination_status: string;
  course_id: number;
  course_code: string;
  course_name: string;
  total: number;
  draft: number;
  submitted: number;
  verified: number;
  confirmed: number;
  rejected: number;
}

interface ResultEntry {
  id: number;
  examination_id: number;
  student_id: number;
  course_id: number;
  marks_obtained: number;
  max_marks: number;
  percentage: number;
  grade: string | null;
  grade_point: number | null;
  status: ResultStatus;
  published_date: string | null;
  course_code: string;
  course_name: string;
  credits: number;
  examination_name: string;
  student_name: string;
  student_user_id: string;
  student_code: string | null;
}

interface Examination {
  id: number;
  name: string;
  status: string;
  academic_session_name?: string;
  semester_name?: string;
  department_name?: string;
}

interface Course {
  id: number;
  code: string;
  name: string;
  max_marks?: number;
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

const ITEMS_PER_PAGE = 15;

const MARKS_STATUS_BADGE: Record<
  MarksStatus,
  { label: string; variant: 'secondary' | 'warning' | 'default' | 'success' | 'destructive' }
> = {
  draft: { label: 'Draft', variant: 'secondary' },
  submitted: { label: 'Submitted', variant: 'warning' },
  verified: { label: 'Verified', variant: 'default' },
  confirmed: { label: 'Confirmed', variant: 'success' },
  rejected: { label: 'Rejected', variant: 'destructive' },
};

const RESULT_STATUS_BADGE: Record<
  ResultStatus,
  { label: string; variant: 'default' | 'success' | 'destructive' }
> = {
  generated: { label: 'Generated', variant: 'default' },
  published: { label: 'Published', variant: 'success' },
  withheld: { label: 'Withheld', variant: 'destructive' },
};

function extractApiError(err: unknown, fallback: string): string {
  const axiosErr = err as AxiosLikeError;
  const data = axiosErr?.response?.data;
  if (data?.errors && Array.isArray(data.errors) && data.errors.length > 0) {
    return data.errors.map((e) => e.message).join(' ');
  }
  if (data?.error) return data.error;
  if (data?.message) return data.message;
  if (axiosErr?.message) return axiosErr.message;
  return fallback;
}

export default function MarksPage() {
  const { user } = useAuth();
  const { toast } = useToast();
  const location = useLocation();

  const [activeTab, setActiveTab] = useState<ActiveTab>(() =>
    location.pathname.endsWith('/results') ? 'published' : 'review'
  );

  // Sync tab when navigating between /admin/marks and /admin/results
  useEffect(() => {
    if (location.pathname.endsWith('/results')) {
      setActiveTab('published');
    } else if (location.pathname.endsWith('/marks')) {
      setActiveTab('review');
    }
  }, [location.pathname]);

  // Reference data
  const [examinations, setExaminations] = useState<Examination[]>([]);
  const [courses, setCourses] = useState<Course[]>([]);
  const [initialLoading, setInitialLoading] = useState(true);
  const [globalError, setGlobalError] = useState<string | null>(null);

  // Marks Review Tab State
  const [marks, setMarks] = useState<MarkEntry[]>([]);
  const [confirmationSummaries, setConfirmationSummaries] = useState<ConfirmationSummary[]>([]);
  const [marksLoading, setMarksLoading] = useState(false);
  const [marksError, setMarksError] = useState<string | null>(null);
  const [filterExamId, setFilterExamId] = useState('');
  const [filterCourseId, setFilterCourseId] = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [marksSearch, setMarksSearch] = useState('');
  const [marksPage, setMarksPage] = useState(1);

  // Verify / Reject Dialog State
  const [verifyTarget, setVerifyTarget] = useState<{
    entry: MarkEntry;
    action: 'verified' | 'rejected';
  } | null>(null);
  const [verifyRemarks, setVerifyRemarks] = useState('');
  const [verifySubmitting, setVerifySubmitting] = useState(false);
  const [verifyDialogError, setVerifyDialogError] = useState<string | null>(null);

  // Bulk Confirm Dialog State
  const [bulkModalOpen, setBulkModalOpen] = useState(false);
  const [bulkExamId, setBulkExamId] = useState('');
  const [bulkCourseId, setBulkCourseId] = useState('');
  const [bulkSubmitting, setBulkSubmitting] = useState(false);
  const [bulkDialogError, setBulkDialogError] = useState<string | null>(null);

  // Generate Results Tab State
  const [genExamId, setGenExamId] = useState('');
  const [genExamSummaries, setGenExamSummaries] = useState<ConfirmationSummary[]>([]);
  const [genExamResults, setGenExamResults] = useState<ResultEntry[]>([]);
  const [genStatusLoading, setGenStatusLoading] = useState(false);
  const [genActionLoading, setGenActionLoading] = useState<'generate' | 'publish' | null>(null);
  const [genActionError, setGenActionError] = useState<string | null>(null);
  const [lastResultAction, setLastResultAction] = useState<{
    type: 'generated' | 'published';
    count: number;
    studentsNotified?: number;
    message: string;
    examId: number;
  } | null>(null);
  const [publishConfirmOpen, setPublishConfirmOpen] = useState(false);

  // Published Results Tab State
  const [results, setResults] = useState<ResultEntry[]>([]);
  const [resultsLoading, setResultsLoading] = useState(false);
  const [resultsError, setResultsError] = useState<string | null>(null);
  const [resultsExamFilter, setResultsExamFilter] = useState('');
  const [resultsSearch, setResultsSearch] = useState('');
  const [resultsPage, setResultsPage] = useState(1);

  // Fetch examinations & courses
  const fetchReferenceData = useCallback(async () => {
    try {
      const [examsRes, coursesRes] = await Promise.all([
        api.get('/examinations'),
        api.get('/admin/courses'),
      ]);
      const examsList: Examination[] = examsRes.data?.examinations || [];
      const coursesList: Course[] = coursesRes.data?.courses || [];
      setExaminations(examsList);
      setCourses(coursesList);
      setGlobalError(null);
    } catch (err) {
      setGlobalError(extractApiError(err, 'Failed to load examinations and courses.'));
    }
  }, []);

  // Fetch Marks Review data
  const fetchMarks = useCallback(async () => {
    setMarksLoading(true);
    setMarksError(null);
    try {
      const params: Record<string, string> = {};
      if (filterExamId) params.examination_id = filterExamId;
      if (filterCourseId) params.course_id = filterCourseId;
      if (filterStatus) params.status = filterStatus;

      const summaryParams: Record<string, string> = {};
      if (filterExamId) summaryParams.examination_id = filterExamId;
      if (filterCourseId) summaryParams.course_id = filterCourseId;

      const [marksRes, summaryRes] = await Promise.all([
        api.get('/marks', { params }),
        api.get('/marks/confirmation-status', { params: summaryParams }),
      ]);

      setMarks(marksRes.data?.marks || []);
      setConfirmationSummaries(summaryRes.data?.status_summary || []);
      setMarksPage(1);
    } catch (err) {
      setMarksError(extractApiError(err, 'Failed to load marks records.'));
    } finally {
      setMarksLoading(false);
    }
  }, [filterExamId, filterCourseId, filterStatus]);

  // Fetch Published/Generated Results
  const fetchResults = useCallback(async () => {
    setResultsLoading(true);
    setResultsError(null);
    try {
      const params: Record<string, string> = {};
      if (resultsExamFilter) params.examination_id = resultsExamFilter;

      const res = await api.get('/marks/results', { params });
      setResults(res.data?.results || []);
      setResultsPage(1);
    } catch (err) {
      setResultsError(extractApiError(err, 'Failed to load results.'));
    } finally {
      setResultsLoading(false);
    }
  }, [resultsExamFilter]);

  // Fetch Generate Results tab details for selected exam
  const fetchGenerateExamDetails = useCallback(async (examId: string) => {
    if (!examId) {
      setGenExamSummaries([]);
      setGenExamResults([]);
      return;
    }
    setGenStatusLoading(true);
    setGenActionError(null);
    try {
      const [summaryRes, examResultsRes] = await Promise.all([
        api.get('/marks/confirmation-status', { params: { examination_id: examId } }),
        api.get(`/marks/results/exam/${examId}`),
      ]);
      setGenExamSummaries(summaryRes.data?.status_summary || []);
      setGenExamResults(examResultsRes.data?.results || []);
    } catch (err) {
      setGenActionError(extractApiError(err, 'Failed to load examination marks and results summary.'));
    } finally {
      setGenStatusLoading(false);
    }
  }, []);

  // Initial load
  useEffect(() => {
    let mounted = true;
    const init = async () => {
      setInitialLoading(true);
      await fetchReferenceData();
      if (mounted) {
        setInitialLoading(false);
      }
    };
    init();
    return () => {
      mounted = false;
    };
  }, [fetchReferenceData]);

  useEffect(() => {
    fetchMarks();
  }, [fetchMarks]);

  useEffect(() => {
    fetchResults();
  }, [fetchResults]);

  useEffect(() => {
    fetchGenerateExamDetails(genExamId);
  }, [genExamId, fetchGenerateExamDetails]);

  // Filtered & paginated marks
  const filteredMarks = useMemo(() => {
    const query = marksSearch.trim().toLowerCase();
    if (!query) return marks;
    return marks.filter((entry) => {
      return (
        entry.student_name.toLowerCase().includes(query) ||
        (entry.student_code && entry.student_code.toLowerCase().includes(query)) ||
        entry.student_user_id.toLowerCase().includes(query) ||
        entry.course_code.toLowerCase().includes(query) ||
        entry.course_name.toLowerCase().includes(query) ||
        entry.examination_name.toLowerCase().includes(query) ||
        entry.faculty_name.toLowerCase().includes(query)
      );
    });
  }, [marks, marksSearch]);

  const marksTotalPages = Math.max(1, Math.ceil(filteredMarks.length / ITEMS_PER_PAGE));
  const paginatedMarks = useMemo(() => {
    const start = (marksPage - 1) * ITEMS_PER_PAGE;
    return filteredMarks.slice(start, start + ITEMS_PER_PAGE);
  }, [filteredMarks, marksPage]);

  // Marks summary counts
  const marksStats = useMemo(() => {
    return marks.reduce(
      (acc, m) => {
        acc.total += 1;
        acc[m.status] += 1;
        return acc;
      },
      { total: 0, draft: 0, submitted: 0, verified: 0, confirmed: 0, rejected: 0 }
    );
  }, [marks]);

  // Filtered & paginated results
  const filteredResults = useMemo(() => {
    const query = resultsSearch.trim().toLowerCase();
    if (!query) return results;
    return results.filter((entry) => {
      return (
        entry.student_name.toLowerCase().includes(query) ||
        (entry.student_code && entry.student_code.toLowerCase().includes(query)) ||
        entry.student_user_id.toLowerCase().includes(query) ||
        entry.course_code.toLowerCase().includes(query) ||
        entry.course_name.toLowerCase().includes(query) ||
        entry.examination_name.toLowerCase().includes(query) ||
        (entry.grade && entry.grade.toLowerCase().includes(query))
      );
    });
  }, [results, resultsSearch]);

  const resultsTotalPages = Math.max(1, Math.ceil(filteredResults.length / ITEMS_PER_PAGE));
  const paginatedResults = useMemo(() => {
    const start = (resultsPage - 1) * ITEMS_PER_PAGE;
    return filteredResults.slice(start, start + ITEMS_PER_PAGE);
  }, [filteredResults, resultsPage]);

  // Generate Results stats for selected exam
  const genStats = useMemo(() => {
    const confirmedMarksCount = genExamSummaries.reduce((sum, s) => sum + Number(s.confirmed || 0), 0);
    const pendingMarksCount = genExamSummaries.reduce(
      (sum, s) => sum + Number(s.draft || 0) + Number(s.submitted || 0) + Number(s.verified || 0),
      0
    );
    const generatedCount = genExamResults.filter((r) => r.status === 'generated').length;
    const publishedCount = genExamResults.filter((r) => r.status === 'published').length;
    return {
      confirmedMarksCount,
      pendingMarksCount,
      totalResultsCount: genExamResults.length,
      generatedCount,
      publishedCount,
    };
  }, [genExamSummaries, genExamResults]);

  // Verify / Reject handlers
  const openVerifyDialog = (entry: MarkEntry, action: 'verified' | 'rejected') => {
    setVerifyTarget({ entry, action });
    setVerifyRemarks(entry.remarks || '');
    setVerifyDialogError(null);
  };

  const handleVerifySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!verifyTarget) return;

    setVerifySubmitting(true);
    setVerifyDialogError(null);
    try {
      const res = await api.put(`/marks/${verifyTarget.entry.id}/verify`, {
        status: verifyTarget.action,
        remarks: verifyRemarks.trim() || undefined,
      });
      toast({
        title: verifyTarget.action === 'verified' ? 'Marks Verified' : 'Marks Rejected',
        description: res.data?.message || `Marks entry ${verifyTarget.action} successfully.`,
        variant: 'success',
      });
      setVerifyTarget(null);
      setVerifyRemarks('');
      await fetchMarks();
    } catch (err) {
      const msg = extractApiError(err, 'Failed to update marks verification status.');
      setVerifyDialogError(msg);
      toast({
        title: 'Verification Failed',
        description: msg,
        variant: 'destructive',
      });
    } finally {
      setVerifySubmitting(false);
    }
  };

  // Bulk Confirm handlers
  const openBulkConfirmModal = () => {
    setBulkExamId(filterExamId || '');
    setBulkCourseId(filterCourseId || '');
    setBulkDialogError(null);
    setBulkModalOpen(true);
  };

  const selectedBulkVerifiedCount = useMemo(() => {
    if (!bulkExamId || !bulkCourseId) return null;
    const match = confirmationSummaries.find(
      (s) =>
        String(s.examination_id) === String(bulkExamId) &&
        String(s.course_id) === String(bulkCourseId)
    );
    return match ? Number(match.verified || 0) : null;
  }, [bulkExamId, bulkCourseId, confirmationSummaries]);

  const handleBulkConfirmSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bulkExamId || !bulkCourseId) {
      setBulkDialogError('Please select both an examination and a course.');
      return;
    }

    setBulkSubmitting(true);
    setBulkDialogError(null);
    try {
      const res = await api.post('/marks/confirm-bulk', {
        examination_id: Number(bulkExamId),
        course_id: Number(bulkCourseId),
      });
      toast({
        title: 'Marks Confirmed',
        description: res.data?.message || `Confirmed ${res.data?.confirmed_count ?? 0} verified marks entries.`,
        variant: 'success',
      });
      setBulkModalOpen(false);
      await fetchMarks();
      if (genExamId && genExamId === bulkExamId) {
        await fetchGenerateExamDetails(genExamId);
      }
    } catch (err) {
      const msg = extractApiError(err, 'Failed to confirm marks in bulk.');
      setBulkDialogError(msg);
      toast({
        title: 'Bulk Confirm Failed',
        description: msg,
        variant: 'destructive',
      });
    } finally {
      setBulkSubmitting(false);
    }
  };

  // Generate Results handler
  const handleGenerateResults = async () => {
    if (!genExamId) {
      setGenActionError('Please select an examination first.');
      return;
    }
    setGenActionLoading('generate');
    setGenActionError(null);
    try {
      const res = await api.post('/marks/generate-results', {
        examination_id: Number(genExamId),
      });
      const count = res.data?.count ?? res.data?.results_generated ?? 0;
      const message = res.data?.message || `Successfully generated ${count} result(s).`;
      setLastResultAction({
        type: 'generated',
        count,
        message,
        examId: Number(genExamId),
      });
      toast({
        title: 'Results Generated',
        description: message,
        variant: 'success',
      });
      await Promise.all([fetchGenerateExamDetails(genExamId), fetchResults()]);
    } catch (err) {
      const msg = extractApiError(err, 'Failed to generate results.');
      setGenActionError(msg);
      toast({
        title: 'Generation Failed',
        description: msg,
        variant: 'destructive',
      });
    } finally {
      setGenActionLoading(null);
    }
  };

  // Publish Results handler
  const handlePublishResults = async () => {
    if (!genExamId) {
      setGenActionError('Please select an examination first.');
      return;
    }
    setGenActionLoading('publish');
    setGenActionError(null);
    try {
      const res = await api.post('/marks/publish-results', {
        examination_id: Number(genExamId),
      });
      const count = res.data?.published_count ?? 0;
      const studentsNotified = res.data?.students_notified ?? 0;
      const message =
        res.data?.message ||
        `Published ${count} result(s) and notified ${studentsNotified} student(s).`;
      setLastResultAction({
        type: 'published',
        count,
        studentsNotified,
        message,
        examId: Number(genExamId),
      });
      toast({
        title: 'Results Published',
        description: message,
        variant: 'success',
      });
      setPublishConfirmOpen(false);
      await Promise.all([
        fetchReferenceData(),
        fetchGenerateExamDetails(genExamId),
        fetchResults(),
      ]);
    } catch (err) {
      const msg = extractApiError(err, 'Failed to publish results.');
      setGenActionError(msg);
      setPublishConfirmOpen(false);
      toast({
        title: 'Publish Failed',
        description: msg,
        variant: 'destructive',
      });
    } finally {
      setGenActionLoading(null);
    }
  };

  const handleRefreshAll = async () => {
    await fetchReferenceData();
    if (activeTab === 'review') {
      await fetchMarks();
    } else if (activeTab === 'generate' && genExamId) {
      await fetchGenerateExamDetails(genExamId);
    } else if (activeTab === 'published') {
      await fetchResults();
    }
  };

  const examOptions = useMemo(
    () => examinations.map((ex) => ({ value: String(ex.id), label: ex.name })),
    [examinations]
  );

  const courseOptions = useMemo(
    () => courses.map((c) => ({ value: String(c.id), label: `${c.code} - ${c.name}` })),
    [courses]
  );

  const statusOptions = [
    { value: 'draft', label: 'Draft' },
    { value: 'submitted', label: 'Submitted' },
    { value: 'verified', label: 'Verified' },
    { value: 'confirmed', label: 'Confirmed' },
    { value: 'rejected', label: 'Rejected' },
  ];

  const selectedGenExam = examinations.find((ex) => String(ex.id) === genExamId);

  if (initialLoading) {
    return <LoadingPage />;
  }

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-gray-900">
            Marks & Results Management
          </h1>
          <p className="text-sm text-gray-500 mt-1">
            Verify faculty marks submissions, bulk confirm approved marks, and generate or publish examination results
            {user ? ` • Signed in as ${user.firstName} ${user.lastName}` : ''}.
          </p>
        </div>
        <Button variant="outline" onClick={handleRefreshAll} disabled={marksLoading || resultsLoading || genStatusLoading}>
          <RefreshCw className={`h-4 w-4 mr-2 ${(marksLoading || resultsLoading || genStatusLoading) ? 'animate-spin' : ''}`} />
          Refresh
        </Button>
      </div>

      {globalError && (
        <Alert variant="destructive" className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{globalError}</span>
          </div>
          <Button variant="outline" size="sm" onClick={fetchReferenceData}>
            Retry
          </Button>
        </Alert>
      )}

      {/* Tabs */}
      <Tabs
        tabs={[
          { id: 'review', label: 'Marks Review', count: marks.length },
          { id: 'generate', label: 'Generate Results' },
          { id: 'published', label: 'Published Results', count: results.length },
        ]}
        activeTab={activeTab}
        onChange={(id) => setActiveTab(id as ActiveTab)}
      />

      {/* ========================================================= */}
      {/* TAB 1: MARKS REVIEW                                       */}
      {/* ========================================================= */}
      {activeTab === 'review' && (
        <div className="space-y-6">
          {/* Summary Stats */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <StatCard
              title="Total Entries"
              value={marksStats.total}
              icon={<ClipboardList className="h-6 w-6 text-gray-500" />}
              description="Matching current filters"
            />
            <StatCard
              title="Pending Verification"
              value={marksStats.submitted}
              icon={<AlertCircle className="h-6 w-6 text-yellow-500" />}
              description="Submitted by faculty"
            />
            <StatCard
              title="Verified (Ready to Confirm)"
              value={marksStats.verified}
              icon={<FileCheck2 className="h-6 w-6 text-blue-500" />}
              description="Awaiting bulk confirmation"
            />
            <StatCard
              title="Confirmed Marks"
              value={marksStats.confirmed}
              icon={<CheckCircle2 className="h-6 w-6 text-green-500" />}
              description={`${marksStats.rejected} rejected`}
            />
          </div>

          <Card>
            <CardHeader className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
              <div>
                <CardTitle className="text-lg">Submitted Marks Entries</CardTitle>
                <CardDescription>
                  Review faculty submissions, verify or reject individual entries, and bulk confirm verified marks by examination and course.
                </CardDescription>
              </div>
              <Button onClick={openBulkConfirmModal} disabled={marksLoading}>
                <CheckCheck className="h-4 w-4 mr-2" />
                Bulk Confirm Marks
              </Button>
            </CardHeader>

            <CardContent className="space-y-4">
              {/* Filters */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div>
                  <Label className="text-xs text-gray-500 mb-1 block">Search</Label>
                  <SearchInput
                    value={marksSearch}
                    onChange={(val) => {
                      setMarksSearch(val);
                      setMarksPage(1);
                    }}
                    placeholder="Student, course, or faculty..."
                  />
                </div>
                <div>
                  <Label className="text-xs text-gray-500 mb-1 block">Examination</Label>
                  <Select
                    value={filterExamId}
                    onChange={(e) => setFilterExamId(e.target.value)}
                    options={examOptions}
                    placeholder="All Examinations"
                  />
                </div>
                <div>
                  <Label className="text-xs text-gray-500 mb-1 block">Course</Label>
                  <Select
                    value={filterCourseId}
                    onChange={(e) => setFilterCourseId(e.target.value)}
                    options={courseOptions}
                    placeholder="All Courses"
                  />
                </div>
                <div>
                  <Label className="text-xs text-gray-500 mb-1 block">Status</Label>
                  <Select
                    value={filterStatus}
                    onChange={(e) => setFilterStatus(e.target.value)}
                    options={statusOptions}
                    placeholder="All Statuses"
                  />
                </div>
              </div>

              {(filterExamId || filterCourseId || filterStatus || marksSearch) && (
                <div className="flex items-center justify-between text-xs text-gray-500 bg-gray-50 px-3 py-2 rounded-md">
                  <span>
                    Showing {filteredMarks.length} of {marks.length} marks entries
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setFilterExamId('');
                      setFilterCourseId('');
                      setFilterStatus('');
                      setMarksSearch('');
                    }}
                    className="text-blue-600 hover:underline font-medium"
                  >
                    Clear filters
                  </button>
                </div>
              )}

              {marksError && (
                <Alert variant="destructive" className="flex items-center justify-between gap-4">
                  <div className="flex items-center gap-2">
                    <AlertCircle className="h-4 w-4 shrink-0" />
                    <span>{marksError}</span>
                  </div>
                  <Button variant="outline" size="sm" onClick={fetchMarks}>
                    Retry
                  </Button>
                </Alert>
              )}

              {marksLoading ? (
                <div className="flex items-center justify-center py-12">
                  <Spinner className="h-8 w-8" />
                </div>
              ) : filteredMarks.length === 0 ? (
                <EmptyState
                  icon={<ClipboardList className="h-12 w-12" />}
                  title="No marks entries found"
                  description={
                    filterExamId || filterCourseId || filterStatus || marksSearch
                      ? 'No marks records match your current filters. Try clearing or adjusting the filters.'
                      : 'No marks have been submitted yet.'
                  }
                />
              ) : (
                <>
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Student</TableHead>
                        <TableHead>Course</TableHead>
                        <TableHead>Examination</TableHead>
                        <TableHead className="text-right">Marks</TableHead>
                        <TableHead className="text-right">Max Marks</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead>Faculty</TableHead>
                        <TableHead className="text-right">Actions</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {paginatedMarks.map((entry) => {
                        const badgeInfo = MARKS_STATUS_BADGE[entry.status] || {
                          label: entry.status,
                          variant: 'secondary' as const,
                        };
                        const canVerify = entry.status === 'submitted' || entry.status === 'rejected';
                        const canReject = entry.status === 'submitted' || entry.status === 'verified';

                        return (
                          <TableRow key={entry.id}>
                            <TableCell>
                              <div className="font-medium text-gray-900">{entry.student_name}</div>
                              <div className="text-xs text-gray-500">
                                {entry.student_code || entry.student_user_id}
                              </div>
                            </TableCell>
                            <TableCell>
                              <div className="font-medium text-gray-900">{entry.course_code}</div>
                              <div className="text-xs text-gray-500 max-w-[200px] truncate" title={entry.course_name}>
                                {entry.course_name}
                              </div>
                            </TableCell>
                            <TableCell>
                              <span className="text-gray-800">{entry.examination_name}</span>
                            </TableCell>
                            <TableCell className="text-right font-semibold text-gray-900">
                              {entry.marks_obtained !== null && entry.marks_obtained !== undefined
                                ? entry.marks_obtained
                                : '-'}
                            </TableCell>
                            <TableCell className="text-right text-gray-600">
                              {entry.max_marks}
                            </TableCell>
                            <TableCell>
                              <Badge variant={badgeInfo.variant}>{badgeInfo.label}</Badge>
                              {entry.remarks && (
                                <div className="text-xs text-gray-500 mt-1 max-w-[180px] truncate" title={entry.remarks}>
                                  {entry.remarks}
                                </div>
                              )}
                            </TableCell>
                            <TableCell className="text-gray-700">{entry.faculty_name}</TableCell>
                            <TableCell className="text-right">
                              <div className="inline-flex items-center justify-end gap-2">
                                {canVerify && (
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    className="text-blue-700 border-blue-200 hover:bg-blue-50"
                                    onClick={() => openVerifyDialog(entry, 'verified')}
                                  >
                                    <CheckCircle2 className="h-3.5 w-3.5 mr-1" />
                                    Verify
                                  </Button>
                                )}
                                {canReject && (
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    className="text-red-700 border-red-200 hover:bg-red-50"
                                    onClick={() => openVerifyDialog(entry, 'rejected')}
                                  >
                                    <XCircle className="h-3.5 w-3.5 mr-1" />
                                    Reject
                                  </Button>
                                )}
                                {!canVerify && !canReject && (
                                  <span className="text-xs text-gray-400">
                                    {entry.status === 'confirmed' ? 'Locked' : 'Draft'}
                                  </span>
                                )}
                              </div>
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>

                  <Pagination
                    currentPage={marksPage}
                    totalPages={marksTotalPages}
                    onPageChange={setMarksPage}
                  />
                </>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* ========================================================= */}
      {/* TAB 2: GENERATE RESULTS                                   */}
      {/* ========================================================= */}
      {activeTab === 'generate' && (
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="text-lg">Generate & Publish Examination Results</CardTitle>
              <CardDescription>
                Select an examination to calculate percentages, grades, and grade points from confirmed marks, then publish results to students.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="max-w-md space-y-2">
                <Label htmlFor="generate-exam-select">Select Examination</Label>
                <Select
                  id="generate-exam-select"
                  value={genExamId}
                  onChange={(e) => {
                    setGenExamId(e.target.value);
                    setGenActionError(null);
                  }}
                  options={examOptions}
                  placeholder="Choose an examination..."
                />
              </div>

              {genActionError && (
                <Alert variant="destructive" className="flex items-center gap-2">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>{genActionError}</span>
                </Alert>
              )}

              {lastResultAction && String(lastResultAction.examId) === genExamId && (
                <Alert variant="success" className="flex items-start gap-3">
                  <CheckCircle2 className="h-5 w-5 shrink-0 mt-0.5 text-green-700" />
                  <div>
                    <div className="font-semibold">{lastResultAction.message}</div>
                    <div className="text-xs mt-1">
                      Result count: <span className="font-semibold">{lastResultAction.count}</span>
                      {lastResultAction.studentsNotified !== undefined && (
                        <> • Students notified: <span className="font-semibold">{lastResultAction.studentsNotified}</span></>
                      )}
                    </div>
                  </div>
                </Alert>
              )}

              {!genExamId ? (
                <EmptyState
                  icon={<Award className="h-12 w-12" />}
                  title="Select an examination"
                  description="Choose an examination above to inspect confirmed marks readiness, generate results, and publish them."
                />
              ) : genStatusLoading ? (
                <div className="flex items-center justify-center py-10">
                  <Spinner className="h-8 w-8" />
                </div>
              ) : (
                <div className="space-y-6">
                  {/* Examination Stats */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    <StatCard
                      title="Confirmed Marks"
                      value={genStats.confirmedMarksCount}
                      icon={<CheckCircle2 className="h-6 w-6 text-green-500" />}
                      description="Eligible for result generation"
                    />
                    <StatCard
                      title="Total Results"
                      value={genStats.totalResultsCount}
                      icon={<Layers className="h-6 w-6 text-blue-500" />}
                      description={selectedGenExam ? selectedGenExam.name : undefined}
                    />
                    <StatCard
                      title="Generated (Unpublished)"
                      value={genStats.generatedCount}
                      icon={<FileCheck2 className="h-6 w-6 text-yellow-500" />}
                      description="Ready to publish"
                    />
                    <StatCard
                      title="Published Results"
                      value={genStats.publishedCount}
                      icon={<Users className="h-6 w-6 text-green-600" />}
                      description="Visible to students"
                    />
                  </div>

                  {genStats.pendingMarksCount > 0 && (
                    <Alert variant="warning" className="flex items-center gap-2">
                      <AlertCircle className="h-4 w-4 shrink-0" />
                      <span>
                        There are still {genStats.pendingMarksCount} marks entries in draft, submitted, or verified state for this examination. Only confirmed marks are included when generating results.
                      </span>
                    </Alert>
                  )}

                  {/* Action Buttons */}
                  <div className="flex flex-wrap items-center gap-3 pt-2">
                    <Button
                      onClick={handleGenerateResults}
                      disabled={genActionLoading !== null}
                    >
                      {genActionLoading === 'generate' ? (
                        <Spinner className="h-4 w-4 mr-2 border-white" />
                      ) : (
                        <Award className="h-4 w-4 mr-2" />
                      )}
                      Generate Results
                    </Button>

                    <Button
                      variant="secondary"
                      className="bg-green-600 text-white hover:bg-green-700"
                      onClick={() => setPublishConfirmOpen(true)}
                      disabled={genActionLoading !== null}
                    >
                      {genActionLoading === 'publish' ? (
                        <Spinner className="h-4 w-4 mr-2 border-white" />
                      ) : (
                        <Send className="h-4 w-4 mr-2" />
                      )}
                      Publish Results
                    </Button>
                  </div>

                  {/* Course-level marks readiness breakdown */}
                  {genExamSummaries.length > 0 && (
                    <div className="space-y-3 pt-2">
                      <h3 className="text-sm font-semibold text-gray-800">
                        Marks Confirmation Breakdown by Course
                      </h3>
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>Course</TableHead>
                            <TableHead className="text-right">Total</TableHead>
                            <TableHead className="text-right">Submitted</TableHead>
                            <TableHead className="text-right">Verified</TableHead>
                            <TableHead className="text-right">Confirmed</TableHead>
                            <TableHead className="text-right">Rejected</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {genExamSummaries.map((row) => (
                            <TableRow key={`${row.examination_id}-${row.course_id}`}>
                              <TableCell>
                                <span className="font-medium text-gray-900">{row.course_code}</span>
                                <span className="text-gray-500 ml-2">{row.course_name}</span>
                              </TableCell>
                              <TableCell className="text-right">{row.total}</TableCell>
                              <TableCell className="text-right text-yellow-700">{row.submitted}</TableCell>
                              <TableCell className="text-right text-blue-700">{row.verified}</TableCell>
                              <TableCell className="text-right font-semibold text-green-700">{row.confirmed}</TableCell>
                              <TableCell className="text-right text-red-700">{row.rejected}</TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </div>
                  )}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* ========================================================= */}
      {/* TAB 3: PUBLISHED RESULTS                                  */}
      {/* ========================================================= */}
      {activeTab === 'published' && (
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="text-lg">Examination Results</CardTitle>
              <CardDescription>
                View generated and published student results across examinations with grades and grade points.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {/* Filters */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <Label className="text-xs text-gray-500 mb-1 block">Search</Label>
                  <SearchInput
                    value={resultsSearch}
                    onChange={(val) => {
                      setResultsSearch(val);
                      setResultsPage(1);
                    }}
                    placeholder="Student, course, or grade..."
                  />
                </div>
                <div>
                  <Label className="text-xs text-gray-500 mb-1 block">Filter by Examination</Label>
                  <Select
                    value={resultsExamFilter}
                    onChange={(e) => setResultsExamFilter(e.target.value)}
                    options={examOptions}
                    placeholder="All Examinations"
                  />
                </div>
              </div>

              {(resultsExamFilter || resultsSearch) && (
                <div className="flex items-center justify-between text-xs text-gray-500 bg-gray-50 px-3 py-2 rounded-md">
                  <span>
                    Showing {filteredResults.length} of {results.length} result(s)
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setResultsExamFilter('');
                      setResultsSearch('');
                    }}
                    className="text-blue-600 hover:underline font-medium"
                  >
                    Clear filters
                  </button>
                </div>
              )}

              {resultsError && (
                <Alert variant="destructive" className="flex items-center justify-between gap-4">
                  <div className="flex items-center gap-2">
                    <AlertCircle className="h-4 w-4 shrink-0" />
                    <span>{resultsError}</span>
                  </div>
                  <Button variant="outline" size="sm" onClick={fetchResults}>
                    Retry
                  </Button>
                </Alert>
              )}

              {resultsLoading ? (
                <div className="flex items-center justify-center py-12">
                  <Spinner className="h-8 w-8" />
                </div>
              ) : filteredResults.length === 0 ? (
                <EmptyState
                  icon={<Award className="h-12 w-12" />}
                  title="No results found"
                  description={
                    resultsExamFilter || resultsSearch
                      ? 'No results match your current filter criteria.'
                      : 'Generate and publish results in the Generate Results tab to view them here.'
                  }
                />
              ) : (
                <>
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Student</TableHead>
                        <TableHead>Course</TableHead>
                        <TableHead className="text-right">Marks</TableHead>
                        <TableHead className="text-right">Percentage</TableHead>
                        <TableHead>Grade</TableHead>
                        <TableHead className="text-right">Grade Point</TableHead>
                        <TableHead>Status</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {paginatedResults.map((row) => {
                        const statusInfo = RESULT_STATUS_BADGE[row.status] || {
                          label: row.status,
                          variant: 'default' as const,
                        };
                        return (
                          <TableRow key={row.id}>
                            <TableCell>
                              <div className="font-medium text-gray-900">{row.student_name}</div>
                              <div className="text-xs text-gray-500">
                                {row.student_code || row.student_user_id}
                              </div>
                            </TableCell>
                            <TableCell>
                              <div className="font-medium text-gray-900">
                                {row.course_code} - {row.course_name}
                              </div>
                              <div className="text-xs text-gray-500">{row.examination_name}</div>
                            </TableCell>
                            <TableCell className="text-right font-medium text-gray-900">
                              {row.marks_obtained} / {row.max_marks}
                            </TableCell>
                            <TableCell className="text-right text-gray-700">
                              {Number(row.percentage).toFixed(2)}%
                            </TableCell>
                            <TableCell>
                              <Badge variant={row.grade === 'F' ? 'destructive' : 'default'}>
                                {row.grade || '-'}
                              </Badge>
                            </TableCell>
                            <TableCell className="text-right font-medium text-gray-900">
                              {row.grade_point !== null && row.grade_point !== undefined
                                ? row.grade_point
                                : '-'}
                            </TableCell>
                            <TableCell>
                              <Badge variant={statusInfo.variant}>{statusInfo.label}</Badge>
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>

                  <Pagination
                    currentPage={resultsPage}
                    totalPages={resultsTotalPages}
                    onPageChange={setResultsPage}
                  />
                </>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* ========================================================= */}
      {/* VERIFY / REJECT DIALOG                                    */}
      {/* ========================================================= */}
      <Dialog
        open={Boolean(verifyTarget)}
        onClose={() => {
          if (!verifySubmitting) setVerifyTarget(null);
        }}
        title={verifyTarget?.action === 'verified' ? 'Verify Marks Entry' : 'Reject Marks Entry'}
        description={
          verifyTarget
            ? `${verifyTarget.entry.student_name} (${verifyTarget.entry.course_code} - ${verifyTarget.entry.examination_name})`
            : undefined
        }
      >
        {verifyTarget && (
          <form onSubmit={handleVerifySubmit} className="space-y-4">
            <div className="rounded-md bg-gray-50 p-3 text-sm grid grid-cols-2 gap-2 border border-gray-200">
              <div>
                <span className="text-gray-500">Marks Obtained:</span>{' '}
                <span className="font-semibold text-gray-900">
                  {verifyTarget.entry.marks_obtained ?? '-'} / {verifyTarget.entry.max_marks}
                </span>
              </div>
              <div>
                <span className="text-gray-500">Faculty:</span>{' '}
                <span className="font-medium text-gray-900">{verifyTarget.entry.faculty_name}</span>
              </div>
            </div>

            {verifyDialogError && (
              <Alert variant="destructive" className="flex items-center gap-2">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{verifyDialogError}</span>
              </Alert>
            )}

            <div className="space-y-2">
              <Label htmlFor="verify-remarks">
                Remarks {verifyTarget.action === 'verified' ? '(Optional)' : '(Recommended)'}
              </Label>
              <Textarea
                id="verify-remarks"
                value={verifyRemarks}
                onChange={(e) => setVerifyRemarks(e.target.value)}
                placeholder={
                  verifyTarget.action === 'verified'
                    ? 'Add optional verification notes...'
                    : 'Explain why these marks are being rejected...'
                }
                rows={3}
              />
            </div>

            <div className="flex justify-end gap-3 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setVerifyTarget(null)}
                disabled={verifySubmitting}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                variant={verifyTarget.action === 'rejected' ? 'destructive' : 'default'}
                disabled={verifySubmitting}
              >
                {verifySubmitting && <Spinner className="h-4 w-4 mr-2 border-white" />}
                {verifyTarget.action === 'verified' ? 'Confirm Verification' : 'Reject Marks'}
              </Button>
            </div>
          </form>
        )}
      </Dialog>

      {/* ========================================================= */}
      {/* BULK CONFIRM DIALOG                                       */}
      {/* ========================================================= */}
      <Dialog
        open={bulkModalOpen}
        onClose={() => {
          if (!bulkSubmitting) setBulkModalOpen(false);
        }}
        title="Bulk Confirm Verified Marks"
        description="Confirm all verified marks for a specific examination and course. Confirmed marks cannot be modified."
      >
        <form onSubmit={handleBulkConfirmSubmit} className="space-y-4">
          {bulkDialogError && (
            <Alert variant="destructive" className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{bulkDialogError}</span>
            </Alert>
          )}

          <div className="space-y-2">
            <Label htmlFor="bulk-exam-select">Examination</Label>
            <Select
              id="bulk-exam-select"
              value={bulkExamId}
              onChange={(e) => {
                setBulkExamId(e.target.value);
                setBulkDialogError(null);
              }}
              options={examOptions}
              placeholder="Select examination..."
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="bulk-course-select">Course</Label>
            <Select
              id="bulk-course-select"
              value={bulkCourseId}
              onChange={(e) => {
                setBulkCourseId(e.target.value);
                setBulkDialogError(null);
              }}
              options={courseOptions}
              placeholder="Select course..."
            />
          </div>

          {selectedBulkVerifiedCount !== null && (
            <Alert variant={selectedBulkVerifiedCount > 0 ? 'default' : 'warning'}>
              {selectedBulkVerifiedCount > 0
                ? `${selectedBulkVerifiedCount} verified marks entry/entries ready to be confirmed for this examination and course.`
                : 'No verified marks entries found for this examination and course.'}
            </Alert>
          )}

          <div className="flex justify-end gap-3 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setBulkModalOpen(false)}
              disabled={bulkSubmitting}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={bulkSubmitting || !bulkExamId || !bulkCourseId}>
              {bulkSubmitting && <Spinner className="h-4 w-4 mr-2 border-white" />}
              Confirm Verified Marks
            </Button>
          </div>
        </form>
      </Dialog>

      {/* ========================================================= */}
      {/* PUBLISH RESULTS CONFIRMATION DIALOG                       */}
      {/* ========================================================= */}
      <ConfirmDialog
        open={publishConfirmOpen}
        onClose={() => {
          if (genActionLoading !== 'publish') setPublishConfirmOpen(false);
        }}
        onConfirm={handlePublishResults}
        title="Publish Examination Results?"
        description={`Are you sure you want to publish generated results for "${selectedGenExam?.name || 'this examination'}"? All students with generated results will be notified and will be able to view their results and generate grade cards.`}
        confirmText="Publish Results"
        loading={genActionLoading === 'publish'}
      />
    </div>
  );
}
