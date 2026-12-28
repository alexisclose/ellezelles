/* Maison l’Amitié — homepage-interacties
   Geen frameworks, geen build-stap. */

(function () {
  'use strict';

  /* ---- 1. Header wordt wit zodra je voorbij de hero scrolt ---- */
  var header = document.getElementById('header');
  function onScroll() {
    header.classList.toggle('is-stuck', window.scrollY > 40);
  }
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  /* ---- 2. Mobiel menu ---- */
  var burger = document.getElementById('burger');
  var nav = document.getElementById('nav');
  if (burger && nav) {
    burger.addEventListener('click', function () {
      var open = nav.classList.toggle('is-open');
      burger.setAttribute('aria-expanded', String(open));
      document.body.style.overflow = open ? 'hidden' : '';
    });
    nav.addEventListener('click', function (e) {
      if (e.target.tagName === 'A') {
        nav.classList.remove('is-open');
        burger.setAttribute('aria-expanded', 'false');
        document.body.style.overflow = '';
      }
    });
  }

  /* ---- 3. Carousels (Ons huis + Aanbiedingen) ----
     De carousel zelf is pure CSS (scroll-snap), dus swipen op mobiel werkt
     zonder JavaScript. Dit stukje bedient alleen de pijltjes op desktop en
     verbergt ze zodra er niets te scrollen valt. */
  document.querySelectorAll('[data-carousel]').forEach(function (track) {
    var section = track.closest('section');
    var nav = section ? section.querySelector('.slider__nav') : null;
    var buttons = nav ? Array.prototype.slice.call(nav.querySelectorAll('.slider__btn')) : [];

    function step() {
      var first = track.firstElementChild;
      if (!first) return track.clientWidth;
      return first.getBoundingClientRect().width +
             parseFloat(getComputedStyle(track).gap || 0);
    }
    function maxScroll() {
      return track.scrollWidth - track.clientWidth;
    }
    function sync() {
      var scrollable = maxScroll() > 1;
      if (nav) nav.style.visibility = scrollable ? 'visible' : 'hidden';
      buttons.forEach(function (b) {
        var dir = Number(b.dataset.dir);
        b.disabled = dir < 0
          ? track.scrollLeft <= 1
          : track.scrollLeft >= maxScroll() - 1;
      });
    }

    buttons.forEach(function (b) {
      b.addEventListener('click', function () {
        track.scrollBy({ left: Number(b.dataset.dir) * step(), behavior: 'smooth' });
      });
    });

    track.addEventListener('scroll', sync, { passive: true });
    window.addEventListener('resize', sync);
    sync();
  });

  /* ---- 4. Secties laten opkomen bij het scrollen ---- */
  /* Let op: kaarten binnen een carousel krijgen geen reveal — die staan
     horizontaal buiten beeld en zouden dan leeg blijven tot je swipet. */
  var targets = document.querySelectorAll(
    '.section > .container, .cta__grid, .grid-4 > .card'
  );
  targets.forEach(function (el) { el.setAttribute('data-reveal', ''); });

  if ('IntersectionObserver' in window) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-in');
          io.unobserve(entry.target);
        }
      });
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });
    targets.forEach(function (el) { io.observe(el); });
  } else {
    targets.forEach(function (el) { el.classList.add('is-in'); });
  }

  /* ---- 5. Reserverings- en contactformulier ----
     Beide heten #contactform: met aankomst/vertrek (reserveren.html) of
     zonder (contact.html). Verstuurt naar /api/aanvraag (api/aanvraag.js)
     zonder de pagina te verlaten. Die mailt het bericht vanuit de Gmail van
     de eigenaar naar haarzelf, met het hier samengestelde onderwerp. */
  var contactform = document.getElementById('contactform');
  if (contactform) {
    var melding = document.getElementById('formmelding');
    var verstuurknop = document.getElementById('verstuurknop');
    var toonMelding = function (tekst) {
      melding.textContent = tekst;
      melding.classList.add('is-zichtbaar');
    };
    var mooi = function (waarde) {  // '2026-10-03' -> 'za 3 okt 2026'
      return new Date(waarde + 'T00:00').toLocaleDateString('nl-BE',
        { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
    };

    contactform.addEventListener('submit', function (e) {
      e.preventDefault();
      if (!contactform.checkValidity()) {
        contactform.reportValidity();
        return;
      }

      var f = contactform.elements;
      var wie = f.voornaam.value + ' ' + f.naam.value;
      var aanvraag = f.aankomst && f.aankomst.value && f.vertrek.value;
      f.subject.value = aanvraag
        ? 'Aanvraag verblijf ' + mooi(f.aankomst.value) + ' – ' + mooi(f.vertrek.value) +
          ' (' + f.nachten.value + ' n.) — ' + wie
        : 'Vraag via de website — ' + wie;

      verstuurknop.disabled = true;
      toonMelding('Bezig met versturen…');
      fetch('/api/aanvraag', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams(new FormData(contactform)).toString()
      })
        .then(function (r) {
          if (!r.ok) {
            // bij 400 zegt de server wat er mis is (bv. ongeldig e-mailadres)
            return r.json().catch(function () { return {}; }).then(function (b) {
              var f = new Error(r.status);
              if (r.status === 400 && b.fout) f.melding = b.fout;
              throw f;
            });
          }
          contactform.reset();
          toonMelding(aanvraag
            ? 'Bedankt! Uw aanvraag is verstuurd. U krijgt zo snel mogelijk een antwoord per e-mail. ' +
              'Let op: uw verblijf is pas vast na onze bevestiging.'
            : 'Bedankt! Uw bericht is verstuurd. U krijgt zo snel mogelijk een antwoord per e-mail.');
        })
        .catch(function (fout) {
          toonMelding(fout && fout.melding ? fout.melding :
            'Het versturen is niet gelukt. Probeer het later opnieuw, ' +
            'of mail ons rechtstreeks via het adres hierboven.');
        })
        .then(function () { verstuurknop.disabled = false; });
    });
  }

  /* ---- 6. Beschikbaarheidskalender (reserveren.html) ----
     De data komen van /api/beschikbaarheid (api/beschikbaarheid.js, met de
     uitleg om in te stellen). Die leest de Google Agenda van de eigenaar en
     geeft alleen nachten terug: { bezet: [{van, tot}], optie: [{van, tot}] }
     met 'tot' exclusief (de vertrekdag blijft vrij voor de volgende gast).
     Staat er vertrek: true bij, dan is 'tot' een vertrekdag: half gekleurd,
     maar nog te kiezen als aankomstdag (aankomst vanaf 16u).
       bezet = bevestigd (Tomaat) -> niet te kiezen
       optie = nog niet bevestigd (Banaan) -> wel te kiezen, met een opmerking
     Gasten kunnen in de kalender een periode kiezen; die komt dan in het
     aanvraagformulier terecht (blok 5 verstuurt het).
     Testen met voorbeelddata: reserveren.html?demo#beschikbaarheid */
  var BRON = '/api/beschikbaarheid';
  var MAANDEN_VOORUIT = 12;

  var kalender = document.getElementById('kalender');
  if (kalender) {
    var maandenEl = document.getElementById('kalendermaanden');
    var kalMelding = document.getElementById('kalendermelding');
    var pijlen = kalender.querySelectorAll('.kalender__pijl');
    var bezet = {};          // { 'JJJJ-MM-DD': true } — bevestigd
    var optie = {};          // { 'JJJJ-MM-DD': true } — in optie
    var vertrekdag = {};     // { 'JJJJ-MM-DD': 'bezet' of 'optie' } — vorige gast vertrekt
    var verschuiving = 0;    // aantal maanden vooruit gebladerd
    var breed = window.matchMedia('(min-width: 760px)');

    var vandaag = new Date();
    vandaag = new Date(vandaag.getFullYear(), vandaag.getMonth(), vandaag.getDate());

    function sleutel(d) {
      return d.getFullYear() + '-' +
        ('0' + (d.getMonth() + 1)).slice(-2) + '-' +
        ('0' + d.getDate()).slice(-2);
    }
    function leesDatum(tekst) {  // 'JJJJ-MM-DD' als lokale datum
      var p = tekst.split('-');
      return new Date(+p[0], +p[1] - 1, +p[2]);
    }
    function markeer(lijst, doel, soort) {  // [{van, tot}] met tot exclusief
      (lijst || []).forEach(function (p) {
        if (!p || !p.van || !p.tot) return;
        for (var d = leesDatum(p.van), tot = leesDatum(p.tot); d < tot; d.setDate(d.getDate() + 1)) {
          doel[sleutel(d)] = true;
        }
        if (p.vertrek && vertrekdag[p.tot] !== 'bezet') vertrekdag[p.tot] = soort;
      });
    }
    function verwerk(data) {
      markeer(data.bezet, bezet, 'bezet');
      markeer(data.optie, optie, 'optie');
    }
    function isOptie(d) { var s = sleutel(d); return !!optie[s] && !bezet[s]; }
    function periodeInOptie(van, tot) {
      for (var d = new Date(van); d < tot; d.setDate(d.getDate() + 1)) {
        if (isOptie(d)) return true;
      }
      return false;
    }

    /* Keuze van de gast, zoals bij Airbnb: eerst aankomst, dan vertrek.
       Een nacht is vrij als die dag niet bezet is; de vertrekdag zelf mag
       dus wel bezet zijn (dan komt er die dag een nieuwe gast aan). */
    var keuze = { aankomst: null, vertrek: null };
    var geladen = false;
    var keuzetekst = document.getElementById('keuzetekst');
    var keuzewis = document.getElementById('keuzewis');
    var keuzeaanvraag = document.getElementById('keuzeaanvraag');
    var aankomstIn = document.getElementById('aankomst');
    var vertrekIn = document.getElementById('vertrek');
    var onderwerpIn = document.getElementById('onderwerp');
    var nachtenIn = document.getElementById('nachten');
    var autoOnderwerp = '';

    function volgendeDag(d) { var x = new Date(d); x.setDate(x.getDate() + 1); return x; }
    function nachtVrij(d) { return d >= vandaag && !bezet[sleutel(d)]; }
    function periodeVrij(van, tot) {
      for (var d = new Date(van); d < tot; d = volgendeDag(d)) {
        if (!nachtVrij(d)) return false;
      }
      return true;
    }
    function kiesbaar(d) {
      if (keuze.aankomst && !keuze.vertrek && d > keuze.aankomst) {
        return periodeVrij(keuze.aankomst, d);
      }
      return nachtVrij(d);
    }
    function aantalNachten(a, v) { return Math.round((v - a) / 864e5); }
    function kort(d) {
      return d.toLocaleDateString('nl-BE', { weekday: 'short', day: 'numeric', month: 'short' });
    }

    function kies(d) {
      if (keuze.aankomst && !keuze.vertrek && d > keuze.aankomst) {
        keuze.vertrek = d;
      } else {
        keuze.aankomst = d;
        keuze.vertrek = null;
      }
      naKeuze(true);
    }

    // controle van de data in het formulier (ook als ze met de hand ingevuld zijn)
    function controleer() {
      if (!aankomstIn || !vertrekIn) return;
      var a = aankomstIn.value ? leesDatum(aankomstIn.value) : null;
      var v = vertrekIn.value ? leesDatum(vertrekIn.value) : null;
      var fout = '';
      if (a || v) {
        if (!a || !v) fout = 'Vul zowel een aankomst- als een vertrekdag in.';
        else if (a < vandaag) fout = 'De aankomstdag ligt in het verleden.';
        else if (v <= a) fout = 'De vertrekdag moet na de aankomstdag liggen.';
        else if (geladen && !periodeVrij(a, v)) fout = 'Deze periode is (deels) al bezet. Kies andere data in de kalender.';
      }
      vertrekIn.setCustomValidity(fout);
    }

    function naKeuze(vanKalender) {
      var a = keuze.aankomst, v = keuze.vertrek;
      if (geladen) teken();

      if (a && v) {
        var n = aantalNachten(a, v);
        keuzetekst.innerHTML = '<strong>' + kort(a) + ' &rarr; ' + kort(v) + '</strong> &middot; ' +
          n + (n === 1 ? ' nacht' : ' nachten') +
          (periodeInOptie(a, v)
            ? '<br><small>Let op: (een deel van) deze periode staat in optie voor een andere gast. ' +
              'Vraag gerust aan: valt die optie weg, dan laten we het u meteen weten.</small>'
            : '');
      } else if (a) {
        keuzetekst.innerHTML = 'Aankomst <strong>' + kort(a) + '</strong> &mdash; kies nu uw vertrekdag.';
      } else {
        keuzetekst.textContent = 'Klik op uw aankomstdag en daarna op uw vertrekdag.';
      }
      keuzewis.hidden = !a;
      keuzeaanvraag.disabled = !(a && v);

      if (!aankomstIn) return;
      if (vanKalender) {
        aankomstIn.value = a ? sleutel(a) : '';
        vertrekIn.value = v ? sleutel(v) : '';
      }
      nachtenIn.value = a && v ? aantalNachten(a, v) : '';
      // onderwerp alleen invullen zolang de gast er zelf niets anders in zette
      if (onderwerpIn && (onderwerpIn.value === '' || onderwerpIn.value === autoOnderwerp)) {
        autoOnderwerp = a && v ? 'Aanvraag verblijf ' + kort(a) + ' – ' + kort(v) : '';
        onderwerpIn.value = autoOnderwerp;
      }
      controleer();
    }

    function vanFormulier() {
      var a = aankomstIn.value ? leesDatum(aankomstIn.value) : null;
      var v = vertrekIn.value ? leesDatum(vertrekIn.value) : null;
      keuze.aankomst = a;
      keuze.vertrek = a && v && v > a ? v : null;
      if (a) {  // blader naar de maand van aankomst
        verschuiving = (a.getFullYear() - vandaag.getFullYear()) * 12 + a.getMonth() - vandaag.getMonth();
      }
      naKeuze(false);
    }

    function aantalZichtbaar() { return breed.matches ? 2 : 1; }

    function tekenMaand(jaar, maand) {
      var eerste = new Date(jaar, maand, 1);
      var titel = eerste.toLocaleDateString('nl-BE', { month: 'long', year: 'numeric' });
      var html = '<div class="kalender__maand"><h3 class="kalender__titel">' + titel + '</h3>' +
        '<table class="kalender__tabel"><thead><tr>';
      ['ma', 'di', 'wo', 'do', 'vr', 'za', 'zo'].forEach(function (dag) {
        html += '<th scope="col">' + dag + '</th>';
      });
      html += '</tr></thead><tbody><tr>';

      var leeg = (eerste.getDay() + 6) % 7;  // maandag = 0
      for (var i = 0; i < leeg; i++) html += '<td></td>';

      var dagen = new Date(jaar, maand + 1, 0).getDate();
      for (var n = 1; n <= dagen; n++) {
        var d = new Date(jaar, maand, n);
        var s = sleutel(d);
        var voorbij = d < vandaag;
        var isBezet = !voorbij && bezet[s];
        var klikbaar = kiesbaar(d);
        var inOptie = !voorbij && !isBezet && isOptie(d);
        var klassen = [voorbij ? 'is-voorbij' : (isBezet ? 'is-bezet' : (inOptie ? 'is-optie' : 'is-vrij'))];
        // vertrekdag van een vorige gast: half gekleurd, tenzij de dag zelf al (even zwaar) bezet is
        var half = !voorbij && !isBezet && !(inOptie && vertrekdag[s] === 'optie') && vertrekdag[s];
        if (half) klassen.push('is-half', 'is-half--' + half);
        var rol = '';
        if (keuze.aankomst && s === sleutel(keuze.aankomst)) { klassen.push('is-aankomst'); rol = ' — aankomst'; }
        if (keuze.vertrek && s === sleutel(keuze.vertrek)) { klassen.push('is-vertrek'); rol = ' — vertrek'; }
        if (keuze.vertrek && d > keuze.aankomst && d < keuze.vertrek) klassen.push('is-binnen');
        if (!voorbij && !isBezet && !klikbaar) klassen.push('is-uit');
        var label = d.toLocaleDateString('nl-BE', { day: 'numeric', month: 'long' }) +
          (voorbij ? '' : (isBezet ? ' — bezet' : (inOptie ? ' — in optie' : ' — vrij') +
            (half ? ', vertrekdag van een andere gast, aankomst vanaf 16 uur' : ''))) + rol;

        if ((leeg + n - 1) % 7 === 0 && n > 1) html += '</tr><tr>';
        html += '<td class="' + klassen.join(' ') + '">' + (klikbaar
          ? '<button type="button" data-datum="' + s + '" aria-label="' + label +
            '" aria-pressed="' + (rol ? 'true' : 'false') + '">' + n + '</button>'
          : '<span aria-label="' + label + '">' + n + '</span>') + '</td>';
      }
      var rest = (7 - (leeg + dagen) % 7) % 7;
      for (var j = 0; j < rest; j++) html += '<td></td>';
      return html + '</tr></tbody></table></div>';
    }

    function teken() {
      var zichtbaar = aantalZichtbaar();
      var max = MAANDEN_VOORUIT - zichtbaar;
      verschuiving = Math.max(0, Math.min(verschuiving, max));
      var html = '';
      for (var k = 0; k < zichtbaar; k++) {
        html += tekenMaand(vandaag.getFullYear(), vandaag.getMonth() + verschuiving + k);
      }
      maandenEl.innerHTML = html;
      pijlen[0].disabled = verschuiving <= 0;
      pijlen[1].disabled = verschuiving >= max;
    }

    // Komt de bezoeker via een 'Reserveren'-knop (reserveren.html#beschikbaarheid)?
    // De kalender wordt pas na het laden opgebouwd, dus de sprong van de
    // browser zelf mislukt soms; daarom scrollen we er hier nog eens heen.
    function naarKalender() {
      if (location.hash === '#beschikbaarheid') {
        document.getElementById('beschikbaarheid').scrollIntoView({ behavior: 'instant' });
      }
    }

    function toonFout() {
      kalender.classList.add('is-fout');
      kalMelding.innerHTML = 'De beschikbaarheid kon niet geladen worden. ' +
        '<a href="#contactform">Contacteer ons</a> en we laten het u meteen weten.';
      naarKalender();
    }
    function klaar(items) {
      verwerk(items);
      geladen = true;
      kalMelding.textContent = '';
      kalender.classList.add('is-geladen');
      teken();
      controleer();
      naarKalender();
    }

    Array.prototype.forEach.call(pijlen, function (b) {
      b.addEventListener('click', function () {
        verschuiving += Number(b.dataset.stap) * aantalZichtbaar();
        teken();
      });
    });
    breed.addListener(function () { if (geladen) teken(); });

    maandenEl.addEventListener('click', function (e) {
      var knop = e.target.closest('button[data-datum]');
      if (!knop) return;
      var s = knop.dataset.datum;
      kies(leesDatum(s));
      // na het hertekenen de focus terugzetten op dezelfde dag
      var terug = maandenEl.querySelector('button[data-datum="' + s + '"]');
      if (terug) terug.focus();
    });
    keuzewis.addEventListener('click', function () {
      keuze.aankomst = keuze.vertrek = null;
      naKeuze(true);
    });
    keuzeaanvraag.addEventListener('click', function () {
      var form = document.getElementById('contactform');
      form.scrollIntoView({ behavior: 'smooth', block: 'start' });
      document.getElementById('voornaam').focus({ preventScroll: true });
    });

    if (aankomstIn) {
      aankomstIn.min = vertrekIn.min = sleutel(vandaag);
      aankomstIn.addEventListener('change', vanFormulier);
      vertrekIn.addEventListener('change', vanFormulier);
      // na versturen wordt het formulier leeggemaakt; kalender mee leegmaken
      aankomstIn.form.addEventListener('reset', function () {
        keuze.aankomst = keuze.vertrek = null;
        autoOnderwerp = '';
        setTimeout(function () { naKeuze(false); }, 0);
      });
    }

    if (/[?&]demo\b/.test(location.search)) {
      // voorbeelddata om lokaal te testen (de functie draait alleen op Vercel)
      var dag = function (plus) {
        var d = new Date(vandaag); d.setDate(d.getDate() + plus); return sleutel(d);
      };
      klaar({
        bezet: [
          { van: dag(3), tot: dag(6), vertrek: true },
          { van: dag(12), tot: dag(19) },
          { van: dag(26), tot: dag(35) }
        ],
        optie: [
          { van: dag(8), tot: dag(11), vertrek: true },
          { van: dag(40), tot: dag(44) }
        ]
      });
    } else {
      fetch(BRON)
        .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
        .then(klaar)
        .catch(toonFout);
    }
  }

  /* ---- 7. Foto's groot bekijken (galerijen met data-galerij) ----
     Klik op een foto: hij opent groot, met pijlen, vegen (gsm), pijltjestoetsen
     en Esc. De links wijzen naar de foto zelf, dus zonder JavaScript opent
     de foto gewoon in het venster. */
  var galerijen = document.querySelectorAll('[data-galerij]');
  if (galerijen.length && window.HTMLDialogElement) {
    var doos = document.createElement('dialog');
    doos.className = 'lichtbak';
    doos.setAttribute('aria-label', 'Foto groot bekijken');
    doos.innerHTML =
      '<button class="lichtbak__sluit" type="button" aria-label="Sluiten">&times;</button>' +
      '<button class="lichtbak__pijl lichtbak__pijl--vorige" type="button" aria-label="Vorige foto">&lsaquo;</button>' +
      '<figure class="lichtbak__figuur"><img class="lichtbak__img" alt="">' +
      '<figcaption class="lichtbak__onderschrift" aria-live="polite"></figcaption></figure>' +
      '<button class="lichtbak__pijl lichtbak__pijl--volgende" type="button" aria-label="Volgende foto">&rsaquo;</button>';
    document.body.appendChild(doos);

    var lbImg = doos.querySelector('.lichtbak__img');
    var lbTekst = doos.querySelector('.lichtbak__onderschrift');
    var reeks = [];   // links van de galerij die open is
    var nr = 0;

    var toon = function (i) {
      nr = (i + reeks.length) % reeks.length;
      var link = reeks[nr];
      var klein = link.querySelector('img');
      lbImg.src = link.getAttribute('href');
      lbImg.alt = klein ? klein.alt : '';
      lbTekst.textContent = (klein && klein.alt ? klein.alt + '  ·  ' : '') + (nr + 1) + ' / ' + reeks.length;
    };

    Array.prototype.forEach.call(galerijen, function (galerij) {
      var links = Array.prototype.slice.call(galerij.querySelectorAll('a'));
      links.forEach(function (link, i) {
        link.addEventListener('click', function (e) {
          e.preventDefault();
          reeks = links;
          doos.classList.toggle('is-enkel', links.length < 2);
          toon(i);
          doos.showModal();
          document.body.style.overflow = 'hidden';
        });
      });
    });

    // de pagina meteen weer laten scrollen; 'close' vangt ook Esc op
    var sluit = function () {
      if (doos.open) doos.close();
      document.body.style.overflow = '';
    };
    doos.addEventListener('close', function () { document.body.style.overflow = ''; });
    doos.querySelector('.lichtbak__sluit').addEventListener('click', sluit);
    doos.querySelector('.lichtbak__pijl--vorige').addEventListener('click', function () { toon(nr - 1); });
    doos.querySelector('.lichtbak__pijl--volgende').addEventListener('click', function () { toon(nr + 1); });
    // klik naast de foto (op de donkere achtergrond) sluit
    doos.addEventListener('click', function (e) { if (e.target === doos) sluit(); });
    doos.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowLeft') toon(nr - 1);
      if (e.key === 'ArrowRight') toon(nr + 1);
    });
    // vegen op gsm
    var veegX = null;
    doos.addEventListener('touchstart', function (e) { veegX = e.touches[0].clientX; }, { passive: true });
    doos.addEventListener('touchend', function (e) {
      if (veegX === null) return;
      var dx = e.changedTouches[0].clientX - veegX;
      if (Math.abs(dx) > 50) toon(dx < 0 ? nr + 1 : nr - 1);
      veegX = null;
    });
  }

  /* ---- 8. Jaartal in de footer ---- */
  var year = document.getElementById('year');
  if (year) year.textContent = new Date().getFullYear();
})();
