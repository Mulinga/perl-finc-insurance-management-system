import { useState } from 'react';
import { supabase } from '../lib/supabase';

export type NewClient = {
  id: string;
  client_type: 'individual' | 'corporate';
  first_name: string | null;
  last_name: string | null;
  company_name: string | null;
  phone: string;
  email: string | null;
};

// Small inline form so a client can be registered without leaving the quotation.
// It deliberately is not a <form> element, because it is rendered inside other forms.
export default function QuickClientForm({
  onCreated,
  onCancel,
}: {
  onCreated: (client: NewClient) => void;
  onCancel: () => void;
}) {
  const [type, setType] = useState<'individual' | 'corporate'>('individual');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [company, setCompany] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function save() {
    setError('');
    if (type === 'individual' && !firstName.trim()) { setError('Enter the client\u2019s first name.'); return; }
    if (type === 'corporate' && !company.trim()) { setError('Enter the company name.'); return; }
    if (!phone.trim()) { setError('Enter a phone number.'); return; }
    setSaving(true);
    const { data: auth } = await supabase.auth.getUser();
    const { data, error: insertError } = await supabase
      .from('clients')
      .insert({
        client_type: type,
        first_name: type === 'individual' ? firstName.trim() : null,
        last_name: type === 'individual' ? lastName.trim() || null : null,
        company_name: type === 'corporate' ? company.trim() : null,
        phone: phone.trim(),
        email: email.trim() || null,
        created_by: auth.user?.id,
      })
      .select('id,client_type,first_name,last_name,company_name,phone,email')
      .single();
    setSaving(false);
    if (insertError || !data) { setError(insertError?.message || 'Could not save the client.'); return; }
    onCreated(data as NewClient);
  }

  return (
    <div className="new-client-box wide">
      <strong>Register a new client</strong>
      <div className="form-grid">
        <label>Client type
          <select value={type} onChange={(e) => setType(e.target.value as 'individual' | 'corporate')}>
            <option value="individual">Individual</option>
            <option value="corporate">Corporate</option>
          </select>
        </label>
        <label>Phone number *
          <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+2547…" />
        </label>
        {type === 'individual' ? (
          <>
            <label>First name *
              <input value={firstName} onChange={(e) => setFirstName(e.target.value)} />
            </label>
            <label>Last name
              <input value={lastName} onChange={(e) => setLastName(e.target.value)} />
            </label>
          </>
        ) : (
          <label className="wide">Company name *
            <input value={company} onChange={(e) => setCompany(e.target.value)} />
          </label>
        )}
        <label className="wide">Email address
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="client@example.com" />
        </label>
      </div>
      {error && <p className="alert error">{error}</p>}
      <div className="form-actions">
        <button type="button" className="btn primary small" disabled={saving} onClick={() => void save()}>
          {saving ? 'Saving…' : 'Save client'}
        </button>
        <button type="button" className="btn outline small" onClick={onCancel}>Cancel</button>
      </div>
    </div>
  );
}
