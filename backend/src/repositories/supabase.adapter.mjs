import { randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';

function storageError(error) {
  if (['PGRST202', 'PGRST205', '42883', '42P01'].includes(error?.code)) {
    return new Error('No se encontró el esquema relacional de PokeTabla en Supabase. Ejecuta supabase/schema.sql en el SQL Editor.');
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
  const load = async () => {
    const { data, error } = await client.rpc('poketabla_read_state', {}, { get: true });
    if (error) throw storageError(error);
    return data;
  };
  const write = async (state, revision) => {
    const { data, error } = await client.rpc('poketabla_write_state', {
      p_expected_revision: revision, p_next_revision: randomUUID(), p_state: state
    });
    if (error) throw storageError(error);
    return data;
  };
  if (!(await load())) {
    await write(initialize(), null);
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
        if (await write(state, revision)) return result;
      }
      throw Object.assign(new Error('No se pudo guardar el cambio por actividad simultánea. Inténtalo de nuevo.'), { status: 503 });
    }
  };
}
