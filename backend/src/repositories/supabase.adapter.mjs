import { randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';

function storageError(error) {
  if (['PGRST205', '42P01'].includes(error?.code)) {
    return new Error('No se encontró la tabla de PokeTabla en Supabase. Ejecuta supabase/schema.sql en el SQL Editor.');
  }
  return new Error('No se pudo acceder al almacén de Supabase. Revisa la configuración del servidor y los permisos de la tabla.');
}

export async function openSupabaseDatabase(url, key, initialize) {
  let client;
  try {
    client = createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false } });
  } catch {
    throw new Error('Configura una URL válida de Supabase y su clave de servidor.');
  }
  const table = () => client.from('poketabla_state');
  const load = async () => {
    const { data, error } = await table().select('state,revision').eq('id', 1).maybeSingle();
    if (error) throw storageError(error);
    return data;
  };
  if (!(await load())) {
    const { error } = await table().upsert(
      { id: 1, state: initialize(), revision: randomUUID() },
      { onConflict: 'id', ignoreDuplicates: true }
    );
    if (error) throw storageError(error);
  }
  const read = async () => {
    const row = await load();
    if (!row) throw storageError();
    return row;
  };
  return {
    name: 'Supabase',
    async read() { return (await read()).state; },
    async update(fn) {
      for (let attempt = 0; attempt < 8; attempt++) {
        const { state, revision } = await read();
        const result = fn(state);
        const { data, error } = await table().update({ state, revision: randomUUID() })
          .eq('id', 1).eq('revision', revision).select('id').maybeSingle();
        if (error) throw storageError(error);
        if (data) return result;
      }
      throw Object.assign(new Error('No se pudo guardar el cambio por actividad simultánea. Inténtalo de nuevo.'), { status: 503 });
    }
  };
}
