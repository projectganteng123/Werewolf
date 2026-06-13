import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL as string
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string

if (!url || !key) {
  // eslint-disable-next-line no-console
  console.error('VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY belum di-set. Lihat README.')
}

export const supabase = createClient(url ?? '', key ?? '')

/** Panggil Postgres function di Supabase, lempar error berisi pesan dari server */
export async function rpc<T = unknown>(fn: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args)
  if (error) {
    const msg = error.message.replace(/^.*?:\s*/, '')
    throw new Error(msg || 'Terjadi kesalahan')
  }
  return data as T
}
