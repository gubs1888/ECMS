import React, { useState, useEffect, useCallback, useMemo } from 'react';
import api from '@/lib/api';
import { useAuth } from '@/contexts/AuthContext';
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
  Tabs,
  ConfirmDialog,
  useToast,
  Pagination,
  SearchInput,
  StatCard,
} from '@/components/ui';
import {
  BookOpen,
  Plus,
  Pencil,
  Trash2,
  Users,
  Building2,
  GraduationCap,
  UserPlus,
  RefreshCw,
  AlertCircle,
  Calendar,
} from 'lucide-react';

interface Department {
  id: number;
  name: string;
  code: string;
  description?: string | null;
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
  created_at?: string;
}

interface FacultyUser {
  id: number;
  user_id: string;
  email: string;
  role: 'faculty';
  first_name: string;
  last_name: string;
  is_active: number;
  faculty_id?: string | null;
  designation?: string | null;
  department_id?: number | null;
  department_name?: string | null;
  department_code?: string | null;
}

interface AcademicSession {
  id: number;
  name: string;
  start_date: string;
  end_date: string;
  is_current: number;
  is_active: number;
}

interface CourseFacultyAssignment {
  id: number;
  course_id: number;
  faculty_id: number;
  academic_session_id: number;
  course_code: string;
  course_name: string;
  semester_number?: number | null;
  department_name?: string | null;
  faculty_user_id?: string;
  faculty_email: string;
  faculty_name: string;
  faculty_code?: string | null;
  faculty_designation?: string | null;
  academic_session_name: string;
  academic_session_is_current?: number;
  created_at?: string;
}

interface CourseFormState {
  code: string;
  name: string;
  department_id: string;
  semester_number: string;
  credits: string;
  max_marks: string;
  passing_marks: string;
  is_active: string;
}

interface AssignFormState {
  course_id: string;
  faculty_id: string;
  academic_session_id: string;
}

const ITEMS_PER_PAGE = 10;

const initialCourseForm: CourseFormState = {
  code: '',
  name: '',
  department_id: '',
  semester_number: '',
  credits: '0',
  max_marks: '100',
  passing_marks: '40',
  is_active: '1',
};

const initialAssignForm: AssignFormState = {
  course_id: '',
  faculty_id: '',
  academic_session_id: '',
};

function extractApiError(err: unknown, fallback: string): string {
  if (err && typeof err === 'object' && 'response' in err) {
    const response = (err as { response?: { data?: { error?: string; message?: string } } }).response;
    if (response?.data?.error) return response.data.error;
    if (response?.data?.message) return response.data.message;
  }
  if (err instanceof Error && err.message) return err.message;
  return fallback;
}

