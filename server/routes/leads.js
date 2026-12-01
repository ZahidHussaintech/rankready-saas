import express from 'express';
import dns from 'dns/promises';
import jwt from 'jsonwebtoken';
import User from '../models/User.js';

const router = express.Router();

const FOUNDER_EMAILS = ['contact@zahidhussainofficial.com', 'zahidhussain238@gmail.com'];

const DIRECTORY_BLOCKLIST = [
  'facebook.com',
  'instagram.com',
  'linkedin.com',
  'youtube.com',
  'twitter.com',
  'x.com',
  'yelp.com',
  'yellowpages.',
  'clutch.co',
  'goodfirms.co',
  'trustpilot.com',
  'tripadvisor.',
  'wikipedia.org',
  'reddit.com',
  'pinterest.',
  'tiktok.com',
  'justdial.com',
  'olx.',
  'zameen.com',
  'indeed.com',
  'glassdoor.',
];

async function requireProUser(req, res, next) {
  try {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
    if (!token) return res.status(401).json({ message: 'Sign in required.' });

    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    const userId = decoded.userId || decoded.id || decoded._id;
    const user = await User.findById(userId);
    if (!user) return res.status(401).json({ message: 'User not found.' });

    const isFounder = FOUNDER_EMAILS.includes((user.email || '').toLowerCase());
    if (isFounder && user.plan !== 'pro') {
      user.plan = 'pro';
      await user.save();
    }

    if (user.plan !== 'pro' && !isFounder) {
      return res.status(403).json({
        code: 'PRO_REQUIRED',
        message: 'B2B Lead Hunter & Auto-Outreach is exclusive to RankReady Pro subscribers.',
      });
    }

    req.proUser = user;
    next();
  } catch (err) {
    res.status(401).json({ message: 'Session expired. Please sign in again.' });
  }
}

// Check Pro status & saved Google Sheet webhook
router.get('/status', async (req, res) => {
  try {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
    if (!token) return res.json({ isPro: false });

    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    const userId = decoded.userId || decoded.id || decoded._id;
    const user = await User.findById(userId).lean();
    if (!user) return res.json({ isPro: false });

    const isFounder = FOUNDER_EMAILS.includes((user.email || '').toLowerCase());
    res.json({
      isPro: user.plan === 'pro' || isFounder,
      isFounder,
      sheetWebhookUrl: user.sheetWebhookUrl || process.env.GOOGLE_SHEET_WEBHOOK_URL || '',
    });
  } catch (_) {
    res.json({ isPro: false });
  }
});

// Save Google Sheet Webhook URL or Founder activates Pro for a subscriber email
router.post('/settings', requireProUser, async (req, res) => {
  try {
    const { sheetWebhookUrl, grantProEmail } = req.body;
    if (typeof sheetWebhookUrl === 'string') {
      req.proUser.sheetWebhookUrl = sheetWebhookUrl.trim();
      await req.proUser.save();
    }
    if (grantProEmail && FOUNDER_EMAILS.includes(req.proUser.email.toLowerCase())) {
      const target = await User.findOneAndUpdate(
        { email: grantProEmail.trim().toLowerCase() },
        { plan: 'pro' },
        { new: true }
      );
      if (!target) return res.status(404).json({ message: 'Subscriber email not found.' });
      return res.json({ message: `Pro activated for ${target.email}!` });
    }
    res.json({ message: 'Settings saved.', sheetWebhookUrl: req.proUser.sheetWebhookUrl });
  } catch (err) {
    res.status(500).json({ message: 'Could not save settings.' });
  }
});

function isCleanBusinessUrl(rawUrl) {
  try {
    const u = new URL(rawUrl);
    if (!['http:', 'https:'].includes(u.protocol)) return false;
    const host = u.hostname.toLowerCase();
    return !DIRECTORY_BLOCKLIST.some((blocked) => host.includes(blocked));
  } catch {
    return false;
  }
}

