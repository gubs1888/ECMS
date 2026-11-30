import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  GraduationCap,
  Download,
  FilePlus,
  RefreshCw,
  Calendar,
  AlertCircle,
  CheckCircle2,
  BookOpen,
  Award,
  FileCheck2,
} from 'lucide-react';
import {
  Button,
  Card,
  CardHeader,
  CardTitle,
  CardContent,
  CardDescription,
  Badge,
  Alert,
  Spinner,
  LoadingPage,
  EmptyState,
  useToast,
  SearchInput,
  StatCard,
} from '@/components/ui';
import api from '@/lib/api';
import { useAuth } from '@/contexts/AuthContext';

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
  status: 'generated' | 'published' | 'withheld';
  published_date: string | null;
  created_at?: string;
  updated_at?: string;
  course_code: string;
  course_name: string;
  credits: number;
  examination_name: string;
  student_name: string;
  student_user_id: string;
  student_code: string | null;
}

interface ExaminationInfo {
  id: number;
  name: string;
  status: string;
  start_date: string | null;
  end_date: string | null;
  examination_type_name?: string | null;
  academic_session_name?: string | null;
  semester_name?: string | null;
  department_name?: string | null;
}

interface GradeCardRecord {
  id: number;
  grade_card_number: string;
  student_id: number;
  examination_id: number;
  pdf_path: string | null;
  generated_date: string;
  created_at?: string;
}

interface NotificationItem {
  id: number;
  user_id: number;
  title: string;
  message: string;
  type: string;
  is_read: number;
  link: string | null;
  created_at: string;
}

