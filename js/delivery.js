(function () {
  'use strict';

  const STORAGE_KEY = 'delivery-control-99:records:v1';
  const $ = function (selector) { return document.querySelector(selector); };
  const money = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
  const number = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 });
  const state = { records: [], editingId: null, toastTimer: null };

  function localDate(date) {
    const d = date || new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }

  function monthKey(date) { return String(date || '').slice(0, 7); }
  function brl(value) { return money.format(Number(value) || 0); }
  function safe(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }
  function parseDate(value) {
    const parts = String(value).split('-').map(Number);
    return new Date(parts[0], parts[1] - 1, parts[2], 12, 0, 0);
  }
  function prettyDate(value, options) {
    return parseDate(value).toLocaleDateString('pt-BR', options || { day: '2-digit', month: 'short' }).replace('.', '');
  }
  function readRecords() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      return parsed.filter(function (r) {
        return r && typeof r.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(r.date);
      }).map(function (r) {
        return {
          id: String(r.id || createId()),
          date: r.date,
          trips: Math.max(0, Math.floor(Number(r.trips) || 0)),
          gross: Math.max(0, Number(r.gross) || 0),
          fuel: Math.max(0, Number(r.fuel) || 0)
        };
      });
    } catch (error) {
      console.error('Não foi possível ler os registros salvos.', error);
      return [];
    }
  }
  function createId() {
    return (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : 'dia-' + Date.now() + '-' + Math.random().toString(16).slice(2);
  }
  function persist() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state.records));
      return true;
    } catch (error) {
      showToast('Não foi possível salvar. Exporte um backup e libere espaço no navegador.');
      console.error(error);
      return false;
    }
  }
  function getMonthRecords(key) {
    return state.records.filter(function (r) { return monthKey(r.date) === key; }).sort(function (a, b) { return b.date.localeCompare(a.date); });
  }
  function totals(records) {
    return records.reduce(function (sum, r) {
      sum.trips += r.trips;
      sum.gross += r.gross;
      sum.fuel += r.fuel;
      sum.net += r.gross - r.fuel;
      return sum;
    }, { trips: 0, gross: 0, fuel: 0, net: 0 });
  }
  function showToast(message) {
    const el = $('#toast');
    el.textContent = message;
    el.classList.add('show');
    clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(function () { el.classList.remove('show'); }, 3000);
  }
  function selectedMonth() { return $('#monthFilter').value || monthKey(localDate()); }

  function renderSummary() {
    const records = getMonthRecords(selectedMonth());
    const sum = totals(records);
    $('#grossTotal').textContent = brl(sum.gross);
    $('#fuelTotal').textContent = brl(sum.fuel);
    $('#netTotal').textContent = brl(sum.net);
    $('#netTotal').classList.toggle('negative', sum.net < 0);
    $('#tripTotal').textContent = number.format(sum.trips);
    $('#daysTotal').textContent = number.format(records.length);
    $('#ticketAverage').textContent = brl(sum.trips ? sum.gross / sum.trips : 0);
    $('#dayAverage').textContent = brl(records.length ? sum.net / records.length : 0);
    $('#recordCount').textContent = records.length + (records.length === 1 ? ' registro' : ' registros');
    renderHistory(records);
    renderChart();
    renderProjection(records, sum);
  }

  function renderHistory(records) {
    const list = $('#historyList');
    if (!records.length) {
      list.innerHTML = '<div class="empty-state"><span class="empty-symbol">＋</span><strong>Nenhum dia registrado neste mês</strong><p>Quando você salvar seu primeiro dia, os resultados aparecerão aqui.</p></div>';
      return;
    }
    list.innerHTML = records.map(function (r) {
      const net = r.gross - r.fuel;
      const netClass = net < 0 ? 'negative' : '';
      return '<article class="history-row">' +
        '<div class="history-date"><strong>' + safe(prettyDate(r.date, { weekday: 'short', day: '2-digit', month: 'short' })) + '</strong><small>' + safe(r.date.split('-').reverse().join('/')) + '</small></div>' +
        '<div class="history-number"><strong>' + number.format(r.trips) + '</strong><small>corridas</small></div>' +
        '<div class="history-number"><strong>' + brl(r.gross) + '</strong><small>faturado</small></div>' +
        '<div class="history-number fuel-col"><strong>' + brl(r.fuel) + '</strong><small>etanol</small></div>' +
        '<div class="history-number net ' + netClass + '"><strong>' + brl(net) + '</strong><small>após etanol</small></div>' +
        '<div class="row-actions"><button type="button" data-edit="' + safe(r.id) + '" aria-label="Editar registro">✎</button><button type="button" data-delete="' + safe(r.id) + '" aria-label="Excluir registro">×</button></div>' +
      '</article>';
    }).join('');
  }

  function renderChart() {
    const chart = $('#weekChart');
    const key = selectedMonth();
    const parts = key.split('-').map(Number);
    const current = key === monthKey(localDate());
    const lastDay = current ? parseDate(localDate()).getDate() : new Date(parts[0], parts[1], 0).getDate();
    const end = new Date(parts[0], parts[1] - 1, lastDay, 12, 0, 0);
    const dates = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(end);
      d.setDate(d.getDate() - i);
      dates.push(localDate(d));
    }
    const values = dates.map(function (date) {
      const rec = state.records.find(function (r) { return r.date === date; });
      return { date: date, net: rec ? rec.gross - rec.fuel : null };
    });
    const max = Math.max(1, ...values.map(function (x) { return x.net == null ? 0 : Math.abs(x.net); }));
    if (!values.some(function (x) { return x.net != null; })) {
      chart.innerHTML = '<p class="empty-chart">Seus resultados diários aparecerão aqui.</p>';
      return;
    }
    chart.innerHTML = values.map(function (x) {
      const exists = x.net != null;
      const height = exists ? Math.max(6, Math.round(Math.abs(x.net) / max * 105)) : 3;
      const cls = !exists ? '' : (x.net < 0 ? 'negative' : (x.date === localDate() ? 'today' : ''));
      const day = prettyDate(x.date, { weekday: 'short' }).slice(0, 3);
      return '<div class="chart-col"><div class="bar-wrap"><div class="bar ' + cls + '" style="height:' + height + 'px" title="' + (exists ? brl(x.net) : 'Sem registro') + '"></div></div><strong>' + (exists ? brl(x.net).replace(/\s/g, '') : '—') + '</strong><small>' + safe(day) + '</small></div>';
    }).join('');
  }

  function renderProjection(records, sum) {
    const value = $('#projectionValue');
    const note = $('#projectionNote');
    if (records.length < 3) {
      value.textContent = 'Ainda sem projeção';
      note.textContent = 'Registre pelo menos 3 dias para estimar o mês.';
      return;
    }
    const estimate = (sum.net / records.length) * 22;
    value.textContent = brl(estimate);
    note.textContent = 'Mantendo sua média de ' + brl(sum.net / records.length) + ' por dia, em 22 dias trabalhados.';
  }

  function updateFormPreview() {
    const gross = Number($('#recordGross').value) || 0;
    const fuel = Number($('#recordFuel').value) || 0;
    $('#formNet').textContent = brl(gross - fuel);
    $('#formNet').style.color = gross - fuel < 0 ? '#c94b4b' : '';
  }

  function resetForm() {
    state.editingId = null;
    $('#recordForm').reset();
    $('#recordId').value = '';
    $('#recordDate').value = localDate();
    $('#formTitle').textContent = 'Registrar meu dia';
    $('#saveBtn').textContent = 'Salvar dia';
    $('#cancelEdit').hidden = true;
    updateFormPreview();
  }

  function editRecord(id) {
    const r = state.records.find(function (x) { return x.id === id; });
    if (!r) return;
    state.editingId = r.id;
    $('#recordId').value = r.id;
    $('#recordDate').value = r.date;
    $('#recordTrips').value = r.trips;
    $('#recordGross').value = r.gross.toFixed(2);
    $('#recordFuel').value = r.fuel.toFixed(2);
    $('#saveBtn').textContent = 'Salvar alterações';
    $('#cancelEdit').hidden = false;
    updateFormPreview();
    $('#formTitle').textContent = 'Editar lançamento';
    $('#recordForm').scrollIntoView({ behavior: 'smooth', block: 'center' });
    $('#recordTrips').focus({ preventScroll: true });
  }

  function saveRecord(event) {
    event.preventDefault();
    const date = $('#recordDate').value;
    const trips = Number($('#recordTrips').value);
    const gross = Number($('#recordGross').value);
    const fuel = Number($('#recordFuel').value);
    if (!date || !Number.isInteger(trips) || trips < 0 || !Number.isFinite(gross) || gross < 0 || !Number.isFinite(fuel) || fuel < 0) {
      showToast('Confira a data e os valores informados.');
      return;
    }
    const editingId = state.editingId;
    const duplicate = state.records.find(function (r) { return r.date === date && r.id !== editingId; });
    if (duplicate && !window.confirm('Já existe um lançamento para essa data. Deseja substituir os valores registrados?')) return;

    const isUpdate = Boolean(editingId || duplicate);
    const targetId = editingId || (duplicate ? duplicate.id : createId());
    state.records = state.records.filter(function (r) {
      return r.id !== editingId && (!duplicate || r.id !== duplicate.id);
    });
    state.records.push({ id: targetId, date: date, trips: trips, gross: gross, fuel: fuel });
    if (!persist()) return;
    $('#monthFilter').value = monthKey(date);
    resetForm();
    renderSummary();
    showToast(isUpdate ? 'Lançamento atualizado.' : 'Dia registrado com sucesso.');
  }

  function deleteRecord(id) {
    const r = state.records.find(function (x) { return x.id === id; });
    if (!r || !window.confirm('Excluir o lançamento de ' + r.date.split('-').reverse().join('/') + '?')) return;
    state.records = state.records.filter(function (x) { return x.id !== id; });
    if (!persist()) return;
    if (state.editingId === id) resetForm();
    renderSummary();
    showToast('Lançamento excluído.');
  }

  function downloadFile(name, content, type) {
    const blob = new Blob([content], { type: type });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }
  function exportBackup() {
    const payload = { app: 'Delivery Control', version: 1, exportedAt: new Date().toISOString(), records: state.records };
    downloadFile('delivery-control-backup-' + localDate() + '.json', JSON.stringify(payload, null, 2), 'application/json');
    showToast('Backup exportado.');
  }
  function importBackup(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = function () {
      try {
        const payload = JSON.parse(String(reader.result || ''));
        if (!payload || !Array.isArray(payload.records)) throw new Error('Formato inválido');
        const imported = payload.records.filter(function (r) {
          return r && /^\d{4}-\d{2}-\d{2}$/.test(String(r.date || '')) &&
            Number.isInteger(Number(r.trips)) && Number(r.trips) >= 0 &&
            Number.isFinite(Number(r.gross)) && Number(r.gross) >= 0 &&
            Number.isFinite(Number(r.fuel)) && Number(r.fuel) >= 0;
        }).map(function (r) {
          return { id: String(r.id || createId()), date: r.date, trips: Number(r.trips), gross: Number(r.gross), fuel: Number(r.fuel) };
        });
        if (!imported.length && payload.records.length) throw new Error('Nenhum registro válido encontrado');
        if (!window.confirm('O backup contém ' + imported.length + ' registros. A importação substituirá os dados atuais deste aparelho. Continuar?')) return;
        state.records = imported;
        if (!persist()) return;
        resetForm();
        renderSummary();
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
    state.records = readRecords();
    $('#recordDate').value = localDate();
    $('#monthFilter').value = monthKey(localDate());
    $('#recordForm').addEventListener('submit', saveRecord);
    ['recordGross', 'recordFuel'].forEach(function (id) { $('#' + id).addEventListener('input', updateFormPreview); });
    $('#monthFilter').addEventListener('change', renderSummary);
    $('#cancelEdit').addEventListener('click', function () {
      resetForm();
      $('#formTitle').textContent = 'Registrar meu dia';
    });
    $('#historyList').addEventListener('click', function (event) {
      const edit = event.target.closest('[data-edit]');
      const del = event.target.closest('[data-delete]');
      if (edit) editRecord(edit.getAttribute('data-edit'));
      if (del) deleteRecord(del.getAttribute('data-delete'));
    });
    $('#exportBtn').addEventListener('click', exportBackup);
    $('#importBtn').addEventListener('click', function () { $('#importFile').click(); });
    $('#importFile').addEventListener('change', function (event) { importBackup(event.target.files && event.target.files[0]); });
    $('#clearBtn').addEventListener('click', function () {
      if (!state.records.length) { showToast('Não há registros para apagar.'); return; }
      if (!window.confirm('Apagar todos os registros salvos neste aparelho? Esta ação não pode ser desfeita. Exporte um backup antes, se precisar.')) return;
      state.records = [];
      if (!persist()) return;
      resetForm();
      renderSummary();
      showToast('Todos os registros foram apagados.');
    });
    $('#installHelp').addEventListener('click', function () {
      const dialog = $('#installDialog');
      if (typeof dialog.showModal === 'function') dialog.showModal();
      else window.alert('iPhone: abra no Safari, toque em Compartilhar e em Adicionar à Tela de Início. Android: abra no Chrome e escolha Instalar aplicativo.');
    });
    renderSummary();
    updateFormPreview();

    if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
      navigator.serviceWorker.register('./sw.js').catch(function (error) { console.warn('Modo offline indisponível:', error); });
    }
  }

  document.addEventListener('DOMContentLoaded', init);
})();