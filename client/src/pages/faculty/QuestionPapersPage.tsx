import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  FileQuestion,
  Upload,
  Download,
  Eye,
  RefreshCw,
  AlertCircle,
  CheckCircle2,
  XCircle,
  Clock,
  FileText,
  ClipboardCheck,
  FileUp,
  ExternalLink,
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
  useToast,
  Pagination,
  SearchInput,
  StatCard,
} from '@/components/ui';
import api, { maxUploadMiB } from '@/lib/api';
import { useAuth } from '@/contexts/AuthContext';

type QuestionPaperStatus = 'submitted' | 'under_review' | 'approved' | 'rejected';
type ReviewDecision = 'approved' | 'rejected';
type TabId = 'submissions' | 'reviews';

interface QuestionPaper {
  id: number;
  course_id: number;
  examination_id: number;
  faculty_id: number;
  file_path: string;
  file_name: string;
  file_size: number | null;
  file_type: string | null;
  submission_date: string;
  status: QuestionPaperStatus;
  review_comments: string | null;
  reviewed_by: number | null;
  reviewed_date: string | null;
  created_at: string;
  updated_at: string;
  course_code: string;
  course_name: string;
  examination_name: string;
  faculty_name: string;
  faculty_user_id: string;
  faculty_email: string;
  reviewer_name: string | null;
  reviewer_user_id: string | null;
  reviewer_email: string | null;
}

interface ExaminationCourse {
  id: number;
  examination_id: number;
  course_id: number;
  course_code: string;
  course_name: string;
  credits?: number | null;
  semester_number?: number | null;
  exam_date?: string | null;
  exam_time?: string | null;
}

interface Examination {
  id: number;
  name: string;
  status: string;
  academic_session_name?: string | null;
  semester_name?: string | null;
  department_name?: string | null;
  start_date?: string | null;
  end_date?: string | null;
  courses?: ExaminationCourse[];
}

interface QuestionPapersResponse {
  question_papers: QuestionPaper[];
  total: number;
}

interface ExaminationsResponse {
  examinations: Examination[];
}

interface ExaminationDetailResponse {
  examination: Examination;
}

interface UploadPaperResponse {
  message: string;
  question_paper: QuestionPaper;
}

interface ReviewPaperResponse {
  message: string;
  question_paper: QuestionPaper;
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
    data?: ApiErrorPayload | Blob;
    status?: number;
  };
  message?: string;
}

const ITEMS_PER_PAGE = 10;
const MAX_FILE_SIZE_BYTES = maxUploadMiB * 1024 ** 2;
const ALLOWED_EXTENSIONS = ['.pdf', '.doc', '.docx'];

const STATUS_BADGE_MAP: Record<
  QuestionPaperStatus,
  { label: string; variant: 'warning' | 'default' | 'success' | 'destructive' }
> = {
  submitted: { label: 'Submitted', variant: 'warning' },
  under_review: { label: 'Under Review', variant: 'default' },
  approved: { label: 'Approved', variant: 'success' },
  rejected: { label: 'Rejected', variant: 'destructive' },
};

const STATUS_FILTER_OPTIONS = [
  { value: 'all', label: 'All Statuses' },
  { value: 'submitted', label: 'Submitted' },
  { value: 'under_review', label: 'Under Review' },
  { value: 'approved', label: 'Approved' },
  { value: 'rejected', label: 'Rejected' },
];

const REVIEW_DECISION_OPTIONS = [
  { value: 'approved', label: 'Approve' },
  { value: 'rejected', label: 'Reject' },
];

function extractApiErrorMessage(err: unknown, fallback: string): string {
  const axiosErr = err as AxiosLikeError;
  const data = axiosErr?.response?.data;

  if (data && !(data instanceof Blob)) {
    if (data.errors && Array.isArray(data.errors) && data.errors.length > 0) {
      return data.errors.map((e) => e.message).join(', ');
    }
    if (data.error) {
      return data.error;
    }
    if (data.message) {
      return data.message;
    }
  }

  if (axiosErr?.message) {
    return axiosErr.message;
  }

  return fallback;
}

async function extractDownloadErrorMessage(err: unknown, fallback: string): Promise<string> {
  const axiosErr = err as AxiosLikeError;
  const data = axiosErr?.response?.data;

  if (data instanceof Blob) {
    try {
      const text = await data.text();
      const parsed = JSON.parse(text) as ApiErrorPayload;
      if (parsed?.errors && Array.isArray(parsed.errors) && parsed.errors.length > 0) {
        return parsed.errors.map((e) => e.message).join(', ');
      }
      if (parsed?.error) return parsed.error;
      if (parsed?.message) return parsed.message;
    } catch {
      // Fall through to standard error extractor
    }
  }

  return extractApiErrorMessage(err, fallback);
}

