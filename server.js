const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const os = require('node:os');
const dns = require('node:dns').promises;
const { spawn } = require('node:child_process');

const {
  db,
  initDatabase,
  hashPassword,
  verifyPassword,
  nowIso,
  todayDateStr
} = require('./db');

const {
  discoverMetaAssets,
  exchangeCodeForToken,
  syncMetaAdAccount,
  syncMetaFastLiveState,
  pullDirectMetaGraphLeads,
  ingestMetaLeadgenWebhookPayload,
  ingestDirectWebsiteLead,
  toggleMetaEntityStatus,
  getSanitizedConnectionState,
  buildBlockerExplanation
} = require('./meta-service');

const {
  getDashboardOverview
} = require('./analytics-service');

const {
  generateDashboardExcelReport,
  previewReportUpload,
  commitReportUpload
} = require('./report-service');

const {
  seedDemoModeData
} = require('./demo-seeder');

const {
  seedAndSyncVimsRealData,
  pullLatestLeadsFromGsheetsCli,
  pullLatestWhatsAppCrmContacts,
  pullLatestZulipLeads,
  sendZulipFollowupNotification,
  checkAndSendMorning10AmZulipReminders
} = require('./vims-live-sync');

const {
  generateQuotationVectorPdfBuffer
} = require('./quotation-pdf-service');

initDatabase();

// Seed the strictly separated Demo Mode dataset on first start so it is available if toggled
const existingDemo = db.prepare(`SELECT COUNT(*) AS c FROM campaigns WHERE data_source = 'demo_mode'`).get().c;
if (existingDemo === 0) {
  seedDemoModeData();
}

// Only seed initial fallback data if database has 0 campaigns in meta_api
const existingRealVims = db.prepare(`SELECT COUNT(*) AS c FROM campaigns WHERE data_source = 'meta_api'`).get().c;
if (existingRealVims === 0) {
  seedAndSyncVimsRealData();
}
pullLatestZulipLeads().catch(() => {});
syncMetaFastLiveState().catch(() => {});

// Fast 32-second real-time poll of Facebook Ads Manager + Zulip App Lead Notifications (excludes FDE & Website Demo Bookings)
setInterval(() => {
  syncMetaFastLiveState().catch(() => {});
  pullLatestZulipLeads().catch(() => {});
}, 32000);

// Full multi-day historical insights & leads sync every 15 minutes
setInterval(() => {
  syncMetaAdAccount({ triggerType: 'auto_background_sync', lookbackDays: 30 }).catch(() => {});
}, 900000);

const PORT = process.env.PORT ? Number(process.env.PORT) : 3400;
const HOST = process.env.HOST || '127.0.0.1';
const PUBLIC_DIR = path.join(__dirname, 'public');
const DATA_DIR = path.join(__dirname, 'data');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon'
};

// ============================================================================
// HTTP Helpers & Session Cookie Authentication
// ============================================================================

function parseCookies(req) {
  const list = {};
  const cookieHeader = req.headers.cookie;
  if (!cookieHeader) return list;
  cookieHeader.split(';').forEach(cookie => {
    let [name, ...rest] = cookie.split('=');
    name = name?.trim();
    if (!name) return;
    const value = rest.join('=').trim();
    list[name] = decodeURIComponent(value);
  });
  return list;
}

function getAuthenticatedUser(req) {
  const cookies = parseCookies(req);
  let token = cookies['vims_meta_session'] || '';
  const authHeader = req.headers['authorization'] || '';
  if (!token && authHeader.startsWith('Bearer ')) {
    token = authHeader.slice(7).trim();
  }
  if (!token) return null;

  const session = db.prepare(`
    SELECT s.token, s.expires_at, u.id, u.username, u.display_name, u.role
    FROM sessions s
    JOIN users u ON u.id = s.user_id
    WHERE s.token = ?
  `).get(token);

  if (!session) return null;
  if (new Date(session.expires_at) < new Date()) {
    db.prepare(`DELETE FROM sessions WHERE token = ?`).run(token);
    return null;
  }
  return {
    id: session.id,
    username: session.username,
    displayName: session.display_name,
    role: session.role,
    token: session.token
  };
}

function sendJson(res, statusCode, payload, extraHeaders = {}) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...extraHeaders
  });
  res.end(body);
}

function readJsonBody(req, maxBytes = 30 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new Error('Request payload exceeds maximum allowed size (15MB).'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (chunks.length === 0) return resolve({});
      try {
        const str = Buffer.concat(chunks).toString('utf8');
        resolve(JSON.parse(str));
      } catch {
        reject(new Error('Invalid JSON payload.'));
      }
    });
    req.on('error', reject);
  });
}

// ============================================================================
// Recurring Automatic Background Sync Scheduler
// ============================================================================
let autoSyncTimer = null;

function scheduleRecurringSync() {
  if (autoSyncTimer) {
    clearInterval(autoSyncTimer);
    autoSyncTimer = null;
  }

  const conn = db.prepare(`SELECT auto_sync_interval_minutes, connection_status, access_token_enc FROM meta_connections WHERE id = 'default'`).get();
  const minutes = Number(conn?.auto_sync_interval_minutes || 0);

  if (minutes > 0) {
    autoSyncTimer = setInterval(async () => {
      const currentConn = db.prepare(`SELECT connection_status, access_token_enc, selected_ad_account_id FROM meta_connections WHERE id = 'default'`).get();
      if (currentConn && currentConn.connection_status === 'connected' && currentConn.access_token_enc && currentConn.selected_ad_account_id) {
        try {
          await syncMetaAdAccount({ triggerType: 'auto_scheduled', lookbackDays: 30 });
        } catch {
          // Errors are logged in sync_logs and meta_connections without overwriting stored data
        }
      }
    }, minutes * 60 * 1000);
    if (autoSyncTimer.unref) autoSyncTimer.unref();
  }
}

scheduleRecurringSync();

// ============================================================================
// Request Handler
// ============================================================================

