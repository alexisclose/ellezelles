/* Aanvragen en vragen versturen — Vercel-functie op /api/aanvraag
   ===========================================================================
   Het reserveringsformulier (reserveren.html) en het contactformulier
   (contact.html) sturen hierheen. De functie mailt elke aanvraag vanuit de
   Gmail van de eigenaar naar die Gmail zelf. 'Beantwoorden' gaat
   rechtstreeks naar het e-mailadres dat de gast invulde.

   Eenmalig instellen:
     1. In het Google-account van de eigenaar (myaccount.google.com):
        Beveiliging > 'Verificatie in 2 stappen' aanzetten (als dat nog niet
        zo is). Daarna: myaccount.google.com/apppasswords > naam bv.
        'Website' > Maken. Google toont een code van 16 letters: dat is het
        app-wachtwoord. Alleen voor de website; intrekken kan altijd op
        dezelfde pagina. Het gewone wachtwoord blijft onaangeroerd.
     2. Vercel > project > Settings > Environment Variables:
          GMAIL_ADRES           = het Gmail-adres van de eigenaar
          GMAIL_APP_WACHTWOORD  = de code van 16 letters (spaties mogen)
        Optioneel:
          AANVRAAG_NAAR         = een ander adres dat de mails ontvangt
                                  (standaard GMAIL_ADRES)
        Daarna opnieuw deployen.
   Controleren: /api/aanvraag?controle toont of de instellingen aanwezig
   zijn en of Gmail de aanmelding aanvaardt (zonder een mail te sturen). */

'use strict';

const nodemailer = require('nodemailer');

const MAX_LENGTE = 5000;

// velden per formulier, in de volgorde van de mail
const VELDEN = {
  aanvraag: [
    ['aankomst', 'Aankomst', true], ['vertrek', 'Vertrek', true],
    ['nachten', 'Nachten', false], ['gasten', 'Aantal gasten', true],
    ['voornaam', 'Voornaam', true], ['naam', 'Naam', true],
    ['email', 'E-mailadres', true], ['telefoon', 'Telefoon', true],
    ['straat', 'Straat en huisnummer', true], ['postcode', 'Postcode', true],
    ['gemeente', 'Gemeente', true], ['land', 'Land', true],
    ['bijkomend', 'Bijkomende informatie', false]
  ],
  contact: [
    ['voornaam', 'Voornaam', true], ['naam', 'Naam', true],
    ['email', 'E-mailadres', true], ['telefoon', 'Telefoon', false],
    ['bericht', 'Bericht', true]
  ]
};

function leesBody(req) {
  const b = req.body;
  if (!b) return {};
  if (typeof b === 'string') return Object.fromEntries(new URLSearchParams(b));
  if (Buffer.isBuffer(b)) return Object.fromEntries(new URLSearchParams(b.toString('utf8')));
  return b;
}

const eenRegel = s => String(s || '').replace(/[\r\n]+/g, ' ').trim();
const geldigMail = s => /^[^\s@<>"',;]+@[^\s@<>"',;]+\.[^\s@<>"',;]+$/.test(s) && s.length <= 254;

