(function () {
  'use strict';

  const STORAGE_KEY = 'delivery-control-99:data:v2';
  const LEGACY_KEY = 'delivery-control-99:records:v1';
  const $ = function (selector) { return document.querySelector(selector); };
  const money = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
  const integer = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 });
  const decimal = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 });
  const state = { days: [], refuels: [], activeSession: null, editingRefuelId: null, toastTimer: null };

  function localDate(date) {
    const d = date || new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  function monthKey(date) { return String(date || '').slice(0, 7); }
  function brl(value) { return money.format(Number(value) || 0); }
  function kmText(value) { return integer.format(Number(value) || 0) + ' km'; }
  function safe(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }
  function parseDate(value) {
    const parts = String(value || '').split('-').map(Number);
    return new Date(parts[0], (parts[1] || 1) - 1, parts[2] || 1, 12, 0, 0);
  }
  function prettyDate(value, options) {
    return parseDate(value).toLocaleDateString('pt-BR', options || { day: '2-digit', month: 'short' }).replace('.', '');
  }
  function timeText(value) {
    if (!value) return '—';
    return new Date(value).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  }
  function durationText(start, end) {
    const ms = new Date(end).getTime() - new Date(start).getTime();
    if (!Number.isFinite(ms) || ms < 0) return '—';
    const mins = Math.floor(ms / 60000);
    return Math.floor(mins / 60) + 'h ' + String(mins % 60).padStart(2, '0') + 'min';
  }
  function createId() {
    return (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : 'dc-' + Date.now() + '-' + Math.random().toString(16).slice(2);
  }
  function migrateLegacy(records) {
    if (!Array.isArray(records)) return [];
    return records.filter(function (r) {
      return r && typeof r.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(r.date);
    }).map(function (r) {
      return {
        id: String(r.id || createId()), date: r.date,
        trips: Math.max(0, Math.floor(Number(r.trips) || 0)),
        gross: Math.max(0, Number(r.gross) || 0),
        legacyFuel: Math.max(0, Number(r.fuel) || 0),
        legacy: true
      };
    });
  }
  function normalizeDay(day) {
    if (!day || typeof day.date !== 'string') return null;
    const result = {
      id: String(day.id || createId()), date: day.date,
      trips: Math.max(0, Math.floor(Number(day.trips) || 0)),
      gross: Math.max(0, Number(day.gross) || 0),
      legacy: Boolean(day.legacy)
    };
    if (result.legacy) result.legacyFuel = Math.max(0, Number(day.legacyFuel) || 0);
    else {
      result.kmStart = Math.max(0, Number(day.kmStart) || 0);
      result.kmEnd = Math.max(result.kmStart, Number(day.kmEnd) || 0);
      result.fuelType = day.fuelType === 'gasolina' ? 'gasolina' : 'etanol';
      result.startAt = day.startAt || null;
      result.endAt = day.endAt || null;
    }
    return result;
  }
  function normalizeRefuel(refuel) {
    if (!refuel || typeof refuel.date !== 'string') return null;
    return {
      id: String(refuel.id || createId()), date: refuel.date,
      createdAt: refuel.createdAt || (refuel.date + 'T12:00:00'),
      km: Math.max(0, Number(refuel.km) || 0),
      liters: Math.max(0, Number(refuel.liters) || 0),
      total: Math.max(0, Number(refuel.total) || 0),
      fuelType: refuel.fuelType === 'gasolina' ? 'gasolina' : 'etanol'
    };
  }
  function loadData() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        state.days = (Array.isArray(parsed.days) ? parsed.days : []).map(normalizeDay).filter(Boolean);
        state.refuels = (Array.isArray(parsed.refuels) ? parsed.refuels : []).map(normalizeRefuel).filter(Boolean);
        state.activeSession = parsed.activeSession || null;
        if (state.activeSession) {
          state.activeSession.kmStart = Math.max(0, Number(state.activeSession.kmStart) || 0);
          state.activeSession.fuelType = state.activeSession.fuelType === 'gasolina' ? 'gasolina' : 'etanol';
        }
        return;
      }
    } catch (error) {
      console.error('Não foi possível ler a nova base local.', error);
    }
    try {
      const old = JSON.parse(localStorage.getItem(LEGACY_KEY) || '[]');
      state.days = migrateLegacy(old);
    } catch (error) {
      console.error('Não foi possível migrar os registros antigos.', error);
      state.days = [];
    }
    state.refuels = [];
    state.activeSession = null;
    persist();
  }
  function persist() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        version: 2, days: state.days, refuels: state.refuels, activeSession: state.activeSession
      }));
      return true;
    } catch (error) {
      showToast('Não foi possível salvar. Exporte um backup e libere espaço no navegador.');
      console.error(error);
      return false;
    }
  }
  function showToast(message) {
    const el = $('#toast');
    if (!el) return;
    el.textContent = message;
    el.classList.add('show');
    clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(function () { el.classList.remove('show'); }, 3200);
  }
  function selectedMonth() { return $('#monthFilter').value || monthKey(localDate()); }
  function monthDays() {
    return state.days.filter(function (d) { return monthKey(d.date) === selectedMonth(); })
      .sort(function (a, b) { return b.date.localeCompare(a.date) || String(b.endAt || '').localeCompare(String(a.endAt || '')); });
  }
  function refuelSort(a, b) {
    return a.date.localeCompare(b.date) || String(a.createdAt).localeCompare(String(b.createdAt));
  }
  function sortedRefuels() { return state.refuels.slice().sort(refuelSort); }
  function fuelStats(type) {
    const list = sortedRefuels();
    let distance = 0, liters = 0, cost = 0, cycles = 0;
    for (let i = 1; i < list.length; i++) {
      const previous = list[i - 1], current = list[i];
      if (previous.fuelType !== type || current.fuelType !== type) continue;
      const km = current.km - previous.km;
      if (km <= 0 || current.liters <= 0 || current.total <= 0) continue;
      distance += km;
      liters += current.liters;
      cost += current.total;
      cycles += 1;
    }
    if (!cycles || liters <= 0) return { cycles: 0, distance: 0, liters: 0, cost: 0, kmPerL: null, pricePerL: null, costPerKm: null };
    const kmPerL = distance / liters;
    const pricePerL = cost / liters;
    return { cycles: cycles, distance: distance, liters: liters, cost: cost, kmPerL: kmPerL, pricePerL: pricePerL, costPerKm: pricePerL / kmPerL };
  }
  function allFuelCostPerKm() {
    const ethanol = fuelStats('etanol'), gasoline = fuelStats('gasolina');
    const distance = ethanol.distance + gasoline.distance;
    const cost = ethanol.cost + gasoline.cost;
    return distance > 0 ? cost / distance : null;
  }
  function estimatedFuelForDay(day) {
    if (day.legacy) return { cost: Number(day.legacyFuel) || 0, legacy: true };
    const distance = Math.max(0, day.kmEnd - day.kmStart);
    if (!distance) return { cost: 0, legacy: false };
    const stats = fuelStats(day.fuelType);
    if (!stats.kmPerL || !stats.pricePerL) return null;
    return { cost: (distance / stats.kmPerL) * stats.pricePerL, legacy: false };
  }
  function latestOdometer() {
    const values = [];
    state.refuels.forEach(function (r) { values.push(r.km); });
    state.days.forEach(function (d) { if (!d.legacy) values.push(d.kmStart, d.kmEnd); });
    if (state.activeSession) values.push(state.activeSession.kmStart);
    return values.length ? Math.max.apply(null, values) : null;
  }
  function renderSession() {
    const active = state.activeSession;
    const startForm = $('#startForm'), closeForm = $('#closeForm'), host = $('#sessionState');
    if (!active) {
      host.innerHTML = '<div class="session-idle"><span class="idle-dot"></span><span>Nenhum expediente aberto</span></div>';
      startForm.hidden = false;
      closeForm.hidden = true;
      return;
    }
    const type = active.fuelType === 'gasolina' ? 'Gasolina' : 'Etanol';
    host.innerHTML = '<div class="active-session"><div class="active-left"><span class="active-status"><i></i> Corridas em andamento</span><div class="active-values">' +
      '<span>KM inicial<strong>' + kmText(active.kmStart) + '</strong></span>' +
      '<span>Início<strong>' + safe(prettyDate(active.date, { day: '2-digit', month: 'short' })) + ' · ' + timeText(active.startedAt) + '</strong></span>' +
      '<span>Combustível<strong>' + type + '</strong></span></div></div>' +
      '<button class="primary-btn" id="showCloseBtn" type="button">Finalizar corridas →</button></div>';
    startForm.hidden = true;
    closeForm.hidden = true;
    $('#showCloseBtn').addEventListener('click', function () {
      closeForm.hidden = false;
      $('#endKm').value = '';
      $('#closeTrips').value = '';
      $('#closeGross').value = '';
      updateClosePreview();
      $('#endKm').focus();
      closeForm.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    });
  }
  function updateClosePreview() {
    const active = state.activeSession;
    if (!active) return;
    const end = Number($('#endKm').value);
    const distance = Number.isFinite(end) && $('#endKm').value !== '' ? end - active.kmStart : null;
    $('#closeDistance').textContent = distance == null || distance < 0 ? '— km' : kmText(distance);
    const stats = fuelStats(active.fuelType);
    if (distance != null && distance >= 0 && stats.kmPerL && stats.pricePerL) {
      const cost = (distance / stats.kmPerL) * stats.pricePerL;
      $('#closeFuelCost').textContent = brl(cost);
      $('#closeFuelHint').textContent = 'Estimativa calculada com a média de ' + decimal.format(stats.kmPerL) + ' km/L e preço médio de ' + brl(stats.pricePerL) + '/L.';
    } else {
      $('#closeFuelCost').textContent = 'Aguardando dados';
      $('#closeFuelHint').textContent = 'Após dois abastecimentos completos consecutivos com esse combustível, o sistema calcula o custo por quilômetro e estima o consumo do dia.';
    }
  }
  function renderFuelStats() {
    const e = fuelStats('etanol'), g = fuelStats('gasolina');
    $('#ethanolEfficiency').textContent = e.kmPerL ? decimal.format(e.kmPerL) + ' km/L' : '— km/L';
    $('#ethanolPrice').textContent = e.pricePerL ? brl(e.pricePerL) + '/L' : '—';
    $('#ethanolCostKm').textContent = e.costPerKm ? brl(e.costPerKm) + '/km' : '—';
    $('#ethanolCycles').textContent = e.cycles ? e.cycles + (e.cycles === 1 ? ' ciclo calculado' : ' ciclos calculados') : 'Aguardando 2 abastecimentos';
    $('#gasolineEfficiency').textContent = g.kmPerL ? decimal.format(g.kmPerL) + ' km/L' : '— km/L';
    $('#gasolinePrice').textContent = g.pricePerL ? brl(g.pricePerL) + '/L' : '—';
    $('#gasolineCostKm').textContent = g.costPerKm ? brl(g.costPerKm) + '/km' : '—';
    $('#gasolineCycles').textContent = g.cycles ? g.cycles + (g.cycles === 1 ? ' ciclo calculado' : ' ciclos calculados') : 'Aguardando 2 abastecimentos';
  }
  function renderSummary() {
    const records = monthDays();
    let trips = 0, gross = 0, fuel = 0, knownDays = 0, distance = 0;
    records.forEach(function (d) {
      trips += d.trips;
      gross += d.gross;
      if (!d.legacy) distance += Math.max(0, d.kmEnd - d.kmStart);
      const estimate = estimatedFuelForDay(d);
      if (estimate) { fuel += estimate.cost; knownDays += 1; }
    });
    $('#grossTotal').textContent = brl(gross);
    $('#fuelTotal').textContent = brl(fuel);
    $('#netTotal').textContent = brl(gross - fuel);
    $('#netTotal').classList.toggle('negative', gross - fuel < 0);
    const missing = records.length - knownDays;
    $('#fuelTotalNote').textContent = missing > 0 ? (missing + (missing === 1 ? ' dia sem estimativa de combustível' : ' dias sem estimativa de combustível')) : 'Estimativa dos expedientes registrados';
    $('#tripTotal').textContent = integer.format(trips);
    $('#daysTotal').textContent = integer.format(records.length);
    $('#distanceTotal').textContent = kmText(distance);
    const costKm = allFuelCostPerKm();
    $('#costKmTotal').textContent = costKm ? brl(costKm) : '—';
    $('#recordCount').textContent = records.length + (records.length === 1 ? ' dia' : ' dias');
    const monthRefuels = state.refuels.filter(function (r) { return monthKey(r.date) === selectedMonth(); });
    const spent = monthRefuels.reduce(function (sum, r) { return sum + r.total; }, 0);
    $('#refuelCount').textContent = state.refuels.length + (state.refuels.length === 1 ? ' abastecimento' : ' abastecimentos');
    $('#refuelMonthTotal').textContent = 'Pago no mês: ' + brl(spent);
    renderDayHistory(records);
    renderRefuelHistory();
    renderFuelStats();
    renderChart();
    updateClosePreview();
  }
  function renderDayHistory(records) {
    const list = $('#historyList');
    if (!records.length) {
      list.innerHTML = '<div class="empty-state"><span class="empty-symbol">＋</span><strong>Nenhum dia fechado neste mês</strong><p>Quando você finalizar seu primeiro expediente, o resumo aparecerá aqui.</p></div>';
      return;
    }
    list.innerHTML = records.map(function (d) {
      const estimate = estimatedFuelForDay(d);
      const net = d.gross - (estimate ? estimate.cost : 0);
      const distance = d.legacy ? null : Math.max(0, d.kmEnd - d.kmStart);
      const detail = d.legacy ? 'Registro anterior' : (kmText(distance) + ' · ' + (d.fuelType === 'gasolina' ? 'Gasolina' : 'Etanol'));
      const fuelLabel = estimate ? brl(estimate.cost) : 'Sem média';
      const fuelNote = d.legacy ? 'combustível informado' : (estimate ? 'combustível estimado' : 'sem estimativa');
      const label = d.legacy ? 'Histórico antigo' : safe(d.date.split('-').reverse().join('/'));
      return '<article class="daily-row">' +
        '<div class="record-primary"><strong>' + safe(prettyDate(d.date, { weekday: 'short', day: '2-digit', month: 'short' })) + '</strong><small>' + label + ' · ' + safe(detail) + '</small></div>' +
        '<div class="record-value km-column"><strong>' + (distance == null ? '—' : integer.format(distance) + ' km') + '</strong><small>rodados</small></div>' +
        '<div class="record-value"><strong>' + integer.format(d.trips) + '</strong><small>corridas</small></div>' +
        '<div class="record-value"><strong>' + brl(d.gross) + '</strong><small>bruto</small></div>' +
        '<div class="record-value fuel-column"><strong>' + fuelLabel + '</strong><small>' + fuelNote + '</small></div>' +
        '<div class="record-actions">' + (!d.legacy ? '<button type="button" data-edit-day="' + safe(d.id) + '" aria-label="Editar fechamento">✎</button>' : '') +
        '<button type="button" data-delete-day="' + safe(d.id) + '" aria-label="Excluir fechamento">×</button></div>' +
        '</article>';
    }).join('');
  }
  function renderRefuelHistory() {
    const list = $('#refuelList');
    const records = state.refuels.slice().sort(refuelSort).reverse();
    if (!records.length) {
      list.innerHTML = '<div class="empty-state"><span class="empty-symbol">＋</span><strong>Nenhum abastecimento registrado</strong><p>Seus abastecimentos aparecerão aqui.</p></div>';
      return;
    }
    list.innerHTML = records.map(function (r) {
      const type = r.fuelType === 'gasolina' ? 'Gasolina' : 'Etanol';
      return '<article class="record-row">' +
        '<div class="record-primary"><strong>' + safe(prettyDate(r.date, { weekday: 'short', day: '2-digit', month: 'short' })) + ' · ' + type + '</strong><small>' + kmText(r.km) + '</small></div>' +
        '<div class="record-value liters-column"><strong>' + decimal.format(r.liters) + ' L</strong><small>abastecidos</small></div>' +
        '<div class="record-value"><strong>' + brl(r.total / r.liters) + '/L</strong><small>preço por litro</small></div>' +
        '<div class="record-value"><strong>' + brl(r.total) + '</strong><small>pago</small></div>' +
        '<div class="record-actions"><button type="button" data-edit-refuel="' + safe(r.id) + '" aria-label="Editar abastecimento">✎</button><button type="button" data-delete-refuel="' + safe(r.id) + '" aria-label="Excluir abastecimento">×</button></div>' +
        '</article>';
    }).join('');
  }
  function renderChart() {
    const chart = $('#weekChart');
    const key = selectedMonth();
    const parts = key.split('-').map(Number);
    const isCurrent = key === monthKey(localDate());
    const last = isCurrent ? parseDate(localDate()).getDate() : new Date(parts[0], parts[1], 0).getDate();
    const end = new Date(parts[0], parts[1] - 1, last, 12, 0, 0);
    const dates = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(end); d.setDate(d.getDate() - i); dates.push(localDate(d));
    }
    const values = dates.map(function (date) {
      const rows = state.days.filter(function (r) { return r.date === date; });
      if (!rows.length) return { date: date, value: null };
      const gross = rows.reduce(function (sum, r) { return sum + r.gross; }, 0);
      const cost = rows.reduce(function (sum, r) { const v = estimatedFuelForDay(r); return sum + (v ? v.cost : 0); }, 0);
      return { date: date, value: gross - cost };
    });
    if (!values.some(function (x) { return x.value != null; })) {
      chart.innerHTML = '<p class="empty-chart">Seus resultados diários aparecerão aqui.</p>';
      return;
    }
    const max = Math.max(1, ...values.map(function (x) { return x.value == null ? 0 : Math.abs(x.value); }));
    chart.innerHTML = values.map(function (x) {
      const exists = x.value != null;
      const height = exists ? Math.max(5, Math.round(Math.abs(x.value) / max * 88)) : 2;
      const cls = !exists ? '' : (x.value < 0 ? 'negative' : (x.date === localDate() ? 'today' : ''));
      const day = prettyDate(x.date, { weekday: 'short' }).slice(0, 3);
      return '<div class="chart-col"><div class="bar-wrap"><div class="bar ' + cls + '" style="height:' + height + 'px" title="' + (exists ? brl(x.value) : 'Sem registro') + '"></div></div><strong>' + (exists ? brl(x.value).replace(/\s/g, '') : '—') + '</strong><small>' + safe(day) + '</small></div>';
    }).join('');
  }
  function updateUnitPrice() {
    const liters = Number($('#refuelLiters').value), total = Number($('#refuelTotal').value);
    $('#unitPricePreview').textContent = liters > 0 && total > 0 ? brl(total / liters) + '/L' : 'R$ 0,00/L';
  }
  function startSession(event) {
    event.preventDefault();
    const km = Number($('#startKm').value);
    const type = $('#startFuelType').value;
    if (!Number.isFinite(km) || km < 0) { showToast('Informe uma quilometragem inicial válida.'); return; }
    const latest = latestOdometer();
    if (latest != null && km < latest) { showToast('O KM inicial não pode ser menor que o último KM registrado (' + kmText(latest) + ').'); return; }
    const today = localDate();
    const alreadyClosed = state.days.some(function (d) { return d.date === today && !d.legacy; });
    if (alreadyClosed) { showToast('Este dia já possui um fechamento. Edite o histórico caso precise corrigir.'); return; }
    state.activeSession = { id: createId(), date: today, startedAt: new Date().toISOString(), kmStart: km, fuelType: type };
    if (!persist()) return;
    $('#startForm').reset();
    renderSession();
    showToast('Expediente iniciado. Bom trabalho!');
  }
  function finishSession(event) {
    event.preventDefault();
    const active = state.activeSession;
    if (!active) return;
    const kmEnd = Number($('#endKm').value);
    const trips = Number($('#closeTrips').value);
    const gross = Number($('#closeGross').value);
    if (!Number.isFinite(kmEnd) || kmEnd < active.kmStart) { showToast('O KM final precisa ser igual ou maior que o KM inicial.'); return; }
    if (!Number.isInteger(trips) || trips < 0 || !Number.isFinite(gross) || gross < 0) { showToast('Confira a quantidade de corridas e o faturamento bruto.'); return; }
    const day = {
      id: active.id, date: active.date, startAt: active.startedAt, endAt: new Date().toISOString(),
      kmStart: active.kmStart, kmEnd: kmEnd, trips: trips, gross: gross, fuelType: active.fuelType, legacy: false
    };
    if (state.days.some(function (d) { return d.date === day.date && !d.legacy; })) {
      showToast('Já existe um fechamento para este dia. Confira o histórico.');
      return;
    }
    state.days.push(day);
    state.activeSession = null;
    if (!persist()) { state.days = state.days.filter(function (d) { return d.id !== day.id; }); state.activeSession = active; return; }
    $('#closeForm').reset();
    renderSession();
    renderSummary();
    showToast('Fechamento diário salvo com sucesso.');
  }
  function resetRefuelForm() {
    state.editingRefuelId = null;
    $('#refuelForm').reset();
    $('#refuelType').value = 'etanol';
    $('#refuelSaveBtn').textContent = 'Salvar abastecimento';
    $('#cancelRefuelEdit').hidden = true;
    updateUnitPrice();
  }
  function saveRefuel(event) {
    event.preventDefault();
    const date = localDate();
    const km = Number($('#refuelKm').value);
    const liters = Number($('#refuelLiters').value);
    const total = Number($('#refuelTotal').value);
    const fuelType = $('#refuelType').value;
    if (!Number.isFinite(km) || km < 0 || !Number.isFinite(liters) || liters <= 0 || !Number.isFinite(total) || total <= 0) {
      showToast('Confira a quilometragem, os litros e o valor pago.');
      return;
    }
    const latest = latestOdometer();
    if (!state.editingRefuelId && latest != null && km < latest) {
      showToast('O KM do abastecimento não pode ser menor que o último KM registrado (' + kmText(latest) + ').');
      return;
    }
    const item = { id: state.editingRefuelId || createId(), date: date, createdAt: new Date().toISOString(), km: km, liters: liters, total: total, fuelType: fuelType };
    if (state.editingRefuelId) {
      state.refuels = state.refuels.map(function (r) { return r.id === state.editingRefuelId ? item : r; });
    } else state.refuels.push(item);
    if (!persist()) return;
    resetRefuelForm();
    renderSummary();
    showToast('Abastecimento salvo. Médias atualizadas.');
  }
  function removeRefuel(id) {
    const item = state.refuels.find(function (r) { return r.id === id; });
    if (!item || !window.confirm('Excluir este abastecimento? As médias de consumo serão recalculadas.')) return;
    state.refuels = state.refuels.filter(function (r) { return r.id !== id; });
    if (!persist()) return;
    renderSummary();
    showToast('Abastecimento excluído e médias recalculadas.');
  }
  function removeDay(id) {
    const item = state.days.find(function (d) { return d.id === id; });
    if (!item || !window.confirm('Excluir este fechamento diário?')) return;
    state.days = state.days.filter(function (d) { return d.id !== id; });
    if (!persist()) return;
    renderSummary();
    showToast('Fechamento excluído.');
  }
  function openEditRefuel(id) {
    const r = state.refuels.find(function (x) { return x.id === id; });
    if (!r) return;
    $('#editDialogTitle').textContent = 'Editar abastecimento';
    $('#editForm').dataset.kind = 'refuel';
    $('#editForm').dataset.id = id;
    $('#editFields').innerHTML =
      '<div class="form-grid two">' +
      '<label class="field"><span>Data</span><input name="date" type="date" value="' + safe(r.date) + '" required></label>' +
      '<label class="field"><span>Combustível</span><select name="fuelType"><option value="etanol"' + (r.fuelType === 'etanol' ? ' selected' : '') + '>Etanol</option><option value="gasolina"' + (r.fuelType === 'gasolina' ? ' selected' : '') + '>Gasolina</option></select></label>' +
      '<label class="field"><span>KM da moto</span><input name="km" type="number" min="0" step="1" value="' + r.km + '" required></label>' +
      '<label class="field"><span>Litros</span><input name="liters" type="number" min="0.01" step="0.01" value="' + r.liters + '" required></label>' +
      '<label class="field"><span>Valor pago</span><input name="total" type="number" min="0.01" step="0.01" value="' + r.total + '" required></label>' +
      '</div>';
    $('#editDialog').showModal();
  }
  function openEditDay(id) {
    const d = state.days.find(function (x) { return x.id === id; });
    if (!d || d.legacy) return;
    $('#editDialogTitle').textContent = 'Editar fechamento diário';
    $('#editForm').dataset.kind = 'day';
    $('#editForm').dataset.id = id;
    $('#editFields').innerHTML =
      '<div class="form-grid two">' +
      '<label class="field"><span>Data</span><input name="date" type="date" value="' + safe(d.date) + '" required></label>' +
      '<label class="field"><span>Combustível utilizado</span><select name="fuelType"><option value="etanol"' + (d.fuelType === 'etanol' ? ' selected' : '') + '>Etanol</option><option value="gasolina"' + (d.fuelType === 'gasolina' ? ' selected' : '') + '>Gasolina</option></select></label>' +
      '<label class="field"><span>KM inicial</span><input name="kmStart" type="number" min="0" step="1" value="' + d.kmStart + '" required></label>' +
      '<label class="field"><span>KM final</span><input name="kmEnd" type="number" min="0" step="1" value="' + d.kmEnd + '" required></label>' +
      '<label class="field"><span>Quantidade de corridas</span><input name="trips" type="number" min="0" step="1" value="' + d.trips + '" required></label>' +
      '<label class="field"><span>Faturamento bruto</span><input name="gross" type="number" min="0" step="0.01" value="' + d.gross + '" required></label>' +
      '</div>';
    $('#editDialog').showModal();
  }
  function saveEdit(event) {
    event.preventDefault();
    const form = event.currentTarget, data = new FormData(form);
    const id = form.dataset.id;
    if (form.dataset.kind === 'refuel') {
      const km = Number(data.get('km')), liters = Number(data.get('liters')), total = Number(data.get('total'));
      const date = String(data.get('date') || '');
      if (!date || km < 0 || liters <= 0 || total <= 0 || ![km, liters, total].every(Number.isFinite)) { showToast('Confira os dados do abastecimento.'); return; }
      state.refuels = state.refuels.map(function (r) {
        if (r.id !== id) return r;
        return { id: r.id, date: date, createdAt: r.createdAt, km: km, liters: liters, total: total, fuelType: data.get('fuelType') === 'gasolina' ? 'gasolina' : 'etanol' };
      });
    } else if (form.dataset.kind === 'day') {
      const d = state.days.find(function (x) { return x.id === id; });
      const kmStart = Number(data.get('kmStart')), kmEnd = Number(data.get('kmEnd'));
      const trips = Number(data.get('trips')), gross = Number(data.get('gross')), date = String(data.get('date') || '');
      if (!d || !date || kmStart < 0 || kmEnd < kmStart || !Number.isInteger(trips) || trips < 0 || gross < 0 || ![kmStart, kmEnd, gross].every(Number.isFinite)) { showToast('Confira os dados do fechamento.'); return; }
      Object.assign(d, { date: date, kmStart: kmStart, kmEnd: kmEnd, trips: trips, gross: gross, fuelType: data.get('fuelType') === 'gasolina' ? 'gasolina' : 'etanol' });
    }
    if (!persist()) return;
    $('#editDialog').close();
    renderSummary();
    showToast('Registro atualizado. Indicadores recalculados.');
  }
  function exportBackup() {
    const payload = { app: 'Delivery Control', version: 2, exportedAt: new Date().toISOString(), days: state.days, refuels: state.refuels, activeSession: state.activeSession };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob), a = document.createElement('a');
    a.href = url; a.download = 'delivery-control-backup-' + localDate() + '.json';
    document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
    showToast('Backup exportado.');
  }
  function importBackup(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = function () {
      try {
        const payload = JSON.parse(String(reader.result || ''));
        let days = [], refuels = [], active = null;
        if (Array.isArray(payload)) days = migrateLegacy(payload);
        else if (payload && Array.isArray(payload.records)) days = migrateLegacy(payload.records);
        else if (payload && Array.isArray(payload.days) && Array.isArray(payload.refuels)) {
          days = payload.days.map(normalizeDay).filter(Boolean);
          refuels = payload.refuels.map(normalizeRefuel).filter(Boolean);
          active = payload.activeSession || null;
        } else throw new Error('Formato inválido');
        if (!window.confirm('O backup contém ' + days.length + ' fechamentos e ' + refuels.length + ' abastecimentos. A importação substituirá os dados atuais deste aparelho. Continuar?')) return;
        state.days = days; state.refuels = refuels; state.activeSession = active;
        if (!persist()) return;
        resetRefuelForm();
        renderSession(); renderSummary();
        showToast('Backup importado com sucesso.');
      } catch (error) {
        showToast('Não foi possível importar. Confira se o arquivo é um backup do Delivery Control.');
      }
      $('#importFile').value = '';
    };
    reader.onerror = function () { showToast('Falha ao ler o arquivo selecionado.'); };
    reader.readAsText(file);
  }
  function init() {
    loadData();
    $('#monthFilter').value = monthKey(localDate());
    $('#startForm').addEventListener('submit', startSession);
    $('#closeForm').addEventListener('submit', finishSession);
    $('#endKm').addEventListener('input', updateClosePreview);
    $('#cancelClose').addEventListener('click', function () { $('#closeForm').hidden = true; });
    ['refuelLiters', 'refuelTotal'].forEach(function (id) { $('#' + id).addEventListener('input', updateUnitPrice); });
    $('#refuelForm').addEventListener('submit', saveRefuel);
    $('#cancelRefuelEdit').addEventListener('click', resetRefuelForm);
    $('#monthFilter').addEventListener('change', renderSummary);
    $('#historyList').addEventListener('click', function (event) {
      const edit = event.target.closest('[data-edit-day]'), del = event.target.closest('[data-delete-day]');
      if (edit) openEditDay(edit.getAttribute('data-edit-day'));
      if (del) removeDay(del.getAttribute('data-delete-day'));
    });
    $('#refuelList').addEventListener('click', function (event) {
      const edit = event.target.closest('[data-edit-refuel]'), del = event.target.closest('[data-delete-refuel]');
      if (edit) openEditRefuel(edit.getAttribute('data-edit-refuel'));
      if (del) removeRefuel(del.getAttribute('data-delete-refuel'));
    });
    $('#editForm').addEventListener('submit', saveEdit);
    $('#editDialogClose').addEventListener('click', function () { $('#editDialog').close(); });
    $('#editCancel').addEventListener('click', function () { $('#editDialog').close(); });
    $('#exportBtn').addEventListener('click', exportBackup);
    $('#importBtn').addEventListener('click', function () { $('#importFile').click(); });
    $('#importFile').addEventListener('change', function (event) { importBackup(event.target.files && event.target.files[0]); });
    $('#clearBtn').addEventListener('click', function () {
      if (!state.days.length && !state.refuels.length && !state.activeSession) { showToast('Não há dados para apagar.'); return; }
      if (!window.confirm('Apagar fechamentos, abastecimentos e expediente aberto deste aparelho? Esta ação não pode ser desfeita. Exporte um backup antes, se precisar.')) return;
      state.days = []; state.refuels = []; state.activeSession = null;
      if (!persist()) return;
      resetRefuelForm(); renderSession(); renderSummary();
      showToast('Todos os dados foram apagados.');
    });
    $('#installHelp').addEventListener('click', function () {
      const dialog = $('#installDialog');
      if (typeof dialog.showModal === 'function') dialog.showModal();
      else window.alert('iPhone: abra no Safari, toque em Compartilhar e em Adicionar à Tela de Início. Android: abra no Chrome e escolha Instalar aplicativo.');
    });
    renderSession();
    renderSummary();
    updateUnitPrice();
    if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
      navigator.serviceWorker.register('./sw.js').catch(function (error) { console.warn('Modo offline indisponível:', error); });
    }
  }
  document.addEventListener('DOMContentLoaded', init);
})();