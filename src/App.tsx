import { useCallback, useEffect, useState } from 'react';
import { EVENT_DEFAULTS, EventMeta, PublicPassRecord } from './shared/registration';
import { PortalTab, TopNav } from './components/TopNav';
import { OverviewSection } from './components/OverviewSection';
import { RegistrationForm } from './components/RegistrationForm';
import { MyPassView } from './components/MyPassView';
import { OrganizerDesk } from './components/OrganizerDesk';

const SAVED_PASS_KEY = 'sssa_food_comp_my_pass_v1';

const DEFAULT_META: EventMeta = {
  hostelName: EVENT_DEFAULTS.hostelName,
  schoolName: EVENT_DEFAULTS.schoolName,
  eventTitle: EVENT_DEFAULTS.eventTitle,
  passBannerTitle: EVENT_DEFAULTS.passBannerTitle,
  organizerEmail: EVENT_DEFAULTS.defaultOrganizerEmail,
  eventDateLabel: EVENT_DEFAULTS.eventDateLabel,
  venueLabel: EVENT_DEFAULTS.venueLabel,
  reportingTimeLabel: EVENT_DEFAULTS.reportingTimeLabel,
  sheetId: null,
  sheetUrl: null,
  sheetTitle: null,
  logoUrl: EVENT_DEFAULTS.defaultLogoPath,
  smtpConfigured: false,
  totalRegistered: 0,
};

interface SavedPassRef {
  passId: string;
  token: string;
}

export default function App() {
  const [activeTab, setActiveTab] = useState<PortalTab>('overview');
  const [meta, setMeta] = useState<EventMeta>(DEFAULT_META);

  const [myPass, setMyPass] = useState<PublicPassRecord | null>(null);
  const [myToken, setMyToken] = useState<string | null>(null);
  const [justRegistered, setJustRegistered] = useState(false);
  const [smtpSent, setSmtpSent] = useState(false);

  const loadMeta = useCallback(async () => {
    try {
      const res = await fetch('/api/meta');
      if (!res.ok) return;
      const data = (await res.json()) as EventMeta;
      setMeta(data);
    } catch {
      // Keep default metadata if offline
    }
  }, []);

  const loadPrivatePass = useCallback(async (passId: string, token: string): Promise<boolean> => {
    try {
      const res = await fetch(`/api/passes/${encodeURIComponent(passId)}`, {
        headers: { 'x-pass-token': token },
      });
      if (!res.ok) return false;
      const data = (await res.json()) as { pass: PublicPassRecord };
      setMyPass(data.pass);
      setMyToken(token);
      return true;
    } catch {
      return false;
    }
  }, []);

  useEffect(() => {
    void loadMeta();

    // Check URL query params for private emailed pass link or direct tab routing
    const params = new URLSearchParams(window.location.search);
    const viewParam = params.get('view');
    const urlPassId = params.get('passId');
    const urlToken = params.get('token');

    if (urlPassId && urlToken) {
      setActiveTab('mypass');
      void loadPrivatePass(urlPassId, urlToken).then((ok) => {
        if (ok) {
          localStorage.setItem(
            SAVED_PASS_KEY,
            JSON.stringify({ passId: urlPassId, token: urlToken } satisfies SavedPassRef),
          );
          // Clean token from address bar after saving locally on parent's device
          window.history.replaceState({}, '', `${window.location.pathname}?view=pass`);
        }
      });
      return;
    }

    if (viewParam === 'register' || viewParam === 'mypass' || viewParam === 'organizer') {
      setActiveTab(viewParam);
    } else if (viewParam === 'pass') {
      setActiveTab('mypass');
    }

    // Restore this parent's own pass reference on their own device
    try {
      const savedRaw = localStorage.getItem(SAVED_PASS_KEY);
      if (savedRaw) {
        const saved = JSON.parse(savedRaw) as SavedPassRef;
        if (saved.passId && saved.token) {
          void loadPrivatePass(saved.passId, saved.token).then((ok) => {
            if (!ok) localStorage.removeItem(SAVED_PASS_KEY);
          });
        }
      }
    } catch {
      localStorage.removeItem(SAVED_PASS_KEY);
    }
  }, [loadMeta, loadPrivatePass]);

  const handleRegistrationSuccess = (
    pass: PublicPassRecord,
    passToken: string,
    wasSmtpSent: boolean,
  ) => {
    setMyPass(pass);
    setMyToken(passToken);
    setJustRegistered(true);
    setSmtpSent(wasSmtpSent);
    try {
      localStorage.setItem(
        SAVED_PASS_KEY,
        JSON.stringify({ passId: pass.passId, token: passToken } satisfies SavedPassRef),
      );
    } catch {
      // Storage blocked; pass stays in React memory
    }
    setActiveTab('mypass');
    void loadMeta();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handlePassLookupLoaded = (pass: PublicPassRecord, token: string) => {
    setMyPass(pass);
    setMyToken(token);
    setJustRegistered(false);
    setSmtpSent(false);
    try {
      localStorage.setItem(
        SAVED_PASS_KEY,
        JSON.stringify({ passId: pass.passId, token } satisfies SavedPassRef),
      );
    } catch {
      // Ignore storage errors
    }
  };

  const handleClearMyPass = () => {
    setMyPass(null);
    setMyToken(null);
    setJustRegistered(false);
    localStorage.removeItem(SAVED_PASS_KEY);
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#FFFCF7] text-[#241911]">
      <TopNav activeTab={activeTab} onSelectTab={setActiveTab} />

      <main className="flex-1">
        {activeTab === 'overview' && (
          <OverviewSection meta={meta} onNavigate={setActiveTab} />
        )}

        {activeTab === 'register' && (
          <RegistrationForm meta={meta} onSuccess={handleRegistrationSuccess} />
        )}

        {activeTab === 'mypass' && (
          <MyPassView
            meta={meta}
            activePass={myPass}
            activeToken={myToken}
            justRegistered={justRegistered}
            smtpSent={smtpSent}
            onPassLoaded={handlePassLookupLoaded}
            onClearPass={handleClearMyPass}
            onRegisterAnother={() => {
              setJustRegistered(false);
              setActiveTab('register');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
          />
        )}

        {activeTab === 'organizer' && (
          <OrganizerDesk meta={meta} onMetaUpdated={() => void loadMeta()} />
        )}
      </main>

      <footer className="border-t border-[#E6DAC4] bg-[#FDF5E6]/60 mt-10">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-7 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#665345]">
          <p className="font-medium text-[#241911]">
            {meta.hostelName} · Parents Food Competition
          </p>
          <div className="flex items-center gap-5">
            <button
              type="button"
              onClick={() => setActiveTab('register')}
              className="hover:text-[#7A1F2B] transition-colors cursor-pointer"
            >
              Register
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('mypass')}
              className="hover:text-[#7A1F2B] transition-colors cursor-pointer"
            >
              My Pass
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('organizer')}
              className="hover:text-[#7A1F2B] transition-colors cursor-pointer"
            >
              Organizer Desk
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
