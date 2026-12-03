// === Configuración ===
const TO_EMAIL = 'info@argapremiumcars.com';
// Remitente: debe ser de un dominio verificado en Resend.
// Hasta verificar argapremiumcars.es puedes usar 'onboarding@resend.dev'.
const FROM_EMAIL = process.env.FROM_EMAIL || 'ARGA Premium Cars <web@argapremiumcars.es>';
const SITE_URL = process.env.SITE_URL || 'https://argapremiumcars.es';
const GOLD = '#c5a572';
const BLACK = '#0a0a0a';

// Convierte un teléfono a formato wa.me (solo dígitos, con prefijo país).
function toWhatsApp(raw) {
  let d = (raw || '').replace(/[^\d]/g, '');
  if (!d) return null;
  // Quita prefijo internacional 00 -> nada
  if (d.startsWith('00')) d = d.slice(2);
  // Número español sin prefijo (9 dígitos) -> añade 34
  if (d.length === 9) d = '34' + d;
  return d;
}

// === Panel de leads (panel/ en este repo) ===
// Además del correo, cada solicitud se guarda en la tabla panel_leads del
// Supabase del campus. Si el guardado falla, el correo sale igual (con un aviso)
// y se registra el error: el lead nunca se pierde.
// Variables: PANEL_SUPABASE_URL y PANEL_SUPABASE_SERVICE_KEY (clave de servicio).
async function guardarEnPanel(lead) {
  const url = process.env.PANEL_SUPABASE_URL;
  const key = process.env.PANEL_SUPABASE_SERVICE_KEY;
  if (!url || !key) return { ok: false, error: 'Panel sin configurar (faltan PANEL_SUPABASE_URL / PANEL_SUPABASE_SERVICE_KEY)' };
  const ctrl = new AbortController();
  const tiempo = setTimeout(() => ctrl.abort(), 4000);
  try {
    const res = await fetch(`${url.replace(/\/$/, '')}/rest/v1/panel_leads`, {
      method: 'POST',
      headers: {
        apikey: key,
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json',
        Prefer: 'return=minimal',
      },
      body: JSON.stringify(lead),
      signal: ctrl.signal,
    });
    if (!res.ok) {
      const txt = (await res.text()).slice(0, 300);
      // gbraid/wbraid llegan con la migración 0003 del panel. Si aún no está
      // aplicada, se guarda el lead sin ellos en vez de perderlo.
      if (/PGRST204/.test(txt) && ('gbraid' in lead || 'wbraid' in lead)) {
        const { gbraid, wbraid, ...sinBraid } = lead;
        return guardarEnPanel(sinBraid);
      }
      return { ok: false, error: `Supabase ${res.status}: ${txt}` };
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err.name === 'AbortError' ? 'Supabase no respondió en 4 s' : (err.message || String(err)) };
  } finally {
    clearTimeout(tiempo);
  }
}

