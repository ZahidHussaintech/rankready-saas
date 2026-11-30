import React, { useState, useEffect } from 'react';
import {
  Sparkles,
  Search,
  ShieldCheck,
  Mail,
  FileSpreadsheet,
  Lock,
  CheckCircle2,
  AlertTriangle,
  ExternalLink,
  Copy,
  Send,
  Loader2,
  Crown,
} from 'lucide-react';
import API from '../api';

export default function LeadHunterPro({ user }) {
  const [proState, setProState] = useState({ loading: true, isPro: false, isFounder: false });
  const [webhookUrl, setWebhookUrl] = useState('');
  const [savingSettings, setSavingSettings] = useState(false);
  const [grantEmail, setGrantEmail] = useState('');

  // Search Inputs
  const [niche, setNiche] = useState('Dental Clinics');
  const [country, setCountry] = useState('Dubai, UAE');
  const [offerAngle, setOfferAngle] = useState('Technical SEO, Core Web Vitals & High-Converting Web Redesign');
  const [customUrls, setCustomUrls] = useState('');
  const [showCustomBox, setShowCustomBox] = useState(false);

  // Batch Execution State
  const [discovering, setDiscovering] = useState(false);
  const [auditing, setAuditing] = useState(false);
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [results, setResults] = useState([]);
  const [selectedIds, setSelectedIds] = useState({});
  const [syncingSheet, setSyncingSheet] = useState(false);
  const [bannerMsg, setBannerMsg] = useState('');
  const [copiedIdx, setCopiedIdx] = useState(-1);

  useEffect(() => {
    API.get('/leads/status')
      .then((res) => {
        setProState({
          loading: false,
          isPro: Boolean(res.data.isPro),
          isFounder: Boolean(res.data.isFounder),
        });
        if (res.data.sheetWebhookUrl) setWebhookUrl(res.data.sheetWebhookUrl);
      })
      .catch(() => setProState({ loading: false, isPro: false, isFounder: false }));
  }, []);

  const handleSaveWebhook = async () => {
    setSavingSettings(true);
    setBannerMsg('');
    try {
      const { data } = await API.post('/leads/settings', { sheetWebhookUrl: webhookUrl });
      setBannerMsg(data.message);
    } catch (err) {
      alert(err.response?.data?.message || 'Could not save webhook.');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleGrantPro = async (e) => {
    e.preventDefault();
    if (!grantEmail.trim()) return;
    try {
      const { data } = await API.post('/leads/settings', { grantProEmail: grantEmail.trim() });
      alert(data.message);
      setGrantEmail('');
    } catch (err) {
      alert(err.response?.data?.message || 'Could not activate Pro.');
    }
  };

  // Fast Chunked Discovery + 3-at-a-time Parallel Live Website Audit
  const handleRunLeadHunt = async (e) => {
    e.preventDefault();
    setDiscovering(true);
    setAuditing(false);
    setResults([]);
    setSelectedIds({});
    setBannerMsg('');

    try {
      const { data } = await API.post('/leads/discover', {
        niche,
        country,
        customUrls: showCustomBox ? customUrls : '',
      });
      const candidates = data.leads || [];
      setDiscovering(false);

      if (candidates.length === 0) {
        setBannerMsg('No business domains found. Try a broader city/country or paste URLs.');
        return;
      }

      setAuditing(true);
      setProgress({ done: 0, total: candidates.length });

      const batchSize = 3;
      const auditedAll = [];
      const autoSelected = {};

      for (let i = 0; i < candidates.length; i += batchSize) {
        const slice = candidates.slice(i, i + batchSize);
        const batchResponses = await Promise.all(
          slice.map((cand) =>
            API.post('/leads/audit-one', {
              companyName: cand.companyName,
              websiteUrl: cand.websiteUrl,
              country,
              industry: niche,
              offerAngle,
            })
              .then((r) => r.data)
              .catch(() => ({
                companyName: cand.companyName,
                websiteUrl: cand.websiteUrl,
                country,
                industry: niche,
                verified: false,
                emailAddress: '',
                issues: ['Audit skipped due to timeout'],
              }))
          )
        );

        batchResponses.forEach((item, offset) => {
          const globalIdx = i + offset;
          auditedAll.push(item);
          if (item.verified) {
            autoSelected[globalIdx] = true;
          }
        });

        setResults([...auditedAll]);
        setSelectedIds({ ...autoSelected });
        setProgress({ done: Math.min(i + batchSize, candidates.length), total: candidates.length });
      }
    } catch (err) {
      setDiscovering(false);
      alert(err.response?.data?.message || 'Lead hunt failed.');
    } finally {
      setAuditing(false);
    }
  };

  const handlePushToGoogleSheet = async () => {
    const chosen = results.filter((_, idx) => selectedIds[idx]);
    if (chosen.length === 0) {
      alert('Select at least 1 verified lead first.');
      return;
    }
    setSyncingSheet(true);
    setBannerMsg('');
    try {
      const { data } = await API.post('/leads/push-sheet', {
        leads: chosen,
        webhookUrl,
      });
      setBannerMsg(data.message);
    } catch (err) {
      alert(err.response?.data?.message || 'Google Sheet sync failed.');
    } finally {
      setSyncingSheet(false);
    }
  };

  if (proState.loading) {
    return (
      <div className="p-10 text-center text-sm text-zinc-400">
        Checking RankReady Pro subscription...
      </div>
    );
  }

  // PREMIUM PAYWALL & HIGH-CONVERTING MARKETING PAGE FOR NON-PRO USERS
  if (!proState.isPro) {
    return (
      <div className="max-w-5xl mx-auto p-6 space-y-8">
        <div className="rounded-3xl bg-black border border-[#efc325]/40 p-8 sm:p-10 text-white shadow-2xl space-y-6">
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#efc325]/15 border border-[#efc325]/40 text-[#efc325] text-xs font-extrabold uppercase tracking-wider">
            <Crown className="w-4 h-4" /> RankReady Pro Exclusive Engine
          </div>

          <h1 className="text-3xl sm:text-4xl font-black leading-tight">
            Turn Niche Keywords Into <span className="text-[#efc325]">Verified B2B Clients</span> &amp; Sync Directly to Google Sheets.
          </h1>

          <p className="text-zinc-300 text-sm sm:text-base max-w-3xl leading-relaxed">
            Stop spending 4 hours a day manually opening websites, hunting for emails, and writing generic pitches. RankReady Pro discovers real businesses in any country, audits every website live for 3 conversion &amp; SEO flaws, verifies email MX servers, writes personalized outreach emails, and pushes ready-to-send rows straight into your Google Sheet.
          </p>

          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-2">
            {[
              {
                title: '1. Niche & Country Discovery',
                desc: 'Finds 30+ real business domains per search while filtering out Yelp, LinkedIn & directories.',
              },
              {
                title: '2. Live 3-Issue Site Audit',
                desc: 'Detects missing SSL, slow payloads, missing meta/H1/schema & missing WhatsApp chat.',
              },
              {
                title: '3. MX-Verified Emails',
                desc: 'Extracts public contact emails and verifies live DNS mail servers to prevent bounces.',
              },
              {
                title: '4. 1-Click Sheet & Email Sync',
                desc: 'Writes custom cold email subject + body and appends rows straight to your Google Sheet.',
              },
            ].map((feat) => (
              <div
                key={feat.title}
                className="p-4 rounded-2xl bg-zinc-900/90 border border-zinc-800 space-y-1.5"
              >
                <div className="text-sm font-extrabold text-[#efc325]">{feat.title}</div>
                <p className="text-xs text-zinc-400 leading-relaxed">{feat.desc}</p>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 pt-4 border-t border-zinc-800">
            <div>
              <div className="text-xs uppercase font-bold text-zinc-400">RankReady Agency Pro</div>
              <div className="text-2xl font-black text-white">
                $29<span className="text-sm font-normal text-zinc-400">/month</span>{' '}
                <span className="text-xs font-semibold text-[#efc325]">(or Rs. 4,500/mo in Pakistan)</span>
              </div>
            </div>

            <a
              href={`https://wa.me/923379814592?text=${encodeURIComponent(
                `Assalam-o-Alaikum Zahid bhai, I want to upgrade my RankReady account (${
                  user?.email || ''
                }) to Pro for the B2B Lead Hunter & Auto-Outreach tool.`
              )}`}
              target="_blank"
              rel="noreferrer"
              className="px-6 py-3.5 rounded-xl bg-[#efc325] hover:bg-[#dfb318] text-black font-extrabold text-sm flex items-center gap-2 shadow-lg transition"
            >
              <Lock className="w-4 h-4" /> Unlock RankReady Pro Now
            </a>
          </div>
        </div>
      </div>
    );
  }

  const verifiedCount = results.filter((r) => r.verified).length;
  const selectedCount = Object.values(selectedIds).filter(Boolean).length;

  return (
    <div className="max-w-6xl mx-auto p-4 sm:p-6 space-y-6">
      {/* Executive Header & Google Sheet Webhook Connector */}
      <div className="rounded-3xl bg-black border border-[#efc325]/35 p-6 text-white space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-[#efc325]">
              <Crown className="w-3.5 h-3.5" /> RankReady Pro • Automated B2B Client Engine
            </span>
            <h1 className="text-xl sm:text-2xl font-black mt-0.5">
              B2B Lead Hunter, Live 3-Issue Auditor &amp; Sheet Sync
            </h1>
          </div>

          {proState.isFounder && (
            <form onSubmit={handleGrantPro} className="flex items-center gap-2">
              <input
                type="email"
                placeholder="Activate Pro for client email..."
                value={grantEmail}
                onChange={(e) => setGrantEmail(e.target.value)}
                className="h-9 px-3 rounded-xl bg-zinc-900 border border-zinc-700 text-xs text-white"
              />
              <button
                type="submit"
                className="h-9 px-3 rounded-xl bg-[#efc325] text-black font-extrabold text-xs cursor-pointer"
              >
                Grant Pro
              </button>
            </form>
          )}
        </div>

        {/* Google Sheet Webhook URL Input */}
        <div className="flex flex-col sm:flex-row gap-2 pt-2 border-t border-zinc-800">
          <input
            type="url"
            placeholder="Paste your Google Sheet Apps Script Web App URL (https://script.google.com/macros/s/.../exec)"
            value={webhookUrl}
            onChange={(e) => setWebhookUrl(e.target.value)}
            className="flex-1 h-10 px-3.5 rounded-xl bg-zinc-900 border border-zinc-700 text-xs text-zinc-200"
          />
          <button
            type="button"
            disabled={savingSettings}
            onClick={handleSaveWebhook}
            className="h-10 px-4 rounded-xl bg-zinc-800 hover:bg-zinc-700 border border-zinc-600 text-xs font-bold text-[#efc325] cursor-pointer"
          >
            {savingSettings ? 'Saving...' : 'Save Sheet Webhook'}
          </button>
        </div>
      </div>

      {/* Search & Audit Control Form */}
      <form
        onSubmit={handleRunLeadHunt}
        className="rounded-3xl bg-zinc-950 border border-zinc-800 p-6 text-white space-y-4"
      >
        <div className="grid sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-bold text-zinc-400 mb-1">
              Target Niche / Industry
            </label>
            <input
              type="text"
              required={!showCustomBox}
              placeholder="e.g. Dental Clinics, Real Estate, Law Firms"
              value={niche}
              onChange={(e) => setNiche(e.target.value)}
              className="w-full h-11 px-3.5 rounded-xl bg-zinc-900 border border-zinc-700 text-sm text-white"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-zinc-400 mb-1">
              Target Country / City
            </label>
            <input
              type="text"
              required={!showCustomBox}
              placeholder="e.g. Dubai UAE, London UK, Texas USA"
              value={country}
              onChange={(e) => setCountry(e.target.value)}
              className="w-full h-11 px-3.5 rounded-xl bg-zinc-900 border border-zinc-700 text-sm text-white"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-zinc-400 mb-1">
              Your Pitch / Service Angle
            </label>
            <input
              type="text"
              value={offerAngle}
              onChange={(e) => setOfferAngle(e.target.value)}
              className="w-full h-11 px-3.5 rounded-xl bg-zinc-900 border border-zinc-700 text-sm text-white"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setShowCustomBox((v) => !v)}
            className="text-xs font-semibold text-[#efc325] hover:underline cursor-pointer"
          >
            {showCustomBox ? 'Use Automatic Niche Search' : '+ Or Paste Your Own List of Website URLs'}
          </button>

          <button
            type="submit"
            disabled={discovering || auditing}
            className="px-6 h-11 rounded-xl bg-[#efc325] hover:bg-[#dfb318] disabled:opacity-60 text-black font-extrabold text-sm flex items-center gap-2 cursor-pointer"
          >
            {discovering || auditing ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                {discovering
                  ? 'Finding Niche Websites...'
                  : `Auditing Live (${progress.done}/${progress.total})...`}
              </>
            ) : (
              <>
                <Search className="w-4 h-4" /> Find &amp; Audit Verified Leads
              </>
            )}
          </button>
        </div>

        {showCustomBox && (
          <textarea
            rows={3}
            placeholder="Paste website domains here (one per line, e.g. exampleclinic.ae)"
            value={customUrls}
            onChange={(e) => setCustomUrls(e.target.value)}
            className="w-full p-3 rounded-xl bg-zinc-900 border border-zinc-700 text-xs text-white"
          />
        )}
      </form>

      {bannerMsg && (
        <div className="p-4 rounded-2xl bg-emerald-950/70 border border-emerald-500/40 text-emerald-300 text-xs font-bold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" /> {bannerMsg}
        </div>
      )}

      {/* Results & 1-Click Google Sheet Push Bar */}
      {results.length > 0 && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 bg-zinc-950 border border-zinc-800 p-4 rounded-2xl text-white">
            <div className="text-xs sm:text-sm font-bold">
              Scanned: <span className="text-[#efc325]">{results.length}</span> • MX-Verified Emails:{' '}
              <span className="text-emerald-400">{verifiedCount}</span> • Selected:{' '}
              <span className="text-white">{selectedCount}</span>
            </div>

            <button
              type="button"
              disabled={syncingSheet || selectedCount === 0}
              onClick={handlePushToGoogleSheet}
              className="px-5 h-10 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-black font-extrabold text-xs flex items-center gap-2 cursor-pointer"
            >
              <FileSpreadsheet className="w-4 h-4" />
              {syncingSheet
                ? 'Syncing to Google Sheet...'
                : `Add ${selectedCount} Verified Leads to Google Sheet`}
            </button>
          </div>

          <div className="space-y-3">
            {results.map((lead, idx) => (
              <div
                key={lead.websiteUrl + idx}
                className={`p-5 rounded-2xl border bg-zinc-950 text-white space-y-3 ${
                  lead.verified ? 'border-zinc-700' : 'border-zinc-900 opacity-65'
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <input
                      type="checkbox"
                      checked={Boolean(selectedIds[idx])}
                      onChange={(e) =>
                        setSelectedIds({ ...selectedIds, [idx]: e.target.checked })
                      }
                      className="mt-1 w-4 h-4 accent-[#efc325]"
                    />
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="font-extrabold text-base text-white">{lead.companyName}</h3>
                        {lead.verified ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 text-[10px] font-bold">
                            <ShieldCheck className="w-3 h-3" /> MX Verified Email
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-zinc-800 text-zinc-400 text-[10px] font-bold">
                            <AlertTriangle className="w-3 h-3" /> No Verified Email
                          </span>
                        )}
                        {lead.techStack && (
                          <span className="px-2 py-0.5 rounded bg-[#efc325]/15 text-[#efc325] text-[10px] font-bold">
                            {lead.techStack}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-3 text-xs text-zinc-400 mt-1 flex-wrap">
                        <a
                          href={lead.websiteUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="text-[#efc325] hover:underline inline-flex items-center gap-1"
                        >
                          {lead.websiteUrl} <ExternalLink className="w-3 h-3" />
                        </a>
                        {lead.emailAddress && (
                          <span className="inline-flex items-center gap-1 text-emerald-300 font-semibold">
                            <Mail className="w-3 h-3" /> {lead.emailAddress}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {lead.emailAddress && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard.writeText(
                            `Subject: ${lead.emailSubject}\n\n${lead.emailBody}`
                          );
                          setCopiedIdx(idx);
                          setTimeout(() => setCopiedIdx(-1), 2000);
                        }}
                        className="px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                      >
                        <Copy className="w-3.5 h-3.5" />
                        {copiedIdx === idx ? 'Copied!' : 'Copy Pitch'}
                      </button>
                      <a
                        href={`https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(
                          lead.emailAddress
                        )}&su=${encodeURIComponent(lead.emailSubject)}&body=${encodeURIComponent(
                          lead.emailBody
                        )}`}
                        target="_blank"
                        rel="noreferrer"
                        className="px-3 py-1.5 rounded-lg bg-[#efc325] text-black text-xs font-extrabold flex items-center gap-1.5"
                      >
                        <Send className="w-3.5 h-3.5" /> Open in Gmail
                      </a>
                    </div>
                  )}
                </div>

                {/* 3 Live Issues Identified */}
                <div className="grid sm:grid-cols-3 gap-2 pt-2 border-t border-zinc-800/80">
                  {(lead.issues || []).map((iss, i) => (
                    <div
                      key={i}
                      className="p-2.5 rounded-xl bg-zinc-900 border border-zinc-800 text-[11px] text-zinc-300"
                    >
                      <strong className="text-[#efc325]">Issue #{i + 1}:</strong> {iss}
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
