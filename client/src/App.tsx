import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { ToastProvider, LoadingPage } from './components/ui';
import Layout from './components/Layout';
import React, { Suspense, lazy } from 'react';

// Auth pages
const LoginPage = lazy(() => import('./pages/auth/LoginPage'));
const RegisterPage = lazy(() => import('./pages/auth/RegisterPage'));

// Admin pages
const AdminDashboard = lazy(() => import('./pages/admin/AdminDashboard'));
const ExaminationsPage = lazy(() => import('./pages/admin/ExaminationsPage'));
const AdminRegistrationsPage = lazy(() => import('./pages/admin/RegistrationsPage'));
const AdminHallTicketsPage = lazy(() => import('./pages/admin/HallTicketsPage'));
const AdminTimetablePage = lazy(() => import('./pages/admin/TimetablePage'));
const AdminQuestionPapersPage = lazy(() => import('./pages/admin/QuestionPapersPage'));
const AdminSeatingPage = lazy(() => import('./pages/admin/SeatingPage'));
const AdminAttendancePage = lazy(() => import('./pages/admin/AttendancePage'));
const AdminMarksPage = lazy(() => import('./pages/admin/MarksPage'));
const AdminResultsPage = lazy(() => import('./pages/admin/MarksPage')); // Results are part of marks page
const AdminReportsPage = lazy(() => import('./pages/admin/ReportsPage'));
const AdminUsersPage = lazy(() => import('./pages/admin/UsersPage'));
const AdminDepartmentsPage = lazy(() => import('./pages/admin/DepartmentsPage'));
const AdminCoursesPage = lazy(() => import('./pages/admin/CoursesPage'));
const AdminSettingsPage = lazy(() => import('./pages/admin/SettingsPage'));

// Student pages
const StudentDashboard = lazy(() => import('./pages/student/StudentDashboard'));
const ExamRegistrationPage = lazy(() => import('./pages/student/ExamRegistrationPage'));
const StudentPaymentsPage = lazy(() => import('./pages/student/PaymentsPage'));
const StudentHallTicketsPage = lazy(() => import('./pages/student/HallTicketsPage'));
const StudentTimetablePage = lazy(() => import('./pages/student/TimetablePage'));
const StudentSeatingPage = lazy(() => import('./pages/student/SeatingPage'));
const StudentResultsPage = lazy(() => import('./pages/student/ResultsPage'));
const StudentGradeCardsPage = lazy(() => import('./pages/student/GradeCardsPage'));
const StudentProfilePage = lazy(() => import('./pages/student/ProfilePage'));

// Faculty pages
const FacultyDashboard = lazy(() => import('./pages/faculty/FacultyDashboard'));
const FacultyExaminationsPage = lazy(() => import('./pages/faculty/ExaminationsPage'));
const FacultyQuestionPapersPage = lazy(() => import('./pages/faculty/QuestionPapersPage'));
const FacultySeatingPage = lazy(() => import('./pages/faculty/SeatingPage'));
const FacultyAttendancePage = lazy(() => import('./pages/faculty/AttendancePage'));
const FacultyUFMPage = lazy(() => import('./pages/faculty/UFMPage'));
const FacultyMarksEntryPage = lazy(() => import('./pages/faculty/MarksEntryPage'));
const FacultyProfilePage = lazy(() => import('./pages/faculty/ProfilePage'));

function ProtectedRoute({ children, roles }: { children: React.ReactNode; roles?: string[] }) {
  const { user, loading } = useAuth();

  if (loading) return <LoadingPage />;
  if (!user) return <Navigate to="/login" replace />;
  if (roles && !roles.includes(user.role)) return <Navigate to={`/${user.role}/dashboard`} replace />;

  return <>{children}</>;
}

function RootRedirect() {
  const { user, loading } = useAuth();
  if (loading) return <LoadingPage />;
  if (!user) return <Navigate to="/login" replace />;
  return <Navigate to={`/${user.role}/dashboard`} replace />;
}

function AppRoutes() {
  return (
    <Suspense fallback={<LoadingPage />}>
      <Routes>
        <Route path="/" element={<RootRedirect />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />

        {/* Admin routes */}
        <Route path="/admin" element={
          <ProtectedRoute roles={['admin']}>
            <Layout />
          </ProtectedRoute>
        }>
          <Route index element={<Navigate to="dashboard" replace />} />
          <Route path="dashboard" element={<AdminDashboard />} />
          <Route path="examinations" element={<ExaminationsPage />} />
          <Route path="registrations" element={<AdminRegistrationsPage />} />
          <Route path="payments" element={<AdminRegistrationsPage />} />
          <Route path="halltickets" element={<AdminHallTicketsPage />} />
          <Route path="timetable" element={<AdminTimetablePage />} />
          <Route path="questionpapers" element={<AdminQuestionPapersPage />} />
          <Route path="seating" element={<AdminSeatingPage />} />
          <Route path="attendance" element={<AdminAttendancePage />} />
          <Route path="marks" element={<AdminMarksPage />} />
          <Route path="results" element={<AdminResultsPage />} />
          <Route path="reports" element={<AdminReportsPage />} />
          <Route path="users" element={<AdminUsersPage />} />
          <Route path="departments" element={<AdminDepartmentsPage />} />
          <Route path="courses" element={<AdminCoursesPage />} />
          <Route path="settings" element={<AdminSettingsPage />} />
          <Route path="profile" element={<AdminSettingsPage />} />
        </Route>

        {/* Student routes */}
        <Route path="/student" element={
          <ProtectedRoute roles={['student']}>
            <Layout />
          </ProtectedRoute>
        }>
          <Route index element={<Navigate to="dashboard" replace />} />
          <Route path="dashboard" element={<StudentDashboard />} />
          <Route path="registration" element={<ExamRegistrationPage />} />
          <Route path="payments" element={<StudentPaymentsPage />} />
          <Route path="halltickets" element={<StudentHallTicketsPage />} />
          <Route path="timetable" element={<StudentTimetablePage />} />
          <Route path="seating" element={<StudentSeatingPage />} />
          <Route path="results" element={<StudentResultsPage />} />
          <Route path="gradecards" element={<StudentGradeCardsPage />} />
          <Route path="profile" element={<StudentProfilePage />} />
        </Route>

        {/* Faculty routes */}
        <Route path="/faculty" element={
          <ProtectedRoute roles={['faculty']}>
            <Layout />
          </ProtectedRoute>
        }>
          <Route index element={<Navigate to="dashboard" replace />} />
          <Route path="dashboard" element={<FacultyDashboard />} />
          <Route path="examinations" element={<FacultyExaminationsPage />} />
          <Route path="questionpapers" element={<FacultyQuestionPapersPage />} />
          <Route path="seating" element={<FacultySeatingPage />} />
          <Route path="attendance" element={<FacultyAttendancePage />} />
          <Route path="ufm" element={<FacultyUFMPage />} />
          <Route path="marks" element={<FacultyMarksEntryPage />} />
          <Route path="profile" element={<FacultyProfilePage />} />
        </Route>

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <ToastProvider>
          <AppRoutes />
        </ToastProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}