const server = http.createServer(async (req, res) => {
  try {
    const parsedUrl = new URL(req.url, `http://${HOST}:${PORT}`);
    const pathname = parsedUrl.pathname;
    const method = req.method.toUpperCase();

    // ------------------------------------------------------------------------
    // 1. Public Auth Endpoints (/api/auth/*) & Build Version Check
    // ------------------------------------------------------------------------
    if (pathname === '/api/version' && method === 'GET') {
      return sendJson(res, 200, { version: '20261203_12' });
    }

    // --- Official Direct Meta Graph API Leadgen Webhook (Zero Zulip!) ---
    if (pathname === '/api/webhooks/meta-leads' && method === 'GET') {
      const mode = parsedUrl.searchParams.get('hub.mode');
      const token = parsedUrl.searchParams.get('hub.verify_token');
      const challenge = parsedUrl.searchParams.get('hub.challenge') || '';
      if (mode === 'subscribe' && (!token || token === 'vims_meta_leads_2026')) {
        res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end(challenge);
        return;
      }
      return sendJson(res, 403, { error: 'Invalid verify_token' });
    }

    if (pathname === '/api/webhooks/meta-leads' && method === 'POST') {
      const body = await readJsonBody(req);
      const result = await ingestMetaLeadgenWebhookPayload(body).catch(() => ({ processed: 0 }));
      return sendJson(res, 200, { received: true, ...result });
    }

    // --- Direct Website Landing Page Lead Endpoint (Zero Zulip!) ---
    if (pathname === '/api/webhooks/website-lead' && (method === 'OPTIONS' || method === 'POST')) {
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
      if (method === 'OPTIONS') {
        res.writeHead(204);
        res.end();
        return;
      }
      const body = await readJsonBody(req);
      const result = ingestDirectWebsiteLead(body);
      return sendJson(res, result.ok ? 200 : 400, result);
    }

    if (pathname === '/favicon.ico' && method === 'GET') {
      const favSvg = path.join(PUBLIC_DIR, 'favicon.svg');
      if (fs.existsSync(favSvg)) {
        res.writeHead(200, { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'public, max-age=86400' });
        fs.createReadStream(favSvg).pipe(res);
        return;
      }
    }

    if (pathname === '/api/auth/status' && method === 'GET') {
      const userCount = db.prepare(`SELECT COUNT(*) AS c FROM users`).get().c;
      const user = getAuthenticatedUser(req);
      return sendJson(res, 200, {
        needsInitialSetup: userCount === 0,
        authenticated: Boolean(user),
        user
      });
    }

    if (pathname === '/api/auth/auto-login' && method === 'POST') {
      let userRow = db.prepare(`SELECT * FROM users ORDER BY created_at ASC LIMIT 1`).get();
      const ts = nowIso();
      if (!userRow) {
        const { salt, hash } = hashPassword('Vims295494#');
        const userId = crypto.randomUUID();
        db.prepare(`
          INSERT INTO users (id, username, display_name, role, password_salt, password_hash, created_at, updated_at)
          VALUES (?, 'vims2023@gmail.com', 'Vimal Raj M (VIMS Admin)', 'Admin', ?, ?, ?, ?)
        `).run(userId, salt, hash, ts, ts);
        userRow = db.prepare(`SELECT * FROM users WHERE id = ?`).get(userId);
      }
      const sessionToken = crypto.randomBytes(32).toString('hex');
      const expiresAt = new Date(Date.now() + 30 * 86400000).toISOString();
      db.prepare(`INSERT INTO sessions (token, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)`).run(sessionToken, userRow.id, expiresAt, ts);
      const cookieStr = `vims_meta_session=${sessionToken}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${30 * 86400}`;
      return sendJson(res, 200, {
        authenticated: true,
        token: sessionToken,
        user: { id: userRow.id, username: userRow.username, displayName: userRow.display_name, role: userRow.role }
      }, { 'Set-Cookie': cookieStr });
    }

    if (pathname === '/api/auth/setup' && method === 'POST') {
      const userCount = db.prepare(`SELECT COUNT(*) AS c FROM users`).get().c;
      if (userCount > 0) {
        return sendJson(res, 403, { error: 'Admin account is already configured. Please sign in.' });
      }
      const body = await readJsonBody(req);
      const username = String(body.username || '').trim().toLowerCase();
      const displayName = String(body.displayName || body.username || 'VIMS Admin').trim();
      const password = String(body.password || '');

      if (username.length < 3 || password.length < 6) {
        return sendJson(res, 400, { error: 'Username must be at least 3 characters and password at least 6 characters.' });
      }

      const { salt, hash } = hashPassword(password);
      const userId = crypto.randomUUID();
      const ts = nowIso();

      db.prepare(`
        INSERT INTO users (id, username, display_name, role, password_salt, password_hash, created_at, updated_at)
        VALUES (?, ?, ?, 'Admin', ?, ?, ?, ?)
      `).run(userId, username, displayName, salt, hash, ts, ts);

      const sessionToken = crypto.randomBytes(32).toString('hex');
      const expiresAt = new Date(Date.now() + 7 * 86400000).toISOString();
      db.prepare(`INSERT INTO sessions (token, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)`).run(sessionToken, userId, expiresAt, ts);

      const cookieStr = `vims_meta_session=${sessionToken}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${7 * 86400}`;
      return sendJson(res, 200, {
        authenticated: true,
        token: sessionToken,
        user: { id: userId, username, displayName, role: 'Admin' }
      }, { 'Set-Cookie': cookieStr });
    }

    if (pathname === '/api/auth/login' && method === 'POST') {
      const body = await readJsonBody(req);
      const username = String(body.username || '').trim().toLowerCase();
      const password = String(body.password || '');

      const userRow = db.prepare(`SELECT * FROM users WHERE LOWER(username) = ?`).get(username);
      if (!userRow || !verifyPassword(password, userRow.password_salt, userRow.password_hash)) {
        return sendJson(res, 401, { error: 'Invalid username or password.' });
      }

      const sessionToken = crypto.randomBytes(32).toString('hex');
      const ts = nowIso();
      const expiresAt = new Date(Date.now() + 7 * 86400000).toISOString();
      db.prepare(`INSERT INTO sessions (token, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)`).run(sessionToken, userRow.id, expiresAt, ts);

      const cookieStr = `vims_meta_session=${sessionToken}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${7 * 86400}`;
      return sendJson(res, 200, {
        authenticated: true,
        token: sessionToken,
        user: { id: userRow.id, username: userRow.username, displayName: userRow.display_name, role: userRow.role }
      }, { 'Set-Cookie': cookieStr });
    }

    if (pathname === '/api/auth/logout' && method === 'POST') {
      const user = getAuthenticatedUser(req);
      if (user && user.token) {
        db.prepare(`DELETE FROM sessions WHERE token = ?`).run(user.token);
      }
      const cookieStr = `vims_meta_session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0`;
      return sendJson(res, 200, { authenticated: false }, { 'Set-Cookie': cookieStr });
    }

    // ------------------------------------------------------------------------
    // 2. Protected API Middleware (All /api/* endpoints require valid login)
    // ------------------------------------------------------------------------
    if (pathname.startsWith('/api/')) {
      const user = getAuthenticatedUser(req);
      if (!user) {
        return sendJson(res, 401, { error: 'Authentication required. Please log in to the VIMS dashboard.' });
      }

      // --- Meta OAuth Callback ---
      if (pathname === '/api/meta/oauth-callback' && method === 'GET') {
        const code = parsedUrl.searchParams.get('code');
        const stateParam = parsedUrl.searchParams.get('state') || '';
        const errorMsg = parsedUrl.searchParams.get('error_description') || parsedUrl.searchParams.get('error');
        if (errorMsg) {
          db.prepare(`
            UPDATE meta_connections SET
              blocker_code = 'OAUTH_CALLBACK_DENIED',
              blocker_message = ?,
              blocker_action_ta = 'Meta OAuth login cancel aagiduchi alladhu app settings-il localhost callback allow pannala. Graph API Explorer / System User Access Token use panni direct-aa connect pannunga.',
              updated_at = ?
            WHERE id = 'default'
          `).run(errorMsg, nowIso());
          res.writeHead(302, { Location: '/?oauth=error' });
          return res.end();
        }

        if (code) {
          const conn = db.prepare(`SELECT app_id, app_secret_enc, oauth_state FROM meta_connections WHERE id = 'default'`).get();
          if (conn?.oauth_state && stateParam && conn.oauth_state !== stateParam) {
            db.prepare(`
              UPDATE meta_connections SET
                blocker_code = 'OAUTH_STATE_MISMATCH',
                blocker_message = 'OAuth state parameter mismatch. Please try launching the Meta OAuth dialog again.',
                updated_at = ?
              WHERE id = 'default'
            `).run(nowIso());
            res.writeHead(302, { Location: '/?oauth=error' });
            return res.end();
          }

          const { decryptSecret } = require('./db');
          const appSecret = decryptSecret(conn?.app_secret_enc || '');
          const redirectUri = `http://${HOST}:${PORT}/api/meta/oauth-callback`;
          try {
            const tokenResp = await exchangeCodeForToken({
              appId: conn.app_id,
              appSecret,
              redirectUri,
              code
            });
            const discovered = await discoverMetaAssets(tokenResp.access_token, conn.app_id, appSecret);
            // Automatically run initial synchronization if an Ad Account was discovered!
            if (discovered && discovered.selectedAdAccountId) {
              try {
                await syncMetaAdAccount({ triggerType: 'oauth_auto', lookbackDays: 90 });
              } catch {
                // Non-fatal; user can still view discovered assets in modal
              }
            }
            res.writeHead(302, { Location: '/?oauth=success' });
            return res.end();
          } catch (err) {
            const blocker = buildBlockerExplanation(err);
            db.prepare(`
              UPDATE meta_connections SET
                blocker_code = ?, blocker_message = ?, blocker_action_ta = ?, updated_at = ?
              WHERE id = 'default'
            `).run(blocker.blockerCode, blocker.blockerMessage, blocker.blockerActionTa, nowIso());
            res.writeHead(302, { Location: '/?oauth=error' });
            return res.end();
          }
        }
      }

      // --- Get Sanitized Meta Connection & Data Sources Status ---
      if (pathname === '/api/meta/status' && method === 'GET') {
        const syncLogs = db.prepare(`SELECT * FROM sync_logs ORDER BY started_at DESC LIMIT 10`).all();
        const uploadedBatches = db.prepare(`SELECT * FROM uploaded_reports ORDER BY uploaded_at DESC LIMIT 15`).all();
        return sendJson(res, 200, {
          connection: getSanitizedConnectionState(),
          oauthRedirectUri: `http://${HOST}:${PORT}/api/meta/oauth-callback`,
          syncLogs,
          uploadedBatches
        });
      }

      // --- Connect / Authorize Meta Access Token & App Credentials (or Extract from Ads Manager Page Source!) ---
      if (pathname === '/api/meta/connect' && method === 'POST') {
        const body = await readJsonBody(req);
        const rawInput = String(body.accessToken || '').trim();
        const appId = String(body.appId || '').trim();
        const appSecret = String(body.appSecret || '').trim();

        const extractedTokens = [...new Set(rawInput.match(/EAA[a-zA-Z0-9]{30,}/g) || [])];
        const candidateTokens = extractedTokens.length > 0 ? extractedTokens : (rawInput ? [rawInput] : []);

        if (candidateTokens.length === 0) {
          return sendJson(res, 400, { error: 'No Facebook Access Token (EAA...) found. Paste your EAA... token or the Ctrl+U page source from adsmanager.facebook.com.' });
        }

        let lastErr = null;
        for (const accessToken of candidateTokens) {
          try {
            const state = await discoverMetaAssets(accessToken, appId, appSecret);
            return sendJson(res, 200, {
              message: 'Connected to Meta Graph API and discovered accessible assets.',
              connection: state
            });
          } catch (err) {
            lastErr = err;
          }
        }

        try {
          throw (lastErr || new Error('Could not authorize token.'));
        } catch (err) {
          const blocker = buildBlockerExplanation(err);
          const { encryptSecret } = require('./db');
          db.prepare(`
            UPDATE meta_connections SET
              app_id = COALESCE(NULLIF(?, ''), app_id),
              app_secret_enc = CASE WHEN ? != '' THEN ? ELSE app_secret_enc END,
              connection_status = 'blocked',
              blocker_code = ?,
              blocker_message = ?,
              blocker_action_ta = ?,
              updated_at = ?
            WHERE id = 'default'
          `).run(
            appId,
            appSecret,
            appSecret ? encryptSecret(appSecret) : '',
            blocker.blockerCode,
            blocker.blockerMessage,
            blocker.blockerActionTa,
            nowIso()
          );

          return sendJson(res, 422, {
            error: blocker.blockerMessage,
            blocker,
            connection: getSanitizedConnectionState()
          });
        }
      }

      // --- Save App ID / Secret & Generate Official Meta OAuth Dialog URL ---
      if (pathname === '/api/meta/oauth-url' && method === 'POST') {
        const body = await readJsonBody(req);
        const appId = String(body.appId || '').trim();
        const appSecret = String(body.appSecret || '').trim();
        if (!appId) {
          return sendJson(res, 400, { error: 'Meta App ID is required to generate an OAuth authorization link.' });
        }
        const oauthState = crypto.randomBytes(16).toString('hex');
        const { encryptSecret } = require('./db');
        db.prepare(`
          UPDATE meta_connections SET
            app_id = ?,
            app_secret_enc = CASE WHEN ? != '' THEN ? ELSE app_secret_enc END,
            oauth_state = ?,
            updated_at = ?
          WHERE id = 'default'
        `).run(appId, appSecret, appSecret ? encryptSecret(appSecret) : '', oauthState, nowIso());

        const redirectUri = `http://${HOST}:${PORT}/api/meta/oauth-callback`;
        const scopes = 'ads_read,ads_management,leads_retrieval,pages_show_list,pages_read_engagement,business_management,email';
        const oauthUrl = `https://www.facebook.com/v21.0/dialog/oauth?client_id=${encodeURIComponent(appId)}&redirect_uri=${encodeURIComponent(redirectUri)}&scope=${encodeURIComponent(scopes)}&state=${encodeURIComponent(oauthState)}&response_type=code`;

        return sendJson(res, 200, {
          oauthUrl,
          redirectUri,
          scopes
        });
      }

      // --- Select Business, Ad Account, Relevant Pages & Auto-Sync Interval ---
      if (pathname === '/api/meta/select-assets' && method === 'POST') {
        const body = await readJsonBody(req);
        const conn = getSanitizedConnectionState();

        const selectedBusinessId = body.selectedBusinessId ?? conn.selectedBusinessId;
        const bizObj = conn.availableBusinesses.find(b => b.id === selectedBusinessId);
        const selectedBusinessName = bizObj ? bizObj.name : (body.selectedBusinessName || conn.selectedBusinessName);

        const selectedAdAccountId = body.selectedAdAccountId ?? conn.selectedAdAccountId;
        const accObj = conn.availableAdAccounts.find(a => a.id === selectedAdAccountId);
        const selectedAdAccountName = accObj ? accObj.name : (body.selectedAdAccountName || conn.selectedAdAccountName);

        const selectedPageIds = Array.isArray(body.selectedPageIds) ? body.selectedPageIds : conn.selectedPageIds;
        const selectedPageNames = conn.availablePages
          .filter(p => selectedPageIds.includes(p.id))
          .map(p => p.name);

        const autoSyncMinutes = body.autoSyncIntervalMinutes !== undefined
          ? Math.max(0, parseInt(body.autoSyncIntervalMinutes, 10) || 0)
          : conn.autoSyncIntervalMinutes;

        const activeDataSource = body.activeDataSource || conn.activeDataSource;

        db.prepare(`
          UPDATE meta_connections SET
            selected_business_id = ?,
            selected_business_name = ?,
            selected_ad_account_id = ?,
            selected_ad_account_name = ?,
            selected_page_ids = ?,
            selected_page_names = ?,
            auto_sync_interval_minutes = ?,
            active_data_source = ?,
            updated_at = ?
          WHERE id = 'default'
        `).run(
          selectedBusinessId,
          selectedBusinessName,
          selectedAdAccountId,
          selectedAdAccountName,
          JSON.stringify(selectedPageIds),
          JSON.stringify(selectedPageNames),
          autoSyncMinutes,
          activeDataSource,
          nowIso()
        );

        scheduleRecurringSync();
        return sendJson(res, 200, {
          message: 'Updated Meta asset selection and sync settings.',
          connection: getSanitizedConnectionState()
        });
      }

      // --- Switch Active Data Source ('meta_api' | 'uploaded_report' | 'demo_mode') ---
      if (pathname === '/api/meta/switch-source' && method === 'POST') {
        const body = await readJsonBody(req);
        const source = String(body.dataSource || '').trim();
        if (!['meta_api', 'uploaded_report', 'demo_mode'].includes(source)) {
          return sendJson(res, 400, { error: 'Invalid data source. Must be meta_api, uploaded_report, or demo_mode.' });
        }
        if (source === 'demo_mode') {
          const c = db.prepare(`SELECT COUNT(*) AS c FROM campaigns WHERE data_source = 'demo_mode'`).get().c;
          if (c === 0) seedDemoModeData();
        }
        db.prepare(`UPDATE meta_connections SET active_data_source = ?, updated_at = ? WHERE id = 'default'`).run(source, nowIso());
        return sendJson(res, 200, {
          activeDataSource: source,
          connection: getSanitizedConnectionState()
        });
      }

      // --- Trigger Manual Meta API & Google Sheets Lead Ads Sync ---
      if (pathname === '/api/meta/sync' && method === 'POST') {
        const body = await readJsonBody(req);
        try {
          const connRow = db.prepare(`SELECT access_token_enc FROM meta_connections WHERE id = 'default'`).get();
          if (connRow && connRow.access_token_enc) {
            const fastRes = await syncMetaFastLiveState({ forceInsights: true }).catch(() => null);
            await pullLatestWhatsAppCrmContacts().catch(() => {});
            pullLatestLeadsFromGsheetsCli();
            return sendJson(res, 200, {
              result: fastRes || { status: 'success' },
              connection: getSanitizedConnectionState()
            });
          } else {
            // Pull latest webhook leads from vims2023@gmail.com Google Sheets
            const sheetLeads = pullLatestLeadsFromGsheetsCli();
            const ts = nowIso();
            db.prepare(`UPDATE meta_connections SET last_sync_at = ?, last_sync_status = 'success', updated_at = ? WHERE id = 'default'`).run(ts, ts);
            const totalCamps = db.prepare(`SELECT COUNT(*) AS c FROM campaigns WHERE data_source = 'meta_api'`).get().c;
            const totalAds = db.prepare(`SELECT COUNT(*) AS c FROM ads WHERE data_source = 'meta_api'`).get().c;
            const totalLeads = db.prepare(`SELECT COUNT(*) AS c FROM lead_submissions WHERE data_source = 'meta_api'`).get().c;
            return sendJson(res, 200, {
              result: {
                status: 'success',
                campaignsSynced: totalCamps,
                adsSynced: totalAds,
                leadsSynced: totalLeads,
                sheetRowsChecked: sheetLeads
              },
              connection: getSanitizedConnectionState()
            });
          }
        } catch (err) {
          return sendJson(res, 422, {
            error: err.message,
            connection: getSanitizedConnectionState()
          });
        }
      }

      // --- Toggle Campaign / Ad Set / Individual Ad ON (ACTIVE) or OFF (PAUSED) ---
      if (pathname === '/api/meta/toggle-status' && method === 'POST') {
        const body = await readJsonBody(req);
        const entityType = String(body.entityType || 'ad').toLowerCase();
        const entityId = String(body.entityId || '').trim();
        const newStatus = String(body.newStatus || 'PAUSED').toUpperCase();
        const dataSource = String(body.dataSource || db.prepare(`SELECT active_data_source FROM meta_connections WHERE id = 'default'`).get()?.active_data_source || 'meta_api');

        if (!entityId) {
          return sendJson(res, 400, { error: 'entityId is required to toggle status.' });
        }

        try {
          const toggleResult = await toggleMetaEntityStatus({
            entityType,
            entityId,
            newStatus,
            dataSource
          });
          return sendJson(res, 200, {
            message: toggleResult.syncedToMetaAdsManager
              ? `Updated ${entityType.toUpperCase()} (${entityId}) to ${toggleResult.status} directly in Meta Ads Manager!`
              : `Updated ${entityType.toUpperCase()} (${entityId}) to ${toggleResult.status} in ${dataSource}.`,
            toggleResult
          });
        } catch (err) {
          return sendJson(res, 422, { error: err.message });
        }
      }

      // --- Quick Switch Active Ad Account (Across N Ad Accounts) ---
      if (pathname === '/api/meta/switch-account' && method === 'POST') {
        const body = await readJsonBody(req);
        const accountId = String(body.accountId || '').trim();
        if (!accountId) {
          return sendJson(res, 400, { error: 'accountId is required.' });
        }
        const accRow = db.prepare(`SELECT * FROM ad_accounts WHERE account_id = ?`).get(accountId);
        const accName = accRow ? accRow.name : accountId;
        db.prepare(`
          UPDATE meta_connections
          SET selected_ad_account_id = ?, selected_ad_account_name = ?, updated_at = ?
          WHERE id = 'default'
        `).run(accountId, accName, nowIso());

        return sendJson(res, 200, {
          selectedAdAccountId: accountId,
          selectedAdAccountName: accName,
          connection: getSanitizedConnectionState()
        });
      }

      // --- Main Dashboard Overview Payload ---
      if (pathname === '/api/dashboard' && method === 'GET') {
        const overview = getDashboardOverview({
          dataSource: parsedUrl.searchParams.get('dataSource') || '',
          accountId: parsedUrl.searchParams.get('accountId') || '',
          preset: parsedUrl.searchParams.get('preset') || 'last_30d',
          startDate: parsedUrl.searchParams.get('startDate') || '',
          endDate: parsedUrl.searchParams.get('endDate') || '',
          campaignId: parsedUrl.searchParams.get('campaignId') || '',
          adId: parsedUrl.searchParams.get('adId') || '',
          statusFilter: parsedUrl.searchParams.get('status') || 'ALL',
          platformFilter: parsedUrl.searchParams.get('platform') || 'all',
          searchQuery: parsedUrl.searchParams.get('search') || ''
        });
        return sendJson(res, 200, {
          connection: getSanitizedConnectionState(),
          overview
        });
      }

      // --- Ad Detail Drawer Endpoint (Daily history & creative details for one specific Ad) ---
      if (pathname.startsWith('/api/ads/') && method === 'GET') {
        const adId = decodeURIComponent(pathname.replace('/api/ads/', ''));
        const dataSource = parsedUrl.searchParams.get('dataSource')
          || db.prepare(`SELECT active_data_source FROM meta_connections WHERE id = 'default'`).get()?.active_data_source
          || 'meta_api';
        const startDate = parsedUrl.searchParams.get('startDate') || '2020-01-01';
        const endDate = parsedUrl.searchParams.get('endDate') || todayDateStr();

        const adRow = db.prepare(`
          SELECT a.*, c.name AS campaign_name, c.objective AS campaign_objective, aset.name AS adset_name
          FROM ads a
          LEFT JOIN campaigns c ON c.campaign_id = a.campaign_id AND c.data_source = a.data_source
          LEFT JOIN adsets aset ON aset.adset_id = a.adset_id AND aset.data_source = a.data_source
          WHERE a.ad_id = ? AND a.data_source = ?
        `).get(adId, dataSource);

        if (!adRow) {
          return sendJson(res, 404, { error: 'Ad not found in current data source.' });
        }

        const dailyHistory = db.prepare(`
          SELECT date_start, publisher_platform, spend, impressions, reach, clicks_all, link_clicks, form_leads, results_count, result_type
          FROM daily_insights
          WHERE entity_type = 'ad' AND ad_id = ? AND data_source = ?
            AND date_start >= ? AND date_start <= ?
          ORDER BY date_start DESC, publisher_platform ASC
        `).all(adId, dataSource, startDate, endDate);

        const adLeads = db.prepare(`
          SELECT l.*, COALESCE(f.followup_status, 'New') AS followup_status, COALESCE(f.assigned_person, '') AS assigned_person
          FROM lead_submissions l
          LEFT JOIN lead_followups f ON f.lead_id = l.lead_id
          WHERE l.ad_id = ? AND l.data_source = ?
          ORDER BY l.created_time DESC
        `).all(adId, dataSource);

        return sendJson(res, 200, {
          ad: adRow,
          dailyHistory,
          adLeads
        });
      }

      // --- Planned Budgets CRUD (Section 4) ---
      if (pathname === '/api/planned-budgets' && method === 'POST') {
        const body = await readJsonBody(req);
        const conn = getSanitizedConnectionState();
        const dataSource = body.dataSource || conn.activeDataSource || 'meta_api';
        const accountId = body.accountId || conn.selectedAdAccountId
          || db.prepare(`SELECT account_id FROM ad_accounts WHERE data_source = ? LIMIT 1`).get(dataSource)?.account_id
          || 'unconnected';

        const planName = String(body.planName || 'Monthly Meta Ad Spending Plan').trim();
        const scopeType = body.scopeType === 'campaign' ? 'campaign' : 'account';
        const scopeCampaignId = scopeType === 'campaign' ? String(body.scopeCampaignId || '').trim() : '';
        let scopeCampaignName = 'All Campaigns (Account-Wide)';
        if (scopeType === 'campaign' && scopeCampaignId) {
          const camp = db.prepare(`SELECT name FROM campaigns WHERE campaign_id = ? AND data_source = ?`).get(scopeCampaignId, dataSource);
          scopeCampaignName = camp ? camp.name : scopeCampaignId;
        }

        const startDate = String(body.startDate || todayDateStr()).slice(0, 10);
        const endDate = String(body.endDate || todayDateStr()).slice(0, 10);
        const plannedAmount = Number(body.plannedAmount);
        if (!Number.isFinite(plannedAmount) || plannedAmount <= 0) {
          return sendJson(res, 400, { error: 'Planned budget amount must be a positive number.' });
        }

        const id = body.id || crypto.randomUUID();
        const ts = nowIso();

        db.prepare(`
          INSERT INTO planned_budgets (
            id, account_id, data_source, plan_name, scope_type, scope_campaign_id, scope_campaign_name,
            start_date, end_date, planned_amount, notes, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(id) DO UPDATE SET
            plan_name = excluded.plan_name,
            scope_type = excluded.scope_type,
            scope_campaign_id = excluded.scope_campaign_id,
            scope_campaign_name = excluded.scope_campaign_name,
            start_date = excluded.start_date,
            end_date = excluded.end_date,
            planned_amount = excluded.planned_amount,
            notes = excluded.notes,
            updated_at = excluded.updated_at
        `).run(
          id, accountId, dataSource, planName, scopeType, scopeCampaignId, scopeCampaignName,
          startDate, endDate, Number(plannedAmount.toFixed(2)), String(body.notes || ''), ts, ts
        );

        return sendJson(res, 200, { message: 'Planned budget saved.', id });
      }

      if (pathname.startsWith('/api/planned-budgets/') && method === 'DELETE') {
        const planId = decodeURIComponent(pathname.replace('/api/planned-budgets/', ''));
        db.prepare(`DELETE FROM planned_budgets WHERE id = ?`).run(planId);
        return sendJson(res, 200, { message: 'Planned budget deleted.' });
      }

      // --- Update Lead Follow-up Status, Assignee, Notes, Next Follow-up Date (Section 5) ---
      if (pathname.startsWith('/api/leads/') && pathname.endsWith('/followup') && method === 'PATCH') {
        const leadId = decodeURIComponent(pathname.replace('/api/leads/', '').replace('/followup', ''));
        const body = await readJsonBody(req);

        const validStatuses = ['New', 'Contacted', 'Interested', 'Demo Scheduled', 'Won', 'Lost'];
        const followupStatus = validStatuses.includes(body.followupStatus) ? body.followupStatus : 'New';
        const assignedPerson = String(body.assignedPerson ?? '').trim();
        const notes = String(body.notes ?? '').trim();
        const nextFollowupDate = String(body.nextFollowupDate ?? '').trim();
        const recordedDealValue = (body.recordedDealValue !== undefined && body.recordedDealValue !== null && body.recordedDealValue !== '')
          ? Number(body.recordedDealValue)
          : null;
        const recordedOrderRef = String(body.recordedOrderRef ?? '').trim();
        const ts = nowIso();

        db.prepare(`
          INSERT INTO lead_followups (
            lead_id, followup_status, assigned_person, notes, next_followup_date,
            recorded_deal_value, recorded_order_ref, updated_by, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(lead_id) DO UPDATE SET
            followup_status = excluded.followup_status,
            assigned_person = excluded.assigned_person,
            notes = excluded.notes,
            next_followup_date = excluded.next_followup_date,
            recorded_deal_value = excluded.recorded_deal_value,
            recorded_order_ref = excluded.recorded_order_ref,
            updated_by = excluded.updated_by,
            updated_at = excluded.updated_at
        `).run(
          leadId,
          followupStatus,
          assignedPerson,
          notes,
          nextFollowupDate,
          Number.isFinite(recordedDealValue) ? recordedDealValue : null,
          recordedOrderRef,
          user.displayName,
          ts
        );

        return sendJson(res, 200, {
          message: 'Follow-up details saved locally (preserved across Meta refreshes).',
          leadId,
          followupStatus,
          assignedPerson,
          notes,
          nextFollowupDate,
          recordedDealValue,
          updatedAt: ts
        });
      }

      // --- Update Configurable Analysis Targets ("What needs attention?") ---
      if (pathname === '/api/targets' && method === 'POST') {
        const body = await readJsonBody(req);
        const accountId = body.accountId || 'default';
        const ts = nowIso();

        db.prepare(`
          INSERT INTO analysis_targets (
            account_id, target_cpl, max_spend_zero_leads, min_link_ctr_percent,
            min_clicks_for_ctr_eval, min_impressions_for_eval, min_click_to_lead_rate_percent,
            cpl_increase_threshold_percent, lead_followup_sla_hours, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(account_id) DO UPDATE SET
            target_cpl = excluded.target_cpl,
            max_spend_zero_leads = excluded.max_spend_zero_leads,
            min_link_ctr_percent = excluded.min_link_ctr_percent,
            min_clicks_for_ctr_eval = excluded.min_clicks_for_ctr_eval,
            min_impressions_for_eval = excluded.min_impressions_for_eval,
            min_click_to_lead_rate_percent = excluded.min_click_to_lead_rate_percent,
            cpl_increase_threshold_percent = excluded.cpl_increase_threshold_percent,
            lead_followup_sla_hours = excluded.lead_followup_sla_hours,
            updated_at = excluded.updated_at
        `).run(
          accountId,
          Number(body.targetCpl || 250),
          Number(body.maxSpendZeroLeads || 400),
          Number(body.minLinkCtrPercent || 0.85),
          parseInt(body.minClicksForCtrEval || 40, 10),
          parseInt(body.minImpressionsForEval || 1000, 10),
          Number(body.minClickToLeadRatePercent || 6.0),
          Number(body.cplIncreaseThresholdPercent || 25.0),
          parseInt(body.leadFollowupSlaHours || 24, 10),
          ts
        );

        // Also update 'default' row so fallback uses latest targets
        if (accountId !== 'default') {
          db.prepare(`
            UPDATE analysis_targets SET
              target_cpl = ?, max_spend_zero_leads = ?, min_link_ctr_percent = ?,
              min_click_to_lead_rate_percent = ?, updated_at = ?
            WHERE account_id = 'default'
          `).run(
            Number(body.targetCpl || 250),
            Number(body.maxSpendZeroLeads || 400),
            Number(body.minLinkCtrPercent || 0.85),
            Number(body.minClickToLeadRatePercent || 6.0),
            ts
          );
        }

        return sendJson(res, 200, { message: 'Analysis targets updated.' });
      }

      // --- Download Real .xlsx Excel Report (Section 8) ---
      if (pathname === '/api/export/excel' && method === 'GET') {
        const { buffer, filename } = generateDashboardExcelReport({
          dataSource: parsedUrl.searchParams.get('dataSource') || '',
          accountId: parsedUrl.searchParams.get('accountId') || '',
          preset: parsedUrl.searchParams.get('preset') || 'last_30d',
          startDate: parsedUrl.searchParams.get('startDate') || '',
          endDate: parsedUrl.searchParams.get('endDate') || '',
          campaignId: parsedUrl.searchParams.get('campaignId') || '',
          adId: parsedUrl.searchParams.get('adId') || '',
          statusFilter: parsedUrl.searchParams.get('status') || 'ALL',
          platformFilter: parsedUrl.searchParams.get('platform') || 'all',
          searchQuery: parsedUrl.searchParams.get('search') || ''
        });

        res.writeHead(200, {
          'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'Content-Disposition': `attachment; filename="${filename}"`,
          'Content-Length': buffer.length,
          'Cache-Control': 'no-store'
        });
        return res.end(buffer);
      }

      // --- Preview CSV / XLSX Report Upload (Column Mapping & Validation) ---
      if (pathname === '/api/reports/upload-preview' && method === 'POST') {
        const body = await readJsonBody(req);
        const filename = String(body.filename || 'report.csv');
        const base64Data = String(body.fileBase64 || '');
        if (!base64Data) {
          return sendJson(res, 400, { error: 'No file data received.' });
        }
        const fileBuffer = Buffer.from(base64Data, 'base64');
        const preview = previewReportUpload({
          filename,
          fileBuffer,
          reportType: body.reportType || 'auto'
        });
        return sendJson(res, 200, { preview });
      }

      // --- Commit CSV / XLSX Report Upload ---
      if (pathname === '/api/reports/upload-commit' && method === 'POST') {
        const body = await readJsonBody(req);
        const filename = String(body.filename || 'report.csv');
        const base64Data = String(body.fileBase64 || '');
        if (!base64Data) {
          return sendJson(res, 400, { error: 'No file data received.' });
        }
        const fileBuffer = Buffer.from(base64Data, 'base64');
        const result = commitReportUpload({
          filename,
          fileBuffer,
          reportType: body.reportType || 'performance',
          columnMapping: body.columnMapping || {},
          accountName: body.accountName || 'VIMS Enterprise (Uploaded Report)',
          currency: body.currency || 'INR'
        });
        return sendJson(res, 200, {
          message: `Imported ${result.rowsProcessed} rows (${result.rowsInserted} new, ${result.rowsUpdated} updated) into Uploaded Reports data source.`,
          result,
          connection: getSanitizedConnectionState()
        });
      }

      // --- Manual Live Leads Refresh Button on Leads & follow-up Page (Direct Meta Graph API) ---
      if (pathname === '/api/leads/refresh' && method === 'POST') {
        await syncMetaFastLiveState({ forceInsights: false }).catch(() => {});
        const newCount = await pullDirectMetaGraphLeads({ force: true }).catch(() => 0);
        const icpRecords = db.prepare(`SELECT * FROM icp_records ORDER BY enquiry_datetime DESC, id DESC`).all();
        let quotationLogs = [];
        try {
          quotationLogs = db.prepare(`SELECT * FROM quotation_sent_logs ORDER BY sent_at DESC LIMIT 300`).all();
        } catch {}
        return sendJson(res, 200, {
          ok: true,
          newLeadsPulled: newCount,
          icpRecords,
          quotationLogs
        });
      }

      // --- Performance Marketing AI (Codex / ChatGPT Subscription) + Prompt Vault + Master ICP ---
      if (pathname === '/api/marketing-ai/state' && method === 'GET') {
        await pullLatestZulipLeads().catch(() => {});
        const notes = db.prepare(`SELECT * FROM marketing_ai_notes ORDER BY updated_at DESC`).all();
        const icpRecords = db.prepare(`
          SELECT * FROM icp_records
          ORDER BY enquiry_datetime DESC, id DESC
        `).all();
        let quotationLogs = [];
        try {
          quotationLogs = db.prepare(`
            SELECT * FROM quotation_sent_logs
            ORDER BY sent_at DESC
            LIMIT 300
          `).all();
        } catch {}
        let gsheetSummary = null;
        try {
          const fullJsonPath = path.join(DATA_DIR, 'google_sheet_icp_full.json');
          if (fs.existsSync(fullJsonPath)) {
            gsheetSummary = JSON.parse(fs.readFileSync(fullJsonPath, 'utf8')).summary || null;
          }
        } catch {}
        return sendJson(res, 200, {
          subscription: {
            connected: true,
            provider: 'ChatGPT / Codex Subscription (No API Key Required)',
            defaultModel: 'gpt-6.2-sol',
            models: [
              { id: 'gpt-6.2-sol', name: 'GPT-6.2-Sol (Codex Flagship)' },
              { id: 'gpt-6.2-astra', name: 'GPT-6.2-Astra' },
              { id: 'gpt-6.1-terra', name: 'GPT-6.1 Terra' },
              { id: 'gpt-6-sol', name: 'GPT-6-Sol' },
              { id: 'gpt-5.6-sol', name: 'GPT-5.6-Sol (Fast)' }
            ]
          },
          notes,
          icpRecords,
          quotationLogs,
          gsheetSummary
        });
      }

      if (pathname === '/api/marketing-ai/notes' && method === 'POST') {
        const body = await readJsonBody(req);
        const id = body.id || `note_${Date.now()}`;
        const title = String(body.title || 'Saved Marketing Note').trim();
        const category = String(body.category || 'Ad Prompt').trim();
        const content = String(body.content || '').trim();
        const modelUsed = String(body.modelUsed || 'gpt-6.2-sol').trim();
        if (!content) return sendJson(res, 400, { error: 'Content is required.' });
        const ts = nowIso();
        db.prepare(`
          INSERT INTO marketing_ai_notes (id, title, category, content, model_used, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(id) DO UPDATE SET
            title = excluded.title,
            category = excluded.category,
            content = excluded.content,
            model_used = excluded.model_used,
            updated_at = excluded.updated_at
        `).run(id, title, category, content, modelUsed, ts, ts);
        const notes = db.prepare(`SELECT * FROM marketing_ai_notes ORDER BY updated_at DESC`).all();
        return sendJson(res, 200, { message: 'Saved to Marketing Vault.', notes });
      }

      if (pathname.startsWith('/api/marketing-ai/notes/') && method === 'DELETE') {
        const noteId = decodeURIComponent(pathname.replace('/api/marketing-ai/notes/', ''));
        db.prepare(`DELETE FROM marketing_ai_notes WHERE id = ?`).run(noteId);
        const notes = db.prepare(`SELECT * FROM marketing_ai_notes ORDER BY updated_at DESC`).all();
        return sendJson(res, 200, { message: 'Deleted.', notes });
      }

      if (pathname === '/api/marketing-ai/icp' && method === 'POST') {
        const body = await readJsonBody(req);
        const id = body.id || `icp_${Date.now()}`;
        const ts = nowIso();
        const prevRow = db.prepare(`SELECT call_status, followup_action, conversion_challenge FROM icp_records WHERE id = ?`).get(id);
        db.prepare(`
          INSERT INTO icp_records (
            id, segment, stage_category, customer_name, age_group, gender, job_title, industry, location,
            email, phone, whatsapp_status, enquiry_datetime, enquiry_date, followup_action, followup_date, followup_time,
            call_status, income_group, business_stage, tier_city, previous_setup, project_type, project_value,
            goal_event, discovery_channel, conversion_point, comm_preference, conversion_challenge,
            signup_timeline, testimonial, satisfaction_level, referral, recommendation_behavior, rehire, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(id) DO UPDATE SET
            segment = excluded.segment,
            stage_category = excluded.stage_category,
            customer_name = excluded.customer_name,
            age_group = excluded.age_group,
            gender = excluded.gender,
            job_title = excluded.job_title,
            industry = excluded.industry,
            location = excluded.location,
            email = excluded.email,
            phone = excluded.phone,
            whatsapp_status = excluded.whatsapp_status,
            enquiry_datetime = excluded.enquiry_datetime,
            enquiry_date = excluded.enquiry_date,
            followup_action = excluded.followup_action,
            followup_date = excluded.followup_date,
            followup_time = excluded.followup_time,
            call_status = excluded.call_status,
            income_group = excluded.income_group,
            business_stage = excluded.business_stage,
            tier_city = excluded.tier_city,
            previous_setup = excluded.previous_setup,
            project_type = excluded.project_type,
            project_value = excluded.project_value,
            goal_event = excluded.goal_event,
            discovery_channel = excluded.discovery_channel,
            conversion_point = excluded.conversion_point,
            comm_preference = excluded.comm_preference,
            conversion_challenge = excluded.conversion_challenge,
            signup_timeline = excluded.signup_timeline,
            testimonial = excluded.testimonial,
            satisfaction_level = excluded.satisfaction_level,
            referral = excluded.referral,
            recommendation_behavior = excluded.recommendation_behavior,
            rehire = excluded.rehire,
            updated_at = excluded.updated_at
        `).run(
          id,
          String(body.segment || 'Hospital'),
          String(body.stage_category || 'Qualified Follow-up'),
          String(body.customer_name || 'New Customer'),
          String(body.age_group || ''),
          String(body.gender || ''),
          String(body.job_title || ''),
          String(body.industry || ''),
          String(body.location || 'Tamil Nadu'),
          String(body.email || ''),
          String(body.phone || ''),
          String(body.whatsapp_status || 'available'),
          String(body.enquiry_datetime || body.enquiry_date || todayDateStr()),
          String(body.enquiry_date || todayDateStr()),
          String(body.followup_action || ''),
          String(body.followup_date || ''),
          String(body.followup_time || ''),
          String(body.call_status || 'New'),
          String(body.income_group || ''),
          String(body.business_stage || ''),
          String(body.tier_city || ''),
          String(body.previous_setup || ''),
          String(body.project_type || 'Voiceagent hospital'),
          String(body.project_value || ''),
          String(body.goal_event || 'Lead Generation'),
          String(body.discovery_channel || 'Instagram Ads (ig)'),
          String(body.conversion_point || ''),
          String(body.comm_preference || ''),
          String(body.conversion_challenge || ''),
          String(body.signup_timeline || ''),
          String(body.testimonial || ''),
          String(body.satisfaction_level || ''),
          String(body.referral || ''),
          String(body.recommendation_behavior || ''),
          String(body.rehire || ''),
          ts
        );

        const icpRecords = db.prepare(`SELECT * FROM icp_records ORDER BY enquiry_datetime DESC, id DESC`).all();
        return sendJson(res, 200, { message: 'ICP record saved.', icpRecords });
      }

      if (pathname === '/api/marketing-ai/ask' && method === 'POST') {
        const body = await readJsonBody(req);
        const userPrompt = String(body.prompt || '').trim();
        const engine = String(body.engine || 'codex').trim().toLowerCase();
        const model = String(body.model || 'gpt-5.6-sol').trim();
        const adContext = String(body.adContext || '').trim();
        const historyList = Array.isArray(body.history) ? body.history.slice(-6) : [];
        if (!userPrompt) return sendJson(res, 400, { error: 'Prompt is required.' });

        const historyBlock = historyList.length > 0
          ? 'CONVERSATION HISTORY:\n' + historyList.map(m => `${m.role === 'user' ? 'User' : 'Assistant'}: ${m.text}`).join('\n\n')
          : '';

        const aiIdentity = engine === 'claude'
          ? 'Claude AI (Anthropic)'
          : engine === 'antigravity'
            ? 'Antigravity AI (Gemini)'
            : 'ChatGPT (OpenAI)';

        const fullPrompt = [
          `You are ${aiIdentity}, running inside VIMS Enterprise's dashboard.`,
          'Answer the user naturally, directly, and helpfully (in English or Tamil/Tanglish as the user prefers).',
          'You can answer any general question, write code, design ad posters, write Meta/Instagram ad copy, calculate CPL & budgets, or draft VIMS Enterprise quotations.',
          adContext ? `REFERENCE LIVE VIMS META ADS & LEADS DATA (use when relevant):\n${adContext}` : '',
          historyBlock,
          `USER MESSAGE:\n${userPrompt}`
        ].filter(Boolean).join('\n\n');

        const isAuthFailureText = (txt) => /Failed to authenticate|OAuth session expired|Invalid API key|not logged in|authentication_error|Please run.*login/i.test(String(txt || ''));

        // If Antigravity is selected and a Gemini API key is saved, use Gemini directly!
        if (engine === 'antigravity') {
          let gemKey = (process.env.GEMINI_API_KEY || '').trim();
          if (!gemKey) {
            try {
              const row = db.prepare(`SELECT api_key_enc FROM ai_engine_keys WHERE provider = 'gemini'`).get();
              gemKey = row?.api_key_enc ? decryptSecret(row.api_key_enc) : '';
            } catch {}
          }
          if (gemKey) {
            try {
              const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(gemKey)}`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ contents: [{ parts: [{ text: fullPrompt }] }] })
              });
              const j = await r.json();
              const gemReply = (j?.candidates?.[0]?.content?.parts || []).map(p => p.text || '').join('\n').trim();
              if (gemReply) {
                return sendJson(res, 200, { reply: gemReply, model: 'Antigravity (Gemini)' });
              }
            } catch {}
          }
        }

        if (engine === 'claude') {
          const replyText = await new Promise((resolve) => {
            const child = spawn('claude', ['-p'], { stdio: ['pipe', 'pipe', 'pipe'] });
            let stdoutStr = '';
            child.stdout.on('data', d => { stdoutStr += d.toString(); });
            child.stdin.write(fullPrompt);
            child.stdin.end();
            const timer = setTimeout(() => {
              try { child.kill(); } catch {}
              resolve('');
            }, 40000);
            child.on('close', (code) => {
              clearTimeout(timer);
              const cleaned = stdoutStr.trim();
              if (code !== 0 || !cleaned || isAuthFailureText(cleaned)) return resolve('');
              resolve(cleaned);
            });
            child.on('error', () => {
              clearTimeout(timer);
              resolve('');
            });
          });
          if (replyText) {
            return sendJson(res, 200, {
              reply: replyText,
              model: 'Claude AI (Subscription)'
            });
          }
        }

        const winCodex = 'C:\\Program Files\\WindowsApps\\OpenAI.Codex_26.1120.6357.0_x64__2p2nqsd0c76g0\\app\\resources\\codex.exe';
        const isWin = process.platform === 'win32';
        const codexBin = isWin && fs.existsSync(winCodex) ? winCodex : 'codex';
        const outTmp = path.join(DATA_DIR, `codex_reply_${Date.now()}.txt`);
        const codexModel = (engine === 'claude' || engine === 'antigravity') ? 'gpt-5.6-sol' : (model || 'gpt-5.6-sol');

        const codexArgs = [
          'exec',
          '--skip-git-repo-check',
          '--ephemeral',
          ...(isWin ? ['--ignore-user-config'] : []),
          '-s', 'read-only',
          '-m', codexModel,
          '-o', outTmp,
          '-'
        ];

        const replyText = await new Promise((resolve) => {
          const child = spawn(codexBin, codexArgs, { stdio: ['pipe', 'pipe', 'pipe'] });

          let stdoutStr = '';
          let stderrStr = '';
          child.stdout.on('data', d => { stdoutStr += d.toString(); });
          child.stderr.on('data', d => { stderrStr += d.toString(); });
          child.stdin.write(fullPrompt);
          child.stdin.end();

          const timer = setTimeout(() => {
            try { child.kill(); } catch {}
            resolve('Timed out waiting for AI response. Please try a shorter prompt.');
          }, 45000);

          child.on('close', () => {
            clearTimeout(timer);
            try {
              if (fs.existsSync(outTmp)) {
                const msg = fs.readFileSync(outTmp, 'utf8').trim();
                fs.unlinkSync(outTmp);
                if (msg) return resolve(msg);
              }
            } catch {}
            resolve(stdoutStr.trim() || stderrStr.trim() || 'Completed.');
          });
          child.on('error', (err) => {
            clearTimeout(timer);
            resolve(`AI error: ${err.message}`);
          });
        });

        return sendJson(res, 200, {
          reply: replyText,
          model: engine === 'claude' ? 'Claude AI' : engine === 'antigravity' ? 'Antigravity (Gemini)' : codexModel
        });
      }

      // --- Optional Neural AI Image Engine Keys (OpenAI gpt-image-1 / Google Gemini Image) ---
      if (pathname === '/api/settings/ai-keys' && method === 'GET') {
        const getKey = (prov, envName) => {
          if (process.env[envName] && String(process.env[envName]).trim()) return String(process.env[envName]).trim();
          const row = db.prepare(`SELECT api_key_enc FROM ai_engine_keys WHERE provider = ?`).get(prov);
          return row?.api_key_enc ? decryptSecret(row.api_key_enc) : '';
        };
        return sendJson(res, 200, {
          openaiConnected: Boolean(getKey('openai', 'OPENAI_API_KEY')),
          geminiConnected: Boolean(getKey('gemini', 'GEMINI_API_KEY'))
        });
      }

      if (pathname === '/api/settings/ai-keys' && method === 'POST') {
        const body = await readJsonBody(req);
        const ts = nowIso();
        const upsertKey = (prov, rawVal) => {
          if (rawVal === undefined || rawVal === null) return;
          const v = String(rawVal).trim();
          if (!v) return;
          const enc = v === 'CLEAR' ? '' : encryptSecret(v);
          db.prepare(`
            INSERT INTO ai_engine_keys (provider, api_key_enc, updated_at)
            VALUES (?, ?, ?)
            ON CONFLICT(provider) DO UPDATE SET api_key_enc = excluded.api_key_enc, updated_at = excluded.updated_at
          `).run(prov, enc, ts);
        };
        upsertKey('openai', body.openaiApiKey);
        upsertKey('gemini', body.geminiApiKey);

        const hasKey = (prov, envName) => {
          if (process.env[envName] && String(process.env[envName]).trim()) return true;
          const row = db.prepare(`SELECT api_key_enc FROM ai_engine_keys WHERE provider = ?`).get(prov);
          return Boolean(row?.api_key_enc && decryptSecret(row.api_key_enc));
        };
        return sendJson(res, 200, {
          ok: true,
          openaiConnected: hasKey('openai', 'OPENAI_API_KEY'),
          geminiConnected: hasKey('gemini', 'GEMINI_API_KEY')
        });
      }

      // --- Quotation Email SMTP Settings (Direct Server Mail Ready + Optional Zoho/Gmail SMTP) ---
      if (pathname === '/api/settings/email' && method === 'GET') {
        const row = db.prepare(`SELECT * FROM smtp_email_settings WHERE id = 'default'`).get();
        const sentRow = db.prepare(`SELECT COUNT(*) AS c FROM quotation_sent_logs`).get();
        const envPass = (process.env.SMTP_PASS || '').trim();
        const savedPass = row?.smtp_pass_enc ? decryptSecret(row.smtp_pass_enc) : '';
        const hasPassword = Boolean(savedPass || envPass);
        return sendJson(res, 200, {
          configured: true,
          directMode: !hasPassword,
          hasPassword,
          provider: row?.provider || 'zoho',
          smtpHost: row?.smtp_host || 'smtp.zoho.in',
          smtpPort: Number(row?.smtp_port || 465),
          smtpSecure: row ? Boolean(row.smtp_secure) : true,
          fromName: row?.from_name || 'VIMS Enterprise',
          fromEmail: row?.from_email || 'vimal@vimsenterprise.com',
          sentCount: Number(sentRow?.c || 0)
        });
      }

      if (pathname === '/api/settings/email' && method === 'POST') {
        const body = await readJsonBody(req);
        const existing = db.prepare(`SELECT * FROM smtp_email_settings WHERE id = 'default'`).get();
        const provider = String(body.provider || existing?.provider || 'zoho').trim().toLowerCase();
        const presetHost = provider === 'gmail' ? 'smtp.gmail.com' : (provider === 'zoho' ? 'smtp.zoho.in' : String(body.smtpHost || existing?.smtp_host || 'smtp.zoho.in').trim());
        const smtpHost = String(body.smtpHost || presetHost).trim();
        const smtpPort = Number(body.smtpPort || existing?.smtp_port || 465);
        const smtpSecure = smtpPort === 465 ? 1 : 0;
        const fromName = String(body.fromName || existing?.from_name || 'VIMS Enterprise').trim();
        const fromEmail = String(body.fromEmail || existing?.from_email || 'vimal@vimsenterprise.com').trim();
        const rawPass = body.smtpPass !== undefined && body.smtpPass !== null ? String(body.smtpPass).trim() : '';
        const finalPassEnc = rawPass === 'CLEAR'
          ? ''
          : (rawPass ? encryptSecret(rawPass) : (existing?.smtp_pass_enc || ''));
        const ts = nowIso();

        db.prepare(`
          INSERT INTO smtp_email_settings (id, provider, smtp_host, smtp_port, smtp_secure, from_name, from_email, smtp_pass_enc, updated_at)
          VALUES ('default', ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(id) DO UPDATE SET
            provider = excluded.provider,
            smtp_host = excluded.smtp_host,
            smtp_port = excluded.smtp_port,
            smtp_secure = excluded.smtp_secure,
            from_name = excluded.from_name,
            from_email = excluded.from_email,
            smtp_pass_enc = excluded.smtp_pass_enc,
            updated_at = excluded.updated_at
        `).run(provider, smtpHost, smtpPort, smtpSecure, fromName, fromEmail, finalPassEnc, ts);

        const decryptedPass = finalPassEnc ? decryptSecret(finalPassEnc) : (process.env.SMTP_PASS || '').trim();
        let verified = false;
        let verifyError = '';

        if (body.testConnection) {
          if (!decryptedPass) {
            return sendJson(res, 400, {
              ok: false,
              configured: false,
              error: `Please enter the Zoho Mail / App Password for ${fromEmail} to connect.`
            });
          }
          try {
            const nodemailer = require('nodemailer');
            const transporter = nodemailer.createTransport({
              host: smtpHost,
              port: smtpPort,
              secure: Boolean(smtpSecure),
              auth: { user: fromEmail, pass: decryptedPass }
            });
            await transporter.verify();
            verified = true;
          } catch (err) {
            verifyError = err.message || 'SMTP authentication failed.';
            return sendJson(res, 400, {
              ok: false,
              configured: true,
              verified: false,
              error: `SMTP Login Failed (${smtpHost}): ${verifyError}. For Zoho Mail with 2FA, generate a Zoho App Password (Zoho Mail → Settings → Security → App Passwords).`
            });
          }
        }

        return sendJson(res, 200, {
          ok: true,
          configured: Boolean(decryptedPass),
          verified,
          provider,
          smtpHost,
          smtpPort,
          fromName,
          fromEmail
        });
      }

      // --- Generate Crisp True-Vector Official VIMS Quotation PDF (Matches Trip Titan Quality 100%) ---
      if (pathname === '/api/quotation/generate-pdf' && method === 'POST') {
        const body = await readJsonBody(req);
        try {
          const pdfBuffer = await generateQuotationVectorPdfBuffer(body || {});
          const safeClient = String(body?.clientName || 'Client').replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '') || 'Client';
          res.writeHead(200, {
            'Content-Type': 'application/pdf',
            'Content-Disposition': `attachment; filename="${safeClient}_Quotation.pdf"`,
            'Content-Length': pdfBuffer.length,
            'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0'
          });
          res.end(pdfBuffer);
          return;
        } catch (err) {
          return sendJson(res, 500, { error: `Vector PDF generation failed: ${err.message || err}` });
        }
      }

      // --- Send Individual Client Quotation PDF via Email (Single Recipient Only — Never Bulk!) ---
      if (pathname === '/api/quotation/send-email' && method === 'POST') {
        const body = await readJsonBody(req);
        const toEmail = String(body.toEmail || '').trim();
        const clientName = String(body.clientName || 'Valued Client').trim();
        const clientPhone = String(body.clientPhone || '').trim();
        const quotationNo = String(body.quotationNo || 'VE/QT/25-26/001').trim();
        const projectTitle = String(body.projectTitle || 'Website & AI Automation Solution').trim();
        const totalAmount = String(body.totalAmount || '').trim();
        const validTill = String(body.validTill || '').trim();
        const fileName = String(body.fileName || 'VIMS_Quotation.pdf').replace(/[^a-zA-Z0-9._-]+/g, '_');
        const pdfBase64Raw = String(body.pdfBase64 || '').trim();
        const quotationData = body.quotationData && typeof body.quotationData === 'object' ? body.quotationData : null;

        // Strictly allow ONLY ONE email recipient per click (never bulk!)
        if (!toEmail || toEmail.includes(',') || toEmail.includes(';') || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(toEmail)) {
          return sendJson(res, 400, { error: 'Please enter one valid client email address.' });
        }
        if (!quotationData && !pdfBase64Raw) {
          return sendJson(res, 400, { error: 'Quotation PDF attachment could not be generated.' });
        }

        const cfg = db.prepare(`SELECT * FROM smtp_email_settings WHERE id = 'default'`).get();
        const smtpHost = cfg?.smtp_host || process.env.SMTP_HOST || 'smtp.zoho.in';
        const smtpPort = Number(cfg?.smtp_port || process.env.SMTP_PORT || 465);
        const smtpSecure = cfg ? Boolean(cfg.smtp_secure) : (smtpPort === 465);
        const fromName = cfg?.from_name || 'VIMS Enterprise';
        const fromEmail = cfg?.from_email || process.env.SMTP_USER || 'vimal@vimsenterprise.com';
        const smtpPass = (cfg?.smtp_pass_enc ? decryptSecret(cfg.smtp_pass_enc) : '') || (process.env.SMTP_PASS || '').trim();

        let pdfBuffer = null;
        if (quotationData) {
          pdfBuffer = await generateQuotationVectorPdfBuffer(quotationData);
        } else {
          const cleanBase64 = pdfBase64Raw.includes('base64,')
            ? pdfBase64Raw.split('base64,').pop()
            : pdfBase64Raw;
          pdfBuffer = Buffer.from(cleanBase64, 'base64');
        }

        const quoteCur = String(quotationData?.currency || (totalAmount.startsWith('AED') ? 'AED' : totalAmount.startsWith('A$') ? 'AUD' : totalAmount.startsWith('$') ? 'USD' : 'INR')).toUpperCase();
        const isExportQuote = quoteCur !== 'INR';
        const taxLabel = isExportQuote
          ? `Total Amount (${quoteCur} — Export 0% GST)`
          : 'Total Quotation Value (Incl. 18% GST)';
        const emailSubject = `Quotation ${quotationNo} — ${projectTitle} | VIMS Enterprise`;
        const plainBody = [
          `Dear ${clientName},`,
          '',
          'Greetings from VIMS Enterprise!',
          '',
          `Please find attached our official quotation (${quotationNo}) for "${projectTitle}".`,
          totalAmount ? `${taxLabel}: ${totalAmount}` : '',
          validTill ? `Valid Till: ${validTill}` : '',
          '',
          'We look forward to working with you. Please reply to this email or call/WhatsApp us anytime for any clarification or a live demo.',
          '',
          'Warm regards,',
          'Vimal Raj M',
          'VIMS Enterprise',
          'Phone / WhatsApp: +91 99406 60868 / +91 97896 92447',
          'Website: www.vimsenterprise.com',
          `Email: ${fromEmail}`
        ].filter(Boolean).join('\n');

        const htmlBody = `
          <div style="font-family:'Segoe UI',Arial,sans-serif;max-width:620px;margin:0 auto;color:#0f172a;line-height:1.6;">
            <div style="background:#0f172a;color:#ffffff;padding:18px 22px;border-radius:10px 10px 0 0;">
              <div style="font-size:18px;font-weight:800;letter-spacing:0.3px;">VIMS ENTERPRISE</div>
              <div style="font-size:12px;color:#9ef01a;margin-top:2px;">Official Project Quotation • ${quotationNo}</div>
            </div>
            <div style="border:1px solid #e2e8f0;border-top:none;padding:22px;border-radius:0 0 10px 10px;background:#ffffff;">
              <p style="margin-top:0;">Dear <strong>${clientName}</strong>,</p>
              <p>Greetings from <strong>VIMS Enterprise</strong>! Thank you for your enquiry.</p>
              <p>Please find attached our official PDF quotation for <strong>${projectTitle}</strong>:</p>
              <table style="width:100%;border-collapse:collapse;margin:14px 0;font-size:13.5px;background:#f8fafc;border:1px solid #e2e8f0;">
                <tr><td style="padding:8px 12px;color:#475569;border-bottom:1px solid #e2e8f0;">Quotation No.</td><td style="padding:8px 12px;font-weight:700;border-bottom:1px solid #e2e8f0;">${quotationNo}</td></tr>
                <tr><td style="padding:8px 12px;color:#475569;border-bottom:1px solid #e2e8f0;">Project</td><td style="padding:8px 12px;font-weight:700;border-bottom:1px solid #e2e8f0;">${projectTitle}</td></tr>
                ${totalAmount ? `<tr><td style="padding:8px 12px;color:#475569;border-bottom:1px solid #e2e8f0;">${taxLabel}</td><td style="padding:8px 12px;font-weight:800;color:#059669;border-bottom:1px solid #e2e8f0;">${totalAmount}</td></tr>` : ''}
                ${validTill ? `<tr><td style="padding:8px 12px;color:#475569;">Valid Till</td><td style="padding:8px 12px;font-weight:700;">${validTill}</td></tr>` : ''}
              </table>
              <p>Please review the attached PDF and reply to this email or contact us on WhatsApp/Phone for any questions or to schedule a live demo.</p>
              <p style="margin-bottom:0;margin-top:18px;">
                Warm regards,<br/>
                <strong>Vimal Raj M</strong><br/>
                <strong>VIMS Enterprise</strong><br/>
                📞 +91 99406 60868 / +91 97896 92447<br/>
                🌐 <a href="https://www.vimsenterprise.com" style="color:#1868db;">www.vimsenterprise.com</a>
              </p>
            </div>
          </div>
        `;

        const mailPayload = {
          from: `"${fromName}" <${fromEmail}>`,
          to: toEmail,
          replyTo: fromEmail,
          subject: emailSubject,
          text: plainBody,
          html: htmlBody,
          attachments: [
            {
              filename: fileName,
              content: pdfBuffer,
              contentType: 'application/pdf'
            }
          ]
        };

        try {
          const nodemailer = require('nodemailer');
          let info = null;
          let deliveryMode = 'smtp';

          if (smtpPass) {
            const transporter = nodemailer.createTransport({
              host: smtpHost,
              port: smtpPort,
              secure: smtpSecure,
              auth: { user: fromEmail, pass: smtpPass }
            });
            info = await transporter.sendMail(mailPayload);
          } else {
            // Automatic Direct MX Delivery strictly over SPF-authorized IPv4 (194.164.148.104)
            // Avoids IPv6 (2a02:4780...) which caused Gmail 550-5.7.26 SPF rejection!
            deliveryMode = 'direct_mx_ipv4';
            const recipientDomain = toEmail.split('@')[1].trim().toLowerCase();
            const mxRecords = await dns.resolveMx(recipientDomain);
            if (!mxRecords || !mxRecords.length) {
              throw new Error(`No mail server (MX) found for domain ${recipientDomain}`);
            }
            mxRecords.sort((a, b) => a.priority - b.priority);

            const hasVpsIpv4 = Object.values(os.networkInterfaces() || {})
              .flat()
              .some(ni => ni && ni.family === 'IPv4' && ni.address === '194.164.148.104');

            let lastErr = null;
            for (const mx of mxRecords.slice(0, 3)) {
              try {
                const ipv4Addrs = await dns.resolve4(mx.exchange);
                const targetIpv4 = ipv4Addrs && ipv4Addrs.length ? ipv4Addrs[0] : mx.exchange;
                const transportOpts = {
                  host: targetIpv4,
                  port: 25,
                  secure: false,
                  name: 'srv1634305.hstgr.cloud',
                  connectionTimeout: 12000,
                  greetingTimeout: 10000,
                  socketTimeout: 20000,
                  tls: {
                    servername: mx.exchange,
                    rejectUnauthorized: false
                  }
                };
                if (hasVpsIpv4) {
                  transportOpts.localAddress = '194.164.148.104';
                }
                const directTransporter = nodemailer.createTransport(transportOpts);
                info = await directTransporter.sendMail(mailPayload);
                lastErr = null;
                break;
              } catch (mxErr) {
                lastErr = mxErr;
              }
            }
            if (!info && lastErr) {
              throw lastErr;
            }
          }

          const logId = `qtmail_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
          db.prepare(`
            INSERT INTO quotation_sent_logs (id, quotation_no, client_name, client_email, client_phone, project_title, total_amount, file_name, sent_from, status, message_id, sent_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'SENT', ?, ?)
          `).run(logId, quotationNo, clientName, toEmail, clientPhone, projectTitle, totalAmount, fileName, fromEmail, info?.messageId || '', nowIso());

          return sendJson(res, 200, {
            ok: true,
            deliveryMode,
            messageId: info?.messageId || '',
            sentFrom: fromEmail,
            toEmail,
            fileName,
            pdfBase64: pdfBuffer.toString('base64')
          });
        } catch (err) {
          return sendJson(res, 500, {
            error: `Email send failed: ${err.message || err}`
          });
        }
      }

      // --- AI Poster Creative Director Studio (Supports ChatGPT / Claude / Antigravity + Live Neural gpt-image-1 & Gemini Image!) ---
      if (pathname === '/api/marketing-ai/poster-studio' && method === 'POST') {
        const body = await readJsonBody(req);
        const userPrompt = String(body.prompt || '').trim();
        const engine = String(body.engine || 'codex').trim().toLowerCase();
        const ratio = String(body.ratio || '4:5').trim();
        const adsSummary = String(body.adsSummary || '').trim();
        const auditedAd = String(body.auditedAd || '').trim();
        const uploadedPosterName = String(body.uploadedPosterName || '').trim();
        const stylePref = String(body.stylePref || 'auto').trim();
        const layoutPref = String(body.layoutPref || 'auto').trim();
        const variationSeed = Number(body.variationSeed || 1);
        const previousHeadline = String(body.previousHeadline || '').trim();

        const getSavedApiKey = (prov, envName) => {
          if (process.env[envName] && String(process.env[envName]).trim()) return String(process.env[envName]).trim();
          try {
            const row = db.prepare(`SELECT api_key_enc FROM ai_engine_keys WHERE provider = ?`).get(prov);
            return row?.api_key_enc ? decryptSecret(row.api_key_enc) : '';
          } catch { return ''; }
        };

        const openaiKey = getSavedApiKey('openai', 'OPENAI_API_KEY');
        const geminiKey = getSavedApiKey('gemini', 'GEMINI_API_KEY');

        const creativeAngles = [
          'Angle: Bold Launch Offer + Strikethrough Savings (Urgency-driven)',
          'Angle: Pain-Point vs VIMS AI Transformation (Before vs After high-CTR hook)',
          'Angle: Luxury Editorial Authority & Premium Brand Positioning',
          'Angle: Live Mobile WhatsApp & 24/7 AI Automation Proof (Instant Leads)',
          'Angle: Kinetic Bold Swiss Agency Offer (Zero-Fluff Fast Action)',
          'Angle: B2B Founder Trust, Social Proof (50+ TN Clients) & Risk-Reversal Free Demo'
        ];
        const chosenAngle = creativeAngles[(Math.max(1, variationSeed) - 1) % creativeAngles.length];

        const studioInstruction = [
          'You are VIMS Enterprise\'s World-Class Meta Ads Creative Director & Commercial Poster Designer.',
          'Brand (LOCKED): VIMS ENTERPRISE (www.vimsenterprise.com, +91 99406 60868 / +91 97896 92447).',
          adsSummary ? `LIVE VIMS META ADS PERFORMANCE DATA:\n${adsSummary}` : '',
          auditedAd ? `SPECIFIC AD BEING AUDITED:\n${auditedAd}` : '',
          uploadedPosterName ? `USER UPLOADED AN EXISTING POSTER TO REMAKE: ${uploadedPosterName}` : '',
          `USER REQUEST / TARGET INDUSTRY:\n${userPrompt || 'Startup Business Website Special Offer ₹6,999'}`,
          `CREATIVE VARIATION #${variationSeed} — ${chosenAngle}`,
          previousHeadline ? `CRITICAL: DO NOT repeat the previous headline "${previousHeadline}" — invent a brand-new, fresher, punchier headline and offer hook!` : '',
          layoutPref && layoutPref !== 'auto' ? `TARGET LAYOUT MODEL: ${layoutPref}` : '',
          stylePref && stylePref !== 'auto' ? `TARGET COLOR THEME: ${stylePref}` : '',
          '',
          'DESIGN GOAL: Create a fresh, unique, agency-grade Facebook/Instagram ad poster tailored to the exact industry asked by the user — every variation must feel like a brand-new agency concept!',
          'RETURN ONLY VALID RAW JSON (no markdown fences, no commentary) with this EXACT schema:',
          '{',
          '  "mistakesFound": ["3 crisp past ad mistakes"],',
          '  "nextBestSuggestion": "1 crisp sentence for next best poster",',
          '  "nextBestPrompt": "1-line prompt for next best poster",',
          '  "whyThisWorks": "1 crisp sentence why this poster converts better",',
          '  "poster": {',
          '    "industry": "Hospitals | E-Commerce | Startups | Real Estate | Jewellery | Education | Restaurant | Travel | Business",',
          '    "layoutModel": "one of: sunrise_showcase | before_after_split | editorial_magazine | live_phone_story | bold_swiss_poster | social_proof_card",',
          '    "theme": "one of: startup_warm | ecommerce_vibrant | hospital_clean | luxury_gold | emerald_growth | royal_cobalt | neon_obsidian | electric_violet",',
          '    "topOfferBubble": "Short punchy badge e.g. Startup Special Offer",',
          '    "eyebrow": "Short audience tag e.g. FOR BUSINESS OWNERS",',
          '    "headlineTop": "Short 2-word lead-in e.g. Launch Your",',
          '    "headlinePill": "Highlighted 2 words e.g. Startup Business",',
          '    "headlineSub": "Short connecting line e.g. with a Professional",',
          '    "headlineAccent": "Big bold accent word e.g. Website",',
          '    "headline": "Full short punchy headline (max 34 chars)",',
          '    "subheadline": "1 punchy growth tagline (max 68 chars)",',
          '    "screenBrand": "Demo brand inside mockup e.g. YourStartup",',
          '    "screenHeadline": "Short hero headline inside device e.g. Grow Your Business Online",',
          '    "screenCta": "Button inside device e.g. Get Started",',
          '    "beforePoints": ["Old problem 1 (4-5 words)", "Old problem 2", "Old problem 3", "Old problem 4"],',
          '    "afterPoints": ["VIMS AI win 1 (4-5 words)", "VIMS AI win 2", "VIMS AI win 3", "VIMS AI win 4"],',
          '    "phoneAlerts": [{"title": "New WhatsApp Lead", "sub": "Instant enquiry received • Just now"}, {"title": "AI Answered Call", "sub": "Tamil & English 24/7 • 1m ago"}, {"title": "Order Confirmed", "sub": "UPI Payment ₹4,999 • 3m ago"}],',
          '    "sectionBanner": "Banner title e.g. Your Complete Website Includes",',
          '    "features": [',
          '      {"icon": "bag", "label": "50 Products"},',
          '      {"icon": "globe", "label": "Domain"},',
          '      {"icon": "server", "label": "Hosting"},',
          '      {"icon": "card", "label": "Payment Gateway"},',
          '      {"icon": "cart", "label": "Shopping Cart"},',
          '      {"icon": "order", "label": "Order Management"},',
          '      {"icon": "shield", "label": "Privacy & Firewall"},',
          '      {"icon": "bot", "label": "AI Chatbot"}',
          '    ],',
          '    "oldPrice": "Strikethrough original price e.g. ₹12,999",',
          '    "offerPrice": "Bold offer price e.g. ₹6,999",',
          '    "metricBig": "Same as offerPrice e.g. ₹6,999",',
          '    "metricSub": "2-3 words e.g. 7-Day Launch",',
          '    "offerRibbon": "Urgency line e.g. FIRST 10 CUSTOMERS ONLY",',
          '    "ctaText": "Action CTA e.g. GET YOUR WEBSITE"',
          '  },',
          '  "neuralPrompt": "Detailed commercial advertising poster art-direction prompt for gpt-image-1 / Gemini Image using a fresh distinct art style, bright commercial lighting, VIMS logo top-left, bold typography, and +91 99406 60868 • www.vimsenterprise.com footer",',
          '  "adCaption": "Ready-to-post Facebook/Instagram primary text (3 short lines + phone + 4 hashtags)"',
          '}'
        ].filter(Boolean).join('\n');

        const runClaudeCli = () => new Promise((resolve) => {
          const child = spawn('claude', ['-p'], { stdio: ['pipe', 'pipe', 'pipe'] });
          let out = '';
          child.stdout.on('data', d => { out += d.toString(); });
          child.stdin.write(studioInstruction);
          child.stdin.end();
          const t = setTimeout(() => { try { child.kill(); } catch {} resolve(''); }, 26000);
          child.on('close', (code) => {
            clearTimeout(t);
            const cleaned = out.trim();
            if (code !== 0 || !cleaned || /Failed to authenticate|OAuth session expired|Invalid API key|not logged in/i.test(cleaned)) return resolve('');
            resolve(cleaned);
          });
          child.on('error', () => { clearTimeout(t); resolve(''); });
        });

        const runCodexCli = () => new Promise((resolve) => {
          const winCodex = 'C:\\Program Files\\WindowsApps\\OpenAI.Codex_26.1120.6357.0_x64__2p2nqsd0c76g0\\app\\resources\\codex.exe';
          const isWin = process.platform === 'win32';
          const codexBin = isWin && fs.existsSync(winCodex) ? winCodex : 'codex';
          const outTmp = path.join(DATA_DIR, `poster_ai_${Date.now()}.txt`);
          const child = spawn(codexBin, [
            'exec', '--skip-git-repo-check', '--ephemeral',
            ...(isWin ? ['--ignore-user-config'] : []),
            '-s', 'read-only',
            '-m', 'gpt-5.6-sol', '-o', outTmp, '-'
          ], { stdio: ['pipe', 'pipe', 'pipe'] });
          let out = '';
          child.stdout.on('data', d => { out += d.toString(); });
          child.stdin.write(studioInstruction);
          child.stdin.end();
          const t = setTimeout(() => { try { child.kill(); } catch {} resolve(''); }, 26000);
          child.on('close', () => {
            clearTimeout(t);
            try {
              if (fs.existsSync(outTmp)) {
                const txt = fs.readFileSync(outTmp, 'utf8').trim();
                fs.unlinkSync(outTmp);
                if (txt) return resolve(txt);
              }
            } catch {}
            resolve(out.trim());
          });
          child.on('error', () => { clearTimeout(t); resolve(''); });
        });

        let aiRaw = '';
        const engineLabelUsed = engine === 'claude' ? 'Claude (Anthropic)' : engine === 'antigravity' ? 'Antigravity (Gemini)' : 'ChatGPT (Codex)';
        try {
          if (engine === 'claude') {
            aiRaw = await runClaudeCli();
            if (!aiRaw) aiRaw = await runCodexCli();
          } else {
            aiRaw = await runCodexCli();
            if (!aiRaw) aiRaw = await runClaudeCli();
          }
        } catch {}

        let parsed = null;
        if (aiRaw) {
          try {
            const jsonMatch = aiRaw.match(/\{[\s\S]*\}/);
            if (jsonMatch) parsed = JSON.parse(jsonMatch[0]);
          } catch {}
        }

        // Optional LIVE Neural Poster Image Generation (EXACT ChatGPT gpt-image-1 OR Google Gemini Image!)
        let neuralImageDataUrl = '';
        let neuralProvider = '';
        const logoPath = path.join(PUBLIC_DIR, 'vims-logo.jpg');
        const hasLogo = fs.existsSync(logoPath);
        const pObj = parsed?.poster || {};
        const neuralPromptText = [
          parsed?.neuralPrompt || `Create a bright, ultra-polished, agency-grade commercial Facebook & Instagram advertisement poster for VIMS Enterprise for: ${userPrompt || 'Startup Business Website Special Offer ₹6,999'}.`,
          'MANDATORY BRANDING: Place the attached purple-blue V logo cleanly at the top-left corner with crisp bold "VIMS ENTERPRISE" text next to it.',
          pObj.headline ? `HEADLINE: "${pObj.headline}"` : '',
          pObj.offerPrice ? `PROMINENT PRICE OFFER: "${pObj.oldPrice ? pObj.oldPrice + ' crossed out -> ' : ''}${pObj.offerPrice}"` : '',
          Array.isArray(pObj.features) && pObj.features.length ? `FEATURE ICONS GRID: ${pObj.features.slice(0, 8).map(f => f.label).join(', ')}.` : '',
          pObj.ctaText ? `BOLD CTA BUTTON: "${pObj.ctaText}"` : '',
          'BOTTOM CONTACT LINE: "+91 99406 60868 / +91 97896 92447 • www.vimsenterprise.com".',
          'STYLE: High-converting commercial agency graphic design (bright studio lighting, realistic laptop/smartphone UI mockup or real industry subject, glowing 3D icon badges, razor-sharp English spelling, zero typos, zero cropped edges, zero watermarks).'
        ].filter(Boolean).join('\n');

        const tryOpenAiImage = async () => {
          if (!openaiKey) return '';
          try {
            const size = ratio === '1:1' ? '1024x1024' : '1024x1536';
            if (hasLogo) {
              const form = new FormData();
              form.append('model', 'gpt-image-1');
              form.append('prompt', neuralPromptText);
              form.append('size', size);
              form.append('quality', 'high');
              const logoBuf = fs.readFileSync(logoPath);
              form.append('image[]', new Blob([logoBuf], { type: 'image/jpeg' }), 'vims-logo.jpg');
              const r = await fetch('https://api.openai.com/v1/images/edits', {
                method: 'POST',
                headers: { Authorization: `Bearer ${openaiKey}` },
                body: form
              });
              const j = await r.json();
              const b64 = j?.data?.[0]?.b64_json;
              if (b64) return `data:image/png;base64,${b64}`;
            } else {
              const r = await fetch('https://api.openai.com/v1/images/generations', {
                method: 'POST',
                headers: { Authorization: `Bearer ${openaiKey}`, 'Content-Type': 'application/json' },
                body: JSON.stringify({ model: 'gpt-image-1', prompt: neuralPromptText, size, quality: 'high' })
              });
              const j = await r.json();
              const b64 = j?.data?.[0]?.b64_json;
              if (b64) return `data:image/png;base64,${b64}`;
            }
          } catch {}
          return '';
        };

        const tryGeminiImage = async () => {
          if (!geminiKey) return '';
          try {
            const parts = [{ text: neuralPromptText }];
            if (hasLogo) {
              parts.push({
                inlineData: {
                  mimeType: 'image/jpeg',
                  data: fs.readFileSync(logoPath).toString('base64')
                }
              });
            }
            const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-image:generateContent?key=${encodeURIComponent(geminiKey)}`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                contents: [{ parts }],
                generationConfig: { responseModalities: ['IMAGE', 'TEXT'] }
              })
            });
            const j = await r.json();
            const candParts = j?.candidates?.[0]?.content?.parts || [];
            const imgPart = candParts.find(pt => pt?.inlineData?.data);
            if (imgPart?.inlineData?.data) {
              const mime = imgPart.inlineData.mimeType || 'image/png';
              return `data:${mime};base64,${imgPart.inlineData.data}`;
            }
          } catch {}
          return '';
        };

        if (engine === 'antigravity') {
          neuralImageDataUrl = await tryGeminiImage();
          if (neuralImageDataUrl) neuralProvider = 'Antigravity (Gemini Image)';
          else if (openaiKey) {
            neuralImageDataUrl = await tryOpenAiImage();
            if (neuralImageDataUrl) neuralProvider = 'ChatGPT (gpt-image-1)';
          }
        } else if (openaiKey) {
          neuralImageDataUrl = await tryOpenAiImage();
          if (neuralImageDataUrl) neuralProvider = 'ChatGPT (gpt-image-1)';
          else if (geminiKey) {
            neuralImageDataUrl = await tryGeminiImage();
            if (neuralImageDataUrl) neuralProvider = 'Antigravity (Gemini Image)';
          }
        } else if (geminiKey) {
          neuralImageDataUrl = await tryGeminiImage();
          if (neuralImageDataUrl) neuralProvider = 'Antigravity (Gemini Image)';
        }

        if (parsed && parsed.poster && parsed.poster.headline) {
          return sendJson(res, 200, {
            source: neuralImageDataUrl ? 'neural' : 'ai',
            engineUsed: neuralProvider || engineLabelUsed,
            neuralImageDataUrl,
            data: parsed
          });
        }
        if (neuralImageDataUrl) {
          return sendJson(res, 200, {
            source: 'neural',
            engineUsed: neuralProvider,
            neuralImageDataUrl,
            data: null
          });
        }
        return sendJson(res, 200, { source: 'fallback', engineUsed: engineLabelUsed, data: null });
      }

      return sendJson(res, 404, { error: `Unknown API endpoint: ${method} ${pathname}` });
    }

    // ------------------------------------------------------------------------
    // 3. Static Frontend Assets (public/)
    // ------------------------------------------------------------------------
    let relPath = pathname === '/' ? '/index.html' : pathname;
    const safePath = path.normalize(relPath).replace(/^(\.\.[\/\\])+/, '');
    const fullPath = path.join(PUBLIC_DIR, safePath);

    if (fs.existsSync(fullPath) && fs.statSync(fullPath).isFile()) {
      const ext = path.extname(fullPath).toLowerCase();
      const mime = MIME_TYPES[ext] || 'application/octet-stream';
      res.writeHead(200, { 'Content-Type': mime, 'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0' });
      fs.createReadStream(fullPath).pipe(res);
      return;
    }

    // Fallback to index.html
    const indexHtmlPath = path.join(PUBLIC_DIR, 'index.html');
    if (fs.existsSync(indexHtmlPath)) {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0' });
      fs.createReadStream(indexHtmlPath).pipe(res);
      return;
    }

    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not Found');
  } catch (err) {
    sendJson(res, 500, { error: err.message || 'Internal Server Error' });
  }
});

if (require.main === module) {
  server.listen(PORT, HOST, () => {
    console.log(`VIMS Enterprise Meta Ads Performance Dashboard running locally at http://${HOST}:${PORT}`);
  });
}

module.exports = { server, PORT, HOST };
