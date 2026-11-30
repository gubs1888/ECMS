import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  Award,
  AlertCircle,
  Calendar,
  BookOpen,
  RefreshCw,
  GraduationCap,
  TrendingUp,
  CheckCircle2,
  FileText,
} from 'lucide-react';
import {
  Button,
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
  Badge,
  Select,
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
  Alert,
  Spinner,
  LoadingPage,
  EmptyState,
  StatCard,
  useToast,
} from '@/components/ui';
import api from '@/lib/api';
import { useAuth } from '@/contexts/AuthContext';

interface StudentResult {
  id: number;
  examination_id: number;
  student_id: number;
  course_id: number;
  marks_obtained: number;
  max_marks: number;
  percentage: number;
  grade: string | null;
  grade_point: number | null;
  status: 'generated' | 'published' | 'withheld';
  published_date: string | null;
  created_at?: string;
  updated_at?: string;
  course_code: string;
  course_name: string;
  credits?: number | null;
  examination_name: string;
  student_name?: string;
  student_user_id?: string;
  student_code?: string | null;
}

interface ResultsApiResponse {
  results: StudentResult[];
  count?: number;
}

interface ExaminationMeta {
  id: number;
  name: string;
  start_date: string | null;
  end_date: string | null;
  examination_type_name?: string | null;
  academic_session_name?: string | null;
  semester_name?: string | null;
  status?: string;
}

interface ExaminationsApiResponse {
  examinations: ExaminationMeta[];
}

