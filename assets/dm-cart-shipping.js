// Versandkosten im Warenkorb-Slider je Land (Topbar-Länderauswahl).
// Rechnet über einen separaten Storefront-Warenkorb, damit Warenkorb und Checkout des Kunden unberührt bleiben.
(function () {
  if (customElements.get('dm-cart-shipping')) return;

  // Beispiel-PLZ je Land: Tarife gelten landesweit, Shopify verlangt teils trotzdem eine PLZ
  const ZIP = {
    AT: '1010', BE: '1000', BG: '1000', CH: '8001', CY: '1010', CZ: '110 00', DE: '10115', DK: '1050',
    EE: '10111', ES: '28001', FI: '00100', FR: '75001', GB: 'SW1A 1AA', GR: '105 57', HR: '10000',
    HU: '1011', IE: 'D01 F5P2', IT: '00118', LT: '01100', LU: '1111', LV: 'LV-1010', MC: '98000',
    MT: 'VLT 1010', NL: '1011 AB', NO: '0150', PL: '00-001', PT: '1100-148', RO: '010011',
    SE: '111 20', SI: '1000', SK: '811 01', US: '10001'
  };
  const TTL = 30 * 60 * 1000;
  const QUERY = `mutation ($input: CartInput!, $country: CountryCode!) @inContext(country: $country) {
    cartCreate(input: $input) {
      cart { deliveryGroups(first: 10) { nodes { cartLines(first: 250) { nodes { id } } deliveryOptions { estimatedCost { amount currencyCode } } } } }
    }
  }`;

  class DmCartShipping extends HTMLElement {
    connectedCallback() {
      const { country, lines } = this.dataset;
      if (!lines || !ZIP[country]) return;
      const key = `dm-ship:${country}:${lines}`;
      const cached = this.read(key);
      if (cached) return this.show(cached);
      this.load(country, lines)
        .then((cost) => {
          if (!cost) return;
          this.save(key, cost);
          this.show(cost);
        })
        .catch(() => {}); // Fallback-Text bleibt stehen
    }

    async load(country, lines) {
      const input = {
        lines: lines.split(',').map((line) => {
          const [id, quantity] = line.split(':');
          return { merchandiseId: `gid://shopify/ProductVariant/${id}`, quantity: Number(quantity) };
        }),
        buyerIdentity: { countryCode: country },
        delivery: {
          addresses: [{
            selected: true,
            oneTimeUse: true,
            address: { deliveryAddress: { countryCode: country, zip: ZIP[country] } }
          }]
        }
      };
      const response = await fetch('/api/2026-01/graphql.json', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: QUERY, variables: { input, country } })
      });
      const json = await response.json();
      const groups = json?.data?.cartCreate?.cart?.deliveryGroups?.nodes || [];
      // Jede Gruppe (z. B. Spedition) braucht einen Tarif, sonst lieber Fallback-Text
      if (!groups.length || groups.some((group) => !group.deliveryOptions.length)) return null;
      // Fehlt ein Artikel in den Gruppen, ist er in dieses Land nicht lieferbar
      const covered = groups.reduce((sum, group) => sum + group.cartLines.nodes.length, 0);
      if (covered < new Set(input.lines.map((line) => line.merchandiseId)).size) return null;
      let amount = 0;
      let currency;
      groups.forEach((group) => {
        const cheapest = group.deliveryOptions
          .map((option) => option.estimatedCost)
          .sort((a, b) => a.amount - b.amount)[0];
        amount += Number(cheapest.amount);
        currency = cheapest.currencyCode;
      });
      return { amount, currency };
    }

    show({ amount, currency }) {
      this.textContent = new Intl.NumberFormat(document.documentElement.lang || 'de', { style: 'currency', currency }).format(amount);
    }

    read(key) {
      try {
        const entry = JSON.parse(sessionStorage.getItem(key));
        return entry && Date.now() - entry.time < TTL ? entry : null;
      } catch (e) {
        return null;
      }
    }

    save(key, cost) {
      try {
        sessionStorage.setItem(key, JSON.stringify({ ...cost, time: Date.now() }));
      } catch (e) {}
    }
  }

  customElements.define('dm-cart-shipping', DmCartShipping);
})();
