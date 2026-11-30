import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  FileText,
  Download,
  Plus,
  RefreshCw,
  AlertCircle,
  Eye,
  CheckCircle2,
  XCircle,
  Calendar,
  UserCheck,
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
  useToast,
  Pagination,
  SearchInput,
  StatCard,
} from '@/components/ui';
import api from '@/lib/api';
import { useAuth } from '@/contexts/AuthContext';

interface HallTicket {
  id: number;
  hall_ticket_number: string;
  registration_id: number;
  student_id: number;
  examination_id: number;
  issued_date: string;
  is_valid: number;
  pdf_path: string | null;
  created_at: string;
  student_name: string;
  first_name: string;
  last_name: string;
  student_user_id: string;
  student_roll_number: string | null;
  department_name: string | null;
  examination_name: string;
  exam_start_date: string | null;
  exam_end_date: string | null;
  registration_number: string;
}

interface HallTicketCourse {
  course_id: number;
  course_code: string;
  course_name: string;
  credits: number;
  exam_date: string | null;
  exam_time: string | null;
  duration_minutes: number | null;
  hall_name: string | null;
  hall_code: string | null;
  hall_building: string | null;
  hall_floor: string | null;
}

interface HallTicketDetails extends HallTicket {
  student_email?: string;
  current_semester?: number | null;
  department_code?: string | null;
  examination_type_name?: string | null;
  academic_session_name?: string | null;
  semester_name?: string | null;
  courses: HallTicketCourse[];
}

interface ExamRegistration {
  id: number;
  registration_number: string;
  student_id: number;
  examination_id: number;
  registration_date: string;
  total_fee: number;
  payment_status: string;
  registration_status: string;
  student_user_id: string;
  student_name: string;
  student_email: string;
  roll_number: string | null;
  examination_name: string;
  examination_status: string;
  examination_type_name: string | null;
  academic_session_name: string | null;
  course_count: number;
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
    data?: ApiErrorPayload | Blob;
    status?: number;
  };
  message?: string;
}

const ITEMS_PER_PAGE = 10;

function extractErrorMessage(err: unknown, fallback: string): string {
  const axiosErr = err as AxiosErrorShape;
  const data = axiosErr?.response?.data;

  if (data && !(data instanceof Blob)) {
    if (Array.isArray(data.errors) && data.errors.length > 0) {
      return data.errors.map((e) => (e.field ? `${e.field}: ${e.message}` : e.message)).join(', ');
    }
    if (data.error) return data.error;
    if (data.message) return data.message;
  }

  if (axiosErr?.message) return axiosErr.message;
  return fallback;
}