interface ExamResultGroup {
  examinationId: number;
  examinationName: string;
  examDateLabel: string | null;
  publishedDateLabel: string | null;
  academicSessionName: string | null;
  semesterName: string | null;
  examinationTypeName: string | null;
  items: StudentResult[];
  totalMaxMarks: number;
  totalMarksObtained: number;
  overallPercentage: number;
  averageGradePoint: number | null;
  passedCount: number;
  failedCount: number;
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

function formatDate(dateString: string | null | undefined): string | null {
  if (!dateString) return null;
  const normalized = dateString.includes('T') ? dateString : dateString.replace(' ', 'T');
  const parsed = new Date(normalized);
  if (Number.isNaN(parsed.getTime())) {
    return dateString;
  }
  return parsed.toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

function formatExamDateRange(startDate?: string | null, endDate?: string | null): string | null {
  const formattedStart = formatDate(startDate);
  const formattedEnd = formatDate(endDate);
  if (formattedStart && formattedEnd && formattedStart !== formattedEnd) {
    return `${formattedStart} – ${formattedEnd}`;
  }
  return formattedStart || formattedEnd || null;
}

type BadgeVariant = 'default' | 'secondary' | 'destructive' | 'outline' | 'success' | 'warning';

function getGradeBadgeStyle(grade: string | null): {
  variant: BadgeVariant;
  className?: string;
} {
  if (!grade) {
    return { variant: 'secondary' };
  }

  const upper = grade.trim().toUpperCase();

  if (upper === 'O' || upper === 'A+') {
    return {
      variant: 'success',
      className: 'bg-emerald-100 text-emerald-800 border border-emerald-200',
    };
  }
  if (upper === 'A') {
    return {
      variant: 'success',
      className: 'bg-green-100 text-green-800 border border-green-200',
    };
  }
  if (upper === 'B+' || upper === 'B') {
    return {
      variant: 'default',
      className: 'bg-blue-100 text-blue-800 border border-blue-200',
    };
  }
  if (upper === 'C' || upper === 'D' || upper === 'P') {
    return {
      variant: 'warning',
      className: 'bg-amber-100 text-amber-800 border border-amber-200',
    };
  }
  if (upper === 'F' || upper === 'FAIL' || upper === 'AB' || upper === 'ABSENT') {
    return {
      variant: 'destructive',
      className: 'bg-red-100 text-red-800 border border-red-200',
    };
  }

  return { variant: 'secondary' };
}

function isFailingGrade(grade: string | null): boolean {
  if (!grade) return false;
  const upper = grade.trim().toUpperCase();
  return upper === 'F' || upper === 'FAIL' || upper === 'AB' || upper === 'ABSENT';
}

export default function ResultsPage() {
  const { user } = useAuth();
  const { toast } = useToast();

  const [results, setResults] = useState<StudentResult[]>([]);
  const [examinationsMap, setExaminationsMap] = useState<Record<number, ExaminationMeta>>({});
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedExamId, setSelectedExamId] = useState<string>('');

  const fetchResults = useCallback(
    async (isRefresh = false) => {
      if (isRefresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setError(null);

      try {
        const [resultsRes, examsRes] = await Promise.allSettled([
          api.get<ResultsApiResponse>('/marks/results'),
          api.get<ExaminationsApiResponse>('/examinations'),
        ]);

        if (resultsRes.status === 'rejected') {
          throw resultsRes.reason;
        }

        const fetchedResults = Array.isArray(resultsRes.value.data?.results)
          ? resultsRes.value.data.results
          : [];
        setResults(fetchedResults);

        if (examsRes.status === 'fulfilled' && Array.isArray(examsRes.value.data?.examinations)) {
          const map: Record<number, ExaminationMeta> = {};
          for (const exam of examsRes.value.data.examinations) {
            map[exam.id] = exam;
          }
          setExaminationsMap(map);
        }
      } catch (err: unknown) {
        const message = extractApiError(err, 'Failed to load your examination results.');
        setError(message);
        if (isRefresh) {
          toast({
            title: 'Refresh Failed',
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

  useEffect(() => {
    fetchResults(false);
  }, [fetchResults]);

  const examGroups = useMemo<ExamResultGroup[]>(() => {
    const grouped = new Map<number, StudentResult[]>();

    for (const item of results) {
      const existing = grouped.get(item.examination_id);
      if (existing) {
        existing.push(item);
      } else {
        grouped.set(item.examination_id, [item]);
      }
    }

    const groups: ExamResultGroup[] = [];

    grouped.forEach((items, examinationId) => {
      const first = items[0];
      const examMeta = examinationsMap[examinationId];

      let totalMaxMarks = 0;
      let totalMarksObtained = 0;
      let weightedGpSum = 0;
      let totalCredits = 0;
      let simpleGpSum = 0;
      let gpCount = 0;
      let passedCount = 0;
      let failedCount = 0;
      let latestPublishedDate: string | null = null;

      for (const row of items) {
        const maxMarks = Number(row.max_marks) || 0;
        const obtained = Number(row.marks_obtained) || 0;
        totalMaxMarks += maxMarks;
        totalMarksObtained += obtained;

        if (row.grade_point !== null && row.grade_point !== undefined) {
          const gp = Number(row.grade_point);
          if (Number.isFinite(gp)) {
            simpleGpSum += gp;
            gpCount += 1;
            const credits = Number(row.credits) || 0;
            if (credits > 0) {
              weightedGpSum += gp * credits;
              totalCredits += credits;
            }
          }
        }

        if (isFailingGrade(row.grade)) {
          failedCount += 1;
        } else if (row.grade) {
          passedCount += 1;
        }

        if (row.published_date) {
          if (!latestPublishedDate || row.published_date > latestPublishedDate) {
            latestPublishedDate = row.published_date;
          }
        }
      }

      const overallPercentage =
        totalMaxMarks > 0 ? Number(((totalMarksObtained / totalMaxMarks) * 100).toFixed(2)) : 0;

      let averageGradePoint: number | null = null;
      if (totalCredits > 0) {
        averageGradePoint = Number((weightedGpSum / totalCredits).toFixed(2));
      } else if (gpCount > 0) {
        averageGradePoint = Number((simpleGpSum / gpCount).toFixed(2));
      }

      groups.push({
        examinationId,
        examinationName: examMeta?.name || first.examination_name,
        examDateLabel: formatExamDateRange(examMeta?.start_date, examMeta?.end_date),
        publishedDateLabel: formatDate(latestPublishedDate),
        academicSessionName: examMeta?.academic_session_name || null,
        semesterName: examMeta?.semester_name || null,
        examinationTypeName: examMeta?.examination_type_name || null,
        items,
        totalMaxMarks: Number(totalMaxMarks.toFixed(2)),
        totalMarksObtained: Number(totalMarksObtained.toFixed(2)),
        overallPercentage,
        averageGradePoint,
        passedCount,
        failedCount,
      });
    });

    return groups;
  }, [results, examinationsMap]);

  const examFilterOptions = useMemo(
    () =>
      examGroups.map((group) => ({
        value: String(group.examinationId),
        label: group.examinationName,
      })),
    [examGroups]
  );

  const visibleGroups = useMemo(() => {
    if (!selectedExamId) return examGroups;
    return examGroups.filter((g) => String(g.examinationId) === selectedExamId);
  }, [examGroups, selectedExamId]);

  const overallStats = useMemo(() => {
    let totalMax = 0;
    let totalObtained = 0;
    let gpSum = 0;
    let gpCount = 0;

    for (const r of results) {
      totalMax += Number(r.max_marks) || 0;
      totalObtained += Number(r.marks_obtained) || 0;
      if (r.grade_point !== null && r.grade_point !== undefined) {
        const gp = Number(r.grade_point);
        if (Number.isFinite(gp)) {
          gpSum += gp;
          gpCount += 1;
        }
      }
    }

    const overallPercentage =
      totalMax > 0 ? `${((totalObtained / totalMax) * 100).toFixed(2)}%` : '0.00%';
    const avgGradePoint = gpCount > 0 ? (gpSum / gpCount).toFixed(2) : '-';

    return {
      examsCount: examGroups.length,
      coursesCount: results.length,
      overallPercentage,
      avgGradePoint,
    };
  }, [results, examGroups.length]);

  if (loading) {
    return <LoadingPage />;
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-gray-900">My Results</h1>
          <p className="text-sm text-gray-500 mt-1">
            View your published examination marks, percentages, grades, and grade points
            {user ? ` for ${user.firstName} ${user.lastName}` : ''}.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Link to="/student/gradecards">
            <Button variant="outline" size="sm">
              <FileText className="h-4 w-4 mr-2" />
              Grade Cards
            </Button>
          </Link>
          <Button
            variant="outline"
            size="sm"
            onClick={() => fetchResults(true)}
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
      </div>

      {/* Error State */}
      {error && (
        <Alert variant="destructive" className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
          <Button variant="outline" size="sm" onClick={() => fetchResults(false)}>
            Try Again
          </Button>
        </Alert>
      )}

      {/* Empty State */}
      {!error && results.length === 0 ? (
        <Card>
          <CardContent className="p-6">
            <EmptyState
              icon={<Award className="h-12 w-12" />}
              title="No results have been published yet."
              description="Once your examination marks are verified and published by the Examination Cell, your course-wise results will appear here."
            />
          </CardContent>
        </Card>
      ) : null}

      {/* Summary Cards & Filter */}
      {!error && results.length > 0 && (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard
              title="Examinations"
              value={overallStats.examsCount}
              description="With published results"
              icon={<Calendar className="h-6 w-6" />}
            />
            <StatCard
              title="Courses Evaluated"
              value={overallStats.coursesCount}
              description="Across all published exams"
              icon={<BookOpen className="h-6 w-6" />}
            />
            <StatCard
              title="Cumulative Percentage"
              value={overallStats.overallPercentage}
              description="Total marks obtained / max"
              icon={<TrendingUp className="h-6 w-6" />}
            />
            <StatCard
              title="Average Grade Point"
              value={overallStats.avgGradePoint}
              description="Mean grade point across courses"
              icon={<GraduationCap className="h-6 w-6" />}
            />
          </div>

          {examGroups.length > 1 && (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-4 rounded-lg border border-gray-200 shadow-sm">
              <div className="text-sm font-medium text-gray-700">
                Showing {visibleGroups.length} of {examGroups.length} examination(s)
              </div>
              <div className="w-full sm:w-72">
                <Select
                  value={selectedExamId}
                  onChange={(e) => setSelectedExamId(e.target.value)}
                  options={examFilterOptions}
                  placeholder="All Examinations"
                  aria-label="Filter by examination"
                />
              </div>
            </div>
          )}

          {/* Examination Result Sections */}
          <div className="space-y-6">
            {visibleGroups.map((group) => {
              const displayDate = group.examDateLabel || group.publishedDateLabel;
              const allPassed = group.failedCount === 0 && group.passedCount > 0;

              return (
                <Card key={group.examinationId} className="overflow-hidden">
                  <CardHeader className="bg-gray-50/70 border-b border-gray-200">
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <CardTitle className="text-lg text-gray-900">
                            {group.examinationName}
                          </CardTitle>
                          {group.examinationTypeName && (
                            <Badge variant="outline">{group.examinationTypeName}</Badge>
                          )}
                          {group.items.length > 0 && (
                            <Badge variant={allPassed ? 'success' : 'destructive'}>
                              {allPassed ? (
                                <span className="inline-flex items-center gap-1">
                                  <CheckCircle2 className="h-3 w-3" />
                                  PASS
                                </span>
                              ) : group.failedCount > 0 ? (
                                'FAIL'
                              ) : (
                                'PUBLISHED'
                              )}
                            </Badge>
                          )}
                        </div>
                        <CardDescription className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs sm:text-sm text-gray-600">
                          {displayDate && (
                            <span className="inline-flex items-center gap-1.5">
                              <Calendar className="h-3.5 w-3.5 text-gray-400" />
                              {group.examDateLabel
                                ? `Exam Date: ${group.examDateLabel}`
                                : `Published: ${group.publishedDateLabel}`}
                            </span>
                          )}
                          {group.examDateLabel && group.publishedDateLabel && (
                            <span>Published: {group.publishedDateLabel}</span>
                          )}
                          {group.semesterName && <span>{group.semesterName}</span>}
                          {group.academicSessionName && <span>{group.academicSessionName}</span>}
                        </CardDescription>
                      </div>

                      <div className="flex items-center gap-4 text-sm">
                        <div className="text-right">
                          <div className="text-xs text-gray-500">Overall</div>
                          <div className="font-semibold text-gray-900">
                            {group.overallPercentage.toFixed(2)}%
                          </div>
                        </div>
                        {group.averageGradePoint !== null && (
                          <div className="text-right border-l border-gray-200 pl-4">
                            <div className="text-xs text-gray-500">Avg. Grade Point</div>
                            <div className="font-semibold text-blue-700">
                              {group.averageGradePoint.toFixed(2)}
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  </CardHeader>

                  <CardContent className="p-0">
                    <Table>
                      <TableHeader>
                        <TableRow className="bg-gray-50/40 hover:bg-gray-50/40">
                          <TableHead>Course Code</TableHead>
                          <TableHead>Course Name</TableHead>
                          <TableHead className="text-right">Max Marks</TableHead>
                          <TableHead className="text-right">Marks Obtained</TableHead>
                          <TableHead className="text-right">Percentage</TableHead>
                          <TableHead className="text-center">Grade</TableHead>
                          <TableHead className="text-right">Grade Point</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {group.items.map((item) => {
                          const gradeStyle = getGradeBadgeStyle(item.grade);
                          return (
                            <TableRow key={item.id}>
                              <TableCell className="font-mono text-xs sm:text-sm font-medium text-gray-900">
                                {item.course_code}
                              </TableCell>
                              <TableCell>
                                <div className="font-medium text-gray-900">{item.course_name}</div>
                                {item.credits ? (
                                  <div className="text-xs text-gray-500">
                                    {item.credits} {item.credits === 1 ? 'Credit' : 'Credits'}
                                  </div>
                                ) : null}
                              </TableCell>
                              <TableCell className="text-right text-gray-700">
                                {item.max_marks}
                              </TableCell>
                              <TableCell className="text-right font-medium text-gray-900">
                                {item.marks_obtained}
                              </TableCell>
                              <TableCell className="text-right text-gray-700">
                                {Number(item.percentage).toFixed(2)}%
                              </TableCell>
                              <TableCell className="text-center">
                                <Badge variant={gradeStyle.variant} className={gradeStyle.className}>
                                  {item.grade || '-'}
                                </Badge>
                              </TableCell>
                              <TableCell className="text-right font-medium text-gray-900">
                                {item.grade_point !== null && item.grade_point !== undefined
                                  ? item.grade_point
                                  : '-'}
                              </TableCell>
                            </TableRow>
                          );
                        })}

                        {group.items.length > 0 && (
                          <TableRow className="bg-gray-50 font-semibold hover:bg-gray-50 border-t-2 border-gray-200">
                            <TableCell colSpan={2} className="text-gray-900">
                              Total / Average ({group.items.length}{' '}
                              {group.items.length === 1 ? 'Course' : 'Courses'})
                            </TableCell>
                            <TableCell className="text-right text-gray-900">
                              {group.totalMaxMarks}
                            </TableCell>
                            <TableCell className="text-right text-gray-900">
                              {group.totalMarksObtained}
                            </TableCell>
                            <TableCell className="text-right text-gray-900">
                              {group.overallPercentage.toFixed(2)}%
                            </TableCell>
                            <TableCell className="text-center text-gray-500">—</TableCell>
                            <TableCell className="text-right text-blue-700">
                              {group.averageGradePoint !== null
                                ? group.averageGradePoint.toFixed(2)
                                : '-'}
                            </TableCell>
                          </TableRow>
                        )}
                      </TableBody>
                    </Table>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
