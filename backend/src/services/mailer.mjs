export function createPasswordResetMailer({ resendApiKey, mailFrom, appUrl }) {
  if (!resendApiKey) return null;
  const base = URL.parse(appUrl);
  if (!base || !['https:', 'http:'].includes(base.protocol) || base.username || base.password) {
    throw new Error('Configura APP_URL con la URL pública de PokeTabla para enviar correos de recuperación.');
  }

  return async (email, token) => {
    const url = new URL('/restablecer-contrasena', base);
    url.searchParams.set('token', token);
    const intro = 'Recibimos una solicitud para restablecer tu contraseña de PokeTabla.';
    const expiration = 'Este enlace vence en 30 minutos y solo se puede usar una vez.';
    const ignore = 'Si no solicitaste el cambio, puedes ignorar este correo.';
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + resendApiKey, 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(10_000),
      body: JSON.stringify({
        from: mailFrom || 'PokeTabla <onboarding@resend.dev>',
        to: [email],
        subject: 'Restablece tu contraseña de PokeTabla',
        text: intro + '\n\n' + url.href + '\n\n' + expiration + '\n' + ignore,
        html: `<p>${intro}</p><p><a href="${url.href}">Restablecer contraseña</a></p><p>${expiration}</p><p>${ignore}</p>`
      })
    });
    if (!response.ok) throw new Error('Resend no aceptó el correo de recuperación.');
  };
}
