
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
  const [signingIn, setSigningIn] = useState(false);

  // Password recovery state
  const [recoveryMode, setRecoveryMode] = useState(false);
  const [forgotMode, setForgotMode] = useState(false);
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
            redirectTo: 'http://localhost:5173',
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

      setRecoveryMessage(
        'Password updated successfully. You can now sign in.'
      );

      setNewPassword('');
      setConfirmPassword('');
      setRecoveryMode(false);
      setForgotMode(false);

      await signOut();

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

  // Sign out
  async function handleLogout() {
    try {
      await signOut();

      setEmail('');
      setPassword('');
      setLoginError('');
      setRecoveryMessage('');
      setRecoveryError('');
    } catch {
      setLoginError('Unable to sign out. Please try again.');
    }
  }

  // Password recovery screen
  if (recoveryMode) {
    return (
      <main style={styles.page}>
        <section style={styles.loginCard}>
          <div style={styles.brand}>
            <img
              src="/assets/images/perl-finc-logo.png"
              alt="Perl Finc Solutions"
              style={styles.logo}
            />

            <h2 style={styles.messageTitle}>
              Set a new password
            </h2>

            <p style={styles.message}>
              Choose a new password for your Perl Finc account.
            </p>
          </div>

          <form
            onSubmit={handleNewPassword}
            style={styles.form}
          >
            <label htmlFor="new-password" style={styles.label}>
              New password
            </label>

            <input
              id="new-password"
              type="password"
              autoComplete="new-password"
              placeholder="Enter new password"
              value={newPassword}
              onChange={(event) =>
                setNewPassword(event.target.value)
              }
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
              onChange={(event) =>
                setConfirmPassword(event.target.value)
              }
              minLength={8}
              required
              style={styles.input}
            />

            {recoveryError && (
              <div style={styles.error}>
                {recoveryError}
              </div>
            )}

            {recoveryMessage && (
              <div style={styles.success}>
                {recoveryMessage}
              </div>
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

  // Forgot password screen
  if (forgotMode) {
    return (
      <main style={styles.page}>
        <section style={styles.loginCard}>
          <div style={styles.brand}>
            <img
              src="/assets/images/perl-finc-logo.png"
              alt="Perl Finc Solutions"
              style={styles.logo}
            />

            <h2 style={styles.messageTitle}>
              Forgot password?
            </h2>

            <p style={styles.message}>
              Enter your account email and we will send you
              a password recovery link.
            </p>
          </div>

          <form
            onSubmit={handleForgotPassword}
            style={styles.form}
          >
            <label htmlFor="recovery-email" style={styles.label}>
              Email address
            </label>

            <input
              id="recovery-email"
              type="email"
              autoComplete="email"
              placeholder="name@company.com"
              value={email}
              onChange={(event) =>
                setEmail(event.target.value)
              }
              required
              style={styles.input}
            />

            {recoveryError && (
              <div style={styles.error}>
                {recoveryError}
              </div>
            )}

            {recoveryMessage && (
              <div style={styles.success}>
                {recoveryMessage}
              </div>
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
                : 'Send recovery email'}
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
        <div style={styles.loading}>
          Loading Perl Finc...
        </div>
      </main>
    );
  }

  // Login screen
  if (!user) {
    return (
      <main style={styles.page}>
        <section style={styles.loginCard}>
          <div style={styles.brand}>
            <img
              src="/assets/images/perl-finc-logo.png"
              alt="Perl Finc Solutions"
              style={styles.logo}
            />

            <p style={styles.subtitle}>
              Insurance Brokerage Management System
            </p>
          </div>

          <form
            onSubmit={handleLogin}
            style={styles.form}
          >
            <label htmlFor="email" style={styles.label}>
              Email address
            </label>

            <input
              id="email"
              type="email"
              autoComplete="username"
              placeholder="name@company.com"
              value={email}
              onChange={(event) =>
                setEmail(event.target.value)
              }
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
              onChange={(event) =>
                setPassword(event.target.value)
              }
              required
              style={styles.input}
            />

            <button
              type="button"
              onClick={() => {
                setForgotMode(true);
                setRecoveryError('');
                setRecoveryMessage('');
              }}
              style={styles.forgotButton}
            >
              Forgot password?
            </button>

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

  // Profile loading or unavailable
  if (!profile) {
    return (
      <main style={styles.page}>
        <section style={styles.loginCard}>
          <h2 style={styles.messageTitle}>
            Profile unavailable
          </h2>

          <p style={styles.message}>
            Your account is signed in, but your application
            profile could not be loaded. Please contact
            the administrator.
          </p>

          <button
            onClick={handleLogout}
            style={styles.button}
          >
            Sign out
          </button>
        </section>
      </main>
    );
  }

  // Inactive account screen
  if (!profile.is_active) {
    return (
      <main style={styles.page}>
        <section style={styles.loginCard}>
          <h2 style={styles.messageTitle}>
            Account disabled
          </h2>

          <p style={styles.message}>
            Your Perl Finc account is currently inactive.
            Please contact the administrator.
          </p>

          <button
            onClick={handleLogout}
            style={styles.button}
          >
            Sign out
          </button>
        </section>
      </main>
    );
  }

  // Dashboard navigation placeholders
  const menuItems = [
    'Dashboard',
    'Clients',
    'Insurers',
    'Insurance Products',
    'Quotations',
    'Payments',
    'Policies',
    'Renewals',
    'Documents',
    'Reports',
  ];

  // Authenticated dashboard
  return (
    <main style={styles.dashboard}>
      <header style={styles.header}>
        <img
          src="/assets/images/perl-finc-logo.png"
          alt="Perl Finc Solutions"
          style={styles.dashboardLogo}
        />

        <button
          onClick={handleLogout}
          style={styles.logoutButton}
        >
          Sign out
        </button>
      </header>

      <section style={styles.welcome}>
        <h1 style={styles.welcomeTitle}>
          Welcome, {profile.full_name || user.email}
        </h1>

        <p style={styles.role}>
          Signed in as {profile.role.toUpperCase()}
        </p>
      </section>

      <section style={styles.content}>
        <h2 style={styles.sectionTitle}>
          System Overview
        </h2>

        <div style={styles.menuGrid}>
          {menuItems.map((item) => (
            <div key={item} style={styles.menuCard}>
              {item}
            </div>
          ))}

          {profile.role === 'admin' && (
            <div style={styles.menuCard}>
              User Management
            </div>
          )}
        </div>

        <p style={styles.comingSoon}>
          Application modules will be enabled as development progresses.
        </p>
      </section>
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
    maxWidth: '510px',
    background: '#ffffff',
    borderRadius: '14px',
    padding: '40px',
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
    fontSize: '16px',
    marginTop: '4px',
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
    padding: '14px',
    border: '1px solid #d7ded9',
    borderRadius: '7px',
    background: '#ffffff',
    color: '#26332e',
    fontSize: '15px',
    outlineColor: '#174f3e',
  },

  button: {
    width: '100%',
    border: 'none',
    borderRadius: '7px',
    padding: '14px',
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
    borderRadius: '7px',
    padding: '12px',
    marginTop: '15px',
    cursor: 'pointer',
  },

  error: {
    background: '#fff0ef',
    color: '#a12e27',
    borderRadius: '6px',
    padding: '11px',
    fontSize: '13px',
    lineHeight: 1.5,
  },

  success: {
    background: '#edf8f0',
    color: '#176e3c',
    borderRadius: '6px',
    padding: '11px',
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
    padding: '12px 32px',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    boxShadow: '0 2px 8px rgba(0,0,0,0.05)',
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

  comingSoon: {
    marginTop: '25px',
    color: '#7b8490',
    fontSize: '13px',
  },
};

export default App;
