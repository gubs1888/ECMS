import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  FileText,
  Download,
  RefreshCw,
  AlertCircle,
  CheckCircle2,
  XCircle,
  Eye,
  Ticket,
  Calendar,
  Info,
} from 'lucide-react';
import {
  Button,
  Card,
  CardHeader,
  CardTitle,
  CardContent,
  CardDescription,
  Badge,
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

interface ConfirmedRegistration {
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
      return data.errors
        .map((e) => (e.field ? `${e.field}: ${e.message}` : e.message))
        .join(', ');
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
  const [registrations, setRegistrations] = useState<ConfirmedRegistration[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [ticketsError, setTicketsError] = useState<string | null>(null);
  const [registrationsError, setRegistrationsError] = useState<string | null>(null);
  const [generateError, setGenerateError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState<string>('');
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [downloadingId, setDownloadingId] = useState<number | null>(null);
  const [generatingRegId, setGeneratingRegId] = useState<number | null>(null);

  // Hall Ticket Details Dialog
  const [detailsDialogOpen, setDetailsDialogOpen] = useState<boolean>(false);
  const [detailsLoading, setDetailsLoading] = useState<boolean>(false);
  const [detailsError, setDetailsError] = useState<string | null>(null);
  const [selectedTicketDetails, setSelectedTicketDetails] = useState<HallTicketDetails | null>(null);

  const fetchHallTickets = useCallback(async () => {
    setTicketsError(null);
    try {
      const res = await api.get<{ hall_tickets: HallTicket[] }>('/halltickets');
      setHallTickets(Array.isArray(res.data?.hall_tickets) ? res.data.hall_tickets : []);
    } catch (err: unknown) {
      setTicketsError(extractErrorMessage(err, 'Failed to fetch hall tickets'));
    }
  }, []);

  const fetchConfirmedRegistrations = useCallback(async () => {
    setRegistrationsError(null);
    try {
      const res = await api.get<{ registrations: ConfirmedRegistration[] }>('/registrations', {
        params: {
          registration_status: 'confirmed',
          payment_status: 'completed',
        },
      });
      const list = Array.isArray(res.data?.registrations) ? res.data.registrations : [];
      setRegistrations(
        list.filter(
          (reg) =>
            reg.registration_status === 'confirmed' && reg.payment_status === 'completed'
        )
      );
    } catch (err: unknown) {
      setRegistrationsError(
        extractErrorMessage(err, 'Failed to fetch confirmed registrations')
      );
    }
  }, []);

  const loadData = useCallback(
    async (isInitial = false) => {
      if (!token) {
        setLoading(false);
        return;
      }

      if (isInitial) {
        setLoading(true);
      } else {
        setRefreshing(true);
      }

      await Promise.all([fetchHallTickets(), fetchConfirmedRegistrations()]);

      setLoading(false);
      setRefreshing(false);
    },
    [token, fetchHallTickets, fetchConfirmedRegistrations]
  );

  useEffect(() => {
    loadData(true);
  }, [loadData]);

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
        a.download = `HallTicket_${ticket.hall_ticket_number}.pdf`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
      } catch (err: unknown) {
        let message = 'Failed to download hall ticket PDF';
        const axiosErr = err as AxiosErrorShape;
        const blobData = axiosErr?.response?.data;

        if (blobData instanceof Blob) {
          try {
            const text = await blobData.text();
            const parsed = JSON.parse(text) as ApiErrorPayload;
            if (Array.isArray(parsed.errors) && parsed.errors.length > 0) {
              message = parsed.errors
                .map((e) => (e.field ? `${e.field}: ${e.message}` : e.message))
                .join(', ');
            } else if (parsed.error) {
              message = parsed.error;
            } else if (parsed.message) {
              message = parsed.message;
            }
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

  const handleGenerate = useCallback(
    async (registration: ConfirmedRegistration) => {
      setGeneratingRegId(registration.id);
      setGenerateError(null);

      try {
        const res = await api.post<{ message?: string; hall_ticket?: HallTicket }>(
          '/halltickets/generate',
          { registration_id: registration.id }
        );

        toast({
          title: 'Hall Ticket Generated',
          description: res.data?.hall_ticket?.hall_ticket_number
            ? `Hall ticket ${res.data.hall_ticket.hall_ticket_number} is ready for download.`
            : res.data?.message || 'Hall ticket generated successfully.',
          variant: 'success',
        });

        await Promise.all([fetchHallTickets(), fetchConfirmedRegistrations()]);
      } catch (err: unknown) {
        const message = extractErrorMessage(err, 'Failed to generate hall ticket');
        setGenerateError(message);
        toast({
          title: 'Generation Failed',
          description: message,
          variant: 'destructive',
        });
      } finally {
        setGeneratingRegId(null);
      }
    },
    [toast, fetchHallTickets, fetchConfirmedRegistrations]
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
      setDetailsError(extractErrorMessage(err, 'Failed to load hall ticket details'));
    } finally {
      setDetailsLoading(false);
    }
  }, []);

  const ticketByRegistrationId = useMemo(() => {
    const map = new Map<number, HallTicket>();
    for (const ticket of hallTickets) {
      map.set(ticket.registration_id, ticket);
    }
    return map;
  }, [hallTickets]);

  const ticketByExaminationId = useMemo(() => {
    const map = new Map<number, HallTicket>();
    for (const ticket of hallTickets) {
      map.set(ticket.examination_id, ticket);
    }
    return map;
  }, [hallTickets]);

  const getTicketForRegistration = useCallback(
    (reg: ConfirmedRegistration): HallTicket | undefined => {
      return (
        ticketByRegistrationId.get(reg.id) ?? ticketByExaminationId.get(reg.examination_id)
      );
    },
    [ticketByRegistrationId, ticketByExaminationId]
  );

  const pendingGenerationCount = useMemo(() => {
    return registrations.filter((reg) => !getTicketForRegistration(reg)).length;
  }, [registrations, getTicketForRegistration]);

  const filteredTickets = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    if (!query) return hallTickets;

    return hallTickets.filter((ticket) => {
      const ticketNumber = (ticket.hall_ticket_number || '').toLowerCase();
      const examName = (ticket.examination_name || '').toLowerCase();
      const regNumber = (ticket.registration_number || '').toLowerCase();
      return (
        ticketNumber.includes(query) ||
        examName.includes(query) ||
        regNumber.includes(query)
      );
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

  if (loading) {
    return <LoadingPage />;
  }

  return (
    <div className="space-y-6 p-6">
      {/* Page Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-gray-900">My Hall Tickets</h1>
          <p className="mt-1 text-sm text-gray-500">
            View, generate, and download your examination hall tickets
            {user ? ` • ${user.firstName} ${user.lastName} (${user.userId})` : ''}.
          </p>
        </div>

        <Button
          variant="outline"
          onClick={() => loadData(false)}
          disabled={refreshing}
        >
          <RefreshCw className={`mr-2 h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
          Refresh
        </Button>
      </div>

      {/* Summary Stats */}
      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard
          title="Issued Hall Tickets"
          value={hallTickets.length}
          icon={<Ticket className="h-6 w-6 text-blue-600" />}
          description="Available for download"
        />
        <StatCard
          title="Confirmed Registrations"
          value={registrations.length}
          icon={<CheckCircle2 className="h-6 w-6 text-green-600" />}
          description="Registrations with completed payment"
        />
        <StatCard
          title="Ready to Generate"
          value={pendingGenerationCount}
          icon={<Calendar className="h-6 w-6 text-amber-600" />}
          description="Confirmed exams awaiting hall ticket"
        />
      </div>

      {/* Hall Tickets Error Alert */}
      {ticketsError && (
        <Alert variant="destructive" className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{ticketsError}</span>
          </div>
          <Button variant="outline" size="sm" onClick={fetchHallTickets}>
            Retry
          </Button>
        </Alert>
      )}

      {/* Issued Hall Tickets Section */}
      <Card>
        <CardHeader>
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle className="text-lg">Issued Hall Tickets</CardTitle>
              <CardDescription>
                {filteredTickets.length}{' '}
                {filteredTickets.length === 1 ? 'hall ticket' : 'hall tickets'} available
              </CardDescription>
            </div>
            {hallTickets.length > 0 && (
              <div className="w-full sm:w-80">
                <SearchInput
                  value={searchQuery}
                  onChange={setSearchQuery}
                  placeholder="Search by hall ticket # or exam..."
                />
              </div>
            )}
          </div>
        </CardHeader>

        <CardContent>
          {hallTickets.length === 0 ? (
            <EmptyState
              icon={<FileText className="h-12 w-12" />}
              title="No hall tickets yet"
              description="You do not have any generated hall tickets yet. Once your exam registration and payment are confirmed, you can generate your hall ticket below."
            />
          ) : filteredTickets.length === 0 ? (
            <EmptyState
              icon={<FileText className="h-12 w-12" />}
              title="No matching hall tickets"
              description={`No hall tickets match "${searchQuery}".`}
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
                          <div className="font-medium text-gray-900">
                            {ticket.examination_name}
                          </div>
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
                              <Eye className="mr-1 h-4 w-4" />
                              Details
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

      {/* Request Hall Ticket Section */}
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Request Hall Ticket</CardTitle>
          <CardDescription>
            Generate a hall ticket for your confirmed registrations with completed payment.
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-4">
          {generateError && (
            <Alert variant="destructive" className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{generateError}</span>
            </Alert>
          )}

          {registrationsError ? (
            <Alert variant="destructive" className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-2">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{registrationsError}</span>
              </div>
              <Button variant="outline" size="sm" onClick={fetchConfirmedRegistrations}>
                Retry
              </Button>
            </Alert>
          ) : registrations.length === 0 ? (
            <Alert variant="warning" className="flex items-start gap-2">
              <Info className="mt-0.5 h-4 w-4 shrink-0" />
              <div>
                <p className="font-medium">No confirmed registrations found</p>
                <p className="mt-1 text-xs opacity-90">
                  You need a confirmed exam registration with completed payment before you can
                  generate a hall ticket.
                </p>
              </div>
            </Alert>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Registration #</TableHead>
                  <TableHead>Examination</TableHead>
                  <TableHead>Courses</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {registrations.map((reg) => {
                  const existingTicket = getTicketForRegistration(reg);
                  const isGenerating = generatingRegId === reg.id;

                  return (
                    <TableRow key={reg.id}>
                      <TableCell>
                        <div className="font-mono font-medium text-gray-900">
                          {reg.registration_number}
                        </div>
                        <div className="text-xs text-gray-500">
                          Registered {formatDisplayDate(reg.registration_date)}
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="font-medium text-gray-900">
                          {reg.examination_name}
                        </div>
                        {reg.academic_session_name && (
                          <div className="text-xs text-gray-500">
                            {reg.academic_session_name}
                            {reg.examination_type_name ? ` • ${reg.examination_type_name}` : ''}
                          </div>
                        )}
                      </TableCell>
                      <TableCell className="text-gray-700">
                        {reg.course_count} {reg.course_count === 1 ? 'course' : 'courses'}
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-wrap gap-1.5">
                          <Badge variant="success">Confirmed</Badge>
                          <Badge variant="default">Paid</Badge>
                        </div>
                      </TableCell>
                      <TableCell className="text-right">
                        {existingTicket ? (
                          <div className="flex items-center justify-end gap-2">
                            <Badge variant="secondary" className="font-mono">
                              {existingTicket.hall_ticket_number}
                            </Badge>
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => handleDownload(existingTicket)}
                              disabled={downloadingId === existingTicket.id}
                            >
                              {downloadingId === existingTicket.id ? (
                                <Spinner className="mr-2 h-4 w-4" />
                              ) : (
                                <Download className="mr-2 h-4 w-4" />
                              )}
                              Download
                            </Button>
                          </div>
                        ) : (
                          <Button
                            size="sm"
                            onClick={() => handleGenerate(reg)}
                            disabled={generatingRegId !== null}
                          >
                            {isGenerating ? (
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
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {/* Hall Ticket Details Dialog */}
      <Dialog
        open={detailsDialogOpen}
        onClose={() => setDetailsDialogOpen(false)}
        title="Hall Ticket Details"
        description="Examination details and scheduled course timetable."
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
                <span className="text-xs font-medium uppercase text-gray-500">
                  Hall Ticket #
                </span>
                <p className="font-mono font-semibold text-gray-900">
                  {selectedTicketDetails.hall_ticket_number}
                </p>
              </div>
              <div>
                <span className="text-xs font-medium uppercase text-gray-500">
                  Registration #
                </span>
                <p className="font-medium text-gray-900">
                  {selectedTicketDetails.registration_number}
                </p>
              </div>
              <div>
                <span className="text-xs font-medium uppercase text-gray-500">
                  Examination
                </span>
                <p className="font-medium text-gray-900">
                  {selectedTicketDetails.examination_name}
                </p>
              </div>
              <div>
                <span className="text-xs font-medium uppercase text-gray-500">
                  Issue Date
                </span>
                <p className="font-medium text-gray-900">
                  {formatDisplayDate(selectedTicketDetails.issued_date)}
                </p>
              </div>
              <div>
                <span className="text-xs font-medium uppercase text-gray-500">
                  Department
                </span>
                <p className="font-medium text-gray-900">
                  {selectedTicketDetails.department_name || 'N/A'}
                </p>
              </div>
              <div>
                <span className="text-xs font-medium uppercase text-gray-500">
                  Session
                </span>
                <p className="font-medium text-gray-900">
                  {selectedTicketDetails.academic_session_name || 'N/A'}
                </p>
              </div>
            </div>

            <div>
              <h4 className="mb-2 text-sm font-semibold text-gray-900">
                Scheduled Courses
              </h4>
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
