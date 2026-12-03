// Maneja el envío de los formularios de contacto al endpoint /api/contact

// Conversión de Google Ads «Formulario enviado · web»: 'AW-<id>/<label>'. Único
// sitio donde vive. Si no tiene ese formato no se manda (sí generate_lead).
// Sin conversiones mejoradas: no se manda user_data.
var GOOGLE_ADS_CONVERSION = 'AW-18566900727/apVrCOXyssQdEPfXsZVF';

function medirLeadGoogle() {
  if (typeof gtag !== 'function') return;
  gtag('event', 'generate_lead', { form_name: 'Solicitud de presupuesto' });
  if (/^AW-\d+\/[\w-]+$/.test(GOOGLE_ADS_CONVERSION)) {
    gtag('event', 'conversion', { send_to: GOOGLE_ADS_CONVERSION });
  }
}

// Origen del visitante (UTM, gclid/gbraid/wbraid, fbclid y página de entrada) para el panel de
// leads: se guarda en la pestaña al llegar y viaja con el formulario aunque se
// envíe desde otra página. Solo sessionStorage, sin cookies.
var ARGA_ORIGEN_CLAVE = 'arga_origen';
(function guardarOrigen() {
  try {
    var p = new URLSearchParams(location.search);
    var claves = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'gclid', 'gbraid', 'wbraid', 'fbclid'];
    var o = {};
    var hay = false;
    claves.forEach(function (k) { var v = p.get(k); if (v) { o[k] = v.slice(0, 300); hay = true; } });
    if (hay || !sessionStorage.getItem(ARGA_ORIGEN_CLAVE)) {
      o.pagina = location.pathname;
      o.referrer = document.referrer ? document.referrer.slice(0, 300) : '';
      sessionStorage.setItem(ARGA_ORIGEN_CLAVE, JSON.stringify(o));
    }
  } catch (e) { /* modo privado o sin storage: sin origen */ }
})();
function leerOrigen() {
  try { return JSON.parse(sessionStorage.getItem(ARGA_ORIGEN_CLAVE) || '{}'); } catch (e) { return {}; }
}

// Lee el presupuesto escrito a mano («60.000 €», «60k», «40 mil», «25000») y lo pasa a euros.
// Si no se entiende, devuelve null y el formulario se envía igual.
function presupuestoEnEuros(txt) {
  var t = (txt || '').toLowerCase().replace(/\s/g, '');
  var m = t.match(/\d[\d.,]*/);
  if (!m) return null;
  var n = parseFloat(m[0].replace(/[.,](?=\d{3}(\D|$))/g, '').replace(',', '.'));
  if (isNaN(n)) return null;
  if (/^\d[\d.,]*(k|mil)/.test(t.slice(m.index)) || n < 1000) n = n * 1000;
  return n;
}

document.addEventListener('DOMContentLoaded', function () {
  document.querySelectorAll('form.contact-form').forEach(function (form) {
    form.addEventListener('submit', async function (e) {
      e.preventDefault();

      const btn = form.querySelector('button[type="submit"]');
      const btnHtml = btn ? btn.innerHTML : '';

      const val = function (n) { return ((form.querySelector('[name="' + n + '"]') || {}).value || '').trim(); };
      const data = {
        name: val('name'),
        email: val('email'),
        phone: val('phone'),
        modelo: val('modelo'),
        anio: val('anio'),
        km: val('km'),
        combustible: val('combustible'),
        equipamiento: val('equipamiento'),
        presupuesto: val('presupuesto'),
        enlaces: val('enlaces'),
        company: val('company'), // honeypot
        origen: leerOrigen(),
      };

      // Mínimo de 25.000 € (Alejandro, 1-dic-2026): por debajo no se envía y se avisa.
      var minimo = presupuestoEnEuros(data.presupuesto);
      var aviso = form.querySelector('.aviso-presupuesto');
      if (minimo !== null && minimo < 25000) {
        if (!aviso) {
          aviso = document.createElement('p');
          aviso.className = 'aviso-presupuesto';
          aviso.style.cssText = 'color:#c0392b;font-size:14px;margin:8px 0 0;';
          var campo = form.querySelector('[name="presupuesto"]');
          (campo.closest('.field-line') || campo.parentNode).appendChild(aviso);
        }
        aviso.textContent = 'Trabajamos coches a partir de 25.000 €. Revisa el presupuesto, por favor.';
        form.querySelector('[name="presupuesto"]').focus();
        return;
      }
      if (aviso) aviso.remove();

      if (btn) { btn.disabled = true; btn.innerHTML = 'Enviando…'; }

      try {
        const res = await fetch('/api/contact', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(data),
        });
        const json = await res.json().catch(function () { return {}; });

        if (res.ok && json.ok) {
          // Meta Pixel: conversión de lead (solo en envío correcto)
          if (typeof fbq === 'function') {
            fbq('track', 'Lead', { content_name: 'Solicitud de presupuesto' });
          }
          // Google Ads: conversión + generate_lead (el consentimiento lo gestiona cookie-consent.js)
          try { medirLeadGoogle(); } catch (e) { /* nunca rompe el envío */ }
          form.reset();
          if (btn) { btn.innerHTML = '✓ Enviado'; }
          alert('¡Gracias! Hemos recibido tu solicitud. Te contactaremos muy pronto.');
        } else {
          throw new Error(json.error || 'Error al enviar');
        }
      } catch (err) {
        alert('No se pudo enviar el formulario. Escríbenos a info@argapremiumcars.com o inténtalo de nuevo.');
      } finally {
        if (btn) { btn.disabled = false; btn.innerHTML = btnHtml; }
      }
    });
  });
});
