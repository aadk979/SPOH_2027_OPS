import { Route, Routes } from 'react-router';
import { LoginPage } from './features/auth/LoginPage';
import { BreaksPage } from './features/breaks/BreaksPage';
import { CountPage } from './features/counting/CountPage';
import { DashboardPage } from './features/dashboard/DashboardPage';
import { GiftsPage } from './features/gifts/GiftsPage';
import { DeploymentPage } from './features/deployment/DeploymentPage';
import { MyDutyPage } from './features/duty/MyDutyPage';
import { PeoplePage } from './features/people/PeoplePage';
import { RosterImportPage } from './features/roster/RosterImportPage';
import { SetupPage } from './features/setup/SetupPage';
import { TeamPage } from './features/team/TeamPage';
import { AppShell } from './layout/AppShell';
import { HomeRedirect, RequireAuth, RequireBreakManager, RequireTier } from './layout/guards';
import { ComingSoonPage } from './pages/ComingSoonPage';
import { MorePage } from './pages/MorePage';

/** Route table. Placeholders show where later slices plug in (engineering/04_planning). */
export function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route
        element={
          <RequireAuth>
            <AppShell />
          </RequireAuth>
        }
      >
        <Route index element={<HomeRedirect />} />
        <Route path="duty" element={<MyDutyPage />} />
        <Route path="count" element={<CountPage />} />
        <Route path="gifts" element={<GiftsPage />} />
        <Route path="more" element={<MorePage />} />
        <Route
          path="team"
          element={
            <RequireTier tier="ic">
              <TeamPage />
            </RequireTier>
          }
        />
        <Route
          path="breaks"
          element={
            <RequireBreakManager>
              <BreaksPage />
            </RequireBreakManager>
          }
        />
        <Route
          path="dashboard"
          element={
            <RequireTier tier="admin">
              <DashboardPage />
            </RequireTier>
          }
        />
        <Route
          path="deployment"
          element={
            <RequireTier tier="admin">
              <DeploymentPage />
            </RequireTier>
          }
        />
        <Route
          path="setup"
          element={
            <RequireTier tier="admin">
              <SetupPage />
            </RequireTier>
          }
        />
        <Route
          path="reports"
          element={
            <RequireTier tier="admin">
              <ComingSoonPage title="Reports" slice="S7" />
            </RequireTier>
          }
        />
        <Route
          path="people"
          element={
            <RequireTier tier="admin">
              <PeoplePage />
            </RequireTier>
          }
        />
        <Route
          path="people/import"
          element={
            <RequireTier tier="cc">
              <RosterImportPage />
            </RequireTier>
          }
        />
        <Route path="*" element={<HomeRedirect />} />
      </Route>
    </Routes>
  );
}
