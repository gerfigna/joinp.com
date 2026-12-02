#!/usr/bin/env node
'use strict';

/**
 * rebuild-provincia-mensual.js
 *
 * Rebuilds data/YYYY/MM/acumulado-marca-modelo-provincia.csv (and the annual
 * acumulado-marca-modelo-provincia-anual.csv) from the official DGT monthly
 * ZIP. Use it when the daily CSVs of a month are incomplete (e.g. a daily ZIP
 * was downloaded while only partially published) and the monthly ZIP is out.
 *
 * Usage:
 *   node rebuild-provincia-mensual.js YYYY MM [--dry-run]
 *
 * --dry-run: download and compare against the existing monthly CSV, but write
 *            nothing.
 *
 * Only the monthly/annual marca-modelo-provincia CSVs are touched; the daily
 * CSVs are left as they are. Same filters and normalization as the ETL
 * (isMotorcycleRow, extractRowFields, placeholder models excluded).
 */

const fs = require('fs');

const { httpGet } = require('./lib/http');
const { extractTxtFromZip } = require('./lib/zip');
const { isMotorcycleRow, extractRowFields, isPlaceholderModel } = require('./lib/filter');
const { writeAggregates, writeAnnualAggregate, provinciaMonthlyPath } = require('./lib/aggregate');

function monthlyZipUrl(year, month) {
  return `https://www.dgt.es/microdatos/salida/${year}/${parseInt(month, 10)}/vehiculos/matriculaciones/export_mensual_mat_${year}${month}.zip`;
}

function sumCounts(filePath) {
  if (!fs.existsSync(filePath)) return null;
  const lines = fs.readFileSync(filePath, 'utf8').trim().split('\n').slice(1);
  let total = 0;
  for (const line of lines) total += parseInt(line.slice(line.lastIndexOf(',') + 1), 10) || 0;
  return total;
}

async function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes('--dry-run');
  const [year, month] = args.filter((a) => !a.startsWith('--'));
  if (!/^\d{4}$/.test(year || '') || !/^\d{2}$/.test(month || '') || +month < 1 || +month > 12) {
    console.error('Usage: node rebuild-provincia-mensual.js YYYY MM [--dry-run]');
    process.exit(1);
  }

  const url = monthlyZipUrl(year, month);
  console.log(`Descargando ${url}`);
  const txt = extractTxtFromZip(await httpGet(url));

  // key: "MARCA\tMODELO" → { count, cilindradaCounts: Map, provinciaCounts: Map }
  const data = new Map();
  let total = 0;
  for (const line of txt.split('\n')) {
    if (!isMotorcycleRow(line)) continue;
    const f = extractRowFields(line);
    if (isPlaceholderModel(f.modelo)) continue;
    const key = `${f.marca}\t${f.modelo}`;
    if (!data.has(key)) data.set(key, { count: 0, cilindradaCounts: new Map(), provinciaCounts: new Map() });
    const entry = data.get(key);
    entry.count++;
    total++;
    if (f.cilindrada) entry.cilindradaCounts.set(f.cilindrada, (entry.cilindradaCounts.get(f.cilindrada) || 0) + 1);
    const prov = entry.provinciaCounts.get(f.provincia);
    if (prov) prov.count++;
    else entry.provinciaCounts.set(f.provincia, { count: 1, comunidad: f.comunidad });
  }

  if (total === 0) {
    console.error('ERROR: el ZIP no contiene filas válidas; no se escribe nada');
    process.exit(1);
  }

  const before = sumCounts(provinciaMonthlyPath(year, month));
  console.log(`Filas ZIP mensual: ${total} | CSV actual: ${before === null ? 'no existe' : before}` +
    (before === null ? '' : ` | diferencia: ${total - before}`));

  if (dryRun) {
    console.log('--dry-run: no se escribe nada');
    return;
  }

  writeAggregates(year, month, data);
  writeAnnualAggregate(year);
  console.log(`Escrito ${provinciaMonthlyPath(year, month)} y el anual de ${year}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
