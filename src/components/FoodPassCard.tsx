import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { UserRound } from 'lucide-react';
import { EVENT_DEFAULTS, formatPhoneDisplay } from '../shared/registration';

export interface PassCardData {
  passId: string;
  parentName: string;
  studentName: string;
  phoneNumber: string;
  address: string;
  email?: string;
  dishNote?: string;
  photoUrl?: string | null;
}

interface FoodPassCardProps {
  data: PassCardData;
  logoUrl: string;
  venueLabel?: string;
  compact?: boolean;
  isPreview?: boolean;
}

export function FoodPassCard({
  data,
  logoUrl,
  venueLabel = EVENT_DEFAULTS.venueLabel,
  compact = false,
  isPreview = false,
}: FoodPassCardProps) {
  const [logoFailed, setLogoFailed] = useState(false);
  const [photoFailed, setPhotoFailed] = useState(false);
  const [qrUrl, setQrUrl] = useState<string | null>(null);

  useEffect(() => {
    setLogoFailed(false);
  }, [logoUrl]);

  useEffect(() => {
    setPhotoFailed(false);
  }, [data.photoUrl]);

  useEffect(() => {
    let active = true;
    const payload = `PASS:${data.passId}|${data.studentName || 'Student'}|${data.parentName || 'Parent'}`;
    QRCode.toDataURL(payload, {
      width: 140,
      margin: 1,
      color: { dark: '#241911', light: '#FFFFFF' },
    })
      .then((url) => {
        if (active) setQrUrl(url);
      })
      .catch(() => {
        if (active) setQrUrl(null);
      });
    return () => {
      active = false;
    };
  }, [data.passId, data.studentName, data.parentName]);

  const displayPhone = data.phoneNumber
    ? formatPhoneDisplay(data.phoneNumber)
    : '+91 98765 43210';

  return (
    <article
      aria-label={`Food competition pass for ${data.parentName || 'participant'}`}
      className="relative w-full rounded-2xl bg-[#FFFCF7] border-2 border-[#C6963D] shadow-[0_14px_40px_rgba(122,31,43,0.10)] overflow-hidden select-none"
    >
      {/* Subtle inner double-hairline frame */}
      <div className="m-2 rounded-xl border border-[#7A1F2B]/20 overflow-hidden bg-[#FFFCF7]">
        {/* Header strip: School logo LEFT · Hostel Name CENTER · Pass No RIGHT */}
        <div
          className={`bg-gradient-to-r from-[#FDF5E6] via-[#FFFBF2] to-[#FDF5E6] flex items-center justify-between gap-3 sm:gap-5 ${
            compact ? 'px-4 py-4' : 'px-5 sm:px-7 py-5 sm:py-6'
          }`}
        >
          {/* Left top: School crest logo */}
          <div className="shrink-0 flex items-center justify-center">
            <div
              className={`rounded-full bg-white border-2 border-[#C6963D] overflow-hidden flex items-center justify-center ${
                compact ? 'w-14 h-14' : 'w-16 h-16 sm:w-20 sm:h-20'
              }`}
            >
              {!logoFailed ? (
                <img
                  src={logoUrl}
                  alt="Sri Satya Sai Anandam School logo"
                  referrerPolicy="no-referrer"
                  onError={() => setLogoFailed(true)}
                  className="w-full h-full object-cover scale-[1.34]"
                />
              ) : (
                <span className="font-display text-xs font-bold text-[#7A1F2B] text-center leading-tight px-1">
                  SSSA
                </span>
              )}
            </div>
          </div>

          {/* Middle: Sri Satya Sai Anandam Hostel */}
          <div className="min-w-0 flex-1 text-center">
            <p className="text-[11px] sm:text-xs font-semibold tracking-[0.06em] text-[#7A1F2B]">
              {EVENT_DEFAULTS.schoolName}
            </p>
            <h3
              className={`font-display font-bold text-[#241911] leading-tight mt-0.5 ${
                compact ? 'text-lg sm:text-xl' : 'text-xl sm:text-3xl'
              }`}
            >
              {EVENT_DEFAULTS.hostelName}
            </h3>
            <p className="text-[11px] sm:text-xs font-medium text-[#B45309] mt-1">
              {compact
                ? EVENT_DEFAULTS.eventTitle
                : `${EVENT_DEFAULTS.eventTitle} · ${venueLabel}`}
            </p>
          </div>

          {/* Right top: Pass ID */}
          <div className="hidden sm:block shrink-0 text-right">
            <p className="text-[10px] font-medium text-[#665345]">
              {isPreview ? 'Sample Pass' : 'Pass No.'}
            </p>
            <p className="font-mono text-xs sm:text-sm font-semibold text-[#7A1F2B] tabular-nums mt-0.5">
              {data.passId}
            </p>
          </div>
        </div>

        {/* Crisp horizontal golden divider line with maroon diamond centerpiece */}
        <div className="flex items-center px-5 sm:px-7 bg-[#FFFCF7]">
          <div className="h-[2px] flex-1 bg-[#C6963D]" />
          <span
            aria-hidden="true"
            className="mx-3 w-2.5 h-2.5 rotate-45 bg-[#7A1F2B] shrink-0"
          />
          <div className="h-[2px] flex-1 bg-[#C6963D]" />
        </div>

        {/* Body: Details LEFT · Parent Pass Photo RIGHT */}
        <div
          className={`grid grid-cols-1 sm:grid-cols-[1fr_auto] items-start gap-5 sm:gap-6 ${
            compact ? 'p-4 sm:p-5' : 'p-5 sm:p-7'
          }`}
        >
          {/* Left details column */}
          <div className="space-y-3 sm:space-y-3.5 min-w-0">
            <div className="sm:hidden flex items-center justify-between text-xs border-b border-[#EFE5D1] pb-2">
              <span className="text-[#665345] font-medium">
                {isPreview ? 'Sample Pass' : 'Pass No.'}
              </span>
              <span className="font-mono font-semibold text-[#7A1F2B] tabular-nums">
                {data.passId}
              </span>
            </div>

            <div>
              <p className="text-[11px] font-semibold text-[#8A715A]">
                Parent&apos;s Name
              </p>
              <p
                className={`font-display font-bold text-[#241911] truncate ${
                  compact ? 'text-lg' : 'text-xl sm:text-2xl'
                }`}
              >
                {data.parentName || 'Your Full Name'}
              </p>
            </div>

            <div>
              <p className="text-[11px] font-semibold text-[#8A715A]">
                Student&apos;s Name
              </p>
              <p
                className={`font-display font-semibold text-[#241911] truncate ${
                  compact ? 'text-base' : 'text-lg sm:text-xl'
                }`}
              >
                {data.studentName || "Student's Full Name"}
              </p>
            </div>

            <div className="grid grid-cols-1 gap-2.5 pt-0.5">
              <div>
                <p className="text-[11px] font-semibold text-[#8A715A]">
                  Phone Number
                </p>
                <p className="text-sm font-semibold text-[#241911] tabular-nums">
                  {displayPhone}
                </p>
              </div>

              <div>
                <p className="text-[11px] font-semibold text-[#8A715A]">
                  Address
                </p>
                <p className="text-sm text-[#241911] leading-snug break-words">
                  {data.address || 'Your residential address will appear here'}
                </p>
              </div>

              {data.dishNote ? (
                <div>
                  <p className="text-[11px] font-semibold text-[#8A715A]">
                    Signature Dish
                  </p>
                  <p className="text-sm font-semibold text-[#7A1F2B]">
                    {data.dishNote}
                  </p>
                </div>
              ) : null}
            </div>
          </div>

          {/* Right pass photo & QR code column */}
          <div className="flex sm:flex-col items-center sm:items-end justify-between gap-4 shrink-0">
            <div
              className={`rounded-xl border-2 border-[#C6963D] bg-[#F7F0E3] overflow-hidden flex items-center justify-center shrink-0 ${
                compact
                  ? 'w-28 h-32 sm:w-32 sm:h-36'
                  : 'w-32 h-36 sm:w-40 sm:h-48'
              }`}
            >
              {data.photoUrl && !photoFailed ? (
                <img
                  src={data.photoUrl}
                  alt={`${data.parentName || 'Parent'} pass photo`}
                  referrerPolicy="no-referrer"
                  onError={() => setPhotoFailed(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="flex flex-col items-center justify-center text-[#8A715A] p-2 text-center">
                  <UserRound className="w-8 h-8 mb-1.5 opacity-75" />
                  <span className="text-[11px] font-medium leading-tight">
                    Pass Photo
                  </span>
                </div>
              )}
            </div>

            {qrUrl && (
              <div className="flex items-center gap-2.5">
                <div className="hidden sm:block text-right">
                  <p className="text-[10px] font-medium text-[#665345] leading-tight">
                    Hostel Desk
                  </p>
                  <p className="text-[10px] font-medium text-[#665345] leading-tight">
                    Verification
                  </p>
                </div>
                <img
                  src={qrUrl}
                  alt={`QR code for pass ${data.passId}`}
                  className="w-14 h-14 rounded-md border border-[#E6DAC4] bg-white p-0.5"
                />
              </div>
            )}
          </div>
        </div>

        {/* Bottom official royal maroon banner */}
        <div className="border-t-2 border-[#C6963D] bg-[#7A1F2B] px-4 py-3 text-center">
          <p
            className={`font-display font-semibold text-[#FFF8EC] tracking-[0.015em] ${
              compact ? 'text-xs sm:text-sm' : 'text-sm sm:text-base'
            }`}
          >
            {EVENT_DEFAULTS.passBannerTitle}
          </p>
        </div>
      </div>
    </article>
  );
}
