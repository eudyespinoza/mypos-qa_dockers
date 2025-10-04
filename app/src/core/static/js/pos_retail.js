/* POS Retail Front — Bootstrap 5
   Autor: ChatGPT (para Eudy)
   Persistencia simple en localStorage
*/

// ========================== Datos Mock ==========================
const MOCK_PRODUCTOS = [
  { id: "105479", nombre: "Agarradera Recta 45 cm", sku: "AB-1145", categoria: "Accesorios", precio: 65266.80, iva: 21, pesoKg: 0.9, stock: 25, img: "", barcode: "0000105479", multiplo: 1, unidad: "Un" },
  { id: "200111", nombre: "Taladro Percutor 700W", sku: "TP-700", categoria: "Herramientas", precio: 125999.90, iva: 21, pesoKg: 3.2, stock: 7, img: "", barcode: "200111200111", multiplo: 1, unidad: "Un" },
  { id: "300222", nombre: "Cemento 50Kg", sku: "CM-50", categoria: "Materiales", precio: 8999.00, iva: 10.5, pesoKg: 50, stock: 120, img: "", barcode: "300222300222", multiplo: 1, unidad: "Bolsa" },
  { id: "400333", nombre: "Pintura Blanca 4L", sku: "PB-4L", categoria: "Pinturas", precio: 22999.50, iva: 21, pesoKg: 5.0, stock: 32, img: "", barcode: "400333400333", multiplo: 1, unidad: "Lata" },
  { id: "500444", nombre: "Lija Grano 120", sku: "LJ-120", categoria: "Accesorios", precio: 999.99, iva: 21, pesoKg: 0.1, stock: 300, img: "", barcode: "500444500444", multiplo: 1, unidad: "Hoja" }
];

const MOCK_CLIENTES = [
  { id: "c1", nombre: "Consumidor final", doc: "00000000", email: "", telefono: "" },
  { id: "c2", nombre: "Eudy Espinoza", doc: "95981592", email: "eudy@ejemplo.com", telefono: "343-555-111" },
  { id: "c3", nombre: "Constructora Norte SA", doc: "30-12345678-9", email: "compras@norte.com", telefono: "011-555-222" }
];

// ========================== Estado ==========================
const state = {
  productos: [],
  filtered: [],
  carrito: {
    items: [],            // {id, nombre, precio, iva, cantidad, pesoKg, unidad, multiplo}
    descPorcentaje: 0,
    descMonto: 0,
    descMotivo: "",
    logistica: { tipo: "retiro", sucursal: "Central", fecha: "", direccion: "", costo: 0, obs: "" },
    cliente: null, // Inicialmente sin cliente - se mostrara "Consumidor final" en la UI
    pagos: [],            // simulacion multipago
    observaciones: "",
    quotation_id: null,
    type: "new",
  },
  filtros: { q: "", categoria: "", orden: "relevancia", coverage:"", minPrice:null, maxPrice:null, stockPos:true, stockZero:true, stockNeg:true, excludeSpecial:true, store:null },
  clientes: [],
  tema: "dark",
  currentPage: 1,
  itemsPerPage: 20,
  viewMode: "cards",
  selectedProductIds: []
};

// ========================== Utilidades ==========================
const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => document.querySelectorAll(sel);

const money = (n) => (n || 0).toLocaleString("es-AR", { style: "currency", currency: "ARS", minimumFractionDigits: 2 });
const clamp = (v, min, max) => Math.min(Math.max(v, min), max);

const INVOICES_API_URL = 'https://invoice-qa.familiabercomat.com/v1/invoices';

// Variables globales para persistencia remota
let saveTimer = null;
let currentUserEmail = null;

// Normalización ligera (acentos/caso)
function normalizeText(text = "") {
  try { return text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase(); }
  catch { return String(text || "").trim().toLowerCase(); }
}

function isUnidadM2(unidad){
  const u = String(unidad||'').trim().toLowerCase();
  return u === 'm2' || u === 'mÂ²' || u === 'm^2';
}

function validarCantidadRetail(multiplo, cantidad){
  try{
    const m = (multiplo == null || isNaN(multiplo) || multiplo <= 0) ? 1 : parseFloat(Number(multiplo).toFixed(2));
    const num = isNaN(cantidad) ? m : Number(cantidad);
    const tolerance = 0.0001;
    const red = Number(num.toFixed(2));
    if (Math.abs(red % m) < tolerance || m === 1) return red;
    const ajustada = Math.ceil(red / m) * m;
    return Number(ajustada.toFixed(2));
  } catch { return Number(cantidad||1); }
}

// persistencia
function save() {
  try {
    const persist = {
      carrito: state.carrito,
      filtros: state.filtros,
      clientes: state.clientes,
      tema: state.tema,
      currentPage: state.currentPage,
      itemsPerPage: state.itemsPerPage,
      viewMode: state.viewMode,
    };
    localStorage.setItem("pos.front.state", JSON.stringify(persist));
  } catch (e) {
    console.warn('No se pudo guardar estado en localStorage:', e);
  }
}
function load() {
  try {
    const raw = localStorage.getItem("pos.front.state");
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed.carrito) Object.assign(state.carrito, parsed.carrito);
      if (parsed.filtros) Object.assign(state.filtros, parsed.filtros);
      if (parsed.clientes) state.clientes = parsed.clientes;
      if (parsed.tema) state.tema = parsed.tema;
      if (parsed.currentPage) state.currentPage = parsed.currentPage;
      if (parsed.itemsPerPage) state.itemsPerPage = parsed.itemsPerPage;
      if (parsed.viewMode && (parsed.viewMode === 'cards' || parsed.viewMode === 'list')) state.viewMode = parsed.viewMode;
    }
  } catch { /* noop */ }
}

// ========================== Inicialización ==========================
document.addEventListener("DOMContentLoaded", async () => {
  load();
  if (!Array.isArray(state.selectedProductIds)) state.selectedProductIds = [];
  state.selectedProductIds = state.selectedProductIds.map(id => String(id));
  if (state.viewMode !== 'list' && state.viewMode !== 'cards') state.viewMode = 'cards';
  updateViewToggleUI();
  updateSelectedProductsUI();
  document.querySelectorAll('#catalogViewToggle [data-view-mode]').forEach(btn => {
    btn.addEventListener('click', () => setViewMode(btn.dataset.viewMode));
  });
  document.getElementById('btnAddSelectedProducts')?.addEventListener('click', openMultiQuantityModal);
  document.getElementById('btnMultiQtyAddRetail')?.addEventListener('click', confirmMultiQuantityAdd);
  // Forzar 20 items por página
  try { state.itemsPerPage = 20; } catch(_){}

  // Tema
  try {
    const savedTheme = localStorage.getItem('theme');
    if (savedTheme === 'light' || savedTheme === 'dark') {
      state.tema = savedTheme;
    }
  } catch {}
  document.documentElement.setAttribute("data-bs-theme", state.tema === "light" ? "light" : "dark");
  try { document.getElementById('btnToggleTheme')?.addEventListener('click', toggleTheme); } catch(_){}

  // Inicializar inputs
  $("#inputBuscar").value = state.filtros.q || "";
  $("#inputBuscar").addEventListener("input", (e) => {
    state.filtros.q = e.target.value.trim();
    renderCatalogo();
  });

  // Nota: se eliminó el filtro de código de barras en UI; usamos botón de escáner en la navbar

  // Stores desde backend (si existen)
  try {
    const backendStores = JSON.parse(document.getElementById('backend-stores-data')?.textContent || '[]');
    const lastStore = JSON.parse(document.getElementById('backend-last-store-data')?.textContent || 'null');
    if (backendStores?.length) {
      state.filtros.store = lastStore || backendStores[0];
      const sel = document.getElementById('storeFilterRetail');
      if (sel) sel.value = state.filtros.store;
    }
  } catch (e) {}
  try {
    const btn = document.getElementById('btnToggleTheme');
    const setIcon = (theme) => { if (!btn) return; btn.innerHTML = theme === 'light' ? '<i class="bi bi-moon-stars"></i>' : '<i class="bi bi-sun"></i>'; };
    setIcon(state.tema);
    btn?.addEventListener('click', toggleTheme);
  } catch (e) { }

  $("#selectCategoria").addEventListener("change", (e) => {
    state.filtros.categoria = e.target.value;
    renderCatalogo();
  });

  $("#selectOrden").value = state.filtros.orden || "relevancia";
  // Si existe un selector alternativo #sortOrder, sincronizarlo
  try {
    const selAlt = document.getElementById('sortOrder');
    if (selAlt) selAlt.value = (state.filtros.orden === 'nombre_asc' ? 'alfabetico' : state.filtros.orden) || 'relevancia';
  } catch(_){}
  
  $("#selectOrden").addEventListener("change", (e) => {
    state.filtros.orden = e.target.value === 'alfabetico' ? 'nombre_asc' : e.target.value;
    const selAlt = document.getElementById('sortOrder'); if (selAlt) selAlt.value = (e.target.value === 'nombre_asc' ? 'alfabetico' : e.target.value);
    renderCatalogo();
  });
  // Soportar #sortOrder alternativo
  document.getElementById('sortOrder')?.addEventListener('change', (e)=>{
    const val = e.target.value || 'relevancia';
    state.filtros.orden = (val === 'alfabetico') ? 'nombre_asc' : val;
    const selMain = document.getElementById('selectOrden'); if (selMain) selMain.value = state.filtros.orden;
    renderCatalogo();
  });

  $("#btnLimpiarFiltros").addEventListener("click", () => {
    state.filtros = { q: "", categoria: "", orden: "relevancia", coverage:"", minPrice:null, maxPrice:null, stockPos:true, stockZero:true, stockNeg:true, excludeSpecial:true, store: state.filtros.store };
    $("#inputBuscar").value = "";
    $("#selectCategoria").value = "";
    $("#selectOrden").value = "relevancia";
    const selAlt = document.getElementById('sortOrder'); if (selAlt) selAlt.value = 'relevancia';
    document.getElementById('coverageGroupFilterRetail').value = '';
    document.getElementById('minPriceRetail').value = '';
    document.getElementById('maxPriceRetail').value = '';
    document.getElementById('stockPos').checked = true;
    document.getElementById('stockZero').checked = true;
    document.getElementById('stockNeg').checked = true;
    document.getElementById('excludeSpecialRetail').checked = true;
    renderCatalogo();
  });

  // Carrito botones
  $("#btnLimpiarCliente")?.addEventListener("click", () => {
    state.carrito.cliente = null;
    renderCarrito(); // Esto actualizará la UI correctamente
    save();
    saveCartRemote();
    console.log('?? Cliente limpiado manualmente por el usuario');
  });

  $("#btnAplicarDescuento")?.addEventListener("click", () => { aplicarDescuento(); saveCartRemote(); });
  $("#btnAplicarLogistica")?.addEventListener("click", () => { aplicarLogistica(); saveCartRemote(); });
  $("#btnAgregarPago")?.addEventListener("click", () => { agregarFilaPago(); saveCartRemote(); });
  $("#btnLimpiarPagos")?.addEventListener("click", () => { state.carrito.pagos = []; renderSimuladorPagos(); saveCartRemote(); });
  $("#btnConfirmarPagos")?.addEventListener("click", confirmarSimulacionPagos);
  document.getElementById('btnGenerateQuotation')?.addEventListener('click', showQuotationTypeModal);
  document.getElementById('btnGenerateLocalQuotation')?.addEventListener('click', () => { try { generatePdfOnly(); } catch (e) { console.error('generatePdfOnly error', e); notify('danger', 'Error al generar presupuesto local.'); } });
  document.getElementById('btnRecoverQuotation')?.addEventListener('click', () => openRecoverQuotationModal('local'));
  document.getElementById('btnRecoverOrder')?.addEventListener('click', openRecoverOrderModal);
  $("#btnFacturar")?.addEventListener("click", facturar);

  // Botón navbar: abrir escáner
  document.getElementById('btnOpenScanner')?.addEventListener('click', openScannerModalRetail);

  // Filtro: excluir categorías especiales (Outlet / Saldo / 2da / Lote)
  try {
    const ex = document.getElementById('excludeSpecialRetail');
    if (ex) {
      ex.checked = (state.filtros.excludeSpecial !== false); // por defecto true
      state.filtros.excludeSpecial = ex.checked;
      ex.addEventListener('change', (e)=>{ state.filtros.excludeSpecial = !!e.target.checked; renderCatalogo(); });
    }
  } catch {}

  // Interceptor para detectar confirms problemáticos del cache (sin forzar respuesta)
  const originalConfirm = window.confirm;
  window.confirm = function(message) {
    if (message && (message.includes('limpiar') || message.includes('carrito') || message.includes('facturación'))) {
      console.warn('?? Confirm problemático detectado (posible cache):', message);
      console.warn('Este mensaje no debería aparecer en la versión actual del código');
      // No forzamos respuesta, dejamos que el usuario decida
    }
    return originalConfirm.call(this, message);
  };

  // Modal clientes
  $("#btnNuevoCliente")?.addEventListener("click", crearClienteMock);
  const clientSearchInput = document.getElementById('clientSearchInput');
  // Búsqueda normalizada (acentos/ñ ? n)
// removed stray search block: const qn = normalizeText(state.filtros.q || '');
// removed stray: if (qn) {
// removed stray: productos = productos.filter(p => {
// removed stray: const nNombre = normalizeText(p.nombre || '');
// removed stray: const nSku = normalizeText(p.sku || '');
// removed stray: const nId = normalizeText(String(p.id || ''));
// removed stray: const nCat = normalizeText(p.categoria || '');
// removed stray: return nNombre.includes(qn) || nSku.includes(qn) || nId.includes(qn) || nCat.includes(qn);
// removed stray: });
// removed stray: };
  if (clientSearchInput) {
    clientSearchInput.addEventListener('keypress', async (e) => {
      if (e.key === 'Enter') {
        const query = clientSearchInput.value.trim();
        const results = document.getElementById('clientSearchResults');
        results.innerHTML = '';
        if (!query || query.length < 3) {
          results.innerHTML = '<p class="text-muted">Ingresá al menos 3 caracteres y presioná Enter.</p>';
          return;
        }
        try {
          const resp = await fetch(`/api/clientes/search?query=${encodeURIComponent(query)}`);
          if (!resp.ok) throw new Error('Error en bÃºsqueda');
          const clientes = await resp.json();
          if (!Array.isArray(clientes) || !clientes.length) {
            results.innerHTML = '<p class="text-muted">Sin resultados.</p>';
            return;
          }
          clientes.forEach(c => {
            const nombre = (
              c.nombre_completo ||
              c.nombre_cliente ||
              c.full_name ||
              c.display_name ||
              c.razon_social ||
              c.nombre ||
              `${(c.nombre||c.first_name||'').trim()} ${(c.apellido||c.last_name||'').trim()}`.trim() ||
              c.numero_cliente ||
              c.id ||
              'Cliente'
            );
            const doc = c.nif || c.doc || c.dni || '';
            const btn = document.createElement('button');
            btn.className = 'list-group-item list-group-item-action d-flex justify-content-between align-items-center';
            btn.innerHTML = `<div><div class="fw-medium">${nombre}</div><div class="small text-secondary">${doc} · ${(c.email||'')}</div></div><i class="bi bi-chevron-right"></i>`;
            btn.addEventListener('click', () => {
              // Guardar datos ampliados del cliente
              state.carrito.cliente = {
                id: c.numero_cliente || c.id || doc || nombre,
                numero_cliente: c.numero_cliente || c.id || doc || '',
                nombre: nombre,
                nif: c.nif || c.doc || c.dni || '',
                email: c.email || c.email_contacto || '',
                telefono: c.telefono || c.telefono_contacto || '',
                direccion_completa: c.direccion_completa || c.direccion || ''
              };
              // Importar posibles direcciones adicionales del objeto del cliente
              try {
                const clientId = state.carrito?.cliente?.numero_cliente || state.carrito?.cliente?.id || '';
                if (clientId) {
                  const existing = getClientAddresses(clientId);
                  const seen = new Set(existing.map(v => String(v||'').trim().toLowerCase()).filter(Boolean));
                  const collected = [];
                  // Campos comunes
                  ['direccion_completa','direccion','Direccion','Direccion_Completa','address','Address','AddressLine','AddressLine1','AddressLine2','AddressDescription']
                    .forEach(k => {
                      const v = c[k];
                      if (typeof v === 'string') {
                        const s = v.trim();
                        if (s && s.length > 4 && !seen.has(s.toLowerCase())) { seen.add(s.toLowerCase()); collected.push(s); }
                      }
                    });
                  // Cualquier key que contenga 'direccion' o 'address'
                  Object.keys(c || {}).forEach(k => {
                    const nk = String(k||'').toLowerCase();
                    if (nk.includes('direccion') || nk.includes('address')){
                      const v = c[k];
                      if (typeof v === 'string'){
                        const s = v.trim();
                        if (s && s.length > 4 && !seen.has(s.toLowerCase())) { seen.add(s.toLowerCase()); collected.push(s); }
                      }
                    }
                  });
                  // Direccion compuesta si hay partes
                  const calle = c.calle || c.AddressStreet || '';
                  const altura = c.altura || c.AddressStreetNumber || '';
                  const ciudad = c.ciudad || c.AddressCity || '';
                  const cp = c.codigo_postal || c.AddressZipCode || '';
                  const compuesta = [calle, altura, ciudad, cp].map(x=>String(x||'').trim()).filter(Boolean).join(', ');
                  if (compuesta && compuesta.length > 4 && !seen.has(compuesta.toLowerCase())) { seen.add(compuesta.toLowerCase()); collected.push(compuesta); }
                  if (collected.length) setClientAddresses(clientId, [...existing, ...collected]);
                }
              } catch(_){}
              renderCarrito();
              save();
              saveCartRemote();
        try {
          const el = document.getElementById('clientSearchModal') || document.getElementById('modalClientes');
          if (!el) return;
          if (window.bootstrap && window.bootstrap.Modal) window.bootstrap.Modal.getOrCreateInstance(el)?.hide();
          else if (window.__modalHideFallback) window.__modalHideFallback(el);
          else { el.classList.remove('show'); el.style.display='none'; }
        } catch(_){}
            });
            // Sobrescribir markup para mostrar Nombre completo + DNI + ID
            try {
              const idCliente = c.numero_cliente || c.id || '';
              btn.innerHTML = `<div>
                <div class="fw-medium">${nombre}</div>
                <div class="small text-secondary">DNI: ${doc || '—'} · ID: ${idCliente || '—'}</div>
              </div>
              <i class="bi bi-chevron-right"></i>`;
            } catch (_){ }
            results.appendChild(btn);
          });
        } catch (err) {
          results.innerHTML = `<p class="text-danger">Error: ${err.message}</p>`;
        }
      }
    });
  }

  // Filtros adicionales (coverage, precio, stock, store)
  document.getElementById('coverageGroupFilterRetail')?.addEventListener('change', (e)=>{ state.filtros.coverage = e.target.value; renderCatalogo(); });
  document.getElementById('minPriceRetail')?.addEventListener('input', (e)=>{ state.filtros.minPrice = e.target.value? Number(e.target.value):null; renderCatalogo(); });
  document.getElementById('maxPriceRetail')?.addEventListener('input', (e)=>{ state.filtros.maxPrice = e.target.value? Number(e.target.value):null; renderCatalogo(); });
  document.getElementById('stockPos')?.addEventListener('change', (e)=>{ state.filtros.stockPos = e.target.checked; renderCatalogo(); });
  document.getElementById('stockZero')?.addEventListener('change', (e)=>{ state.filtros.stockZero = e.target.checked; renderCatalogo(); });
  document.getElementById('stockNeg')?.addEventListener('change', (e)=>{ state.filtros.stockNeg = e.target.checked; renderCatalogo(); });
  // Track last trigger for quantity modal to ensure data is set reliably
  let __lastQtyTrigger = null;

  document.getElementById('storeFilterRetail')?.addEventListener('change', async (e)=>{
    state.filtros.store = e.target.value;
    try { await fetch('/api/update_last_store', { method:'POST', headers:{ 'Content-Type':'application/json' }, body: JSON.stringify({ store_id: state.filtros.store }) }); } catch {}
    state.currentPage = 1;
    await loadProductosAPI();
    poblarCategorias();
    try { poblarCoverageGroups(); } catch {}
    // Render primero para asegurar que el DOM siempre se actualice
    renderCatalogo();
    // Luego actualizar precios del carrito (no bloquear el render ante errores)
    try { updateCartPricesRetail(); } catch (err) { console.warn('updateCartPricesRetail error', err); }
  });

  // Datos remotos: usuario, carrito y productos
  await loadUserInfo();
  await loadRemoteCart();
  await loadProductosAPI();

  // Render inicial
  $("#lblCliente").textContent = state.carrito.cliente?.nombre || "Consumidor final";
  poblarCategorias();
  try { poblarCoverageGroups(); } catch {}
  renderCatalogo();
  // Alinear precios del carrito con productos cargados (por si vienen de remoto/otra vista)
  try { updateCartPricesRetail(); } catch(_) { renderCarrito(); }

  // Ensure quantity modal gets populated even if Bootstrap opens it before click handlers run
  try {
    const qtyModal = document.getElementById('quantityModalRetail');
    if (qtyModal) {
      qtyModal.addEventListener('show.bs.modal', (ev) => {
        try {
          const trigger = (ev && ev.relatedTarget) || __lastQtyTrigger;
          // Resolver productId desde: modal.dataset -> trigger.dataset -> DOM ancestors -> estado actual
          let pid = qtyModal?.dataset?.productId || trigger?.dataset?.id ||
                    trigger?.closest?.('.card-product')?.getAttribute('data-product-id') ||
                    trigger?.closest?.('.catalog-list-item')?.getAttribute('data-product-id') || '';
          if (!pid && currentProductToAdd?.id) pid = currentProductToAdd.id;
          const prod = pid ? getProductById(pid) : null;
          // Preparar campos si están vacíos o si no hay currentProductToAdd
          const nameEl = qtyModal.querySelector('#quantityModalProductNameRetail');
          const needs = !nameEl || !nameEl.textContent || !nameEl.textContent.trim();
          if (needs || !currentProductToAdd) {
            const fakeBtn = trigger || { dataset: { id: pid } };
            prepareQuantityModalFromButton(fakeBtn, prod || null);
          }
        } catch(_){}
      });
    }
  } catch(_){ }

  // ========================== Fallback Bootstrap Modals ==========================
  // Si Bootstrap JS no cargó (CDN bloqueado), proveer una apertura/cierre básica de modales
  try {
    const hasBootstrap = () => (typeof window !== 'undefined' && window.bootstrap && window.bootstrap.Modal);

    function ensureBackdrop() {
      let bd = document.querySelector('.modal-backdrop');
      if (!bd) {
        bd = document.createElement('div');
        bd.className = 'modal-backdrop fade show';
        document.body.appendChild(bd);
      }
      return bd;
    }

    function showModalFallback(el) {
      if (!el) return;
      if (hasBootstrap()) { try { window.bootstrap.Modal.getOrCreateInstance(el).show(); return; } catch(_) {} }
      el.style.display = 'block';
      el.classList.add('show');
      // A11y: asegurar que no quede aria-hidden cuando está visible
      try { el.setAttribute('aria-hidden', 'false'); el.setAttribute('aria-modal', 'true'); el.removeAttribute('inert'); } catch(_){}
      document.body.classList.add('modal-open');
      ensureBackdrop();
    }

    function hideModalFallback(el) {
      if (!el) return;
      if (hasBootstrap()) { try { window.bootstrap.Modal.getOrCreateInstance(el).hide(); return; } catch(_) {} }
      el.classList.remove('show');
      el.style.display = 'none';
      // A11y: devolver aria-hidden cuando está oculto
      try { el.setAttribute('aria-hidden', 'true'); el.removeAttribute('aria-modal'); } catch(_){}
      document.body.classList.remove('modal-open');
      const bd = document.querySelector('.modal-backdrop');
      if (bd) bd.remove();
    }

    // Helpers de apertura/cierre (si hay Bootstrap lo usa, si no fallback)
    function openModalById(id){
      const el = document.getElementById(id);
      if (!el) return false;
      try {
        if (hasBootstrap()) { window.bootstrap.Modal.getOrCreateInstance(el).show(); return true; }
        showModalFallback(el); return true;
      } catch(_) { try { showModalFallback(el); return true; } catch(__){} }
      return false;
    }
    function hideModalById(id){
      const el = document.getElementById(id);
      if (!el) return false;
      try {
        if (hasBootstrap()) { window.bootstrap.Modal.getOrCreateInstance(el).hide(); return true; }
        hideModalFallback(el); return true;
      } catch(_) { try { hideModalFallback(el); return true; } catch(__){} }
      return false;
    }
    window.openModalById = openModalById;
    window.hideModalById = hideModalById;

    // Delegar clicks para abrir modales por data-bs-target SIEMPRE (idempotente)
    document.addEventListener('click', (ev) => {
      try {
        const trigger = ev.target.closest('[data-bs-toggle="modal"]');
        if (!trigger) return;
        const sel = trigger.getAttribute('data-bs-target');
        if (!sel || !sel.startsWith('#')) return;
        // Preparar preventivamente cantidad si corresponde
        if (sel === '#quantityModalRetail') {
          try {
            const btn = trigger; __lastQtyTrigger = btn;
            // Resolver productId y abrir con método centralizado
            const pid = btn?.dataset?.id || btn?.closest?.('.card-product')?.getAttribute('data-product-id') || btn?.closest?.('.catalog-list-item')?.getAttribute('data-product-id') || '';
            if (pid && openQuantityModalByProductId(pid)) return;
            // Fallback
            try { const m = document.getElementById('quantityModalRetail'); if (m && btn?.dataset?.id) m.dataset.productId = String(btn.dataset.id); } catch(_){ }
            prepareQuantityModalFromButton(btn, null);
          } catch(_){}
        }
        // Abrir modal (Bootstrap o fallback). Permitimos que Bootstrap también actúe; es idempotente.
        openModalById(sel.slice(1));
      } catch(_) {}
    }, true);

    // Delegar cierre por data-bs-dismiss="modal"
    document.addEventListener('click', (ev) => {
      try {
        const dism = ev.target.closest('[data-bs-dismiss="modal"]');
        if (!dism) return;
        const modal = ev.target.closest('.modal');
        if (modal && modal.id) { hideModalById(modal.id); ev.preventDefault(); }
      } catch(_) {}
    }, true);

    // Exponer helpers para uso interno
    window.__modalShowFallback = showModalFallback;
    window.__modalHideFallback = hideModalFallback;
    window.openModalById = function(id){
      try{
        const el = document.getElementById(id);
        if(!el) return false;
        if (window.bootstrap && window.bootstrap.Modal){ window.bootstrap.Modal.getOrCreateInstance(el).show(); return true; }
        if (window.__modalShowFallback){ window.__modalShowFallback(el); return true; }
        el.style.display='block'; el.classList.add('show'); return true;
      } catch(_) { return false; }
    }
  } catch(_) { /* noop */ }

  // Nota: Bootstrap maneja data-bs-toggle/modal por sí mismo. No forzar aquí.

// ========================== Escáner QR / Barras (portado de legacy) ==========================
let __videoStreamRetail = null;

function openScannerModalRetail() {
  try {
    const el = document.getElementById('scannerModal');
    if (!el) return;
    const md = window.bootstrap?.Modal?.getOrCreateInstance(el);
    // Asegurar que detiene cámara al cerrar (Bootstrap y fallback)
    el.addEventListener('hide.bs.modal', stopScannerRetail, { once: true });
    el.addEventListener('hidden.bs.modal', stopScannerRetail, { once: true });
    // Fallback: capturar click del botón cerrar
    setTimeout(() => {
      try { el.querySelector('[data-bs-dismiss="modal"]')?.addEventListener('click', stopScannerRetail, { once: true }); } catch (_) {}
    }, 0);
    if (md) md.show(); else { el.classList.add('show'); el.style.display='block'; }
    startScannerRetail();
  } catch (e) { console.error('openScannerModalRetail', e); }
}

function startScannerRetail() {
  const video = document.getElementById('scannerVideo');
  const status = document.getElementById('scannerStatus');
  if (!video) return;
  try { status && (status.textContent = 'Activando cámara…'); } catch(_){}
  if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
    navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } })
      .then(stream => {
        __videoStreamRetail = stream;
        try { video.srcObject = stream; video.play(); } catch(_){}
        try { status && (status.textContent = 'Escaneando…'); } catch(_){}
        scanCodeRetail(video);
      })
      .catch(err => {
        console.error('No se pudo acceder a la cámara', err);
        try { status && (status.textContent = 'No se pudo acceder a la cámara. Permití el acceso.'); } catch(_){}
      });
  } else {
    try { status && (status.textContent = 'El dispositivo no soporta escaneo.'); } catch(_){}
  }
}