function mooiDatum(waarde) {  // '2026-12-23' -> 'woensdag 23 december 2026'
  if (!/^\d{4}-\d{2}-\d{2}$/.test(waarde)) return waarde;
  return new Date(waarde + 'T12:00:00Z').toLocaleDateString('nl-BE',
    { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
}

// Controleert de gegevens en bouwt de mail; gooit een fout met .melding
function maakMail(velden, afzender, ontvanger) {
  const soort = velden.formulier === 'contact' ? 'contact' : 'aanvraag';
  const lijst = VELDEN[soort];
  const g = {};
  for (const [naam, , verplicht] of lijst) {
    const waarde = String(velden[naam] == null ? '' : velden[naam]).trim();
    if (waarde.length > MAX_LENGTE) throw Object.assign(new Error('te lang'), { melding: 'Een van de velden is te lang.' });
    if (verplicht && !waarde) throw Object.assign(new Error('leeg ' + naam), { melding: 'Vul alle verplichte velden in.' });
    g[naam] = waarde;
  }
  if (!geldigMail(g.email)) throw Object.assign(new Error('mail'), { melding: 'Dat e-mailadres lijkt niet te kloppen.' });
  if (soort === 'aanvraag' && !(g.vertrek > g.aankomst)) {
    throw Object.assign(new Error('data'), { melding: 'De vertrekdag moet na de aankomstdag liggen.' });
  }

  const wie = eenRegel(g.voornaam + ' ' + g.naam);
  const onderwerp = eenRegel(velden.subject).slice(0, 200) ||
    (soort === 'aanvraag' ? 'Aanvraag verblijf — ' + wie : 'Vraag via de website — ' + wie);

  const regels = lijst
    .filter(([naam]) => g[naam])
    .map(([naam, label]) => {
      const w = naam === 'aankomst' || naam === 'vertrek' ? mooiDatum(g[naam]) : g[naam];
      return w.includes('\n') ? label + ':\n' + w : label + ': ' + w;
    });

  const tekst = (soort === 'aanvraag'
    ? 'Nieuwe aanvraag voor een verblijf via de website.\n\n'
    : 'Nieuwe vraag via de website.\n\n') +
    regels.join('\n') +
    '\n\n— Klik op \'Beantwoorden\' om ' + wie + ' rechtstreeks te antwoorden.\n';

  return {
    from: { name: "Website Maison l'Amitié", address: afzender },
    to: ontvanger,
    replyTo: { name: wie, address: eenRegel(g.email) },
    subject: onderwerp,
    text: tekst
  };
}

function maakTransport(adres, wachtwoord) {
  return nodemailer.createTransport({
    host: 'smtp.gmail.com', port: 465, secure: true,
    auth: { user: adres, pass: wachtwoord }
  });
}

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const adres = eenRegel(process.env.GMAIL_ADRES);
  const wachtwoord = String(process.env.GMAIL_APP_WACHTWOORD || '').replace(/\s+/g, '');
  const ontvanger = eenRegel(process.env.AANVRAAG_NAAR) || adres;

  if (req.method === 'GET' && req.query && 'controle' in req.query) {
    const ontbreekt = [];
    if (!adres) ontbreekt.push('GMAIL_ADRES');
    if (!wachtwoord) ontbreekt.push('GMAIL_APP_WACHTWOORD');
    if (ontbreekt.length) return res.status(200).json({ ingesteld: false, ontbreekt });
    try {
      await module.exports.transport(adres, wachtwoord).verify();
      return res.status(200).json({ ingesteld: true, gmail: 'aanmelding ok' });
    } catch (e) {
      return res.status(200).json({ ingesteld: true, gmail: 'aanmelding mislukt', code: e.responseCode || e.code || '' });
    }
  }

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ fout: 'alleen POST' });
  }

  const velden = leesBody(req);
  // spamval: echte bezoekers zien dit veld niet; doen alsof het gelukt is
  if (velden['bot-field']) return res.status(200).json({ ok: true });

  if (!adres || !wachtwoord) {
    console.error('aanvraag: GMAIL_ADRES of GMAIL_APP_WACHTWOORD ontbreekt');
    return res.status(503).json({ fout: 'niet ingesteld' });
  }

  let mail;
  try {
    mail = maakMail(velden, adres, ontvanger);
  } catch (e) {
    return res.status(400).json({ fout: e.melding || 'ongeldige aanvraag' });
  }

  try {
    await module.exports.transport(adres, wachtwoord).sendMail(mail);
    return res.status(200).json({ ok: true });
  } catch (e) {
    console.error('aanvraag: versturen mislukt:', e.responseCode || e.code, e.message);
    return res.status(502).json({ fout: 'versturen mislukt' });
  }
};

module.exports.transport = maakTransport;  // in tests te vervangen
module.exports.maakMail = maakMail;
