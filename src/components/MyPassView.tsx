import { FormEvent, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  Lock,
  MailCheck,
  Printer,
  Search,
  UserPlus,
} from 'lucide-react';
import { EventMeta, PublicPassRecord } from '../shared/registration';
import { downloadPassAsPng } from '../utils/passCanvas';
import { FoodPassCard } from './FoodPassCard';

interface MyPassViewProps {
  meta: EventMeta;
  activePass: PublicPassRecord | null;
  activeToken: string | null;
  justRegistered?: boolean;
  smtpSent?: boolean;
  onPassLoaded: (pass: PublicPassRecord, token: string) => void;
  onClearPass: () => void;
  onRegisterAnother: () => void;
}

export function MyPassView({
  meta,
  activePass,
  activeToken,
  justRegistered = false,
  smtpSent = false,
  onPassLoaded,
  onClearPass,
  onRegisterAnother,
}: MyPassViewProps) {
  const [lookupPassId, setLookupPassId] = useState('');
  const [lookupPhone, setLookupPhone] = useState('');
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);

  const [downloading, setDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);

  const handleLookup = async (e: FormEvent) => {
    e.preventDefault();
    setLookupError(null);
    setLookupLoading(true);
    try {
      const res = await fetch('/api/passes/lookup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          passId: lookupPassId.trim(),
          phoneNumber: lookupPhone.trim(),
        }),
      });
      const data = (await res.json()) as {
        pass?: PublicPassRecord;
        passToken?: string;
        error?: string;
      };
      if (!res.ok || !data.pass || !data.passToken) {
        setLookupError(
          data.error || 'Could not find a pass matching that Pass ID and phone number.',
        );
        return;
      }
      onPassLoaded(data.pass, data.passToken);
      setLookupPassId('');
      setLookupPhone('');
    } catch {
      setLookupError('Network error while checking your pass. Please try again.');
    } finally {
      setLookupLoading(false);
    }
  };

  const handleDownload = async () => {
    if (!activePass) return;
    setDownloading(true);
    setDownloadError(null);
    try {
      await downloadPassAsPng(activePass, meta.logoUrl, meta.venueLabel);
    } catch {
      setDownloadError('Could not generate the pass image. Try Print Pass instead.');
    } finally {
      setDownloading(false);
    }
  };

  const handleCopyPrivateLink = async () => {
    if (!activePass || !activeToken) return;
    const url = `${window.location.origin}/?view=pass&passId=${encodeURIComponent(activePass.passId)}&token=${encodeURIComponent(activeToken)}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2500);
    } catch {
      // Clipboard API unavailable fallback
    }
  };

  return (
    <section className="max-w-5xl mx-auto px-4 sm:px-6 py-10 sm:py-14">
      {activePass ? (
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div>
              <p className="text-xs font-semibold text-[#1F6B4A]">
                {justRegistered ? 'Registration Confirmed' : 'Private Family Pass'}
              </p>
              <h1 className="mt-1 font-display text-3xl sm:text-4xl font-bold text-[#241911]">
                {justRegistered
                  ? `Welcome, ${activePass.parentName}`
                  : 'Your Food Competition Pass'}
              </h1>
              <p className="mt-2 text-sm text-[#665345]">
                Pass ID{' '}
                <span className="font-mono font-semibold text-[#7A1F2B] tabular-nums">
                  {activePass.passId}
                </span>{' '}
                · Visible only to you and the hostel organizer.
              </p>
            </div>
            <button
              type="button"
              onClick={onClearPass}
              className="text-xs font-semibold text-[#665345] hover:text-[#7A1F2B] underline underline-offset-4 cursor-pointer self-start sm:self-auto"
            >
              Look up a different pass
            </button>
          </div>

          {justRegistered && (
            <div className="rounded-xl bg-[#F0F9F4] border border-[#BBDFC9] px-4 py-3.5 flex items-start gap-3">
              <MailCheck className="w-5 h-5 text-[#1F6B4A] shrink-0 mt-0.5" />
              <div className="text-sm text-[#1D4E38]">
                <p className="font-semibold">
                  {smtpSent || activePass.parentEmailSent
                    ? `Your pass was emailed to ${activePass.email} and the organizer was notified.`
                    : `Your entry is saved in the competition workbook for ${activePass.email}.`}
                </p>
                {!smtpSent && !activePass.parentEmailSent && (
                  <p className="text-xs text-[#2D6A4F] mt-0.5 leading-relaxed">
                    Please download your pass below right away. The organizer will also dispatch your email confirmation directly from the Organizer Desk.
                  </p>
                )}
              </div>
            </div>
          )}

          {/* Printable official pass card */}
          <div id="printable-pass-area" className="max-w-3xl mx-auto">
            <FoodPassCard
              data={activePass}
              logoUrl={meta.logoUrl}
              venueLabel={meta.venueLabel}
            />
          </div>

          {downloadError && (
            <p className="text-sm text-[#B91C1C] text-center">{downloadError}</p>
          )}

          {/* Pass action controls */}
          <div className="max-w-3xl mx-auto flex flex-wrap items-center justify-center gap-3 pt-2">
            <button
              type="button"
              disabled={downloading}
              onClick={handleDownload}
              className="inline-flex items-center gap-2 px-6 py-3 rounded-lg bg-[#D97706] hover:bg-[#B45309] disabled:opacity-60 text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-4 h-4" />
              {downloading ? 'Preparing PNG...' : 'Download Pass (PNG)'}
            </button>

            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-2 px-5 py-3 rounded-lg border border-[#D9CEB8] bg-white hover:bg-[#F7F0E3] text-sm font-semibold text-[#241911] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              Print Pass
            </button>

            <button
              type="button"
              onClick={handleCopyPrivateLink}
              className="inline-flex items-center gap-2 px-5 py-3 rounded-lg border border-[#D9CEB8] bg-white hover:bg-[#F7F0E3] text-sm font-semibold text-[#241911] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {copiedLink ? (
                <>
                  <Check className="w-4 h-4 text-[#1F6B4A]" />
                  Private Link Copied
                </>
              ) : (
                <>
                  <Copy className="w-4 h-4" />
                  Copy Private Link
                </>
              )}
            </button>

            <button
              type="button"
              onClick={onRegisterAnother}
              className="inline-flex items-center gap-2 px-4 py-3 text-sm font-semibold text-[#7A1F2B] hover:text-[#5C1620] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <UserPlus className="w-4 h-4" />
              Register Another Entry
            </button>
          </div>
        </div>
      ) : (
        <div className="max-w-xl mx-auto">
          <div className="rounded-2xl bg-white border border-[#E6DAC4] p-7 sm:p-8">
            <div className="w-11 h-11 rounded-xl bg-[#FDF5E6] border border-[#E6DAC4] flex items-center justify-center text-[#7A1F2B]">
              <Lock className="w-5 h-5" />
            </div>
            <h1 className="mt-4 font-display text-3xl font-bold text-[#241911]">
              Find Your Private Pass
            </h1>
            <p className="mt-2 text-sm text-[#665345] leading-relaxed">
              For family privacy, no list of participants is shown publicly. Enter your exact Pass ID and registered phone number to securely view and download only your own pass.
            </p>

            <form onSubmit={handleLookup} className="mt-6 space-y-4">
              {lookupError && (
                <div
                  role="alert"
                  className="rounded-lg border border-[#FCA5A5] bg-[#FEF2F2] px-4 py-3 text-sm text-[#991B1B]"
                >
                  {lookupError}
                </div>
              )}

              <div>
                <label
                  htmlFor="lookup-pass-id"
                  className="block text-sm font-semibold text-[#241911] mb-1.5"
                >
                  Pass ID
                </label>
                <input
                  id="lookup-pass-id"
                  type="text"
                  placeholder="e.g. SSSAH-2026-001"
                  value={lookupPassId}
                  onChange={(e) => setLookupPassId(e.target.value)}
                  className="w-full rounded-lg border border-[#D9CEB8] bg-white px-3.5 py-2.5 text-sm font-mono text-[#241911] placeholder:text-[#9A8879] focus:outline-none focus:ring-2 focus:ring-[#D97706]/40"
                />
              </div>

              <div>
                <label
                  htmlFor="lookup-phone"
                  className="block text-sm font-semibold text-[#241911] mb-1.5"
                >
                  Registered Phone Number
                </label>
                <input
                  id="lookup-phone"
                  type="tel"
                  placeholder="e.g. 9876543210"
                  value={lookupPhone}
                  onChange={(e) => setLookupPhone(e.target.value)}
                  className="w-full rounded-lg border border-[#D9CEB8] bg-white px-3.5 py-2.5 text-sm tabular-nums text-[#241911] placeholder:text-[#9A8879] focus:outline-none focus:ring-2 focus:ring-[#D97706]/40"
                />
              </div>

              <button
                type="submit"
                disabled={lookupLoading}
                className="w-full inline-flex items-center justify-center gap-2 py-3 px-5 rounded-lg bg-[#D97706] hover:bg-[#B45309] disabled:opacity-60 text-white text-sm font-semibold transition-colors cursor-pointer"
              >
                <Search className="w-4 h-4" />
                {lookupLoading ? 'Verifying...' : 'Open My Pass'}
              </button>
            </form>

            <p className="mt-5 text-xs text-[#665345] text-center">
              Haven&apos;t registered yet?{' '}
              <button
                type="button"
                onClick={onRegisterAnother}
                className="font-semibold text-[#7A1F2B] underline underline-offset-4 cursor-pointer"
              >
                Register your entry
              </button>
            </p>
          </div>
        </div>
      )}
    </section>
  );
}