// Step 1: Discover Business Websites from Niche + Country Query
router.post('/discover', requireProUser, async (req, res) => {
  try {
    const { niche, country, customUrls } = req.body;

    // Allow manual pasted URLs list too (0 API cost)
    if (customUrls && customUrls.trim()) {
      const lines = customUrls
        .split(/[\n,]+/)
        .map((s) => s.trim())
        .filter(Boolean)
        .map((s) => (s.startsWith('http') ? s : `https://${s}`));

      const uniqueDomains = new Map();
      for (const link of lines) {
        try {
          const u = new URL(link);
          if (!uniqueDomains.has(u.hostname)) {
            uniqueDomains.set(u.hostname, {
              companyName: u.hostname.replace(/^www\./, '').split('.')[0].toUpperCase(),
              websiteUrl: `${u.protocol}//${u.hostname}`,
              snippet: '',
            });
          }
        } catch (_) {}
      }
      return res.json({ leads: Array.from(uniqueDomains.values()).slice(0, 40) });
    }

    if (!niche || !country) {
      return res.status(400).json({ message: 'Please enter a niche and target country/city.' });
    }

    const cleanNiche = niche.replace(/[\/&]+/g, " ").replace(/\b(bulk|processing|export|import|suppliers|companies)\b/gi, " ").replace(/\s+/g, " ").trim() || niche.trim();
    const primaryQuery = `${cleanNiche} company ${country.trim()}`;
    const fallbackQuery = `${cleanNiche} ${country.trim()}`;
    const serperKey = process.env.SERPER_API_KEY;

    let rawResults = [];
    let searchEngineUsed = serperKey ? "Serper Google API" : "Fallback Search (Add SERPER_API_KEY on API project)";

    if (serperKey) {
      // Fetch 5 pages in parallel (up to 50 organic Google results) to extract 15-25+ high-value B2B domains
      const pages = [1, 2, 3, 4, 5];
      const pageResponses = await Promise.all(
        pages.map((pageNum) =>
          fetch('https://google.serper.dev/search', {
            method: 'POST',
            headers: {
              'X-API-KEY': serperKey,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({ q: primaryQuery, num: 10, page: pageNum }),
          })
            .then((r) => r.json())
            .catch(() => ({ organic: [] }))
        )
      );

      for (const data of pageResponses) {
        if (data.message && !data.organic) {
          return res.status(400).json({ message: `Serper API Error: ${data.message}` });
        }
        for (const item of data.organic || []) {
          rawResults.push({
            title: item.title || '',
            link: item.link || '',
            snippet: item.snippet || '',
          });
        }
      }

      if (rawResults.length === 0) {
        const fbRes = await fetch('https://google.serper.dev/search', {
          method: 'POST',
          headers: {
            'X-API-KEY': serperKey,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ q: fallbackQuery, num: 20 }),
        }).then((r) => r.json()).catch(() => ({ organic: [] }));

        for (const item of fbRes.organic || []) {
          rawResults.push({
            title: item.title || '',
            link: item.link || '',
            snippet: item.snippet || '',
          });
        }
      }
    } else {
      // Fallback DuckDuckGo HTML search when SERPER_API_KEY is not yet added
      const ddgRes = await fetch(
        `https://html.duckduckgo.com/html/?q=${encodeURIComponent(`${niche.trim()} ${country.trim()}`)}`,
        {
          headers: {
            'User-Agent':
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36',
          },
        }
      );
      const html = await ddgRes.text();
      const linkMatches = [...html.matchAll(/class="result__a"[^>]*href="([^"]+)"[^>]*>(.*?)<\/a>/gi)];
      for (const m of linkMatches) {
        let href = m[1];
        if (href.includes('uddg=')) {
          try {
            href = decodeURIComponent(href.split('uddg=')[1].split('&')[0]);
          } catch (_) {}
        }
        const cleanTitle = m[2].replace(/<[^>]+>/g, '').trim();
        rawResults.push({ title: cleanTitle, link: href, snippet: '' });
      }
    }

    const deduped = new Map();
    for (const r of rawResults) {
      if (!isCleanBusinessUrl(r.link)) continue;
      const u = new URL(r.link);
      const rootUrl = `${u.protocol}//${u.hostname}`;
      if (!deduped.has(u.hostname)) {
        const rawPart = (r.title || '').split(/[-|–:]/)[0].trim();
        const domainBrand = u.hostname
          .replace(/^www\./, '')
          .split('.')[0]
          .replace(/[-_]+/g, ' ')
          .replace(/\b\w/g, (c) => c.toUpperCase());
        const isGenericOrBad =
          rawPart.length < 4 ||
          rawPart.split(/\s+/).length > 5 ||
          /^(leading|best|top|welcome|home|buy|wholesale|about|contact|our|products|services|group|oil|dammam|dubai|riyadh|jeddah)\b/i.test(rawPart);
        const companyName = isGenericOrBad ? domainBrand : rawPart;
        deduped.set(u.hostname, {
          companyName,
          websiteUrl: rootUrl,
          snippet: r.snippet,
        });
      }
    }

    res.json({ leads: Array.from(deduped.values()).slice(0, 45), engine: searchEngineUsed, queryUsed: primaryQuery });
  } catch (err) {
    res.status(500).json({ message: 'Lead discovery failed.', error: err.message });
  }
});