async function avisarPanel() {
  const secreto = process.env.PANEL_AVISOS_SECRET;
  if (!secreto) return;
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 5000);
  try {
    await fetch(`${process.env.PANEL_URL || 'https://panel-arga.vercel.app'}/api/avisos`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${secreto}` },
      signal: ctrl.signal,
    });
  } catch (err) {
    console.error('[contact] Aviso al panel:', err.name === 'AbortError' ? 'no respondió en 5 s' : err.message);
  } finally {
    clearTimeout(t);
  }
}

const corto = (v, max = 500) => {
  const t = (v == null ? '' : String(v)).trim().slice(0, max);
  return t || null;
};

function esc(s) {
  return String(s || '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildHtml({ name, email, phone, modelo, anio, km, combustible, equipamiento, presupuesto, enlaces, avisoPanel }) {
  const wa = toWhatsApp(phone);
  const firstName = (name || '').trim().split(/\s+/)[0] || '';
  // Resumen de la solicitud del cliente a partir de los campos rellenados
  const parts = [];
  if ((modelo || '').trim()) parts.push(modelo.trim());
  if ((anio || '').trim()) parts.push(`año ${anio.trim()}`);
  if ((km || '').trim()) parts.push(`máx. ${km.trim()}`);
  if ((combustible || '').trim()) parts.push(combustible.trim());
  if ((equipamiento || '').trim()) parts.push(equipamiento.trim());
  if ((presupuesto || '').trim()) parts.push(`presupuesto ${presupuesto.trim()}`);
  const clientRequest = parts.join(', ');
  const waMessage = `Hola ${firstName}, soy Alejandro de ARGA Premium Cars 👋\n\nHemos recibido tu solicitud de asesoramiento para nuestro servicio de importación de vehículo:` + (clientRequest ? `\n\n“${clientRequest}”` : '');
  const waLink = wa ? `https://wa.me/${wa}?text=${encodeURIComponent(waMessage)}` : null;

  const row = (label, value) => `
    <tr>
      <td style="padding:14px 0;border-bottom:1px solid #eee;font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:#9b9b9b;font-weight:600;width:120px;vertical-align:top;">${label}</td>
      <td style="padding:14px 0;border-bottom:1px solid #eee;font-size:16px;color:${BLACK};font-weight:600;">${value}</td>
    </tr>`;
  // Fila opcional: solo se muestra si hay valor
  const optRow = (label, value) => {
    const v = (value || '').toString().trim();
    return v ? row(label, esc(v).replace(/\n/g, '<br>')) : '';
  };

  return `<!doctype html>
<html lang="es">
<body style="margin:0;padding:0;background:#f7f7f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Inter,Arial,sans-serif;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f7f7f5;padding:32px 16px;">
    <tr><td align="center">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:20px;overflow:hidden;box-shadow:0 10px 40px rgba(0,0,0,.08);">

        <!-- Cabecera negra -->
        <tr>
          <td style="background:${BLACK};padding:32px 32px 28px;">
            <img src="${SITE_URL}/assets/img/logo.png" alt="ARGA Premium Cars" width="120" style="display:block;height:auto;margin-bottom:18px;">
            <div style="color:${GOLD};font-size:12px;letter-spacing:.14em;text-transform:uppercase;font-weight:700;">Nueva solicitud de coche</div>
            <div style="color:#ffffff;font-size:22px;font-weight:800;letter-spacing:-.01em;margin-top:6px;">${esc(name) || 'Nuevo contacto'} quiere importar un coche</div>
          </td>
        </tr>

        ${avisoPanel ? `
        <tr>
          <td style="padding:16px 32px 0;">
            <div style="background:#fff4e5;border:1px solid #f0c27b;border-radius:12px;padding:12px 14px;font-size:13px;color:#7a4b00;">
              ⚠️ Esta solicitud <b>no se ha podido guardar en el panel de leads</b>. Añádela a mano desde el panel con estos datos.
            </div>
          </td>
        </tr>` : ''}

        <!-- Datos -->
        <tr>
          <td style="padding:8px 32px 4px;">
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
              ${row('Nombre', esc(name) || '—')}
              ${row('Email', `<a href="mailto:${esc(email)}" style="color:${BLACK};text-decoration:none;">${esc(email) || '—'}</a>`)}
              ${row('Teléfono', esc(phone) || '—')}
              ${row('Marca / modelo / motor', (esc(modelo) || '—').replace(/\n/g, '<br>'))}
              ${optRow('Año', anio)}
              ${optRow('Km máximo', km)}
              ${optRow('Combustible', combustible)}
              ${optRow('Equipamiento', equipamiento)}
              ${optRow('Presupuesto', presupuesto)}
              ${optRow('Enlaces u observaciones', enlaces)}
            </table>
          </td>
        </tr>

        <!-- Botón WhatsApp -->
        ${waLink ? `
        <tr>
          <td style="padding:24px 32px 8px;" align="center">
            <a href="${waLink}" style="display:inline-block;background:#25D366;color:#ffffff;text-decoration:none;font-weight:700;font-size:16px;padding:16px 28px;border-radius:999px;">
              💬 Responder por WhatsApp
            </a>
          </td>
        </tr>` : ''}

        <!-- Botón email -->
        <tr>
          <td style="padding:8px 32px 28px;" align="center">
            <a href="mailto:${esc(email)}?subject=${encodeURIComponent('Tu coche con ARGA Premium Cars')}" style="display:inline-block;background:${BLACK};color:#ffffff;text-decoration:none;font-weight:700;font-size:15px;padding:14px 26px;border-radius:999px;">
              Responder por email
            </a>
          </td>
        </tr>

        <!-- Pie -->
        <tr>
          <td style="background:#f7f7f5;padding:20px 32px;text-align:center;font-size:12px;color:#9b9b9b;">
            Enviado desde el formulario de <a href="${SITE_URL}" style="color:${GOLD};text-decoration:none;">argapremiumcars.es</a>
          </td>
        </tr>

      </table>
    </td></tr>
  </table>
</body>
</html>`;
}

async function handler(req, res) {
  const { Resend } = require('resend');
  if (req.method !== 'POST') {
    res.status(405).json({ ok: false, error: 'Method not allowed' });
    return;
  }

  if (!process.env.RESEND_API_KEY) {
    res.status(500).json({ ok: false, error: 'Falta RESEND_API_KEY' });
    return;
  }

  try {
    let body = req.body;
    if (typeof body === 'string') body = JSON.parse(body || '{}');
    if (!body) body = {};

    const name = (body.name || '').toString().trim();
    const email = (body.email || '').toString().trim();
    const phone = (body.phone || '').toString().trim();
    const modelo = (body.modelo || '').toString().trim();
    const anio = (body.anio || '').toString().trim();
    const km = (body.km || '').toString().trim();
    const combustible = (body.combustible || '').toString().trim();
    const equipamiento = (body.equipamiento || '').toString().trim();
    const presupuesto = (body.presupuesto || '').toString().trim();
    const enlaces = (body.enlaces || '').toString().trim();

    // Honeypot anti-spam (campo oculto que un bot rellenaría)
    if (body.company) {
      res.status(200).json({ ok: true });
      return;
    }

    // Todo obligatorio salvo enlaces/observaciones
    if (!name || !email || !phone || !modelo || !anio || !km || !combustible || !equipamiento || !presupuesto) {
      res.status(400).json({ ok: false, error: 'Faltan campos obligatorios' });
      return;
    }

    // 1) Panel de leads. Nunca bloquea el correo.
    const origen = (body.origen && typeof body.origen === 'object') ? body.origen : {};
    const panel = await guardarEnPanel({
      fuente: 'web',
      nombre: corto(name, 200),
      telefono: corto(phone, 40),
      email: corto(email.toLowerCase(), 200),
      coche: corto(modelo),
      presupuesto_texto: corto(presupuesto, 100),
      detalles: Object.fromEntries(
        Object.entries({ anio, km, combustible, equipamiento, enlaces })
          .map(([k, v]) => [k, corto(v, 2000)])
          .filter(([, v]) => v)
      ),
      utm_source: corto(origen.utm_source, 200),
      utm_medium: corto(origen.utm_medium, 200),
      utm_campaign: corto(origen.utm_campaign, 200),
      utm_content: corto(origen.utm_content, 200),
      utm_term: corto(origen.utm_term, 200),
      gclid: corto(origen.gclid, 300),
      // Solo si vienen (clics de iOS sin gclid): así no dependen de la migración 0003.
      ...(origen.gbraid ? { gbraid: corto(origen.gbraid, 300) } : {}),
      ...(origen.wbraid ? { wbraid: corto(origen.wbraid, 300) } : {}),
      fbclid: corto(origen.fbclid, 300),
      pagina: corto(origen.pagina, 300),
      referrer: corto(origen.referrer || req.headers.referer, 300),
    });
    if (!panel.ok) console.error('[contact] No se guardó en el panel de leads:', panel.error);
    // Aviso inmediato a quien lo tenga activado en el panel. Si falla, el cron
    // del panel (cada 15 min) lo manda igual; nunca bloquea al cliente.
    if (panel.ok) await avisarPanel();

    // 2) Correo a ARGA (como siempre). Si el panel falló, el correo lo avisa.
    const resend = new Resend(process.env.RESEND_API_KEY);
    const { error } = await resend.emails.send({
      from: FROM_EMAIL,
      to: TO_EMAIL,
      replyTo: email,
      subject: `${panel.ok ? '' : '[NO GUARDADO EN PANEL] '}Nueva solicitud — ${name}${modelo ? ' · ' + modelo : ''} (${phone})`,
      html: buildHtml({ name, email, phone, modelo, anio, km, combustible, equipamiento, presupuesto, enlaces, avisoPanel: !panel.ok }),
    });

    if (error) {
      console.error('[contact] Resend:', error.message || error);
      // Si está en el panel, el lead no se ha perdido: al usuario se le da por recibido.
      if (panel.ok) {
        res.status(200).json({ ok: true });
        return;
      }
      res.status(502).json({ ok: false, error: error.message || 'Error al enviar' });
      return;
    }

    res.status(200).json({ ok: true });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message || 'Error inesperado' });
  }
}

module.exports = handler;
module.exports.buildHtml = buildHtml;
module.exports.toWhatsApp = toWhatsApp;
module.exports.guardarEnPanel = guardarEnPanel;
