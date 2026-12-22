import { ArrowRight, Download, ShieldCheck, Mail } from 'lucide-react';
import { EventMeta } from '../shared/registration';
import { FoodPassCard } from './FoodPassCard';
import { PortalTab } from './TopNav';

interface OverviewSectionProps {
  meta: EventMeta;
  onNavigate: (tab: PortalTab) => void;
}

const HERO_IMAGE = '/src/assets/images/hero_food_competition_1797924775050.jpg';
const DETAIL_IMAGE = '/src/assets/images/festive_culinary_detail_1797924772854.jpg';

export function OverviewSection({ meta, onNavigate }: OverviewSectionProps) {
  return (
    <div className="w-full">
      {/* Hero section — 2-column balanced split */}
      <section className="max-w-6xl mx-auto px-4 sm:px-6 pt-10 sm:pt-14 pb-12 sm:pb-16">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-center">
            <p className="text-sm font-semibold text-[#7A1F2B] mb-3">
              {meta.schoolName} · {meta.eventDateLabel}
            </p>
            <h1 className="font-display text-[clamp(2.25rem,4.2vw,3.6rem)] font-bold leading-[1.08] tracking-tight text-[#241911]">
              Share your family recipe at the hostel food competition
            </h1>
            <p className="mt-5 text-base sm:text-[17px] leading-relaxed text-[#665345] max-w-xl">
              Register in one minute without creating an account or password. Receive your private Sri Satya Sai Anandam Hostel pass card right away to save, print, and bring on competition morning.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-4">
              <button
                type="button"
                onClick={() => onNavigate('register')}
                className="inline-flex items-center gap-2 px-6 py-3.5 rounded-lg bg-[#D97706] hover:bg-[#B45309] text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Register Your Entry
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => onNavigate('mypass')}
                className="px-4 py-3 text-sm font-semibold text-[#7A1F2B] hover:text-[#5C1620] underline underline-offset-4 decoration-[#C6963D] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Find My Pass
              </button>
            </div>

            <p className="mt-6 text-xs text-[#665345] flex flex-wrap items-center gap-2">
              <span>No password required</span>
              <span aria-hidden="true">·</span>
              <span>Private pass access only</span>
              <span aria-hidden="true">·</span>
              <span>Downloadable PNG pass</span>
            </p>
          </div>

          <div className="lg:col-span-6">
            <div className="relative h-72 sm:h-96 lg:h-full min-h-[340px] rounded-2xl overflow-hidden border border-[#E6DAC4] bg-[#F7F0E3]">
              <img
                src={HERO_IMAGE}
                alt="Parents and students celebrating at the sunlit hostel food competition courtyard"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </div>
          </div>
        </div>

        {/* Clean full-width event summary strip below hero */}
        <div className="mt-10 pt-7 border-t border-[#E6DAC4] grid grid-cols-2 lg:grid-cols-4 gap-6">
          <div>
            <p className="text-xs font-medium text-[#665345]">Celebration</p>
            <p className="mt-1 text-base font-semibold text-[#241911]">
              {meta.eventDateLabel}
            </p>
          </div>
          <div>
            <p className="text-xs font-medium text-[#665345]">Venue</p>
            <p className="mt-1 text-base font-semibold text-[#241911]">
              {meta.venueLabel}
            </p>
          </div>
          <div>
            <p className="text-xs font-medium text-[#665345]">Check-In</p>
            <p className="mt-1 text-base font-semibold text-[#241911]">
              {meta.reportingTimeLabel}
            </p>
          </div>
          <div>
            <p className="text-xs font-medium text-[#665345]">Entries Registered</p>
            <p className="mt-1 font-mono text-lg font-semibold text-[#7A1F2B] tabular-nums">
              {meta.totalRegistered}
            </p>
          </div>
        </div>
      </section>

      {/* Official pass preview section */}
      <section className="bg-[#F7F0E3]/65 border-y border-[#E6DAC4] py-14 sm:py-20">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
          <div className="lg:col-span-5">
            <p className="text-xs font-semibold text-[#7A1F2B]">
              Official Entry Pass
            </p>
            <h2 className="mt-2 font-display text-3xl sm:text-4xl font-bold leading-tight text-[#241911]">
              Your charming personal pass, ready in seconds
            </h2>
            <p className="mt-4 text-sm sm:text-base leading-relaxed text-[#665345]">
              Every registered parent receives a custom digital pass featuring the school crest at top-left, Sri Satya Sai Anandam Hostel centered across the top, your portrait on the right, and a verification QR code for smooth morning check-in.
            </p>

            <div className="mt-7 space-y-4">
              <div className="flex items-start gap-3">
                <Download className="w-5 h-5 text-[#D97706] shrink-0 mt-0.5" />
                <div>
                  <p className="text-sm font-semibold text-[#241911]">
                    Download and print anytime
                  </p>
                  <p className="text-xs text-[#665345] mt-0.5 leading-relaxed">
                    Save a crisp high-resolution PNG pass directly to your phone or print it for the entry desk.
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <ShieldCheck className="w-5 h-5 text-[#7A1F2B] shrink-0 mt-0.5" />
                <div>
                  <p className="text-sm font-semibold text-[#241911]">
                    Private to each family
                  </p>
                  <p className="text-xs text-[#665345] mt-0.5 leading-relaxed">
                    Parents can only view their own pass via their private link or Pass ID and registered phone number.
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <Mail className="w-5 h-5 text-[#D97706] shrink-0 mt-0.5" />
                <div>
                  <p className="text-sm font-semibold text-[#241911]">
                    Email delivery & Excel sync
                  </p>
                  <p className="text-xs text-[#665345] mt-0.5 leading-relaxed">
                    Entries are recorded in the organizer&apos;s live spreadsheet and pass emails are dispatched directly to your inbox.
                  </p>
                </div>
              </div>
            </div>
          </div>

          <div className="lg:col-span-7">
            <FoodPassCard
              isPreview
              logoUrl={meta.logoUrl}
              venueLabel={meta.venueLabel}
              data={{
                passId: 'SSSAH-2026-001',
                parentName: 'Sample Parent Name',
                studentName: 'Sample Student Name',
                phoneNumber: '9876543210',
                address: 'Near Hostel Road, Main Campus Enclave',
                dishNote: 'Traditional Festive Sweet',
                photoUrl: null,
              }}
            />
          </div>
        </div>
      </section>

      {/* Simple 3-step guide paired with bright culinary imagery */}
      <section className="max-w-6xl mx-auto px-4 sm:px-6 py-14 sm:py-20">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
          <div className="lg:col-span-5 order-2 lg:order-1">
            <div className="rounded-2xl overflow-hidden border border-[#E6DAC4] bg-white aspect-[4/3]">
              <img
                src={DETAIL_IMAGE}
                alt="Fresh marigold petals, saffron strands, cardamom, and brass mortar on white marble"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </div>
          </div>

          <div className="lg:col-span-7 order-1 lg:order-2">
            <h2 className="font-display text-3xl sm:text-4xl font-bold text-[#241911]">
              How registration works
            </h2>
            <div className="mt-8 divide-y divide-[#E6DAC4]">
              <div className="py-5 first:pt-0">
                <h3 className="text-base font-semibold text-[#241911]">
                  01. Enter your details and upload a pass photo
                </h3>
                <p className="mt-1.5 text-sm text-[#665345] leading-relaxed">
                  Fill in the parent&apos;s name, student&apos;s name, phone number, email address, residential address, and a clear photo. No sign-up or password is required.
                </p>
              </div>
              <div className="py-5">
                <h3 className="text-base font-semibold text-[#241911]">
                  02. Receive your private food competition pass
                </h3>
                <p className="mt-1.5 text-sm text-[#665345] leading-relaxed">
                  The portal immediately issues a unique Pass ID, displays your formatted pass card, and saves it securely to our organizer spreadsheet.
                </p>
              </div>
              <div className="py-5 last:pb-0">
                <h3 className="text-base font-semibold text-[#241911]">
                  03. Download, receive by email, and join us
                </h3>
                <p className="mt-1.5 text-sm text-[#665345] leading-relaxed">
                  Save the pass image directly to your device or open it anytime from your email link or via My Pass using your Pass ID and phone number.
                </p>
              </div>
            </div>

            <div className="mt-8">
              <button
                type="button"
                onClick={() => onNavigate('register')}
                className="inline-flex items-center gap-2 px-6 py-3 rounded-lg bg-[#7A1F2B] hover:bg-[#5C1620] text-[#FFF8EC] text-sm font-semibold transition-colors cursor-pointer"
              >
                Start Registration
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
