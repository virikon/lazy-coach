#!/usr/bin/env node
/* Строит тот же отчёт для ИИ, что и кнопка в приложении, из файла экспорта.
   Использование: node tools/report.js data/lazycoach-2026-12-06.json [дней=60] > report.md */
'use strict';
const fs = require('fs'), vm = require('vm'), path = require('path');

const file = process.argv[2];
if (!file) { console.error('Укажите файл экспорта: node tools/report.js data/lazycoach-YYYY-MM-DD.json [дней]'); process.exit(1); }
const days = Number(process.argv[3]) || 60;
const root = path.join(__dirname, '..');

const store = {};
const ctx = {
  console, URLSearchParams, TextEncoder,
  location: { search: '', protocol: 'file:' },
  localStorage: { getItem: k => store[k] ?? null, setItem: (k, v) => { store[k] = String(v); } }
};
vm.createContext(ctx);
for (const f of ['js/content.js', 'js/technique.js', 'js/course.js', 'js/core.js']) vm.runInContext(fs.readFileSync(path.join(root, f), 'utf8'), ctx, { filename: f });

const data = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^﻿/, ''));
ctx.__data = data.state || data;
/* «сегодня» — день экспорта, а не день запуска: иначе дни после экспорта посчитаются пропусками и джокерами */
const at = Date.parse(data.exportedAt || '');
if (at && process.env.REPORT_NOW !== '1') vm.runInContext(`Date.now = () => ${at};`, ctx);
vm.runInContext('S = migrate(__data); memo = null; rebalancePoints();', ctx);
process.stdout.write(vm.runInContext(`aiReport(${days})`, ctx) + '\n');
