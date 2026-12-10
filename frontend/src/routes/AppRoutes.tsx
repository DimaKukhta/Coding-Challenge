import { Link, Route, Routes, useNavigate, useParams } from 'react-router';
import type { Account } from '../api/auth';
import { ApiError } from '../api/client';
import { SignInForm } from '../features/auth/SignInForm';
import { useSession } from '../features/auth/useSession';
import { AppShell } from '../features/shell/AppShell';
import { ReportPage } from '../features/trips/ReportPage';
import { TripForm } from '../features/trips/TripForm';
import { TripsPage } from '../features/trips/TripsPage';
import { Feedback } from '../ui/Feedback';
import workspace from '../features/trips/Workspace.module.css';

function NewTripRoute({ token, account }: { token: string; account: Account }) {
  const navigate = useNavigate();
  if (account.role !== 'employee') return <p>Page not found.</p>;

  return (
    <div className={workspace.stack}>
      <div>
        <Link to="/">‹ Your trips</Link>
      </div>
      <section className={workspace.panel} aria-labelledby="new-trip">
        <h1 id="new-trip">New trip</h1>
        <TripForm token={token} onCreated={(id) => navigate(`/reports/${id}`)} />
      </section>
    </div>
  );
}

function ReportRoute({ token, account }: { token: string; account: Account }) {
  const { id } = useParams();
  const navigate = useNavigate();
  if (!id) return <p>Page not found.</p>;
  return (
    <ReportPage
      key={id}
      id={id}
      token={token}
      account={account}
      onReturned={() => void navigate('/')}
    />
  );
}

export function AppRoutes() {
  const { token, account, onSignIn, signOut } = useSession();

  if (!token || (account.error instanceof ApiError && account.error.status === 401)) {
    return (
      <AppShell>
        <SignInForm onSignIn={onSignIn} />
      </AppShell>
    );
  }
  if (account.isPending)
    return (
      <AppShell>
        <Feedback tone="status">Loading account…</Feedback>
      </AppShell>
    );
  if (account.isError)
    return (
      <AppShell>
        <Feedback tone="error">Unable to load your account.</Feedback>
      </AppShell>
    );

  return (
    <AppShell
      onSignOut={() => signOut.mutate(token)}
      signOutPending={signOut.isPending}
      signOutFailed={signOut.isError && signOut.variables === token}
    >
      <Routes>
        <Route path="/" element={<TripsPage token={token} account={account.data} />} />
        <Route path="/trips/new" element={<NewTripRoute token={token} account={account.data} />} />
        <Route path="/reports/:id" element={<ReportRoute token={token} account={account.data} />} />
        <Route path="*" element={<p>Page not found.</p>} />
      </Routes>
    </AppShell>
  );
}
