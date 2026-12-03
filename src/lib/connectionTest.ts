
import { supabase } from './supabase';

export async function testSupabaseConnection() {
  const { error } = await supabase
    .from('connection_test')
    .select('*')
    .limit(1);

  if (error) {
    console.error('Supabase response:', error.message);
    return false;
  }

  console.log('Supabase connection successful!');
  return true;
}
