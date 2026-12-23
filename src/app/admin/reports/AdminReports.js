'use client';

import Link from 'next/link';
import { useState } from 'react';
import { reportCsv } from '@/lib/reports';

function formatCell(value, type) {
  if (value === null || value === undefined || value === '') return '—';
  if (type === 'money') return `PKR ${Number(value).toLocaleString()}`;
  if (type === 'percent') return `${Number(value).toLocaleString()}%`;
  if (type === 'decimal') return Number(value).toLocaleString(undefined, { maximumFractionDigits: 1 });
  return value;
}

function downloadCsv(report) {
  const blob = new Blob(['\uFEFF', reportCsv(report)], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${report.id}.csv`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function printReport(id) {
  document.querySelectorAll('[data-report-section]').forEach((section) => section.classList.remove('is-printing'));
  document.querySelector(`[data-report-section="${id}"]`)?.classList.add('is-printing');
  document.body.dataset.printReport = id;
  window.addEventListener('afterprint', () => {
    delete document.body.dataset.printReport;
    document.querySelectorAll('[data-report-section]').forEach((section) => section.classList.remove('is-printing'));
  }, { once: true });
  window.requestAnimationFrame(() => window.print());
}

export default function AdminReports({ reports, cities, riders, filters, datesInvalid }) {
  const [cityId, setCityId] = useState(filters.cityId);
  const [riderId, setRiderId] = useState(filters.riderId);
  const filteredRiders = cityId ? riders.filter((rider) => String(rider.cityId) === cityId) : riders;

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Admin reports</h1>
          <p className="mt-1 text-sm text-slate-500">All report dates use the order creation date; timestamps are shown in UTC.</p>
        </div>
        <Link href="/admin" className="btn-outline">← Admin panel</Link>
      </header>

      <form method="get" className="card flex flex-wrap items-end gap-3">
        <label className="min-w-36 flex-1">
          <span className="label">From</span>
          <input className="input" type="date" name="from" value={filters.from} required />
        </label>
        <label className="min-w-36 flex-1">
          <span className="label">To</span>
          <input className="input" type="date" name="to" value={filters.to} required />
        </label>
        <label className="min-w-40 flex-1">
          <span className="label">City</span>
          <select className="input" name="cityId" value={cityId} onChange={(event) => {
            setCityId(event.target.value);
            setRiderId('');
          }}>
            <option value="">All cities</option>
            {cities.map((city) => <option key={city.id} value={city.id}>{city.name}</option>)}
          </select>
        </label>
        <label className="min-w-40 flex-1">
          <span className="label">Rider</span>
          <select className="input" name="riderId" value={riderId} onChange={(event) => setRiderId(event.target.value)}>
            <option value="">All riders</option>
            {filteredRiders.map((rider) => <option key={rider.id} value={rider.id}>{rider.name}</option>)}
          </select>
        </label>
        <button className="btn" type="submit">Apply filters</button>
      </form>

      {datesInvalid && <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">The start date must be on or before the end date. Showing the default 30-day range.</p>}

      <div className="space-y-5">
        {reports.map((report) => (
          <section id={report.id} data-report-section={report.id} key={report.id} className="report-section card space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold">{report.title}</h2>
                <p className="mt-1 text-sm text-slate-500">{report.description}</p>
              </div>
              <div className="report-actions flex flex-wrap gap-2">
                <button className="btn-outline" type="button" onClick={() => downloadCsv(report)}>Export CSV</button>
                <button className="btn-outline" type="button" onClick={() => printReport(report.id)}>Print / Save as PDF</button>
              </div>
            </div>

            <div className="flex flex-wrap gap-3">
              {report.metrics.map((item) => (
                <div key={item.label} className="min-w-36 rounded-lg bg-slate-50 px-3 py-2">
                  <p className="text-xs text-slate-500">{item.label}</p>
                  <p className="font-semibold">{formatCell(item.value, item.type)}</p>
                </div>
              ))}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-slate-500">
                  <tr>{report.columns.map((column) => <th key={column.key} className="whitespace-nowrap px-3 py-2 font-medium">{column.label}</th>)}</tr>
                </thead>
                <tbody>
                  {report.rows.map((row, index) => (
                    <tr key={`${report.id}-${index}`} className="border-t border-slate-100">
                      {report.columns.map((column) => (
                        <td key={column.key} className="px-3 py-2 align-top">{formatCell(row[column.key], column.type)}</td>
                      ))}
                    </tr>
                  ))}
                  {report.rows.length === 0 && (
                    <tr><td colSpan={report.columns.length} className="px-3 py-5 text-center text-slate-400">No records match these filters.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
