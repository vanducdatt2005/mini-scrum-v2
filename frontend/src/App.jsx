import { Suspense, lazy } from "react";
import { BrowserRouter as Router, Routes, Route } from "react-router-dom";
import { Toaster } from 'react-hot-toast';
import { NotificationProvider } from './context/NotificationContext';
import { SocketProvider } from './context/SocketContext';
import ConnectionStatusBanner from './components/ConnectionStatusBanner';
import { SidebarProvider } from './context/SidebarContext';
import { DialogProvider } from './context/DialogContext';
import Register from "./pages/Register";
import Login from "./pages/Login";
import Dashboard from "./pages/Dashboard";

// Code-split heavy and secondary route views
const UserStoryDetail = lazy(() => import("./pages/UserStoryDetail"));
const CreateProject = lazy(() => import("./pages/CreateProject"));
const Backlog = lazy(() => import("./pages/Backlog"));
const EditProject = lazy(() => import('./pages/EditProject'));
const ManageMembers = lazy(() => import('./pages/ManageMembers'));
const BoardPage = lazy(() => import('./pages/Board'));
const StandupPage = lazy(() => import('./pages/StandupPage'));
const Reports = lazy(() => import('./pages/Reports'));
const SprintSummary = lazy(() => import('./pages/SprintSummary'));
const Settings = lazy(() => import('./pages/Settings'));
const PokerRoomPage = lazy(() => import('./pages/PokerRoomPage'));
const HallOfEstimatePage = lazy(() => import('./pages/HallOfEstimatePage'));
const OnboardingPage = lazy(() => import('./pages/OnboardingPage'));
const RetroPage = lazy(() => import('./pages/RetroPage'));

function PageLoader() {
  return (
    <div className="min-h-screen bg-surface flex items-center justify-center p-6">
      <div className="flex flex-col items-center gap-3 text-on-surface-variant">
        <div className="w-8 h-8 border-2 border-primary/20 border-t-primary rounded-full animate-spin" />
        <span className="text-xs font-medium tracking-wide">Đang tải trang...</span>
      </div>
    </div>
  );
}

function App() {
  return (
    <Router>
      <SocketProvider>
        <SidebarProvider>
        <DialogProvider>
        <NotificationProvider>
          <ConnectionStatusBanner />
          <Suspense fallback={<PageLoader />}>
            <Routes>
            <Route path="/" element={<Login />} />
            <Route path="/register" element={<Register />} />
            <Route path="/login" element={<Login />} />
            <Route path="/dashboard" element={<Dashboard />} />
            <Route path="/userstory/:id" element={<UserStoryDetail />} />
            <Route path="/create-project" element={<CreateProject />} />
            <Route path="/projects/:projectId/backlog" element={<Backlog />} />
            <Route path="/projects/:projectId/board" element={<BoardPage />} />
            <Route path="/projects/:projectId/tasks/:taskId" element={<BoardPage />} />
            <Route path="/projects/:projectId/members" element={<ManageMembers />} />
            <Route path="/projects/:projectId/standup" element={<StandupPage />} />
            <Route path="/projects/:projectId/retro" element={<RetroPage />} />
            <Route path="/projects/:projectId/retro/:retroId" element={<RetroPage />} />
            <Route path="/projects/:projectId/reports" element={<Reports />} />
            <Route path="/projects/:projectId/sprints/:sprintId/summary" element={<SprintSummary />} />
            <Route path="/projects/:id/edit" element={<EditProject />} />
            <Route path="/backlog" element={<Backlog />} />
            <Route path="/board" element={<BoardPage />} />
            <Route path="/settings" element={<Settings />} />
            {/* US-033: PLANNING POKER ROOM */}
            <Route path="/poker/:roomCode" element={<PokerRoomPage />} />
            {/* US-040: HALL OF ESTIMATE (BẢNG XẾP HẠNG VUI POKER THEO SPRINT) */}
            <Route path="/projects/:projectId/hall-of-estimate" element={<HallOfEstimatePage />} />
            <Route path="/hall-of-estimate" element={<HallOfEstimatePage />} />
            {/* US-109: ONBOARDING THÀNH VIÊN MỚI */}
            <Route path="/projects/:projectId/onboarding" element={<OnboardingPage />} />
            <Route path="/onboarding" element={<OnboardingPage />} />
          </Routes>
          </Suspense>
        </NotificationProvider>
        </DialogProvider>
      </SidebarProvider>
      </SocketProvider>
      <Toaster position="bottom-right" toastOptions={{ duration: 4000 }} />
    </Router>
  );
}

export default App;
