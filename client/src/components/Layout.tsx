import React, { useState, useEffect } from 'react';
import { Link, useLocation, useNavigate, Outlet } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { cn } from '../lib/utils';
import api from '../lib/api';
import {
  LayoutDashboard, Users, GraduationCap, BookOpen, Calendar, FileText,
  ClipboardCheck, Award, Settings, LogOut, Menu, X, Bell, ChevronDown,
  Building2, CreditCard, Armchair, FileQuestion, PenTool, BarChart3,
  User, Shield
} from 'lucide-react';

interface NavItem {
  label: string;
  path: string;
  icon: React.ReactNode;
}

function getNavItems(role: string): NavItem[] {
  if (role === 'admin') {
    return [
      { label: 'Dashboard', path: '/admin/dashboard', icon: <LayoutDashboard size={20} /> },
      { label: 'Examinations', path: '/admin/examinations', icon: <BookOpen size={20} /> },
      { label: 'Registrations', path: '/admin/registrations', icon: <ClipboardCheck size={20} /> },
      { label: 'Payments', path: '/admin/payments', icon: <CreditCard size={20} /> },
      { label: 'Hall Tickets', path: '/admin/halltickets', icon: <FileText size={20} /> },
      { label: 'Timetable', path: '/admin/timetable', icon: <Calendar size={20} /> },
      { label: 'Question Papers', path: '/admin/questionpapers', icon: <FileQuestion size={20} /> },
      { label: 'Seating Plans', path: '/admin/seating', icon: <Armchair size={20} /> },
      { label: 'Attendance & UFM', path: '/admin/attendance', icon: <ClipboardCheck size={20} /> },
      { label: 'Marks', path: '/admin/marks', icon: <PenTool size={20} /> },
      { label: 'Results', path: '/admin/results', icon: <Award size={20} /> },
      { label: 'Reports', path: '/admin/reports', icon: <BarChart3 size={20} /> },
      { label: 'Users', path: '/admin/users', icon: <Users size={20} /> },
      { label: 'Departments', path: '/admin/departments', icon: <Building2 size={20} /> },
      { label: 'Courses', path: '/admin/courses', icon: <GraduationCap size={20} /> },
      { label: 'Settings', path: '/admin/settings', icon: <Settings size={20} /> },
    ];
  }
  if (role === 'faculty') {
    return [
      { label: 'Dashboard', path: '/faculty/dashboard', icon: <LayoutDashboard size={20} /> },
      { label: 'Examinations', path: '/faculty/examinations', icon: <BookOpen size={20} /> },
      { label: 'Question Papers', path: '/faculty/questionpapers', icon: <FileQuestion size={20} /> },
      { label: 'Seating Plans', path: '/faculty/seating', icon: <Armchair size={20} /> },
      { label: 'Attendance', path: '/faculty/attendance', icon: <ClipboardCheck size={20} /> },
      { label: 'UFM Reports', path: '/faculty/ufm', icon: <Shield size={20} /> },
      { label: 'Marks Entry', path: '/faculty/marks', icon: <PenTool size={20} /> },
      { label: 'Profile', path: '/faculty/profile', icon: <User size={20} /> },
    ];
  }
  // Student
  return [
    { label: 'Dashboard', path: '/student/dashboard', icon: <LayoutDashboard size={20} /> },
    { label: 'Exam Registration', path: '/student/registration', icon: <ClipboardCheck size={20} /> },
    { label: 'Payments', path: '/student/payments', icon: <CreditCard size={20} /> },
    { label: 'Hall Tickets', path: '/student/halltickets', icon: <FileText size={20} /> },
    { label: 'Timetable', path: '/student/timetable', icon: <Calendar size={20} /> },
    { label: 'Seating Info', path: '/student/seating', icon: <Armchair size={20} /> },
    { label: 'Results', path: '/student/results', icon: <Award size={20} /> },
    { label: 'Grade Cards', path: '/student/gradecards', icon: <GraduationCap size={20} /> },
    { label: 'Profile', path: '/student/profile', icon: <User size={20} /> },
  ];
}

