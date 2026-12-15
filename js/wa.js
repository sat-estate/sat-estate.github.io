/* SAT — перед переходом в WhatsApp спрашиваем номер, чтобы заявка попала в CRM с риэлтором */
(function () {
  var LS = { get: function (k) { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } }, set: function (k, v) { try { localStorage.setItem(k, v); } catch (e) {} } };
  var T = {
    ru: { t: 'Написать в WhatsApp', s: 'Оставьте номер — мы ответим, даже если сообщение не дойдёт.', to: 'Риэлтор: ', n: 'Ваше имя', p: 'Ваш номер телефона', e: 'Проверьте номер: нужно 10–11 цифр', go: 'Перейти в WhatsApp', skip: 'Написать без номера', x: 'Закрыть' },
    kz: { t: 'WhatsApp-қа жазу', s: 'Нөміріңізді қалдырыңыз — хабарлама жетпесе де жауап береміз.', to: 'Риэлтор: ', n: 'Атыңыз', p: 'Телефон нөміріңіз', e: 'Нөмірді тексеріңіз: 10–11 сан керек', go: 'WhatsApp-қа өту', skip: 'Нөмірсіз жазу', x: 'Жабу' }
  };
  var box = null, back = null;
  function close() { if (box) { box.remove(); box = null; } if (back) { back.focus({ preventScroll: true }); back = null; } }
  function digits(v) { var d = String(v).replace(/\D/g, ''); if (d.length === 10) d = '7' + d; if (d.length === 11 && d[0] === '8') d = '7' + d.slice(1); return d; }
  function ask(a) {
    close(); back = a;
    var t = T[document.documentElement.lang === 'kk' ? 'kz' : 'ru'], href = a.href, esc = SAT.esc;
    var id = a.hasAttribute('data-wag') ? a.getAttribute('data-wag') : (window.SAT_PAGE_AGENT || ''), ag = id ? SAT.agent(id) : null;
    var text = ''; try { text = new URL(href).searchParams.get('text') || ''; } catch (e) {}
    box = document.createElement('div'); box.className = 'waq'; box.setAttribute('data-noi18n', '');
    box.innerHTML = '<form class="waq-b" role="dialog" aria-modal="true" aria-label="' + t.t + '" novalidate><button type="button" class="waq-x" aria-label="' + t.x + '">×</button><h3>' + t.t + '</h3>' +
      (ag ? '<p class="waq-a">' + t.to + '<b>' + esc(ag.name) + '</b></p>' : '') + '<p>' + t.s + '</p>' +
      '<label>' + t.n + '<input name="name" autocomplete="name" value="' + esc(LS.get('sat-n')) + '"></label>' +
      '<label>' + t.p + '<input name="phone" type="tel" inputmode="tel" autocomplete="tel" placeholder="+7 7__ ___ __ __" value="' + esc(LS.get('sat-p')) + '"></label>' +
      '<p class="waq-e" role="alert" hidden>' + t.e + '</p><button class="btn b-wa">' + t.go + '</button><a class="waq-s" target="_blank" rel="noopener" data-wadirect href="' + esc(href) + '">' + t.skip + '</a></form>';
    document.body.appendChild(box);
    var f = box.querySelector('form'), err = box.querySelector('.waq-e');
    box.addEventListener('click', function (e) { if (e.target === box || e.target.closest('.waq-x')) close(); else if (e.target.closest('.waq-s')) setTimeout(close, 0); });
    f.phone.addEventListener('input', function () { err.hidden = true; });
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      var d = digits(f.phone.value), n = f.name ? f.elements.name.value.trim() : '';
      if (d.length < 11 || d.length > 15) { err.hidden = false; f.phone.focus(); return; }
      LS.set('sat-n', n); LS.set('sat-p', '+' + d);
      SAT.addLead({ name: n || 'Клиент с сайта', phone: '+' + d, need: text, agent: ag ? ag.id : '', object: a.getAttribute('data-wob') || '', source: 'WhatsApp с сайта' });
      window.open(href, '_blank', 'noopener'); close();
    });
    (LS.get('sat-p') ? f.querySelector('.b-wa') : f.phone).focus({ preventScroll: true });
  }
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a[href^="https://wa.me/"]');
    if (!a || a.hasAttribute('data-wadirect') || a.closest('.sheet,.smk') || e.ctrlKey || e.metaKey) return;
    e.preventDefault(); ask(a);
  });
  addEventListener('keydown', function (e) { if (e.key === 'Escape' && box) { e.stopImmediatePropagation(); close(); } }, true);
})();