function stopScannerRetail() {
  try { if (__videoStreamRetail) { __videoStreamRetail.getTracks().forEach(t => t.stop()); __videoStreamRetail = null; } } catch(_){ }
  try { const video = document.getElementById('scannerVideo'); if (video) video.srcObject = null; } catch(_){ }
}

function scanCodeRetail(video){
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  const tick = () => {
    try {
      if (video.readyState === video.HAVE_ENOUGH_DATA) {
        canvas.width = video.videoWidth; canvas.height = video.videoHeight;
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        const idata = ctx.getImageData(0, 0, canvas.width, canvas.height);
        // jsQR
        try {
          if (window.jsQR) {
            const qr = window.jsQR(idata.data, idata.width, idata.height);
            if (qr && qr.data) { return handleScanResultRetail(qr.data); }
          }
        } catch(_){}
        // Quagga decode single frame
        try {
          if (window.Quagga && typeof window.Quagga.decodeSingle === 'function') {
            window.Quagga.decodeSingle({
              src: canvas.toDataURL('image/png'),
              numOfWorkers: 0,
              decoder: { readers: ['code_128_reader','ean_reader','ean_8_reader','upc_reader'] }
            }, (res) => {
              if (res && res.codeResult && res.codeResult.code) {
                return handleScanResultRetail(res.codeResult.code);
              } else {
                requestAnimationFrame(tick);
              }
            });
            return; // Quagga es async; no seguir en este tick
          }
        } catch(_){}
      }
    } catch(_){}
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

async function handleScanResultRetail(raw) {
  try { stopScannerRetail(); } catch(_){ }
  try { const el = document.getElementById('scannerModal'); if (el) window.bootstrap?.Modal?.getOrCreateInstance(el).hide(); } catch(_){ }
  // Extraer posible SKU desde URL acabada en .html
  let code = raw;
  try {
    const m = String(raw||'').match(/^(?:https?:\/\/[^\s]+\/)?([^\s?#]+)\.html(?:[?#].*)?$/i);
    if (m && m[1]) code = m[1];
  } catch(_){}
  const store = state.filtros.store || '';
  try {
    const r = await fetch(`/api/productos/by_code?code=${encodeURIComponent(code)}&store=${encodeURIComponent(store)}`);
    const data = await r.json();
    if (!r.ok || !Array.isArray(data) || !data.length) {
      try { toast('Producto no encontrado para: ' + code); } catch(_){ }
      return;
    }
    const p = data[0];
    // Normalizar producto para asegurar precio numérico correcto
    const pn = normalizeProduct(p);
    // Construir objeto compatible y abrir modal de cantidad
    const toAdd = {
      id: String(pn.id || code),
      nombre: pn.nombre || code,
      precio: Number(pn.precio || 0),
      iva: Number(pn.iva || 21),
      unidad: pn.unidad || 'Un',
      multiplo: Number(pn.multiplo != null ? pn.multiplo : 1)
    };
    try { showQuantityModalRetail(toAdd); }
    catch(_){
      try {
        const fakeBtn = { dataset: { id: toAdd.id, name: toAdd.nombre, precio: toAdd.precio, multiplo: toAdd.multiplo, unidad: toAdd.unidad, iva: toAdd.iva } };
        prepareQuantityModalFromButton(fakeBtn, toAdd);
        if (window.openModalById) window.openModalById('quantityModalRetail')
      } catch(__){}
    }
  } catch (e) {
    console.error('handleScanResultRetail error', e);
    try { toast('Error al buscar producto escaneado'); } catch(_){ }
  }
}

// ========================== Presupuestos (paridad legacy) ==========================
let lastQuotationNumber = null;

function showQuotationTypeModal() {
  if (!Array.isArray(state?.carrito?.items) || !state.carrito.items.length) {
    try { toast('El carrito está vacío.'); } catch(_) {}
    return;
  }
  if (!state.carrito?.cliente || !state.carrito?.cliente?.numero_cliente) {
    try { toast('Debe seleccionar un cliente antes de generar presupuesto D365.'); } catch(_) {}
    return;
  }
  try {
    const el = document.getElementById('quotationTypeModal');
    if (!el) return;
    if (window.bootstrap?.Modal) window.bootstrap.Modal.getOrCreateInstance(el).show(); else window.__modalShowFallback?.(el);
  } catch(_){ }
}

async function createInD365WithType(tipo_presupuesto){
  try {
    const typeModal = document.getElementById('quotationTypeModal');
    if (typeModal) { try { window.bootstrap?.Modal?.getOrCreateInstance(typeModal).hide(); } catch(_){ typeModal.classList.remove('show'); typeModal.style.display='none'; } }
  } catch(_){ }

  if (!Array.isArray(state?.carrito?.items) || !state.carrito.items.length) { try { toast('El carrito está vacío.'); } catch(_) {} return; }
  if (!state.carrito?.cliente || !state.carrito?.cliente?.numero_cliente) { try { toast('Debe seleccionar un cliente antes de generar presupuesto D365.'); } catch(_) {} return; }

  try { showSpinner?.(); } catch(_){ const s=document.getElementById('spinner'); if(s) s.style.display='flex'; }
  try {
    const storeId = document.getElementById('storeFilter')?.value || document.getElementById('storeFilterRetail')?.value || state?.filtros?.store || 'BA001GC';
    const payload = {
      cart: {
        items: (state.carrito.items||[]).map(it => ({
          productId: it.id,
          productName: it.nombre,
          quantity: Number(it.cantidad||1),
          unidadMedida: it.unidad || 'un',
          price: Number(it.precio||0),
          precioLista: Number(it.precio||0)
        })).filter(x => x.productId),
        client: state.carrito.cliente || {},
        observations: document.getElementById('cartObservationsRetail')?.value || state.carrito.observaciones || ''
      },
      store_id: storeId,
      tipo_presupuesto
    };

    let response;
    if (state.carrito.type === 'd365' && state.carrito.quotation_id) {
      response = await fetch(`/api/update_quotation/${encodeURIComponent(state.carrito.quotation_id)}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
    } else {
      response = await fetch('/api/create_quotation', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
    }
    const result = await response.json();
    if (!response.ok) throw new Error(result?.error || 'Error al procesar el presupuesto');

    lastQuotationNumber = result.quotation_number;
    // Marcar carrito como D365 con quotation id
    state.carrito.quotation_id = lastQuotationNumber;
    state.carrito.type = 'd365';
    save(); saveCartRemote?.(); renderCarrito();

    try { const off = document.getElementById('offCarrito'); if (off && window.bootstrap?.Offcanvas) window.bootstrap.Offcanvas.getOrCreateInstance(off).hide(); } catch(_){ }
    await showPrintConfirmationModal(lastQuotationNumber, tipo_presupuesto);
  } catch (err){
    console.error('createInD365WithType error', err);
    try { toast('Error: ' + err.message); } catch(_){ }
  } finally {
    try { hideSpinner?.(); } catch(_){ const s=document.getElementById('spinner'); if(s) s.style.display='none'; }
  }
}

function showPrintConfirmationModal(quotationNumber, tipo){
  try {
    const el = document.getElementById('printConfirmationModal'); if (!el) return;
    const msg = document.getElementById('printConfirmationMessage'); if (msg) msg.textContent = `Se generó correctamente el presupuesto ${quotationNumber} (${tipo}).`;
    if (window.bootstrap?.Modal) window.bootstrap.Modal.getOrCreateInstance(el).show(); else window.__modalShowFallback?.(el);
  } catch(_){ }
}

function closePrintModal(print){
  try { const el = document.getElementById('printConfirmationModal'); if (el) window.bootstrap?.Modal?.getOrCreateInstance(el).hide(); } catch(_){ }
  const clearAndSync = () => {
    try {
      state.carrito.items = [];
      state.carrito.descPorcentaje = 0; state.carrito.descMonto = 0; state.carrito.descMotivo = '';
      state.carrito.quotation_id = null; state.carrito.type = 'new';
      document.getElementById('cartObservationsRetail') && (document.getElementById('cartObservationsRetail').value = '');
      state.carrito.observaciones = '';
      renderCarrito(); save(); saveCartRemote?.();
    } catch(_){ }
  };
  if (print) {
    try {
      if (typeof window.generatePDF === 'function') {
        window.generatePDF().then(clearAndSync).catch((e)=>{ console.error('generatePDF error', e); clearAndSync(); });
      } else { clearAndSync(); }
    } catch(e){ console.error(e); clearAndSync(); }
  } else { clearAndSync(); }
}

function openRecoverQuotationModal(defaultType){
  try {
    const el = document.getElementById('recoverQuotationModal'); if (!el) return;
    if (defaultType) { const sel = document.getElementById('quotationTypeSelect'); if (sel) sel.value = defaultType; }
    const input = document.getElementById('quotationSearchInput'); if (input) input.value = '';
    const list = document.getElementById('quotationList'); if (list) list.innerHTML='';
    if (window.bootstrap?.Modal) window.bootstrap.Modal.getOrCreateInstance(el).show(); else window.__modalShowFallback?.(el);
  } catch(_){ }
}

document.getElementById('btnSearchQuotations')?.addEventListener('click', searchQuotations);
document.getElementById('quotationSearchInput')?.addEventListener('keypress', (e)=>{ if (e.key==='Enter') searchQuotations(); });

async function searchQuotations(){
  let type = document.getElementById('quotationTypeSelect')?.value || 'local';
  const qRaw = (document.getElementById('quotationSearchInput')?.value || '').trim();
  const q = qRaw;
  const list = document.getElementById('quotationList'); if (list) list.innerHTML = '';
  if (!q) return;
  try { showSpinner?.(); } catch(_){ const s=document.getElementById('spinner'); if(s) s.style.display='flex'; }
  try {
    // Auto detectar D365 si el usuario escribe VENT1-... o solo números largos
    const qUpper = q.toUpperCase();
    const looksD365 = qUpper.startsWith('VENT1-') || /^[0-9]{4,}$/.test(qUpper);
    if (looksD365 && type !== 'd365') {
      type = 'd365';
      const sel = document.getElementById('quotationTypeSelect'); if (sel) sel.value = 'd365';
    }

    if (type === 'local' && !looksD365) {
      const r = await fetch('/api/local_quotations');
      const arr = r.ok ? await r.json() : [];
      const filtered = (Array.isArray(arr)?arr:[]).filter(x => String(x.quotation_id||'').toLowerCase().includes(q.toLowerCase()));
      if (!filtered.length) { list && (list.innerHTML = '<div class="list-group-item text-muted">Sin resultados</div>'); return; }
      filtered.forEach(quotation => {
        const a = document.createElement('a'); a.href = '#'; a.className = 'list-group-item list-group-item-action';
        a.textContent = `${quotation.quotation_id} · ${quotation.client?.nombre || quotation.client?.nombre_cliente || 'Consumidor final'} · ${new Date(quotation.timestamp).toLocaleString('es-AR')}`;
        a.addEventListener('click', (ev)=>{ ev.preventDefault(); loadQuotation(quotation.quotation_id, 'local'); });
        list.appendChild(a);
      });
    } else {
      // D365: buscar directamente en backend y cargar al carrito
      const id = qUpper.startsWith('VENT1-') ? qUpper : `VENT1-${q}`.toUpperCase();
      if (list) list.innerHTML = `<div class='list-group-item'>Buscando ${id}…</div>`;
      await loadQuotation(id, 'd365');
    }
  } catch (err){ console.error('searchQuotations error', err); try { toast('Error buscando presupuestos'); } catch(_){} }
  finally { try { hideSpinner?.(); } catch(_){ const s=document.getElementById('spinner'); if(s) s.style.display='none'; } }
}

async function loadQuotation(quotationId, type){
  try { showSpinner?.(); } catch(_){ const s=document.getElementById('spinner'); if(s) s.style.display='flex'; }
  try {
    let data;
    if (type === 'local') {
      const r = await fetch(`/api/local_quotation/${encodeURIComponent(quotationId)}`);
      data = await r.json(); if (!r.ok) throw new Error(data?.error || 'No se pudo cargar presupuesto local');
    } else {
      // D365: no enviar store; backend resolverá el contexto si lo necesita
      const r = await fetch(`/api/d365_quotation/${encodeURIComponent(quotationId)}`);
      data = await r.json(); if (!r.ok) throw new Error(data?.error || 'No se pudo cargar presupuesto D365');
    }

    // Si viene con flete o confirmado, mostrar advertencias
    if (type === 'd365' && data?.has_flete) {
      try {
        const m = document.getElementById('fleteWarningModal');
        const confirmBtn = document.getElementById('confirmFleteRemoval');
        if (m && confirmBtn) {
          const one = () => {
            confirmBtn.removeEventListener('click', one);
            try { window.bootstrap?.Modal?.getOrCreateInstance(m).hide(); } catch(_){ }
            applyQuotationToCart(data, type, true);
          };
          confirmBtn.addEventListener('click', one);
          window.bootstrap?.Modal?.getOrCreateInstance(m).show();
          return;
        }
      } catch(_){ }
    }
    // Si confirmado y tiene pedido asociado
    if (type === 'd365' && data?.header?.SalesQuotationStatus === 'Confirmed' && data?.header?.GeneratedSalesOrderNumber){
      const cm = document.getElementById('confirmedQuotationModal');
      if (cm) {
        try { document.getElementById('confirmedQuotationId').textContent = quotationId; document.getElementById('confirmedOrderNumber').textContent = data.header.GeneratedSalesOrderNumber; } catch(_){ }
        const createBtn = document.getElementById('createNewQuotation');
        if (createBtn){
          const onCreate = () => {
            createBtn.removeEventListener('click', onCreate);
            try { window.bootstrap?.Modal?.getOrCreateInstance(cm).hide(); } catch(_){ }
            applyQuotationToCart(data, type, false); // cargar líneas igual
          };
          createBtn.addEventListener('click', onCreate);
        }
        window.bootstrap?.Modal?.getOrCreateInstance(cm).show();
        return;
      }
    }
    applyQuotationToCart(data, type, true);
  } catch (err){ console.error('loadQuotation error', err); try { toast('Error al cargar presupuesto'); } catch(_){} }
  finally { try { hideSpinner?.(); } catch(_){ const s=document.getElementById('spinner'); if(s) s.style.display='none'; } }
}

function applyQuotationToCart(data, type, closeModal){
  try {
    state.carrito.items = (Array.isArray(data?.items) ? data.items : []).map(it => ({
      id: it.productId,
      nombre: it.productName,
      cantidad: Number(it.quantity||1),
      unidad: it.unidadMedida || 'Un',
      multiplo: Number(it.multiplo||1),
      precio: Number(it.price||it.precio||0),
      iva: 21
    }));
    state.carrito.cliente = data?.client || null;
    state.carrito.quotation_id = data?.quotation_id || data?.id || null;
    state.carrito.type = type === 'd365' ? 'd365' : 'local';
    state.carrito.observaciones = data?.observations || '';
    renderCarrito(); save(); saveCartRemote?.();
    if (closeModal) {
      const el = document.getElementById('recoverQuotationModal'); if (el) { try { window.bootstrap?.Modal?.getOrCreateInstance(el).hide(); } catch(_){ el.classList.remove('show'); el.style.display='none'; } }
      try { const off = document.getElementById('offCarrito'); if (off && window.bootstrap?.Offcanvas) window.bootstrap.Offcanvas.getOrCreateInstance(off).show(); } catch(_){ }
    }
  } catch (e){ console.error('applyQuotationToCart', e); }
}

function openRecoverOrderModal(){
  try { toast('Recuperación de pedidos: próximamente'); } catch(_) {}
}

// ========================== Simulador externo (V5) ==========================
const SIM_V5_URL = window.SIMULATOR_V5_URL || '/maestros/simulador/';

function _cartTotalForSimulator() {
  try {
    if (typeof calcularTotales === 'function') {
      const t = calcularTotales();
      if (t && typeof t.total === 'number' && !isNaN(t.total)) return t.total;
    }
  } catch(_){}
  try {
    // Fallback: sumar items del carrito
    const items = (state && state.carrito && Array.isArray(state.carrito.items)) ? state.carrito.items : [];
    const sum = items.reduce((acc, it) => acc + Number(it.precio||0) * Number(it.cantidad||0), 0);
    if (!isNaN(sum)) return sum;
  } catch(_){}
  return 0;
}
function openPaymentSimulator(){
  const total = Number(_cartTotalForSimulator());
  if (!total || total <= 0) {
    try {
      if (typeof showToast === 'function') {
        showToast('info', 'Agrega productos al carrito para simular pagos.');
      } else if (typeof toast === 'function') {
        toast('Agrega productos al carrito para simular pagos.');
      }
    } catch (_) {
      try { toast('Agrega productos al carrito para simular pagos.'); } catch (__) {}
    }
    return;
  }
  const modalEl = document.getElementById('paymentSimulatorModal');
  if (!modalEl) {
    const base = SIM_V5_URL || '/maestros/simulador/';
    const sep = base.includes('?') ? '&' : '?';
    const url = `${base}${sep}total=${total.toFixed(2)}&ts=${Date.now()}`;
    window.open(url, '_blank');
    return;
  }
  try {
    if (window.bootstrap && window.bootstrap.Modal) {
      window.bootstrap.Modal.getOrCreateInstance(modalEl).show();
    } else if (window.__modalShowFallback) {
      window.__modalShowFallback(modalEl);
    } else {
      modalEl.style.display = 'block';
      modalEl.classList.add('show');
    }
  } catch (err) {
    console.error('No se pudo abrir el modal del simulador:', err);
  }
  const deliverAmount = () => {
    if (window.paymentSimulatorInline && typeof window.paymentSimulatorInline.ensureReady === 'function') {
      window.paymentSimulatorInline.ensureReady()
        .then(() => window.paymentSimulatorInline.setCartAmount(total))
        .catch(err => {
          console.error('Error inicializando el simulador embebido:', err);
        });
    } else if (typeof window.setCartAmount === 'function') {
      try { window.setCartAmount(total); } catch (err) { console.error('Error enviando el monto al simulador:', err); }
    } else {
      modalEl.dataset.pendingCartAmount = String(total);
    }
  };
  deliverAmount();
}




function openExternalSimulator(){
  if (typeof openPaymentSimulator === 'function') {
    openPaymentSimulator();
    return;
  }
  try {
    const total = Number(_cartTotalForSimulator());
    if (!total || total <= 0) {
      try {
        if (typeof showToast === 'function') {
          showToast('info', 'Agrega productos al carrito para simular pagos.');
        } else if (typeof toast === 'function') {
          toast('Agrega productos al carrito para simular pagos.');
        }
      } catch (_) {
        try { toast('Agrega productos al carrito para simular pagos.'); } catch (__) {}
      }
      return;
    }
    const base = SIM_V5_URL || '/maestros/simulador/';
    const sep = base.includes('?') ? '&' : '?';
    const url = `${base}${sep}total=${total.toFixed(2)}&ts=${Date.now()}`;
    window.open(url, '_blank');
  } catch (err) {
    console.error('openExternalSimulator fallback error', err);
  }
}


// ====== Helpers: Direcciones del cliente (persistencia local por cliente) ======
function getCurrentClientId(){
  try {
    const c = state?.carrito?.cliente || {};
    return c.numero_cliente || c.id || c.nif || '';
  } catch { return ''; }
}
function _addrStoreLoad(){
  try { return JSON.parse(localStorage.getItem('pos.front.direcciones') || '{}') || {}; } catch { return {}; }
}
function _addrStoreSave(store){
  try { localStorage.setItem('pos.front.direcciones', JSON.stringify(store || {})); } catch {}
}
function getClientAddresses(clientId){
  const st = _addrStoreLoad();
  const arr = st[clientId];
  return Array.isArray(arr) ? arr : [];
}
function setClientAddresses(clientId, arr){
  const st = _addrStoreLoad();
  st[clientId] = Array.isArray(arr) ? arr : [];
  _addrStoreSave(st);
}
function ensureDefaultAddressFromClient(clientId){
  if (!clientId) return;
  try {
    const c = state?.carrito?.cliente || {};
    const base = (c.direccion_completa || '').trim();
    if (!base) return;
    const arr = getClientAddresses(clientId);
    const exists = arr.some(a => {
      if (typeof a === 'string') return a.trim().toLowerCase() === base.toLowerCase();
      const txt = (a && a.texto) ? String(a.texto) : '';
      return txt.trim().toLowerCase() === base.toLowerCase();
    });
    if (!exists){
      arr.unshift(base);
      setClientAddresses(clientId, arr);
    }
  } catch(_){}
}
function updateDireccionesSectionVisibility(){
  try {
    const tipo = document.getElementById('logTipoEntrega')?.value || 'retiro';
    const sec = document.getElementById('envioDireccionesSection');
    if (sec) sec.style.display = (tipo === 'envio') ? '' : 'none';
  } catch(_){}
}
function renderDireccionesCliente(){
  try {
    const list = document.getElementById('listaDireccionesCliente');
    if (!list) return;
    list.innerHTML = '';
    const clientId = getCurrentClientId();
    if (!clientId){
      list.innerHTML = '<div class="list-group-item text-muted">Selecciona un cliente para ver sus direcciones.</div>';
      return;
    }
    ensureDefaultAddressFromClient(clientId);
    const addrs = getClientAddresses(clientId);
    if (!addrs.length){
      list.innerHTML = '<div class="list-group-item text-muted">Sin direcciones guardadas para este cliente.</div>';
      return;
    }
    const formatAddrText = (addr) => {
      if (typeof addr === 'string') return addr;
      const texto = addr?.texto;
      if (texto && String(texto).trim().length) return String(texto);
      const street = addr?.street || '';
      const number = addr?.number || '';
      const city = addr?.city || '';
      const zip = addr?.zip ? `CP ${addr.zip}` : '';
      return [ `${street}${number?(' '+number):''}`, city, zip ].filter(Boolean).join(', ');
    };
    addrs.forEach((addr, idx) => {
      const item = document.createElement('div');
      item.className = 'list-group-item d-flex justify-content-between align-items-center';
      const texto = formatAddrText(addr);
      item.innerHTML = `
        <div class=\"small\">${texto}</div>
        <div class=\"btn-group\">
          <button type=\"button\" class=\"btn btn-sm btn-outline-primary\" data-action=\"usar\" data-index=\"${idx}\">Usar</button>
          <button type=\"button\" class=\"btn btn-sm btn-outline-secondary\" data-action=\"editar\" data-index=\"${idx}\">Editar</button>
        </div>`;
      list.appendChild(item);
    });
    list.querySelectorAll('button[data-action]')?.forEach(btn => {
      btn.addEventListener('click', () => {
        const action = btn.getAttribute('data-action');
        const idx = Number(btn.getAttribute('data-index')||'-1');
        if (action === 'usar'){
          const val = getClientAddresses(getCurrentClientId())[idx];
          const texto = (typeof val === 'string') ? val : (val?.texto || `${val?.street||''}${val?.number?(' '+val.number):''}${val?.city?(', '+val.city):''}${val?.zip?(', CP '+val.zip):''}`);
          const inp = document.getElementById('logDireccion');
          if (inp) inp.value = texto;
        } else if (action === 'editar'){
          try {
            const current = getClientAddresses(getCurrentClientId())[idx];
            const prefill = (typeof current === 'string') ? { texto: current } : Object.assign({}, current);
            prefill.__editIndex = idx;
            openAddressGeoModal(prefill);
          } catch(_) { openDireccionForm(idx); }
        }
      });
    });
  } catch(e){ console.warn('renderDireccionesCliente error', e); }
}
function openDireccionForm(editIndex){
  try {
    const formCard = document.getElementById('formDireccionContainer');
    const input = document.getElementById('inputNuevaDireccion');
    if (!formCard || !input) return;
    formCard.classList.remove('d-none');
    formCard.dataset.editIndex = (typeof editIndex === 'number' && editIndex >= 0) ? String(editIndex) : '';
    if (formCard.dataset.editIndex !== ''){
      const idx = Number(formCard.dataset.editIndex);
      const val = getClientAddresses(getCurrentClientId())[idx] || '';
      input.value = val;
    } else {
      input.value = '';
    }
    input.focus();
  } catch(_){}
}
function closeDireccionForm(){
  const formCard = document.getElementById('formDireccionContainer');
  const input = document.getElementById('inputNuevaDireccion');
  if (formCard) formCard.classList.add('d-none');
  if (formCard && formCard.dataset) delete formCard.dataset.editIndex;
  if (input) input.value = '';
}

// Botones de direcciones (agregar/guardar/cancelar)
document.getElementById('btnAddDireccion')?.addEventListener('click', (e) => { e.preventDefault(); try { openAddressGeoModal(); } catch(_) { openDireccionForm(); } });
document.getElementById('btnGuardarDireccion')?.addEventListener('click', () => {
  const clientId = getCurrentClientId(); if (!clientId) return;
  const input = document.getElementById('inputNuevaDireccion'); if (!input) return;
  const raw = (input.value || '').trim(); if (!raw){ input.focus(); return; }
  const arr = getClientAddresses(clientId);
  const formCard = document.getElementById('formDireccionContainer');
  const editIndex = formCard?.dataset?.editIndex ?? '';
  if (editIndex !== ''){
    const idx = Number(editIndex);
    arr[idx] = raw;
  } else {
    if (!arr.some(a => (String(a||'').trim().toLowerCase()) === raw.toLowerCase())) arr.unshift(raw);
  }
  setClientAddresses(clientId, arr);
  const inp = document.getElementById('logDireccion'); if (inp) inp.value = raw;
  renderDireccionesCliente();
  closeDireccionForm();
});
document.getElementById('btnCancelarDireccion')?.addEventListener('click', () => closeDireccionForm());

// Refrescar sección de direcciones al abrir el modal de logística
document.getElementById('modalLogistica')?.addEventListener('shown.bs.modal', () => {
  try { updateDireccionesSectionVisibility(); renderDireccionesCliente(); } catch(_){}
});
// Refrescar al cambiar el tipo de entrega
document.getElementById('logTipoEntrega')?.addEventListener('change', (e) => {
  try { updateDireccionesSectionVisibility(); if (e.target.value === 'envio') renderDireccionesCliente(); } catch(_){}
});

// ============== Modal Dirección con geolocalización (Leaflet + Nominatim) ==============
let __addrMap = null, __addrMarker = null, __addrCityData = [], __addrEditIndex = -1, __reopenLogisticaAfterAddr = false;
function openAddressGeoModal(prefill){
  try {
    const el = document.getElementById('modalDireccionGeo');
    if (!el) return;
    // Si el modal de Logística está abierto, ocultarlo temporalmente para evitar stacking issues
    try {
      const logEl = document.getElementById('modalLogistica');
      if (logEl && (logEl.classList.contains('show') || !!logEl.offsetParent)) {
        const logMd = window.bootstrap?.Modal?.getOrCreateInstance(logEl);
        if (logMd) { logMd.hide(); __reopenLogisticaAfterAddr = true; }
      }
    } catch(_){ __reopenLogisticaAfterAddr = false; }
    __addrEditIndex = -1;
    // Reset fields
    const ids = ['addrZip','addrCitySelect','addrStreet','addrNumber','addrRef','addrLat','addrLng','addrGeoStatus'];
    ids.forEach(id => { const n = document.getElementById(id); if (n) { if (id==='addrCitySelect') n.innerHTML='<option value="">Seleccione</option>'; else n.value=''; if (id==='addrGeoStatus') n.textContent=''; } });
    // Prefill si viene un objeto
    try {
      if (prefill && typeof prefill === 'object'){
        __addrEditIndex = (typeof prefill.__editIndex === 'number') ? prefill.__editIndex : -1;
        document.getElementById('addrZip').value = prefill.zip || '';
        document.getElementById('addrStreet').value = prefill.street || (prefill.texto || '');
        document.getElementById('addrNumber').value = prefill.number || '';
        document.getElementById('addrRef').value = prefill.ref || '';
        document.getElementById('addrLat').value = prefill.lat || '';
        document.getElementById('addrLng').value = prefill.lng || '';
        // Si hay CP, cargar ciudades y setear selección
        const cp = (prefill.zip || '').trim();
        const city = (prefill.city || '').trim();
        if (cp) {
          fetchPostalData(cp).then(()=>{
            try {
              if (city) document.getElementById('addrCitySelect').value = city;
            } catch(_){ }
          });
        }
      }
    } catch(_){ }
    // Mostrar modal de direcciones
    try {
      const md = window.bootstrap?.Modal?.getOrCreateInstance(el);
      if (md) md.show(); else { el.style.display='block'; el.classList.add('show'); }
    } catch(_){}
    return;
  } catch(_){ /* noop */ }
}

async function geocodeFullAddressModal(){
  const statusEl = document.getElementById('addrGeoStatus');
  try {
    const street = (document.getElementById('addrStreet')?.value||'').trim();
    const num = (document.getElementById('addrNumber')?.value||'').trim();
    const city = (document.getElementById('addrCitySelect')?.value||'').trim();
    const cp = (document.getElementById('addrZip')?.value||'').trim();

    // Construir candidatos relajados (de más específico a más general)
    const candidates = [];
    if (street) {
      if (city && cp) candidates.push(`${street} ${num||''}, ${city}, Argentina ${cp}`);
      if (city) candidates.push(`${street} ${num||''}, ${city}, Argentina`);
      if (cp) candidates.push(`${street} ${num||''}, Argentina ${cp}`);
      candidates.push(`${street} ${num||''}, Argentina`);
      candidates.push(`${street}, Argentina`);
      if (cp) candidates.push(`${street} ${num||''}, ${cp}, Argentina`);
    }
    if (city && cp) candidates.push(`${city}, Argentina ${cp}`);
    if (city) candidates.push(`${city}, Argentina`);
    if (cp) candidates.push(`${cp}, Argentina`);

    if (!candidates.length) {
      statusEl.textContent = 'Ingrese al menos calle o ciudad o CP para geolocalizar';
      return;
    }

    statusEl.textContent = 'Buscando ubicación…';
    const result = await geocodeTryCandidates(candidates);
    if (result) {
      const { lat, lng, bbox, label } = result;
      try {
        if (__addrMap && bbox && Array.isArray(bbox) && bbox.length === 4) {
          __addrMap.fitBounds([[bbox[0], bbox[2]],[bbox[1], bbox[3]]]);
        }
        if (__addrMarker) __addrMarker.setLatLng([lat, lng]);
      } catch(_){}
      document.getElementById('addrLat').value = lat.toFixed(6);
      document.getElementById('addrLng').value = lng.toFixed(6);
      statusEl.textContent = `OK: ${label || 'coordenadas actualizadas'}`;
    } else {
      statusEl.textContent = 'No se pudo geolocalizar con los datos provistos';
    }
  } catch(e){ console.warn('geocodeFullAddressModal', e); statusEl.textContent='Error geocodificando'; }
}

async function geocodeTryCandidates(candidates){
  for (const raw of candidates){
    try {
      const q = encodeURIComponent(raw);
      const url = `https://nominatim.openstreetmap.org/search?format=json&addressdetails=1&countrycodes=ar&q=${q}`;
      const r = await fetch(url);
      const data = await r.json();
      if (Array.isArray(data) && data.length){
        const hit = data[0];
        const lat = parseFloat(hit.lat), lng = parseFloat(hit.lon);
        if (!isNaN(lat) && !isNaN(lng)){
          // boundingbox viene como [south, north, west, east] strings
          let bbox = null;
          try { const bb = hit.boundingbox; if (bb && bb.length===4) bbox = [parseFloat(bb[0]), parseFloat(bb[1]), parseFloat(bb[2]), parseFloat(bb[3])]; } catch(_){}
          return { lat, lng, bbox, label: hit.display_name || raw };
        }
      }
    } catch(_){}
  }
  return null;
}
async function reverseGeocodeAddr(lat,lng){
  const statusEl = document.getElementById('addrGeoStatus');
  try {
    const url = `https://nominatim.openstreetmap.org/reverse?format=json&addressdetails=1&zoom=18&accept-language=es&lat=${lat}&lon=${lng}`;
    const r = await fetch(url);
    const j = await r.json();
    const addr = j?.address || {};
    const street = addr.road || addr.pedestrian || addr.residential || addr.path || addr.footway || addr.cycleway || '';
    const number = addr.house_number || addr.housenumber || '';
    const postcode = addr.postcode || '';
    const city = addr.city || addr.town || addr.village || addr.hamlet || addr.locality || addr.suburb || addr.neighbourhood || '';

    // Rellenar campos visibles
    try { const el = document.getElementById('addrStreet'); if (el && street && !el.value) el.value = street; else if (el && street) el.value = street; } catch(_){ }
    try { const el = document.getElementById('addrNumber'); if (el && number && !el.value) el.value = number; else if (el && number) el.value = number; } catch(_){ }
    try { const el = document.getElementById('addrZip'); if (el && postcode) el.value = postcode; } catch(_){ }

    // Poblar ciudades según CP y seleccionar ciudad detectada
    try {
      if (postcode) {
        await fetchPostalData(postcode);
      }
      const sel = document.getElementById('addrCitySelect');
      if (sel && city) {
        const opt = Array.from(sel.options).find(o => (o.value||'').toLowerCase() === city.toLowerCase());
        if (opt) sel.value = opt.value; else {
          const o = document.createElement('option'); o.value = city; o.textContent = city; sel.appendChild(o); sel.value = city;
        }
      }
    } catch(_){ }

    if (j?.display_name) statusEl.textContent = `Ubicación: ${j.display_name}`; else statusEl.textContent='';
  } catch(e){ statusEl.textContent=''; }
}
function saveAddressFromModal(){
  try {
    const cp = (document.getElementById('addrZip').value||'').trim();
    const city = (document.getElementById('addrCitySelect').value||'').trim();
    const street = (document.getElementById('addrStreet').value||'').trim();
    const num = (document.getElementById('addrNumber').value||'').trim();
    const ref = (document.getElementById('addrRef').value||'').trim();
    const lat = (document.getElementById('addrLat').value||'').trim();
    const lng = (document.getElementById('addrLng').value||'').trim();
    const texto = [ `${street}${num?(' '+num):''}`, city, cp?('CP '+cp):'' ].filter(Boolean).join(', ');
    const clientId = getCurrentClientId(); if (!clientId) return;
    const arr = getClientAddresses(clientId);
    const rec = { texto, street, number: num, city, zip: cp, ref, lat, lng };
    if (__addrEditIndex != null && __addrEditIndex >= 0 && __addrEditIndex < arr.length) {
      arr[__addrEditIndex] = rec;
      __addrEditIndex = -1;
      setClientAddresses(clientId, arr);
    } else {
      // Evitar duplicado por texto
      const dup = arr.some(a => (typeof a === 'string' ? a : (a?.texto||'')).trim().toLowerCase() === texto.toLowerCase());
      if (!dup) arr.unshift(rec);
      setClientAddresses(clientId, arr);
    }
    const inp = document.getElementById('logDireccion'); if (inp) inp.value = texto;
    renderDireccionesCliente();
    // Cerrar modal
    const el = document.getElementById('modalDireccionGeo');
    if (window.bootstrap?.Modal) window.bootstrap.Modal.getOrCreateInstance(el).hide(); else { el.classList.remove('show'); el.style.display='none'; }
  } catch(e){ console.warn('saveAddressFromModal', e); }
}
// Eventos del modal dirección
document.getElementById('addrZip')?.addEventListener('blur', (e)=>{ const v=(e.target.value||'').trim(); if (v) fetchPostalData(v).then(()=> geocodeFullAddressModal()); });
document.getElementById('addrCitySelect')?.addEventListener('change', ()=>{ geocodeFullAddressModal(); });
['addrStreet','addrNumber'].forEach(id => document.getElementById(id)?.addEventListener('blur', ()=>{ geocodeFullAddressModal(); }));
document.getElementById('btnAddrSave')?.addEventListener('click', saveAddressFromModal);


// Evitar abrir el modal del simulador si el total es 0 (cuando se usa data-bs-toggle)
document.addEventListener('DOMContentLoaded', function() {
  try {
    const modalEl = document.getElementById('modalSimV5');
    if (modalEl) {
      modalEl.addEventListener('show.bs.modal', function(ev) {
        const total = Number(_cartTotalForSimulator());
        if (!total || total <= 0) {
          ev.preventDefault();
          try { if (typeof showToast === 'function') showToast('info', 'Agrega productos al carrito para simular pagos.'); else toast('Agrega productos al carrito para simular pagos.'); } catch(_) { try{ toast('Agrega productos al carrito para simular pagos.'); }catch(__){} }
        }
      });
    }
  } catch(_) {}
});

// ========================== Render Catálogo ==========================
function poblarCategorias() {
  const sel = $("#selectCategoria");
  if (!sel) return;
  const current = sel.value || "";
  sel.innerHTML = '<option value="">Todas</option>';
  const cats = Array.from(new Set(state.productos.map(p => p.categoria).filter(Boolean))).sort();
  cats.forEach(c => {
    const o = document.createElement("option");
    o.value = c; o.textContent = c;
    sel.appendChild(o);
  });
  // Restablecer selección previa si existe
  if (current && cats.includes(current)) sel.value = current;
}

// Poblar Grupo Cobertura (normalizado para comparar, etiqueta original para mostrar)
function poblarCoverageGroups(){
  const sel = document.getElementById('coverageGroupFilterRetail');
  if (!sel) return;
  const current = state.filtros?.coverage || sel.value || '';
  sel.innerHTML = '<option value="">Todos</option>';
  const map = new Map(); // value(normalized) -> label(original)
  (state.productos||[]).forEach(p => {
    const label = p.grupo_cobertura || '';
    const value = normalizeText(label);
    if (value && !map.has(value)) map.set(value, label);
  });
  const items = Array.from(map.entries()).sort((a,b)=> (a[1]||'').localeCompare(b[1]||''));
  for (const [value, label] of items){
    const o = document.createElement('option');
    o.value = value; o.textContent = label || value;
    sel.appendChild(o);
  }
  if (current && map.has(current)) sel.value = current;
}

function renderCatalogo() {
  const cont = $("#gridCatalogo");
  if (!cont) return;

  pruneSelectedProducts();
  cont.innerHTML = "";

  const isListView = state.viewMode === "list";
  cont.className = isListView
    ? "list-group catalog-list"
    : "row row-cols-2 row-cols-sm-3 row-cols-lg-4 row-cols-xl-5 g-3";

  let productos = applyFiltersAndSort([...state.productos]);
  state.filtered = productos;

  const total = productos.length;
  const pages = Math.max(1, Math.ceil(total / state.itemsPerPage));
  if (state.currentPage > pages) state.currentPage = pages;
  const startIdx = (state.currentPage - 1) * state.itemsPerPage;
  const endIdx = startIdx + state.itemsPerPage;
  const pageItems = productos.slice(startIdx, endIdx);

  if (!productos.length) {
    cont.innerHTML = isListView
      ? '<div class=\"list-group-item\"><div class=\"alert alert-warning\">Sin resultados.</div></div>'
      : '<div class=\"col-12\"><div class=\"alert alert-warning\">Sin resultados.</div></div>';
    updateSelectedProductsUI();
    renderPagination(0, 1);
    return;
  }

  const selectedSet = getSelectedIdsSet();

  pageItems.forEach(p => {
    if (isListView) {
      cont.appendChild(buildProductListItem(p, selectedSet.has(String(p.id))));
    } else {
      cont.appendChild(buildProductCardItem(p, selectedSet.has(String(p.id))));
    }
  });

  if (!isListView) {
    try { cargarImagenesCards(pageItems); } catch {}
  }

  save();
  renderPagination(total, pages);
  try { renderActiveFiltersChips(); } catch(_) {}
  syncSelectionCheckboxes();
  updateSelectedProductsUI();
}

function getSelectedIdsSet() {
  return new Set((state.selectedProductIds || []).map(id => String(id)));
}

function pruneSelectedProducts() {
  const available = new Set((state.productos || []).map(p => String(p.id)));
  const filtered = (state.selectedProductIds || []).map(String).filter(id => available.has(id));
  if (filtered.length !== (state.selectedProductIds || []).length) {
    state.selectedProductIds = filtered;
  }
}

function updateSelectedProductsUI() {
  const hint = document.getElementById('selectedProductsHint');
  const btn = document.getElementById('btnAddSelectedProducts');
  const count = (state.selectedProductIds || []).length;
  if (hint) {
    if (count > 0) {
      hint.textContent = count === 1 ? '1 producto seleccionado' : `${count} productos seleccionados`;
      hint.style.display = 'block';
    } else {
      hint.textContent = '';
      hint.style.display = 'none';
    }
  }
  if (btn) {
    const show = count >= 2;
    btn.classList.toggle('d-none', !show);
    btn.disabled = !show;
  }
}

function syncSelectionCheckboxes() {
  const selected = getSelectedIdsSet();
  document.querySelectorAll('.product-select').forEach(input => {
    const id = input.dataset.id || input.value;
    const marked = selected.has(String(id));
    input.checked = marked;
    const card = input.closest('.card');
    if (card) card.classList.toggle('product-selected', marked);
    const row = input.closest('.list-group-item');
    if (row) row.classList.toggle('product-selected', marked);
  });
}

function toggleProductSelection(id, checked) {
  const current = getSelectedIdsSet();
  const key = String(id);
  if (checked) current.add(key); else current.delete(key);
  state.selectedProductIds = Array.from(current);
  updateSelectedProductsUI();
  syncSelectionCheckboxes();
}

function clearSelectedProducts() {
  state.selectedProductIds = [];
  updateSelectedProductsUI();
  syncSelectionCheckboxes();
}

function setViewMode(mode) {
  const next = mode === 'list' ? 'list' : 'cards';
  if (state.viewMode === next) return;
  state.viewMode = next;
  updateViewToggleUI();
  save();
  renderCatalogo();
}

function updateViewToggleUI() {
  const toggle = document.getElementById('catalogViewToggle');
  if (!toggle) return;
  toggle.querySelectorAll('[data-view-mode]').forEach(btn => {
    const mode = btn.dataset.viewMode;
    const active = mode === state.viewMode;
    btn.classList.toggle('active', active);
    btn.classList.toggle('btn-secondary', active);
    btn.classList.toggle('btn-outline-secondary', !active);
  });
}

function buildProductCardItem(p, isSelected) {
  const wrapper = document.createElement('div');
  wrapper.className = 'col';
  wrapper.innerHTML = `
    <div class="card card-product border-0 h-100 position-relative" data-product-id="${p.id}">
      <div class="form-check position-absolute top-0 start-0 m-2">
        <input class="form-check-input product-select" type="checkbox" data-id="${p.id}">
      </div>
      <div class="image-container ratio ratio-4x3 rounded-top">
        <div class="image-skeleton shimmer"></div>
        <img data-src="/static/img/placeholder.jpg" alt="${p.nombre}" class="card-img-top product-image lazyload" style="cursor:pointer;">
      </div>
      <div class="card-body">
        <div class="text-center mb-1">
          <span class="badge badge-soft category-badge">${p.categoria || ''}</span>
        </div>
        <h6 class="card-title mb-0">${p.nombre}</h6>
        <div class="small text-secondary mt-1">SKU: ${p.sku || '-'} - Stock: ${numAR(p.stock)}</div>
        <div class="fw-bold fs-5 mt-2">${money(p.precio)}</div>
        <div class="d-flex mt-2 gap-2">
          <button class="btn btn-outline-secondary btn-sm btn-stock" data-id="${p.id}" data-name="${p.nombre}"><i class="bi bi-box-seam"></i> Stock</button>
          <button class="btn btn-primary btn-sm flex-fill btn-add"
                  data-id="${p.id}"
                  data-name="${p.nombre}"
                  data-precio="${Number(p.precio || 0)}"
                  data-unidad="${p.unidad || 'Un'}"
                  data-multiplo="${Number(p.multiplo || 1)}"
                  data-iva="${Number(p.iva || 21)}"
                  data-bs-toggle="modal"
                  data-bs-target="#quantityModalRetail">
            <i class="bi bi-cart-plus"></i> Agregar
          </button>
        </div>
      </div>
    </div>
  `;
  const card = wrapper.querySelector('.card-product');
  if (isSelected) card.classList.add('product-selected');
  const checkbox = wrapper.querySelector('.product-select');
  checkbox.checked = !!isSelected;
  // Evitar que el click en el checkbox burbujee al card (que abriría el modal)
  ['click','mousedown','mouseup'].forEach(evt => {
    checkbox.addEventListener(evt, (e) => { e.stopPropagation(); });
  });
  checkbox.addEventListener('change', (e) => {
    toggleProductSelection(p.id, e.target.checked);
  });
  const addBtn = wrapper.querySelector('.btn-add');
  addBtn.addEventListener('click', (ev) => {
    ev.stopPropagation();
    try { __lastQtyTrigger = addBtn; } catch(_) {}
    try { const m = document.getElementById('quantityModalRetail'); if (m) m.dataset.productId = String(p.id); } catch(_) {}
    if (!openQuantityModalByProductId(p.id)) { try { prepareQuantityModalFromButton(addBtn, p); } catch(_) {} }
      });
  const stockBtn = wrapper.querySelector('.btn-stock');
  stockBtn.addEventListener('click', (ev) => {
    ev.stopPropagation();
    openStockModal(p.id, p.nombre);
  });
  const img = wrapper.querySelector('.product-image');
  if (img) img.addEventListener('click', (ev) => {
    ev.stopPropagation();
    try { showImageModal(p.id); } catch(_) { /* fallback: detalles */ openProductDetails(p); }
  });
  // Permitir seleccionar texto sin abrir detalles; abrir detalles solo si no hubo selección ni clic en controles
  card.addEventListener('mousedown', function(){ this.dataset.isSelecting = 'false'; });
  card.addEventListener('mousemove', function(){ this.dataset.isSelecting = 'true'; });
  card.addEventListener('mouseup', (e) => {
    if (e.target.closest('button') || e.target.closest('.form-check') || e.target.closest('.product-image')) return;
    const hasSelection = (window.getSelection && window.getSelection().toString().length > 0);
    if (hasSelection || card.dataset.isSelecting === 'true') return;
    openProductDetails(p);
  });
  return wrapper;
}

function buildProductListItem(p, isSelected) {
  const item = document.createElement('div');
  item.className = 'list-group-item catalog-list-item';
  item.dataset.productId = String(p.id);
  item.innerHTML = `
    <div class="d-flex flex-column flex-lg-row gap-3 align-items-lg-center">
      <div class="d-flex align-items-start gap-3 flex-grow-1">
        <div class="pt-1">
          <div class="form-check m-0">
            <input class="form-check-input product-select" type="checkbox" data-id="${p.id}">
          </div>
        </div>
        <div>
          <div class="fw-semibold">${p.nombre}</div>
          <div class="small text-secondary mt-1">SKU: ${p.sku || '-'} - Stock: ${numAR(p.stock)}</div>
          <div class="small text-secondary">Categoria: ${p.categoria || 'Sin categoria'}</div>
          <div class="small text-secondary">Unidad: ${p.unidad || 'Un'} - Minimo: ${Number(p.multiplo || 1)}</div>
        </div>
      </div>
      <div class="d-flex align-items-center gap-2 ms-lg-auto">
        <span class="fw-bold fs-5">${money(p.precio)}</span>
        <button class="btn btn-outline-secondary btn-sm btn-stock" data-id="${p.id}" data-name="${p.nombre}"><i class="bi bi-box-seam"></i> Stock</button>
        <button class="btn btn-primary btn-sm btn-add"
                data-id="${p.id}"
                data-name="${p.nombre}"
                data-precio="${Number(p.precio || 0)}"
                data-unidad="${p.unidad || 'Un'}"
                data-multiplo="${Number(p.multiplo || 1)}"
                data-iva="${Number(p.iva || 21)}"
                data-bs-toggle="modal"
                data-bs-target="#quantityModalRetail">
          <i class="bi bi-cart-plus"></i> Agregar
        </button>
      </div>
    </div>
  `;
  if (isSelected) item.classList.add('product-selected');
  const checkbox = item.querySelector('.product-select');
  checkbox.checked = !!isSelected;
  ['click','mousedown','mouseup'].forEach(evt => {
    checkbox.addEventListener(evt, (e) => { e.stopPropagation(); });
  });
  checkbox.addEventListener('change', (e) => {
    toggleProductSelection(p.id, e.target.checked);
  });
  const addBtn = item.querySelector('.btn-add');
  addBtn.addEventListener('click', (ev) => {
    ev.stopPropagation();
    try { __lastQtyTrigger = addBtn; } catch(_) {}
    try { const m = document.getElementById('quantityModalRetail'); if (m) m.dataset.productId = String(p.id); } catch(_) {}
    if (!openQuantityModalByProductId(p.id)) { try { prepareQuantityModalFromButton(addBtn, p); } catch(_) {} }
      });
  const stockBtn = item.querySelector('.btn-stock');
  stockBtn.addEventListener('click', (ev) => {
    ev.stopPropagation();
    openStockModal(p.id, p.nombre);
  });
  item.addEventListener('mousedown', function(){ this.dataset.isSelecting = 'false'; });
  item.addEventListener('mousemove', function(){ this.dataset.isSelecting = 'true'; });
  item.addEventListener('mouseup', (ev) => {
    if (ev.target.closest('button') || ev.target.closest('.form-check')) return;
    const hasSelection = (window.getSelection && window.getSelection().toString().length > 0);
    if (hasSelection || item.dataset.isSelecting === 'true') return;
    openProductDetails(p);
  });
  return item;
}

function getProductById(id) {
  const key = String(id);
  return (state.productos || []).find(p => String(p.id) === key);
}

function openQuantityModalByProductId(productId){
  const prod = getProductById(productId);
  if (!prod) return false;
  const payload = {
    id: prod.id,
    nombre: prod.nombre,
    precio: Number(prod.precio || 0),
    multiplo: Number(prod.multiplo || 1),
    unidad: prod.unidad || 'Un',
    iva: Number(prod.iva || 21)
  };
  try { showQuantityModalRetail(payload); return true; } catch(_) { return false; }
}
function openMultiQuantityModal() {
  pruneSelectedProducts();
  const listEl = document.getElementById('multiQuantityList');
  const emptyEl = document.getElementById('multiQuantityEmpty');
  const modalEl = document.getElementById('multiQuantityModalRetail');
  if (!listEl || !modalEl) return;
  listEl.innerHTML = '';
  const ids = Array.from(getSelectedIdsSet());
  if (ids.length < 2) {
    updateSelectedProductsUI();
    return;
  }
  const products = ids.map(id => getProductById(id)).filter(Boolean);
  if (!products.length) {
    if (emptyEl) emptyEl.classList.remove('d-none');
    document.getElementById('btnMultiQtyAddRetail')?.setAttribute('disabled', 'disabled');
  } else {
    emptyEl?.classList.add('d-none');
    products.forEach(p => listEl.appendChild(buildMultiQuantityRow(p)));
    document.getElementById('btnMultiQtyAddRetail')?.removeAttribute('disabled');
  }
  updateMultiQuantitySummary();
  try {
    if (window.bootstrap && window.bootstrap.Modal) {
      window.bootstrap.Modal.getOrCreateInstance(modalEl).show();
    } else if (window.openModalById) {
      window.openModalById('multiQuantityModalRetail');
    } else {
      modalEl.classList.add('show');
      modalEl.style.display = 'block';
    }
  } catch (_) {
    modalEl.classList.add('show');
    modalEl.style.display = 'block';
  }
}

function buildMultiQuantityRow(product) {
  const row = document.createElement('div');
  row.className = 'card border-0 shadow-sm';
  row.dataset.productId = String(product.id);
  row.dataset.multiplo = Number(product.multiplo || 1);
  row.dataset.unidad = product.unidad || 'Un';
  row.dataset.precio = Number(product.precio || 0);
  row.dataset.nombre = product.nombre || '';
  row.dataset.iva = Number(product.iva || 21);
  row.innerHTML = `
    <div class="card-body">
      <div class="d-flex flex-column flex-lg-row gap-3 align-items-lg-center">
        <div class="flex-grow-1">
          <div class="fw-semibold">${product.nombre}</div>
          <div class="small text-secondary mt-1">SKU: ${product.sku || '-'} - Unidad: ${product.unidad || 'Un'} - Minimo: ${Number(product.multiplo || 1)}</div>
          <div class="small text-secondary">Precio unitario: ${money(product.precio)}</div>
        </div>
        <div class="d-flex align-items-center gap-2">
          <div class="input-group input-group-sm multi-qty-group">
            <button class="btn btn-outline-secondary multi-dec" type="button"><i class="bi bi-dash"></i></button>
            <input type="number" class="form-control text-center multi-qty-input" min="${Number(product.multiplo || 1)}" step="${Number(product.multiplo || 1).toFixed(2)}">
            <span class="input-group-text">${product.unidad || 'Un'}</span>
            <button class="btn btn-outline-secondary multi-inc" type="button"><i class="bi bi-plus"></i></button>
          </div>
        </div>
        <div class="text-end">
          <div class="fw-semibold multi-total">${money(product.precio || 0)}</div>
          <div class="small text-secondary multi-cajas"></div>
        </div>
      </div>
    </div>
  `;
  const applyChange = (value) => {
    setMultiRowQuantity(row, value);
    updateMultiQuantitySummary();
  };
  setMultiRowQuantity(row, Number(product.multiplo || 1));
  const decBtn = row.querySelector('.multi-dec');
  const incBtn = row.querySelector('.multi-inc');
  const input = row.querySelector('.multi-qty-input');
  if (decBtn) decBtn.addEventListener('click', (ev) => {
    ev.preventDefault();
    const step = Number(row.dataset.multiplo) || 1;
    const current = Number(row.dataset.cantidad) || step;
    applyChange(Math.max(step, current - step));
  });
  if (incBtn) incBtn.addEventListener('click', (ev) => {
    ev.preventDefault();
    const step = Number(row.dataset.multiplo) || 1;
    const current = Number(row.dataset.cantidad) || step;
    applyChange(current + step);
  });
  if (input) {
    const onBlur = () => applyChange(Number(input.value));
    input.addEventListener('change', onBlur);
    input.addEventListener('blur', onBlur);
  }
  return row;
}

function setMultiRowQuantity(row, qty) {
  const multiplo = Number(row.dataset.multiplo) || 1;
  const unidad = row.dataset.unidad || 'Un';
  const precio = Number(row.dataset.precio) || 0;
  let value = validarCantidadRetail(multiplo, qty);
  if (!isFinite(value) || value <= 0) value = multiplo;
  if (value < multiplo) value = multiplo;
  row.dataset.cantidad = String(value);
  const input = row.querySelector('.multi-qty-input');
  if (input) {
    input.value = isUnidadM2(unidad) ? Number(value).toFixed(2) : value;
    input.min = multiplo;
    input.step = Number(multiplo).toFixed(2);
  }
  const totalEl = row.querySelector('.multi-total');
  if (totalEl) totalEl.textContent = money(precio * value);
  const cajasEl = row.querySelector('.multi-cajas');
  if (cajasEl) cajasEl.textContent = calcCajasRetail(value, multiplo, unidad) || '';
}

function updateMultiQuantitySummary() {
  const rows = Array.from(document.querySelectorAll('#multiQuantityList .card'));
  let totalAmount = 0;
  let withQuantity = 0;
  rows.forEach(row => {
    const qty = Number(row.dataset.cantidad) || 0;
    const price = Number(row.dataset.precio) || 0;
    if (qty > 0) withQuantity += 1;
    totalAmount += price * qty;
  });
  const summary = document.getElementById('multiQuantitySummary');
  if (summary) {
    summary.textContent = withQuantity ? `${withQuantity} ${withQuantity === 1 ? 'producto' : 'productos'} | Total estimado: ${money(totalAmount)}` : '';
  }
  const btn = document.getElementById('btnMultiQtyAddRetail');
  if (btn) btn.disabled = !withQuantity;
}

function confirmMultiQuantityAdd() {
  const rows = Array.from(document.querySelectorAll('#multiQuantityList .card'));
  if (!rows.length) return;
  rows.forEach(row => {
    const qty = Number(row.dataset.cantidad) || 0;
    if (qty <= 0) return;
    const product = getProductById(row.dataset.productId);
    if (!product) return;
    const payload = {
      id: product.id,
      nombre: product.nombre,
      precio: Number(product.precio || row.dataset.precio || 0),
      iva: Number(product.iva || row.dataset.iva || 21),
      unidad: product.unidad || row.dataset.unidad || 'Un',
      multiplo: Number(product.multiplo || row.dataset.multiplo || 1)
    };
    addOrUpdateCartItem(payload, qty);
  });
  renderCarrito();
  save();
  saveCartRemote();
  clearSelectedProducts();
  const modalEl = document.getElementById('multiQuantityModalRetail');
  if (modalEl) {
    try {
      if (window.bootstrap && window.bootstrap.Modal) {
        window.bootstrap.Modal.getOrCreateInstance(modalEl).hide();
      } else {
        modalEl.classList.remove('show');
        modalEl.style.display = 'none';
      }
    } catch (_) {
      modalEl.classList.remove('show');
      modalEl.style.display = 'none';
    }
  }
  const listEl = document.getElementById('multiQuantityList');
  if (listEl) listEl.innerHTML = '';
}


function applyFiltersAndSort(arr){
  let productos = arr;
  // Búsqueda normalizada (acentos/ñ ? n)
  const qn = normalizeText(state.filtros.q || '');
  if (qn) {
    const tokens = qn.split(/\s+/).filter(Boolean);
    productos = productos.filter(p => {
      const nNombre = normalizeText(p.nombre || '');
      const nSku = normalizeText(p.sku || '');
      const nId = normalizeText(String(p.id || ''));
      const nCat = normalizeText(p.categoria || '');
      const nBarcode = normalizeText(p.barcode || p.codigo_barras || '');
      const nBrand = normalizeText(p.marca || p.brand || '');
      const nCov = normalizeText(p.grupo_cobertura || '');
      const nDesc = normalizeText(p.descripcion || p.descripcion_corta || p.desc || '');
      const nUnidad = normalizeText(p.unidad || p.unidad_medida || '');
      const haystackLong = [nNombre, nSku, nCat, nBrand, nCov, nDesc, nUnidad].join(' ');
      const haystackShort = [nNombre, nSku, nDesc].join(' ');
      return tokens.every(t => {
        const hasLetters = /[a-z]/.test(t);
        const onlyDigits = /^[0-9]+$/.test(t);
        if (!hasLetters && onlyDigits) {
          // Numeric tokens: short => name/SKU/desc; long (>=4) may match IDs/barcodes too
          if (t.length >= 4) return (haystackShort + ' ' + nId + ' ' + nBarcode).includes(t);
          return haystackShort.includes(t);
        }
        if (hasLetters && t.length <= 3) {
          // Very short alpha tokens (e.g., 'ace'): restrict to name/SKU/desc to reduce noise
          return haystackShort.includes(t);
        }
        // Longer tokens: allow broader fields
        return haystackLong.includes(t);
      });
    });
  }if (state.filtros.categoria) {
    productos = productos.filter(p => p.categoria === state.filtros.categoria);
  }
  if (state.filtros.coverage) productos = productos.filter(p => normalizeText(p.grupo_cobertura||'') === state.filtros.coverage);
  // Excluir categorías especiales (palabras en nombre/SKU) similar a scripts.js
  if (state.filtros.excludeSpecial) {
    const excludeWords = ["outlet", "outle", "2da", "saldo", "lote", "@", "//", "pedido", "outl"];
    productos = productos.filter(p => {
      const name = normalizeText(p.nombre || '');
      const sku  = normalizeText(p.sku || '');
      return !excludeWords.some(w => name.includes(w) || sku.includes(w) || name.startsWith(w) || name.endsWith(w));
    });
  }
  if (state.filtros.minPrice != null) productos = productos.filter(p => Number(p.precio||0) >= state.filtros.minPrice);
  if (state.filtros.maxPrice != null) productos = productos.filter(p => Number(p.precio||0) <= state.filtros.maxPrice);
  productos = productos.filter(p => {
    const s = Number(p.stock||0);
    if (s > 0 && state.filtros.stockPos) return true;
    if (s === 0 && state.filtros.stockZero) return true;
    if (s < 0 && state.filtros.stockNeg) return true;
    return false;
  });
  // orden
  switch (state.filtros.orden) {
    case "precio_asc": productos.sort((a, b) => a.precio - b.precio); break;
    case "precio_desc": productos.sort((a, b) => b.precio - a.precio); break;
    case "nombre_asc":
    case "alfabetico": productos.sort((a, b) => (a.nombre||'').localeCompare(b.nombre||'')); break;
    default: /* relevancia */ break;
  }
  return productos;
}

function renderPagination(total, pages){
  const el = document.getElementById('paginationRetail');
  if (!el) return;
  el.innerHTML = '';
  if (pages <= 1) return;
  const mkBtn = (label, page, disabled=false, active=false)=>{
    const btn = document.createElement('button');
    btn.className = `btn btn-sm ${active? 'btn-primary':'btn-outline-secondary'}`;
    btn.textContent = label;
    btn.disabled = disabled;
    btn.addEventListener('click', ()=>{ state.currentPage = page; renderCatalogo(); });
    return btn;
  };
  const group = document.createElement('div');
  group.className = 'btn-group';
  group.appendChild(mkBtn('Â«', 1, state.currentPage===1));
  group.appendChild(mkBtn('â€¹', Math.max(1, state.currentPage-1), state.currentPage===1));
  for (let p = 1; p <= pages; p++){
    group.appendChild(mkBtn(String(p), p, false, p===state.currentPage));
  }
  group.appendChild(mkBtn('â€º', Math.min(pages, state.currentPage+1), state.currentPage===pages));
  group.appendChild(mkBtn('Â»', pages, state.currentPage===pages));
  el.appendChild(group);
}

// ========================== Chips de filtros activos ==========================
function renderActiveFiltersChips(){
  const wrap = document.getElementById("activeFiltersChips");
  if (!wrap) return;
  const f = state.filtros || {};
  const chips = [];
  const addChip = (key, label, onClear) => {
    const div = document.createElement("div");
    div.className = "filter-chip";
    div.innerHTML = `<span>${label}</span><button type="button" class="btn-clear" aria-label="Quitar"><i class="bi bi-x"></i></button>`;
    div.querySelector(".btn-clear").addEventListener("click", (e)=>{ e.preventDefault(); onClear(); renderCatalogo(); });
    chips.push(div);
  };
  if (f.q) addChip("q", `Buscar: "${f.q}"`, ()=>{ f.q=""; const el=document.getElementById("inputBuscar"); if(el){ el.value=""; } });
  if (f.categoria){
    const sel = document.getElementById("selectCategoria");
    const text = sel ? (sel.options[sel.selectedIndex]?.text || f.categoria) : f.categoria;
    addChip("categoria", `Categoría: ${text}`, ()=>{ f.categoria=""; const el=document.getElementById("selectCategoria"); if(el){ el.value=""; } });
  }
  if (f.coverage){
    const sel = document.getElementById("coverageGroupFilterRetail");
    const text = sel ? (sel.options[sel.selectedIndex]?.text || f.coverage) : f.coverage;
    addChip("coverage", `Cobertura: ${text}`, ()=>{ f.coverage=""; const el=document.getElementById("coverageGroupFilterRetail"); if(el){ el.value=""; } });
  }
  if (f.minPrice != null) addChip("minPrice", `Precio = ${Number(f.minPrice).toFixed(2)}`, ()=>{ f.minPrice=null; const el=document.getElementById("minPriceRetail"); if(el){ el.value=""; } });
  if (f.maxPrice != null) addChip("maxPrice", `Precio = ${Number(f.maxPrice).toFixed(2)}`, ()=>{ f.maxPrice=null; const el=document.getElementById("maxPriceRetail"); if(el){ el.value=""; } });
  if (!(f.stockPos && f.stockZero && f.stockNeg)){
    const parts = []; if (f.stockPos) parts.push("+"); if (f.stockZero) parts.push("0"); if (f.stockNeg) parts.push("-");
    addChip("stock", `Stock: ${parts.join("/")}`, ()=>{ f.stockPos = f.stockZero = f.stockNeg = true; ["stockPos","stockZero","stockNeg"].forEach(id=>{ const el=document.getElementById(id); if(el){ el.checked=true; } }); });
  }
  if (f.excludeSpecial) {
    addChip("excludeSpecial", "Sin Outlet/Saldo/2da/Lote", ()=>{ f.excludeSpecial=false; const el=document.getElementById('excludeSpecialRetail'); if(el){ el.checked=false; } });
  }
  if (f.store){ addChip("store", `Sucursal: ${f.store}`, ()=>{}); }
  wrap.innerHTML="";
  chips.forEach(c => wrap.appendChild(c));
}

// === Imagen modal ===
let modalImages = [];
let modalIndex = 0;
function showImageModal(productId, initialIndex){
  findAvailableImages(productId).then(images => {
    modalImages = images.length? images: ['/static/img/default.jpg'];
    modalIndex = (typeof initialIndex === 'number' && initialIndex >= 0 && initialIndex < modalImages.length) ? initialIndex : 0;
    const img = document.getElementById('modalImage');
    if (!img) return;
    img.src = modalImages[0];
    const imgModalEl = document.getElementById('imageModal');
    if (imgModalEl) {
      // Mostrar modal de imagen sin afectar al modal de detalles (no reabrir al cerrar)
      const modal = bootstrap.Modal.getOrCreateInstance(imgModalEl);
      modal.show();
    }
  });
}

// Normalizar botones de navegación del modal de imagen (íconos y clases)
try {
  const _prev = document.getElementById('imgPrev');
  const _next = document.getElementById('imgNext');
  if (_prev) { _prev.classList.add('nav-btn', 'rounded-circle'); _prev.innerHTML = '<i class="bi bi-chevron-left"></i>'; }
  if (_next) { _next.classList.add('nav-btn', 'rounded-circle'); _next.innerHTML = '<i class="bi bi-chevron-right"></i>'; }
} catch(_) {}

document.getElementById('imgPrev')?.addEventListener('click', ()=>{
  if (!modalImages.length) return;
  modalIndex = (modalIndex - 1 + modalImages.length) % modalImages.length;
  document.getElementById('modalImage').src = modalImages[modalIndex];
});
document.getElementById('imgNext')?.addEventListener('click', ()=>{
  if (!modalImages.length) return;
  modalIndex = (modalIndex + 1) % modalImages.length;
  document.getElementById('modalImage').src = modalImages[modalIndex];
});

// Compact pagination override: limit visible buttons and add ellipsis
function renderPagination(total, pages){
  const el = document.getElementById('paginationRetail');
  if (!el) return;
  el.innerHTML = '';
  if (pages <= 1) return;

  const mkBtn = (label, page, disabled=false, active=false)=>{
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `btn btn-sm ${active? 'btn-primary':'btn-outline-secondary'}`;
    btn.textContent = label;
    btn.disabled = disabled;
    btn.addEventListener('click', ()=>{ state.currentPage = page; renderCatalogo(); });
    return btn;
  };
  const mkDots = ()=>{ const s=document.createElement('span'); s.className='btn btn-sm btn-outline-secondary disabled'; s.textContent='...'; return s; };

  const group = document.createElement('div');
  group.className = 'btn-group flex-wrap';

  const cur = Math.max(1, Math.min(state.currentPage||1, pages));
  const maxButtons = 9; // total approx. including edges (window will be smaller)
  const windowSize = Math.max(3, maxButtons - 4); // leave room for first/last
  let start = Math.max(1, cur - Math.floor(windowSize/2));
  let end = Math.min(pages, start + windowSize - 1);
  if (end - start + 1 < windowSize) start = Math.max(1, end - windowSize + 1);

  // First/Prev
  group.appendChild(mkBtn('<<', 1, cur===1));
  group.appendChild(mkBtn('<', Math.max(1, cur-1), cur===1));

  // Left edge + dots
  if (start > 1) {
    group.appendChild(mkBtn('1', 1, false, cur===1));
    if (start > 2) group.appendChild(mkDots());
  }

  for (let p = start; p <= end; p++) group.appendChild(mkBtn(String(p), p, false, p===cur));

  if (end < pages) {
    if (end < pages-1) group.appendChild(mkDots());
    group.appendChild(mkBtn(String(pages), pages, false, cur===pages));
  }

  // Next/Last
  group.appendChild(mkBtn('>', Math.min(pages, cur+1), cur===pages));
  group.appendChild(mkBtn('>>', pages, cur===pages));

  el.appendChild(group);
}

async function findAvailableImages(productId){
  // Probar varias posiciones de imagen (1..5) y respetar el índice para el caché
  const indices = [1,2,3,4,5];
  const results = await Promise.all(
    indices.map(i => {
      const url = getImageUrl(productId, i);
      return imageExists(url, productId, i).then(exists => exists ? url : null);
    })
  );
  return results.filter(Boolean);
}

// === Stock modal ===
async function openStockModal(productId, name){
  const store = state.filtros.store || '';
  try{
    const resp = await fetch(`/api/stock/${productId}/${store}`);
    const data = await resp.json();
    const tbody = document.getElementById('stockModalBody');
  document.getElementById('stockProdTitle').textContent = `${productId} — ${name}`;
    tbody.innerHTML = '';
    const rows = Array.isArray(data)? data: [];
    let sumVenta = 0, sumEntrega = 0, sumComp = 0;
    rows.forEach(r => {
      const venta = Number(r.disponible_venta ?? r.stock_venta ?? r.disponible ?? 0) || 0;
      const entrega = Number(r.disponible_entrega ?? r.disponible_ent ?? 0) || 0;
      const comp = Number(r.comprometido ?? r.reservado ?? 0) || 0;
      sumVenta += venta; sumEntrega += entrega; sumComp += comp;
      // Mostrar el identificador de almacén de D365
      const nombreAlmacen = r.almacen_365 || r.almacen || r.almacen_nombre || r.warehouse || r.Warehouse || r.store || '-';
      const tr = document.createElement('tr');
      tr.innerHTML = `<td>${nombreAlmacen}</td><td>${numAR(venta)}</td><td>${numAR(entrega)}</td><td>${numAR(comp)}</td>`;
      tbody.appendChild(tr);
    });
    document.getElementById('totalVentaRetail').textContent = numAR(sumVenta);
    document.getElementById('totalEntregaRetail').textContent = numAR(sumEntrega);
    document.getElementById('totalCompRetail').textContent = numAR(sumComp);
    const stockModalEl = document.getElementById('stockModalRetail');
    if (stockModalEl) {
      bootstrap.Modal.getOrCreateInstance(stockModalEl).show();
    }
  }catch(e){ console.error(e); toast('No se pudo cargar stock'); }
}

function numAR(n){ return Number(n||0).toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }

// === Product details modal ===
function openProductDetails(p){
try{ document.getElementById('productDetailsTitle').textContent = (p && (p.nombre || p.productName)) || 'Producto'; }catch(e){}
try{ document.getElementById('productDetailsSku').textContent = (p && (p.id || p.numero_producto)) || '-'; }catch(e){}
try{ document.getElementById('productDetailsCat').textContent = (p && (p.categoria || p.categoria_producto)) || '-'; }catch(e){}
try{ document.getElementById('productDetailsCov').textContent = (p && p.grupo_cobertura) || '-'; }catch(e){}
try{
var priceVal = (p && p.precio);
document.getElementById('productDetailsPrice').textContent =
(typeof priceVal === 'number')
? priceVal.toLocaleString('es-AR',{style:'currency',currency:'ARS'})
: (priceVal || '-');
}catch(e){}
try{
var stockEl = document.getElementById('productDetailsStock');
if (stockEl){
var n = Number(p && p.stock);
if (isFinite(n)) {
stockEl.textContent = String(n);
stockEl.className = 'badge rounded-pill ' + (n>0 ? 'bg-success-subtle text-success-emphasis' : 'bg-danger-subtle text-danger-emphasis');
} else {
stockEl.textContent = String((p && p.stock) != null ? p.stock : '-');
}
}
}catch(e){}
try{
var pid = p && (p.id || p.numero_producto);
// Construir galería de imágenes
let detailsImages = [];
let detailsIndex = 0;
const mainImg = document.getElementById('productDetailsImage');
const thumbsWrap = document.getElementById('productDetailsThumbs');
const btnPrev = document.getElementById('pdImgPrev');
const btnNext = document.getElementById('pdImgNext');

function renderThumbs(){
  if (!thumbsWrap) return;
  thumbsWrap.innerHTML = '';
  detailsImages.forEach(function(src, idx){
    const t = document.createElement('img');
    t.src = src;
    if (idx === detailsIndex) t.classList.add('active');
    t.addEventListener('click', function(){ detailsIndex = idx; updateMain(); });
    thumbsWrap.appendChild(t);
  });
}
function updateMain(){
  if (mainImg) mainImg.src = detailsImages[detailsIndex] || '/static/img/default.jpg';
  if (thumbsWrap){
    const imgs = thumbsWrap.querySelectorAll('img');
    imgs.forEach((im, i)=>{ if (i===detailsIndex) im.classList.add('active'); else im.classList.remove('active'); });
  }
}
function bindNav(){
  if (btnPrev) btnPrev.onclick = function(){ if (!detailsImages.length) return; detailsIndex = (detailsIndex - 1 + detailsImages.length) % detailsImages.length; updateMain(); };
  if (btnNext) btnNext.onclick = function(){ if (!detailsImages.length) return; detailsIndex = (detailsIndex + 1) % detailsImages.length; updateMain(); };
}

// Zoom con seguimiento del cursor
try {
  const zoomWrap = mainImg?.closest('.image-zoom');
  if (zoomWrap && mainImg) {
    zoomWrap.onmousemove = function(ev){
      // Sólo ajustar el origen de zoom cuando el puntero está sobre la imagen
      if (ev.target !== mainImg) return;
      const rect = zoomWrap.getBoundingClientRect();
      const x = ((ev.clientX - rect.left) / rect.width) * 100;
      const y = ((ev.clientY - rect.top) / rect.height) * 100;
      mainImg.style.transformOrigin = `${x}% ${y}%`;
    };
    zoomWrap.onmouseleave = function(){ mainImg.style.transformOrigin = 'center center'; };
  // Click para abrir modal de imágenes a pantalla completa, respetando el índice actual
  mainImg.onclick = function(){ try { if (pid) showImageModal(pid, detailsIndex); } catch(_){} };
  }
} catch(_){}

// Obtener imágenes disponibles (o fallback a una sola)
if (typeof findAvailableImages === 'function' && pid){
  findAvailableImages(pid).then(function(imgs){
    detailsImages = (Array.isArray(imgs) && imgs.length) ? imgs : ['/static/img/default.jpg'];
    detailsIndex = 0;
    bindNav();
    renderThumbs();
    updateMain();
  }).catch(function(){
    detailsImages = ['/static/img/default.jpg'];
    detailsIndex = 0;
    bindNav();
    renderThumbs();
    updateMain();
  });
} else {
  // Fallback a una sola imagen via obtenerImagenProducto
  var prom = (typeof obtenerImagenProducto === 'function' ? obtenerImagenProducto(pid) : null) || Promise.resolve('/static/img/default.jpg');
  prom.then(function(url){ detailsImages = [url||'/static/img/default.jpg']; detailsIndex=0; bindNav(); renderThumbs(); updateMain(); }).catch(function(){ detailsImages=['/static/img/default.jpg']; detailsIndex=0; bindNav(); renderThumbs(); updateMain(); });
}
}catch(e){}

var descEl = document.getElementById('productDetailsDesc');
var attrsWrap= document.getElementById('productDetailsAttrsGroups');
if (descEl) descEl.textContent = 'Cargando...';
if (attrsWrap) attrsWrap.innerHTML = '';

function doRender(data){
try{
var attrs = Array.isArray(data && data.attributes) ? data.attributes : (Array.isArray(data) ? data : []);
var descAttr = attrs.find(function(a){
var k = _norm(a && (a.AttributeName || a.name));
return (k === 'descripcion' || k === 'descripcion corta' || k === 'descripcion_larga');
});
var descText = String((descAttr && (descAttr.AttributeValue || descAttr.value)) || (p && (p.descripcion || p.description)) || '').trim();
if (descEl) descEl.textContent = descText || 'Sin descripcion.';
renderAttributesGroupedDynamic(attrs);
} catch(e){
if (descEl && (!descEl.textContent || descEl.textContent === 'Cargando...')) descEl.textContent = 'Sin descripcion.';
}
}

var pid2 = p && (p.id || p.numero_producto);
if (pid2){
fetch('/producto/atributos/' + encodeURIComponent(pid2), { headers: { 'X-Requested-With':'XMLHttpRequest' } })
.then(function(r){ return r.ok ? r.json() : null; })
.then(function(data){ doRender(data); })
.catch(function(){ doRender([]); });
} else {
doRender([]);
}

var detailsEl = document.getElementById('productDetailsModal');
if (detailsEl){
try {
if (window.bootstrap && window.bootstrap.Modal) window.bootstrap.Modal.getOrCreateInstance(detailsEl).show();
else { detailsEl.style.display = 'block'; detailsEl.classList.add('show'); }
} catch(e){}
}

// Botón "Agregar al Carrito" dentro del modal de detalles
try{
  var btnAdd = document.getElementById('btnAddFromDetails');
  if (btnAdd){
    var toAdd = {
      id: (p && (p.id || p.numero_producto || p.productId)),
      nombre: (p && (p.nombre || p.productName || p.nombre_producto)) || 'Producto',
      precio: (typeof (p && p.precio) === 'number' && isFinite(p.precio)) ? p.precio : (function(){ try { return parseMoneyString(p?.precio ?? p?.precio_final_con_descuento ?? p?.precio_final_con_iva); } catch(_) { return 0; } })(),
      multiplo: Number(p && (p.multiplo || 1)) || 1,
      unidad: (p && (p.unidad || p.unidad_medida)) || 'Un',
      iva: Number(p && (p.iva || 21)) || 21
    };
    btnAdd.onclick = function(){
      try { if (window.bootstrap && window.bootstrap.Modal) window.bootstrap.Modal.getOrCreateInstance(detailsEl).hide(); else { detailsEl.classList.remove('show'); detailsEl.style.display='none'; } } catch(_){ }
      try { showQuantityModalRetail(toAdd); }
      catch(__){
        try {
          var fakeBtn = { dataset: { id: toAdd.id, name: toAdd.nombre, precio: toAdd.precio, multiplo: toAdd.multiplo, unidad: toAdd.unidad, iva: toAdd.iva } };
          prepareQuantityModalFromButton(fakeBtn, toAdd);
          if (window.openModalById) window.openModalById('quantityModalRetail')
        } catch(___){ }
      }
    };
  }
} catch(_){ }
}

async function buscarPorBarcodeAPI(code) {
  if (!code) return;
  try {
    const url = `/api/productos/by_code?code=${encodeURIComponent(code)}`;
    const resp = await fetch(url);
    if (!resp.ok) throw new Error('Producto no encontrado');
    const arr = await resp.json();
    const it = normalizeProduct(arr[0]);
  // inyectar si no está en catálogo para futuro render
    if (!state.productos.find(p => p.id === it.id)) state.productos.unshift(it);
    addToCart(it.id, 1);
    saveCartRemote();
    const offEl = document.getElementById('offCarrito');
    if (offEl) bootstrap.Offcanvas.getOrCreateInstance(offEl).show();
  } catch (e) {
    console.warn(e);
  toast("No se encontró producto para ese código.");
  }
}

// ========================== Carrito ==========================
function addToCart(id, cantidad = 1) {
  const p = state.productos.find(x => x.id === id);
  if (!p) return;

  const existing = state.carrito.items.find(x => x.id === id);
  if (existing) {
    existing.cantidad = clamp(existing.cantidad + cantidad, 0, 9999);
  } else {
    state.carrito.items.push({
      id: p.id, nombre: p.nombre, precio: p.precio, iva: p.iva,
      cantidad: cantidad, pesoKg: p.pesoKg, unidad: p.unidad, multiplo: p.multiplo
    });
  }
  renderCarrito();
  save();
  saveCartRemote();
}

function removeFromCart(id) {
  state.carrito.items = state.carrito.items.filter(x => x.id !== id);
  renderCarrito();
  save();
  saveCartRemote();
}

function setCantidad(id, cant) {
  const it = state.carrito.items.find(x => x.id === id);
  if (!it) return;
  const raw = Number(cant || 0);
  const valid = validarCantidadRetail(Number(it.multiplo||1), raw);
  it.cantidad = clamp(valid, 0, 999999);
  renderCarrito();
  save();
  saveCartRemote();
}

function calcularTotales() {
  const { items, descPorcentaje, descMonto, logistica } = state.carrito;

  let subtotal = 0, impuestos = 0, peso = 0, unidades = 0;

  items.forEach(it => {
    const neto = it.precio * it.cantidad;
    const ivaMonto = neto * (it.iva / 100);
    subtotal += neto;
    impuestos += ivaMonto;
    peso += (it.pesoKg || 0) * it.cantidad;
    unidades += it.cantidad;
  });

  // descuentos
  const descPorcMonto = subtotal * (Number(descPorcentaje) / 100);
  const descuentos = Number(descMonto || 0) + descPorcMonto;

  // logÃ­stica
  const costoEnvio = Number(logistica?.costo || 0);

  const total = Math.max(0, subtotal - descuentos + impuestos + costoEnvio);

  return { subtotal, descuentos, impuestos, costoEnvio, total, peso, unidades };
}

function renderCarrito() {
  // lista
  const list = $("#listCarrito");
  list.innerHTML = "";

  if (!state.carrito.items.length) {
    list.innerHTML = `<div class="list-group-item">No hay productos en el carrito.</div>`;
  } else {
    state.carrito.items.forEach(it => {
      const li = document.createElement("div");
      li.className = "list-group-item d-flex justify-content-between align-items-start";
      const qtyValue = isUnidadM2(it.unidad) ? Number(it.cantidad||0).toFixed(2) : Number(it.cantidad||0);
      li.innerHTML = `
        <div class="me-2">
          <div class="fw-medium">${it.nombre}</div>
          <div class="small text-secondary">IVA ${it.iva}% · ${money(it.precio)} · ${it.unidad}${(calcCajasRetail(it.cantidad, it.multiplo, it.unidad) ? ' · ' + calcCajasRetail(it.cantidad, it.multiplo, it.unidad) : '')}</div>
          <div class="d-flex align-items-center gap-2 mt-1">
            <input type="number" class="form-control form-control-sm" value="${qtyValue}" min="0" step="${it.multiplo||1}" style="width: 90px">
            <span class="small">${money(it.precio * it.cantidad)}</span>
          </div>
        </div>
        <div class="actions">
          <button class="btn btn-outline-danger btn-sm"><i class="bi bi-trash"></i></button>
        </div>
      `;
      list.appendChild(li);

      const [inputCant, btnDel] = li.querySelectorAll("input,button");
      inputCant.addEventListener("change", (e) => setCantidad(it.id, e.target.value));
      btnDel.addEventListener("click", () => removeFromCart(it.id));
    });
  }

  // Datos del cliente en panel
  try {
    const c = state.carrito?.cliente || null;
    if (c) {
      document.getElementById('lblCliente').textContent = c.nombre || c.nombre_cliente || 'Consumidor final';
      const docEl = document.getElementById('lblClienteDoc');
      const conEl = document.getElementById('lblClienteContacto');
      const dirEl = document.getElementById('lblClienteDireccion');
      if (docEl) docEl.textContent = (c.numero_cliente ? `Código: ${c.numero_cliente}` : '') + (c.nif ? `  •  ${c.nif}` : '');
      if (conEl) conEl.textContent = [c.email, c.telefono].filter(Boolean).join(' · ');
      if (dirEl) dirEl.textContent = c.direccion_completa || '';
    } else {
      // ===== LIMPIAR DATOS DEL CLIENTE CUANDO NO HAY CLIENTE SELECCIONADO =====
      document.getElementById('lblCliente').textContent = 'Consumidor final';
      const docEl = document.getElementById('lblClienteDoc');
      const conEl = document.getElementById('lblClienteContacto');
      const dirEl = document.getElementById('lblClienteDireccion');
      if (docEl) docEl.textContent = '';
      if (conEl) conEl.textContent = '';
      if (dirEl) dirEl.textContent = '';
      
      console.log('?? Datos del cliente limpiados de la UI');
    }
  } catch(_){}
  const presupuestoInfoEl = document.getElementById('lblPresupuestoInfo');
  if (presupuestoInfoEl) {
    if (state.carrito.quotation_id) {
      const labelType = state.carrito.type === 'd365' ? 'D365' : 'Local';
      presupuestoInfoEl.textContent = 'Presupuesto: ' + state.carrito.quotation_id + ' (' + (state.carrito.type === 'd365' ? 'D365' : 'Local') + ')';
    } else {
      presupuestoInfoEl.textContent = 'Nuevo presupuesto';
    }
  }
  // totales
  const t = calcularTotales();
  $("#totSubtotal").textContent = money(t.subtotal);
  $("#totDescuentos").textContent = money(t.descuentos);
  $("#totImpuestos").textContent = money(t.impuestos);
  $("#totTotal").textContent = money(t.total);
  $("#totPeso").textContent = `${(t.peso || 0).toFixed(2)} kg / ${t.unidades}`;
  try { const bc = document.getElementById('badgeCount'); if (bc) bc.textContent = state.carrito.items.reduce((a,b)=> a + b.cantidad, 0); } catch(_){}

  // actualizar simulador
  $("#simTotal").textContent = money(t.total);
  actualizarRestanteSimulador();
  // Persistencia remota
  saveCartRemote();
}

// ========================== Descuentos ==========================
function aplicarDescuento() {
  const p = Number($("#descPorcentaje").value || 0);
  const m = Number($("#descMonto").value || 0);
  state.carrito.descPorcentaje = clamp(p, 0, 100);
  state.carrito.descMonto = Math.max(0, m);
  state.carrito.descMotivo = $("#descMotivo").value.trim();
  renderCarrito();
  save();
  {
    const el = document.getElementById('modalDescuentos');
    if (el) {
      try {
        if (window.bootstrap && window.bootstrap.Modal) window.bootstrap.Modal.getOrCreateInstance(el).hide();
        else if (window.__modalHideFallback) window.__modalHideFallback(el);
        else { el.classList.remove('show'); el.style.display = 'none'; }
      } catch(_) { try { if (window.__modalHideFallback) window.__modalHideFallback(el); } catch(_) {} }
    }
  }
}

// ========================== LogÃ­stica ==========================
function aplicarLogistica() {
  state.carrito.logistica = {
    tipo: $("#logTipoEntrega").value,
    sucursal: $("#logSucursal").value,
    fecha: $("#logFecha").value,
    direccion: $("#logDireccion").value.trim(),
    costo: Number($("#logCosto").value || 0),
    obs: $("#logObs").value.trim()
  };
  renderCarrito();
  save();
  {
    const el = document.getElementById('modalLogistica');
    if (el) {
      try {
        if (window.bootstrap && window.bootstrap.Modal) window.bootstrap.Modal.getOrCreateInstance(el).hide();
        else if (window.__modalHideFallback) window.__modalHideFallback(el);
        else { el.classList.remove('show'); el.style.display = 'none'; }
      } catch(_) { try { if (window.__modalHideFallback) window.__modalHideFallback(el); } catch(_) {} }
    }
  }
}

// Al abrir modal de Logística, precargar dirección del cliente si corresponde
document.getElementById('modalLogistica')?.addEventListener('shown.bs.modal', () => {
  try {
    const tipo = document.getElementById('logTipoEntrega')?.value || 'retiro';
    const dir = state?.carrito?.cliente?.direccion_completa || '';
    if (tipo === 'envio' && dir) {
      const input = document.getElementById('logDireccion');
      if (input && !input.value) input.value = dir;
    }
  } catch(_){}
});

// Si cambia a "envio", intentar setear dirección del cliente
document.getElementById('logTipoEntrega')?.addEventListener('change', (e) => {
  try {
    if (e.target.value === 'envio') {
      const dir = state?.carrito?.cliente?.direccion_completa || '';
      if (dir) document.getElementById('logDireccion').value = dir;
    }
  } catch(_){}
});

// ========================== Clientes ==========================
async function renderListaClientesAPI() {
  const cont = $("#listaClientes");
  const q = ($("#buscarCliente").value || "").trim();
  cont.innerHTML = "";
  if (!q) return;
  try {
    const resp = await fetch(`/api/clientes/search?query=${encodeURIComponent(q)}`);
    if (!resp.ok) throw new Error('Error buscando clientes');
    const lista = await resp.json();
    lista.forEach(c => {
      const nombre = (
        c.nombre_completo ||
        c.nombre_cliente ||
        c.full_name ||
        c.display_name ||
        c.razon_social ||
        c.nombre ||
        `${(c.nombre||c.first_name||'').trim()} ${(c.apellido||c.last_name||'').trim()}`.trim() ||
        c.numero_cliente ||
        c.id ||
        'Cliente'
      );
      const doc = c.nif || c.doc || c.dni || '';
      const a = document.createElement("button");
      a.className = "list-group-item list-group-item-action d-flex justify-content-between align-items-center";
      a.innerHTML = `
        <div>
          <div class="fw-medium">${nombre}</div>
          <div class="small text-secondary">${doc} · ${(c.email||'')}</div>
        </div>
        <i class="bi bi-chevron-right"></i>
      `;
      a.addEventListener("click", () => {
        state.carrito.cliente = {
          id: c.numero_cliente || c.id || doc || nombre,
          numero_cliente: c.numero_cliente || c.id || doc || '',
          nombre: nombre,
          nif: c.nif || c.doc || c.dni || '',
          email: c.email || c.email_contacto || '',
          telefono: c.telefono || c.telefono_contacto || '',
          direccion_completa: c.direccion_completa || c.direccion || ''
        };
        renderCarrito();
        save();
        saveCartRemote();
        try {
          const el = document.getElementById('clientSearchModal') || document.getElementById('modalClientes');
          if (!el) return;
          if (window.bootstrap && window.bootstrap.Modal) window.bootstrap.Modal.getOrCreateInstance(el)?.hide();
          else if (window.__modalHideFallback) window.__modalHideFallback(el);
          else { el.classList.remove('show'); el.style.display='none'; }
        } catch(_){}
      });
      // Sobrescribir markup para mostrar Nombre completo + DNI + ID
      try {
        const idCliente = c.numero_cliente || c.id || '';
        a.innerHTML = `
          <div>
            <div class="fw-medium">${nombre}</div>
            <div class="small text-secondary">DNI: ${doc || '—'} · ID: ${idCliente || '—'}</div>
          </div>
          <i class="bi bi-chevron-right"></i>
        `;
      } catch (_){ }
      cont.appendChild(a);
    });
  } catch(e) {
    console.error(e);
    toast('Error al buscar clientes');
  }
}
function crearClienteMock() {
  const nombre = prompt("Nombre del cliente:");
  if (!nombre) return;
  const id = "c" + (state.clientes.length + 1);
  state.clientes.push({ id, nombre, doc: "", email: "", telefono: "" });
  save();
  renderListaClientes();
}

// ========================== Simulador de pagos ==========================
function tiposPagoOptionsHTML() {
  return `
    <option value="efectivo">Efectivo</option>
    <option value="debito">Tarjeta DÃ©bito</option>
    <option value="credito">Tarjeta CrÃ©dito</option>
    <option value="transferencia">Transferencia</option>
    <option value="cheque">Cheque</option>
  `;
}

function tarjetasCreditoOptionsHTML() {
  return `
    <option value="">-- Seleccione --</option>
    <option value="visa">Visa</option>
    <option value="master">Mastercard</option>
    <option value="amex">American Express</option>
  `;
}

function agregarFilaPago() {
  state.carrito.pagos.push({ tipo: "efectivo", monto: 0, cuotas: 1, tarjeta: "", interes: 0, referencia: "" });
  renderSimuladorPagos();
}

function renderSimuladorPagos() {
  const cont = $("#contenedorPagos");
  cont.innerHTML = "";

  const tot = calcularTotales().total;
  $("#simTotal").textContent = money(tot);

  state.carrito.pagos.forEach((pago, idx) => {
    const row = document.createElement("div");
    row.className = "card border-0 shadow-sm";
    row.innerHTML = `
      <div class="card-body row g-2 align-items-end">
        <div class="col-12 col-md-3">
          <label class="form-label">Medio</label>
          <select class="form-select tipo">
            ${tiposPagoOptionsHTML()}
          </select>
        </div>
        <div class="col-6 col-md-2">
          <label class="form-label d-flex justify-content-between align-items-center">Monto
            <button type="button" class="btn btn-sm btn-outline-primary rounded-pill completar">Completar restante</button>
          </label>
          <input type="number" class="form-control monto" min="0" step="0.01" value="${pago.monto}">
        </div>
        <div class="col-6 col-md-2">
          <label class="form-label">InterÃ©s %</label>
          <input type="number" class="form-control interes" min="0" step="0.01" value="${pago.interes}">
        </div>
        <div class="col-6 col-md-2">
          <label class="form-label">Cuotas</label>
          <input type="number" class="form-control cuotas" min="1" step="1" value="${pago.cuotas}">
        </div>
        <div class="col-6 col-md-2">
          <label class="form-label">Tarjeta</label>
          <select class="form-select tarjeta">
            ${tarjetasCreditoOptionsHTML()}
          </select>
        </div>
        <div class="col-12 col-md-1 d-grid">
          <button class="btn btn-outline-danger rem"><i class="bi bi-trash"></i></button>
        </div>
        <div class="col-12">
          <label class="form-label">Referencia (Ãºltimos 4, comprobante, etc.)</label>
          <input type="text" class="form-control ref" value="${pago.referencia || ""}">
        </div>
      </div>
    `;
    cont.appendChild(row);

    // set valores
    row.querySelector(".tipo").value = pago.tipo;
    row.querySelector(".tarjeta").value = pago.tarjeta || "";

    // listeners
    row.querySelector(".tipo").addEventListener("change", (e) => { pago.tipo = e.target.value; actualizarRestanteSimulador(); save(); saveCartRemote(); });
    row.querySelector(".monto").addEventListener("input", (e) => { pago.monto = Number(e.target.value || 0); actualizarRestanteSimulador(); save(); saveCartRemote(); });
    row.querySelector(".interes").addEventListener("input", (e) => { pago.interes = Number(e.target.value || 0); actualizarRestanteSimulador(); save(); saveCartRemote(); });
    row.querySelector(".cuotas").addEventListener("input", (e) => { pago.cuotas = clamp(Number(e.target.value || 1), 1, 60); actualizarRestanteSimulador(); save(); saveCartRemote(); });
    row.querySelector(".tarjeta").addEventListener("change", (e) => { pago.tarjeta = e.target.value; save(); saveCartRemote(); });
    row.querySelector(".ref").addEventListener("input", (e) => { pago.referencia = e.target.value; save(); saveCartRemote(); });
    row.querySelector(".rem").addEventListener("click", () => { state.carrito.pagos.splice(idx,1); renderSimuladorPagos(); save(); saveCartRemote(); });
    row.querySelector(".completar").addEventListener("click", () => {
      const t = calcularTotales().total;
      const pagado = state.carrito.pagos.reduce((a,p,i)=> a + (Number(i===idx?0:p.monto)||0) * (1 + Number(p.interes||0)/100), 0);
      const rest = Math.max(0, t - pagado);
      pago.monto = parseFloat(rest.toFixed(2));
      row.querySelector('.monto').value = pago.monto;
      actualizarRestanteSimulador();
      save();
    });
  });

  actualizarRestanteSimulador();
}

function actualizarRestanteSimulador() {
  const total = calcularTotales().total;
  const totalConIntereses = state.carrito.pagos.reduce((acc, p) => acc + (Number(p.monto) * (1 + Number(p.interes)/100)), 0);
  const restante = Math.max(0, total - totalConIntereses);
  $("#simRestante").textContent = money(restante);
}

function confirmarSimulacionPagos() {
  // Solo validamos que cubra el total (o lo avise)
  const total = calcularTotales().total;
  const pagado = state.carrito.pagos.reduce((acc, p) => acc + (Number(p.monto) * (1 + Number(p.interes)/100)), 0);
  if (pagado + 0.01 < total) {
    if (!confirm("El total ingresado no cubre el monto a pagar. Â¿Continuar igualmente?")) return;
  }
  {
    const el = document.getElementById('modalPagos');
    if (el) {
      try {
        if (window.bootstrap && window.bootstrap.Modal) window.bootstrap.Modal.getOrCreateInstance(el).hide();
        else if (window.__modalHideFallback) window.__modalHideFallback(el);
        else { el.classList.remove('show'); el.style.display='none'; }
      } catch(_) { try { if (window.__modalHideFallback) window.__modalHideFallback(el); } catch(_) {} }
    }
  }
  toast("Simulación de pagos guardada.");
  try { save(); saveCartRemote(); } catch(_){}
}

// ========================== Integración con APIs ==========================
function parseMoneyString(s){
  if (typeof s === 'number') return s;
  const v = String(s||'').trim();
  if (/^\d{1,3}(\.\d{3})*,\d{1,2}$/.test(v)) return parseFloat(v.replace(/\./g,'').replace(',','.'));
  const n = parseFloat(v); return isNaN(n)?0:n;
}

// ========================== Carrito: modal cantidad ==========================
let currentProductToAdd = null;
function showQuantityModalRetail(p){
  const modal = document.getElementById('quantityModalRetail'); if (!modal) return;
  currentProductToAdd = {
    id: p.id,
    nombre: p.nombre,
    precio: Number(isNaN(p.precio) ? parseMoneyString(p.precio) : p.precio) || 0,
    multiplo: Number(p.multiplo||1) || 1,
    unidad: p.unidad || 'Un',
    iva: p.iva || 21
  };
  modal.querySelector('#quantityModalProductNameRetail').textContent = p.nombre;
  modal.querySelector('#quantityModalProductPriceRetail').textContent = money(currentProductToAdd.precio);
  const input = modal.querySelector('#quantityInputRetail');
  {
    const vc = validarCantidadRetail(currentProductToAdd.multiplo, currentProductToAdd.multiplo);
    input.value = isUnidadM2(currentProductToAdd.unidad) ? Number(vc).toFixed(2) : vc;
  }
  input.min = currentProductToAdd.multiplo;
  input.step = String(Number(currentProductToAdd.multiplo||1).toFixed(2));
  modal.querySelector('#quantityModalUnitMeasureRetail').textContent = currentProductToAdd.unidad;
  modal.querySelector('#quantityModalCajasRetail').textContent = calcCajasRetail(Number(input.value), currentProductToAdd.multiplo, currentProductToAdd.unidad);
  updateTotalRetail();
  {
    const el = modal;
    if (el) {
      try {
        if (window.bootstrap && window.bootstrap.Modal) {
          const modalInstance = window.bootstrap.Modal.getOrCreateInstance(el);
          modalInstance.show();
        } else if (window.__modalShowFallback) {
          window.__modalShowFallback(el);
        } else {
          el.style.display = 'block'; el.classList.add('show');
        }
      } catch(_) { try { if (window.__modalShowFallback) window.__modalShowFallback(el); } catch(_) {} }
    }
  }
}


function prepareQuantityModalFromButton(btn, p){
  const modal = document.getElementById('quantityModalRetail'); if (!modal) return;
  try{
    const data = btn && btn.dataset ? btn.dataset : {};
    const item = p || {};
    // Fallbacks para detectar ID desde el DOM
    const domCard = btn?.closest('.card-product');
    const domList = btn?.closest('.catalog-list-item');
    const idFromDom = domCard?.getAttribute('data-product-id') || domList?.getAttribute('data-product-id');
    const id = item.id || data.id || idFromDom || '';
    // Intentar completar datos faltantes desde el catálogo cargado
    const lookup = (state && Array.isArray(state.productos)) ? state.productos.find(x => String(x.id) === String(id)) : null;
    const nombre = item.nombre || data.name || lookup?.nombre || '';
    const precioRaw = (item.precio ?? data.precio ?? lookup?.precio ?? 0);
    const precio = Number(isNaN(precioRaw) ? parseMoneyString(precioRaw) : precioRaw) || 0;
    const multiplo = Number((item.multiplo ?? data.multiplo ?? lookup?.multiplo ?? 1)) || 1;
    const unidad = item.unidad || data.unidad || lookup?.unidad || 'Un';
    const iva = Number((item.iva ?? data.iva ?? lookup?.iva ?? 21)) || 21;
    currentProductToAdd = { id, nombre, precio, multiplo, unidad, iva };
    modal.querySelector('#quantityModalProductNameRetail').textContent = nombre;
    modal.querySelector('#quantityModalProductPriceRetail').textContent = money(precio);
    const input = modal.querySelector('#quantityInputRetail');
    const vc = validarCantidadRetail(multiplo, multiplo);
    input.value = isUnidadM2(unidad) ? Number(vc).toFixed(2) : vc;
    input.min = multiplo;
    input.step = String(Number(multiplo).toFixed(2));
    modal.querySelector('#quantityModalUnitMeasureRetail').textContent = unidad;
    modal.querySelector('#quantityModalCajasRetail').textContent = calcCajasRetail(Number(input.value), multiplo, unidad);
    updateTotalRetail();
  } catch(_){ }
}function calcCajasRetail(cantidad, multiplo, unidad){
  if (!['m2','M2'].includes(unidad)) return '';
  const cajas = (Number(cantidad)||0) / (Number(multiplo)||1);
  return `Equivalente a ${Math.round(cajas)} caja${Math.round(cajas)===1?'':'s'}`;
}

document.getElementById('btnQtyDecRetail')?.addEventListener('click', (e)=>{ e.preventDefault(); adjustQuantityRetail(-1); });
document.getElementById('btnQtyIncRetail')?.addEventListener('click', (e)=>{ e.preventDefault(); adjustQuantityRetail(1); });
document.getElementById('btnQtyAddRetail')?.addEventListener('click', addToCartConfirmedRetail);

function adjustQuantityRetail(delta){
  if (!currentProductToAdd) return;
  const modalEl = document.getElementById('quantityModalRetail');
  const input = modalEl.querySelector('#quantityInputRetail');
  let qty = Number(input.value)||currentProductToAdd.multiplo;
  qty += delta * currentProductToAdd.multiplo;
  if (qty < currentProductToAdd.multiplo) qty = currentProductToAdd.multiplo;
  qty = validarCantidadRetail(currentProductToAdd.multiplo, qty);
  input.value = isUnidadM2(currentProductToAdd.unidad) ? Number(qty).toFixed(2) : qty;
  modalEl.querySelector('#quantityModalCajasRetail').textContent = calcCajasRetail(qty, currentProductToAdd.multiplo, currentProductToAdd.unidad);
  updateTotalRetail();
}

function updateTotalRetail(){
  if (!currentProductToAdd) return;
  const modalEl = document.getElementById('quantityModalRetail');
  const qty = Number(modalEl.querySelector('#quantityInputRetail').value)||currentProductToAdd.multiplo;
  const total = currentProductToAdd.precio * qty;
  document.getElementById('quantityModalTotalRetail').textContent = money(total);
}

// Keep total and equivalence in sync when user types
try {
  document.getElementById('quantityInputRetail')?.addEventListener('input', () => {
    try {
      updateTotalRetail();
      document.getElementById('quantityModalCajasRetail').textContent =
        calcCajasRetail(Number(document.getElementById('quantityInputRetail').value),
                        currentProductToAdd?.multiplo || 1,
                        currentProductToAdd?.unidad || 'Un');
    } catch(_){ }
  });
} catch(_){ }

function addOrUpdateCartItem(product, qty) {
  if (!product || product.id == null) return;
  const amount = Number(qty) || 0;
  if (amount <= 0) return;
  const idKey = String(product.id);
  const items = state.carrito.items || (state.carrito.items = []);
  const existing = items.find(it => String(it.id) === idKey);
  if (existing) {
    existing.cantidad = (existing.cantidad || 0) + amount;
    existing.precio = Number(product.precio || existing.precio || 0);
    existing.iva = Number(product.iva || existing.iva || 21);
    existing.unidad = product.unidad || existing.unidad || 'Un';
    existing.multiplo = Number(product.multiplo || existing.multiplo || 1);
    if (product.nombre) existing.nombre = product.nombre;
  } else {
    items.push({
      id: product.id,
      nombre: product.nombre,
      precio: Number(product.precio || 0),
      iva: Number(product.iva || 21),
      cantidad: amount,
      unidad: product.unidad || 'Un',
      multiplo: Number(product.multiplo || 1)
    });
  }
}


function addToCartConfirmedRetail(){
  if (!currentProductToAdd) return;
  const modalEl = document.getElementById('quantityModalRetail');
  const raw = Number(modalEl.querySelector('#quantityInputRetail').value)||currentProductToAdd.multiplo;
  const qty = validarCantidadRetail(currentProductToAdd.multiplo, raw);
  addOrUpdateCartItem(currentProductToAdd, qty);
  renderCarrito();
  save();
  saveCartRemote();
  // Cerrar el modal de cantidad de forma robusta (con o sin Bootstrap)
  try {
    const el = modalEl;
    if (el) {
      if (window.bootstrap && window.bootstrap.Modal) {
        window.bootstrap.Modal.getOrCreateInstance(el).hide();
      } else if (typeof window.hideModalById === 'function') {
        window.hideModalById('quantityModalRetail');
      } else {
        // Fallback duro si no hay helpers
        el.classList.remove('show');
        el.style.display = 'none';
        try { document.querySelector('.modal-backdrop')?.remove(); } catch(_){}
        try { document.body.classList.remove('modal-open'); } catch(_){}
      }
    }
  } catch(_){
    try {
      const el = modalEl;
      if (el) { el.classList.remove('show'); el.style.display = 'none'; }
    } catch(__){}
  }
  currentProductToAdd = null;
}

// Observaciones en carrito
document.getElementById('cartObservationsRetail')?.addEventListener('input', (e)=>{
  state.carrito.observaciones = e.target.value;
  save();
  saveCartRemote();
});

// Actualizar precios de carrito segÃºn store/productos cargados
function updateCartPricesRetail(){
  const map = new Map((state.productos||[]).map(p => [String(p.id), p]));
  const items = state.carrito?.items || [];
  items.forEach(it => {
    const key = (it != null && it.id != null) ? String(it.id)
               : (it != null && it.productId != null) ? String(it.productId)
               : null;
    if (!key) return;
    const p = map.get(key);
    if (!p) return;
    // Normalizar shape del item de carrito con el catálogo actual
    it.id = p.id;
    if (!it.nombre && p.nombre) it.nombre = p.nombre;
    it.precio = Number(p.precio||0);
    it.price = Number(p.precio||0); // compatibilidad legacy
    it.iva = p.iva ?? it.iva ?? 21;
    it.unidad = p.unidad || it.unidad || 'Un';
    it.multiplo = Number(p.multiplo || it.multiplo || 1);
  });
  renderCarrito();
}

function normalizeProduct(p){
  // Mapea resultado de /api/productos a estructura local
  return {
    id: p.numero_producto || p.productId || p.id,
    nombre: p.nombre_producto || p.productName || p.nombre || 'Producto',
    sku: p.numero_producto || p.sku || '',
    categoria: p.categoria_producto || p.categoria || '',
    precio: parseMoneyString(p.precio_final_con_descuento ?? p.precio_final_con_iva ?? p.precio),
    iva: p.iva || 21,
    pesoKg: p.pesoKg || 0,
    stock: parseMoneyString(p.total_disponible_venta ?? p.stock) || 0,
    grupo_cobertura: p.grupo_cobertura || '',
    img: '',
    barcode: p.barcode || '',
    multiplo: p.multiplo || 1,
    unidad: p.unidad_medida || p.unidad || 'Un',
  };
}

// Nota: esta función SOLO carga productos en state.productos.
// El DOM se actualiza fuera de esta función:
//   1) renderCatalogo() para refrescar la grilla
//   2) updateCartPricesRetail() para alinear precios del carrito
async function loadProductosAPI(){
  // Mostrar spinner global durante la carga de productos
  try { showSpinner?.(); } catch(_){ try { const s=document.getElementById('spinner'); if(s) s.style.display='flex'; } catch(__){} }
  try{
    const store = state.filtros.store || 'BA001GC';
    const pageSize = 5000;
    let page = 1;
    let all = [];
    while (true){
      const url = `/api/productos?store=${encodeURIComponent(store)}&page=${page}&items_per_page=${pageSize}`;
      const resp = await fetch(url);
      if (!resp.ok) throw new Error('Error al obtener productos');
      const chunk = await resp.json();
      if (!Array.isArray(chunk) || chunk.length === 0) break;
      all = all.concat(chunk);
      if (chunk.length < pageSize) break;
      page += 1;
      if (page > 200) break; // límite de seguridad
    }
    state.productos = all.map(normalizeProduct);
  }catch(e){
    console.error('loadProductosAPI', e);
    try{ toast('No se pudieron cargar productos'); }catch(_){}
  } finally {
    // Ocultar spinner
    try { hideSpinner?.(); } catch(_){ try { const s=document.getElementById('spinner'); if(s) s.style.display='none'; } catch(__){} }
  }
}
async function loadUserInfo(){
  try{
    const resp = await fetch('/api/user_info');
    if(resp.ok){ const j = await resp.json(); currentUserEmail = j.email; }
  }catch{}
}

async function loadRemoteCart(){
  try{
    const resp = await fetch('/api/get_user_cart');
    if(resp.ok){ const cart = await resp.json(); if(cart && typeof cart === 'object'){ Object.assign(state.carrito, cart); } }
  }catch(e){ console.warn('No se pudo cargar carrito remoto', e); }
}

function saveCartRemote(){
  if(!currentUserEmail) return;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(async () => {
    try{
      const payload = { userId: currentUserEmail, cart: state.carrito, timestamp: new Date().toISOString() };
      await fetch('/api/save_user_cart', { method:'POST', headers:{ 'Content-Type':'application/json' }, body: JSON.stringify(payload) });
    }catch(e){ console.warn('No se pudo guardar carrito remoto', e); }
  }, 400);
}

// ========================== Facturación AFIP ==========================
async function facturar() {
  if (!state.carrito.items.length) {
    toast("El carrito está vacío.", "danger");
    return;
  }

  try {
    // Preparar datos para AFIP
    const totales = calcularTotales();
    const cliente = state.carrito?.cliente || null;

    // ===== VALIDACIONES OBLIGATORIAS =====

    // 1. Validar que hay items en el carrito
    if (!state.carrito.items || state.carrito.items.length === 0) {
      toast("? Error: No hay productos en el carrito para facturar.", "danger");
      return;
    }

    // 2. Validar que todos los items tienen precio válido
    const itemsInvalidos = state.carrito.items.filter(item =>
      !item.precio || isNaN(item.precio) || Number(item.precio) <= 0
    );
    if (itemsInvalidos.length > 0) {
      toast("? Error: Hay productos sin precio válido en el carrito.", "danger");
      console.error("Items con precio inválido:", itemsInvalidos);
      return;
    }

    // 3. Validar que el total es mayor a 0
    if (!totales.total || totales.total <= 0) {
      toast("? Error: El total de la factura debe ser mayor a $0.", "danger");
      return;
    }

    // 4. Validar NIF del cliente
    const nifCliente = cliente?.nif || cliente?.numero_cliente || "0";

    // Si hay cliente seleccionado, validar que tenga NIF válido
    if (cliente && (!nifCliente || nifCliente === "0" || nifCliente.trim() === "")) {
      toast("? Error: El cliente seleccionado debe tener un DNI/CUIT válido.", "danger");
      return;
    }

    // 5. Validar formato del NIF (solo números para DNI/CUIT)
    if (nifCliente !== "0" && !/^\d+$/.test(nifCliente.replace(/[-]/g, ''))) {
      toast("? Error: El DNI/CUIT debe contener solo números.", "danger");
      return;
    }

    // 6. Validar longitud del NIF
    const nifLimpio = nifCliente.replace(/[-]/g, '');
    if (nifCliente !== "0" && (nifLimpio.length < 7 || nifLimpio.length > 11)) {
      toast("? Error: El DNI debe tener entre 7-8 dígitos y el CUIT 11 dígitos.", "danger");
      return;
    }

    // ===== FIN VALIDACIONES =====

    // ? CALCULAR MONTOS PARA AFIP CON REDONDEO CORRECTO
    const impNeto = parseFloat((totales.subtotal - totales.descuentos).toFixed(2));
    const impIVA = parseFloat(totales.impuestos.toFixed(2));
    const impTotConc = 0.00;
    const impOpEx = 0.00;
    const impTrib = 0.00;

    // Calcular ImpTotal como suma exacta de componentes (como requiere AFIP)
    const impTotal = parseFloat((impNeto + impIVA + impTotConc + impOpEx + impTrib).toFixed(2));

    console.log('?? Verificación de montos para AFIP:');
    console.log('  - ImpNeto:', impNeto);
    console.log('  - ImpIVA:', impIVA);
    console.log('  - ImpTotConc:', impTotConc);
    console.log('  - ImpOpEx:', impOpEx);
    console.log('  - ImpTrib:', impTrib);
    console.log('  - ImpTotal (calculado):', impTotal);
    console.log('  - Total original:', totales.total);
    console.log('  - Diferencia:', Math.abs(impTotal - totales.total));

    // Log para verificar el NIF que se enviará
    console.log('?? Verificando NIF del cliente:');
    console.log('Cliente completo:', cliente);
    console.log('NIF extraído:', nifCliente);
    console.log('Tipo de dato:', typeof nifCliente);

    // ===== VALIDACIONES ADICIONALES DE MONTOS =====

    // 7. Validar montos calculados
    if (isNaN(impNeto) || impNeto < 0) {
      toast("? Error: Monto neto inválido calculado.", "danger");
      console.error("Monto neto inválido:", impNeto, "Totales:", totales);
      return;
    }

    if (isNaN(impIVA) || impIVA < 0) {
      toast("? Error: Monto de IVA inválido calculado.", "danger");
      console.error("Monto IVA inválido:", impIVA, "Totales:", totales);
      return;
    }

    if (isNaN(impTotal) || impTotal <= 0) {
      toast("? Error: Monto total inválido calculado.", "danger");
      console.error("Monto total inválido:", impTotal, "Totales:", totales);
      return;
    }

    console.log('? Todas las validaciones pasaron exitosamente');
    console.log('?? Montos calculados:', { impNeto, impIVA, impTotal });

    // Generar timestamps únicos
    const ahora = new Date();
    const fechaFactura = ahora.toISOString().slice(0,10).replace(/-/g, ''); // YYYYMMDD
    const timestamp = Date.now();

    // ===== VALIDACIONES ADICIONALES DE TIMESTAMP =====

    // 8. Validar fecha de factura
    if (!fechaFactura || fechaFactura.length !== 8 || !/^\d{8}$/.test(fechaFactura)) {
      toast("? Error: No se pudo generar fecha válida para la factura.", "danger");
      console.error("Fecha de factura inválida:", fechaFactura);
      return;
    }

    // 9. Validar timestamp único
    if (!timestamp || isNaN(timestamp)) {
      toast("? Error: No se pudo generar timestamp único.", "danger");
      console.error("Timestamp inválido:", timestamp);
      return;
    }

    console.log('?? Fecha y timestamp validados:', { fechaFactura, timestamp });

    // ===== VALIDACIÓN Y DETERMINACIÓN DEL TIPO DE DOCUMENTO =====

    // Determinar tipo de documento según el NIF
    let docTipo;
    let docNro;

    if (nifCliente === "0") {
      // Consumidor final - usar tipo 99 pero mantener DocNro como 0
      docTipo = 99; // Sin identificar
      docNro = 0;   // Para consumidor final se mantiene 0
    } else {
      const nifNumerico = nifCliente.replace(/[-]/g, '');
      if (nifNumerico.length <= 8) {
        // DNI
        docTipo = 96;
        docNro = parseInt(nifNumerico);

        // Validar que el DNI sea válido después de parseInt
        if (isNaN(docNro) || docNro <= 0) {
          toast("? Error: DNI no válido para AFIP.", "danger");
          console.error("DNI inválido después de parseInt:", docNro, "Original:", nifNumerico);
          return;
        }
      } else if (nifNumerico.length === 11) {
        // CUIT
        docTipo = 80;
        docNro = parseInt(nifNumerico);

        // Validar que el CUIT sea válido después de parseInt
        if (isNaN(docNro) || docNro <= 0) {
          toast("? Error: CUIT no válido para AFIP.", "danger");
          console.error("CUIT inválido después de parseInt:", docNro, "Original:", nifNumerico);
          return;
        }
      } else {
        toast("? Error: Formato de DNI/CUIT no válido.", "danger");
        console.error("NIF con longitud inválida:", nifNumerico, "Longitud:", nifNumerico.length);
        return;
      }
    }

    // ===== ENVIAR SIEMPRE EL NIF REAL EN DOCNRO =====
    // Convertir el NIF original a número para DocNro (siempre el NIF real)
    const docNroFinal = parseInt(nifCliente) || 0;

    console.log('?? Configuración de documento para AFIP:');
    console.log('  - NIF original:', nifCliente);
    console.log('  - DocTipo determinado:', docTipo, docTipo === 99 ? '(Sin identificar)' : docTipo === 96 ? '(DNI)' : '(CUIT)');
    console.log('  - DocNro que se enviará:', docNroFinal.toString(), '(como string)');
    console.log('  - Tipo de DocNro final:', typeof docNroFinal.toString());

    // Payload para el microservicio AFIP
    const afipPayload = {
      schema: "wsfe.envelope",
      schema_version: "1",
      op: "authorize",
      idempotency_key: `factura-pos-${timestamp}`,
      tenant: {
        tenant_id: "test",
        cuit_emisor: 30708992301,  // Asegurar que sea número
        env: "homo",
        credential_ref: "mi_certificado"
      },
      trace: {
        request_id: `req-pos-${Math.random().toString(36).substr(2, 9)}`,
        created_at: ahora.toISOString(),
        source: "mypos_web"
      },
      afip: {
        wsfev1: {
          FeCabReq: {
            CantReg: 1,
            PtoVta: 524,        // TODO: Se definirá lógica por origen
            CbteTipo: 6         // TODO: Se definirá lógica (6=Factura B)
          },
          FeDetReq: [{
            Concepto: 1,
            DocTipo: docTipo,                    // Calculado según NIF (99=Sin identificar, 96=DNI, 80=CUIT)
            DocNro: docNroFinal.toString(),      // SIEMPRE string - NIF del cliente como string
            CbteDesde: 0,                        // Autonumeración automática (número, no string)
            CbteHasta: 0,                        // Autonumeración automática (número, no string)
            CbteFch: fechaFactura,
            ImpTotal: impTotal,                  // ? Suma exacta de componentes
            ImpTotConc: impTotConc,             // ? Consistente
            ImpNeto: impNeto,                   // ? Redondeado
            ImpOpEx: impOpEx,                   // ? Consistente
            ImpIVA: impIVA,                     // ? Redondeado
            ImpTrib: impTrib,                   // ? Consistente
            MonId: "PES",
            MonCotiz: 1.00,                     // Float con decimales explícitos
            Iva: [{
              Id: 5,
              BaseImp: impNeto,                 // ? Consistente con ImpNeto
              Importe: impIVA                   // ? Consistente con ImpIVA
            }]
          }]
        }
      }
    };

    // ===== VALIDACIONES FINALES DEL PAYLOAD =====

    // 10. Validar estructura del payload
    if (!afipPayload.tenant?.cuit_emisor) {
      toast("? Error: CUIT emisor no configurado.", "danger");
      console.error("CUIT emisor faltante en payload");
      return;
    }

    if (!afipPayload.trace?.request_id) {
      toast("? Error: ID de request no generado.", "danger");
      console.error("Request ID faltante en payload");
      return;
    }

    if (!afipPayload.afip?.wsfev1?.FeCabReq || !afipPayload.afip?.wsfev1?.FeDetReq) {
      toast("? Error: Estructura AFIP incompleta.", "danger");
      console.error("Estructura AFIP faltante en payload");
      return;
    }

    const detReq = afipPayload.afip.wsfev1.FeDetReq[0];
    if (!detReq) {
      toast("? Error: Detalle de factura no encontrado.", "danger");
      console.error("FeDetReq faltante");
      return;
    }

    // 11. Validar campos obligatorios del detalle
    if (typeof detReq.DocNro !== 'string' || detReq.DocNro === "") {
      toast("? Error: Número de documento del cliente inválido (debe ser string).", "danger");
      console.error("DocNro inválido:", detReq.DocNro, "Tipo:", typeof detReq.DocNro);
      return;
    }

    if (!detReq.CbteFch || detReq.CbteFch.length !== 8) {
      toast("? Error: Fecha de comprobante inválida.", "danger");
      console.error("CbteFch inválido:", detReq.CbteFch);
      return;
    }

    if (typeof detReq.ImpTotal !== 'number' || isNaN(detReq.ImpTotal) || detReq.ImpTotal <= 0) {
      toast("? Error: Importe total inválido.", "danger");
      console.error("ImpTotal inválido:", detReq.ImpTotal);
      return;
    }

    if (typeof detReq.ImpNeto !== 'number' || isNaN(detReq.ImpNeto) || detReq.ImpNeto < 0) {
      toast("? Error: Importe neto inválido.", "danger");
      console.error("ImpNeto inválido:", detReq.ImpNeto);
      return;
    }

    if (typeof detReq.ImpIVA !== 'number' || isNaN(detReq.ImpIVA) || detReq.ImpIVA < 0) {
      toast("? Error: Importe de IVA inválido.", "danger");
      console.error("ImpIVA inválido:", detReq.ImpIVA);
      return;
    }

    // Validar que los campos float sean efectivamente float
    if (typeof detReq.MonCotiz !== 'number' || isNaN(detReq.MonCotiz)) {
      toast("? Error: Cotización de moneda inválida.", "danger");
      console.error("MonCotiz inválido:", detReq.MonCotiz, "Tipo:", typeof detReq.MonCotiz);
      return;
    }

    if (typeof detReq.ImpTotConc !== 'number' || isNaN(detReq.ImpTotConc)) {
      toast("? Error: Importe total conceptos inválido.", "danger");
      console.error("ImpTotConc inválido:", detReq.ImpTotConc, "Tipo:", typeof detReq.ImpTotConc);
      return;
    }

    if (typeof detReq.ImpOpEx !== 'number' || isNaN(detReq.ImpOpEx)) {
      toast("? Error: Importe operaciones exentas inválido.", "danger");
      console.error("ImpOpEx inválido:", detReq.ImpOpEx, "Tipo:", typeof detReq.ImpOpEx);
      return;
    }

    if (typeof detReq.ImpTrib !== 'number' || isNaN(detReq.ImpTrib)) {
      toast("? Error: Importe tributos inválido.", "danger");
      console.error("ImpTrib inválido:", detReq.ImpTrib, "Tipo:", typeof detReq.ImpTrib);
      return;
    }

    // 12. Validar array de IVA
    if (!detReq.Iva || !Array.isArray(detReq.Iva) || detReq.Iva.length === 0) {
      toast("? Error: Información de IVA faltante.", "danger");
      console.error("Array Iva inválido:", detReq.Iva);
      return;
    }

    const ivaItem = detReq.Iva[0];
    if (!ivaItem || isNaN(ivaItem.BaseImp) || isNaN(ivaItem.Importe)) {
      toast("? Error: Datos de IVA inválidos.", "danger");
      console.error("Datos IVA inválidos:", ivaItem);
      return;
    }

    console.log('?? Payload validado exitosamente, enviando a AFIP...');
    console.log('?? Payload completo:', JSON.stringify(afipPayload, null, 2));

    // ===== VERIFICACIÓN DE TIPOS DE DATOS =====
    const detalleReq = afipPayload.afip.wsfev1.FeDetReq[0];
    console.log('?? Verificación de tipos de datos en FeDetReq:');
    console.log('  - DocNro:', detalleReq.DocNro, '(tipo:', typeof detalleReq.DocNro, ')');
    console.log('  - MonCotiz:', detalleReq.MonCotiz, '(tipo:', typeof detalleReq.MonCotiz, ')');
    console.log('  - ImpTotConc:', detalleReq.ImpTotConc, '(tipo:', typeof detalleReq.ImpTotConc, ')');
    console.log('  - ImpOpEx:', detalleReq.ImpOpEx, '(tipo:', typeof detalleReq.ImpOpEx, ')');
    console.log('  - ImpTrib:', detalleReq.ImpTrib, '(tipo:', typeof detalleReq.ImpTrib, ')');
    console.log('  - ImpTotal:', detalleReq.ImpTotal, '(tipo:', typeof detalleReq.ImpTotal, ')');
    console.log('  - ImpNeto:', detalleReq.ImpNeto, '(tipo:', typeof detalleReq.ImpNeto, ')');
    console.log('  - ImpIVA:', detalleReq.ImpIVA, '(tipo:', typeof detalleReq.ImpIVA, ')');

    // ===== VALIDACIÓN ADICIONAL DEL JSON =====

    // Verificar que el JSON sea serializable
    let jsonString;
    try {
      jsonString = JSON.stringify(afipPayload);
      console.log('? JSON serializable correctamente');
      console.log('?? Tamaño del JSON:', jsonString.length, 'caracteres');
    } catch (error) {
      toast("? Error: No se pudo serializar el payload a JSON.", "danger");
      console.error("Error de serialización JSON:", error);
      console.error("Payload problemático:", afipPayload);
      return;
    }

    // Verificar que no hay valores indefinidos o null problemáticos
    if (jsonString.includes('null') || jsonString.includes('undefined')) {
      console.warn('?? El payload contiene valores null/undefined - revisando...');
      console.log('?? JSON serializado:', jsonString);
    }

    console.log(`?? Enviando request a: ${INVOICES_API_URL}`);
    console.log('?? Headers incluidos: Content-Type, X-API-TOKEN, Idempotency-Key');

    // ===== CONFIRMACIÓN FINAL DEL USUARIO =====

    // Mostrar resumen de la factura para confirmación
    const resumenFactura = `
      ?? RESUMEN DE FACTURA

      ?? Cliente: ${cliente?.nombre || 'Consumidor Final'}
      ?? ${docTipo === 99 ? 'Sin documento' : (docTipo === 96 ? 'DNI' : 'CUIT')}: ${docNro || 'N/A'}

      ?? Subtotal: $${impNeto.toFixed(2)}
      ?? IVA (21%): $${impIVA.toFixed(2)}
      ?? TOTAL: $${impTotal.toFixed(2)}

      ?? Fecha: ${fechaFactura.substring(6,8)}/${fechaFactura.substring(4,6)}/${fechaFactura.substring(0,4)}
      ?? Punto de Venta: 524

      ¿Confirma que desea enviar esta factura a AFIP?
    `;

    if (!confirm(resumenFactura)) {
      toast("? Facturación cancelada por el usuario.", "warning");
      return;
    }

    console.log('? Usuario confirmó el envío de la factura');

    // Bloquear pantalla con blur mientras se procesa
    const blurOverlay = document.createElement('div');
    blurOverlay.id = 'facturacion-blur';
    blurOverlay.style.cssText = `
      position: fixed;
      top: 0;
      left: 0;
      width: 100%;
      height: 100%;
      background: rgba(0, 0, 0, 0.5);
      backdrop-filter: blur(5px);
      z-index: 9999;
      display: flex;
      align-items: center;
      justify-content: center;
      color: white;
      font-size: 1.2rem;
      font-weight: 500;
    `;
    blurOverlay.innerHTML = '<div><i class="bi bi-receipt me-2"></i>Generando factura...</div>';
    document.body.appendChild(blurOverlay);

    try {
      // Llamar al microservicio AFIP
      console.log('?? Enviando request a AFIP...');
      console.log('?? URL:', INVOICES_API_URL);
      console.log('?? Método:', 'POST');
      console.log('?? Headers:', {
        'Content-Type': 'application/json',
        'X-API-TOKEN': '0AnwkC_GgkBvUi6q3DF1fy2L_2d-fwOxNT8M4YHGdHc',
        'Idempotency-Key': `factura-pos-${timestamp}`
      });
      console.log('?? Body length:', JSON.stringify(afipPayload).length);

      const response = await fetch(INVOICES_API_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-API-TOKEN': '0AnwkC_GgkBvUi6q3DF1fy2L_2d-fwOxNT8M4YHGdHc',
          'Idempotency-Key': `factura-pos-${timestamp}`
        },
        body: JSON.stringify(afipPayload)
      });

      console.log('?? Response status:', response.status);
      console.log('?? Response headers:', Object.fromEntries(response.headers));

      if (!response.ok) {
        let errorMsg = `Error HTTP ${response.status}`;
        let errorDetails = null;

        try {
          const errorData = await response.json();
          errorDetails = errorData;
          errorMsg = errorData.detail || errorData.error_code || errorData.message || errorMsg;

          console.error('? Error detallado del servidor:', JSON.stringify(errorData, null, 2));
          console.error('? Error en el payload enviado:');
          console.error('?? Payload que causó el error:', JSON.stringify(afipPayload, null, 2));

        } catch(e) {
          console.error('? No se pudo parsear la respuesta de error:', e);
          errorMsg = `Error ${response.status}: ${response.statusText}`;
        }

        console.error('? Error en la facturación - Estado HTTP:', response.status);
        console.error('? Carrito NO será limpiado debido al error');

        // Mostrar error específico en toast
        toast(`? Error al facturar: ${errorMsg}`, "danger");
        throw new Error(errorMsg);
      }

      // ? Respuesta exitosa (HTTP 200-299)
      console.log('? Facturación exitosa - Estado HTTP:', response.status);

      const resultado = await response.json();
      console.log('Respuesta completa del servicio AFIP:', JSON.stringify(resultado, null, 2));

      // Validar que la respuesta contiene los campos esperados
      if (!resultado.cbte_nro || !resultado.cae) {
        console.error('? Respuesta de AFIP incompleta:', resultado);
        toast("? Error: Respuesta de AFIP incompleta - faltan campos obligatorios.", "danger");
        throw new Error('Respuesta de AFIP incompleta - faltan campos obligatorios');
      }

      // ===== GENERAR PDF DE LA FACTURA =====
      try {
        console.log('?? Generando PDF de la factura...');

        // Obtener storeId del filtro de tienda
        const storeId = document.getElementById("storeFilter")?.value ||
                       document.getElementById('storeFilterRetail')?.value ||
                       (state?.filtros?.store) ||
                       (window.lastStore || 'BA001GC');

        // Preparar datos para el PDF
        const pdfOpts = {
          resultado: resultado,
          afip: {
            wsfev1: {
              FeCabReq: {
                CbteTipo: 6, // Factura B
                PtoVta: 524
              },
              FeDetReq: [{
                CbteFch: fechaFactura,
                DocTipo: docTipo || 99,
                DocNro: docNroFinal || 0
              }]
            },
            tenant: {
              cuit_emisor: 30708992301
            }
          },
          totales: {
            subtotal: impNeto,
            impuestos: impIVA,
            total: impTotal
          },
          items: state.carrito.items || [],
          cliente: cliente,
          pagos: state.carrito.pagos || [],
          storeId: storeId
        };

        // Generar PDF usando la función de pdf_pos.js
        if (typeof window.generateInvoicePDF === 'function') {
          await window.generateInvoicePDF(pdfOpts);
          console.log('? PDF de factura generado exitosamente');
          // El PDF sirve como indicador de éxito, no necesitamos toast adicional
        } else {
          console.warn('?? Función generateInvoicePDF no encontrada');
          toast("?? No se pudo generar el PDF (función no disponible)", "warning");
        }
      } catch (pdfError) {
        console.error('? Error al generar PDF de factura:', pdfError);
        toast(`?? Error al generar PDF: ${pdfError.message}`, "warning");
        // No detener el proceso de facturación por un error en el PDF
      }

      // ===== LIMPIAR CARRITO AUTOMÁTICAMENTE (SOLO CON FACTURACIÓN EXITOSA) =====
      console.log('?? Limpiando carrito después de facturación exitosa...');
      console.log('?? Estado del carrito antes del vaciado:', {
        items: state.carrito.items.length,
        cliente: state.carrito.cliente?.nombre || 'Sin cliente',
        total: calcularTotales().total
      });

      // Limpiar todos los datos del carrito
      state.carrito.items = [];
      state.carrito.cliente = null;
      state.carrito.descPorcentaje = 0;
      state.carrito.descMonto = 0;
      state.carrito.descMotivo = "";
      state.carrito.logistica = {};
      state.carrito.pagos = [];

      // Actualizar la interfaz inmediatamente
      renderCarrito();
      save();
      saveCartRemote();

      // ===== LIMPIAR ELEMENTOS ADICIONALES DE LA UI =====

      // Limpiar campo de búsqueda de cliente
      const clientSearchInput = document.getElementById('clientSearchInput');
      if (clientSearchInput) {
        clientSearchInput.value = '';
        console.log('?? Campo de búsqueda de cliente limpiado');
      }

      // Limpiar cualquier modal de cliente que pueda estar abierto
      const clientModal = document.getElementById('clientSearchModal') || document.getElementById('modalClientes');
      if (clientModal && clientModal.classList.contains('show')) {
        clientModal.style.display = 'none';
        clientModal.classList.remove('show');
        console.log('?? Modal de cliente cerrado');
      }

      console.log('? Carrito limpiado exitosamente');
      console.log('?? Estado del carrito después del vaciado:', {
        items: state.carrito.items.length,
        cliente: state.carrito.cliente,
        total: calcularTotales().total
      });

      // Toast adicional confirmando la limpieza del carrito
      setTimeout(() => {
        toast("?? Carrito limpiado automáticamente", "info");
      }, 2000);

    } finally {
      // Remover blur overlay
      const overlay = document.getElementById('facturacion-blur');
      if (overlay) {
        overlay.remove();
      }
    }
  } catch (e) {
    console.error('? Error al facturar:', e);
    console.error('?? Carrito MANTENIDO debido al error - No se limpiará');
    console.log('?? Estado del carrito (sin cambios):', {
      items: state.carrito.items.length,
      cliente: state.carrito.cliente?.nombre || 'Sin cliente',
      total: calcularTotales().total
    });

    // Mostrar error en toast
    toast(`? Error al facturar: ${e.message}`, "danger");
    
    // Asegurar que el blur overlay se remueva en caso de error
    const overlay = document.getElementById('facturacion-blur');
    if (overlay) {
      overlay.remove();
    }
  } finally {
    // Asegurar que el blur overlay se remueva siempre
    const overlay = document.getElementById('facturacion-blur');
    if (overlay) {
      overlay.remove();
    }
  }
}

function buildFacturaPayload() {
  const t = calcularTotales();
  return {
    cliente: state.carrito.cliente,
    items: state.carrito.items.map(it => ({
      id: it.id, nombre: it.nombre, cantidad: it.cantidad, precio_unit: it.precio, iva: it.iva, unidad: it.unidad
    })),
    descuentos: {
      porcentaje: state.carrito.descPorcentaje,
      monto: state.carrito.descMonto,
      motivo: state.carrito.descMotivo
    },
    logistica: state.carrito.logistica,
  pagos: state.carrito.pagos, // simulación (puede alimentar tu backend)
    totales: calcularTotales(),
    metadata: {
      origen: "pos-web",
      fecha: new Date().toISOString()
    }
  };
}

// ========================== Atajos ==========================
function handleHotkeys(e) {
  if (e.ctrlKey && e.key.toLowerCase() === "k") {
    e.preventDefault();
    $("#inputBuscar").focus();
    $("#inputBuscar").select();
    return;
  }
  const open = (sel) => { const id = sel.startsWith('#') ? sel.slice(1) : sel; if (window.openModalById) window.openModalById(id); };
  switch (e.key) {
    case "F1": e.preventDefault(); open("#modalAtajos"); break;
    case "F4": {
      e.preventDefault();
      try {
        const modalEl = document.getElementById('clientSearchModal');
        if (modalEl && window.bootstrap?.Modal) {
          const modal = window.bootstrap.Modal.getOrCreateInstance(modalEl);
          modal.show();
          setTimeout(() => document.getElementById('clientSearchInput')?.focus(), 200);
        }
      } catch(_) {}
      break;
    }
    case "F2": {
      e.preventDefault();
      const el = document.getElementById('offCarrito');
      if (el) bootstrap.Offcanvas.getOrCreateInstance(el).toggle();
      break;
    }
    case "F6": e.preventDefault(); open("#modalDescuentos"); break;
    case "F7": e.preventDefault(); open("#modalLogistica"); break;
    case "F8": e.preventDefault();
      if (typeof openPaymentSimulator === "function") {
        try { openPaymentSimulator(); } catch (_) {}
      } else {
        try { openExternalSimulator(); } catch (_) {}
      }
      break;
    case "F9": e.preventDefault(); imprimirPresupuesto(); break;
    case "F10": e.preventDefault(); facturar(); break;
  }
}

// Activar atajos globales en esta vista (evitar interferir al escribir)
document.addEventListener('keydown', (e) => {
  const tag = (e.target && e.target.tagName) ? e.target.tagName.toLowerCase() : '';
  const isTyping = tag === 'input' || tag === 'textarea' || tag === 'select' || e.target?.isContentEditable;
  // Permitir Ctrl+K aunque estÃ© escribiendo; bloquear otras teclas cuando escribe
  if (isTyping && !(e.ctrlKey && e.key.toLowerCase() === 'k')) return;
  try { handleHotkeys(e); } catch(_) {}
});

// ========================== Tema ==========================
function toggleTheme() {
  const doc = document.documentElement;
  const now = doc.getAttribute("data-bs-theme") === "dark" ? "light" : "dark";
  doc.setAttribute("data-bs-theme", now);
  state.tema = now;
  save();
}

// ========================== Toast básico ==========================
function toast(msg) {
  const div = document.createElement("div");
  div.className = "position-fixed top-0 end-0 p-3";
  div.style.zIndex = 1080;
  div.innerHTML = `
    <div class="toast align-items-center text-bg-dark border-0 show" role="alert">
      <div class="d-flex">
        <div class="toast-body">${msg}</div>
        <button type="button" class="btn-close btn-close-white me-2 m-auto" data-bs-dismiss="toast"></button>
      </div>
    </div>`;
  document.body.appendChild(div);
  setTimeout(() => div.remove(), 2500);
}

// ========================== Imágenes (lazy loading - Mejorado de scripts.js) ==========================

/***************************************
 * Obtener Imagen del Producto (Usando Caché)
 ***************************************/
async function obtenerImagenProducto(productId) {
    const defaultImage = "/static/img/default.jpg";
    const cacheKey = `img_cache_${productId}`;
    const cachedImage = sessionStorage.getItem(cacheKey);

    if (cachedImage) {
        return cachedImage;
    }

    const imageChecks = [1, 2, 3].map(i => ({
        url: getImageUrl(productId, i),
        index: i
    }));

    const results = await Promise.all(
        imageChecks.map(check =>
            imageExists(check.url, productId, check.index)
                .then(exists => ({ url: check.url, exists }))
        )
    );

    const firstValidImage = results.find(result => result.exists)?.url;
    const finalImage = firstValidImage || defaultImage;

    sessionStorage.setItem(cacheKey, finalImage);
    return finalImage;
}

// Variante grid: usar medium (compatible con scripts.js)
async function obtenerImagenProductoForGrid(productId){
  return await obtenerImagenProducto(productId);
}

function getImageUrl(productId, index, size='medium'){
  return `https://productimages.familiabercomat.com/${size}/${productId}_000_00${index}.jpg`;
}

async function imageExists(url, productId, index) {
  const cacheKey = `img_cache_${productId}_${index}`;
  const cachedResult = localStorage.getItem(cacheKey);
  if (cachedResult !== null) {
    return cachedResult === 'true';
  }
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      localStorage.setItem(cacheKey, 'true');
      resolve(true);
    };
    img.onerror = () => {
      localStorage.setItem(cacheKey, 'false');
      resolve(false);
    };
    img.src = url;
  });
}

async function cargarImagenesCards(productos){
  for(const p of productos){
    const card = document.querySelector(`.card[data-product-id="${p.id}"]`);
    if(card){
      const imageUrl = await obtenerImagenProducto(p.id);
      const img = card.querySelector('.product-image');
      img.setAttribute('data-src', imageUrl);
    }
  }
  initLazyLoading(); // Activar lazy loading después de actualizar data-src
}

function initLazyLoading() {
    const lazyImages = document.querySelectorAll("img.lazyload");

    if ("IntersectionObserver" in window) {
        const observer = new IntersectionObserver((entries, observer) => {
            entries.forEach(entry => {
                if (entry.isIntersecting) {
                    const img = entry.target;
                    const dataSrc = img.getAttribute("data-src");
                    const container = img.closest(".image-container");
                    const spinner = container ? container.querySelector(".image-spinner") : null;
                    const skeleton = container ? container.querySelector(".image-skeleton") : null;

                    if (dataSrc) {
                        img.src = dataSrc;
                        img.onload = () => {
                            if (spinner) spinner.style.display = "none"; // Ocultar spinner cuando la imagen carga
                            if (skeleton) skeleton.style.display = "none"; // Ocultar skeleton
                            img.classList.add("loaded");
                            img.classList.remove("lazyload");
                            observer.unobserve(img);
                        };
                        img.onerror = () => {
                            if (spinner) spinner.style.display = "none"; // Ocultar spinner si falla
                            if (skeleton) skeleton.style.display = "none"; // Ocultar skeleton
                            img.src = "/static/img/default.jpg"; // Imagen por defecto en caso de error
                        };
                        img.removeAttribute("data-src");
                    }
                }
            });
        }, {
            rootMargin: "100px",
            threshold: 0.1
        });

        lazyImages.forEach(img => {
            if (img.getAttribute("data-src")) {
                observer.observe(img);
            }
        });
    } else {
        // Fallback para navegadores sin IntersectionObserver
        lazyImages.forEach(img => {
            const dataSrc = img.getAttribute("data-src");
            if (dataSrc) {
                img.src = dataSrc;
                img.onload = () => {
                    const container = img.closest(".image-container");
                    const spinner = container ? container.querySelector(".image-spinner") : null;
                    const skeleton = container ? container.querySelector(".image-skeleton") : null;
                    if (spinner) spinner.style.display = "none";
                    if (skeleton) skeleton.style.display = "none";
                };
                img.removeAttribute("data-src");
            }
        });
    }
}










// ========================== Compat layer (generic front) ==========================
// Optional generic filter pipeline for alternate DOM (search/category/coverage/store/signos)
window.products = window.products || null;
window.filteredProducts = window.filteredProducts || [];
window.currentPage = window.currentPage || 1;

function ensureProductsSource(){
  if (Array.isArray(window.products)) return window.products;
  try {
    // Derivar de state.productos si existe
    const arr = Array.isArray(state?.productos) ? state.productos : [];
    window.products = arr.map(p => ({
      numero_producto: p.id,
      nombre_producto: p.nombre,
      nombre_producto_normalizado: (p.nombre||'').toLowerCase(),
      categoria_producto: p.categoria,
      grupo_cobertura: p.grupo_cobertura,
      store_number: state?.filtros?.store || '',
      signo: (Number(p.stock||0) > 0 ? '+' : (Number(p.stock||0) === 0 ? '0' : '-')),
      precio_final_con_descuento: String(p.precio||0).replace('.', ','),
    }));
    return window.products;
  } catch(_) { return []; }
}

function filterProducts() {
  const products = ensureProductsSource();
  const searchTerms = (document.getElementById('search')?.value || '')
    .trim().toLowerCase().split(' ').filter(Boolean);

  const category  = document.getElementById("categoryFilter")?.value || "";
  const coverage  = document.getElementById("coverageGroupFilter")?.value || "";
  const store     = document.getElementById("storeFilter")?.value || "";
  const excludeSpecial = !!document.getElementById("excludeSpecialCategories")?.checked;
  const minPrice = parseFloat(document.getElementById("minPrice")?.value) || 0;
  const maxPrice = parseFloat(document.getElementById("maxPrice")?.value) || Infinity;

  // Filtros de stock
  const signoMas   = !!document.getElementById("signoMas")?.checked;
  const signoMenos = !!document.getElementById("signoMenos")?.checked;
  const signoCero  = !!document.getElementById("cero")?.checked;

  // Orden
  const sortOrder = (document.getElementById("sortOrder")?.value) || 'relevancia';

  const excludeWords = ["outlet","outle","2da","saldo","lote","@","//","pedido","outl"];

  const norm = (s) => String(s||'').toLowerCase();

  // --- Filtrar ---
  let filtered = products.filter(product => {
    const productNameNorm = norm(product["nombre_producto_normalizado"] || product["nombre_producto"]);
    const productNumber   = product["numero_producto"] ? String(product["numero_producto"]) : "";
    const productSigno    = product["signo"] || "0";

    const matchesSearch = searchTerms.length === 0 || searchTerms.every(term =>
      productNameNorm.includes(term) || productNumber.includes(term)
    );

    const matchesCategory = !category || product["categoria_producto"] === category;
    const matchesCoverage = !coverage || product["grupo_cobertura"] === coverage;
    const matchesStore    = !store || product["store_number"] === store;

    const rawPrice = String(product["precio_final_con_descuento"] ?? "0").replace(/\./g,"").replace(",", ".");
    const productPrice = parseFloat(rawPrice) || 0;
    const matchesPrice = productPrice >= minPrice && productPrice <= maxPrice;

    const excludeSpecialFilter = excludeSpecial
      ? !excludeWords.some(word =>
          productNameNorm.includes(word) ||
          productNameNorm.startsWith(word) ||
          productNameNorm.endsWith(word)
        )
      : true;

    // Si todos los checks de signo están destildados, no pasa ninguno (regla actual)
    const matchesSigno =
      (signoMas   && productSigno === "+") ||
      (signoMenos && productSigno === "-") ||
      (signoCero  && productSigno === "0");

    return matchesSearch && matchesCategory && matchesCoverage && matchesStore &&
           matchesPrice && excludeSpecialFilter && matchesSigno;
  });

  // --- Orden ---
  const getPrice = (p) => parseFloat(String(p["precio_final_con_descuento"] ?? "0").replace(/\./g,"").replace(",", ".")) || 0;
  const getName  = (p) => norm(p["nombre_producto"] || p["nombre_producto_normalizado"]);
  const getRelScore = (p) => {
    if (searchTerms.length === 0) return 0;
    const name = norm(p["nombre_producto_normalizado"] || p["nombre_producto"]);
    const num  = String(p["numero_producto"] || "");
    let score = 0;
    for (const t of searchTerms) {
      if (!t) continue;
      if (name.includes(t)) score += 2;
      if (num.includes(t))  score += 1;
    }
    return -score; // negativo: menor = más relevante
  };

  switch (sortOrder) {
    case 'precio_asc':
      filtered.sort((a,b) => getPrice(a) - getPrice(b));
      break;
    case 'precio_desc':
      filtered.sort((a,b) => getPrice(b) - getPrice(a));
      break;
    case 'alfabetico':
      filtered.sort((a,b) => getName(a).localeCompare(getName(b)));
      break;
    default: // relevancia
      filtered.sort((a,b) => getRelScore(a) - getRelScore(b));
      break;
  }

  return filtered;
}

// Optional wiring for a generic UI
function wireGenericFilters(){
  if (!document.getElementById('productList')) return; // only if generic UI exists
  const apply = () => {
    try{ showSpinner?.(); }catch{}
    try {
      window.filteredProducts = filterProducts();
      displayProducts(window.filteredProducts);
      updatePagination?.(window.filteredProducts.length);
    } finally { try{ hideSpinner?.(); }catch{} }
  };
  ['search','categoryFilter','coverageGroupFilter','storeFilter','excludeSpecialCategories','minPrice','maxPrice','signoMas','signoMenos','cero','sortOrder'].forEach(id => {
    document.getElementById(id)?.addEventListener('input', apply);
    document.getElementById(id)?.addEventListener('change', apply);
  });
  apply();
}

document.addEventListener('DOMContentLoaded', wireGenericFilters);

// ========================== Scanner (QR / Barras) ==========================
let _scanRAF = null; let _scanFrame = 0; let _scanBusy = false; let _scanStop = false;
function scanCode(video) {
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d", { willReadFrequently: true });
  _scanStop = false; _scanFrame = 0; _scanBusy = false;
  const tick = () => {
    if (_scanStop) return;
    _scanRAF = requestAnimationFrame(tick);
    if (video.readyState !== video.HAVE_ENOUGH_DATA) return;
    try {
      canvas.width = video.videoWidth; canvas.height = video.videoHeight;
      context.drawImage(video, 0, 0, canvas.width, canvas.height);
      const imageData = context.getImageData(0, 0, canvas.width, canvas.height);
      const qr = (window.jsQR) && window.jsQR(imageData.data, imageData.width, imageData.height);
      if (qr && qr.data) { handleScanResult(qr.data); return; }
      _scanFrame++; if (_scanFrame % 6 !== 0) return; if (_scanBusy) return;
      if (!(window.Quagga && typeof Quagga.decodeSingle === 'function')) return;
      _scanBusy = true;
      const dataUrl = canvas.toDataURL("image/png");
      Quagga.decodeSingle({ src: dataUrl, numOfWorkers: 0, decoder: { readers: ["code_128_reader","ean_reader","ean_8_reader","upc_reader"] } }, result => {
        _scanBusy = false; if (_scanStop) return;
        if (result && result.codeResult && result.codeResult.code) { handleScanResult(result.codeResult.code); }
      });
    } catch (err) { console.error("scanCode error:", err); }
  };
  _scanRAF = requestAnimationFrame(tick);
}
function stopScanner() { _scanStop = true; try { if (_scanRAF) cancelAnimationFrame(_scanRAF); } catch {} _scanRAF = null; _scanBusy = false; }

function handleScanResult(code) {
  try { stopScanner(); } catch {}
  // Cerrar modal scanner si existe
  try {
    const el = document.getElementById("scannerModal");
    if (el) {
      if (window.bootstrap?.Modal) window.bootstrap.Modal.getOrCreateInstance(el).hide();
      else { el.classList.remove('show'); el.style.display = 'none'; document.querySelector('.modal-backdrop')?.remove(); }
    }
  } catch (e) { console.warn('No se pudo cerrar scannerModal', e); }

  let productCode = String(code || '').trim();
  try { const m = productCode.match(/^(?:https?:\/\/[^ ]*\/)?([^\/\s]+)\.html$/i); if (m && m[1]) productCode = m[1]; } catch {}
  const selectedStore = document.getElementById("storeFilter")?.value || document.getElementById('storeFilterRetail')?.value || (state?.filtros?.store) || (window.lastStore || 'BA001GC');

  fetch(`/api/productos/by_code?code=${encodeURIComponent(productCode)}&store=${encodeURIComponent(selectedStore)}`)
    .then(r => r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`)))
    .then(data => {
      if (!Array.isArray(data) || !data.length) { try { showToast?.("warning", `Producto no encontrado para: ${productCode}`); } catch {} return; }
      const p = data[0];
      showQuantityModalFromScan(
        p.numero_producto || productCode,
        p.nombre_producto || 'Producto',
        p.precio_final_con_descuento ?? p.precio_final_con_iva ?? 0
      );
    })
    .catch(err => { console.error("Error al buscar producto:", err); try { showToast?.("danger", "Error al buscar el producto escaneado."); } catch {} });
}

function parseMoneyToNumber(val) {
  if (typeof val === 'number') return val;
  const s = String(val || '').trim(); if (!s) return 0;
  const comma = s.lastIndexOf(','); const dot = s.lastIndexOf('.');
  if (comma > dot) { return parseFloat(s.replace(/\./g,'').replace(',','.')) || 0; }
  return parseFloat(s.replace(/[^\d.]/g,'')) || 0;
}

function showQuantityModalFromScan(productId, productName, price) {
  const parsedPrice = parseMoneyToNumber(price);
  // Intentar usar modal retail si existe; si no, IDs genéricos
  const hasRetail = !!document.getElementById('quantityModalRetail');
  if (hasRetail) {
    const p = (state?.productos || []).find(x => String(x.id) === String(productId)) || { id: productId, nombre: productName, precio: parsedPrice, multiplo: 1, unidad: 'Un', iva: 21 };
    try { prepareQuantityModalFromButton({ dataset: { id: p.id, name: p.nombre, precio: p.precio, multiplo: p.multiplo, unidad: p.unidad, iva: p.iva } }, p); } catch {}
    try { window.openModalById ? window.openModalById('quantityModalRetail') : (bootstrap?.Modal ? bootstrap.Modal.getOrCreateInstance('#quantityModalRetail').show() : (document.getElementById('quantityModalRetail').style.display='block')); } catch {}
    return;
  }
  // IDs genéricos
  const product = ensureProductsSource().find(p => String(p.numero_producto) === String(productId)) || { numero_producto: productId, nombre_producto: productName, precio_final_con_descuento: parsedPrice, precio_final_con_iva: parsedPrice, multiplo: 1, unidad_medida: 'Un' };
  const multiplo = Number(product.multiplo || 1);
  const unidadMedida = product.unidad_medida || 'Un';
  const precioLista = parseMoneyToNumber(product.precio_final_con_iva);
  window.currentProductToAdd = { productId, productName, price: parsedPrice, multiplo, unidadMedida, precioLista };
  try {
    document.getElementById('quantityModalProductName').textContent = productName;
    document.getElementById('quantityModalProductPrice').textContent = '$' + (parsedPrice).toLocaleString('es-AR', {minimumFractionDigits:2, maximumFractionDigits:2});
    const input = document.getElementById('quantityInput'); input.min = multiplo; const cantidadInicial = (typeof validarCantidad==='function'? validarCantidad(multiplo, multiplo) : multiplo); input.value = cantidadInicial;
    document.getElementById('quantityModalUnitMeasure').textContent = unidadMedida;
    const cajasElement = document.getElementById('quantityModalCajas'); cajasElement.textContent = (typeof calcularCajas==='function'? calcularCajas(cantidadInicial, multiplo, unidadMedida) : '');
    if (typeof updateTotal==='function') updateTotal();
    const modalElement = document.getElementById('quantityModal');
    const modal = (window.bootstrap?.Modal) ? window.bootstrap.Modal.getOrCreateInstance(modalElement) : null;
    if (modal) modal.show(); else { modalElement.style.display='block'; modalElement.classList.add('show'); }
    modalElement.addEventListener('shown.bs.modal', function(){ input.focus(); }, { once:true });
    input.addEventListener('keydown', function(e){ if (e.key === 'Enter') { e.preventDefault(); document.querySelector('#quantityModal .modal-footer .btn-primary')?.focus(); } });
  } catch {}
}

// Expose function for inline onclick usage
try {
  window.openExternalSimulator = function(){
    if (typeof openPaymentSimulator === 'function') {
      openPaymentSimulator();
      return;
    }
    try {
      const total = Number(_cartTotalForSimulator());
      if (!total || total <= 0) {
        try {
          if (typeof showToast === 'function') {
            showToast('info', 'Agrega productos al carrito para simular pagos.');
          } else if (typeof toast === 'function') {
            toast('Agrega productos al carrito para simular pagos.');
          }
        } catch (_) {
          try { toast('Agrega productos al carrito para simular pagos.'); } catch (__) {}
        }
        return;
      }
      const base = SIM_V5_URL || '/maestros/simulador/';
      const sep = base.includes('?') ? '&' : '?';
      const url = `${base}${sep}total=${total.toFixed(2)}&ts=${Date.now()}`;
      window.open(url, '_blank');
    } catch (err) {
      console.error('openExternalSimulator fallback error', err);
    }
  };
} catch(_) {}


// =============== Helpers for attributes modal ===============
// Simple normalizer (accents, trim, lowercase)
function _norm(s){
  try { return String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase(); }
  catch { return String(s ?? "").trim().toLowerCase(); }
}

// Dynamic renderer for product attributes
function renderAttributesGroupedDynamic(attrs){
  const wrap = document.getElementById('productDetailsAttrsGroups');
  if (!wrap) return;
  try{
    const items = Array.isArray(attrs) ? attrs : [];
    // Mapear a { name, value } (ignorando descripción)
    const rows = items.map((a) => {
      if (Array.isArray(a)){
        return { name: a[2] ?? a[0] ?? '', value: a[3] ?? a[1] ?? '' };
      }
      return { name: a?.AttributeName ?? a?.name ?? a?.Nombre ?? '', value: a?.AttributeValue ?? a?.value ?? a?.Valor ?? '' };
    }).filter(it => {
      const k = _norm(it?.name);
      const isDesc = (k === 'descripcion' || k === 'descripcion corta' || k === 'descripcion_larga');
      const hasVal = (String(it?.value ?? '')).trim().length > 0;
      const hasName = (String(it?.name ?? '')).trim().length > 0;
      return !isDesc && hasVal && hasName;
    });

    // Limpiar y construir 3 columnas (lg), 2 (md), 1 (xs)
    wrap.innerHTML = '';
    const cols = 3;
    const perCol = Math.ceil(rows.length / cols);
    for (let i = 0; i < cols; i++){
      const slice = rows.slice(i*perCol, (i+1)*perCol);
      if (!slice.length) continue;
      const col = document.createElement('div');
      col.className = 'col-12 col-md-6 col-lg-4';
      const card = document.createElement('div');
      card.className = 'card border-0 shadow-sm h-100';
      const body = document.createElement('div');
      body.className = 'card-body';
      const table = document.createElement('table');
      table.className = 'table table-sm align-middle mb-0';
      const tb = document.createElement('tbody');
      slice.forEach(r => {
        const tr = document.createElement('tr');
        const th = document.createElement('th'); th.className = 'text-body-secondary fw-normal'; th.style.width = '45%'; th.textContent = String(r.name);
        const td = document.createElement('td'); td.textContent = String(r.value);
        tr.appendChild(th); tr.appendChild(td); tb.appendChild(tr);
      });
      table.appendChild(tb); body.appendChild(table); card.appendChild(body); col.appendChild(card); wrap.appendChild(col);
    }

    // Quick specs (opcional)
    try {
      const quick = document.getElementById('productDetailsQuickSpecs');
      if (quick){
        const prefer = ['marca','modelo','color','medidas','dimensiones','material'];
        const found = rows.filter(r => prefer.includes(_norm(r.name))).slice(0,4);
        quick.innerHTML = found.map(r => `<span class="me-3"><strong>${r.name}:</strong> ${r.value}</span>`).join('');
      }
    } catch(_){}
  } catch(e){
    console.warn('renderAttributesGroupedDynamic error', e);
  }
}

/***************************************
 * Funciones de Limpieza de Caché (scripts.js compatible)
 ***************************************/

// Función para limpiar caché de imágenes
function clearImageCache() {
  const keys = Object.keys(localStorage);
  keys.forEach(key => {
    if (key.startsWith('img_cache_')) {
      localStorage.removeItem(key);
    }
  });
}

function limpiarCacheImagenes() {
    const keys = Object.keys(localStorage);
    keys.forEach(key => {
        if (key.startsWith("img_cache_")) {
            localStorage.removeItem(key);
        }
    });
}

function limpiarCacheCada24Horas() {
    const cacheKey = "ultimaLimpiezaCache";
    const ultimaLimpieza = localStorage.getItem(cacheKey);
    const ahora = Date.now();
    const unDiaEnMilisegundos = 24 * 60 * 60 * 1000;

    if (!ultimaLimpieza || (ahora - parseInt(ultimaLimpieza, 10)) > unDiaEnMilisegundos) {
        limpiarCacheImagenes();
        localStorage.setItem(cacheKey, ahora.toString());
    }
}

function detectarHardRefresh() {
    const navigationEntries = performance.getEntriesByType("navigation");

    if (navigationEntries.length > 0 && navigationEntries[0].type === "reload") {
        if (sessionStorage.getItem("ultimaRecarga") === "soft") {
            limpiarCacheImagenes();
        }
        sessionStorage.setItem("ultimaRecarga", "hard");
    } else {
        sessionStorage.setItem("ultimaRecarga", "soft");
    }
}

// Ejecutar limpieza al cargar la página
document.addEventListener("DOMContentLoaded", () => {
    limpiarCacheCada24Horas();
    detectarHardRefresh();
});

function applySimulatorEnvelope(envelope){
  if (!envelope || envelope.type !== 'simulator:payment-selection') return;
  try {
    const normalize = (value) => Math.round((Number(value) || 0) * 100) / 100;
    const payments = (Array.isArray(envelope.lines) ? envelope.lines : []).map((line) => ({
      tipo: line.method_label || line.method_code || '',
      tarjeta: line.brand_label || line.brand || '',
      cuotas: line.installments != null ? Number(line.installments) : 1,
      interes: normalize(line.interest_pct),
      monto: normalize(line.amount_base),
      referencia: '',
      banco: line.bank_label || '',
      adquiriente: line.acquirer_label || '',
      plan: line.plan_label || '',
      coef: line.coef != null ? Number(line.coef) : null,
      total: line.amount_final != null ? normalize(line.amount_final) : null,
    }));
    state.carrito.pagos = payments;
    if (window.cart) {
      window.cart.pagos = payments;
      window.cart.simulator_totals = envelope.totals || null;
    }
    state.carrito.simulator_totals = envelope.totals || null;
    if (typeof renderSimuladorPagos === 'function') {
      renderSimuladorPagos();
    } else if (typeof renderSimuladorPagosPOS === 'function') {
      renderSimuladorPagosPOS();
    }
    if (typeof save === 'function') save();
    if (typeof saveCartRemote === 'function') saveCartRemote();
    try { toast('Medios de pago actualizados desde el simulador.'); } catch (_) {}
  } catch (err) {
    console.error('applySimulatorEnvelope error', err);
    try { toast('No se pudo aplicar el resultado del simulador.'); } catch (_) {}
  }
}

window.addEventListener('message', (event) => {
  try {
    const data = event?.data;
    if (data && data.type === 'simulator:payment-selection') {
      applySimulatorEnvelope(data);
    }
  } catch (err) {
    console.error('Simulator message handler error', err);
  }
});

// Cerrar bloque principal de inicialización (DOMContentLoaded)
});

// ========================================
// FUNCIONES PARA TOASTS PROFESIONALES
// ========================================

function showToast(message, type = 'info', duration = 5000) {
  const toastContainer = document.querySelector('.toast-container');
  if (!toastContainer) return;
  
  const toastId = 'toast-' + Date.now();
  const iconMap = {
    success: 'bi-check-circle-fill',
    warning: 'bi-exclamation-triangle-fill', 
    danger: 'bi-x-circle-fill',
    info: 'bi-info-circle-fill'
  };
  
  const titleMap = {
    success: 'Éxito',
    warning: 'Advertencia',
    danger: 'Error', 
    info: 'Información'
  };
  
  const toastHtml = `
    <div class="toast toast-${type} animate-slide-right" id="${toastId}" role="alert" aria-live="assertive" aria-atomic="true" data-bs-delay="${duration}">
      <div class="toast-header">
        <i class="bi ${iconMap[type]} text-${type} me-2"></i>
        <strong class="me-auto">${titleMap[type]}</strong>
        <small class="text-muted">${new Date().toLocaleTimeString()}</small>
        <button type="button" class="btn-close" data-bs-dismiss="toast" aria-label="Cerrar"></button>
      </div>
      <div class="toast-body">
        ${message}
      </div>
    </div>
  `;
  
  toastContainer.insertAdjacentHTML('beforeend', toastHtml);
  
  const toastElement = document.getElementById(toastId);
  const toast = new bootstrap.Toast(toastElement);
  
  toast.show();
  
  // Remover el toast del DOM después de que se oculte
  toastElement.addEventListener('hidden.bs.toast', () => {
    toastElement.remove();
  });
  
  return toast;
}

// Funciones helper específicas
window.showSuccessToast = (message, duration) => showToast(message, 'success', duration);
window.showWarningToast = (message, duration) => showToast(message, 'warning', duration);
window.showErrorToast = (message, duration) => showToast(message, 'danger', duration);
window.showInfoToast = (message, duration) => showToast(message, 'info', duration);

// ========================================
// FUNCIONES PARA CARRITO MEJORADO
// ========================================

// Sistema de backup del carrito
let carritoBackup = null;

function guardarBackupCarrito() {
  console.log('Guardando backup del carrito...'); // Debug
  
  try {
    const backup = {
      timestamp: new Date().toISOString(),
      cliente: {
        lblCliente: document.getElementById('lblCliente')?.textContent || 'Consumidor Final',
        lblClienteDoc: document.getElementById('lblClienteDoc')?.textContent || '',
        lblClienteContacto: document.getElementById('lblClienteContacto')?.textContent || '',
        lblClienteDireccion: document.getElementById('lblClienteDireccion')?.textContent || '',
        lblPresupuestoInfo: document.getElementById('lblPresupuestoInfo')?.textContent || ''
      },
      productos: [],
      totales: {
        subtotal: document.getElementById('totSubtotal')?.textContent || '$ 0,00',
        descuentos: document.getElementById('totDescuentos')?.textContent || '$ 0,00',
        impuestos: document.getElementById('totImpuestos')?.textContent || '$ 0,00',
        total: document.getElementById('totTotal')?.textContent || '$ 0,00',
        peso: document.getElementById('totPeso')?.textContent || '0 kg / 0'
      },
      observaciones: document.getElementById('cartObservationsRetail')?.value || '',
      contador: document.getElementById('cartItemCount')?.textContent || '0'
    };
    
    // Guardar productos del carrito
    const listaCarrito = document.getElementById('listCarrito');
    if (listaCarrito) {
      const items = listaCarrito.querySelectorAll('.cart-item, .list-group-item');
      items.forEach((item, index) => {
        if (item.id !== 'emptyCartMessage') {
          backup.productos.push({
            index: index,
            html: item.outerHTML,
            id: item.id || `item_${index}`
          });
        }
      });
    }
    
    carritoBackup = backup;
    console.log('Backup guardado:', backup); // Debug
    
    // Actualizar botón de restaurar
    actualizarBotonRestaurar();
    
    // Mostrar toast de confirmación de backup
    showInfoToast(`Backup del carrito guardado (${backup.productos.length} productos)`);
    
    return backup;
  } catch (error) {
    console.error('Error al guardar backup del carrito:', error);
    showErrorToast('Error al guardar el backup del carrito');
    return null;
  }
}

function restaurarBackupCarrito() {
  if (!carritoBackup) {
    showWarningToast('No hay backup disponible para restaurar');
    return false;
  }
  
  console.log('Restaurando backup del carrito...'); // Debug
  
  try {
    // Restaurar cliente
    const clienteElements = carritoBackup.cliente;
    for (const [id, value] of Object.entries(clienteElements)) {
      const element = document.getElementById(id);
      if (element) {
        element.textContent = value;
      }
    }
    
    // Restaurar productos
    const listaCarrito = document.getElementById('listCarrito');
    if (listaCarrito) {
      // Limpiar carrito actual
      listaCarrito.innerHTML = '';
      
      // Restaurar productos del backup
      if (carritoBackup.productos.length > 0) {
        carritoBackup.productos.forEach(producto => {
          listaCarrito.insertAdjacentHTML('beforeend', producto.html);
        });
      } else {
        // Mostrar mensaje de carrito vacío
        listaCarrito.innerHTML = `
          <div class="text-center text-muted py-5" id="emptyCartMessage">
            <i class="bi bi-cart-x display-4 text-muted"></i>
            <p class="mt-2">No hay productos en el carrito</p>
            <small>Agrega productos desde el catálogo</small>
          </div>
        `;
      }
    }
    
    // Restaurar totales
    const totales = carritoBackup.totales;
    for (const [key, value] of Object.entries(totales)) {
      const elementId = key === 'peso' ? 'totPeso' : `tot${key.charAt(0).toUpperCase() + key.slice(1)}`;
      const element = document.getElementById(elementId);
      if (element) {
        element.textContent = value;
      }
    }
    
    // Restaurar observaciones
    const obsTextarea = document.getElementById('cartObservationsRetail');
    if (obsTextarea) {
      obsTextarea.value = carritoBackup.observaciones;
    }
    
    // Restaurar contador
    const cartItemCount = document.getElementById('cartItemCount');
    if (cartItemCount) {
      cartItemCount.textContent = carritoBackup.contador;
    }
    
    console.log('Carrito restaurado exitosamente'); // Debug
    showSuccessToast(`Carrito restaurado (${carritoBackup.productos.length} productos)`);
    
    // Limpiar backup después de restaurar
    carritoBackup = null;
    actualizarBotonRestaurar();
    
    return true;
  } catch (error) {
    console.error('Error al restaurar backup del carrito:', error);
    showErrorToast('Error al restaurar el carrito');
    return false;
  }
}

function mostrarOpcionRestaurar() {
  if (!carritoBackup) return;
  
  const fecha = new Date(carritoBackup.timestamp).toLocaleString();
  showCustomConfirm(
    'Restaurar Carrito',
    `¿Desea restaurar el carrito limpiado hace un momento?<br><small class="text-muted">Backup del ${fecha} - ${carritoBackup.productos.length} productos</small>`,
    function() {
      restaurarBackupCarrito();
    },
    'info'
  );
}

// Modal de confirmación personalizado
function showCustomConfirm(title, message, onConfirm, type = 'warning') {
  const modalId = 'customConfirmModal_' + Date.now();
  const confirmBtnId = 'confirmBtn_' + Date.now();
  
  // Remover modal existente si existe
  const existingModal = document.querySelector('.modal[id*="customConfirmModal"]');
  if (existingModal) {
    existingModal.remove();
  }
  
  const iconMap = {
    warning: 'bi-exclamation-triangle-fill text-warning',
    danger: 'bi-x-circle-fill text-danger',
    info: 'bi-info-circle-fill text-info'
  };
  
  const modalHtml = `
    <div class="modal fade animate-fade-in" id="${modalId}" tabindex="-1" aria-hidden="true">
      <div class="modal-dialog modal-dialog-centered animate-scale-in">
        <div class="modal-content">
          <div class="modal-header border-0">
            <h5 class="modal-title d-flex align-items-center gap-2">
              <i class="bi ${iconMap[type]}"></i>
              ${title}
            </h5>
            <button type="button" class="btn-close" data-bs-dismiss="modal"></button>
          </div>
          <div class="modal-body">
            <p class="mb-0">${message}</p>
          </div>
          <div class="modal-footer border-0">
            <button type="button" class="btn btn-outline-secondary" data-bs-dismiss="modal">
              <i class="bi bi-x"></i> Cancelar
            </button>
            <button type="button" class="btn btn-${type === 'danger' ? 'danger' : 'primary'}" id="${confirmBtnId}">
              <i class="bi bi-check"></i> Confirmar
            </button>
          </div>
        </div>
      </div>
    </div>
  `;
  
  document.body.insertAdjacentHTML('beforeend', modalHtml);
  
  const modalElement = document.getElementById(modalId);
  const modal = new bootstrap.Modal(modalElement);
  const confirmBtn = document.getElementById(confirmBtnId);
  
  // Event listener para el botón de confirmación
  confirmBtn.addEventListener('click', function() {
    console.log('Botón confirmar clickeado'); // Para debug
    modal.hide();
    
    // Ejecutar callback después de un pequeño delay para permitir que el modal se cierre
    setTimeout(() => {
      if (typeof onConfirm === 'function') {
        try {
          onConfirm();
        } catch (error) {
          console.error('Error ejecutando callback de confirmación:', error);
        }
      }
    }, 100);
  });
  
  // Mostrar el modal
  modal.show();
  
  // Limpiar modal del DOM al cerrarlo
  modalElement.addEventListener('hidden.bs.modal', function() {
    modalElement.remove();
  });
  
  // Retornar referencia del modal para uso externo si es necesario
  return modal;
}

// Función para limpiar todo el carrito (productos + cliente)
function limpiarTodoCarrito() {
  console.log('Iniciando limpieza total del carrito (productos + cliente)...'); // Debug
  
  // Verificar si el carrito tiene contenido para hacer backup
  const listaCarrito = document.getElementById('listCarrito');
  const items = listaCarrito ? listaCarrito.querySelectorAll('.cart-item, .list-group-item:not(#emptyCartMessage)') : [];
  const tieneProductos = items.length > 0;
  const clienteTexto = document.getElementById('lblCliente');
  const tieneCliente = clienteTexto && clienteTexto.textContent !== 'Consumidor Final';
  
  let mensaje = '¿Está seguro de que desea limpiar todo el carrito?';
  if (tieneProductos || tieneCliente) {
    mensaje += '<br><small class="text-muted">Esta acción eliminará todos los productos y el cliente seleccionado</small>';
  } else {
    mensaje += '<br><small class="text-muted">El carrito ya está vacío</small>';
  }
  
  showCustomConfirm(
    'Limpiar Carrito Completo',
    mensaje,
    function() {
      console.log('Confirmación aceptada, limpiando carrito completo...'); // Debug
      
      // Solo hacer backup si hay contenido que respaldar
      let backup = null;
      if (tieneProductos || tieneCliente) {
        backup = guardarBackupCarrito();
        console.log('Backup creado porque hay contenido:', backup); // Debug
      } else {
        console.log('No se creó backup: carrito ya vacío'); // Debug
      }
      
      try {
        // Limpiar productos del carrito
        console.log('Limpiando productos...'); // Debug
        limpiarProductosCarrito();
        
        // Limpiar cliente
        console.log('Limpiando cliente...'); // Debug
        limpiarClienteSeleccionado();
        
        // Limpiar observaciones
        console.log('Limpiando observaciones...'); // Debug
        const obsTextarea = document.getElementById('cartObservationsRetail');
        if (obsTextarea) {
          obsTextarea.value = '';
          console.log('Observaciones limpiadas'); // Debug
        }
        
        // Actualizar contador
        console.log('Actualizando contador...'); // Debug
        actualizarContadorCarrito();
        
        // Mostrar toast apropiado según si se creó backup
        if (backup) {
          showSuccessToast('Carrito limpiado - Backup creado por si necesitas restaurar');
          actualizarBotonRestaurar();
        } else {
          showInfoToast('Carrito reiniciado - No había contenido para respaldar');
        }
        
        console.log('Limpieza total completada exitosamente'); // Debug
      } catch (error) {
        console.error('Error en limpieza total del carrito:', error);
        showErrorToast('Error al limpiar el carrito');
      }
    },
    'danger'
  );
}

// Función para limpiar solo el cliente
function limpiarClienteSeleccionado() {
  console.log('Ejecutando limpiarClienteSeleccionado...'); // Debug
  
  try {
    // Limpiar elementos del cliente
    const clientElements = {
      'lblCliente': 'Consumidor Final',
      'lblClienteDoc': '',
      'lblClienteContacto': '',
      'lblClienteDireccion': '',
      'lblPresupuestoInfo': ''
    };
    
    for (const [id, defaultValue] of Object.entries(clientElements)) {
      const element = document.getElementById(id);
      if (element) {
        element.textContent = defaultValue;
        console.log(`Elemento ${id} limpiado`); // Debug
      }
    }
    
    // Limpiar otros posibles campos del cliente
    const clientFields = ['client-name', 'client-nit', 'client-codigo', 'client-categoria'];
    clientFields.forEach(fieldId => {
      const field = document.getElementById(fieldId);
      if (field) {
        field.value = '';
        console.log(`Campo ${fieldId} limpiado`); // Debug
      }
    });
    
    // Limpiar texto del cliente seleccionado si existe
    const clienteTexto = document.querySelector('#clienteSeleccionado .client-text');
    if (clienteTexto) {
      clienteTexto.textContent = 'No hay cliente seleccionado';
      console.log('Texto del cliente seleccionado limpiado'); // Debug
    }
    
    // Si existe una función global para limpiar cliente, la llamamos
    if (typeof window.limpiarCliente === 'function') {
      console.log('Llamando función global limpiarCliente'); // Debug
      window.limpiarCliente();
    }
    
    // Otras posibles funciones globales
    if (typeof window.clearClient === 'function') {
      console.log('Llamando función global clearClient'); // Debug
      window.clearClient();
    }
    
    if (typeof window.resetClient === 'function') {
      console.log('Llamando función global resetClient'); // Debug
      window.resetClient();
    }
    
    showInfoToast('Cliente removido del carrito');
    console.log('Cliente limpiado exitosamente'); // Debug
    
  } catch (error) {
    console.error('Error al limpiar cliente:', error);
    showErrorToast('Error al limpiar el cliente');
  }
}

// Función para limpiar solo productos
function limpiarSoloProductos() {
  console.log('Iniciando limpieza de productos...'); // Debug
  
  // Verificar si hay productos para limpiar
  const listaCarrito = document.getElementById('listCarrito');
  const items = listaCarrito ? listaCarrito.querySelectorAll('.cart-item, .list-group-item:not(#emptyCartMessage)') : [];
  const tieneProductos = items.length > 0;
  
  let mensaje = '¿Está seguro de que desea eliminar todos los productos del carrito?';
  if (tieneProductos) {
    mensaje += '<br><small class="text-muted">El cliente se mantendrá</small>';
  } else {
    mensaje += '<br><small class="text-muted">No hay productos en el carrito</small>';
  }
  
  showCustomConfirm(
    'Limpiar Productos',
    mensaje,
    function() {
      console.log('Confirmación aceptada, limpiando productos...'); // Debug
      
      // Solo hacer backup si hay productos que respaldar
      let backup = null;
      if (tieneProductos) {
        backup = guardarBackupCarrito();
        console.log('Backup creado porque hay productos:', backup); // Debug
      } else {
        console.log('No se creó backup: no hay productos'); // Debug
      }
      
      try {
        limpiarProductosCarrito();
        actualizarContadorCarrito();
        
        // Mostrar toast apropiado según si había productos
        if (backup) {
          showWarningToast('Productos removidos del carrito - Backup creado');
          actualizarBotonRestaurar();
        } else {
          showInfoToast('No había productos para eliminar');
        }
        
        console.log('Productos limpiados exitosamente'); // Debug
      } catch (error) {
        console.error('Error al limpiar productos:', error);
        showErrorToast('Error al limpiar los productos');
      }
    },
    'warning'
  );
}

// Función auxiliar para limpiar productos del DOM y llamar funciones globales
function limpiarProductosCarrito() {
  console.log('Ejecutando limpiarProductosCarrito...'); // Debug
  
  // Limpiar del DOM
  const listaCarrito = document.getElementById('listCarrito');
  if (listaCarrito) {
    // Remover todos los items del carrito excepto el mensaje vacío
    const items = listaCarrito.querySelectorAll('.cart-item, .list-group-item');
    console.log(`Encontrados ${items.length} items para eliminar`); // Debug
    items.forEach(item => {
      if (!item.id || item.id !== 'emptyCartMessage') {
        item.remove();
      }
    });
    
    // También intentar limpiar si hay items con otras clases
    const otherItems = listaCarrito.querySelectorAll('div:not(#emptyCartMessage)');
    otherItems.forEach(item => {
      if (item.id !== 'emptyCartMessage') {
        item.remove();
      }
    });
  }
  
  // Llamar función global si existe (función original del carrito)
  if (typeof window.limpiarCarrito === 'function') {
    console.log('Llamando función global limpiarCarrito'); // Debug
    window.limpiarCarrito();
  }
  
  // Llamar otras posibles funciones globales
  if (typeof window.clearCart === 'function') {
    console.log('Llamando función global clearCart'); // Debug
    window.clearCart();
  }
  
  // Resetear totales manualmente
  try {
    const elements = {
      totSubtotal: document.getElementById('totSubtotal'),
      totDescuentos: document.getElementById('totDescuentos'),
      totImpuestos: document.getElementById('totImpuestos'),
      totTotal: document.getElementById('totTotal'),
      totPeso: document.getElementById('totPeso')
    };
    
    if (elements.totSubtotal) elements.totSubtotal.textContent = '$ 0,00';
    if (elements.totDescuentos) elements.totDescuentos.textContent = '$ 0,00';
    if (elements.totImpuestos) elements.totImpuestos.textContent = '$ 0,00';
    if (elements.totTotal) elements.totTotal.textContent = '$ 0,00';
    if (elements.totPeso) elements.totPeso.textContent = '0 kg / 0';
    
    console.log('Totales reseteados'); // Debug
  } catch (error) {
    console.error('Error reseteando totales:', error);
  }
  
  // Forzar actualización del mensaje de carrito vacío
  setTimeout(() => {
    const mensajeVacio = document.getElementById('emptyCartMessage');
    if (mensajeVacio) {
      mensajeVacio.style.display = 'block';
    }
  }, 100);
}

// Función para actualizar el contador de items
function actualizarContadorCarrito() {
  const contador = document.getElementById('cartItemCount');
  const listaCarrito = document.getElementById('listCarrito');
  const mensajeVacio = document.getElementById('emptyCartMessage');
  
  if (!contador) return;
  
  // Contar items (esto debería integrarse con la lógica existente del carrito)
  const items = listaCarrito.querySelectorAll('.cart-item').length;
  contador.textContent = items;
  
  // Mostrar/ocultar mensaje de carrito vacío
  if (mensajeVacio) {
    mensajeVacio.style.display = items === 0 ? 'block' : 'none';
  }
  
  // Animar el contador cuando cambie
  contador.classList.add('animate-pulse');
  setTimeout(() => contador.classList.remove('animate-pulse'), 1000);
}

// Función para mostrar/ocultar botón de restaurar
function actualizarBotonRestaurar() {
  const btnRestaurar = document.getElementById('btnRestaurarCarrito');
  if (btnRestaurar) {
    if (carritoBackup && carritoBackup.productos.length > 0) {
      btnRestaurar.style.display = 'inline-block';
      const fecha = new Date(carritoBackup.timestamp).toLocaleTimeString();
      btnRestaurar.title = `Restaurar backup del ${fecha} (${carritoBackup.productos.length} productos)`;
    } else {
      btnRestaurar.style.display = 'none';
    }
  }
}

// ========================================
// INICIALIZACIÓN DE EVENT LISTENERS
// ========================================

// Event listeners para los nuevos botones
document.addEventListener('DOMContentLoaded', function() {
  // Agregar efectos de entrada a modales
  const modals = document.querySelectorAll('.modal');
  
  modals.forEach(modal => {
    modal.addEventListener('show.bs.modal', function() {
      this.classList.add('animate-fade-in');
      const dialog = this.querySelector('.modal-dialog');
      if (dialog) {
        dialog.classList.add('animate-scale-in');
      }
    });
    
    modal.addEventListener('hide.bs.modal', function() {
      this.classList.remove('animate-fade-in');
      const dialog = this.querySelector('.modal-dialog');
      if (dialog) {
        dialog.classList.remove('animate-scale-in');
      }
    });
  });
  
  // Agregar efectos a offcanvas
  const offcanvases = document.querySelectorAll('.offcanvas');
  
  offcanvases.forEach(offcanvas => {
    offcanvas.addEventListener('show.bs.offcanvas', function() {
      this.classList.add('animate-slide-right');
    });
    
    offcanvas.addEventListener('hide.bs.offcanvas', function() {
      this.classList.remove('animate-slide-right');
    });
  });
  
  // Mejorar el spinner overlay
  const spinner = document.getElementById('spinner');
  if (spinner) {
    // Override de funciones globales si existen
    window.showSpinner = function(message = 'Procesando solicitud...') {
      const textEl = spinner.querySelector('.loading-text');
      if (textEl) {
        textEl.innerHTML = `<i class="bi bi-gear"></i> ${message}`;
      }
      spinner.style.display = 'flex';
    };
    
    window.hideSpinner = function() {
      spinner.style.display = 'none';
    };
  }
  
  // Botón limpiar todo el carrito
  const btnLimpiarTodo = document.getElementById('btnLimpiarTodoCarrito');
  if (btnLimpiarTodo) {
    btnLimpiarTodo.addEventListener('click', limpiarTodoCarrito);
  }
  
  // Botón limpiar solo cliente
  const btnLimpiarCliente = document.getElementById('btnLimpiarCliente');
  if (btnLimpiarCliente) {
    btnLimpiarCliente.addEventListener('click', limpiarClienteSeleccionado);
  }
  
  // Botón limpiar solo productos
  const btnLimpiarProductos = document.getElementById('btnLimpiarProductos');
  if (btnLimpiarProductos) {
    btnLimpiarProductos.addEventListener('click', limpiarSoloProductos);
  }
  
  // Botón restaurar carrito
  const btnRestaurar = document.getElementById('btnRestaurarCarrito');
  if (btnRestaurar) {
    btnRestaurar.addEventListener('click', function() {
      mostrarOpcionRestaurar();
    });
  }
  
  // Inicializar contador y botón de restaurar
  actualizarContadorCarrito();
  actualizarBotonRestaurar();
  
  // Observer para detectar cambios en el carrito
  const listaCarrito = document.getElementById('listCarrito');
  if (listaCarrito) {
    const observer = new MutationObserver(function(mutations) {
      mutations.forEach(function(mutation) {
        if (mutation.type === 'childList') {
          actualizarContadorCarrito();
          actualizarBotonRestaurar();
        }
      });
    });
    
    observer.observe(listaCarrito, {
      childList: true,
      subtree: true
    });
  }
});
