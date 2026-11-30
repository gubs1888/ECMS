import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  FileQuestion,
  Download,
  UserCheck,
  Eye,
  RefreshCw,
  AlertCircle,
  CheckCircle2,
  XCircle,
  Clock,
  FileText,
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
  useToast,
  Pagination,
  SearchInput,
  StatCard,
} from '@/components/ui';
import api from '@/lib/api';
import { useAuth } from '@/contexts/AuthContext';

type QuestionPaperStatus = 'submitted' | 'under_review' | 'approved' | 'rejected';

type TabId = 'all' | 'pending';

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

interface FacultyUser {
  id: number;
  user_id: string;
  email: string;
  role: 'student' | 'faculty' | 'admin';
  first_name: string;
  last_name: string;
  phone?: string | null;
  is_active: number;
  faculty_id?: string | null;
  designation?: string | null;
  specialization?: string | null;
  department_id?: number | null;
  department_name?: string | null;
  department_code?: string | null;
}

interface QuestionPapersResponse {
  question_papers: QuestionPaper[];
  total: number;
}

interface FacultyUsersResponse {
  users: FacultyUser[];
}

interface AssignScrutinyResponse {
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

interface ApiErrorResponse {
  error?: string;
  message?: string;
  errors?: ApiValidationError[];
}

interface AxiosLikeError {
  response?: {
    data?: ApiErrorResponse | Blob;
    status?: number;
  };
  message?: string;
}

const ITEMS_PER_PAGE = 10;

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
  { value: 'approved', label: 'Approve Paper' },
  { value: 'rejected', label: 'Reject Paper' },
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
      const parsed = JSON.parse(text) as ApiErrorResponse;
      if (parsed?.error) return parsed.error;
      if (parsed?.message) return parsed.message;
    } catch {
      // Fall through to standard extractor
    }
  }

  return extractApiErrorMessage(err, fallback);
}

