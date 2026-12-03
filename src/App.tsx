
import { useEffect, useState } from 'react';
import { testSupabaseConnection } from './lib/connectionTest';

function App() {
  const [status, setStatus] = useState('Testing Supabase connection...');

  useEffect(() => {
    testSupabaseConnection().then((success) => {
      setStatus(
        success
          ? 'Supabase connection successful!'
          : 'Connection failed. Check the browser console.'
      );
    });
  }, []);

  return (
    <main style={{ padding: '40px', fontFamily: 'Arial' }}>
      <h1>Perl Finc Insurance Management System</h1>
      <h2>{status}</h2>
    </main>
  );
}

export default App;
