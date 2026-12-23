function badGateway(error) {
  return Response.json({ error }, { status: 502, headers: { 'Cache-Control': 'no-store' } });
}

export async function onRequest({ request, env }) {
  let upstream;
  try {
    upstream = new URL(env.API_ORIGIN);
  } catch {
    return badGateway('Configura API_ORIGIN para conectar con la API de PokeTabla.');
  }
  if (!['http:', 'https:'].includes(upstream.protocol) || upstream.username || upstream.password) {
    return badGateway('Configura API_ORIGIN para conectar con la API de PokeTabla.');
  }

  const { pathname, search } = new URL(request.url);
  upstream.pathname = pathname;
  upstream.search = search;
  upstream.hash = '';
  const forwarded = new Request(upstream, request);
  forwarded.headers.delete('Host');
  forwarded.headers.delete('X-Forwarded-Host');
  try {
    return await fetch(forwarded, { redirect: 'manual' });
  } catch {
    return badGateway('No se pudo conectar con la API de PokeTabla.');
  }
}