async function verifyEmailDomainMx(email) {
  try {
    const domain = email.split('@')[1];
    if (!domain) return false;
    const records = await dns.resolveMx(domain);
    return Array.isArray(records) && records.length > 0;
  } catch {
    return false;
  }
}

function extractBestEmail(text, hostname) {
  const matches = text.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g) || [];
  const filtered = matches
    .map((e) => e.toLowerCase())
    .filter(
      (e) =>
        !e.endsWith('.png') &&
        !e.endsWith('.jpg') &&
        !e.endsWith('.webp') &&
        !e.endsWith('.svg') &&
        !e.includes('sentry') &&
        !e.includes('example.com') &&
        !e.includes('wixpress')
    );

  const cleanHost = hostname.replace(/^www\./, '');
  const sameDomain = filtered.find((e) => e.endsWith(`@${cleanHost}`));
  return sameDomain || filtered[0] || '';
}

async function fetchWithTimeout(url, ms = 6500) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      redirect: 'follow',
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36',
      },
    });
    const html = await res.text();
    return { ok: res.ok, finalUrl: res.url, html };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

// Step 2: Examine Single Website -> Extract Email (MX Verified), 3 Live Issues & Custom Cold Email
router.post('/audit-one', requireProUser, async (req, res) => {
  try {
    const { companyName, websiteUrl, country, industry, offerAngle } = req.body;
    const startMs = Date.now();
    const page = await fetchWithTimeout(websiteUrl, 6500);
    const loadTimeMs = Date.now() - startMs;

    if (!page || !page.html) {
      return res.json({
        companyName,
        websiteUrl,
        country,
        industry,
        verified: false,
        emailAddress: '',
        issues: ['Site unreachable or timed out (>6.5s)'],
        emailSubject: '',
        emailBody: '',
      });
    }

    const u = new URL(page.finalUrl || websiteUrl);
    const html = page.html;

    // Extract email from homepage; if not found, check /contact page
    let email = extractBestEmail(html, u.hostname);
    if (!email) {
      const contactPage = await fetchWithTimeout(`${u.origin}/contact`, 4500);
      if (contactPage?.html) {
        email = extractBestEmail(contactPage.html, u.hostname);
      }
    }

    const mxValid = email ? await verifyEmailDomainMx(email) : false;

    // Detect 3 Live Technical, Speed & Conversion Issues
    const issues = [];
    if (!page.finalUrl.startsWith('https://')) {
      issues.push('No active HTTPS SSL redirect (triggers browser Not Secure warning)');
    }
    if (loadTimeMs > 2600 || html.length > 420000) {
      issues.push(
        `Slow initial server & DOM payload (${(loadTimeMs / 1000).toFixed(1)}s response, ${Math.round(
          html.length / 1024
        )}KB raw HTML)`
      );
    }
    if (!/<meta[^>]+name=["']description["'][^>]*content=["'][^"']{25,}/i.test(html)) {
      issues.push('Missing or thin Meta Description tag hurting Google CTR');
    }
    if (!/<h1\b[^>]*>/i.test(html)) {
      issues.push('Missing primary H1 heading structure for core service keywords');
    }
    if (!/application\/ld\+json/i.test(html)) {
      issues.push('No JSON-LD Schema markup detected for rich search snippets');
    }
    if (!/wa\.me|api\.whatsapp\.com|tawk\.to|tidio|crisp\.chat|intercom/i.test(html)) {
      issues.push('No instant WhatsApp or live-chat lead capture widget on landing page');
    }

    const imgTags = html.match(/<img\b[^>]*>/gi) || [];
    const missingAlt = imgTags.filter((tag) => !/\balt=["'][^"']+["']/i.test(tag)).length;
    if (missingAlt > 2) {
      issues.push(`${missingAlt} product/page images missing descriptive ALT tags for Google Image & SEO ranking`);
    }
    const scriptCount = (html.match(/<script\b/gi) || []).length;
    if (scriptCount > 12) {
      issues.push(`Heavy render-blocking script load (${scriptCount} JS scripts slowing mobile Core Web Vitals)`);
    }
    if (!/<link[^>]+rel=["']canonical["']/i.test(html)) {
      issues.push('Missing canonical URL tag risking duplicate page indexation in Google Search');
    }
    if (!/og:title|og:description/i.test(html)) {
      issues.push('Missing Open Graph social preview tags when links are shared on WhatsApp/LinkedIn');
    }
    const uniqueIssues = Array.from(new Set(issues));
    const fallbackPool = [
      "Slow mobile page rendering impacting B2B buyer conversions",
      "Missing structured JSON-LD schema & meta tags for Google search visibility",
      "No instant WhatsApp or quick-RFQ lead capture widget above the fold"
    ];
    for (const fb of fallbackPool) {
      if (uniqueIssues.length >= 3) break;
      if (!uniqueIssues.includes(fb)) uniqueIssues.push(fb);
    }
    const top3Issues = uniqueIssues.slice(0, 3);

    const isWordPress = /wp-content|wp-includes|elementor/i.test(html);
    const techNote = isWordPress ? 'WordPress' : 'website';
    const domainClean = u.hostname.replace(/^www\./, '');
    const serviceFocus = offerAngle || 'Core Web Vitals, Technical SEO & Conversion Optimization';

    const emailSubject = `Quick audit of ${domainClean} — 3 fixes for higher Google & mobile leads`;
    const emailBody = `Hi ${companyName} Team,\n\nI was reviewing ${domainClean} (${country}) and ran a quick technical & conversion check on your ${techNote}. Your offering looks strong, though I spotted 3 specific issues likely holding back mobile conversions and search visibility:\n\n1. ${top3Issues[0]}\n2. ${top3Issues[1]}\n3. ${top3Issues[2]}\n\nI specialize in ${serviceFocus} and recently helped B2B clients hit 98+ PageSpeed scores and faster inbound leads.\n\nWould you be open to me sending over a brief 2-minute breakdown of how to fix these on ${domainClean}? No pressure at all.\n\nBest regards,\nZahid Hussain\nTechnical SEO & Full-Stack Web Consultant\nPortfolio: https://zahidhussainofficial.com\nAudit Tool: https://app.zahidhussainofficial.com`;

    res.json({
      companyName,
      websiteUrl: `${u.protocol}//${u.hostname}`,
      country,
      industry,
      verified: Boolean(email && mxValid),
      emailAddress: email,
      mxValid,
      techStack: isWordPress ? 'WordPress' : 'Custom / Other',
      loadTimeMs,
      issues: top3Issues,
      issuesIdentified: `1) ${top3Issues[0] || "Slow mobile page rendering affecting buyer conversions"}
2) ${top3Issues[1] || "Missing structured schema & meta tags for B2B search visibility"}
3) ${top3Issues[2] || "No instant WhatsApp / quick-RFQ lead capture widget above the fold"}`,
      emailSubject,
      emailBody,
    });
  } catch (err) {
    res.status(500).json({ message: 'Audit failed for URL.' });
  }
});

// Step 3: Push Verified Leads to User's Google Sheet (21-Column Prospect Tracker Format)
router.post('/push-sheet', requireProUser, async (req, res) => {
  try {
    const { leads, webhookUrl } = req.body;
    const targetUrl =
      (webhookUrl || '').trim() ||
      req.proUser.sheetWebhookUrl ||
      process.env.GOOGLE_SHEET_WEBHOOK_URL;

    if (!targetUrl) {
      return res.status(400).json({
        message: 'Please paste your Google Apps Script Web App URL first.',
      });
    }
    if (!Array.isArray(leads) || leads.length === 0) {
      return res.status(400).json({ message: 'No verified leads selected to sync.' });
    }

    const todayStr = new Date(Date.now() + 5 * 3600 * 1000).toISOString().slice(0, 10);
    const followUpStr = new Date(Date.now() + (5 * 3600 + 3 * 86400) * 1000)
      .toISOString()
      .slice(0, 10);

    const rows = leads.map((l) => ({
      date: todayStr,
      companyName: l.companyName,
      country: l.country,
      industry: l.industry,
      websiteUrl: l.websiteUrl,
      contactPerson: 'Founder / Team',
      titleRole: 'Decision Maker',
      linkedinProfile: '',
      emailAddress: l.emailAddress,
      issuesIdentified: l.issuesIdentified,
      outreachChannel: 'Email',
      followUpDate: followUpStr,
      notes: `Tech: ${l.techStack || 'Web'} | Load: ${l.loadTimeMs || 0}ms`,
      emailSubject: l.emailSubject,
      emailBody: l.emailBody,
    }));

    const sheetRes = await fetch(targetUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ rows }),
    });
    const text = await sheetRes.text();
    let parsed = {};
    try {
      parsed = JSON.parse(text);
    } catch (_) {}

    if (!sheetRes.ok || parsed.ok === false) {
      return res.status(502).json({
        message: parsed.error || 'Google Sheet rejected the request. Check Web App permissions (Anyone).',
      });
    }

    res.json({
      ok: true,
      syncedCount: rows.length,
      message: `${rows.length} verified leads added directly to your Prospect Tracker sheet!`,
    });
  } catch (err) {
    res.status(500).json({ message: 'Failed to sync with Google Sheet.', error: err.message });
  }
});

export default router;