export default function CoursesPage() {
  const { user } = useAuth();
  const { toast } = useToast();

  const [activeTab, setActiveTab] = useState<'courses' | 'assignments'>('courses');

  // Data states
  const [courses, setCourses] = useState<Course[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [assignments, setAssignments] = useState<CourseFacultyAssignment[]>([]);
  const [facultyList, setFacultyList] = useState<FacultyUser[]>([]);
  const [sessions, setSessions] = useState<AcademicSession[]>([]);

  // Loading & error states
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  // Courses tab filters & pagination
  const [courseSearch, setCourseSearch] = useState<string>('');
  const [departmentFilter, setDepartmentFilter] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<'active' | 'all' | 'inactive'>('active');
  const [coursePage, setCoursePage] = useState<number>(1);

  // Assignments tab filters & pagination
  const [assignmentSearch, setAssignmentSearch] = useState<string>('');
  const [sessionFilter, setSessionFilter] = useState<string>('');
  const [assignmentPage, setAssignmentPage] = useState<number>(1);

  // Course Create/Edit dialog state
  const [courseDialogOpen, setCourseDialogOpen] = useState<boolean>(false);
  const [editingCourse, setEditingCourse] = useState<Course | null>(null);
  const [courseForm, setCourseForm] = useState<CourseFormState>(initialCourseForm);
  const [courseFormError, setCourseFormError] = useState<string | null>(null);
  const [savingCourse, setSavingCourse] = useState<boolean>(false);

  // Delete course confirmation state
  const [courseToDelete, setCourseToDelete] = useState<Course | null>(null);
  const [deletingCourse, setDeletingCourse] = useState<boolean>(false);

  // Assign faculty dialog state
  const [assignDialogOpen, setAssignDialogOpen] = useState<boolean>(false);
  const [assignForm, setAssignForm] = useState<AssignFormState>(initialAssignForm);
  const [assignFormError, setAssignFormError] = useState<string | null>(null);
  const [savingAssignment, setSavingAssignment] = useState<boolean>(false);

  // Remove assignment confirmation state
  const [assignmentToRemove, setAssignmentToRemove] = useState<CourseFacultyAssignment | null>(null);
  const [removingAssignment, setRemovingAssignment] = useState<boolean>(false);

  const fetchAllData = useCallback(async (isRefresh = false) => {
    if (!user) return;
    if (isRefresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    setError(null);

    try {
      const [coursesRes, deptsRes, assignmentsRes, facultyRes, sessionsRes] = await Promise.all([
        api.get('/admin/courses'),
        api.get('/admin/departments'),
        api.get('/admin/course-faculty'),
        api.get('/admin/users?role=faculty'),
        api.get('/admin/academic-sessions'),
      ]);

      setCourses(coursesRes.data?.courses ?? []);
      setDepartments(deptsRes.data?.departments ?? []);
      setAssignments(assignmentsRes.data?.assignments ?? []);
      setFacultyList(facultyRes.data?.users ?? []);
      setSessions(sessionsRes.data?.academic_sessions ?? []);
    } catch (err) {
      const message = extractApiError(err, 'Failed to load courses and faculty assignment data.');
      setError(message);
      toast({
        title: 'Error loading data',
        description: message,
        variant: 'destructive',
      });
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [user, toast]);

  useEffect(() => {
    fetchAllData();
  }, [fetchAllData]);

  // Reset pagination when filters change
  useEffect(() => {
    setCoursePage(1);
  }, [courseSearch, departmentFilter, statusFilter]);

  useEffect(() => {
    setAssignmentPage(1);
  }, [assignmentSearch, sessionFilter]);

  // Derived data for Courses tab
  const activeCourses = useMemo(
    () => courses.filter((c) => c.is_active === 1),
    [courses]
  );

  const filteredCourses = useMemo(() => {
    const query = courseSearch.trim().toLowerCase();
    return courses.filter((course) => {
      if (statusFilter === 'active' && course.is_active !== 1) return false;
      if (statusFilter === 'inactive' && course.is_active !== 0) return false;
      if (departmentFilter && String(course.department_id ?? '') !== departmentFilter) return false;
      if (query) {
        const matchesCode = course.code.toLowerCase().includes(query);
        const matchesName = course.name.toLowerCase().includes(query);
        const matchesDept = (course.department_name || '').toLowerCase().includes(query);
        const matchesDeptCode = (course.department_code || '').toLowerCase().includes(query);
        if (!matchesCode && !matchesName && !matchesDept && !matchesDeptCode) {
          return false;
        }
      }
      return true;
    });
  }, [courses, courseSearch, departmentFilter, statusFilter]);

  const totalCoursePages = Math.max(1, Math.ceil(filteredCourses.length / ITEMS_PER_PAGE));
  const paginatedCourses = useMemo(() => {
    const start = (coursePage - 1) * ITEMS_PER_PAGE;
    return filteredCourses.slice(start, start + ITEMS_PER_PAGE);
  }, [filteredCourses, coursePage]);

  // Derived data for Assignments tab
  const filteredAssignments = useMemo(() => {
    const query = assignmentSearch.trim().toLowerCase();
    return assignments.filter((item) => {
      if (sessionFilter && String(item.academic_session_id) !== sessionFilter) return false;
      if (query) {
        const matchesCourseCode = item.course_code.toLowerCase().includes(query);
        const matchesCourseName = item.course_name.toLowerCase().includes(query);
        const matchesFacultyName = item.faculty_name.toLowerCase().includes(query);
        const matchesFacultyEmail = item.faculty_email.toLowerCase().includes(query);
        const matchesFacultyCode = (item.faculty_code || '').toLowerCase().includes(query);
        const matchesSession = item.academic_session_name.toLowerCase().includes(query);
        if (
          !matchesCourseCode &&
          !matchesCourseName &&
          !matchesFacultyName &&
          !matchesFacultyEmail &&
          !matchesFacultyCode &&
          !matchesSession
        ) {
          return false;
        }
      }
      return true;
    });
  }, [assignments, assignmentSearch, sessionFilter]);

  const totalAssignmentPages = Math.max(1, Math.ceil(filteredAssignments.length / ITEMS_PER_PAGE));
  const paginatedAssignments = useMemo(() => {
    const start = (assignmentPage - 1) * ITEMS_PER_PAGE;
    return filteredAssignments.slice(start, start + ITEMS_PER_PAGE);
  }, [filteredAssignments, assignmentPage]);

  // Dropdown options
  const departmentFilterOptions = useMemo(
    () =>
      departments.map((d) => ({
        value: String(d.id),
        label: `${d.name} (${d.code})`,
      })),
    [departments]
  );

  const activeDepartmentOptions = useMemo(
    () =>
      departments
        .filter((d) => d.is_active === 1)
        .map((d) => ({
          value: String(d.id),
          label: `${d.name} (${d.code})`,
        })),
    [departments]
  );

  const activeCourseOptions = useMemo(
    () =>
      activeCourses.map((c) => ({
        value: String(c.id),
        label: `${c.code} - ${c.name}`,
      })),
    [activeCourses]
  );

  const activeFacultyOptions = useMemo(
    () =>
      facultyList
        .filter((f) => f.is_active === 1)
        .map((f) => ({
          value: String(f.id),
          label: `${f.first_name} ${f.last_name}${f.faculty_id ? ` (${f.faculty_id})` : ''} - ${f.email}`,
        })),
    [facultyList]
  );

  const activeSessionOptions = useMemo(
    () =>
      sessions
        .filter((s) => s.is_active === 1)
        .map((s) => ({
          value: String(s.id),
          label: `${s.name}${s.is_current === 1 ? ' (Current)' : ''}`,
        })),
    [sessions]
  );

  const allSessionOptions = useMemo(
    () =>
      sessions.map((s) => ({
        value: String(s.id),
        label: `${s.name}${s.is_current === 1 ? ' (Current)' : ''}`,
      })),
    [sessions]
  );

  // Course Create/Edit handlers
  const openCreateCourseDialog = () => {
    setEditingCourse(null);
    setCourseForm({
      ...initialCourseForm,
      department_id: departmentFilter || '',
    });
    setCourseFormError(null);
    setCourseDialogOpen(true);
  };

  const openEditCourseDialog = (course: Course) => {
    setEditingCourse(course);
    setCourseForm({
      code: course.code,
      name: course.name,
      department_id: course.department_id ? String(course.department_id) : '',
      semester_number: course.semester_number ? String(course.semester_number) : '',
      credits: String(course.credits ?? 0),
      max_marks: String(course.max_marks ?? 100),
      passing_marks: String(course.passing_marks ?? 40),
      is_active: String(course.is_active ?? 1),
    });
    setCourseFormError(null);
    setCourseDialogOpen(true);
  };

  const closeCourseDialog = () => {
    if (savingCourse) return;
    setCourseDialogOpen(false);
    setEditingCourse(null);
    setCourseFormError(null);
  };

  const handleSaveCourse = async (e: React.FormEvent) => {
    e.preventDefault();
    setCourseFormError(null);

    const trimmedCode = courseForm.code.trim().toUpperCase();
    const trimmedName = courseForm.name.trim();

    if (!trimmedCode || !trimmedName) {
      setCourseFormError('Course code and name are required.');
      return;
    }

    let semesterNum: number | null = null;
    if (courseForm.semester_number.trim() !== '') {
      const parsedSem = Number(courseForm.semester_number);
      if (!Number.isInteger(parsedSem) || parsedSem <= 0) {
        setCourseFormError('Semester number must be a positive whole number.');
        return;
      }
      semesterNum = parsedSem;
    }

    const parsedCredits = courseForm.credits.trim() === '' ? 0 : Number(courseForm.credits);
    const parsedMaxMarks = courseForm.max_marks.trim() === '' ? 100 : Number(courseForm.max_marks);
    const parsedPassingMarks = courseForm.passing_marks.trim() === '' ? 40 : Number(courseForm.passing_marks);

    if (!Number.isInteger(parsedCredits) || parsedCredits < 0) {
      setCourseFormError('Credits must be a non-negative whole number.');
      return;
    }
    if (!Number.isInteger(parsedMaxMarks) || parsedMaxMarks <= 0) {
      setCourseFormError('Max marks must be a positive whole number.');
      return;
    }
    if (!Number.isInteger(parsedPassingMarks) || parsedPassingMarks < 0 || parsedPassingMarks > parsedMaxMarks) {
      setCourseFormError('Passing marks must be a whole number between 0 and max marks.');
      return;
    }

    const payload: Record<string, unknown> = {
      code: trimmedCode,
      name: trimmedName,
      department_id: courseForm.department_id ? Number(courseForm.department_id) : null,
      semester_number: semesterNum,
      credits: parsedCredits,
      max_marks: parsedMaxMarks,
      passing_marks: parsedPassingMarks,
    };

    if (editingCourse) {
      payload.is_active = Number(courseForm.is_active);
    }

    setSavingCourse(true);
    try {
      if (editingCourse) {
        const res = await api.put(`/admin/courses/${editingCourse.id}`, payload);
        toast({
          title: 'Course updated',
          description: res.data?.message || `${trimmedCode} has been updated.`,
          variant: 'success',
        });
      } else {
        const res = await api.post('/admin/courses', payload);
        toast({
          title: 'Course created',
          description: res.data?.message || `${trimmedCode} has been added.`,
          variant: 'success',
        });
      }
      setCourseDialogOpen(false);
      setEditingCourse(null);
      await fetchAllData(true);
    } catch (err) {
      const message = extractApiError(err, 'Failed to save course.');
      setCourseFormError(message);
      toast({
        title: 'Failed to save course',
        description: message,
        variant: 'destructive',
      });
    } finally {
      setSavingCourse(false);
    }
  };

  // Delete course handler
  const handleDeleteCourse = async () => {
    if (!courseToDelete) return;
    setDeletingCourse(true);
    try {
      const res = await api.delete(`/admin/courses/${courseToDelete.id}`);
      toast({
        title: 'Course deactivated',
        description: res.data?.message || `${courseToDelete.code} has been deactivated.`,
        variant: 'success',
      });
      setCourseToDelete(null);
      await fetchAllData(true);
    } catch (err) {
      const message = extractApiError(err, 'Failed to deactivate course.');
      toast({
        title: 'Error deactivating course',
        description: message,
        variant: 'destructive',
      });
    } finally {
      setDeletingCourse(false);
    }
  };

  // Assign faculty handlers
  const openAssignDialog = () => {
    const currentSession = sessions.find((s) => s.is_active === 1 && s.is_current === 1);
    setAssignForm({
      ...initialAssignForm,
      academic_session_id: currentSession ? String(currentSession.id) : '',
    });
    setAssignFormError(null);
    setAssignDialogOpen(true);
  };

  const closeAssignDialog = () => {
    if (savingAssignment) return;
    setAssignDialogOpen(false);
    setAssignFormError(null);
  };

  const handleSaveAssignment = async (e: React.FormEvent) => {
    e.preventDefault();
    setAssignFormError(null);

    if (!assignForm.course_id || !assignForm.faculty_id || !assignForm.academic_session_id) {
      setAssignFormError('Please select a course, faculty member, and academic session.');
      return;
    }

    setSavingAssignment(true);
    try {
      const res = await api.post('/admin/course-faculty', {
        course_id: Number(assignForm.course_id),
        faculty_id: Number(assignForm.faculty_id),
        academic_session_id: Number(assignForm.academic_session_id),
      });
      toast({
        title: 'Faculty assigned',
        description: res.data?.message || 'Faculty assigned to course successfully.',
        variant: 'success',
      });
      setAssignDialogOpen(false);
      await fetchAllData(true);
    } catch (err) {
      const message = extractApiError(err, 'Failed to assign faculty to course.');
      setAssignFormError(message);
      toast({
        title: 'Assignment failed',
        description: message,
        variant: 'destructive',
      });
    } finally {
      setSavingAssignment(false);
    }
  };

  // Remove assignment handler
  const handleRemoveAssignment = async () => {
    if (!assignmentToRemove) return;
    setRemovingAssignment(true);
    try {
      const res = await api.delete(`/admin/course-faculty/${assignmentToRemove.id}`);
      toast({
        title: 'Assignment removed',
        description: res.data?.message || 'Course-faculty assignment removed successfully.',
        variant: 'success',
      });
      setAssignmentToRemove(null);
      await fetchAllData(true);
    } catch (err) {
      const message = extractApiError(err, 'Failed to remove faculty assignment.');
      toast({
        title: 'Error removing assignment',
        description: message,
        variant: 'destructive',
      });
    } finally {
      setRemovingAssignment(false);
    }
  };

  // Stats derived from API data
  const activeFacultyCount = useMemo(
    () => new Set(assignments.map((a) => a.faculty_id)).size,
    [assignments]
  );

  const coveredDepartmentsCount = useMemo(
    () => new Set(activeCourses.map((c) => c.department_id).filter(Boolean)).size,
    [activeCourses]
  );

  if (loading) {
    return <LoadingPage />;
  }

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-gray-900">Course Management</h1>
          <p className="text-sm text-gray-500 mt-1">
            Manage academic courses, credit structures, marks thresholds, and faculty assignments.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            onClick={() => fetchAllData(true)}
            disabled={refreshing}
          >
            <RefreshCw className={`h-4 w-4 mr-2 ${refreshing ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
          {activeTab === 'courses' ? (
            <Button onClick={openCreateCourseDialog}>
              <Plus className="h-4 w-4 mr-2" />
              Add Course
            </Button>
          ) : (
            <Button onClick={openAssignDialog}>
              <UserPlus className="h-4 w-4 mr-2" />
              Assign Faculty
            </Button>
          )}
        </div>
      </div>

      {/* Error Banner */}
      {error && (
        <Alert variant="destructive" className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
          <Button variant="outline" size="sm" onClick={() => fetchAllData(true)}>
            Retry
          </Button>
        </Alert>
      )}

      {/* Summary Stats */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          title="Active Courses"
          value={activeCourses.length}
          description={`${courses.length} total courses`}
          icon={<BookOpen className="h-6 w-6 text-blue-600" />}
        />
        <StatCard
          title="Departments Covered"
          value={coveredDepartmentsCount}
          description={`${departments.filter((d) => d.is_active === 1).length} active departments`}
          icon={<Building2 className="h-6 w-6 text-indigo-600" />}
        />
        <StatCard
          title="Faculty Assignments"
          value={assignments.length}
          description="Across academic sessions"
          icon={<GraduationCap className="h-6 w-6 text-emerald-600" />}
        />
        <StatCard
          title="Assigned Faculty"
          value={activeFacultyCount}
          description={`${facultyList.filter((f) => f.is_active === 1).length} active faculty`}
          icon={<Users className="h-6 w-6 text-amber-600" />}
        />
      </div>

      {/* Tabs */}
      <Tabs
        tabs={[
          { id: 'courses', label: 'Courses', count: activeCourses.length },
          { id: 'assignments', label: 'Faculty Assignments', count: assignments.length },
        ]}
        activeTab={activeTab}
        onChange={(tabId) => setActiveTab(tabId as 'courses' | 'assignments')}
      />

      {/* COURSES TAB */}
      {activeTab === 'courses' && (
        <Card>
          <CardHeader>
            <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
              <div>
                <CardTitle className="text-lg">Courses</CardTitle>
                <CardDescription>
                  View, filter, create, edit, and deactivate courses across departments.
                </CardDescription>
              </div>
              <div className="flex flex-col sm:flex-row gap-3 w-full md:w-auto">
                <div className="w-full sm:w-64">
                  <SearchInput
                    value={courseSearch}
                    onChange={setCourseSearch}
                    placeholder="Search code, name, department..."
                  />
                </div>
                <div className="w-full sm:w-52">
                  <Select
                    value={departmentFilter}
                    onChange={(e) => setDepartmentFilter(e.target.value)}
                    options={departmentFilterOptions}
                    placeholder="All Departments"
                    aria-label="Filter by department"
                  />
                </div>
                <div className="w-full sm:w-36">
                  <Select
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value as 'active' | 'all' | 'inactive')}
                    options={[
                      { value: 'active', label: 'Active Only' },
                      { value: 'all', label: 'All Status' },
                      { value: 'inactive', label: 'Inactive Only' },
                    ]}
                    aria-label="Filter by status"
                  />
                </div>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            {filteredCourses.length === 0 ? (
              <EmptyState
                icon={<BookOpen className="h-12 w-12" />}
                title={
                  courseSearch || departmentFilter || statusFilter !== 'active'
                    ? 'No matching courses found'
                    : 'No courses available'
                }
                description={
                  courseSearch || departmentFilter || statusFilter !== 'active'
                    ? 'Try adjusting your search query, department filter, or status filter.'
                    : 'Get started by creating your first course.'
                }
                action={
                  courseSearch || departmentFilter || statusFilter !== 'active' ? (
                    <Button
                      variant="outline"
                      onClick={() => {
                        setCourseSearch('');
                        setDepartmentFilter('');
                        setStatusFilter('active');
                      }}
                    >
                      Clear Filters
                    </Button>
                  ) : (
                    <Button onClick={openCreateCourseDialog}>
                      <Plus className="h-4 w-4 mr-2" />
                      Add Course
                    </Button>
                  )
                }
              />
            ) : (
              <>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Code</TableHead>
                      <TableHead>Name</TableHead>
                      <TableHead>Department</TableHead>
                      <TableHead>Semester</TableHead>
                      <TableHead>Credits</TableHead>
                      <TableHead>Max Marks</TableHead>
                      <TableHead>Pass Marks</TableHead>
                      <TableHead className="text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {paginatedCourses.map((course) => (
                      <TableRow key={course.id} className={course.is_active === 0 ? 'opacity-65' : ''}>
                        <TableCell className="font-medium whitespace-nowrap">
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-sm font-semibold text-gray-900">
                              {course.code}
                            </span>
                            {course.is_active === 0 && (
                              <Badge variant="secondary">Inactive</Badge>
                            )}
                          </div>
                        </TableCell>
                        <TableCell className="font-medium text-gray-900">{course.name}</TableCell>
                        <TableCell>
                          {course.department_name ? (
                            <Badge variant="outline">
                              {course.department_code
                                ? `${course.department_code} - ${course.department_name}`
                                : course.department_name}
                            </Badge>
                          ) : (
                            <span className="text-gray-400">—</span>
                          )}
                        </TableCell>
                        <TableCell>
                          {course.semester_number ? `Sem ${course.semester_number}` : <span className="text-gray-400">—</span>}
                        </TableCell>
                        <TableCell>{course.credits}</TableCell>
                        <TableCell>{course.max_marks}</TableCell>
                        <TableCell>{course.passing_marks}</TableCell>
                        <TableCell className="text-right">
                          <div className="inline-flex items-center justify-end gap-1">
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => openEditCourseDialog(course)}
                              title="Edit course"
                              aria-label={`Edit ${course.code}`}
                            >
                              <Pencil className="h-4 w-4 text-gray-600" />
                            </Button>
                            {course.is_active === 1 && (
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => setCourseToDelete(course)}
                                title="Deactivate course"
                                aria-label={`Delete ${course.code}`}
                              >
                                <Trash2 className="h-4 w-4 text-red-600" />
                              </Button>
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>

                <Pagination
                  currentPage={coursePage}
                  totalPages={totalCoursePages}
                  onPageChange={setCoursePage}
                />
              </>
            )}
          </CardContent>
        </Card>
      )}

      {/* FACULTY ASSIGNMENTS TAB */}
      {activeTab === 'assignments' && (
        <Card>
          <CardHeader>
            <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
              <div>
                <CardTitle className="text-lg">Faculty Assignments</CardTitle>
                <CardDescription>
                  Assign faculty members to teach courses for specific academic sessions.
                </CardDescription>
              </div>
              <div className="flex flex-col sm:flex-row gap-3 w-full md:w-auto">
                <div className="w-full sm:w-64">
                  <SearchInput
                    value={assignmentSearch}
                    onChange={setAssignmentSearch}
                    placeholder="Search course, faculty, session..."
                  />
                </div>
                <div className="w-full sm:w-52">
                  <Select
                    value={sessionFilter}
                    onChange={(e) => setSessionFilter(e.target.value)}
                    options={allSessionOptions}
                    placeholder="All Academic Sessions"
                    aria-label="Filter by academic session"
                  />
                </div>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            {filteredAssignments.length === 0 ? (
              <EmptyState
                icon={<Users className="h-12 w-12" />}
                title={
                  assignmentSearch || sessionFilter
                    ? 'No matching assignments found'
                    : 'No faculty assignments yet'
                }
                description={
                  assignmentSearch || sessionFilter
                    ? 'Try adjusting your search query or academic session filter.'
                    : 'Assign a faculty member to a course for an academic session.'
                }
                action={
                  assignmentSearch || sessionFilter ? (
                    <Button
                      variant="outline"
                      onClick={() => {
                        setAssignmentSearch('');
                        setSessionFilter('');
                      }}
                    >
                      Clear Filters
                    </Button>
                  ) : (
                    <Button onClick={openAssignDialog}>
                      <UserPlus className="h-4 w-4 mr-2" />
                      Assign Faculty
                    </Button>
                  )
                }
              />
            ) : (
              <>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Course</TableHead>
                      <TableHead>Faculty</TableHead>
                      <TableHead>Academic Session</TableHead>
                      <TableHead className="text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {paginatedAssignments.map((assignment) => (
                      <TableRow key={assignment.id}>
                        <TableCell>
                          <div className="flex flex-col">
                            <span className="font-medium text-gray-900">
                              <span className="font-mono font-semibold mr-1.5">{assignment.course_code}</span>
                              {assignment.course_name}
                            </span>
                            {(assignment.department_name || assignment.semester_number) && (
                              <span className="text-xs text-gray-500 mt-0.5">
                                {[
                                  assignment.department_name,
                                  assignment.semester_number ? `Semester ${assignment.semester_number}` : null,
                                ]
                                  .filter(Boolean)
                                  .join(' • ')}
                              </span>
                            )}
                          </div>
                        </TableCell>
                        <TableCell>
                          <div className="flex flex-col">
                            <span className="font-medium text-gray-900">
                              {assignment.faculty_name}
                              {assignment.faculty_code && (
                                <span className="ml-1.5 text-xs font-mono text-gray-500">
                                  ({assignment.faculty_code})
                                </span>
                              )}
                            </span>
                            <span className="text-xs text-gray-500">
                              {assignment.faculty_email}
                              {assignment.faculty_designation ? ` • ${assignment.faculty_designation}` : ''}
                            </span>
                          </div>
                        </TableCell>
                        <TableCell>
                          <div className="inline-flex items-center gap-2">
                            <Calendar className="h-4 w-4 text-gray-400" />
                            <span className="text-sm text-gray-900">{assignment.academic_session_name}</span>
                            {assignment.academic_session_is_current === 1 && (
                              <Badge variant="success">Current</Badge>
                            )}
                          </div>
                        </TableCell>
                        <TableCell className="text-right">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => setAssignmentToRemove(assignment)}
                            title="Remove assignment"
                            aria-label={`Remove ${assignment.faculty_name} from ${assignment.course_code}`}
                          >
                            <Trash2 className="h-4 w-4 text-red-600" />
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>

                <Pagination
                  currentPage={assignmentPage}
                  totalPages={totalAssignmentPages}
                  onPageChange={setAssignmentPage}
                />
              </>
            )}
          </CardContent>
        </Card>
      )}

      {/* CREATE / EDIT COURSE DIALOG */}
      <Dialog
        open={courseDialogOpen}
        onClose={closeCourseDialog}
        title={editingCourse ? 'Edit Course' : 'Create New Course'}
        description={
          editingCourse
            ? 'Update course details, credit weightage, and passing criteria.'
            : 'Add a new course to the examination cell catalog.'
        }
      >
        <form onSubmit={handleSaveCourse} className="space-y-4">
          {courseFormError && (
            <Alert variant="destructive" className="flex items-start gap-2">
              <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
              <span>{courseFormError}</span>
            </Alert>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="course-code">Course Code *</Label>
              <Input
                id="course-code"
                value={courseForm.code}
                onChange={(e) => setCourseForm((prev) => ({ ...prev, code: e.target.value }))}
                placeholder="e.g. CS101"
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="course-department">Department</Label>
              <Select
                id="course-department"
                value={courseForm.department_id}
                onChange={(e) => setCourseForm((prev) => ({ ...prev, department_id: e.target.value }))}
                options={activeDepartmentOptions}
                placeholder="Select department"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="course-name">Course Name *</Label>
            <Input
              id="course-name"
              value={courseForm.name}
              onChange={(e) => setCourseForm((prev) => ({ ...prev, name: e.target.value }))}
              placeholder="e.g. Data Structures and Algorithms"
              required
            />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="course-semester">Semester</Label>
              <Input
                id="course-semester"
                type="number"
                min={1}
                step={1}
                value={courseForm.semester_number}
                onChange={(e) => setCourseForm((prev) => ({ ...prev, semester_number: e.target.value }))}
                placeholder="e.g. 1"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="course-credits">Credits</Label>
              <Input
                id="course-credits"
                type="number"
                min={0}
                step={1}
                value={courseForm.credits}
                onChange={(e) => setCourseForm((prev) => ({ ...prev, credits: e.target.value }))}
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="course-max-marks">Max Marks</Label>
              <Input
                id="course-max-marks"
                type="number"
                min={1}
                step={1}
                value={courseForm.max_marks}
                onChange={(e) => setCourseForm((prev) => ({ ...prev, max_marks: e.target.value }))}
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="course-passing-marks">Pass Marks</Label>
              <Input
                id="course-passing-marks"
                type="number"
                min={0}
                step={1}
                value={courseForm.passing_marks}
                onChange={(e) => setCourseForm((prev) => ({ ...prev, passing_marks: e.target.value }))}
                required
              />
            </div>
          </div>

          {editingCourse && (
            <div className="space-y-1.5">
              <Label htmlFor="course-status">Status</Label>
              <Select
                id="course-status"
                value={courseForm.is_active}
                onChange={(e) => setCourseForm((prev) => ({ ...prev, is_active: e.target.value }))}
                options={[
                  { value: '1', label: 'Active' },
                  { value: '0', label: 'Inactive' },
                ]}
              />
            </div>
          )}

          <div className="flex justify-end gap-3 pt-2">
            <Button type="button" variant="outline" onClick={closeCourseDialog} disabled={savingCourse}>
              Cancel
            </Button>
            <Button type="submit" disabled={savingCourse}>
              {savingCourse && <Spinner className="h-4 w-4 mr-2 border-white" />}
              {editingCourse ? 'Update Course' : 'Create Course'}
            </Button>
          </div>
        </form>
      </Dialog>

      {/* ASSIGN FACULTY DIALOG */}
      <Dialog
        open={assignDialogOpen}
        onClose={closeAssignDialog}
        title="Assign Faculty to Course"
        description="Link an active faculty member to a course for an academic session."
      >
        <form onSubmit={handleSaveAssignment} className="space-y-4">
          {assignFormError && (
            <Alert variant="destructive" className="flex items-start gap-2">
              <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
              <span>{assignFormError}</span>
            </Alert>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="assign-course">Course *</Label>
            <Select
              id="assign-course"
              value={assignForm.course_id}
              onChange={(e) => setAssignForm((prev) => ({ ...prev, course_id: e.target.value }))}
              options={activeCourseOptions}
              placeholder="Select a course"
              required
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="assign-faculty">Faculty *</Label>
            <Select
              id="assign-faculty"
              value={assignForm.faculty_id}
              onChange={(e) => setAssignForm((prev) => ({ ...prev, faculty_id: e.target.value }))}
              options={activeFacultyOptions}
              placeholder="Select a faculty member"
              required
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="assign-session">Academic Session *</Label>
            <Select
              id="assign-session"
              value={assignForm.academic_session_id}
              onChange={(e) => setAssignForm((prev) => ({ ...prev, academic_session_id: e.target.value }))}
              options={activeSessionOptions}
              placeholder="Select an academic session"
              required
            />
          </div>

          <div className="flex justify-end gap-3 pt-2">
            <Button type="button" variant="outline" onClick={closeAssignDialog} disabled={savingAssignment}>
              Cancel
            </Button>
            <Button type="submit" disabled={savingAssignment}>
              {savingAssignment && <Spinner className="h-4 w-4 mr-2 border-white" />}
              Assign Faculty
            </Button>
          </div>
        </form>
      </Dialog>

      {/* DELETE COURSE CONFIRMATION */}
      <ConfirmDialog
        open={Boolean(courseToDelete)}
        onClose={() => !deletingCourse && setCourseToDelete(null)}
        onConfirm={handleDeleteCourse}
        title="Deactivate Course"
        description={
          courseToDelete
            ? `Are you sure you want to deactivate "${courseToDelete.code} - ${courseToDelete.name}"? It will no longer be available for new assignments or registrations.`
            : ''
        }
        confirmText="Deactivate"
        cancelText="Cancel"
        variant="destructive"
        loading={deletingCourse}
      />

      {/* REMOVE FACULTY ASSIGNMENT CONFIRMATION */}
      <ConfirmDialog
        open={Boolean(assignmentToRemove)}
        onClose={() => !removingAssignment && setAssignmentToRemove(null)}
        onConfirm={handleRemoveAssignment}
        title="Remove Faculty Assignment"
        description={
          assignmentToRemove
            ? `Are you sure you want to remove ${assignmentToRemove.faculty_name} from "${assignmentToRemove.course_code} - ${assignmentToRemove.course_name}" (${assignmentToRemove.academic_session_name})?`
            : ''
        }
        confirmText="Remove"
        cancelText="Cancel"
        variant="destructive"
        loading={removingAssignment}
      />
    </div>
  );
}