function formatDate(value?: string | null): string {
  if (!value) return '—';
  const normalized = value.includes('T') ? value : `${value.replace(' ', 'T')}Z`;
  const parsed = new Date(normalized);
  if (Number.isNaN(parsed.getTime())) {
    const fallbackDate = new Date(value);
    if (Number.isNaN(fallbackDate.getTime())) return value;
    return fallbackDate.toLocaleDateString(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  }
  return parsed.toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

function formatFileSize(bytes?: number | null): string {
  if (bytes === null || bytes === undefined || bytes <= 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function isPdfPaper(paper: QuestionPaper): boolean {
  return (
    paper.file_type === 'application/pdf' ||
    paper.file_name.toLowerCase().endsWith('.pdf')
  );
}

function hasAllowedExtension(fileName: string): boolean {
  const lower = fileName.toLowerCase();
  return ALLOWED_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

function renderStatusBadge(status: QuestionPaperStatus) {
  const config = STATUS_BADGE_MAP[status] ?? {
    label: status,
    variant: 'default' as const,
  };
  return <Badge variant={config.variant}>{config.label}</Badge>;
}

export default function QuestionPapersPage() {
  const { user } = useAuth();
  const { toast } = useToast();

  // Tabs & data state
  const [activeTab, setActiveTab] = useState<TabId>('submissions');
  const [allFacultyPapers, setAllFacultyPapers] = useState<QuestionPaper[]>([]);
  const [pendingReviews, setPendingReviews] = useState<QuestionPaper[]>([]);
  const [examinations, setExaminations] = useState<Examination[]>([]);
  const [examCoursesMap, setExamCoursesMap] = useState<Record<number, ExaminationCourse[]>>({});

  // Loading & error state
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [downloadingId, setDownloadingId] = useState<number | null>(null);

  // Filters & pagination
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [currentPage, setCurrentPage] = useState<number>(1);

  // Upload dialog state
  const [uploadDialogOpen, setUploadDialogOpen] = useState<boolean>(false);
  const [uploadCourseId, setUploadCourseId] = useState<string>('');
  const [uploadExamId, setUploadExamId] = useState<string>('');
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadSubmitting, setUploadSubmitting] = useState<boolean>(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [optionsLoading, setOptionsLoading] = useState<boolean>(false);
  const [optionsError, setOptionsError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Review dialog state
  const [reviewDialogOpen, setReviewDialogOpen] = useState<boolean>(false);
  const [selectedReviewPaper, setSelectedReviewPaper] = useState<QuestionPaper | null>(null);
  const [reviewDecision, setReviewDecision] = useState<ReviewDecision>('approved');
  const [reviewComments, setReviewComments] = useState<string>('');
  const [reviewSubmitting, setReviewSubmitting] = useState<boolean>(false);
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState<boolean>(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  const revokePreviewUrl = useCallback(() => {
    setPreviewUrl((prev) => {
      if (prev) {
        window.URL.revokeObjectURL(prev);
      }
      return null;
    });
  }, []);

  useEffect(() => {
    return () => {
      revokePreviewUrl();
    };
  }, [revokePreviewUrl]);

  const fetchQuestionPapers = useCallback(
    async (isRefresh = false) => {
      if (isRefresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setError(null);

      try {
        const [submissionsRes, pendingRes] = await Promise.all([
          api.get<QuestionPapersResponse>('/questionpapers'),
          api.get<QuestionPapersResponse>('/questionpapers/scrutiny/pending'),
        ]);

        setAllFacultyPapers(submissionsRes.data?.question_papers ?? []);
        setPendingReviews(pendingRes.data?.question_papers ?? []);
      } catch (err: unknown) {
        const message = extractApiErrorMessage(err, 'Failed to load question papers.');
        setError(message);
        if (isRefresh) {
          toast({
            title: 'Refresh failed',
            description: message,
            variant: 'destructive',
          });
        }
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [toast]
  );

  const fetchUploadOptions = useCallback(async () => {
    setOptionsLoading(true);
    setOptionsError(null);
    try {
      const examsRes = await api.get<ExaminationsResponse>('/examinations');
      const fetchedExams = examsRes.data?.examinations ?? [];
      setExaminations(fetchedExams);

      if (fetchedExams.length === 0) {
        setExamCoursesMap({});
        return;
      }

      const detailResults = await Promise.allSettled(
        fetchedExams.map((exam) =>
          api.get<ExaminationDetailResponse>(`/examinations/${exam.id}`)
        )
      );

      const nextMap: Record<number, ExaminationCourse[]> = {};
      detailResults.forEach((result, index) => {
        const examId = fetchedExams[index].id;
        if (result.status === 'fulfilled') {
          nextMap[examId] = result.value.data?.examination?.courses ?? [];
        }
      });

      setExamCoursesMap(nextMap);
    } catch (err: unknown) {
      const message = extractApiErrorMessage(
        err,
        'Failed to load examinations and courses.'
      );
      setOptionsError(message);
    } finally {
      setOptionsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchQuestionPapers(false);
  }, [fetchQuestionPapers]);

  // Reset pagination when filters or active tab change
  useEffect(() => {
    setCurrentPage(1);
  }, [activeTab, searchQuery, statusFilter]);

  // Filter GET /api/questionpapers to papers uploaded by the current faculty member
  const mySubmissions = useMemo(() => {
    if (!user?.id) return allFacultyPapers;
    return allFacultyPapers.filter((paper) => paper.faculty_id === user.id);
  }, [allFacultyPapers, user?.id]);

  // Stats computed strictly from API data
  const stats = useMemo(() => {
    const totalSubmissions = mySubmissions.length;
    const approvedCount = mySubmissions.filter((p) => p.status === 'approved').length;
    const pendingCount = mySubmissions.filter(
      (p) => p.status === 'submitted' || p.status === 'under_review'
    ).length;
    const assignedReviewCount = pendingReviews.length;

    return {
      totalSubmissions,
      approvedCount,
      pendingCount,
      assignedReviewCount,
    };
  }, [mySubmissions, pendingReviews]);

  // Filtered list for active tab
  const filteredRows = useMemo(() => {
    const source = activeTab === 'submissions' ? mySubmissions : pendingReviews;
    const query = searchQuery.trim().toLowerCase();

    return source.filter((paper) => {
      if (activeTab === 'submissions' && statusFilter !== 'all' && paper.status !== statusFilter) {
        return false;
      }

      if (!query) return true;

      const fields = [
        paper.course_code,
        paper.course_name,
        paper.examination_name,
        paper.file_name,
        paper.faculty_name,
        paper.faculty_user_id,
        paper.reviewer_name ?? '',
        paper.review_comments ?? '',
        paper.status.replace('_', ' '),
      ];

      return fields.some((field) => field.toLowerCase().includes(query));
    });
  }, [activeTab, mySubmissions, pendingReviews, searchQuery, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredRows.length / ITEMS_PER_PAGE));

  const paginatedRows = useMemo(() => {
    const startIndex = (currentPage - 1) * ITEMS_PER_PAGE;
    return filteredRows.slice(startIndex, startIndex + ITEMS_PER_PAGE);
  }, [filteredRows, currentPage]);

  // Build available course and examination dropdown options for upload dialog
  const availableCourses = useMemo(() => {
    const courseMap = new Map<number, { value: string; label: string }>();

    if (uploadExamId) {
      const selectedCourses = examCoursesMap[Number(uploadExamId)] ?? [];
      selectedCourses.forEach((course) => {
        if (!courseMap.has(course.course_id)) {
          courseMap.set(course.course_id, {
            value: String(course.course_id),
            label: `${course.course_code} — ${course.course_name}`,
          });
        }
      });
    } else {
      Object.values(examCoursesMap).forEach((courseList) => {
        courseList.forEach((course) => {
          if (!courseMap.has(course.course_id)) {
            courseMap.set(course.course_id, {
              value: String(course.course_id),
              label: `${course.course_code} — ${course.course_name}`,
            });
          }
        });
      });
    }

    return Array.from(courseMap.values()).sort((a, b) => a.label.localeCompare(b.label));
  }, [examCoursesMap, uploadExamId]);

  const availableExaminations = useMemo(() => {
    const filtered = uploadCourseId
      ? examinations.filter((exam) => {
          const courses = examCoursesMap[exam.id];
          if (!courses) return true;
          return courses.some((c) => String(c.course_id) === uploadCourseId);
        })
      : examinations;

    return filtered.map((exam) => ({
      value: String(exam.id),
      label: exam.academic_session_name
        ? `${exam.name} (${exam.academic_session_name})`
        : exam.name,
    }));
  }, [examinations, examCoursesMap, uploadCourseId]);

  const handleTabChange = (tabId: string) => {
    setActiveTab(tabId === 'reviews' ? 'reviews' : 'submissions');
  };

  // Download paper helper
  const handleDownloadPaper = async (paper: QuestionPaper) => {
    setDownloadingId(paper.id);
    try {
      const response = await api.get(`/questionpapers/${paper.id}/download`, {
        responseType: 'blob',
      });

      const blob = new Blob([response.data], {
        type: paper.file_type || 'application/octet-stream',
      });
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', paper.file_name || `question-paper-${paper.id}`);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);

      toast({
        title: 'Download started',
        description: `Downloading ${paper.file_name}`,
        variant: 'success',
      });
    } catch (err: unknown) {
      const message = await extractDownloadErrorMessage(
        err,
        'Failed to download question paper.'
      );
      toast({
        title: 'Download failed',
        description: message,
        variant: 'destructive',
      });
    } finally {
      setDownloadingId(null);
    }
  };

  // Upload dialog handlers
  const openUploadDialog = () => {
    setUploadCourseId('');
    setUploadExamId('');
    setUploadFile(null);
    setUploadError(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
    setUploadDialogOpen(true);
    fetchUploadOptions();
  };

  const closeUploadDialog = () => {
    if (uploadSubmitting) return;
    setUploadDialogOpen(false);
    setUploadError(null);
  };

  const handleExamSelectionChange = (nextExamId: string) => {
    setUploadExamId(nextExamId);
    setUploadError(null);

    if (nextExamId && uploadCourseId) {
      const coursesInExam = examCoursesMap[Number(nextExamId)] ?? [];
      const stillValid = coursesInExam.some((c) => String(c.course_id) === uploadCourseId);
      if (!stillValid) {
        setUploadCourseId('');
      }
    }
  };

  const handleCourseSelectionChange = (nextCourseId: string) => {
    setUploadCourseId(nextCourseId);
    setUploadError(null);

    if (nextCourseId && uploadExamId) {
      const coursesInExam = examCoursesMap[Number(uploadExamId)] ?? [];
      if (coursesInExam.length > 0) {
        const stillValid = coursesInExam.some((c) => String(c.course_id) === nextCourseId);
        if (!stillValid) {
          setUploadExamId('');
        }
      }
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] ?? null;
    setUploadError(null);

    if (!file) {
      setUploadFile(null);
      return;
    }

    if (!hasAllowedExtension(file.name)) {
      setUploadFile(null);
      setUploadError('Only .pdf, .doc, and .docx files are allowed.');
      return;
    }

    if (file.size > MAX_FILE_SIZE_BYTES) {
      setUploadFile(null);
      setUploadError(`File exceeds the ${maxUploadMiB} MiB limit.`);
      return;
    }

    setUploadFile(file);
  };

  const handleUploadSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setUploadError(null);

    if (!uploadCourseId) {
      setUploadError('Please select a course.');
      return;
    }
    if (!uploadExamId) {
      setUploadError('Please select an examination.');
      return;
    }
    if (!uploadFile) {
      setUploadError('Please choose a question paper file (.pdf, .doc, or .docx).');
      return;
    }

    setUploadSubmitting(true);
    try {
      const formData = new FormData();
      formData.append('question_paper', uploadFile);
      formData.append('course_id', uploadCourseId);
      formData.append('examination_id', uploadExamId);

      const res = await api.post<UploadPaperResponse>('/questionpapers/upload', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });

      toast({
        title: 'Question paper uploaded',
        description:
          res.data?.message || 'Your question paper has been submitted for scrutiny.',
        variant: 'success',
      });

      setUploadDialogOpen(false);
      setUploadCourseId('');
      setUploadExamId('');
      setUploadFile(null);
      await fetchQuestionPapers(true);
    } catch (err: unknown) {
      const message = extractApiErrorMessage(err, 'Failed to upload question paper.');
      setUploadError(message);
      toast({
        title: 'Upload failed',
        description: message,
        variant: 'destructive',
      });
    } finally {
      setUploadSubmitting(false);
    }
  };

  // Review dialog handlers
  const openReviewDialog = (paper: QuestionPaper) => {
    revokePreviewUrl();
    setSelectedReviewPaper(paper);
    setReviewDecision('approved');
    setReviewComments(paper.review_comments ?? '');
    setReviewError(null);
    setReviewDialogOpen(true);
  };

  const closeReviewDialog = () => {
    if (reviewSubmitting) return;
    revokePreviewUrl();
    setReviewDialogOpen(false);
    setSelectedReviewPaper(null);
    setReviewComments('');
    setReviewError(null);
  };

  const handleViewPaper = async (paper: QuestionPaper) => {
    if (!isPdfPaper(paper)) {
      await handleDownloadPaper(paper);
      return;
    }

    if (previewUrl) {
      window.open(previewUrl, '_blank', 'noopener,noreferrer');
      return;
    }

    setPreviewLoading(true);
    setReviewError(null);
    try {
      const response = await api.get(`/questionpapers/${paper.id}/download`, {
        responseType: 'blob',
      });
      const blob = new Blob([response.data], { type: 'application/pdf' });
      const url = window.URL.createObjectURL(blob);
      setPreviewUrl(url);
    } catch (err: unknown) {
      const message = await extractDownloadErrorMessage(
        err,
        'Failed to load question paper preview.'
      );
      setReviewError(message);
      toast({
        title: 'Preview failed',
        description: message,
        variant: 'destructive',
      });
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleReviewSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!selectedReviewPaper) return;

    if (reviewDecision === 'rejected' && !reviewComments.trim()) {
      setReviewError('Please enter review comments explaining why the paper is rejected.');
      return;
    }

    setReviewSubmitting(true);
    setReviewError(null);

    try {
      const res = await api.put<ReviewPaperResponse>(
        `/questionpapers/${selectedReviewPaper.id}/review`,
        {
          status: reviewDecision,
          review_comments: reviewComments.trim() || null,
        }
      );

      toast({
        title: reviewDecision === 'approved' ? 'Paper approved' : 'Paper rejected',
        description:
          res.data?.message || `Question paper ${reviewDecision} successfully.`,
        variant: 'success',
      });

      revokePreviewUrl();
      setReviewDialogOpen(false);
      setSelectedReviewPaper(null);
      setReviewComments('');
      await fetchQuestionPapers(true);
    } catch (err: unknown) {
      const message = extractApiErrorMessage(err, 'Failed to submit review.');
      setReviewError(message);
      toast({
        title: 'Review failed',
        description: message,
        variant: 'destructive',
      });
    } finally {
      setReviewSubmitting(false);
    }
  };

  const tabs = [
    { id: 'submissions', label: 'My Submissions', count: mySubmissions.length },
    { id: 'reviews', label: 'Review Assignments', count: pendingReviews.length },
  ];

  if (loading) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-gray-900">Question Papers</h1>
          <p className="text-sm text-gray-500 mt-1">
            Loading your question paper submissions and scrutiny assignments...
          </p>
        </div>
        <LoadingPage />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-gray-900">Question Papers</h1>
          <p className="text-sm text-gray-500 mt-1">
            Upload question papers for your courses and complete assigned scrutiny reviews.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => fetchQuestionPapers(true)}
            disabled={refreshing}
          >
            {refreshing ? (
              <Spinner className="h-4 w-4 mr-2" />
            ) : (
              <RefreshCw className="h-4 w-4 mr-2" />
            )}
            Refresh
          </Button>
          <Button size="sm" onClick={openUploadDialog}>
            <Upload className="h-4 w-4 mr-2" />
            Upload Question Paper
          </Button>
        </div>
      </div>

      {/* API Error Alert */}
      {error && (
        <Alert variant="destructive" className="flex items-center justify-between gap-4">
          <div className="flex items-start gap-2.5">
            <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
            <span>{error}</span>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => fetchQuestionPapers(true)}
            disabled={refreshing}
            className="bg-white shrink-0"
          >
            Retry
          </Button>
        </Alert>
      )}

      {/* Summary Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          title="My Submissions"
          value={stats.totalSubmissions}
          icon={<FileText className="h-6 w-6 text-blue-600" />}
          description="Total uploaded papers"
        />
        <StatCard
          title="Pending / In Review"
          value={stats.pendingCount}
          icon={<Clock className="h-6 w-6 text-yellow-600" />}
          description="Awaiting scrutiny outcome"
        />
        <StatCard
          title="Approved"
          value={stats.approvedCount}
          icon={<CheckCircle2 className="h-6 w-6 text-green-600" />}
          description="Cleared for examination"
        />
        <StatCard
          title="Review Assignments"
          value={stats.assignedReviewCount}
          icon={<ClipboardCheck className="h-6 w-6 text-indigo-600" />}
          description="Papers awaiting your review"
        />
      </div>

      {/* Main Content Card */}
      <Card>
        <CardHeader className="pb-0">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle className="text-lg">
                {activeTab === 'submissions' ? 'My Submissions' : 'Review Assignments'}
              </CardTitle>
              <CardDescription>
                {activeTab === 'submissions'
                  ? 'Track the scrutiny status and reviewer feedback for your submitted papers.'
                  : 'Download, inspect, and approve or reject papers assigned to you for scrutiny.'}
              </CardDescription>
            </div>
          </div>

          <div className="mt-4">
            <Tabs tabs={tabs} activeTab={activeTab} onChange={handleTabChange} />
          </div>
        </CardHeader>

        <CardContent className="pt-6 space-y-4">
          {/* Search and Filter Controls */}
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="w-full sm:max-w-sm">
              <SearchInput
                value={searchQuery}
                onChange={setSearchQuery}
                placeholder={
                  activeTab === 'submissions'
                    ? 'Search by course, exam, file, or comments...'
                    : 'Search by course, exam, or faculty...'
                }
              />
            </div>

            {activeTab === 'submissions' && (
              <div className="w-full sm:w-48">
                <Select
                  aria-label="Filter submissions by status"
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  options={STATUS_FILTER_OPTIONS}
                />
              </div>
            )}
          </div>

          {/* Empty State or Table */}
          {filteredRows.length === 0 ? (
            <EmptyState
              icon={<FileQuestion className="h-12 w-12" />}
              title={
                searchQuery.trim() || (activeTab === 'submissions' && statusFilter !== 'all')
                  ? 'No matching question papers'
                  : activeTab === 'submissions'
                  ? 'No question papers uploaded yet'
                  : 'No review assignments pending'
              }
              description={
                searchQuery.trim() || (activeTab === 'submissions' && statusFilter !== 'all')
                  ? 'Try adjusting your search query or status filter.'
                  : activeTab === 'submissions'
                  ? 'Upload your first question paper for an assigned course and examination.'
                  : 'You currently have no question papers assigned for scrutiny review.'
              }
              action={
                searchQuery.trim() || (activeTab === 'submissions' && statusFilter !== 'all') ? (
                  <Button
                    variant="outline"
                    onClick={() => {
                      setSearchQuery('');
                      setStatusFilter('all');
                    }}
                  >
                    Clear Filters
                  </Button>
                ) : activeTab === 'submissions' ? (
                  <Button onClick={openUploadDialog}>
                    <Upload className="h-4 w-4 mr-2" />
                    Upload Question Paper
                  </Button>
                ) : undefined
              }
            />
          ) : activeTab === 'submissions' ? (
            <>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Course</TableHead>
                    <TableHead>Examination</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Submission Date</TableHead>
                    <TableHead>Review Comments</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {paginatedRows.map((paper) => (
                    <TableRow key={paper.id}>
                      <TableCell>
                        <div className="font-medium text-gray-900">
                          {paper.course_code} — {paper.course_name}
                        </div>
                        <div className="text-xs text-gray-500 mt-0.5 truncate max-w-[240px]">
                          {paper.file_name}
                          {paper.file_size ? ` (${formatFileSize(paper.file_size)})` : ''}
                        </div>
                      </TableCell>

                      <TableCell className="text-gray-900">{paper.examination_name}</TableCell>

                      <TableCell>
                        <div className="flex flex-col items-start gap-1">
                          {renderStatusBadge(paper.status)}
                          {paper.reviewer_name && (
                            <span className="text-xs text-gray-500">
                              Reviewer: {paper.reviewer_name}
                            </span>
                          )}
                        </div>
                      </TableCell>

                      <TableCell className="text-gray-600 whitespace-nowrap">
                        {formatDate(paper.submission_date)}
                      </TableCell>

                      <TableCell className="max-w-xs">
                        {paper.review_comments ? (
                          <p className="text-sm text-gray-700 break-words">
                            {paper.review_comments}
                          </p>
                        ) : (
                          <span className="text-gray-400">—</span>
                        )}
                      </TableCell>

                      <TableCell className="text-right">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => handleDownloadPaper(paper)}
                          disabled={downloadingId === paper.id}
                          title="Download question paper"
                        >
                          {downloadingId === paper.id ? (
                            <Spinner className="h-3.5 w-3.5 mr-1.5" />
                          ) : (
                            <Download className="h-3.5 w-3.5 mr-1.5" />
                          )}
                          Download
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>

              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pt-2">
                <p className="text-xs text-gray-500">
                  Showing {(currentPage - 1) * ITEMS_PER_PAGE + 1}–
                  {Math.min(currentPage * ITEMS_PER_PAGE, filteredRows.length)} of{' '}
                  {filteredRows.length} submission{filteredRows.length === 1 ? '' : 's'}
                </p>
                <Pagination
                  currentPage={currentPage}
                  totalPages={totalPages}
                  onPageChange={setCurrentPage}
                />
              </div>
            </>
          ) : (
            <>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Course</TableHead>
                    <TableHead>Examination</TableHead>
                    <TableHead>Submitted By</TableHead>
                    <TableHead>Date</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {paginatedRows.map((paper) => (
                    <TableRow key={paper.id}>
                      <TableCell>
                        <div className="font-medium text-gray-900">
                          {paper.course_code} — {paper.course_name}
                        </div>
                        <div className="text-xs text-gray-500 mt-0.5 truncate max-w-[240px]">
                          {paper.file_name}
                          {paper.file_size ? ` (${formatFileSize(paper.file_size)})` : ''}
                        </div>
                      </TableCell>

                      <TableCell className="text-gray-900">{paper.examination_name}</TableCell>

                      <TableCell>
                        <div className="font-medium text-gray-900">{paper.faculty_name}</div>
                        <div className="text-xs text-gray-500">{paper.faculty_user_id}</div>
                      </TableCell>

                      <TableCell className="text-gray-600 whitespace-nowrap">
                        {formatDate(paper.submission_date)}
                      </TableCell>

                      <TableCell className="text-right">
                        <div className="inline-flex items-center justify-end gap-2">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => handleDownloadPaper(paper)}
                            disabled={downloadingId === paper.id}
                          >
                            {downloadingId === paper.id ? (
                              <Spinner className="h-3.5 w-3.5 mr-1.5" />
                            ) : (
                              <Download className="h-3.5 w-3.5 mr-1.5" />
                            )}
                            Download
                          </Button>
                          <Button
                            size="sm"
                            onClick={() => openReviewDialog(paper)}
                          >
                            <Eye className="h-3.5 w-3.5 mr-1.5" />
                            Review
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>

              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pt-2">
                <p className="text-xs text-gray-500">
                  Showing {(currentPage - 1) * ITEMS_PER_PAGE + 1}–
                  {Math.min(currentPage * ITEMS_PER_PAGE, filteredRows.length)} of{' '}
                  {filteredRows.length} assignment{filteredRows.length === 1 ? '' : 's'}
                </p>
                <Pagination
                  currentPage={currentPage}
                  totalPages={totalPages}
                  onPageChange={setCurrentPage}
                />
              </div>
            </>
          )}
        </CardContent>
      </Card>

      {/* Upload Question Paper Dialog */}
      <Dialog
        open={uploadDialogOpen}
        onClose={closeUploadDialog}
        title="Upload Question Paper"
        description="Select your assigned course, examination, and question paper document (.pdf, .doc, or .docx)."
      >
        <form onSubmit={handleUploadSubmit} className="space-y-4">
          {uploadError && (
            <Alert variant="destructive" className="flex items-start gap-2">
              <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
              <span>{uploadError}</span>
            </Alert>
          )}

          {optionsError && (
            <Alert variant="destructive" className="flex items-center justify-between gap-2">
              <span>{optionsError}</span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={fetchUploadOptions}
                className="bg-white shrink-0"
              >
                Retry
              </Button>
            </Alert>
          )}

          {optionsLoading ? (
            <div className="flex items-center gap-2 py-4 text-sm text-gray-500">
              <Spinner className="h-4 w-4" />
              Loading your assigned examinations and courses...
            </div>
          ) : examinations.length === 0 && !optionsError ? (
            <Alert variant="warning">
              No active examinations with assigned courses were found for your account. Please
              contact the administrator to verify your course assignments.
            </Alert>
          ) : (
            <>
              <div className="space-y-2">
                <Label htmlFor="upload-course-select">Course</Label>
                <Select
                  id="upload-course-select"
                  value={uploadCourseId}
                  onChange={(e) => handleCourseSelectionChange(e.target.value)}
                  options={availableCourses}
                  placeholder="Select a course..."
                  disabled={uploadSubmitting || availableCourses.length === 0}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="upload-exam-select">Examination</Label>
                <Select
                  id="upload-exam-select"
                  value={uploadExamId}
                  onChange={(e) => handleExamSelectionChange(e.target.value)}
                  options={availableExaminations}
                  placeholder="Select an examination..."
                  disabled={uploadSubmitting || availableExaminations.length === 0}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="question-paper-file">Question Paper File</Label>
                <Input
                  ref={fileInputRef}
                  id="question-paper-file"
                  type="file"
                  accept=".pdf,.doc,.docx"
                  onChange={handleFileChange}
                  disabled={uploadSubmitting}
                />
                <p className="text-xs text-gray-500">
                  Accepted formats: PDF, DOC, DOCX (maximum {maxUploadMiB} MiB).
                </p>
                {uploadFile && (
                  <div className="flex items-center gap-2 rounded-md border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-900">
                    <FileUp className="h-4 w-4 shrink-0 text-blue-600" />
                    <span className="font-medium truncate">{uploadFile.name}</span>
                    <span className="text-blue-700 shrink-0">
                      ({formatFileSize(uploadFile.size)})
                    </span>
                  </div>
                )}
              </div>
            </>
          )}

          <div className="flex justify-end gap-3 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={closeUploadDialog}
              disabled={uploadSubmitting}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={
                uploadSubmitting ||
                optionsLoading ||
                !uploadCourseId ||
                !uploadExamId ||
                !uploadFile
              }
            >
              {uploadSubmitting ? (
                <>
                  <Spinner className="h-4 w-4 mr-2 border-white" />
                  Uploading...
                </>
              ) : (
                <>
                  <Upload className="h-4 w-4 mr-2" />
                  Upload Paper
                </>
              )}
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Scrutiny Review Dialog */}
      <Dialog
        open={reviewDialogOpen}
        onClose={closeReviewDialog}
        title="Review Question Paper"
        description="Download or view the submitted question paper, then approve or reject it with comments."
        className="max-w-2xl"
      >
        {selectedReviewPaper && (
          <div className="space-y-4">
            {/* Paper Summary */}
            <div className="rounded-md bg-gray-50 border border-gray-200 p-4 text-sm space-y-2">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="font-semibold text-gray-900">
                    {selectedReviewPaper.course_code} — {selectedReviewPaper.course_name}
                  </div>
                  <div className="text-gray-600">{selectedReviewPaper.examination_name}</div>
                </div>
                {renderStatusBadge(selectedReviewPaper.status)}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2 border-t border-gray-200 text-xs text-gray-600">
                <div>
                  <span className="font-medium text-gray-700">Submitted By:</span>{' '}
                  {selectedReviewPaper.faculty_name} ({selectedReviewPaper.faculty_user_id})
                </div>
                <div>
                  <span className="font-medium text-gray-700">Submission Date:</span>{' '}
                  {formatDate(selectedReviewPaper.submission_date)}
                </div>
                <div className="sm:col-span-2">
                  <span className="font-medium text-gray-700">File:</span>{' '}
                  {selectedReviewPaper.file_name} (
                  {formatFileSize(selectedReviewPaper.file_size)})
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => handleDownloadPaper(selectedReviewPaper)}
                  disabled={downloadingId === selectedReviewPaper.id}
                >
                  {downloadingId === selectedReviewPaper.id ? (
                    <Spinner className="h-3.5 w-3.5 mr-1.5" />
                  ) : (
                    <Download className="h-3.5 w-3.5 mr-1.5" />
                  )}
                  Download Paper
                </Button>

                {isPdfPaper(selectedReviewPaper) && (
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => handleViewPaper(selectedReviewPaper)}
                    disabled={previewLoading}
                  >
                    {previewLoading ? (
                      <Spinner className="h-3.5 w-3.5 mr-1.5" />
                    ) : previewUrl ? (
                      <ExternalLink className="h-3.5 w-3.5 mr-1.5" />
                    ) : (
                      <Eye className="h-3.5 w-3.5 mr-1.5" />
                    )}
                    {previewUrl ? 'Open in New Tab' : 'View Paper'}
                  </Button>
                )}
              </div>
            </div>

            {/* Inline PDF Preview */}
            {previewUrl && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-gray-600">Document Preview</span>
                  <button
                    type="button"
                    onClick={revokePreviewUrl}
                    className="text-xs text-blue-600 hover:underline"
                  >
                    Hide Preview
                  </button>
                </div>
                <iframe
                  src={previewUrl}
                  title={`Preview ${selectedReviewPaper.file_name}`}
                  className="w-full h-72 rounded-md border border-gray-200 bg-gray-100"
                />
              </div>
            )}

            {reviewError && (
              <Alert variant="destructive" className="flex items-start gap-2">
                <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
                <span>{reviewError}</span>
              </Alert>
            )}

            {/* Scrutiny Decision Form */}
            <form onSubmit={handleReviewSubmit} className="space-y-4 border-t border-gray-200 pt-4">
              <div className="space-y-2">
                <Label htmlFor="review-decision-select">Review Decision</Label>
                <Select
                  id="review-decision-select"
                  value={reviewDecision}
                  onChange={(e) => {
                    setReviewDecision(
                      e.target.value === 'rejected' ? 'rejected' : 'approved'
                    );
                    if (reviewError) setReviewError(null);
                  }}
                  options={REVIEW_DECISION_OPTIONS}
                  disabled={reviewSubmitting}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="faculty-review-comments">
                  Review Comments{' '}
                  {reviewDecision === 'rejected' ? (
                    <span className="text-red-600">*</span>
                  ) : (
                    <span className="text-gray-400 font-normal">(Optional)</span>
                  )}
                </Label>
                <Textarea
                  id="faculty-review-comments"
                  value={reviewComments}
                  onChange={(e) => {
                    setReviewComments(e.target.value);
                    if (reviewError) setReviewError(null);
                  }}
                  placeholder={
                    reviewDecision === 'rejected'
                      ? 'Provide clear feedback on required corrections or issues...'
                      : 'Add optional scrutiny observations or approval notes...'
                  }
                  rows={3}
                  disabled={reviewSubmitting}
                />
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={closeReviewDialog}
                  disabled={reviewSubmitting}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  variant={reviewDecision === 'rejected' ? 'destructive' : 'default'}
                  disabled={reviewSubmitting}
                >
                  {reviewSubmitting ? (
                    <>
                      <Spinner className="h-4 w-4 mr-2 border-white" />
                      Submitting...
                    </>
                  ) : reviewDecision === 'approved' ? (
                    <>
                      <CheckCircle2 className="h-4 w-4 mr-2" />
                      Approve Paper
                    </>
                  ) : (
                    <>
                      <XCircle className="h-4 w-4 mr-2" />
                      Reject Paper
                    </>
                  )}
                </Button>
              </div>
            </form>
          </div>
        )}
      </Dialog>
    </div>
  );
}