function formatDateTime(value?: string | null): string {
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

  // Tab & Data state
  const [activeTab, setActiveTab] = useState<TabId>('all');
  const [allPapers, setAllPapers] = useState<QuestionPaper[]>([]);
  const [pendingPapers, setPendingPapers] = useState<QuestionPaper[]>([]);
  const [facultyList, setFacultyList] = useState<FacultyUser[]>([]);

  // Loading & Error state
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [downloadingId, setDownloadingId] = useState<number | null>(null);

  // Filters & Pagination
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [currentPage, setCurrentPage] = useState<number>(1);

  // Assign Scrutiny Dialog state
  const [assignDialogOpen, setAssignDialogOpen] = useState<boolean>(false);
  const [selectedPaperForAssign, setSelectedPaperForAssign] = useState<QuestionPaper | null>(null);
  const [selectedReviewerId, setSelectedReviewerId] = useState<string>('');
  const [facultyLoading, setFacultyLoading] = useState<boolean>(false);
  const [facultyError, setFacultyError] = useState<string | null>(null);
  const [assignSubmitting, setAssignSubmitting] = useState<boolean>(false);
  const [assignError, setAssignError] = useState<string | null>(null);

  // Review / Scrutiny Detail Dialog state
  const [reviewDialogOpen, setReviewDialogOpen] = useState<boolean>(false);
  const [selectedPaperForReview, setSelectedPaperForReview] = useState<QuestionPaper | null>(null);
  const [reviewReviewerId, setReviewReviewerId] = useState<string>('');
  const [reviewStatus, setReviewStatus] = useState<'approved' | 'rejected'>('approved');
  const [reviewComments, setReviewComments] = useState<string>('');
  const [reviewSubmitting, setReviewSubmitting] = useState<boolean>(false);
  const [reviewError, setReviewError] = useState<string | null>(null);

  const fetchPapers = useCallback(
    async (isRefresh = false) => {
      if (isRefresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setError(null);

      try {
        const [allRes, pendingRes] = await Promise.all([
          api.get<QuestionPapersResponse>('/questionpapers'),
          api.get<QuestionPapersResponse>('/questionpapers/scrutiny/pending'),
        ]);

        setAllPapers(allRes.data?.question_papers ?? []);
        setPendingPapers(pendingRes.data?.question_papers ?? []);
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

  const fetchFacultyList = useCallback(async () => {
    setFacultyLoading(true);
    setFacultyError(null);
    try {
      const res = await api.get<FacultyUsersResponse>('/admin/users', {
        params: { role: 'faculty' },
      });
      setFacultyList(res.data?.users ?? []);
    } catch (err: unknown) {
      const message = extractApiErrorMessage(err, 'Failed to load faculty list.');
      setFacultyError(message);
    } finally {
      setFacultyLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchPapers(false);
  }, [fetchPapers]);

  // Reset pagination when filters or tab change
  useEffect(() => {
    setCurrentPage(1);
  }, [activeTab, searchQuery, statusFilter]);

  const handleTabChange = (tabId: string) => {
    setActiveTab(tabId === 'pending' ? 'pending' : 'all');
  };

  // Summary metrics computed strictly from API results
  const stats = useMemo(() => {
    const total = allPapers.length;
    const submitted = allPapers.filter((p) => p.status === 'submitted').length;
    const underReview = allPapers.filter((p) => p.status === 'under_review').length;
    const approved = allPapers.filter((p) => p.status === 'approved').length;
    return { total, submitted, underReview, approved };
  }, [allPapers]);

  // Active list based on tab, search, and status filter
  const filteredPapers = useMemo(() => {
    const source = activeTab === 'all' ? allPapers : pendingPapers;
    const query = searchQuery.trim().toLowerCase();

    return source.filter((paper) => {
      if (activeTab === 'all' && statusFilter !== 'all' && paper.status !== statusFilter) {
        return false;
      }

      if (!query) return true;

      const searchableFields = [
        paper.course_code,
        paper.course_name,
        paper.examination_name,
        paper.faculty_name,
        paper.faculty_user_id,
        paper.reviewer_name ?? '',
        paper.file_name,
        paper.status.replace('_', ' '),
      ];

      return searchableFields.some((field) => field.toLowerCase().includes(query));
    });
  }, [activeTab, allPapers, pendingPapers, searchQuery, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredPapers.length / ITEMS_PER_PAGE));

  const paginatedPapers = useMemo(() => {
    const startIndex = (currentPage - 1) * ITEMS_PER_PAGE;
    return filteredPapers.slice(startIndex, startIndex + ITEMS_PER_PAGE);
  }, [filteredPapers, currentPage]);

  const buildReviewerOptions = useCallback(
    (uploaderFacultyId?: number | null) => {
      return facultyList
        .filter((f) => f.is_active !== 0 && f.id !== uploaderFacultyId)
        .map((f) => {
          const code = f.faculty_id || f.user_id;
          const dept = f.department_code || f.department_name;
          const details = [code, dept].filter(Boolean).join(' • ');
          return {
            value: String(f.id),
            label: `${f.first_name} ${f.last_name}${details ? ` (${details})` : ''}`,
          };
        });
    },
    [facultyList]
  );

  // Download question paper file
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

  // Open Assign Scrutiny Dialog
  const openAssignDialog = (paper: QuestionPaper) => {
    setSelectedPaperForAssign(paper);
    setSelectedReviewerId(paper.reviewed_by ? String(paper.reviewed_by) : '');
    setAssignError(null);
    setAssignDialogOpen(true);
    fetchFacultyList();
  };

  const closeAssignDialog = () => {
    if (assignSubmitting) return;
    setAssignDialogOpen(false);
    setSelectedPaperForAssign(null);
    setSelectedReviewerId('');
    setAssignError(null);
  };

  const handleAssignScrutinySubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!selectedPaperForAssign) return;

    if (!selectedReviewerId) {
      setAssignError('Please select a faculty member to assign for scrutiny.');
      return;
    }

    setAssignSubmitting(true);
    setAssignError(null);

    try {
      const res = await api.put<AssignScrutinyResponse>(
        `/questionpapers/${selectedPaperForAssign.id}/assign-scrutiny`,
        {
          reviewer_faculty_id: Number(selectedReviewerId),
        }
      );

      toast({
        title: 'Scrutiny assigned',
        description:
          res.data?.message ||
          `Assigned reviewer for ${selectedPaperForAssign.course_code} - ${selectedPaperForAssign.course_name}.`,
        variant: 'success',
      });

      setAssignDialogOpen(false);
      setSelectedPaperForAssign(null);
      setSelectedReviewerId('');
      await fetchPapers(true);
    } catch (err: unknown) {
      const message = extractApiErrorMessage(err, 'Failed to assign scrutiny reviewer.');
      setAssignError(message);
      toast({
        title: 'Assignment failed',
        description: message,
        variant: 'destructive',
      });
    } finally {
      setAssignSubmitting(false);
    }
  };

  // Open Pending Scrutiny Review Dialog
  const openReviewDialog = (paper: QuestionPaper) => {
    setSelectedPaperForReview(paper);
    setReviewReviewerId(paper.reviewed_by ? String(paper.reviewed_by) : '');
    setReviewStatus(paper.status === 'rejected' ? 'rejected' : 'approved');
    setReviewComments(paper.review_comments ?? '');
    setReviewError(null);
    setReviewDialogOpen(true);
    fetchFacultyList();
  };

  const closeReviewDialog = () => {
    if (reviewSubmitting) return;
    setReviewDialogOpen(false);
    setSelectedPaperForReview(null);
    setReviewReviewerId('');
    setReviewComments('');
    setReviewError(null);
  };

  const handleAssignFromReviewDialog = async () => {
    if (!selectedPaperForReview) return;

    if (!reviewReviewerId) {
      setReviewError('Please select a faculty member to assign for scrutiny.');
      return;
    }

    setReviewSubmitting(true);
    setReviewError(null);

    try {
      const res = await api.put<AssignScrutinyResponse>(
        `/questionpapers/${selectedPaperForReview.id}/assign-scrutiny`,
        {
          reviewer_faculty_id: Number(reviewReviewerId),
        }
      );

      toast({
        title: 'Scrutiny assigned',
        description: res.data?.message || 'Question paper assigned for scrutiny.',
        variant: 'success',
      });

      if (res.data?.question_paper) {
        setSelectedPaperForReview(res.data.question_paper);
      }
      await fetchPapers(true);
    } catch (err: unknown) {
      const message = extractApiErrorMessage(err, 'Failed to assign scrutiny reviewer.');
      setReviewError(message);
      toast({
        title: 'Assignment failed',
        description: message,
        variant: 'destructive',
      });
    } finally {
      setReviewSubmitting(false);
    }
  };

  const handleSubmitScrutinyReview = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!selectedPaperForReview) return;

    if (reviewStatus === 'rejected' && !reviewComments.trim()) {
      setReviewError('Please provide review comments explaining the rejection.');
      return;
    }

    setReviewSubmitting(true);
    setReviewError(null);

    try {
      const res = await api.put<ReviewPaperResponse>(
        `/questionpapers/${selectedPaperForReview.id}/review`,
        {
          status: reviewStatus,
          review_comments: reviewComments.trim() || null,
        }
      );

      toast({
        title: `Paper ${reviewStatus}`,
        description: res.data?.message || `Question paper ${reviewStatus} successfully.`,
        variant: 'success',
      });

      setReviewDialogOpen(false);
      setSelectedPaperForReview(null);
      await fetchPapers(true);
    } catch (err: unknown) {
      const message = extractApiErrorMessage(err, 'Failed to submit scrutiny review.');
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

  const assignReviewerOptions = useMemo(
    () => buildReviewerOptions(selectedPaperForAssign?.faculty_id),
    [buildReviewerOptions, selectedPaperForAssign]
  );

  const reviewDialogReviewerOptions = useMemo(
    () => buildReviewerOptions(selectedPaperForReview?.faculty_id),
    [buildReviewerOptions, selectedPaperForReview]
  );

  const tabs = [
    { id: 'all', label: 'All Papers', count: allPapers.length },
    { id: 'pending', label: 'Pending Scrutiny', count: pendingPapers.length },
  ];

  if (loading) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-gray-900">
            Question Paper & Scrutiny Management
          </h1>
          <p className="text-sm text-gray-500 mt-1">
            Loading submitted question papers and scrutiny queue...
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
          <h1 className="text-2xl font-bold tracking-tight text-gray-900">
            Question Paper & Scrutiny Management
          </h1>
          <p className="text-sm text-gray-500 mt-1">
            Manage submitted question papers, assign faculty reviewers, and track scrutiny progress.
          </p>
        </div>

        <Button
          variant="outline"
          size="sm"
          onClick={() => fetchPapers(true)}
          disabled={refreshing}
        >
          {refreshing ? (
            <Spinner className="h-4 w-4 mr-2" />
          ) : (
            <RefreshCw className="h-4 w-4 mr-2" />
          )}
          Refresh
        </Button>
      </div>

      {/* API Error Banner */}
      {error && (
        <Alert variant="destructive" className="flex items-center justify-between gap-4">
          <div className="flex items-start gap-2.5">
            <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
            <span>{error}</span>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => fetchPapers(true)}
            disabled={refreshing}
            className="shrink-0 bg-white"
          >
            Retry
          </Button>
        </Alert>
      )}

      {/* Overview Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          title="Total Papers"
          value={stats.total}
          icon={<FileText className="h-6 w-6 text-blue-600" />}
          description="All uploaded question papers"
        />
        <StatCard
          title="Submitted"
          value={stats.submitted}
          icon={<Clock className="h-6 w-6 text-yellow-600" />}
          description="Awaiting reviewer assignment"
        />
        <StatCard
          title="Under Review"
          value={stats.underReview}
          icon={<Users className="h-6 w-6 text-indigo-600" />}
          description="Assigned for faculty scrutiny"
        />
        <StatCard
          title="Approved"
          value={stats.approved}
          icon={<CheckCircle2 className="h-6 w-6 text-green-600" />}
          description="Cleared scrutiny review"
        />
      </div>

      {/* Main Content Card */}
      <Card>
        <CardHeader className="pb-0">
          <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
            <div>
              <CardTitle className="text-lg">Question Papers</CardTitle>
              <CardDescription>
                {activeTab === 'all'
                  ? 'View all submitted question papers and assign scrutiny reviewers.'
                  : 'Review question papers currently pending scrutiny completion.'}
              </CardDescription>
            </div>
          </div>

          <div className="mt-4">
            <Tabs tabs={tabs} activeTab={activeTab} onChange={handleTabChange} />
          </div>
        </CardHeader>

        <CardContent className="pt-6 space-y-4">
          {/* Search and Filters */}
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="w-full sm:max-w-sm">
              <SearchInput
                value={searchQuery}
                onChange={setSearchQuery}
                placeholder="Search by course, exam, faculty, or file..."
              />
            </div>

            {activeTab === 'all' && (
              <div className="w-full sm:w-48">
                <Select
                  aria-label="Filter by status"
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  options={STATUS_FILTER_OPTIONS}
                />
              </div>
            )}
          </div>

          {/* Empty State or Table */}
          {filteredPapers.length === 0 ? (
            <EmptyState
              icon={<FileQuestion className="h-12 w-12" />}
              title={
                searchQuery.trim() || (activeTab === 'all' && statusFilter !== 'all')
                  ? 'No matching question papers'
                  : activeTab === 'pending'
                  ? 'No papers pending scrutiny'
                  : 'No question papers submitted yet'
              }
              description={
                searchQuery.trim() || (activeTab === 'all' && statusFilter !== 'all')
                  ? 'Try adjusting your search query or status filter to see more results.'
                  : activeTab === 'pending'
                  ? 'All submitted question papers have been reviewed.'
                  : 'Question papers uploaded by faculty members will appear here.'
              }
              action={
                searchQuery.trim() || (activeTab === 'all' && statusFilter !== 'all') ? (
                  <Button
                    variant="outline"
                    onClick={() => {
                      setSearchQuery('');
                      setStatusFilter('all');
                    }}
                  >
                    Clear Filters
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Course</TableHead>
                    <TableHead>Examination</TableHead>
                    <TableHead>Faculty</TableHead>
                    <TableHead>Submission Date</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {paginatedPapers.map((paper) => (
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

                      <TableCell>
                        <div className="text-gray-900">{paper.examination_name}</div>
                      </TableCell>

                      <TableCell>
                        <div className="font-medium text-gray-900">{paper.faculty_name}</div>
                        <div className="text-xs text-gray-500">{paper.faculty_user_id}</div>
                      </TableCell>

                      <TableCell className="text-gray-600 whitespace-nowrap">
                        {formatDateTime(paper.submission_date)}
                      </TableCell>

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

                      <TableCell className="text-right">
                        <div className="inline-flex items-center justify-end gap-2">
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

                          {activeTab === 'all' ? (
                            <Button
                              variant={paper.status === 'submitted' ? 'default' : 'secondary'}
                              size="sm"
                              onClick={() => openAssignDialog(paper)}
                              disabled={paper.status === 'approved'}
                              title={
                                paper.status === 'approved'
                                  ? 'Approved papers cannot be reassigned'
                                  : 'Assign faculty reviewer for scrutiny'
                              }
                            >
                              <UserCheck className="h-3.5 w-3.5 mr-1.5" />
                              {paper.reviewed_by ? 'Reassign Scrutiny' : 'Assign Scrutiny'}
                            </Button>
                          ) : (
                            <Button
                              variant="default"
                              size="sm"
                              onClick={() => openReviewDialog(paper)}
                            >
                              <Eye className="h-3.5 w-3.5 mr-1.5" />
                              Review
                            </Button>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>

              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pt-2">
                <p className="text-xs text-gray-500">
                  Showing {(currentPage - 1) * ITEMS_PER_PAGE + 1}–
                  {Math.min(currentPage * ITEMS_PER_PAGE, filteredPapers.length)} of{' '}
                  {filteredPapers.length} paper{filteredPapers.length === 1 ? '' : 's'}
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

      {/* Assign Scrutiny Reviewer Dialog */}
      <Dialog
        open={assignDialogOpen}
        onClose={closeAssignDialog}
        title="Assign Scrutiny Reviewer"
        description="Select an active faculty member (other than the uploader) to scrutinize this question paper."
      >
        {selectedPaperForAssign && (
          <form onSubmit={handleAssignScrutinySubmit} className="space-y-4">
            <div className="rounded-md bg-gray-50 border border-gray-200 p-3 text-sm space-y-1">
              <div className="font-medium text-gray-900">
                {selectedPaperForAssign.course_code} — {selectedPaperForAssign.course_name}
              </div>
              <div className="text-gray-600">
                Examination: {selectedPaperForAssign.examination_name}
              </div>
              <div className="text-gray-600">
                Uploaded by: {selectedPaperForAssign.faculty_name} (
                {selectedPaperForAssign.faculty_user_id})
              </div>
              {selectedPaperForAssign.reviewer_name && (
                <div className="text-gray-600">
                  Current Reviewer: {selectedPaperForAssign.reviewer_name}
                </div>
              )}
            </div>

            {assignError && (
              <Alert variant="destructive" className="flex items-start gap-2">
                <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
                <span>{assignError}</span>
              </Alert>
            )}

            {facultyError && (
              <Alert variant="destructive" className="flex items-center justify-between gap-2">
                <span>{facultyError}</span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={fetchFacultyList}
                  className="bg-white shrink-0"
                >
                  Retry
                </Button>
              </Alert>
            )}

            <div className="space-y-2">
              <Label htmlFor="reviewer-select">Faculty Reviewer</Label>
              {facultyLoading ? (
                <div className="flex items-center gap-2 text-sm text-gray-500 py-2">
                  <Spinner className="h-4 w-4" />
                  Loading faculty members...
                </div>
              ) : (
                <Select
                  id="reviewer-select"
                  value={selectedReviewerId}
                  onChange={(e) => {
                    setSelectedReviewerId(e.target.value);
                    if (assignError) setAssignError(null);
                  }}
                  options={assignReviewerOptions}
                  placeholder="Select a faculty reviewer..."
                  disabled={assignSubmitting || assignReviewerOptions.length === 0}
                />
              )}
              {!facultyLoading && !facultyError && assignReviewerOptions.length === 0 && (
                <p className="text-xs text-amber-600">
                  No eligible active faculty members found to assign as a reviewer.
                </p>
              )}
            </div>

            <div className="flex justify-end gap-3 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={closeAssignDialog}
                disabled={assignSubmitting}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={assignSubmitting || facultyLoading || !selectedReviewerId}
              >
                {assignSubmitting ? (
                  <>
                    <Spinner className="h-4 w-4 mr-2 border-white" />
                    Assigning...
                  </>
                ) : (
                  <>
                    <UserCheck className="h-4 w-4 mr-2" />
                    Assign Scrutiny
                  </>
                )}
              </Button>
            </div>
          </form>
        )}
      </Dialog>

      {/* Pending Scrutiny Review Dialog */}
      <Dialog
        open={reviewDialogOpen}
        onClose={closeReviewDialog}
        title="Question Paper Scrutiny Review"
        description="Inspect paper details, download the document, and manage scrutiny assignment or review."
        className="max-w-xl"
      >
        {selectedPaperForReview && (
          <div className="space-y-4">
            {/* Paper Details */}
            <div className="rounded-md bg-gray-50 border border-gray-200 p-4 text-sm space-y-2">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="font-semibold text-gray-900">
                    {selectedPaperForReview.course_code} — {selectedPaperForReview.course_name}
                  </div>
                  <div className="text-gray-600">{selectedPaperForReview.examination_name}</div>
                </div>
                {renderStatusBadge(selectedPaperForReview.status)}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2 border-t border-gray-200 text-xs text-gray-600">
                <div>
                  <span className="font-medium text-gray-700">Uploaded By:</span>{' '}
                  {selectedPaperForReview.faculty_name} ({selectedPaperForReview.faculty_user_id})
                </div>
                <div>
                  <span className="font-medium text-gray-700">Submitted:</span>{' '}
                  {formatDateTime(selectedPaperForReview.submission_date)}
                </div>
                <div>
                  <span className="font-medium text-gray-700">File:</span>{' '}
                  {selectedPaperForReview.file_name} (
                  {formatFileSize(selectedPaperForReview.file_size)})
                </div>
                <div>
                  <span className="font-medium text-gray-700">Assigned Reviewer:</span>{' '}
                  {selectedPaperForReview.reviewer_name || 'Not assigned'}
                </div>
              </div>

              {selectedPaperForReview.review_comments && (
                <div className="pt-2 border-t border-gray-200 text-xs text-gray-700">
                  <span className="font-medium">Review Comments:</span>{' '}
                  {selectedPaperForReview.review_comments}
                </div>
              )}

              <div className="pt-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => handleDownloadPaper(selectedPaperForReview)}
                  disabled={downloadingId === selectedPaperForReview.id}
                >
                  {downloadingId === selectedPaperForReview.id ? (
                    <Spinner className="h-3.5 w-3.5 mr-1.5" />
                  ) : (
                    <Download className="h-3.5 w-3.5 mr-1.5" />
                  )}
                  Download Question Paper
                </Button>
              </div>
            </div>

            {reviewError && (
              <Alert variant="destructive" className="flex items-start gap-2">
                <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
                <span>{reviewError}</span>
              </Alert>
            )}

            {/* Admin Assignment / Reassignment Section */}
            <div className="space-y-3 border-t border-gray-200 pt-4">
              <div>
                <h4 className="text-sm font-semibold text-gray-900">
                  Assign / Reassign Scrutiny Reviewer
                </h4>
                <p className="text-xs text-gray-500">
                  Assign an active faculty member to review and approve or reject this paper.
                </p>
              </div>

              {facultyLoading ? (
                <div className="flex items-center gap-2 text-sm text-gray-500 py-1">
                  <Spinner className="h-4 w-4" />
                  Loading faculty members...
                </div>
              ) : (
                <div className="flex flex-col sm:flex-row gap-2">
                  <div className="flex-1">
                    <Select
                      aria-label="Select scrutiny reviewer"
                      value={reviewReviewerId}
                      onChange={(e) => {
                        setReviewReviewerId(e.target.value);
                        if (reviewError) setReviewError(null);
                      }}
                      options={reviewDialogReviewerOptions}
                      placeholder="Select a faculty reviewer..."
                      disabled={reviewSubmitting || reviewDialogReviewerOptions.length === 0}
                    />
                  </div>
                  <Button
                    type="button"
                    onClick={handleAssignFromReviewDialog}
                    disabled={reviewSubmitting || !reviewReviewerId}
                  >
                    {reviewSubmitting ? (
                      <Spinner className="h-4 w-4 mr-1.5 border-white" />
                    ) : (
                      <UserCheck className="h-4 w-4 mr-1.5" />
                    )}
                    {selectedPaperForReview.reviewed_by ? 'Reassign' : 'Assign'}
                  </Button>
                </div>
              )}
            </div>

            {/* Faculty Scrutiny Submission Form (for assigned faculty reviewer) */}
            {user?.role === 'faculty' && (
              <form
                onSubmit={handleSubmitScrutinyReview}
                className="space-y-3 border-t border-gray-200 pt-4"
              >
                <div className="space-y-2">
                  <Label htmlFor="review-decision">Scrutiny Decision</Label>
                  <Select
                    id="review-decision"
                    value={reviewStatus}
                    onChange={(e) =>
                      setReviewStatus(e.target.value === 'rejected' ? 'rejected' : 'approved')
                    }
                    options={REVIEW_DECISION_OPTIONS}
                    disabled={reviewSubmitting}
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="review-comments">Review Comments</Label>
                  <Textarea
                    id="review-comments"
                    value={reviewComments}
                    onChange={(e) => setReviewComments(e.target.value)}
                    placeholder="Add scrutiny feedback or observations..."
                    rows={3}
                    disabled={reviewSubmitting}
                  />
                </div>

                <div className="flex justify-end gap-2">
                  <Button
                    type="submit"
                    variant={reviewStatus === 'rejected' ? 'destructive' : 'default'}
                    disabled={reviewSubmitting}
                  >
                    {reviewSubmitting ? (
                      <Spinner className="h-4 w-4 mr-2 border-white" />
                    ) : reviewStatus === 'approved' ? (
                      <CheckCircle2 className="h-4 w-4 mr-2" />
                    ) : (
                      <XCircle className="h-4 w-4 mr-2" />
                    )}
                    Submit Review
                  </Button>
                </div>
              </form>
            )}

            {user?.role === 'admin' && (
              <Alert variant="default" className="text-xs">
                Final approval or rejection is submitted by the assigned faculty reviewer once
                assigned.
              </Alert>
            )}

            <div className="flex justify-end pt-2 border-t border-gray-200">
              <Button
                type="button"
                variant="outline"
                onClick={closeReviewDialog}
                disabled={reviewSubmitting}
              >
                Close
              </Button>
            </div>
          </div>
        )}
      </Dialog>
    </div>
  );
}
