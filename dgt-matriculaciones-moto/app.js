    // ── Constants ─────────────────────────────────────────────────────────────

    const PAGE_SIZE = 30;
    const START_YEAR = 2025;
    const MONTH_NAMES = ['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre'];

    const CHART_COLORS = [
      '#6366f1','#22d3ee','#f59e0b','#10b981','#f43f5e',
      '#a855f7','#3b82f6','#84cc16','#fb923c','#14b8a6',
      '#e879f9','#facc15','#60a5fa','#34d399','#fb7185',
    ];

    // ── State ─────────────────────────────────────────────────────────────────

    let rawData = [];
    let filteredData = [];
    let currentPage = 1;
    let pieChart = null;
    let comunidadProvinciaMap = new Map();

    // ── DOM refs ──────────────────────────────────────────────────────────────

    const selYear      = document.getElementById('sel-year');
    const selMonth     = document.getElementById('sel-month');
    const selBrand     = document.getElementById('sel-brand');
    const selComunidad = document.getElementById('sel-comunidad');
    const selProvince  = document.getElementById('sel-province');
    const inpCcMin    = document.getElementById('inp-cc-min');
    const inpCcMax    = document.getElementById('inp-cc-max');
    const btnReset    = document.getElementById('btn-reset');
    const tableBody   = document.getElementById('table-body');
    const tableWrap   = document.querySelector('.table-wrap');


    const btnPrev     = document.getElementById('btn-prev');
    const btnNext     = document.getElementById('btn-next');
    const pageDisplay = document.getElementById('page-display');
    const paginationInfo = document.getElementById('pagination-info');
    const chartWrap   = document.getElementById('chart-wrap');
    const chartEmpty  = document.getElementById('chart-empty');
    const chartTotal  = document.getElementById('chart-total');

    // ── Year/Month selectors ──────────────────────────────────────────────────

    function getDefaultYearMonth() {
      // Data for a new month is typically not published until a few days in,
      // so default to the previous month until day 5.
      const now = new Date();
      let year = now.getFullYear();
      let month = now.getMonth() + 1;
      if (now.getDate() < 5) {
        month -= 1;
        if (month < 1) { month = 12; year -= 1; }
      }
      return { year, month };
    }

    function buildSelectors() {
      const now = new Date();
      const curYear = now.getFullYear();

      for (let y = START_YEAR; y <= curYear; y++) {
        const opt = document.createElement('option');
        opt.value = y;
        opt.textContent = y;
        selYear.appendChild(opt);
      }

      const allOpt = document.createElement('option');
      allOpt.value = 'all';
      allOpt.textContent = 'Todos';
      selMonth.appendChild(allOpt);

      for (let m = 1; m <= 12; m++) {
        const opt = document.createElement('option');
        opt.value = String(m).padStart(2, '0');
        opt.textContent = MONTH_NAMES[m - 1];
        selMonth.appendChild(opt);
      }

      // Default to current month (previous month if day < 5), or Dec of start year if before start
      const { year: defYear, month: defMonth } = getDefaultYearMonth();
      selYear.value = defYear >= START_YEAR ? defYear : START_YEAR;
      selMonth.value = String(defMonth).padStart(2, '0');
    }

    function updateMonthOptions() {
      const curYear = new Date().getFullYear();
      const curMonth = new Date().getMonth() + 1;
      const selectedYear = parseInt(selYear.value, 10);
      const currentMonth = selectedYear === curYear ? curMonth : 12;

      Array.from(selMonth.options).forEach((opt) => {
        if (opt.value === 'all') { opt.disabled = false; return; }
        const month = parseInt(opt.value, 10);
        opt.disabled = month > currentMonth;
      });

      const selectedMonth = parseInt(selMonth.value, 10);
      if (!isNaN(selectedMonth) && selectedMonth > currentMonth) {
        selMonth.value = String(currentMonth).padStart(2, '0');
      }

      fetchData();
    }

    // ── CSV fetch + parse ─────────────────────────────────────────────────────

    function parseCSV(text) {
      const lines = text.trim().split('\n');
      if (lines.length < 2) return [];
      const headers = splitCSVLine(lines[0]);
      const rows = [];
      for (let i = 1; i < lines.length; i++) {
        const vals = splitCSVLine(lines[i]);
        if (vals.length !== headers.length) continue;
        const row = {};
        headers.forEach((h, idx) => { row[h] = vals[idx]; });
        row.COUNT = parseInt(row.COUNT, 10) || 0;
        row.CILINDRADA_ITV = parseInt(row.CILINDRADA_ITV, 10) || 0;
        rows.push(row);
      }
      return rows;
    }

    function splitCSVLine(line) {
      const result = [];
      let cur = '';
      let inQuote = false;
      for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (ch === '"') {
          inQuote = !inQuote;
        } else if (ch === ',' && !inQuote) {
          result.push(cur.trim());
          cur = '';
        } else {
          cur += ch;
        }
      }
      result.push(cur.trim());
      return result;
    }

    async function fetchData() {
      const year = selYear.value;
      const month = selMonth.value;
      const path = month === 'all'
        ? `/microdatos-etl/data/${year}/acumulado-marca-modelo-provincia-anual.csv`
        : `/microdatos-etl/data/${year}/${month}/acumulado-marca-modelo-provincia.csv`;

      rawData = [];

      const showSpinner = () => {
        tableWrap.classList.add('table-loading');
        const spinner = document.createElement('div');
        spinner.className = 'spinner-overlay';
        spinner.id = 'table-spinner';
        tableWrap.appendChild(spinner);
      };

      const hideSpinner = () => {
        const spinner = document.getElementById('table-spinner');
        if (spinner) spinner.remove();
        tableWrap.classList.remove('table-loading');
      };

      let loadError = false;
      let notFound = false;

      const spinnerTimeout = setTimeout(showSpinner, 500);

      try {
        const res = await fetch(path);
        if (res.status === 404) { notFound = true; throw new Error('Not found'); }
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const text = await res.text();
        rawData = parseCSV(text);
      } catch (e) {
        loadError = true;
        rawData = [];
      } finally {
        clearTimeout(spinnerTimeout);
        hideSpinner();
      }

      if (loadError) {
        showEmpty(notFound ? 'Sin datos para el mes seleccionado' : 'Error al cargar los datos. Inténtalo de nuevo.');
        filteredData = [];
        renderChart();
        return;
      }

      populateDropdowns();
      applyFiltersAndRender();
    }

    // ── Dropdowns ─────────────────────────────────────────────────────────────

    function populateDropdowns() {
      const brands = [...new Set(rawData.map(r => r.MARCA_ITV))].sort();

      // Build comunidad → provinces map
      comunidadProvinciaMap = new Map();
      for (const row of rawData) {
        const cc = row.COMUNIDAD_AUTONOMA;
        const pv = row.PROVINCIA_VEH;
        if (!comunidadProvinciaMap.has(cc)) comunidadProvinciaMap.set(cc, new Set());
        comunidadProvinciaMap.get(cc).add(pv);
      }

      const comunidades = [...comunidadProvinciaMap.keys()].sort();
      rebuildSelect(selBrand, brands, 'Todas las marcas');
      rebuildSelect(selComunidad, comunidades, 'Todas las comunidades');
      repopulateProvinces(selComunidad.value);
    }

    function repopulateProvinces(selectedComunidad) {
      let provinces;
      if (!selectedComunidad) {
        provinces = [...new Set(rawData.map(r => r.PROVINCIA_VEH))].sort();
      } else {
        provinces = [...(comunidadProvinciaMap.get(selectedComunidad) || [])].sort();
      }
      rebuildSelect(selProvince, provinces, 'Todas las provincias');
    }

    function rebuildSelect(sel, options, placeholder) {
      const prev = sel.value;
      sel.innerHTML = `<option value="">${placeholder}</option>`;
      options.forEach(v => {
        const opt = document.createElement('option');
        opt.value = v;
        opt.textContent = v;
        sel.appendChild(opt);
      });
      // Restore previous selection if still valid
      if (prev && options.includes(prev)) sel.value = prev;
      else sel.value = '';
    }

    // ── Filters ───────────────────────────────────────────────────────────────

    function applyFilters(data, filters) {
      const { brand, comunidad, province, ccMin, ccMax } = filters;
      return data.filter(row => {
        if (brand     && row.MARCA_ITV         !== brand)     return false;
        if (comunidad && row.COMUNIDAD_AUTONOMA !== comunidad) return false;
        if (province  && row.PROVINCIA_VEH      !== province)  return false;
        if (ccMin !== '' && !isNaN(ccMin) && row.CILINDRADA_ITV < Number(ccMin)) return false;
        if (ccMax !== '' && !isNaN(ccMax) && row.CILINDRADA_ITV > Number(ccMax)) return false;
        return true;
      });
    }

    function getFilters() {
      return {
        brand:     selBrand.value,
        comunidad: selComunidad.value,
        province:  selProvince.value,
        ccMin:     inpCcMin.value,
        ccMax:     inpCcMax.value,
      };
    }

    function aggregateByMarcaModelo(data) {
      const map = {};
      data.forEach(row => {
        const key = `${row.MARCA_ITV}\x00${row.MODELO_ITV}\x00${row.CILINDRADA_ITV}`;
        if (!map[key]) map[key] = { MARCA_ITV: row.MARCA_ITV, MODELO_ITV: row.MODELO_ITV, CILINDRADA_ITV: row.CILINDRADA_ITV, COUNT: 0 };
        map[key].COUNT += row.COUNT;
      });
      return Object.values(map);
    }

    function applyFiltersAndRender() {
      const filters = getFilters();
      const filtered = applyFilters(rawData, filters);
      filteredData = filters.province ? filtered : aggregateByMarcaModelo(filtered);
      sortData();
      currentPage = 1;
      renderTable();
      renderChart();
    }

    // ── Sort ──────────────────────────────────────────────────────────────────

    function sortData() {
      filteredData.sort((a, b) => Number(b.COUNT) - Number(a.COUNT));
    }

    // ── Table render ──────────────────────────────────────────────────────────

    function renderTable() {
      const total = filteredData.length;
      const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
      if (currentPage > totalPages) currentPage = totalPages;

      const start = (currentPage - 1) * PAGE_SIZE;
      const pageRows = filteredData.slice(start, start + PAGE_SIZE);

      if (total === 0) {
        tableBody.innerHTML = '<tr class="empty-row"><td colspan="4">Sin resultados para los filtros seleccionados</td></tr>';
      } else {
        tableBody.innerHTML = pageRows.map(row => `
          <tr>
            <td>${esc(row.MARCA_ITV)}</td>
            <td>${esc(row.MODELO_ITV)}</td>
            <td class="num hide-mobile">${row.CILINDRADA_ITV.toLocaleString('es')}</td>
            <td class="count">${row.COUNT.toLocaleString('es')}</td>
          </tr>
        `).join('');
      }

      // Pagination
      const showing = total === 0 ? 0 : start + 1;
      const showingEnd = Math.min(start + PAGE_SIZE, total);

      paginationInfo.textContent = total === 0 ? '' : `Mostrando ${showing}–${showingEnd} de ${total.toLocaleString('es')}`;
      pageDisplay.textContent = total === 0 ? '' : `Página ${currentPage} / ${totalPages}`;
      btnPrev.disabled = currentPage <= 1;
      btnNext.disabled = currentPage >= totalPages;
    }

    function esc(str) {
      return String(str ?? '')
        .replace(/&/g,'&amp;')
        .replace(/</g,'&lt;')
        .replace(/>/g,'&gt;');
    }

    // ── Chart ─────────────────────────────────────────────────────────────────

    function aggregateByBrand(data) {
      const map = {};
      data.forEach(row => {
        map[row.MARCA_ITV] = (map[row.MARCA_ITV] || 0) + row.COUNT;
      });
      return Object.entries(map)
        .map(([brand, count]) => ({ brand, count }))
        .sort((a, b) => b.count - a.count);
    }

    function renderChart() {
      const agg = aggregateByBrand(filteredData);
      const total = agg.reduce((s, r) => s + r.count, 0);

      if (agg.length === 0 || total === 0) {
        chartWrap.style.display = 'none';
        chartEmpty.style.display = 'flex';
        chartTotal.textContent = '';
        if (pieChart) { pieChart.destroy(); pieChart = null; }
        return;
      }

      chartWrap.style.display = 'block';
      chartEmpty.style.display = 'none';
      chartTotal.innerHTML = `Total: <strong>${total.toLocaleString('es')}</strong> matriculaciones`;

      // Group small slices into "Otros"
      const TOP_N = 14;
      const top = agg.slice(0, TOP_N);
      const rest = agg.slice(TOP_N);
      const labels = top.map(r => r.brand);
      const values = top.map(r => r.count);
      if (rest.length > 0) {
        labels.push('Otros');
        values.push(rest.reduce((s, r) => s + r.count, 0));
      }

      const colors = labels.map((_, i) => i < CHART_COLORS.length ? CHART_COLORS[i] : '#64748b');

      if (pieChart) {
        pieChart.data.labels = labels;
        pieChart.data.datasets[0].data = values;
        pieChart.data.datasets[0].backgroundColor = colors;
        pieChart.update();
      } else {
        const ctx = document.getElementById('pie-chart').getContext('2d');
        pieChart = new Chart(ctx, {
          type: 'doughnut',
          data: {
            labels,
            datasets: [{
              data: values,
              backgroundColor: colors,
              borderColor: '#1a1d24',
              borderWidth: 3,
              borderRadius: 6,
              hoverOffset: 8,
            }]
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            cutout: '72%',
            layout: {
              padding: { top: 10, bottom: 10 }
            },
            plugins: {
              legend: {
                position: 'bottom',
                labels: {
                  color: '#94a3b8',
                  font: { size: 11, family: "'Inter', sans-serif" },
                  usePointStyle: true,
                  boxWidth: 8,
                  padding: 15,
                }
              },
              tooltip: {
                callbacks: {
                  label(ctx) {
                    const dataTotal = ctx.dataset.data.reduce((s, v) => s + v, 0);
                    const pct = ((ctx.parsed / dataTotal) * 100).toFixed(1);
                    return ` ${ctx.parsed.toLocaleString('es')} unidades (${pct}%)`;
                  }
                }
              }
            }
          }
        });
      }
    }

    // ── Helpers ───────────────────────────────────────────────────────────────


    function showEmpty(msg) {
      tableBody.innerHTML = `<tr class="empty-row"><td colspan="4">${esc(msg)}</td></tr>`;
    }

    // ── Event wiring ──────────────────────────────────────────────────────────

    selYear.addEventListener('change', () => { updateMonthOptions(); });
    selMonth.addEventListener('change', fetchData);
    selBrand.addEventListener('change', applyFiltersAndRender);
    selComunidad.addEventListener('change', () => {
      repopulateProvinces(selComunidad.value);
      applyFiltersAndRender();
    });
    selProvince.addEventListener('change', applyFiltersAndRender);
    inpCcMin.addEventListener('input', applyFiltersAndRender);
    inpCcMax.addEventListener('input', applyFiltersAndRender);

    btnReset.addEventListener('click', () => {
      selBrand.value     = '';
      selComunidad.value = '';
      repopulateProvinces('');
      selProvince.value  = '';
      inpCcMin.value     = '';
      inpCcMax.value     = '';
      applyFiltersAndRender();
    });

    btnPrev.addEventListener('click', () => { currentPage--; renderTable(); });
    btnNext.addEventListener('click', () => { currentPage++; renderTable(); });

    // ── Footer metadata ───────────────────────────────────────────────────────

    async function loadMetadata() {
      try {
        const res = await fetch('/microdatos-etl/data/metadata.json');
        if (!res.ok) return;
        const meta = await res.json();

        if (meta.lastRun) {
          const d = new Date(meta.lastRun);
          document.getElementById('footer-last-run').textContent =
            d.toLocaleString('es-ES', { dateStyle: 'short', timeStyle: 'short' });
        }

        if (meta.lastDataDate) {
          const [year, month, day] = meta.lastDataDate.split('-');
          document.getElementById('footer-last-date').textContent =
            `${day}/${month}/${year}`;
        }
      } catch (_) {
        // silently ignore if metadata not available
      }
    }

    // ── Evolution charts ──────────────────────────────────────────────────────

    const POWER_RANGES = ['Hasta 11 kW', '11-35 kW', 'Más de 35 kW'];
    const POWER_COLORS = ['#4e79a7', '#f28e2b', '#e15759'];
    const BRAND_COLORS = [
      '#4e79a7','#f28e2b','#e15759','#76b7b2','#59a14f',
      '#edc948','#b07aa1','#ff9da7','#9c755f','#bab0ac',
      '#1f77b4','#ff7f0e','#2ca02c','#d62728','#9467bd',
      '#8c564b','#e377c2','#7f7f7f','#bcbd22','#17becf',
      '#aec7e8'
    ];

    let evolutionData = null;
    let monthlyBrandData = null;
    let lastCompleteMonth = null;
    let powerChart = null;
    let brandChart = null;

    async function loadEvolutionData() {
      if (evolutionData !== null) return;

      document.getElementById('evolution-loading').style.display = 'block';

      const currentYear = new Date().getFullYear();
      const prevYear = currentYear - 1;
      const years = [];
      for (let y = 2015; y <= currentYear; y++) years.push(y);

      let lastCompleteMonthNum = 5;
      try {
        const metaRes = await fetch('/microdatos-etl/data/metadata.json');
        if (metaRes.ok) {
          const meta = await metaRes.json();
          const [lcmYear, lcmMonth] = (meta.lastCompleteMonth || '').split('-').map(Number);
          if (lcmYear === currentYear && lcmMonth >= 1) {
            // Written by the monthly ETL once a month's aggregates exist.
            lastCompleteMonthNum = lcmMonth;
          } else {
            const d = new Date(meta.lastDataDate + 'T00:00:00');
            const isLastDayOfMonth = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate() === d.getDate();
            // getMonth() is 0-indexed: mid-month date (e.g. June 19) → getMonth()=5 → last complete = May (5, 1-indexed).
            // If lastDataDate IS the month's last day, that month itself is complete → getMonth()+1 (1-indexed).
            lastCompleteMonthNum = Math.max(1, isLastDayOfMonth ? d.getMonth() + 1 : d.getMonth());
          }
        }
      } catch { }
      lastCompleteMonth = lastCompleteMonthNum;

      const allMonths = ['01','02','03','04','05','06','07','08','09','10','11','12'];
      const currentMonths = allMonths.slice(0, lastCompleteMonth);

      const [annualResults, prevYearMonthly, currentYearMonthly] = await Promise.all([
        Promise.all(years.map(async (year) => {
          try {
            const [powerRes, brandRes] = await Promise.all([
              fetch(`/microdatos-etl/data/${year}/acumulado-potencia-anual.csv`),
              fetch(`/microdatos-etl/data/${year}/acumulado-marca-anual.csv`)
            ]);
            if (!powerRes.ok || !brandRes.ok) return null;
            const [powerText, brandText] = await Promise.all([powerRes.text(), brandRes.text()]);
            return { year, power: parseCSV(powerText), brands: parseCSV(brandText) };
          } catch { return null; }
        })),
        Promise.all(allMonths.map(async (m) => {
          try {
            const res = await fetch(`/microdatos-etl/data/${prevYear}/${m}/acumulado-marca-mensual.csv`);
            return [m, res.ok ? parseCSV(await res.text()) : []];
          } catch { return [m, []]; }
        })),
        Promise.all(currentMonths.map(async (m) => {
          try {
            const res = await fetch(`/microdatos-etl/data/${currentYear}/${m}/acumulado-marca-mensual.csv`);
            return [m, res.ok ? parseCSV(await res.text()) : null];
          } catch { return [m, null]; }
        }))
      ]);

      // If trailing months have no monthly CSV yet (DGT ZIP not published),
      // shrink lastCompleteMonth to the last month that actually returned data.
      // This prevents including an incomplete month in ratio and projection calculations.
      const lastValidIdx = [...currentYearMonthly].reverse().findIndex(([, d]) => d !== null);
      if (lastValidIdx !== 0) {
        const lastValidMonth = lastValidIdx === -1 ? null : currentYearMonthly[currentYearMonthly.length - 1 - lastValidIdx];
        lastCompleteMonth = lastValidMonth ? parseInt(lastValidMonth[0], 10) : 0;
      }

      evolutionData = annualResults.filter(r => r !== null);
      monthlyBrandData = {
        [prevYear]: Object.fromEntries(prevYearMonthly),
        [currentYear]: Object.fromEntries(currentYearMonthly.map(([m, d]) => [m, d ?? []]))
      };

      document.getElementById('evolution-loading').style.display = 'none';
      renderEvolutionCharts();
    }

    function getEligibleBrands() {
      const currentYear = new Date().getFullYear();
      const prevYear = currentYear - 1;
      const allMonths = ['01','02','03','04','05','06','07','08','09','10','11','12'];
      const currentMonths = allMonths.slice(0, lastCompleteMonth);
      const allBrands = new Set();
      Object.values(monthlyBrandData[prevYear] || {}).forEach(rows =>
        rows.forEach(r => allBrands.add(r.MARCA_ITV))
      );
      const eligible = new Set();
      allBrands.forEach(brand => {
        const prevOk = allMonths.every(m => {
          const row = (monthlyBrandData[prevYear]?.[m] || []).find(r => r.MARCA_ITV === brand);
          return row && row.COUNT > 0;
        });
        const currOk = currentMonths.every(m => {
          const row = (monthlyBrandData[currentYear]?.[m] || []).find(r => r.MARCA_ITV === brand);
          return row && row.COUNT > 0;
        });
        if (prevOk && currOk) eligible.add(brand);
      });
      return eligible;
    }

    function computeAvgRatio(brand) {
      const currentYear = new Date().getFullYear();
      const prevYear = currentYear - 1;
      const allMonths = ['01','02','03','04','05','06','07','08','09','10','11','12'];
      const currentMonths = allMonths.slice(0, lastCompleteMonth);
      const ratios = currentMonths.map(m => {
        const prev = (monthlyBrandData[prevYear]?.[m] || []).find(r => r.MARCA_ITV === brand);
        const curr = (monthlyBrandData[currentYear]?.[m] || []).find(r => r.MARCA_ITV === brand);
        const p = prev?.COUNT || 0;
        const c = curr?.COUNT || 0;
        return p > 0 ? c / p : null;
      }).filter(r => r !== null);
      return ratios.length ? ratios.reduce((s, r) => s + r, 0) / ratios.length : 1;
    }

    function projectBrand(brand) {
      const currentYear = new Date().getFullYear();
      const prevYear = currentYear - 1;
      const allMonths = ['01','02','03','04','05','06','07','08','09','10','11','12'];
      const remainingMonths = allMonths.slice(lastCompleteMonth);
      const actualYtd = allMonths.slice(0, lastCompleteMonth).reduce((sum, m) => {
        const row = (monthlyBrandData[currentYear]?.[m] || []).find(r => r.MARCA_ITV === brand);
        return sum + (row?.COUNT || 0);
      }, 0);
      const avgRatio = computeAvgRatio(brand);
      const restPrevYear = remainingMonths.reduce((sum, m) => {
        const row = (monthlyBrandData[prevYear]?.[m] || []).find(r => r.MARCA_ITV === brand);
        return sum + (row?.COUNT || 0);
      }, 0);
      return Math.round(actualYtd + restPrevYear * avgRatio);
    }

    function getTopBrands(n = 30) {
      const eligible = getEligibleBrands();
      const totals = {};
      const maxYear = Math.max(...evolutionData.map(d => d.year));
      evolutionData
        .filter(d => d.year >= maxYear - 2)
        .forEach(({ brands }) => {
          brands.forEach(row => {
            if (!eligible.has(row.MARCA_ITV)) return;
            totals[row.MARCA_ITV] = (totals[row.MARCA_ITV] || 0) + row.COUNT;
          });
        });
      return Object.entries(totals)
        .sort((a, b) => b[1] - a[1])
        .slice(0, n)
        .map(([name]) => name);
    }

    function buildPowerChartData(mode) {
      return POWER_RANGES.map((range, i) => ({
        label: range,
        backgroundColor: POWER_COLORS[i],
        data: evolutionData.map(({ power }) => {
          const row = power.find(r => r.RANGO_POTENCIA === range);
          const val = row ? row.COUNT : 0;
          if (mode === 'percent') {
            const total = power.reduce((s, r) => s + r.COUNT, 0);
            return total ? Math.round(val / total * 1000) / 10 : 0;
          }
          return val;
        })
      }));
    }

    const MONTH_ABBR = ['ene','feb','mar','abr','may','jun','jul','ago','sep','oct','nov','dic'];

    // Absolute mode uses a linear x axis so the current year can show the real
    // year-to-date point at its position within the year (e.g. end of November
    // ≈ prevYear + 11/12) and a dotted segment to the year-end projection.
    function buildBrandsChartData(topBrands, mode) {
      const currentYear = new Date().getFullYear();
      const hasCurrent = evolutionData.some(d => d.year === currentYear);
      const showYtd = mode === 'absolute' && hasCurrent && lastCompleteMonth > 0 && lastCompleteMonth < 12;
      const color = i => BRAND_COLORS[i % BRAND_COLORS.length];
      return topBrands.map((brand, i) => {
        const data = [];
        evolutionData.forEach(({ year, brands }) => {
          const row = brands.find(r => r.MARCA_ITV === brand);
          const val = row ? row.COUNT : 0;
          if (mode === 'percent') {
            const total = brands.reduce((s, r) => s + r.COUNT, 0);
            data.push({ x: year, y: total ? Math.round(val / total * 1000) / 10 : 0 });
            return;
          }
          if (year === currentYear && hasCurrent && lastCompleteMonth < 12) {
            if (showYtd) data.push({ x: year - 1 + lastCompleteMonth / 12, y: val, kind: 'ytd' });
            data.push({ x: year, y: projectBrand(brand), kind: 'proj' });
            return;
          }
          data.push({ x: year, y: val });
        });
        const lastIdx = data.length - 1;
        const projected = data[lastIdx]?.kind === 'proj';
        return {
          label: brand,
          borderColor: color(i),
          backgroundColor: color(i),
          fill: false,
          tension: 0.3,
          pointRadius: data.map(d => d.kind === 'proj' ? 5 : d.kind === 'ytd' ? 4 : 3),
          pointBackgroundColor: data.map(d => d.kind === 'proj' ? 'transparent' : color(i)),
          ...(projected ? {
            segment: {
              borderDash: ctx => ctx.p1DataIndex === lastIdx ? [6, 4] : undefined
            }
          } : {}),
          ...(i >= 15 ? { hidden: true } : {}),
          data
        };
      });
    }

    function brandTooltip(mode) {
      const fmtYear = raw => {
        if (raw.kind === 'ytd') return `${Math.ceil(raw.x)} (ene–${MONTH_ABBR[lastCompleteMonth - 1]}, real)`;
        if (raw.kind === 'proj') return `${raw.x} (estimado año completo)`;
        return String(raw.x);
      };
      return {
        callbacks: {
          title: items => items.length ? fmtYear(items[0].raw) : '',
          label: ctx => {
            const y = ctx.parsed.y;
            const val = y !== null && y !== undefined
              ? (mode === 'percent' ? `${y.toLocaleString('es')} %` : y.toLocaleString('es'))
              : '—';
            return ctx.raw.kind === 'proj'
              ? `${ctx.dataset.label}: ~${val} (proyección)`
              : `${ctx.dataset.label}: ${val}`;
          }
        }
      };
    }

    function renderBrandChart(mode, topBrands) {
      if (brandChart) brandChart.destroy();
      const years = evolutionData.map(d => d.year);
      brandChart = new Chart(document.getElementById('brandChart'), {
        type: 'line',
        data: { datasets: buildBrandsChartData(topBrands, mode) },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: {
              position: 'bottom',
              labels: {
                color: '#94a3b8',
                font: { size: 11 },
                boxWidth: 12,
                padding: 10,
              }
            },
            tooltip: brandTooltip(mode)
          },
          scales: {
            x: {
              type: 'linear',
              min: Math.min(...years),
              max: Math.max(...years),
              ticks: {
                color: '#94a3b8',
                stepSize: 1,
                callback: v => Number.isInteger(v) ? String(v) : ''
              },
              grid: { color: '#1e293b' }
            },
            y: {
              ticks: { color: '#94a3b8' },
              grid: { color: '#1e293b' },
              title: {
                display: true,
                text: mode === 'percent' ? '%' : 'Matrículas',
                color: '#94a3b8'
              }
            }
          }
        }
      });
    }

    function renderEvolutionCharts() {
      const years = evolutionData.map(d => d.year);
      const powerMode = document.querySelector('input[name="power-mode"]:checked').value;
      const brandMode = document.querySelector('input[name="brand-mode"]:checked').value;

      if (powerChart) powerChart.destroy();

      const topBrands = getTopBrands(30);

      const stackedOptions = (mode) => ({
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: {
            position: 'bottom',
            labels: {
              color: '#94a3b8',
              font: { size: 11 },
              boxWidth: 12,
              padding: 10,
            }
          }
        },
        scales: {
          x: {
            stacked: true,
            ticks: { color: '#94a3b8' },
            grid: { color: '#1e293b' }
          },
          y: {
            stacked: true,
            ticks: { color: '#94a3b8' },
            grid: { color: '#1e293b' },
            title: {
              display: true,
              text: mode === 'percent' ? '%' : 'Matrículas',
              color: '#94a3b8'
            }
          }
        }
      });

      powerChart = new Chart(document.getElementById('powerChart'), {
        type: 'bar',
        data: { labels: years, datasets: buildPowerChartData(powerMode) },
        options: stackedOptions(powerMode)
      });

      renderBrandChart(brandMode, topBrands);
    }

    // Mode toggle listeners
    document.querySelectorAll('input[name="power-mode"]').forEach(r => {
      r.addEventListener('change', () => {
        if (!evolutionData) return;
        const mode = document.querySelector('input[name="power-mode"]:checked').value;
        powerChart.data.datasets = buildPowerChartData(mode);
        powerChart.options.scales.y.title.text = mode === 'percent' ? '%' : 'Matrículas';
        powerChart.update();
      });
    });

    document.querySelectorAll('input[name="brand-mode"]').forEach(r => {
      r.addEventListener('change', () => {
        if (!evolutionData) return;
        const mode = document.querySelector('input[name="brand-mode"]:checked').value;
        renderBrandChart(mode, getTopBrands(30));
      });
    });

    // Lazy load on tab activation
    document.getElementById('tab-evolucion').addEventListener('change', () => {
      loadEvolutionData();
    });

    // Tab hash persistence
    ['tab-datos', 'tab-evolucion', 'tab-info'].forEach(id => {
      document.getElementById(id).addEventListener('change', function () {
        if (this.checked) location.hash = id.replace('tab-', '');
      });
    });

    // ── Init ──────────────────────────────────────────────────────────────────

    const savedTab = 'tab-' + location.hash.slice(1);
    if (['tab-datos', 'tab-evolucion', 'tab-info'].includes(savedTab)) {
      document.getElementById(savedTab).checked = true;
      if (savedTab === 'tab-evolucion') loadEvolutionData();
    }

    buildSelectors();
    updateMonthOptions();
    fetchData();
    loadMetadata();