interface ExamGradeCardGroup {
  examination_id: number;
  examination_name: string;
  start_date: string | null;
  end_date: string | null;
  published_date: string | null;
  examination_type_name: string | null;
  academic_session_name: string | null;
  semester_name: string | null;
  results: ResultEntry[];
  totalMarksObtained: number;
  totalMaxMarks: number;
  overallPercentage: number;
  sgpa: string | null;
  hasFailed: boolean;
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

interface AxiosErrorShape {
  response?: {
    status?: number;
    data?: ApiErrorPayload | Blob;
  };
  message?: string;
}

function formatErrorPayload(data: ApiErrorPayload | undefined): string | null {
  if (!data) return null;
  if (Array.isArray(data.errors) && data.errors.length > 0) {
    return data.errors
      .map((item) => (item.field ? `${item.field}: ${item.message}` : item.message))
      .join(', ');
  }
  if (data.error) return data.error;
  if (data.message) return data.message;
  return null;
}

function extractApiError(err: unknown, fallback: string): string {
  const axiosErr = err as AxiosErrorShape;
  const data = axiosErr?.response?.data;
  if (data && !(data instanceof Blob)) {
    const formatted = formatErrorPayload(data);
    if (formatted) return formatted;
  }
  if (axiosErr?.message) return axiosErr.message;
  return fallback;
}

async function extractBlobApiError(err: unknown, fallback: string): Promise<string> {
  const axiosErr = err as AxiosErrorShape;
  const data = axiosErr?.response?.data;
  if (data instanceof Blob) {
    try {
      const text = await data.text();
      const parsed = JSON.parse(text) as ApiErrorPayload;
      const formatted = formatErrorPayload(parsed);
      if (formatted) return formatted;
    } catch {
      // Ignore parse errors and fall back to generic message
    }
  }
  return extractApiError(err, fallback);
}

function formatDate(dateStr?: string | null): string {
  if (!dateStr) return 'N/A';
  const parsed = new Date(dateStr);
  if (Number.isNaN(parsed.getTime())) return String(dateStr);
  return parsed.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

function formatExamDateRange(
  startDate?: string | null,
  endDate?: string | null,
  publishedDate?: string | null
): string {
  if (startDate && endDate) {
    if (startDate === endDate) return formatDate(startDate);
    return `${formatDate(startDate)} – ${formatDate(endDate)}`;
  }
  if (startDate) return formatDate(startDate);
  if (endDate) return formatDate(endDate);
  if (publishedDate) return `Published ${formatDate(publishedDate)}`;
  return 'Date not specified';
}

function parseGradeCardsFromNotifications(
  notifications: NotificationItem[],
  studentId: number
): Record<number, GradeCardRecord> {
  const map: Record<number, GradeCardRecord> = {};
  const linkPattern = /\/api\/marks\/grade-card\/(\d+)\/download$/;
  const numberPattern = /\((GC-(\d+)-\d+-\d+)\)/;

  for (const notif of notifications) {
    if (!notif.link) continue;
    const linkMatch = linkPattern.exec(notif.link.trim());
    const numberMatch = numberPattern.exec(notif.message || '');
    if (!linkMatch || !numberMatch) continue;

    const gradeCardId = Number(linkMatch[1]);
    const gradeCardNumber = numberMatch[1];
    const examinationId = Number(numberMatch[2]);

    if (!Number.isFinite(gradeCardId) || !Number.isFinite(examinationId)) continue;

    if (!map[examinationId]) {
      map[examinationId] = {
        id: gradeCardId,
        grade_card_number: gradeCardNumber,
        student_id: studentId,
        examination_id: examinationId,
        pdf_path: null,
        generated_date: notif.created_at,
      };
    }
  }

  return map;
}

export default function GradeCardsPage() {
  const { user, token } = useAuth();
  const { toast } = useToast();

  const [results, setResults] = useState<ResultEntry[]>([]);
  const [examinations, setExaminations] = useState<ExaminationInfo[]>([]);
  const [gradeCards, setGradeCards] = useState<Record<number, GradeCardRecord>>({});
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [generatingExamId, setGeneratingExamId] = useState<number | null>(null);
  const [downloadingCardId, setDownloadingCardId] = useState<number | null>(null);

  const storageKey = user?.id ? `ecms_grade_cards_${user.id}` : null;

  const saveGradeCardToCache = useCallback(
    (card: GradeCardRecord) => {
      if (!storageKey) return;
      try {
        const raw = localStorage.getItem(storageKey);
        const existing: Record<number, GradeCardRecord> = raw ? JSON.parse(raw) : {};
        existing[card.examination_id] = card;
        localStorage.setItem(storageKey, JSON.stringify(existing));
      } catch {
        // Ignore storage errors
      }
    },
    [storageKey]
  );

  const removeGradeCardFromCache = useCallback(
    (examinationId: number) => {
      if (!storageKey) return;
      try {
        const raw = localStorage.getItem(storageKey);
        if (!raw) return;
        const existing: Record<number, GradeCardRecord> = JSON.parse(raw);
        delete existing[examinationId];
        localStorage.setItem(storageKey, JSON.stringify(existing));
      } catch {
        // Ignore storage errors
      }
    },
    [storageKey]
  );

  const fetchData = useCallback(async () => {
    if (!token) {
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    setActionError(null);

    try {
      const [resultsRes, examsRes, notifRes] = await Promise.allSettled([
        api.get<{ results: ResultEntry[]; count: number }>('/marks/results'),
        api.get<{ examinations: ExaminationInfo[] }>('/examinations'),
        api.get<{ notifications: NotificationItem[] }>('/notifications', {
          params: { limit: 100 },
        }),
      ]);

      if (resultsRes.status === 'rejected') {
        throw resultsRes.reason;
      }

      const fetchedResults = Array.isArray(resultsRes.value.data?.results)
        ? resultsRes.value.data.results
        : [];
      setResults(fetchedResults);

      if (examsRes.status === 'fulfilled') {
        const fetchedExams = Array.isArray(examsRes.value.data?.examinations)
          ? examsRes.value.data.examinations
          : [];
        setExaminations(fetchedExams);
      }

      const resolvedCards: Record<number, GradeCardRecord> = {};

      if (storageKey) {
        try {
          const cachedRaw = localStorage.getItem(storageKey);
          if (cachedRaw) {
            const parsed = JSON.parse(cachedRaw) as Record<number, GradeCardRecord>;
            Object.assign(resolvedCards, parsed);
          }
        } catch {
          // Ignore malformed cache
        }
      }

      if (notifRes.status === 'fulfilled' && user?.id) {
        const fetchedNotifs = Array.isArray(notifRes.value.data?.notifications)
          ? notifRes.value.data.notifications
          : [];
        const notifCards = parseGradeCardsFromNotifications(fetchedNotifs, user.id);
        Object.assign(resolvedCards, notifCards);
      }

      setGradeCards(resolvedCards);
    } catch (err) {
      setError(extractApiError(err, 'Failed to load published results for grade cards.'));
    } finally {
      setLoading(false);
    }
  }, [token, storageKey, user?.id]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const examGroups = useMemo<ExamGradeCardGroup[]>(() => {
    const examMetaById = new Map<number, ExaminationInfo>();
    for (const exam of examinations) {
      examMetaById.set(exam.id, exam);
    }

    const grouped = new Map<number, ResultEntry[]>();
    for (const row of results) {
      if (row.status !== 'published') continue;
      const list = grouped.get(row.examination_id) || [];
      list.push(row);
      grouped.set(row.examination_id, list);
    }

    const groups: ExamGradeCardGroup[] = [];
    for (const [examinationId, examResults] of grouped.entries()) {
      const meta = examMetaById.get(examinationId);
      let totalMarksObtained = 0;
      let totalMaxMarks = 0;
      let totalCredits = 0;
      let weightedGradePoints = 0;
      let simpleGradePointSum = 0;
      let gradePointCount = 0;
      let hasFailed = false;
      let latestPublishedDate: string | null = null;

      for (const r of examResults) {
        totalMarksObtained += Number(r.marks_obtained || 0);
        totalMaxMarks += Number(r.max_marks || 0);

        const credits = Number(r.credits || 0);
        if (credits > 0 && r.grade_point !== null && r.grade_point !== undefined) {
          totalCredits += credits;
          weightedGradePoints += Number(r.grade_point) * credits;
        }
        if (r.grade_point !== null && r.grade_point !== undefined) {
          simpleGradePointSum += Number(r.grade_point);
          gradePointCount += 1;
        }
        if (r.grade === 'F') {
          hasFailed = true;
        }
        if (r.published_date && (!latestPublishedDate || r.published_date > latestPublishedDate)) {
          latestPublishedDate = r.published_date;
        }
      }

      const overallPercentage =
        totalMaxMarks > 0 ? Number(((totalMarksObtained / totalMaxMarks) * 100).toFixed(2)) : 0;

      let sgpa: string | null = null;
      if (totalCredits > 0) {
        sgpa = (weightedGradePoints / totalCredits).toFixed(2);
      } else if (gradePointCount > 0) {
        sgpa = (simpleGradePointSum / gradePointCount).toFixed(2);
      }

      groups.push({
        examination_id: examinationId,
        examination_name: meta?.name || examResults[0]?.examination_name || `Examination #${examinationId}`,
        start_date: meta?.start_date || null,
        end_date: meta?.end_date || null,
        published_date: latestPublishedDate,
        examination_type_name: meta?.examination_type_name || null,
        academic_session_name: meta?.academic_session_name || null,
        semester_name: meta?.semester_name || null,
        results: examResults,
        totalMarksObtained: Number(totalMarksObtained.toFixed(2)),
        totalMaxMarks: Number(totalMaxMarks.toFixed(2)),
        overallPercentage,
        sgpa,
        hasFailed,
      });
    }

    return groups.sort((a, b) => b.examination_id - a.examination_id);
  }, [results, examinations]);

  const filteredExamGroups = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    if (!query) return examGroups;
    return examGroups.filter(
      (group) =>
        group.examination_name.toLowerCase().includes(query) ||
        (group.academic_session_name && group.academic_session_name.toLowerCase().includes(query)) ||
        (group.semester_name && group.semester_name.toLowerCase().includes(query)) ||
        (group.examination_type_name && group.examination_type_name.toLowerCase().includes(query)) ||
        group.results.some(
          (r) =>
            r.course_code.toLowerCase().includes(query) ||
            r.course_name.toLowerCase().includes(query)
        )
    );
  }, [examGroups, searchQuery]);

  const generatedCardsCount = useMemo(() => {
    return examGroups.filter((g) => Boolean(gradeCards[g.examination_id])).length;
  }, [examGroups, gradeCards]);

  const handleGenerateGradeCard = async (examinationId: number, examinationName: string) => {
    setGeneratingExamId(examinationId);
    setActionError(null);

    try {
      const res = await api.post<{ message?: string; grade_card: GradeCardRecord }>(
        '/marks/grade-card/generate',
        { examination_id: examinationId }
      );

      const generatedCard = res.data?.grade_card;
      if (generatedCard) {
        setGradeCards((prev) => ({
          ...prev,
          [examinationId]: generatedCard,
        }));
        saveGradeCardToCache(generatedCard);
      }

      toast({
        title: 'Grade Card Generated',
        description:
          res.data?.message || `Grade card for ${examinationName} is now ready for download.`,
        variant: 'success',
      });
    } catch (err) {
      const msg = extractApiError(err, 'Failed to generate grade card.');
      setActionError(msg);
      toast({
        title: 'Generation Failed',
        description: msg,
        variant: 'destructive',
      });
    } finally {
      setGeneratingExamId(null);
    }
  };

  const handleDownloadGradeCard = async (
    gradeCardId: number,
    examinationId: number,
    examinationName: string
  ) => {
    setDownloadingCardId(gradeCardId);
    setActionError(null);

    try {
      await api
        .get('/marks/grade-card/' + gradeCardId + '/download', { responseType: 'blob' })
        .then((res) => {
          const url = URL.createObjectURL(new Blob([res.data], { type: 'application/pdf' }));
          const a = document.createElement('a');
          a.href = url;
          a.download = 'GradeCard.pdf';
          document.body.appendChild(a);
          a.click();
          document.body.removeChild(a);
          setTimeout(() => URL.revokeObjectURL(url), 1000);
        });

      toast({
        title: 'Download Started',
        description: `Downloading grade card PDF for ${examinationName}.`,
        variant: 'success',
      });
    } catch (err) {
      const axiosErr = err as AxiosErrorShape;
      if (axiosErr?.response?.status === 404) {
        setGradeCards((prev) => {
          const updated = { ...prev };
          delete updated[examinationId];
          return updated;
        });
        removeGradeCardFromCache(examinationId);
      }
      const msg = await extractBlobApiError(err, 'Failed to download grade card PDF.');
      setActionError(msg);
      toast({
        title: 'Download Failed',
        description: msg,
        variant: 'destructive',
      });
    } finally {
      setDownloadingCardId(null);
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
          <h1 className="text-2xl font-bold tracking-tight text-gray-900">Grade Cards</h1>
          <p className="text-sm text-gray-500 mt-1">
            Generate and download official grade cards for examinations with published results.
          </p>
        </div>
        <Button variant="outline" onClick={fetchData} disabled={loading}>
          <RefreshCw className="h-4 w-4 mr-2" />
          Refresh
        </Button>
      </div>

      {/* Summary Stats */}
      {examGroups.length > 0 && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <StatCard
            title="Published Examinations"
            value={examGroups.length}
            icon={<Award className="h-8 w-8 text-blue-600" />}
            description="Exams eligible for grade cards"
          />
          <StatCard
            title="Generated Grade Cards"
            value={generatedCardsCount}
            icon={<FileCheck2 className="h-8 w-8 text-green-600" />}
            description="Ready for PDF download"
          />
          <StatCard
            title="Published Subjects"
            value={results.filter((r) => r.status === 'published').length}
            icon={<BookOpen className="h-8 w-8 text-indigo-600" />}
            description="Total evaluated course results"
          />
        </div>
      )}

      {/* Load / Action Errors */}
      {error && (
        <Alert variant="destructive">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
            <Button variant="outline" size="sm" onClick={fetchData}>
              Retry
            </Button>
          </div>
        </Alert>
      )}

      {actionError && (
        <Alert variant="destructive">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{actionError}</span>
          </div>
        </Alert>
      )}

      {/* Empty State when no published results */}
      {!error && examGroups.length === 0 ? (
        <Card>
          <CardContent className="p-6">
            <EmptyState
              icon={<GraduationCap className="h-12 w-12" />}
              title="No Published Results Available"
              description="Grade cards become available once your examination results have been published by the examination cell."
              action={
                <Button variant="outline" onClick={fetchData}>
                  <RefreshCw className="h-4 w-4 mr-2" />
                  Check Again
                </Button>
              }
            />
          </CardContent>
        </Card>
      ) : null}

      {/* Search & Exam Cards */}
      {examGroups.length > 0 && (
        <>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="w-full sm:max-w-sm">
              <SearchInput
                value={searchQuery}
                onChange={setSearchQuery}
                placeholder="Search by examination, session, or course..."
              />
            </div>
            <p className="text-sm text-gray-500">
              Showing {filteredExamGroups.length} of {examGroups.length} examination
              {examGroups.length === 1 ? '' : 's'}
            </p>
          </div>

          {filteredExamGroups.length === 0 ? (
            <Card>
              <CardContent className="p-6">
                <EmptyState
                  icon={<GraduationCap className="h-10 w-10" />}
                  title="No Matching Examinations"
                  description="Try adjusting your search query to find a specific examination."
                  action={
                    <Button variant="outline" onClick={() => setSearchQuery('')}>
                      Clear Search
                    </Button>
                  }
                />
              </CardContent>
            </Card>
          ) : (
            <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
              {filteredExamGroups.map((exam) => {
                const gradeCard = gradeCards[exam.examination_id];
                const isGenerating = generatingExamId === exam.examination_id;
                const isDownloading = Boolean(gradeCard && downloadingCardId === gradeCard.id);

                return (
                  <Card key={exam.examination_id} className="flex flex-col justify-between">
                    <CardHeader className="pb-4">
                      <div className="flex items-start justify-between gap-3">
                        <div className="space-y-1">
                          <CardTitle className="text-lg text-gray-900">
                            {exam.examination_name}
                          </CardTitle>
                          <CardDescription className="flex items-center gap-1.5">
                            <Calendar className="h-3.5 w-3.5 shrink-0" />
                            <span>
                              {formatExamDateRange(
                                exam.start_date,
                                exam.end_date,
                                exam.published_date
                              )}
                            </span>
                          </CardDescription>
                        </div>
                        {gradeCard ? (
                          <Badge variant="success" className="shrink-0">
                            <CheckCircle2 className="h-3 w-3 mr-1" />
                            Generated
                          </Badge>
                        ) : (
                          <Badge variant="secondary" className="shrink-0">
                            Not Generated
                          </Badge>
                        )}
                      </div>

                      {(exam.academic_session_name ||
                        exam.semester_name ||
                        exam.examination_type_name) && (
                        <div className="flex flex-wrap gap-1.5 pt-2">
                          {exam.examination_type_name && (
                            <Badge variant="outline">{exam.examination_type_name}</Badge>
                          )}
                          {exam.academic_session_name && (
                            <Badge variant="outline">{exam.academic_session_name}</Badge>
                          )}
                          {exam.semester_name && (
                            <Badge variant="outline">{exam.semester_name}</Badge>
                          )}
                        </div>
                      )}
                    </CardHeader>

                    <CardContent className="space-y-4">
                      {/* Summary metrics from published results */}
                      <div className="grid grid-cols-3 gap-3 rounded-lg bg-gray-50 p-3 border border-gray-100">
                        <div>
                          <p className="text-xs text-gray-500">Courses</p>
                          <p className="text-sm font-semibold text-gray-900">
                            {exam.results.length}
                          </p>
                        </div>
                        <div>
                          <p className="text-xs text-gray-500">Score</p>
                          <p className="text-sm font-semibold text-gray-900">
                            {exam.totalMarksObtained} / {exam.totalMaxMarks} (
                            {exam.overallPercentage}%)
                          </p>
                        </div>
                        <div>
                          <p className="text-xs text-gray-500">SGPA / Status</p>
                          <div className="flex items-center gap-1.5 mt-0.5">
                            <span className="text-sm font-semibold text-gray-900">
                              {exam.sgpa ?? 'N/A'}
                            </span>
                            <Badge variant={exam.hasFailed ? 'destructive' : 'success'}>
                              {exam.hasFailed ? 'FAIL' : 'PASS'}
                            </Badge>
                          </div>
                        </div>
                      </div>

                      {/* Course grades summary */}
                      <div className="space-y-1.5">
                        <p className="text-xs font-medium uppercase tracking-wider text-gray-500">
                          Published Courses
                        </p>
                        <div className="divide-y divide-gray-100 rounded-md border border-gray-200">
                          {exam.results.map((courseResult) => (
                            <div
                              key={courseResult.id}
                              className="flex items-center justify-between px-3 py-2 text-sm"
                            >
                              <div className="min-w-0 pr-2">
                                <span className="font-medium text-gray-900">
                                  {courseResult.course_code}
                                </span>
                                <span className="text-gray-500 ml-1.5 truncate">
                                  {courseResult.course_name}
                                </span>
                              </div>
                              <div className="flex items-center gap-2 shrink-0">
                                <span className="text-xs text-gray-600">
                                  {courseResult.marks_obtained}/{courseResult.max_marks}
                                </span>
                                {courseResult.grade && (
                                  <Badge
                                    variant={
                                      courseResult.grade === 'F' ? 'destructive' : 'default'
                                    }
                                  >
                                    {courseResult.grade}
                                  </Badge>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>

                      {gradeCard && (
                        <div className="rounded-md bg-blue-50 px-3 py-2 text-xs text-blue-900 flex flex-wrap items-center justify-between gap-2">
                          <span>
                            Grade Card No:{' '}
                            <strong className="font-semibold">{gradeCard.grade_card_number}</strong>
                          </span>
                          {gradeCard.generated_date && (
                            <span className="text-blue-700">
                              Generated {formatDate(gradeCard.generated_date)}
                            </span>
                          )}
                        </div>
                      )}

                      {/* Action Buttons */}
                      <div className="flex flex-wrap items-center gap-2 pt-2">
                        {gradeCard ? (
                          <>
                            <Button
                              className="flex-1"
                              onClick={() =>
                                handleDownloadGradeCard(
                                  gradeCard.id,
                                  exam.examination_id,
                                  exam.examination_name
                                )
                              }
                              disabled={isDownloading || isGenerating}
                            >
                              {isDownloading ? (
                                <>
                                  <Spinner className="h-4 w-4 mr-2 border-white" />
                                  Downloading...
                                </>
                              ) : (
                                <>
                                  <Download className="h-4 w-4 mr-2" />
                                  Download Grade Card
                                </>
                              )}
                            </Button>
                            <Button
                              variant="outline"
                              onClick={() =>
                                handleGenerateGradeCard(
                                  exam.examination_id,
                                  exam.examination_name
                                )
                              }
                              disabled={isGenerating || isDownloading}
                              title="Regenerate grade card PDF"
                            >
                              {isGenerating ? (
                                <Spinner className="h-4 w-4" />
                              ) : (
                                <RefreshCw className="h-4 w-4" />
                              )}
                            </Button>
                          </>
                        ) : (
                          <Button
                            className="w-full"
                            onClick={() =>
                              handleGenerateGradeCard(exam.examination_id, exam.examination_name)
                            }
                            disabled={isGenerating}
                          >
                            {isGenerating ? (
                              <>
                                <Spinner className="h-4 w-4 mr-2 border-white" />
                                Generating Grade Card...
                              </>
                            ) : (
                              <>
                                <FilePlus className="h-4 w-4 mr-2" />
                                Generate Grade Card
                              </>
                            )}
                          </Button>
                        )}
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          )}
        </>
      )}
    </div>
  );
}
