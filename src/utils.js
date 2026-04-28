'use strict';

const DAY_NAMES_HI = {
  somvar: 1, monday: 1,
  mangalvar: 2, tuesday: 2,
  budhvar: 3, wednesday: 3,
  guruvar: 4, brihaspativar: 4, thursday: 4,
  shukravar: 5, friday: 5,
  shanivar: 6, saturday: 6,
  ravivar: 0, itvaar: 0, sunday: 0,
};

function pad(n) {
  return String(n).padStart(2, '0');
}

function toISODate(d) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function convertDateString(relative) {
  const val = relative.trim().toLowerCase();
  const today = new Date();

  if (val === 'aaj' || val === 'today') return toISODate(today);

  if (val === 'kal' || val === 'tomorrow') {
    const d = new Date(today);
    d.setDate(d.getDate() + 1);
    return toISODate(d);
  }

  if (val === 'parso' || val === 'day after tomorrow') {
    const d = new Date(today);
    d.setDate(d.getDate() + 2);
    return toISODate(d);
  }

  if (val === 'kal' || val === 'yesterday') {
    const d = new Date(today);
    d.setDate(d.getDate() - 1);
    return toISODate(d);
  }

  const dayNum = DAY_NAMES_HI[val];
  if (dayNum !== undefined) {
    const d = new Date(today);
    const diff = (dayNum - d.getDay() + 7) % 7 || 7;
    d.setDate(d.getDate() + diff);
    return toISODate(d);
  }

  if (/^\d{4}-\d{2}-\d{2}$/.test(relative)) return relative;

  return relative;
}

function createErrorObject(code, message, originalError) {
  return { code, message, originalError: originalError || null };
}

function isNetworkError(err) {
  if (!err) return false;
  const msg = (err.message || '').toLowerCase();
  return (
    err instanceof TypeError ||
    msg.includes('network') ||
    msg.includes('failed to fetch') ||
    msg.includes('networkerror') ||
    msg.includes('net::err') ||
    msg.includes('econnrefused') ||
    msg.includes('enotfound')
  );
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function safeParseJSON(text, fallback) {
  try {
    return JSON.parse(text);
  } catch (_) {
    return fallback !== undefined ? fallback : null;
  }
}

module.exports = { convertDateString, createErrorObject, isNetworkError, sleep, safeParseJSON };
