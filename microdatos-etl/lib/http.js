'use strict';

function request(url) {
  return new Promise((resolve, reject) => {
    function get(u) {
      const mod = u.startsWith('https') ? require('https') : require('http');
      mod.get(u, { agent: false, headers: { 'User-Agent': 'Mozilla/5.0' } }, (res) => {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          return get(res.headers.location);
        }
        if (res.statusCode !== 200) {
          return reject(new Error(`HTTP ${res.statusCode} for ${u}`));
        }
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => resolve({ body: Buffer.concat(chunks), contentType: res.headers['content-type'] || '' }));
        res.on('error', reject);
      }).on('error', reject);
    }
    get(url);
  });
}

async function httpGet(url) {
  return (await request(url)).body;
}

// Downloads a ZIP, rejecting 200 responses that are not one (DGT serves an HTML
// error page with status 200 when it is down). The ZIP signature decides, since a
// real ZIP may come with a generic content type. `err.isHtml` flags an HTML page.
async function httpGetZip(url) {
  const { body, contentType } = await request(url);
  if (body.subarray(0, 2).toString('latin1') === 'PK') return body;
  const err = new Error(`Response is not a ZIP (content-type: ${contentType || 'none'}, ${body.length} bytes) for ${url}`);
  err.isHtml = /^\s*text\/html\b/i.test(contentType) || /^\s*<(!doctype html|html)\b/i.test(body.subarray(0, 200).toString('utf8').replace(/^\uFEFF/, ''));
  throw err;
}

module.exports = { httpGet, httpGetZip };
