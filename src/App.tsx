
import {
  useEffect,
  useState,
  type FormEvent,
  type CSSProperties,
} from 'react';

import { useAuth } from './context/AuthContext';
import { supabase } from './lib/supabase';

function App() {
  const {
    user,
    profile,
    loading,
    error,
    signIn,
    signOut,
  } = useAuth();

  // Login state
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loginError, setLoginError] = useState('');
  const [loginMessage, setLoginMessage] = useState('');
  const [signingIn, setSigningIn] = useState(false);

  // Password recovery state
  const [recoveryMode, setRecoveryMode] = useState(false);
  const [forgotMode, setForgotMode] = useState(false);
  const [recoveryComplete, setRecoveryComplete] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [recoveryMessage, setRecoveryMessage] = useState('');
  const [recoveryError, setRecoveryError] = useState('');
  const [recoveryLoading, setRecoveryLoading] = useState(false);

  // Listen for Supabase password recovery events.
  useEffect(() => {
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'PASSWORD_RECOVERY') {
        setRecoveryMode(true);
        setForgotMode(false);
        setRecoveryComplete(false);
        setRecoveryError('');
        setRecoveryMessage('');
      }
    });

    return () => {
      subscription.unsubscribe();
    };
  }, []);

  // Normal login
  async function handleLogin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    setLoginError('');
    setLoginMessage('');
    setSigningIn(true);

    try {
      await signIn(email.trim(), password);
      setPassword('');
    } catch {
      setLoginError(
        'Unable to sign in. Please check your email and password.'
      );
    } finally {
      setSigningIn(false);
    }
  }

  // Request a password recovery email
  async function handleForgotPassword(
    event: FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    setRecoveryError('');
    setRecoveryMessage('');
    setRecoveryLoading(true);

    try {
      const { error: resetError } =
        await supabase.auth.resetPasswordForEmail(
          email.trim(),
          {
            // Works on localhost and the live domain.
            redirectTo: `${window.location.origin}/`,
          }
        );

      if (resetError) {
        throw resetError;
      }

      setRecoveryMessage(
        'Password recovery email sent. Please check your inbox.'
      );
    } catch (err) {
      setRecoveryError(
        err instanceof Error
          ? err.message
          : 'Unable to send recovery email.'
      );
    } finally {
      setRecoveryLoading(false);
    }
  }

  // Save a new password after following the recovery link
  async function handleNewPassword(
    event: FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    setRecoveryError('');
    setRecoveryMessage('');

    if (newPassword.length < 8) {
      setRecoveryError(
        'Your password must have at least 8 characters.'
      );
      return;
    }

    if (newPassword !== confirmPassword) {
      setRecoveryError('The passwords do not match.');
      return;
    }

    setRecoveryLoading(true);

    try {
      const { error: updateError } =
        await supabase.auth.updateUser({
          password: newPassword,
        });

      if (updateError) {
        throw updateError;
      }

      setNewPassword('');
      setConfirmPassword('');
      setRecoveryComplete(true);
      setRecoveryMessage(
        'Your password has been updated successfully.'
      );
    } catch (err) {
      setRecoveryError(
        err instanceof Error
          ? err.message
          : 'Unable to update password.'
      );
    } finally {
      setRecoveryLoading(false);
    }
  }

  // Finish recovery and return to the login screen
  async function finishRecovery() {
    setRecoveryError('');
    setRecoveryLoading(true);

    try {
      await signOut();

      setRecoveryMode(false);
      setForgotMode(false);
      setRecoveryComplete(false);
      setEmail('');
      setPassword('');
      setLoginError('');
      setLoginMessage(
        'Your password has been changed. Please sign in.'
      );
    } catch {
      setRecoveryError(
        'Your password was changed, but we could not complete sign-out. Please try again.'
      );
    } finally {
      setRecoveryLoading(false);
    }
  }

  // Sign out
  async function handleLogout() {
    try {
      await signOut();

      setEmail('');
      setPassword('');
      setLoginError('');
      setLoginMessage('');
      setRecoveryMessage('');
      setRecoveryError('');
    } catch {
      setLoginError('Unable to sign out. Please try again.');
    }
  }

  // Shared logo
  const Logo = () => (
    <img
      src="/assets/images/perl-finc-logo.png"
      alt="Perl Finc Solutions"
      style={styles.logo}
    />
  );

  // Application navigation and operational dashboard
  type ModuleKey =
    | 'dashboard'
    | 'clients'
    | 'insurers'
    | 'products'
    | 'quotations'
    | 'payments'
    | 'policies'
    | 'renewals'
    | 'documents'
    | 'reports'
    | 'users';

  type ModuleConfig = {
    key: ModuleKey;
    label: string;
    table?: string;
    description: string;
    columns: string[];
    adminOnly?: boolean;
  };

  const modules: ModuleConfig[] = [
    { key: 'dashboard', label: 'Dashboard', description: 'Your brokerage activity at a glance.', columns: [] },
    { key: 'clients', label: 'Clients', table: 'clients', description: 'Client register and contact information.', columns: ['client_type', 'first_name', 'last_name', 'company_name', 'phone', 'email'] },
    { key: 'insurers', label: 'Insurers', table: 'insurers', description: 'Insurance companies and integration status.', columns: ['name', 'contact_email', 'contact_phone', 'integration_status', 'is_active'], },
    { key: 'products', label: 'Insurance Products', table: 'insurance_products', description: 'Products configured for each insurer.', columns: ['name', 'insurer_id', 'category_id', 'description', 'is_active'] },
    { key: 'quotations', label: 'Quotations', table: 'quotations', description: 'Quotation requests, options and client decisions.', columns: ['quotation_number', 'client_id', 'status', 'quotation_date', 'valid_until', 'quoted_total', 'currency'] },
    { key: 'payments', label: 'Payments', table: 'payments', description: 'Payment records and reconciliation status.', columns: ['client_id', 'amount', 'currency', 'payment_method', 'payment_status', 'transaction_reference', 'payment_date'] },
    { key: 'policies', label: 'Policies', table: 'policies', description: 'Insurer-issued policy records and servicing dates.', columns: ['policy_number', 'client_id', 'insurer_id', 'status', 'start_date', 'end_date', 'premium_amount', 'currency'] },
    { key: 'renewals', label: 'Renewals', table: 'renewals', description: 'Upcoming renewal follow-ups and outcomes.', columns: ['policy_id', 'due_date', 'status', 'notes'] },
    { key: 'documents', label: 'Documents', table: 'documents', description: 'Document register and secure storage references.', columns: ['client_id', 'document_type', 'file_name', 'mime_type', 'created_at'] },
    { key: 'reports', label: 'Reports', description: 'Management reporting and operational summaries.', columns: [] },
    { key: 'users', label: 'User Management', table: 'profiles', description: 'Staff accounts and access roles.', columns: ['full_name', 'email', 'role', 'is_active'], adminOnly: true },
  ];

  const [activeModule, setActiveModule] = useState<ModuleKey>('dashboard');
  const [moduleRecords, setModuleRecords] = useState<Record<string, unknown>[]>([]);
  const [moduleLoading, setModuleLoading] = useState(false);
  const [moduleError, setModuleError] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [dashboardStats, setDashboardStats] = useState({
    clients: 0,
    quotations: 0,
    policies: 0,
    renewals: 0,
  });
  const [statsLoading, setStatsLoading] = useState(true);

  const visibleModules = modules.filter(
    (module) => !module.adminOnly || profile?.role === 'admin'
  );
  const selectedModule = modules.find((module) => module.key === activeModule) ?? modules[0];

  useEffect(() => {
    let cancelled = false;

    async function loadDashboardStats() {
      setStatsLoading(true);
      const today = new Date();
      const inThirtyDays = new Date();
      inThirtyDays.setDate(today.getDate() + 30);
      const todayString = today.toISOString().slice(0, 10);
      const futureString = inThirtyDays.toISOString().slice(0, 10);

      const [clientsResult, quotationsResult, policiesResult, renewalsResult] =
        await Promise.all([
          supabase.from('clients').select('id', { count: 'exact', head: true }),
          supabase.from('quotations').select('id', { count: 'exact', head: true })
            .in('status', ['draft', 'pending', 'shared']),
          supabase.from('policies').select('id', { count: 'exact', head: true })
            .eq('status', 'active'),
          supabase.from('renewals').select('id', { count: 'exact', head: true })
            .gte('due_date', todayString).lte('due_date', futureString)
            .in('status', ['upcoming', 'contacted', 'in_progress']),
        ]);

      if (cancelled) return;

      const firstError = clientsResult.error || quotationsResult.error ||
        policiesResult.error || renewalsResult.error;

      if (firstError) {
        setModuleError(`Dashboard data could not be fully loaded: ${firstError.message}`);
      } else {
        setDashboardStats({
          clients: clientsResult.count ?? 0,
          quotations: quotationsResult.count ?? 0,
          policies: policiesResult.count ?? 0,
          renewals: renewalsResult.count ?? 0,
        });
      }
      setStatsLoading(false);
    }

    if (user && profile?.is_active && activeModule === 'dashboard') {
      void loadDashboardStats();
    }

    return () => {
      cancelled = true;
    };
  }, [user?.id, profile?.is_active, activeModule]);

  useEffect(() => {
    let cancelled = false;

    async function loadModuleRecords() {
      const config = modules.find((module) => module.key === activeModule);
      if (!config?.table || activeModule === 'reports') {
        setModuleRecords([]);
        setModuleLoading(false);
        return;
      }

      setModuleLoading(true);
      setModuleError('');

      // The profile list is restricted to administrators by the database RLS policies.
      const { data, error: queryError } = await supabase
        .from(config.table as any)
        .select('*')
        .order('created_at', { ascending: false })
        .limit(100);

      if (cancelled) return;

      if (queryError) {
        setModuleRecords([]);
        setModuleError(queryError.message);
      } else {
        setModuleRecords((data ?? []) as Record<string, unknown>[]);
      }
      setModuleLoading(false);
    }

    if (user && profile?.is_active && activeModule !== 'dashboard' && activeModule !== 'reports') {
      void loadModuleRecords();
    } else {
      setModuleRecords([]);
      setModuleLoading(false);
      if (activeModule === 'dashboard') setModuleError('');
    }

    return () => {
      cancelled = true;
    };
  }, [user?.id, profile?.is_active, activeModule]);


  // Password updated successfully
  if (recoveryMode && recoveryComplete) {
    return (
      <main style={styles.page}>
        <section style={styles.loginCard}>
          <div style={styles.brand}>
            <Logo />
            <h1 style={styles.heading}>Password updated</h1>
            <p style={styles.message}>
              Your password has been changed successfully.
              You can now return to the sign-in page.
            </p>
          </div>

          {recoveryError && (
            <div style={styles.error}>{recoveryError}</div>
          )}

          <button
            type="button"
            onClick={finishRecovery}
            disabled={recoveryLoading}
            style={styles.button}
          >
            {recoveryLoading
              ? 'Please wait...'
              : 'Continue to sign in'}
          </button>
        </section>
      </main>
    );
  }

  // Set a new password
  if (recoveryMode) {
    return (
      <main style={styles.page}>
        <section style={styles.loginCard}>
          <div style={styles.brand}>
            <Logo />
            <h1 style={styles.heading}>Reset your password</h1>
            <p style={styles.message}>
              Choose a new password for your Perl Finc account.
            </p>
          </div>

          <form onSubmit={handleNewPassword} style={styles.form}>
            <label htmlFor="new-password" style={styles.label}>
              New password
            </label>

            <input
              id="new-password"
              type="password"
              autoComplete="new-password"
              placeholder="Enter new password"
              value={newPassword}
              onChange={(event) => setNewPassword(event.target.value)}
              minLength={8}
              required
              style={styles.input}
            />

            <label htmlFor="confirm-password" style={styles.label}>
              Confirm new password
            </label>

            <input
              id="confirm-password"
              type="password"
              autoComplete="new-password"
              placeholder="Confirm new password"
              value={confirmPassword}
              onChange={(event) => setConfirmPassword(event.target.value)}
              minLength={8}
              required
              style={styles.input}
            />

            {recoveryError && (
              <div style={styles.error}>{recoveryError}</div>
            )}

            <button
              type="submit"
              disabled={recoveryLoading}
              style={{
                ...styles.button,
                opacity: recoveryLoading ? 0.7 : 1,
              }}
            >
              {recoveryLoading
                ? 'Updating password...'
                : 'Update password'}
            </button>
          </form>
        </section>
      </main>
    );
  }

  // Forgot password
  if (forgotMode) {
    return (
      <main style={styles.page}>
        <section style={styles.loginCard}>
          <div style={styles.brand}>
            <Logo />
            <h1 style={styles.heading}>Reset your password</h1>
            <p style={styles.message}>
              Enter your account email and we will send a secure
              password recovery link.
            </p>
          </div>

          <form onSubmit={handleForgotPassword} style={styles.form}>
            <label htmlFor="recovery-email" style={styles.label}>
              Email address
            </label>

            <input
              id="recovery-email"
              type="email"
              autoComplete="email"
              placeholder="name@company.com"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              required
              style={styles.input}
            />

            {recoveryError && (
              <div style={styles.error}>{recoveryError}</div>
            )}

            {recoveryMessage && (
              <div style={styles.success}>{recoveryMessage}</div>
            )}

            <button
              type="submit"
              disabled={recoveryLoading}
              style={{
                ...styles.button,
                opacity: recoveryLoading ? 0.7 : 1,
              }}
            >
              {recoveryLoading
                ? 'Sending...'
                : 'Send reset link'}
            </button>
          </form>

          <button
            type="button"
            onClick={() => {
              setForgotMode(false);
              setRecoveryError('');
              setRecoveryMessage('');
            }}
            style={styles.secondaryButton}
          >
            Back to sign in
          </button>
        </section>
      </main>
    );
  }

  // Initial application loading
  if (loading) {
    return (
      <main style={styles.page}>
        <div style={styles.loading}>Loading Perl Finc...</div>
      </main>
    );
  }

  // Login screen
  if (!user) {
    return (
      <main style={styles.page}>
        <section style={styles.loginCard}>
          <div style={styles.brand}>
            <Logo />
            <p style={styles.subtitle}>
              Insurance Brokerage Management System
            </p>
            <h1 style={styles.heading}>Welcome back</h1>
            <p style={styles.message}>
              Sign in to manage clients, quotations and policy servicing.
            </p>
          </div>

          <form onSubmit={handleLogin} style={styles.form}>
            <label htmlFor="email" style={styles.label}>
              Email address
            </label>

            <input
              id="email"
              type="email"
              autoComplete="username"
              placeholder="name@company.com"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              required
              style={styles.input}
            />

            <label htmlFor="password" style={styles.label}>
              Password
            </label>

            <input
              id="password"
              type="password"
              autoComplete="current-password"
              placeholder="Enter your password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
              style={styles.input}
            />

            <button
              type="button"
              onClick={() => {
                setForgotMode(true);
                setRecoveryError('');
                setRecoveryMessage('');
                setLoginError('');
              }}
              style={styles.forgotButton}
            >
              Forgot password?
            </button>

            {loginMessage && (
              <div style={styles.success}>{loginMessage}</div>
            )}

            {(loginError || error) && (
              <div style={styles.error}>
                {loginError || error}
              </div>
            )}

            <button
              type="submit"
              disabled={signingIn}
              style={{
                ...styles.button,
                opacity: signingIn ? 0.7 : 1,
              }}
            >
              {signingIn ? 'Signing in...' : 'Sign in'}
            </button>
          </form>

          <p style={styles.footer}>
            Secure access for authorised Perl Finc personnel.
          </p>
        </section>
      </main>
    );
  }

  // Profile unavailable
  if (!profile) {
    return (
      <main style={styles.page}>
        <section style={styles.loginCard}>
          <h2 style={styles.messageTitle}>Profile unavailable</h2>
          <p style={styles.message}>
            Your account is signed in, but your application profile
            could not be loaded. Please contact the administrator.
          </p>
          <button onClick={handleLogout} style={styles.button}>
            Sign out
          </button>
        </section>
      </main>
    );
  }

  // Inactive account
  if (!profile.is_active) {
    return (
      <main style={styles.page}>
        <section style={styles.loginCard}>
          <h2 style={styles.messageTitle}>Account disabled</h2>
          <p style={styles.message}>
            Your Perl Finc account is currently inactive.
            Please contact the administrator.
          </p>
          <button onClick={handleLogout} style={styles.button}>
            Sign out
          </button>
        </section>
      </main>
    );
  }

  function openModule(key: ModuleKey) {
    setActiveModule(key);
    setSearchTerm('');
    setModuleError('');
  }

  function displayValue(value: unknown): string {
    if (value === null || value === undefined || value === '') return '—';
    if (typeof value === 'boolean') return value ? 'Yes' : 'No';
    if (typeof value === 'object') return '[record]';
    return String(value);
  }

  const filteredRecords = moduleRecords.filter((record) => {
    if (!searchTerm.trim()) return true;
    const haystack = Object.values(record).map(displayValue).join(' ').toLowerCase();
    return haystack.includes(searchTerm.toLowerCase());
  });

  function renderDashboard() {
    const statCards = [
      { label: 'Registered clients', value: dashboardStats.clients, module: 'clients' as ModuleKey, hint: 'Client register' },
      { label: 'Open quotations', value: dashboardStats.quotations, module: 'quotations' as ModuleKey, hint: 'Draft, pending or shared' },
      { label: 'Active policies', value: dashboardStats.policies, module: 'policies' as ModuleKey, hint: 'Currently active' },
      { label: 'Renewals in 30 days', value: dashboardStats.renewals, module: 'renewals' as ModuleKey, hint: 'Upcoming follow-ups' },
    ];

    return (
      <>
        <div style={styles.dashboardIntro}>
          <div>
            <p style={styles.eyebrow}>BROKERAGE OPERATIONS</p>
            <h2 style={styles.pageTitle}>Good to see you, {profile?.full_name || 'Team member'}</h2>
            <p style={styles.pageDescription}>Here is the current position of your Perl Finc portfolio.</p>
          </div>
          <div style={styles.datePill}>{new Date().toLocaleDateString('en-KE', { day: 'numeric', month: 'long', year: 'numeric' })}</div>
        </div>

        <div style={styles.statGrid}>
          {statCards.map((card) => (
            <button key={card.label} type="button" onClick={() => openModule(card.module)} style={styles.statCard}>
              <span style={styles.statLabel}>{card.label}</span>
              <strong style={styles.statValue}>{statsLoading ? '…' : card.value}</strong>
              <span style={styles.statHint}>{card.hint} ↗</span>
            </button>
          ))}
        </div>

        <section style={styles.quickSection}>
          <div style={styles.sectionHeadingRow}>
            <div>
              <h3 style={styles.sectionTitle}>Workspace</h3>
              <p style={styles.pageDescription}>Select a module to continue working.</p>
            </div>
          </div>
          <div style={styles.moduleGrid}>
            {visibleModules.filter((module) => module.key !== 'dashboard').map((module) => (
              <button key={module.key} type="button" onClick={() => openModule(module.key)} style={styles.moduleCard}>
                <span style={styles.moduleCardTitle}>{module.label}</span>
                <span style={styles.moduleCardDescription}>{module.description}</span>
                <span style={styles.moduleArrow}>Open module →</span>
              </button>
            ))}
          </div>
        </section>
        <p style={styles.dashboardFootnote}>Figures are live counts from the Perl Finc database. Use the module screens to review individual records.</p>
      </>
    );
  }

  function renderModule() {
    if (activeModule === 'reports') {
      return (
        <section style={styles.panel}>
          <h2 style={styles.pageTitle}>Reports</h2>
          <p style={styles.pageDescription}>Management reporting will be built on verified operational records.</p>
          <div style={styles.reportSummary}>
            <div><span>Clients</span><strong>{dashboardStats.clients}</strong></div>
            <div><span>Open quotations</span><strong>{dashboardStats.quotations}</strong></div>
            <div><span>Active policies</span><strong>{dashboardStats.policies}</strong></div>
            <div><span>Renewals due soon</span><strong>{dashboardStats.renewals}</strong></div>
          </div>
          <p style={styles.notice}>This is an initial summary. Financial and performance reports will be added after the underlying workflows are complete.</p>
        </section>
      );
    }

    const columns = selectedModule.columns;
    return (
      <section style={styles.panel}>
        <div style={styles.moduleToolbar}>
          <div>
            <p style={styles.eyebrow}>PERL FINC WORKSPACE</p>
            <h2 style={styles.pageTitle}>{selectedModule.label}</h2>
            <p style={styles.pageDescription}>{selectedModule.description}</p>
          </div>
          <button type="button" onClick={() => openModule('dashboard')} style={styles.secondaryButton}>Back to dashboard</button>
        </div>

        {moduleError && <div style={styles.error}>{moduleError}</div>}
       
        {activeModule === 'users' && profile?.role !== 'admin' ? (
        <div style={styles.notice}>User management is available to administrators only.</div>
        ) : (
          <>
            <div style={styles.listToolbar}>
              <input
                type="search"
                aria-label={`Search ${selectedModule.label}`}
                placeholder={`Search ${selectedModule.label.toLowerCase()}...`}
                value={searchTerm}
                onChange={(event) => setSearchTerm(event.target.value)}
                style={styles.searchInput}
              />
              <span style={styles.recordCount}>{filteredRecords.length} record(s)</span>
            </div>

            {moduleLoading ? (
              <div style={styles.emptyState}>Loading {selectedModule.label.toLowerCase()}…</div>
            ) : filteredRecords.length === 0 ? (
              <div style={styles.emptyState}>
                <strong>No records found</strong>
                <span>{searchTerm ? 'Try a different search term.' : 'Records will appear here when they are added to the system.'}</span>
              </div>
            ) : (
              <div style={styles.tableWrap}>
                <table style={styles.dataTable}>
                  <thead>
                    <tr>
                      {columns.map((column) => <th key={column}>{column.replace(/_/g, ' ')}</th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {filteredRecords.map((record, index) => (
                      <tr key={String(record.id ?? index)}>
                        {columns.map((column) => (
                          <td key={column}>{displayValue(record[column])}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <p style={styles.tableFootnote}>Showing up to 100 most recently created records. This first pass provides live viewing and search; record creation, editing and document actions will be added module by module.</p>
          </>
        )}
      </section>
    );
  }

  // Authenticated application shell
  return (
    <main style={styles.dashboard}>
      <style>{`
        @media (max-width: 760px) {
          .perl-finc-unused { display: none; }
        }
        table th, table td {
          padding: 12px 10px;
          border-bottom: 1px solid #edf0ec;
          white-space: nowrap;
        }
        table th {
          color: #718078;
          font-size: 11px;
          text-transform: uppercase;
          letter-spacing: .5px;
          background: #fafbf9;
        }
        @media (max-width: 900px) {
          .perl-finc-shell { grid-template-columns: 1fr !important; }
        }
      `}</style>
      <header style={styles.header}>
        <img
          src="/assets/images/perl-finc-logo.png"
          alt="Perl Finc Solutions"
          style={styles.dashboardLogo}
        />
        <div style={styles.headerRight}>
          <span style={styles.signedInAs}>{profile.full_name || user.email} · {profile.role.toUpperCase()}</span>
          <button onClick={handleLogout} style={styles.logoutButton}>Sign out</button>
        </div>
      </header>

      <div className="perl-finc-shell" style={styles.appLayout}>
        <aside style={styles.sidebar}>
          <p style={styles.sidebarLabel}>MAIN MENU</p>
          {visibleModules.map((module) => (
            <button
              key={module.key}
              type="button"
              onClick={() => openModule(module.key)}
              style={{
                ...styles.navButton,
                ...(activeModule === module.key ? styles.navButtonActive : {}),
              }}
            >
              <span>{module.label}</span>
              {activeModule === module.key && <span>›</span>}
            </button>
          ))}
          <div style={styles.sidebarNote}>Secure brokerage workspace</div>
        </aside>

        <section style={styles.mainContent}>
          {activeModule === 'dashboard' ? renderDashboard() : renderModule()}
        </section>
      </div>
    </main>
  );
}

// Application styling
const styles: Record<string, CSSProperties> = {
  page: {
    minHeight: '100vh',
    width: '100%',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    padding: '24px',
    boxSizing: 'border-box',
    background: '#f4f1e9',
    fontFamily: 'Arial, sans-serif',
  },

  loginCard: {
    width: '100%',
    maxWidth: '620px',
    background: '#ffffff',
    borderRadius: '18px',
    padding: '42px',
    boxSizing: 'border-box',
    boxShadow: '0 12px 35px rgba(0,0,0,0.08)',
  },

  brand: {
    textAlign: 'center',
    marginBottom: '30px',
  },

  logo: {
    display: 'block',
    width: '230px',
    maxWidth: '100%',
    height: '170px',
    objectFit: 'contain',
    margin: '0 auto 8px',
  },

  subtitle: {
    color: '#64748b',
    fontSize: '14px',
    fontWeight: 700,
    letterSpacing: '2px',
    textTransform: 'uppercase',
    marginTop: '8px',
  },

  heading: {
    color: '#174f3e',
    fontSize: '30px',
    margin: '20px 0 8px',
  },

  form: {
    display: 'flex',
    flexDirection: 'column',
    gap: '10px',
  },

  label: {
    color: '#183f34',
    fontWeight: 600,
    fontSize: '14px',
    marginTop: '12px',
  },

  input: {
    width: '100%',
    boxSizing: 'border-box',
    padding: '15px',
    border: '1px solid #d7ded9',
    borderRadius: '8px',
    background: '#ffffff',
    color: '#26332e',
    fontSize: '15px',
    outlineColor: '#174f3e',
  },

  button: {
    width: '100%',
    border: 'none',
    borderRadius: '8px',
    padding: '15px',
    marginTop: '20px',
    background: '#174f3e',
    color: '#ffffff',
    fontSize: '15px',
    fontWeight: 600,
    cursor: 'pointer',
  },

  forgotButton: {
    background: 'transparent',
    border: 'none',
    color: '#174f3e',
    textAlign: 'right',
    cursor: 'pointer',
    padding: '5px 0',
    fontSize: '13px',
  },

  secondaryButton: {
    width: '100%',
    background: 'transparent',
    color: '#174f3e',
    border: '1px solid #174f3e',
    borderRadius: '8px',
    padding: '12px',
    marginTop: '15px',
    cursor: 'pointer',
  },

  error: {
    background: '#fff0ef',
    color: '#a12e27',
    borderRadius: '7px',
    padding: '12px',
    fontSize: '13px',
    lineHeight: 1.5,
  },

  success: {
    background: '#edf8f0',
    color: '#176e3c',
    borderRadius: '7px',
    padding: '12px',
    fontSize: '13px',
    lineHeight: 1.5,
  },

  footer: {
    textAlign: 'center',
    color: '#7b8490',
    fontSize: '12px',
    marginTop: '30px',
  },

  loading: {
    color: '#174f3e',
    fontSize: '16px',
    fontWeight: 600,
  },

  messageTitle: {
    color: '#174f3e',
    textAlign: 'center',
    marginBottom: '12px',
  },

  message: {
    textAlign: 'center',
    color: '#64748b',
    lineHeight: 1.6,
    fontSize: '14px',
  },

  dashboard: {
    minHeight: '100vh',
    width: '100%',
    background: '#f4f1e9',
    fontFamily: 'Arial, sans-serif',
  },

  header: {
    background: '#ffffff',
    padding: '12px 28px',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    boxShadow: '0 2px 8px rgba(0,0,0,0.05)',
    minHeight: '76px',
    boxSizing: 'border-box',
  },

  dashboardLogo: {
    width: '110px',
    height: '75px',
    objectFit: 'contain',
  },

  logoutButton: {
    background: '#174f3e',
    color: '#ffffff',
    border: 'none',
    borderRadius: '6px',
    padding: '10px 20px',
    cursor: 'pointer',
  },

  welcome: {
    padding: '35px 40px 20px',
  },

  welcomeTitle: {
    color: '#174f3e',
    fontSize: '27px',
    margin: '0 0 8px',
  },

  role: {
    color: '#64748b',
    fontSize: '13px',
  },

  content: {
    padding: '20px 40px 40px',
  },

  sectionTitle: {
    color: '#174f3e',
    fontSize: '20px',
    marginBottom: '20px',
  },

  menuGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
    gap: '16px',
  },

  menuCard: {
    background: '#ffffff',
    padding: '24px 18px',
    borderRadius: '9px',
    color: '#174f3e',
    fontWeight: 600,
    boxShadow: '0 3px 12px rgba(0,0,0,0.04)',
  },


  dashboardIntro: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: '20px',
    flexWrap: 'wrap',
    marginBottom: '26px',
  },
  eyebrow: {
    color: '#6b8d7e',
    fontSize: '11px',
    fontWeight: 700,
    letterSpacing: '1.8px',
    margin: '0 0 8px',
  },
  pageTitle: {
    color: '#174f3e',
    fontSize: '25px',
    margin: '0 0 8px',
  },
  pageDescription: {
    color: '#64748b',
    fontSize: '14px',
    margin: 0,
    lineHeight: 1.5,
  },
  datePill: {
    color: '#315f50',
    background: '#e7eee8',
    borderRadius: '20px',
    padding: '9px 14px',
    fontSize: '12px',
    fontWeight: 600,
  },
  statGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))',
    gap: '16px',
    marginBottom: '34px',
  },
  statCard: {
    textAlign: 'left',
    background: '#ffffff',
    border: '1px solid #e8e8e1',
    borderRadius: '12px',
    padding: '20px',
    cursor: 'pointer',
    display: 'flex',
    flexDirection: 'column',
    gap: '9px',
    boxShadow: '0 4px 14px rgba(20,50,40,0.04)',
  },
  statLabel: { color: '#64748b', fontSize: '13px' },
  statValue: { color: '#174f3e', fontSize: '32px', lineHeight: 1.1 },
  statHint: { color: '#6b8d7e', fontSize: '12px' },
  quickSection: { marginTop: '10px' },
  sectionHeadingRow: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: '16px',
  },
  moduleGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
    gap: '14px',
  },
  moduleCard: {
    textAlign: 'left',
    display: 'flex',
    flexDirection: 'column',
    gap: '9px',
    minHeight: '125px',
    background: '#ffffff',
    border: '1px solid #e8e8e1',
    borderRadius: '11px',
    padding: '18px',
    cursor: 'pointer',
    boxShadow: '0 3px 12px rgba(0,0,0,0.035)',
  },
  moduleCardTitle: { color: '#174f3e', fontWeight: 700, fontSize: '15px' },
  moduleCardDescription: { color: '#64748b', fontSize: '12px', lineHeight: 1.45, flex: 1 },
  moduleArrow: { color: '#2b8062', fontSize: '12px', fontWeight: 700 },
  dashboardFootnote: { color: '#89928d', fontSize: '12px', marginTop: '24px' },
  appLayout: {
    display: 'grid',
    gridTemplateColumns: '230px minmax(0, 1fr)',
    minHeight: 'calc(100vh - 100px)',
  },
  sidebar: {
    background: '#ffffff',
    borderRight: '1px solid #e7e8e2',
    padding: '24px 14px',
    display: 'flex',
    flexDirection: 'column',
    gap: '6px',
  },
  sidebarLabel: {
    color: '#91a098',
    fontSize: '10px',
    fontWeight: 700,
    letterSpacing: '1.5px',
    padding: '0 12px',
    margin: '0 0 12px',
  },
  navButton: {
    width: '100%',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    textAlign: 'left',
    padding: '11px 12px',
    border: 'none',
    borderRadius: '7px',
    background: 'transparent',
    color: '#42564d',
    fontSize: '13px',
    cursor: 'pointer',
  },
  navButtonActive: {
    background: '#eaf1ec',
    color: '#174f3e',
    fontWeight: 700,
  },
  sidebarNote: {
    marginTop: 'auto',
    padding: '16px 12px 0',
    color: '#94a39b',
    fontSize: '11px',
    borderTop: '1px solid #edf0ec',
  },
  mainContent: {
    minWidth: 0,
    padding: '32px',
  },
  headerRight: {
    display: 'flex',
    alignItems: 'center',
    gap: '18px',
  },
  signedInAs: { color: '#64748b', fontSize: '12px' },
  panel: {
    background: '#ffffff',
    border: '1px solid #e8e8e1',
    borderRadius: '12px',
    padding: '26px',
    boxShadow: '0 4px 14px rgba(20,50,40,0.035)',
  },
  moduleToolbar: {
    display: 'flex',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: '20px',
    flexWrap: 'wrap',
    marginBottom: '22px',
  },
  listToolbar: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: '15px',
    margin: '20px 0',
  },
  searchInput: {
    width: 'min(100%, 380px)',
    boxSizing: 'border-box',
    padding: '11px 13px',
    border: '1px solid #d7ded9',
    borderRadius: '7px',
    color: '#26332e',
    fontSize: '13px',
  },
  recordCount: { color: '#7b8490', fontSize: '12px' },
  tableWrap: { overflowX: 'auto', width: '100%' },
  dataTable: {
    width: '100%',
    borderCollapse: 'collapse',
    textAlign: 'left',
    fontSize: '12px',
    color: '#40534a',
  },
  emptyState: {
    minHeight: '150px',
    display: 'flex',
    flexDirection: 'column',
    justifyContent: 'center',
    alignItems: 'center',
    gap: '8px',
    color: '#64748b',
    background: '#fafbf9',
    border: '1px dashed #dce4dd',
    borderRadius: '9px',
    fontSize: '13px',
  },
  tableFootnote: { color: '#89928d', fontSize: '11px', marginTop: '18px' },
  reportSummary: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
    gap: '12px',
    marginTop: '24px',
  },
  notice: {
    marginTop: '18px',
    padding: '14px',
    borderRadius: '8px',
    background: '#f4f7f4',
    color: '#53675d',
    fontSize: '13px',
    lineHeight: 1.5,
  },

};

export default App;