export default function Layout() {
  const { user, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [notifCount, setNotifCount] = useState(0);
  const [userMenuOpen, setUserMenuOpen] = useState(false);

  const navItems = getNavItems(user?.role || 'student');

  useEffect(() => {
    api.get('/notifications/unread-count')
      .then(res => setNotifCount(res.data.count || 0))
      .catch(() => {});
  }, [location.pathname]);

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Mobile sidebar overlay */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-40 bg-black/50 lg:hidden" onClick={() => setSidebarOpen(false)} />
      )}

      {/* Sidebar */}
      <aside className={cn(
        'fixed inset-y-0 left-0 z-50 w-64 bg-white border-r border-gray-200 transform transition-transform duration-200 ease-in-out lg:translate-x-0',
        sidebarOpen ? 'translate-x-0' : '-translate-x-full'
      )}>
        <div className="flex items-center justify-between h-16 px-4 border-b border-gray-200">
          <Link to={`/${user?.role}/dashboard`} className="flex items-center gap-2">
            <div className="w-8 h-8 bg-blue-600 rounded-lg flex items-center justify-center">
              <GraduationCap className="text-white" size={18} />
            </div>
            <span className="font-bold text-lg text-gray-900">ECMS</span>
          </Link>
          <button onClick={() => setSidebarOpen(false)} className="lg:hidden">
            <X size={20} className="text-gray-500" />
          </button>
        </div>

        <nav className="p-4 space-y-1 overflow-y-auto h-[calc(100vh-4rem)]">
          {navItems.map((item) => (
            <Link
              key={item.path}
              to={item.path}
              onClick={() => setSidebarOpen(false)}
              className={cn(
                'flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors',
                location.pathname === item.path || location.pathname.startsWith(item.path + '/')
                  ? 'bg-blue-50 text-blue-700'
                  : 'text-gray-600 hover:bg-gray-100 hover:text-gray-900'
              )}
            >
              {item.icon}
              {item.label}
            </Link>
          ))}
        </nav>
      </aside>

      {/* Main content */}
      <div className="lg:pl-64">
        {/* Top bar */}
        <header className="sticky top-0 z-30 flex items-center justify-between h-16 px-4 bg-white border-b border-gray-200">
          <button onClick={() => setSidebarOpen(true)} className="lg:hidden">
            <Menu size={24} className="text-gray-600" />
          </button>

          <div className="hidden lg:block">
            <h1 className="text-sm font-medium text-gray-500">
              Examination Cell Management System
            </h1>
          </div>

          <div className="flex items-center gap-4">
            {/* Notifications */}
            <Link to={`/${user?.role}/dashboard`} className="relative p-2 text-gray-500 hover:text-gray-700">
              <Bell size={20} />
              {notifCount > 0 && (
                <span className="absolute -top-0.5 -right-0.5 h-5 w-5 rounded-full bg-red-500 text-white text-xs flex items-center justify-center">
                  {notifCount > 99 ? '99+' : notifCount}
                </span>
              )}
            </Link>

            {/* User menu */}
            <div className="relative">
              <button
                onClick={() => setUserMenuOpen(!userMenuOpen)}
                className="flex items-center gap-2 px-3 py-2 rounded-lg hover:bg-gray-100"
              >
                <div className="w-8 h-8 bg-blue-100 rounded-full flex items-center justify-center">
                  <span className="text-sm font-medium text-blue-700">
                    {user?.firstName?.[0]}{user?.lastName?.[0]}
                  </span>
                </div>
                <div className="hidden sm:block text-left">
                  <div className="text-sm font-medium text-gray-900">{user?.firstName} {user?.lastName}</div>
                  <div className="text-xs text-gray-500 capitalize">{user?.role}</div>
                </div>
                <ChevronDown size={16} className="text-gray-400" />
              </button>

              {userMenuOpen && (
                <>
                  <div className="fixed inset-0 z-10" onClick={() => setUserMenuOpen(false)} />
                  <div className="absolute right-0 mt-2 w-48 bg-white border border-gray-200 rounded-lg shadow-lg z-20 py-1">
                    <Link
                      to={`/${user?.role}/profile`}
                      onClick={() => setUserMenuOpen(false)}
                      className="flex items-center gap-2 px-4 py-2 text-sm text-gray-700 hover:bg-gray-50"
                    >
                      <User size={16} />
                      Profile
                    </Link>
                    <button
                      onClick={handleLogout}
                      className="flex items-center gap-2 w-full px-4 py-2 text-sm text-red-600 hover:bg-red-50"
                    >
                      <LogOut size={16} />
                      Logout
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </header>

        {/* Page content */}
        <main className="p-4 md:p-6 lg:p-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