function formatDisplayDate(dateStr?: string | null): string {
  if (!dateStr) return 'N/A';
  const parsed = new Date(dateStr);
  if (Number.isNaN(parsed.getTime())) return String(dateStr);
  return parsed.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export default function HallTicketsPage() {
  const { user, token } = useAuth();
  const { toast } = useToast();

  const [hallTickets, setHallTickets] = useState<HallTicket[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [downloadingId, setDownloadingId] = useState<number | null>(null);

  // Generate Hall Ticket dialog state
  const [generateDialogOpen, setGenerateDialogOpen] = useState<boolean>(false);
  const [registrations, setRegistrations] = useState<ExamRegistration[]>([]);
  const [registrationsLoading, setRegistrationsLoading] = useState<boolean>(false);
  const [registrationsError, setRegistrationsError] = useState<string | null>(null);
  const [selectedRegistrationId, setSelectedRegistrationId] = useState<string>('');
  const [generating, setGenerating] = useState<boolean>(false);
  const [generateError, setGenerateError] = useState<string | null>(null);

  // Hall Ticket Details dialog state
  const [detailsDialogOpen, setDetailsDialogOpen] = useState<boolean>(false);
  const [detailsLoading, setDetailsLoading] = useState<boolean>(false);
  const [detailsError, setDetailsError] = useState<string | null>(null);
  const [selectedTicketDetails, setSelectedTicketDetails] = useState<HallTicketDetails | null>(null);

  const fetchHallTickets = useCallback(async () => {
    if (!token) {
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const res = await api.get<{ hall_tickets: HallTicket[] }>('/halltickets');
      setHallTickets(Array.isArray(res.data?.hall_tickets) ? res.data.hall_tickets : []);
    } catch (err: unknown) {
      const message = extractErrorMessage(err, 'Failed to fetch hall tickets');
      setError(message);
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    fetchHallTickets();
  }, [fetchHallTickets]);

  const fetchConfirmedRegistrations = useCallback(async () => {
    setRegistrationsLoading(true);
    setRegistrationsError(null);

    try {
      const res = await api.get<{ registrations: ExamRegistration[] }>('/registrations', {
        params: { registration_status: 'confirmed' },
      });
      setRegistrations(Array.isArray(res.data?.registrations) ? res.data.registrations : []);
    } catch (err: unknown) {
      const message = extractErrorMessage(err, 'Failed to fetch confirmed registrations');
      setRegistrationsError(message);
    } finally {
      setRegistrationsLoading(false);
    }
  }, []);

  const handleOpenGenerateDialog = useCallback(() => {
    setSelectedRegistrationId('');
    setGenerateError(null);
    setGenerateDialogOpen(true);
    fetchConfirmedRegistrations();
  }, [fetchConfirmedRegistrations]);

  const handleCloseGenerateDialog = useCallback(() => {
    if (generating) return;
    setGenerateDialogOpen(false);
    setGenerateError(null);
  }, [generating]);

  const issuedRegistrationIds = useMemo(() => {
    return new Set(hallTickets.map((ticket) => ticket.registration_id));
  }, [hallTickets]);

  const availableRegistrations = useMemo(() => {
    return registrations.filter((reg) => !issuedRegistrationIds.has(reg.id));
  }, [registrations, issuedRegistrationIds]);

  const registrationOptions = useMemo(() => {
    return availableRegistrations.map((reg) => {
      const studentCode = reg.roll_number || reg.student_user_id;
      const paymentLabel = reg.payment_status !== 'completed' ? ` [Payment: ${reg.payment_status}]` : '';
      return {
        value: String(reg.id),
        label: `${reg.registration_number} - ${reg.student_name} (${studentCode}) - ${reg.examination_name}${paymentLabel}`,
      };
    });
  }, [availableRegistrations]);

  const handleGenerateSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setGenerateError(null);

    if (!selectedRegistrationId) {
      setGenerateError('Please select a confirmed registration.');
      return;
    }

    setGenerating(true);

    try {
      const res = await api.post<{ message?: string; hall_ticket?: HallTicket }>('/halltickets/generate', {
        registration_id: Number(selectedRegistrationId),
      });

      toast({
        title: 'Hall Ticket Generated',
        description:
          res.data?.hall_ticket?.hall_ticket_number
            ? `Generated hall ticket ${res.data.hall_ticket.hall_ticket_number}.`
            : res.data?.message || 'Hall ticket generated successfully.',
        variant: 'success',
      });

      setGenerateDialogOpen(false);
      setSelectedRegistrationId('');
      await fetchHallTickets();
    } catch (err: unknown) {
      const message = extractErrorMessage(err, 'Failed to generate hall ticket');
      setGenerateError(message);
      toast({
        title: 'Generation Failed',
        description: message,
        variant: 'destructive',
      });
    } finally {
      setGenerating(false);
    }
  };

  const handleDownload = useCallback(
    async (ticket: HallTicket) => {
      setDownloadingId(ticket.id);

      try {
        const res = await api.get(`/halltickets/${ticket.id}/download`, {
          responseType: 'blob',
        });

        const url = URL.createObjectURL(new Blob([res.data], { type: 'application/pdf' }));
        const a = document.createElement('a');
        a.href = url;
        a.download = `${ticket.hall_ticket_number || 'hall_ticket'}.pdf`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
      } catch (err: unknown) {
        let message = 'Failed to download hall ticket PDF';
        const axiosErr = err as AxiosErrorShape;
        const blobData = axiosErr?.response?.data;

        if (blobData instanceof Blob) {
          try {
            const text = await blobData.text();
            const parsed = JSON.parse(text) as ApiErrorPayload;
            if (parsed.error) message = parsed.error;
            else if (parsed.message) message = parsed.message;
          } catch {
            message = extractErrorMessage(err, message);
          }
        } else {
          message = extractErrorMessage(err, message);
        }

        toast({
          title: 'Download Failed',
          description: message,
          variant: 'destructive',
        });
      } finally {
        setDownloadingId(null);
      }
    },
    [toast]
  );

  const handleViewDetails = useCallback(async (ticketId: number) => {
    setDetailsDialogOpen(true);
    setDetailsLoading(true);
    setDetailsError(null);
    setSelectedTicketDetails(null);

    try {
      const res = await api.get<{ hall_ticket: HallTicketDetails }>(`/halltickets/${ticketId}`);
      setSelectedTicketDetails(res.data?.hall_ticket || null);
    } catch (err: unknown) {
      const message = extractErrorMessage(err, 'Failed to load hall ticket details');
      setDetailsError(message);
    } finally {
      setDetailsLoading(false);
    }
  }, []);

  const filteredTickets = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    if (!query) return hallTickets;

    return hallTickets.filter((ticket) => {
      const studentName = (ticket.student_name || '').toLowerCase();
      const ticketNumber = (ticket.hall_ticket_number || '').toLowerCase();
      return studentName.includes(query) || ticketNumber.includes(query);
    });
  }, [hallTickets, searchQuery]);

  const totalPages = Math.max(1, Math.ceil(filteredTickets.length / ITEMS_PER_PAGE));

  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery]);

  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(totalPages);
    }
  }, [currentPage, totalPages]);

  const paginatedTickets = useMemo(() => {
    const startIndex = (currentPage - 1) * ITEMS_PER_PAGE;
    return filteredTickets.slice(startIndex, startIndex + ITEMS_PER_PAGE);
  }, [filteredTickets, currentPage]);

  const stats = useMemo(() => {
    const total = hallTickets.length;
    const validCount = hallTickets.filter((t) => Boolean(t.is_valid)).length;
    const examCount = new Set(hallTickets.map((t) => t.examination_id)).size;
    return { total, validCount, examCount };
  }, [hallTickets]);

  if (loading) {
    return <LoadingPage />;
  }

  return (
    <div className="space-y-6 p-6">
      {/* Page Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-gray-900">Hall Ticket Management</h1>
          <p className="mt-1 text-sm text-gray-500">
            Generate, view, and download student examination hall tickets
            {user ? ` • Signed in as ${user.firstName} ${user.lastName}` : ''}.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <Button variant="outline" onClick={fetchHallTickets} disabled={loading}>
            <RefreshCw className="mr-2 h-4 w-4" />
            Refresh
          </Button>
          <Button onClick={handleOpenGenerateDialog}>
            <Plus className="mr-2 h-4 w-4" />
            Generate Hall Ticket
          </Button>
        </div>
      </div>

      {/* Summary Stats */}
      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard
          title="Total Hall Tickets"
          value={stats.total}
          icon={<FileText className="h-6 w-6 text-blue-600" />}
          description="Issued across all examinations"
        />
        <StatCard
          title="Valid Hall Tickets"
          value={stats.validCount}
          icon={<CheckCircle2 className="h-6 w-6 text-green-600" />}
          description="Active and cleared for exam entry"
        />
        <StatCard
          title="Examinations Covered"
          value={stats.examCount}
          icon={<Calendar className="h-6 w-6 text-purple-600" />}
          description="Distinct exams with issued tickets"
        />
      </div>

      {/* Error State */}
      {error && (
        <Alert variant="destructive" className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
          <Button variant="outline" size="sm" onClick={fetchHallTickets}>
            Retry
          </Button>
        </Alert>
      )}

      {/* Hall Tickets Table Card */}
      <Card>
        <CardHeader>
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle className="text-lg">Issued Hall Tickets</CardTitle>
              <CardDescription>
                {filteredTickets.length}{' '}
                {filteredTickets.length === 1 ? 'hall ticket' : 'hall tickets'} found
              </CardDescription>
            </div>
            <div className="w-full sm:w-80">
              <SearchInput
                value={searchQuery}
                onChange={setSearchQuery}
                placeholder="Search by student name or hall ticket #..."
              />
            </div>
          </div>
        </CardHeader>

        <CardContent>
          {hallTickets.length === 0 ? (
            <EmptyState
              icon={<FileText className="h-12 w-12" />}
              title="No hall tickets found"
              description="No hall tickets have been generated yet. Select a confirmed registration to generate a hall ticket."
              action={
                <Button onClick={handleOpenGenerateDialog}>
                  <Plus className="mr-2 h-4 w-4" />
                  Generate Hall Ticket
                </Button>
              }
            />
          ) : filteredTickets.length === 0 ? (
            <EmptyState
              icon={<FileText className="h-12 w-12" />}
              title="No matching hall tickets"
              description={`No hall tickets match "${searchQuery}". Try searching by a different student name or hall ticket number.`}
              action={
                <Button variant="outline" onClick={() => setSearchQuery('')}>
                  Clear Search
                </Button>
              }
            />
          ) : (
            <>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Hall Ticket #</TableHead>
                    <TableHead>Student Name</TableHead>
                    <TableHead>Examination</TableHead>
                    <TableHead>Issue Date</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {paginatedTickets.map((ticket) => {
                    const isValid = Boolean(ticket.is_valid);
                    const isDownloading = downloadingId === ticket.id;

                    return (
                      <TableRow key={ticket.id}>
                        <TableCell>
                          <div className="font-mono font-medium text-gray-900">
                            {ticket.hall_ticket_number}
                          </div>
                          <div className="text-xs text-gray-500">
                            Reg: {ticket.registration_number}
                          </div>
                        </TableCell>
                        <TableCell>
                          <div className="font-medium text-gray-900">{ticket.student_name}</div>
                          <div className="text-xs text-gray-500">
                            {ticket.student_roll_number || ticket.student_user_id}
                            {ticket.department_name ? ` • ${ticket.department_name}` : ''}
                          </div>
                        </TableCell>
                        <TableCell>
                          <div className="font-medium text-gray-900">{ticket.examination_name}</div>
                          {(ticket.exam_start_date || ticket.exam_end_date) && (
                            <div className="text-xs text-gray-500">
                              {formatDisplayDate(ticket.exam_start_date)} –{' '}
                              {formatDisplayDate(ticket.exam_end_date)}
                            </div>
                          )}
                        </TableCell>
                        <TableCell className="text-gray-700">
                          {formatDisplayDate(ticket.issued_date)}
                        </TableCell>
                        <TableCell>
                          {isValid ? (
                            <Badge variant="success" className="gap-1">
                              <CheckCircle2 className="h-3 w-3" />
                              Valid
                            </Badge>
                          ) : (
                            <Badge variant="destructive" className="gap-1">
                              <XCircle className="h-3 w-3" />
                              Invalid
                            </Badge>
                          )}
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="flex items-center justify-end gap-2">
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => handleViewDetails(ticket.id)}
                              title="View Hall Ticket Details"
                            >
                              <Eye className="h-4 w-4" />
                            </Button>
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => handleDownload(ticket)}
                              disabled={isDownloading}
                            >
                              {isDownloading ? (
                                <Spinner className="mr-2 h-4 w-4" />
                              ) : (
                                <Download className="mr-2 h-4 w-4" />
                              )}
                              Download PDF
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>

              <Pagination
                currentPage={currentPage}
                totalPages={totalPages}
                onPageChange={setCurrentPage}
              />
            </>
          )}
        </CardContent>
      </Card>

      {/* Generate Hall Ticket Dialog */}
      <Dialog
        open={generateDialogOpen}
        onClose={handleCloseGenerateDialog}
        title="Generate Hall Ticket"
        description="Select a confirmed student exam registration to generate a PDF hall ticket."
      >
        <form onSubmit={handleGenerateSubmit} className="space-y-4">
          {generateError && (
            <Alert variant="destructive" className="flex items-start gap-2">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{generateError}</span>
            </Alert>
          )}

          {registrationsError && (
            <Alert variant="destructive" className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{registrationsError}</span>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={fetchConfirmedRegistrations}
              >
                Retry
              </Button>
            </Alert>
          )}

          {registrationsLoading ? (
            <div className="flex items-center justify-center py-8 text-sm text-gray-500">
              <Spinner className="mr-2 h-5 w-5" />
              Loading confirmed registrations...
            </div>
          ) : registrationOptions.length === 0 ? (
            <Alert className="flex items-start gap-2">
              <UserCheck className="mt-0.5 h-4 w-4 shrink-0" />
              <div>
                <p className="font-medium">No pending hall tickets for confirmed registrations</p>
                <p className="mt-1 text-xs opacity-80">
                  All confirmed registrations already have hall tickets generated, or no confirmed
                  registrations exist yet.
                </p>
              </div>
            </Alert>
          ) : (
            <div className="space-y-2">
              <Label htmlFor="registration-select">Confirmed Registration</Label>
              <Select
                id="registration-select"
                value={selectedRegistrationId}
                onChange={(e) => {
                  setSelectedRegistrationId(e.target.value);
                  if (generateError) setGenerateError(null);
                }}
                options={registrationOptions}
                placeholder="Select a confirmed registration..."
                disabled={generating}
              />
              <p className="text-xs text-gray-500">
                Note: Payment must be completed for the selected registration to issue a hall
                ticket.
              </p>
            </div>
          )}

          <div className="flex justify-end gap-3 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={handleCloseGenerateDialog}
              disabled={generating}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={
                generating ||
                registrationsLoading ||
                registrationOptions.length === 0 ||
                !selectedRegistrationId
              }
            >
              {generating ? (
                <>
                  <Spinner className="mr-2 h-4 w-4 border-white" />
                  Generating...
                </>
              ) : (
                <>
                  <FileText className="mr-2 h-4 w-4" />
                  Generate
                </>
              )}
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Hall Ticket Details Dialog */}
      <Dialog
        open={detailsDialogOpen}
        onClose={() => setDetailsDialogOpen(false)}
        title="Hall Ticket Details"
        description="Student information and scheduled examination courses."
        className="max-w-2xl"
      >
        {detailsLoading ? (
          <div className="flex items-center justify-center py-8 text-sm text-gray-500">
            <Spinner className="mr-2 h-5 w-5" />
            Loading hall ticket details...
          </div>
        ) : detailsError ? (
          <Alert variant="destructive" className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{detailsError}</span>
          </Alert>
        ) : selectedTicketDetails ? (
          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-3 rounded-lg border border-gray-200 bg-gray-50 p-4 text-sm sm:grid-cols-2">
              <div>
                <span className="text-xs font-medium uppercase text-gray-500">Hall Ticket #</span>
                <p className="font-mono font-semibold text-gray-900">
                  {selectedTicketDetails.hall_ticket_number}
                </p>
              </div>
              <div>
                <span className="text-xs font-medium uppercase text-gray-500">Registration #</span>
                <p className="font-medium text-gray-900">
                  {selectedTicketDetails.registration_number}
                </p>
              </div>
              <div>
                <span className="text-xs font-medium uppercase text-gray-500">Student</span>
                <p className="font-medium text-gray-900">
                  {selectedTicketDetails.student_name} (
                  {selectedTicketDetails.student_roll_number ||
                    selectedTicketDetails.student_user_id}
                  )
                </p>
              </div>
              <div>
                <span className="text-xs font-medium uppercase text-gray-500">Department</span>
                <p className="font-medium text-gray-900">
                  {selectedTicketDetails.department_name || 'N/A'}
                </p>
              </div>
              <div>
                <span className="text-xs font-medium uppercase text-gray-500">Examination</span>
                <p className="font-medium text-gray-900">
                  {selectedTicketDetails.examination_name}
                </p>
              </div>
              <div>
                <span className="text-xs font-medium uppercase text-gray-500">Issued Date</span>
                <p className="font-medium text-gray-900">
                  {formatDisplayDate(selectedTicketDetails.issued_date)}
                </p>
              </div>
            </div>

            <div>
              <h4 className="mb-2 text-sm font-semibold text-gray-900">Scheduled Courses</h4>
              {selectedTicketDetails.courses && selectedTicketDetails.courses.length > 0 ? (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Code</TableHead>
                      <TableHead>Course</TableHead>
                      <TableHead>Date & Time</TableHead>
                      <TableHead>Hall</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {selectedTicketDetails.courses.map((course) => (
                      <TableRow key={course.course_id}>
                        <TableCell className="font-mono text-xs font-medium">
                          {course.course_code}
                        </TableCell>
                        <TableCell>{course.course_name}</TableCell>
                        <TableCell className="text-xs text-gray-600">
                          <div>{formatDisplayDate(course.exam_date)}</div>
                          <div>{course.exam_time || 'TBA'}</div>
                        </TableCell>
                        <TableCell className="text-xs text-gray-600">
                          {course.hall_name
                            ? course.hall_code
                              ? `${course.hall_name} (${course.hall_code})`
                              : course.hall_name
                            : 'TBA'}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              ) : (
                <p className="text-sm text-gray-500">
                  No courses scheduled for this examination yet.
                </p>
              )}
            </div>

            <div className="flex justify-end gap-3 pt-2">
              <Button variant="outline" onClick={() => setDetailsDialogOpen(false)}>
                Close
              </Button>
              <Button
                onClick={() => handleDownload(selectedTicketDetails)}
                disabled={downloadingId === selectedTicketDetails.id}
              >
                {downloadingId === selectedTicketDetails.id ? (
                  <Spinner className="mr-2 h-4 w-4 border-white" />
                ) : (
                  <Download className="mr-2 h-4 w-4" />
                )}
                Download PDF
              </Button>
            </div>
          </div>
        ) : null}
      </Dialog>
    </div>
  );
}
