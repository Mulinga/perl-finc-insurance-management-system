import { lazy, Suspense, useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { useAuth } from './context/AuthContext';
import { supabase } from './lib/supabase';
import { recordMpesaPayment, startPayment, checkPayment, ApiError, getEmailLog } from './lib/api';
import MotorQuoteCalculator from './components/MotorQuoteCalculator';
import MedicalQuoteCalculator from './components/MedicalQuoteCalculator';
import QuickClientForm from './components/QuickClientForm';
import './App.css';

const DocumentationPage = lazy(() => import('./components/DocumentationPage'));
const isDocumentationUrl = () => window.location.pathname.replace(/\/+$/, '') === '/documentation';

type Section = 'Overview' | 'Clients' | 'Quotations' | 'Policies' | 'Cover Check' | 'Payments' | 'Renewals' | 'Insurers' | 'Products';
type Client = {
  id: string; client_type: 'individual' | 'corporate'; first_name: string | null;
  last_name: string | null; company_name: string | null; email: string | null;
  phone: string; created_at: string;
};
type Quote = {
  id: string; quotation_number: string; status: string; quotation_date: string;
  valid_until: string | null; quoted_total: number; currency: string;
  clients?: { first_name: string | null; last_name: string | null; company_name: string | null } | { first_name: string | null; last_name: string | null; company_name: string | null }[] | null;
};
type Metric = { clients: number; quotations: number; activePolicies: number; pendingPayments: number };

const nav: Section[] = ['Overview', 'Clients', 'Quotations', 'Policies', 'Cover Check', 'Payments', 'Renewals', 'Insurers', 'Products'];
const money = (amount: number, currency = 'KES') => new Intl.NumberFormat('en-KE', { style: 'currency', currency, maximumFractionDigits: 0 }).format(Number(amount || 0));
const displayClient = (c: Pick<Client, 'client_type' | 'first_name' | 'last_name' | 'company_name'>) =>
  c.client_type === 'corporate' ? c.company_name || 'Corporate client' : [c.first_name, c.last_name].filter(Boolean).join(' ') || 'Individual client';

// The API wants a full datetime with offset: now if paid today, otherwise midday Nairobi time.
const paidOnIso = (d: string) => d === new Date().toISOString().slice(0, 10) ? new Date().toISOString() : d + 'T12:00:00+03:00';

type IconName = 'home' | 'quote' | 'policy' | 'cover' | 'menu' | 'payment' | 'clients' | 'renewal' | 'insurer' | 'product';
function Icon({ name }: { name: IconName }) {
  const paths: Record<IconName, string> = {
    home: 'M3 11l9-8 9 8M5 10v10h14V10',
    quote: 'M7 3h8l4 4v14H7zM15 3v4h4M10 12h6M10 16h6',
    policy: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z',
    cover: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6zM8.5 12l2.5 2.5 4.5-5',
    menu: 'M4 7h16M4 12h16M4 17h16',
    payment: 'M3 7h18v12H3zM3 11h18M7 15h3',
    clients: 'M16 20v-1a4 4 0 00-4-4H7a4 4 0 00-4 4v1M9.5 11a3.5 3.5 0 100-7 3.5 3.5 0 000 7zM21 20v-1a4 4 0 00-3-3.9M16 4.2a3.5 3.5 0 010 6.6',
    renewal: 'M20 11a8 8 0 00-14.5-4.5L4 8M4 4v4h4M4 13a8 8 0 0014.5 4.5L20 16M20 20v-4h-4',
    insurer: 'M4 21V4h10v17M14 9h6v12M2 21h20M8 8h2M8 12h2M8 16h2',
    product: 'M21 8l-9-5-9 5 9 5zM3 8v8l9 5 9-5V8M12 13v8',
  };
  return <svg className="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[name]} /></svg>;
}

function coverVerdict(p: any, today: string): { label: string; tone: 'ok' | 'wait' | 'no'; detail: string } {
  if (p.status === 'issued' || p.status === 'active') {
    if (p.end_date && p.end_date < today) return { label: 'Expired', tone: 'no', detail: 'The policy period has ended. Renew before any cover is confirmed.' };
    return { label: 'Covered', tone: 'ok', detail: 'Policy is issued and in force.' };
  }
  if (p.status === 'pending') return { label: 'Not covered yet', tone: 'wait', detail: 'Awaiting full premium payment and verification. Do not confirm cover.' };
  return { label: String(p.status).replaceAll('_', ' ').replace(/^./, (c: string) => c.toUpperCase()), tone: 'no', detail: 'This policy is not in force.' };
}

const navIcons: Record<Section, IconName> = { Overview: 'home', Clients: 'clients', Quotations: 'quote', Policies: 'policy', 'Cover Check': 'cover', Payments: 'payment', Renewals: 'renewal', Insurers: 'insurer', Products: 'product' };

const stkEnabled = import.meta.env.VITE_ENABLE_STK === 'true';
function App() {
  const { user, profile, loading, error, signIn, signOut } = useAuth();
  const [section, setSection] = useState<Section>('Overview');
  const [clients, setClients] = useState<Client[]>([]);
  const [quotes, setQuotes] = useState<Quote[]>([]);
  const [policies, setPolicies] = useState<any[]>([]);
  const [payments, setPayments] = useState<any[]>([]);
  const [renewals, setRenewals] = useState<any[]>([]);
  const [insurers, setInsurers] = useState<any[]>([]);
  const [products, setProducts] = useState<any[]>([]);
  const [metrics, setMetrics] = useState<Metric>({ clients: 0, quotations: 0, activePolicies: 0, pendingPayments: 0 });
  const [dataLoading, setDataLoading] = useState(false);
  const [dataError, setDataError] = useState('');
  const [notice, setNotice] = useState('');
  const [showClientForm, setShowClientForm] = useState(false);
  const [showQuoteForm, setShowQuoteForm] = useState(false);
  const [query, setQuery] = useState('');
  const [coverQuery, setCoverQuery] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);
  const [quoteNewClient, setQuoteNewClient] = useState(false);
  const [quoteClientId, setQuoteClientId] = useState('');
  const [quoteCalculator, setQuoteCalculator] = useState<'Motor' | 'Medical'>('Motor');
  const [saving, setSaving] = useState(false);
  const [showPayForm, setShowPayForm] = useState(false);
  const [showStkForm, setShowStkForm] = useState(false);
  const [stkReference, setStkReference] = useState('');
  const [stkStatus, setStkStatus] = useState('');
  const [payError, setPayError] = useState('');
  const [mismatch, setMismatch] = useState<number | null>(null);
  const [payPolicy, setPayPolicy] = useState('');
  const [viewPay, setViewPay] = useState<any>(null);
  const [viewEmails, setViewEmails] = useState<any[]>([]);
  const [viewStaff, setViewStaff] = useState('');
  const isAdmin = profile?.role === 'admin';
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loginError, setLoginError] = useState('');

  const [forgotMode, setForgotMode] = useState(false);
  const [recoveryMode, setRecoveryMode] = useState(false);
  const [recoveryEmail, setRecoveryEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [recoveryMessage, setRecoveryMessage] = useState('');
  const [recoveryError, setRecoveryError] = useState('');
  const [recoveryBusy, setRecoveryBusy] = useState(false);

  async function loadData() {
    if (!user || !profile?.is_active) return;
    setDataLoading(true); setDataError('');
    const [c, q, p, pay, r, i, pr, cp, qp, pp, payp] = await Promise.all([
      supabase.from('clients').select('id,client_type,first_name,last_name,company_name,email,phone,created_at').order('created_at', { ascending: false }),
      supabase.from('quotations').select('id,quotation_number,status,quotation_date,valid_until,quoted_total,currency,clients(first_name,last_name,company_name)').order('created_at', { ascending: false }),
      supabase.from('policies').select('id,client_id,policy_number,status,premium_amount,start_date,end_date,notes,vehicle_registration,clients(first_name,last_name,company_name,phone),insurers(name)').order('created_at', { ascending: false }),
      supabase.from('payments').select('*,clients(first_name,last_name,company_name)').order('created_at', { ascending: false }),
      supabase.from('renewals').select('id,due_date,status,notes,policies(policy_number,clients(first_name,last_name,company_name))').order('due_date'),
      supabase.from('insurers').select('id,name,contact_email,contact_phone,integration_status,is_active').order('name'),
      supabase.from('insurance_products').select('id,name,description,is_active,insurers(name),insurance_categories(name)').order('name'),
      supabase.from('clients').select('*', { count: 'exact', head: true }),
      supabase.from('quotations').select('*', { count: 'exact', head: true }),
      supabase.from('policies').select('*', { count: 'exact', head: true }).eq('status', 'issued'),
      supabase.from('payments').select('*', { count: 'exact', head: true }).eq('payment_status', 'pending'),
    ]);
    const firstError = [c.error,q.error,p.error,pay.error,r.error,i.error,pr.error].find(Boolean);
    if (firstError) setDataError(firstError.message);
    setClients(c.data || []); setQuotes(q.data || []); setPolicies(p.data || []);
    setPayments(pay.data || []); setRenewals(r.data || []); setInsurers(i.data || []); setProducts(pr.data || []);
    setMetrics({ clients: cp.count || 0, quotations: qp.count || 0, activePolicies: pp.count || 0, pendingPayments: payp.count || 0 });
    setDataLoading(false);
  }

  useEffect(() => { void loadData(); }, [user?.id, profile?.is_active]);

  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'PASSWORD_RECOVERY') {
        setRecoveryMode(true);
        setForgotMode(false);
        setRecoveryError('');
        setRecoveryMessage('');
      }
    });
    return () => subscription.unsubscribe();
  }, []);

  async function handleLogin(e: FormEvent) {
    e.preventDefault(); setLoginError('');
    try { await signIn(email.trim(), password); setPassword(''); }
    catch (err) { setLoginError(err instanceof Error ? err.message : 'Sign-in failed. Check your email and password.'); }
  }
  async function logout() { await signOut(); setSection('Overview'); }

  const recentQuotes = useMemo(() => quotes.slice(0, 5), [quotes]);


  async function requestPasswordReset(e: FormEvent) {
    e.preventDefault(); setRecoveryBusy(true); setRecoveryError(''); setRecoveryMessage('');
    const { error: resetError } = await supabase.auth.resetPasswordForEmail(recoveryEmail.trim(), { redirectTo: window.location.origin });
    setRecoveryBusy(false);
    if (resetError) setRecoveryError(resetError.message);
    else setRecoveryMessage('If an account exists for that address, a password reset link has been sent. Please check your inbox.');
  }

  async function saveNewPassword(e: FormEvent) {
    e.preventDefault(); setRecoveryError(''); setRecoveryMessage('');
    if (newPassword.length < 8) { setRecoveryError('Use at least 8 characters.'); return; }
    if (newPassword !== confirmPassword) { setRecoveryError('The passwords do not match.'); return; }
    setRecoveryBusy(true);
    const { error: updateError } = await supabase.auth.updateUser({ password: newPassword });
    setRecoveryBusy(false);
    if (updateError) { setRecoveryError(updateError.message); return; }
    setNewPassword(''); setConfirmPassword('');
    setRecoveryMessage('Password updated successfully. You can now sign in with your new password.');
    await supabase.auth.signOut();
    setRecoveryMode(false); setForgotMode(false);
  }

  async function addClient(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); setSaving(true); setNotice('');
    const f = new FormData(e.currentTarget);
    const type = String(f.get('client_type')) as 'individual' | 'corporate';
    const payload = {
      client_type: type,
      first_name: type === 'individual' ? String(f.get('first_name')).trim() : null,
      last_name: type === 'individual' ? String(f.get('last_name')).trim() : null,
      company_name: type === 'corporate' ? String(f.get('company_name')).trim() : null,
      email: String(f.get('email') || '').trim() || null,
      phone: String(f.get('phone')).trim(),
      national_id: String(f.get('national_id') || '').trim() || null,
      kra_pin: String(f.get('kra_pin') || '').trim() || null,
      physical_address: String(f.get('physical_address') || '').trim() || null,
      created_by: user?.id,
    };
    const { error: insertError } = await supabase.from('clients').insert(payload);
    setSaving(false);
    if (insertError) { setDataError(insertError.message); return; }
    setNotice('Client registered successfully.'); setShowClientForm(false); await loadData();
  }

  async function openPayment(p: any) {
    setViewPay(p); setViewEmails([]); setViewStaff('');
    const uid = p.recorded_by || p.created_by;
    if (uid) { const { data } = await supabase.from('profiles').select('full_name,email').eq('id', uid).maybeSingle(); setViewStaff(data ? (data.full_name || data.email) : 'Unknown user'); }
    try { setViewEmails(p.policy_id ? await getEmailLog({ policyId: p.policy_id }) : p.client_id ? await getEmailLog({ clientId: p.client_id }) : []); } catch { /* history is best-effort */ }
  }

  async function initiateStkPayment(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); setSaving(true); setPayError(''); setNotice(''); setStkReference(''); setStkStatus('');
    const f = new FormData(e.currentTarget);
    const pol = policies.find(x => x.id === String(f.get('policy_id')));
    if (!pol) { setPayError('Select a pending policy.'); setSaving(false); return; }
    try {
      const response = await startPayment({
        clientId: pol.client_id, policyId: pol.id,
        phone: String(f.get('phone')).trim(), amount: Number(f.get('amount')),
      });
      setStkReference(response.reference); setStkStatus(response.status);
      setNotice('STK Push request sent. Ask the client to check their phone and enter their M-Pesa PIN. Payment remains pending until Safaricom confirms it.');
      await loadData();
    } catch (err) {
      setPayError(err instanceof Error ? err.message : 'Could not initiate M-Pesa STK Push.');
    } finally { setSaving(false); }
  }

  async function refreshStkPayment() {
    if (!stkReference) return;
    setSaving(true); setPayError('');
    try {
      const response = await checkPayment(stkReference);
      setStkStatus(response.status);
      if (response.status === 'paid') {
        setNotice('Safaricom has confirmed the payment and the callback amount has been verified.');
        await loadData();
      } else if (response.status === 'pending') {
        setNotice('Payment is still pending. Ask the client to complete the M-Pesa prompt.');
      } else if (response.status === 'unknown') {
        setNotice('Safaricom has responded, but final callback or amount verification is pending. Do not issue the policy yet.');
      } else {
        setNotice('The M-Pesa request was not completed successfully.');
      }
    } catch (err) { setPayError(err instanceof Error ? err.message : 'Could not check payment status.'); }
    finally { setSaving(false); }
  }


  async function verifyPayment(p: any, approve: boolean) {
    const reason = window.prompt(approve ? 'Enter the reason/evidence for verifying this M-Pesa receipt:' : 'Enter the reason for rejecting this M-Pesa receipt:');
    if (!reason?.trim()) return;
    setSaving(true); setPayError('');
    const { data, error: verifyError } = await supabase.rpc('verify_mpesa_payment', {
      p_payment_id: p.id, p_approve: approve, p_reason: reason.trim(),
    });
    setSaving(false);
    if (verifyError) { setPayError(verifyError.message); return; }
    const issued = Number((data as any)?.policies_issued || 0);
    setNotice(approve
      ? `Payment verified. ${issued ? issued + ' policy/policies issued.' : 'The policy remains pending until the full premium is verified.'}`
      : 'Payment marked as rejected. No policy was issued.');
    await loadData();
    const refreshed = payments.find(x => x.id === p.id);
    if (refreshed) await openPayment({ ...refreshed, verification_status: approve ? 'verified' : 'rejected' });
  }

  async function recordPayment(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); setSaving(true); setPayError(''); setNotice('');
    const f = new FormData(e.currentTarget);
    const pol = policies.find(x => x.id === String(f.get('policy_id')));
    if (!pol) { setPayError('Select a policy.'); setSaving(false); return; }
    try {
      const res = await recordMpesaPayment({
        clientId: pol.client_id, policyId: pol.id,
        channel: String(f.get('channel')) as any,
        receipt: String(f.get('receipt')).trim().toUpperCase(),
        amount: Number(f.get('amount')), paidOn: paidOnIso(String(f.get('paid_on'))),
        ...(mismatch !== null ? { acceptMismatch: true } : {}),
      } as any);
      setNotice(`Payment ${res.reference} recorded and is awaiting admin verification. The policy will remain pending until the payment is verified.`);
      setShowPayForm(false); setMismatch(null); setPayPolicy(''); await loadData();
    } catch (err) {
      const a = err instanceof ApiError ? err : null;
      if (a?.code === 'amount_mismatch') {
        const exp = Number(a.body?.expected ?? a.body?.expectedAmount ?? 0);
        setMismatch(exp); setPayError(`Amount differs from the expected ${money(exp)}. Submit again to confirm.`);
      } else if (a?.code === 'duplicate_receipt') setPayError('This M-Pesa code has already been recorded.');
      else if (a?.code === 'not_pending') setPayError('This policy is not awaiting payment.');
      else setPayError(err instanceof Error ? err.message : 'Could not record payment.');
    }
    setSaving(false);
  }
  async function setPolicyRegistration(p: any) {
    const entered = window.prompt('Vehicle registration number for ' + p.policy_number + ' (e.g. KDA 123A):', p.vehicle_registration || '');
    if (entered === null) return;
    const value = entered.trim().toUpperCase().replace(/\s+/g, ' ');
    if (value && !/^[A-Z0-9 -]{4,12}$/.test(value)) { setDataError('Enter a valid registration number, for example KDA 123A.'); return; }
    setDataError(''); setNotice('');
    const { error: updateError } = await supabase.from('policies').update({ vehicle_registration: value || null }).eq('id', p.id);
    if (updateError) { setDataError(updateError.message); return; }
    setNotice(value ? 'Vehicle registration saved on ' + p.policy_number + '.' : 'Vehicle registration cleared.');
    await loadData();
  }
  async function addQuote(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); setSaving(true); setNotice('');
    const f = new FormData(e.currentTarget);
    const number = 'PFQ-' + new Date().toISOString().slice(0,10).replaceAll('-','') + '-' + Math.floor(1000 + Math.random() * 9000);
    const { error: insertError } = await supabase.from('quotations').insert({
      quotation_number: number, client_id: String(f.get('client_id')), status: 'draft',
      quotation_date: new Date().toISOString().slice(0,10),
      valid_until: String(f.get('valid_until') || '') || null,
      quoted_total: Number(f.get('quoted_total') || 0), currency: 'KES',
      notes: String(f.get('notes') || '').trim() || 'Created from the Perl Finc demo portal.',
      created_by: user?.id,
    });
    setSaving(false);
    if (insertError) { setDataError(insertError.message); return; }
    setNotice('Quotation draft created successfully. Add insurer options during the next workflow step.');
    setShowQuoteForm(false); await loadData();
  }

  if (loading) return <main className="center-screen"><div className="loader" />Loading Perl Finc workspace…</main>;
  if (recoveryMode) return <main className="login-shell"><section className="login-panel"><img className="login-logo" src="/assets/images/perl-finc-logo.png" alt="Perl Finc"/><h1>Set a new password</h1><p className="muted">Choose a secure password for your account.</p><form className="stack" onSubmit={saveNewPassword}><label>New password<input type="password" minLength={8} autoComplete="new-password" value={newPassword} onChange={e=>setNewPassword(e.target.value)} required/></label><label>Confirm password<input type="password" minLength={8} autoComplete="new-password" value={confirmPassword} onChange={e=>setConfirmPassword(e.target.value)} required/></label>{recoveryError&&<p className="alert error">{recoveryError}</p>}<button className="btn primary full" disabled={recoveryBusy}>{recoveryBusy?'Updating…':'Update password'}</button></form></section></main>;
  if (forgotMode) return <main className="login-shell"><section className="login-panel"><img className="login-logo" src="/assets/images/perl-finc-logo.png" alt="Perl Finc"/><h1>Reset your password</h1><p className="muted">Enter your account email and we will send a secure reset link.</p><form className="stack" onSubmit={requestPasswordReset}><label>Email address<input type="email" autoComplete="email" value={recoveryEmail} onChange={e=>setRecoveryEmail(e.target.value)} required placeholder="name@perlfincsolutions.co.ke"/></label>{recoveryError&&<p className="alert error">{recoveryError}</p>}{recoveryMessage&&<p className="alert success">{recoveryMessage}</p>}<button className="btn primary full" disabled={recoveryBusy}>{recoveryBusy?'Sending…':'Send reset link'}</button></form><button type="button" className="text-btn" onClick={()=>setForgotMode(false)}>Back to sign in</button></section></main>;
  if (!user) return <main className="login-shell"><section className="login-panel"><img className="login-logo" src="/assets/images/perl-finc-logo.png" alt="Perl Finc" /><p className="eyebrow">INSURANCE BROKERAGE MANAGEMENT</p><h1>Welcome back</h1><p className="muted">Sign in to manage clients, quotations and policy servicing.</p><form onSubmit={handleLogin} className="stack"><label>Email address<input type="email" autoComplete="username" value={email} onChange={e=>setEmail(e.target.value)} required placeholder="name@perlfincsolutions.co.ke" /></label><label>Password<input type="password" autoComplete="current-password" value={password} onChange={e=>setPassword(e.target.value)} required placeholder="Your password" /></label><button type="button" className="text-btn" onClick={()=>{setRecoveryEmail(email);setForgotMode(true);setRecoveryError("");setRecoveryMessage("");}}>Forgot password?</button>{(loginError || error) && <p className="alert error">{loginError || error}</p>}<button className="btn primary full">Sign in</button></form><p className="tiny muted">Secure access for authorised Perl Finc personnel.</p></section></main>;
  if (!profile) return <main className="center-screen"><section className="login-panel"><h2>Profile unavailable</h2><p className="muted">Your account is authenticated but its staff profile could not be loaded.</p><button className="btn primary" onClick={logout}>Sign out</button></section></main>;
  if (!profile.is_active) return <main className="center-screen"><section className="login-panel"><h2>Account disabled</h2><p className="muted">Please contact your administrator.</p><button className="btn primary" onClick={logout}>Sign out</button></section></main>;

  // Placed after the sign-in checks: visitors to /documentation must sign in first.
  if (isDocumentationUrl()) return <Suspense fallback={<main className="center-screen"><div className="loader" />Loading documentation…</main>}><DocumentationPage /></Suspense>;

  const title = section === 'Overview' ? 'Good to see you' : section;
  const clientName = (row: any) => { const client = Array.isArray(row?.clients) ? row.clients[0] : row?.clients; return client?.company_name || [client?.first_name,client?.last_name].filter(Boolean).join(' ') || '—'; };
  const badge = (value: string) => <span className={'status status-' + value.toLowerCase().replaceAll('_','-')}>{value.replaceAll('_',' ')}</span>;

  const go = (item: Section) => { setSection(item); setShowClientForm(false); setShowQuoteForm(false); setQuery(''); setMenuOpen(false); };
  const q = query.trim().toLowerCase();
  const hit = (...vals: unknown[]) => !q || vals.filter(v => v != null).join(' ').toLowerCase().includes(q);
  const searchBar = (label: string) => <div className="search-row"><input className="search-box" type="search" value={query} onChange={e=>setQuery(e.target.value)} placeholder={'Search ' + label + '…'} aria-label={'Search ' + label} />{q&&<button type="button" className="text-btn" onClick={()=>setQuery('')}>Clear</button>}</div>;
  const fClients = clients.filter(c => hit(displayClient(c), c.email, c.phone, c.client_type));
  const fQuotes = quotes.filter(x => hit(x.quotation_number, clientName(x), x.status, x.quotation_date));
  const fPolicies = policies.filter(p => hit(p.policy_number, clientName(p), p.insurers?.name, p.status, p.vehicle_registration));
  const fPayments = payments.filter(p => hit(clientName(p), p.transaction_reference, p.reference, p.payment_method, p.payment_status, p.phone));
  const fRenewals = renewals.filter(r => hit(r.policies?.policy_number, clientName(r.policies), r.status, r.notes));
  const fInsurers = insurers.filter(i => hit(i.name, i.contact_email, i.contact_phone, i.integration_status));
  const fProducts = products.filter(p => hit(p.name, p.insurers?.name, p.insurance_categories?.name, p.description));
  const today = new Date().toISOString().slice(0, 10);
  const cq = coverQuery.trim().toLowerCase();
  const cqCompact = cq.replace(/\s+/g, '');
  const coverMatches = cq.length < 2 ? [] : policies.filter(p => {
    const hay = [p.policy_number, clientName(p), (Array.isArray(p.clients) ? p.clients[0] : p.clients)?.phone, p.notes, p.insurers?.name, p.vehicle_registration].filter(Boolean).join(' ').toLowerCase();
    return hay.includes(cq) || (cqCompact.length >= 2 && hay.replace(/\s+/g, '').includes(cqCompact));
  });

  return <div className="app-shell">
    <aside className={'sidebar' + (menuOpen ? ' open' : '')}><div className="side-brand"><img src="/assets/images/perl-finc-logo.png" alt="Perl Finc" /></div><div className="side-label">WORKSPACE</div>{nav.map(item=><button key={item} className={'nav-item '+(section===item?'active':'')} onClick={()=>go(item)}><Icon name={navIcons[item]} />{item}</button>)}<div className="sidebar-bottom"><a className="nav-item" style={{textDecoration:'none'}} href="/documentation"><Icon name="quote" />Documentation</a><div className="user-chip"><div className="avatar">{(profile.full_name || user.email || 'P').slice(0,1).toUpperCase()}</div><div><strong>{profile.full_name}</strong><small>{profile.role.toUpperCase()}</small></div></div><button className="nav-item signout" onClick={logout}>↪ Sign out</button></div></aside>
    <main className="main-area"><header className="topbar"><div><span className="crumb">Perl Finc / </span><strong>{section}</strong></div><div className="top-actions"><span className="live-pill"><i /> Demo workspace</span><button className="btn outline small" onClick={()=>void loadData()}>↻ Refresh</button></div></header>
      <div className="page-content"><div className="page-heading"><div><p className="eyebrow">BROKERAGE OPERATIONS</p><h1>{title}{section==='Overview'?', '+(profile.full_name?.split(' ')[0] || 'there'):''}</h1><p className="muted">{section==='Overview'?'A clear view of your client and policy servicing activity.':'Manage your '+section.toLowerCase()+' records in one place.'}</p></div>{section==='Clients'&&<button className="btn primary" onClick={()=>setShowClientForm(v=>!v)}>＋ New client</button>}{section==='Quotations'&&<button className="btn primary" onClick={()=>setShowQuoteForm(v=>!v)}>＋ New quotation</button>}</div>
        {dataError&&<div className="alert error">{dataError}</div>}{notice&&<div className="alert success">{notice}</div>}
        {dataLoading&&<p className="muted">Refreshing records…</p>}
        {section==='Overview'&&<><div className="metric-grid"><MetricCard label="Registered clients" value={metrics.clients} note="Client records" icon="♙"/><MetricCard label="Quotations" value={metrics.quotations} note="All quotation statuses" icon="▤"/><MetricCard label="Active policies" value={metrics.activePolicies} note="Issued and in force" icon="✓"/><MetricCard label="Pending payments" value={metrics.pendingPayments} note="Awaiting confirmation" icon="◷"/></div><div className="two-column"><section className="panel"><div className="panel-heading"><div><h2>Recent quotations</h2><p className="muted">Latest quotation activity</p></div><button className="text-btn" onClick={()=>setSection('Quotations')}>View all →</button></div><DataTable headers={['Reference','Client','Date','Amount','Status']} rows={recentQuotes.map(q=>[q.quotation_number,clientName(q),q.quotation_date,money(q.quoted_total,q.currency),badge(q.status)])}/></section><section className="panel quick-panel"><h2>Quick actions</h2><p className="muted">Keep the workflow moving.</p><button onClick={()=>{setSection('Clients');setShowClientForm(true)}} className="quick-action"><b>＋</b><span><strong>Register a client</strong><small>Create an individual or corporate record</small></span></button><button onClick={()=>{setSection('Quotations');setShowQuoteForm(true)}} className="quick-action"><b>▤</b><span><strong>Prepare a quotation</strong><small>Start a new client quotation draft</small></span></button><button onClick={()=>setSection('Policies')} className="quick-action"><b>✓</b><span><strong>Review policies</strong><small>Check policy status and expiry dates</small></span></button></section></div><div className="demo-note"><strong>Demo data notice</strong><span>Sample clients, premiums, policies and payment references are fictional and for demonstration only. They are not insurer-issued offers, active contracts or evidence of funds received.</span></div></>}
        {section==='Clients'&&<>{showClientForm&&<form className="panel form-panel" onSubmit={addClient}><div className="panel-heading"><h2>Register a client</h2><button type="button" className="text-btn" onClick={()=>setShowClientForm(false)}>Close ×</button></div><div className="form-grid"><label>Client type<select name="client_type"><option value="individual">Individual</option><option value="corporate">Corporate</option></select></label><label>Phone number *<input name="phone" required placeholder="+2547…" /></label><label>First name<input name="first_name" placeholder="First name (individual)" /></label><label>Last name<input name="last_name" placeholder="Last name (individual)" /></label><label>Company name<input name="company_name" placeholder="Company (corporate)" /></label><label>Email address<input name="email" type="email" placeholder="client@example.com" /></label><label>National ID<input name="national_id" /></label><label>KRA PIN<input name="kra_pin" /></label><label className="wide">Physical address<input name="physical_address" placeholder="Town / area, county" /></label></div><div className="form-actions"><button className="btn primary" disabled={saving}>{saving?'Saving…':'Save client'}</button><button type="button" className="btn outline" onClick={()=>setShowClientForm(false)}>Cancel</button></div></form>}<section className="panel"><div className="panel-heading"><div><h2>Client register</h2><p className="muted">{clients.length} client records</p></div></div>{searchBar('clients')}<DataTable headers={['Client','Type','Email','Phone','Added']} rows={fClients.map(c=>[displayClient(c),c.client_type,c.email||'—',c.phone,new Date(c.created_at).toLocaleDateString('en-KE')])}/></section></>}
        {section==='Quotations'&&<>
          <section className="panel">
            <div className="panel-heading"><div><h2>Prepare a comparative quotation</h2><p className="muted">Choose the insurance class to calculate and prepare a customer quotation.</p></div></div>
            <div className="form-actions" style={{marginBottom: 18}}>
              <button type="button" className={'btn '+(quoteCalculator==='Motor'?'primary':'outline')} onClick={()=>setQuoteCalculator('Motor')}>Motor insurance</button>
              <button type="button" className={'btn '+(quoteCalculator==='Medical'?'primary':'outline')} onClick={()=>setQuoteCalculator('Medical')}>Medical insurance</button>
            </div>
            {quoteCalculator==='Motor' ? <MotorQuoteCalculator /> : <MedicalQuoteCalculator />}
          </section>
          {showQuoteForm&&<form className="panel form-panel" onSubmit={addQuote}><div className="panel-heading"><h2>Manual quotation draft</h2><button type="button" className="text-btn" onClick={()=>setShowQuoteForm(false)}>Close ×</button></div><div className="form-grid"><label className="wide">Client *<select name="client_id" required value={quoteClientId} onChange={e=>{ if(e.target.value==='__new__'){ setQuoteNewClient(true); setQuoteClientId(''); } else { setQuoteClientId(e.target.value); setQuoteNewClient(false); } }}><option value="" disabled>Select a client</option>{clients.map(c=><option key={c.id} value={c.id}>{displayClient(c)} — {c.phone}</option>)}<option value="__new__">＋ Add a new client…</option></select></label>{quoteNewClient&&<QuickClientForm onCancel={()=>setQuoteNewClient(false)} onCreated={async c=>{ await loadData(); setQuoteClientId(c.id); setQuoteNewClient(false); setNotice('Client registered. Continue with the quotation.'); }}/>}<label>Indicative total (KES) *<input name="quoted_total" type="number" min="0" step="0.01" required placeholder="e.g. 48500" /></label><label>Valid until<input name="valid_until" type="date" /></label><label className="wide">Notes<textarea name="notes" rows={3} placeholder="Cover requirements, details to confirm…" /></label></div><p className="tiny muted">This creates a draft only. Insurer options and final terms must be captured and verified before sharing with a client.</p><div className="form-actions"><button className="btn primary" disabled={saving||clients.length===0}>{saving?'Saving…':'Create draft'}</button><button type="button" className="btn outline" onClick={()=>setShowQuoteForm(false)}>Cancel</button></div></form>}
          <section className="panel"><div className="panel-heading"><div><h2>Quotation register</h2><p className="muted">{quotes.length} quotations</p></div></div>{searchBar('quotations')}<DataTable headers={['Reference','Client','Date','Valid until','Total','Status']} rows={fQuotes.map(q=>[q.quotation_number,clientName(q),q.quotation_date,q.valid_until||'—',money(q.quoted_total,q.currency),badge(q.status)])}/></section>
        </>}
        {section==='Policies'&&<section className="panel"><div className="panel-heading"><h2>Policy register</h2></div>{searchBar('policies')}<DataTable headers={['Policy number','Client','Vehicle reg.','Insurer','Status','Premium','Expiry']} rows={fPolicies.map(p=>[p.policy_number,clientName(p),<span>{p.vehicle_registration||'—'} <button type="button" className="text-btn" onClick={()=>void setPolicyRegistration(p)}>{p.vehicle_registration?'Edit':'Add'}</button></span>,p.insurers?.name||'—',badge(p.status),money(p.premium_amount),p.end_date||'—'])}/></section>}
        {section==='Cover Check'&&<section className="panel"><div className="panel-heading"><div><h2>Cover check</h2><p className="muted">Confirm a policy's status before issuing or confirming cover.</p></div></div><div className="search-row"><input className="search-box" type="search" autoFocus value={coverQuery} onChange={e=>setCoverQuery(e.target.value)} placeholder="Vehicle registration, policy number, client name or phone…" aria-label="Cover check search" /></div>{cq.length<2?<div className="empty-state"><span>⌕</span><strong>Search to check cover</strong><p>Enter at least two characters of a vehicle registration, policy number, client name or phone number.</p></div>:coverMatches.length===0?<div className="empty-state"><span>∅</span><strong>No matching policy</strong><p>No policy found for “{coverQuery}”. The client may not have cover recorded in this system.</p></div>:<div className="cover-list">{coverMatches.map(p=>{const v=coverVerdict(p,today);return <div key={p.id} className={'cover-card cover-'+v.tone}><div className="cover-head"><span className="cover-verdict">{v.label}</span><strong>{p.policy_number}</strong></div><p className="cover-detail">{v.detail}</p><dl className="cover-facts"><div><dt>Vehicle</dt><dd>{p.vehicle_registration||'Not recorded'}</dd></div><div><dt>Client</dt><dd>{clientName(p)}</dd></div><div><dt>Insurer</dt><dd>{p.insurers?.name||'—'}</dd></div><div><dt>Status</dt><dd>{badge(p.status)}</dd></div><div><dt>Period</dt><dd>{p.start_date||'—'} to {p.end_date||'—'}</dd></div><div><dt>Premium</dt><dd>{money(p.premium_amount)}</dd></div></dl></div>;})}</div>}</section>}
        {section==='Payments'&&<>{stkEnabled&&showStkForm&&<form className="panel form-panel" onSubmit={initiateStkPayment}><div className="panel-heading"><h2>Request M-Pesa STK Push</h2><button type="button" className="text-btn" onClick={()=>setShowStkForm(false)}>Close ×</button></div>{payError&&<div className="alert error">{payError}</div>}<div className="form-grid"><label className="wide">Pending policy *<select name="policy_id" required defaultValue=""><option value="" disabled>Select a pending policy</option>{policies.filter(x=>x.status==='pending').map(x=><option key={x.id} value={x.id}>{x.policy_number} — {clientName(x)} — {money(x.premium_amount)}</option>)}</select></label><label>Client phone number *<input name="phone" required placeholder="0712345678 or 2547…" /></label><label>Amount (KES) *<input name="amount" type="number" min="1" max="250000" step="1" required /></label></div><p className="tiny muted">This sends a payment prompt to the client's phone. No policy is issued until the Safaricom callback is received and the amount is reconciled.</p><div className="form-actions"><button className="btn primary" disabled={saving}>{saving?'Sending…':'Send STK Push'}</button></div></form>}{stkEnabled&&stkReference&&<section className="panel"><div className="panel-heading"><div><h2>STK payment request</h2><p className="muted">Reference: {stkReference}</p></div>{badge(stkStatus||'pending')}</div><p className="muted">The client should complete the prompt on their phone. Refresh the status after a short wait.</p><div className="form-actions"><button className="btn outline" disabled={saving} onClick={()=>void refreshStkPayment()}>{saving?'Checking…':'Check payment status'}</button><button className="text-btn" onClick={()=>{setStkReference('');setStkStatus('');}}>Dismiss</button></div></section>}{showPayForm&&<form className="panel form-panel" onSubmit={recordPayment}><div className="panel-heading"><h2>Record M-Pesa payment</h2><button type="button" className="text-btn" onClick={()=>{setShowPayForm(false);setMismatch(null);setPayError('')}}>Close ×</button></div>{payError&&<div className="alert error">{payError}</div>}<div className="form-grid"><label className="wide">Policy *<select name="policy_id" required value={payPolicy} onChange={ev=>{setPayPolicy(ev.target.value);setMismatch(null);setPayError('')}}><option value="" disabled>Select a pending policy</option>{policies.filter(x=>x.status==='pending').map(x=><option key={x.id} value={x.id}>{x.policy_number} — {clientName(x)} — {money(x.premium_amount)}</option>)}</select></label><label>Channel *<select name="channel" required defaultValue="paybill"><option value="paybill">Paybill</option><option value="till">Till</option><option value="direct">Direct (send money)</option></select></label><label>M-Pesa code *<input name="receipt" required pattern="[A-Za-z0-9]{10}" maxLength={10} placeholder="e.g. SLK4X9ABCD" /></label><label>Amount (KES) *<input name="amount" type="number" min="1" step="0.01" required key={payPolicy} defaultValue={policies.find(x=>x.id===payPolicy)?.premium_amount||''} /></label><label>Paid on *<input name="paid_on" type="date" required defaultValue={new Date().toISOString().slice(0,10)} max={new Date().toISOString().slice(0,10)} /></label></div><div className="form-actions"><button className="btn primary" disabled={saving}>{saving?'Saving…':mismatch!==null?'Confirm and record':'Record payment'}</button></div></form>}{viewPay&&<section className="panel"><div className="panel-heading"><h2>Payment {viewPay.transaction_reference||viewPay.id}</h2><div>{isAdmin&&viewPay.payment_method==='mpesa'&&viewPay.payment_status==='confirmed'&&viewPay.verification_status==='pending'&&<><button className="btn primary small" disabled={saving} onClick={()=>void verifyPayment(viewPay,true)}>Verify receipt</button> <button className="btn outline small" disabled={saving} onClick={()=>void verifyPayment(viewPay,false)}>Reject</button></>} <button className="text-btn" onClick={()=>setViewPay(null)}>Close ×</button></div></div><DataTable headers={['Client','Channel','Amount','Status','Paid','Recorded','Recorded by']} rows={[[clientName(viewPay),viewPay.mpesa_channel||viewPay.payment_method,money(viewPay.amount),badge(viewPay.payment_status),viewPay.payment_date?new Date(viewPay.payment_date).toLocaleString('en-KE'):'—',viewPay.created_at?new Date(viewPay.created_at).toLocaleString('en-KE'):'—',viewStaff||'—']]}/><h3>Email history</h3>{viewEmails.length?<DataTable headers={['Template','To','Status','Error','Sent']} rows={viewEmails.map(m=>[m.template,(m.to_emails||[]).join(', '),badge(m.status||'—'),m.error||'—',new Date(m.created_at).toLocaleString('en-KE')])}/>:<p className="muted">No emails logged.</p>}</section>}<section className="panel"><div className="panel-heading"><div><h2>Payment register</h2><p className="muted">Initiate customer M-Pesa payments or record an external Paybill/Till receipt.</p></div><div className="form-actions">{stkEnabled&&<button className="btn primary small" onClick={()=>{setShowStkForm(true);setPayError('');}}>Request STK Push</button>}<button className="btn outline small" onClick={()=>setShowPayForm(true)}>＋ Record manual payment</button></div></div>{searchBar('payments')}<DataTable headers={['Client','Reference','Method','Amount','Status','Date','']} rows={fPayments.map(p=>[clientName(p),p.transaction_reference||'—',p.payment_method,money(p.amount),badge(p.payment_status),p.payment_date?new Date(p.payment_date).toLocaleDateString('en-KE'):'—',<button className="btn outline small" onClick={()=>openPayment(p)}>View</button>])}/></section></>}
        {section==='Renewals'&&<section className="panel"><div className="panel-heading"><h2>Renewal diary</h2></div>{searchBar('renewals')}<DataTable headers={['Policy','Client','Due date','Status','Notes']} rows={fRenewals.map(r=>[r.policies?.policy_number||'—',clientName(r.policies),r.due_date,badge(r.status),r.notes||'—'])}/></section>}
        {section==='Insurers'&&<section className="panel"><div className="panel-heading"><h2>Insurer directory</h2><p className="muted">Insurer connections are manual unless separately approved and configured.</p></div>{searchBar('insurers')}<DataTable headers={['Insurer','Email','Phone','Integration','Active']} rows={fInsurers.map(i=>[i.name,i.contact_email||'—',i.contact_phone||'—',badge(i.integration_status),i.is_active?'Yes':'No'])}/></section>}
        {section==='Products'&&<section className="panel"><div className="panel-heading"><h2>Insurance products</h2></div>{searchBar('products')}<DataTable headers={['Product','Insurer','Category','Description','Active']} rows={fProducts.map(p=>[p.name,p.insurers?.name||'—',p.insurance_categories?.name||'—',p.description||'—',p.is_active?'Yes':'No'])}/></section>}
        <footer className="page-footer">Perl Finc Solutions · Insurance Brokerage Management System <span>Confidential client workspace</span></footer>
      </div>
    </main>
    <nav className="bottom-nav" aria-label="Main">
      <button className={'bn-desk '+(section==='Overview'?'active':'')} onClick={()=>go('Overview')}><Icon name="home"/><span>Home</span></button>
      <button className={section==='Quotations'?'active':''} onClick={()=>go('Quotations')}><Icon name="quote"/><span>Quotes</span></button>
      <button className={section==='Policies'?'active':''} onClick={()=>go('Policies')}><Icon name="policy"/><span>Policies</span></button>
      <button className={section==='Cover Check'?'active':''} onClick={()=>go('Cover Check')}><Icon name="cover"/><span>Cover Check</span></button>
      <button className={'bn-desk '+(section==='Payments'?'active':'')} onClick={()=>go('Payments')}><Icon name="payment"/><span>Payments</span></button>
      <button className={'bn-mobile '+(menuOpen?'active':'')} onClick={()=>setMenuOpen(v=>!v)}><Icon name="menu"/><span>Menu</span></button>
    </nav>
    {menuOpen&&<div className="drawer-scrim" onClick={()=>setMenuOpen(false)} />}
  </div>;
}

function MetricCard({label,value,note,icon}:{label:string;value:number;note:string;icon:string}) {
  return <div className="metric-card"><div className="metric-icon">{icon}</div><p>{label}</p><strong>{value}</strong><small>{note}</small></div>;
}
function DataTable({headers,rows}:{headers:string[];rows:ReactNode[][]}) {
  if (!rows.length) return <div className="empty-state"><span>▤</span><strong>No records yet</strong><p>Records will appear here as they are added.</p></div>;
  return <div className="table-wrap"><table><thead><tr>{headers.map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{rows.map((row,i)=><tr key={i}>{row.map((cell,j)=><td key={j}>{cell}</td>)}</tr>)}</tbody></table></div>;
}

export default App;