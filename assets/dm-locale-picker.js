if (!customElements.get('dm-locale-picker')) {
  customElements.define(
    'dm-locale-picker',
    class DmLocalePicker extends HTMLElement {
      connectedCallback() {
        if (this.toggle) return;
        this.toggle = this.querySelector('.dm-locale__toggle');
        this.panel = this.querySelector('.dm-locale__panel');
        this.search = this.querySelector('.dm-locale__search');
        this.more = this.querySelector('.dm-locale__heading--more');
        this.empty = this.querySelector('.dm-locale__empty');
        this.list = this.querySelector('.dm-locale__countries');
        this.items = Array.from(this.querySelectorAll('.dm-locale__item'));

        this.toggle.addEventListener('click', (event) => {
          // Fokus-Rahmen nur bei Tastaturbedienung zeigen, nicht beim Antippen
          this.classList.toggle('is-pointer', event.detail > 0);
          this.setOpen(this.panel.hidden);
        });
        this.addEventListener('keydown', () => this.classList.remove('is-pointer'), true);
        this.search.addEventListener('input', () => this.filter());
        this.querySelector('.dm-locale__close')?.addEventListener('click', () => this.setOpen(false));
        // Zurück-Taste oder Escape im mobilen Fenster
        this.panel.addEventListener('close', () => this.setOpen(false));
        // Tippen auf den abgedunkelten Bereich schließt das Fenster
        this.panel.addEventListener('click', (event) => {
          if (this.isSheet && event.target === this.panel && event.clientY < this.panel.getBoundingClientRect().top) {
            this.setOpen(false);
          }
        });
        this.list.addEventListener('scroll', () => this.updateFade(), { passive: true });
        this.addEventListener('keydown', (event) => {
          if (event.key !== 'Escape' || this.panel.hidden) return;
          event.stopPropagation();
          this.setOpen(false);
          this.toggle.focus();
        });
        this.addEventListener('focusout', (event) => {
          if (event.relatedTarget && !this.contains(event.relatedTarget)) this.setOpen(false);
        });
        document.addEventListener('click', (event) => {
          if (!this.contains(event.target)) this.setOpen(false);
        });
        this.addEventListener('submit', () => this.remember());
        this.suggest();
      }

      // Merkt sich, dass der Besucher selbst entschieden hat. Danach kommt kein Hinweis mehr.
      remember() {
        try {
          localStorage.setItem('dm-locale-choice', '1');
        } catch (error) {}
      }

      // Erkennt das Land des Besuchers über Shopify und schlägt den passenden Markt vor.
      // Es wird nie ungefragt umgeleitet.
      async suggest() {
        if (window.dmLocaleSuggested) return;
        window.dmLocaleSuggested = true;
        try {
          if (localStorage.getItem('dm-locale-choice') || sessionStorage.getItem('dm-locale-seen')) return;
        } catch (error) {
          return;
        }
        if (window.Shopify?.designMode || /bot|crawl|spider|lighthouse/i.test(navigator.userAgent)) return;

        let code;
        try {
          const response = await fetch(
            '/browsing_context_suggestions.json?country[enabled]=true&country[exclude]=ZZ&language[enabled]=true&language[exclude]=zz'
          );
          code = (await response.json()).detected_values.country.handle;
        } catch (error) {
          return;
        }
        const listed = this.querySelector(`button[name="country_code"][value="${code}"]`);
        if (code === 'DE' || !listed) return;

        // Deutsch nur bei deutschem Browser, sonst Englisch. UK gibt es nur auf Englisch.
        const german = code !== 'GB' && navigator.language.toLowerCase().startsWith('de');
        const locale = german ? 'de' : 'en';
        if (this.dataset.country === code && this.dataset.language.toLowerCase().startsWith(locale)) return;

        const country = new Intl.DisplayNames([locale], { type: 'region' }).of(code);
        const currency = listed.querySelector('.dm-locale__currency').textContent.trim();
        this.showHint(code, locale, {
          question: german ? `Lieferung nach ${country}?` : `Shipping to ${country}?`,
          detail: german ? ' Preise und Versand passend für Ihr Land.' : ' See prices and delivery for your country.',
          place: `${country} · `,
          accept: german ? `${currency} · Deutsch` : `${currency} · English`,
          close: german ? 'Hinweis schließen' : 'Close',
        });
      }

      showHint(code, locale, labels) {
        const form = document.createElement('form');
        form.method = 'post';
        form.action = '/localization';
        form.className = 'dm-locale-hint';
        form.lang = locale;
        this.querySelectorAll('.dm-locale__countries input[type="hidden"]').forEach((input) => {
          form.append(input.cloneNode());
        });
        [['country_code', code], ['locale_code', locale]].forEach(([name, value]) => {
          const input = document.createElement('input');
          input.type = 'hidden';
          input.name = name;
          input.value = value;
          form.append(input);
        });
        const long = (value) => {
          const span = document.createElement('span');
          span.className = 'dm-locale-hint__long';
          span.textContent = value;
          return span;
        };
        const text = document.createElement('p');
        text.append(labels.question, long(labels.detail));
        const accept = document.createElement('button');
        accept.type = 'submit';
        accept.append(long(labels.place), labels.accept);
        const close = document.createElement('button');
        close.type = 'button';
        close.className = 'dm-locale-hint__close';
        close.setAttribute('aria-label', labels.close);
        close.innerHTML =
          '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M5 5l14 14M19 5L5 19"/></svg>';
        form.append(text, accept, close);
        form.addEventListener('submit', () => this.remember());
        close.addEventListener('click', () => {
          this.remember();
          form.remove();
        });
        document.body.prepend(form);
        this.hideOnScroll(form);
      }

      // Weggewischt: Hinweis entfernen und bei diesem Besuch nicht mehr zeigen.
      // Entfernt wird erst außerhalb des Bildes und nach dem Scrollen, damit nichts springt.
      hideOnScroll(form) {
        let timer;
        const onScroll = () => {
          clearTimeout(timer);
          timer = setTimeout(() => {
            if (form.isConnected && form.getBoundingClientRect().bottom > 0) return;
            window.removeEventListener('scroll', onScroll);
            if (!form.isConnected) return;
            try {
              sessionStorage.setItem('dm-locale-seen', '1');
            } catch (error) {}
            const root = document.documentElement;
            const top = window.scrollY - form.offsetHeight;
            root.style.overflowAnchor = 'none';
            form.remove();
            window.scrollTo({ top, behavior: 'instant' });
            requestAnimationFrame(() => root.style.removeProperty('overflow-anchor'));
          }, 150);
        };
        window.addEventListener('scroll', onScroll, { passive: true });
      }

      setOpen(open) {
        if (open === !this.panel.hidden) return;
        this.panel.hidden = !open;
        this.toggle.setAttribute('aria-expanded', String(open));
        if (this.panel.showModal) this.toggleDialog(open);
        if (open) this.updateFade();
        if (!open && this.search.value) {
          this.search.value = '';
          this.filter();
        }
      }

      // Handy: Fenster von unten über der ganzen Seite. Sonst: normales Aufklappmenü.
      toggleDialog(open) {
        if (open) {
          this.isSheet =
            this.classList.contains('dm-locale--bar') && window.matchMedia('(max-width: 767px)').matches;
          if (this.isSheet) {
            this.panel.tabIndex = -1;
            this.panel.showModal();
            this.panel.focus({ preventScroll: true });
          } else {
            this.panel.show();
            this.toggle.focus({ preventScroll: true });
          }
        } else if (this.panel.open) {
          this.panel.close();
        }
        document.documentElement.classList.toggle('dm-locale-lock', open && this.isSheet);
      }

      filter() {
        const term = this.search.value.trim().toLowerCase();
        let matches = 0;
        this.items.forEach((item) => {
          const visible = item.dataset.name.includes(term);
          item.hidden = !visible;
          if (visible) matches += 1;
        });
        this.more.hidden = term !== '';
        this.empty.hidden = matches > 0;
        this.updateFade();
      }

      // Verlauf ausblenden, sobald das Ende der Liste erreicht ist.
      updateFade() {
        const { scrollTop, clientHeight, scrollHeight } = this.list;
        this.list.classList.toggle('is-end', scrollTop + clientHeight >= scrollHeight - 4);
      }
    }
  );
}